'use strict';
/* Kangoeroe-Kluis — leerkrachtomgeving */
const el = U.el, $app = document.getElementById('app');
const toon = (...k) => $app.replaceChildren(...k.flat().filter(x => x != null && x !== false));
const S = { ww: sessionStorage.getItem('kk_lk') || '', data: null, toetsData: null, tab: 'overzicht', detail: null, klas: '', toetsBewerk: null, toetsRes: null, inhoudBewerk: null };
const naamSpel = id => SPELLEN.find(s => s.id === id)?.naam || id;
const spelVan = id => SPELLEN.find(s => s.id === id);
const fmtDatum = d => new Date(d).toLocaleString('nl-BE', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const tijd = s => s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
const volleNaam = l => `${l.naam} ${l.voornaam}`;
const nieuwId = (p = '') => p + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 7);

async function api(actie, body = {}) {
  const r = await fetch(`/api?actie=${actie}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, wachtwoord: S.ww }), cache: 'no-store' });
  const d = await r.json().catch(() => { throw new Error('De server is niet bereikbaar. Staat de site op Netlify via GitHub? (zie LEESMIJ)'); });
  if (!r.ok) throw Object.assign(new Error(d.fout || 'Fout'), { status: r.status });
  return d;
}
const melding = (soort, tekst) => el('div', { class: `melding ${soort}`, style: 'max-width:none' }, tekst);

/* ================= Aanmelden en laden ================= */
function toonLogin(fout) {
  document.getElementById('kop-rechts').replaceChildren();
  const inp = el('input', { class: 'tekst', type: 'password', placeholder: 'Wachtwoord leerkracht', style: 'max-width:320px;margin:0 auto;display:block;text-align:center' });
  const ga = async () => { S.ww = inp.value; await laad(); };
  inp.addEventListener('keydown', e => e.key === 'Enter' && ga());
  toon(el('div', { class: 'welkom' }, el('h1', {}, 'Leerkrachtomgeving'), fout ? melding('fout', fout) : null, inp, el('p', {}, el('button', { class: 'knop', onclick: ga }, 'Aanmelden'))));
  inp.focus();
}
async function laad() {
  try {
    const [d, t, pp, sr] = await Promise.all([api('overzicht'), api('lk-toetsen'), api('lk-paspoorten').catch(() => ({ paspoorten: {} })), api('lk-srefs').catch(() => ({ srefs: {} }))]);
    S.data = d; S.toetsData = t; S.paspoorten = pp.paspoorten || {}; S.srefs = sr.srefs || {}; EIGEN = d.inhoud || {};
    sessionStorage.setItem('kk_lk', S.ww);
    document.getElementById('kop-rechts').replaceChildren(
      el('button', { onclick: laad }, '↻ Vernieuwen'),
      el('button', { onclick: () => { sessionStorage.removeItem('kk_lk'); S.ww = ''; toonLogin(); } }, 'Afmelden'));
    teken();
  } catch (e) { sessionStorage.removeItem('kk_lk'); toonLogin(e.status === 401 ? 'Dat wachtwoord klopt niet.' : e.message); }
}
const klassen = () => [...new Set(S.data.leerlingen.map(l => l.klas || ''))].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true }));

function teken() {
  const tabs = { overzicht: '📊 Overzicht', spellen: '🧩 Per spel', logboek: '🕘 Logboek', reflecties: '💭 Reflecties', quizzen: '🎤 Quizzen', toetsen: '📝 Toetsen', inhoud: '✏️ Eigen inhoud', leerlingen: '👥 Leerlingen & codes' };
  const kop = [];
  if (S.data.standaardWachtwoord) kop.push(melding('fout', 'Let op: je gebruikt nog het standaardwachtwoord "kangoeroe". Stel in Netlify de omgevingsvariabele LEERKRACHT_WACHTWOORD in (zie LEESMIJ).'));
  const klasFilter = ['overzicht', 'spellen', 'logboek', 'reflecties', 'quizzen'].includes(S.tab) && !S.detail ? el('label', { class: 'rechts' }, 'Klas', el('select', { onchange: e => { S.klas = e.target.value; teken(); } }, el('option', { value: '' }, 'Alle klassen'), klassen().map(k => el('option', { value: k, selected: S.klas === k }, k || '(geen)')))) : null;
  kop.push(el('div', { class: 'tabs' }, Object.entries(tabs).map(([k, v]) => el('button', { class: S.tab === k ? 'aan' : '', onclick: () => { S.tab = k; S.detail = null; S.toetsBewerk = null; S.toetsRes = null; S.inhoudBewerk = null; teken(); } }, v)), klasFilter));
  let inhoud;
  if (S.detail) inhoud = detail(S.detail);
  else inhoud = { overzicht, spellen: perSpel, logboek: () => logboek(), reflecties: reflectieTab, quizzen: quizTab, toetsen: toetsenTab, inhoud: inhoudTab, leerlingen: () => el('div', {}, backupBlok(), beheer()) }[S.tab]();
  toon(...kop, inhoud);
}

/* ================= Overzicht ================= */
function leerlingenMetData() {
  const lijst = S.data.leerlingen.map(l => ({ ...l, inLijst: true }));
  for (const id of Object.keys(S.data.resultaten)) if (!lijst.some(l => l.id === id)) lijst.push({ id, naam: '(verwijderd)', voornaam: id, klas: '', inLijst: false });
  return lijst.filter(l => !S.klas || (l.klas || '') === S.klas).map(l => {
    const res = S.data.resultaten[l.id] || [];
    const best = s => Math.max(0, ...res.filter(r => r.spel === s.id && r.juist).map(r => r.niveau));
    const perVak = Object.fromEntries(Object.keys(VAKKEN).map(v => { const sp = SPELLEN.filter(s => s.vak === v); const r = res.filter(x => spelVan(x.spel)?.vak === v); return [v, { med: sp.reduce((a, s) => a + best(s), 0), max: sp.length * 5, gelukt: r.filter(x => x.juist).length, pogingen: r.length }]; }));
    return { ...l, res, perVak, punten: res.reduce((a, r) => a + (r.punten || 0), 0), hints: res.reduce((a, r) => a + r.hints, 0), laatste: res.length ? res.reduce((a, r) => r.datum > a ? r.datum : a, '') : null };
  }).sort((a, b) => (a.klas || '').localeCompare(b.klas || '', 'nl', { numeric: true }) || a.naam.localeCompare(b.naam, 'nl') || a.voornaam.localeCompare(b.voornaam, 'nl'));
}

function overzicht() {
  const ll = leerlingenMetData(), alle = ll.flatMap(l => l.res);
  const actief7 = ll.filter(l => l.laatste && Date.now() - Date.parse(l.laatste) < 7 * 864e5).length;
  const wrap = el('div');
  wrap.append(el('div', { class: 'tegels-kpi' },
    el('div', { class: 'kpi' }, el('b', {}, String(ll.length)), el('span', {}, 'leerlingen')),
    el('div', { class: 'kpi' }, el('b', {}, String(actief7)), el('span', {}, 'actief in de laatste 7 dagen')),
    el('div', { class: 'kpi' }, el('b', {}, String(alle.filter(r => r.juist).length)), el('span', {}, 'kluizen gekraakt')),
    el('div', { class: 'kpi' }, el('b', {}, alle.length ? Math.round(100 * alle.filter(r => r.juist).length / alle.length) + '%' : '–'), el('span', {}, 'van de pogingen gelukt'))));
  if (!ll.length) { wrap.append(melding('info', 'Nog geen leerlingen. Voeg ze toe bij "Leerlingen & codes".')); return wrap; }
  wrap.append(el('div', { class: 'rij-acties geen-print' }, el('button', { class: 'knop tweede', onclick: exportCSV }, '⬇ Exporteer naar Excel (CSV)'), el('button', { class: 'knop tweede', onclick: () => print() }, '🖨 Afdrukken'),
    el('span', { class: 'stil' }, 'Per vak: behaalde medailles / maximum, en hoeveel opgaven gelukt zijn. Klik op een leerling voor alle details.')));
  wrap.append(el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' },
    el('tr', {}, el('th', {}, 'Leerling'), el('th', {}, 'Klas'), Object.values(VAKKEN).map(v => el('th', { style: 'text-align:center' }, `${v.icoon} ${v.naam}`)), el('th', {}, 'Punten'), el('th', {}, 'Hints'), el('th', {}, 'Laatst actief')),
    ll.map(l => el('tr', { class: 'klik', onclick: () => { S.detail = l.id; teken(); } },
      el('td', {}, el('b', {}, l.naam), ' ', l.voornaam), el('td', {}, l.klas || ''),
      Object.keys(VAKKEN).map(v => { const x = l.perVak[v]; return el('td', { class: 'm' }, x.pogingen ? `${x.med}/${x.max}` : '–', x.pogingen ? el('small', {}, `${x.gelukt} gelukt van ${x.pogingen}`) : null); }),
      el('td', {}, String(l.punten)), el('td', {}, String(l.hints)), el('td', {}, l.laatste ? fmtDatum(l.laatste) : '–'))))));
  return wrap;
}

function detail(id) {
  S.klas = '';
  const l = leerlingenMetData().find(x => x.id === id);
  const wrap = el('div');
  wrap.append(el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: () => { S.detail = null; teken(); } }, '← Terug'), el('h1', {}, `${l.voornaam} ${l.naam}`), el('span', { class: 'badge-thema' }, l.klas || 'geen klas')));
  wrap.append(el('div', { class: 'tegels-kpi' }, Object.entries(VAKKEN).map(([k, v]) => { const x = l.perVak[k]; return el('div', { class: 'kpi' }, el('span', {}, `${v.icoon} ${v.naam}`), el('b', {}, `${x.med}/${x.max}`), el('span', {}, `medailles · ${x.gelukt}/${x.pogingen} gelukt`)); })));
  const rijen = SPELLEN.map(s => {
    const r = l.res.filter(x => x.spel === s.id); if (!r.length) return null;
    const ok = r.filter(x => x.juist), t = ok.map(x => x.seconden).sort((a, b) => a - b);
    const best = Math.max(0, ...ok.map(x => x.niveau));
    const themas = s.perThema ? [...new Set(ok.map(x => x.themaNaam))].filter(Boolean) : [];
    return el('tr', {}, el('td', {}, `${s.icoon} ${s.naam}`), el('td', {}, VAKKEN[s.vak].naam), el('td', {}, best ? [medaille(best), ' ', NIVEAUS[best], ok.some(x => x.meester) ? ' 👑 meester' : ''] : '–'),
      el('td', {}, String(r.length)), el('td', {}, String(ok.length)), el('td', {}, t.length ? tijd(t[Math.floor(t.length / 2)]) : '–'), el('td', {}, String(r.reduce((a, x) => a + x.hints, 0))),
      el('td', { style: 'white-space:normal' }, themas.join(', ')), el('td', {}, fmtDatum(r.reduce((a, x) => x.datum > a ? x.datum : a, ''))));
  }).filter(Boolean);
  wrap.append(el('h2', {}, 'Per spel'), rijen.length ? el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' }, el('tr', {}, ['Spel', 'Vak', 'Beste', 'Pogingen', 'Gelukt', 'Mediaan tijd', 'Hints', 'Lijsten/teksten', 'Laatst'].map(h => el('th', {}, h))), rijen)) : el('p', {}, 'Nog niets gespeeld.'));
  const tr = (S.toetsData.toetsen || []).map(t => ({ t, r: S.toetsData.resultaten[t.id]?.[id] })).filter(x => x.r);
  if (tr.length) wrap.append(el('h2', {}, 'Toetsen'), el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' }, el('tr', {}, ['Toets', 'Status', 'Score', '%'].map(h => el('th', {}, h))),
    tr.map(({ t, r }) => el('tr', {}, el('td', {}, t.titel), el('td', {}, r.ingeleverd ? `ingeleverd ${fmtDatum(r.ingeleverd)}` : 'bezig'), el('td', {}, `${r.score}/${r.max}`), el('td', {}, r.max ? Math.round(100 * r.score / r.max) + '%' : '–'))))));
  wrap.append(srefBlok(l));
  wrap.append(paspoortBlok(l));
  wrap.append(el('h2', {}, 'Logboek'), logboek(id));
  wrap.append(el('div', { class: 'rij-acties geen-print' }, el('button', { class: 'knop tweede', onclick: async () => {
    if (!confirm(`Alle oefenresultaten van ${l.voornaam} ${l.naam} wissen? Dit kan niet ongedaan gemaakt worden.`)) return;
    await api('wis', { id }); S.detail = null; await laad();
  } }, '🗑 Oefenresultaten van deze leerling wissen')));
  return wrap;
}

function perSpel() {
  const ids = new Set(leerlingenMetData().map(l => l.id));
  const alle = Object.entries(S.data.resultaten).filter(([id]) => ids.has(id)).flatMap(([, r]) => r);
  return el('div', {}, Object.entries(VAKKEN).map(([vk, v]) => el('div', {}, el('h2', {}, `${v.icoon} ${v.naam}`), el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' },
    el('tr', {}, ['Spel', 'Niveau', 'Pogingen', 'Gelukt', 'Slaagkans', 'Mediaan tijd', 'Gem. hints', 'Leerlingen'].map(h => el('th', {}, h))),
    SPELLEN.filter(s => s.vak === vk).flatMap(s => [1, 2, 3, 4, 5].map(n => {
      const r = alle.filter(x => x.spel === s.id && x.niveau === n), ok = r.filter(x => x.juist);
      const t = ok.map(x => x.seconden).sort((a, b) => a - b), pct = r.length ? Math.round(100 * ok.length / r.length) : null;
      return el('tr', {}, el('td', {}, n === 1 ? `${s.icoon} ${s.naam}` : ''), el('td', {}, medaille(n), ' ', NIVEAUS[n]), el('td', {}, String(r.length)), el('td', {}, String(ok.length)),
        el('td', {}, pct === null ? '–' : `${pct}%`), el('td', {}, t.length ? tijd(t[Math.floor(t.length / 2)]) : '–'), el('td', {}, ok.length ? (ok.reduce((a, x) => a + x.hints, 0) / ok.length).toFixed(1) : '–'),
        el('td', {}, String(new Set(Object.entries(S.data.resultaten).filter(([id, rs]) => ids.has(id) && rs.some(x => x.spel === s.id && x.niveau === n && x.juist)).map(([id]) => id)).size)));
    })))))));
}

function logboek(id) {
  const namen = Object.fromEntries(S.data.leerlingen.map(l => [l.id, l]));
  const rijen = Object.entries(S.data.resultaten).filter(([lid]) => id ? lid === id : (!S.klas || (namen[lid]?.klas || '') === S.klas))
    .flatMap(([lid, res]) => res.map(r => ({ ...r, lid }))).sort((a, b) => b.datum.localeCompare(a.datum));
  if (!rijen.length) return el('p', {}, 'Nog geen resultaten.');
  return el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' },
    el('tr', {}, [id ? null : 'Leerling', 'Wanneer', 'Spel', 'Lijst/tekst', 'Niveau', 'Resultaat', 'Tijd', 'Controles', 'Hints', 'Punten'].filter(Boolean).map(h => el('th', {}, h))),
    rijen.slice(0, 600).map(r => el('tr', {}, id ? null : el('td', {}, namen[r.lid] ? `${namen[r.lid].naam} ${namen[r.lid].voornaam}` : r.lid), el('td', {}, fmtDatum(r.datum)), el('td', {}, naamSpel(r.spel)), el('td', {}, r.themaNaam || ''),
      el('td', {}, medaille(r.niveau), ' ', NIVEAUS[r.niveau]), el('td', {}, r.juist ? '✅ gelukt' : '❌ gestopt'), el('td', {}, tijd(r.seconden)), el('td', {}, String(r.pogingen)), el('td', {}, String(r.hints)), el('td', {}, String(r.punten))))));
}

function exportCSV() {
  const namen = Object.fromEntries(S.data.leerlingen.map(l => [l.id, l]));
  const rijen = [['Klas', 'Naam', 'Voornaam', 'Datum', 'Tijdstip', 'Vak', 'Spel', 'Lijst/tekst', 'Niveau', 'Gelukt', 'Seconden', 'Controles', 'Hints', 'Punten']];
  for (const [id, res] of Object.entries(S.data.resultaten)) {
    const l = namen[id] || { klas: '', naam: '(verwijderd)', voornaam: id };
    if (S.klas && (l.klas || '') !== S.klas) continue;
    for (const r of res) { const d = new Date(r.datum); rijen.push([l.klas, l.naam, l.voornaam, d.toLocaleDateString('nl-BE'), d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }), VAKKEN[spelVan(r.spel)?.vak]?.naam || '', naamSpel(r.spel), r.themaNaam || '', NIVEAUS[r.niveau], r.juist ? 'ja' : 'nee', r.seconden, r.pogingen, r.hints, r.punten]); }
  }
  download(`kangoeroe-kluis-${new Date().toISOString().slice(0, 10)}.csv`, rijen);
}
function download(naam, rijen) {
  const csv = '﻿' + rijen.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: naam });
  document.body.append(a); a.click(); a.remove();
}

/* ================= Leerlingen & codes ================= */
function beheer() {
  let lijst = S.data.leerlingen.map(l => ({ ...l }));
  const nieuwePin = () => { let p; do { p = String(Math.floor(1000 + Math.random() * 9000)); } while (lijst.some(l => l.pin === p)); return p; };
  const sorteer = () => lijst.sort((a, b) => (a.klas || '').localeCompare(b.klas || '', 'nl', { numeric: true }) || (a.naam || '').localeCompare(b.naam || '', 'nl') || (a.voornaam || '').localeCompare(b.voornaam || '', 'nl'));
  const box = el('tbody'), msg = el('div');
  const tekenLijst = () => box.replaceChildren(...lijst.map((l, k) => el('tr', {},
    ...['klas', 'naam', 'voornaam'].map(v => el('td', {}, el('input', { class: 'veld', value: l[v] || '', placeholder: v, oninput: e => l[v] = e.target.value }))),
    el('td', {}, el('input', { class: 'veld', value: l.pin || '', maxlength: 6, inputmode: 'numeric', style: 'max-width:6.5rem', oninput: e => l.pin = e.target.value.replace(/\D/g, '') })),
    el('td', {}, el('button', { class: 'x', title: 'Verwijderen', onclick: () => { if (confirm(`${l.voornaam} ${l.naam} verwijderen? De resultaten blijven bewaard tot je ze wist.`)) { lijst.splice(k, 1); tekenLijst(); } } }, '✕')))));
  sorteer(); tekenLijst();
  const plak = el('textarea', { class: 'tekst', rows: 5, placeholder: 'Plak hier uit Excel: klas, naam, voornaam en eventueel code (één leerling per regel, kolommen gescheiden door tab of ;)\nbv.  6A;Peeters;Lotte;4821' });
  const bewaar = async () => {
    const fout = lijst.find(l => !String(l.voornaam || '').trim() || !String(l.naam || '').trim() || String(l.pin || '').length < 4);
    if (fout) { msg.replaceChildren(melding('fout', 'Elke leerling heeft een naam, een voornaam en een code van 4 tot 6 cijfers nodig.')); return; }
    const sl = new Map(); for (const l of lijst) { const k = `${l.klas}|${l.naam}|${l.voornaam}`.toLowerCase(); if (sl.has(k)) { msg.replaceChildren(melding('fout', `${l.voornaam} ${l.naam} (${l.klas}) staat er twee keer in.`)); return; } sl.set(k, 1); }
    lijst.forEach(l => { if (!l.id) l.id = nieuwId('L'); });
    try { const d = await api('bewaar-leerlingen', { leerlingen: lijst }); S.data.leerlingen = d.leerlingen; lijst = d.leerlingen.map(l => ({ ...l })); sorteer(); tekenLijst(); msg.replaceChildren(melding('goed', `Bewaard: ${d.leerlingen.length} leerlingen.`)); }
    catch (e) { msg.replaceChildren(melding('fout', e.message)); }
  };
  const klasKeuze = el('select', {}, el('option', { value: '' }, 'alle klassen'), klassen().map(k => el('option', { value: k }, k || '(geen)')));
  return el('div', {},
    el('p', {}, 'Leerlingen melden zich aan door hun klas te kiezen, dan hun naam, en daarna hun persoonlijke code (4 tot 6 cijfers). Je mag zelf codes kiezen of laten maken. Een leerling die van klas verandert, pas je hier gewoon aan: alle resultaten blijven bij die leerling. Vergeet niet te bewaren.'),
    el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst ll-tabel' }, el('thead', {}, el('tr', {}, ['Klas', 'Naam', 'Voornaam', 'Code', ''].map(h => el('th', {}, h)))), box)),
    el('div', { class: 'rij-acties' },
      el('button', { class: 'knop tweede', onclick: () => { lijst.push({ klas: lijst[lijst.length - 1]?.klas || '', naam: '', voornaam: '', pin: nieuwePin() }); tekenLijst(); box.lastChild?.querySelectorAll('input')[1]?.focus(); } }, '+ Leerling'),
      el('button', { class: 'knop tweede', onclick: () => { lijst.forEach(l => { if (!l.pin || l.pin.length < 4) l.pin = nieuwePin(); }); tekenLijst(); } }, '🎲 Codes voor wie er geen heeft'),
      el('button', { class: 'knop', onclick: bewaar }, '💾 Bewaar')),
    msg,
    el('h2', {}, 'Leerlingen toevoegen uit Excel'), plak,
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop tweede', onclick: () => {
      let n = 0;
      plak.value.split(/\r?\n/).map(r => r.split(/\t|;/).map(s => s.trim())).filter(r => r.length >= 3 && r[2]).forEach(([klas, naam, voornaam, pin]) => {
        if (/^klas$/i.test(klas)) return;
        if (lijst.some(l => (l.klas || '') === klas && l.naam === naam && l.voornaam === voornaam)) return;
        lijst.push({ klas, naam, voornaam, pin: /^\d{4,6}$/.test(pin || '') ? pin : nieuwePin() }); n++;
      });
      plak.value = ''; sorteer(); tekenLijst(); msg.replaceChildren(melding('info', `${n} leerlingen toegevoegd. Klik op Bewaar.`));
    } }, 'Toevoegen aan de lijst')),
    el('h2', {}, 'Aanmeldkaartjes'),
    el('div', { class: 'rij-acties' }, klasKeuze, el('button', { class: 'knop tweede', onclick: () => kaartjes(lijst.filter(l => !klasKeuze.value || (l.klas || '') === klasKeuze.value)) }, '🖨 Kaartjes afdrukken')),
    el('h2', {}, '🛂 Kangoeroe-paspoorten afdrukken'),
    el('p', { class: 'stil' }, 'Het voorblad (Dit ben ik) en het groeiblad dienen voor 3 schooljaren. De bladen Mijn medailles, Andere uitdagingen en Reflectie zijn per schooljaar: vink "alleen de jaarbladen" aan om die bij de start van een nieuw schooljaar bij te drukken. Blanco = om met de hand in te vullen. Ingevuld = met wat de leerlingen digitaal invulden en hun resultaten uit de app.'),
    (() => {
      const jb = el('input', { type: 'checkbox' });
      const k = el('select', {}, klassen().map(x => el('option', { value: x }, x || '(geen)')));
      return el('div', { class: 'rij-acties' }, el('label', { class: 'vink' }, jb, ' alleen de jaarbladen'),
        el('button', { class: 'knop tweede', onclick: () => drukPaspoort([{}], { jaarbladen: jb.checked }) }, '🖨 Blanco paspoort'), k,
        el('button', { class: 'knop tweede', onclick: () => drukPaspoort(S.data.leerlingen.filter(l => (l.klas || '') === k.value).map(l => ({ leerling: l, paspoort: S.paspoorten?.[l.id], resultaten: S.data.resultaten[l.id] || [] })), { jaarbladen: jb.checked }) }, '🖨 Ingevulde paspoorten van deze klas'));
    })(),
    el('h2', { style: 'margin-top:2rem' }, 'Gevarenzone'),
    el('button', { class: 'knop tweede', style: 'color:var(--fout)', onclick: async () => {
      if (!confirm('ALLE oefenresultaten van ALLE leerlingen wissen? Dit kan niet ongedaan gemaakt worden.')) return;
      if (prompt('Typ WISSEN om te bevestigen') !== 'WISSEN') return;
      await api('wis'); await laad();
    } }, '🗑 Alle oefenresultaten wissen'));
}
function kaartjes(lijst) {
  const url = location.origin + location.pathname.replace(/leerkracht\.html$/, '');
  const esc = s => String(s || '').replace(/[<&]/g, c => ({ '<': '&lt;', '&': '&amp;' }[c]));
  const w = open('', '_blank');
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Aanmeldkaartjes</title><style>body{font-family:sans-serif;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px}div{border:2px dashed #999;border-radius:12px;padding:12px;text-align:center;page-break-inside:avoid}b{font-size:20px;display:block}i{color:#666;font-style:normal}span{font-size:30px;letter-spacing:6px;font-weight:bold}small{color:#666;word-break:break-all}</style>` +
    lijst.map(l => `<div>🦘 Kangoeroe-Kluis<b>${esc(l.voornaam)} ${esc(l.naam)}</b><i>klas ${esc(l.klas)}</i><br>Mijn persoonlijke code:<br><span>${esc(l.pin)}</span><br><small>${url}</small></div>`).join('') + `<script>print()<\/script>`);
  w.document.close();
}

/* ================= Eigen inhoud ================= */
const INHOUD_SOORTEN = [
  ['woorden', 'Nederlandse woordenlijsten', 'Voor Filippine, Letterhussel, Woordzoeker en Kruiswoordraadsel.'],
  ['zinnen', 'Nederlandse zinnen', 'Voor Muurstenen, Gevallen letters, Geheimschrift, Codekraker en de Spreekwoordrebus.'],
  ['uitdagingen', 'Wiskunde-uitdagingen', 'Reeksen meerkeuzevragen (A–E) als prent: upload de prenten, vul de sleutel in en schrijf eventueel hulp (tips) per vraag.'],
  ['fr-woorden', 'Frans: woordenschat', 'Voor de oefening Woordenschat (Frans) en voor toetsen.'],
  ['fr-ww', 'Frans: werkwoorden', 'Voor de oefening Werkwoorden (Frans) en voor toetsen.'],
  ['fr-teksten', 'Frans: teksten', 'Voor Lezen en luisteren (Frans) en voor toetsen.'],
  ['en-woorden', 'Engels: woordenschat', 'Voor de oefening Woordenschat (Engels) en voor toetsen.'],
  ['en-ww', 'Engels: werkwoorden', 'Voor Irregular verbs en voor toetsen.'],
  ['en-teksten', 'Engels: teksten', 'Voor Lezen en luisteren (Engels) en voor toetsen.'],
  ['toneel', 'Toneelteksten', 'Voor de Toneelrepetitor. Eén regel per beurt: Naam: tekst. Regieaanwijzingen tussen haakjes.'],
  ['solo', 'Teksten om uit het hoofd te leren', 'Voor Tekst uit het hoofd (bij Toneel): gedichten, versjes, een voordracht of een korte tekst die één leerling alleen moet kennen. Laat een lege regel tussen de strofen.'],
];
const FORMAAT = {
  woorden: ['Eén woord per regel: WOORD ; omschrijving', 'KASTEEL ; Groot stenen gebouw met torens\nRIDDER ; Hij draagt een harnas'],
  zinnen: ['Eén zin per regel. Bij een spreekwoord of uitdrukking mag je de betekenis erachter zetten: zin ; betekenis (de leerlingen kiezen die betekenis dan na het oplossen). Betekenissen opzoeken kan bv. op woorden.org.', 'Al doende leert men ; Je leert iets door het te doen.\nEen octopus heeft drie harten'],
  'fr-woorden': ['Eén woord per regel: Nederlands ; Frans  (meerdere goede antwoorden met /)', 'de hond ; le chien\nhet ijsje ; la glace'],
  'en-woorden': ['Eén woord per regel: Nederlands ; Engels  (meerdere goede antwoorden met /)', 'de hond ; dog\nde gom ; rubber/eraser'],
  'fr-ww': ['Eén werkwoord per regel: infinitief ; betekenis ; je ; tu ; il ; nous ; vous ; ils ; aanvulling voor een zin (mag leeg)', 'aller ; gaan ; vais ; vas ; va ; allons ; allez ; vont ; à l\'école'],
  'en-ww': ['Eén werkwoord per regel: infinitive ; past simple ; past participle ; betekenis', 'go ; went ; gone ; gaan'],
};
function naarTekst(soort, b) {
  if (soort === 'woorden' || soort.endsWith('-woorden')) return (b.woorden || []).map(w => w.join(' ; ')).join('\n');
  if (soort === 'zinnen') return (b.zinnen || []).join('\n');
  if (soort === 'fr-ww') return (b.ww || []).map(w => [w.inf, w.nl, ...w.vormen, w.zin || ''].join(' ; ')).join('\n');
  if (soort === 'en-ww') return (b.ww || []).map(w => [w.inf, w.past, w.pp, w.nl].join(' ; ')).join('\n');
  return '';
}
function vanTekst(soort, tekst) {
  const regels = tekst.split(/\r?\n/).map(r => r.trim()).filter(Boolean);
  const delen = r => r.split(/\s*[;\t]\s*/);
  if (soort === 'woorden' || soort.endsWith('-woorden')) return { woorden: regels.map(delen).filter(d => d[0] && (soort === 'woorden' || d[1])).map(d => [d[0], d[1] || '']) };
  if (soort === 'zinnen') return { zinnen: regels };
  if (soort === 'fr-ww') return { ww: regels.map(delen).filter(d => d.length >= 8).map(d => ({ inf: d[0], nl: d[1], vormen: d.slice(2, 8), zin: d[8] || '' })) };
  if (soort === 'en-ww') return { ww: regels.map(delen).filter(d => d.length >= 4).map(d => ({ inf: d[0], past: d[1], pp: d[2], nl: d[3] })) };
}
const vragenNaarTekst = vr => (vr || []).map(v => [v.v, ...v.opties.map((o, k) => (k === v.juist ? '*' : '') + o)].join(' | ')).join('\n');
const vragenVanTekst = t => t.split(/\r?\n/).map(r => r.trim()).filter(Boolean).map(r => { const d = r.split('|').map(s => s.trim()); const opties = d.slice(1).map(o => o.replace(/^\*/, '').trim()); return { v: d[0], opties, juist: d.slice(1).findIndex(o => o.startsWith('*')) }; }).filter(v => v.opties.length >= 2 && v.juist >= 0);
const aantalVan = (soort, b) => soort === 'uitdagingen' ? `${b.vragen?.length || 0} vragen` : soort === 'toneel' ? `${new Set(leesToneel(b.tekst).flatMap(r => r.rollen || [])).size} rollen` : soort === 'solo' ? `${leesSolo(b.tekst).length} strofen` : soort.endsWith('teksten') ? `${b.vragen?.length || 0} vragen` : soort === 'zinnen' ? `${b.zinnen?.length || 0} zinnen` : soort.endsWith('-ww') ? `${b.ww?.length || 0} werkwoorden` : `${b.woorden?.length || 0} woorden`;

async function bewaarInhoud(msgEl) {
  try { await api('bewaar-inhoud', { inhoud: EIGEN }); S.data.inhoud = EIGEN; msgEl?.replaceChildren(melding('goed', 'Bewaard. De leerlingen zien dit vanaf hun volgende aanmelding.')); return true; }
  catch (e) { msgEl?.replaceChildren(melding('fout', e.message)); return false; }
}

const drukKnopLk = (soort, b) => soort === 'toneel' ? el('button', { class: 'klein-knop', title: 'Afdrukken', onclick: () => drukToneel(b) }, '🖨') : soort === 'solo' ? el('button', { class: 'klein-knop', title: 'Afdrukken met spiekbriefje', onclick: () => drukSolo(b) }, '🖨') : null;
const kopieMetHulp = b => { const c = JSON.parse(JSON.stringify(b)); c.id = nieuwId('e'); const h = typeof TEKSTHULP !== 'undefined' && TEKSTHULP[b.id]; if (h) { c.woordenlijst = h.woorden; c.vertaling = h.vertaling; } return c; };
function inhoudTab() {
  if (S.inhoudBewerk) return inhoudEditor(S.inhoudBewerk);
  const msg = el('div');
  const inst = EIGEN.instellingen || {};
  const wrap = el('div', {},
    el('div', { class: 'blok' }, el('h3', {}, '⚙️ Instellingen voor de leerlingen'),
      el('label', {}, el('input', { type: 'checkbox', checked: !!inst.niveausInVolgorde, onchange: async e => { EIGEN.instellingen = { ...(EIGEN.instellingen || {}), niveausInVolgorde: e.target.checked }; await bewaarInhoud(msg); } }),
        ' Niveaus in volgorde vrijspelen (eerst brons, dan zilver …). Uit = leerlingen kiezen zelf op welk niveau ze beginnen.'),
      el('div', { style: 'margin-top:1rem' }, el('b', {}, '🛂 Andere uitdagingen in het Kangoeroe-paspoort'), el('p', { class: 'stil' }, 'Eén uitdaging per regel. De leerlingen duiden hiervoor zelf hun status, niveau en gevoel aan.'),
        (() => { const t = el('textarea', { class: 'tekst', rows: 6 }); t.value = paspoortUitdagingen().join('\n'); return [t, el('div', { class: 'rij-acties' }, el('button', { class: 'knop tweede klein', onclick: async () => { EIGEN.instellingen = { ...(EIGEN.instellingen || {}), uitdagingen: t.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean) }; await bewaarInhoud(msg); } }, '💾 Bewaar lijst'))]; })())),
    reflInstBlok(msg),
    raadselBlok(),
    ingebouwdBlok(),
    el('p', {}, 'Maak hier je eigen lijsten en teksten. Ze verschijnen bij de leerlingen bovenaan de keuzelijst, met een ★. Tip: kopieer een ingebouwde lijst als vertrekpunt.'), msg);
  for (const [soort, titel, uitleg] of INHOUD_SOORTEN) {
    const eigen = EIGEN[soort] || [];
    wrap.append(el('div', { class: 'blok' }, el('h3', {}, titel), el('p', { class: 'stil' }, uitleg),
      el('div', { class: 'sets' },
        eigen.map((b, k) => el('div', { class: 'set' }, el('b', {}, '★ ' + (b.naam || b.titel)), el('span', { class: 'stil' }, aantalVan(soort, b)), drukKnopLk(soort, b),
          el('button', { class: 'klein-knop', onclick: () => { S.inhoudBewerk = { soort, b: JSON.parse(JSON.stringify(b)), index: k }; teken(); } }, 'Bewerken'),
          el('button', { class: 'klein-knop', onclick: async () => { if (!confirm(`"${b.naam || b.titel}" verwijderen?`)) return; EIGEN[soort].splice(k, 1); await bewaarInhoud(msg); teken(); } }, 'Verwijderen'))),
        el('details', {}, el('summary', { class: 'stil' }, `Ingebouwd (${INGEBOUWD[soort].length})`),
          el('div', { class: 'sets' }, INGEBOUWD[soort].filter(b => b.id !== 'alles').map(b => el('div', { class: 'set' }, el('span', { style: 'flex:1' }, b.naam || b.titel), el('span', { class: 'stil' }, aantalVan(soort, b)), drukKnopLk(soort, b),
            el('button', { class: 'klein-knop', onclick: () => { const c = kopieMetHulp(b); if (c.naam) c.naam += ' (kopie)'; if (c.titel) c.titel += ' (kopie)'; S.inhoudBewerk = { soort, b: c, index: -1 }; teken(); } }, 'Kopiëren'),
            el('button', { class: 'klein-knop', title: 'Maak een eigen versie om aan te passen en verberg het origineel', onclick: () => { const c = kopieMetHulp(b); S.inhoudBewerk = { soort, b: c, index: -1, verbergOrigineel: b.id }; teken(); } }, 'Aanpassen'),
            (v => el('button', { class: 'klein-knop' + (v ? ' uit' : ''), title: v ? 'De leerlingen zien dit niet. Klik om weer te tonen.' : 'Klik om dit te verbergen voor de leerlingen.', onclick: async () => { const set = new Set(EIGEN.verborgen || []); if (v) set.delete(b.id); else set.add(b.id); EIGEN.verborgen = [...set]; await bewaarInhoud(msg); teken(); } }, v ? '🙈 verborgen' : '👁 zichtbaar'))((EIGEN.verborgen || []).includes(b.id))))))),
      el('div', { class: 'rij-acties' }, el('button', { class: 'knop tweede klein', onclick: () => { S.inhoudBewerk = { soort, b: { id: nieuwId('e'), ...(soort.endsWith('teksten') ? { titel: '', niveau: 2, tekst: '', vragen: [] } : soort === 'toneel' ? { titel: '', tekst: '' } : soort === 'solo' ? { titel: '', taal: 'nl', tekst: '' } : soort === 'uitdagingen' ? { naam: '', vragen: [] } : { naam: '' }) }, index: -1 }; teken(); } }, '+ Nieuw'))));
  }
  wrap.append(el('div', { class: 'blok' }, el('h3', {}, 'Reservekopie'), el('p', { class: 'stil' }, 'Bewaar al je eigen inhoud in één bestand, of zet een reservekopie terug.'),
    el('div', { class: 'rij-acties' },
      el('button', { class: 'knop tweede klein', onclick: () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(EIGEN, null, 1)], { type: 'application/json' })), download: `kangoeroe-inhoud-${new Date().toISOString().slice(0, 10)}.json` }); document.body.append(a); a.click(); a.remove(); } }, '⬇ Download reservekopie'),
      el('label', { class: 'knop tweede klein' }, '⬆ Terugzetten', el('input', { type: 'file', accept: '.json', style: 'display:none', onchange: async e => {
        try { const d = JSON.parse(await e.target.files[0].text()); if (!confirm('Je huidige eigen inhoud vervangen door deze reservekopie?')) return; EIGEN = d; await bewaarInhoud(msg); teken(); } catch { msg.replaceChildren(melding('fout', 'Dat bestand kon ik niet lezen.')); }
      } })))));
  return wrap;
}

function inhoudEditor({ soort, b, index, verbergOrigineel }) {
  const msg = el('div');
  const isTekst = soort.endsWith('teksten'), isToneel = soort === 'toneel' || soort === 'solo';
  const naam = el('input', { class: 'veld', value: (isTekst || isToneel ? b.titel : b.naam) || '', placeholder: isTekst || isToneel ? 'Titel' : 'Naam van de lijst (bv. Ridders – les 3)' });
  const form = el('div', { class: 'form' }, el('label', {}, isTekst || isToneel ? 'Titel' : 'Naam', naam));
  let lees;
  if (soort === 'uitdagingen') {
    const vragen = (b.vragen || []).map(v => ({ ...v, hulp: [...(v.hulp || [])] }));
    const bronV = el('input', { class: 'veld', value: b.bron || '', placeholder: 'bv. Wiskunde Kangoeroe 2010 (mag leeg)' });
    const linkV = el('input', { class: 'veld', value: b.link || '', placeholder: 'https://… (mag leeg)' });
    const lijstEl = el('div', { class: 'uit-bewerk' }), status = el('div');
    const sleutel = el('input', { class: 'veld', placeholder: 'bv. BDDDADCC EADEDCDB …', style: 'font-family:monospace' });
    const tekenLijst = () => lijstEl.replaceChildren(...vragen.map((v, k) => el('div', { class: 'uit-b-rij' },
      el('b', {}, k + 1), (() => { const i = el('img', { alt: '' }); zetBeeld(i, v.beeld); return i; })(),
      el('div', { class: 'uit-b-velden' },
        el('label', {}, 'Juist antwoord ', el('select', { onchange: e => v.juist = e.target.value }, ['', ...'ABCDE'].map(l => el('option', { value: l, selected: v.juist === l }, l || '…')))),
        el('label', {}, 'Hulp: één tip per regel (van een klein duwtje naar een grotere hulp)', el('textarea', { class: 'tekst', rows: 3, oninput: e => v.hulp = e.target.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean) }, (v.hulp || []).join('\n')))),
      el('div', { class: 'uit-b-knoppen' },
        el('button', { class: 'klein-knop', disabled: k === 0, onclick: () => { [vragen[k - 1], vragen[k]] = [vragen[k], vragen[k - 1]]; tekenLijst(); } }, '↑'),
        el('button', { class: 'klein-knop', disabled: k === vragen.length - 1, onclick: () => { [vragen[k + 1], vragen[k]] = [vragen[k], vragen[k + 1]]; tekenLijst(); } }, '↓'),
        el('button', { class: 'klein-knop', onclick: () => { if (confirm(`Vraag ${k + 1} verwijderen?`)) { vragen.splice(k, 1); tekenLijst(); } } }, '✕')))));
    const verklein = file => new Promise((ok, nok) => {
      const img = new Image(); img.onload = () => {
        const sch = Math.min(1, 1000 / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * sch); c.height = Math.round(img.height * sch);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        let d = c.toDataURL('image/png'); if (d.length > 900000) d = c.toDataURL('image/jpeg', .88); URL.revokeObjectURL(img.src); ok(d);
      }; img.onerror = () => nok(new Error(`${file.name} is geen prent.`)); img.src = URL.createObjectURL(file);
    });
    const upload = el('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none', onchange: async e => {
      const files = [...e.target.files].sort((a, c) => a.name.localeCompare(c.name, 'nl', { numeric: true }));
      for (const [k, f] of files.entries()) {
        status.replaceChildren(melding('info', `Prent ${k + 1} van ${files.length} uploaden: ${f.name}`));
        try { const r = await api('lk-beeld', { data: await verklein(f) }); vragen.push({ beeld: r.id, juist: '', hulp: [] }); tekenLijst(); }
        catch (err) { status.replaceChildren(melding('fout', `${f.name}: ${err.message}`)); return; }
      }
      status.replaceChildren(melding('goed', `${files.length} prent(en) toegevoegd. Vul nu de sleutel in.`)); e.target.value = '';
    } });
    form.append(el('label', {}, 'Bron (wordt getoond bij de reeks)', bronV), el('label', {}, 'Link naar de reeks op jullie site', linkV),
      el('div', {}, el('b', {}, 'Vragen'), el('p', { class: 'stil' }, 'Upload één prent per vraag (meerdere tegelijk mag). Ze worden op bestandsnaam gesorteerd, bv. Opgave 0901, 0902 …'),
        el('label', { class: 'knop tweede klein' }, '📷 Prenten toevoegen', upload), status),
      el('label', {}, 'Sleutel in één keer invullen (letters A–E in volgorde; spaties mogen)', el('div', { class: 'rij-acties' }, sleutel, el('button', { class: 'knop tweede klein', type: 'button', onclick: () => { const l = sleutel.value.toUpperCase().replace(/[^A-E]/g, ''); [...l].forEach((x, k) => { if (vragen[k]) vragen[k].juist = x; }); tekenLijst(); status.replaceChildren(melding(l.length === vragen.length ? 'goed' : 'info', `${l.length} letters ingevuld voor ${vragen.length} vragen.`)); } }, 'Invullen'))),
      lijstEl);
    tekenLijst();
    lees = () => ({ ...b, naam: naam.value.trim(), bron: bronV.value.trim(), link: linkV.value.trim(), vragen });
  } else if (soort === 'solo') {
    const tekst = el('textarea', { class: 'tekst', rows: 14, placeholder: 'Eerste regel van strofe 1\nTweede regel van strofe 1\n\nEerste regel van strofe 2\n…' }, b.tekst || '');
    const taal = el('select', {}, [['nl', 'Nederlands'], ['fr', 'Frans'], ['en', 'Engels']].map(([v, t]) => el('option', { value: v, selected: (b.taal || 'nl') === v }, t)));
    form.append(el('label', {}, 'Taal (voor de voorleesstem)', taal), el('label', {}, 'Tekst: elke regel van het gedicht op een nieuwe regel, een lege regel tussen de strofen. Bij een verhaal: een lege regel tussen de alinea\'s.', tekst));
    lees = () => ({ ...b, titel: naam.value.trim(), taal: taal.value, tekst: tekst.value.trim() });
  } else if (isToneel) {
    const tekst = el('textarea', { class: 'tekst', placeholder: '(De meester zit aan zijn tafel.)\nMeester: Goedemorgen!\nSam: Goedemorgen, meester.' }, b.tekst || '');
    form.append(el('label', {}, 'Tekst: één beurt per regel, zo → Naam: tekst. Regie tussen haakjes. Twee spelers samen: Lotte & Daan: …', tekst));
    lees = () => ({ ...b, titel: naam.value.trim(), tekst: tekst.value.trim() });
  } else if (isTekst) {
    const niv = el('select', {}, [1, 2, 3, 4, 5].map(n => el('option', { value: n, selected: Number(b.niveau) === n }, `${NIVEAUS[n]} (moeilijkheid ${n})`)));
    const tekst = el('textarea', { class: 'tekst', placeholder: 'Plak hier de tekst. Een nieuwe regel = een nieuwe alinea.' }, b.tekst || '');
    const vragen = el('textarea', { class: 'tekst', placeholder: 'Wie is Léa? | *Een meisje | Een hond | Een juf' }, vragenNaarTekst(b.vragen));
    const fr = soort.startsWith('fr');
    const wl = el('textarea', { class: 'tekst', rows: 8, placeholder: fr ? "le chien ; de hond ; chien\nhabiter ; wonen ; habite\nil y a ; er is, er zijn" : "dog ; hond\nlive ; wonen ; lives\ntake the bus ; de bus nemen" }, b.woordenlijst || '');
    const vt = el('textarea', { class: 'tekst', rows: 6, placeholder: 'Nederlandse vertaling: één zin per regel, in dezelfde volgorde als de tekst.' }, b.vertaling || '');
    form.append(el('label', {}, 'Moeilijkheid (tip voor de leerlingen)', niv), el('label', {}, 'Tekst', tekst),
      el('label', {}, 'Vragen (één per regel: vraag | *juist antwoord | fout | fout)', vragen),
      el('p', { class: 'stil' }, 'De gatentekst en het dictee worden automatisch uit de tekst gemaakt. Zonder vragen werken brons en goud ook als gatentekst.'),
      el('label', {}, `Woorden bij de tekst (niet verplicht). Eén per regel: ${fr ? 'Frans' : 'Engels'} ; Nederlands ; vorm zoals in de tekst (niet verplicht). Deze woorden worden klikbaar in de tekst en vormen een woordenlijst bij Woordenschat.`, wl),
      el('label', {}, 'Vertaling (niet verplicht). Eén zin per regel: dan verschijnt de vertaling onder elke zin. Anders als één blok onder de tekst.', vt));
    lees = () => ({ ...b, titel: naam.value.trim(), niveau: Number(niv.value), tekst: tekst.value.trim(), vragen: vragenVanTekst(vragen.value), woordenlijst: wl.value.trim(), vertaling: vt.value.trim() });
  } else {
    const [uitleg, vb] = FORMAAT[soort];
    const t = el('textarea', { class: 'tekst', placeholder: vb }, naarTekst(soort, b));
    form.append(el('label', {}, uitleg, t), el('p', { class: 'stil' }, 'Voorbeeld:', el('pre', { style: 'margin:.2rem 0;white-space:pre-wrap' }, vb)));
    lees = () => ({ ...b, naam: naam.value.trim(), ...vanTekst(soort, t.value) });
  }
  const bewaar = async () => {
    const nieuw = lees();
    if (!(nieuw.naam || nieuw.titel)) { msg.replaceChildren(melding('fout', 'Geef een naam of titel.')); return; }
    if (soort === 'uitdagingen') {
      if (!nieuw.vragen.length) { msg.replaceChildren(melding('fout', 'Voeg eerst prenten toe.')); return; }
      const leeg = nieuw.vragen.findIndex(v => !v.juist); if (leeg >= 0) { msg.replaceChildren(melding('fout', `Vraag ${leeg + 1} heeft nog geen juist antwoord.`)); return; }
    }
    const n = soort === 'uitdagingen' ? nieuw.vragen.length : soort.endsWith('teksten') || isToneel ? (soort === 'toneel' ? leesToneel(nieuw.tekst).filter(r => r.rol).length : soort === 'solo' ? leesSolo(nieuw.tekst).length : nieuw.tekst.length) : (nieuw.woorden || nieuw.zinnen || nieuw.ww || []).length;
    if (!n) { msg.replaceChildren(melding('fout', 'Er staat nog niets (bruikbaars) in. Kijk het formaat na.')); return; }
    if (soort.endsWith('-woorden') && nieuw.woorden.length < 4) { msg.replaceChildren(melding('fout', 'Zet minstens 4 woorden in de lijst.')); return; }
    EIGEN[soort] = EIGEN[soort] || [];
    if (index >= 0) EIGEN[soort][index] = nieuw; else EIGEN[soort].push(nieuw);
    if (S.inhoudBewerk?.verbergOrigineel) EIGEN.verborgen = [...new Set([...(EIGEN.verborgen || []), S.inhoudBewerk.verbergOrigineel])];
    if (await bewaarInhoud(msg)) { S.inhoudBewerk = null; teken(); }
  };
  const proef = () => {
    const nieuw = lees();
    const spel = SPELLEN.find(s => s.bron === soort);
    if (!spel) return;
    const doos = el('div', { class: 'speelveld' });
    try { spel.maak(1, doos, { bron: nieuw, taal: BRONSOORTEN[soort].taal }); } catch (e) { doos.append(melding('fout', 'Dit lukt nog niet: ' + e.message)); }
    voorbeeld.replaceChildren(el('h3', {}, `Voorbeeld: ${spel.naam} (brons)`), doos);
  };
  const voorbeeld = el('div', { style: 'margin-top:1rem' });
  return el('div', {}, el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: () => { S.inhoudBewerk = null; teken(); } }, '← Terug'), el('h1', {}, INHOUD_SOORTEN.find(x => x[0] === soort)[1])),
    el('div', { class: 'blok' }, form), msg,
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop', onclick: bewaar }, '💾 Bewaar'), el('button', { class: 'knop tweede', onclick: proef }, '👀 Probeer uit')), voorbeeld);
}

/* ================= Toetsen ================= */
const naarLokaal = iso => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const vanLokaal = v => v ? new Date(v).toISOString() : '';
const statusVan = t => { const nu = Date.now(); if (t.van && Date.parse(t.van) > nu) return ['gepland', 'Gepland']; if (t.tot && Date.parse(t.tot) < nu) return ['dicht', 'Gesloten']; return ['open', 'Open']; };

function toetsenTab() {
  if (S.toetsBewerk) return toetsEditor(S.toetsBewerk);
  if (S.toetsRes) return toetsResultaten(S.toetsRes);
  const lijst = [...(S.toetsData.toetsen || [])].sort((a, b) => (b.van || '').localeCompare(a.van || ''));
  const nieuw = () => { const nu = new Date(); const tot = new Date(nu.getTime() + 7 * 864e5); S.toetsBewerk = { id: nieuwId('t'), titel: '', uitleg: '', klassen: [], van: nu.toISOString(), tot: tot.toISOString(), duur: 0, toonScore: true, strikt: false, vragen: [] }; teken(); };
  return el('div', {},
    el('p', {}, 'Stel een toets samen en bepaal wanneer ze open staat (van … tot …) en eventueel hoeveel minuten de leerlingen krijgen. De leerlingen zien de toets onder "📝 Toetsen" zolang ze open is. Elke leerling kan de toets één keer maken.'),
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop', onclick: nieuw }, '+ Nieuwe toets')),
    lijst.length ? el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' },
      el('tr', {}, ['Toets', 'Klassen', 'Open van', 'Tot', 'Duur', 'Status', 'Ingeleverd', ''].map(h => el('th', {}, h))),
      lijst.map(t => { const [st, stT] = statusVan(t); const res = Object.values(S.toetsData.resultaten[t.id] || {}); return el('tr', {},
        el('td', {}, el('b', {}, t.titel), el('small', { class: 'stil' }, ` · ${(t.vragen || []).filter(v => v.type !== 'tekst').length} vragen`)), el('td', {}, t.klassen?.length ? t.klassen.join(', ') : 'alle'),
        el('td', {}, t.van ? fmtDatum(t.van) : '–'), el('td', {}, t.tot ? fmtDatum(t.tot) : '–'), el('td', {}, t.duur ? `${t.duur} min` : '–'), el('td', {}, el('span', { class: `status ${st}` }, stT)),
        el('td', {}, `${res.filter(r => r.ingeleverd).length}${res.some(r => !r.ingeleverd) ? ` (+${res.filter(r => !r.ingeleverd).length} bezig)` : ''}`),
        el('td', {}, el('div', { class: 'knoppenrij', style: 'margin:0' },
          el('button', { class: 'klein-knop', onclick: () => { S.toetsRes = t.id; teken(); } }, 'Resultaten'),
          el('button', { class: 'klein-knop', onclick: () => { S.toetsBewerk = JSON.parse(JSON.stringify(t)); teken(); } }, 'Bewerken'),
          el('button', { class: 'klein-knop', onclick: () => { const c = JSON.parse(JSON.stringify(t)); c.id = nieuwId('t'); c.titel += ' (kopie)'; S.toetsBewerk = c; teken(); } }, 'Kopie'),
          el('button', { class: 'klein-knop', onclick: async () => { if (!confirm(`Toets "${t.titel}" en alle antwoorden verwijderen?`)) return; await api('verwijder-toets', { toetsId: t.id }); await laad(); } }, '🗑'))));
      }))) : el('p', { class: 'stil' }, 'Nog geen toetsen.'));
}

function toetsEditor(t) {
  const msg = el('div');
  const veld = (k, props = {}) => { const i = el('input', { class: 'veld', value: t[k] ?? '', ...props, oninput: e => t[k] = props.type === 'number' ? Number(e.target.value) || 0 : e.target.value }); return i; };
  const van = el('input', { class: 'veld', type: 'datetime-local', value: naarLokaal(t.van), onchange: e => t.van = vanLokaal(e.target.value) });
  const tot = el('input', { class: 'veld', type: 'datetime-local', value: naarLokaal(t.tot), onchange: e => t.tot = vanLokaal(e.target.value) });
  const vinkje = (k, tekst) => el('label', {}, el('input', { type: 'checkbox', checked: !!t[k], onchange: e => t[k] = e.target.checked }), ' ', tekst);
  const kl = el('div', { class: 'vinkjes' }, klassen().map(k => el('label', {}, el('input', { type: 'checkbox', checked: t.klassen.includes(k), onchange: e => { t.klassen = e.target.checked ? [...t.klassen, k] : t.klassen.filter(x => x !== k); } }), ' ', k || '(geen klas)')));
  const vragenBox = el('div', { style: 'display:grid;gap:.5rem' });
  const tekenVragen = () => {
    let nr = 0;
    vragenBox.replaceChildren(...(t.vragen.length ? t.vragen.map((v, k) => {
      const kop = el('div', { class: 'kopje' }, el('span', { class: 'soort' }, { mc: 'meerkeuze', open: 'open vraag', tekst: 'tekst' }[v.type]), el('b', {}, v.type === 'tekst' ? (v.titel || 'Tekstblok') : `Vraag ${++nr}`),
        el('button', { class: 'klein-knop', disabled: k === 0, onclick: () => { [t.vragen[k - 1], t.vragen[k]] = [t.vragen[k], t.vragen[k - 1]]; tekenVragen(); } }, '▲'),
        el('button', { class: 'klein-knop', disabled: k === t.vragen.length - 1, onclick: () => { [t.vragen[k + 1], t.vragen[k]] = [t.vragen[k], t.vragen[k + 1]]; tekenVragen(); } }, '▼'),
        el('button', { class: 'x', onclick: () => { t.vragen.splice(k, 1); tekenVragen(); } }, '✕'));
      const inp = (veldNaam, ph, extra = {}) => el('input', { class: 'veld', value: v[veldNaam] ?? '', placeholder: ph, ...extra, oninput: e => v[veldNaam] = e.target.value });
      const taalKeuze = (veldNaam = 'taal') => el('select', { onchange: e => v[veldNaam] = e.target.value }, [['', 'geen voorleesstem'], ['fr', 'Frans'], ['en', 'Engels'], ['nl', 'Nederlands']].map(([w, n]) => el('option', { value: w, selected: (v[veldNaam] || '') === w }, n)));
      if (v.type === 'tekst') return el('div', { class: 'vraagkaart' }, kop, inp('titel', 'Titel (mag leeg)'),
        el('textarea', { class: 'tekst', rows: 5, oninput: e => v.tekst = e.target.value }, v.tekst || ''),
        el('div', { class: 'knoppenrij' }, el('span', { class: 'stil' }, 'Voorlezen:'), taalKeuze(), el('label', {}, el('input', { type: 'checkbox', checked: !!v.verborgen, onchange: e => v.verborgen = e.target.checked }), ' alleen beluisteren (tekst verborgen)')));
      const audio = el('div', { class: 'knoppenrij' }, el('span', { class: 'stil' }, '🔊 Laat voorlezen (optioneel):'), inp('audio', 'tekst die voorgelezen wordt', { style: 'flex:1;min-width:12rem' }), taalKeuze());
      if (v.type === 'mc') return el('div', { class: 'vraagkaart' }, kop, inp('vraag', 'Vraag'),
        el('textarea', { class: 'tekst', rows: Math.max(3, v.opties.length), placeholder: 'Eén antwoord per regel. Zet * voor het juiste antwoord.', oninput: e => { const r = e.target.value.split(/\r?\n/).filter(x => x.trim()); v.opties = r.map(x => x.replace(/^\*\s*/, '').trim()); v.juist = Math.max(0, r.findIndex(x => x.trim().startsWith('*'))); } }, v.opties.map((o, j) => (j === v.juist ? '*' : '') + o).join('\n')), audio);
      return el('div', { class: 'vraagkaart' }, kop, inp('vraag', 'Vraag'), inp('antwoord', 'Juist antwoord (meerdere goede antwoorden scheiden met /)'), audio);
    }) : [el('p', { class: 'stil' }, 'Nog geen vragen. Voeg ze hieronder toe.')]));
  };
  tekenVragen();
  const voeg = (...vs) => { t.vragen.push(...vs.map(v => ({ id: nieuwId('v'), ...v }))); tekenVragen(); gen.replaceChildren(); };
  const gen = el('div');
  /* Generatoren */
  const kiesBron = (soorten) => el('select', {}, soorten.flatMap(s => bronnen(s).filter(b => b.id !== 'alles').map(b => el('option', { value: `${s}|${b.id}` }, `${BRONSOORTEN[s].vak === 'frans' ? 'FR' : 'EN'} · ${b.eigen ? '★ ' : ''}${b.naam || b.titel}`))));
  const uitKeuze = sel => { const [s, id] = sel.value.split('|'); return { soort: s, b: bronVan(s, id), taal: BRONSOORTEN[s].taal }; };
  const genWoorden = () => {
    const bron = kiesBron(['fr-woorden', 'en-woorden']);
    const richting = el('select', {}, [['typ', 'Nederlands → typ het vreemde woord'], ['terug', 'Vreemd woord → typ het Nederlands'], ['mc', 'Nederlands → kies het vreemde woord (meerkeuze)'], ['luister', 'Luister → typ het vreemde woord']].map(([w, n]) => el('option', { value: w }, n)));
    const aantal = el('input', { class: 'veld', type: 'number', value: 10, min: 1, max: 40, style: 'width:5rem' });
    const lidwoord = el('input', { type: 'checkbox', checked: true });
    gen.replaceChildren(el('div', { class: 'generator' }, el('b', {}, 'Vragen uit een woordenlijst'), el('div', { class: 'rij2' }, bron, richting, el('label', {}, 'Aantal ', aantal)),
      el('label', {}, lidwoord, ' Het lidwoord (le, la, the …) moet erbij bij typvragen'),
      el('button', { class: 'knop klein', onclick: () => {
        const { b, taal } = uitKeuze(bron), items = U.shuffle(b.woorden).slice(0, Number(aantal.value) || 10);
        voeg(...items.map(([nl, vr]) => {
          const vrE = U.eersteVorm(vr);
          const metOfZonder = lidwoord.checked ? vr : [...new Set([...vr.split('/'), ...vr.split('/').map(U.zonderLidwoord)])].join('/');
          if (richting.value === 'typ') return { type: 'open', vraag: `Vertaal: ${nl}`, antwoord: metOfZonder };
          if (richting.value === 'terug') return { type: 'open', vraag: `Wat betekent: ${vrE}?`, antwoord: nl.replace(/^(de|het|een)\s+/i, '') + '/' + nl, audio: vrE, taal };
          if (richting.value === 'luister') return { type: 'open', vraag: 'Luister en schrijf het woord.', antwoord: metOfZonder, audio: vrE, taal };
          const opties = U.shuffle([vrE, ...afleiders(vrE, b.woorden.map(w => U.eersteVorm(w[1])))]);
          return { type: 'mc', vraag: `Hoe zeg je: ${nl}?`, opties, juist: opties.indexOf(vrE) };
        }));
      } }, 'Voeg toe')));
  };
  const genWw = () => {
    const bron = kiesBron(['fr-ww', 'en-ww']);
    const aantal = el('input', { class: 'veld', type: 'number', value: 8, min: 1, max: 40, style: 'width:5rem' });
    gen.replaceChildren(el('div', { class: 'generator' }, el('b', {}, 'Vragen uit werkwoorden'), el('div', { class: 'rij2' }, bron, el('label', {}, 'Aantal ', aantal)),
      el('p', { class: 'stil' }, 'Frans: een vorm invullen (bv. nous … (aller)). Engels: past simple en past participle.'),
      el('button', { class: 'knop klein', onclick: () => {
        const { soort, b } = uitKeuze(bron), n = Number(aantal.value) || 8;
        if (soort === 'fr-ww') voeg(...U.shuffle(b.ww.flatMap(w => w.vormen.map((v, k) => ({ w, v, k })))).slice(0, n).map(({ w, v, k }) => ({ type: 'open', vraag: `${frVnw(k, v)} … (${w.inf})${w.zin ? ' ' + w.zin : ''}`, antwoord: v })));
        else voeg(...U.shuffle(b.ww).slice(0, n).flatMap(w => [{ type: 'open', vraag: `Past simple van "${w.inf}" (${w.nl})`, antwoord: w.past }, { type: 'open', vraag: `Past participle van "${w.inf}"`, antwoord: w.pp }]));
      } }, 'Voeg toe')));
  };
  const genTekst = () => {
    const bron = kiesBron(['fr-teksten', 'en-teksten']);
    const verborgen = el('input', { type: 'checkbox' });
    gen.replaceChildren(el('div', { class: 'generator' }, el('b', {}, 'Tekst met begripsvragen'), bron, el('label', {}, verborgen, ' alleen beluisteren (tekst verborgen)'),
      el('button', { class: 'knop klein', onclick: () => {
        const { b, taal } = uitKeuze(bron);
        voeg({ type: 'tekst', titel: b.titel, tekst: b.tekst, taal, verborgen: verborgen.checked }, ...(b.vragen || []).map(v => ({ type: 'mc', vraag: v.v, opties: v.opties, juist: v.juist })));
      } }, 'Voeg toe')));
  };
  const bewaar = async () => {
    if (!t.titel.trim()) { msg.replaceChildren(melding('fout', 'Geef de toets een titel.')); return; }
    if (!t.vragen.some(v => v.type !== 'tekst')) { msg.replaceChildren(melding('fout', 'Voeg minstens één vraag toe.')); return; }
    if (t.van && t.tot && Date.parse(t.tot) <= Date.parse(t.van)) { msg.replaceChildren(melding('fout', '"Tot" moet na "van" liggen.')); return; }
    const leeg = t.vragen.find(v => (v.type === 'mc' && (v.opties.length < 2 || !v.vraag)) || (v.type === 'open' && (!v.vraag || !String(v.antwoord || '').trim())));
    if (leeg) { msg.replaceChildren(melding('fout', 'Er is een vraag zonder vraagtekst, antwoord of keuzes.')); return; }
    try { await api('bewaar-toets', { toets: t }); S.toetsBewerk = null; await laad(); } catch (e) { msg.replaceChildren(melding('fout', e.message)); }
  };
  const proef = () => {
    const w = open('', '_blank');
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${t.titel}</title><style>body{font-family:sans-serif;max-width:800px;margin:2rem auto;line-height:1.5}.v{margin:1rem 0;padding:.6rem;border:1px solid #ccc;border-radius:8px}.j{color:green;font-weight:bold}</style><h1>${t.titel}</h1>` +
      t.vragen.map((v, k) => v.type === 'tekst' ? `<div class="v" style="background:#f6f2ea"><b>${v.titel || ''}</b><p>${(v.tekst || '').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p></div>` : `<div class="v"><b>${v.vraag}</b>${v.audio ? ` 🔊 <i>${v.audio}</i>` : ''}<br>${v.type === 'mc' ? v.opties.map((o, j) => `<div class="${j === v.juist ? 'j' : ''}">${String.fromCharCode(97 + j)}) ${o}</div>`).join('') : `<span class="j">→ ${v.antwoord}</span>`}</div>`).join('') + `<p><i>Juiste antwoorden in het groen.</i></p>`);
    w.document.close();
  };
  return el('div', {},
    el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: () => { if (confirm('Terug zonder te bewaren?')) { S.toetsBewerk = null; teken(); } } }, '← Terug'), el('h1', {}, t.titel || 'Nieuwe toets')),
    el('div', { class: 'blok form' },
      el('label', {}, 'Titel', veld('titel', { placeholder: 'bv. Frans – woordenschat school' })),
      el('label', {}, 'Uitleg voor de leerlingen (mag leeg)', veld('uitleg')),
      el('div', { class: 'rij2' }, el('label', {}, 'Open van', van), el('label', {}, 'Open tot', tot), el('label', {}, 'Tijd per leerling (minuten, 0 = geen limiet)', veld('duur', { type: 'number', min: 0, max: 300 }))),
      el('div', {}, el('b', {}, 'Voor welke klassen? '), el('span', { class: 'stil' }, '(niets aangevinkt = alle klassen)'), kl),
      el('div', { class: 'vinkjes' }, vinkje('toonScore', 'Toon de score aan de leerling na het inleveren'), vinkje('strikt', 'Accenten tellen mee bij open vragen'))),
    el('h2', {}, 'Vragen'), vragenBox,
    el('div', { class: 'rij-acties' },
      el('button', { class: 'knop tweede klein', onclick: () => voeg({ type: 'mc', vraag: '', opties: ['', ''], juist: 0 }) }, '+ Meerkeuzevraag'),
      el('button', { class: 'knop tweede klein', onclick: () => voeg({ type: 'open', vraag: '', antwoord: '' }) }, '+ Open vraag'),
      el('button', { class: 'knop tweede klein', onclick: () => voeg({ type: 'tekst', titel: '', tekst: '' }) }, '+ Tekstblok'),
      el('button', { class: 'knop tweede klein', onclick: genWoorden }, '+ Uit woordenlijst'),
      el('button', { class: 'knop tweede klein', onclick: genWw }, '+ Uit werkwoorden'),
      el('button', { class: 'knop tweede klein', onclick: genTekst }, '+ Tekst met vragen')),
    gen, msg,
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop', onclick: bewaar }, '💾 Bewaar toets'), el('button', { class: 'knop tweede', onclick: proef }, '👀 Bekijk met antwoorden')));
}

function toetsResultaten(toetsId) {
  const t = S.toetsData.toetsen.find(x => x.id === toetsId);
  const res = S.toetsData.resultaten[toetsId] || {};
  const vragen = t.vragen.filter(v => v.type !== 'tekst');
  const doelgroep = S.data.leerlingen.filter(l => !t.klassen?.length || t.klassen.includes(l.klas || ''))
    .sort((a, b) => (a.klas || '').localeCompare(b.klas || '', 'nl', { numeric: true }) || a.naam.localeCompare(b.naam, 'nl'));
  const per = vragen.map(v => { const r = Object.values(res).filter(x => x.ingeleverd); return r.length ? Math.round(100 * r.filter(x => x.per?.[v.id]).length / r.length) : null; });
  const ingeleverd = Object.values(res).filter(r => r.ingeleverd);
  const gem = ingeleverd.length ? ingeleverd.reduce((a, r) => a + r.score / (r.max || 1), 0) / ingeleverd.length : null;
  const csv = () => download(`toets-${t.titel.replace(/[^\w-]+/g, '_')}.csv`, [['Klas', 'Naam', 'Voornaam', 'Status', 'Score', 'Max', '%', ...vragen.map((v, k) => `V${k + 1}`)],
    ...doelgroep.map(l => { const r = res[l.id]; return [l.klas, l.naam, l.voornaam, r ? (r.ingeleverd ? 'ingeleverd' : 'bezig') : 'niet gestart', r?.score ?? '', r?.max ?? '', r?.max ? Math.round(100 * r.score / r.max) : '', ...vragen.map(v => r ? (r.per?.[v.id] ? 1 : 0) : '')]; })]);
  const detailBox = el('div');
  const toonAntw = l => {
    const r = res[l.id]; if (!r) return;
    detailBox.replaceChildren(el('div', { class: 'blok' }, el('h3', {}, `${l.voornaam} ${l.naam}: ${r.score}/${r.max}`),
      el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' }, el('tr', {}, ['#', 'Vraag', 'Antwoord leerling', 'Juist antwoord', ''].map(h => el('th', {}, h))),
        vragen.map((v, k) => { const a = r.antwoorden?.[v.id]; return el('tr', {}, el('td', {}, String(k + 1)), el('td', { style: 'white-space:normal' }, v.vraag),
          el('td', { style: 'white-space:normal' }, v.type === 'mc' ? (a !== undefined && a !== '' ? v.opties[a] : '–') : (a || '–')), el('td', { style: 'white-space:normal' }, v.type === 'mc' ? v.opties[v.juist] : v.antwoord), el('td', {}, r.per?.[v.id] ? el('span', { class: 'ok' }, '✓') : el('span', { class: 'nok' }, '✗'))); })))));
    detailBox.scrollIntoView({ behavior: 'smooth' });
  };
  return el('div', {},
    el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: () => { S.toetsRes = null; teken(); } }, '← Toetsen'), el('h1', {}, t.titel)),
    el('div', { class: 'tegels-kpi' },
      el('div', { class: 'kpi' }, el('b', {}, `${ingeleverd.length}/${doelgroep.length}`), el('span', {}, 'ingeleverd')),
      el('div', { class: 'kpi' }, el('b', {}, gem === null ? '–' : Math.round(gem * 100) + '%'), el('span', {}, 'gemiddelde score')),
      el('div', { class: 'kpi' }, el('b', {}, String(vragen.length)), el('span', {}, 'vragen'))),
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop tweede', onclick: csv }, '⬇ Exporteer naar Excel (CSV)'), el('button', { class: 'knop tweede', onclick: laad }, '↻ Vernieuwen'), el('span', { class: 'stil' }, 'Klik op een leerling om de antwoorden te zien.')),
    el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' },
      el('tr', {}, el('th', {}, 'Leerling'), el('th', {}, 'Klas'), el('th', {}, 'Status'), el('th', {}, 'Score'), el('th', {}, '%'), vragen.map((v, k) => el('th', { title: v.vraag }, `V${k + 1}`)), el('th', {}, '')),
      el('tr', {}, el('td', { class: 'stil' }, '% juist per vraag'), el('td'), el('td'), el('td'), el('td'), per.map(p => el('td', { class: 'stil' }, p === null ? '' : p + '%')), el('td')),
      doelgroep.map(l => { const r = res[l.id]; return el('tr', { class: r ? 'klik' : '', onclick: () => toonAntw(l) },
        el('td', {}, el('b', {}, l.naam), ' ', l.voornaam), el('td', {}, l.klas || ''),
        el('td', {}, r ? (r.ingeleverd ? `✅ ${fmtDatum(r.ingeleverd)}${r.telaat ? ' (tijd om)' : ''}` : '⏳ bezig') : '–'),
        el('td', {}, r ? `${r.score}/${r.max}` : ''), el('td', {}, r?.max ? Math.round(100 * r.score / r.max) + '%' : ''),
        vragen.map(v => el('td', {}, r ? (r.per?.[v.id] ? el('span', { class: 'ok' }, '✓') : el('span', { class: 'nok' }, '✗')) : '')),
        el('td', {}, r ? el('button', { class: 'klein-knop', onclick: async e => { e.stopPropagation(); if (!confirm(`${l.voornaam} mag de toets opnieuw maken? Het huidige resultaat wordt gewist.`)) return; await api('toets-reset', { toetsId, leerlingId: l.id }); await laad(); } }, 'Opnieuw') : ''));
      }))),
    detailBox);
}

S.ww ? laad() : toonLogin();


/* ================= Paspoort (leerkracht) ================= */
function paspoortBlok(l) {
  const pp = normPaspoort(S.paspoorten?.[l.id]);
  const sj = schooljaarVan();
  const wrap = el('div', { class: 'blok' }, el('div', { class: 'spelkop' }, el('h2', { style: 'margin:0;flex:1' }, '🛂 Kangoeroe-paspoort'),
    el('button', { class: 'knop tweede klein', onclick: () => drukPaspoort([{ leerling: l, paspoort: pp, resultaten: S.data.resultaten[l.id] || [], jaar: sj }]) }, '🖨 Paspoort afdrukken')));
  if (!S.paspoorten?.[l.id]) { wrap.append(el('p', { class: 'stil' }, 'Deze leerling heeft het paspoort nog niet ingevuld. Je kunt wel al een paspoort afdrukken met de resultaten uit de app.')); return wrap; }
  const ikJaren = Object.keys(pp.ditBenIk).sort().reverse().filter(j => DIT_BEN_IK.some(([k]) => pp.ditBenIk[j][k]));
  if (ikJaren.length) wrap.append(el('h3', {}, 'Dit ben ik'), ...ikJaren.map(j => el('div', {}, el('b', { class: 'stil' }, `Schooljaar ${j}`),
    el('ul', {}, DIT_BEN_IK.filter(([k]) => pp.ditBenIk[j][k]).map(([k, t]) => el('li', {}, el('b', {}, t + ': '), pp.ditBenIk[j][k]))))));
  const uit = paspoortUitdagingen().map(n => [n, pp.uitdagingen?.[n]?.[sj]]).filter(([, u]) => u && (u.status || u.niveau || u.notitie));
  if (uit.length) wrap.append(el('h3', {}, `Andere uitdagingen ${sj}`), el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' }, el('tr', {}, ['Uitdaging', 'Status', 'Niveau', 'Gevoel', 'Notitie'].map(h => el('th', {}, h))),
    uit.map(([n, u]) => el('tr', {}, el('td', {}, n), el('td', {}, { nog: 'nog niet', bezig: 'bezig', klaar: '✔ klaar' }[u.status] || ''), el('td', {}, u.niveau ? medaille(u.niveau) : ''), el('td', {}, u.gevoel ? GEVOEL[u.gevoel - 1] : ''), el('td', { style: 'white-space:normal' }, u.notitie || ''))))));
  const refl = [...(pp.reflecties || [])].sort((a, b) => b.datum.localeCompare(a.datum));
  if (refl.length) wrap.append(el('h3', {}, 'Reflecties'), ...refl.map(r => {
    const t = el('textarea', { class: 'tekst', rows: 2, placeholder: 'Schrijf feedback voor de leerling…' }); t.value = r.feedback?.tekst || '';
    const m = el('span', { class: 'stil' });
    return el('div', { class: 'pp-reflectie' }, el('div', { class: 'pp-r-kop' }, el('b', {}, `${PERIODES[r.periode]} · ${r.schooljaar}`), el('span', {}, `${r.motivatie ? 'motivatie ' + GEVOEL[r.motivatie - 1] : ''} ${r.uitdaging ? '· uitdaging: ' + ['te makkelijk', 'makkelijk', 'precies goed', 'pittig', 'te moeilijk'][r.uitdaging - 1] : ''}`)),
      REFLECTIEVRAGEN.filter(([k]) => r[k]).map(([k, q]) => el('p', {}, el('b', {}, q + ' '), r[k])),
      el('div', { class: 'pp-feedback' }, el('b', {}, '💬 Jouw feedback'), t, el('div', { class: 'knoppenrij' }, el('button', { class: 'knop klein', onclick: async () => {
        try { await api('lk-feedback', { id: l.id, reflectieId: r.id, tekst: t.value }); r.feedback = t.value.trim() ? { tekst: t.value } : undefined; m.textContent = 'Bewaard ✓ De leerling ziet dit in het paspoort.'; } catch (e) { m.textContent = e.message; }
      } }, 'Bewaar feedback'), m)));
  }));
  return wrap;
}

/* ================= Raadsels van klasgenoten ================= */
function raadselBlok() {
  const lijst = el('div', { class: 'rd-lk' }, el('p', { class: 'stil' }, 'Raadsels laden…'));
  const blok = el('div', { class: 'blok', id: 'raadsels' }, el('h3', {}, '🧩 Raadsels van klasgenoten'),
    el('p', { class: 'stil' }, 'Leerlingen maken zelf raadsels: tekst, tekening, meerkeuze, waar of niet waar, juiste volgorde, koppelen of een getal. Pas na jouw goedkeuring zien klasgenoten ze bij Logica → Raadsels van klasgenoten. Je kunt het antwoord eerst nog aanpassen.'), lijst);
  const laadR = async () => {
    let alle;
    try { alle = (await api('lk-raadsels')).raadsels || []; } catch (e) { lijst.replaceChildren(melding('fout', e.message)); return; }
    const wacht = alle.filter(r => r.status === 'wacht'), ok = alle.filter(r => r.status === 'ok'), nee = alle.filter(r => r.status === 'nee');
    const naam = r => { const l = S.data.leerlingen.find(x => x.id === r.leerlingId); return l ? `${l.voornaam} ${l.naam}${l.klas ? ' (' + l.klas + ')' : ''}` : r.auteur; };
    const rij = r => {
      if (NIEUWE_RAADSELS.includes(r.soort)) return rijNieuw(r);
      const v = el('textarea', { class: 'tekst', rows: 2 }); v.value = r.vraag || '';
      const a = el('input', { class: 'tekst', value: r.antwoord }), o = el('input', { class: 'tekst', value: r.ook || '', placeholder: 'Ook goed (gescheiden door ;)' }), h = el('input', { class: 'tekst', value: r.hint || '', placeholder: 'Hint' });
      const opm = el('input', { class: 'tekst', value: r.opmerking || '', placeholder: 'Opmerking voor de leerling (niet verplicht)' });
      const zet = async status => { try { await api('lk-raadsel', { raadselId: r.id, status, vraag: v.value, antwoord: a.value, ook: o.value, hint: h.value, opmerking: opm.value }); laadR(); } catch (e) { alert(e.message); } };
      return el('div', { class: 'rd-lkrij' },
        r.beeld ? el('img', { src: `/api?actie=beeld&id=${r.beeld}`, class: 'rd-prent klein' }) : null,
        el('div', { class: 'rd-lkvelden' }, el('div', { class: 'stil' }, `${naam(r)} · ${fmtDatum(r.datum)}${r.status === 'ok' ? ` · ${r.opgelost || 0}× opgelost` : ''}`),
          el('label', {}, 'Raadsel', v), el('label', {}, 'Antwoord', a), o, h, opm,
          el('div', { class: 'rij-acties' },
            r.status !== 'ok' ? el('button', { class: 'knop klein', onclick: () => zet('ok') }, '✅ Goedkeuren') : el('button', { class: 'knop tweede klein', onclick: () => zet('ok') }, '💾 Bewaar'),
            r.status !== 'nee' ? el('button', { class: 'knop tweede klein', onclick: () => zet('nee') }, '✖ Afkeuren') : null,
            el('button', { class: 'klein-knop', onclick: async () => { if (!confirm('Dit raadsel definitief verwijderen?')) return; await api('lk-raadsel', { raadselId: r.id, wis: true }); laadR(); } }, '🗑'))));
    };
    /* meerkeuze, waar/niet waar, volgorde, koppelen, getal */
    const rijNieuw = r => {
      const opm = el('input', { class: 'tekst', value: r.opmerking || '', placeholder: 'Opmerking voor de leerling (niet verplicht)' });
      const vak = el('div'); let ed = null;
      const toonLees = () => { ed = null; vak.replaceChildren(vraagWeergave(r)); };
      const zet = async status => {
        let data; if (ed) { const x = ed.lees(); if (x.fout) { alert(x.fout); return; } data = x.v; }
        try { await api('lk-raadsel', { raadselId: r.id, status, opmerking: opm.value, data }); laadR(); } catch (e) { alert(e.message); }
      };
      toonLees();
      return el('div', { class: 'rd-lkrij' },
        el('div', { class: 'rd-lkvelden' }, el('div', { class: 'stil' }, `${naam(r)} · ${fmtDatum(r.datum)}${r.status === 'ok' ? ` · ${r.opgelost || 0}× opgelost` : ''}`),
          vak, el('button', { class: 'klein-knop', onclick: e => { if (ed) { toonLees(); e.target.textContent = '✏️ Aanpassen'; } else { ed = vraagEditor(r, { soort: r.soort }); vak.replaceChildren(ed.el); e.target.textContent = '✕ Niet aanpassen'; } } }, '✏️ Aanpassen'),
          opm,
          el('div', { class: 'rij-acties' },
            r.status !== 'ok' ? el('button', { class: 'knop klein', onclick: () => zet('ok') }, '✅ Goedkeuren') : el('button', { class: 'knop tweede klein', onclick: () => zet('ok') }, '💾 Bewaar'),
            r.status !== 'nee' ? el('button', { class: 'knop tweede klein', onclick: () => zet('nee') }, '✖ Afkeuren') : null,
            el('button', { class: 'klein-knop', onclick: async () => { if (!confirm('Dit raadsel definitief verwijderen?')) return; await api('lk-raadsel', { raadselId: r.id, wis: true }); laadR(); } }, '🗑'))));
    };
    lijst.replaceChildren(
      el('h4', {}, `Te bekijken (${wacht.length})`), wacht.length ? null : el('p', { class: 'stil' }, 'Er wachten geen raadsels.'), ...wacht.map(rij),
      el('details', {}, el('summary', {}, `Goedgekeurd (${ok.length})`), ...ok.map(rij)),
      nee.length ? el('details', {}, el('summary', {}, `Afgekeurd (${nee.length})`), ...nee.map(rij)) : null);
  };
  laadR();
  return blok;
}

/* ================= Ingebouwde inhoud beheren + eigen rebussen en droedels ================= */
const verkleinPrent = (file, maxB = 800) => new Promise((ok, nok) => {
  const img = new Image(); img.onload = () => {
    const sch = Math.min(1, maxB / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * sch); c.height = Math.round(img.height * sch);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    let d = c.toDataURL('image/png'); if (d.length > 900000) d = c.toDataURL('image/jpeg', .88); URL.revokeObjectURL(img.src); ok(d);
  }; img.onerror = () => nok(new Error(`${file.name} is geen prent.`)); img.src = URL.createObjectURL(file);
});
const rebusTekst = rb => rb.p.map(t => typeof t === 'string' ? t : `${t[0]} ${t[1]}`).join(' ');
/* "🐟 vis | + | 🥣 kom" → delen */
const rebusDelen = tekst => String(tekst).split('|').map(x => x.trim()).filter(Boolean).map(x => { const m = /^(\p{Extended_Pictographic}[\p{Extended_Pictographic}️‍\p{EMod}]*)\s+(.+)$/u.exec(x); return m ? [m[1], m[2].trim()] : x; });
function ingebouwdBlok() {
  S.ibTab = S.ibTab || 'rebus';
  const msg = el('div'), inhoud = el('div');
  const zetUit = async (soort, code, aan) => {
    EIGEN.uit = EIGEN.uit || {}; const lijst = new Set(EIGEN.uit[soort] || []);
    if (aan) lijst.delete(code); else lijst.add(code);
    EIGEN.uit[soort] = [...lijst]; await bewaarInhoud(msg); teken2();
  };
  const schakel = (soort, item) => { const code = Vers.code(item), aan = !Ingebouwd.uit(soort).has(code); return el('label', { class: 'ib-aan', title: aan ? 'Klik om uit te zetten' : 'Klik om terug aan te zetten' }, el('input', { type: 'checkbox', checked: aan, onchange: e => zetUit(soort, code, e.target.checked) }), aan ? ' aan' : ' uit'); };
  const tabs = el('div', { class: 'tabs klein' });
  function teken2() {
    tabs.replaceChildren(...[['rebus', '🧠 Rebussen'], ['droedels', '🖍️ Droedels'], ['letterdroedels', '🔠 Letterdroedels']].map(([k, t]) => el('button', { class: S.ibTab === k ? 'aan' : '', onclick: () => { S.ibTab = k; teken2(); } }, t)));
    if (S.ibTab === 'rebus') {
      const eigen = EIGEN.rebussen || [];
      const nv = el('select', {}, [1, 2, 3, 4, 5].map(n => el('option', { value: n }, NIVEAUS[n])));
      const delen = el('input', { class: 'veld', placeholder: 'bv. 🐟 vis | + | 🥣 kom   (prentje + woord, gescheiden door | )' });
      const opl = el('input', { class: 'veld', placeholder: 'Oplossing, bv. VISKOM (op diamant: de hele uitdrukking)' });
      const bet = el('input', { class: 'veld', placeholder: 'Betekenis (alleen op diamant, niet verplicht)' });
      const controle = el('div', { class: 'stil' });
      const check = () => { const n = Number(nv.value), p = rebusDelen(delen.value); if (!p.some(x => Array.isArray(x))) { controle.textContent = 'Zet minstens één prentje (een emoji gevolgd door het woord).'; return null; } const a = n === 5 ? opl.value.trim() : U.groot(opl.value); const u = rebusUitkomst({ p }, n); const ok = n === 5 ? schoonZin(u) === schoonZin(a) : u === a; controle.replaceChildren(ok ? '✅ Narekenen klopt: ' : '⚠️ Narekenen geeft ', el('b', {}, u || '…'), ok ? '' : ` (en niet ${a || '…'}). Kijk de bewerkingen na: + KEN +, − R, M → H …`); return { niveau: n, a, p, b: n === 5 ? bet.value.trim() : undefined, ok }; };
      [nv, delen, opl].forEach(x => x.addEventListener('input', check));
      inhoud.replaceChildren(
        el('p', { class: 'stil' }, 'Zet een vinkje uit om een rebus niet meer te tonen. Je eigen rebussen komen erbij.'),
        ...[1, 2, 3, 4, 5].map(n => { const lijst = REBUSSEN[n]; const aan = lijst.filter(rb => !Ingebouwd.uit('rebus').has(Vers.code(rb))).length;
          return el('details', {}, el('summary', {}, `${NIVEAUS[n]}: ${aan} van ${lijst.length} ingebouwde rebussen aan · ${eigen.filter(r => Number(r.niveau) === n).length} eigen`),
            el('div', { class: 'ib-lijst' }, lijst.map(rb => el('div', { class: 'ib-rij' }, schakel('rebus', rb), el('span', { class: 'ib-rebus' }, rebusTekst(rb)), el('b', {}, '= ' + rb.a))))); }),
        el('h4', {}, 'Eigen rebussen'),
        eigen.length ? el('div', { class: 'ib-lijst' }, eigen.map((r, k) => el('div', { class: 'ib-rij' }, medaille(Number(r.niveau)), el('span', { class: 'ib-rebus' }, rebusTekst(r)), el('b', {}, '= ' + r.a),
          el('button', { class: 'klein-knop', onclick: async () => { if (!confirm('Deze rebus verwijderen?')) return; EIGEN.rebussen.splice(k, 1); await bewaarInhoud(msg); teken2(); } }, '🗑')))) : el('p', { class: 'stil' }, 'Nog geen eigen rebussen.'),
        el('div', { class: 'form ib-form' }, el('label', {}, 'Niveau', nv), el('label', {}, 'Prentjes en bewerkingen', delen), el('label', {}, 'Oplossing', opl), el('label', {}, 'Betekenis', bet), controle,
          el('p', { class: 'stil' }, 'Voorbeelden: "🐌 slak | + KEN + | 🏠 huis" = SLAKKENHUIS · "🐭 muis | M → H" = HUIS · "🕯️ kaars | − R" = KAAS · diamant: "De | 🐱 kat | uit de | 🌳 boom | kijken". Emoji\'s kies je met Windows-toets + punt.'),
          el('div', { class: 'rij-acties' }, el('button', { class: 'knop klein', onclick: async () => { const r = check(); if (!r || !r.a) { msg.replaceChildren(melding('fout', 'Vul de prentjes en de oplossing in.')); return; } if (!r.ok && !confirm('Het narekenen klopt niet met je oplossing. Toch bewaren?')) return; delete r.ok; EIGEN.rebussen = [...eigen, { id: nieuwId('r'), ...r }]; await bewaarInhoud(msg); teken2(); } }, '+ Rebus toevoegen'))));
    } else if (S.ibTab === 'droedels') {
      const eigen = EIGEN.droedels || [];
      const titel = el('input', { class: 'veld', placeholder: 'Titel, bv. Een kat die achter een muur loopt' }), status = el('div');
      let beeld = null;
      const kies = el('input', { type: 'file', accept: 'image/*', onchange: async e => { const f = e.target.files[0]; if (!f) return; status.replaceChildren(melding('info', 'Prent uploaden…')); try { beeld = (await api('lk-beeld', { data: await verkleinPrent(f, 600) })).id; status.replaceChildren(melding('goed', 'Prent klaar. Vul de titel in en klik op Toevoegen.')); } catch (err) { status.replaceChildren(melding('fout', err.message)); } } });
      inhoud.replaceChildren(
        el('p', { class: 'stil' }, 'Zet een vinkje uit om een droedel niet meer te tonen. Tip: teken een droedel op papier, neem er een foto van en voeg hem hieronder toe.'),
        el('div', { class: 'ib-raster' }, DROEDELS.map(d => el('div', { class: 'ib-droedel' + (Ingebouwd.uit('droedels').has(Vers.code(d)) ? ' uit' : '') }, el('div', { class: 'droedel', html: d[1] }), el('small', {}, d[0]), schakel('droedels', d)))),
        el('h4', {}, 'Eigen droedels'),
        eigen.length ? el('div', { class: 'ib-raster' }, eigen.map((d, k) => el('div', { class: 'ib-droedel' }, el('div', { class: 'droedel', html: droedelHTML(d) }), el('small', {}, d.titel),
          el('button', { class: 'klein-knop', onclick: async () => { if (!confirm('Deze droedel verwijderen?')) return; EIGEN.droedels.splice(k, 1); await bewaarInhoud(msg); teken2(); } }, '🗑')))) : el('p', { class: 'stil' }, 'Nog geen eigen droedels.'),
        el('div', { class: 'form ib-form' }, el('label', {}, 'Tekening (foto of scan)', kies), el('label', {}, 'Titel', titel), status,
          el('div', { class: 'rij-acties' }, el('button', { class: 'knop klein', onclick: async () => { if (!beeld || !titel.value.trim()) { msg.replaceChildren(melding('fout', 'Kies een prent en vul een titel in.')); return; } EIGEN.droedels = [...eigen, { id: nieuwId('d'), titel: titel.value.trim(), beeld }]; await bewaarInhoud(msg); teken2(); } }, '+ Droedel toevoegen'))));
    } else {
      inhoud.replaceChildren(el('p', { class: 'stil' }, 'Zet een vinkje uit om een letterdroedel niet meer te tonen.'),
        ...[1, 2, 3, 4, 5].map(n => el('details', {}, el('summary', {}, `${NIVEAUS[n]}: ${LETTERDROEDELS[n].filter(d => !Ingebouwd.uit('letterdroedels').has(Vers.code(d))).length} van ${LETTERDROEDELS[n].length} aan`),
          el('div', { class: 'ib-raster' }, LETTERDROEDELS[n].map(d => el('div', { class: 'ib-droedel ld' + (Ingebouwd.uit('letterdroedels').has(Vers.code(d)) ? ' uit' : '') }, ldBeeld(d), el('small', {}, d.w), schakel('letterdroedels', d)))))));
    }
  }
  teken2();
  return el('div', { class: 'blok', id: 'ingebouwd' }, el('h3', {}, '📦 Ingebouwde inhoud: rebussen, droedels en letterdroedels'),
    el('p', { class: 'stil' }, 'Bekijk alles wat in de app zit, zet items uit die je niet wilt gebruiken (bv. omdat je ze in de klas al gebruikt) en voeg je eigen materiaal toe.'), tabs, msg, inhoud);
}


/* ================= Korte reflecties na een spel ================= */
const alleSrefs = () => S.srefs || {};
function lkSrefKaart(l, r, opties = {}) {
  const g = r.gevoel ? SPELGEVOEL[r.gevoel - 1] : null;
  const kaart = el('div', { class: 'pp-reflectie lk-sref' + (r.besproken ? ' besproken' : '') + (r.overgeslagen ? ' overgeslagen' : '') + (r.nietAfdrukken ? ' niet-afdrukken' : '') });
  const kop = el('div', { class: 'pp-r-kop' },
    opties.metNaam ? el('b', { class: 'klik-naam', onclick: () => { S.detail = l.id; teken(); scrollTo(0, 0); } }, `${l.voornaam} ${l.naam}`) : null,
    el('b', {}, `${spelIcoVan(r.spel)} ${spelNaamVan(r.spel)}`), r.themaNaam ? el('span', { class: 'stil' }, r.themaNaam) : null,
    el('span', {}, r.overgeslagen ? '⏭ overgeslagen' : g ? `${g.ico} ${g.t}` : ''), el('span', { class: 'stil' }, fmtDatum(r.datum)));
  kaart.append(kop, r.sessie?.opgaven ? el('p', { class: 'stil' }, sessieZin(r.sessie)) : null);
  if (r.overgeslagen) return kaart;
  kaart.append(
    r.moeilijk ? el('p', {}, el('b', {}, r.gevoel === 1 ? 'Waarom te makkelijk? ' : 'Wat vond ik moeilijk? '), r.moeilijk) : null,
    (r.aanpak || []).length || r.aanpakTekst ? el('p', {}, el('b', {}, 'Wat deed ik toen? '), [...(r.aanpak || []).map(aanpakNaam), r.aanpakTekst].filter(Boolean).join(' · ')) : null,
    (r.volgende || []).length ? el('p', {}, el('b', {}, 'Volgende keer kies ik: '), r.volgende.map(volgendeNaam).join(' · ')) : null,
    r.geleerd ? el('p', {}, el('b', {}, 'Wat heb ik (bij)geleerd? '), r.geleerd) : null,
    r.meenemen ? el('p', {}, el('b', {}, 'Wat neem ik mee? '), r.meenemen) : null);
  const t = el('textarea', { class: 'tekst', rows: 1, placeholder: 'Korte reactie voor de leerling (optioneel)…' }); t.value = r.reactie?.tekst || '';
  const vink = el('input', { type: 'checkbox', checked: !!r.besproken });
  const m = el('span', { class: 'stil' });
  const bewaar = async (wat) => {
    try { const d = await api('lk-sref', { id: l.id, srefId: r.id, ...wat }); Object.assign(r, { reactie: d.sref.reactie, besproken: d.sref.besproken, nietAfdrukken: d.sref.nietAfdrukken }); if (!d.sref.reactie) delete r.reactie; if (!d.sref.besproken) delete r.besproken; if (!d.sref.nietAfdrukken) delete r.nietAfdrukken;
      if ('nietAfdrukken' in wat && !!r.nietAfdrukken !== wat.nietAfdrukken) throw new Error('⚠ De server kent deze keuze nog niet. Upload ook de map netlify (api.mjs) naar GitHub.');
      kaart.classList.toggle('besproken', !!r.besproken); kaart.classList.toggle('niet-afdrukken', !!r.nietAfdrukken); m.textContent = 'Bewaard ✓'; }
    catch (e) { m.textContent = e.message; }
  };
  vink.addEventListener('change', () => bewaar({ besproken: vink.checked }));
  const nietDruk = el('input', { type: 'checkbox', checked: !!r.nietAfdrukken });
  nietDruk.addEventListener('change', () => bewaar({ nietAfdrukken: nietDruk.checked }));
  kaart.append(el('div', { class: 'pp-feedback lk-sref-acties' }, t, el('div', { class: 'knoppenrij' },
    el('button', { class: 'knop klein', onclick: () => bewaar({ reactie: t.value }) }, '💬 Bewaar reactie'),
    el('label', { class: 'vink' }, vink, ' besproken in een gesprek'),
    el('label', { class: 'vink', title: 'De reflectie blijft bewaard en zichtbaar voor de leerling, maar komt niet op de afgedrukte Terugblik.' }, nietDruk, ' niet afdrukken op de Terugblik'), m)));
  return kaart;
}
function srefBlok(l) {
  const lijst = [...(alleSrefs()[l.id] || [])].sort((a, b) => b.datum.localeCompare(a.datum));
  const echt = lijst.filter(r => !r.overgeslagen);
  const wrap = el('div', { class: 'blok' }, el('div', { class: 'spelkop' }, el('h2', { style: 'margin:0;flex:1' }, '💭 Korte reflecties na een spel'),
    el('button', { class: 'knop tweede klein', onclick: () => { S.tab = 'reflecties'; S.detail = null; S.rf = { ...rfStand(), leerling: l.id }; teken(); scrollTo(0, 0); } }, '🔎 Alle reflecties · 🖨 afdrukken per periode')));
  if (!lijst.length) { wrap.append(el('p', { class: 'stil' }, 'Nog geen korte reflecties.')); return wrap; }
  wrap.append(el('p', { class: 'stil' }, `${echt.length} reflecties · ${SPELGEVOEL.map((g, i) => `${g.ico} ${echt.filter(r => r.gevoel === i + 1).length}`).join('  ')} · ${lijst.length - echt.length} overgeslagen · ${echt.filter(r => !r.besproken).length} nog niet besproken`),
    el('div', { class: 'pp-reflecties' }, lijst.slice(0, 6).map(r => lkSrefKaart(l, r))));
  return wrap;
}
const rfStand = () => { const tot = new Date(), van = new Date(); van.setDate(van.getDate() - 13); return { van: isoDag(van), tot: isoDag(tot), leerling: '', open: false, gevoel: 0, overgeslagen: false }; };
function srefTab() {
  S.rf = S.rf || rfStand();
  const f = S.rf;
  const namen = Object.fromEntries(S.data.leerlingen.map(l => [l.id, l]));
  const ll = S.data.leerlingen.filter(l => !S.klas || (l.klas || '') === S.klas).sort((a, b) => (a.klas || '').localeCompare(b.klas || '', 'nl', { numeric: true }) || a.naam.localeCompare(b.naam, 'nl') || a.voornaam.localeCompare(b.voornaam, 'nl'));
  if (f.leerling && !ll.some(l => l.id === f.leerling)) f.leerling = '';
  const a = +dagStart(f.van), b = +dagEind(f.tot);
  const inP = r => { const t = Date.parse(r.datum); return t >= a && t <= b; };
  const vanL = l => (alleSrefs()[l.id] || []).filter(inP);
  const wrap = el('div');
  /* filters */
  const datum = k => el('input', { type: 'date', class: 'veld', value: f[k], onchange: e => { if (e.target.value) { f[k] = e.target.value; teken(); } } });
  const snel = el('select', { class: 'veld', onchange: e => { const k = periodeKeuzes()[Number(e.target.value)]; if (k) { f.van = isoDag(k[1]); f.tot = isoDag(k[2]); teken(); } } },
    el('option', { value: '' }, 'Snel kiezen…'), periodeKeuzes().map(([n], i) => el('option', { value: i }, n)));
  wrap.append(el('div', { class: 'blok rf-filters' },
    el('div', { class: 'rij-acties' }, el('b', {}, 'Periode'), datum('van'), '–', datum('tot'), snel),
    el('div', { class: 'rij-acties' },
      el('select', { class: 'veld', onchange: e => { f.leerling = e.target.value; teken(); } }, el('option', { value: '' }, `Alle leerlingen${S.klas ? ' van ' + S.klas : ''}`), ll.map(l => el('option', { value: l.id, selected: f.leerling === l.id }, `${l.naam} ${l.voornaam}${l.klas ? ' (' + l.klas + ')' : ''}`))),
      el('select', { class: 'veld', onchange: e => { f.gevoel = Number(e.target.value); teken(); } }, el('option', { value: 0 }, 'Elk gevoel'), SPELGEVOEL.map((g, i) => el('option', { value: i + 1, selected: f.gevoel === i + 1 }, `${g.ico} ${g.t}`))),
      el('label', { class: 'vink' }, el('input', { type: 'checkbox', checked: f.open, onchange: e => { f.open = e.target.checked; teken(); } }), ' alleen nog niet besproken'),
      el('label', { class: 'vink' }, el('input', { type: 'checkbox', checked: f.overgeslagen, onchange: e => { f.overgeslagen = e.target.checked; teken(); } }), ' ook overgeslagen tonen'))));
  /* samenvatting per leerling */
  const rijen = ll.map(l => { const r = vanL(l), e = r.filter(x => !x.overgeslagen); return { l, r, e, g: [1, 2, 3].map(n => e.filter(x => x.gevoel === n).length), over: r.length - e.length, open: e.filter(x => !x.besproken).length }; });
  wrap.append(el('h2', {}, 'Per leerling'), el('p', { class: 'stil' }, 'Klik op een leerling om alleen zijn of haar reflecties te zien. 😴 in het oranje = vindt het vaak te makkelijk: een hoger niveau of de meesterproef voorstellen.'),
    el('div', { class: 'tabelwrap' }, el('table', { class: 'lijst' },
      el('tr', {}, ['Leerling', 'Klas', 'Reflecties', ...SPELGEVOEL.map(g => g.ico + ' ' + g.t.toLowerCase()), 'Overgeslagen', 'Nog bespreken', 'Laatste'].map(h => el('th', {}, h))),
      rijen.map(x => el('tr', { class: 'klik' + (f.leerling === x.l.id ? ' gekozen' : ''), onclick: () => { f.leerling = f.leerling === x.l.id ? '' : x.l.id; teken(); } },
        el('td', {}, el('b', {}, x.l.naam), ' ', x.l.voornaam), el('td', {}, x.l.klas || ''), el('td', {}, String(x.e.length)),
        x.g.map((n, i) => el('td', { class: i === 0 && n >= 3 && n >= x.e.length / 2 ? 'signaal' : '' }, String(n))),
        el('td', {}, String(x.over)), el('td', {}, x.open ? el('b', {}, String(x.open)) : '0'), el('td', {}, x.r.length ? fmtDatum(x.r.reduce((m, y) => y.datum > m ? y.datum : m, '')) : '–'))))));
  /* afdrukken */
  const metMed = el('input', { type: 'checkbox', checked: true }), metPp = el('input', { type: 'checkbox', checked: true }), metRe = el('input', { type: 'checkbox', checked: true }), metFb = el('input', { type: 'checkbox', checked: true }), alleenMet = el('input', { type: 'checkbox', checked: true });
  const wie = () => (f.leerling ? ll.filter(l => l.id === f.leerling) : ll);
  wrap.append(el('div', { class: 'blok', style: 'margin-top:1.2rem' }, el('h3', {}, '🖨 Periodiek overzicht afdrukken (voor het coachgesprek of voor de ouders)'),
    el('p', { class: 'stil' }, `Eén blad per leerling met de reflecties van ${lokaalDatum(f.van).toLocaleDateString('nl-BE')} tot ${lokaalDatum(f.tot).toLocaleDateString('nl-BE')}, een korte samenvatting en ruimte voor een opmerking en de handtekening van de ouders. Overgeslagen reflecties en reflecties met "niet afdrukken op de Terugblik" komen er niet op.`),
    el('div', { class: 'rij-acties' },
      el('label', { class: 'vink' }, metMed, ' met oefentijd en nieuwe medailles'), el('label', { class: 'vink' }, metPp, ' met de reflecties uit het paspoort'),
      el('label', { class: 'vink' }, metRe, ' met mijn reacties'), el('label', { class: 'vink' }, metFb, ' met mijn feedback (sterktes en groeipunten) bij "Opmerking van de leerkracht"'), f.leerling ? null : el('label', { class: 'vink' }, alleenMet, ' alleen leerlingen met reflecties')),
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop', onclick: () => {
      let lijst = wie().map(l => ({ leerling: l, srefs: alleSrefs()[l.id] || [], resultaten: S.data.resultaten[l.id] || [], paspoort: S.paspoorten?.[l.id] }));
      if (!f.leerling && alleenMet.checked) lijst = lijst.filter(x => x.srefs.some(r => inP(r) && !r.overgeslagen && !r.nietAfdrukken) || (x.paspoort?.reflecties || []).some(r => inP(r) && (r.feedback || metPp.checked)));
      if (!lijst.length) { alert('Geen leerlingen met reflecties in deze periode.'); return; }
      drukTerugblik(lijst, { van: f.van, tot: f.tot, metMedailles: metMed.checked, metPeriodiek: metPp.checked, metReactie: metRe.checked, metFeedback: metFb.checked });
    } }, f.leerling ? `🖨 Terugblik van ${namen[f.leerling]?.voornaam || ''}` : `🖨 Terugblik van ${S.klas ? 'klas ' + S.klas : 'alle leerlingen'}`))));
  /* de reflecties zelf */
  const kaarten = wie().flatMap(l => vanL(l).map(r => ({ l, r })))
    .filter(({ r }) => (f.overgeslagen || !r.overgeslagen) && (!f.open || (!r.besproken && !r.overgeslagen)) && (!f.gevoel || r.gevoel === f.gevoel))
    .sort((x, y) => y.r.datum.localeCompare(x.r.datum));
  wrap.append(el('h2', {}, `Reflecties (${kaarten.length})`),
    kaarten.length ? el('div', { class: 'pp-reflecties' }, kaarten.slice(0, 300).map(({ l, r }) => lkSrefKaart(l, r, { metNaam: !f.leerling }))) : el('p', {}, 'Geen reflecties in deze periode.'),
    kaarten.length > 300 ? el('p', { class: 'stil' }, 'De eerste 300 worden getoond. Kies een kortere periode of een leerling.') : null);
  return wrap;
}
function reflInstBlok(msg) {
  const r = reflInst();
  const zet = async (k, v) => { EIGEN.instellingen = { ...(EIGEN.instellingen || {}), reflectie: { ...reflInst(), [k]: v } }; await bewaarInhoud(msg); };
  return el('div', { class: 'blok' }, el('h3', {}, '💭 Korte reflectie na een spel'),
    el('p', { class: 'stil' }, 'Wanneer een leerling een spel verlaat (terug naar de kluizen, naar zijn resultaten of afmelden), blikt hij kort terug: hoe ging het, wat was moeilijk en wat deed ik toen, wat heb ik geleerd, wat neem ik mee. Niet na elk niveau, alleen na een echt oefenmoment. Je leest alles bij 💭 Reflecties.'),
    el('label', { class: 'vink' }, el('input', { type: 'checkbox', checked: r.aan, onchange: e => zet('aan', e.target.checked) }), ' Reflectie vragen bij het verlaten van een spel'),
    el('div', { class: 'rij-acties' }, 'Hoe vaak?', el('select', { class: 'veld', onchange: e => zet('hoeVaak', e.target.value) },
      [['dag', 'hoogstens 1 keer per spel per dag'], ['week', 'hoogstens 1 keer per spel per week'], ['altijd', 'telkens na een oefenmoment']].map(([v, t]) => el('option', { value: v, selected: r.hoeVaak === v }, t)))),
    el('div', { class: 'rij-acties' }, 'Vanaf', el('select', { class: 'veld', onchange: e => zet('min', Number(e.target.value)) }, [1, 2, 3, 4, 5, 8, 10].map(n => el('option', { value: n, selected: Number(r.min) === n }, String(n)))), 'opgaven in hetzelfde spel (elk niveau is één opgave), of na 5 minuten oefenen.'),
    el('label', { class: 'vink' }, el('input', { type: 'checkbox', checked: r.overslaan, onchange: e => zet('overslaan', e.target.checked) }), ' De leerling mag "Nu niet" kiezen (je ziet dan wel dat de reflectie overgeslagen werd).'));
}


const NIEUWE_RAADSELS = ['mk', 'wnw', 'volgorde', 'koppel', 'getal'];

/* ================= Back-up en herstel ================= */
const BK_SLEUTEL = 'kk_laatste_backup';
function backupBlok() {
  const msg = el('div');
  let laatst = null; try { laatst = localStorage.getItem(BK_SLEUTEL); } catch { }
  const dagen = laatst ? Math.floor((Date.now() - Date.parse(laatst)) / 864e5) : null;
  const bestand = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none', onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) herstel(f, msg); } });
  return el('div', { class: 'blok bk-blok' }, el('h3', {}, '🛟 Back-up van alle gegevens'),
    el('p', {}, 'Eén bestand met alles: leerlingen en codes, resultaten en medailles, paspoorten, reflecties en jouw feedback, eigen inhoud, toetsen, raadsels, quizzen en alle prenten. Bewaar het op je computer of in OneDrive.'),
    el('p', { class: dagen === null || dagen > 30 ? 'bk-let' : 'stil' }, laatst ? `Laatste back-up vanaf deze computer: ${new Date(laatst).toLocaleDateString('nl-BE')} (${dagen === 0 ? 'vandaag' : dagen + ' dagen geleden'}).` : 'Er is vanaf deze computer nog geen back-up gemaakt. Doe dit zeker vóór je een nieuwe versie van de app online zet.'),
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop', onclick: () => maakBackup(msg) }, '⬇ Back-up downloaden'),
      el('button', { class: 'knop tweede', onclick: () => bestand.click() }, '⬆ Back-up terugzetten…'), bestand),
    el('p', { class: 'stil' }, 'Terugzetten wist nooit iets: wat er nu al staat, blijft zoals het is. Alleen wat ontbreekt, komt er terug bij (bv. een leerling, een resultaat of een raadsel dat per ongeluk verdween).'), msg);
}
async function maakBackup(msg) {
  const voort = t => msg.replaceChildren(melding('info', t));
  try {
    voort('Back-up maken…');
    const { sleutels } = await api('lk-backup-lijst');
    const items = {};
    const beelden = sleutels.filter(k => k.startsWith('beeld/')), rest = sleutels.filter(k => !k.startsWith('beeld/'));
    for (let i = 0; i < rest.length; i += 25) { voort(`Gegevens ophalen… ${Math.min(i + 25, rest.length)}/${rest.length}`); Object.assign(items, (await api('lk-backup-deel', { sleutels: rest.slice(i, i + 25) })).items); }
    for (let i = 0; i < beelden.length; i++) { voort(`Prenten ophalen… ${i + 1}/${beelden.length}`); Object.assign(items, (await api('lk-backup-deel', { sleutels: [beelden[i]] })).items); }
    const ontbreekt = sleutels.filter(k => !items[k]);
    const nu = new Date(), naam = `kangoeroe-kluis-backup-${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}.json`;
    const blob = new Blob([JSON.stringify({ app: 'kangoeroe-kluis', soort: 'back-up', versie: 1, datum: nu.toISOString(), aantal: Object.keys(items).length, items })], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: naam }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    try { localStorage.setItem(BK_SLEUTEL, nu.toISOString()); } catch { }
    msg.replaceChildren(melding(ontbreekt.length ? 'fout' : 'goed', ontbreekt.length ? `Let op: ${ontbreekt.length} onderdelen konden niet opgehaald worden. Probeer opnieuw.` : `Klaar: ${naam} (${Object.keys(items).length} onderdelen, ${Math.round(blob.size / 1024)} kB) staat in je map Downloads.`));
  } catch (e) { msg.replaceChildren(melding('fout', 'De back-up lukte niet: ' + e.message)); }
}
async function herstel(file, msg) {
  let d; try { d = JSON.parse(await file.text()); } catch { msg.replaceChildren(melding('fout', 'Dit bestand is geen back-up van de Kangoeroe-Kluis.')); return; }
  if (d?.app !== 'kangoeroe-kluis' || !d.items || typeof d.items !== 'object') { msg.replaceChildren(melding('fout', 'Dit bestand is geen back-up van de Kangoeroe-Kluis.')); return; }
  const sleutels = Object.keys(d.items);
  if (!confirm(`Back-up van ${new Date(d.datum).toLocaleString('nl-BE')} met ${sleutels.length} onderdelen terugzetten?\n\nEr wordt niets gewist of overschreven: alleen wat ontbreekt, komt erbij.`)) return;
  const tel = { nieuw: 0, aangevuld: 0, ongewijzigd: 0, overgeslagen: 0 };
  try {
    let pak = {}, grootte = 0;
    const stuur = async () => { if (!Object.keys(pak).length) return; const r = await api('lk-herstel', { items: pak }); for (const k in tel) tel[k] += r[k] || 0; pak = {}; grootte = 0; };
    for (let i = 0; i < sleutels.length; i++) {
      const k = sleutels[i], n = JSON.stringify(d.items[k]).length;
      if (grootte + n > 2_500_000) await stuur();
      pak[k] = d.items[k]; grootte += n;
      msg.replaceChildren(melding('info', `Terugzetten… ${i + 1}/${sleutels.length}`));
    }
    await stuur();
    msg.replaceChildren(melding('goed', `Klaar. ${tel.nieuw} onderdelen teruggezet, ${tel.aangevuld} aangevuld, ${tel.ongewijzigd} waren al volledig.${tel.overgeslagen ? ` ${tel.overgeslagen} overgeslagen.` : ''} Klik op ↻ Vernieuwen om alles te zien.`));
  } catch (e) { msg.replaceChildren(melding('fout', `Het terugzetten stopte: ${e.message}. Wat al teruggezet was, blijft staan. Je mag gerust opnieuw proberen.`)); }
}

/* ================= Quizzen van leerlingen ================= */
const lkBeeld = { upload: async data => (await api('lk-quiz-beeld', { data })).id, url: id => `/api?actie=beeld&id=${encodeURIComponent(id)}` };
async function startLive(quizId) {
  const venster = window.open('', '_blank');
  try {
    const d = await api('live-start', { quizId });
    try { localStorage.setItem('kk_live_' + d.code, d.token); } catch { }
    if (venster) venster.location = `/quiz.html#host=${d.code}`; else location.href = `/quiz.html#host=${d.code}`;
  } catch (e) { venster?.close(); alert(e.message); }
}
function quizTab() {
  const wrap = el('div'), lijst = el('div', {}, el('p', { class: 'laden' }, 'Quizzen laden…'));
  wrap.append(el('div', { class: 'blok' }, el('h2', { style: 'margin-top:0' }, '🎤 Quizzen van leerlingen'),
    el('p', {}, 'Kangoeroes maken zelf een quiz met meerkeuze, waar of niet waar, open vragen, getallen, volgorde of koppelen. Pas na jouw goedkeuring kunnen anderen hem spelen: zelfstandig in de app, of live in de klas met een spelcode (zoals Kahoot). Klasgenoten die geen kangoeroe zijn, doen live mee met de code en een schuilnaam. Van hen wordt niets bewaard.'),
    el('p', { class: 'stil' }, 'Past een leerling een goedgekeurde quiz aan, dan komt die terug bij "In de maak" tot hij opnieuw ingediend en goedgekeurd is.')), lijst);
  const laadQ = async () => {
    let alle; try { alle = (await api('lk-quizzen')).quizzen || []; } catch (e) { lijst.replaceChildren(melding('fout', e.message)); return; }
    const vanKlas = q => { const l = S.data.leerlingen.find(x => x.id === q.leerlingId); return !S.klas || (l?.klas || q.klas || '') === S.klas; };
    alle = alle.filter(vanKlas);
    const groep = st => alle.filter(q => q.status === st);
    const naam = q => { const l = S.data.leerlingen.find(x => x.id === q.leerlingId); return l ? `${l.voornaam} ${l.naam}${l.klas ? ' (' + l.klas + ')' : ''}` : q.auteur; };
    const kaart = q => {
      const vak = el('div'), opm = el('input', { class: 'tekst', value: q.opmerking || '', placeholder: 'Opmerking of tip voor de maker (niet verplicht)' }), m = el('span', { class: 'stil' });
      const zet = async (wat) => { try { await api('lk-quiz', { quizId: q.id, opmerking: opm.value, ...wat }); laadQ(); } catch (e) { m.textContent = e.message; } };
      const toon = (w) => {
        if (w === 'bekijk') vak.replaceChildren(el('div', { class: 'qz-overzicht' }, q.vragen.map((v, i) => el('div', {}, el('b', {}, `${i + 1}. `), vraagWeergave(v)))));
        else if (w === 'bewerk') {
          const qb = quizBewerker(q, { beeld: lkBeeld });
          vak.replaceChildren(qb.el, el('div', { class: 'knoppenrij' }, el('button', { class: 'knop', onclick: async () => { const r = qb.lees(); if (r.fout) return; await zet({ titel: r.quiz.titel, uitleg: r.quiz.uitleg, vragen: r.quiz.vragen }); } }, '💾 Aanpassingen bewaren'),
            el('button', { class: 'klein-knop', onclick: () => vak.replaceChildren() }, 'Annuleren')));
        } else if (w === 'speel') { const d = el('div', { class: 'qz-speel' }); vak.replaceChildren(d); quizSpelen(d, q, { klaar: r => d.replaceChildren(melding('goed', `Voorbeeld klaar: ${r.juist}/${r.aantal} juist, ${r.score} punten.`)) }); }
        else if (w === 'scores') {
          vak.replaceChildren(el('p', { class: 'laden' }, 'Scores laden…'));
          api('quiz-scores', { quizId: q.id }).then(d => vak.replaceChildren(d.scores.length ? el('table', { class: 'lijst' }, el('tr', {}, ['', 'Leerling', 'Beste score', 'Juist', 'Keer gespeeld'].map(h => el('th', {}, h))),
            d.scores.map((x, i) => el('tr', {}, el('td', {}, i + 1), el('td', {}, `${x.naam} ${x.klas ? '(' + x.klas + ')' : ''}`), el('td', {}, x.score), el('td', {}, `${x.juist}/${x.aantal}`), el('td', {}, x.keer)))) : el('p', { class: 'stil' }, 'Nog niemand speelde deze quiz zelfstandig.')));
        }
      };
      const st = { wacht: '⏳ wacht op jou', ok: '✅ goedgekeurd', nee: '✖ afgekeurd', concept: '✏️ in de maak' }[q.status] || q.status;
      return el('div', { class: 'blok qz-lk' },
        el('div', { class: 'spelkop' }, el('h3', { style: 'margin:0;flex:1' }, `🎤 ${q.titel}`), el('span', { class: 'rd-status ' + q.status }, st)),
        el('p', { class: 'stil' }, `${naam(q)} · ${q.vragen.length} vragen · ${[...new Set(q.vragen.map(v => VSOORTEN[v.soort]?.ico))].join(' ')} · laatst aangepast ${fmtDatum(q.gewijzigd || q.datum)}`), q.uitleg ? el('p', {}, q.uitleg) : null,
        el('div', { class: 'rij-acties' }, el('button', { class: 'knop tweede klein', onclick: () => toon('bekijk') }, '👀 Vragen bekijken'), el('button', { class: 'knop tweede klein', onclick: () => toon('speel') }, '▶ Uitproberen'),
          el('button', { class: 'knop tweede klein', onclick: () => toon('bewerk') }, '✏️ Aanpassen'), el('button', { class: 'knop tweede klein', onclick: () => toon('scores') }, '🏆 Scores'),
          el('button', { class: 'knop klein', onclick: () => startLive(q.id) }, '📺 Live spelen in de klas')),
        opm, el('div', { class: 'rij-acties' },
          q.status !== 'ok' ? el('button', { class: 'knop klein', onclick: () => zet({ status: 'ok' }) }, '✅ Goedkeuren') : el('button', { class: 'knop tweede klein', onclick: () => zet({}) }, '💾 Opmerking bewaren'),
          q.status !== 'nee' ? el('button', { class: 'knop tweede klein', onclick: () => zet({ status: 'nee' }) }, '✖ Afkeuren (met opmerking)') : null,
          el('button', { class: 'klein-knop', onclick: async () => { if (!confirm(`De quiz "${q.titel}" definitief verwijderen? Ook de scores gaan weg.`)) return; await zet({ wis: true }); } }, '🗑 Verwijderen'), m),
        vak);
    };
    lijst.replaceChildren(
      el('h3', {}, `⏳ Te bekijken (${groep('wacht').length})`), groep('wacht').length ? null : el('p', { class: 'stil' }, 'Er wachten geen quizzen.'), ...groep('wacht').map(kaart),
      el('details', { open: true }, el('summary', {}, `✅ Goedgekeurd (${groep('ok').length})`), ...groep('ok').map(kaart)),
      el('details', {}, el('summary', {}, `✏️ In de maak (${groep('concept').length})`), ...groep('concept').map(kaart)),
      groep('nee').length ? el('details', {}, el('summary', {}, `✖ Afgekeurd (${groep('nee').length})`), ...groep('nee').map(kaart)) : null);
  };
  laadQ();
  return wrap;
}

/* ================= Feedback op de reflecties in het paspoort (per periode) =================
   Bewaart via dezelfde 'lk-feedback'-actie als voorheen, als gewone tekst bij de reflectie.
   Sterktes en groeipunten krijgen een kopje in die tekst; oude feedback zonder kopje blijft "andere opmerking". */
const FB_ZINNEN = {
  sterk: ['Je zet door wanneer iets moeilijk wordt.', 'Je kiest bewust voor uitdaging.', 'Je kijkt eerlijk naar je eigen leren.', 'Je zoekt zelf een slimme aanpak.', 'Je werkt zelfstandig en geconcentreerd.', 'Je durft fouten te maken en leert eruit.', 'Je bent nieuwsgierig en stelt goede vragen.', 'Je helpt en inspireert je klasgenoten.', 'Je legt goed uit hoe je iets aanpakte.', 'Je haalde mooie medailles, knap gedaan {naam}!'],
  groei: ['Durf een moeilijker niveau of de meesterproef te kiezen.', 'Plan eerst je aanpak voor je begint.', 'Vraag hulp of een hint wanneer je echt vastzit.', 'Zet door, ook als het niet meteen lukt.', 'Kijk je werk na voor je het indient.', 'Schrijf in je reflectie concreter wat je deed.', 'Kies ook eens een uitdaging buiten je favoriete vak.', 'Maak je volgend doel klein en concreet.', 'Neem je tijd: snel is niet altijd slim.', 'Vertel wat je leerde ook eens aan een klasgenoot.'],
};
const FB_KOP = { sterk: '💪 Sterktes:', groei: '🌱 Groeipunten:' };
function fbSplits(tekst) {
  const t = String(tekst || ''), re = /^(💪 Sterktes:|🌱 Groeipunten:)[ \t]*/mg, d = []; let m;
  while ((m = re.exec(t))) d.push({ k: m[1] === FB_KOP.sterk ? 'sterk' : 'groei', van: m.index, na: re.lastIndex });
  const uit = { sterk: '', groei: '', extra: (d.length ? t.slice(0, d[0].van) : t).trim() };
  d.forEach((x, i) => { const s = t.slice(x.na, i + 1 < d.length ? d[i + 1].van : t.length).trim(); if (s) uit[x.k] = uit[x.k] ? uit[x.k] + '\n' + s : s; });
  return uit;
}
const fbSamen = ({ sterk = '', groei = '', extra = '' }) => [extra.trim(), sterk.trim() && FB_KOP.sterk + '\n' + sterk.trim(), groei.trim() && FB_KOP.groei + '\n' + groei.trim()].filter(Boolean).join('\n\n');
const fbNaam = (zin, l) => metNaam(zin, l);
const fbVoeg = (veld, zin) => { veld = String(veld || ''); const z = zin.trim(); if (!z || veld.split('\n').some(r => r.replace(/^•\s*/, '').trim() === z.replace(/^•\s*/, '').trim())) return veld; return (veld.trim() ? veld.replace(/\s+$/, '') + '\n' : '') + (/^[•\-*]/.test(z) ? z : '• ' + z); };
function fbBank() { let b = {}; try { b = JSON.parse(localStorage.getItem('kk_fbbank_v1') || '{}'); } catch { } return { sterk: Array.isArray(b.sterk) ? b.sterk : [], groei: Array.isArray(b.groei) ? b.groei : [] }; }
function fbBankBewaar(b) { try { localStorage.setItem('kk_fbbank_v1', JSON.stringify(b)); } catch { } }
const fbZinnen = k => [...fbBank()[k], ...FB_ZINNEN[k]];
let fbWaarschuwing = false;

function reflectieTab() {
  const modus = S.rfModus || 'kort';
  const knop = (k, t) => el('button', { class: modus === k ? 'aan' : '', onclick: () => { S.rfModus = k; teken(); } }, t);
  return el('div', {}, el('div', { class: 'tabs klein', style: 'margin-bottom:1rem' }, knop('kort', '🎮 Korte reflecties na een spel'), knop('pp', '🛂 Reflecties in het paspoort · feedback geven')),
    modus === 'pp' ? ppFeedbackTab() : srefTab());
}

function ppFeedbackTab() {
  const f = S.fb = S.fb || { sj: schooljaarVan(), per: periodeVan(), sel: new Set(), concept: {}, bulk: { sterk: '', groei: '' }, alleenZonder: false };
  if (!fbWaarschuwing) { fbWaarschuwing = true; addEventListener('beforeunload', e => { if (Object.keys(S.fb?.concept || {}).length) { e.preventDefault(); e.returnValue = ''; } }); }
  const ll = S.data.leerlingen.filter(l => !S.klas || (l.klas || '') === S.klas).sort((a, b) => (a.klas || '').localeCompare(b.klas || '', 'nl', { numeric: true }) || a.naam.localeCompare(b.naam, 'nl') || a.voornaam.localeCompare(b.voornaam, 'nl'));
  const reflVan = l => ((S.paspoorten?.[l.id]?.reflecties) || []).filter(r => r.schooljaar === f.sj && Number(r.periode) === Number(f.per)).sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  const sleutel = (l, r) => l.id + '|' + r.id;
  const huidig = (l, r) => f.concept[sleutel(l, r)] || fbSplits(r.feedback?.tekst);
  const gewijzigd = (l, r) => !!f.concept[sleutel(l, r)] && fbSamen(f.concept[sleutel(l, r)]) !== (r.feedback?.tekst || '').trim();
  const rijen = ll.map(l => { const rs = reflVan(l); return { l, r: rs[0], meer: rs.length - 1 }; });
  const ingevuld = rijen.filter(x => x.r);
  const jaren = [...new Set([schooljaarVan(), ...Object.values(S.paspoorten || {}).flatMap(p => (p?.reflecties || []).map(r => r.schooljaar))].filter(Boolean))].sort().reverse();
  const msg = el('div', { class: 'stil', role: 'status' });

  async function bewaarEen(l, r, stil) {
    const k = sleutel(l, r), c = f.concept[k]; if (!c) return true;
    const tekst = fbSamen(c);
    if (tekst.length > 2000) { msg.textContent = `De feedback voor ${roepnaam(l)} is te lang (${tekst.length} tekens, maximum 2000).`; return false; }
    await api('lk-feedback', { id: l.id, reflectieId: r.id, tekst });
    const echt = (S.paspoorten[l.id].reflecties || []).find(x => x.id === r.id);
    if (echt) echt.feedback = tekst ? { tekst, datum: new Date().toISOString() } : undefined;
    delete f.concept[k];
    if (!stil) msg.textContent = `Bewaard ✓ ${roepnaam(l)} ziet dit in het paspoort.`;
    return true;
  }
  async function bewaarAlles(lijst) {
    let ok = 0, fout = [];
    for (const { l, r } of lijst) { try { if (await bewaarEen(l, r, true)) ok++; else fout.push(roepnaam(l)); } catch (e) { fout.push(`${roepnaam(l)} (${e.message})`); } }
    teken(); S.fb.melding = `Bewaard bij ${ok} leerling${ok === 1 ? '' : 'en'} ✓` + (fout.length ? ` · Niet gelukt: ${fout.join(', ')}. Probeer opnieuw.` : ''); 
    toonMelding();
  }
  const toonMelding = () => { const m = document.getElementById('fb-melding'); if (m && S.fb.melding) { m.textContent = S.fb.melding; S.fb.melding = ''; } };

  /* ---- filters ---- */
  const wrap = el('div');
  wrap.append(el('div', { class: 'blok rf-filters' },
    el('div', { class: 'rij-acties' },
      el('b', {}, 'Reflectie van'),
      el('select', { class: 'veld', onchange: e => { f.per = Number(e.target.value); f.sel.clear(); teken(); } }, PERIODES.map((p, i) => el('option', { value: i, selected: Number(f.per) === i }, p))),
      el('select', { class: 'veld', onchange: e => { f.sj = e.target.value; f.sel.clear(); teken(); } }, jaren.map(j => el('option', { value: j, selected: f.sj === j }, 'schooljaar ' + j))),
      el('input', { class: 'veld', type: 'search', placeholder: '🔎 Zoek een leerling…', value: f.zoek || '', style: 'max-width:13rem', oninput: e => { f.zoek = e.target.value; clearTimeout(f._zt); f._zt = setTimeout(() => { teken(); const z = document.querySelector('.rf-filters input[type=search]'); if (z) { z.focus(); z.setSelectionRange(z.value.length, z.value.length); } }, 250); } }),
      el('label', { class: 'vink' }, el('input', { type: 'checkbox', checked: f.alleenZonder, onchange: e => { f.alleenZonder = e.target.checked; teken(); } }), ' alleen wie nog geen feedback kreeg'),
      el('button', { class: 'knop tweede klein', onclick: async e => { e.target.disabled = true; e.target.textContent = 'Laden…'; try { S.paspoorten = (await api('lk-paspoorten')).paspoorten || {}; } catch (err) { alert(err.message); } teken(); } }, '↻ Nieuwe reflecties ophalen')),
    el('p', { class: 'stil', style: 'margin:.4rem 0 0' }, `${ingevuld.length} van de ${ll.length} leerlingen${S.klas ? ' van ' + S.klas : ''} vulden deze reflectie in · ${ingevuld.filter(x => x.r.feedback).length} kregen al feedback. Je feedback verschijnt meteen in hun paspoort, op het afgedrukte paspoort én bij "Opmerking van de leerkracht" op de Terugblik (korte reflecties na een spel → Periodiek overzicht afdrukken).`)));

  /* ---- meerdere leerlingen tegelijk ---- */
  const selecteerbaar = ingevuld;
  const nSel = selecteerbaar.filter(x => f.sel.has(x.l.id)).length;
  const bulkVeld = k => { const t = el('textarea', { class: 'tekst', rows: 3, placeholder: k === 'sterk' ? 'Typ een sterkte of klik hieronder op een zin…' : 'Typ een groeipunt of klik hieronder op een zin…', oninput: e => { f.bulk[k] = e.target.value; } }); t.value = f.bulk[k]; return t; };
  const bt = { sterk: bulkVeld('sterk'), groei: bulkVeld('groei') };
  const chips = k => el('div', { class: 'fb-chips' }, fbZinnen(k).map(z => { const eigen = fbBank()[k].includes(z); return el('span', { class: 'fb-chip' + (eigen ? ' eigen' : '') },
    el('button', { type: 'button', onclick: () => { f.bulk[k] = fbVoeg(bt[k].value, z); bt[k].value = f.bulk[k]; } }, z),
    eigen ? el('button', { type: 'button', class: 'fb-x', title: 'Deze eigen zin weghalen', onclick: () => { const b = fbBank(); b[k] = b[k].filter(x => x !== z); fbBankBewaar(b); teken(); } }, '×') : null); }),
    el('button', { type: 'button', class: 'fb-chip nieuw', onclick: () => { const z = prompt(k === 'sterk' ? 'Nieuwe zin voor sterktes ({naam} = voornaam van de leerling):' : 'Nieuwe zin voor groeipunten ({naam} = voornaam van de leerling):'); if (z && z.trim()) { const b = fbBank(); if (!b[k].includes(z.trim())) b[k].unshift(z.trim()); fbBankBewaar(b); teken(); } } }, '＋ eigen zin'));
  wrap.append(el('div', { class: 'blok fb-bulk' },
    el('h3', { style: 'margin-top:0' }, '👥 Voor meerdere leerlingen tegelijk'),
    el('p', { class: 'stil' }, 'Vink hieronder de leerlingen aan, kies of typ een sterkte en/of groeipunt en klik op "Toevoegen". De zin komt erbij; wat er al stond, blijft staan. {naam} wordt overal (ook als je het zelf typt) de voornaam van de leerling, in het paspoort en op de afdrukken. Daarna kun je per leerling nog iets persoonlijks aanvullen.'),
    el('div', { class: 'rij-acties' }, el('b', {}, 'Selecteer:'),
      el('button', { class: 'knop tweede klein', onclick: () => { selecteerbaar.forEach(x => f.sel.add(x.l.id)); teken(); } }, 'alle ingevulde'),
      el('button', { class: 'knop tweede klein', onclick: () => { f.sel.clear(); selecteerbaar.filter(x => !x.r.feedback).forEach(x => f.sel.add(x.l.id)); teken(); } }, 'wie nog geen feedback heeft'),
      el('button', { class: 'knop tweede klein', onclick: () => { f.sel.clear(); teken(); } }, 'niemand'),
      el('span', { class: 'stil' }, `${nSel} geselecteerd`)),
    el('div', { class: 'fb-twee' },
      el('div', {}, el('label', { class: 'fb-lbl' }, FB_KOP.sterk), bt.sterk, chips('sterk')),
      el('div', {}, el('label', { class: 'fb-lbl' }, FB_KOP.groei), bt.groei, chips('groei'))),
    el('div', { class: 'rij-acties' }, el('button', { class: 'knop', disabled: !nSel, onclick: async e => {
      const s = f.bulk.sterk.trim(), g = f.bulk.groei.trim();
      if (!s && !g) { alert('Typ of kies eerst een sterkte of groeipunt.'); return; }
      const doel = selecteerbaar.filter(x => f.sel.has(x.l.id));
      doel.forEach(({ l, r }) => { const c = { ...huidig(l, r) };
        s.split('\n').filter(x => x.trim()).forEach(z => { c.sterk = fbVoeg(c.sterk, fbNaam(z, l)); });
        g.split('\n').filter(x => x.trim()).forEach(z => { c.groei = fbVoeg(c.groei, fbNaam(z, l)); });
        f.concept[sleutel(l, r)] = c; });
      e.target.disabled = true; e.target.textContent = 'Bewaren…';
      f.bulk = { sterk: '', groei: '' };
      await bewaarAlles(doel);
    } }, `➕ Toevoegen bij ${nSel} leerling${nSel === 1 ? '' : 'en'} en bewaren`), el('span', { id: 'fb-melding', class: 'stil' }))));

  /* ---- per leerling ---- */
  const ANTW = ['te makkelijk', 'makkelijk', 'precies goed', 'pittig', 'te moeilijk'];
  const zoek = (f.zoek || '').trim().toLowerCase();
  const zicht = rijen.filter(x => (!f.alleenZonder || !x.r || !x.r.feedback) && (!zoek || `${x.l.voornaam} ${x.l.naam} ${x.l.klas || ''}`.toLowerCase().includes(zoek)));
  const kaarten = zicht.map(({ l, r, meer }) => {
    if (!r) {
      const andere = ((S.paspoorten?.[l.id]?.reflecties) || []).slice().sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
      return el('div', { class: 'fb-kaart leeg' }, el('div', { class: 'fb-kop' }, el('span', { class: 'fb-naam' }, el('b', {}, l.naam), ' ', l.voornaam, l.klas ? el('span', { class: 'stil' }, ' · ' + l.klas) : ''), el('span', { class: 'fb-status grijs' }, `geen reflectie voor ${PERIODES[f.per]?.split(' (')[0] || 'deze periode'}`)),
        andere.length ? el('div', { class: 'fb-andere' }, `${roepnaam(l)} bewaarde wel een reflectie bij een andere periode: `, andere.slice(0, 4).map(x => el('button', { class: 'knop tweede klein', onclick: () => { f.per = Number(x.periode); f.sj = x.schooljaar; f.zoek = ''; f.sel.clear(); teken(); } }, `${PERIODES[x.periode]?.split(' (')[0] || '?'} · ${x.schooljaar}${x.datum ? ' (ingevuld ' + new Date(x.datum).toLocaleDateString('nl-BE') + ')' : ''} → toon`)))
          : el('div', { class: 'fb-andere' }, `${roepnaam(l)} heeft nog geen reflectie in het paspoort bewaard. Feedback geven kan zodra die reflectie bewaard is (klik dan op "↻ Nieuwe reflecties ophalen").`));
    }
    const k = sleutel(l, r), c = huidig(l, r);
    const status = () => gewijzigd(l, r) ? ['geel', '✏️ nog niet bewaard'] : r.feedback ? ['groen', '✅ feedback gegeven'] : ['oranje', '⏳ nog geen feedback'];
    const [sk, st] = status(); const stEl = el('span', { class: 'fb-status ' + sk }, st);
    const kaartMsg = el('span', { class: 'stil' });
    const zet = (veld, w) => { f.concept[k] = { ...huidig(l, r), [veld]: w }; const [a, b] = status(); stEl.className = 'fb-status ' + a; stEl.textContent = b; teller(); };
    const veld = (naam, lbl, ph, rows) => { const t = el('textarea', { class: 'tekst', rows, placeholder: ph, oninput: e => zet(naam, e.target.value) }); t.value = c[naam]; 
      const kies = naam === 'extra' ? null : el('select', { class: 'veld fb-kies', onchange: e => { if (!e.target.value) return; t.value = fbVoeg(t.value, fbNaam(e.target.value, l)); zet(naam, t.value); e.target.value = ''; } }, el('option', { value: '' }, '＋ zin kiezen…'), fbZinnen(naam).map(z => el('option', { value: z }, fbNaam(z, l))));
      return el('div', {}, el('div', { class: 'fb-lblrij' }, el('label', { class: 'fb-lbl' }, lbl), kies), t); };
    return el('div', { class: 'fb-kaart' + (f.sel.has(l.id) ? ' gekozen' : '') },
      el('div', { class: 'fb-kop' },
        el('label', { class: 'vink' }, el('input', { type: 'checkbox', checked: f.sel.has(l.id), onchange: e => { e.target.checked ? f.sel.add(l.id) : f.sel.delete(l.id); teken(); } })),
        el('span', { class: 'fb-naam' }, el('b', {}, l.naam), ' ', l.voornaam, l.klas ? el('span', { class: 'stil' }, ' · ' + l.klas) : ''),
        el('span', { class: 'stil' }, `${r.motivatie ? 'motivatie ' + GEVOEL[r.motivatie - 1] : ''}${r.uitdaging ? ' · uitdaging: ' + ANTW[r.uitdaging - 1] : ''}${meer > 0 ? ` · nog ${meer} andere reflectie${meer > 1 ? 's' : ''} in deze periode` : ''}`), stEl),
      el('div', { class: 'fb-twee' },
        el('div', { class: 'fb-refl' }, REFLECTIEVRAGEN.filter(([q]) => r[q]).map(([q, t]) => el('p', {}, el('b', {}, t + ' '), r[q])), REFLECTIEVRAGEN.some(([q]) => r[q]) ? null : el('p', { class: 'stil' }, '(geen tekst ingevuld)')),
        el('div', { class: 'fb-velden' },
          veld('sterk', FB_KOP.sterk, 'Wat doet deze kangoeroe goed?', 2),
          veld('groei', FB_KOP.groei, 'Waar kan deze kangoeroe nog in groeien?', 2),
          veld('extra', '💬 Andere opmerking (mag leeg blijven)', '', 1),
          el('div', { class: 'knoppenrij' }, el('button', { class: 'knop klein', onclick: async () => {
            if (!f.concept[k]) { kaartMsg.textContent = 'Er is niets gewijzigd.'; return; }
            if (!fbSamen(f.concept[k]) && r.feedback && !confirm(`Alle feedback voor ${roepnaam(l)} wissen?`)) return;
            try { if (await bewaarEen(l, r)) { kaartMsg.textContent = 'Bewaard ✓'; const [a, b] = status(); stEl.className = 'fb-status ' + a; stEl.textContent = b; teller(); } } catch (e) { kaartMsg.textContent = e.message; }
          } }, '💾 Bewaar'), kaartMsg))));
  });
  const alleKnop = el('button', { class: 'knop', onclick: () => bewaarAlles(rijen.filter(x => x.r && f.concept[sleutel(x.l, x.r)])) });
  const balk = el('div', { class: 'fb-balk' }, alleKnop, el('span', { class: 'stil' }, 'Je wijzigingen zijn pas zichtbaar voor de leerlingen als ze bewaard zijn.'));
  function teller() { const n = rijen.filter(x => x.r && gewijzigd(x.l, x.r)).length; alleKnop.textContent = `💾 Bewaar alle wijzigingen (${n})`; balk.style.display = n ? '' : 'none'; }
  teller();
  wrap.append(el('h2', {}, 'Per leerling'), msg, kaarten.length ? el('div', { class: 'fb-lijst' }, kaarten) : el('p', { class: 'stil' }, f.alleenZonder ? 'Iedereen die de reflectie invulde, kreeg al feedback. 🎉' : 'Geen leerlingen in deze klas.'), balk);
  setTimeout(toonMelding, 0);
  return wrap;
}
