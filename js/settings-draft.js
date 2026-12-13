export function createSettingsDraft(state) {
  return {
    provider: state.provider,
    providers: structuredClone(state.providers),
  };
}

export function switchDraftProvider(draft, nextProvider, currentConfig) {
  if (!draft) return {};
  draft.providers[draft.provider] = { ...currentConfig };
  draft.provider = nextProvider;
  return draft.providers[nextProvider] || {};
}

export function commitSettingsDraft(state, draft, currentConfig) {
  if (!draft) return state;
  draft.providers[draft.provider] = { ...currentConfig };
  state.provider = draft.provider;
  state.providers = structuredClone(draft.providers);
  return state;
}
