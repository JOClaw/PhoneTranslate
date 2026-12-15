import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SW_PATH = path.resolve(__dirname, '../sw.js');
const SW_SOURCE = fs.readFileSync(SW_PATH, 'utf8');

function createSwHarness({ cachedEntries = {}, fetchImpl } = {}) {
  const listeners = new Map();
  const cacheStore = new Map(Object.entries(cachedEntries));
  const putCalls = [];

  const selfObj = {
    location: { origin: 'https://phonetranslate.example' },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting() {},
    clients: { claim() {} },
  };

  const sandbox = {
    self: selfObj,
    URL,
    Response,
    fetch: fetchImpl || (async () => {
      throw new TypeError('Offline');
    }),
    caches: {
      async open() {
        return {
          async addAll() {},
          async put(req, res) {
            const key = typeof req === 'string' ? req : req.url;
            putCalls.push({ key, res });
            cacheStore.set(key, res);
          },
        };
      },
      async keys() {
        return [];
      },
      async delete() {
        return true;
      },
      async match(req) {
        const key = typeof req === 'string' ? req : req.url;
        return cacheStore.get(key);
      },
    },
  };

  vm.runInNewContext(SW_SOURCE, sandbox, { filename: SW_PATH });

  async function dispatchFetch(request) {
    const handler = listeners.get('fetch');
    assert.equal(typeof handler, 'function', 'sw.js must register a fetch listener');

    let responded = false;
    let responsePromise = null;
    const event = {
      request,
      respondWith(promise) {
        responded = true;
        responsePromise = promise;
      },
    };

    handler(event);
    if (!responded) {
      return { responded: false, response: undefined };
    }
    const response = await responsePromise;
    return { responded: true, response };
  }

  return { dispatchFetch, putCalls };
}

describe('m7: service worker offline fetch fallbacks', () => {
  it('falls back to cached ./index.html for offline navigation requests on cache miss', async () => {
    const indexResponse = new Response('<html>PhoneTranslate</html>', { status: 200 });
    const { dispatchFetch } = createSwHarness({
      cachedEntries: {
        './index.html': indexResponse,
      },
    });

    const { responded, response } = await dispatchFetch({
      method: 'GET',
      mode: 'navigate',
      url: 'https://phonetranslate.example/unknown-route',
    });

    assert.equal(responded, true);
    assert.equal(response, indexResponse);
  });

  it('returns a 503 Response instead of undefined for offline non-navigation cache misses', async () => {
    const indexResponse = new Response('<html>PhoneTranslate</html>', { status: 200 });
    const { dispatchFetch } = createSwHarness({
      cachedEntries: {
        './index.html': indexResponse,
      },
    });

    const { responded, response } = await dispatchFetch({
      method: 'GET',
      mode: 'cors',
      url: 'https://phonetranslate.example/js/not-cached.js',
    });

    assert.equal(responded, true);
    assert.ok(response instanceof Response, 'respondWith must resolve to a Response instance');
    assert.equal(response.status, 503);
  });

  it('returns a 503 Response when offline navigation misses both request and ./index.html', async () => {
    const { dispatchFetch } = createSwHarness({ cachedEntries: {} });

    const { responded, response } = await dispatchFetch({
      method: 'GET',
      mode: 'navigate',
      url: 'https://phonetranslate.example/offline-page',
    });

    assert.equal(responded, true);
    assert.ok(response instanceof Response, 'respondWith must resolve to a Response instance');
    assert.equal(response.status, 503);
  });

  it('returns the directly cached response when available offline', async () => {
    const assetResponse = new Response('body {}', { status: 200 });
    const url = 'https://phonetranslate.example/css/styles.css';
    const { dispatchFetch } = createSwHarness({
      cachedEntries: { [url]: assetResponse },
    });

    const { responded, response } = await dispatchFetch({
      method: 'GET',
      mode: 'no-cors',
      url,
    });

    assert.equal(responded, true);
    assert.equal(response, assetResponse);
  });

  it('ignores non-GET and cross-origin requests', async () => {
    const { dispatchFetch } = createSwHarness();

    const postRes = await dispatchFetch({
      method: 'POST',
      mode: 'cors',
      url: 'https://phonetranslate.example/api',
    });
    assert.equal(postRes.responded, false);

    const crossOriginRes = await dispatchFetch({
      method: 'GET',
      mode: 'cors',
      url: 'https://api.openai.com/v1/chat/completions',
    });
    assert.equal(crossOriginRes.responded, false);
  });

  it('includes ./js/models.js in APP_SHELL for offline PWA support', () => {
    assert.match(SW_SOURCE, /'\.\/js\/models\.js'/);
  });
});
