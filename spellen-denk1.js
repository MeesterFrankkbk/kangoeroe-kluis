'use strict';
/* ======================= DENKSPELLEN (1): tegen de computer — Vier op een rij, Reversi, Kamertje verhuren, Dammen =======================
   Elk niveau is een sterkere computer. Winnen = medaille. Het zware denkwerk gebeurt in denk-worker.js. */
const DenkWerk = (() => {
  let w = null, id = 0; const wacht = new Map();
  const maak = () => {
    try {
      w = new Worker('denk-worker.js');
      w.onmessage = e => { const f = wacht.get(e.data.id); wacht.delete(e.data.id); if (f) f(e.data.r); };
      w.onerror = () => { const oud = [...wacht.values()]; wacht.clear(); w = false; oud.forEach(f => f(null)); };
    } catch { w = false; }
  };
  return {
    vraag(taak, d) {
      if (w === null) maak();
      if (!w) return new Promise(r => setTimeout(() => { try { r(DK_TAAK({ taak, d: { ...d, opties: d.opties ? { ...d.opties, tijd: Math.min(d.opties.tijd || 800, 800) } : undefined } })); } catch { r(null); } }, 20));
      return new Promise(r => { const i = ++id; wacht.set(i, r); w.postMessage({ id: i, taak, d }); });
    },
    stop() { if (w) { w.terminate(); w = null; } const oud = [...wacht.values()]; wacht.clear(); oud.forEach(f => f(undefined)); },
  };
})();
const pauze = ms => new Promise(r => setTimeout(r, ms));
/* wie begint? */
function wieBegint(na, tekst, opKeuze) {
  const rij = U.el('div', { class: 'dk-keuze' }, U.el('span', {}, tekst || 'Wie begint?'),
    U.el('button', { type: 'button', class: 'knop klein', onclick: () => { rij.remove(); opKeuze(true); } }, '🙋 Ik begin'),
    U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { rij.remove(); opKeuze(false); } }, '💻 De computer begint'),
    U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { rij.remove(); opKeuze(Math.random() < .5); } }, '🎲 Willekeurig'));
  na.after(rij); return rij;
}
const wieId = () => (typeof S !== 'undefined' && S.wie?.id) || 'anon';

/* ============================ VIER OP EEN RIJ ============================ */
const C4CFG = {
  1: { diepte: 1, flater: .35, uitleg: 'De computer speelt nog vrij lukraak.' },
  2: { diepte: 2, flater: .12, ruis: 20, uitleg: 'De computer ziet een dreiging van één zet.' },
  3: { diepte: 4, ruis: 8, uitleg: 'De computer denkt een paar zetten vooruit.' },
  4: { diepte: 7, tijd: 1000, uitleg: 'De computer rekent ver vooruit. Zoek een dubbele dreiging!' },
  5: { diepte: 42, tijd: 2200, uitleg: 'De computer speelt bijna perfect. Tip: wie begint, heeft een voordeel.' },
};
SPELLEN.push({
  id: 'vieropeenrij', naam: 'Vier op een rij', vak: 'denk', icoon: '🔴',
  kort: 'Vier op een rij vóór de computer.',
  uitleg: 'Om beurten laat je een schijf in een kolom vallen. Wie eerst vier op een rij heeft (horizontaal, verticaal of schuin), wint. Elk niveau is een sterkere computer. Winnen = medaille, gelijkspel nog niet. Tip: maak twee dreigingen tegelijk, dan kan de computer er maar één tegenhouden.',
  maak(n, doos, ctx) {
    const cfg = C4CFG[n], W = 7, H = 6; let s = DK.c4.leeg(), ik = 1, klaar = false, denkt = false, dood = false, zetten = [];
    const info = U.el('div', { class: 'sb-info' }), bord = U.el('div', { class: 'c4' });
    const teken = (win = null, tip = -1) => {
      bord.replaceChildren(...Array.from({ length: W }, (_, k) => U.el('button', { type: 'button', class: 'c4-kol' + (k === tip ? ' tip' : ''), 'aria-label': `kolom ${k + 1}`, disabled: klaar || denkt || s.aan !== ik || !DK.c4.kan(s, k), onclick: () => speel(k) },
        ...Array.from({ length: H }, (_, r) => { const i = (H - 1 - r) * W + k, p = s.b[i]; return U.el('span', { class: 'c4-cel' + (p ? (p === ik ? ' jij' : ' pc') : '') + (win?.includes(i) ? ' win' : '') }); }))));
    };
    const einde = (i) => {
      const p = s.b[i];
      if (i >= 0 && DK.c4.vier(s, i)) { klaar = true; teken(DK.c4.vierCellen(s, i)); if (p === ik) { info.textContent = '🎉 Vier op een rij! Je wint.'; ctx.klaar(); } else { info.textContent = '😕 De computer heeft vier op een rij.'; ctx.mislukt('De computer won. Probeer opnieuw!'); } return true; }
      if (s.zetten === W * H) { klaar = true; teken(); info.textContent = '🤝 Gelijkspel: het bord is vol.'; ctx.mislukt('Gelijkspel. Dat telt nog niet als gewonnen. Probeer opnieuw!'); return true; }
      return false;
    };
    const speel = k => { if (klaar || denkt || s.aan !== ik || !DK.c4.kan(s, k)) return; zetten.push(k); const i = DK.c4.zet(s, k); teken(); if (!einde(i)) computer(); };
    const computer = async () => {
      denkt = true; info.textContent = 'De computer denkt na…'; teken();
      const t0 = Date.now(); const k = await DenkWerk.vraag('c4', { zetten, opties: cfg });
      if (dood || k === undefined) return; await pauze(Math.max(0, 500 - (Date.now() - t0))); if (dood) return;
      denkt = false; const kk = k ?? [3, 2, 4, 1, 5, 0, 6].find(x => DK.c4.kan(s, x));
      zetten.push(kk); const i = DK.c4.zet(s, kk); teken();
      if (!einde(i)) info.textContent = 'Jij bent aan zet: klik op een kolom.';
    };
    doos.append(U.el('p', { class: 'opdracht' }, `🔴 Vier op een rij · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, cfg.uitleg), info, U.el('div', { class: 'dk-wrap' }, bord));
    teken(); info.textContent = '';
    wieBegint(doos.querySelector('.stil'), 'Wie begint?', ikBegin => { ik = ikBegin ? 1 : 2; teken(); if (ikBegin) info.textContent = 'Jij begint: klik op een kolom.'; else computer(); });
    return {
      controleer: () => ({ ok: false, info: true, msg: klaar ? 'Het spel is gedaan. Klik op Nieuwe opgave.' : 'Klik op een kolom om je schijf te laten vallen.' }),
      hint() {
        if (klaar || denkt || s.aan !== ik) return 'Wacht tot je aan zet bent.';
        DenkWerk.vraag('c4', { zetten, opties: { diepte: 10, tijd: 1200 } }).then(k => { if (!dood && k != null) { teken(null, k); info.textContent = `💡 Kolom ${k + 1} is een goede zet (oranje).`; } });
        return 'De computer zoekt een goede kolom voor je…';
      },
      stop() { dood = true; DenkWerk.stop(); },
      _test: () => ({ zetten: [...zetten], ik, aan: s.aan, klaar, denkt }),
    };
  },
});

/* ============================ REVERSI ============================ */
const REVCFG = {
  1: { diepte: 1, flater: .3, ruis: 30, uitleg: 'De computer kiest nog vaak een willekeurige zet.' },
  2: { diepte: 2, ruis: 15, uitleg: 'De computer pakt graag veel stenen. Is dat wel slim?' },
  3: { diepte: 3, uitleg: 'De computer weet dat hoeken goud waard zijn.' },
  4: { diepte: 5, tijd: 1200, uitleg: 'De computer denkt vooruit en let op je mogelijkheden.' },
  5: { diepte: 8, tijd: 2200, exact: 12, uitleg: 'De computer speelt sterk en rekent het einde exact uit.' },
};
SPELLEN.push({
  id: 'reversi', naam: 'Reversi', vak: 'denk', icoon: '⚫',
  kort: 'Sluit stenen in en draai ze om.',
  uitleg: 'Leg een steen zo dat je stenen van de computer insluit tussen jouw nieuwe steen en een andere steen van jou, in een rechte of schuine lijn. Alle ingesloten stenen worden van jou. Kun je niet zetten, dan moet je passen. Wie op het einde de meeste stenen heeft, wint. Tip: hoeken kunnen nooit meer omgedraaid worden. En wie in het begin de meeste stenen heeft, wint niet altijd…',
  maak(n, doos, ctx) {
    const cfg = REVCFG[n]; const b = DK.rev.start(); let ik = 1, aan = 1, klaar = false, denkt = false, dood = false, tip = -1, laatst = -1, gedraaid = [];
    const info = U.el('div', { class: 'sb-info' }), stand = U.el('div', { class: 'rv-stand' }), bord = U.el('div', { class: 'rv' });
    const teken = () => {
      const mijn = aan === ik && !klaar && !denkt ? new Set(DK.rev.zetten(b, ik)) : new Set();
      bord.replaceChildren(...Array.from({ length: 64 }, (_, i) => U.el('button', { type: 'button', class: 'rv-vak' + (i === tip ? ' tip' : '') + (i === laatst ? ' laatst' : ''), disabled: !mijn.has(i), 'aria-label': `vak ${'abcdefgh'[i & 7]}${(i >> 3) + 1}`, onclick: () => speel(i) },
        b[i] ? U.el('span', { class: 'rv-steen ' + (b[i] === 1 ? 'z' : 'w') + (gedraaid.includes(i) ? ' draai' : '') }) : mijn.has(i) ? U.el('span', { class: 'rv-kan' }) : null)));
      stand.replaceChildren(U.el('span', {}, '⚫ ', U.el('b', {}, DK.rev.tel(b, 1)), ik === 1 ? ' (jij)' : ' (computer)'), U.el('span', {}, '⚪ ', U.el('b', {}, DK.rev.tel(b, 2)), ik === 2 ? ' (jij)' : ' (computer)'));
    };
    const verder = async () => {
      if (dood) return;
      const ikKan = DK.rev.zetten(b, ik).length, pcKan = DK.rev.zetten(b, 3 - ik).length;
      if (!ikKan && !pcKan) {
        klaar = true; teken(); const a = DK.rev.tel(b, ik), c = DK.rev.tel(b, 3 - ik);
        if (a > c) { info.textContent = `🎉 Je wint met ${a} tegen ${c}!`; ctx.klaar(); } else if (a < c) { info.textContent = `😕 De computer wint met ${c} tegen ${a}.`; ctx.mislukt('De computer won. Probeer opnieuw!'); } else { info.textContent = `🤝 Gelijkspel: ${a} tegen ${c}.`; ctx.mislukt('Gelijkspel telt nog niet als gewonnen.'); }
        return;
      }
      if (aan === ik && !ikKan) { info.textContent = 'Je kunt niet zetten: je moet passen.'; aan = 3 - ik; teken(); await pauze(1300); return verder(); }
      if (aan !== ik && !pcKan) { info.textContent = 'De computer kan niet zetten en moet passen. Jij bent weer aan zet.'; aan = ik; teken(); return; }
      if (aan !== ik) return computer();
      info.textContent = 'Jij bent aan zet: klik op een vakje met een stip.'; teken();
    };
    const speel = i => { if (klaar || denkt || aan !== ik) return; gedraaid = DK.rev.doe(b, i, ik); laatst = i; tip = -1; aan = 3 - ik; teken(); verder(); };
    const computer = async () => {
      denkt = true; info.textContent = 'De computer denkt na…'; teken();
      const t0 = Date.now(); const i = await DenkWerk.vraag('rev', { b: Array.from(b), p: 3 - ik, opties: cfg });
      if (dood || i === undefined) return; await pauze(Math.max(0, 600 - (Date.now() - t0))); if (dood) return;
      denkt = false; const z = DK.rev.zetten(b, 3 - ik); const keuze = z.includes(i) ? i : z[0];
      if (keuze != null) { gedraaid = DK.rev.doe(b, keuze, 3 - ik); laatst = keuze; }
      aan = ik; verder();
    };
    doos.append(U.el('p', { class: 'opdracht' }, `⚫ Reversi · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, cfg.uitleg), info, stand, U.el('div', { class: 'dk-wrap' }, bord));
    teken();
    wieBegint(doos.querySelector('.stil'), 'Zwart begint. Wie speelt met zwart?', ikBegin => { ik = ikBegin ? 1 : 2; aan = 1; verder(); });
    return {
      controleer: () => ({ ok: false, info: true, msg: klaar ? 'Het spel is gedaan. Klik op Nieuwe opgave.' : 'Klik op een vakje met een stip.' }),
      hint() {
        if (klaar || denkt || aan !== ik) return 'Wacht tot je aan zet bent.';
        DenkWerk.vraag('rev', { b: Array.from(b), p: ik, opties: { diepte: 6, tijd: 1200 } }).then(i => { if (!dood && i != null) { tip = i; teken(); info.textContent = '💡 Het oranje vakje is een goede zet.'; } });
        return 'De computer zoekt een goede zet voor je…';
      },
      stop() { dood = true; DenkWerk.stop(); },
      _test: () => ({ b: Array.from(b), ik, aan, klaar, denkt }),
    };
  },
});

/* ============================ KAMERTJE VERHUREN ============================ */
const KAMCFG = {
  1: { R: 3, K: 3, sterkte: 1, uitleg: '3 × 3 kamertjes. De computer speelt nog onhandig.' },
  2: { R: 3, K: 3, sterkte: 2, uitleg: '3 × 3 kamertjes. De computer pakt elk kamertje dat hij kan en geeft niets weg zolang het kan.' },
  3: { R: 3, K: 4, sterkte: 3, uitleg: '3 × 4 kamertjes. Als de computer iets moet weggeven, geeft hij zo weinig mogelijk.' },
  4: { R: 4, K: 4, sterkte: 4, uitleg: '4 × 4 kamertjes. De computer kent de truc van het dubbele aanbod…' },
  5: { R: 5, K: 5, sterkte: 4, uitleg: '5 × 5 kamertjes tegen de sterkste computer. Kun je de controle houden?' },
};
SPELLEN.push({
  id: 'kamertje', naam: 'Kamertje verhuren', vak: 'denk', icoon: '▦',
  kort: 'Sluit de meeste kamertjes.',
  uitleg: 'Om beurten trek je een lijntje tussen twee puntjes. Sluit jij een kamertje (de vierde zijde), dan is het van jou en mag je nog eens. Wie de meeste kamertjes heeft, wint. Tip: geef zo lang mogelijk geen derde zijde weg. En op het einde: soms is het slim om twee kamertjes te laten liggen, zodat de ander je daarna een lange rij moet geven. Ontdek je die strategie?',
  maak(n, doos, ctx) {
    const cfg = KAMCFG[n]; const s = DK.kam.nieuw(cfg.R, cfg.K); let ik = 1, klaar = false, denkt = false, dood = false, tip = -1, laatst = -1;
    const info = U.el('div', { class: 'sb-info' }), stand = U.el('div', { class: 'rv-stand' }), bord = U.el('div', { class: 'km', style: `--r:${cfg.R};--k:${cfg.K}` });
    const teken = () => {
      const cellen = [];
      for (let y = 0; y <= 2 * cfg.R; y++) for (let x = 0; x <= 2 * cfg.K; x++) {
        if (y % 2 === 0 && x % 2 === 0) cellen.push(U.el('span', { class: 'km-punt' }));
        else if (y % 2 === 1 && x % 2 === 1) { const b = ((y - 1) / 2) * cfg.K + (x - 1) / 2, e = s.eig[b]; cellen.push(U.el('span', { class: 'km-kamer' + (e ? (e === ik ? ' jij' : ' pc') : '') }, e ? (e === ik ? 'J' : 'C') : '')); }
        else {
          const l = y % 2 === 0 ? s.hor(y / 2, (x - 1) / 2) : s.ver((y - 1) / 2, x / 2), p = s.lijn[l];
          cellen.push(U.el('button', { type: 'button', class: (y % 2 === 0 ? 'km-h' : 'km-v') + (p ? (p === ik ? ' jij' : ' pc') : '') + (l === tip ? ' tip' : '') + (l === laatst ? ' laatst' : ''), disabled: !!p || klaar || denkt || s.aan !== ik, 'aria-label': 'lijn', onclick: () => speel(l) }));
        }
      }
      bord.replaceChildren(...cellen);
      stand.replaceChildren(U.el('span', { class: 'km-jij' }, 'Jij: ', U.el('b', {}, s.score[ik])), U.el('span', { class: 'km-pc' }, 'Computer: ', U.el('b', {}, s.score[3 - ik])));
    };
    const einde = () => {
      if (!DK.kam.klaar(s)) return false;
      klaar = true; teken(); const a = s.score[ik], c = s.score[3 - ik];
      if (a > c) { info.textContent = `🎉 Je wint met ${a} tegen ${c} kamertjes!`; ctx.klaar(); } else if (a < c) { info.textContent = `😕 De computer wint met ${c} tegen ${a}.`; ctx.mislukt('De computer won. Probeer opnieuw!'); } else { info.textContent = `🤝 Gelijkspel: ${a} tegen ${c}.`; ctx.mislukt('Gelijkspel telt nog niet als gewonnen.'); }
      return true;
    };
    const speel = l => {
      if (klaar || denkt || s.aan !== ik || s.lijn[l]) return;
      tip = -1; laatst = l; const dicht = DK.kam.zet(s, l); teken();
      if (einde()) return;
      if (dicht.length) info.textContent = `Je sloot ${dicht.length === 1 ? 'een kamertje' : dicht.length + ' kamertjes'}: je mag nog eens.`; else computer();
    };
    const computer = async () => {
      denkt = true; info.textContent = 'De computer denkt na…'; teken();
      while (!dood && !klaar && s.aan !== ik) {
        await pauze(450); if (dood) return;
        const l = DK.kam.beste(s, cfg.sterkte); if (l == null) break;
        laatst = l; DK.kam.zet(s, l); teken();
        if (einde()) { denkt = false; return; }
      }
      denkt = false; teken(); info.textContent = 'Jij bent aan zet: klik tussen twee puntjes.';
    };
    doos.append(U.el('p', { class: 'opdracht' }, `▦ Kamertje verhuren · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, cfg.uitleg), info, stand, U.el('div', { class: 'dk-wrap' }, bord));
    teken();
    wieBegint(doos.querySelector('.stil'), 'Wie begint?', ikBegin => { ik = ikBegin ? 1 : 2; s.aan = 1; teken(); if (ikBegin) info.textContent = 'Jij begint: klik tussen twee puntjes.'; else computer(); });
    return {
      controleer: () => ({ ok: false, info: true, msg: klaar ? 'Het spel is gedaan. Klik op Nieuwe opgave.' : 'Klik tussen twee puntjes om een lijntje te trekken.' }),
      hint() {
        if (klaar || denkt || s.aan !== ik) return 'Wacht tot je aan zet bent.';
        const l = DK.kam.beste(DK.kam.kloon(s), 4); tip = l; teken();
        if (DK.kam.sluit(s, l)) return 'Je kunt een kamertje sluiten (oranje).';
        return DK.kam.veilig(s, l) ? 'Het oranje lijntje geeft geen derde zijde weg.' : 'Er is geen veilige zet meer. Het oranje lijntje geeft het minst weg.';
      },
      stop() { dood = true; },
      _test: () => ({ lijn: Array.from(s.lijn), aan: s.aan, ik, klaar, denkt, score: [...s.score] }),
    };
  },
});

/* ============================ DAMMEN ============================ */
const DAMCFG = {
  1: { diepte: 1, flater: .35, uitleg: 'De computer speelt nog vrij lukraak.' },
  2: { diepte: 2, ruis: 40, flater: .1, uitleg: 'De computer ziet één zet vooruit.' },
  3: { diepte: 4, ruis: 15, uitleg: 'De computer denkt een paar zetten vooruit. Let op slagzetten!' },
  4: { diepte: 6, tijd: 1400, uitleg: 'De computer rekent ver vooruit.' },
  5: { diepte: 14, tijd: 2600, uitleg: 'De computer speelt zo sterk als hij kan. Heel pittig.' },
};
SPELLEN.push({
  id: 'dammen', naam: 'Dammen', vak: 'denk', icoon: '⛀',
  kort: 'Internationaal dammen op 10 × 10 tegen de computer.',
  uitleg: 'Je speelt dammen op een bord van 10 × 10, zoals in een damclub. Een schijf zet schuin vooruit, één vakje. Slaan doe je door over een stuk van de tegenstander te springen, ook achteruit. Slaan is verplicht, en je moet altijd de slag kiezen waarmee je de meeste stukken slaat. Een schijf die de overkant bereikt, wordt een dam (👑). Een dam zet en slaat over de hele schuine lijn. Wie geen zet meer kan doen of geen stukken meer heeft, verliest. Je partij wordt bewaard: je kunt later verder spelen.',
  maak(n, doos, ctx) {
    const cfg = DAMCFG[n], sleutelOp = `kk_dam_${wieId()}_${n}`;
    let s = DK.dam.start(), ik = 0, klaar = false, denkt = false, dood = false, gekozen = 0, laatst = null, tip = null, notaties = [];
    const info = U.el('div', { class: 'sb-info' }), stand = U.el('div', { class: 'rv-stand' }), bord = U.el('div', { class: 'dm' }), lijst = U.el('div', { class: 'sb-zetten' });
    const bewaar = () => { try { if (klaar || !notaties.length) localStorage.removeItem(sleutelOp); else localStorage.setItem(sleutelOp, JSON.stringify({ b: Array.from(s.b), aan: s.aan, stil: s.stil, ik, notaties, datum: Date.now() })); } catch { } };
    const teken = () => {
      const z = !klaar && !denkt && s.aan === ik ? DK.dam.zetten(s) : [];
      const kanVan = new Set(z.map(m => m.van)), doelen = new Map(z.filter(m => m.van === gekozen).map(m => [m.naar, m]));
      const cellen = [];
      for (let i = 0; i < 100; i++) {
        const r = ik === 0 ? Math.floor(i / 10) : 9 - Math.floor(i / 10), c = ik === 0 ? i % 10 : 9 - i % 10, nr = DK.dam.NR(r, c);
        if (!nr) { cellen.push(U.el('span', { class: 'dm-licht' })); continue; }
        const p = s.b[nr];
        const cls = ['dm-vak']; if (nr === gekozen) cls.push('gekozen'); if (doelen.has(nr)) cls.push('doel'); if (laatst && (laatst.van === nr || laatst.naar === nr)) cls.push('laatst'); if (laatst?.sl?.includes(nr)) cls.push('geslagen'); if (tip && (tip.van === nr || tip.naar === nr)) cls.push('tip'); if (kanVan.has(nr)) cls.push('kan');
        cellen.push(U.el('button', { type: 'button', class: cls.join(' '), 'aria-label': 'veld ' + nr, onclick: () => klik(nr) }, U.el('span', { class: 'dm-nr' }, nr),
          p ? U.el('span', { class: 'dm-stuk ' + (DK.dam.kleur(p) === 0 ? 'w' : 'z') }, DK.dam.isDam(p) ? '👑' : '') : null));
      }
      bord.replaceChildren(...cellen);
      const tel = k => [...s.b].filter(p => p && DK.dam.kleur(p) === k).length;
      stand.replaceChildren(U.el('span', {}, `${ik === 0 ? '⚪ Jij' : '⚪ Computer'}: `, U.el('b', {}, tel(0))), U.el('span', {}, `${ik === 1 ? '⚫ Jij' : '⚫ Computer'}: `, U.el('b', {}, tel(1))));
      lijst.textContent = notaties.reduce((t, x, j) => t + (j % 2 === 0 ? `${j / 2 + 1}. ` : '') + x + (j % 2 ? '  ' : ' '), '');
    };
    const klik = nr => {
      if (klaar || denkt || s.aan !== ik) return;
      const z = DK.dam.zetten(s);
      if (gekozen) { const m = z.find(x => x.van === gekozen && x.naar === nr); if (m) { doeZet(m); return; } }
      if (z.some(x => x.van === nr)) { gekozen = nr === gekozen ? 0 : nr; tip = null; teken(); return; }
      if (s.b[nr] && DK.dam.kleur(s.b[nr]) === ik) info.textContent = z[0]?.sl.length ? 'Slaan is verplicht! Kies een stuk dat kan slaan (lichte rand), en de slag met de meeste stukken.' : 'Dit stuk kan niet zetten.';
      gekozen = 0; teken();
    };
    const einde = () => {
      const st = DK.dam.stand(s); if (!st) return false;
      klaar = true; bewaar(); teken();
      if (st === 'remise') { info.textContent = '🤝 Remise.'; ctx.mislukt('Remise telt nog niet als gewonnen.'); }
      else if (s.aan === ik) { info.textContent = '😕 Je kunt geen zet meer doen: de computer wint.'; ctx.mislukt('De computer won. Probeer opnieuw!'); }
      else { info.textContent = '🎉 De computer kan geen zet meer doen: je wint!'; ctx.klaar(); }
      return true;
    };
    const doeZet = m => {
      notaties.push(DK.dam.notatie(m)); DK.dam.zet(s, m); laatst = m; gekozen = 0; tip = null; bewaar(); teken();
      if (einde()) return;
      if (s.aan !== ik) computer(); else { info.textContent = 'Jij bent aan zet.'; teken(); }
    };
    const computer = async () => {
      denkt = true; info.textContent = 'De computer denkt na…'; teken();
      const t0 = Date.now(); const r = await DenkWerk.vraag('dam', { b: Array.from(s.b), aan: s.aan, stil: s.stil, hist: s.hist, opties: cfg });
      if (dood || r === undefined) return; await pauze(Math.max(0, 600 - (Date.now() - t0))); if (dood) return;
      denkt = false;
      const z = DK.dam.zetten(s); const m = (r && z.find(x => x.van === r.van && x.naar === r.naar && x.sl.join() === r.sl.join())) || z[0];
      if (!m) { einde(); return; }
      doeZet(m);
      if (!klaar) info.textContent = m.sl.length ? `De computer sloeg ${m.sl.length === 1 ? 'een stuk' : m.sl.length + ' stukken'} (${DK.dam.notatie(m)}). Jij bent aan zet.` : `De computer speelde ${DK.dam.notatie(m)}. Jij bent aan zet.`;
    };
    const begin = (kleur, oud) => {
      ik = kleur;
      if (oud) { s = DK.dam.nieuw(Int8Array.from(oud.b), oud.aan); s.stil = oud.stil || 0; notaties = oud.notaties || []; }
      teken();
      if (s.aan !== ik) computer(); else info.textContent = oud ? 'Je partij is terug. Jij bent aan zet.' : 'Jij begint met wit: klik op een schijf en dan op een vakje.';
    };
    doos.append(U.el('p', { class: 'opdracht' }, `⛀ Dammen · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, cfg.uitleg), info, stand,
      U.el('div', { class: 'sb-spel' }, U.el('div', { class: 'dk-wrap' }, bord), U.el('div', { class: 'sb-zij' }, U.el('b', {}, 'Zetten'), lijst,
        U.el('label', { class: 'vink' }, U.el('input', { type: 'checkbox', onchange: e => bord.classList.toggle('nummers', e.target.checked) }), ' veldnummers tonen'),
        U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { if (klaar || !confirm('Wil je echt opgeven?')) return; klaar = true; bewaar(); teken(); info.textContent = '🏳 Je gaf op.'; ctx.mislukt('Je gaf op. Klik op Nieuwe opgave voor een nieuwe partij.'); } }, '🏳 Opgeven'))));
    teken();
    let oud = null; try { oud = JSON.parse(localStorage.getItem(sleutelOp)); } catch { }
    const keuze = U.el('div', { class: 'dk-keuze' }); doos.querySelector('.stil').after(keuze);
    if (oud?.notaties?.length && Date.now() - oud.datum < 30 * 864e5) {
      info.textContent = `Je hebt nog een partij bezig (${Math.ceil(oud.notaties.length / 2)} zetten). Verder spelen?`;
      keuze.append(U.el('button', { type: 'button', class: 'knop klein', onclick: () => { keuze.remove(); begin(oud.ik, oud); } }, '▶ Verder spelen'),
        U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { try { localStorage.removeItem(sleutelOp); } catch { } keuze.remove(); kies(); } }, 'Nieuwe partij'));
    } else kies();
    function kies() {
      const k = U.el('div', { class: 'dk-keuze' }, U.el('span', {}, 'Wit begint. Ik speel met: '),
        U.el('button', { type: 'button', class: 'knop klein', onclick: () => { k.remove(); begin(0); } }, '⚪ Wit'),
        U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { k.remove(); begin(1); } }, '⚫ Zwart'));
      doos.querySelector('.stil').after(k);
    }
    return {
      controleer: () => ({ ok: false, info: true, msg: klaar ? 'De partij is gedaan. Klik op Nieuwe opgave.' : 'Klik op een schijf en dan op het vakje waar ze naartoe moet.' }),
      hint() {
        if (klaar || denkt || s.aan !== ik) return 'Wacht tot je aan zet bent.';
        DenkWerk.vraag('dam', { b: Array.from(s.b), aan: s.aan, stil: s.stil, hist: s.hist, opties: { diepte: 7, tijd: 1500 } }).then(r => { if (!dood && r) { tip = r; teken(); info.textContent = `💡 Een goede zet: ${DK.dam.notatie(r)} (oranje).`; } });
        return 'De computer zoekt een goede zet voor je…';
      },
      stop() { dood = true; DenkWerk.stop(); bewaar(); },
      _test: () => ({ b: Array.from(s.b), aan: s.aan, ik, klaar, denkt, n: notaties.length }),
    };
  },
});
