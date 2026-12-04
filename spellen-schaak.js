'use strict';
/* ======================= SCHAKEN: puzzels per niveau en spelen tegen de computer ======================= */

/* ---------- de computer denkt in een achtergrondproces (met terugval als dat niet kan) ---------- */
const Denker = (() => {
  let w = null, id = 0; const wacht = new Map(); let lokaleZoeker = null;
  const maak = () => {
    try {
      w = new Worker('schaak-worker.js');
      w.onmessage = e => { const f = wacht.get(e.data.id); wacht.delete(e.data.id); if (f) f(e.data.r); };
      w.onerror = () => { const oud = [...wacht.values()]; wacht.clear(); w = false; oud.forEach(f => f(null)); };
    } catch { w = false; }
  };
  const lokaal = ({ taak, fen, zetten, opties, n }) => {
    lokaleZoeker = lokaleZoeker || SK.zoeker();
    const st = new SK.Stelling(fen); for (const u of zetten || []) { const m = SK.vanUci(st, u); if (m) st.zet(m); }
    if (taak === 'beste') { const b = lokaleZoeker.besteZet(st, { ...opties, tijd: Math.min(opties?.tijd || 800, 800) }); return b && { uci: SK.uci(b.zet), score: b.score }; }
    if (taak === 'verliest') return SK.verliest(st, n);
    if (taak === 'verdedig') { const m = SK.langsteVerdediging(st, n); return m && SK.uci(m); }
    if (taak === 'matzetten') return SK.matZetten(st, n).map(SK.uci);
    if (taak === 'lijn') { const uit = []; for (let i = 0; i < (n || 3); i++) { if (!st.heeftZet()) break; const b = lokaleZoeker.besteZet(st, { diepte: 3, tijd: 300 }); if (!b) break; uit.push(SK.uci(b.zet)); st.zet(b.zet); } return uit; }
    return null;
  };
  return {
    vraag(data) {
      if (w === null) maak();
      if (!w) return new Promise(r => setTimeout(() => { try { r(lokaal(data)); } catch { r(null); } }, 20));
      return new Promise(r => { const i = ++id; wacht.set(i, r); w.postMessage({ ...data, id: i }); });
    },
    stop() { if (w) { w.terminate(); w = null; } const oud = [...wacht.values()]; wacht.clear(); oud.forEach(f => f(undefined)); },
  };
})();

/* ---------- het bord ---------- */
const STUKTEKEN = { 1: '♟', 2: '♞', 3: '♝', 4: '♜', 5: '♛', 6: '♚' };
const STUKNAAM = { 1: 'pion', 2: 'paard', 3: 'loper', 4: 'toren', 5: 'dame', 6: 'koning' };
/* opties: { st, kant: 0|1 (onderaan), magZetten: m => bool, opZet(m), sterren:Set, blokken:Set } */
function schaakbord(opties) {
  const o = { kant: 0, ...opties };
  let gekozen = -1, laatste = null, accent = new Set(), pijl = null, slot = false;
  const el = U.el('div', { class: 'sb' + (o.klein ? ' klein' : '') });
  const promoKeuze = (zetten, klaar) => {
    const wie = SK.kleur(zetten[0].stuk);
    const dlg = U.el('div', { class: 'sb-promo' }, U.el('p', {}, 'Promotie! Kies je nieuwe stuk:'), U.el('div', {}, [SK.Q, SK.R, SK.B, SK.N].map(t => {
      const m = zetten.find(z => SK.soort(z.promo) === t);
      return U.el('button', { type: 'button', class: 'sb-promo-knop', title: STUKNAAM[t], onclick: () => { dlg.remove(); klaar(m); } }, U.el('span', { class: 'sb-stuk ' + (wie ? 'z' : 'w') }, STUKTEKEN[t] + '︎'));
    })));
    el.append(dlg);
  };
  const teken = () => {
    const st = o.st, z = gekozen >= 0 ? st.zetten().filter(m => m.van === gekozen) : [];
    const doelen = new Set(z.map(m => m.naar));
    const schaakVak = st.schaak() ? st.kon[st.kant] : -1;
    const vakken = [];
    for (let i = 0; i < 64; i++) {
      const rij = o.kant ? i >> 3 : 7 - (i >> 3), kol = o.kant ? 7 - (i & 7) : i & 7, s = rij * 16 + kol, p = st.b[s];
      const cls = ['sb-vak', (rij + kol) % 2 ? 'sb-l' : 'sb-d'];
      if (laatste && (s === laatste.van || s === laatste.naar)) cls.push('laatst');
      if (s === gekozen) cls.push('gekozen');
      if (s === schaakVak) cls.push('schaak');
      if (accent.has(s)) cls.push('accent');
      if (pijl && (s === pijl.van || s === pijl.naar)) cls.push('tip');
      const v = U.el('button', { type: 'button', class: cls.join(' '), 'data-vak': SK.vakNaam(s), 'aria-label': SK.vakNaam(s) + (p ? ' ' + (SK.kleur(p) ? 'zwarte ' : 'witte ') + STUKNAAM[SK.soort(p)] : ''), onclick: () => klik(s) },
        p ? U.el('span', { class: 'sb-stuk ' + (SK.kleur(p) ? 'z' : 'w') }, STUKTEKEN[SK.soort(p)] + '︎') : null,
        o.sterren?.has(s) ? U.el('span', { class: 'sb-ster' }, '⭐') : null,
        o.blokken?.has(s) ? U.el('span', { class: 'sb-blok' }, '🪨') : null,
        doelen.has(s) ? U.el('span', { class: p ? 'sb-slag' : 'sb-punt' }) : null,
        kol === (o.kant ? 7 : 0) ? U.el('span', { class: 'sb-coord r' }, String(rij + 1)) : null,
        rij === (o.kant ? 7 : 0) ? U.el('span', { class: 'sb-coord k' }, 'abcdefgh'[kol]) : null);
      vakken.push(v);
    }
    el.replaceChildren(...vakken);
  };
  const klik = s => {
    if (slot) return;
    if (o.klikVak && o.klikVak(s) === false) return;
    const st = o.st, p = st.b[s];
    if (gekozen >= 0) {
      const z = st.zetten().filter(m => m.van === gekozen && m.naar === s && (!o.magZetten || o.magZetten(m)));
      if (z.length) { const kies = m => { gekozen = -1; o.opZet?.(m); }; if (z.length > 1 && z[0].promo) promoKeuze(z, kies); else kies(z[0]); return; }
    }
    if (p && SK.kleur(p) === st.kant && (!o.magKiezen || o.magKiezen(s))) { gekozen = s === gekozen ? -1 : s; pijl = null; teken(); return; }
    gekozen = -1; teken();
  };
  teken();
  return {
    el, teken,
    zet(st, m) { o.st = st; laatste = m || null; gekozen = -1; pijl = null; teken(); },
    draai(k) { o.kant = k; teken(); },
    accent(set) { accent = new Set(set); teken(); },
    tip(van, naar) { pijl = { van, naar }; teken(); },
    slot(b) { slot = b; el.classList.toggle('slot', b); },
    get st() { return o.st; },
  };
}
const zettenTekst = (notaties, startZwart = false, startNr = 1) => {
  const uit = []; let nr = startNr, i = 0;
  if (startZwart && notaties.length) { uit.push(`${nr}… ${notaties[0]}`); i = 1; nr++; }
  for (; i < notaties.length; i += 2) uit.push(`${nr++}. ${notaties[i]}${notaties[i + 1] ? ' ' + notaties[i + 1] : ''}`);
  return uit.join('  ');
};

/* ---------- puzzels ---------- */
/* Brons: sterrenjacht met één stuk */
function sterrenjacht(rand = Math.random) {
  const r = n => Math.floor(rand() * n);
  const soorten = [SK.N, SK.N, SK.R, SK.B, SK.Q, SK.K];
  for (let poging = 0; poging < 100; poging++) {
    const t = soorten[r(soorten.length)], start = r(8) * 16 + r(8);
    const blokken = new Set(), sterren = new Set();
    const aantalB = t === SK.N || t === SK.K ? r(3) : 2 + r(4), aantalS = 3 + r(t === SK.K ? 2 : 3);
    const vrij = () => { let s; do s = r(8) * 16 + r(8); while (s === start || blokken.has(s) || sterren.has(s)); return s; };
    for (let i = 0; i < aantalB; i++) blokken.add(vrij());
    for (let i = 0; i < aantalS; i++) { let s, n = 0; do { s = vrij(); n++; } while (t === SK.B && ((s >> 4) + (s & 7)) % 2 !== ((start >> 4) + (start & 7)) % 2 && n < 50); sterren.add(s); }
    if (t === SK.B && [...sterren].some(s => ((s >> 4) + (s & 7)) % 2 !== ((start >> 4) + (start & 7)) % 2)) continue;
    const opt = sterrenOptimum(t, start, [...sterren], blokken);
    if (opt.min < 0 || opt.min < aantalS) continue;
    if (opt.min > 9) continue;
    return { t, start, sterren, blokken, min: opt.min };
  }
  return null;
}
function stukZetten(t, s, blokken) {
  const uit = [], glij = t === SK.B || t === SK.R || t === SK.Q, dir = { [SK.N]: [33, 31, 18, 14, -33, -31, -18, -14], [SK.B]: [17, 15, -17, -15], [SK.R]: [16, 1, -16, -1], [SK.Q]: [17, 15, -17, -15, 16, 1, -16, -1], [SK.K]: [17, 15, -17, -15, 16, 1, -16, -1] }[t];
  for (const d of dir) { let n = s + d; while (!(n & 0x88) && !blokken.has(n)) { uit.push(n); if (!glij) break; n += d; } }
  return uit;
}
/* kortste weg die alle sterren pakt (breedte-eerst over vak + verzamelde sterren) */
function sterrenOptimum(t, start, sterren, blokken) {
  const doel = (1 << sterren.length) - 1, idx = new Map(sterren.map((s, i) => [s, i]));
  const key = (s, m) => s * 64 + m, gezien = new Map([[key(start, 0), null]]);
  let rij = [[start, 0]], d = 0;
  while (rij.length && d < 20) {
    const volgende = [];
    for (const [s, m] of rij) {
      if (m === doel) return { min: d };
      for (const n of stukZetten(t, s, blokken)) { const nm = idx.has(n) ? m | (1 << idx.get(n)) : m, k = key(n, nm); if (!gezien.has(k)) { gezien.set(k, [s, m]); volgende.push([n, nm]); } }
    }
    rij = volgende; d++;
  }
  for (const [s, m] of rij) if (m === doel) return { min: d };
  return { min: -1 };
}
/* volgende goede zet vanuit (s, gepakte sterren) */
function sterrenTip(t, s, rest, blokken) {
  const doel = sterrenOptimum(t, s, rest, blokken).min;
  for (const n of stukZetten(t, s, blokken)) { const r2 = rest.filter(x => x !== n); if (!r2.length) return n; if (sterrenOptimum(t, n, r2, blokken).min === doel - 1) return n; }
  return null;
}

const SCHAAK_WIT = [['Q','R'],['Q','N'],['Q','B'],['R','R'],['R','B'],['R','N'],['Q','P','P'],['R','B','P'],['Q','R','B'],['R','N','B'],['Q','N','P'],['R','R','B']];
const SCHAAK_ZWART = [[],['P'],['P','P'],['P','P','P'],['R'],['N','P'],['B','P','P'],['P','P','N'],['R','P','P'],['Q','P']];
const kies = a => a[Math.floor(Math.random() * a.length)];
/* Goud: mat in 1, uniek */
function matIn1Puzzel() {
  for (let i = 0; i < 4000; i++) {
    const st = SK.willekeurig({ wit: kies(SCHAAK_WIT), zwart: kies(SCHAAK_ZWART), kRij: Math.random() < .7 ? [7, 6] : null });
    if (!st || st.zetten().length < 6) continue;
    const z = SK.matZetten(st, 1);
    if (z.length === 1) return { fen: st.fen(), ok: [SK.uci(z[0])] };
  }
  return null;
}
/* Zilver: win een stuk dat (te weinig) beschermd is */
function slaPuzzel() {
  const W = [['R','N','P','P'],['Q','B','P'],['R','B','N','P'],['N','B','P','P'],['R','R','P'],['Q','N','P','P'],['B','B','P','P']];
  const Z = [['R','N','P','P'],['Q','B','P'],['R','B','N','P'],['N','B','P','P'],['R','P','P'],['N','N','P'],['Q','R','P']];
  for (let i = 0; i < 3000; i++) {
    const st = SK.willekeurig({ wit: kies(W), zwart: kies(Z) });
    if (!st || st.schaak()) continue;
    const z = st.zetten(); if (z.length < 10) continue;
    if (SK.matIn(st, 1)) continue;
    const winst = z.map(m => [SK.ruilWinst(st, m), m]).sort((a, b) => b[0] - a[0]);
    if (winst[0][0] < 300 || !winst[0][1].sl) continue;
    if (winst[1] && winst[1][0] > winst[0][0] - 200 && SK.uci(winst[1][1]).slice(0, 4) !== SK.uci(winst[0][1]).slice(0, 4)) continue;
    /* zwart dreigt zelf niets groots (anders is "slaan" niet de les) */
    st.kant = 1; st.herbereken(); const dreig = st.zetten().some(m => SK.ruilWinst(st, m) >= 300); st.kant = 0; st.herbereken();
    if (dreig) continue;
    return { fen: st.fen(), ok: winst.filter(x => x[0] >= winst[0][0] - 50).map(x => SK.uci(x[1])), doel: winst[0][1].naar, winst: winst[0][0] };
  }
  return null;
}
const schaakPool = soort => (typeof SCHAAKPUZZELS !== 'undefined' && SCHAAKPUZZELS[soort]) || [];

SPELLEN.push({
  id: 'schaakpuzzels', naam: 'Schaakpuzzels', vak: 'logica', icoon: '♞',
  kort: 'Van de stukken leren kennen tot mat in 3.',
  uitleg: 'Brons: pak alle sterren met één stuk, in zo weinig mogelijk zetten. Zilver: win een stuk dat niet genoeg beschermd is. Goud: geef mat in 1 zet. Platinum: mat in 2 zetten of een tactiek waarmee je materiaal wint. Diamant: mat in 3 zetten. Je speelt met wit, onderaan. Klik op een stuk en daarna op het vakje waar het naartoe moet. Bij een fout mag je opnieuw proberen, maar na 3 foute zetten is de puzzel voorbij en zie je de oplossing. Nieuw met schaken? Begin bij "Eerst leren".',
  leerKnop: '📖 Eerst leren: de regels',
  leer(doos) { schaakLessen(doos); },
  maak(n, doos, ctx) {
    let dood = false, fouten = 0, tipNr = 0;
    const info = U.el('div', { class: 'sb-info' }), na = U.el('div');
    const stop = () => { dood = true; Denker.stop(); };
    /* ---------- brons: sterrenjacht ---------- */
    if (n === 1) {
      const pz = sterrenjacht();
      if (!pz) { doos.append(U.el('p', {}, 'Deze opgave lukte niet. Klik op Nieuwe opgave.')); return { controleer: () => ({ ok: false, info: true, msg: '' }), hint: () => '', stop }; }
      Vers.markeer(`ster:${pz.t}:${pz.start}:${[...pz.sterren].sort()}`);
      const par = pz.min + 1, naam = STUKNAAM[pz.t], lw = pz.t === SK.N ? 'het' : 'de', rest = new Set(pz.sterren);
      let pos = pz.start, zetten = 0, klaar = false;
      const maakSt = () => { const st = new SK.Stelling('8/8/8/8/8/8/8/8 w - - 0 1'); st.b[pos] = pz.t; st.kon = [pos, -1]; return st; };
      const doelen = () => klaar ? [] : stukZetten(pz.t, pos, pz.blokken);
      const bord = schaakbord({ st: maakSt(), sterren: rest, blokken: pz.blokken, klikVak: v => { klik(v); return false; } });
      const start = `Pak alle ${pz.sterren.size} sterren met ${lw} ${naam}. Lukt het in ${par} zetten of minder? De kortste weg is ${pz.min} zetten.`;
      const klik = v => {
        if (klaar || dood || v === pos) return;
        if (!doelen().includes(v)) { info.textContent = `Daar kan ${lw} ${naam} niet naartoe. De lichte vakjes tonen waar het wel kan.`; return; }
        pos = v; zetten++; rest.delete(v); bord.zet(maakSt(), null);
        if (!rest.size) {
          klaar = true;
          if (zetten <= par) { info.textContent = `🎉 Alle sterren in ${zetten} zetten!${zetten === pz.min ? ' Dat is de kortste weg!' : ''}`; bord.accent([]); ctx.klaar(); return; }
          info.textContent = `Alle sterren, maar in ${zetten} zetten. Het kan in ${pz.min}. Klik op ↺ Opnieuw.`;
        } else info.textContent = `Zet ${zetten}: nog ${rest.size} ${rest.size === 1 ? 'ster' : 'sterren'}.${zetten >= par ? ' Je hebt al het maximum aantal zetten gebruikt: klik op ↺ Opnieuw.' : ''}`;
        bord.accent(doelen());
      };
      const opnieuw = () => { pos = pz.start; zetten = 0; klaar = false; rest.clear(); pz.sterren.forEach(x => rest.add(x)); bord.zet(maakSt(), null); bord.accent(doelen()); info.textContent = start; };
      info.textContent = start; bord.accent(doelen());
      doos.append(U.el('p', { class: 'opdracht' }, `⭐ Sterrenjacht met ${lw} ${naam}`), info, U.el('div', { class: 'sb-wrap' }, bord.el),
        U.el('div', { class: 'knoppenrij' }, U.el('button', { type: 'button', class: 'knop tweede klein', onclick: opnieuw }, '↺ Opnieuw')),
        U.el('p', { class: 'stil' }, `${lw === 'het' ? 'Het' : 'De'} ${naam} ${{ [SK.N]: 'springt in een L-vorm: 2 vakjes rechtdoor en 1 opzij. Hij springt over de rotsen heen.', [SK.R]: 'gaat recht vooruit, achteruit of opzij, zo ver als hij wil.', [SK.B]: 'gaat schuin, zo ver als hij wil, en blijft altijd op dezelfde kleur.', [SK.Q]: 'gaat recht én schuin, zo ver als ze wil.', [SK.K]: 'zet telkens één stap, in elke richting.' }[pz.t]} Op een rots 🪨 kun je niet staan${pz.t === SK.N ? '' : ', en je kunt er niet over'}. Klik op een licht vakje om te zetten.`));
      return {
        controleer: () => ({ ok: false, info: true, msg: 'Klik op een licht vakje om je stuk te verzetten.' }),
        hint() { if (klaar) return 'Klik op ↺ Opnieuw of op Nieuwe opgave.'; const t = sterrenTip(pz.t, pos, [...rest], pz.blokken); if (t == null) return 'Klik op ↺ Opnieuw en probeer een andere weg.'; bord.tip(pos, t); return `Ga naar ${SK.vakNaam(t)} (oranje).`; },
        stop,
      };
    }
    /* ---------- zilver, goud, platinum, diamant ---------- */
    let pz, soort;
    if (n === 2) { pz = slaPuzzel(); soort = 'sla'; }
    else if (n === 3) { pz = matIn1Puzzel(); soort = 'm1'; }
    else {
      const m = n === 4 ? (Math.random() < .55 || !schaakPool('tak').length ? 'm2' : 'tak') : (Math.random() < .8 || !schaakPool('tak5').length ? 'm3' : 'tak5');
      const pool = schaakPool(m).length ? schaakPool(m) : schaakPool(n === 4 ? 'm2' : 'm3');
      if (pool.length) { const keuze = Vers.kies(pool.map(p => p.fen), 1)[0]; pz = pool.find(p => p.fen === keuze); soort = m.startsWith('tak') ? 'tak' : m; }
    }
    if (!pz) { doos.append(U.el('p', {}, 'Deze opgave lukte niet. Klik op Nieuwe opgave.')); return { controleer: () => ({ ok: false, info: true, msg: '' }), hint: () => '', stop }; }
    if (n <= 3) Vers.markeer(pz.fen);
    const matN = { m1: 1, m2: 2, m3: 3 }[soort] || 0;
    let st = new SK.Stelling(pz.fen), nog = matN, bezig = false, klaar = false;
    const notaties = [];
    const opdracht = { sla: 'Wit is aan zet. Win een zwart stuk: sla een stuk dat niet (genoeg) beschermd is, zonder zelf iets te verliezen.', m1: 'Wit is aan zet. Geef mat in 1 zet.', m2: 'Wit is aan zet. Geef mat in 2 zetten, wat zwart ook doet.', m3: 'Wit is aan zet. Geef mat in 3 zetten, wat zwart ook doet.', tak: `Wit is aan zet. Vind de zet waarmee je materiaal wint${pz.winst ? ` (minstens ${pz.winst >= 5 ? 'een toren' : 'een licht stuk'})` : ''}. Denk aan een vork, een penning of een aftrekschaak.` }[soort];
    const zetLijst = U.el('div', { class: 'sb-zetten' });
    const toonZetten = () => zetLijst.textContent = notaties.length ? zettenTekst(notaties) : '';
    const bord = schaakbord({ st, magKiezen: s => !klaar && !bezig && SK.kleur(st.b[s]) === 0, opZet: m => doeZet(m) });
    const fout = async (msg) => {
      fouten++;
      if (fouten >= 3) {
        klaar = true; bord.slot(true);
        const opl = soort === 'sla' || soort === 'm1' || soort === 'tak' ? pz.ok.map(u => { const s0 = new SK.Stelling(pz.fen); return s0.notatie(SK.vanUci(s0, u)); }).join(' of ') : (() => { const s0 = new SK.Stelling(pz.fen); return s0.notatie(SK.vanUci(s0, pz.ok[0])); })();
        info.textContent = `3 foute zetten. De oplossing was: ${opl}.`;
        st = new SK.Stelling(pz.fen); const m = SK.vanUci(st, pz.ok[0]); bord.zet(st, null); bord.tip(m.van, m.naar);
        ctx.mislukt(`De oplossing was ${opl}. Bekijk het bord en klik op Nieuwe opgave.`);
        return;
      }
      info.textContent = `✖ ${msg} Nog ${3 - fouten} ${3 - fouten === 1 ? 'kans' : 'kansen'}.`;
    };
    const doeZet = async m => {
      if (klaar || bezig || dood) return;
      const u = SK.uci(m), san = st.notatie(m);
      if (soort === 'sla' || soort === 'tak' || (soort === 'm1')) {
        const ok = soort === 'm1' ? (() => { st.zet(m); const r = st.stand() === 'mat'; st.neemTerug(); return r; })() : pz.ok.includes(u);
        if (!ok) { await fout(soort === 'm1' ? `${san} is geen mat.` : soort === 'sla' ? `${san} wint geen stuk: zwart kan terugslaan, of je laat iets anders hangen.` : `${san} wint niets.`); return; }
        st.zet(m); notaties.push(san); bord.zet(st, m); toonZetten(); klaar = true;
        if (soort === 'tak') {
          info.textContent = `✔ ${san}! Kijk hoe je materiaal wint…`; bezig = true; bord.slot(true);
          const lijn = pz.lijn && pz.ok.length === 1 && u === pz.lijn[0] ? pz.lijn.slice(1) : await Denker.vraag({ taak: 'lijn', fen: pz.fen, zetten: [u], n: 2 });
          if (dood) return;
          for (const z of lijn || []) { await new Promise(r => setTimeout(r, 900)); if (dood) return; const mm = SK.vanUci(st, z); if (!mm) break; notaties.push(st.notatie(mm)); st.zet(mm); bord.zet(st, mm); toonZetten(); }
          info.textContent = `🎉 Juist: ${san} wint materiaal.`;
        } else info.textContent = soort === 'm1' ? `🎉 ${san}: mat!` : `🎉 ${san}: je wint een stuk!`;
        ctx.klaar(); return;
      }
      /* mat in 2 / 3 */
      bezig = true; info.textContent = 'Even nakijken…';
      const ok = nog === 1 ? (() => { st.zet(m); const r = st.stand() === 'mat'; st.neemTerug(); return r; })() : await Denker.vraag({ taak: 'verliest', fen: st.fen(), zetten: [u], n: nog - 1 });
      if (dood) return;
      bezig = false;
      if (!ok) { info.textContent = ''; await fout(nog === 1 ? `${san} is geen mat.` : `Na ${san} kan zwart ontsnappen.`); return; }
      st.zet(m); notaties.push(san); bord.zet(st, m); toonZetten(); nog--;
      if (!nog || st.stand() === 'mat') { klaar = true; info.textContent = `🎉 Mat! ${zettenTekst(notaties)}`; ctx.klaar(); return; }
      bezig = true; bord.slot(true); info.textContent = `✔ ${san}! Zwart verdedigt zich…`;
      const verd = await Denker.vraag({ taak: 'verdedig', fen: st.fen(), n: nog });
      if (dood) return;
      await new Promise(r => setTimeout(r, 500));
      const vm = verd && SK.vanUci(st, verd);
      if (vm) { notaties.push(st.notatie(vm)); st.zet(vm); bord.zet(st, vm); toonZetten(); }
      bezig = false; bord.slot(false); tipNr = 0;
      info.textContent = `Zwart speelde ${notaties[notaties.length - 1]}. Nu jij: mat in ${nog}.`;
    };
    info.textContent = opdracht;
    doos.append(U.el('p', { class: 'opdracht' }, { sla: '⚔️ Veilig slaan', m1: '♚ Mat in 1', m2: '♚ Mat in 2', m3: '♚ Mat in 3', tak: '🎯 Tactiek' }[soort]), info,
      U.el('div', { class: 'sb-wrap' }, bord.el), zetLijst, na);
    return {
      controleer: () => ({ ok: false, info: true, msg: klaar ? 'Deze puzzel is voorbij. Klik op Nieuwe opgave.' : 'Doe je zet op het bord: klik op een stuk en dan op een vakje.' }),
      _test: () => ({ pz, soort, fen: st.fen(), nog }),
      hint() {
        if (klaar) return 'Klik op Nieuwe opgave.';
        tipNr++;
        if (soort === 'sla') { if (tipNr === 1) return 'Zoek een zwart stuk dat niet beschermd is, of dat meer waard is dan het stuk waarmee jij slaat.'; bord.accent([pz.doel]); return `Kijk naar het stuk op ${SK.vakNaam(pz.doel)}.`; }
        const goed = soort === 'tak' || notaties.length === 0 ? SK.vanUci(st, pz.ok[0]) : null;
        if (tipNr === 1) return soort === 'tak' ? 'Zoek een zet die twee dingen tegelijk aanvalt (een vork), of een stuk vastzet tegen de koning of de dame (een penning).' : 'Welke vakjes kan de zwarte koning nog gebruiken? Zoek een zet die ze allemaal afsluit. Denk ook aan schaakzetten en offers.';
        if (goed) { if (tipNr === 2) { bord.accent([goed.van]); return `Speel met het stuk op ${SK.vakNaam(goed.van)}.`; } bord.tip(goed.van, goed.naar); return `De zet is ${st.notatie(goed)}.`; }
        Denker.vraag({ taak: 'matzetten', fen: st.fen(), n: nog }).then(z => { if (dood || !z?.length) return; const m = SK.vanUci(st, z[0]); if (!m) return; if (tipNr === 2) bord.accent([m.van]); else bord.tip(m.van, m.naar); });
        return tipNr === 2 ? 'Het oranje stuk speelt de goede zet.' : 'De goede zet staat in het oranje.';
      },
      stop,
    };
  },
});

/* ---------- spelen tegen de computer ---------- */
const COMPUTER = {
  1: { diepte: 1, ruis: 260, flater: .3, uitleg: 'De computer speelt als een beginner en maakt geregeld flaters.' },
  2: { diepte: 2, ruis: 120, flater: .1, uitleg: 'De computer kijkt één zet vooruit, maar vergeet soms iets.' },
  3: { diepte: 3, ruis: 45, flater: .03, tijd: 1500, uitleg: 'De computer speelt degelijk en laat zelden een stuk hangen.' },
  4: { diepte: 5, tijd: 1500, uitleg: 'De computer rekent een paar zetten vooruit. Opletten!' },
  5: { diepte: 14, tijd: 3000, uitleg: 'De computer speelt zo sterk als hij kan. Heel pittig.' },
};
SPELLEN.push({
  id: 'schaken', naam: 'Schaken tegen de computer', vak: 'logica', icoon: '♚',
  kort: 'Versla de computer: elk niveau is een sterkere tegenstander.',
  uitleg: 'Speel een volledige partij tegen de computer. Elk niveau is een sterkere tegenstander: op brons maakt de computer nog flaters, op diamant speelt hij zo sterk als hij kan. Win je, dan heb je de medaille. Remise (gelijkspel) telt nog niet als gewonnen. Je partij wordt bewaard: stop je halverwege, dan kun je later verder spelen. De hint toont een goede zet. Op brons, zilver en goud mag je een zet terugnemen.',
  leerKnop: '📖 Eerst leren: de regels',
  leer(doos) { schaakLessen(doos); },
  maak(n, doos, ctx) {
    const cfg = COMPUTER[n], wieId = (typeof S !== 'undefined' && S.wie?.id) || 'anon', bewaarSleutel = `kk_schaak_${wieId}_${n}`;
    let st, kleur = 0, zetten = [], notaties = [], dood = false, denkt = false, klaar = false;
    const info = U.el('div', { class: 'sb-info' }), zetLijst = U.el('div', { class: 'sb-zetten' }), gevangen = U.el('div', { class: 'sb-gevangen' });
    const knoppen = U.el('div', { class: 'knoppenrij' }), keuze = U.el('div', { class: 'sb-kleurkeuze' });
    const bewaar = () => { try { if (klaar || !zetten.length) localStorage.removeItem(bewaarSleutel); else localStorage.setItem(bewaarSleutel, JSON.stringify({ kleur, zetten, datum: Date.now() })); } catch { } };
    const bord = schaakbord({ st: new SK.Stelling(), magKiezen: s => !klaar && !denkt && st.kant === kleur && SK.kleur(st.b[s]) === kleur, opZet: m => speel(m, true) });
    const telGevangen = () => {
      const start = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1 }, tel = [{}, {}];
      for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = st.b[s]; if (p && SK.soort(p) !== SK.K) tel[SK.kleur(p)][SK.soort(p)] = (tel[SK.kleur(p)][SK.soort(p)] || 0) + 1; }
      const weg = k => Object.entries(start).flatMap(([t, a]) => Array(Math.max(0, a - (tel[k][t] || 0))).fill(Number(t))).sort((a, b) => b - a);
      const dif = Math.round((st.materiaal(kleur) - st.materiaal(1 - kleur)) / 100);
      gevangen.replaceChildren(U.el('span', {}, 'Jij sloeg: ', ...weg(1 - kleur).map(t => U.el('span', { class: 'sb-mini ' + (kleur ? 'w' : 'z') }, STUKTEKEN[t] + '︎'))),
        U.el('span', { class: 'sb-balans' }, dif > 0 ? `+${dif} voor jou` : dif < 0 ? `${dif}` : 'gelijk'),
        U.el('span', {}, 'Computer sloeg: ', ...weg(kleur).map(t => U.el('span', { class: 'sb-mini ' + (kleur ? 'z' : 'w') }, STUKTEKEN[t] + '︎'))));
    };
    const toon = m => { bord.zet(st, m); zetLijst.textContent = zettenTekst(notaties); zetLijst.scrollTop = 1e6; telGevangen(); };
    const einde = () => {
      const s = st.stand(); if (!s) return false;
      klaar = true; bord.slot(true); bewaar();
      if (s === 'mat') {
        const ikWin = st.kant !== kleur;
        info.textContent = ikWin ? `🎉 Schaakmat! Je hebt gewonnen in ${Math.ceil(zetten.length / 2)} zetten.` : '😕 Schaakmat. De computer wint deze keer.';
        if (ikWin) ctx.klaar(); else ctx.mislukt('De computer won. Bekijk de zetten en probeer opnieuw!');
      } else {
        const r = { pat: 'Pat: wie aan zet is, kan niet zetten maar staat niet schaak.', herhaling: 'Drie keer dezelfde stelling.', vijftig: '50 zetten zonder slag of pionzet.', materiaal: 'Er is niet genoeg materiaal meer om mat te geven.' }[s];
        info.textContent = `🤝 Remise (gelijkspel). ${r}`;
        ctx.mislukt(`Remise: ${r} Dat telt nog niet als gewonnen. Probeer opnieuw!`);
      }
      tekenKnoppen(); return true;
    };
    const speel = (m, doorMij) => {
      if (klaar || dood) return;
      notaties.push(st.notatie(m)); zetten.push(SK.uci(m)); st.zet(m); toon(m); bewaar(); keuze.replaceChildren();
      if (einde()) return;
      if (doorMij || st.kant !== kleur) computer(); else { info.textContent = st.schaak() ? 'Schaak! Jij bent aan zet.' : 'Jij bent aan zet.'; tekenKnoppen(); }
    };
    const computer = async () => {
      if (klaar || dood) return;
      denkt = true; info.textContent = 'De computer denkt na…'; tekenKnoppen();
      const t0 = Date.now();
      const r = await Denker.vraag({ taak: 'beste', fen: SK_START, zetten, opties: { diepte: cfg.diepte, tijd: cfg.tijd || 1000, ruis: cfg.ruis || 0, flater: cfg.flater || 0 } });
      if (dood || r === undefined) return;
      await new Promise(res => setTimeout(res, Math.max(0, 600 - (Date.now() - t0))));
      if (dood) return;
      denkt = false;
      const m = r && SK.vanUci(st, r.uci);
      if (!m) { const z = st.zetten(); if (!z.length) { einde(); return; } speel(z[0], false); return; }
      speel(m, false);
    };
    const SK_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const tekenKnoppen = () => knoppen.replaceChildren(
      n <= 3 && !klaar ? U.el('button', { type: 'button', class: 'knop tweede klein', disabled: denkt || zetten.length < (kleur ? 2 : 1), onclick: () => {
        /* neem jouw laatste zet (en het antwoord van de computer) terug */
        const terug = st.kant === kleur ? 2 : 1;
        zetten = zetten.slice(0, -terug); notaties = notaties.slice(0, -terug);
        st = new SK.Stelling(SK_START); for (const u of zetten) st.zet(SK.vanUci(st, u)); toon(null); bewaar(); info.textContent = 'Zet teruggenomen. Jij bent aan zet.'; tekenKnoppen();
      } }, '↶ Zet terugnemen') : null,
      !klaar ? U.el('button', { type: 'button', class: 'knop tweede klein', disabled: denkt, onclick: () => { if (!confirm('Wil je echt opgeven?')) return; klaar = true; bord.slot(true); bewaar(); info.textContent = '🏳 Je gaf op.'; ctx.mislukt('Je gaf op. Klik op Nieuwe opgave voor een nieuwe partij.'); tekenKnoppen(); } }, '🏳 Opgeven') : null,
      U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => bord.draai(bord.__k = bord.__k ? 0 : 1) }, '🔄 Bord draaien'));
    const begin = (k, opgeslagen = []) => {
      kleur = k; st = new SK.Stelling(SK_START); zetten = []; notaties = []; klaar = false;
      for (const u of opgeslagen) { const m = SK.vanUci(st, u); if (!m) break; notaties.push(st.notatie(m)); zetten.push(u); st.zet(m); }
      bord.__k = kleur; bord.draai(kleur); toon(null);
      if (einde()) return;
      if (st.kant !== kleur) computer(); else { info.textContent = zetten.length ? 'Je partij is terug. Jij bent aan zet.' : `Jij speelt met ${kleur ? 'zwart' : 'wit'}. ${kleur ? '' : 'Doe je eerste zet.'}`; tekenKnoppen(); }
    };
    const kiesKleur = () => keuze.replaceChildren(U.el('span', {}, 'Ik speel met: '),
      U.el('button', { type: 'button', class: 'knop klein', onclick: () => { keuze.replaceChildren(); begin(0); } }, '⚪ Wit'),
      U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { keuze.replaceChildren(); begin(1); } }, '⚫ Zwart'),
      U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { keuze.replaceChildren(); begin(Math.random() < .5 ? 0 : 1); } }, '🎲 Willekeurig'));
    doos.append(U.el('p', { class: 'opdracht' }, `♚ Tegen de computer · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, cfg.uitleg), keuze, info,
      U.el('div', { class: 'sb-spel' }, U.el('div', { class: 'sb-wrap' }, bord.el), U.el('div', { class: 'sb-zij' }, gevangen, U.el('b', {}, 'Zetten'), zetLijst)), knoppen);
    let oud = null; try { oud = JSON.parse(localStorage.getItem(bewaarSleutel)); } catch { }
    st = new SK.Stelling(SK_START);
    if (oud?.zetten?.length && Date.now() - oud.datum < 30 * 864e5) {
      info.textContent = `Je hebt nog een partij bezig (${Math.ceil(oud.zetten.length / 2)} zetten). Verder spelen?`;
      keuze.replaceChildren(U.el('button', { type: 'button', class: 'knop klein', onclick: () => { keuze.replaceChildren(); begin(oud.kleur, oud.zetten); } }, '▶ Verder spelen'),
        U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { try { localStorage.removeItem(bewaarSleutel); } catch { } info.textContent = 'Kies je kleur.'; kiesKleur(); } }, 'Nieuwe partij'));
    } else { info.textContent = 'Kies je kleur. Wit begint.'; kiesKleur(); bord.slot(false); }
    tekenKnoppen(); telGevangen();
    return {
      controleer: () => ({ ok: false, info: true, msg: klaar ? 'De partij is gedaan. Klik op Nieuwe opgave voor een nieuwe partij.' : 'Speel de partij uit: klik op een stuk en dan op een vakje.' }),
      _test: () => ({ fen: st.fen(), kleur, klaar, denkt, zetten: zetten.length }),
      hint() {
        if (klaar) return 'De partij is gedaan.';
        if (denkt || st.kant !== kleur) return 'Wacht tot je aan zet bent.';
        Denker.vraag({ taak: 'beste', fen: SK_START, zetten, opties: { diepte: 6, tijd: 1200 } }).then(r => { if (dood || !r) return; const m = SK.vanUci(st, r.uci); if (m) { bord.tip(m.van, m.naar); info.textContent = `💡 Een goede zet: ${st.notatie(m)} (oranje).`; } });
        return 'De computer zoekt een goede zet voor je… (die verschijnt in het oranje op het bord)';
      },
      stop() { dood = true; Denker.stop(); bewaar(); },
    };
  },
});

/* ---------- Eerst leren: de regels, met een bord om zelf te proberen ---------- */
const SCHAAKLESSEN = [
  { t: 'Het bord', fen: '8/8/8/8/8/8/8/8 w - - 0 1', tekst: 'Een schaakbord heeft 64 vakjes. De kolommen heten a tot h, de rijen 1 tot 8. Zo heeft elk vakje een naam, zoals bij zeeslag: a1, e4, h8. Wit begint altijd onderaan. Rechtsonder ligt altijd een licht vakje ("licht rechts").', opdracht: 'vakje' },
  { t: 'De koning ♚', fen: '8/8/8/8/3K4/8/8/8 w - - 0 1', tekst: 'De koning zet één stap in elke richting. Hij is het belangrijkste stuk: als hij gevangen is (schaakmat), is de partij voorbij. Klik op de koning om te zien waar hij naartoe kan.', beurt: 'wit' },
  { t: 'De toren ♜', fen: '8/8/8/8/3R4/8/8/8 w - - 0 1', tekst: 'De toren gaat recht vooruit, achteruit of opzij, zo ver als hij wil, maar niet over andere stukken heen. Een toren is 5 punten waard.', beurt: 'wit' },
  { t: 'De loper ♝', fen: '8/8/8/8/3B4/8/8/8 w - - 0 1', tekst: 'De loper gaat schuin, zo ver als hij wil. Een loper blijft altijd op dezelfde kleur. Elke speler heeft een "witte" en een "zwarte" loper. Waarde: 3 punten.', beurt: 'wit' },
  { t: 'De dame ♛', fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1', tekst: 'De dame (ook wel koningin genoemd) is het sterkste stuk: ze gaat recht én schuin, zo ver als ze wil. Ze is 9 punten waard. Pas goed op haar!', beurt: 'wit' },
  { t: 'Het paard ♞', fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', tekst: 'Het paard springt in een L-vorm: 2 vakjes rechtdoor en dan 1 opzij. Als enige stuk mag het over andere stukken springen. Bij elke sprong wisselt het van kleur. Waarde: 3 punten.', beurt: 'wit' },
  { t: 'De pion ♟', fen: '8/8/8/3p1p2/4P3/8/1P6/8 w - - 0 1', tekst: 'De pion gaat één vakje vooruit. Bij zijn allereerste zet mag hij twee vakjes. Hij slaat schuin vooruit, één vakje. Een pion gaat nooit achteruit. Waarde: 1 punt. Probeer: de pion op e4 kan d5 of f5 slaan.', beurt: 'wit' },
  { t: 'Slaan en de waarde', fen: '4k3/2p5/3n4/8/3R4/8/8/4K3 w - - 0 1', tekst: 'Je slaat een stuk door op zijn vakje te gaan staan. Het geslagen stuk gaat van het bord. Ruil slim: pion 1, paard 3, loper 3, toren 5, dame 9. De koning kun je nooit slaan. Hier kan de toren het paard op d6 slaan. Maar let op: de pion op c7 slaat dan terug. Je geeft een toren (5) voor een paard (3). Goed idee?', beurt: 'om' },
  { t: 'Schaak, mat en pat', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', tekst: 'Staat de koning aangevallen, dan staat hij schaak. Je moet dan meteen iets doen: de koning wegzetten, een stuk ertussen zetten of de aanvaller slaan. Kan dat niet meer, dan is het schaakmat en is de partij gedaan. Pat: wie aan zet is, kan geen enkele zet doen maar staat niet schaak. Dat is remise (gelijkspel). Probeer: geef mat met de toren (Ta8#).', beurt: 'wit' },
  { t: 'De rokade', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', tekst: 'De rokade is een dubbele zet van koning en toren: de koning gaat twee vakjes opzij en de toren springt over hem heen. Klik op de koning en daarna op g1 (korte rokade, 0-0) of c1 (lange rokade, 0-0-0). Het mag alleen als koning en toren nog niet bewogen hebben, er niets tussen staat en de koning niet schaak staat of over een aangevallen vakje moet.', beurt: 'om' },
  { t: 'En passant', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', tekst: 'Een speciale pionslag. Zwart zette net zijn pion van d7 naar d5, twee vakjes, en staat nu naast jouw pion op e5. Jouw pion mag hem slaan alsof hij maar één vakje had gezet: de pion gaat naar d6. Dat mag alleen meteen, in de volgende zet. Probeer het!', beurt: 'om' },
  { t: 'Promotie', fen: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', tekst: 'Haalt een pion de overkant, dan promoveert hij: hij wordt een dame, toren, loper of paard naar keuze. Bijna altijd kies je een dame. Probeer: zet de pion naar b8.', beurt: 'wit' },
  { t: 'Zetten opschrijven', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', tekst: 'Schakers schrijven zetten op met een letter voor het stuk en het vakje waar het naartoe gaat: K = koning, D = dame, T = toren, L = loper, P = paard. Een pion krijgt geen letter. Pf3 = paard naar f3, e4 = pion naar e4, x = slaan (Lxe5), + = schaak, # = mat, 0-0 = korte rokade. Speel hier een paar zetten (om de beurt wit en zwart) en kijk hoe ze opgeschreven worden.', beurt: 'om' },
];
function schaakLessen(doos) {
  let i = 0;
  const vak = U.el('div', { class: 'sl' });
  const lijst = U.el('div', { class: 'sl-lijst' });
  const toonLes = () => {
    const les = SCHAAKLESSEN[i];
    lijst.querySelectorAll('button').forEach((b, j) => b.classList.toggle('aan', j === i));
    let st = new SK.Stelling(les.fen), notaties = [], doel = null;
    const msg = U.el('div', { class: 'sb-info' }), zl = U.el('div', { class: 'sb-zetten' });
    const bord = schaakbord({ st, klein: true,
      klikVak: les.opdracht === 'vakje' ? s => { if (s === doel) { msg.textContent = `✔ Juist, dat is ${SK.vakNaam(s)}!`; nieuwDoel(); } else msg.textContent = `Dat is ${SK.vakNaam(s)}. Zoek ${SK.vakNaam(doel)}.`; return false; } : null,
      opZet: m => {
        notaties.push(st.notatie(m)); st.zet(m);
        const s = st.stand(), sch = st.schaak();
        if (les.beurt === 'wit' && s !== 'mat' && s !== 'pat') { st.kant = 0; st.ep = -1; st.herbereken(); }
        bord.zet(st, m); zl.textContent = zettenTekst(notaties);
        msg.textContent = s === 'mat' ? '♚ Schaakmat! De zwarte koning kan nergens meer heen.' : s === 'pat' ? 'Pat: wie aan zet is, kan niet zetten maar staat niet schaak. Remise.' : sch ? 'Schaak!' : '';
        if (s === 'mat' || s === 'pat') bord.slot(true);
      } });
    const nieuwDoel = () => { doel = Math.floor(Math.random() * 8) * 16 + Math.floor(Math.random() * 8); msg.textContent += ` Klik nu op ${SK.vakNaam(doel)}.`; };
    if (les.opdracht === 'vakje') { msg.textContent = 'Opdracht:'; nieuwDoel(); }
    vak.replaceChildren(U.el('h3', {}, `${i + 1}. ${les.t}`), U.el('p', {}, les.tekst), msg, U.el('div', { class: 'sb-wrap' }, bord.el), zl,
      U.el('div', { class: 'knoppenrij' }, U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => toonLes() }, '↺ Opnieuw'),
        i > 0 ? U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { i--; toonLes(); } }, '← Vorige') : null,
        i < SCHAAKLESSEN.length - 1 ? U.el('button', { type: 'button', class: 'knop klein', onclick: () => { i++; toonLes(); } }, 'Volgende →') : U.el('span', { class: 'stil' }, 'Klaar! Probeer nu de puzzels of een partij.')));
  };
  lijst.append(...SCHAAKLESSEN.map((l, j) => U.el('button', { type: 'button', onclick: () => { i = j; toonLes(); } }, `${j + 1}. ${l.t}`)));
  doos.append(U.el('div', { class: 'sl-wrap' }, lijst, vak));
  toonLes();
}
