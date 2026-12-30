/* Runs the solver off the main thread, so finding a winnable deal or a hint
   never drops a frame. The page falls back to running it directly if this
   file cannot load. */
importScripts('engine.js');

self.onmessage = (e) => {
  const { id, type, seed, draw, state, limit } = e.data;
  const answer = type === 'deal' ? Engine.winnable(seed, draw) : Engine.solve(state, limit);
  self.postMessage({ id, answer });
};
