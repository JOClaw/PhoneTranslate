function normalizeBaseUrlForCompare(baseUrl) {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}

function hasCredentialsChanged(prevConfig, nextConfig) {
  const prevKey = typeof prevConfig?.apiKey === 'string' ? prevConfig.apiKey.trim() : '';
  const nextKey = typeof nextConfig?.apiKey === 'string' ? nextConfig.apiKey.trim() : '';
  if (prevKey !== nextKey) return true;

  const prevUrl = normalizeBaseUrlForCompare(prevConfig?.baseUrl);
  const nextUrl = normalizeBaseUrlForCompare(nextConfig?.baseUrl);
  return prevUrl !== nextUrl;
}

export function createSettingsDraft(state) {
  return {
    provider: state.provider,
    providers: structuredClone(state.providers),
  };
}

/**
 * Update a provider's draft config and invalidate stale cachedModels/modelsUpdatedAt
 * whenever apiKey or baseUrl changes (while preserving the selected model and
 * storing no extra copy of apiKey).
 */
export function updateDraftProviderConfig(draft, providerId, currentConfig = {}) {
  if (!draft || !providerId) {
    return { config: {}, invalidated: false };
  }
  const prev = draft.providers[providerId] || {};
  const merged = {
    ...prev,
    ...currentConfig,
  };

  const hasExplicitCache = Object.prototype.hasOwnProperty.call(currentConfig, 'cachedModels');
  const credentialsChanged = hasCredentialsChanged(prev, merged);
  let invalidated = false;

  if (credentialsChanged && !hasExplicitCache) {
    invalidated = true;
    if ('cachedModels' in prev || 'cachedModels' in merged) {
      merged.cachedModels = [];
    }
    if ('modelsUpdatedAt' in prev || 'modelsUpdatedAt' in merged) {
      merged.modelsUpdatedAt = null;
    }
  }

  draft.providers[providerId] = merged;
  return { config: merged, invalidated };
}

export function shouldAutoDetectModels(providerConfig) {
  const apiKey = typeof providerConfig?.apiKey === 'string' ? providerConfig.apiKey.trim() : '';
  if (!apiKey) return false;
  const cached = providerConfig?.cachedModels;
  return !Array.isArray(cached) || cached.length === 0;
}

export function switchDraftProvider(draft, nextProvider, currentConfig) {
  if (!draft) return {};
  updateDraftProviderConfig(draft, draft.provider, currentConfig);
  draft.provider = nextProvider;
  return draft.providers[nextProvider] || {};
}

export const EMPTY_TEST_API_KEY_MESSAGE = '請先輸入 API Key 再測試連線。';
export const EMPTY_DETECT_API_KEY_MESSAGE = '請先輸入 API Key 再偵測可用模型。';

export function validateConnectionTestDraft(draft) {
  const apiKey = typeof draft?.apiKey === 'string' ? draft.apiKey.trim() : '';
  if (!apiKey) {
    return { ok: false, error: EMPTY_TEST_API_KEY_MESSAGE };
  }
  return { ok: true, error: '' };
}

export function validateModelDetectDraft(draft) {
  const apiKey = typeof draft?.apiKey === 'string' ? draft.apiKey.trim() : '';
  if (!apiKey) {
    return { ok: false, error: EMPTY_DETECT_API_KEY_MESSAGE };
  }
  return { ok: true, error: '' };
}

export function commitSettingsDraft(state, draft, currentConfig) {
  if (!draft) return state;
  updateDraftProviderConfig(draft, draft.provider, currentConfig);
  state.provider = draft.provider;
  state.providers = structuredClone(draft.providers);
  return state;
}
