'use strict';
/* ======================= DENKSPELLEN (2): puzzels — Mastermind, Simon zegt, Stapstenen, Parkeerpuzzel, Mijnenveger, Sokoban ======================= */
/* toetsenbord: pijltjes voor het spel dat nu openstaat */
const pijlToetsen = opPijl => {
  const f = e => {
    if (/input|textarea|select/i.test(document.activeElement?.tagName || '')) return;
    const d = { ArrowUp: 'boven', ArrowDown: 'onder', ArrowLeft: 'links', ArrowRight: 'rechts' }[e.key];
    if (d) { e.preventDefault(); opPijl(d); }
  };
  document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f);
};
const pijlKnoppen = (opPijl, extra = {}) => U.el('div', { class: 'dk-pijlen' },
  ...[['boven', '▲'], ['links', '◀'], ['onder', '▼'], ['rechts', '▶']].map(([d, t]) => U.el('button', { type: 'button', class: 'dk-pijl ' + d + (extra.tip === d ? ' tip' : ''), 'aria-label': d, onclick: () => opPijl(d) }, t)));
const denkPool = (soort, n) => (typeof DENKPUZZELS !== 'undefined' && DENKPUZZELS[soort]?.[n]) || [];

/* ============================ MASTERMIND ============================ */
const MMKLEUR = [['#E53935', 'rood'], ['#1E88E5', 'blauw'], ['#43A047', 'groen'], ['#FDD835', 'geel'], ['#8E24AA', 'paars'], ['#FB8C00', 'oranje'], ['#EC407A', 'roze'], ['#00ACC1', 'turkoois']];
const MMCFG = {
  1: { k: 4, p: 3, dubbel: false, max: 10, uitleg: '4 kleuren, 3 plaatsen. Elke kleur komt hoogstens één keer voor. Je hebt 10 pogingen.' },
  2: { k: 6, p: 4, dubbel: false, max: 10, uitleg: '6 kleuren, 4 plaatsen. Elke kleur komt hoogstens één keer voor. Je hebt 10 pogingen.' },
  3: { k: 6, p: 4, dubbel: true, max: 10, uitleg: '6 kleuren, 4 plaatsen. Een kleur mag nu meer dan één keer voorkomen! Je hebt 10 pogingen.' },
  4: { k: 7, p: 5, dubbel: true, max: 10, uitleg: '7 kleuren, 5 plaatsen, kleuren mogen dubbel. Je hebt 10 pogingen.' },
  5: { k: 8, p: 5, dubbel: true, max: 9, uitleg: '8 kleuren, 5 plaatsen, kleuren mogen dubbel. Slechts 9 pogingen: elke poging moet slim zijn.' },
};
SPELLEN.push({
  id: 'mastermind', naam: 'Mastermind', vak: 'denk', icoon: '🎯',
  kort: 'Kraak de geheime kleurencode door logisch te redeneren.',
  uitleg: 'De computer verstopt een geheime code van gekleurde pinnen. Probeer hem te raden. Na elke poging krijg je een aanwijzing: ● (zwart) = juiste kleur op de juiste plaats, ○ (wit) = juiste kleur maar op een verkeerde plaats. Je weet niet welke pin welk bolletje kreeg: dat moet je zelf afleiden! Klik op de kleuren om je code te maken (klik op een gevulde plaats om ze weer leeg te maken) en klik op Controleer.',
  maak(n, doos, ctx) {
    const c = MMCFG[n], code = DK.mm.code(c.k, c.p, c.dubbel), pogingen = []; let gok = Array(c.p).fill(null), klaar = false, tipNr = 0, alleCodes = null;
    const lijst = U.el('div', { class: 'mm-lijst' }), rij = U.el('div', { class: 'mm-rij huidig' }), info = U.el('div', { class: 'sb-info' });
    const pin = (x, extra = {}) => U.el('span', { class: 'mm-pin' + (x == null ? ' leeg' : ''), style: x == null ? '' : `--kl:${MMKLEUR[x][0]}`, title: x == null ? '' : MMKLEUR[x][1], ...extra }, x == null ? '' : String(x + 1));
    const tekenRij = () => rij.replaceChildren(...gok.map((x, i) => U.el('button', { type: 'button', class: 'mm-plek', 'aria-label': `plaats ${i + 1}`, onclick: () => { if (klaar) return; gok[i] = null; tekenRij(); } }, pin(x))));
    const tekenLijst = () => lijst.replaceChildren(...pogingen.map((p, j) => U.el('div', { class: 'mm-rij' }, U.el('span', { class: 'mm-nr' }, j + 1), ...p.gok.map(x => pin(x)),
      U.el('span', { class: 'mm-score', title: `${p.zwart} zwart, ${p.wit} wit` }, '●'.repeat(p.zwart), U.el('span', { class: 'mm-wit' }, '○'.repeat(p.wit)), !p.zwart && !p.wit ? '—' : ''))));
    const kleuren = U.el('div', { class: 'mm-kleuren' }, ...Array.from({ length: c.k }, (_, x) => U.el('button', { type: 'button', class: 'mm-kies', 'aria-label': MMKLEUR[x][1], onclick: () => {
      if (klaar) return; const i = gok.indexOf(null); if (i < 0) return;
      if (!c.dubbel && gok.includes(x)) { info.textContent = 'Op dit niveau komt elke kleur maar één keer voor.'; return; }
      gok[i] = x; tekenRij();
    } }, pin(x))));
    tekenRij();
    doos.append(U.el('p', { class: 'opdracht' }, `🎯 Mastermind · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, c.uitleg), lijst, rij, kleuren, info,
      U.el('p', { class: 'stil' }, `Nog ${c.max} pogingen.`));
    const nogEl = doos.lastChild;
    return {
      controleer() {
        if (klaar) return { ok: false, info: true, msg: 'Klik op Nieuwe opgave.' };
        if (gok.includes(null)) return { ok: false, info: true, msg: `Vul eerst alle ${c.p} plaatsen.` };
        const [zwart, wit] = DK.mm.score(code, gok); pogingen.push({ gok: [...gok], zwart, wit }); tekenLijst(); info.textContent = '';
        if (zwart === c.p) { klaar = true; return { ok: true, msg: `Gekraakt in ${pogingen.length} ${pogingen.length === 1 ? 'poging' : 'pogingen'}!` }; }
        gok = Array(c.p).fill(null); tekenRij();
        nogEl.textContent = `Nog ${c.max - pogingen.length} ${c.max - pogingen.length === 1 ? 'poging' : 'pogingen'}.`;
        if (pogingen.length >= c.max) { klaar = true; rij.replaceChildren(...code.map(x => pin(x))); ctx.mislukt('Geen pogingen meer. De code staat hierboven.'); return { ok: false, info: true, msg: '' }; }
        return { ok: false, msg: `${zwart} × ● en ${wit} × ○. Wat weet je nu?` };
      },
      hint() {
        alleCodes = alleCodes || DK.mm.alle(c.k, c.p, c.dubbel);
        const mog = DK.mm.mogelijk(alleCodes, pogingen); tipNr++;
        if (tipNr === 1) return `Er ${mog.length === 1 ? 'is nog 1 code' : 'zijn nog ' + mog.length + ' codes'} mogelijk die bij al je aanwijzingen passen.`;
        if (tipNr === 2) return 'Per plaats nog mogelijk: ' + Array.from({ length: c.p }, (_, i) => `${i + 1}: ${[...new Set(mog.map(x => x[i] + 1))].sort().join(',')}`).join(' · ');
        const k = mog[Math.floor(Math.random() * mog.length)]; gok = [...k]; tekenRij();
        return 'Ik vulde een code in die bij al je aanwijzingen past. Klik op Controleer.';
      },
      _test: () => ({ code: [...code] }),
    };
  },
});

/* ============================ SIMON ZEGT ============================ */
const SIMCFG = {
  1: { knoppen: 4, doel: 6, snel: 650, uitleg: 'Onthoud een reeks van 6 kleuren.' },
  2: { knoppen: 4, doel: 9, snel: 560, uitleg: 'Onthoud een reeks van 9 kleuren.' },
  3: { knoppen: 6, doel: 9, snel: 520, uitleg: '6 knoppen, een reeks van 9.' },
  4: { knoppen: 6, doel: 12, snel: 420, uitleg: '6 knoppen, sneller, een reeks van 12.' },
  5: { knoppen: 6, doel: 8, snel: 520, achteruit: true, uitleg: '6 knoppen en de reeks moet je ACHTERSTEVOREN herhalen: van de laatste naar de eerste. Tot 8.' },
};
const SIMKL = [['#E53935', 262], ['#1E88E5', 330], ['#43A047', 392], ['#FDD835', 523], ['#8E24AA', 294], ['#FB8C00', 440]];
SPELLEN.push({
  id: 'simon', naam: 'Simon zegt', vak: 'denk', icoon: '🔊',
  kort: 'Onthoud een reeks die steeds langer wordt.',
  uitleg: 'Kijk en luister: de knoppen lichten op in een reeks. Herhaal de reeks door op de knoppen te klikken. Lukt het, dan komt er één kleur bij. Haal je de doellengte, dan heb je de medaille. Eén fout mag: dan zie je dezelfde reeks nog eens. Tip: geef de kleuren een naam of zeg ze stil op, of zoek een patroon. Op diamant herhaal je de reeks achterstevoren.',
  maak(n, doos, ctx) {
    const c = SIMCFG[n]; let reeks = [], invoer = [], bezig = false, klaar = false, fouten = 0, dood = false, audio = null;
    const info = U.el('div', { class: 'sb-info' }), voortgang = U.el('div', { class: 'rv-stand' });
    const toon = (i, ms) => new Promise(r => {
      const k = knoppen[i]; k.classList.add('aan');
      try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = SIMKL[i][1]; o.type = 'triangle'; g.gain.setValueAtTime(.18, audio.currentTime); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + ms / 1000); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + ms / 1000); } catch { }
      setTimeout(() => { k.classList.remove('aan'); setTimeout(r, ms * .35); }, ms * .75);
    });
    const knoppen = Array.from({ length: c.knoppen }, (_, i) => U.el('button', { type: 'button', class: 'sim-knop', style: `--kl:${SIMKL[i][0]}`, 'aria-label': `knop ${i + 1}`, onclick: () => druk(i) }));
    const speelReeks = async () => {
      bezig = true; info.textContent = 'Kijk en luister…'; await pauze(500);
      for (const i of reeks) { if (dood) return; await toon(i, c.snel); }
      bezig = false; invoer = []; info.textContent = c.achteruit ? 'Nu jij: herhaal de reeks ACHTERSTEVOREN.' : 'Nu jij: herhaal de reeks.';
    };
    const volgende = () => { reeks.push(Math.floor(Math.random() * c.knoppen)); voortgang.textContent = `Reeks van ${reeks.length} · doel: ${c.doel}`; speelReeks(); };
    const druk = async i => {
      if (bezig || klaar || !reeks.length) return;
      toon(i, 260); invoer.push(i);
      const verwacht = c.achteruit ? [...reeks].reverse() : reeks, pos = invoer.length - 1;
      if (invoer[pos] !== verwacht[pos]) {
        fouten++;
        if (fouten >= 2) { klaar = true; info.textContent = `Helaas. Je haalde een reeks van ${reeks.length - 1}.`; ctx.mislukt(`Je haalde een reeks van ${reeks.length - 1}. Het doel was ${c.doel}.`); return; }
        info.textContent = '✖ Oei, fout. Je krijgt dezelfde reeks nog één keer.'; bezig = true; await pauze(900); speelReeks(); return;
      }
      if (invoer.length === reeks.length) {
        if (reeks.length >= c.doel) { klaar = true; info.textContent = `🎉 Een reeks van ${reeks.length}!`; ctx.klaar(); return; }
        bezig = true; info.textContent = '✔ Goed!'; await pauze(700); volgende();
      }
    };
    const start = U.el('button', { type: 'button', class: 'knop', onclick: () => { start.remove(); volgende(); } }, '▶ Start');
    doos.append(U.el('p', { class: 'opdracht' }, `🔊 Simon zegt · ${NIVEAUS[n]}`), U.el('p', { class: 'stil' }, c.uitleg), voortgang, info,
      U.el('div', { class: 'dk-wrap' }, U.el('div', { class: 'sim n' + c.knoppen }, knoppen)), U.el('div', { class: 'knoppenrij' }, start));
    return {
      controleer: () => ({ ok: false, info: true, msg: 'Klik op de knoppen in de juiste volgorde.' }),
      hint() { if (!reeks.length || bezig || klaar) return 'Klik eerst op Start.'; speelReeks(); return 'Ik toon de reeks nog eens.'; },
      stop() { dood = true; try { audio?.close(); } catch { } },
      _test: () => ({ reeks: [...reeks], bezig, klaar }),
    };
  },
});

/* ============================ STAPSTENEN ============================ */
SPELLEN.push({
  id: 'stapstenen', naam: 'Stapstenen', vak: 'denk', icoon: '🕷️',
  kort: 'Laat de spin springen tot alle gekleurde stenen weg zijn.',
  uitleg: 'De spin springt met de pijltjes (of de pijltoetsen) naar de eerstvolgende steen in die richting. Als ze een steen VERLAAT: een rode steen verdwijnt, een oranje wordt rood, een groene wordt oranje. Witte stenen blijven altijd. Spring je op een paarse steen, dan beland je meteen op de andere paarse. Ligt er geen steen in die richting, dan valt de spin in het water en begin je opnieuw. Maak alle rode, oranje en groene stenen weg. Denk vooruit: waar sta je op het einde?',
  maak(n, doos, ctx) {
    const pz = DK.stap.maak(n); let dood = false;
    if (!pz) { doos.append(U.el('p', {}, 'Deze opgave lukte niet. Klik op Nieuwe opgave.')); return { controleer: () => ({ ok: false, info: true, msg: '' }), hint: () => '' }; }
    let t = { pos: pz.start, levens: pz.levens.slice() }, sprongen = 0, klaar = false, tip = null;
    const info = U.el('div', { class: 'sb-info' }), veld = U.el('div', { class: 'st', style: `--w:${pz.W}` }), pijlVak = U.el('div');
    const teken = () => {
      veld.replaceChildren(...Array.from({ length: pz.W * pz.H }, (_, i) => {
        const st = pz.stenen[i]; let cls = 'st-water';
        if (st && (st.t !== 'c' || t.levens[st.i] > 0)) cls = 'st-steen ' + (st.t === 'w' ? 'wit' : st.t === 'p' ? 'paars' : ['', 'rood', 'oranje', 'groen'][t.levens[st.i]]);
        return U.el('button', { type: 'button', class: 'st-vak ' + cls + (i === tip ? ' tip' : ''), 'aria-label': 'vak', onclick: () => klikVak(i) }, i === t.pos ? U.el('span', { class: 'st-spin' }, '🕷️') : null);
      }));
      pijlVak.replaceChildren(pijlKnoppen(spring, { tip: tip != null ? richtingNaar(tip) : null }));
    };
    const richtingNaar = i => Object.keys(DK.stap.RICHT).find(d => DK.stap.doel(pz, t.pos, t.levens, d) === i) || null;
    const klikVak = i => { const d = richtingNaar(i); if (d) spring(d); else if (i !== t.pos) info.textContent = 'Daar kan de spin niet in één sprong naartoe: ze springt altijd naar de eerstvolgende steen in een rechte lijn.'; };
    const opnieuw = () => { t = { pos: pz.start, levens: pz.levens.slice() }; sprongen = 0; klaar = false; tip = null; teken(); };
    const spring = d => {
      if (klaar || dood) return;
      const t2 = DK.stap.spring(pz, t, d); tip = null;
      if (!t2) { info.textContent = '💦 Plons! In die richting ligt geen steen. Je begint opnieuw.'; veld.classList.add('plons'); setTimeout(() => veld.classList.remove('plons'), 600); opnieuw(); return; }
      t = t2; sprongen++; teken();
      if (DK.stap.klaar(t)) { klaar = true; info.textContent = `🎉 Alle gekleurde stenen zijn weg, in ${sprongen} sprongen!`; ctx.klaar(); return; }
      const nog = t.levens.reduce((a, l) => a + Math.max(0, l), 0);
      info.textContent = `Sprong ${sprongen}. Nog ${nog} ${nog === 1 ? 'keer' : 'keer'} een steen verlaten.`;
    };
    const losPijl = pijlToetsen(spring);
    doos.append(U.el('p', { class: 'opdracht' }, `🕷️ Stapstenen · ${NIVEAUS[n]}`), info, U.el('div', { class: 'st-wrap' }, veld, U.el('div', {}, pijlVak, U.el('div', { class: 'st-legende' },
      U.el('span', { class: 'st-mini groen' }), ' 3× ', U.el('span', { class: 'st-mini oranje' }), ' 2× ', U.el('span', { class: 'st-mini rood' }), ' 1× ', U.el('span', { class: 'st-mini wit' }), ' blijft ', ...(n >= 4 ? [U.el('span', { class: 'st-mini paars' }), ' teleport'] : [])),
      U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { opnieuw(); info.textContent = 'Opnieuw begonnen.'; } }, '↺ Opnieuw'))));
    teken(); info.textContent = 'Klik op een pijl, op een pijltoets of op de steen waar de spin naartoe moet.';
    return {
      controleer: () => ({ ok: false, info: true, msg: 'Laat de spin springen met de pijltjes.' }),
      hint() {
        if (klaar) return 'Klaar!';
        const opl = DK.stap.los(pz, t, 150000);
        if (!opl) return 'Vanaf hier lukt het niet meer. Klik op ↺ Opnieuw.';
        tip = DK.stap.doel(pz, t.pos, t.levens, opl[0]); teken();
        return `Spring naar ${{ boven: 'boven', onder: 'onder', links: 'links', rechts: 'rechts' }[opl[0]]} (oranje).`;
      },
      stop() { dood = true; losPijl(); },
      _test: () => ({ pz, t, opl: DK.stap.los(pz, t) }),
    };
  },
});

/* ============================ PARKEERPUZZEL ============================ */
const PARKKL = ['#E53935', '#1E88E5', '#43A047', '#FDD835', '#8E24AA', '#FB8C00', '#EC407A', '#00ACC1', '#6D4C41', '#7CB342', '#3949AB', '#F4511E', '#26A69A', '#C0CA33', '#5E35B1'];
SPELLEN.push({
  id: 'parkeren', naam: 'Parkeerpuzzel', vak: 'denk', icoon: '🚗',
  kort: 'Rijd de rode auto uit de volle parking.',
  uitleg: 'De rode auto moet de parking uit, via de opening rechts. Auto\'s en vrachtwagens rijden alleen vooruit of achteruit, nooit opzij. Klik op een voertuig en daarna op het vakje waar het naartoe moet (of gebruik de pijltoetsen). Een voertuig verplaatsen telt als één zet, hoe ver je het ook rijdt. Lukt het in het minimum aantal zetten?',
  maak(n, doos, ctx) {
    const pool = denkPool('park', n);
    let pz = null;
    if (pool.length) { const k = Vers.kies(pool.map(p => JSON.stringify(p.t) + JSON.stringify(p.v)), 1)[0]; pz = pool.find(p => JSON.stringify(p.t) + JSON.stringify(p.v) === k); }
    else pz = (() => { const x = DK.park.maak(8 + n, [0, 4, 8, 12, 16, 20][n], 99); return x && { v: x.v.map(y => y.hor ? [y.r, -1, y.len] : [-1, y.k, y.len]), t: x.t, d: x.min }; })();
    if (!pz) { doos.append(U.el('p', {}, 'Deze opgave lukte niet. Klik op Nieuwe opgave.')); return { controleer: () => ({ ok: false, info: true, msg: '' }), hint: () => '' }; }
    const v = pz.v.map(([r, k, len]) => r >= 0 ? { r, len, hor: true } : { k, len, hor: false });
    let t = pz.t.slice(), gekozen = -1, zetten = 0, laatsteV = -1, klaar = false, tip = null, dood = false;
    const info = U.el('div', { class: 'sb-info' }), veld = U.el('div', { class: 'pk' });
    const teken = () => {
      const b = DK.park.bezet(v, t), vakken = [];
      for (let i = 0; i < 36; i++) vakken.push(U.el('button', { type: 'button', class: 'pk-vak' + (tip && tip.vakken.includes(i) ? ' tip' : ''), style: `grid-row:${Math.floor(i / 6) + 1};grid-column:${i % 6 + 1}`, 'aria-label': 'vak', onclick: () => klikVak(i) }));
      const auto = v.map((x, i) => {
        const r = x.hor ? x.r : t[i], k = x.hor ? t[i] : x.k;
        return U.el('button', { type: 'button', class: 'pk-auto' + (i === 0 ? ' rood' : '') + (i === gekozen ? ' gekozen' : '') + (tip?.i === i ? ' tip' : '') + (x.hor ? ' hor' : ' ver'), style: `grid-row:${r + 1} / span ${x.hor ? 1 : x.len};grid-column:${k + 1} / span ${x.hor ? x.len : 1};--kl:${i === 0 ? '#D32F2F' : PARKKL[i % PARKKL.length]}`, 'aria-label': i === 0 ? 'rode auto' : 'voertuig', onclick: () => { if (klaar) return; gekozen = gekozen === i ? -1 : i; tip = null; teken(); } }, i === 0 ? '🚗' : x.len === 3 ? '🚚' : '');
      });
      veld.replaceChildren(...vakken, ...auto, U.el('span', { class: 'pk-uitgang' }, '➜'));
      void b;
    };
    const verplaats = (i, naar) => {
      t[i] = naar; if (i !== laatsteV) { zetten++; laatsteV = i; }
      tip = null; teken();
      if (DK.park.opgelost(t)) { klaar = true; veld.classList.add('weg'); info.textContent = `🎉 De rode auto is buiten, in ${zetten} zetten!${zetten <= pz.d ? ' Dat is het minimum!' : ` (Het kan in ${pz.d}.)`}`; ctx.klaar(); return; }
      info.textContent = `${zetten} ${zetten === 1 ? 'zet' : 'zetten'} · minimum: ${pz.d}`;
    };
    const klikVak = cel => {
      if (klaar || gekozen < 0) return;
      const x = v[gekozen], r = Math.floor(cel / 6), k = cel % 6;
      if (x.hor ? r !== x.r : k !== x.k) { info.textContent = 'Een voertuig rijdt alleen vooruit of achteruit, niet opzij.'; return; }
      const doelPos = x.hor ? k : r, nu = t[gekozen];
      const nieuw = doelPos < nu ? doelPos : doelPos > nu + x.len - 1 ? doelPos - x.len + 1 : nu;
      if (nieuw === nu) return;
      const mogelijk = DK.park.buren(v, t).some(nb => nb.i === gekozen && nb.naar === nieuw);
      if (!mogelijk) { info.textContent = 'De weg is niet vrij.'; return; }
      verplaats(gekozen, nieuw);
    };
    const losPijl = pijlToetsen(d => {
      if (klaar || gekozen < 0) return; const x = v[gekozen];
      const stap = x.hor ? { links: -1, rechts: 1 }[d] : { boven: -1, onder: 1 }[d]; if (!stap) return;
      if (DK.park.buren(v, t).some(nb => nb.i === gekozen && nb.naar === t[gekozen] + stap)) verplaats(gekozen, t[gekozen] + stap);
    });
    doos.append(U.el('p', { class: 'opdracht' }, `🚗 Parkeerpuzzel · ${NIVEAUS[n]}`), info, U.el('div', { class: 'dk-wrap' }, veld),
      U.el('div', { class: 'knoppenrij' }, U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { t = pz.t.slice(); zetten = 0; laatsteV = -1; gekozen = -1; tip = null; teken(); info.textContent = `Opnieuw. Minimum: ${pz.d} zetten.`; } }, '↺ Opnieuw')));
    teken(); info.textContent = `Rijd de rode auto naar de uitgang. Minimum: ${pz.d} zetten.`;
    return {
      controleer: () => ({ ok: false, info: true, msg: 'Klik op een voertuig en daarna op een vakje in zijn rij of kolom.' }),
      hint() {
        if (klaar) return 'Klaar!';
        DenkWerk.vraag('park', { v, t: t.slice() }).then(pad => {
          if (dood || !pad?.length) return; const z = pad[0], x = v[z.i];
          const vakken = []; for (let j = 0; j < x.len; j++) vakken.push(x.hor ? x.r * 6 + z.naar + j : (z.naar + j) * 6 + x.k);
          tip = { i: z.i, vakken }; gekozen = z.i; teken(); info.textContent = `💡 Verplaats het oranje omrande voertuig naar de oranje vakjes. (Nog ${pad.length} ${pad.length === 1 ? 'zet' : 'zetten'} vanaf hier.)`;
        });
        return 'Ik zoek de kortste weg…';
      },
      stop() { dood = true; losPijl(); DenkWerk.stop(); },
      _test: () => ({ v, t: t.slice(), d: pz.d, klaar }),
    };
  },
});

/* ============================ MIJNENVEGER (zonder gokken) ============================ */
const MIJNCFG = { 1: [8, 8, 8], 2: [9, 9, 12], 3: [10, 10, 17], 4: [12, 12, 26], 5: [14, 14, 38] };
SPELLEN.push({
  id: 'mijnenveger', naam: 'Mijnenveger', vak: 'denk', icoon: '💣',
  kort: 'Vind alle veilige vakjes door logisch te redeneren. Gokken is nooit nodig.',
  uitleg: 'Elk getal zegt hoeveel mijnen er in de 8 vakjes eromheen liggen. Klik op een vakje om het te openen. Ben je zeker dat er een mijn ligt, zet er dan een vlag op (rechtsklik, of zet de vlagmodus aan). Open alle vakjes zonder mijn. Deze velden zijn zo gemaakt dat je NOOIT hoeft te gokken: er is altijd een vakje waarvan je zeker kunt weten of het veilig is. Een mijn openen = boem.',
  maak(n, doos, ctx) {
    const [W, H, M] = MIJNCFG[n], pz = DK.mijn.maak(W, H, M);
    if (!pz) { doos.append(U.el('p', {}, 'Deze opgave lukte niet. Klik op Nieuwe opgave.')); return { controleer: () => ({ ok: false, info: true, msg: '' }), hint: () => '' }; }
    const mijnen = new Set(pz.mijnen), open = new Set(), vlag = new Set(); let klaar = false, vlagModus = false, tip = -1, boem = -1;
    DK.mijn.openen(W, H, pz.getal, open, pz.start);
    const info = U.el('div', { class: 'sb-info' }), veld = U.el('div', { class: 'mv', style: `--w:${W}` });
    const vlagKnop = U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { vlagModus = !vlagModus; vlagKnop.classList.toggle('aan', vlagModus); vlagKnop.textContent = vlagModus ? '🚩 Vlagmodus: AAN' : '🚩 Vlagmodus: uit'; } }, '🚩 Vlagmodus: uit');
    const teken = () => {
      veld.replaceChildren(...Array.from({ length: W * H }, (_, i) => {
        const o = open.has(i), g = pz.getal[i];
        let inhoud = null, cls = 'mv-vak';
        if (o) { cls += ' open'; if (g > 0) inhoud = U.el('span', { class: 'mv-g g' + g }, g); }
        else if (klaar && mijnen.has(i)) { cls += ' mijn' + (i === boem ? ' boem' : ''); inhoud = '💣'; }
        else if (vlag.has(i)) inhoud = '🚩';
        if (i === tip) cls += ' tip'; if (i === pz.start) cls += ' start';
        return U.el('button', { type: 'button', class: cls, 'aria-label': 'vak', onclick: () => klik(i, vlagModus), oncontextmenu: e => { e.preventDefault(); klik(i, true); } }, inhoud);
      }));
    };
    const klik = (i, alsVlag) => {
      if (klaar || open.has(i)) return; tip = -1;
      if (alsVlag) { vlag.has(i) ? vlag.delete(i) : vlag.add(i); teken(); info.textContent = `🚩 ${vlag.size} van ${M} mijnen gemarkeerd.`; return; }
      if (vlag.has(i)) { info.textContent = 'Hier staat een vlag. Haal ze eerst weg (rechtsklik of vlagmodus).'; return; }
      if (mijnen.has(i)) { klaar = true; boem = i; teken(); info.textContent = '💥 Boem! Daar lag een mijn.'; ctx.mislukt('Boem! Je opende een mijn. Tip: open alleen vakjes waarvan je ZEKER bent dat ze veilig zijn.'); return; }
      DK.mijn.openen(W, H, pz.getal, open, i); teken();
      if (open.size === W * H - M) { klaar = true; teken(); info.textContent = '🎉 Alle veilige vakjes zijn open!'; ctx.klaar(); return; }
      info.textContent = `🚩 ${vlag.size} van ${M} mijnen gemarkeerd.`;
    };
    doos.append(U.el('p', { class: 'opdracht' }, `💣 Mijnenveger · ${NIVEAUS[n]} · ${W} × ${H}, ${M} mijnen`), info, U.el('div', { class: 'dk-wrap' }, veld), U.el('div', { class: 'knoppenrij' }, vlagKnop));
    teken(); info.textContent = 'Het startgebied ligt al open. Redeneer verder vanuit de getallen.';
    return {
      controleer: () => ({ ok: false, info: true, msg: 'Open vakjes door erop te klikken.' }),
      hint() {
        if (klaar) return 'Klaar!';
        const { veilig, mijn } = DK.mijn.afleiden(W, H, pz.getal, open, new Set(), M);
        const v = [...veilig].find(i => !open.has(i));
        if (v != null) { tip = v; teken(); return 'Het oranje vakje is zeker veilig. Kun je uitleggen waarom?'; }
        const m = [...mijn].find(i => !vlag.has(i));
        if (m != null) { tip = m; teken(); return 'Onder het oranje vakje ligt zeker een mijn: zet er een vlag op.'; }
        return 'Kijk naar een getal met precies zoveel gesloten vakjes rond zich als het getal zegt.';
      },
      _test: () => ({ mijnen: [...mijnen], open: open.size, W, H, M, klaar }),
    };
  },
});

/* ============================ SOKOBAN ============================ */
SPELLEN.push({
  id: 'sokoban', naam: 'Sokoban', vak: 'denk', icoon: '📦',
  kort: 'Duw alle kisten op hun plaats.',
  uitleg: 'Jij bent de kangoeroe 🦘. Duw alle kisten 📦 naar de doelen ◎. Je kunt een kist alleen DUWEN, nooit trekken, en maar één kist tegelijk. Let op: een kist in een hoek krijg je er nooit meer uit! Beweeg met de pijltjes, de pijltoetsen, of klik op een vakje om ernaartoe te lopen. Een zet terugnemen mag.',
  maak(n, doos, ctx) {
    const pool = denkPool('sok', n);
    if (!pool.length) { doos.append(U.el('p', {}, 'Er zijn nog geen puzzels voor dit niveau.')); return { controleer: () => ({ ok: false, info: true, msg: '' }), hint: () => '' }; }
    const keuze = Vers.kies(pool.map(p => p.t), 1)[0], pzRuw = pool.find(p => p.t === keuze), p = DK.sok.lees(pzRuw.t), dd = DK.sok.dood(p);
    let kisten = p.kisten.slice(), speler = p.speler, stappen = 0, duwen = 0, klaar = false, tip = null, dood = false; const geschiedenis = [];
    const info = U.el('div', { class: 'sb-info' }), veld = U.el('div', { class: 'sk', style: `--w:${p.W}` }), pijlVak = U.el('div');
    const teken = () => {
      const set = new Set(kisten);
      veld.replaceChildren(...Array.from({ length: p.W * p.H }, (_, i) => {
        if (p.muur[i]) { const binnenrand = [-1, 1, -p.W, p.W].some(d => i + d >= 0 && i + d < p.W * p.H && !p.muur[i + d] && Math.abs((i + d) % p.W - i % p.W) <= 1); return U.el('span', { class: 'sk-vak ' + (binnenrand ? 'muur' : 'buiten') }); }
        const cls = ['sk-vak', 'vloer']; if (p.doel[i]) cls.push('doel'); if (tip && (tip.kist === i)) cls.push('tip');
        return U.el('button', { type: 'button', class: cls.join(' '), 'aria-label': 'vak', onclick: () => klikVak(i) },
          set.has(i) ? U.el('span', { class: 'sk-kist' + (p.doel[i] ? ' op' : '') + (dd[i] ? ' vast' : '') }, '📦') : i === speler ? U.el('span', { class: 'sk-speler' }, '🦘') : p.doel[i] ? U.el('span', { class: 'sk-doel' }, '◎') : null);
      }));
      pijlVak.replaceChildren(pijlKnoppen(stap, { tip: tip?.dir }));
    };
    const D = { boven: [0, -1], onder: [0, 1], links: [-1, 0], rechts: [1, 0] };
    const stap = (d, stil) => {
      if (klaar || dood) return false;
      const [dx, dy] = D[d], x = speler % p.W + dx, y = Math.floor(speler / p.W) + dy, j = y * p.W + x;
      if (x < 0 || y < 0 || x >= p.W || y >= p.H || p.muur[j]) return false;
      const ki = kisten.indexOf(j);
      if (ki >= 0) {
        const x2 = x + dx, y2 = y + dy, j2 = y2 * p.W + x2;
        if (x2 < 0 || y2 < 0 || x2 >= p.W || y2 >= p.H || p.muur[j2] || kisten.includes(j2)) { if (!stil) info.textContent = 'Die kist kan niet verder.'; return false; }
        geschiedenis.push({ kisten: kisten.slice(), speler, stappen, duwen });
        kisten = kisten.map(k => k === j ? j2 : k); duwen++;
      } else geschiedenis.push({ kisten: kisten.slice(), speler, stappen, duwen });
      speler = j; stappen++; tip = null;
      if (!stil) na();
      return true;
    };
    const na = () => {
      teken();
      if (kisten.every(k => p.doel[k])) { klaar = true; info.textContent = `🎉 Alle kisten staan op hun plaats! ${duwen} keer geduwd (minimum: ${pzRuw.d}).`; ctx.klaar(); return; }
      const vast = kisten.some(k => dd[k]);
      info.textContent = `${stappen} stappen · ${duwen} keer geduwd · minimum: ${pzRuw.d} keer duwen${vast ? ' · ⚠️ Een kist zit vast in een hoek: neem terug!' : ''}`;
    };
    const klikVak = i => {
      if (klaar) return;
      const dx = i % p.W - speler % p.W, dy = Math.floor(i / p.W) - Math.floor(speler / p.W);
      if (Math.abs(dx) + Math.abs(dy) === 1) { stap(dx === 1 ? 'rechts' : dx === -1 ? 'links' : dy === 1 ? 'onder' : 'boven'); return; }
      if (kisten.includes(i)) return;
      const pad = DK.sok.loop(p, kisten, speler, i); if (!pad) { info.textContent = 'Daar kun je niet naartoe lopen zonder een kist te duwen.'; return; }
      for (const d of pad) stap(['boven', 'onder', 'links', 'rechts'][d], true);
      na();
    };
    const terug = () => { const g = geschiedenis.pop(); if (!g || klaar) return; ({ kisten, speler, stappen, duwen } = { ...g }); tip = null; na(); };
    const losPijl = pijlToetsen(d => stap(d));
    const zKey = e => { if ((e.key === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'Backspace') { if (/input|textarea/i.test(document.activeElement?.tagName || '')) return; e.preventDefault(); terug(); } };
    document.addEventListener('keydown', zKey);
    doos.append(U.el('p', { class: 'opdracht' }, `📦 Sokoban · ${NIVEAUS[n]}`), info, U.el('div', { class: 'st-wrap' }, veld, U.el('div', {}, pijlVak,
      U.el('div', { class: 'knoppenrij' }, U.el('button', { type: 'button', class: 'knop tweede klein', onclick: terug }, '↶ Terug'),
        U.el('button', { type: 'button', class: 'knop tweede klein', onclick: () => { kisten = p.kisten.slice(); speler = p.speler; stappen = 0; duwen = 0; geschiedenis.length = 0; tip = null; na(); } }, '↺ Opnieuw')))));
    na();
    return {
      controleer: () => ({ ok: false, info: true, msg: 'Duw de kisten met de pijltjes naar de doelen.' }),
      hint() {
        if (klaar) return 'Klaar!';
        if (kisten.some(k => dd[k])) return 'Een kist staat in een hoek waar ze nooit meer uit kan. Neem terug (↶).';
        DenkWerk.vraag('sok', { tekst: DK.sok.schrijf(p, kisten, speler) }).then(opl => {
          if (dood) return;
          if (!opl) { info.textContent = '💡 Vanaf hier lukt het niet meer. Neem een paar zetten terug (↶) of begin opnieuw.'; return; }
          if (!opl.length) return;
          const z = opl[0], d = ['boven', 'onder', 'links', 'rechts'][z.dir];
          tip = { kist: z.kist, dir: d }; teken(); info.textContent = `💡 Duw de oranje kist naar ${d}. (Nog ${opl.length} keer duwen vanaf hier.)`;
        });
        return 'Ik zoek de beste volgende duw…';
      },
      stop() { dood = true; losPijl(); document.removeEventListener('keydown', zKey); DenkWerk.stop(); },
      _test: () => ({ tekst: DK.sok.schrijf(p, kisten, speler), d: pzRuw.d, klaar }),
    };
  },
});
