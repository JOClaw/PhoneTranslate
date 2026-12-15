import { getLanguageByCode, PROVIDERS } from './config.js';
import { filterAndSortModels, normalizeModelId } from './models.js';

/* ==========================================================================
   Strict Structured Output Schemas (Shared by Gemini responseSchema & OpenAI json_schema)
   ========================================================================== */

const TEXT_RESULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['detectedLanguage', 'translatedText', 'pronunciation', 'notes'],
  properties: {
    detectedLanguage: {
      type: 'string',
      description: 'Detected source language name in Traditional Chinese (e.g., 繁體中文, 日文, 英文)',
    },
    translatedText: {
      type: 'string',
      description: 'The natural translated text in the target language',
    },
    pronunciation: {
      type: 'string',
      description: 'Romaji/Hiragana if target is Japanese, Romanization if Korean, otherwise empty string',
    },
    notes: {
      type: 'string',
      description: 'Optional brief usage tip in Traditional Chinese (max 1 short sentence), or empty string',
    },
  },
};

const IMAGE_STRUCTURED_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['detectedLanguage', 'sceneType', 'summary', 'sections', 'fullText'],
  properties: {
    detectedLanguage: {
      type: 'string',
      description: 'Primary source language name in Traditional Chinese (e.g., 日文, 英文)',
    },
    sceneType: {
      type: 'string',
      enum: ['餐廳菜單', '招牌・告示', '商品標籤', '文件・說明', '其他圖片'],
      description: 'Fixed category label for the image',
    },
    summary: {
      type: 'string',
      description: 'One concise sentence in Traditional Chinese summarizing the image',
    },
    sections: {
      type: 'array',
      description: 'Logical sections of items in reading order; must contain at least 1 section whenever text is visible',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'items'],
        properties: {
          title: {
            type: 'string',
            description: 'Section heading in target language (use 主要內容 if there is no explicit heading)',
          },
          items: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['translated', 'original', 'price', 'note'],
              properties: {
                translated: {
                  type: 'string',
                  description: 'Natural translation in target language',
                },
                original: {
                  type: 'string',
                  description: 'Exact original text read from the image',
                },
                price: {
                  type: 'string',
                  description: 'Price with currency symbol if shown (e.g. ¥980, $12.50), otherwise empty string',
                },
                note: {
                  type: 'string',
                  description: 'Concise helpful explanation of dish/ingredients/context, or empty string',
                },
              },
            },
          },
        },
      },
    },
    fullText: {
      type: 'string',
      description: 'Clean plain-text version of the entire translation in reading order',
    },
  },
};

const IMAGE_PLAIN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['detectedLanguage', 'sceneType', 'summary', 'sections', 'fullText'],
  properties: {
    detectedLanguage: {
      type: 'string',
      description: 'Primary source language name in Traditional Chinese',
    },
    sceneType: {
      type: 'string',
      description: 'Always 一般文字翻譯',
    },
    summary: {
      type: 'string',
      description: 'Empty string',
    },
    sections: {
      type: 'array',
      description: 'Text blocks/paragraphs in reading order for side-by-side original and translated comparison',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'items'],
        properties: {
          title: {
            type: 'string',
            description: 'Section heading in target language (use 主要內容 if there is no explicit heading)',
          },
          items: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['translated', 'original'],
              properties: {
                translated: {
                  type: 'string',
                  description: 'Natural translation in target language',
                },
                original: {
                  type: 'string',
                  description: 'Exact original text read from the image',
                },
              },
            },
          },
        },
      },
    },
    fullText: {
      type: 'string',
      description: 'Complete translated text preserving paragraphs and line breaks',
    },
  },
};

const TEST_PING_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: {
    ok: { type: 'boolean' },
  },
};

/**
 * Converts a JSON Schema object into Gemini v1beta responseSchema format
 * (strips additionalProperties and uses uppercase OpenAPI type names).
 */
function toGeminiSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  if (schema.type) out.type = String(schema.type).toUpperCase();
  if (schema.description) out.description = schema.description;
  if (Array.isArray(schema.enum)) out.enum = schema.enum;
  if (Array.isArray(schema.required)) out.required = schema.required;
  if (schema.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = toGeminiSchema(v);
    }
  }
  if (schema.items) {
    out.items = toGeminiSchema(schema.items);
  }
  return out;
}

/**
 * Extracts a JSON object from an LLM response even if wrapped in markdown fences.
 */
function parseJsonResponse(rawText) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('模型未回傳任何內容，請重試。');
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        // Fall through
      }
    }
    throw new Error('翻譯結果格式解析失敗，請再試一次。');
  }
}

function sanitizeErrorMessage(message, apiKey) {
  let out = String(message || '');
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (trimmedKey && trimmedKey.length >= 4) {
    out = out.split(trimmedKey).join('[REDACTED]');
    const encoded = encodeURIComponent(trimmedKey);
    if (encoded !== trimmedKey) {
      out = out.split(encoded).join('[REDACTED]');
    }
  }
  return out;
}

function formatHttpError(status, bodyText, providerName, { apiKey = '', isModelList = false } = {}) {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.message || '';
  } catch {
    detail = bodyText?.slice(0, 160) || '';
  }

  detail = sanitizeErrorMessage(detail, apiKey);

  if (status === 400 && /API key|api_key_invalid/i.test(detail)) {
    return `${providerName} API Key 格式不正確，請到設定檢查。`;
  }
  if (status === 401 || status === 403) {
    return `${providerName} API Key 無效或沒有權限（HTTP ${status}），請檢查設定。`;
  }
  if (status === 404) {
    if (isModelList) {
      return `找不到 ${providerName} 模型清單端點（HTTP 404），請確認 Base URL 設定是否正確。`;
    }
    return `找不到指定的模型，請在設定中確認模型名稱是否正確。`;
  }
  if (status === 429) {
    return `請求過於頻繁或 API 額度已達上限（HTTP 429），請稍後再試。`;
  }
  return `${providerName} API 錯誤（HTTP ${status}）${detail ? '：' + detail : ''}`;
}

const TEXT_TIMEOUT_MS = 60_000;
const IMAGE_TIMEOUT_MS = 120_000;
const MODELS_TIMEOUT_MS = 20_000;
const TRUNCATED_OUTPUT_ERROR = '內容過長被截斷，請改用純文字模式或裁切圖片後重試。';

function parseApiResponseJson(text, providerName) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${providerName} 伺服器回應不是有效的 JSON，請確認 Base URL 設定是否正確。`);
  }
}

async function fetchWithTimeout(url, options, timeoutMs, providerName, { fetchImpl, signal } = {}) {
  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort(signal.reason || new DOMException('Request aborted', 'AbortError'));
  };
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  const doFetch = fetchImpl || fetch;

  try {
    const res = await doFetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    return { res, text };
  } catch (err) {
    if (externallyAborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    if (timedOut || err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error(`${providerName} API 連線逾時，請檢查網路狀況後重試。`);
    }
    throw new Error(`無法連線至 ${providerName} API，請檢查網路連線。`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function callGemini({ config, prompt, image, schema, timeoutMs }) {
  const modelId = normalizeModelId('gemini', config.model);
  const endpoint = `${config.baseUrl}/models/${encodeURIComponent(modelId)}:generateContent`;
  const parts = [{ text: prompt }];

  if (image) {
    parts.push({
      inline_data: {
        mime_type: image.mimeType,
        data: image.base64,
      },
    });
  }

  const buildBody = ({ useSchema, useJsonMime }) => ({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0,
      ...(useJsonMime ? { responseMimeType: 'application/json' } : {}),
      ...(useJsonMime && useSchema && schema ? { responseSchema: toGeminiSchema(schema) } : {}),
    },
  });

  const effectiveTimeoutMs = timeoutMs ?? (image ? IMAGE_TIMEOUT_MS : TEXT_TIMEOUT_MS);

  const send = (body) =>
    fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey,
        },
        body: JSON.stringify(body),
      },
      effectiveTimeoutMs,
      'Google Gemini'
    );

  let useSchema = Boolean(schema);
  let useJsonMime = true;
  let res;
  let text;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    ({ res, text } = await send(buildBody({ useSchema, useJsonMime })));
    if (res.ok || res.status !== 400) break;

    let changed = false;
    if (useSchema && /responseSchema|response_schema|schema/i.test(text)) {
      useSchema = false;
      changed = true;
    }
    if (useJsonMime && /responseMimeType|response_mime_type|json mode/i.test(text)) {
      useJsonMime = false;
      useSchema = false;
      changed = true;
    }
    if (!changed) break;
  }

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, text, 'Google Gemini', { apiKey: config.apiKey }));
  }

  const data = parseApiResponseJson(text, 'Google Gemini');
  const candidate = data?.candidates?.[0];
  const finishReason = candidate?.finishReason;
  if (finishReason === 'MAX_TOKENS') {
    throw new Error(TRUNCATED_OUTPUT_ERROR);
  }
  const output =
    candidate?.content?.parts
      ?.filter((p) => typeof p?.text === 'string' && !p?.thought)
      .map((p) => p.text)
      .join('') || '';
  if (!output) {
    throw new Error(finishReason ? `Gemini 未回傳譯文（原因：${finishReason}）` : 'Gemini 未回傳譯文，請重試。');
  }
  return output;
}

async function callOpenAI({ config, prompt, image, schema, schemaName = 'translation_result', timeoutMs }) {
  const endpoint = `${config.baseUrl}/chat/completions`;
  const userContent = image
    ? [
        { type: 'text', text: prompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${image.mimeType};base64,${image.base64}`,
            detail: 'high',
          },
        },
      ]
    : prompt;

  const buildBody = ({ useStrictSchema, useSamplingParams }) => ({
    model: config.model,
    ...(useSamplingParams ? { temperature: 0.15, frequency_penalty: 0.25 } : {}),
    max_completion_tokens: 6000,
    messages: [
      {
        role: 'system',
        content:
          'You are a precise bilingual translator specializing in travel, menus, signs, and documents. Always translate all output into the requested target language—never leave text untranslated in the source language, and never repeat the same phrase or line in a loop. Always strictly follow the exact JSON schema provided.',
      },
      { role: 'user', content: userContent },
    ],
    response_format:
      useStrictSchema && schema
        ? {
            type: 'json_schema',
            json_schema: {
              name: schemaName,
              strict: true,
              schema,
            },
          }
        : { type: 'json_object' },
  });

  const effectiveTimeoutMs = timeoutMs ?? (image ? IMAGE_TIMEOUT_MS : TEXT_TIMEOUT_MS);

  const send = (body) =>
    fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
      },
      effectiveTimeoutMs,
      'OpenAI'
    );

  let useStrictSchema = Boolean(schema);
  let useSamplingParams = true;
  const maxAttempts = 3;

  let res;
  let text;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    ({ res, text } = await send(buildBody({ useStrictSchema, useSamplingParams })));

    if (res.ok || res.status !== 400) break;

    let changed = false;
    // Auto-retry if a newer reasoning/GPT-5 model rejects temperature or frequency_penalty
    if (useSamplingParams && /temperature|frequency_penalty/i.test(text)) {
      useSamplingParams = false;
      changed = true;
    }
    // Auto-retry if a custom proxy/model rejects json_schema
    if (useStrictSchema && /json_schema|response_format/i.test(text)) {
      useStrictSchema = false;
      changed = true;
    }

    if (!changed) break;
  }

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, text, 'OpenAI', { apiKey: config.apiKey }));
  }

  const data = parseApiResponseJson(text, 'OpenAI');
  const choice = data?.choices?.[0];
  if (choice?.finish_reason === 'length') {
    throw new Error(TRUNCATED_OUTPUT_ERROR);
  }
  const output = choice?.message?.content || '';
  if (!output) {
    throw new Error('OpenAI 未回傳譯文，請重試。');
  }
  return output;
}

async function runModel({ config, prompt, image = null, schema = null, schemaName = 'translation_result', timeoutMs }) {
  if (!config.apiKey) {
    throw new Error('尚未設定 API Key，請先點擊右上角「設定」填入 Gemini 或 OpenAI API Key。');
  }
  if (config.provider === 'openai') {
    return callOpenAI({ config, prompt, image, schema, schemaName, timeoutMs });
  }
  return callGemini({ config, prompt, image, schema, timeoutMs });
}

const REPEAT_COLLAPSE_THRESHOLD = 4;

/**
 * Guards against LLM degeneration loops (e.g., repeating the same line 20+ times
 * on dense or blurry handwritten menus) by collapsing runs of 4+ consecutive
 * identical non-empty lines down to 1, while preserving legitimate short repeats
 * and resetting consecutive counts across blank lines.
 */
export function collapseRepeatedLines(text, threshold = REPEAT_COLLAPSE_THRESHOLD) {
  if (!text) return '';
  const lines = String(text).split(/\r?\n/);
  const cleaned = [];
  let runKey = '';
  let runLines = [];

  const flushRun = () => {
    if (runLines.length === 0) return;
    if (runLines.length >= threshold) {
      cleaned.push(runLines[0]);
    } else {
      cleaned.push(...runLines);
    }
    runKey = '';
    runLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushRun();
      if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
        cleaned.push('');
      }
      continue;
    }

    if (trimmed === runKey) {
      runLines.push(line);
    } else {
      flushRun();
      runKey = trimmed;
      runLines = [line];
    }
  }

  flushRun();
  return cleaned.join('\n').trim();
}

function normalizeImageResult(parsed, fallbackLang, structured) {
  const detectedLanguage = String(parsed.detectedLanguage || fallbackLang || '').trim();
  const sceneType = structured
    ? String(parsed.sceneType || '其他圖片').trim()
    : '一般文字翻譯';
  const summary = structured ? String(parsed.summary || '').trim() : '';
  const fullText = collapseRepeatedLines(String(parsed.fullText || '').trim());

  let sections = [];
  if (Array.isArray(parsed.sections)) {
    sections = parsed.sections
      .map((sec) => {
        const title = String(sec?.title || '主要內容').trim();
        const seenKeys = new Set();
        const items = Array.isArray(sec?.items)
          ? sec.items
              .map((item) => ({
                translated: String(item?.translated || '').trim(),
                original: String(item?.original || '').trim(),
                price: String(item?.price || '').trim(),
                note: String(item?.note || '').trim(),
              }))
              .filter((item) => {
                if (!item.translated && !item.original) return false;
                const dedupKey = `${item.translated}|${item.original}|${item.price}`;
                if (seenKeys.has(dedupKey)) return false;
                seenKeys.add(dedupKey);
                return true;
              })
          : [];
        return { title, items };
      })
      .filter((sec) => sec.items.length > 0);
  }

  // Consistency guard: in structured mode, if the model returned only fullText, wrap lines into a section
  if (sections.length === 0 && fullText) {
    const lines = fullText
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      sections = [
        {
          title: '主要內容',
          items: lines.map((line) => ({
            translated: line,
            original: '',
            price: '',
            note: '',
          })),
        },
      ];
    }
  }

  return {
    detectedLanguage,
    sceneType,
    summary,
    sections,
    fullText,
  };
}

export async function translateText({ text, sourceLang, targetLang, config, timeoutMs }) {
  const src = getLanguageByCode(sourceLang);
  const tgt = getLanguageByCode(targetLang);

  const sourceInstruction =
    sourceLang === 'auto'
      ? 'Automatically detect the input language.'
      : `The input language is ${src.promptName}.`;

  const prompt = [
    `Translate the following text into ${tgt.promptName}.`,
    sourceInstruction,
    'Make the translation natural, idiomatic, and accurate in tone. If the target language is Traditional Chinese, use natural Taiwan Traditional Chinese (繁體中文).',
    'Follow the required JSON schema strictly.',
    '',
    'Text to translate:',
    text,
  ].join('\n');

  const raw = await runModel({
    config,
    prompt,
    schema: TEXT_RESULT_SCHEMA,
    schemaName: 'text_translation_result',
    timeoutMs,
  });
  const parsed = parseJsonResponse(raw);

  return {
    detectedLanguage: String(parsed.detectedLanguage || src.label).trim(),
    translatedText: String(parsed.translatedText || '').trim(),
    pronunciation: String(parsed.pronunciation || '').trim(),
    notes: String(parsed.notes || '').trim(),
  };
}

export async function translateImage({ image, sourceLang, targetLang, structured, config, timeoutMs }) {
  const src = getLanguageByCode(sourceLang);
  const tgt = getLanguageByCode(targetLang);

  const sourceInstruction =
    sourceLang === 'auto'
      ? 'Automatically detect the primary language(s) in the image.'
      : `The source language in the image is primarily ${src.promptName}.`;

  const prompt = structured
    ? [
        `You are translating an image into ${tgt.promptName}.`,
        sourceInstruction,
        'Carefully read every clearly legible text block in consistent reading order (top-to-bottom, left-to-right; or right-to-left for vertical Japanese menus), including stylized fonts, handwritten specials, prices, and footnotes.',
        `CRITICAL: Every "translated" field, section "title", and "fullText" MUST be translated into ${tgt.promptName} (if Traditional Chinese, use natural Taiwan Traditional Chinese 繁體中文). NEVER copy untranslated source text into "translated" or "fullText".`,
        'CRITICAL: Do NOT hallucinate or repeat the same word/item over and over. If a part of handwriting is blurry or illegible, skip it instead of repeating guesses.',
        'STRICT FORMATTING RULES:',
        '1. Always group all visible items into "sections" (if there are no explicit headings on the image, put all items under a single section titled "主要內容"). Never leave "sections" empty when text is visible.',
        '2. Every distinct menu item, sign line, or label entry MUST be its own object in "items" with "translated", "original", "price", and "note".',
        '3. Preserve prices exactly with their currency symbol (e.g., ¥980, $12.50) in "price", or "" if none.',
        '4. For dishes or culturally specific items, add a concise helpful note in "note" (broth/meat/spiciness/set contents), or "" if self-explanatory.',
        '5. Choose "sceneType" strictly from: 餐廳菜單, 招牌・告示, 商品標籤, 文件・說明, 其他圖片.',
      ].join('\n')
    : [
        `Translate all clearly legible text in this image into ${tgt.promptName} in natural reading order, keeping a structured side-by-side comparison of original and translated text.`,
        sourceInstruction,
        `CRITICAL: Every "translated" field, section "title", and "fullText" MUST contain the TRANSLATED text in ${tgt.promptName} (if Traditional Chinese, use natural Taiwan Traditional Chinese 繁體中文). NEVER output untranslated original Japanese/English text in "translated" or "fullText".`,
        'CRITICAL: Do NOT repeat the same word or line in a loop. If handwritten text is illegible, omit it instead of repeating guesses.',
        'STRICT FORMATTING RULES:',
        '1. Group all visible paragraphs, lines, or text blocks into "sections" in reading order (if there are no explicit headings, use a single section titled "主要內容"). Never leave "sections" empty when text is visible.',
        '2. Each distinct paragraph or text line MUST be an object in "items" with both "translated" and "original" (exact original text from the image).',
        '3. Also put the complete translated text (preserving paragraphs and line breaks) into "fullText". Set "sceneType" to "一般文字翻譯" and "summary" to "".',
      ].join('\n');

  const raw = await runModel({
    config,
    prompt,
    image,
    schema: structured ? IMAGE_STRUCTURED_SCHEMA : IMAGE_PLAIN_SCHEMA,
    schemaName: structured ? 'image_structured_translation' : 'image_plain_translation',
    timeoutMs,
  });
  const parsed = parseJsonResponse(raw);

  return normalizeImageResult(parsed, src.label, structured);
}

export async function testConnection(config) {
  const prompt = 'Reply with JSON: {"ok": true}';
  const raw = await runModel({
    config,
    prompt,
    schema: TEST_PING_SCHEMA,
    schemaName: 'connection_ping',
  });
  parseJsonResponse(raw);
  return {
    ok: true,
    message: `連線成功！已驗證 ${config.name}（${config.model}）`,
  };
}

/**
 * Auto-detect available models from the active provider API:
 * - Gemini: GET {baseUrl}/models?pageSize=100 (x-goog-api-key header, nextPageToken pagination)
 * - OpenAI: GET {baseUrl}/models (Authorization: Bearer header)
 * Filters to models usable for PhoneTranslate's text/image JSON translation and sorts them.
 */
export async function listModels(config, { fetchImpl, signal, timeoutMs = MODELS_TIMEOUT_MS, maxPages = 20 } = {}) {
  const provider = config?.provider === 'openai' ? 'openai' : 'gemini';
  const meta = PROVIDERS[provider];
  const providerName = config?.name || meta.name;
  const apiKey = typeof config?.apiKey === 'string' ? config.apiKey.trim() : '';
  const baseUrl = String(config?.baseUrl || meta.defaultBaseUrl).trim().replace(/\/+$/, '');

  if (!apiKey) {
    throw new Error('請先輸入 API Key 再偵測可用模型。');
  }

  if (provider === 'openai') {
    const endpoint = `${baseUrl}/models`;
    const { res, text } = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
      timeoutMs,
      providerName,
      { fetchImpl, signal }
    );

    if (!res.ok) {
      throw new Error(formatHttpError(res.status, text, providerName, { apiKey, isModelList: true }));
    }

    const data = parseApiResponseJson(text, providerName);
    const rawModels = Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.models)
        ? data.models
        : [];
    return filterAndSortModels('openai', rawModels);
  }

  const collected = [];
  const seenTokens = new Set();
  let pageToken = '';
  let pages = 0;

  while (pages < maxPages) {
    pages += 1;
    const params = new URLSearchParams({ pageSize: '100' });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const endpoint = `${baseUrl}/models?${params.toString()}`;
    const { res, text } = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
        },
      },
      timeoutMs,
      providerName,
      { fetchImpl, signal }
    );

    if (!res.ok) {
      throw new Error(formatHttpError(res.status, text, providerName, { apiKey, isModelList: true }));
    }

    const data = parseApiResponseJson(text, providerName);
    const models = Array.isArray(data?.models) ? data.models : [];
    collected.push(...models);

    const nextToken = typeof data?.nextPageToken === 'string' ? data.nextPageToken.trim() : '';
    if (!nextToken || seenTokens.has(nextToken)) {
      break;
    }
    seenTokens.add(nextToken);
    pageToken = nextToken;
  }

  return filterAndSortModels('gemini', collected);
}
