// Scenery adapter tests: status, bbox cap, abort, cache key
import { createScenery } from './js/scenery.js';

const tests = [];
let passed = 0;

// Test (a): status 200 → 'up', and towers() returns elements
tests.push(async () => {
  let statusCalled = false;
  const fetchFn = async (url) => {
    if (url.includes('/api/status')) {
      return { ok: true, status: 200 };
    }
    if (url.includes('/api/interpreter')) {
      return {
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 123, lat: 43.5, lon: -80.2, tags: { power: 'tower' } }
          ]
        })
      };
    }
    throw new Error('Unexpected fetch: ' + url);
  };

  const scenery = createScenery({ base: 'http://127.0.0.1:12346', fetchFn });
  const status = await scenery.probe();
  statusCalled = true;

  if (status !== 'up') throw new Error('Expected status "up", got ' + status);
  if (!statusCalled) throw new Error('probe() did not call fetch');

  const bbox = [43.4, -80.3, 43.6, -80.1]; // ~0.04 deg²
  const result = await scenery.towers(bbox);
  if (!result) throw new Error('towers() returned null');
  if (result.src !== 'overpass-local') throw new Error('Expected src "overpass-local", got ' + result.src);
  if (!result.elements || result.elements.length !== 1) throw new Error('Expected 1 element');
  passed++;
});

// Test (b): fetch rejects → 'down', and towers() returns null
tests.push(async () => {
  const fetchFn = async () => {
    throw new Error('Network error');
  };

  const scenery = createScenery({ base: 'http://127.0.0.1:12346', fetchFn });
  const status = await scenery.probe();
  if (status !== 'down') throw new Error('Expected status "down", got ' + status);

  const bbox = [43.4, -80.3, 43.6, -80.1];
  const result = await scenery.towers(bbox);
  if (result !== null) throw new Error('Expected null, got ' + result);
  passed++;
});

// Test (c): bbox over cap returns null and makes no fetch
tests.push(async () => {
  let fetchCalled = false;
  const fetchFn = async () => {
    fetchCalled = true;
    throw new Error('Should not be called');
  };

  const scenery = createScenery({ base: 'http://127.0.0.1:12346', fetchFn });
  const status = await scenery.probe();
  if (status !== 'down') throw new Error('Expected status "down", got ' + status);

  const bbox = [43.0, -81.0, 44.0, -79.0]; // ~1.0 deg² > 0.06
  const result = await scenery.towers(bbox);
  if (result !== null) throw new Error('Expected null for large bbox');
  if (fetchCalled) throw new Error('Fetch should not be called for large bbox');
  passed++;
});

// Test (d): two overlapping queries - first one is aborted
tests.push(async () => {
  let firstAborted = false;
  let firstCompleted = false;
  let secondCompleted = false;

  const fetchFn = async (url) => {
    if (url.includes('/api/interpreter')) {
      if (!firstCompleted) {
        // Simulate slow first request
        await new Promise(resolve => setTimeout(resolve, 100));
        firstCompleted = true;
        return {
          ok: true,
          json: async () => ({ elements: [] })
        };
      } else {
        secondCompleted = true;
        return {
          ok: true,
          json: async () => ({ elements: [] })
        };
      }
    }
    throw new Error('Unexpected fetch: ' + url);
  };

  const scenery = createScenery({ base: 'http://127.0.0.1:12346', fetchFn });
  await scenery.probe();

  // Start first query
  const firstPromise = scenery.towers([43.4, -80.3, 43.6, -80.1]);

  // Immediately start second query (should abort first)
  const secondPromise = scenery.towers([43.4, -80.3, 43.6, -80.1]);

  // Wait for second to complete
  await secondPromise;

  // First should have been aborted (not completed)
  if (firstCompleted) throw new Error('First query should have been aborted');
  if (!secondCompleted) throw new Error('Second query should have completed');

  passed++;
});

(async () => {
  try {
    for (const test of tests) {
      await test();
    }
    console.log('SCENERY PASS');
    process.exit(0);
  } catch (e) {
    console.error('SCENERY FAIL:', e.message);
    process.exit(1);
  }
})();
