'use strict';
/* ======================= Tabblad 🎤 Quiz voor de leerling: zelf een quiz maken, spelen, live meedoen ======================= */
const QZ = { mijn: [], anderen: [], geladen: false };
const qzBeeld = { upload: async data => (await api('quiz-beeld', { ...sleutel(), data })).id, url: id => `/api?actie=beeld&id=${encodeURIComponent(id)}` };
const qzKlad = id => `kk_quizklad_${S.wie.id}_${id || 'nieuw'}`;
const qzStatus = { concept: ['✏️ in de maak', 'concept'], wacht: ['⏳ wacht op je leerkracht', 'wacht'], ok: ['✅ goedgekeurd', 'ok'], nee: ['✖ niet goedgekeurd', 'nee'] };

async function laadQuizzen() {
  try { const d = await api('quizzen', sleutel()); QZ.mijn = d.mijn || []; QZ.anderen = d.anderen || []; QZ.geladen = true; QZ.fout = null; }
  catch (e) { QZ.fout = e.message; }
}
async function startLiveLeerling(quizId) {
  const venster = window.open('', '_blank');
  try {
    const d = await api('live-start', { ...sleutel(), quizId });
    opslag.set('kk_live_' + d.code, d.token);
    try { localStorage.setItem('kk_live_' + d.code, d.token); } catch { }
    if (venster) venster.location = `/quiz.html#host=${d.code}`; else location.href = `/quiz.html#host=${d.code}`;
  } catch (e) { venster?.close(); alert(e.message); }
}
function quizTabInhoud() {
  const wrap = el('div', { class: 'qz-tab' });
  const teken = () => {
    if (!QZ.geladen && !QZ.fout) { wrap.replaceChildren(el('p', { class: 'laden' }, 'Quizzen laden…')); return; }
    if (QZ.fout) { wrap.replaceChildren(el('div', { class: 'melding fout' }, 'De quizzen konden niet geladen worden: ' + QZ.fout)); return; }
    const kaartAnder = q => el('div', { class: 'qz-kaart' },
      el('div', { class: 'qz-k-titel' }, '🎤 ', q.titel), el('div', { class: 'stil' }, `door ${q.auteur}${q.klas ? ' (' + q.klas + ')' : ''} · ${q.vragen.length} vragen`), q.uitleg ? el('p', {}, q.uitleg) : null,
      el('div', { class: 'rij-acties' }, el('button', { class: 'knop klein', onclick: () => speelQuiz(q) }, '▶ Spelen'),
        el('button', { class: 'knop tweede klein', onclick: () => toonScores(q) }, '🏆 Scores'),
        el('button', { class: 'knop tweede klein', onclick: () => startLiveLeerling(q.id) }, '📺 Live in de klas')));
    const kaartMijn = q => {
      const [st, cls] = qzStatus[q.status] || [q.status, ''];
      return el('div', { class: 'qz-kaart mijn' },
        el('div', { class: 'qz-k-titel' }, '🎤 ', q.titel), el('div', {}, el('span', { class: 'rd-status ' + cls }, st), el('span', { class: 'stil' }, ` · ${q.vragen.length} vragen`)),
        q.opmerking ? el('p', { class: 'rd-opm' }, '💬 Je leerkracht: ' + q.opmerking) : null,
        q.status === 'concept' && q.vorigeStatus === 'ok' ? el('p', { class: 'stil' }, 'Je paste je goedgekeurde quiz aan. Dien hem opnieuw in, dan kijkt je leerkracht hem opnieuw na.') : null,
        el('div', { class: 'rij-acties' },
          el('button', { class: 'knop tweede klein', onclick: () => bewerkQuiz(q) }, '✏️ Aanpassen'),
          el('button', { class: 'knop tweede klein', onclick: () => speelQuiz(q, true) }, '▶ Zelf uittesten'),
          q.status === 'concept' || q.status === 'nee' ? el('button', { class: 'knop klein', onclick: async () => {
            if (!confirm('Je quiz indienen? Je leerkracht bekijkt hem. Daarna kunnen anderen hem spelen.')) return;
            try { await api('quiz-indienen', { ...sleutel(), quizId: q.id }); await laadQuizzen(); teken(); } catch (e) { alert(e.message); }
          } }, '📨 Indienen') : null,
          q.status === 'ok' ? el('button', { class: 'knop klein', onclick: () => startLiveLeerling(q.id) }, '📺 Live in de klas') : null,
          q.status === 'ok' ? el('button', { class: 'knop tweede klein', onclick: () => toonScores(q) }, '🏆 Scores') : null,
          el('button', { class: 'klein-knop', onclick: async () => {
            if (!confirm(`Je quiz "${q.titel}" definitief verwijderen?`)) return;
            try { await api('quiz-weg', { ...sleutel(), quizId: q.id }); opslag.weg(qzKlad(q.id)); await laadQuizzen(); teken(); } catch (e) { alert(e.message); }
          } }, '🗑')));
    };
    const nieuwKlad = opslag.get(qzKlad(null), null);
    wrap.replaceChildren(
      el('div', { class: 'qz-live-kaart' }, el('div', {}, el('b', {}, '📺 Live meedoen met een quiz'), el('div', { class: 'stil' }, 'Staat er een quiz op het bord? Tik de spelcode in.')),
        el('a', { class: 'knop', href: '/quiz.html', target: '_blank', rel: 'noopener' }, 'Meedoen met een code')),
      el('h2', {}, 'Quizzen van klasgenoten'),
      QZ.anderen.length ? el('div', { class: 'qz-raster' }, QZ.anderen.map(kaartAnder)) : el('p', { class: 'stil' }, 'Er zijn nog geen goedgekeurde quizzen van klasgenoten. Maak zelf de eerste!'),
      el('div', { class: 'spelkop', style: 'margin-top:1.5rem' }, el('h2', { style: 'margin:0;flex:1' }, 'Mijn quizzen'),
        el('button', { class: 'knop', onclick: () => bewerkQuiz(null) }, '+ Nieuwe quiz maken')),
      nieuwKlad?.vragen?.length || nieuwKlad?.titel ? el('div', { class: 'melding info' }, `Je was een nieuwe quiz aan het maken${nieuwKlad.titel ? ` ("${nieuwKlad.titel}")` : ''} die nog niet bewaard is. `, el('button', { class: 'klein-knop', onclick: () => bewerkQuiz(null) }, 'Verder werken')) : null,
      QZ.mijn.length ? el('div', { class: 'qz-raster' }, QZ.mijn.map(kaartMijn)) : el('p', { class: 'stil' }, 'Je hebt nog geen quiz gemaakt.'));
  };
  teken();
  laadQuizzen().then(() => { if (S.vak === 'quiz' && document.body.contains(wrap)) teken(); });
  return wrap;
}

function bewerkQuiz(q) {
  stopSpel(); kop();
  const klad = opslag.get(qzKlad(q?.id), null);
  const start = q ? { ...q } : { titel: '', uitleg: '', vragen: [] };
  let gewijzigd = false, kladTimer = null;
  const keuzeKlad = klad && (q ? klad.datum > (q.gewijzigd || '') : true) && JSON.stringify([klad.titel, klad.uitleg, klad.vragen]) !== JSON.stringify([start.titel, start.uitleg, start.vragen]);
  const bouw = bron => {
    const qb = quizBewerker(bron, { beeld: qzBeeld, wijziging: () => {
      gewijzigd = true; clearTimeout(kladTimer);
      kladTimer = setTimeout(() => opslag.set(qzKlad(q?.id), { ...qb.klad(), datum: new Date().toISOString() }), 500);
    } });
    const msg = el('div');
    const bewaar = async indienen => {
      const r = qb.lees(); if (r.fout) { msg.replaceChildren(el('div', { class: 'melding fout' }, r.fout)); return; }
      if (!r.quiz.vragen.length) { msg.replaceChildren(el('div', { class: 'melding fout' }, 'Voeg minstens één vraag toe.')); return; }
      msg.replaceChildren(el('div', { class: 'melding info' }, 'Even bewaren…'));
      try {
        const d = await api('quiz-bewaar', { ...sleutel(), quiz: { id: q?.id, ...r.quiz } });
        opslag.weg(qzKlad(q?.id)); gewijzigd = false;
        if (indienen) await api('quiz-indienen', { ...sleutel(), quizId: d.quiz.id });
        await laadQuizzen();
        q = d.quiz;
        msg.replaceChildren(el('div', { class: 'melding goed' }, indienen ? 'Bewaard en ingediend! Je leerkracht bekijkt je quiz.' : d.quiz.vorigeStatus === 'ok' && d.quiz.status === 'concept' ? 'Bewaard. Let op: je quiz was al goedgekeurd. Dien hem opnieuw in, dan kijkt je leerkracht de aanpassingen na.' : 'Bewaard. Je kunt later verder werken.'));
      } catch (e) { msg.replaceChildren(el('div', { class: 'melding fout' }, (e.message === 'geen-api' ? 'Geen verbinding met de server.' : e.message) + ' Je werk is niet kwijt: het staat nog hier en als klad op deze computer.')); }
    };
    const terug = () => {
      if (gewijzigd && !confirm('Je hebt aanpassingen die nog niet bewaard zijn. Toch teruggaan? (Ze blijven als klad op deze computer staan.)')) return;
      S.vak = 'quiz'; toonHome();
    };
    toon(el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: terug }, '← Quizzen'), el('h1', {}, q ? '✏️ Quiz aanpassen' : '🎤 Nieuwe quiz')),
      el('details', { class: 'uitleg qz-tips', open: !q }, el('summary', {}, '💡 Tips voor een sterke quiz'),
        el('ul', {}, ['Kies een onderwerp waar je echt veel van weet, of zoek het eerst goed op.', 'Wissel af: meerkeuze, waar of niet waar, een getal, een volgorde …',
          'Foute antwoorden moeten geloofwaardig zijn. Schrijf erbij waarom iemand ze zou kiezen: dan leren je klasgenoten ook iets van hun fout.',
          'Begin makkelijk en eindig moeilijk.', 'Geef genoeg tijd om de vraag te lezen. Lange vragen krijgen meer seconden.', 'Geen namen van klasgenoten en niets wat iemand kan kwetsen.'].map(t => el('li', {}, t)))),
      qb.el, msg,
      el('div', { class: 'knoppenrij qz-bewaarbalk' }, el('button', { class: 'knop', onclick: () => bewaar(false) }, '💾 Bewaren'),
        el('button', { class: 'knop tweede', onclick: () => { const r = qb.lees(); if (r.fout || !r.quiz.vragen.length) { msg.replaceChildren(el('div', { class: 'melding fout' }, r.fout || 'Voeg minstens één vraag toe.')); return; } speelQuiz({ ...r.quiz, id: q?.id }, true, () => bewerkQuiz(q), r.quiz); } }, '▶ Uittesten'),
        el('button', { class: 'knop tweede', onclick: () => bewaar(true) }, '📨 Bewaren en indienen')));
    scrollTo(0, 0);
  };
  if (keuzeKlad) {
    toon(el('div', { class: 'welkom' }, el('h1', {}, '📝 Niet-bewaard werk gevonden'),
      el('p', {}, `Op deze computer staat een klad van ${new Date(klad.datum).toLocaleString('nl-BE')}${klad.titel ? ` ("${klad.titel}")` : ''} met ${klad.vragen?.length || 0} vragen.`),
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop', onclick: () => bouw(klad) }, 'Verder met het klad'),
        el('button', { class: 'knop tweede', onclick: () => { if (q || confirm('Het klad weggooien?')) { if (!q) opslag.weg(qzKlad(null)); bouw(start); } } }, q ? 'De bewaarde versie openen' : 'Opnieuw beginnen'))));
    return;
  }
  bouw(start);
}

function speelQuiz(q, test = false, terugNaar = null, bewerkt = null) {
  stopSpel(); kop();
  const doos = el('div', { class: 'qz-speel' });
  const terug = () => { if (terugNaar) { if (bewerkt) opslag.set(qzKlad(q.id), { ...bewerkt, datum: new Date().toISOString() }); terugNaar(); } else { S.vak = 'quiz'; toonHome(); } };
  let spel = null;
  toon(el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: () => { spel?.stop(); terug(); } }, '← Terug'), el('h1', {}, `🎤 ${q.titel}`)),
    test ? el('div', { class: 'melding info' }, 'Je test je eigen quiz. Je score telt niet mee.') : null, doos);
  const einde = async r => {
    const pct = Math.round(100 * r.juist / r.aantal);
    const scoresVak = el('div');
    doos.replaceChildren(el('div', { class: 'qz-einde' }, el('div', { class: 'qz-groot' }, pct >= 80 ? '🏆' : pct >= 50 ? '👏' : '💪'),
      el('h2', {}, `${r.score} punten`), el('p', {}, `${r.juist} van de ${r.aantal} vragen juist.`), scoresVak,
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop', onclick: () => speelQuiz(q, test, terugNaar, bewerkt) }, '↻ Nog eens'), el('button', { class: 'knop tweede', onclick: terug }, test && terugNaar ? '← Terug naar je quiz' : '← Quizzen'))));
    if (test || !q.id) return;
    try {
      const d = await api('quiz-score', { ...sleutel(), quizId: q.id, score: r.score, juist: r.juist });
      const s = await api('quiz-scores', { ...sleutel(), quizId: q.id });
      scoresVak.replaceChildren(d.record ? el('div', { class: 'melding goed' }, '🎉 Nieuw persoonlijk record!') : el('p', { class: 'stil' }, `Jouw beste score: ${d.beste}`), scoreTabel(s.scores));
    } catch { }
  };
  spel = quizSpelen(doos, q, { klaar: einde });
}
function scoreTabel(scores) {
  if (!scores.length) return el('p', { class: 'stil' }, 'Nog niemand speelde deze quiz.');
  return el('table', { class: 'lijst qz-scores' }, el('tr', {}, ['', 'Naam', 'Beste score', 'Juist'].map(h => el('th', {}, h))),
    scores.slice(0, 10).map((x, i) => el('tr', { class: x.ikke ? 'ikke' : '' }, el('td', {}, ['🥇', '🥈', '🥉'][i] || i + 1), el('td', {}, x.naam + (x.klas ? ` (${x.klas})` : '')), el('td', {}, x.score), el('td', {}, `${x.juist}/${x.aantal}`))));
}
async function toonScores(q) {
  stopSpel(); kop();
  const vak = el('div', {}, el('p', { class: 'laden' }, 'Scores laden…'));
  toon(el('div', { class: 'spelkop' }, el('button', { class: 'knop tweede', onclick: () => { S.vak = 'quiz'; toonHome(); } }, '← Quizzen'), el('h1', {}, `🏆 ${q.titel}`)), vak);
  try { vak.replaceChildren(scoreTabel((await api('quiz-scores', { ...sleutel(), quizId: q.id })).scores)); } catch (e) { vak.replaceChildren(el('div', { class: 'melding fout' }, e.message)); }
}
