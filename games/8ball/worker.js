/* The computer thinks here, off the main thread, so the table never stutters. */
importScripts('engine.js');
self.onmessage = (e) => self.postMessage({ id: e.data.id, answer: self.Engine.think(e.data.st) });
