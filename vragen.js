'use strict';
/* ======================= Gedeeld vraagmodel: raadsels van klasgenoten én zelfgemaakte quizzen =======================
   Een vraag v = { soort, vraag, hint, uitleg, beeld?, tijd?, ...velden per soort }
     open     : antwoord, ook ("a; b")
     mk       : opties [{ t, juist, waarom }]  (2-4 opties, minstens 1 juist; waarom = waarom iemand dit foute antwoord zou kiezen)
     wnw      : juist (true/false); uitleg is verplicht
     volgorde : items [t, …] in de JUISTE volgorde (3-6)
     koppel   : paren [[links, rechts], …] (3-6)
     getal    : getal, marge, eenheid
   Antwoorden (canoniek): open = tekst · mk = index van de optie · wnw = true/false · volgorde = [indexen in gekozen volgorde]
                          koppel = [voor links i: index van gekozen rechts] · getal = getal
   De weergave (wat de speler ziet) is door elkaar geschud; terug() vertaalt het gekozen antwoord naar de canonieke vorm. */
const VSOORTEN = {
  mk: { ico: '🔘', naam: 'Meerkeuze', uitleg: 'Bedenk 1 juist antwoord en geloofwaardige foute antwoorden.' },
  wnw: { ico: '✅', naam: 'Waar of niet waar', uitleg: 'Schrijf een bewering. Leg daarna uit waarom ze waar of niet waar is.' },
  open: { ico: '✍️', naam: 'Open vraag', uitleg: 'De speler typt het antwoord. Kleine tikfouten mogen.' },
  getal: { ico: '🔢', naam: 'Getal', uitleg: 'Het antwoord is een getal. Je kunt een marge toelaten.' },
  volgorde: { ico: '↕️', naam: 'Juiste volgorde', uitleg: 'Zet 3 tot 6 dingen in de juiste volgorde. De speler krijgt ze door elkaar.' },
  koppel: { ico: '🔗', naam: 'Koppelen', uitleg: 'Maak 3 tot 6 paren. De speler moet ze terug bij elkaar zetten.' },
};
const VORMEN = [['▲', 'v-rood'], ['◆', 'v-blauw'], ['●', 'v-geel'], ['■', 'v-groen']];
const QUIZ_TIJDEN = [10, 20, 30, 45, 60, 90, 120];

const vrNorm = s => U.zonderAccent(String(s ?? '')).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(de|het|een|n|t|le|la|les|the|a|an)\b/g, ' ').replace(/\s+/g, '');
function vrAfstand(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let vorig = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, vorig + (a[i - 1] === b[j - 1] ? 0 : 1)); vorig = t; } }
  return d[b.length];
}
const vrGetal = s => { const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.'); return t === '' || isNaN(Number(t)) ? null : Number(t); };

function vraagCheck(v, a) {
  if (a == null || a === '') return false;
  switch (v.soort) {
    case 'mk': return !!v.opties?.[a]?.juist;
    case 'wnw': return a === !!v.juist;
    case 'volgorde': return Array.isArray(a) && a.length === v.items.length && a.every((x, i) => x === i || v.items[x] === v.items[i]);
    case 'koppel': return Array.isArray(a) && a.length === v.paren.length && a.every((x, i) => x === i || v.paren[x]?.[1] === v.paren[i][1]);
    case 'getal': { const g = vrGetal(a); return g !== null && Math.abs(g - Number(v.getal)) <= (Number(v.marge) || 0) + 1e-9; }
    default: {
      const x = vrNorm(a); if (!x) return false;
      const goed = [v.antwoord, ...String(v.ook || '').split(/[;\/\n]/)].map(vrNorm).filter(Boolean);
      return goed.some(g => g === x || (g.length >= 5 && vrAfstand(g, x) <= (g.length >= 10 ? 2 : 1)));
    }
  }
}
/* het juiste antwoord in woorden */
function vraagJuistTekst(v) {
  switch (v.soort) {
    case 'mk': return v.opties.filter(o => o.juist).map(o => o.t).join(' of ');
    case 'wnw': return v.juist ? 'Waar' : 'Niet waar';
    case 'volgorde': return v.items.join(' → ');
    case 'koppel': return v.paren.map(p => `${p[0]} = ${p[1]}`).join(' · ');
    case 'getal': return `${String(v.getal).replace('.', ',')}${v.eenheid ? ' ' + v.eenheid : ''}${Number(v.marge) ? ` (± ${String(v.marge).replace('.', ',')})` : ''}`;
    default: return v.antwoord + (v.ook ? ` (ook goed: ${v.ook})` : '');
  }
}
function vraagHint(v, nr) {
  if (nr === 1 && v.hint) return v.hint;
  const k = v.hint ? nr - 1 : nr;
  switch (v.soort) {
    case 'mk': { const fout = v.opties.map((o, i) => [o, i]).filter(([o]) => !o.juist); return fout.length ? `"${fout[(k - 1) % fout.length][0].t}" is het in elk geval niet.` : 'Lees elke keuze nauwkeurig.'; }
    case 'wnw': return 'Lees de bewering woord voor woord. Klopt elk deel ervan?';
    case 'volgorde': return k <= 1 ? `Het eerste is: ${v.items[0]}.` : `Het laatste is: ${v.items[v.items.length - 1]}.`;
    case 'koppel': { const p = v.paren[(k - 1) % v.paren.length]; return `${p[0]} hoort bij ${p[1]}.`; }
    case 'getal': { const g = Number(v.getal), b = Math.max(1, Math.abs(g) * (k <= 1 ? .5 : .2)); return `Het antwoord ligt tussen ${String(Math.floor(g - b)).replace('.', ',')} en ${String(Math.ceil(g + b)).replace('.', ',')}.`; }
    default: { const a = String(v.antwoord || '').trim(); return k <= 1 ? `Het antwoord heeft ${a.replace(/\s/g, '').length} letters.` : `Het antwoord begint met "${a.slice(0, Math.min(k, Math.ceil(a.length / 2)))}".`; }
  }
}

/* Weergave voor de speler: door elkaar geschud, zonder de oplossing. */
function maakWeergave(v, schud = true) {
  const perm = n => { const p = [...Array(n).keys()]; return schud ? U.shuffle(p) : p; };
  const w = { soort: v.soort, vraag: v.vraag, beeld: v.beeld || '' };
  if (v.soort === 'mk') { const p = perm(v.opties.length); w.opties = p.map(i => v.opties[i].t); return { w, terug: a => a == null ? null : p[a], naar: a => p.indexOf(a) }; }
  if (v.soort === 'volgorde') {
    let p = perm(v.items.length); if (schud && v.items.length > 1) while (p.every((x, i) => v.items[x] === v.items[i])) p = U.shuffle(p);
    w.items = p.map(i => v.items[i]); return { w, terug: a => a == null ? null : a.map(x => p[x]) };
  }
  if (v.soort === 'koppel') { const p = perm(v.paren.length); w.links = v.paren.map(x => x[0]); w.rechts = p.map(i => v.paren[i][1]); return { w, terug: a => a == null ? null : a.map(x => x == null || x < 0 ? -1 : p[x]) }; }
  if (v.soort === 'getal') w.eenheid = v.eenheid || '';
  return { w, terug: a => a };
}

/* Speel-onderdeel. w = weergave. opties.direct(a): meteen versturen bij een klik (meerkeuze, waar/niet waar).
   antwoord() geeft het antwoord in weergave-indexen, of null als er nog niets ingevuld is. */
function vraagSpeler(w, opties = {}) {
  const el = U.el('div', { class: 'vs vs-' + w.soort });
  let keuze = null, slot = false;
  const kies = (i, knoppen) => { if (slot) return; keuze = i; knoppen.forEach((b, j) => b.classList.toggle('aan', j === i)); if (opties.direct) opties.direct(i); };
  let antwoord = () => keuze;
  if (w.soort === 'mk' || w.soort === 'wnw') {
    const labels = w.soort === 'mk' ? w.opties : ['Waar', 'Niet waar'];
    const knoppen = labels.map((t, i) => U.el('button', { type: 'button', class: `vs-optie ${w.soort === 'wnw' ? (i ? 'v-rood' : 'v-groen') : VORMEN[i][1]}`, onclick: () => kies(i, knoppen) },
      U.el('span', { class: 'vs-vorm' }, w.soort === 'wnw' ? (i ? '✗' : '✓') : VORMEN[i][0]), U.el('span', { class: 'vs-t' }, t)));
    el.append(U.el('div', { class: 'vs-opties n' + labels.length }, knoppen));
    if (w.soort === 'wnw') antwoord = () => keuze == null ? null : keuze === 0;
  } else if (w.soort === 'volgorde') {
    let orde = w.items.map((_, i) => i);
    const lijst = U.el('ol', { class: 'vs-volgorde' });
    const teken = () => lijst.replaceChildren(...orde.map((x, pos) => U.el('li', {}, U.el('span', { class: 'vs-t' }, w.items[x]),
      U.el('button', { type: 'button', class: 'klein-knop', disabled: pos === 0 || slot, 'aria-label': 'hoger', onclick: () => { [orde[pos - 1], orde[pos]] = [orde[pos], orde[pos - 1]]; teken(); } }, '▲'),
      U.el('button', { type: 'button', class: 'klein-knop', disabled: pos === orde.length - 1 || slot, 'aria-label': 'lager', onclick: () => { [orde[pos + 1], orde[pos]] = [orde[pos], orde[pos + 1]]; teken(); } }, '▼'))));
    teken(); el.append(U.el('p', { class: 'stil' }, 'Zet ze in de juiste volgorde met ▲ en ▼.'), lijst);
    antwoord = () => [...orde];
    el._teken = teken;
  } else if (w.soort === 'koppel') {
    const kiezers = w.links.map(() => U.el('select', { class: 'veld' }, U.el('option', { value: '' }, 'Kies…'), w.rechts.map((t, j) => U.el('option', { value: j }, t))));
    el.append(U.el('div', { class: 'vs-koppel' }, w.links.map((t, i) => U.el('div', { class: 'vs-paar' }, U.el('span', { class: 'vs-links' }, t), U.el('span', { class: 'vs-pijl' }, '↔'), kiezers[i]))));
    antwoord = () => kiezers.some(k => k.value === '') ? null : kiezers.map(k => Number(k.value));
    el._kiezers = kiezers;
  } else {
    const inp = U.el('input', { class: 'tekst vs-invoer', autocomplete: 'off', spellcheck: 'false', inputmode: w.soort === 'getal' ? 'decimal' : 'text', placeholder: w.soort === 'getal' ? 'Jouw getal' : 'Jouw antwoord' });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && opties.enter) opties.enter(); });
    el.append(U.el('div', { class: 'vs-invul' }, inp, w.eenheid ? U.el('span', { class: 'vs-eenheid' }, w.eenheid) : null));
    antwoord = () => inp.value.trim() === '' ? null : w.soort === 'getal' ? vrGetal(inp.value) : inp.value.trim();
    el._inp = inp;
  }
  return {
    el, antwoord: () => antwoord(),
    focus() { el._inp?.focus({ preventScroll: true }); },
    vergrendel() { slot = true; el.querySelectorAll('button, input, select').forEach(x => x.disabled = true); el.classList.add('slot'); },
    /* toon of het juist was; juistW = het juiste antwoord in weergave-indexen (mk: lijst van juiste weergave-indexen) */
    toon(ok, juistW) {
      el.classList.add(ok ? 'was-juist' : 'was-fout');
      if ((w.soort === 'mk' || w.soort === 'wnw') && Array.isArray(juistW)) el.querySelectorAll('.vs-optie').forEach((b, i) => { b.classList.toggle('juist', juistW.includes(i)); b.classList.toggle('dof', !juistW.includes(i)); });
    },
  };
}
/* juiste weergave-indexen voor meerkeuze / waar-niet waar */
const juistInWeergave = (v, wg) => v.soort === 'wnw' ? [v.juist ? 0 : 1] : v.soort === 'mk' ? v.opties.map((o, i) => o.juist ? wg.naar(i) : -1).filter(i => i >= 0) : null;

/* Alleen lezen (voor de maker en de leerkracht) */
function vraagWeergave(v, { metAntwoord = true, beeldUrl = id => `/api?actie=beeld&id=${encodeURIComponent(id)}` } = {}) {
  const s = VSOORTEN[v.soort] || VSOORTEN.open;
  const d = U.el('div', { class: 'vw' }, U.el('div', { class: 'vw-kop' }, U.el('span', { class: 'vw-soort' }, `${s.ico} ${s.naam}`), v.tijd ? U.el('span', { class: 'stil' }, `⏱ ${v.tijd} s`) : null),
    v.beeld ? U.el('img', { src: beeldUrl(v.beeld), class: 'vw-beeld', alt: '' }) : null, U.el('p', { class: 'vw-vraag' }, v.vraag));
  if (!metAntwoord) return d;
  if (v.soort === 'mk') d.append(U.el('ul', { class: 'vw-opties' }, v.opties.map((o, i) => U.el('li', { class: o.juist ? 'juist' : '' }, U.el('span', { class: 'vs-vorm ' + VORMEN[i][1] }, VORMEN[i][0]), ' ', o.t, o.juist ? ' ✔' : '', !o.juist && o.waarom ? U.el('div', { class: 'stil' }, '↳ waarom iemand dit kiest: ' + o.waarom) : null))));
  else d.append(U.el('p', {}, U.el('b', {}, 'Antwoord: '), vraagJuistTekst(v)));
  if (v.hint) d.append(U.el('p', { class: 'stil' }, '💡 ' + v.hint));
  if (v.uitleg) d.append(U.el('p', { class: 'stil' }, 'ℹ️ ' + v.uitleg));
  return d;
}

/* Controle + opkuis (de server doet dit ook) */
function vraagSchoon(v) {
  const t = (s, n) => String(s ?? '').trim().slice(0, n);
  const u = { soort: VSOORTEN[v.soort] ? v.soort : 'open', vraag: t(v.vraag, 600), hint: t(v.hint, 200), uitleg: t(v.uitleg, 400) };
  if (v.beeld) u.beeld = t(v.beeld, 40);
  if (v.tijd) u.tijd = QUIZ_TIJDEN.includes(Number(v.tijd)) ? Number(v.tijd) : 20;
  const fout = m => ({ fout: m });
  if (u.vraag.length < 3 && !u.beeld) return fout('Schrijf de vraag.');
  switch (u.soort) {
    case 'mk': {
      u.opties = (v.opties || []).map(o => ({ t: t(o.t, 120), juist: !!o.juist, waarom: t(o.waarom, 200) })).filter(o => o.t);
      if (u.opties.length < 2) return fout('Vul minstens 2 keuzes in.');
      if (!u.opties.some(o => o.juist)) return fout('Duid aan welke keuze juist is (vinkje).');
      if (u.opties.every(o => o.juist)) return fout('Er moet minstens één fout antwoord zijn.');
      if (new Set(u.opties.map(o => vrNorm(o.t))).size < u.opties.length) return fout('Twee keuzes zijn hetzelfde.');
      u.opties.forEach(o => { if (o.juist) delete o.waarom; else if (!o.waarom) delete o.waarom; });
      break;
    }
    case 'wnw': u.juist = !!v.juist; if (u.uitleg.length < 5) return fout('Leg uit waarom de bewering waar of niet waar is.'); break;
    case 'volgorde': u.items = (v.items || []).map(x => t(x, 80)).filter(Boolean); if (u.items.length < 3) return fout('Vul minstens 3 dingen in, in de juiste volgorde.'); if (new Set(u.items).size < u.items.length) return fout('Twee dingen zijn hetzelfde.'); break;
    case 'koppel': u.paren = (v.paren || []).map(p => [t(p[0], 60), t(p[1], 60)]).filter(p => p[0] || p[1]); if (u.paren.some(p => !p[0] || !p[1])) return fout('Vul bij elk paar beide kanten in.'); if (u.paren.length < 3) return fout('Maak minstens 3 paren.'); if (new Set(u.paren.map(p => p[0])).size < u.paren.length) return fout('Twee linkse woorden zijn hetzelfde.'); break;
    case 'getal': { const g = vrGetal(v.getal); if (g === null) return fout('Vul het juiste getal in.'); u.getal = g; u.marge = Math.abs(vrGetal(v.marge) || 0); u.eenheid = t(v.eenheid, 20); break; }
    default: u.antwoord = t(v.antwoord, 80); u.ook = t(v.ook, 200); if (!u.antwoord) return fout('Vul het antwoord in.');
  }
  return { v: u };
}

/* Editor. opties: { soort (vast), metTijd, beeld: { upload: async dataUrl => id, url: id => src } } */
function vraagEditor(v0 = {}, opties = {}) {
  let soort = opties.soort || v0.soort || 'mk';
  const st = { mk: v0.opties?.length ? v0.opties.map(o => ({ ...o })) : [{ t: '', juist: true }, { t: '', juist: false }, { t: '', juist: false }, { t: '', juist: false }],
    juist: v0.juist !== undefined ? !!v0.juist : true, items: v0.items?.length ? [...v0.items] : ['', '', ''], paren: v0.paren?.length ? v0.paren.map(p => [...p]) : [['', ''], ['', ''], ['', '']] };
  while (st.mk.length < 4) st.mk.push({ t: '', juist: false });
  let beeld = v0.beeld || '';
  const vraag = U.el('textarea', { class: 'tekst', rows: 2, maxlength: 600 }); vraag.value = v0.vraag || '';
  const ant = U.el('input', { class: 'tekst', maxlength: 80, placeholder: 'Het juiste antwoord' }); ant.value = v0.antwoord || '';
  const ook = U.el('input', { class: 'tekst', maxlength: 200, placeholder: 'Ook goed (niet verplicht), gescheiden door ;' }); ook.value = v0.ook || '';
  const getal = U.el('input', { class: 'tekst kort', inputmode: 'decimal', placeholder: 'bv. 42' }); getal.value = v0.getal ?? '';
  const marge = U.el('input', { class: 'tekst kort', inputmode: 'decimal', placeholder: '0' }); marge.value = v0.marge || '';
  const eenheid = U.el('input', { class: 'tekst kort', maxlength: 20, placeholder: 'bv. km' }); eenheid.value = v0.eenheid || '';
  const hint = U.el('input', { class: 'tekst', maxlength: 200, placeholder: 'Hint (niet verplicht)' }); hint.value = v0.hint || '';
  const uitleg = U.el('textarea', { class: 'tekst', rows: 2, maxlength: 400 }); uitleg.value = v0.uitleg || '';
  const tijd = U.el('select', { class: 'veld' }, QUIZ_TIJDEN.map(s => U.el('option', { value: s, selected: Number(v0.tijd || 20) === s }, `${s} seconden`)));
  const deel = U.el('div', { class: 've-deel' }), soortRij = U.el('div', { class: 've-soorten' }), uitlegLabel = U.el('span');
  const meer = U.el('details', { class: 've-meer', open: !!(v0.hint || v0.uitleg) || soort === 'wnw' }, U.el('summary', {}, 'Hint en uitleg'), hint, U.el('label', { class: 've-lab' }, uitlegLabel, uitleg));
  const beeldVak = U.el('div', { class: 've-beeld' });
  const tekenBeeld = () => {
    if (!opties.beeld) return;
    const msg = U.el('span', { class: 'stil' });
    const bestand = U.el('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async e => {
      const f = e.target.files[0]; if (!f) return; msg.textContent = 'Even laden…';
      try { beeld = await opties.beeld.upload(await vrVerklein(f)); tekenBeeld(); } catch (er) { msg.textContent = er.message || 'Dat lukte niet.'; }
    } });
    const teken = typeof tekenbord === 'function' ? U.el('button', { type: 'button', class: 'klein-knop', onclick: () => {
      const bord = tekenbord(); const dlg = U.el('div', { class: 've-tekenen' }, bord.el, U.el('div', { class: 'knoppenrij' },
        U.el('button', { type: 'button', class: 'knop klein', onclick: async () => { if (bord.leeg()) return; msg.textContent = 'Even bewaren…'; try { beeld = await opties.beeld.upload(bord.data()); tekenBeeld(); } catch (er) { msg.textContent = er.message; } } }, '✔ Gebruik deze tekening'),
        U.el('button', { type: 'button', class: 'klein-knop', onclick: () => tekenBeeld() }, 'Annuleren')));
      beeldVak.replaceChildren(dlg);
    } }, '🎨 Tekenen') : null;
    beeldVak.replaceChildren(beeld ? U.el('img', { src: opties.beeld.url(beeld), class: 've-prent', alt: '' }) : null,
      U.el('div', { class: 'rij-acties' }, U.el('button', { type: 'button', class: 'klein-knop', onclick: () => bestand.click() }, beeld ? '🖼 Andere prent' : '🖼 Prent toevoegen'), teken,
        beeld ? U.el('button', { type: 'button', class: 'klein-knop', onclick: () => { beeld = ''; tekenBeeld(); } }, '✕ Prent weg') : null, msg, bestand));
  };
  const lijstVelden = (arr, ph, min, max) => {
    const wrap = U.el('div', { class: 've-lijst' });
    const teken = () => wrap.replaceChildren(...arr.map((x, i) => U.el('div', { class: 've-rij' }, U.el('span', { class: 've-nr' }, `${i + 1}.`),
      (() => { const inp = U.el('input', { class: 'tekst', maxlength: 80, placeholder: ph(i) }); inp.value = x; inp.addEventListener('input', () => arr[i] = inp.value); return inp; })(),
      arr.length > min ? U.el('button', { type: 'button', class: 'klein-knop', 'aria-label': 'weg', onclick: () => { arr.splice(i, 1); teken(); } }, '✕') : null)),
      arr.length < max ? U.el('button', { type: 'button', class: 'klein-knop', onclick: () => { arr.push(''); teken(); } }, '+ Nog één') : null);
    teken(); return wrap;
  };
  const tekenDeel = () => {
    soortRij.querySelectorAll('button').forEach(b => b.classList.toggle('aan', b.dataset.s === soort));
    vraag.placeholder = soort === 'wnw' ? 'Een bewering, bv. "Een spin is een insect."' : soort === 'volgorde' ? 'bv. Zet deze planeten van dicht bij de zon naar ver weg.' : soort === 'koppel' ? 'bv. Welke hoofdstad hoort bij welk land?' : 'Jouw vraag';
    uitlegLabel.textContent = soort === 'wnw' ? 'Waarom is het waar of niet waar? (verplicht)' : 'Uitleg na het antwoord (niet verplicht)';
    if (soort === 'wnw') meer.open = true;
    if (soort === 'mk') {
      deel.replaceChildren(U.el('p', { class: 'stil' }, 'Vink het juiste antwoord aan. Bedenk foute antwoorden die echt geloofwaardig zijn: dan moeten je klasgenoten goed nadenken. Schrijf er ook bij waarom iemand dat foute antwoord zou kiezen. Dat zien ze als ze het kiezen.'),
        ...st.mk.map((o, i) => {
          const t = U.el('input', { class: 'tekst', maxlength: 120, placeholder: i < 2 ? `Keuze ${i + 1}` : `Keuze ${i + 1} (niet verplicht)` }); t.value = o.t || ''; t.addEventListener('input', () => o.t = t.value);
          const w = U.el('input', { class: 'tekst ve-waarom', maxlength: 200, placeholder: 'Waarom zou iemand dit foute antwoord kiezen?' }); w.value = o.waarom || ''; w.addEventListener('input', () => o.waarom = w.value);
          const vink = U.el('input', { type: 'checkbox', checked: !!o.juist, title: 'Juist antwoord' });
          vink.addEventListener('change', () => { o.juist = vink.checked; w.style.display = o.juist ? 'none' : ''; });
          w.style.display = o.juist ? 'none' : '';
          return U.el('div', { class: 've-optie' }, U.el('span', { class: 'vs-vorm ' + VORMEN[i][1] }, VORMEN[i][0]), U.el('label', { class: 've-juist', title: 'Juist antwoord' }, vink, ' juist'), U.el('div', { class: 've-optie-t' }, t, w));
        }));
    } else if (soort === 'wnw') {
      const k = [true, false].map(b => U.el('button', { type: 'button', class: 'rd-soort' + (st.juist === b ? ' aan' : ''), onclick: () => { st.juist = b; tekenDeel(); } }, b ? '✓ Waar' : '✗ Niet waar'));
      deel.replaceChildren(U.el('p', {}, 'De bewering is:'), U.el('div', { class: 'rd-soorten' }, k));
    } else if (soort === 'volgorde') deel.replaceChildren(U.el('p', { class: 'stil' }, 'Zet ze hier in de JUISTE volgorde. De app schudt ze door elkaar voor de speler.'), lijstVelden(st.items, i => i === 0 ? 'eerste' : `${i + 1}e`, 3, 6));
    else if (soort === 'koppel') {
      const wrap = U.el('div', { class: 've-lijst' });
      const teken = () => wrap.replaceChildren(...st.paren.map((p, i) => U.el('div', { class: 've-rij' },
        ...[0, 1].map(z => { const inp = U.el('input', { class: 'tekst', maxlength: 60, placeholder: z ? 'hoort bij…' : 'links' }); inp.value = p[z]; inp.addEventListener('input', () => p[z] = inp.value); return inp; }),
        st.paren.length > 3 ? U.el('button', { type: 'button', class: 'klein-knop', onclick: () => { st.paren.splice(i, 1); teken(); } }, '✕') : null)),
        st.paren.length < 6 ? U.el('button', { type: 'button', class: 'klein-knop', onclick: () => { st.paren.push(['', '']); teken(); } }, '+ Nog een paar') : null);
      teken(); deel.replaceChildren(U.el('p', { class: 'stil' }, 'Schrijf telkens wat bij elkaar hoort. De speler krijgt de rechterkant door elkaar.'), wrap);
    } else if (soort === 'getal') deel.replaceChildren(U.el('div', { class: 'rij-acties' }, U.el('label', {}, 'Juiste getal ', getal), U.el('label', {}, 'Eenheid ', eenheid), U.el('label', {}, 'Marge ± ', marge)),
      U.el('p', { class: 'stil' }, 'Marge: hoeveel mag het antwoord ernaast zitten? Bv. 5 bij een schatting. Laat leeg als het precies moet.'));
    else deel.replaceChildren(ant, ook);
  };
  if (!opties.soort) soortRij.append(...Object.entries(VSOORTEN).map(([k, s]) => U.el('button', { type: 'button', class: 'rd-soort', 'data-s': k, title: s.uitleg, onclick: () => { soort = k; tekenDeel(); } }, `${s.ico} ${s.naam}`)));
  tekenDeel(); tekenBeeld();
  const el = U.el('div', { class: 'vraag-editor' }, opties.soort ? null : soortRij,
    U.el('label', { class: 've-lab' }, 'Vraag', vraag), beeldVak, deel,
    meer,
    opties.metTijd ? U.el('label', { class: 've-lab rij' }, '⏱ Tijd om te antwoorden ', tijd) : null);
  return {
    el,
    lees() {
      const v = { soort, vraag: vraag.value, hint: hint.value, uitleg: uitleg.value, beeld, tijd: opties.metTijd ? Number(tijd.value) : undefined, antwoord: ant.value, ook: ook.value,
        opties: st.mk, juist: st.juist, items: st.items, paren: st.paren, getal: getal.value, marge: marge.value, eenheid: eenheid.value };
      if (soort === 'wnw' && uitleg.value.trim().length < 5) meer.open = true;
      return vraagSchoon(v);
    },
  };
}
/* prent verkleinen tot max. 900 px (jpg) */
const vrVerklein = (file, maxB = 900) => new Promise((ok, nok) => {
  const img = new Image(); img.onload = () => {
    const sch = Math.min(1, maxB / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * sch); c.height = Math.round(img.height * sch);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src); ok(c.toDataURL('image/jpeg', .85));
  }; img.onerror = () => nok(new Error('Dit is geen prent.')); img.src = URL.createObjectURL(file);
});

/* ======================= Quizbewerker (leerling én leerkracht) =======================
   q0 = { titel, uitleg, vragen }. opties.beeld = { upload, url } (zie vraagEditor). opties.wijziging() wordt opgeroepen bij elke wijziging (voor een kladversie). */
function quizBewerker(q0 = {}, opties = {}) {
  const vragen = (q0.vragen || []).map(v => ({ ...v }));
  let open = null; /* { i, ed } */
  const titel = U.el('input', { class: 'tekst', maxlength: 80, placeholder: 'Titel van je quiz, bv. "Weet jij alles over de ridders?"' }); titel.value = q0.titel || '';
  const uitleg = U.el('input', { class: 'tekst', maxlength: 300, placeholder: 'Korte uitleg (niet verplicht), bv. "10 vragen over de middeleeuwen"' }); uitleg.value = q0.uitleg || '';
  const lijst = U.el('div', { class: 'qb-lijst' }), msg = U.el('div');
  const gewijzigd = () => opties.wijziging?.();
  [titel, uitleg].forEach(x => x.addEventListener('input', gewijzigd));
  const sluitOpen = () => {
    if (!open) return true;
    const r = open.ed.lees();
    if (r.fout) { msg.replaceChildren(U.el('div', { class: 'melding fout' }, `Vraag ${open.i + 1}: ${r.fout}`)); open.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return false; }
    if (open.i >= vragen.length) vragen.push(r.v); else vragen[open.i] = r.v;
    open = null; msg.replaceChildren(); gewijzigd(); return true;
  };
  const teken = () => {
    lijst.replaceChildren(...vragen.map((v, i) => {
      if (open && open.i === i) return open.el;
      const s = VSOORTEN[v.soort] || VSOORTEN.open;
      return U.el('div', { class: 'qb-vraag' }, U.el('span', { class: 'qb-nr' }, i + 1), U.el('span', { class: 'qb-ico', title: s.naam }, s.ico),
        U.el('span', { class: 'qb-t' }, v.vraag || '(prent)', v.beeld ? ' 🖼' : ''), U.el('span', { class: 'stil' }, `⏱ ${v.tijd || 20}s`),
        U.el('button', { type: 'button', class: 'klein-knop', disabled: i === 0, 'aria-label': 'hoger', onclick: () => { if (!sluitOpen()) return; [vragen[i - 1], vragen[i]] = [vragen[i], vragen[i - 1]]; gewijzigd(); teken(); } }, '▲'),
        U.el('button', { type: 'button', class: 'klein-knop', disabled: i === vragen.length - 1, 'aria-label': 'lager', onclick: () => { if (!sluitOpen()) return; [vragen[i + 1], vragen[i]] = [vragen[i], vragen[i + 1]]; gewijzigd(); teken(); } }, '▼'),
        U.el('button', { type: 'button', class: 'klein-knop', onclick: () => bewerk(i) }, '✏️'),
        U.el('button', { type: 'button', class: 'klein-knop', 'aria-label': 'verwijderen', onclick: () => { if (!confirm(`Vraag ${i + 1} verwijderen?`)) return; if (open) open = null; vragen.splice(i, 1); gewijzigd(); teken(); } }, '🗑'));
    }), open && open.i >= vragen.length ? open.el : null,
    vragen.length < 30 ? U.el('button', { type: 'button', class: 'knop tweede', onclick: () => bewerk(vragen.length) }, '+ Vraag toevoegen') : U.el('p', { class: 'stil' }, 'Maximum 30 vragen.'));
  };
  const bewerk = i => {
    if (!sluitOpen()) return;
    const ed = vraagEditor(vragen[i] || { soort: vragen[vragen.length - 1]?.soort || 'mk', tijd: vragen[vragen.length - 1]?.tijd || 20 }, { metTijd: true, beeld: opties.beeld });
    const kaart = U.el('div', { class: 'qb-open' }, U.el('div', { class: 'qb-open-kop' }, U.el('b', {}, i < vragen.length ? `Vraag ${i + 1} aanpassen` : `Nieuwe vraag (${i + 1})`)), ed.el,
      U.el('div', { class: 'knoppenrij' }, U.el('button', { type: 'button', class: 'knop klein', onclick: () => { if (sluitOpen()) teken(); } }, '✔ Klaar met deze vraag'),
        U.el('button', { type: 'button', class: 'klein-knop', onclick: () => { open = null; msg.replaceChildren(); teken(); } }, 'Annuleren')));
    open = { i, ed, el: kaart }; teken(); kaart.querySelector('textarea')?.focus({ preventScroll: true }); kaart.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  teken();
  if (!vragen.length) bewerk(0);
  return {
    el: U.el('div', { class: 'quiz-bewerker' }, U.el('label', { class: 've-lab' }, 'Titel', titel), U.el('label', { class: 've-lab' }, 'Uitleg', uitleg), U.el('h3', {}, 'Vragen'), lijst, msg),
    lees(metOpen = true) {
      if (metOpen && !sluitOpen()) return { fout: 'Werk eerst de open vraag af.' };
      if (titel.value.trim().length < 3) { msg.replaceChildren(U.el('div', { class: 'melding fout' }, 'Geef je quiz een titel.')); return { fout: 'Geef je quiz een titel.' }; }
      teken();
      return { quiz: { titel: titel.value.trim(), uitleg: uitleg.value.trim(), vragen: vragen.map(v => ({ ...v })) } };
    },
    /* voor een kladversie: ook een half afgewerkte vraag niet kwijtspelen */
    klad: () => ({ titel: titel.value, uitleg: uitleg.value, vragen: vragen.map(v => ({ ...v })) }),
    aantal: () => vragen.length,
  };
}

/* Zelfstandig een quiz spelen (in de app, in de leerkrachtomgeving als voorbeeld, of door de maker om te testen).
   opties: { beeldUrl, klaar({score, juist, aantal}), metTijd (standaard true) } */
function quizSpelen(doos, q, opties = {}) {
  let i = 0, score = 0, juist = 0, reeks = 0, timer = null;
  const beeldUrl = opties.beeldUrl || (id => `/api?actie=beeld&id=${encodeURIComponent(id)}`);
  const stop = () => { clearInterval(timer); timer = null; };
  const toonVraag = () => {
    stop();
    const v = q.vragen[i], wg = maakWeergave(v), duur = (v.tijd || 20) * 1000, start = Date.now();
    let gedaan = false;
    const balk = U.el('div', { class: 'qz-tijd' }, U.el('div', { class: 'qz-tijd-in' })), tel = U.el('span', { class: 'qz-sec' });
    const na = U.el('div', { class: 'qz-na' });
    const verstuur = (aW, telaat) => {
      if (gedaan) return; gedaan = true; stop(); sp.vergrendel();
      const t = Date.now() - start, a = telaat ? null : wg.terug(aW), ok = !telaat && vraagCheck(v, a);
      let punten = 0;
      if (ok) { punten = Math.round(1000 * (1 - 0.5 * Math.min(1, t / duur))); reeks++; if (reeks >= 3) punten += 100; juist++; } else reeks = 0;
      score += punten;
      sp.toon(ok, juistInWeergave(v, wg));
      const foutKeuze = !ok && v.soort === 'mk' && a != null ? v.opties[a] : null;
      na.replaceChildren(U.el('div', { class: 'melding ' + (ok ? 'goed' : 'fout') },
        U.el('b', {}, ok ? `✔ Juist! +${punten}${reeks >= 3 ? ' (reeks-bonus!)' : ''}` : telaat ? '⏰ De tijd is om.' : '✖ Helaas.'),
        ok ? null : U.el('div', {}, 'Het juiste antwoord: ', U.el('b', {}, vraagJuistTekst(v))),
        foutKeuze?.waarom ? U.el('div', { class: 'stil' }, `Waarom koos je misschien "${foutKeuze.t}"? ${foutKeuze.waarom}`) : null,
        v.uitleg ? U.el('div', {}, 'ℹ️ ' + v.uitleg) : null),
        U.el('div', { class: 'knoppenrij' }, U.el('button', { class: 'knop', onclick: () => { i++; i < q.vragen.length ? toonVraag() : einde(); } }, i + 1 < q.vragen.length ? 'Volgende vraag →' : '🏁 Bekijk je score')));
      na.querySelector('.knop')?.focus({ preventScroll: true });
    };
    const sp = vraagSpeler(wg.w, { direct: (v.soort === 'mk' || v.soort === 'wnw') ? a => verstuur(a) : null, enter: () => knop.click() });
    const knop = U.el('button', { class: 'knop', onclick: () => { const a = sp.antwoord(); if (a == null) { na.replaceChildren(U.el('div', { class: 'melding info' }, 'Vul eerst je antwoord in.')); return; } verstuur(a); } }, '✔ Verstuur');
    doos.replaceChildren(U.el('div', { class: 'qz-kop' }, U.el('span', {}, `Vraag ${i + 1} van ${q.vragen.length}`), U.el('span', { class: 'qz-score' }, `⭐ ${score}`), tel), opties.metTijd === false ? null : balk,
      v.beeld ? U.el('img', { src: beeldUrl(v.beeld), class: 'qz-beeld', alt: '' }) : null, U.el('p', { class: 'qz-vraag' }, v.vraag), sp.el,
      (v.soort === 'mk' || v.soort === 'wnw') ? null : U.el('div', { class: 'knoppenrij' }, knop), na);
    sp.focus();
    if (opties.metTijd !== false) timer = setInterval(() => {
      const rest = Math.max(0, duur - (Date.now() - start));
      balk.firstChild.style.width = (100 * rest / duur) + '%'; tel.textContent = `⏱ ${Math.ceil(rest / 1000)}`;
      if (!document.body.contains(balk)) stop();
      else if (rest <= 0) verstuur(null, true);
    }, 200);
  };
  const einde = () => { stop(); opties.klaar?.({ score, juist, aantal: q.vragen.length }); };
  toonVraag();
  return { stop };
}
