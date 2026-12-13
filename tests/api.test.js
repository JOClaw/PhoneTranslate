import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { testConnection, translateText } from '../js/api.js';

const originalFetch = globalThis.fetch;

const GEMINI_CONFIG = {
  provider: 'gemini',
  name: 'Google Gemini',
  apiKey: 'AIza-secret-test-key',
  model: 'gemini-3.7-flash',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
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
