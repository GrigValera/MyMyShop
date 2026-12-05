const { parentPort, workerData } = require('node:worker_threads');
const { readFileSync } = require('node:fs');
const { fileURLToPath } = require('node:url');
const { dirname, join } = require('node:path');
const { runInThisContext } = require('node:vm');

const workerFile = fileURLToPath(workerData);
// Bergamot 0.4.9 ships a browser worker. Expose only the worker APIs it expects.
global.self = {
  location: new URL(workerData),
  addEventListener(_event, listener) {
    parentPort.on('message', data => listener({ data }));
  },
  postMessage(data) {
    parentPort.postMessage(data);
  },
  importScripts(...scripts) {
    for (const script of scripts) {
      runInThisContext(readFileSync(join(dirname(workerFile), script), 'utf8'));
    }
  },
  async fetch(url, options) {
    if (url.protocol !== 'file:') return fetch(url, options);
    return new Response(readFileSync(fileURLToPath(url)), { headers: { 'Content-Type': 'application/wasm' } });
  },
};
runInThisContext(readFileSync(workerFile, 'utf8'));
