import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS } from '../js/config.js';
import {
  CUSTOM_MODEL_OPTION,
  buildModelSelectState,
  filterAndSortModels,
  formatModelDetail,
  formatModelOptionLabel,
  normalizeModelId,
  pickDefaultModel,
  resolveModelAfterDetection,
} from '../js/models.js';
import { getActiveProviderConfig, loadState } from '../js/storage.js';

const originalLocalStorage = globalThis.localStorage;

afterEach(() => {
  if (originalLocalStorage === undefined) {
    delete globalThis.localStorage;
  } else {
    globalThis.localStorage = originalLocalStorage;
  }
});

describe('models: filtering, deduplication, and sorting', () => {
  it('filters Gemini models to usable generateContent translation models and sorts Flash first numerically', () => {
    const raw = [
      {
        name: 'models/embedding-001',
        displayName: 'Embedding',
        supportedGenerationMethods: ['embedContent'],
      },
      {
        name: 'models/imagen-3.0-generate-002',
        displayName: 'Imagen 3',
        supportedGenerationMethods: ['predict'],
      },
      {
        name: 'models/gemini-2.5-flash-preview-tts',
        displayName: 'Gemini 2.5 Flash TTS',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-flash-native-audio-dialog',
        displayName: 'Gemini 2.5 Native Audio',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.0-flash-live-001',
        displayName: 'Gemini 2.0 Live',
        supportedGenerationMethods: ['generateContent', 'bidiGenerateContent'],
      },
      {
        name: 'models/gemini-2.0-flash-exp-image-generation',
        displayName: 'Gemini 2.0 Flash Image Gen',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-flash-image',
        displayName: 'Gemini 2.5 Flash Image',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-robotics-er-1.5-preview',
        displayName: 'Gemini Robotics',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-computer-use-preview-10-2025',
        displayName: 'Gemini Computer Use',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemma-3-27b-it',
        displayName: 'Gemma 3 27B',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-pro',
        displayName: 'Gemini 2.5 Pro',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.0-flash',
        displayName: 'Gemini 2.0 Flash',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-flash-lite',
        displayName: 'Gemini 2.5 Flash Lite',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash',
        description: 'Fast multimodal model',
        inputTokenLimit: 1048576,
        outputTokenLimit: 65536,
        supportedGenerationMethods: ['generateContent', 'countTokens'],
      },
      // Duplicate entry should be deduplicated
      {
        name: 'models/gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash Duplicate',
        supportedGenerationMethods: ['generateContent'],
      },
    ];

    const sorted = filterAndSortModels('gemini', raw);

    assert.deepEqual(
      sorted.map((m) => m.id),
      [
        'gemini-2.5-flash',
        'gemini-2.0-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.5-pro',
        'gemma-3-27b-it',
      ]
    );
    assert.equal(sorted[0].name, 'models/gemini-2.5-flash');
    assert.equal(sorted[0].displayName, 'Gemini 2.5 Flash');
    assert.equal(sorted[0].inputTokenLimit, 1048576);
    assert.equal(sorted[0].outputTokenLimit, 65536);
  });

  it('filters OpenAI models to usable chat/multimodal models and sorts fast mini models first', () => {
    const raw = [
      { id: 'text-embedding-3-small', owned_by: 'openai' },
      { id: 'whisper-1', owned_by: 'openai' },
      { id: 'tts-1-hd', owned_by: 'openai' },
      { id: 'gpt-4o-mini-tts', owned_by: 'openai' },
      { id: 'gpt-4o-transcribe', owned_by: 'openai' },
      { id: 'gpt-4o-realtime-preview', owned_by: 'openai' },
      { id: 'gpt-4o-audio-preview', owned_by: 'openai' },
      { id: 'dall-e-3', owned_by: 'openai' },
      { id: 'gpt-image-1', owned_by: 'openai' },
      { id: 'sora-2', owned_by: 'openai' },
      { id: 'omni-moderation-latest', owned_by: 'openai' },
      { id: 'gpt-3.5-turbo-instruct', owned_by: 'openai' },
      { id: 'davinci-002', owned_by: 'openai' },
      { id: 'codex-mini-latest', owned_by: 'openai' },
      { id: 'o3-pro', owned_by: 'openai' },
      { id: 'gpt-5-pro', owned_by: 'openai' },
      { id: 'o3-deep-research', owned_by: 'openai' },
      { id: 'gpt-4o-search-preview', owned_by: 'openai' },
      { id: 'computer-use-preview', owned_by: 'openai' },
      // Usable chat models
      { id: 'o4-mini', owned_by: 'openai' },
      { id: 'gpt-4.1-mini-2025-04-14', owned_by: 'openai' },
      { id: 'gpt-4o', owned_by: 'openai' },
      { id: 'gpt-5.4', owned_by: 'openai' },
      { id: 'gpt-4.1-mini', owned_by: 'openai' },
      { id: 'gpt-5-mini', owned_by: 'openai' },
      { id: 'custom/proxy-translator', owned_by: 'custom' },
      // Duplicate
      { id: 'gpt-4.1-mini', owned_by: 'openai' },
    ];

    const sorted = filterAndSortModels('openai', raw);

    assert.deepEqual(
      sorted.map((m) => m.id),
      [
        'gpt-5-mini',
        'gpt-4.1-mini',
        'gpt-5.4',
        'gpt-4o',
        'gpt-4.1-mini-2025-04-14',
        'o4-mini',
        'custom/proxy-translator',
      ]
    );
  });

  it('normalizes Gemini models/ prefix without altering OpenAI model IDs', () => {
    assert.equal(normalizeModelId('gemini', 'models/gemini-2.5-flash'), 'gemini-2.5-flash');
    assert.equal(normalizeModelId('gemini', '  gemini-2.5-pro  '), 'gemini-2.5-pro');
    assert.equal(normalizeModelId('openai', 'models/custom-gpt'), 'models/custom-gpt');
  });
});

describe('models: pickDefaultModel and resolveModelAfterDetection', () => {
  const geminiModels = [
    { id: 'gemini-2.5-flash', name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.0-flash', name: 'models/gemini-2.0-flash', displayName: 'Gemini 2.0 Flash' },
    { id: 'gemini-2.5-pro', name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro' },
  ];

  const openaiModels = [
    { id: 'gpt-5-mini', name: 'gpt-5-mini', displayName: 'gpt-5-mini' },
    { id: 'gpt-4.1-mini', name: 'gpt-4.1-mini', displayName: 'gpt-4.1-mini' },
    { id: 'gpt-5.4', name: 'gpt-5.4', displayName: 'gpt-5.4' },
  ];

  it('chooses latest stable Flash for Gemini and keeps valid selection', () => {
    assert.equal(pickDefaultModel('gemini', geminiModels), 'gemini-2.5-flash');
    assert.equal(pickDefaultModel('gemini', geminiModels, 'gemini-2.5-pro'), 'gemini-2.5-pro');
    assert.equal(pickDefaultModel('gemini', geminiModels, 'models/gemini-2.5-pro'), 'gemini-2.5-pro');
    assert.equal(pickDefaultModel('gemini', geminiModels, 'removed-model'), 'gemini-2.5-flash');
  });

  it('chooses clean mini model for OpenAI and keeps valid selection', () => {
    assert.equal(pickDefaultModel('openai', openaiModels), 'gpt-5-mini');
    assert.equal(pickDefaultModel('openai', openaiModels, 'gpt-5.4'), 'gpt-5.4');
    assert.equal(pickDefaultModel('openai', openaiModels, 'old-removed-gpt'), 'gpt-5-mini');
  });

  it('keeps built-in Gemini defaultModel and preset models identical to main', () => {
    assert.equal(PROVIDERS.gemini.defaultModel, 'gemini-3.7-flash');
    assert.deepEqual(
      PROVIDERS.gemini.models.map((m) => m.id),
      ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']
    );
  });

  it('preserves saved selection or falls back to default when detected list is empty', () => {
    assert.equal(pickDefaultModel('gemini', [], 'my-saved-model'), 'my-saved-model');
    assert.equal(pickDefaultModel('gemini', [], ''), 'gemini-3.7-flash');
    assert.equal(pickDefaultModel('openai', [], 'my-openai-model'), 'my-openai-model');
    assert.equal(pickDefaultModel('openai', [], ''), 'gpt-4.1-mini');
  });

  it('resolveModelAfterDetection keeps custom saved model when missing from detected list', () => {
    const res = resolveModelAfterDetection('gemini', geminiModels, 'my-custom-gemini');
    assert.equal(res.model, 'my-custom-gemini');
    assert.equal(res.changed, false);
    assert.equal(res.missing, true);
    assert.equal(res.recommendedModel, 'gemini-2.5-flash');
  });

  it('resolveModelAfterDetection upgrades legacy built-in placeholder default not in detected list', () => {
    const res = resolveModelAfterDetection('gemini', geminiModels, 'gemini-3.7-flash');
    assert.equal(res.model, 'gemini-2.5-flash');
    assert.equal(res.changed, true);
    assert.equal(res.missing, false);
  });

  it('resolveModelAfterDetection switches to recommended when forceDefaultIfMissing is true', () => {
    const res = resolveModelAfterDetection('gemini', geminiModels, 'my-custom-gemini', {
      forceDefaultIfMissing: true,
    });
    assert.equal(res.model, 'gemini-2.5-flash');
    assert.equal(res.changed, true);
    assert.equal(res.missing, false);
  });

  it('resolveModelAfterDetection preserves current model when detected list is empty', () => {
    const res = resolveModelAfterDetection('gemini', [], 'my-saved-gemini');
    assert.equal(res.model, 'my-saved-gemini');
    assert.equal(res.changed, false);
    assert.equal(res.missing, false);
  });

  it('resolveModelAfterDetection preserves in-progress custom model input without switching models', () => {
    const resTyping = resolveModelAfterDetection('gemini', geminiModels, 'gemini-3.7-flash', {
      forceDefaultIfMissing: true,
      isCustomSelected: true,
      customInputValue: 'my-wip-model',
    });
    assert.equal(resTyping.isCustomSelected, true);
    assert.equal(resTyping.customInputValue, 'my-wip-model');
    assert.equal(resTyping.changed, false);
    assert.equal(resTyping.missing, false);

    // Even if user just picked "__custom__" and hasn't typed yet
    const resBlank = resolveModelAfterDetection('gemini', geminiModels, 'gemini-3.7-flash', {
      forceDefaultIfMissing: true,
      isCustomSelected: true,
      customInputValue: '',
    });
    assert.equal(resBlank.isCustomSelected, true);
    assert.equal(resBlank.customInputValue, '');
    assert.equal(resBlank.changed, false);
  });
});

describe('models: buildModelSelectState for empty list, normal list, and missing saved model', () => {
  const detected = [
    {
      id: 'gemini-2.5-flash',
      name: 'models/gemini-2.5-flash',
      displayName: 'Gemini 2.5 Flash',
      description: 'Fast translation model',
      inputTokenLimit: 1000000,
      outputTokenLimit: 65536,
    },
    {
      id: 'gemini-2.5-pro',
      name: 'models/gemini-2.5-pro',
      displayName: 'Gemini 2.5 Pro',
      description: '',
      inputTokenLimit: null,
      outputTokenLimit: null,
    },
  ];

  it('renders detected models and selects matching saved model', () => {
    const ui = buildModelSelectState({
      provider: 'gemini',
      models: detected,
      selectedModel: 'gemini-2.5-flash',
    });

    assert.equal(ui.selectedValue, 'gemini-2.5-flash');
    assert.equal(ui.isSelectedMissing, false);
    assert.equal(ui.detectedCount, 2);
    assert.equal(ui.options.length, 3);
    assert.equal(ui.options[0].label, 'Gemini 2.5 Flash (gemini-2.5-flash)');
    assert.equal(ui.options[2].value, CUSTOM_MODEL_OPTION);
    assert.equal(ui.selectedModelMeta?.id, 'gemini-2.5-flash');

    const detail = formatModelDetail(ui.selectedModelMeta);
    assert.ok(detail);
    assert.match(detail.title, /Gemini 2\.5 Flash/);
    assert.match(detail.meta, /輸入上限/);
  });

  it('preserves saved model as explicit selectable option when missing from detected list', () => {
    const ui = buildModelSelectState({
      provider: 'gemini',
      models: detected,
      selectedModel: 'my-retired-or-custom-model',
    });

    assert.equal(ui.selectedValue, 'my-retired-or-custom-model');
    assert.equal(ui.isSelectedMissing, true);
    assert.equal(ui.recommendedModel, 'gemini-2.5-flash');
    assert.equal(ui.options[0].value, 'my-retired-or-custom-model');
    assert.match(ui.options[0].label, /不在清單中/);
    assert.equal(ui.options.length, 4); // missing + 2 detected + custom
    assert.equal(ui.selectedModelMeta, null);
  });

  it('preserves custom input state and typed text when detection finishes while editing custom model', () => {
    const ui = buildModelSelectState({
      provider: 'gemini',
      models: detected,
      selectedModel: 'gemini-3.7-flash',
      isCustomSelected: true,
      customInputValue: 'my-typing-custom-model',
    });

    assert.equal(ui.selectedValue, CUSTOM_MODEL_OPTION);
    assert.equal(ui.showCustomInput, true);
    assert.equal(ui.customInputValue, 'my-typing-custom-model');
    assert.equal(ui.isSelectedMissing, false);
    assert.equal(ui.detectedCount, 2);
    assert.deepEqual(
      ui.options.map((o) => o.value),
      ['gemini-2.5-flash', 'gemini-2.5-pro', CUSTOM_MODEL_OPTION]
    );
  });

  it('lists all built-in provider options marked as not yet detected without duplicating current model when list is empty', () => {
    // Current model is one of the built-in presets -> must NOT be duplicated
    const uiPreset = buildModelSelectState({
      provider: 'gemini',
      models: [],
      selectedModel: 'gemini-3.6-flash',
    });
    assert.equal(uiPreset.selectedValue, 'gemini-3.6-flash');
    assert.equal(uiPreset.detectedCount, 0);
    assert.equal(uiPreset.isSelectedMissing, false);
    assert.deepEqual(
      uiPreset.options.map((o) => o.value),
      ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', CUSTOM_MODEL_OPTION]
    );
    for (const opt of uiPreset.options.slice(0, 3)) {
      assert.match(opt.label, /尚未偵測/);
    }

    // Current model is a custom saved model not in built-in presets -> prepended + all built-ins + custom
    const uiCustomSaved = buildModelSelectState({
      provider: 'gemini',
      models: [],
      selectedModel: 'gemini-custom-saved',
    });
    assert.equal(uiCustomSaved.selectedValue, 'gemini-custom-saved');
    assert.deepEqual(
      uiCustomSaved.options.map((o) => o.value),
      ['gemini-custom-saved', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', CUSTOM_MODEL_OPTION]
    );
    assert.match(uiCustomSaved.options[0].label, /尚未偵測/);

    // Empty API detection result for OpenAI -> still lists built-in options without duplicates
    const uiEmptyResult = buildModelSelectState({
      provider: 'openai',
      models: [],
      selectedModel: 'gpt-4.1-mini',
      emptyReason: 'empty',
    });
    assert.equal(uiEmptyResult.selectedValue, 'gpt-4.1-mini');
    assert.deepEqual(
      uiEmptyResult.options.map((o) => o.value),
      ['gpt-4.1-mini', 'gpt-5.2', 'gpt-5.4', CUSTOM_MODEL_OPTION]
    );
    assert.match(uiEmptyResult.options[0].label, /尚未偵測/);
  });

  it('formatModelOptionLabel avoids repeating identical displayName and id', () => {
    assert.equal(formatModelOptionLabel({ id: 'gpt-4.1-mini', displayName: 'gpt-4.1-mini' }), 'gpt-4.1-mini');
    assert.equal(
      formatModelOptionLabel({ id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }),
      'Gemini 2.5 Flash (gemini-2.5-flash)'
    );
  });
});

describe('storage: backward compatibility for existing saved models', () => {
  it('preserves existing saved model settings without cachedModels in localStorage', () => {
    const store = new Map([
      [
        'phonetranslate_state_v1',
        JSON.stringify({
          provider: 'gemini',
          providers: {
            gemini: {
              apiKey: 'mock-saved-key',
              model: 'models/my-legacy-gemini',
              baseUrl: '',
            },
            openai: {
              apiKey: '',
              model: 'gpt-5.2',
              baseUrl: '',
            },
          },
        }),
      ],
    ]);

    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };

    const loaded = loadState();
    assert.equal(loaded.providers.gemini.model, 'my-legacy-gemini');
    assert.deepEqual(loaded.providers.gemini.cachedModels, []);
    assert.equal(loaded.providers.gemini.modelsUpdatedAt, null);
    assert.equal(loaded.providers.openai.model, 'gpt-5.2');

    const active = getActiveProviderConfig(loaded);
    assert.equal(active.model, 'my-legacy-gemini');
    assert.equal(active.apiKey, 'mock-saved-key');
  });
});
