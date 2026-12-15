import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  commitSettingsDraft,
  createSettingsDraft,
  shouldAutoDetectModels,
  switchDraftProvider,
  updateDraftProviderConfig,
  validateConnectionTestDraft,
  validateModelDetectDraft,
} from '../js/settings-draft.js';

function createInitialState() {
  return {
    provider: 'gemini',
    providers: {
      gemini: {
        apiKey: 'AIza-original',
        model: 'gemini-3.7-flash',
        baseUrl: '',
      },
      openai: {
        apiKey: 'sk-original',
        model: 'gpt-4.1-mini',
        baseUrl: '',
      },
    },
  };
}

describe('M1: settings modal provider draft isolation', () => {
  it('does not mutate state.providers when switching providers and then cancelling', () => {
    const state = createInitialState();
    const draft = createSettingsDraft(state);

    // User edits Gemini key, then switches tab to OpenAI, then cancels (discards draft)
    const openaiConfig = switchDraftProvider(draft, 'openai', {
      apiKey: 'AIza-unsaved-draft',
      model: 'gemini-3.6-flash',
      baseUrl: 'https://proxy.example/gemini',
    });

    assert.equal(openaiConfig.apiKey, 'sk-original');
    assert.equal(draft.provider, 'openai');

    // Original state must remain completely untouched
    assert.equal(state.provider, 'gemini');
    assert.equal(state.providers.gemini.apiKey, 'AIza-original');
    assert.equal(state.providers.gemini.model, 'gemini-3.7-flash');
    assert.equal(state.providers.gemini.baseUrl, '');
    assert.equal(state.providers.openai.apiKey, 'sk-original');
  });

  it('preserves unsaved edits when switching back and forth inside the modal without touching state', () => {
    const state = createInitialState();
    const draft = createSettingsDraft(state);

    switchDraftProvider(draft, 'openai', {
      apiKey: 'AIza-edited',
      model: 'gemini-3.5-flash-lite',
      baseUrl: '',
    });

    const backToGemini = switchDraftProvider(draft, 'gemini', {
      apiKey: 'sk-edited',
      model: 'gpt-5.2',
      baseUrl: 'https://proxy.example/v1',
    });

    assert.equal(backToGemini.apiKey, 'AIza-edited');
    assert.equal(backToGemini.model, 'gemini-3.5-flash-lite');
    // Still untouched in committed state
    assert.equal(state.providers.gemini.apiKey, 'AIza-original');
    assert.equal(state.providers.openai.apiKey, 'sk-original');
  });

  it('commits active provider and all draft provider edits to state only when saved', () => {
    const state = createInitialState();
    const draft = createSettingsDraft(state);

    switchDraftProvider(draft, 'openai', {
      apiKey: 'AIza-saved',
      model: 'gemini-3.6-flash',
      baseUrl: '',
    });

    commitSettingsDraft(state, draft, {
      apiKey: 'sk-saved',
      model: 'gpt-5.4',
      baseUrl: 'https://custom.openai.example/v1',
    });

    assert.equal(state.provider, 'openai');
    assert.equal(state.providers.gemini.apiKey, 'AIza-saved');
    assert.equal(state.providers.gemini.model, 'gemini-3.6-flash');
    assert.equal(state.providers.openai.apiKey, 'sk-saved');
    assert.equal(state.providers.openai.model, 'gpt-5.4');
    assert.equal(state.providers.openai.baseUrl, 'https://custom.openai.example/v1');

    // Mutating draft after commit must not mutate committed state
    draft.providers.openai.apiKey = 'mutated-after-commit';
    assert.equal(state.providers.openai.apiKey, 'sk-saved');
  });
});

describe('m6: settings connection test empty API key guard', () => {
  it('rejects empty or whitespace-only API key with in-modal Traditional Chinese message', () => {
    const emptyRes = validateConnectionTestDraft({ apiKey: '' });
    assert.equal(emptyRes.ok, false);
    assert.match(emptyRes.error, /請先輸入 API Key/);
    assert.doesNotMatch(emptyRes.error, /右上角/);

    const spaceRes = validateConnectionTestDraft({ apiKey: '   ' });
    assert.equal(spaceRes.ok, false);
    assert.match(spaceRes.error, /請先輸入 API Key/);
  });

  it('allows non-empty API key to proceed with connection test', () => {
    const res = validateConnectionTestDraft({ apiKey: 'AIza-test-key' });
    assert.equal(res.ok, true);
    assert.equal(res.error, '');
  });
});

describe('settings draft: model cache isolation and detect validation', () => {
  it('preserves cachedModels and modelsUpdatedAt when switching providers and commits only on save', () => {
    const state = {
      provider: 'gemini',
      providers: {
        gemini: {
          apiKey: 'mock-gemini-key',
          model: 'gemini-2.5-flash',
          baseUrl: '',
          cachedModels: [{ id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }],
          modelsUpdatedAt: 1700000000000,
        },
        openai: {
          apiKey: 'mock-openai-key',
          model: 'gpt-4.1-mini',
          baseUrl: '',
          cachedModels: [],
          modelsUpdatedAt: null,
        },
      },
    };

    const draft = createSettingsDraft(state);
    draft.providers.gemini.cachedModels.push({ id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro' });

    // Switching with only { apiKey, model, baseUrl } must keep cachedModels on draft
    switchDraftProvider(draft, 'openai', {
      apiKey: 'mock-gemini-key',
      model: 'gemini-2.5-pro',
      baseUrl: '',
    });

    assert.equal(draft.providers.gemini.cachedModels.length, 2);
    assert.equal(state.providers.gemini.cachedModels.length, 1);

    commitSettingsDraft(state, draft, {
      apiKey: 'mock-openai-key',
      model: 'gpt-4.1-mini',
      baseUrl: '',
    });

    assert.equal(state.providers.gemini.model, 'gemini-2.5-pro');
    assert.equal(state.providers.gemini.cachedModels.length, 2);
  });

  it('validates empty API key before model detection', () => {
    const empty = validateModelDetectDraft({ apiKey: '' });
    assert.equal(empty.ok, false);
    assert.match(empty.error, /請先輸入 API Key/);

    const ok = validateModelDetectDraft({ apiKey: 'mock-key' });
    assert.equal(ok.ok, true);
  });

  it('clears cachedModels and modelsUpdatedAt when apiKey changes before immediate save while keeping selected model and no extra key copy', () => {
    const state = {
      provider: 'gemini',
      providers: {
        gemini: {
          apiKey: 'mock-key-old',
          model: 'gemini-2.5-pro',
          baseUrl: '',
          cachedModels: [{ id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro' }],
          modelsUpdatedAt: 1700000000000,
        },
        openai: {
          apiKey: '',
          model: 'gpt-4.1-mini',
          baseUrl: '',
          cachedModels: [],
          modelsUpdatedAt: null,
        },
      },
    };

    const draft = createSettingsDraft(state);
    commitSettingsDraft(state, draft, {
      apiKey: 'mock-key-new',
      model: 'gemini-2.5-pro',
      baseUrl: '',
    });

    assert.equal(state.providers.gemini.apiKey, 'mock-key-new');
    assert.equal(state.providers.gemini.model, 'gemini-2.5-pro');
    assert.deepEqual(state.providers.gemini.cachedModels, []);
    assert.equal(state.providers.gemini.modelsUpdatedAt, null);
    assert.deepEqual(
      Object.keys(state.providers.gemini).sort(),
      ['apiKey', 'baseUrl', 'cachedModels', 'model', 'modelsUpdatedAt']
    );
    assert.equal(shouldAutoDetectModels(state.providers.gemini), true);
  });

  it('clears cachedModels and modelsUpdatedAt when baseUrl changes or when switching provider with new apiKey', () => {
    const state = {
      provider: 'gemini',
      providers: {
        gemini: {
          apiKey: 'mock-key-old',
          model: 'gemini-2.5-flash',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          cachedModels: [{ id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }],
          modelsUpdatedAt: 1700000000000,
        },
        openai: {
          apiKey: 'mock-openai-old',
          model: 'gpt-5.4',
          baseUrl: '',
          cachedModels: [{ id: 'gpt-5.4', displayName: 'gpt-5.4' }],
          modelsUpdatedAt: 1700000000000,
        },
      },
    };

    const draft = createSettingsDraft(state);

    // Change Gemini apiKey and switch to OpenAI
    switchDraftProvider(draft, 'openai', {
      apiKey: 'mock-key-new',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });

    assert.deepEqual(draft.providers.gemini.cachedModels, []);
    assert.equal(draft.providers.gemini.modelsUpdatedAt, null);
    assert.equal(draft.providers.gemini.model, 'gemini-2.5-flash');
    assert.equal(shouldAutoDetectModels(draft.providers.gemini), true);

    // Change OpenAI baseUrl and commit
    commitSettingsDraft(state, draft, {
      apiKey: 'mock-openai-old',
      model: 'gpt-5.4',
      baseUrl: 'https://proxy.example/v1',
    });

    assert.deepEqual(state.providers.gemini.cachedModels, []);
    assert.equal(state.providers.gemini.modelsUpdatedAt, null);
    assert.equal(state.providers.gemini.model, 'gemini-2.5-flash');
    assert.deepEqual(state.providers.openai.cachedModels, []);
    assert.equal(state.providers.openai.modelsUpdatedAt, null);
    assert.equal(state.providers.openai.model, 'gpt-5.4');
    assert.equal(shouldAutoDetectModels(state.providers.openai), true);
  });

  it('clears stale cache via updateDraftProviderConfig when new key detection fails before saving', () => {
    const state = {
      provider: 'gemini',
      providers: {
        gemini: {
          apiKey: 'mock-key-old',
          model: 'gemini-2.5-flash',
          baseUrl: '',
          cachedModels: [{ id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }],
          modelsUpdatedAt: 1700000000000,
        },
        openai: {
          apiKey: '',
          model: 'gpt-4.1-mini',
          baseUrl: '',
          cachedModels: [],
          modelsUpdatedAt: null,
        },
      },
    };

    const draft = createSettingsDraft(state);

    // Simulate credential update right before detection runs (and then detection fails)
    const { invalidated } = updateDraftProviderConfig(draft, 'gemini', {
      apiKey: 'mock-key-bad',
      model: 'gemini-2.5-flash',
      baseUrl: '',
    });
    assert.equal(invalidated, true);
    assert.deepEqual(draft.providers.gemini.cachedModels, []);
    assert.equal(draft.providers.gemini.modelsUpdatedAt, null);
    assert.equal(draft.providers.gemini.model, 'gemini-2.5-flash');

    // User saves after failed detection
    commitSettingsDraft(state, draft, {
      apiKey: 'mock-key-bad',
      model: 'gemini-2.5-flash',
      baseUrl: '',
    });

    assert.deepEqual(state.providers.gemini.cachedModels, []);
    assert.equal(state.providers.gemini.modelsUpdatedAt, null);
    assert.equal(state.providers.gemini.model, 'gemini-2.5-flash');
  });

  it('keeps cachedModels when apiKey and baseUrl are unchanged (ignoring trailing slash)', () => {
    const state = {
      provider: 'gemini',
      providers: {
        gemini: {
          apiKey: 'mock-key-same',
          model: 'gemini-2.5-flash',
          baseUrl: 'https://proxy.example/v1/',
          cachedModels: [{ id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }],
          modelsUpdatedAt: 1700000000000,
        },
        openai: {
          apiKey: '',
          model: 'gpt-4.1-mini',
          baseUrl: '',
          cachedModels: [],
          modelsUpdatedAt: null,
        },
      },
    };

    const draft = createSettingsDraft(state);
    const { invalidated } = updateDraftProviderConfig(draft, 'gemini', {
      apiKey: 'mock-key-same',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://proxy.example/v1',
    });
    assert.equal(invalidated, false);
    assert.equal(draft.providers.gemini.cachedModels.length, 1);
    assert.equal(draft.providers.gemini.modelsUpdatedAt, 1700000000000);
    assert.equal(shouldAutoDetectModels(draft.providers.gemini), false);
  });
});
