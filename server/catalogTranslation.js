const cache = new Map();
let model;
let queue = Promise.resolve();
let retryAt = 0;
let pending = 0;

export async function translateImportedCatalog(texts) {
  if (pending >= 6 || Date.now() < retryAt) return null;
  pending++;
  const job = queue.then(async () => {
    const missing = [...new Set(texts.filter(value => !cache.has(value)))];
    if (missing.length) {
      let timer;
      model ??= await import('./translation/bergamot.js').then(({ createCatalogTranslator }) => createCatalogTranslator());
      const translator = model;
      const result = await Promise.race([translator.translate(missing), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Catalog translation timed out')), 22_000);
      })]).catch(error => {
        model = undefined;
        retryAt = Date.now() + 60_000;
        void translator.close();
        throw error;
      }).finally(() => clearTimeout(timer));
      if (!Array.isArray(result) || result.length !== missing.length) return null;
      for (const [index, input] of missing.entries()) {
        const value = result[index];
        if (value) cache.set(input, value);
      }
    }
    const output = texts.map(value => cache.get(value) ?? value);
    while (cache.size > 1024) cache.delete(cache.keys().next().value);
    return output;
  });
  queue = job.catch(() => {});
  try {
    return await job;
  } catch {
    return null;
  } finally {
    pending--;
  }
}
