'use strict';
/* ======================= Live quiz (zoals Kahoot): bordscherm voor de quizleider en spelersscherm zonder account =======================
   Spelers: quiz.html (of quiz.html?c=123456) → code + schuilnaam. Quizleider: quiz.html#host=123456 (geopend vanuit de app). */
const el = U.el, $app = document.getElementById('app');
const toon = (...k) => $app.replaceChildren(...k.flat().filter(x => x != null && x !== false));
const wacht = ms => new Promise(r => setTimeout(r, ms));
async function api(actie, body) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(`/api?actie=${actie}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal, cache: 'no-store' });
    const d = await r.json().catch(() => { throw new Error('Geen verbinding met de server.'); });
    if (!r.ok) throw Object.assign(new Error(d.fout || 'Serverfout'), { status: r.status, data: d });
    return d;
  } finally { clearTimeout(t); }
}
const opslagL = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { } }, weg(k) { try { sessionStorage.removeItem(k); } catch { } } };
const beeldUrl = id => `/api?actie=beeld&id=${encodeURIComponent(id)}`;
const deelUrl = () => `${location.host}/quiz`;
const status = el('span', { class: 'lv-verbinding' });
document.getElementById('kop-rechts').append(status);
const verbinding = ok => { status.textContent = ok ? '' : '⚠ verbinding…'; };

/* tegels voor meerkeuze / waar-niet waar (op het bord) */
function tegels(w, { juistW = null, verdeling = null } = {}) {
  const labels = w.soort === 'mk' ? w.opties : ['Waar', 'Niet waar'];
  const max = Math.max(1, ...(verdeling || [0]));
  return el('div', { class: 'lv-tegels n' + labels.length }, labels.map((t, i) => el('div', { class: `lv-tegel ${w.soort === 'wnw' ? (i ? 'v-rood' : 'v-groen') : VORMEN[i][1]}${juistW ? (juistW.includes(i) ? ' juist' : ' dof') : ''}` },
    el('span', { class: 'vs-vorm' }, w.soort === 'wnw' ? (i ? '✗' : '✓') : VORMEN[i][0]), el('span', { class: 'lv-tegel-t' }, t),
    verdeling ? el('span', { class: 'lv-staaf' }, el('span', { style: `height:${Math.round(100 * verdeling[i] / max)}%` }), el('b', {}, verdeling[i])) : null,
    juistW && juistW.includes(i) ? el('span', { class: 'lv-vink' }, '✔') : null)));
}
function bordVraagInhoud(w) {
  if (w.soort === 'mk' || w.soort === 'wnw') return tegels(w);
  if (w.soort === 'volgorde') return el('div', { class: 'lv-info' }, el('p', {}, 'Zet in de juiste volgorde, op je eigen toestel:'), el('div', { class: 'lv-chips' }, w.items.map(t => el('span', {}, t))));
  if (w.soort === 'koppel') return el('div', { class: 'lv-info' }, el('p', {}, 'Koppel op je eigen toestel:'), el('div', { class: 'lv-koppel' }, el('div', {}, w.links.map(t => el('span', {}, t))), el('div', {}, w.rechts.map(t => el('span', {}, t)))));
  return el('div', { class: 'lv-info' }, el('p', {}, w.soort === 'getal' ? `🔢 Typ een getal${w.eenheid ? ' (' + w.eenheid + ')' : ''} op je eigen toestel.` : '✍️ Typ je antwoord op je eigen toestel.'));
}

/* =================== Quizleider (bordscherm) =================== */
async function host(code) {
  let token = null; try { token = localStorage.getItem('kk_live_' + code); } catch { }
  if (!token) { toon(el('div', { class: 'welkom' }, el('h1', {}, 'Geen toegang'), el('p', {}, 'Open de live quiz opnieuw vanuit de Kangoeroe-Kluis (knop "📺 Live in de klas").'))); return; }
  const H = { code, token };
  let d = null, getekend = '', onthullen = false, offset = 0, bezig = false;
  const timerEl = el('div', { class: 'lv-timer' }), tellerEl = el('div', { class: 'lv-teller' }), spelersEl = el('div', { class: 'lv-spelers' }), aantalEl = el('span');
  const doe = async (actie, extra = {}) => { if (bezig) return; bezig = true; try { d = await api(actie, { ...H, ...extra }); offset = d.nu - Date.now(); teken(); } catch (e) { alert(e.message); } finally { bezig = false; } };
  const rest = () => d && d.fase === 'vraag' ? Math.max(0, d.start + d.duur - (Date.now() + offset)) : 0;
  const teken = () => {
    const sleutel = `${d.fase}-${d.nr}`;
    if (sleutel !== getekend) { getekend = sleutel; onthullen = false; tekenFase(); }
    if (d.fase === 'lobby') {
      aantalEl.textContent = `${d.spelers.length} ${d.spelers.length === 1 ? 'speler' : 'spelers'}`;
      spelersEl.replaceChildren(...d.spelers.map(s => el('span', { class: 'lv-speler' }, s.naam, el('button', { title: 'Uit de quiz halen', onclick: () => { if (confirm(`${s.naam} uit de quiz halen?`)) doe('live-kick', { pid: s.pid }); } }, '✕'))));
    }
    if (d.fase === 'vraag') tellerEl.textContent = `${d.antwoorden} / ${d.spelers.length} antwoorden`;
  };
  const tekenFase = () => {
    const v = d.vraag, kopRij = el('div', { class: 'lv-kop' }, el('span', {}, `🎤 ${d.titel}`), el('span', { class: 'stil' }, `quiz van ${d.maker}`), d.nr >= 0 ? el('span', { class: 'lv-nr' }, `Vraag ${d.nr + 1} / ${d.aantalVragen}`) : null);
    if (d.fase === 'lobby') {
      const auto = el('input', { type: 'checkbox', checked: d.namenAuto, onchange: e => doe('live-instel', { namenAuto: e.target.checked }) });
      toon(kopRij, el('div', { class: 'lv-lobby' },
        el('div', { class: 'lv-doe-mee' }, el('div', {}, 'Ga naar ', el('b', {}, deelUrl())), el('div', {}, 'en tik deze code in:'), el('div', { class: 'lv-code' }, code.slice(0, 3) + ' ' + code.slice(3))),
        el('label', { class: 'vink' }, auto, ' Schuilnamen laten kiezen door de app (bv. "Snelle Wombat")'),
        el('h2', {}, '👥 ', aantalEl), spelersEl,
        el('div', { class: 'knoppenrij' }, el('button', { class: 'knop groot', onclick: () => doe('live-volgende') }, '▶ Start de quiz'))));
    } else if (d.fase === 'vraag') {
      toon(kopRij, el('div', { class: 'lv-vraagrij' }, timerEl, el('h1', { class: 'lv-vraag' }, v.vraag), tellerEl),
        d.w.beeld ? el('img', { src: beeldUrl(d.w.beeld), class: 'lv-beeld', alt: '' }) : null, bordVraagInhoud(d.w),
        el('div', { class: 'knoppenrij' }, el('button', { class: 'knop tweede', onclick: () => doe('live-onthul') }, '⏭ Stop en toon het antwoord')));
    } else if (d.fase === 'uitslag') {
      const u = d.uitslag, laatste = d.nr + 1 >= d.aantalVragen;
      toon(kopRij, el('h1', { class: 'lv-vraag' }, v.vraag),
        (v.soort === 'mk' || v.soort === 'wnw') ? tegels(d.w, { juistW: u.juistW, verdeling: u.verdeling }) : el('div', { class: 'lv-info juist' }, el('p', {}, 'Juist antwoord:'), el('div', { class: 'lv-juist' }, u.juistTekst)),
        el('p', { class: 'lv-samen' }, `${u.juistAantal} van de ${u.aantal} ${u.aantal === 1 ? 'antwoord' : 'antwoorden'} juist`), u.uitleg ? el('p', { class: 'lv-uitleg' }, 'ℹ️ ', u.uitleg) : null,
        el('div', { class: 'knoppenrij' }, el('button', { class: 'knop groot', onclick: () => laatste ? doe('live-einde') : doe('live-volgende', { stand: true }) }, laatste ? '🏁 Naar het podium' : '🏆 Tussenstand')));
    } else if (d.fase === 'stand') {
      const top = [...d.spelers].sort((a, b) => b.score - a.score);
      toon(kopRij, el('h1', {}, '🏆 Tussenstand'), el('ol', { class: 'lv-stand' }, top.slice(0, 5).map(s => el('li', {}, el('span', {}, s.naam), el('b', {}, s.score)))),
        el('div', { class: 'knoppenrij' }, el('button', { class: 'knop groot', onclick: () => doe('live-volgende') }, 'Volgende vraag →')));
    } else if (d.fase === 'einde') {
      const top = [...d.spelers].sort((a, b) => b.score - a.score);
      toon(kopRij, el('h1', {}, '🏁 Podium'), el('div', { class: 'lv-podium' }, [1, 0, 2].map(i => top[i] ? el('div', { class: 'lv-pod p' + (i + 1) }, el('div', { class: 'lv-pod-naam' }, top[i].naam), el('div', {}, top[i].score + ' punten'), el('div', { class: 'lv-pod-blok' }, ['🥇', '🥈', '🥉'][i])) : null)),
        top.length > 3 ? el('ol', { class: 'lv-stand', start: 4 }, top.slice(3, 10).map(s => el('li', {}, el('span', {}, s.naam), el('b', {}, s.score)))) : null,
        el('p', { class: 'stil', style: 'text-align:center' }, `Bedankt om mee te spelen! Deze quiz werd gemaakt door ${d.maker}. De gegevens van deze live quiz worden na enkele uren gewist.`));
    }
  };
  /* lus */
  for (; ;) {
    if (!bezig) {
      try { d = await api('live-host', H); offset = d.nu - Date.now(); verbinding(true); teken(); }
      catch (e) { verbinding(false); if (e.status === 404) { toon(el('div', { class: 'welkom' }, el('h1', {}, 'Deze live quiz bestaat niet meer'), el('p', {}, 'Start een nieuwe vanuit de Kangoeroe-Kluis.'))); return; } }
    }
    if (d?.fase === 'einde') return;
    const t0 = Date.now();
    while (Date.now() - t0 < (d?.fase === 'vraag' ? 1500 : 2500)) {
      if (d?.fase === 'vraag') {
        const r = rest(); timerEl.textContent = Math.ceil(r / 1000); timerEl.classList.toggle('bijna', r < 5000);
        if (!onthullen && (r <= 0 || (d.spelers.length > 0 && d.antwoorden >= d.spelers.length))) { onthullen = true; await wacht(r <= 0 ? 600 : 300); await doe('live-onthul'); break; }
      }
      await wacht(200);
    }
  }
}

/* =================== Speler =================== */
function spelerStart() {
  const opgeslagen = opslagL.get('kk_live_speler');
  const params = new URLSearchParams(location.search);
  if (opgeslagen && (!params.get('c') || params.get('c') === opgeslagen.code)) return speel(opgeslagen);
  const code = el('input', { class: 'tekst lv-code-in', inputmode: 'numeric', maxlength: 7, placeholder: '123 456', autocomplete: 'off' }); code.value = (params.get('c') || '').replace(/\D/g, '');
  const naam = el('input', { class: 'tekst', maxlength: 15, placeholder: 'Jouw (schuil)naam', autocomplete: 'off' });
  const msg = el('div');
  const ga = async () => {
    const c = code.value.replace(/\D/g, ''); if (c.length !== 6) { msg.replaceChildren(el('div', { class: 'melding fout' }, 'De code heeft 6 cijfers.')); return; }
    msg.replaceChildren(el('div', { class: 'melding info' }, 'Even verbinden…'));
    try { const d = await api('live-join', { code: c, naam: naam.value }); const sp = { code: c, pid: d.pid, geheim: d.geheim, naam: d.naam, titel: d.titel }; opslagL.set('kk_live_speler', sp); speel(sp); }
    catch (e) { msg.replaceChildren(el('div', { class: 'melding fout' }, e.message)); }
  };
  [code, naam].forEach(x => x.addEventListener('keydown', e => { if (e.key === 'Enter') ga(); }));
  toon(el('div', { class: 'welkom lv-join' }, el('div', { class: 'qz-groot' }, '🎤'), el('h1', {}, 'Doe mee met de quiz'),
    el('label', { class: 've-lab' }, 'Spelcode (staat op het bord)', code), el('label', { class: 've-lab' }, 'Naam', naam),
    el('p', { class: 'stil' }, 'Kies een naam die iedereen mag zien. Er wordt niets over jou bewaard.'), el('button', { class: 'knop groot', onclick: ga }, 'Meedoen'), msg));
  (code.value ? naam : code).focus();
}
async function speel(sp) {
  const B = { code: sp.code, pid: sp.pid };
  let gedaan = opslagL.get('kk_live_gedaan_' + sp.code) || {}, laatsteFase = '', offset = 0, vergrendeld = false;
  const kopje = () => el('div', { class: 'lv-speler-kop' }, el('b', {}, sp.naam), el('span', { class: 'stil' }, sp.titel || ''));
  const stop = () => { opslagL.weg('kk_live_speler'); opslagL.weg('kk_live_gedaan_' + sp.code); };
  for (; ;) {
    let s;
    try { s = await api('live-stand', B); offset = s.nu - Date.now(); verbinding(true); }
    catch (e) { verbinding(false); if (e.status === 404) { stop(); toon(el('div', { class: 'welkom' }, el('h1', {}, 'Deze quiz is afgelopen'), el('button', { class: 'knop', onclick: () => location.replace('/quiz.html') }, 'Een andere code ingeven'))); return; } await wacht(2500); continue; }
    if (s.verwijderd) { stop(); toon(el('div', { class: 'welkom' }, el('h1', {}, 'Je doet niet meer mee'), el('p', {}, 'De quizleider haalde je uit deze quiz.'))); return; }
    const sleutel = `${s.fase}-${s.nr}`;
    if (s.fase === 'lobby' && sleutel !== laatsteFase) toon(kopje(), el('div', { class: 'welkom' }, el('div', { class: 'qz-groot' }, '✅'), el('h1', {}, 'Je bent erbij!'), el('p', {}, 'Kijk naar het bord. De quiz begint zo.')));
    if (s.fase === 'vraag' && sleutel !== laatsteFase) {
      vergrendeld = false;
      if (gedaan[s.nr]) toon(kopje(), el('div', { class: 'welkom' }, el('div', { class: 'qz-groot' }, '📨'), el('h2', {}, 'Antwoord verstuurd'), el('p', {}, 'Wacht op de anderen en kijk naar het bord.')));
      else {
        const w = s.w, eind = s.start + s.duur;
        const timer = el('div', { class: 'lv-timer klein' }), msg = el('div');
        const verstuur = async a => {
          if (vergrendeld) return; vergrendeld = true; sp_.vergrendel();
          try { await api('live-antwoord', { ...B, geheim: sp.geheim, nr: s.nr, a }); gedaan[s.nr] = true; opslagL.set('kk_live_gedaan_' + sp.code, gedaan);
            toon(kopje(), el('div', { class: 'welkom' }, el('div', { class: 'qz-groot' }, '📨'), el('h2', {}, 'Antwoord verstuurd'), el('p', {}, 'Wacht op de anderen en kijk naar het bord.'))); }
          catch (e) { if (e.data?.telaat) { gedaan[s.nr] = true; msg.replaceChildren(el('div', { class: 'melding fout' }, e.message)); } else { vergrendeld = false; msg.replaceChildren(el('div', { class: 'melding fout' }, e.message + ' Probeer opnieuw.')); toon(kopje(), inhoud); } }
        };
        const sp_ = vraagSpeler(w, { direct: (w.soort === 'mk' || w.soort === 'wnw') ? i => verstuur(w.soort === 'wnw' ? i === 0 : i) : null, enter: () => knop.click() });
        const knop = el('button', { class: 'knop groot', onclick: () => { const a = sp_.antwoord(); if (a == null) { msg.replaceChildren(el('div', { class: 'melding info' }, 'Vul eerst je antwoord in.')); return; } verstuur(a); } }, '✔ Verstuur');
        const inhoud = el('div', { class: 'lv-speel' }, el('div', { class: 'lv-speel-kop' }, el('span', {}, `Vraag ${s.nr + 1} / ${s.aantalVragen}`), timer),
          el('p', { class: 'qz-vraag' }, w.vraag), w.beeld ? el('img', { src: beeldUrl(w.beeld), class: 'qz-beeld', alt: '' }) : null, sp_.el,
          (w.soort === 'mk' || w.soort === 'wnw') ? null : el('div', { class: 'knoppenrij' }, knop), msg);
        toon(kopje(), inhoud); sp_.focus();
        /* tot de tijd om is: niet pollen, alleen de klok bijwerken */
        laatsteFase = sleutel;
        while (!vergrendeld && Date.now() + offset < eind) { timer.textContent = Math.ceil((eind - Date.now() - offset) / 1000); await wacht(250); }
        if (!vergrendeld) { sp_.vergrendel(); vergrendeld = true; toon(kopje(), el('div', { class: 'welkom' }, el('div', { class: 'qz-groot' }, '⏰'), el('h2', {}, 'De tijd is om'), el('p', {}, 'Kijk naar het bord.'))); }
        await wacht(1200); continue;
      }
    }
    if ((s.fase === 'uitslag' || s.fase === 'stand') && sleutel !== laatsteFase) {
      const l = s.laatst || {};
      toon(kopje(), el('div', { class: 'welkom lv-uit ' + (l.ok ? 'goed' : 'fout') }, el('div', { class: 'qz-groot' }, l.ok ? '🎉' : l.antwoord ? '😬' : '⏰'),
        el('h1', {}, l.ok ? `Juist! +${l.punten}` : l.antwoord ? 'Helaas, niet juist' : 'Geen antwoord'),
        l.ok ? null : el('p', {}, 'Juist antwoord: ', el('b', {}, s.juistTekst || '')), s.uitleg ? el('p', { class: 'stil' }, 'ℹ️ ' + s.uitleg) : null,
        el('div', { class: 'lv-mijnscore' }, el('div', {}, el('b', {}, s.score), ' punten'), el('div', {}, `Je staat ${s.rang}${s.rang === 1 ? 'ste' : 'de'}`))));
    }
    if (s.fase === 'einde') {
      stop();
      toon(kopje(), el('div', { class: 'welkom' }, el('div', { class: 'qz-groot' }, s.rang <= 3 ? ['🥇', '🥈', '🥉'][s.rang - 1] : '🏁'), el('h1', {}, `Je eindigde ${s.rang}${s.rang === 1 ? 'ste' : 'de'}`),
        el('p', {}, `${s.score} punten · ${s.juist} van de ${s.aantalVragen} juist`),
        s.podium?.length ? el('ol', { class: 'lv-stand' }, s.podium.map(p => el('li', {}, el('span', {}, p.naam), el('b', {}, p.score)))) : null,
        el('p', { class: 'stil' }, `Deze quiz werd gemaakt door ${s.maker}. Bedankt om mee te spelen!`), el('button', { class: 'knop tweede', onclick: () => location.replace('/quiz.html') }, 'Een andere quiz spelen')));
      return;
    }
    laatsteFase = sleutel;
    await wacht(s.fase === 'lobby' ? 2500 : 2000);
  }
}

const hostCode = (/^#host=(\d{6})$/.exec(location.hash) || [])[1];
if (hostCode) { document.body.classList.add('bord'); host(hostCode); } else spelerStart();
