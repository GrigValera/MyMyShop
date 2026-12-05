import { Worker } from 'node:worker_threads';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BatchTranslator, TranslatorBacking } from '@browsermt/bergamot-translator/translator.js';

async function modelFile(cacheDir, name, load) {
  if (!cacheDir) return load();
  await mkdir(cacheDir, { recursive: true });
  const file = join(cacheDir, name);
  try {
    return await readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const buffer = await load();
  const temporary = file + '.' + randomUUID();
  try {
    await writeFile(temporary, buffer);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
  return buffer;
}

class BrowserWorker {
  constructor(url) {
    this.worker = new Worker(new URL('./worker.cjs', import.meta.url), { workerData: url.href });
  }
  addEventListener(event, listener) {
    this.worker.on(event, data => listener({ data }));
  }
  postMessage(...args) {
    this.worker.postMessage(...args);
  }
  terminate() {
    return this.worker.terminate();
  }
}

class NodeBacking extends TranslatorBacking {
  async loadModelRegistery() {
    const entries = await modelFile(this.options.cacheDir, 'registry.json', async () => {
      const response = await fetch(this.registryUrl, { signal: AbortSignal.timeout(this.downloadTimeout) });
      if (!response.ok) throw new Error('Bergamot registry unavailable');
      const registry = await response.json();
      if (!registry.enru) throw new Error('Bergamot EN–RU model unavailable');
      return JSON.stringify([{ from: 'en', to: 'ru', files: registry.enru }]);
    });
    return JSON.parse(entries);
  }

  async fetch(url, checksum, options) {
    const filename = createHash('sha256').update(url).digest('hex');
    const bytes = await modelFile(this.options.cacheDir, filename, async () => {
      const data = Buffer.from(await super.fetch(url, checksum, options));
      if (checksum && createHash('sha256').update(data).digest('hex') !== checksum.toLowerCase()) {
        throw new Error('Bergamot model checksum mismatch');
      }
      return data;
    });
    return Uint8Array.from(bytes).buffer;
  }

  loadWorker() {
    const original = globalThis.Worker;
    try {
      // The library constructs its worker synchronously before its first await.
      globalThis.Worker = BrowserWorker;
      return super.loadWorker();
    } finally {
      globalThis.Worker = original;
    }
  }
}

export function createCatalogTranslator() {
  const options = { workers: 1, downloadTimeout: 20_000, batchSize: 24, cacheDir: process.env.SHOP_TRANSLATION_CACHE };
  const engine = new BatchTranslator(options, new NodeBacking(options));
  return {
    async translate(texts) {
      const results = await Promise.all(texts.map(text => engine.translate({ from: 'en', to: 'ru', text })));
      return results.map(result => result.target.text.trim());
    },
    close: () => engine.delete(),
  };
}
