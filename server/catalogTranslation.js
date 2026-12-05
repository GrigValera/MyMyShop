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
      model ??= import('@huggingface/transformers').then(({ env, pipeline }) => {
        if (process.env.SHOP_TRANSLATION_CACHE) env.cacheDir = process.env.SHOP_TRANSLATION_CACHE;
        return pipeline('translation', 'Xenova/opus-mt-en-ru', {
          dtype: 'q8',
          session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
        });
      }).catch(error => {
        model = undefined;
        retryAt = Date.now() + 60_000;
        throw error;
      });
      const translate = await model;
      const result = await translate(missing, { max_new_tokens: 320, num_beams: 2 });
      if (!Array.isArray(result) || result.length !== missing.length) return null;
      for (const [index, input] of missing.entries()) {
        const value = result[index]?.translation_text;
        if (typeof value === 'string' && value.trim()) cache.set(input, value.trim().replace(/([!?])\1{2,}/g, '$1'));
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
