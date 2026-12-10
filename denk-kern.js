'use strict';
/* ======================= Denkspellen: regels, computerspelers en puzzelgeneratoren (zonder DOM) =======================
   Wordt geladen in de app én in het achtergrondproces (denk-worker.js). Alles hangt onder DK. */
const DK = {};
DK.rnd = n => Math.floor(Math.random() * n);
DK.schud = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ============================ VIER OP EEN RIJ (7 kolommen × 6 rijen) ============================
   b[r*7+k], r = 0 onderaan. 0 leeg, 1 en 2 spelers. */
DK.c4 = (() => {
  const W = 7, H = 6, ORDE = [3, 2, 4, 1, 5, 0, 6];
  const RAMEN = [];
  for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) for (const [dr, dk] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cel = []; for (let i = 0; i < 4; i++) { const rr = r + dr * i, kk = k + dk * i; if (rr < 0 || rr >= H || kk < 0 || kk >= W) break; cel.push(rr * W + kk); }
    if (cel.length === 4) RAMEN.push(cel);
  }
  /* zobrist-sleutels (twee 32-bitgetallen) voor het geheugen van de zoeker */
  let zz = 0x2545F491; const rz = () => { zz ^= zz << 13; zz ^= zz >>> 17; zz ^= zz << 5; return zz | 0; };
  const ZA = [new Int32Array(W * H * 3), new Int32Array(W * H * 3)]; for (let i = 0; i < W * H * 3; i++) { ZA[0][i] = rz(); ZA[1][i] = rz(); }
  const leeg = () => ({ b: new Int8Array(W * H), h: new Int8Array(W), aan: 1, zetten: 0, ha: 0, hb: 0 });
  const kan = (s, k) => s.h[k] < H;
  const zet = (s, k) => { const i = s.h[k] * W + k; s.b[i] = s.aan; s.ha ^= ZA[0][i * 3 + s.aan]; s.hb ^= ZA[1][i * 3 + s.aan]; s.h[k]++; s.aan = 3 - s.aan; s.zetten++; return i; };
  const terug = (s, k) => { s.h[k]--; const i = s.h[k] * W + k; s.ha ^= ZA[0][i * 3 + s.b[i]]; s.hb ^= ZA[1][i * 3 + s.b[i]]; s.b[i] = 0; s.aan = 3 - s.aan; s.zetten--; };
  function vier(s, i) {
    const p = s.b[i], r = Math.floor(i / W), k = i % W;
    for (const [dr, dk] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      let n = 1;
      for (const t of [1, -1]) { let rr = r + dr * t, kk = k + dk * t; while (rr >= 0 && rr < H && kk >= 0 && kk < W && s.b[rr * W + kk] === p) { n++; rr += dr * t; kk += dk * t; } }
      if (n >= 4) return true;
    }
    return false;
  }
  function vierCellen(s, i) {
    const p = s.b[i], r = Math.floor(i / W), k = i % W;
    for (const [dr, dk] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const c = [i];
      for (const t of [1, -1]) { let rr = r + dr * t, kk = k + dk * t; while (rr >= 0 && rr < H && kk >= 0 && kk < W && s.b[rr * W + kk] === p) { c.push(rr * W + kk); rr += dr * t; kk += dk * t; } }
      if (c.length >= 4) return c;
    }
    return null;
  }
  function evalueer(s, p) {
    let sc = 0; const q = 3 - p;
    for (const raam of RAMEN) {
      let a = 0, b = 0; for (const i of raam) { if (s.b[i] === p) a++; else if (s.b[i] === q) b++; }
      if (a && b) continue;
      if (a === 3) sc += 50; else if (a === 2) sc += 6; else if (b === 3) sc -= 55; else if (b === 2) sc -= 6;
    }
    for (let r = 0; r < H; r++) { const i = r * W + 3; if (s.b[i] === p) sc += 4; else if (s.b[i] === q) sc -= 4; }
    return sc;
  }
  const WIN = 100000;
  function beste(s, { diepte = 6, tijd = 1500, flater = 0, ruis = 0 } = {}) {
    const zetten = ORDE.filter(k => kan(s, k)); if (!zetten.length) return null;
    /* altijd: meteen winnen als het kan (behalve bij een flater) */
    if (flater && Math.random() < flater) return zetten[DK.rnd(zetten.length)];
    for (const k of zetten) { const i = zet(s, k); const w = vier(s, i); terug(s, k); if (w) return k; }
    const stop = Date.now() + tijd; let knopen = 0, gestopt = false; const tt = new Map();
    function zoek(d, a, b, ply) {
      if (++knopen % 4096 === 0 && Date.now() > stop) gestopt = true;
      if (gestopt) return 0;
      if (s.zetten === W * H) return 0;
      /* kan ik meteen winnen? */
      for (const k of ORDE) if (kan(s, k)) { const i = zet(s, k); const w = vier(s, i); terug(s, k); if (w) return WIN - ply; }
      if (d === 0) return evalueer(s, s.aan);
      const key = (s.ha >>> 0) * 2097152 + (s.hb & 0x1fffff), t = tt.get(key);
      if (t && t.d >= d) { if (t.f === 0) return t.v; if (t.f === 1 && t.v >= b) return t.v; if (t.f === 2 && t.v <= a) return t.v; }
      const a0 = a; let best = -Infinity, bk = -1;
      const orde = t && t.k >= 0 ? [t.k, ...ORDE.filter(k => k !== t.k)] : ORDE;
      for (const k of orde) {
        if (!kan(s, k)) continue;
        zet(s, k); const v = -zoek(d - 1, -b, -a, ply + 1); terug(s, k);
        if (v > best) { best = v; bk = k; } if (v > a) a = v; if (a >= b) break;
      }
      if (!gestopt) { if (tt.size > 600000) tt.clear(); tt.set(key, { d, v: best, k: bk, f: best <= a0 ? 2 : best >= b ? 1 : 0 }); }
      return best;
    }
    let keuze = zetten[0];
    for (let d = 1; d <= diepte; d++) {
      let a = -Infinity, bestK = null; const sc = [];
      for (const k of zetten) {
        const i0 = zet(s, k); const v = vier(s, i0) ? WIN : -zoek(d - 1, -Infinity, ruis ? Infinity : -a, 1); terug(s, k);
        if (gestopt) break;
        const vr = v + (ruis ? (Math.random() * 2 - 1) * ruis : 0);
        sc.push([vr, k]); if (vr > a) { a = vr; bestK = k; }
      }
      if (gestopt) break;
      if (bestK != null) keuze = bestK;
      /* betere zetten eerst bij de volgende iteratie */
      zetten.sort((x, y) => (sc.find(z => z[1] === y)?.[0] ?? -1e9) - (sc.find(z => z[1] === x)?.[0] ?? -1e9));
      if (a >= WIN - 100) break;
    }
    return keuze;
  }
  return { W, H, leeg, kan, zet, terug, vier, vierCellen, beste };
})();

/* ============================ REVERSI (8 × 8) ============================
   b[r*8+k]; 0 leeg, 1 zwart (begint), 2 wit. */
DK.rev = (() => {
  const RICHT = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const GEWICHT = [100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10, 5, -2, 1, 0, 0, 1, -2, 5, 5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2, -2, -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100];
  const start = () => { const b = new Int8Array(64); b[27] = 2; b[36] = 2; b[28] = 1; b[35] = 1; return b; };
  function omdraaien(b, i, p) {
    const r = i >> 3, k = i & 7, q = 3 - p, uit = [];
    if (b[i]) return uit;
    for (const [dr, dk] of RICHT) {
      let rr = r + dr, kk = k + dk; const lijn = [];
      while (rr >= 0 && rr < 8 && kk >= 0 && kk < 8 && b[rr * 8 + kk] === q) { lijn.push(rr * 8 + kk); rr += dr; kk += dk; }
      if (lijn.length && rr >= 0 && rr < 8 && kk >= 0 && kk < 8 && b[rr * 8 + kk] === p) uit.push(...lijn);
    }
    return uit;
  }
  const zetten = (b, p) => { const z = []; for (let i = 0; i < 64; i++) if (!b[i] && omdraaien(b, i, p).length) z.push(i); return z; };
  const doe = (b, i, p) => { const f = omdraaien(b, i, p); b[i] = p; for (const j of f) b[j] = p; return f; };
  const tel = (b, p) => { let n = 0; for (let i = 0; i < 64; i++) if (b[i] === p) n++; return n; };
  function evalueer(b, p) {
    const q = 3 - p; let sc = 0, leeg = 0;
    for (let i = 0; i < 64; i++) { if (b[i] === p) sc += GEWICHT[i]; else if (b[i] === q) sc -= GEWICHT[i]; else leeg++; }
    /* hoekvakjes naast een bezette hoek zijn niet meer gevaarlijk */
    for (const [h, buren] of [[0, [1, 8, 9]], [7, [6, 15, 14]], [56, [57, 48, 49]], [63, [62, 55, 54]]]) if (b[h]) for (const n of buren) { if (b[n] === p) sc -= GEWICHT[n]; else if (b[n] === q) sc += GEWICHT[n]; }
    const mob = zetten(b, p).length - zetten(b, q).length;
    sc += mob * (leeg > 20 ? 8 : 4);
    if (leeg < 12) sc += (tel(b, p) - tel(b, q)) * 6;
    return sc;
  }
  function beste(b0, p, { diepte = 4, tijd = 1500, flater = 0, ruis = 0, exact = 0 } = {}) {
    const b = Int8Array.from(b0), z = zetten(b, p); if (!z.length) return null;
    if (flater && Math.random() < flater) return z[DK.rnd(z.length)];
    const stop = Date.now() + tijd; let gestopt = false, knopen = 0;
    const leeg = b.filter(x => !x).length, eind = exact && leeg <= exact;
    function zoek(p, d, a, bb, pas) {
      if (++knopen % 1024 === 0 && Date.now() > stop) gestopt = true;
      if (gestopt) return 0;
      const zz = zetten(b, p);
      if (!zz.length) { if (pas) { const v = tel(b, p) - tel(b, 3 - p); return v > 0 ? 10000 + v : v < 0 ? -10000 + v : 0; } return -zoek(3 - p, d, -bb, -a, true); }
      if (d === 0) return eind ? (tel(b, p) - tel(b, 3 - p)) : evalueer(b, p);
      zz.sort((x, y) => GEWICHT[y] - GEWICHT[x]);
      let best = -Infinity;
      for (const i of zz) { const f = doe(b, i, p); const v = -zoek(3 - p, d - 1, -bb, -a, false); b[i] = 0; for (const j of f) b[j] = 3 - p; if (v > best) best = v; if (v > a) a = v; if (a >= bb) break; }
      return best;
    }
    let keuze = z[0];
    for (let d = 1; d <= (eind ? leeg : diepte); d++) {
      let a = -Infinity, bk = null;
      for (const i of z) { const f = doe(b, i, p); let v = -zoek(3 - p, d - 1, -Infinity, -a, false); b[i] = 0; for (const j of f) b[j] = 3 - p; if (gestopt) break; if (ruis) v += (Math.random() * 2 - 1) * ruis; if (v > a) { a = v; bk = i; } }
      if (gestopt) break; if (bk != null) keuze = bk;
      z.sort((x, y) => (x === keuze ? -1 : y === keuze ? 1 : 0));
    }
    return keuze;
  }
  return { start, omdraaien, zetten, doe, tel, beste };
})();

/* ============================ KAMERTJE VERHUREN (R × K kamertjes) ============================
   Lijnen: eerst horizontaal (R+1)*K, dan verticaal R*(K+1). */
DK.kam = (() => {
  function nieuw(R, K) {
    const nH = (R + 1) * K, nV = R * (K + 1), n = nH + nV;
    const hor = (r, k) => r * K + k, ver = (r, k) => nH + r * (K + 1) + k;
    const kanten = []; /* per kamertje zijn 4 lijnen */
    for (let r = 0; r < R; r++) for (let k = 0; k < K; k++) kanten.push([hor(r, k), hor(r + 1, k), ver(r, k), ver(r, k + 1)]);
    const vanLijn = Array.from({ length: n }, () => []);
    kanten.forEach((ks, b) => ks.forEach(l => vanLijn[l].push(b)));
    return { R, K, nH, nV, n, hor, ver, kanten, vanLijn, lijn: new Int8Array(n), eig: new Int8Array(R * K), aan: 1, score: [0, 0, 0] };
  }
  const zijden = (s, b) => s.kanten[b].reduce((a, l) => a + (s.lijn[l] ? 1 : 0), 0);
  const vrij = s => { const z = []; for (let l = 0; l < s.n; l++) if (!s.lijn[l]) z.push(l); return z; };
  /* lijn zetten: geeft de gesloten kamertjes terug; wie een kamertje sluit, mag nog eens */
  function zet(s, l) {
    s.lijn[l] = s.aan; const dicht = [];
    for (const b of s.vanLijn[l]) if (zijden(s, b) === 4) { s.eig[b] = s.aan; s.score[s.aan]++; dicht.push(b); }
    if (!dicht.length) s.aan = 3 - s.aan;
    return dicht;
  }
  const klaar = s => s.score[1] + s.score[2] === s.R * s.K;
  const sluit = (s, l) => s.vanLijn[l].some(b => zijden(s, b) === 3);
  const veilig = (s, l) => !s.vanLijn[l].some(b => zijden(s, b) === 2);
  /* ketens: groepen kamertjes met 2 zijden, verbonden via open lijnen (na het wegnemen van wat al te pakken valt) */
  function ketens(s) {
    const gezien = new Set(), uit = [];
    for (let b = 0; b < s.R * s.K; b++) {
      if (s.eig[b] || gezien.has(b) || zijden(s, b) < 2) continue;
      const groep = [], stapel = [b]; gezien.add(b); let open = 0;
      while (stapel.length) {
        const x = stapel.pop(); groep.push(x);
        for (const l of s.kanten[x]) { if (s.lijn[l]) continue; const ander = s.vanLijn[l].find(y => y !== x); if (ander == null) { open++; continue; } if (!s.eig[ander] && zijden(s, ander) >= 2 && !gezien.has(ander)) { gezien.add(ander); stapel.push(ander); } }
      }
      uit.push({ boxen: groep, lengte: groep.length, cyclus: open === 0 && groep.length >= 4 });
    }
    return uit;
  }
  /* computerzet. niveau 1-5 */
  function beste(s, niveau) {
    const z = vrij(s); if (!z.length) return null;
    const pak = z.filter(l => sluit(s, l));
    const veiligeZetten = z.filter(l => veilig(s, l) && !sluit(s, l));
    if (niveau === 1) { if (pak.length && Math.random() < .7) return pak[DK.rnd(pak.length)]; return z[DK.rnd(z.length)]; }
    if (niveau >= 4 && pak.length && !veiligeZetten.length) {
      /* dubbel aanbieden: laat de laatste 2 kamertjes van een keten liggen als je zo de controle houdt */
      const keuze = dubbelAanbod(s, pak);
      if (keuze != null) return keuze;
    }
    if (pak.length) return pak[0];
    if (veiligeZetten.length) return veiligeZetten[DK.rnd(veiligeZetten.length)];
    if (niveau === 2) return z[DK.rnd(z.length)];
    /* geen veilige zet: geef de kleinste keten weg */
    let besteL = z[0], kleinste = Infinity;
    for (const l of z) { const kopie = kloon(s); zet(kopie, l); kopie.aan = 3 - s.aan; let n = 0; let p; while ((p = vrij(kopie).find(x => sluit(kopie, x))) != null) { zet(kopie, p); n++; } if (n < kleinste) { kleinste = n; besteL = l; } }
    return besteL;
  }
  function kloon(s) { return { ...s, lijn: Int8Array.from(s.lijn), eig: Int8Array.from(s.eig), score: [...s.score] }; }
  function dubbelAanbod(s, pak) {
    /* hoeveel kamertjes zijn nu na elkaar te pakken? */
    const kopie = kloon(s); let n = 0, p;
    while ((p = vrij(kopie).find(x => sluit(kopie, x))) != null) { zet(kopie, p); kopie.aan = s.aan; n++; }
    if (n !== 2) return pak[0];
    /* precies 2 over aan het eind van een keten: loont het om de controle te houden? (nog lange ketens over) */
    const nog = ketens(s).filter(c => !c.boxen.some(b => zijden(s, b) === 3));
    const lang = nog.filter(c => c.lengte >= 3 || c.cyclus);
    if (!lang.length || lang.reduce((a, c) => a + c.lengte, 0) < 3) return pak[0];
    /* dubbel aanbod: speel de verre lijn van het tweede kamertje, zodat de tegenstander 2 kamertjes krijgt en daarna moet openen */
    const doel = pak[0], b0 = s.vanLijn[doel].find(b => zijden(s, b) === 3);
    const buur = s.kanten[b0].map(l => s.lijn[l] ? null : s.vanLijn[l].find(y => y !== b0)).find(x => x != null && !s.eig[x] && zijden(s, x) === 2);
    if (buur == null) return pak[0];
    const verre = s.kanten[buur].find(l => !s.lijn[l] && !s.vanLijn[l].includes(b0));
    return verre ?? pak[0];
  }
  return { nieuw, zet, vrij, klaar, zijden, sluit, veilig, beste, ketens, kloon };
})();

/* ============================ MASTERMIND ============================ */
DK.mm = (() => {
  const score = (code, gok) => {
    let zwart = 0; const a = {}, b = {};
    for (let i = 0; i < code.length; i++) { if (code[i] === gok[i]) zwart++; else { a[code[i]] = (a[code[i]] || 0) + 1; b[gok[i]] = (b[gok[i]] || 0) + 1; } }
    let wit = 0; for (const k in b) wit += Math.min(b[k], a[k] || 0);
    return [zwart, wit];
  };
  function alle(kleuren, plaatsen, dubbel) {
    const uit = [], cur = [];
    const rec = () => { if (cur.length === plaatsen) { uit.push([...cur]); return; } for (let c = 0; c < kleuren; c++) { if (!dubbel && cur.includes(c)) continue; cur.push(c); rec(); cur.pop(); } };
    rec(); return uit;
  }
  const mogelijk = (lijst, pogingen) => lijst.filter(c => pogingen.every(p => { const s = score(c, p.gok); return s[0] === p.zwart && s[1] === p.wit; }));
  const code = (kleuren, plaatsen, dubbel) => { const c = []; while (c.length < plaatsen) { const x = DK.rnd(kleuren); if (dubbel || !c.includes(x)) c.push(x); } return c; };
  return { score, alle, mogelijk, code };
})();

/* ============================ STAPSTENEN ============================
   stenen: { [cel]: { t: 'w' | 'c' | 'p', l: levens (c), paar: cel van de andere paarse (p) } }
   De spin springt naar de eerstvolgende steen in een richting. Bij het VERLATEN verliest een gekleurde steen een leven
   (groen 3 → oranje 2 → rood 1 → weg). Wit blijft. Op een paarse steen beland je meteen op de andere paarse. */
DK.stap = (() => {
  const RICHT = { boven: [0, -1], onder: [0, 1], links: [-1, 0], rechts: [1, 0] };
  function doel(p, pos, levens, dir) {
    const [dx, dy] = RICHT[dir]; let x = pos % p.W + dx, y = Math.floor(pos / p.W) + dy;
    while (x >= 0 && x < p.W && y >= 0 && y < p.H) { const c = y * p.W + x, st = p.stenen[c]; if (st && (st.t !== 'c' || levens[st.i] > 0)) return c; x += dx; y += dy; }
    return -1;
  }
  /* één sprong; geeft nieuwe {pos, levens} of null (in het water) */
  function spring(p, toestand, dir) {
    const d = doel(p, toestand.pos, toestand.levens, dir); if (d < 0) return null;
    const levens = toestand.levens.slice(), hier = p.stenen[toestand.pos];
    if (hier && hier.t === 'c') levens[hier.i]--;
    let pos = d; const st = p.stenen[d]; if (st.t === 'p') pos = st.paar;
    return { pos, levens };
  }
  const klaar = t => t.levens.every(l => l <= 0);
  function los(p, start, max = 250000) {
    const gezien = new Set(); let n = 0; const pad = [];
    const dfs = t => {
      if (klaar(t)) return true;
      if (++n > max) return false;
      const k = t.pos + ':' + t.levens.join('');
      if (gezien.has(k)) return false; gezien.add(k);
      for (const dir of Object.keys(RICHT)) { const t2 = spring(p, t, dir); if (!t2) continue; pad.push(dir); if (dfs(t2)) return true; pad.pop(); if (n > max) return false; }
      return false;
    };
    const ok = dfs(start); return ok ? pad.slice() : null;
  }
  const NIV = {
    1: { W: 5, H: 5, kleur: [5, 0, 0], wit: 1, paars: 0 },
    2: { W: 6, H: 6, kleur: [4, 3, 0], wit: 1, paars: 0 },
    3: { W: 6, H: 6, kleur: [3, 3, 2], wit: 1, paars: 0 },
    4: { W: 6, H: 6, kleur: [3, 3, 2], wit: 1, paars: 1 },
    5: { W: 7, H: 7, kleur: [4, 3, 3], wit: 1, paars: 1 },
  };
  function maak(niveau) {
    const c = NIV[niveau];
    for (let poging = 0; poging < 400; poging++) {
      const vrij = DK.schud([...Array(c.W * c.H).keys()]); const stenen = {}; let i = 0;
      const neem = () => vrij.pop();
      const start = neem(); stenen[start] = { t: 'w' };
      for (let w = 1; w < c.wit; w++) stenen[neem()] = { t: 'w' };
      c.kleur.forEach((aantal, li) => { for (let k = 0; k < aantal; k++) stenen[neem()] = { t: 'c', l: li + 1, i: i++ }; });
      for (let k = 0; k < c.paars; k++) { const a = neem(), b = neem(); stenen[a] = { t: 'p', paar: b }; stenen[b] = { t: 'p', paar: a }; }
      const p = { W: c.W, H: c.H, stenen, start };
      const levens = Object.values(stenen).filter(s => s.t === 'c').sort((x, y) => x.i - y.i).map(s => s.l);
      const opl = los(p, { pos: start, levens });
      if (!opl) continue;
      /* niet te makkelijk: de eerste zet mag niet in elke richting goed zijn */
      const goedEerst = Object.keys(RICHT).filter(dir => { const t2 = spring(p, { pos: start, levens }, dir); return t2 && los(p, t2, 60000); }).length;
      if (goedEerst > 2 && niveau > 1) continue;
      return { ...p, levens, oplossing: opl };
    }
    return null;
  }
  return { RICHT, doel, spring, klaar, los, maak };
})();

/* ============================ PARKEERPUZZEL (6 × 6, rode auto naar de uitgang rechts op rij 3) ============================
   voertuigen: [{ r, k, len, hor }]; 0 = rode auto. Toestand = Int8Array met per voertuig k (horizontaal) of r (verticaal). */
DK.park = (() => {
  const N = 6, RIJ = 2;
  const sleutel = t => t.join(',');
  function bezet(v, t) {
    const b = new Int8Array(36).fill(-1);
    v.forEach((x, i) => { for (let j = 0; j < x.len; j++) { const r = x.hor ? x.r : t[i] + j, k = x.hor ? t[i] + j : x.k; b[r * N + k] = i; } });
    return b;
  }
  function buren(v, t) {
    const b = bezet(v, t), uit = [];
    v.forEach((x, i) => {
      for (const d of [-1, 1]) {
        for (let stap = 1; stap < N; stap++) {
          const nieuw = t[i] + d * stap; if (nieuw < 0 || nieuw + x.len > N) break;
          const cel = d < 0 ? nieuw : nieuw + x.len - 1, r = x.hor ? x.r : cel, k = x.hor ? cel : x.k;
          if (b[r * N + k] !== -1) break;
          const t2 = t.slice(); t2[i] = nieuw; uit.push({ t: t2, i, naar: nieuw });
        }
      }
    });
    return uit;
  }
  const opgelost = t => t[0] === N - 2;
  /* kortste oplossing (breedte-eerst) */
  function los(v, t0, max = 200000) {
    const start = sleutel(t0); if (opgelost(t0)) return [];
    const vorig = new Map([[start, null]]); let rij = [t0];
    while (rij.length && vorig.size < max) {
      const volgende = [];
      for (const t of rij) for (const nb of buren(v, t)) {
        const k = sleutel(nb.t); if (vorig.has(k)) continue;
        vorig.set(k, { van: sleutel(t), i: nb.i, naar: nb.naar });
        if (opgelost(nb.t)) { const pad = []; let x = k; while (vorig.get(x)) { const s = vorig.get(x); pad.unshift({ i: s.i, naar: s.naar }); x = s.van; } return pad; }
        volgende.push(nb.t);
      }
      rij = volgende;
    }
    return null;
  }
  /* willekeurige parking, daarna de moeilijkste stelling uit dezelfde "familie" */
  function maak(aantal, min = 0, max = 99) {
    for (let poging = 0; poging < 300; poging++) {
      const v = [{ r: RIJ, len: 2, hor: true }], t = [DK.rnd(3)];
      const vrij = () => bezet(v, t);
      for (let n = 0; n < 200 && v.length < aantal; n++) {
        const hor = Math.random() < .5, len = Math.random() < (DK.park.truck || .25) ? 3 : 2;
        const r = hor ? DK.rnd(N) : 0, k = hor ? 0 : DK.rnd(N), pos = DK.rnd(N - len + 1);
        if (hor && r === RIJ) continue;
        const x = hor ? { r, len, hor } : { k, len, hor }, b = vrij();
        let ok = true; for (let j = 0; j < len; j++) { const rr = hor ? r : pos + j, kk = hor ? pos + j : k; if (b[rr * N + kk] !== -1) ok = false; }
        if (ok) { v.push(x); t.push(pos); }
      }
      /* hele familie verkennen */
      const fam = new Map([[sleutel(t), t]]); let rij = [t];
      while (rij.length && fam.size < 60000) { const nw = []; for (const x of rij) for (const nb of buren(v, x)) { const k = sleutel(nb.t); if (!fam.has(k)) { fam.set(k, nb.t); nw.push(nb.t); } } rij = nw; }
      if (rij.length) continue;   /* familie te groot om volledig te verkennen: overslaan */
      const doelen = [...fam.values()].filter(opgelost); if (!doelen.length) continue;
      const afst = new Map(doelen.map(d => [sleutel(d), 0])); rij = doelen; let d = 0, verste = doelen;
      while (rij.length) { d++; const nw = []; for (const x of rij) for (const nb of buren(v, x)) { const k = sleutel(nb.t); if (!afst.has(k)) { afst.set(k, d); nw.push(nb.t); } } if (nw.length) verste = nw; rij = nw; }
      const best = d - 1; if (best < min) continue;
      const doel = Math.min(best, max);
      const kand = [...afst.entries()].filter(([, x]) => x === doel).map(([k]) => k.split(',').map(Number));
      const keuze = (doel === best ? verste : kand)[DK.rnd((doel === best ? verste : kand).length)];
      return { v, t: Array.from(keuze), min: doel };
    }
    return null;
  }
  return { N, RIJ, bezet, buren, opgelost, los, maak, sleutel };
})();

/* ============================ MIJNENVEGER ZONDER GOKKEN ============================ */
DK.mijn = (() => {
  function buren(W, H, i) { const x = i % W, y = Math.floor(i / W), uit = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx >= 0 && xx < W && yy >= 0 && yy < H) uit.push(yy * W + xx); } return uit; }
  /* wat volgt logisch uit wat open ligt? geeft { veilig:Set, mijn:Set } */
  function afleiden(W, H, getal, open, gekendMijn = new Set(), totaal = null) {
    const veilig = new Set(), mijn = new Set(gekendMijn);
    let verder = true;
    while (verder) {
      verder = false;
      const regels = [];
      for (const i of open) {
        if (getal[i] <= 0) continue;
        const onbekend = buren(W, H, i).filter(j => !open.has(j) && !mijn.has(j) && !veilig.has(j));
        const m = getal[i] - buren(W, H, i).filter(j => mijn.has(j)).length;
        if (!onbekend.length) continue;
        if (m === 0) { onbekend.forEach(j => veilig.add(j)); verder = true; continue; }
        if (m === onbekend.length) { onbekend.forEach(j => mijn.add(j)); verder = true; continue; }
        regels.push({ cellen: onbekend, m });
      }
      if (verder) continue;
      /* deelverzameling-regel */
      for (const a of regels) for (const b of regels) {
        if (a === b || a.cellen.length >= b.cellen.length) continue;
        if (!a.cellen.every(c => b.cellen.includes(c))) continue;
        const rest = b.cellen.filter(c => !a.cellen.includes(c)), m = b.m - a.m;
        if (m === 0) { rest.forEach(j => veilig.add(j)); verder = true; } else if (m === rest.length) { rest.forEach(j => mijn.add(j)); verder = true; }
      }
      if (verder) continue;
      if (totaal != null) {
        const onbekendAlles = []; for (let i = 0; i < W * H; i++) if (!open.has(i) && !mijn.has(i) && !veilig.has(i)) onbekendAlles.push(i);
        const nog = totaal - mijn.size;
        if (onbekendAlles.length && nog === 0) { onbekendAlles.forEach(j => veilig.add(j)); verder = true; }
        else if (onbekendAlles.length && nog === onbekendAlles.length) { onbekendAlles.forEach(j => mijn.add(j)); verder = true; }
      }
    }
    return { veilig, mijn };
  }
  function openen(W, H, getal, open, i) { const stapel = [i]; while (stapel.length) { const x = stapel.pop(); if (open.has(x)) continue; open.add(x); if (getal[x] === 0) for (const j of buren(W, H, x)) if (!open.has(j)) stapel.push(j); } }
  function maak(W, H, M) {
    const start = Math.floor(H / 2) * W + Math.floor(W / 2), rond = new Set([start, ...buren(W, H, start)]);
    for (let poging = 0; poging < 2000; poging++) {
      const kand = DK.schud([...Array(W * H).keys()].filter(i => !rond.has(i)));
      const mijnen = new Set(kand.slice(0, M)), getal = new Int8Array(W * H);
      for (let i = 0; i < W * H; i++) getal[i] = mijnen.has(i) ? -1 : buren(W, H, i).filter(j => mijnen.has(j)).length;
      const open = new Set(); openen(W, H, getal, open, start);
      let gekend = new Set();
      for (let ronde = 0; ronde < 400; ronde++) {
        const { veilig, mijn } = afleiden(W, H, getal, open, gekend, M);
        gekend = mijn;
        if (!veilig.size) break;
        for (const v of veilig) openen(W, H, getal, open, v);
      }
      if (open.size === W * H - M) return { W, H, M, mijnen: [...mijnen], getal: Array.from(getal), start };
    }
    return null;
  }
  return { buren, afleiden, openen, maak };
})();

/* ============================ SOKOBAN ============================
   Standaardnotatie: # muur, spatie vloer, . doel, $ kist, * kist op doel, @ speler, + speler op doel. */
DK.sok = (() => {
  const RICHT = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  function lees(tekst) {
    const rijen = tekst.split('|'), H = rijen.length, W = Math.max(...rijen.map(r => r.length));
    const muur = new Uint8Array(W * H), doel = new Uint8Array(W * H), kisten = []; let speler = -1;
    rijen.forEach((r, y) => { for (let x = 0; x < W; x++) { const c = r[x] || ' ', i = y * W + x; if (c === '#') muur[i] = 1; if (c === '.' || c === '*' || c === '+') doel[i] = 1; if (c === '$' || c === '*') kisten.push(i); if (c === '@' || c === '+') speler = i; } });
    /* buiten de muren: ook muur */
    const binnen = new Uint8Array(W * H), stapel = [speler]; binnen[speler] = 1;
    while (stapel.length) { const i = stapel.pop(); for (const [dx, dy] of RICHT) { const x = i % W + dx, y = Math.floor(i / W) + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const j = y * W + x; if (!muur[j] && !binnen[j]) { binnen[j] = 1; stapel.push(j); } } }
    for (let i = 0; i < W * H; i++) if (!binnen[i]) muur[i] = 1;
    return { W, H, muur, doel, kisten: kisten.sort((a, b) => a - b), speler };
  }
  function schrijf(p, kisten, speler) {
    const set = new Set(kisten), rijen = [];
    for (let y = 0; y < p.H; y++) { let r = ''; for (let x = 0; x < p.W; x++) { const i = y * p.W + x; r += p.muur[i] ? '#' : set.has(i) ? (p.doel[i] ? '*' : '$') : i === speler ? (p.doel[i] ? '+' : '@') : p.doel[i] ? '.' : ' '; } rijen.push(r.replace(/\s+$/, '')); }
    return rijen.join('|');
  }
  /* waar kan de speler komen zonder kisten te verschuiven? */
  function bereik(p, kisten, speler) {
    const set = new Set(kisten), gezien = new Uint8Array(p.W * p.H), stapel = [speler]; gezien[speler] = 1; let min = speler;
    while (stapel.length) { const i = stapel.pop(); if (i < min) min = i; for (const [dx, dy] of RICHT) { const x = i % p.W + dx, y = Math.floor(i / p.W) + dy; if (x < 0 || y < 0 || x >= p.W || y >= p.H) continue; const j = y * p.W + x; if (!p.muur[j] && !set.has(j) && !gezien[j]) { gezien[j] = 1; stapel.push(j); } } }
    return { gezien, min };
  }
  /* dode vakjes: een kist die daar staat, krijg je nooit meer op een doel (eenvoudige test: hoek zonder doel) */
  function dood(p) {
    const d = new Uint8Array(p.W * p.H);
    for (let i = 0; i < p.W * p.H; i++) {
      if (p.muur[i] || p.doel[i]) continue;
      const m = ([dx, dy]) => { const x = i % p.W + dx, y = Math.floor(i / p.W) + dy; return x < 0 || y < 0 || x >= p.W || y >= p.H || p.muur[y * p.W + x]; };
      const [b, o, l, r] = RICHT.map(m);
      if ((b || o) && (l || r)) d[i] = 1;
    }
    return d;
  }
  /* kortste oplossing in duwen (breedte-eerst). Geeft lijst van duwen { kist, dir } */
  function los(p, kisten0, speler0, max = 400000) {
    const dd = dood(p);
    const key = (k, s) => k.join(',') + '|' + s;
    const b0 = bereik(p, kisten0, speler0), k0 = key(kisten0, b0.min);
    const vorig = new Map([[k0, null]]); let rij = [{ k: kisten0, s: speler0 }];
    const klaar = k => k.every(i => p.doel[i]);
    if (klaar(kisten0)) return [];
    while (rij.length && vorig.size < max) {
      const nw = [];
      for (const st of rij) {
        const { gezien } = bereik(p, st.k, st.s), set = new Set(st.k);
        for (const kist of st.k) for (let d = 0; d < 4; d++) {
          const [dx, dy] = RICHT[d], kx = kist % p.W, ky = Math.floor(kist / p.W);
          const achter = (ky - dy) * p.W + (kx - dx), voor = (ky + dy) * p.W + (kx + dx);
          if (kx - dx < 0 || ky - dy < 0 || kx + dx >= p.W || ky + dy >= p.H) continue;
          if (!gezien[achter] || p.muur[voor] || set.has(voor) || dd[voor]) continue;
          const k2 = st.k.map(x => x === kist ? voor : x).sort((a, b) => a - b);
          const b2 = bereik(p, k2, kist), kk = key(k2, b2.min);
          if (vorig.has(kk)) continue;
          vorig.set(kk, { van: key(st.k, bereik(p, st.k, st.s).min), kist, d, kisten: k2, speler: kist });
          if (klaar(k2)) { const pad = []; let x = kk; while (vorig.get(x)) { const v = vorig.get(x); pad.unshift({ kist: v.kist, dir: v.d }); x = v.van; } return pad; }
          nw.push({ k: k2, s: kist });
        }
      }
      rij = nw;
    }
    return null;
  }
  /* kortste looppad voor de speler (lijst van richtingen) */
  function loop(p, kisten, van, naar) {
    if (van === naar) return [];
    const set = new Set(kisten), vorig = new Map([[van, null]]), rij = [van];
    while (rij.length) { const i = rij.shift(); for (let d = 0; d < 4; d++) { const [dx, dy] = RICHT[d], x = i % p.W + dx, y = Math.floor(i / p.W) + dy; if (x < 0 || y < 0 || x >= p.W || y >= p.H) continue; const j = y * p.W + x; if (p.muur[j] || set.has(j) || vorig.has(j)) continue; vorig.set(j, { i, d }); if (j === naar) { const pad = []; let x2 = j; while (vorig.get(x2)) { pad.unshift(vorig.get(x2).d); x2 = vorig.get(x2).i; } return pad; } rij.push(j); } }
    return null;
  }
  /* generator: kamer met doelen; vanuit de opgeloste stelling achterwaarts (trekken) alle stellingen
     berekenen. De verste stelling is de moeilijkste: het aantal trekken = het minimum aantal duwen. */
  function maak(W, H, aantal, minDuw, muren = .14, max = 250000) {
    for (let poging = 0; poging < 60; poging++) {
      const muur = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) { const x = i % W, y = Math.floor(i / W); if (!x || !y || x === W - 1 || y === H - 1 || Math.random() < muren) muur[i] = 1; }
      const vloer = [...Array(W * H).keys()].filter(i => !muur[i]);
      if (vloer.length < aantal * 3 + 8) continue;
      const p = { W, H, muur, doel: new Uint8Array(W * H) };
      const r0 = bereik(p, [], vloer[0]); if (vloer.some(i => !r0.gezien[i])) continue;
      const doelen = DK.schud(vloer.slice()).slice(0, aantal); doelen.forEach(i => p.doel[i] = 1);
      const kisten0 = doelen.slice().sort((a, b) => a - b);
      /* startpunten: kisten op de doelen, speler in elk afzonderlijk gebied */
      const sleutelS = (k, min) => k.join(',') + '|' + min;
      const afst = new Map(); let rij = [];
      for (const v of vloer) { if (kisten0.includes(v)) continue; const b = bereik(p, kisten0, v); const k = sleutelS(kisten0, b.min); if (!afst.has(k)) { afst.set(k, 0); rij.push({ k: kisten0, s: v }); } }
      let d = 0, verste = rij;
      while (rij.length && afst.size < max) {
        d++; const nw = [];
        for (const st of rij) {
          const { gezien } = bereik(p, st.k, st.s), set = new Set(st.k);
          for (const kist of st.k) for (const [dx, dy] of RICHT) {
            const kx = kist % W, ky = Math.floor(kist / W), staan = (ky + dy) * W + kx + dx, achter = (ky + 2 * dy) * W + kx + 2 * dx;
            if (kx + 2 * dx < 0 || ky + 2 * dy < 0 || kx + 2 * dx >= W || ky + 2 * dy >= H) continue;
            if (!gezien[staan] || muur[achter] || set.has(achter)) continue;
            const k2 = st.k.map(x => x === kist ? staan : x).sort((a, b) => a - b);
            const kk = sleutelS(k2, bereik(p, k2, achter).min);
            if (afst.has(kk)) continue; afst.set(kk, d); nw.push({ k: k2, s: achter });
          }
        }
        if (nw.length) verste = nw; else d--;
        rij = nw;
      }
      if (rij.length) continue;            /* niet volledig verkend */
      const kand = verste.filter(st => !st.k.some(i => p.doel[i]));
      if (d < minDuw || !kand.length) continue;
      const keuze = kand[DK.rnd(kand.length)];
      return { tekst: schrijf(p, keuze.k, keuze.s), duwen: d };
    }
    return null;
  }
  return { RICHT, lees, schrijf, bereik, los, loop, maak, dood };
})();

/* ============================ DAMMEN (internationaal, 10 × 10) ============================
   Vakjes 1-50 zoals op een dambord (1 = bovenaan, zwart). b[1..50]: 0 leeg, 1 witte schijf, 2 witte dam, 3 zwarte schijf, 4 zwarte dam.
   Wit (onderaan, 31-50) begint. Slaan is verplicht; de meerslag (meeste stukken) gaat voor; de dam vliegt. */
DK.dam = (() => {
  const RC = n => { const r = Math.floor((n - 1) / 5), c = r % 2 === 0 ? 2 * ((n - 1) % 5) + 1 : 2 * ((n - 1) % 5); return [r, c]; };
  const NR = (r, c) => (r < 0 || r > 9 || c < 0 || c > 9 || (r + c) % 2 === 0) ? 0 : r * 5 + Math.floor(c / 2) + 1;
  const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const NB = Array.from({ length: 51 }, (_, n) => n ? DIRS.map(([dr, dc]) => { const [r, c] = RC(n); return NR(r + dr, c + dc); }) : [0, 0, 0, 0]);
  const kleur = p => p ? (p <= 2 ? 0 : 1) : -1, isDam = p => p === 2 || p === 4;
  /* zobrist */
  let zz = 0x6A09E667; const rz = () => { zz ^= zz << 13; zz ^= zz >>> 17; zz ^= zz << 5; return zz | 0; };
  const ZA = Array.from({ length: 2 }, () => Int32Array.from({ length: 5 * 51 }, rz)), ZS = [rz(), rz()];
  function start() { const b = new Int8Array(51); for (let i = 1; i <= 20; i++) b[i] = 3; for (let i = 31; i <= 50; i++) b[i] = 1; return nieuw(b, 0); }
  function nieuw(b, aan) { const s = { b, aan, stil: 0, hist: [] }; herbereken(s); s.hist.push(sleutel(s)); return s; }
  function herbereken(s) { let a = 0, c = 0; for (let i = 1; i <= 50; i++) if (s.b[i]) { a ^= ZA[0][s.b[i] * 51 + i]; c ^= ZA[1][s.b[i] * 51 + i]; } if (s.aan) { a ^= ZS[0]; c ^= ZS[1]; } s.ha = a; s.hb = c; }
  const sleutel = s => (s.ha >>> 0) * 2097152 + (s.hb & 0x1fffff);
  /* alle slagzetten van één stuk (diepte-eerst) */
  function slagen(s, van) {
    const b = s.b, p = b[van], ik = kleur(p), dam = isDam(p), uit = [];
    const geslagen = [];
    const dfs = (pos, pad) => {
      let verder = false;
      for (let d = 0; d < 4; d++) {
        if (!dam) {
          const n1 = NB[pos][d]; if (!n1) continue;
          const q = b[n1]; if (!q || kleur(q) === ik || geslagen.includes(n1)) continue;
          const n2 = NB[n1][d]; if (!n2 || (b[n2] && n2 !== van)) continue;
          geslagen.push(n1); dfs(n2, [...pad, n2]); geslagen.pop(); verder = true;
        } else {
          let n = NB[pos][d];
          while (n && (!b[n] || n === van)) n = NB[n][d];
          if (!n || kleur(b[n]) === ik || geslagen.includes(n)) continue;
          let land = NB[n][d];
          if (!land || (b[land] && land !== van)) continue;
          geslagen.push(n);
          while (land && (!b[land] || land === van)) { dfs(land, [...pad, land]); land = NB[land][d]; }
          geslagen.pop(); verder = true;
        }
      }
      if (!verder && geslagen.length) uit.push({ van, naar: pos, sl: [...geslagen], pad });
    };
    dfs(van, [van]);
    return uit;
  }
  function zetten(s) {
    const b = s.b, ik = s.aan; let sl = [];
    for (let i = 1; i <= 50; i++) if (b[i] && kleur(b[i]) === ik) sl.push(...slagen(s, i));
    if (sl.length) {
      const max = Math.max(...sl.map(z => z.sl.length));
      const gezien = new Set();
      return sl.filter(z => z.sl.length === max).filter(z => { const k = z.van + '-' + z.naar + ':' + [...z.sl].sort((a, c) => a - c).join(','); if (gezien.has(k)) return false; gezien.add(k); return true; }).map(z => ({ ...z, promo: promoveert(b[z.van], z.naar) }));
    }
    const uit = [];
    for (let i = 1; i <= 50; i++) {
      const p = b[i]; if (!p || kleur(p) !== ik) continue;
      if (isDam(p)) { for (let d = 0; d < 4; d++) { let n = NB[i][d]; while (n && !b[n]) { uit.push({ van: i, naar: n, sl: [], promo: false }); n = NB[n][d]; } } }
      else for (const d of ik === 0 ? [0, 1] : [2, 3]) { const n = NB[i][d]; if (n && !b[n]) uit.push({ van: i, naar: n, sl: [], promo: promoveert(p, n) }); }
    }
    return uit;
  }
  const promoveert = (p, naar) => (p === 1 && naar <= 5) || (p === 3 && naar >= 46);
  function zet(s, m) {
    const b = s.b, p = b[m.van], x = (q, i) => { s.ha ^= ZA[0][q * 51 + i]; s.hb ^= ZA[1][q * 51 + i]; };
    m.stuk = p; m.slStukken = m.sl.map(i => b[i]); m.oudStil = s.stil;
    x(p, m.van); b[m.van] = 0;
    for (const i of m.sl) { x(b[i], i); b[i] = 0; }
    const nieuwP = m.promo ? p + 1 : p; b[m.naar] = nieuwP; x(nieuwP, m.naar);
    s.stil = m.sl.length || !isDam(p) ? 0 : s.stil + 1;
    s.aan = 1 - s.aan; s.ha ^= ZS[0]; s.hb ^= ZS[1];
    s.hist.push(sleutel(s));
  }
  function terug(s, m) {
    const b = s.b, x = (q, i) => { s.ha ^= ZA[0][q * 51 + i]; s.hb ^= ZA[1][q * 51 + i]; };
    s.hist.pop(); s.aan = 1 - s.aan; s.ha ^= ZS[0]; s.hb ^= ZS[1];
    x(b[m.naar], m.naar); b[m.naar] = 0;
    m.sl.forEach((i, k) => { b[i] = m.slStukken[k]; x(b[i], i); });
    b[m.van] = m.stuk; x(m.stuk, m.van); s.stil = m.oudStil;
  }
  function perft(s, d) { if (!d) return 1; let n = 0; for (const m of zetten(s)) { zet(s, m); n += perft(s, d - 1); terug(s, m); } return n; }
  const notatie = m => m.van + (m.sl.length ? 'x' : '-') + m.naar;
  const herhaling = s => { const k = s.hist[s.hist.length - 1]; let c = 0; for (let i = s.hist.length - 1; i >= 0; i -= 2) if (s.hist[i] === k) c++; return c >= 3; };
  /* stand: 'verloren' (wie aan zet is), 'remise' of null */
  function stand(s) { if (!zetten(s).length) return 'verloren'; if (s.stil >= 50 || herhaling(s)) return 'remise'; return null; }
  function evalueer(s) {
    const b = s.b; let sc = [0, 0], st = [0, 0];
    for (let i = 1; i <= 50; i++) {
      const p = b[i]; if (!p) continue; const k = kleur(p), [r, c] = RC(i);
      st[k]++;
      if (isDam(p)) { sc[k] += 330; continue; }
      const voor = k === 0 ? 9 - r : r;                  /* hoe ver gevorderd */
      sc[k] += 100 + voor * 3 + (c >= 3 && c <= 6 ? 6 : 0) + (c === 0 || c === 9 ? -4 : 0);
      if ((k === 0 && r === 9) || (k === 1 && r === 0)) sc[k] += 8;   /* achterste rij bewaakt tegen dammen */
    }
    const w = sc[0] - sc[1];
    return s.aan === 0 ? w : -w;
  }
  const WIN = 100000;
  function beste(s0, { diepte = 6, tijd = 1500, flater = 0, ruis = 0 } = {}) {
    const s = { ...s0, b: Int8Array.from(s0.b), hist: [...s0.hist] };
    const z = zetten(s); if (!z.length) return null;
    if (z.length === 1) return z[0];
    if (flater && Math.random() < flater) return z[DK.rnd(z.length)];
    const stop = Date.now() + tijd; let gestopt = false, knopen = 0; const tt = new Map();
    function zoek(d, a, bb, ply) {
      if (++knopen % 2048 === 0 && Date.now() > stop) gestopt = true;
      if (gestopt) return 0;
      if (ply && (s.stil >= 50 || herhaling(s))) return 0;
      const zz = zetten(s);
      if (!zz.length) return -WIN + ply;
      const slaan = zz[0].sl.length > 0;
      if (d <= 0 && !slaan) return evalueer(s);
      if (d <= 0 && ply > 30) return evalueer(s);
      const key = sleutel(s), t = tt.get(key);
      if (t && t.d >= d) { if (t.f === 0) return t.v; if (t.f === 1 && t.v >= bb) return t.v; if (t.f === 2 && t.v <= a) return t.v; }
      if (t?.m) { const i = zz.findIndex(m => m.van === t.m.van && m.naar === t.m.naar); if (i > 0) zz.unshift(zz.splice(i, 1)[0]); }
      const a0 = a; let best = -Infinity, bm = null;
      for (const m of zz) {
        zet(s, m); const v = -zoek(d - 1, -bb, -a, ply + 1); terug(s, m);
        if (gestopt) return 0;
        if (v > best) { best = v; bm = m; } if (v > a) a = v; if (a >= bb) break;
      }
      if (tt.size > 400000) tt.clear();
      tt.set(key, { d, v: best, m: bm, f: best <= a0 ? 2 : best >= bb ? 1 : 0 });
      return best;
    }
    let keuze = z[0];
    for (let d = 1; d <= diepte; d++) {
      let a = -Infinity, bm = null;
      for (const m of z) {
        zet(s, m); let v = -zoek(d - 1, -Infinity, ruis ? Infinity : -a, 1); terug(s, m);
        if (gestopt) break;
        if (ruis) v += (Math.random() * 2 - 1) * ruis;
        if (v > a) { a = v; bm = m; }
      }
      if (gestopt) break;
      if (bm) { keuze = bm; z.splice(z.indexOf(bm), 1); z.unshift(bm); }
      if (a >= WIN - 200) break;
    }
    return keuze;
  }
  return { RC, NR, NB, start, nieuw, zetten, zet, terug, perft, notatie, stand, beste, kleur, isDam, sleutel };
})();

/* ---------- taken voor het achtergrondproces (ook rechtstreeks bruikbaar) ---------- */
function DK_TAAK({ taak, d }) {
  switch (taak) {
    case 'c4': { const s = DK.c4.leeg(); for (const k of d.zetten) DK.c4.zet(s, k); return DK.c4.beste(s, d.opties); }
    case 'rev': return DK.rev.beste(Int8Array.from(d.b), d.p, d.opties);
    case 'dam': { const s = DK.dam.nieuw(Int8Array.from(d.b), d.aan); s.stil = d.stil || 0; s.hist = d.hist || s.hist; const m = DK.dam.beste(s, d.opties); return m && { van: m.van, naar: m.naar, sl: m.sl }; }
    case 'park': return DK.park.los(d.v, d.t);
    case 'sok': { const p = DK.sok.lees(d.tekst); return DK.sok.los(p, p.kisten, p.speler, 300000); }
  }
  return null;
}

if (typeof module !== 'undefined') module.exports = DK;
