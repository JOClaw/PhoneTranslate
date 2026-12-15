import { PROVIDERS } from './config.js';
import { normalizeCachedModels, normalizeModelId } from './models.js';

const STORAGE_KEY = 'phonetranslate_state_v1';

const DEFAULT_STATE = {
  provider: 'gemini',
  providers: {
    gemini: {
      apiKey: '',
      model: PROVIDERS.gemini.defaultModel,
      baseUrl: '',
      cachedModels: [],
      modelsUpdatedAt: null,
    },
    openai: {
      apiKey: '',
      model: PROVIDERS.openai.defaultModel,
      baseUrl: '',
      cachedModels: [],
      modelsUpdatedAt: null,
    },
  },
  preferences: {
    activeTab: 'text', // 'text' | 'image'
    textSource: 'zh-TW',
    textTarget: 'ja',
    imageSource: 'auto',
    imageTarget: 'zh-TW',
    imageStructured: true,
    theme: 'auto', // 'auto' | 'light' | 'dark'
  },
};

function mergeProviderState(providerId, rawProvider) {
  const defaults = DEFAULT_STATE.providers[providerId];
  const src = rawProvider && typeof rawProvider === 'object' ? rawProvider : {};
  const savedModel =
    typeof src.model === 'string' && src.model.trim()
      ? normalizeModelId(providerId, src.model)
      : defaults.model;

  return {
    apiKey: typeof src.apiKey === 'string' ? src.apiKey : defaults.apiKey,
    model: savedModel || defaults.model,
    baseUrl: typeof src.baseUrl === 'string' ? src.baseUrl : defaults.baseUrl,
    cachedModels: normalizeCachedModels(providerId, src.cachedModels),
    modelsUpdatedAt:
      typeof src.modelsUpdatedAt === 'number' && Number.isFinite(src.modelsUpdatedAt)
        ? src.modelsUpdatedAt
        : null,
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const validProvider = parsed.provider && parsed.provider in PROVIDERS ? parsed.provider : 'gemini';
    return {
      provider: validProvider,
      providers: {
        gemini: mergeProviderState('gemini', parsed.providers?.gemini),
        openai: mergeProviderState('openai', parsed.providers?.openai),
      },
      preferences: { ...DEFAULT_STATE.preferences, ...(parsed.preferences || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to save settings to localStorage:', err);
  }
}

export function getActiveProviderConfig(state) {
  const providerId = state.provider && state.provider in PROVIDERS ? state.provider : 'gemini';
  const meta = PROVIDERS[providerId];
  const saved = state.providers?.[providerId] || {};
  const normalizedModel = normalizeModelId(providerId, saved.model);
  return {
    provider: providerId,
    name: meta.name,
    apiKey: (saved.apiKey || '').trim(),
    model: normalizedModel || meta.defaultModel,
    baseUrl: (saved.baseUrl || meta.defaultBaseUrl).trim().replace(/\/+$/, ''),
  };
}
