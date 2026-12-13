import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  commitSettingsDraft,
  createSettingsDraft,
  switchDraftProvider,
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
