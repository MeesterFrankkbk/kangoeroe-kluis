'use strict';
/* Achtergrondproces voor de denkspellen: de computer denkt hier na, zodat het scherm niet bevriest. */
importScripts('denk-kern.js');
self.onmessage = e => { let r = null; try { r = DK_TAAK(e.data); } catch (err) { r = null; } self.postMessage({ id: e.data.id, r }); };
