// Arama işlerinin yürütülmesi (Swift çekirdeğindeki SearchRunner ile aynı kurallar):
// - Kaynak başına en fazla PER_PROVIDER eşzamanlı istek (bir site 5 kategoriyle 5 kez dövülmez)
// - Kısa süreli önbellek: aynı kaynağa aynı sorgu birkaç dakika içinde tekrar gitmez
// - Kaynak başına ölçüm: süre, sonuç sayısı, hata

export const PER_PROVIDER = 2;
export const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 150;

export function jobKey(job) {
  return `${job.provider.id}|${job.query.terms.join(' ')}`;
}

export function cacheKey(job) {
  return `${jobKey(job)}|${job.query.sort}|${job.query.page}`;
}

/** Süreli, boyutu sınırlı önbellek (en eski kayıt önce silinir). */
export class SearchCache {
  constructor({ ttl = CACHE_TTL_MS, max = CACHE_MAX, now = () => Date.now() } = {}) {
    this.ttl = ttl; this.max = max; this.now = now; this.map = new Map();
  }
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > this.ttl) { this.map.delete(key); return undefined; }
    return hit.value;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { at: this.now(), value });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  clear() { this.map.clear(); }
}

/**
 * İşleri çalıştırır. Her iş için { videos, error, ms, cached } döndürür (iş sırasıyla).
 * Bir kaynağın hatası diğerlerini durdurmaz. `signal` iptal edilirse bekleyen işler başlamaz.
 */
export async function runJobs(jobs, { run, cache = null, signal = null, perProvider = PER_PROVIDER, now = () => performance.now(), onResult = null }) {
  const results = new Array(jobs.length);
  const byProvider = new Map();
  jobs.forEach((job, i) => {
    const hit = cache?.get(cacheKey(job));
    if (hit) { results[i] = { videos: hit, error: null, ms: 0, cached: true }; onResult?.(i, results[i]); return; }
    if (!byProvider.has(job.provider.id)) byProvider.set(job.provider.id, []);
    byProvider.get(job.provider.id).push(i);
  });

  const worker = async (queue) => {
    while (queue.length) {
      const i = queue.shift();
      if (signal?.aborted) { results[i] = { videos: [], error: null, ms: 0, cancelled: true }; continue; }
      // Her iş bitince haber verilir: arayüz hangi kaynağın beklendiğini canlı gösterebilsin.
      const start = now();
      try {
        const videos = await run(jobs[i], signal);
        results[i] = { videos, error: null, ms: Math.round(now() - start), cached: false };
        cache?.set(cacheKey(jobs[i]), videos);
      } catch (error) {
        results[i] = { videos: [], error, ms: Math.round(now() - start), cached: false, cancelled: !!signal?.aborted };
      }
      if (!signal?.aborted) onResult?.(i, results[i]);
    }
  };
  const pools = [];
  for (const queue of byProvider.values()) {
    for (let k = 0; k < Math.min(perProvider, queue.length); k++) pools.push(worker(queue));
  }
  await Promise.all(pools);
  return results;
}
