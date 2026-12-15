export function createSettingsDraft(state) {
  return {
    provider: state.provider,
    providers: structuredClone(state.providers),
  };
}

export function switchDraftProvider(draft, nextProvider, currentConfig) {
  if (!draft) return {};
  draft.providers[draft.provider] = {
    ...(draft.providers[draft.provider] || {}),
    ...currentConfig,
  };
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
  draft.providers[draft.provider] = {
    ...(draft.providers[draft.provider] || {}),
    ...currentConfig,
  };
  state.provider = draft.provider;
  state.providers = structuredClone(draft.providers);
  return state;
}
