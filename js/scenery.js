/** Scenery adapter: local Overpass first, static data fallback.
 *  - probe(): check 127.0.0.1:12346/api/status (1.5 s timeout)
 *  - query(): POST QL with 20 s timeout, cache via HL.mapcache if present
 *  - bbox helpers: towers, lineNodes, generators (cap 0.06 deg²)
 *  - status: 'up'|'down', re-probe at most once per 60 s */
const MAX_BBOX_AREA = 0.06; // deg²
const PROBE_TIMEOUT_MS = 1500;
const QUERY_TIMEOUT_MS = 20000;
const REPROBE_COOLDOWN_MS = 60000;
const MAX_CONCURRENT_QUERIES = 1;

export function createScenery({
  base = 'http://127.0.0.1:12346',
  fetchFn = fetch,
  cache = null,
  now = Date.now
} = {}) {
  let status = 'down';
  let lastProbe = 0;
  let currentQuery = null;
  let currentController = null;

  // Helper to compute bbox area
  const bboxArea = ([s, w, n, e]) => Math.abs((n - s) * (e - w));

  // Probe the Overpass API status
  const probe = async () => {
    const nowMs = now();
    if (nowMs - lastProbe < REPROBE_COOLDOWN_MS) {
      return status;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
      const response = await fetchFn(`${base}/api/status`, {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (response.ok) {
        status = 'up';
      } else {
        status = 'down';
      }
    } catch (e) {
      status = 'down';
    } finally {
      lastProbe = nowMs;
    }

    return status;
  };

  // Generate cache key for a query
  const makeKey = async (ql) => {
    const encoder = new TextEncoder();
    const data = encoder.encode(ql);
    const hashBuffer = await crypto.subtle.digest('SHA-1', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return 'v1:overpass:' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  };

  // Query the Overpass API
  const query = async (ql) => {
    if (status !== 'up') {
      return null;
    }

    // Abort any in-flight query
    if (currentController) {
      currentController.abort();
      currentController = null;
    }

    const controller = new AbortController();
    currentController = controller;
    const timeout = setTimeout(() => controller.abort(), QUERY_TIMEOUT_MS);

    try {
      let response;
      if (cache) {
        const key = await makeKey(ql);
        try {
          const cached = await cache.cachedBlob(`${base}/api/interpreter?data=${encodeURIComponent(ql)}`, key);
          if (cached) {
            const text = await cached.text();
            return JSON.parse(text);
          }
        } catch (e) {
          // Fall through to network fetch
        }
      }

      response = await fetchFn(`${base}/api/interpreter`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: `data=${encodeURIComponent(ql)}`,
        signal: controller.signal
      });

      clearTimeout(timeout);

      if (!response.ok) {
        status = 'down';
        return null;
      }

      const data = await response.json();

      // Cache the result if cache is available
      if (cache) {
        try {
          const key = await makeKey(ql);
          const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
          await cache.cachedBlob(`${base}/api/interpreter?data=${encodeURIComponent(ql)}`, key, blob);
        } catch (e) {
          // Ignore cache errors
        }
      }

      return data;
    } catch (e) {
      status = 'down';
      return null;
    } finally {
      currentController = null;
    }
  };

  // Query towers in bbox
  const towers = async (bbox) => {
    if (!bbox || bbox.length !== 4 || bboxArea(bbox) > MAX_BBOX_AREA) {
      return null;
    }

    const [s, w, n, e] = bbox;
    const ql = `[out:json][timeout:15];
      (
        node[power~"^(tower|pole|portal)$"](${s},${w},${n},${e});
      );
      out tags qt;`;
    const result = await query(ql);
    return result ? { src: 'overpass-local', osm_base: base, elements: result.elements } : null;
  };

  // Query line nodes in bbox
  const lineNodes = async (bbox) => {
    if (!bbox || bbox.length !== 4 || bboxArea(bbox) > MAX_BBOX_AREA) {
      return null;
    }

    const [s, w, n, e] = bbox;
    const ql = `[out:json][timeout:15];
      (
        node[line_management](${s},${w},${n},${e});
      );
      out tags center qt;`;
    const result = await query(ql);
    return result ? { src: 'overpass-local', osm_base: base, elements: result.elements } : null;
  };

  // Query generators in bbox
  const generators = async (bbox) => {
    if (!bbox || bbox.length !== 4 || bboxArea(bbox) > MAX_BBOX_AREA) {
      return null;
    }

    const [s, w, n, e] = bbox;
    const ql = `[out:json][timeout:15];
      (
        nwr[power~"^(plant|generator)$"](${s},${w},${n},${e});
      );
      out tags qt;`;
    const result = await query(ql);
    return result ? { src: 'overpass-local', osm_base: base, elements: result.elements } : null;
  };

  return {
    status: () => status,
    probe,
    query,
    towers,
    lineNodes,
    generators
  };
}
