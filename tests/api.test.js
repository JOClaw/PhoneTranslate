import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { listModels, testConnection, translateImage, translateText } from '../js/api.js';

const originalFetch = globalThis.fetch;
const originalSetTimeout = globalThis.setTimeout;

const GEMINI_CONFIG = {
  provider: 'gemini',
  name: 'Google Gemini',
  apiKey: 'AIza-secret-test-key',
  model: 'gemini-3.7-flash',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
};

const OPENAI_CONFIG = {
  provider: 'openai',
  name: 'OpenAI',
  apiKey: 'sk-secret-test-key',
  model: 'gpt-4.1-mini',
  baseUrl: 'https://api.openai.com/v1',
};

const SAMPLE_IMAGE = {
  mimeType: 'image/jpeg',
  base64: 'AAAA',
};

function makeJsonResponse(body, status = 200) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return text;
    },
  };
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.setTimeout = originalSetTimeout;
});

describe('M2: Gemini API key sent in header instead of URL query', () => {
  it('sends x-goog-api-key header and omits key from endpoint URL', async () => {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return makeJsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    detectedLanguage: '繁體中文',
                    translatedText: 'こんにちは',
                    pronunciation: 'Konnichiwa',
                    notes: '',
                  }),
                },
              ],
            },
          },
        ],
      });
    };

    const result = await translateText({
      text: '你好',
      sourceLang: 'zh-TW',
      targetLang: 'ja',
      config: GEMINI_CONFIG,
    });

    assert.equal(result.translatedText, 'こんにちは');
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.7-flash:generateContent'
    );
    assert.equal(calls[0].url.includes('key='), false);
    assert.equal(calls[0].url.includes(GEMINI_CONFIG.apiKey), false);
    assert.equal(calls[0].options.headers['x-goog-api-key'], GEMINI_CONFIG.apiKey);
  });

  it('keeps x-goog-api-key header and clean URL on schema fallback retry', async () => {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      if (calls.length === 1) {
        return makeJsonResponse(
          { error: { message: 'Unknown field responseSchema' } },
          400
        );
      }
      return makeJsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: { parts: [{ text: JSON.stringify({ ok: true }) }] },
          },
        ],
      });
    };

    const res = await testConnection(GEMINI_CONFIG);

    assert.equal(res.ok, true);
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(call.url.includes('key='), false);
      assert.equal(call.options.headers['x-goog-api-key'], GEMINI_CONFIG.apiKey);
    }
  });
});

describe('M4: fetch timeouts for text and image requests', () => {
  it('passes an AbortSignal and uses 60s timeout for text and 120s timeout for image requests', async () => {
    const observedTimeouts = [];
    const observedSignals = [];

    globalThis.setTimeout = (fn, delay, ...args) => {
      observedTimeouts.push(delay);
      return originalSetTimeout(fn, delay, ...args);
    };

    globalThis.fetch = async (url, options) => {
      observedSignals.push(options?.signal);
      if (url.includes('generativelanguage')) {
        return makeJsonResponse({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detectedLanguage: '繁體中文',
                      translatedText: 'Hello',
                      pronunciation: '',
                      notes: '',
                      sceneType: '餐廳菜單',
                      summary: '',
                      sections: [],
                      fullText: 'Hello',
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      return makeJsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                detectedLanguage: '繁體中文',
                translatedText: 'Hello',
                pronunciation: '',
                notes: '',
                sceneType: '餐廳菜單',
                summary: '',
                sections: [],
                fullText: 'Hello',
              }),
            },
          },
        ],
      });
    };

    await translateText({ text: '你好', sourceLang: 'zh-TW', targetLang: 'en', config: GEMINI_CONFIG });
    await translateImage({ image: SAMPLE_IMAGE, sourceLang: 'ja', targetLang: 'zh-TW', structured: true, config: GEMINI_CONFIG });
    await translateText({ text: '你好', sourceLang: 'zh-TW', targetLang: 'en', config: OPENAI_CONFIG });
    await translateImage({ image: SAMPLE_IMAGE, sourceLang: 'ja', targetLang: 'zh-TW', structured: true, config: OPENAI_CONFIG });

    assert.equal(observedSignals.length, 4);
    for (const signal of observedSignals) {
      assert.ok(signal instanceof AbortSignal, 'fetch must receive an AbortSignal');
    }
    assert.deepEqual(observedTimeouts, [60_000, 120_000, 60_000, 120_000]);
  });

  it('aborts hanging Gemini request and throws Traditional Chinese timeout error', async () => {
    globalThis.fetch = (_url, options) => {
      if (!options?.signal) {
        return Promise.reject(new Error('Missing AbortSignal in fetch call'));
      }
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(options.signal.reason || new DOMException('Aborted', 'AbortError'));
        });
      });
    };

    await assert.rejects(
      () =>
        translateText({
          text: '你好',
          sourceLang: 'zh-TW',
          targetLang: 'en',
          config: GEMINI_CONFIG,
          timeoutMs: 25,
        }),
      /Google Gemini API 連線逾時/
    );
  });

  it('aborts hanging OpenAI request and throws Traditional Chinese timeout error', async () => {
    globalThis.fetch = (_url, options) => {
      if (!options?.signal) {
        return Promise.reject(new Error('Missing AbortSignal in fetch call'));
      }
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(options.signal.reason || new DOMException('Aborted', 'AbortError'));
        });
      });
    };

    await assert.rejects(
      () =>
        translateImage({
          image: SAMPLE_IMAGE,
          sourceLang: 'ja',
          targetLang: 'zh-TW',
          structured: true,
          config: OPENAI_CONFIG,
          timeoutMs: 25,
        }),
      /OpenAI API 連線逾時/
    );
  });

  it('preserves network error message when fetch fails for non-timeout reasons', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };

    await assert.rejects(
      () =>
        translateText({
          text: '你好',
          sourceLang: 'zh-TW',
          targetLang: 'en',
          config: GEMINI_CONFIG,
        }),
      /無法連線至 Google Gemini API/
    );
  });
});

describe('M5: detect truncated LLM responses', () => {
  it('reports truncation for Gemini finishReason MAX_TOKENS even with partial output', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse({
        candidates: [
          {
            finishReason: 'MAX_TOKENS',
            content: {
              parts: [{ text: '{"detectedLanguage":"日文","translatedText":"半截內容' }],
            },
          },
        ],
      });

    await assert.rejects(
      () =>
        translateText({
          text: '長文本',
          sourceLang: 'ja',
          targetLang: 'zh-TW',
          config: GEMINI_CONFIG,
        }),
      /內容過長被截斷，請改用純文字模式或裁切圖片/
    );
  });

  it('reports truncation for Gemini finishReason MAX_TOKENS with empty output', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse({
        candidates: [
          {
            finishReason: 'MAX_TOKENS',
            content: { parts: [] },
          },
        ],
      });

    await assert.rejects(
      () =>
        translateImage({
          image: SAMPLE_IMAGE,
          sourceLang: 'ja',
          targetLang: 'zh-TW',
          structured: true,
          config: GEMINI_CONFIG,
        }),
      /內容過長被截斷，請改用純文字模式或裁切圖片/
    );
  });

  it('reports truncation for OpenAI finish_reason length even with partial output', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse({
        choices: [
          {
            finish_reason: 'length',
            message: {
              content: JSON.stringify({
                detectedLanguage: '日文',
                translatedText: '部分輸出',
                pronunciation: '',
                notes: '',
              }),
            },
          },
        ],
      });

    await assert.rejects(
      () =>
        translateText({
          text: '長文本',
          sourceLang: 'ja',
          targetLang: 'zh-TW',
          config: OPENAI_CONFIG,
        }),
      /內容過長被截斷，請改用純文字模式或裁切圖片/
    );
  });

  it('reports truncation for OpenAI finish_reason length with empty output', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse({
        choices: [
          {
            finish_reason: 'length',
            message: { content: '' },
          },
        ],
      });

    await assert.rejects(
      () =>
        translateImage({
          image: SAMPLE_IMAGE,
          sourceLang: 'ja',
          targetLang: 'zh-TW',
          structured: true,
          config: OPENAI_CONFIG,
        }),
      /內容過長被截斷，請改用純文字模式或裁切圖片/
    );
  });
});

describe('M6: handle non-JSON 200 API responses gracefully', () => {
  it('turns HTML 200 response from Gemini endpoint into a Traditional Chinese error', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse('<!DOCTYPE html><html><body>Proxy Page</body></html>', 200);

    await assert.rejects(
      () =>
        translateText({
          text: '你好',
          sourceLang: 'zh-TW',
          targetLang: 'en',
          config: GEMINI_CONFIG,
        }),
      (err) => {
        assert.equal(err instanceof SyntaxError, false);
        assert.match(err.message, /伺服器回應不是有效的 JSON.*Base URL/);
        return true;
      }
    );
  });

  it('turns HTML 200 response from OpenAI endpoint into a Traditional Chinese error', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse('<html><body>Unexpected HTML</body></html>', 200);

    await assert.rejects(
      () =>
        translateText({
          text: '你好',
          sourceLang: 'zh-TW',
          targetLang: 'en',
          config: OPENAI_CONFIG,
        }),
      (err) => {
        assert.equal(err instanceof SyntaxError, false);
        assert.match(err.message, /伺服器回應不是有效的 JSON.*Base URL/);
        return true;
      }
    );
  });
});

describe('m2: OpenAI 400 parameter fallback retry loop', () => {
  it('retries across json_schema rejection followed by temperature rejection (up to 3 attempts)', async () => {
    const requestBodies = [];
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      requestBodies.push(body);

      if (requestBodies.length === 1) {
        return makeJsonResponse(
          { error: { message: 'Unsupported response_format type: json_schema' } },
          400
        );
      }
      if (requestBodies.length === 2) {
        return makeJsonResponse(
          { error: { message: 'Unsupported parameter: temperature is not supported for this model' } },
          400
        );
      }
      return makeJsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                detectedLanguage: '繁體中文',
                translatedText: 'Hello',
                pronunciation: '',
                notes: '',
              }),
            },
          },
        ],
      });
    };

    const result = await translateText({
      text: '你好',
      sourceLang: 'zh-TW',
      targetLang: 'en',
      config: OPENAI_CONFIG,
    });

    assert.equal(result.translatedText, 'Hello');
    assert.equal(requestBodies.length, 3);
    assert.equal(requestBodies[0].response_format.type, 'json_schema');
    assert.equal(requestBodies[0].temperature, 0.15);
    assert.equal(requestBodies[1].response_format.type, 'json_object');
    assert.equal(requestBodies[1].temperature, 0.15);
    assert.equal(requestBodies[2].response_format.type, 'json_object');
    assert.equal('temperature' in requestBodies[2], false);
    assert.equal('frequency_penalty' in requestBodies[2], false);
  });

  it('retries across temperature rejection followed by json_schema rejection', async () => {
    const requestBodies = [];
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      requestBodies.push(body);

      if (requestBodies.length === 1) {
        return makeJsonResponse(
          { error: { message: 'Unsupported parameter: frequency_penalty' } },
          400
        );
      }
      if (requestBodies.length === 2) {
        return makeJsonResponse(
          { error: { message: 'Invalid json_schema in response_format' } },
          400
        );
      }
      return makeJsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: JSON.stringify({ ok: true }) },
          },
        ],
      });
    };

    const res = await testConnection(OPENAI_CONFIG);

    assert.equal(res.ok, true);
    assert.equal(requestBodies.length, 3);
    assert.equal('temperature' in requestBodies[1], false);
    assert.equal(requestBodies[1].response_format.type, 'json_schema');
    assert.equal('temperature' in requestBodies[2], false);
    assert.equal(requestBodies[2].response_format.type, 'json_object');
  });

  it('stops retrying when no more fallback options can be disabled', async () => {
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts += 1;
      return makeJsonResponse(
        { error: { message: 'response_format is not supported at all' } },
        400
      );
    };

    await assert.rejects(() => testConnection(OPENAI_CONFIG), /OpenAI API 錯誤（HTTP 400）/);
    // Attempt 1 disables json_schema; attempt 2 still fails with response_format, nothing left to disable
    assert.equal(attempts, 2);
  });
});

describe('m3: collapseRepeatedLines preserves legitimate repeats and collapses degeneration loops', () => {
  function mockImageFullText(fullText) {
    globalThis.fetch = async () =>
      makeJsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    detectedLanguage: '日文',
                    sceneType: '餐廳菜單',
                    summary: '',
                    sections: [],
                    fullText,
                  }),
                },
              ],
            },
          },
        ],
      });
  }

  it('preserves up to 3 consecutive identical lines such as repeated prices', async () => {
    mockImageFullText('¥500\n¥500\n¥500');

    const result = await translateImage({
      image: SAMPLE_IMAGE,
      sourceLang: 'ja',
      targetLang: 'zh-TW',
      structured: false,
      config: GEMINI_CONFIG,
    });

    assert.equal(result.fullText, '¥500\n¥500\n¥500');
  });

  it('resets consecutive repeat count across blank lines', async () => {
    mockImageFullText('¥500\n¥500\n\n¥500\n¥500');

    const result = await translateImage({
      image: SAMPLE_IMAGE,
      sourceLang: 'ja',
      targetLang: 'zh-TW',
      structured: false,
      config: GEMINI_CONFIG,
    });

    assert.equal(result.fullText, '¥500\n¥500\n\n¥500\n¥500');
  });

  it('collapses degeneration loops of 4 or more consecutive identical lines down to 1', async () => {
    mockImageFullText('標題\n招牌拉麵\n招牌拉麵\n招牌拉麵\n招牌拉麵\n招牌拉麵\n結尾');

    const result = await translateImage({
      image: SAMPLE_IMAGE,
      sourceLang: 'ja',
      targetLang: 'zh-TW',
      structured: false,
      config: GEMINI_CONFIG,
    });

    assert.equal(result.fullText, '標題\n招牌拉麵\n結尾');
  });
});

describe('listModels: automatic model detection for Gemini and OpenAI', () => {
  it('fetches paginated Gemini models via x-goog-api-key header, filters, and sorts without leaking key in URL', async () => {
    const calls = [];
    const mockFetch = async (url, options) => {
      calls.push({ url, options });
      if (!url.includes('pageToken=')) {
        return makeJsonResponse({
          models: [
            {
              name: 'models/embedding-001',
              displayName: 'Embedding',
              supportedGenerationMethods: ['embedContent'],
            },
            {
              name: 'models/gemini-2.5-flash-preview-tts',
              displayName: 'Gemini 2.5 Flash TTS',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.0-flash',
              displayName: 'Gemini 2.0 Flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
          nextPageToken: 'PAGE_2',
        });
      }
      return makeJsonResponse({
        models: [
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            supportedGenerationMethods: ['generateContent', 'countTokens'],
          },
          {
            name: 'models/gemini-2.5-pro',
            displayName: 'Gemini 2.5 Pro',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      });
    };

    const models = await listModels(GEMINI_CONFIG, { fetchImpl: mockFetch });

    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(call.options.method, 'GET');
      assert.equal(call.options.headers['x-goog-api-key'], GEMINI_CONFIG.apiKey);
      assert.equal(call.url.includes('key='), false);
      assert.equal(call.url.includes(GEMINI_CONFIG.apiKey), false);
    }
    assert.match(calls[1].url, /pageToken=PAGE_2/);
    assert.deepEqual(
      models.map((m) => m.id),
      ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro']
    );
  });

  it('fetches OpenAI models via Bearer header, filters non-chat models, and sorts', async () => {
    const calls = [];
    const mockFetch = async (url, options) => {
      calls.push({ url, options });
      return makeJsonResponse({
        object: 'list',
        data: [
          { id: 'whisper-1', owned_by: 'openai' },
          { id: 'text-embedding-3-large', owned_by: 'openai' },
          { id: 'gpt-4o-realtime-preview', owned_by: 'openai' },
          { id: 'gpt-5.4', owned_by: 'openai' },
          { id: 'gpt-4.1-mini', owned_by: 'openai' },
        ],
      });
    };

    const models = await listModels(OPENAI_CONFIG, { fetchImpl: mockFetch });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.openai.com/v1/models');
    assert.equal(calls[0].options.headers.Authorization, `Bearer ${OPENAI_CONFIG.apiKey}`);
    assert.deepEqual(
      models.map((m) => m.id),
      ['gpt-4.1-mini', 'gpt-5.4']
    );
  });

  it('returns empty array when API returns no usable models', async () => {
    const emptyGemini = await listModels(GEMINI_CONFIG, {
      fetchImpl: async () =>
        makeJsonResponse({
          models: [
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
    });
    assert.deepEqual(emptyGemini, []);

    const emptyOpenAI = await listModels(OPENAI_CONFIG, {
      fetchImpl: async () => makeJsonResponse({ data: [] }),
    });
    assert.deepEqual(emptyOpenAI, []);
  });

  it('rejects missing API key without calling fetch', async () => {
    let called = false;
    await assert.rejects(
      () =>
        listModels(
          { ...GEMINI_CONFIG, apiKey: '   ' },
          {
            fetchImpl: async () => {
              called = true;
              return makeJsonResponse({ models: [] });
            },
          }
        ),
      /請先輸入 API Key/
    );
    assert.equal(called, false);
  });

  it('handles HTTP errors, network errors, timeouts, and HTML 200 without leaking API key', async () => {
    // 401 invalid key
    await assert.rejects(
      () =>
        listModels(GEMINI_CONFIG, {
          fetchImpl: async () =>
            makeJsonResponse({ error: { message: `Invalid key: ${GEMINI_CONFIG.apiKey}` } }, 401),
        }),
      (err) => {
        assert.match(err.message, /API Key 無效或沒有權限/);
        assert.equal(err.message.includes(GEMINI_CONFIG.apiKey), false);
        return true;
      }
    );

    // 500 server error that echoes API key in upstream body must redact key
    await assert.rejects(
      () =>
        listModels(OPENAI_CONFIG, {
          fetchImpl: async () =>
            makeJsonResponse({ error: { message: `Upstream failed for ${OPENAI_CONFIG.apiKey}` } }, 500),
        }),
      (err) => {
        assert.match(err.message, /HTTP 500/);
        assert.equal(err.message.includes(OPENAI_CONFIG.apiKey), false);
        return true;
      }
    );

    // 404 bad Base URL for model list
    await assert.rejects(
      () =>
        listModels(GEMINI_CONFIG, {
          fetchImpl: async () => makeJsonResponse({ error: { message: 'Not found' } }, 404),
        }),
      /找不到 Google Gemini 模型清單端點/
    );

    // Non-JSON 200 HTML response
    await assert.rejects(
      () =>
        listModels(OPENAI_CONFIG, {
          fetchImpl: async () => makeJsonResponse('<html>Proxy Login</html>', 200),
        }),
      /伺服器回應不是有效的 JSON/
    );

    // Network failure
    await assert.rejects(
      () =>
        listModels(GEMINI_CONFIG, {
          fetchImpl: async () => {
            throw new TypeError('Network down');
          },
        }),
      /無法連線至 Google Gemini API/
    );

    // Timeout
    await assert.rejects(
      () =>
        listModels(GEMINI_CONFIG, {
          timeoutMs: 20,
          fetchImpl: (_url, opts) =>
            new Promise((_resolve, reject) => {
              opts.signal.addEventListener('abort', () => {
                reject(opts.signal.reason || new DOMException('Aborted', 'AbortError'));
              });
            }),
        }),
      /連線逾時/
    );
  });

  it('propagates caller AbortSignal cancellation as AbortError', async () => {
    const controller = new AbortController();
    const promise = listModels(GEMINI_CONFIG, {
      signal: controller.signal,
      fetchImpl: (_url, opts) =>
        new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => {
            reject(opts.signal.reason || new DOMException('Aborted', 'AbortError'));
          });
        }),
    });
    controller.abort();

    await assert.rejects(
      () => promise,
      (err) => err?.name === 'AbortError'
    );
  });

  it('normalizes Gemini models/ prefix in translation endpoint and ignores thought parts', async () => {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return makeJsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { thought: true, text: 'internal reasoning' },
                {
                  text: JSON.stringify({
                    detectedLanguage: '繁體中文',
                    translatedText: 'Hello',
                    pronunciation: '',
                    notes: '',
                  }),
                },
              ],
            },
          },
        ],
      });
    };

    const result = await translateText({
      text: '你好',
      sourceLang: 'zh-TW',
      targetLang: 'en',
      config: { ...GEMINI_CONFIG, model: 'models/gemini-2.5-flash' },
    });

    assert.equal(result.translatedText, 'Hello');
    assert.equal(
      calls[0].url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
    );
  });
});
