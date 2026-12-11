import { PROVIDERS } from './config.js';

const STORAGE_KEY = 'phonetranslate_state_v1';

const DEFAULT_STATE = {
  provider: 'gemini',
  providers: {
    gemini: {
      apiKey: '',
      model: PROVIDERS.gemini.defaultModel,
      baseUrl: '',
    },
    openai: {
      apiKey: '',
      model: PROVIDERS.openai.defaultModel,
      baseUrl: '',
    },
    openrouter: {
      apiKey: '',
      model: PROVIDERS.openrouter.defaultModel,
      baseUrl: '',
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

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const validProvider = parsed.provider && parsed.provider in PROVIDERS ? parsed.provider : 'gemini';
    return {
      provider: validProvider,
      providers: {
        gemini: { ...DEFAULT_STATE.providers.gemini, ...(parsed.providers?.gemini || {}) },
        openai: { ...DEFAULT_STATE.providers.openai, ...(parsed.providers?.openai || {}) },
        openrouter: { ...DEFAULT_STATE.providers.openrouter, ...(parsed.providers?.openrouter || {}) },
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
  const providerId = state.provider || 'gemini';
  const meta = PROVIDERS[providerId];
  const saved = state.providers?.[providerId] || {};
  return {
    provider: providerId,
    name: meta.name,
    apiKey: (saved.apiKey || '').trim(),
    model: (saved.model || meta.defaultModel).trim(),
    baseUrl: (saved.baseUrl || meta.defaultBaseUrl).trim().replace(/\/+$/, ''),
  };
}
