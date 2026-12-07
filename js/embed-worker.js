// Runs the sentence-embedding model off the main thread so typing never stutters.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';

env.allowLocalModels = false;
const MODEL = 'Xenova/all-MiniLM-L6-v2';
let extractor = null;

async function load() {
  if (!extractor) {
    extractor = await pipeline('feature-extraction', MODEL, {
      dtype: 'q8',
      progress_callback: (p) => self.postMessage({ type: 'progress', p })
    });
  }
  return extractor;
}

self.onmessage = async (e) => {
  const { id, type, texts } = e.data;
  try {
    const ex = await load();
    if (type === 'init') { self.postMessage({ id, ok: true }); return; }
    const out = await ex(texts, { pooling: 'mean', normalize: true });
    const data = new Float32Array(out.data);
    self.postMessage({ id, ok: true, data, dims: out.dims }, [data.buffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
