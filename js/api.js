import { getLanguageByCode } from './config.js';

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

async function callGemini({ config, prompt, image, expectJson = true }) {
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

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };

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

async function callOpenAI({ config, prompt, image, expectJson = true }) {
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

  const body = {
    model: config.model,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: 'You are a precise, natural bilingual translator specializing in travel, daily conversation, menus, signs, and documents. Always follow the requested JSON schema strictly.',
      },
      { role: 'user', content: userContent },
    ],
    ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
  };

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

async function runModel({ config, prompt, image = null, expectJson = true }) {
  if (!config.apiKey) {
    throw new Error('尚未設定 API Key，請先點擊右上角「設定」填入 Gemini 或 OpenAI API Key。');
  }
  if (config.provider === 'openai') {
    return callOpenAI({ config, prompt, image, expectJson });
  }
  return callGemini({ config, prompt, image, expectJson });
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
    'Return ONLY a valid JSON object with these exact keys:',
    '{',
    '  "detectedLanguage": "Name of the detected source language in Traditional Chinese (e.g., 繁體中文, 日文, 英文)",',
    '  "translatedText": "The translated text",',
    '  "pronunciation": "Helpful reading/pronunciation guide if target is Japanese (Romaji or Hiragana) or Korean (Romanization); otherwise empty string",',
    '  "notes": "Optional brief nuance or usage tip in Traditional Chinese (max 1 short sentence), or empty string if unnecessary"',
    '}',
    '',
    'Text to translate:',
    text,
  ].join('\n');

  const raw = await runModel({ config, prompt, expectJson: true });
  const parsed = parseJsonResponse(raw);

  return {
    detectedLanguage: parsed.detectedLanguage || src.label,
    translatedText: parsed.translatedText || '',
    pronunciation: parsed.pronunciation || '',
    notes: parsed.notes || '',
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
        `You are translating an image (such as a restaurant menu, sign, product label, ticket, or document) into ${tgt.promptName}.`,
        sourceInstruction,
        'Carefully read all visible text in the image, including vertical Japanese text, stylized menu fonts, handwritten specials, prices, and footnotes.',
        'If the target language is Traditional Chinese, use natural Taiwan Traditional Chinese (繁體中文).',
        'Organize the translation clearly into logical sections and items with original text and prices preserved.',
        'For dishes, ingredients, or culturally specific terms, include a concise helpful explanation in "note" (e.g., broth flavor, meat type, spiciness, or set meal contents).',
        'Return ONLY a valid JSON object with this exact schema:',
        '{',
        '  "detectedLanguage": "Detected language name in Traditional Chinese (e.g., 日文, 英文)",',
        '  "sceneType": "Short scene label in Traditional Chinese (e.g., 餐廳菜單, 招牌・告示, 商品標籤, 文件)",',
        '  "summary": "One concise sentence in Traditional Chinese summarizing what this image is",',
        '  "sections": [',
        '    {',
        '      "title": "Section heading in target language (or 主要內容 if ungrouped)",',
        '      "items": [',
        '        {',
        '          "translated": "Natural translation in target language",',
        '          "original": "Exact original text read from the image",',
        '          "price": "Price if shown (e.g. ¥980, $12.50), otherwise empty string",',
        '          "note": "Brief helpful explanation if useful, otherwise empty string"',
        '        }',
        '      ]',
        '    }',
        '  ],',
        '  "fullText": "Clean plain-text version of the entire translation in reading order"',
        '}',
      ].join('\n')
    : [
        `Read all visible text in this image and translate it cleanly into ${tgt.promptName} in natural reading order.`,
        sourceInstruction,
        'If the target language is Traditional Chinese, use natural Taiwan Traditional Chinese (繁體中文).',
        'Return ONLY a valid JSON object with this exact schema:',
        '{',
        '  "detectedLanguage": "Detected language name in Traditional Chinese",',
        '  "sceneType": "一般文字翻譯",',
        '  "summary": "",',
        '  "sections": [],',
        '  "fullText": "The complete translated text preserving paragraphs and line breaks"',
        '}',
      ].join('\n');

  const raw = await runModel({ config, prompt, image, expectJson: true });
  const parsed = parseJsonResponse(raw);

  return {
    detectedLanguage: parsed.detectedLanguage || src.label,
    sceneType: parsed.sceneType || '圖片翻譯',
    summary: parsed.summary || '',
    sections: Array.isArray(parsed.sections) ? parsed.sections : [],
    fullText: parsed.fullText || '',
  };
}

export async function testConnection(config) {
  const prompt = 'Reply with JSON: {"ok": true}';
  const raw = await runModel({ config, prompt, expectJson: true });
  parseJsonResponse(raw);
  return {
    ok: true,
    message: `連線成功！已驗證 ${config.name}（${config.model}）`,
  };
}
