import { PROVIDERS } from './config.js';

export const CUSTOM_MODEL_OPTION = '__custom__';

// Gemini models that list generateContent (or appear in /models) but are NOT usable
// for PhoneTranslate's JSON text/image translation (e.g., TTS, audio/live, image-gen, robotics).
const GEMINI_EXCLUDED_RE =
  /(?:^|[-_/])(tts|audio|live|image|imagen|veo|lyria|embedding|aqa|robotics|computer-use|transcribe|whisper|speech|moderation|realtime)(?:$|[-_/])/i;

// OpenAI models that do NOT support /v1/chat/completions text/image JSON translation
// (embeddings, audio/realtime/tts/whisper, image/video gen, moderation, legacy completions,
// search/codex/deep-research, and Responses-API-only -pro reasoning models).
const OPENAI_EXCLUDED_RE =
  /(?:^|[-_/:])(embedding|whisper|tts|audio|realtime|transcribe|dall-e|image|sora|moderation|instruct|codex|deep-research|computer-use|search)(?:$|[-_/:])|^(?:babbage|davinci|curie|ada)(?:$|-)|^(?:o\d+|gpt-5(?:\.\d+)?)-pro(?:$|-)/i;

/**
 * Normalize a model identifier for a provider.
 * For Gemini, strips any leading "models/" resource prefix so endpoint construction
 * and saved-state matching stay consistent with PhoneTranslate's storage format.
 */
export function normalizeModelId(provider, modelId) {
  const trimmed = String(modelId || '').trim();
  if (!trimmed) return '';
  if (provider === 'gemini') {
    return trimmed.replace(/^models\//i, '').trim();
  }
  return trimmed;
}

/**
 * Determine whether a raw API model entry is usable for PhoneTranslate's
 * text & image translation endpoints.
 */
export function isUsableModel(provider, rawModel) {
  if (!rawModel || typeof rawModel !== 'object') return false;

  if (provider === 'gemini') {
    const methods = Array.isArray(rawModel.supportedGenerationMethods)
      ? rawModel.supportedGenerationMethods
      : [];
    if (!methods.includes('generateContent')) {
      return false;
    }
    const id = normalizeModelId('gemini', rawModel.id || rawModel.name);
    if (!id) return false;
    if (GEMINI_EXCLUDED_RE.test(id)) return false;
    return true;
  }

  if (provider === 'openai') {
    const id = normalizeModelId('openai', rawModel.id || rawModel.name);
    if (!id) return false;
    if (OPENAI_EXCLUDED_RE.test(id)) return false;
    return true;
  }

  return false;
}

/**
 * Convert a raw provider API model entry into a compact, serializable object
 * suitable for dropdown rendering and localStorage caching.
 */
export function normalizeRawModel(provider, rawModel) {
  const id = normalizeModelId(provider, rawModel?.id || rawModel?.name);
  if (!id) return null;

  if (provider === 'gemini') {
    const rawName = String(rawModel?.name || '').trim();
    const name = rawName && rawName.startsWith('models/') ? rawName : `models/${id}`;
    return {
      id,
      name,
      displayName: String(rawModel?.displayName || '').trim() || id,
      description: String(rawModel?.description || '').trim(),
      inputTokenLimit:
        typeof rawModel?.inputTokenLimit === 'number' && Number.isFinite(rawModel.inputTokenLimit)
          ? rawModel.inputTokenLimit
          : null,
      outputTokenLimit:
        typeof rawModel?.outputTokenLimit === 'number' && Number.isFinite(rawModel.outputTokenLimit)
          ? rawModel.outputTokenLimit
          : null,
    };
  }

  return {
    id,
    name: id,
    displayName: String(rawModel?.displayName || '').trim() || id,
    description: String(rawModel?.description || '').trim(),
    ownedBy: String(rawModel?.owned_by || rawModel?.ownedBy || '').trim(),
  };
}

/**
 * Sort usable models with recommended translation models first,
 * mirroring WebPageTranslate's Flash-first numeric descending sort for Gemini
 * and an analogous fast-multimodal-first sort for OpenAI.
 */
export function sortModels(provider, models) {
  if (!Array.isArray(models)) return [];

  if (provider === 'gemini') {
    const score = (m) => {
      const id = normalizeModelId('gemini', m.id || m.name).toLowerCase();
      if (/^gemini-\d+(?:\.\d+)*-flash$/.test(id)) return 0;
      if (id.startsWith('gemini-') && id.includes('flash')) return 1;
      if (id.startsWith('gemini-')) return 2;
      return 3;
    };

    return [...models].sort((a, b) => {
      const diff = score(a) - score(b);
      if (diff !== 0) return diff;
      return b.id.localeCompare(a.id, undefined, { numeric: true });
    });
  }

  const scoreOpenAI = (m) => {
    const id = normalizeModelId('openai', m.id || m.name).toLowerCase();
    if (/^gpt-\d+(?:\.\d+)*o?-mini$/.test(id)) return 0;
    if (/^gpt-\d+(?:\.\d+)*o?(?:-(?:nano|turbo))?$/.test(id)) return 1;
    if (/^(?:gpt-|chatgpt-)/.test(id)) return 2;
    if (/^o\d+/.test(id)) return 3;
    return 4;
  };

  return [...models].sort((a, b) => {
    const diff = scoreOpenAI(a) - scoreOpenAI(b);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id, undefined, { numeric: true });
  });
}

/**
 * Filter, normalize, deduplicate, and sort raw API model entries for a provider.
 */
export function filterAndSortModels(provider, rawModels) {
  if (!Array.isArray(rawModels)) return [];

  const byId = new Map();
  for (const raw of rawModels) {
    if (!isUsableModel(provider, raw)) continue;
    const normalized = normalizeRawModel(provider, raw);
    if (!normalized) continue;
    if (!byId.has(normalized.id)) {
      byId.set(normalized.id, normalized);
    }
  }

  return sortModels(provider, Array.from(byId.values()));
}

/**
 * Sanitize cached model objects loaded from localStorage.
 */
export function normalizeCachedModels(provider, rawCached) {
  if (!Array.isArray(rawCached)) return [];
  const byId = new Map();
  for (const entry of rawCached) {
    if (!entry || typeof entry !== 'object') continue;
    const normalized = normalizeRawModel(provider, entry);
    if (!normalized) continue;
    if (!byId.has(normalized.id)) {
      byId.set(normalized.id, normalized);
    }
  }
  return sortModels(provider, Array.from(byId.values()));
}

/**
 * Pick a sensible default model from a list of available models.
 * Keeps currentSelection if it still exists in models; falls back to currentSelection
 * or provider default when models is empty.
 */
export function pickDefaultModel(provider, models, currentSelection = '') {
  const fallback = PROVIDERS[provider]?.defaultModel || '';
  const normalizedCurrent = normalizeModelId(provider, currentSelection);

  if (!Array.isArray(models) || models.length === 0) {
    return normalizedCurrent || fallback;
  }

  if (normalizedCurrent && models.some((m) => normalizeModelId(provider, m.id || m.name) === normalizedCurrent)) {
    return normalizedCurrent;
  }

  if (provider === 'gemini') {
    const stableFlash = models
      .map((m) => {
        const id = normalizeModelId('gemini', m.id || m.name);
        const match = /^gemini-(\d+(?:\.\d+)?)-flash$/i.exec(id);
        return match ? { id, version: Number.parseFloat(match[1]) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.version - a.version);

    if (stableFlash.length > 0) {
      return stableFlash[0].id;
    }

    const patterns = [
      /^gemini-[\d.]+-flash(?:-latest)?$/i,
      /^gemini-.*flash(?!.*(image|tts|audio|live|lite|8b|thinking|exp))/i,
      /^gemini-.*flash(?!.*(image|tts|audio|live))/i,
      /flash/i,
      /^gemini-/i,
    ];

    for (const pattern of patterns) {
      const found = models.find((m) => pattern.test(normalizeModelId('gemini', m.id || m.name)));
      if (found) return normalizeModelId('gemini', found.id || found.name);
    }

    return normalizeModelId('gemini', models[0].id || models[0].name);
  }

  const openaiPatterns = [
    /^gpt-\d+(?:\.\d+)*-mini$/i,
    /^gpt-4o-mini$/i,
    /^gpt-\d+(?:\.\d+)*$/i,
    /^gpt-4o$/i,
    /^gpt-.*mini/i,
    /^gpt-/i,
  ];

  for (const pattern of openaiPatterns) {
    const found = models.find((m) => pattern.test(normalizeModelId('openai', m.id || m.name)));
    if (found) return normalizeModelId('openai', found.id || found.name);
  }

  return normalizeModelId('openai', models[0].id || models[0].name);
}

/**
 * Check whether a model ID is a built-in default/preset for the provider.
 */
export function isBuiltInPresetModel(provider, modelId) {
  const id = normalizeModelId(provider, modelId);
  if (!id) return false;
  const meta = PROVIDERS[provider];
  if (!meta) return false;
  if (id === meta.defaultModel) return true;
  return Array.isArray(meta.models) && meta.models.some((m) => m.id === id);
}

/**
 * Decide which model should be selected after a successful model detection run:
 * - If user is actively editing a custom model ("__custom__"): never switch away;
 *   preserve custom mode and their in-progress text.
 * - If detected list is empty: keep existing model (or provider fallback), never lose it.
 * - If current model is in the detected list: keep it.
 * - If current model is empty, forced to default (e.g. key/baseUrl changed), or is a
 *   built-in default/preset not in the detected list: switch to pickDefaultModel.
 * - Otherwise (existing user's custom/saved model not in list): preserve current model and
 *   report missing=true alongside recommendedModel so UI can warn without losing user data.
 */
export function resolveModelAfterDetection(
  provider,
  models,
  currentSelection = '',
  { forceDefaultIfMissing = false, isCustomSelected = false, customInputValue = '' } = {}
) {
  const fallback = PROVIDERS[provider]?.defaultModel || '';
  const normalizedCurrent = normalizeModelId(provider, currentSelection);
  const rawCustom = String(customInputValue ?? '');

  if (isCustomSelected) {
    const trimmedCustom = normalizeModelId(provider, rawCustom);
    return {
      model: trimmedCustom || normalizedCurrent || fallback,
      changed: false,
      missing: false,
      recommendedModel: Array.isArray(models) && models.length > 0 ? pickDefaultModel(provider, models) : '',
      isCustomSelected: true,
      customInputValue: rawCustom,
    };
  }

  if (!Array.isArray(models) || models.length === 0) {
    return {
      model: normalizedCurrent || fallback,
      changed: false,
      missing: false,
      recommendedModel: '',
      isCustomSelected: false,
      customInputValue: '',
    };
  }

  const inList =
    Boolean(normalizedCurrent) &&
    models.some((m) => normalizeModelId(provider, m.id || m.name) === normalizedCurrent);

  if (inList) {
    return {
      model: normalizedCurrent,
      changed: false,
      missing: false,
      recommendedModel: normalizedCurrent,
      isCustomSelected: false,
      customInputValue: '',
    };
  }

  const recommended = pickDefaultModel(provider, models);
  if (!normalizedCurrent || forceDefaultIfMissing || isBuiltInPresetModel(provider, normalizedCurrent)) {
    return {
      model: recommended,
      changed: recommended !== normalizedCurrent,
      missing: false,
      recommendedModel: recommended,
      isCustomSelected: false,
      customInputValue: '',
    };
  }

  return {
    model: normalizedCurrent,
    changed: false,
    missing: true,
    recommendedModel: recommended,
    isCustomSelected: false,
    customInputValue: '',
  };
}

/**
 * Format an option label matching WebPageTranslate's "DisplayName (id)" style.
 */
export function formatModelOptionLabel(model) {
  if (!model) return '';
  const id = String(model.id || '').trim();
  const displayName = String(model.displayName || '').trim();
  if (displayName && displayName !== id) {
    return `${displayName} (${id})`;
  }
  return id;
}

/**
 * Format metadata details for the currently selected model (pure helper for detail card).
 */
export function formatModelDetail(model) {
  if (!model) return null;
  const hasDesc = Boolean(model.description);
  const limits = [];
  if (typeof model.inputTokenLimit === 'number' && model.inputTokenLimit > 0) {
    limits.push(`輸入上限：${model.inputTokenLimit.toLocaleString('zh-TW')} tokens`);
  }
  if (typeof model.outputTokenLimit === 'number' && model.outputTokenLimit > 0) {
    limits.push(`輸出上限：${model.outputTokenLimit.toLocaleString('zh-TW')} tokens`);
  }
  if (model.ownedBy) {
    limits.push(`提供方：${model.ownedBy}`);
  }

  if (!hasDesc && limits.length === 0) {
    return null;
  }

  return {
    title:
      model.displayName && model.displayName !== model.id
        ? `${model.displayName}（${model.id}）`
        : model.id,
    description: model.description || '',
    meta: limits.join(' ／ '),
  };
}

/**
 * Build the complete, deterministic state for rendering the Settings model dropdown.
 * Guarantees:
 * - Existing saved model is NEVER silently dropped even if cached list is empty or missing it.
 * - When no detected list is available, lists built-in provider preset options marked as not yet
 *   detected without duplicating the current model.
 * - Preserves in-progress custom model selection & text when isCustomSelected is true.
 */
export function buildModelSelectState({
  provider,
  models = [],
  selectedModel = '',
  emptyReason = '',
  isCustomSelected = false,
  customInputValue = '',
}) {
  const meta = PROVIDERS[provider];
  const fallback = meta?.defaultModel || '';
  const normalizedSelected = normalizeModelId(provider, selectedModel);
  const detectedModels = Array.isArray(models) ? models : [];
  const rawCustom = String(customInputValue ?? '');
  const options = [];

  if (detectedModels.length === 0) {
    const builtIns = Array.isArray(meta?.models) ? meta.models : [];
    const builtInIds = new Set(builtIns.map((m) => normalizeModelId(provider, m.id)));
    const seenValues = new Set();
    const effectiveModel = normalizedSelected || fallback;
    const statusLabel = emptyReason === 'empty' ? '尚未偵測到清單' : '尚未偵測';

    if (effectiveModel && !builtInIds.has(effectiveModel)) {
      options.push({
        value: effectiveModel,
        label: `${effectiveModel}（目前設定・${statusLabel}）`,
        isFallback: true,
        isMissing: false,
      });
      seenValues.add(effectiveModel);
    }

    for (const preset of builtIns) {
      const presetId = normalizeModelId(provider, preset.id);
      if (!presetId || seenValues.has(presetId)) continue;
      const presetLabel = preset.label || presetId;
      options.push({
        value: presetId,
        label: `${presetLabel}（內建・${statusLabel}）`,
        isBuiltIn: true,
        isMissing: false,
      });
      seenValues.add(presetId);
    }

    options.push({
      value: CUSTOM_MODEL_OPTION,
      label: '自訂模型名稱...',
      isCustom: true,
    });

    if (isCustomSelected) {
      return {
        options,
        selectedValue: CUSTOM_MODEL_OPTION,
        showCustomInput: true,
        customInputValue: rawCustom,
        isSelectedMissing: false,
        recommendedModel: '',
        detectedCount: 0,
        selectedModelMeta: null,
      };
    }

    return {
      options,
      selectedValue: effectiveModel || CUSTOM_MODEL_OPTION,
      showCustomInput: !effectiveModel,
      customInputValue: '',
      isSelectedMissing: false,
      recommendedModel: '',
      detectedCount: 0,
      selectedModelMeta: null,
    };
  }

  if (isCustomSelected) {
    for (const model of detectedModels) {
      options.push({
        value: model.id,
        label: formatModelOptionLabel(model),
        isMissing: false,
      });
    }
    options.push({
      value: CUSTOM_MODEL_OPTION,
      label: '自訂模型名稱...',
      isCustom: true,
    });

    return {
      options,
      selectedValue: CUSTOM_MODEL_OPTION,
      showCustomInput: true,
      customInputValue: rawCustom,
      isSelectedMissing: false,
      recommendedModel: pickDefaultModel(provider, detectedModels),
      detectedCount: detectedModels.length,
      selectedModelMeta: null,
    };
  }

  const matched = normalizedSelected
    ? detectedModels.find((m) => normalizeModelId(provider, m.id || m.name) === normalizedSelected)
    : null;

  let isSelectedMissing = false;
  let recommendedModel = '';
  let selectedValue = '';

  if (matched) {
    selectedValue = matched.id;
  } else if (normalizedSelected) {
    isSelectedMissing = true;
    recommendedModel = pickDefaultModel(provider, detectedModels);
    selectedValue = normalizedSelected;
    options.push({
      value: normalizedSelected,
      label: `${normalizedSelected}（目前設定・不在清單中）`,
      isMissing: true,
    });
  } else {
    selectedValue = pickDefaultModel(provider, detectedModels);
  }

  for (const model of detectedModels) {
    options.push({
      value: model.id,
      label: formatModelOptionLabel(model),
      isMissing: false,
    });
  }

  options.push({
    value: CUSTOM_MODEL_OPTION,
    label: '自訂模型名稱...',
    isCustom: true,
  });

  const selectedModelMeta =
    detectedModels.find((m) => m.id === selectedValue) || null;

  return {
    options,
    selectedValue,
    showCustomInput: false,
    customInputValue: '',
    isSelectedMissing,
    recommendedModel,
    detectedCount: detectedModels.length,
    selectedModelMeta,
  };
}
