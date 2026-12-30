/* ===========================================================
   CHESS — thinks in the background, so the board never stutters.
   =========================================================== */

importScripts('engine.js', 'openings.js');

onmessage = (e) => postMessage({ id: e.data.id, answer: Openings.answer(e.data) });
