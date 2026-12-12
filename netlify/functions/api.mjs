// Kangoeroe-Kluis — centrale opslag (Netlify Blobs): leerlingen, resultaten, eigen inhoud en toetsen
import { getStore } from '@netlify/blobs';

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const resKey = id => 'res/' + id;
const toetsKey = (t, l) => `toets/${t}/${l}`;
const MAX_PER_LEERLING = 8000;
const srefKey = id => 'sref/' + id;
const MAX_SREF = 1500;
const tk = (v, n) => String(v ?? '').trim().slice(0, n);
/* korte reflectie na een spel: alleen de velden die we kennen, met een maximale lengte */
function schoonSref(r) {
  if (!r || typeof r !== 'object') return null;
  const spel = tk(r.spel, 40); if (!/^[a-z0-9-]+$/.test(spel)) return null;
  const getal = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const s = r.sessie && typeof r.sessie === 'object' ? r.sessie : {};
  const codes = (a, n) => (Array.isArray(a) ? a : []).map(x => tk(x, 20)).filter(x => /^[a-z]+$/.test(x)).slice(0, n);
  return {
    id: tk(r.id, 40) || 's' + Date.now().toString(36), spel, thema: tk(r.thema, 60), themaNaam: tk(r.themaNaam, 80),
    datum: isNaN(Date.parse(r.datum)) ? new Date().toISOString() : new Date(r.datum).toISOString(),
    sessie: { opgaven: getal(s.opgaven, 999), gelukt: getal(s.gelukt, 999), hints: getal(s.hints, 999), minuten: getal(s.minuten, 999), nieuw: getal(s.nieuw, 5),
      niveaus: (Array.isArray(s.niveaus) ? s.niveaus : []).map(n => getal(n, 5)).filter(Boolean).slice(0, 5), ...(s.meester ? { meester: true } : {}) },
    ...(r.overgeslagen ? { overgeslagen: true } : {
      gevoel: getal(r.gevoel, 3), moeilijk: tk(r.moeilijk, 600), aanpak: codes(r.aanpak, 10), aanpakTekst: tk(r.aanpakTekst, 400),
      volgende: codes(r.volgende, 5), geleerd: tk(r.geleerd, 600), meenemen: tk(r.meenemen, 600) }),
  };
}
const GRATIE_MS = 2 * 60 * 1000;

const zonderAccent = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');
function normTaal(s, strikt) {
  let t = String(s ?? '').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
  t = t.replace(/[.!?;:,]+$/g, '').replace(/\s*'\s*/g, "'").trim();
  return strikt ? t : zonderAccent(t);
}
const vergelijk = (a, juist, strikt) => { const x = normTaal(a, strikt); return x !== '' && String(juist ?? '').split(/\s*[\/|]\s*/).some(j => normTaal(j, strikt) === x); };

/* Te veel resultaten (na jaren)? Eerst de oudste NIET-gelukte pogingen weg; behaalde medailles blijven altijd bewaard. */
function bijsnoeien(res) {
  if (res.length <= MAX_PER_LEERLING) return res;
  let teVeel = res.length - MAX_PER_LEERLING;
  const uit = res.filter(r => { if (teVeel > 0 && !r.juist) { teVeel--; return false; } return true; });
  return teVeel > 0 ? uit.slice(teVeel) : uit;
}
function schoonResultaat(item) {
  const getal = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  if (!item || typeof item !== 'object') return null;
  const spel = String(item.spel || '').slice(0, 40);
  if (!/^[a-z0-9-]+$/.test(spel)) return null;
  return {
    id: String(item.id || '').slice(0, 40), spel, thema: String(item.thema || '').slice(0, 60), themaNaam: String(item.themaNaam || '').slice(0, 80),
    niveau: getal(item.niveau, 5) || 1, juist: !!item.juist,
    seconden: getal(item.seconden, 86400), pogingen: getal(item.pogingen, 999), hints: getal(item.hints, 99), punten: getal(item.punten, 100),
    datum: isNaN(Date.parse(item.datum)) ? new Date().toISOString() : new Date(item.datum).toISOString(),
    ...(item.meester ? { meester: true } : {}),
    ...(Array.isArray(item.items) && item.items.length ? { items: item.items.slice(0, 20).map(x => String(x).slice(0, 12)) } : {}),
  };
}

function beoordeel(toets, antwoorden = {}) {
  let score = 0, max = 0; const per = {};
  for (const v of toets.vragen || []) {
    if (v.type === 'tekst') continue;
    const p = Number(v.punten) || 1; max += p;
    const a = antwoorden[v.id];
    const ok = v.type === 'mc' ? a !== undefined && a !== '' && Number(a) === Number(v.juist) : vergelijk(a, v.antwoord, !!toets.strikt);
    if (ok) score += p;
    per[v.id] = ok;
  }
  return { score, max, per };
}
const voorLeerling = t => ({
  id: t.id, titel: t.titel, uitleg: t.uitleg || '', strikt: !!t.strikt,
  vragen: (t.vragen || []).map(v => { const { juist, antwoord, ...rest } = v; return rest; }),
});
const isOpen = (t, nu = Date.now()) => (!t.van || Date.parse(t.van) <= nu) && (!t.tot || nu <= Date.parse(t.tot));
const vanKlas = (t, l) => !t.klassen?.length || t.klassen.includes(l.klas || '');
const eindVan = (t, rec) => { const tot = t.tot ? Date.parse(t.tot) : Infinity; const duur = t.duur ? rec.start + t.duur * 60000 : Infinity; const e = Math.min(tot, duur); return e === Infinity ? null : e; };


/* ======================= Back-up: alles wat bewaard moet blijven (live-quizsessies zijn tijdelijk en horen er niet bij) ======================= */
const TIJDELIJK = k => k.startsWith('live/') || k === 'live-index';
const isLijst = Array.isArray;
const sleutelVan = x => x && typeof x === 'object' && !isLijst(x) && x.id != null ? 'id:' + x.id : 'j:' + JSON.stringify(x);
/* aanvullen: wat er al is, blijft ongewijzigd; enkel ontbrekende stukken komen erbij. Er wordt nooit iets gewist. */
function aanvullen(oud, nieuw) {
  if (isLijst(oud) && isLijst(nieuw)) {
    const gezien = new Set(oud.map(sleutelVan)); const uit = [...oud]; let bij = 0;
    for (const x of nieuw) { const s = sleutelVan(x); if (!gezien.has(s)) { gezien.add(s); uit.push(x); bij++; } }
    return { waarde: uit, bij };
  }
  if (oud && nieuw && typeof oud === 'object' && typeof nieuw === 'object' && !isLijst(oud) && !isLijst(nieuw)) {
    const uit = { ...oud }; let bij = 0;
    for (const [k, v] of Object.entries(nieuw)) {
      if (!(k in uit) || uit[k] == null) { uit[k] = v; bij++; }
      else { const r = aanvullen(uit[k], v); uit[k] = r.waarde; bij += r.bij; }
    }
    return { waarde: uit, bij };
  }
  return { waarde: oud, bij: 0 };
}

/* ======================= Vragen (raadsels en quizzen): opkuis, nakijken, weergave ======================= */
const VSOORT = ['mk', 'wnw', 'open', 'getal', 'volgorde', 'koppel'];
const QTIJD = [10, 20, 30, 45, 60, 90, 120];
const vNorm = s => zonderAccent(String(s ?? '')).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(de|het|een|n|t|le|la|les|the|a|an)\b/g, ' ').replace(/\s+/g, '');
const vGetal = s => { const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.'); return t === '' || isNaN(Number(t)) ? null : Number(t); };
function vAfstand(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let vorig = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, vorig + (a[i - 1] === b[j - 1] ? 0 : 1)); vorig = t; } }
  return d[b.length];
}
function schoonVraag(v, metTijd) {
  if (!v || typeof v !== 'object') return null;
  const u = { soort: VSOORT.includes(v.soort) ? v.soort : 'open', vraag: tk(v.vraag, 600), hint: tk(v.hint, 200), uitleg: tk(v.uitleg, 400) };
  if (/^[a-z0-9]{6,40}$/.test(String(v.beeld || ''))) u.beeld = v.beeld;
  if (metTijd) u.tijd = QTIJD.includes(Number(v.tijd)) ? Number(v.tijd) : 20;
  if (u.vraag.length < 3 && !u.beeld) return null;
  switch (u.soort) {
    case 'mk': {
      u.opties = (isLijst(v.opties) ? v.opties : []).slice(0, 4).map(o => ({ t: tk(o?.t, 120), juist: !!o?.juist, ...(o?.juist || !tk(o?.waarom, 200) ? {} : { waarom: tk(o.waarom, 200) }) })).filter(o => o.t);
      if (u.opties.length < 2 || !u.opties.some(o => o.juist) || u.opties.every(o => o.juist)) return null; break;
    }
    case 'wnw': u.juist = !!v.juist; break;
    case 'volgorde': u.items = (isLijst(v.items) ? v.items : []).slice(0, 6).map(x => tk(x, 80)).filter(Boolean); if (u.items.length < 3) return null; break;
    case 'koppel': u.paren = (isLijst(v.paren) ? v.paren : []).slice(0, 6).map(p => [tk(p?.[0], 60), tk(p?.[1], 60)]).filter(p => p[0] && p[1]); if (u.paren.length < 3) return null; break;
    case 'getal': { const g = vGetal(v.getal); if (g === null) return null; u.getal = g; u.marge = Math.abs(vGetal(v.marge) || 0); u.eenheid = tk(v.eenheid, 20); break; }
    default: u.antwoord = tk(v.antwoord, 80); u.ook = tk(v.ook, 200); if (!u.antwoord) return null;
  }
  return u;
}
function vCheck(v, a) {
  if (a == null || a === '') return false;
  switch (v.soort) {
    case 'mk': return !!v.opties?.[a]?.juist;
    case 'wnw': return a === !!v.juist;
    case 'volgorde': return isLijst(a) && a.length === v.items.length && new Set(a).size === a.length && a.every((x, i) => x === i || v.items[x] === v.items[i]);
    case 'koppel': return isLijst(a) && a.length === v.paren.length && a.every((x, i) => x === i || v.paren[x]?.[1] === v.paren[i][1]);
    case 'getal': { const g = vGetal(a); return g !== null && Math.abs(g - Number(v.getal)) <= (Number(v.marge) || 0) + 1e-9; }
    default: { const x = vNorm(a); if (!x) return false; return [v.antwoord, ...String(v.ook || '').split(/[;\/\n]/)].map(vNorm).filter(Boolean).some(g => g === x || (g.length >= 5 && vAfstand(g, x) <= (g.length >= 10 ? 2 : 1))); }
  }
}
const schud = n => { const p = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return p; };
function vWeergave(v) {
  const w = { soort: v.soort, vraag: v.vraag, beeld: v.beeld || '' };
  let perm = [];
  if (v.soort === 'mk') { perm = schud(v.opties.length); w.opties = perm.map(i => v.opties[i].t); }
  if (v.soort === 'volgorde') { perm = schud(v.items.length); let n = 0; while (n++ < 20 && perm.every((x, i) => v.items[x] === v.items[i])) perm = schud(v.items.length); w.items = perm.map(i => v.items[i]); }
  if (v.soort === 'koppel') { perm = schud(v.paren.length); w.links = v.paren.map(p => p[0]); w.rechts = perm.map(i => v.paren[i][1]); }
  if (v.soort === 'getal') w.eenheid = v.eenheid || '';
  return { w, perm };
}
function vTerug(v, perm, a) {
  if (a == null) return null;
  if (v.soort === 'mk') return Number.isInteger(a) && a >= 0 && a < perm.length ? perm[a] : null;
  if (v.soort === 'volgorde' || v.soort === 'koppel') return isLijst(a) ? a.map(x => Number.isInteger(x) && x >= 0 && x < perm.length ? perm[x] : -1) : null;
  if (v.soort === 'wnw') return typeof a === 'boolean' ? a : null;
  if (v.soort === 'getal') return vGetal(a);
  return tk(a, 120);
}
function vJuistTekst(v) {
  switch (v.soort) {
    case 'mk': return v.opties.filter(o => o.juist).map(o => o.t).join(' of ');
    case 'wnw': return v.juist ? 'Waar' : 'Niet waar';
    case 'volgorde': return v.items.join(' → ');
    case 'koppel': return v.paren.map(p => `${p[0]} = ${p[1]}`).join(' · ');
    case 'getal': return `${String(v.getal).replace('.', ',')}${v.eenheid ? ' ' + v.eenheid : ''}${Number(v.marge) ? ` (± ${String(v.marge).replace('.', ',')})` : ''}`;
    default: return v.antwoord;
  }
}
const vJuistW = (v, perm) => v.soort === 'wnw' ? [v.juist ? 0 : 1] : v.soort === 'mk' ? perm.map((o, i) => v.opties[o].juist ? i : -1).filter(i => i >= 0) : null;

/* raadsels: 'x keer opgelost' staat in aparte vakjes (rdtel/<raadsel>/<leerling>), zodat oplossen nooit de raadsellijst herschrijft.
   De oude tellerstand (r.opgelost) telt mee. */
async function metTellers(store, alle) {
  const { blobs } = await store.list({ prefix: 'rdtel/' });
  const tel = {}; for (const b of blobs) { const id = b.key.split('/')[1]; tel[id] = (tel[id] || 0) + 1; }
  return alle.map(r => ({ ...r, opgelost: (r.opgelost || 0) + (tel[r.id] || 0) }));
}
async function wisTellers(store, id) { const { blobs } = await store.list({ prefix: `rdtel/${id}/` }); await Promise.all(blobs.map(b => store.delete(b.key))); }

/* ======================= Quizzen ======================= */
const quizKey = id => 'quiz/' + id;
const MAX_QUIZ_PER_LL = 30, MAX_VRAGEN = 30;
const beeldenVan = q => new Set((q?.vragen || []).map(v => v.beeld).filter(b => /^q[a-z0-9]+$/.test(b || '')));
const nieuweId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
async function alleQuizzen(store) {
  const { blobs } = await store.list({ prefix: 'quiz/' });
  return (await Promise.all(blobs.map(b => store.get(b.key, { type: 'json' })))).filter(Boolean);
}
/* ======================= Live quiz ======================= */
const NAAM_A = ['Snelle', 'Slimme', 'Dappere', 'Vrolijke', 'Stille', 'Wijze', 'Gekke', 'Sterke', 'Kleine', 'Grote', 'Vlugge', 'Rustige', 'Stoere', 'Handige', 'Nieuwsgierige'];
const NAAM_D = ['Kangoeroe', 'Wombat', 'Koala', 'Uil', 'Vos', 'Otter', 'Panda', 'Valk', 'Dolfijn', 'Egel', 'Lynx', 'Pinguïn', 'Das', 'Gekko', 'Bever', 'Zeehond', 'Eekhoorn'];
const b64u = s => Buffer.from(s, 'utf8').toString('base64url');
const vanB64u = s => { try { return Buffer.from(s, 'base64url').toString('utf8'); } catch { return '?'; } };
const liveKey = c => 'live/' + c;
const LIVE_UUR = 6;
async function liveSpelers(store, code) {
  const { blobs } = await store.list({ prefix: `live/${code}/s/` });
  return blobs.map(b => { const [pid, n] = b.key.slice(`live/${code}/s/`.length).split('~'); return { pid, naam: vanB64u(n || ''), key: b.key }; });
}
async function liveOpruimen(store) {
  const idx = (await store.get('live-index', { type: 'json' })) || {};
  const oud = Object.entries(idx).filter(([, t]) => Date.now() - t > LIVE_UUR * 3600e3).map(([c]) => c);
  for (const c of oud) { const { blobs } = await store.list({ prefix: `live/${c}` }); await Promise.all(blobs.map(b => store.delete(b.key))); delete idx[c]; }
  return idx;
}

export default async (req) => {
  const actie = new URL(req.url).searchParams.get('actie');
  const store = getStore({ name: 'kangoeroe-kluis', consistency: 'strong' });
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const wachtwoord = process.env.LEERKRACHT_WACHTWOORD || 'kangoeroe';
  const isLeerkracht = typeof body.wachtwoord === 'string' && body.wachtwoord === wachtwoord;
  const lijst = async () => (await store.get('leerlingen', { type: 'json' })) || [];
  const toetsen = async () => (await store.get('toetsen', { type: 'json' })) || [];
  const leerling = async () => (await lijst()).find(l => l.id === body.id && String(l.pin) === String(body.pin));
  const nietLk = () => json({ fout: 'Verkeerd wachtwoord' }, 401);
  const nietLl = () => json({ fout: 'Verkeerde code' }, 401);

  switch (actie) {
    /* ---------- leerlingen ---------- */
    case 'leerlingen':
      return json({ leerlingen: (await lijst()).map(({ pin, ...l }) => l) });
    case 'inhoud':
      return json({ inhoud: (await store.get('inhoud', { type: 'json' })) || {} });
    case 'login': {
      const l = await leerling(); if (!l) return nietLl();
      return json({ ok: true, resultaten: (await store.get(resKey(l.id), { type: 'json' })) || [], srefs: (await store.get(srefKey(l.id), { type: 'json' })) || [] });
    }
    /* ---------- korte reflecties na een spel ---------- */
    case 'srefs': {
      const l = await leerling(); if (!l) return nietLl();
      return json({ srefs: (await store.get(srefKey(l.id), { type: 'json' })) || [] });
    }
    case 'sref': {
      const l = await leerling(); if (!l) return nietLl();
      const nieuw = (Array.isArray(body.items) ? body.items : []).map(schoonSref).filter(Boolean);
      let lijstR = (await store.get(srefKey(l.id), { type: 'json' })) || [];
      const ids = new Set(lijstR.map(r => r.id));
      for (const r of nieuw) if (!ids.has(r.id)) lijstR.push(r);
      /* te veel? eerst de oudste overgeslagen, daarna de oudste */
      while (lijstR.length > MAX_SREF) { const k = lijstR.findIndex(r => r.overgeslagen); lijstR.splice(k >= 0 ? k : 0, 1); }
      await store.setJSON(srefKey(l.id), lijstR);
      return json({ ok: true, aantal: nieuw.length });
    }
    case 'lk-srefs': {
      if (!isLeerkracht) return nietLk();
      const { blobs } = await store.list({ prefix: 'sref/' });
      const srefs = {};
      await Promise.all(blobs.map(async b => { srefs[b.key.slice(5)] = (await store.get(b.key, { type: 'json' })) || []; }));
      return json({ srefs });
    }
    case 'lk-sref': {
      if (!isLeerkracht) return nietLk();
      const key = srefKey(String(body.id || ''));
      const lijstR = (await store.get(key, { type: 'json' })) || [];
      const r = lijstR.find(x => x.id === body.srefId); if (!r) return json({ fout: 'Reflectie niet gevonden.' }, 404);
      if (typeof body.reactie === 'string') { if (body.reactie.trim()) r.reactie = { tekst: body.reactie.trim().slice(0, 1500), datum: new Date().toISOString() }; else delete r.reactie; }
      if (typeof body.besproken === 'boolean') { if (body.besproken) r.besproken = new Date().toISOString(); else delete r.besproken; }
      if (typeof body.nietAfdrukken === 'boolean') { if (body.nietAfdrukken) r.nietAfdrukken = true; else delete r.nietAfdrukken; }
      await store.setJSON(key, lijstR);
      return json({ ok: true, sref: r });
    }
    case 'resultaat': {
      const l = await leerling(); if (!l) return nietLl();
      const nieuw = (Array.isArray(body.items) ? body.items : []).map(schoonResultaat).filter(Boolean);
      const res = (await store.get(resKey(l.id), { type: 'json' })) || [];
      const ids = new Set(res.map(r => r.id));
      for (const r of nieuw) if (!ids.has(r.id)) res.push(r);
      await store.setJSON(resKey(l.id), bijsnoeien(res));
      return json({ ok: true, aantal: nieuw.length });
    }

    /* ---------- toetsen voor leerlingen ---------- */
    case 'toetsen': {
      const l = await leerling(); if (!l) return nietLl();
      const nu = Date.now(), uit = [];
      for (const t of await toetsen()) {
        if (!vanKlas(t, l)) continue;
        const rec = await store.get(toetsKey(t.id, l.id), { type: 'json' });
        if (!isOpen(t, nu) && !rec?.ingeleverd) continue;
        if (!isOpen(t, nu) && rec?.ingeleverd && nu - Date.parse(t.tot) > 7 * 864e5) continue;
        const verlopen = rec && !rec.ingeleverd && eindVan(t, rec) && nu > eindVan(t, rec) + GRATIE_MS;
        uit.push({ id: t.id, titel: t.titel, van: t.van, tot: t.tot, duur: t.duur || 0, aantal: (t.vragen || []).filter(v => v.type !== 'tekst').length,
          status: rec?.ingeleverd || verlopen ? 'ingeleverd' : rec ? 'bezig' : 'open', score: rec?.ingeleverd && t.toonScore ? rec.score : null, max: rec?.ingeleverd && t.toonScore ? rec.max : null });
      }
      return json({ toetsen: uit });
    }
    case 'toets-start': {
      const l = await leerling(); if (!l) return nietLl();
      const t = (await toetsen()).find(x => x.id === body.toetsId);
      if (!t || !vanKlas(t, l)) return json({ fout: 'Deze toets bestaat niet (meer).' }, 404);
      if (!isOpen(t)) return json({ fout: 'Deze toets is niet open.' }, 403);
      const key = toetsKey(t.id, l.id);
      let rec = await store.get(key, { type: 'json' });
      if (rec?.ingeleverd) return json({ fout: 'Je hebt deze toets al ingeleverd.' }, 403);
      if (!rec) { rec = { start: Date.now(), antwoorden: {} }; await store.setJSON(key, rec); }
      const eind = eindVan(t, rec);
      if (eind && Date.now() > eind + GRATIE_MS) return json({ fout: 'De tijd voor deze toets is voorbij.' }, 403);
      return json({ toets: { ...voorLeerling(t), eind }, antwoorden: rec.antwoorden || {}, nu: Date.now() });
    }
    case 'toets-bewaar': {
      const l = await leerling(); if (!l) return nietLl();
      const key = toetsKey(body.toetsId, l.id);
      const rec = await store.get(key, { type: 'json' });
      if (!rec || rec.ingeleverd) return json({ ok: false });
      rec.antwoorden = typeof body.antwoorden === 'object' && body.antwoorden ? body.antwoorden : {};
      await store.setJSON(key, rec);
      return json({ ok: true });
    }
    case 'toets-inleveren': {
      const l = await leerling(); if (!l) return nietLl();
      const t = (await toetsen()).find(x => x.id === body.toetsId);
      if (!t) return json({ fout: 'Deze toets bestaat niet (meer).' }, 404);
      const key = toetsKey(t.id, l.id);
      const rec = await store.get(key, { type: 'json' });
      if (!rec) return json({ fout: 'Deze toets is niet gestart.' }, 403);
      if (rec.ingeleverd) return json({ ok: true, score: t.toonScore ? rec.score : null, max: t.toonScore ? rec.max : null });
      const eind = eindVan(t, rec);
      const telaat = eind && Date.now() > eind + GRATIE_MS;
      const antwoorden = telaat ? rec.antwoorden || {} : (typeof body.antwoorden === 'object' && body.antwoorden ? body.antwoorden : {});
      const b = beoordeel(t, antwoorden);
      await store.setJSON(key, { ...rec, antwoorden, ingeleverd: Date.now(), score: b.score, max: b.max, per: b.per, telaat: !!telaat });
      return json({ ok: true, score: t.toonScore ? b.score : null, max: t.toonScore ? b.max : null });
    }

    /* ---------- paspoort ---------- */
    case 'paspoort': {
      const l = await leerling(); if (!l) return nietLl();
      return json({ paspoort: (await store.get('paspoort/' + l.id, { type: 'json' })) || null });
    }
    case 'paspoort-bewaar': {
      const l = await leerling(); if (!l) return nietLl();
      const nieuw = body.paspoort && typeof body.paspoort === 'object' ? body.paspoort : null;
      if (!nieuw || JSON.stringify(nieuw).length > 300000) return json({ fout: 'Ongeldig paspoort.' }, 400);
      const oud = (await store.get('paspoort/' + l.id, { type: 'json' })) || {};
      const feedback = Object.fromEntries((oud.reflecties || []).filter(r => r.feedback).map(r => [r.id, r.feedback]));
      nieuw.reflecties = (Array.isArray(nieuw.reflecties) ? nieuw.reflecties : []).map(r => ({ ...r, feedback: feedback[r.id] || undefined }));
      nieuw.bijgewerkt = new Date().toISOString();
      await store.setJSON('paspoort/' + l.id, nieuw);
      return json({ ok: true, paspoort: nieuw });
    }

    /* ---------- raadsels van klasgenoten ---------- */
    case 'raadsels': {
      const l = await leerling(); if (!l) return nietLl();
      const alle = await metTellers(store, (await store.get('raadsels', { type: 'json' })) || []);
      return json({ raadsels: alle.filter(r => r.status === 'ok' && r.leerlingId !== l.id).map(({ leerlingId, opmerking, ...r }) => r), mijn: alle.filter(r => r.leerlingId === l.id) });
    }
    case 'raadsel-insturen': {
      const l = await leerling(); if (!l) return nietLl();
      const b = body.raadsel || {};
      const tekst = (s, n) => String(s || '').trim().slice(0, n);
      const basis = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), leerlingId: l.id, auteur: l.voornaam, klas: l.klas || '', status: 'wacht', datum: new Date().toISOString(), opgelost: 0 };
      let r;
      if (['mk', 'wnw', 'volgorde', 'koppel', 'getal'].includes(b.soort)) {
        /* nieuwe soorten (meerkeuze, waar/niet waar, volgorde, koppelen, getal) */
        const v = schoonVraag(b, false); if (!v || v.soort !== b.soort) return json({ fout: 'Je raadsel is nog niet volledig.' }, 400);
        delete v.beeld; r = { ...basis, ...v };
      } else {
        r = { ...basis, soort: b.soort === 'tekening' ? 'tekening' : 'tekst',
          vraag: tekst(b.vraag, 600), antwoord: tekst(b.antwoord, 80), ook: tekst(b.ook, 200), hint: tekst(b.hint, 200), uitleg: tekst(b.uitleg, 400) };
        if (!r.antwoord || (!r.vraag && r.soort === 'tekst')) return json({ fout: 'Vul een raadsel en het antwoord in.' }, 400);
      }
      const alle = (await store.get('raadsels', { type: 'json' })) || [];
      if (alle.filter(x => x.leerlingId === l.id && x.status === 'wacht').length >= 5) return json({ fout: 'Je hebt al 5 raadsels die wachten op je leerkracht. Wacht even tot die bekeken zijn.' }, 429);
      if (r.soort === 'tekening') {
        const m = /^data:(image\/(png|jpeg));base64,(.+)$/.exec(String(b.tekening || ''));
        const buf = m && Buffer.from(m[3], 'base64');
        if (!buf || buf.length > 600_000) return json({ fout: 'De tekening is te groot of ongeldig.' }, 400);
        r.beeld = 'rb' + r.id.slice(1); await store.set('beeld/' + r.beeld, buf, { metadata: { type: m[1] } });
      }
      alle.push(r);
      while (alle.length > 400) { const k = alle.findIndex(x => x.status !== 'ok'); const [weg] = alle.splice(k >= 0 ? k : 0, 1); if (weg.beeld) await store.delete('beeld/' + weg.beeld); }
      await store.setJSON('raadsels', alle);
      return json({ ok: true, raadsel: r });
    }
    case 'raadsel-weg': {
      const l = await leerling(); if (!l) return nietLl();
      const alle = (await store.get('raadsels', { type: 'json' })) || [];
      const weg = alle.find(r => r.id === body.raadselId && r.leerlingId === l.id);
      if (weg) { if (weg.beeld) await store.delete('beeld/' + weg.beeld); await store.setJSON('raadsels', alle.filter(r => r !== weg)); await wisTellers(store, weg.id); }
      return json({ ok: true });
    }
    case 'raadsel-opgelost': {
      const l = await leerling(); if (!l) return nietLl();
      const alle = (await store.get('raadsels', { type: 'json' })) || [];
      const r = alle.find(x => x.id === body.raadselId && x.leerlingId !== l.id);
      if (r) await store.setJSON(`rdtel/${r.id}/${l.id}`, { datum: new Date().toISOString() });
      return json({ ok: true });
    }
    case 'lk-raadsels': {
      if (!isLeerkracht) return nietLk();
      return json({ raadsels: await metTellers(store, (await store.get('raadsels', { type: 'json' })) || []) });
    }
    case 'lk-raadsel': {
      if (!isLeerkracht) return nietLk();
      let alle = (await store.get('raadsels', { type: 'json' })) || [];
      if (body.wis) { const weg = alle.find(r => r.id === body.raadselId); if (weg?.beeld) await store.delete('beeld/' + weg.beeld); alle = alle.filter(r => r !== weg); if (weg) await wisTellers(store, weg.id); }
      else {
        const r = alle.find(x => x.id === body.raadselId); if (!r) return json({ fout: 'Raadsel niet gevonden.' }, 404);
        if (body.data && ['mk', 'wnw', 'volgorde', 'koppel', 'getal'].includes(r.soort)) {
          const v = schoonVraag({ ...body.data, soort: r.soort }, false); if (!v) return json({ fout: 'Het raadsel is niet volledig.' }, 400);
          delete v.beeld; for (const k of ['opties', 'juist', 'items', 'paren', 'getal', 'marge', 'eenheid']) delete r[k]; Object.assign(r, v);
        } else for (const k of ['vraag', 'antwoord', 'ook', 'hint', 'uitleg']) if (typeof body[k] === 'string') r[k] = body[k].trim().slice(0, k === 'vraag' ? 600 : 400);
        if (['ok', 'nee', 'wacht'].includes(body.status)) r.status = body.status;
        if (typeof body.opmerking === 'string') r.opmerking = body.opmerking.trim().slice(0, 400);
      }
      await store.setJSON('raadsels', alle);
      return json({ ok: true });
    }

    /* ---------- leerkracht ---------- */
    case 'lk-paspoorten': {
      if (!isLeerkracht) return nietLk();
      const { blobs } = await store.list({ prefix: 'paspoort/' });
      const paspoorten = {};
      await Promise.all(blobs.map(async b => { paspoorten[b.key.slice(9)] = await store.get(b.key, { type: 'json' }); }));
      return json({ paspoorten });
    }
    case 'lk-feedback': {
      if (!isLeerkracht) return nietLk();
      const key = 'paspoort/' + String(body.id || '');
      const pp = await store.get(key, { type: 'json' }); if (!pp) return json({ fout: 'Geen paspoort gevonden.' }, 404);
      const r = (pp.reflecties || []).find(x => x.id === body.reflectieId); if (!r) return json({ fout: 'Reflectie niet gevonden.' }, 404);
      r.feedback = String(body.tekst || '').trim() ? { tekst: String(body.tekst).slice(0, 2000), datum: new Date().toISOString() } : undefined;
      await store.setJSON(key, pp);
      return json({ ok: true });
    }
    case 'overzicht': {
      if (!isLeerkracht) return nietLk();
      const { blobs } = await store.list({ prefix: 'res/' });
      const resultaten = {};
      await Promise.all(blobs.map(async b => { resultaten[b.key.slice(4)] = (await store.get(b.key, { type: 'json' })) || []; }));
      return json({ leerlingen: await lijst(), resultaten, inhoud: (await store.get('inhoud', { type: 'json' })) || {}, standaardWachtwoord: !process.env.LEERKRACHT_WACHTWOORD });
    }
    case 'bewaar-leerlingen': {
      if (!isLeerkracht) return nietLk();
      const gezien = new Set();
      const nieuw = (Array.isArray(body.leerlingen) ? body.leerlingen : [])
        .map(l => ({ id: String(l.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || 'L' + Math.random().toString(36).slice(2, 10), klas: String(l.klas || '').trim().slice(0, 20), naam: String(l.naam || '').trim().slice(0, 50), voornaam: String(l.voornaam || '').trim().slice(0, 40), pin: String(l.pin || '').replace(/\D/g, '').slice(0, 6) }))
        .filter(l => l.voornaam && l.pin.length >= 4 && !gezien.has(l.id) && gezien.add(l.id));
      await store.setJSON('leerlingen', nieuw);
      return json({ ok: true, leerlingen: nieuw });
    }
    case 'wis': {
      if (!isLeerkracht) return nietLk();
      if (body.id) await store.delete(resKey(body.id));
      else { const { blobs } = await store.list({ prefix: 'res/' }); await Promise.all(blobs.map(b => store.delete(b.key))); }
      return json({ ok: true });
    }
    /* ---------- prenten voor eigen wiskunde-uitdagingen ---------- */
    case 'beeld': {
      const id = new URL(req.url).searchParams.get('id') || '';
      if (!/^[a-z0-9]{6,40}$/.test(id)) return new Response('Niet gevonden', { status: 404 });
      const r = await store.getWithMetadata('beeld/' + id, { type: 'arrayBuffer' });
      if (!r) return new Response('Niet gevonden', { status: 404 });
      return new Response(r.data, { headers: { 'content-type': r.metadata?.type || 'image/png', 'cache-control': 'public, max-age=31536000, immutable' } });
    }
    case 'lk-beeld': {
      if (!isLeerkracht) return nietLk();
      const m = /^data:(image\/(png|jpeg|gif|webp));base64,(.+)$/.exec(String(body.data || ''));
      if (!m) return json({ fout: 'Dit is geen prent (png, jpg, gif of webp).' }, 400);
      const buf = Buffer.from(m[3], 'base64');
      if (buf.length > 2_500_000) return json({ fout: 'Deze prent is te groot (max. 2,5 MB).' }, 413);
      const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      await store.set('beeld/' + id, buf, { metadata: { type: m[1] } });
      return json({ ok: true, id });
    }
    case 'bewaar-inhoud': {
      if (!isLeerkracht) return nietLk();
      const inh = typeof body.inhoud === 'object' && body.inhoud ? body.inhoud : {};
      if (JSON.stringify(inh).length > 4_000_000) return json({ fout: 'Te veel inhoud.' }, 413);
      await store.setJSON('inhoud', inh);
      return json({ ok: true });
    }
    case 'lk-toetsen': {
      if (!isLeerkracht) return nietLk();
      const lijstT = await toetsen();
      const { blobs } = await store.list({ prefix: 'toets/' });
      const resultaten = {};
      await Promise.all(blobs.map(async b => {
        const [, t, l] = b.key.split('/');
        const rec = await store.get(b.key, { type: 'json' }); if (!rec) return;
        const toets = lijstT.find(x => x.id === t);
        if (toets && !rec.ingeleverd) { const b2 = beoordeel(toets, rec.antwoorden); Object.assign(rec, { tussenstand: true, score: b2.score, max: b2.max, per: b2.per }); }
        (resultaten[t] = resultaten[t] || {})[l] = rec;
      }));
      return json({ toetsen: lijstT, resultaten, nu: Date.now() });
    }
    case 'bewaar-toets': {
      if (!isLeerkracht) return nietLk();
      const t = body.toets; if (!t || !t.id || !t.titel) return json({ fout: 'Toets onvolledig.' }, 400);
      const lijstT = await toetsen();
      const k = lijstT.findIndex(x => x.id === t.id);
      if (k >= 0) lijstT[k] = t; else lijstT.push(t);
      await store.setJSON('toetsen', lijstT);
      return json({ ok: true });
    }
    case 'verwijder-toets': {
      if (!isLeerkracht) return nietLk();
      await store.setJSON('toetsen', (await toetsen()).filter(x => x.id !== body.toetsId));
      const { blobs } = await store.list({ prefix: `toets/${body.toetsId}/` });
      await Promise.all(blobs.map(b => store.delete(b.key)));
      return json({ ok: true });
    }
    case 'toets-reset': {
      if (!isLeerkracht) return nietLk();
      await store.delete(toetsKey(body.toetsId, body.leerlingId));
      return json({ ok: true });
    }
    /* ======================= Back-up en herstel ======================= */
    case 'lk-backup-lijst': {
      if (!isLeerkracht) return nietLk();
      const { blobs } = await store.list({ prefix: '' });
      return json({ sleutels: blobs.map(b => b.key).filter(k => !TIJDELIJK(k)), datum: new Date().toISOString() });
    }
    case 'lk-backup-deel': {
      if (!isLeerkracht) return nietLk();
      const items = {};
      for (const k of (isLijst(body.sleutels) ? body.sleutels : []).slice(0, 60)) {
        if (typeof k !== 'string' || TIJDELIJK(k)) continue;
        const r = await store.getWithMetadata(k, { type: 'arrayBuffer' }); if (!r) continue;
        const buf = Buffer.from(r.data);
        if (k.startsWith('beeld/') || /^image\//.test(r.metadata?.type || '')) items[k] = { b64: buf.toString('base64'), type: r.metadata?.type || 'image/png' };
        else { try { items[k] = { json: JSON.parse(buf.toString('utf8')) }; } catch { items[k] = { b64: buf.toString('base64'), type: r.metadata?.type || 'application/octet-stream' }; } }
      }
      return json({ items });
    }
    case 'lk-herstel': {
      if (!isLeerkracht) return nietLk();
      const tel = { nieuw: 0, aangevuld: 0, ongewijzigd: 0, overgeslagen: 0 };
      for (const [k, item] of Object.entries(body.items && typeof body.items === 'object' ? body.items : {})) {
        if (!/^[A-Za-z0-9_\-./~]{1,300}$/.test(k) || TIJDELIJK(k) || k.includes('..') || !item || typeof item !== 'object') { tel.overgeslagen++; continue; }
        if (item.b64 != null) {
          if (await store.getMetadata(k)) { tel.ongewijzigd++; continue; }
          await store.set(k, Buffer.from(String(item.b64), 'base64'), { metadata: { type: String(item.type || 'image/png').slice(0, 40) } }); tel.nieuw++; continue;
        }
        if (!('json' in item)) { tel.overgeslagen++; continue; }
        const oud = await store.get(k, { type: 'json' });
        if (oud == null) { await store.setJSON(k, item.json); tel.nieuw++; continue; }
        const r = aanvullen(oud, item.json);
        if (r.bij) { await store.setJSON(k, r.waarde); tel.aangevuld++; } else tel.ongewijzigd++;
      }
      return json({ ok: true, ...tel });
    }

    /* ======================= Quizzen (leerling) ======================= */
    case 'quizzen': {
      const l = await leerling(); if (!l) return nietLl();
      const alle = await alleQuizzen(store);
      return json({
        mijn: alle.filter(q => q.leerlingId === l.id).sort((a, b) => (b.gewijzigd || '').localeCompare(a.gewijzigd || '')),
        anderen: alle.filter(q => q.status === 'ok' && q.leerlingId !== l.id).map(({ leerlingId, opmerking, ...q }) => q).sort((a, b) => (b.goedgekeurd || '').localeCompare(a.goedgekeurd || '')),
      });
    }
    case 'quiz-beeld': {
      const l = await leerling(); if (!l) return nietLl();
      const m = /^data:(image\/(png|jpeg));base64,(.+)$/.exec(String(body.data || ''));
      const buf = m && Buffer.from(m[3], 'base64');
      if (!buf || buf.length > 700_000) return json({ fout: 'Deze prent is te groot of ongeldig.' }, 400);
      const id = nieuweId('q'); await store.set('beeld/' + id, buf, { metadata: { type: m[1], van: l.id } });
      return json({ ok: true, id });
    }
    case 'quiz-bewaar': {
      const l = await leerling(); if (!l) return nietLl();
      const b = body.quiz || {};
      const titel = tk(b.titel, 80); if (titel.length < 3) return json({ fout: 'Geef je quiz een titel.' }, 400);
      const vragen = (isLijst(b.vragen) ? b.vragen : []).slice(0, MAX_VRAGEN).map(v => schoonVraag(v, true));
      if (vragen.some(v => !v)) return json({ fout: 'Eén van de vragen is niet volledig.' }, 400);
      let oud = b.id ? await store.get(quizKey(tk(b.id, 40)), { type: 'json' }) : null;
      if (oud && oud.leerlingId !== l.id) return json({ fout: 'Dit is niet jouw quiz.' }, 403);
      if (!oud) { const mijn = (await alleQuizzen(store)).filter(q => q.leerlingId === l.id); if (mijn.length >= MAX_QUIZ_PER_LL) return json({ fout: `Je hebt al ${MAX_QUIZ_PER_LL} quizzen. Verwijder eerst een oude.` }, 429); }
      const nu = new Date().toISOString();
      const q = oud ? { ...oud } : { id: nieuweId('z'), leerlingId: l.id, auteur: l.voornaam, klas: l.klas || '', status: 'concept', datum: nu, opmerking: '' };
      const inhoudVeranderd = !oud || JSON.stringify([oud.titel, oud.uitleg, oud.vragen]) !== JSON.stringify([titel, tk(b.uitleg, 300), vragen]);
      Object.assign(q, { titel, uitleg: tk(b.uitleg, 300), vragen, gewijzigd: nu, auteur: l.voornaam, klas: l.klas || '' });
      if (oud && inhoudVeranderd && oud.status !== 'concept') { q.status = 'concept'; q.vorigeStatus = oud.status; }
      await store.setJSON(quizKey(q.id), q);
      if (oud) { const nieuw = beeldenVan(q); for (const id of beeldenVan(oud)) if (!nieuw.has(id)) await store.delete('beeld/' + id); }
      return json({ ok: true, quiz: q });
    }
    case 'quiz-indienen': {
      const l = await leerling(); if (!l) return nietLl();
      const q = await store.get(quizKey(tk(body.quizId, 40)), { type: 'json' });
      if (!q || q.leerlingId !== l.id) return json({ fout: 'Quiz niet gevonden.' }, 404);
      if (!q.vragen?.length) return json({ fout: 'Je quiz heeft nog geen vragen.' }, 400);
      q.status = 'wacht'; q.ingediend = new Date().toISOString(); await store.setJSON(quizKey(q.id), q);
      return json({ ok: true, quiz: q });
    }
    case 'quiz-weg': {
      const l = await leerling(); if (!l) return nietLl();
      const q = await store.get(quizKey(tk(body.quizId, 40)), { type: 'json' });
      if (!q || q.leerlingId !== l.id) return json({ fout: 'Quiz niet gevonden.' }, 404);
      for (const id of beeldenVan(q)) await store.delete('beeld/' + id);
      const { blobs } = await store.list({ prefix: `quizscore/${q.id}/` }); await Promise.all(blobs.map(x => store.delete(x.key)));
      await store.delete(quizKey(q.id));
      return json({ ok: true });
    }
    case 'quiz-score': {
      const l = await leerling(); if (!l) return nietLl();
      const q = await store.get(quizKey(tk(body.quizId, 40)), { type: 'json' });
      if (!q || (q.status !== 'ok' && q.leerlingId !== l.id)) return json({ fout: 'Quiz niet gevonden.' }, 404);
      if (q.leerlingId === l.id) return json({ ok: true, eigen: true });
      const key = `quizscore/${q.id}/${l.id}`, oud = (await store.get(key, { type: 'json' })) || { keer: 0, score: -1 };
      const score = Math.max(0, Math.min(1000 * MAX_VRAGEN, Math.round(Number(body.score) || 0))), juist = Math.max(0, Math.min(MAX_VRAGEN, Math.round(Number(body.juist) || 0)));
      const rec = { naam: l.voornaam, klas: l.klas || '', keer: (oud.keer || 0) + 1, laatst: new Date().toISOString(), aantal: q.vragen.length,
        ...(score > oud.score ? { score, juist, datum: new Date().toISOString() } : { score: oud.score, juist: oud.juist, datum: oud.datum }) };
      await store.setJSON(key, rec);
      return json({ ok: true, record: score > oud.score, beste: rec.score });
    }
    case 'quiz-scores': {
      const l = isLeerkracht ? null : await leerling(); if (!isLeerkracht && !l) return nietLl();
      const qid = tk(body.quizId, 40);
      const { blobs } = await store.list({ prefix: `quizscore/${qid}/` });
      const lijstS = (await Promise.all(blobs.map(async b => ({ lid: b.key.split('/')[2], ...(await store.get(b.key, { type: 'json' })) }))))
        .sort((a, b) => b.score - a.score || (a.datum || '').localeCompare(b.datum || ''));
      return json({ scores: lijstS.map(({ lid, ...s }) => ({ ...s, ikke: l && lid === l.id, ...(isLeerkracht ? { lid } : {}) })) });
    }
    /* ======================= Quizzen (leerkracht) ======================= */
    case 'lk-quizzen': {
      if (!isLeerkracht) return nietLk();
      return json({ quizzen: (await alleQuizzen(store)).sort((a, b) => (b.gewijzigd || '').localeCompare(a.gewijzigd || '')) });
    }
    case 'lk-quiz': {
      if (!isLeerkracht) return nietLk();
      const q = await store.get(quizKey(tk(body.quizId, 40)), { type: 'json' }); if (!q) return json({ fout: 'Quiz niet gevonden.' }, 404);
      if (body.wis) {
        for (const id of beeldenVan(q)) await store.delete('beeld/' + id);
        const { blobs } = await store.list({ prefix: `quizscore/${q.id}/` }); await Promise.all(blobs.map(x => store.delete(x.key)));
        await store.delete(quizKey(q.id)); return json({ ok: true });
      }
      const oud = { ...q };
      if (isLijst(body.vragen)) { const vr = body.vragen.slice(0, MAX_VRAGEN).map(v => schoonVraag(v, true)); if (vr.some(v => !v)) return json({ fout: 'Eén van de vragen is niet volledig.' }, 400); q.vragen = vr; }
      if (typeof body.titel === 'string' && body.titel.trim()) q.titel = tk(body.titel, 80);
      if (typeof body.uitleg === 'string') q.uitleg = tk(body.uitleg, 300);
      if (typeof body.opmerking === 'string') q.opmerking = tk(body.opmerking, 400);
      if (['ok', 'nee', 'wacht', 'concept'].includes(body.status)) { q.status = body.status; if (body.status === 'ok') q.goedgekeurd = new Date().toISOString(); }
      await store.setJSON(quizKey(q.id), q);
      const nieuw = beeldenVan(q); for (const id of beeldenVan(oud)) if (!nieuw.has(id)) await store.delete('beeld/' + id);
      return json({ ok: true, quiz: q });
    }
    case 'lk-quiz-beeld': {
      if (!isLeerkracht) return nietLk();
      const m = /^data:(image\/(png|jpeg));base64,(.+)$/.exec(String(body.data || ''));
      const buf = m && Buffer.from(m[3], 'base64');
      if (!buf || buf.length > 700_000) return json({ fout: 'Deze prent is te groot of ongeldig.' }, 400);
      const id = nieuweId('q'); await store.set('beeld/' + id, buf, { metadata: { type: m[1], van: 'lk' } });
      return json({ ok: true, id });
    }

    /* ======================= Live quiz ======================= */
    case 'live-start': {
      const l = isLeerkracht ? null : await leerling(); if (!isLeerkracht && !l) return nietLl();
      const q = await store.get(quizKey(tk(body.quizId, 40)), { type: 'json' });
      if (!q || (!isLeerkracht && q.status !== 'ok')) return json({ fout: 'Deze quiz is (nog) niet goedgekeurd door je leerkracht.' }, 403);
      if (!q.vragen?.length) return json({ fout: 'Deze quiz heeft geen vragen.' }, 400);
      const idx = await liveOpruimen(store);
      let code; do code = String(Math.floor(100000 + Math.random() * 900000)); while (idx[code]);
      idx[code] = Date.now(); await store.setJSON('live-index', idx);
      const st = { code, quizId: q.id, titel: q.titel, maker: q.auteur, vragen: q.vragen, token: nieuweId('t') + Math.random().toString(36).slice(2), host: isLeerkracht ? 'leerkracht' : l.voornaam,
        fase: 'lobby', nr: -1, gemaakt: Date.now(), namenAuto: !!body.namenAuto, scores: {}, verwijderd: [] };
      await store.setJSON(liveKey(code), st);
      return json({ ok: true, code, token: st.token });
    }
    case 'live-host': case 'live-volgende': case 'live-onthul': case 'live-einde': case 'live-kick': case 'live-instel': {
      const code = tk(body.code, 6), st = await store.get(liveKey(code), { type: 'json' });
      if (!st || st.token !== body.token) return json({ fout: 'Deze live quiz bestaat niet (meer).' }, 404);
      const v = st.vragen[st.nr];
      if (actie === 'live-instel') { if (typeof body.namenAuto === 'boolean') st.namenAuto = body.namenAuto; }
      if (actie === 'live-kick') {
        const pid = tk(body.pid, 20); st.verwijderd = [...new Set([...(st.verwijderd || []), pid])]; delete st.scores[pid];
        for (const s of await liveSpelers(store, code)) if (s.pid === pid) await store.delete(s.key);
      }
      if (actie === 'live-volgende' && body.stand && st.fase === 'uitslag') st.fase = 'stand';
      else if (actie === 'live-volgende' && (st.fase === 'lobby' || st.fase === 'uitslag' || st.fase === 'stand')) {
        if (st.nr + 1 >= st.vragen.length) st.fase = 'einde';
        else { st.nr++; const vv = st.vragen[st.nr], wg = vWeergave(vv); Object.assign(st, { fase: 'vraag', start: Date.now(), duur: (vv.tijd || 20) * 1000, perm: wg.perm, w: wg.w, uitslag: null }); }
      }
      if (actie === 'live-onthul' && st.fase === 'vraag') {
        const spelers = await liveSpelers(store, code), weg = new Set(st.verwijderd || []);
        const { blobs } = await store.list({ prefix: `live/${code}/a/${st.nr}/` });
        const antw = Object.fromEntries(await Promise.all(blobs.map(async b => [b.key.split('/').pop(), await store.get(b.key, { type: 'json' })])));
        const verdeling = (v.soort === 'mk' ? st.w.opties : v.soort === 'wnw' ? [0, 0] : []).map(() => 0);
        let juistAantal = 0;
        for (const s of spelers) {
          if (weg.has(s.pid)) continue;
          const sc = st.scores[s.pid] || (st.scores[s.pid] = { naam: s.naam, score: 0, juist: 0, reeks: 0 });
          const a = antw[s.pid]; let punten = 0, ok = false;
          if (a) {
            if (v.soort === 'mk' && Number.isInteger(a.a) && verdeling[a.a] !== undefined) verdeling[a.a]++;
            if (v.soort === 'wnw' && typeof a.a === 'boolean') verdeling[a.a ? 0 : 1]++;
            ok = vCheck(v, vTerug(v, st.perm, a.a));
            if (ok) { punten = Math.round(1000 * (1 - 0.5 * Math.min(1, Math.max(0, a.t) / st.duur))); sc.reeks++; if (sc.reeks >= 3) punten += 100; } else sc.reeks = 0;
          } else sc.reeks = 0;
          sc.score += punten; if (ok) { sc.juist++; juistAantal++; }
          sc.laatst = { ok, punten, antwoord: !!a };
        }
        st.uitslag = { verdeling, juistAantal, aantal: Object.keys(antw).filter(p => !weg.has(p)).length, juistTekst: vJuistTekst(v), juistW: vJuistW(v, st.perm), uitleg: v.uitleg || '' };
        st.fase = 'uitslag';
      }
      if (actie === 'live-einde') st.fase = 'einde';
      if (actie !== 'live-host') await store.setJSON(liveKey(code), st);
      const spelers = (await liveSpelers(store, code)).filter(s => !(st.verwijderd || []).includes(s.pid)).map(({ key, ...s }) => ({ ...s, score: st.scores[s.pid]?.score || 0 }));
      let antwoorden = 0;
      if (st.fase === 'vraag') antwoorden = (await store.list({ prefix: `live/${code}/a/${st.nr}/` })).blobs.length;
      const { token, perm, ...rest } = st;
      return json({ ...rest, vraag: st.vragen[st.nr] || null, aantalVragen: st.vragen.length, vragen: undefined, spelers, antwoorden, nu: Date.now() });
    }
    case 'live-join': {
      const code = tk(body.code, 6).replace(/\D/g, ''), st = await store.get(liveKey(code), { type: 'json' });
      if (!st || st.fase === 'einde') return json({ fout: 'Deze code bestaat niet of de quiz is al gedaan. Kijk de code nog eens na.' }, 404);
      const spelers = await liveSpelers(store, code);
      if (spelers.length >= 60) return json({ fout: 'Er spelen al 60 mensen mee.' }, 429);
      const bezet = new Set(spelers.map(s => s.naam.toLowerCase()));
      let naam = st.namenAuto ? '' : tk(body.naam, 15).replace(/[<>]/g, '');
      if (!naam) { let n = 0; do naam = NAAM_A[Math.floor(Math.random() * NAAM_A.length)] + ' ' + NAAM_D[Math.floor(Math.random() * NAAM_D.length)]; while (bezet.has(naam.toLowerCase()) && n++ < 50); }
      const basis = naam; let i = 2; while (bezet.has(naam.toLowerCase())) naam = `${basis.slice(0, 12)} ${i++}`;
      const pid = Math.random().toString(36).slice(2, 12), geheim = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      await store.setJSON(`live/${code}/s/${pid}~${b64u(naam)}`, { geheim, t: Date.now() });
      return json({ ok: true, pid, geheim, naam, titel: st.titel });
    }
    case 'live-stand': {
      const code = tk(body.code, 6), st = await store.get(liveKey(code), { type: 'json' });
      if (!st) return json({ fout: 'Deze live quiz bestaat niet meer.' }, 404);
      const pid = tk(body.pid, 20);
      if ((st.verwijderd || []).includes(pid)) return json({ verwijderd: true });
      const sc = st.scores[pid] || { score: 0, juist: 0 };
      const rang = Object.values(st.scores).filter(x => x.score > sc.score).length + 1;
      const uit = { fase: st.fase, nr: st.nr, aantalVragen: st.vragen.length, titel: st.titel, maker: st.maker, score: sc.score, juist: sc.juist, rang, nu: Date.now() };
      if (st.fase === 'vraag') Object.assign(uit, { w: st.w, start: st.start, duur: st.duur });
      if (st.fase === 'uitslag' || st.fase === 'stand') Object.assign(uit, { laatst: sc.laatst || { ok: false, punten: 0, antwoord: false }, juistTekst: st.uitslag?.juistTekst, juistW: st.uitslag?.juistW, uitleg: st.uitslag?.uitleg, w: st.w });
      if (st.fase === 'einde') uit.podium = Object.values(st.scores).sort((a, b) => b.score - a.score).slice(0, 3).map(x => ({ naam: x.naam, score: x.score }));
      return json(uit);
    }
    case 'live-antwoord': {
      const code = tk(body.code, 6), st = await store.get(liveKey(code), { type: 'json' });
      if (!st) return json({ fout: 'Deze live quiz bestaat niet meer.' }, 404);
      const pid = tk(body.pid, 20);
      if (st.fase !== 'vraag' || Number(body.nr) !== st.nr) return json({ fout: 'Te laat: de vraag is al voorbij.', telaat: true }, 409);
      const t = Date.now() - st.start; if (t > st.duur + 1500) return json({ fout: 'Te laat: de tijd is om.', telaat: true }, 409);
      const { blobs } = await store.list({ prefix: `live/${code}/s/${pid}~` });
      const sp = blobs[0] && await store.get(blobs[0].key, { type: 'json' });
      if (!sp || sp.geheim !== body.geheim || (st.verwijderd || []).includes(pid)) return json({ fout: 'Je doet niet (meer) mee.' }, 403);
      const key = `live/${code}/a/${st.nr}/${pid}`;
      if (await store.getMetadata(key)) return json({ ok: true, alGedaan: true });
      const a = body.a; const geldig = a === null || typeof a === 'boolean' || typeof a === 'number' || typeof a === 'string' || (isLijst(a) && a.length <= 6 && a.every(Number.isInteger));
      if (!geldig) return json({ fout: 'Ongeldig antwoord.' }, 400);
      await store.setJSON(key, { a: typeof a === 'string' ? a.slice(0, 120) : a, t });
      return json({ ok: true });
    }
    default:
      return json({ fout: 'Onbekende actie' }, 400);
  }
};

export const config = { path: '/api' };
