/** Persistent IndexedDB tile cache for map tiles (Esri imagery + AWS terrain).
 * Keys: v1:esri:{z}/{y}/{x}, v1:terrarium:{z}/{x}/{y}
 * Cap: 16 GB (effective cap = min(16 GB, 0.8 * quota)), LRU eviction.
 * Esri: browser cache only (max age 30 days), terrarium: persistent.
 * Cooldown: 3 consecutive network failures per host → 60 s pause.
 */
const V = 'v1';
const CAP = 16 * 2 ** 30; // 16 GB
const DB_NAME = 'hydro-lines-mapcache';
const STORE_NAME = 'tiles';
const INDEX_NAME = 't';
const MAX_CONCURRENT = 8;
const COOLDOWN_SECONDS = 60;
const MAX_AGE_DAYS = 30;
const SOFT_CAP_ESRI = 2 * 2 ** 30; // 2 GiB for Esri tiles

// Allowlist: hosts that may be cached
const ALLOWLIST = [
  'services.arcgisonline.com',
  's3.amazonaws.com/elevation-tiles-prod/',
  'elevation-tiles-prod.s3.amazonaws.com',
  'tile.openstreetmap.org',
  'overpass-api.de',
  'overpass.kumi.systems',
  '127.0.0.1:12346'
];

// Denylist: hosts that must NOT be cached
const DENYLIST = [
  'virtualearth.net',
  'bing.com',
  'api.cesium.com',
  'assets.ion.cesium.com',
  'tile.googleapis.com'
];

// Host cooldown tracker
const cooldowns = new Map();
const hostOf = url => {
  try {
    const u = new URL(url);
    return u.hostname + (u.port ? ':' + u.port : '');
  } catch {
    return '';
  }
};

// Check if a URL is cacheable
export function cacheable(url) {
  const host = hostOf(url);
  if (!host) return false;
  if (DENYLIST.some(d => host.includes(d))) return false;
  return ALLOWLIST.some(a => host.includes(a));
}

// Check if host is in cooldown
export function isCooldown(host) {
  const entry = cooldowns.get(host);
  if (!entry) return false;
  if (Date.now() - entry.start > COOLDOWN_SECONDS * 1000) {
    cooldowns.delete(host);
    return false;
  }
  return true;
}

// Mark host as failed
export function markFailed(host) {
  const entry = cooldowns.get(host) || { count: 0, start: Date.now() };
  entry.count++;
  if (entry.count >= 3) {
    entry.start = Date.now();
  }
  cooldowns.set(host, entry);
}

// Reset cooldown on success
export function resetCooldown(host) {
  cooldowns.delete(host);
}

// LRU eviction helper
export function pickForEviction(entries, targetBytes) {
  // Sort by t (last used time) ascending
  const sorted = [...entries].sort((a, b) => a.t - b.t);
  let total = 0;
  for (const e of entries) total += e.size;
  const toRemove = [];
  let removed = 0;
  for (const e of sorted) {
    toRemove.push(e.key);
    removed += e.size;
    if (total - removed <= targetBytes) break;
  }
  return toRemove;
}

// Database connection
let dbPromise = null;
const getDB = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onerror = () => resolve(null);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex(INDEX_NAME, 't', { unique: false });
        }
      };
    });
  }
  return dbPromise;
};

// Clean up old version keys
const cleanupOldVersions = async () => {
  const db = await getDB();
  if (!db) return;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  const cursor = await store.openCursor();
  const toDelete = [];
  while (cursor) {
    if (!cursor.value.key.startsWith(V + ':')) {
      toDelete.push(cursor.value.key);
    }
    cursor = await cursor.continue();
  }
  for (const key of toDelete) {
    await store.delete(key);
  }
};

// Check and request persistence
export async function askPersist() {
  if (typeof navigator === 'undefined' || !navigator.storage) return false;
  const persisted = await navigator.storage.persisted();
  if (!persisted) {
    try {
      await navigator.storage.persist();
    } catch (e) {
      // Ignore errors
    }
  }
  return await navigator.storage.persisted();
}

// Get storage estimate
const getEstimate = async () => {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { quota: CAP, usage: 0 };
  }
  try {
    const estimate = await navigator.storage.estimate();
    return {
      quota: Math.min(CAP, estimate.quota),
      usage: estimate.usage
    };
  } catch (e) {
    return { quota: CAP, usage: 0 };
  }
};

// Effective cap (80% of quota)
const getEffectiveCap = async () => {
  const { quota } = await getEstimate();
  return Math.floor(quota * 0.8);
};

// Cache stats
let statsCache = null;
let statsCacheTime = 0;
export async function stats() {
  const now = Date.now();
  if (statsCache && now - statsCacheTime < 10000) {
    return statsCache;
  }

  const db = await getDB();
  if (!db) {
    statsCache = { bytes: 0, count: 0, cap: CAP, persisted: false, version: V };
    statsCacheTime = now;
    return statsCache;
  }

  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);
  const count = await new Promise((resolve) => {
    store.count().onsuccess = () => resolve(store.count().result);
  });

  let bytes = 0;
  try {
    const estimate = await getEstimate();
    bytes = estimate.usage;
  } catch (e) {
    // Fallback to cursor sum
    const cursor = await store.openCursor();
    while (cursor) {
      bytes += cursor.value.size || 0;
      cursor = await cursor.continue();
    }
  }

  const persisted = typeof navigator !== 'undefined' && navigator.storage
    ? await navigator.storage.persisted()
    : false;

  statsCache = { bytes, count, cap: CAP, persisted, version: V };
  statsCacheTime = now;
  return statsCache;
}

// Clear cache
export async function clear() {
  const db = await getDB();
  if (!db) return;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  await new Promise((resolve, reject) => {
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = resolve;
    tx.onerror = reject;
  });
  statsCache = null;
}

// Fetch with concurrency limit
const fetchQueue = [];
let fetching = 0;
const processQueue = async () => {
  if (fetching >= MAX_CONCURRENT || fetchQueue.length === 0) return;
  fetching++;
  const { url, resolve, reject } = fetchQueue.shift();
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.status);
    const blob = await response.blob();
    resolve(blob);
  } catch (e) {
    reject(e);
  } finally {
    fetching--;
    setTimeout(processQueue, 0);
  }
};

// Main cachedBlob function
export async function cachedBlob(url, key) {
  // Check cacheability
  if (!cacheable(url)) {
    return fetch(url).then(r => {
      if (!r.ok) throw new Error(r.status);
      return r.blob();
    });
  }

  // Check cooldown
  const host = hostOf(url);
  if (isCooldown(host)) {
    throw new Error('Host in cooldown');
  }

  // Try to read from cache first
  const db = await getDB();
  if (db) {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      await new Promise((resolve) => req.onsuccess = resolve);
      if (req.result) {
        // Check max age for Esri tiles
        const isEsri = key.startsWith(V + ':esri:');
        const age = (Date.now() - req.result.t) / (1000 * 60 * 60 * 24);
        if (isEsri && age > MAX_AGE_DAYS) {
          // Stale, but return it anyway
        } else {
          // Update last used time if older than 1 hour
          if (Date.now() - req.result.t > 3600000) {
            const updateTx = db.transaction(STORE_NAME, 'readwrite');
            const updateStore = updateTx.objectStore(STORE_NAME);
            req.result.t = Date.now();
            await new Promise((resolve) => {
              updateStore.put(req.result).onsuccess = resolve;
            });
          }
          return req.result.blob;
        }
      }
    } catch (e) {
      // Cache read error, fall through to network
    }
  }

  // Network fetch
  const promise = new Promise((resolve, reject) => {
    fetchQueue.push({ url, resolve, reject });
    setTimeout(processQueue, 0);
  });

  try {
    const blob = await promise;
    resetCooldown(host);

    // Store in cache
    if (db && blob.size > 0) {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const record = {
          key,
          t: Date.now(),
          size: blob.size,
          blob
        };
        await new Promise((resolve) => {
          store.put(record).onsuccess = resolve;
        });

        // Evict if over cap (every 50 puts)
        static let putCount = 0;
        putCount++;
        if (putCount % 50 === 0) {
          await evictIfNeeded();
        }
      } catch (e) {
        // Ignore storage errors
      }
    }

    return blob;
  } catch (e) {
    markFailed(host);
    throw e;
  }
}

// Evict tiles if over capacity
const evictIfNeeded = async () => {
  const { quota, usage } = await getEstimate();
  const effectiveCap = Math.floor(quota * 0.8);
  if (usage <= effectiveCap * 0.95) return;

  const db = await getDB();
  if (!db) return;

  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  const index = store.index(INDEX_NAME);
  const cursor = await index.openCursor();
  const toDelete = [];
  let totalSize = 0;
  let deletedSize = 0;

  // First pass: collect all entries and total size
  while (cursor) {
    totalSize += cursor.value.size || 0;
    cursor = await cursor.continue();
  }

  // Second pass: delete oldest until under cap
  const target = effectiveCap * 0.95;
  const cursor2 = await index.openCursor();
  while (cursor2 && totalSize - deletedSize > target) {
    toDelete.push(cursor2.value.key);
    deletedSize += cursor2.value.size || 0;
    cursor2 = await cursor2.continue();
    if (toDelete.length >= 500) {
      // Batch delete
      for (const key of toDelete) {
        await store.delete(key);
      }
      toDelete.length = 0;
    }
  }

  // Delete remaining
  for (const key of toDelete) {
    await store.delete(key);
  }
};

// Initialize
const init = async () => {
  await getDB();
  await cleanupOldVersions();
  await askPersist();
  // Try to persist on first pointerdown
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', async () => {
      await askPersist();
    }, { once: true });
  }
};

// Initialize on module load
init().catch(() => {});

// Export default object
export default {
  cachedBlob,
  cacheable,
  stats,
  clear,
  askPersist,
  V,
  CAP,
  pickForEviction,
  isCooldown,
  markFailed,
  resetCooldown
};
