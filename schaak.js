'use strict';
/* ======================= Schaakregels + schaakcomputer (zonder DOM: werkt ook in een achtergrondproces) =======================
   Bord in 0x88-vorm: vak = rij*16 + kolom (rij 0 = rij "1", kolom 0 = "a").
   Stukken: 0 leeg · wit 1..6 (pion, paard, loper, toren, dame, koning) · zwart 9..14 (= 8 + soort). */
const SK = (() => {
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, ZW = 8;
  const kleur = p => p >> 3, soort = p => p & 7;
  const DIR = {
    [N]: [33, 31, 18, 14, -33, -31, -18, -14], [B]: [17, 15, -17, -15], [R]: [16, 1, -16, -1],
    [Q]: [17, 15, -17, -15, 16, 1, -16, -1], [K]: [17, 15, -17, -15, 16, 1, -16, -1],
  };
  const vakNaam = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
  const vakVan = n => (Number(n[1]) - 1) * 16 + 'abcdefgh'.indexOf(n[0]);
  const FENLET = { p: P, n: N, b: B, r: R, q: Q, k: K };
  const NL = { [N]: 'P', [B]: 'L', [R]: 'T', [Q]: 'D', [K]: 'K' };   /* Nederlandse notatie */
  const WAARDE = [0, 100, 320, 330, 500, 900, 0];

  /* ---------- Zobrist (twee 32-bitstabellen) ---------- */
  let zs = 0x9E3779B9;
  const rnd = () => { zs ^= zs << 13; zs ^= zs >>> 17; zs ^= zs << 5; return zs | 0; };
  const ZH = new Int32Array(16 * 128), ZL = new Int32Array(16 * 128);
  for (let i = 0; i < ZH.length; i++) { ZH[i] = rnd(); ZL[i] = rnd(); }
  const ZCH = new Int32Array(16), ZCL = new Int32Array(16), ZEH = new Int32Array(8), ZEL = new Int32Array(8);
  for (let i = 0; i < 16; i++) { ZCH[i] = rnd(); ZCL[i] = rnd(); }
  for (let i = 0; i < 8; i++) { ZEH[i] = rnd(); ZEL[i] = rnd(); }
  const ZSH = rnd(), ZSL = rnd();
  /* rokaderechten wegnemen als iets van/naar deze vakken gaat */
  const ROKMASK = new Uint8Array(128).fill(15);
  ROKMASK[4] = 15 & ~3; ROKMASK[7] = 15 & ~1; ROKMASK[0] = 15 & ~2; ROKMASK[116] = 15 & ~12; ROKMASK[119] = 15 & ~4; ROKMASK[112] = 15 & ~8;

  class Stelling {
    constructor(fen) { this.laad(fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'); }
    laad(fen) {
      const d = fen.trim().split(/\s+/);
      this.b = new Int8Array(128); this.kon = [-1, -1];
      let r = 7, f = 0;
      for (const c of d[0]) {
        if (c === '/') { r--; f = 0; continue; }
        if (/\d/.test(c)) { f += Number(c); continue; }
        const t = FENLET[c.toLowerCase()]; if (!t) throw new Error('Ongeldige FEN');
        const p = t | (c === c.toLowerCase() ? ZW : 0), s = r * 16 + f;
        this.b[s] = p; if (t === K) this.kon[kleur(p)] = s; f++;
      }
      this.kant = d[1] === 'b' ? 1 : 0;
      this.rok = (d[2] || '-').split('').reduce((a, c) => a | ({ K: 1, Q: 2, k: 4, q: 8 }[c] || 0), 0);
      this.ep = d[3] && d[3] !== '-' ? vakVan(d[3]) : -1;
      this.half = Number(d[4] || 0); this.vol = Number(d[5] || 1);
      this.terug = []; this.hist = [];
      this.herbereken(); this.hist.push(this.sleutel());
    }
    herbereken() {
      let h = 0, l = 0;
      for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) { h ^= ZH[this.b[s] * 128 + s]; l ^= ZL[this.b[s] * 128 + s]; }
      h ^= ZCH[this.rok]; l ^= ZCL[this.rok];
      if (this.ep >= 0) { h ^= ZEH[this.ep & 7]; l ^= ZEL[this.ep & 7]; }
      if (this.kant) { h ^= ZSH; l ^= ZSL; }
      this.hh = h; this.hl = l;
    }
    sleutel() { return (this.hh >>> 0) * 2097152 + (this.hl & 0x1fffff); }
    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let leeg = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.b[r * 16 + f];
          if (!p) { leeg++; continue; }
          if (leeg) { s += leeg; leeg = 0; }
          const c = ' pnbrqk'[soort(p)]; s += kleur(p) ? c : c.toUpperCase();
        }
        if (leeg) s += leeg; if (r) s += '/';
      }
      const rk = (this.rok & 1 ? 'K' : '') + (this.rok & 2 ? 'Q' : '') + (this.rok & 4 ? 'k' : '') + (this.rok & 8 ? 'q' : '');
      return `${s} ${this.kant ? 'b' : 'w'} ${rk || '-'} ${this.ep >= 0 ? vakNaam(this.ep) : '-'} ${this.half} ${this.vol}`;
    }
    aangevallen(s, door) {
      const b = this.b;
      /* pionnen */
      if (door === 0) { if (!((s - 15) & 0x88) && b[s - 15] === P) return true; if (!((s - 17) & 0x88) && b[s - 17] === P) return true; }
      else { if (!((s + 15) & 0x88) && b[s + 15] === (P | ZW)) return true; if (!((s + 17) & 0x88) && b[s + 17] === (P | ZW)) return true; }
      const z = door ? ZW : 0;
      for (const d of DIR[N]) { const t = s + d; if (!(t & 0x88) && b[t] === (N | z)) return true; }
      for (const d of DIR[K]) { const t = s + d; if (!(t & 0x88) && b[t] === (K | z)) return true; }
      for (const d of DIR[B]) { let t = s + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (B | z) || p === (Q | z)) return true; break; } t += d; } }
      for (const d of DIR[R]) { let t = s + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (R | z) || p === (Q | z)) return true; break; } t += d; } }
      return false;
    }
    schaak(k = this.kant) { return this.aangevallen(this.kon[k], 1 - k); }
    /* alle zetten zonder te kijken of de eigen koning schaak blijft staan */
    pseudo(alleenSlaan = false) {
      const b = this.b, wie = this.kant, z = [], vij = 1 - wie;
      const voeg = (van, naar, stuk, sl, promo = 0, vlag = 0) => z.push({ van, naar, stuk, sl, promo, vlag });
      for (let s = 0; s < 128; s++) {
        if (s & 0x88) { s += 7; continue; }
        const p = b[s]; if (!p || kleur(p) !== wie) continue;
        const t = soort(p);
        if (t === P) {
          const fw = wie ? -16 : 16, start = wie ? 6 : 1, laatste = wie ? 0 : 7;
          const een = s + fw;
          const promo = (naar, sl) => { if ((naar >> 4) === laatste) { for (const q of [Q, R, B, N]) voeg(s, naar, p, sl, q | (wie ? ZW : 0)); } else voeg(s, naar, p, sl); };
          if (!alleenSlaan || (een >> 4) === laatste) if (!(een & 0x88) && !b[een]) {
            promo(een, 0);
            const twee = een + fw;
            if (!alleenSlaan && (s >> 4) === start && !b[twee]) voeg(s, twee, p, 0, 0, 4);
          }
          for (const d of [fw - 1, fw + 1]) {
            const n = s + d; if (n & 0x88) continue;
            if (b[n] && kleur(b[n]) === vij) promo(n, b[n]);
            else if (n === this.ep) voeg(s, n, p, P | (vij ? ZW : 0), 0, 1);
          }
          continue;
        }
        const glij = t === B || t === R || t === Q;
        for (const d of DIR[t]) {
          let n = s + d;
          while (!(n & 0x88)) {
            const q = b[n];
            if (q) { if (kleur(q) === vij) voeg(s, n, p, q); break; }
            if (!alleenSlaan) voeg(s, n, p, 0);
            if (!glij) break;
            n += d;
          }
        }
        if (t === K && !alleenSlaan) {
          if (wie === 0 && s === 4) {
            if (this.rok & 1 && !b[5] && !b[6] && b[7] === R && !this.aangevallen(4, 1) && !this.aangevallen(5, 1) && !this.aangevallen(6, 1)) voeg(4, 6, p, 0, 0, 2);
            if (this.rok & 2 && !b[3] && !b[2] && !b[1] && b[0] === R && !this.aangevallen(4, 1) && !this.aangevallen(3, 1) && !this.aangevallen(2, 1)) voeg(4, 2, p, 0, 0, 2);
          }
          if (wie === 1 && s === 116) {
            if (this.rok & 4 && !b[117] && !b[118] && b[119] === (R | ZW) && !this.aangevallen(116, 0) && !this.aangevallen(117, 0) && !this.aangevallen(118, 0)) voeg(116, 118, p, 0, 0, 2);
            if (this.rok & 8 && !b[115] && !b[114] && !b[113] && b[112] === (R | ZW) && !this.aangevallen(116, 0) && !this.aangevallen(115, 0) && !this.aangevallen(114, 0)) voeg(116, 114, p, 0, 0, 2);
          }
        }
      }
      return z;
    }
    zet(m) {
      const b = this.b, wie = this.kant;
      this.terug.push({ m, rok: this.rok, ep: this.ep, half: this.half, hh: this.hh, hl: this.hl });
      const xz = (p, s) => { this.hh ^= ZH[p * 128 + s]; this.hl ^= ZL[p * 128 + s]; };
      if (this.ep >= 0) { this.hh ^= ZEH[this.ep & 7]; this.hl ^= ZEL[this.ep & 7]; }
      this.hh ^= ZCH[this.rok]; this.hl ^= ZCL[this.rok];
      xz(m.stuk, m.van); b[m.van] = 0;
      if (m.vlag & 1) { const s = m.naar + (wie ? 16 : -16); xz(b[s], s); b[s] = 0; }
      else if (m.sl) xz(m.sl, m.naar);
      const nieuw = m.promo || m.stuk; b[m.naar] = nieuw; xz(nieuw, m.naar);
      if (m.vlag & 2) {
        const [rv, rn] = m.naar === 6 ? [7, 5] : m.naar === 2 ? [0, 3] : m.naar === 118 ? [119, 117] : [112, 115];
        const r = b[rv]; xz(r, rv); b[rv] = 0; b[rn] = r; xz(r, rn);
      }
      if (soort(m.stuk) === K) this.kon[wie] = m.naar;
      this.rok &= ROKMASK[m.van] & ROKMASK[m.naar];
      this.ep = m.vlag & 4 ? m.van + (wie ? -16 : 16) : -1;
      this.half = soort(m.stuk) === P || m.sl ? 0 : this.half + 1;
      if (wie) this.vol++;
      this.kant = 1 - wie;
      if (this.ep >= 0) { this.hh ^= ZEH[this.ep & 7]; this.hl ^= ZEL[this.ep & 7]; }
      this.hh ^= ZCH[this.rok]; this.hl ^= ZCL[this.rok]; this.hh ^= ZSH; this.hl ^= ZSL;
      this.hist.push(this.sleutel());
    }
    neemTerug() {
      const u = this.terug.pop(); if (!u) return;
      const { m } = u, b = this.b; this.hist.pop();
      this.kant = 1 - this.kant; const wie = this.kant;
      if (wie) this.vol--;
      b[m.van] = m.stuk;
      if (m.vlag & 1) { b[m.naar] = 0; b[m.naar + (wie ? 16 : -16)] = m.sl; }
      else b[m.naar] = m.sl;
      if (m.vlag & 2) {
        const [rv, rn] = m.naar === 6 ? [7, 5] : m.naar === 2 ? [0, 3] : m.naar === 118 ? [119, 117] : [112, 115];
        b[rv] = b[rn]; b[rn] = 0;
      }
      if (soort(m.stuk) === K) this.kon[wie] = m.van;
      this.rok = u.rok; this.ep = u.ep; this.half = u.half; this.hh = u.hh; this.hl = u.hl;
    }
    zetten() {
      const uit = [], wie = this.kant;
      for (const m of this.pseudo()) { this.zet(m); if (!this.aangevallen(this.kon[wie], 1 - wie)) uit.push(m); this.neemTerug(); }
      return uit;
    }
    heeftZet() {
      const wie = this.kant;
      for (const m of this.pseudo()) { this.zet(m); const ok = !this.aangevallen(this.kon[wie], 1 - wie); this.neemTerug(); if (ok) return true; }
      return false;
    }
    herhaling(n = 3) { const k = this.hist[this.hist.length - 1]; let c = 0; for (let i = this.hist.length - 1; i >= 0 && i >= this.hist.length - 1 - this.half; i -= 2) if (this.hist[i] === k) c++; return c >= n; }
    tekort() {
      const st = [];
      for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = this.b[s]; if (p && soort(p) !== K) st.push([soort(p), (s >> 4) + (s & 7)]); }
      if (!st.length) return true;
      if (st.length === 1 && (st[0][0] === N || st[0][0] === B)) return true;
      if (st.every(x => x[0] === B) && new Set(st.map(x => x[1] & 1)).size === 1) return true;
      return false;
    }
    /* stand: 'mat' | 'pat' | 'herhaling' | 'vijftig' | 'materiaal' | null */
    stand() {
      if (!this.heeftZet()) return this.schaak() ? 'mat' : 'pat';
      if (this.half >= 100) return 'vijftig';
      if (this.herhaling(3)) return 'herhaling';
      if (this.tekort()) return 'materiaal';
      return null;
    }
    /* Nederlandse notatie (Pf3, exd5, 0-0, e8=D+, Dh7#) */
    notatie(m, lijst = null) {
      if (m.vlag & 2) { const s0 = (m.naar & 7) === 6 ? '0-0' : '0-0-0'; return s0 + this.suffix(m); }
      const t = soort(m.stuk); let s = '';
      if (t === P) { if (m.sl) s = 'abcdefgh'[m.van & 7] + 'x'; s += vakNaam(m.naar); if (m.promo) s += '=' + NL[soort(m.promo)]; }
      else {
        s = NL[t];
        const anderen = (lijst || this.zetten()).filter(x => x.naar === m.naar && x.stuk === m.stuk && x.van !== m.van);
        if (anderen.length) {
          const zelfdeKol = anderen.some(x => (x.van & 7) === (m.van & 7)), zelfdeRij = anderen.some(x => (x.van >> 4) === (m.van >> 4));
          if (!zelfdeKol) s += 'abcdefgh'[m.van & 7]; else if (!zelfdeRij) s += (m.van >> 4) + 1; else s += vakNaam(m.van);
        }
        if (m.sl) s += 'x'; s += vakNaam(m.naar);
      }
      return s + this.suffix(m);
    }
    suffix(m) { this.zet(m); const sch = this.schaak(), geen = sch && !this.heeftZet(); this.neemTerug(); return geen ? '#' : sch ? '+' : ''; }
    kopie() { const s = new Stelling(this.fen()); s.hist = [...this.hist]; return s; }
    materiaal(k) { let w = 0; for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = this.b[s]; if (p && kleur(p) === k) w += WAARDE[soort(p)]; } return w; }
  }

  /* ---------- perft (controle van de zettengenerator) ---------- */
  function perft(st, d) { if (!d) return 1; let n = 0; const wie = st.kant; for (const m of st.pseudo()) { st.zet(m); if (!st.aangevallen(st.kon[wie], 1 - wie)) n += d === 1 ? 1 : perft(st, d - 1); st.neemTerug(); } return n; }

  /* ---------- evaluatie ---------- */
  /* positietabellen vanuit wit gezien, a8..h8 eerst (zoals je het bord ziet) */
  const PST = {
    [P]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [N]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [B]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    [R]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    [Q]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    KM: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    KE: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
  };
  const pstIdx = (s, k) => k ? (s >> 4) * 8 + (s & 7) : (7 - (s >> 4)) * 8 + (s & 7);
  function evalueer(st) {
    const b = st.b; let sc = [0, 0], mat = [0, 0], nietPion = [0, 0];
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = b[s]; if (!p) continue; const k = kleur(p), t = soort(p); if (t !== K) { mat[k] += WAARDE[t]; if (t !== P) nietPion[k] += WAARDE[t]; } }
    const eind = nietPion[0] + nietPion[1] <= 1300;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; } const p = b[s]; if (!p) continue;
      const k = kleur(p), t = soort(p), i = pstIdx(s, k);
      sc[k] += t === K ? (eind ? PST.KE[i] : PST.KM[i]) : WAARDE[t] + PST[t][i];
    }
    /* loperpaar */
    let lw = 0, lz = 0; for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } if (b[s] === B) lw++; else if (b[s] === (B | ZW)) lz++; }
    if (lw >= 2) sc[0] += 30; if (lz >= 2) sc[1] += 30;
    /* eindspel zonder pionnen tegen een kale koning: vijandelijke koning naar de rand, eigen koning dichterbij */
    for (const k of [0, 1]) if (mat[1 - k] === 0 && mat[k] >= 500) {
      const v = st.kon[1 - k], e = st.kon[k];
      const rand = Math.max(3 - (v >> 4), (v >> 4) - 4) + Math.max(3 - (v & 7), (v & 7) - 4);
      const afst = Math.abs((v >> 4) - (e >> 4)) + Math.abs((v & 7) - (e & 7));
      sc[k] += 40 * rand + 12 * (14 - afst);
    }
    const w = sc[0] - sc[1];
    return (st.kant ? -w : w) + 10;
  }

  /* ---------- zoeken ---------- */
  const MAT = 100000;
  function zoeker(opties = {}) {
    const tt = new Map(); let killers = [], hist = new Int32Array(16 * 128), knopen = 0, stopTijd = Infinity, gestopt = false;
    const tijdOp = () => { if ((++knopen & 1023) === 0 && Date.now() > stopTijd) gestopt = true; return gestopt; };
    const ordenen = (st, z, ttZet, ply) => {
      for (const m of z) {
        let s = 0;
        if (ttZet && m.van === ttZet.van && m.naar === ttZet.naar && m.promo === ttZet.promo) s = 1e7;
        else if (m.sl) s = 1e6 + WAARDE[soort(m.sl)] * 10 - WAARDE[soort(m.stuk)] / 10;
        else if (m.promo) s = 9e5;
        else if (killers[ply] && killers[ply].some(k => k && k.van === m.van && k.naar === m.naar)) s = 8e5;
        else s = hist[m.stuk * 128 + m.naar];
        m.o = s;
      }
      z.sort((a, b) => b.o - a.o); return z;
    };
    function rust(st, a, b, ply) {
      if (tijdOp()) return 0;
      const sp = evalueer(st);
      if (sp >= b) return sp; if (sp > a) a = sp;
      const wie = st.kant;
      for (const m of ordenen(st, st.pseudo(true), null, ply)) {
        if (m.sl && sp + WAARDE[soort(m.sl)] + 200 < a && !m.promo) continue; /* delta-snoei */
        st.zet(m); if (st.aangevallen(st.kon[wie], 1 - wie)) { st.neemTerug(); continue; }
        const v = -rust(st, -b, -a, ply + 1); st.neemTerug();
        if (gestopt) return 0;
        if (v >= b) return v; if (v > a) a = v;
      }
      return a;
    }
    function zoek(st, d, a, b, ply) {
      if (ply && (st.half >= 100 || st.herhaling(2))) return 0;
      const sch = st.schaak(); if (sch) d++;
      if (d <= 0) return rust(st, a, b, ply);
      if (tijdOp()) return 0;
      const sl = st.sleutel(), t = tt.get(sl);
      if (t && t.d >= d && ply) { if (t.f === 0) return t.v; if (t.f === 1 && t.v >= b) return t.v; if (t.f === 2 && t.v <= a) return t.v; }
      const a0 = a, wie = st.kant; let beste = -Infinity, besteZet = null, legaal = 0;
      for (const m of ordenen(st, st.pseudo(), t?.m, ply)) {
        st.zet(m); if (st.aangevallen(st.kon[wie], 1 - wie)) { st.neemTerug(); continue; }
        legaal++;
        let v;
        if (legaal > 1) { v = -zoek(st, d - 1, -a - 1, -a, ply + 1); if (v > a && v < b) v = -zoek(st, d - 1, -b, -a, ply + 1); }
        else v = -zoek(st, d - 1, -b, -a, ply + 1);
        st.neemTerug();
        if (gestopt) return 0;
        if (v > beste) { beste = v; besteZet = m; }
        if (v > a) a = v;
        if (a >= b) { if (!m.sl) { killers[ply] = [m, killers[ply]?.[0]]; hist[m.stuk * 128 + m.naar] += d * d; } break; }
      }
      if (!legaal) return sch ? -MAT + ply : 0;
      if (tt.size > 400000) tt.clear();
      tt.set(sl, { d, v: beste, f: beste <= a0 ? 2 : beste >= b ? 1 : 0, m: besteZet });
      return beste;
    }
    /* beste zet: iteratief dieper. ruis (centipion) maakt zwakkere niveaus menselijker. */
    function besteZet(st, { diepte = 4, tijd = 1500, ruis = 0, flater = 0 } = {}) {
      const z = st.zetten(); if (!z.length) return null;
      if (flater && Math.random() < flater) return { zet: z[Math.floor(Math.random() * z.length)], score: 0, diepte: 0 };
      stopTijd = Date.now() + tijd; gestopt = false; knopen = 0;
      let resultaat = { zet: z[0], score: 0, diepte: 0 };
      if (ruis) {
        /* elke zet apart beoordelen (beperkte diepte) en ruis toevoegen */
        const scores = [];
        for (const m of z) { st.zet(m); const v = -zoek(st, Math.max(0, diepte - 1), -MAT - 1, MAT + 1, 1); st.neemTerug(); scores.push(v + (Math.random() * 2 - 1) * ruis); if (gestopt) break; }
        let bi = 0; scores.forEach((v, i) => { if (v > scores[bi]) bi = i; });
        return { zet: z[bi], score: scores[bi], diepte };
      }
      for (let d = 1; d <= diepte; d++) {
        let a = -MAT - 1, beste = -Infinity, bz = null;
        const t = tt.get(st.sleutel());
        for (const m of ordenen(st, z.slice(), t?.m, 0)) {
          st.zet(m); const v = -zoek(st, d - 1, -MAT - 1, -a, 1); st.neemTerug();
          if (gestopt) break;
          if (v > beste) { beste = v; bz = m; } if (v > a) a = v;
        }
        if (gestopt && !bz) break;
        if (bz) { resultaat = { zet: bz, score: beste, diepte: d }; tt.set(st.sleutel(), { d, v: beste, f: 0, m: bz }); }
        if (gestopt || Math.abs(beste) > MAT - 1000) break;
      }
      return resultaat;
    }
    return { besteZet, rust: st => rust(st, -MAT, MAT, 0), zoek: (st, d) => { stopTijd = Infinity; gestopt = false; return zoek(st, d, -MAT - 1, MAT + 1, 0); }, knopen: () => knopen };
  }

  /* ---------- mat in n ---------- */
  /* kan de speler aan zet mat geven in hoogstens n zetten (tegen elke verdediging)? */
  function matIn(st, n) {
    const wie = st.kant;
    for (const m of st.pseudo()) {
      st.zet(m);
      if (st.aangevallen(st.kon[wie], 1 - wie)) { st.neemTerug(); continue; }
      const ok = verliest(st, n - 1); st.neemTerug();
      if (ok) return m;
    }
    return null;
  }
  /* staat de speler aan zet mat, of mat binnen n (eigen) zetten van de tegenstander, wat hij ook doet? */
  function verliest(st, n) {
    const wie = st.kant; let legaal = 0;
    for (const m of st.pseudo()) {
      st.zet(m);
      if (st.aangevallen(st.kon[wie], 1 - wie)) { st.neemTerug(); continue; }
      legaal++;
      const ok = n > 0 && matIn(st, n); st.neemTerug();
      if (!ok) return false;
    }
    return legaal ? true : st.schaak();
  }
  /* alle zetten die mat in hoogstens n forceren */
  function matZetten(st, n) {
    const uit = [];
    for (const m of st.zetten()) { st.zet(m); if (verliest(st, n - 1)) uit.push(m); st.neemTerug(); }
    return uit;
  }
  /* verdediger: kies de zet die het mat het langst uitstelt */
  function langsteVerdediging(st, max) {
    const z = st.zetten(); if (!z.length) return null;
    let beste = [], besteN = -1;
    for (const m of z) {
      st.zet(m);
      let n = 1; while (n <= max && !matIn(st, n)) n++;
      st.neemTerug();
      if (n > besteN) { besteN = n; beste = [m]; } else if (n === besteN) beste.push(m);
    }
    return beste[Math.floor(Math.random() * beste.length)];
  }

  /* ---------- willekeurige, geldige stelling (wit aan zet) ----------
     wit/zwart: lijst van letters zonder koning, bv. ['Q','R','P']. kRij: toegelaten rijen voor de zwarte koning (0-7). */
  function willekeurig({ wit = [], zwart = [], kRij = null, kKol = null, rand = Math.random } = {}) {
    const r = n => Math.floor(rand() * n);
    for (let poging = 0; poging < 200; poging++) {
      const b = Array(64).fill(null), vrij = () => { let i; do i = r(64); while (b[i]); return i; };
      const zk = (() => { let i; do i = (kRij ? kRij[r(kRij.length)] : r(8)) * 8 + (kKol ? kKol[r(kKol.length)] : r(8)); while (b[i]); return i; })();
      b[zk] = 'k';
      let wk; do wk = vrij(); while (Math.abs((wk >> 3) - (zk >> 3)) <= 1 && Math.abs((wk & 7) - (zk & 7)) <= 1);
      b[wk] = 'K';
      let ok = true;
      for (const [lijst, hoofd] of [[wit, true], [zwart, false]]) for (const c of lijst) {
        let i, n = 0; do { i = vrij(); n++; } while (c.toUpperCase() === 'P' && ((i >> 3) === 0 || (i >> 3) === 7) && n < 50);
        if (c.toUpperCase() === 'P' && ((i >> 3) === 0 || (i >> 3) === 7)) { ok = false; break; }
        b[i] = hoofd ? c.toUpperCase() : c.toLowerCase();
      }
      if (!ok) continue;
      let fen = '';
      for (let rij = 7; rij >= 0; rij--) { let leeg = 0; for (let k = 0; k < 8; k++) { const c = b[rij * 8 + k]; if (!c) { leeg++; continue; } if (leeg) { fen += leeg; leeg = 0; } fen += c; } if (leeg) fen += leeg; if (rij) fen += '/'; }
      const st = new Stelling(fen + ' w - - 0 1');
      if (st.schaak(1)) continue;          /* zwart mag niet schaak staan als wit aan zet is */
      return st;
    }
    return null;
  }
  /* materiaal-ruil: wat wint de speler aan zet als er alleen geslagen wordt? (statische ruilberekening via rustzoeken op materiaal) */
  function matQ(st, a, b) {
    const sp = st.materiaal(st.kant) - st.materiaal(1 - st.kant);
    if (sp >= b) return sp; if (sp > a) a = sp;
    const wie = st.kant;
    const z = st.pseudo(true).sort((x, y) => WAARDE[soort(y.sl)] - WAARDE[soort(x.sl)]);
    for (const m of z) { st.zet(m); if (st.aangevallen(st.kon[wie], 1 - wie)) { st.neemTerug(); continue; } const v = -matQ(st, -b, -a); st.neemTerug(); if (v >= b) return v; if (v > a) a = v; }
    return a;
  }
  /* materiaalwinst van zet m voor de speler aan zet (na de beste ruilreeks) */
  function ruilWinst(st, m) {
    const voor = st.materiaal(st.kant) - st.materiaal(1 - st.kant);
    st.zet(m); const na = -matQ(st, -1e6, 1e6); st.neemTerug();
    return na - voor;
  }
  const uci = m => vakNaam(m.van) + vakNaam(m.naar) + (m.promo ? 'nbrq'[soort(m.promo) - 2] : '');
  const vanUci = (st, u) => st.zetten().find(m => uci(m) === u) || null;

  return { Stelling, perft, willekeurig, ruilWinst, matQ, uci, vanUci, evalueer, zoeker, matIn, verliest, matZetten, langsteVerdediging, vakNaam, vakVan, kleur, soort, WAARDE, NL, P, N, B, R, Q, K, ZW, MAT };
})();
if (typeof module !== 'undefined') module.exports = SK;
