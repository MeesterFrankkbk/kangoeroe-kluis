'use strict';
/* Achtergrondproces: de schaakcomputer denkt hier na, zodat het scherm niet bevriest. */
importScripts('schaak.js');
const Z = SK.zoeker();
function voerUit({ taak, fen, zetten, opties, n }) {
  const st = new SK.Stelling(fen);
  for (const u of zetten || []) { const m = SK.vanUci(st, u); if (m) st.zet(m); }
  switch (taak) {
    case 'beste': { const b = Z.besteZet(st, opties || {}); return b && { uci: SK.uci(b.zet), score: b.score, diepte: b.diepte }; }
    case 'verliest': return SK.verliest(st, n);
    case 'verdedig': { const m = SK.langsteVerdediging(st, n); return m && SK.uci(m); }
    case 'matzetten': return SK.matZetten(st, n).map(SK.uci);
    case 'lijn': {   /* hoofdvariant: een paar zetten van de beste lijn */
      const uit = []; for (let i = 0; i < (n || 3); i++) { if (!st.heeftZet()) break; const b = Z.besteZet(st, { diepte: 4, tijd: 600 }); if (!b) break; uit.push(SK.uci(b.zet)); st.zet(b.zet); }
      return uit;
    }
  }
  return null;
}
self.onmessage = e => { let r = null; try { r = voerUit(e.data); } catch (err) { r = null; } self.postMessage({ id: e.data.id, r }); };
