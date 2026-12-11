import { getLanguageByCode } from './config.js';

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

function formatHttpError(status, bodyText, providerName) {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.message || '';
  } catch {
    detail = bodyText?.slice(0, 160) || '';
  }

  if (status === 400 && /API key/i.test(detail)) {
    return `${providerName} API Key 格式不正確，請到設定檢查。`;
  }
  if (status === 401 || status === 403) {
    return `${providerName} API Key 無效或沒有權限（HTTP ${status}），請檢查設定。`;
  }
  if (status === 404) {
    return `找不到指定的模型，請在設定中確認模型名稱是否正確。`;
  }
  if (status === 429) {
    return `請求過於頻繁或 API 額度已達上限（HTTP 429），請稍後再試。`;
  }
  return `${providerName} API 錯誤（HTTP ${status}）${detail ? '：' + detail : ''}`;
}

async function callGemini({ config, prompt, image, schema }) {
  const endpoint = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
  const parts = [{ text: prompt }];

  if (image) {
    parts.push({
      inline_data: {
        mime_type: image.mimeType,
        data: image.base64,
      },
    });
  }

  const buildBody = (useSchema) => ({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      ...(useSchema && schema ? { responseSchema: toGeminiSchema(schema) } : {}),
    },
  });

  const send = async (body) => {
    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('無法連線至 Google Gemini API，請檢查網路連線。');
    }
    const text = await res.text();
    return { res, text };
  };

  let { res, text } = await send(buildBody(true));

  // Graceful fallback if a custom endpoint or model rejects responseSchema
  if (!res.ok && res.status === 400 && /responseSchema|schema/i.test(text)) {
    ({ res, text } = await send(buildBody(false)));
  }

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, text, 'Google Gemini'));
  }

  const data = JSON.parse(text);
  const output = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!output) {
    const reason = data?.candidates?.[0]?.finishReason;
    throw new Error(reason ? `Gemini 未回傳譯文（原因：${reason}）` : 'Gemini 未回傳譯文，請重試。');
  }
  return output;
}

async function callOpenAI({ config, prompt, image, schema, schemaName = 'translation_result' }) {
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

  const send = async (body) => {
    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('無法連線至 OpenAI API，請檢查網路連線。');
    }
    const text = await res.text();
    return { res, text };
  };

  let useStrictSchema = Boolean(schema);
  let useSamplingParams = true;

  let { res, text } = await send(buildBody({ useStrictSchema, useSamplingParams }));

  // Auto-retry if a newer reasoning/GPT-5 model rejects temperature or frequency_penalty
  if (!res.ok && res.status === 400 && /temperature|frequency_penalty/i.test(text)) {
    useSamplingParams = false;
    ({ res, text } = await send(buildBody({ useStrictSchema, useSamplingParams })));
  }

  // Auto-retry if a custom proxy/model rejects json_schema
  if (!res.ok && res.status === 400 && useStrictSchema && /json_schema|response_format/i.test(text)) {
    useStrictSchema = false;
    ({ res, text } = await send(buildBody({ useStrictSchema, useSamplingParams })));
  }

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, text, 'OpenAI'));
  }

  const data = JSON.parse(text);
  const output = data?.choices?.[0]?.message?.content || '';
  if (!output) {
    throw new Error('OpenAI 未回傳譯文，請重試。');
  }
  return output;
}

async function callOpenRouter({ config, prompt, image, schema, schemaName = 'translation_result' }) {
  const cleanBase = (config.baseUrl || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const endpoint = cleanBase.endsWith('/chat/completions')
    ? cleanBase
    : `${cleanBase}/chat/completions`;

  const userContent = image
    ? [
        { type: 'text', text: prompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${image.mimeType};base64,${image.base64}`,
          },
        },
      ]
    : prompt;

  const schemaInstruction = schema
    ? `\n\nReturn ONLY a single valid JSON object strictly matching this JSON Schema (no markdown fences, no extra text):\n${JSON.stringify(schema)}`
    : '';

  const buildBody = (formatMode) => ({
    model: config.model,
    temperature: 0.15,
    max_tokens: 4096,
    messages: [
      {
        role: 'system',
        content:
          'You are a precise bilingual translator specializing in travel, menus, signs, and documents. Always translate all output into the requested target language—never leave text untranslated in the source language, and never repeat the same phrase or line in a loop.' +
          schemaInstruction,
      },
      { role: 'user', content: userContent },
    ],
    ...(formatMode === 'json_schema' && schema
      ? {
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: schemaName,
              strict: true,
              schema,
            },
          },
        }
      : formatMode === 'json_object'
        ? { response_format: { type: 'json_object' } }
        : {}),
  });

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
    'HTTP-Referer': typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://joclaw.github.io',
    'X-Title': 'PhoneTranslate',
  };

  const send = async (body) => {
    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('無法連線至 OpenRouter API，請檢查網路連線。');
    }
    const text = await res.text();
    return { res, text };
  };

  // Try strict json_schema -> json_object -> plain prompt-guided JSON for maximum compatibility with :free models
  let { res, text } = await send(buildBody(schema ? 'json_schema' : 'none'));

  if (!res.ok && res.status === 400 && schema) {
    ({ res, text } = await send(buildBody('json_object')));
  }
  if (!res.ok && res.status === 400) {
    ({ res, text } = await send(buildBody('none')));
  }

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, text, 'OpenRouter'));
  }

  const data = JSON.parse(text);
  const output = data?.choices?.[0]?.message?.content || '';
  if (!output) {
    throw new Error('OpenRouter 未回傳譯文，請重試。');
  }
  return output;
}

async function runModel({ config, prompt, image = null, schema = null, schemaName = 'translation_result' }) {
  if (!config.apiKey) {
    throw new Error('尚未設定 API Key，請先點擊右上角「設定」填入 Gemini、OpenAI 或 OpenRouter API Key。');
  }
  if (config.provider === 'openai') {
    return callOpenAI({ config, prompt, image, schema, schemaName });
  }
  if (config.provider === 'openrouter') {
    return callOpenRouter({ config, prompt, image, schema, schemaName });
  }
  return callGemini({ config, prompt, image, schema });
}

/**
 * Guards against LLM degeneration loops (e.g., repeating the same line 20+ times
 * on dense or blurry handwritten menus) by collapsing 3+ consecutive identical lines.
 */
function collapseRepeatedLines(text) {
  if (!text) return '';
  const lines = text.split('\n');
  const cleaned = [];
  let prevNonEmpty = '';
  let repeatCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
        cleaned.push('');
      }
      continue;
    }
    if (trimmed === prevNonEmpty) {
      repeatCount += 1;
      if (repeatCount >= 2) continue;
    } else {
      prevNonEmpty = trimmed;
      repeatCount = 0;
    }
    cleaned.push(line);
  }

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

export async function translateText({ text, sourceLang, targetLang, config }) {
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
  });
  const parsed = parseJsonResponse(raw);

  return {
    detectedLanguage: String(parsed.detectedLanguage || src.label).trim(),
    translatedText: String(parsed.translatedText || '').trim(),
    pronunciation: String(parsed.pronunciation || '').trim(),
    notes: String(parsed.notes || '').trim(),
  };
}

export async function translateImage({ image, sourceLang, targetLang, structured, config }) {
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
