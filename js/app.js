import {
  LANGUAGES,
  QUICK_TARGET_LANGS,
  PROVIDERS,
  DEMO_TEXT_SAMPLE,
  DEMO_MENU_SAMPLE,
  getLanguageByCode,
} from './config.js';
import { loadState, saveState, getActiveProviderConfig } from './storage.js';
import { compressImageFile } from './image-utils.js';
import { translateText, translateImage, testConnection, listModels } from './api.js';
import {
  CUSTOM_MODEL_OPTION,
  buildModelSelectState,
  formatModelDetail,
  normalizeModelId,
  resolveModelAfterDetection,
} from './models.js';
import {
  LINE_SHARE_BASE_URL,
  MAX_LINE_SHARE_URL_LEN,
  buildTextSharePayload,
  openLineHome,
  openLineShareUrl,
} from './share.js';
import {
  commitSettingsDraft,
  createSettingsDraft,
  shouldAutoDetectModels,
  switchDraftProvider,
  updateDraftProviderConfig,
  validateConnectionTestDraft,
  validateModelDetectDraft,
} from './settings-draft.js';
import { createImageTranslationRunner } from './image-translator.js';

const state = loadState();

let currentTextResult = null;
let currentImageData = null; // { base64, mimeType, dataUrl, width, height, sizeKB, name }
let currentImageResult = null;
let showRawImageText = false;
let isTextBusy = false;
const imageTranslationRunner = createImageTranslationRunner();
let settingsDraft = null;
let modelDetectRequestId = 0;
let modelDetectAbortController = null;
let lastDetectEmpty = { gemini: false, openai: false };
let toastTimer = null;
let pendingLongShareText = '';

// DOM Elements
const els = {
  providerBadgeBtn: document.getElementById('providerBadgeBtn'),
  providerStatusDot: document.getElementById('providerStatusDot'),
  providerBadgeLabel: document.getElementById('providerBadgeLabel'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),

  sourceLangSelect: document.getElementById('sourceLangSelect'),
  targetLangSelect: document.getElementById('targetLangSelect'),
  swapLangBtn: document.getElementById('swapLangBtn'),

  setupBanner: document.getElementById('setupBanner'),
  bannerSettingsBtn: document.getElementById('bannerSettingsBtn'),
  bannerDemoBtn: document.getElementById('bannerDemoBtn'),

  textPanel: document.getElementById('textPanel'),
  imagePanel: document.getElementById('imagePanel'),
  tabTextBtn: document.getElementById('tabTextBtn'),
  tabImageBtn: document.getElementById('tabImageBtn'),

  quickTargetChips: document.getElementById('quickTargetChips'),
  textInputLabel: document.getElementById('textInputLabel'),
  pasteTextBtn: document.getElementById('pasteTextBtn'),
  clearTextBtn: document.getElementById('clearTextBtn'),
  sourceTextarea: document.getElementById('sourceTextarea'),
  charCount: document.getElementById('charCount'),
  translateTextBtn: document.getElementById('translateTextBtn'),
  textErrorBox: document.getElementById('textErrorBox'),
  textResultCard: document.getElementById('textResultCard'),
  textResultLangLabel: document.getElementById('textResultLangLabel'),
  textDetectedBadge: document.getElementById('textDetectedBadge'),
  translatedOutput: document.getElementById('translatedOutput'),
  pronunciationOutput: document.getElementById('pronunciationOutput'),
  notesOutput: document.getElementById('notesOutput'),
  copyTextBtn: document.getElementById('copyTextBtn'),
  shareTextLineBtn: document.getElementById('shareTextLineBtn'),
  showLargeTextBtn: document.getElementById('showLargeTextBtn'),

  modeStructuredBtn: document.getElementById('modeStructuredBtn'),
  modePlainBtn: document.getElementById('modePlainBtn'),
  cameraInput: document.getElementById('cameraInput'),
  galleryInput: document.getElementById('galleryInput'),
  imageUploadCard: document.getElementById('imageUploadCard'),
  takePhotoBtn: document.getElementById('takePhotoBtn'),
  pickGalleryBtn: document.getElementById('pickGalleryBtn'),
  tryMenuDemoBtn: document.getElementById('tryMenuDemoBtn'),
  imagePreviewCard: document.getElementById('imagePreviewCard'),
  previewThumb: document.getElementById('previewThumb'),
  previewTitle: document.getElementById('previewTitle'),
  previewMeta: document.getElementById('previewMeta'),
  changePhotoBtn: document.getElementById('changePhotoBtn'),
  retranslateImageBtn: document.getElementById('retranslateImageBtn'),
  imageLoadingCard: document.getElementById('imageLoadingCard'),
  imageErrorBox: document.getElementById('imageErrorBox'),
  imageResultArea: document.getElementById('imageResultArea'),
  imageSceneBadge: document.getElementById('imageSceneBadge'),
  imageDetectedBadge: document.getElementById('imageDetectedBadge'),
  toggleRawViewBtn: document.getElementById('toggleRawViewBtn'),
  copyImageResultBtn: document.getElementById('copyImageResultBtn'),
  shareImageLineBtn: document.getElementById('shareImageLineBtn'),
  imageSummaryText: document.getElementById('imageSummaryText'),
  structuredResultsContainer: document.getElementById('structuredResultsContainer'),
  plainImageResultCard: document.getElementById('plainImageResultCard'),
  plainImageResultText: document.getElementById('plainImageResultText'),
  menuTapHint: document.getElementById('menuTapHint'),

  settingsBackdrop: document.getElementById('settingsBackdrop'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  chooseGeminiBtn: document.getElementById('chooseGeminiBtn'),
  chooseOpenAIBtn: document.getElementById('chooseOpenAIBtn'),
  apiKeyLabel: document.getElementById('apiKeyLabel'),
  apiKeyHelpLink: document.getElementById('apiKeyHelpLink'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  toggleKeyVisibilityBtn: document.getElementById('toggleKeyVisibilityBtn'),
  refreshModelsBtn: document.getElementById('refreshModelsBtn'),
  modelSelect: document.getElementById('modelSelect'),
  customModelInput: document.getElementById('customModelInput'),
  modelCountText: document.getElementById('modelCountText'),
  modelUpdatedText: document.getElementById('modelUpdatedText'),
  modelDetailBox: document.getElementById('modelDetailBox'),
  modelDetailTitle: document.getElementById('modelDetailTitle'),
  modelDetailDesc: document.getElementById('modelDetailDesc'),
  modelDetailMeta: document.getElementById('modelDetailMeta'),
  modelStatusBox: document.getElementById('modelStatusBox'),
  baseUrlInput: document.getElementById('baseUrlInput'),
  themePills: document.getElementById('themePills'),
  testStatusBox: document.getElementById('testStatusBox'),
  testConnectionBtn: document.getElementById('testConnectionBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),

  largeOverlay: document.getElementById('largeOverlay'),
  closeLargeOverlayBtn: document.getElementById('closeLargeOverlayBtn'),
  largeOverlayTag: document.getElementById('largeOverlayTag'),
  largeOverlayMain: document.getElementById('largeOverlayMain'),
  largeOverlaySub: document.getElementById('largeOverlaySub'),
  largeOverlayPrice: document.getElementById('largeOverlayPrice'),

  longShareBackdrop: document.getElementById('longShareBackdrop'),
  closeLongShareBtn: document.getElementById('closeLongShareBtn'),
  longShareNativeBtn: document.getElementById('longShareNativeBtn'),
  longShareCopyBtn: document.getElementById('longShareCopyBtn'),
  longShareChunksLabel: document.getElementById('longShareChunksLabel'),
  longShareChunksList: document.getElementById('longShareChunksList'),

  toast: document.getElementById('toast'),
};

function init() {
  populateLanguageSelects();
  applyTheme(state.preferences.theme);
  renderProviderStatus();
  switchTab(state.preferences.activeTab || 'text', false);
  updateImageModeUI();
  bindEvents();
  registerServiceWorker();
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration errors in unsupported contexts
      });
    });
  }
}

function populateLanguageSelects() {
  els.sourceLangSelect.innerHTML = '';
  els.targetLangSelect.innerHTML = '';

  for (const lang of LANGUAGES) {
    const srcOpt = document.createElement('option');
    srcOpt.value = lang.code;
    srcOpt.textContent = lang.label;
    els.sourceLangSelect.appendChild(srcOpt);

    if (!lang.sourceOnly) {
      const tgtOpt = document.createElement('option');
      tgtOpt.value = lang.code;
      tgtOpt.textContent = lang.label;
      els.targetLangSelect.appendChild(tgtOpt);
    }
  }
}

function getCurrentLangPair() {
  const isImage = state.preferences.activeTab === 'image';
  return {
    source: isImage ? state.preferences.imageSource : state.preferences.textSource,
    target: isImage ? state.preferences.imageTarget : state.preferences.textTarget,
  };
}

function setCurrentLangPair(source, target) {
  if (state.preferences.activeTab === 'image') {
    state.preferences.imageSource = source;
    state.preferences.imageTarget = target;
  } else {
    state.preferences.textSource = source;
    state.preferences.textTarget = target;
  }
  saveState(state);
  syncLanguageUI();
}

function syncLanguageUI() {
  const { source, target } = getCurrentLangPair();
  els.sourceLangSelect.value = source;
  els.targetLangSelect.value = target;
  els.textInputLabel.textContent = getLanguageByCode(source).label;
  els.textResultLangLabel.textContent = getLanguageByCode(target).label;
  renderQuickTargetChips();
}

function renderQuickTargetChips() {
  const { target } = getCurrentLangPair();
  els.quickTargetChips.innerHTML = '<span class="chip-prefix">快速翻譯成：</span>';

  for (const code of QUICK_TARGET_LANGS) {
    const lang = getLanguageByCode(code);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `quick-chip${target === code ? ' active' : ''}`;
    btn.textContent = lang.label;
    btn.addEventListener('click', () => {
      const { source } = getCurrentLangPair();
      // If user picks same target as source, automatically swap source to auto or zh-TW
      let nextSource = source;
      if (source === code) {
        nextSource = code === 'zh-TW' ? 'auto' : 'zh-TW';
      }
      setCurrentLangPair(nextSource, code);
    });
    els.quickTargetChips.appendChild(btn);
  }
}

function switchTab(tab, persist = true) {
  state.preferences.activeTab = tab;
  if (persist) saveState(state);

  const isText = tab === 'text';
  els.textPanel.hidden = !isText;
  els.imagePanel.hidden = isText;

  els.tabTextBtn.classList.toggle('active', isText);
  els.tabImageBtn.classList.toggle('active', !isText);
  els.tabTextBtn.setAttribute('aria-current', isText ? 'page' : 'false');
  els.tabImageBtn.setAttribute('aria-current', !isText ? 'page' : 'false');

  syncLanguageUI();
}

function renderProviderStatus() {
  const active = getActiveProviderConfig(state);
  const hasKey = Boolean(active.apiKey);

  const providerShortNames = {
    gemini: 'Gemini',
    openai: 'OpenAI',
  };
  els.providerStatusDot.className = `status-dot ${hasKey ? 'ready' : 'missing'}`;
  els.providerBadgeLabel.textContent = hasKey
    ? providerShortNames[active.provider] || active.name
    : '未設定 API';

  els.setupBanner.hidden = hasKey;
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

async function copyToClipboard(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('已複製到剪貼簿');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('已複製到剪貼簿');
  }
}

function splitTextForLineShare(text) {
  // Reserve ~45 encoded chars for prefix like "（12/12）\n"
  const maxEncodedChunk = MAX_LINE_SHARE_URL_LEN - LINE_SHARE_BASE_URL.length - 45;
  const rawChunks = [];
  const lines = text.split('\n');
  let current = '';

  const splitLongLine = (line) => {
    let remaining = line;
    while (remaining.length > 0) {
      let low = 1;
      let high = remaining.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (encodeURIComponent(remaining.slice(0, mid)).length <= maxEncodedChunk) {
          low = mid;
        } else {
          high = mid - 1;
        }
      }
      rawChunks.push(remaining.slice(0, low));
      remaining = remaining.slice(low);
    }
  };

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (encodeURIComponent(candidate).length <= maxEncodedChunk) {
      current = candidate;
      continue;
    }

    if (current) {
      rawChunks.push(current);
      current = '';
    }

    if (encodeURIComponent(line).length <= maxEncodedChunk) {
      current = line;
    } else {
      splitLongLine(line);
    }
  }

  if (current) {
    rawChunks.push(current);
  }

  const total = rawChunks.length;
  return rawChunks.map((chunk, idx) => `（${idx + 1}/${total}）\n${chunk}`);
}

function openLongShareModal(text) {
  pendingLongShareText = text;
  const canNativeShare = typeof navigator.share === 'function';
  els.longShareNativeBtn.hidden = !canNativeShare;

  const chunks = splitTextForLineShare(text);
  els.longShareChunksLabel.textContent = `或分段依序分享到 LINE（共 ${chunks.length} 段，完整保留內容）`;
  els.longShareChunksList.innerHTML = '';

  chunks.forEach((chunkText, idx) => {
    const card = document.createElement('div');
    card.className = 'long-share-chunk-card';

    const info = document.createElement('div');
    info.className = 'long-share-chunk-info';

    const title = document.createElement('strong');
    title.textContent = `第 ${idx + 1} / ${chunks.length} 段`;

    const preview = document.createElement('span');
    preview.className = 'long-share-chunk-preview';
    const firstBodyLine = chunkText.split('\n').slice(1).find((l) => l.trim()) || '';
    preview.textContent = firstBodyLine;

    info.appendChild(title);
    info.appendChild(preview);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-chip-btn line-share-btn long-share-chunk-btn';
    btn.textContent = '分享到 LINE';
    btn.addEventListener('click', () => {
      openLineShareUrl(chunkText);
      btn.classList.add('sent');
      btn.textContent = '已開啟 ✓';
    });

    card.appendChild(info);
    card.appendChild(btn);
    els.longShareChunksList.appendChild(card);
  });

  els.longShareBackdrop.hidden = false;
}

function closeLongShareModal() {
  els.longShareBackdrop.hidden = true;
}

async function shareToLine(text) {
  if (!text) {
    showToast('目前沒有可分享的翻譯結果');
    return;
  }

  if (LINE_SHARE_BASE_URL.length + encodeURIComponent(text).length <= MAX_LINE_SHARE_URL_LEN) {
    openLineShareUrl(text);
    return;
  }

  // Long content: prefer OS native share sheet (no URL length limit, can pick LINE directly)
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: '隨行譯翻譯結果',
        text,
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
      // Fall through to long-share options sheet on unsupported/blocked contexts
    }
  }

  openLongShareModal(text);
}

function openLargeOverlay({ tag, main, sub = '', price = '' }) {
  els.largeOverlayTag.textContent = tag;
  els.largeOverlayMain.textContent = main;
  els.largeOverlaySub.textContent = sub;
  els.largeOverlaySub.hidden = !sub;
  els.largeOverlayPrice.textContent = price;
  els.largeOverlayPrice.hidden = !price;
  els.largeOverlay.hidden = false;
}

function closeLargeOverlay() {
  els.largeOverlay.hidden = true;
}

/* ==========================================================================
   Text Translation Flow
   ========================================================================== */

function updateCharCount() {
  const text = els.sourceTextarea.value;
  els.charCount.textContent = `${text.length} 字`;
  els.clearTextBtn.hidden = text.length === 0;
  // Auto-grow textarea height smoothly
  els.sourceTextarea.style.height = 'auto';
  els.sourceTextarea.style.height = `${Math.min(280, Math.max(112, els.sourceTextarea.scrollHeight))}px`;
}

function setTextBusy(busy) {
  isTextBusy = busy;
  els.translateTextBtn.disabled = busy;
  els.translateTextBtn.querySelector('.btn-label').textContent = busy ? '翻譯中...' : '翻譯文字';
  els.translateTextBtn.querySelector('.spinner').hidden = !busy;
}

function renderTextResult(result, targetCode) {
  currentTextResult = result;
  els.textErrorBox.hidden = true;
  els.textResultCard.hidden = false;
  els.textResultLangLabel.textContent = getLanguageByCode(targetCode).label;

  if (result.detectedLanguage) {
    els.textDetectedBadge.textContent = `來源：${result.detectedLanguage}`;
    els.textDetectedBadge.hidden = false;
  } else {
    els.textDetectedBadge.hidden = true;
  }

  els.translatedOutput.textContent = result.translatedText;
  els.pronunciationOutput.textContent = result.pronunciation || '';
  els.pronunciationOutput.hidden = !result.pronunciation;
  els.notesOutput.textContent = result.notes || '';
  els.notesOutput.hidden = !result.notes;
}

async function handleTranslateText() {
  if (isTextBusy) return;
  const text = els.sourceTextarea.value.trim();
  if (!text) {
    showToast('請先輸入要翻譯的文字');
    els.sourceTextarea.focus();
    return;
  }

  const config = getActiveProviderConfig(state);
  if (!config.apiKey) {
    openSettingsModal();
    showToast('請先填入 Gemini 或 OpenAI API Key');
    return;
  }

  const { source, target } = getCurrentLangPair();
  els.textErrorBox.hidden = true;
  setTextBusy(true);

  try {
    const result = await translateText({
      text,
      sourceLang: source,
      targetLang: target,
      config,
    });
    renderTextResult({ ...result, sourceText: text }, target);
  } catch (err) {
    els.textErrorBox.textContent = err.message || '翻譯失敗，請稍後再試。';
    els.textErrorBox.hidden = false;
  } finally {
    setTextBusy(false);
  }
}

function loadTextDemo() {
  switchTab('text');
  setCurrentLangPair(DEMO_TEXT_SAMPLE.sourceLang, DEMO_TEXT_SAMPLE.targetLang);
  els.sourceTextarea.value = DEMO_TEXT_SAMPLE.input;
  updateCharCount();
  renderTextResult(
    { ...DEMO_TEXT_SAMPLE.result, sourceText: DEMO_TEXT_SAMPLE.input },
    DEMO_TEXT_SAMPLE.targetLang
  );
  showToast('已載入文字翻譯範例');
}

/* ==========================================================================
   Image / Menu Translation Flow
   ========================================================================== */

function updateImageModeUI() {
  const structured = Boolean(state.preferences.imageStructured);
  els.modeStructuredBtn.classList.toggle('active', structured);
  els.modePlainBtn.classList.toggle('active', !structured);
  els.modeStructuredBtn.setAttribute('aria-selected', String(structured));
  els.modePlainBtn.setAttribute('aria-selected', String(!structured));
}

function setImageBusy(busy) {
  els.retranslateImageBtn.disabled = busy;
  els.retranslateImageBtn.querySelector('.btn-label').textContent = busy ? '辨識與翻譯中...' : '重新翻譯圖片';
  els.retranslateImageBtn.querySelector('.spinner').hidden = !busy;
  els.imageLoadingCard.hidden = !busy;
}

async function handleImageFileSelected(file) {
  if (!file) return;
  els.imageErrorBox.hidden = true;
  const selectionId = imageTranslationRunner.invalidate(setImageBusy);

  try {
    const compressed = await compressImageFile(file);
    if (selectionId !== imageTranslationRunner.latestId) return;

    currentImageData = {
      ...compressed,
      name: file.name || '相簿照片',
    };

    els.previewThumb.src = compressed.dataUrl;
    els.previewTitle.textContent = currentImageData.name;
    els.previewMeta.textContent = `${compressed.width} × ${compressed.height}・約 ${compressed.sizeKB} KB`;

    els.imageUploadCard.hidden = true;
    els.imagePreviewCard.hidden = false;
    els.imageResultArea.hidden = true;

    const config = getActiveProviderConfig(state);
    if (config.apiKey) {
      await handleTranslateImage({ force: true });
    } else {
      els.retranslateImageBtn.querySelector('.btn-label').textContent = '開始翻譯圖片';
      showToast('已載入圖片，請先設定 API Key 後翻譯');
    }
  } catch (err) {
    if (selectionId !== imageTranslationRunner.latestId) return;
    els.imageErrorBox.textContent = err.message || '圖片處理失敗，請換一張再試。';
    els.imageErrorBox.hidden = false;
  }
}

async function handleTranslateImage({ force = false } = {}) {
  if (!currentImageData) return;
  if (!force && imageTranslationRunner.isBusy) return;

  const config = getActiveProviderConfig(state);
  if (!config.apiKey) {
    openSettingsModal();
    showToast('請先填入 Gemini 或 OpenAI API Key');
    return;
  }

  const imageToTranslate = currentImageData;
  const { source, target } = getCurrentLangPair();
  els.imageErrorBox.hidden = true;
  els.imageResultArea.hidden = true;

  await imageTranslationRunner.run(
    () =>
      translateImage({
        image: imageToTranslate,
        sourceLang: source,
        targetLang: target,
        structured: Boolean(state.preferences.imageStructured),
        config,
      }),
    {
      force,
      onBusyChange: setImageBusy,
      onSuccess: (result) => renderImageResult(result),
      onError: (err) => {
        els.imageErrorBox.textContent = err.message || '圖片翻譯失敗，請稍後再試。';
        els.imageErrorBox.hidden = false;
      },
    }
  );
}

function renderImageResult(result) {
  currentImageResult = result;
  const hasSections = Array.isArray(result.sections) && result.sections.some((s) => s.items?.length > 0);
  showRawImageText = !hasSections;

  els.imageSceneBadge.textContent = result.sceneType || '圖片翻譯';
  els.imageDetectedBadge.textContent = result.detectedLanguage ? `偵測：${result.detectedLanguage}` : '';
  els.imageDetectedBadge.hidden = !result.detectedLanguage;

  els.imageSummaryText.textContent = result.summary || '';
  els.imageSummaryText.hidden = !result.summary;

  els.toggleRawViewBtn.hidden = !hasSections;
  els.toggleRawViewBtn.textContent = showRawImageText ? '結構卡片' : '純文字';

  // Render structured menu / item sections
  els.structuredResultsContainer.innerHTML = '';
  if (hasSections) {
    for (const section of result.sections) {
      if (!section.items || section.items.length === 0) continue;

      const sectionEl = document.createElement('div');
      sectionEl.className = 'menu-section';

      if (section.title) {
        const headerEl = document.createElement('div');
        headerEl.className = 'menu-section-header';
        headerEl.textContent = section.title;
        sectionEl.appendChild(headerEl);
      }

      for (const item of section.items) {
        const itemBtn = document.createElement('button');
        itemBtn.type = 'button';
        itemBtn.className = 'menu-item-btn';

        const topRow = document.createElement('div');
        topRow.className = 'menu-item-top';

        const titleEl = document.createElement('span');
        titleEl.className = 'menu-item-translated';
        titleEl.textContent = item.translated || item.original || '';
        topRow.appendChild(titleEl);

        if (item.price) {
          const priceEl = document.createElement('span');
          priceEl.className = 'menu-item-price';
          priceEl.textContent = item.price;
          topRow.appendChild(priceEl);
        }

        itemBtn.appendChild(topRow);

        if (item.original && item.original !== item.translated) {
          const origEl = document.createElement('span');
          origEl.className = 'menu-item-original';
          origEl.textContent = item.original;
          itemBtn.appendChild(origEl);
        }

        if (item.note) {
          const noteEl = document.createElement('span');
          noteEl.className = 'menu-item-note';
          noteEl.textContent = item.note;
          itemBtn.appendChild(noteEl);
        }

        itemBtn.addEventListener('click', () => {
          openLargeOverlay({
            tag: '點餐 / 詢問時可出示此畫面',
            main: item.original || item.translated,
            sub: item.original ? item.translated : item.note || '',
            price: item.price || '',
          });
        });

        sectionEl.appendChild(itemBtn);
      }

      els.structuredResultsContainer.appendChild(sectionEl);
    }
  }

  // Render plain text view
  els.plainImageResultText.textContent = buildPlainCopyText(result);
  updateImageResultViewMode();
  els.imageResultArea.hidden = false;
}

function updateImageResultViewMode() {
  const hasSections = els.structuredResultsContainer.children.length > 0;
  const showingPlain = showRawImageText || !hasSections;
  els.structuredResultsContainer.hidden = showingPlain;
  els.plainImageResultCard.hidden = !showingPlain;
  els.menuTapHint.hidden = showingPlain;
  els.toggleRawViewBtn.textContent = showingPlain ? '結構卡片' : '純文字';
}

function buildPlainCopyText(result) {
  if (!result) return '';
  if (result.sections && result.sections.length > 0) {
    const lines = [];
    if (result.summary) lines.push(result.summary, '');
    for (const sec of result.sections) {
      if (sec.title) lines.push(`【${sec.title}】`);
      for (const item of sec.items || []) {
        const pricePart = item.price ? ` (${item.price})` : '';
        const origPart = item.original ? ` / ${item.original}` : '';
        lines.push(`• ${item.translated}${pricePart}${origPart}`);
        if (item.note) lines.push(`  ${item.note}`);
      }
      lines.push('');
    }
    return lines.join('\n').trim();
  }
  return result.fullText || '';
}

function loadMenuDemo() {
  switchTab('image');
  setCurrentLangPair(DEMO_MENU_SAMPLE.sourceLang, DEMO_MENU_SAMPLE.targetLang);
  els.imageUploadCard.hidden = false;
  els.imagePreviewCard.hidden = true;
  els.imageErrorBox.hidden = true;
  renderImageResult(DEMO_MENU_SAMPLE.result);
  showToast('已載入日式拉麵菜單翻譯範例');
}

/* ==========================================================================
   Settings Modal
   ========================================================================== */

function setModelStatus(message = '', variant = 'info') {
  if (!message) {
    els.modelStatusBox.textContent = '';
    els.modelStatusBox.className = 'status-box';
    els.modelStatusBox.hidden = true;
    return;
  }
  els.modelStatusBox.textContent = message;
  els.modelStatusBox.className = `status-box ${variant}`;
  els.modelStatusBox.hidden = false;
}

function formatModelUpdatedAt(ts) {
  if (!ts) return '';
  try {
    return `上次更新：${new Date(ts).toLocaleString('zh-TW')}`;
  } catch {
    return '';
  }
}

function setModelRefreshBusy(busy) {
  els.refreshModelsBtn.disabled = busy;
  els.refreshModelsBtn.textContent = busy ? '偵測中...' : '↻ 重新整理清單';
}

function cancelModelDetection() {
  modelDetectRequestId += 1;
  if (modelDetectAbortController) {
    modelDetectAbortController.abort();
    modelDetectAbortController = null;
  }
  setModelRefreshBusy(false);
}

function renderModelDetail(modelMeta) {
  const detail = formatModelDetail(modelMeta);
  if (!detail) {
    els.modelDetailBox.hidden = true;
    return;
  }
  els.modelDetailTitle.textContent = detail.title;
  els.modelDetailDesc.textContent = detail.description;
  els.modelDetailDesc.hidden = !detail.description;
  els.modelDetailMeta.textContent = detail.meta;
  els.modelDetailMeta.hidden = !detail.meta;
  els.modelDetailBox.hidden = false;
}

function renderModelPicker(
  providerId,
  { preserveStatus = false, isCustomSelected = false, customInputValue = '' } = {}
) {
  const saved = settingsDraft?.providers?.[providerId] || state.providers[providerId] || {};
  const cachedModels = Array.isArray(saved.cachedModels) ? saved.cachedModels : [];
  const pickerState = buildModelSelectState({
    provider: providerId,
    models: cachedModels,
    selectedModel: saved.model || '',
    emptyReason: lastDetectEmpty[providerId] ? 'empty' : '',
    isCustomSelected,
    customInputValue,
  });

  els.modelSelect.innerHTML = '';
  for (const optDef of pickerState.options) {
    const opt = document.createElement('option');
    opt.value = optDef.value;
    opt.textContent = optDef.label;
    els.modelSelect.appendChild(opt);
  }

  els.modelSelect.value = pickerState.selectedValue;
  els.customModelInput.hidden = !pickerState.showCustomInput;
  if (els.customModelInput.value !== pickerState.customInputValue) {
    els.customModelInput.value = pickerState.customInputValue;
  }

  if (pickerState.detectedCount > 0) {
    els.modelCountText.textContent = `共偵測到 ${pickerState.detectedCount} 個可用模型`;
    els.modelUpdatedText.textContent = formatModelUpdatedAt(saved.modelsUpdatedAt);
  } else if (lastDetectEmpty[providerId]) {
    els.modelCountText.textContent = '尚未偵測到可用於翻譯的模型（目前顯示內建選項）';
    els.modelUpdatedText.textContent = formatModelUpdatedAt(saved.modelsUpdatedAt);
  } else {
    els.modelCountText.textContent = '尚未偵測可用模型（目前顯示內建選項，輸入 API Key 後將自動偵測）';
    els.modelUpdatedText.textContent = '';
  }

  renderModelDetail(pickerState.selectedModelMeta);

  if (!preserveStatus) {
    if (pickerState.isSelectedMissing) {
      setModelStatus(
        `目前設定的模型「${pickerState.selectedValue}」不在偵測清單中；您仍可維持使用，或改選下方可用模型（建議：${pickerState.recommendedModel}）。`,
        'warn'
      );
    } else {
      setModelStatus('');
    }
  }
}

async function detectModelsForDraft({ trigger = 'manual', forceDefaultIfMissing = false } = {}) {
  if (!settingsDraft) return false;
  const providerId = settingsDraft.provider;
  const meta = PROVIDERS[providerId];
  const draft = collectDraftProviderConfig();

  const validation = validateModelDetectDraft(draft);
  if (!validation.ok) {
    if (trigger === 'manual') {
      setModelStatus(validation.error, 'err');
      els.apiKeyInput.focus();
    }
    return false;
  }

  // Persist current draft text inputs before async fetch; if credentials changed,
  // clear stale cachedModels/modelsUpdatedAt immediately so failed/cancelled runs
  // never keep the previous key's model list.
  const { invalidated } = updateDraftProviderConfig(settingsDraft, providerId, draft);
  if (invalidated) {
    lastDetectEmpty[providerId] = false;
    const liveCustomSelected = els.modelSelect.value === CUSTOM_MODEL_OPTION;
    const liveCustomValue = els.customModelInput.value;
    renderModelPicker(providerId, {
      preserveStatus: true,
      isCustomSelected: liveCustomSelected,
      customInputValue: liveCustomValue,
    });
  }

  cancelModelDetection();
  const requestId = modelDetectRequestId;
  const controller = new AbortController();
  modelDetectAbortController = controller;

  setModelRefreshBusy(true);
  setModelStatus(`正在偵測 ${meta.name} 可用模型...`, 'info');

  const resolvedBaseUrl = (draft.baseUrl || meta.defaultBaseUrl).replace(/\/+$/, '');

  try {
    const models = await listModels(
      {
        provider: providerId,
        name: meta.name,
        apiKey: draft.apiKey,
        baseUrl: resolvedBaseUrl,
      },
      { signal: controller.signal }
    );

    if (requestId !== modelDetectRequestId || !settingsDraft || settingsDraft.provider !== providerId) {
      return false;
    }

    const now = Date.now();
    const isCustomSelected = els.modelSelect.value === CUSTOM_MODEL_OPTION;
    const customInputValue = els.customModelInput.value;
    const currentModel = settingsDraft.providers[providerId]?.model || draft.model || meta.defaultModel;

    if (models.length === 0) {
      lastDetectEmpty[providerId] = true;
      settingsDraft.providers[providerId] = {
        ...settingsDraft.providers[providerId],
        model: currentModel,
        cachedModels: [],
        modelsUpdatedAt: now,
      };
      renderModelPicker(providerId, {
        preserveStatus: true,
        isCustomSelected,
        customInputValue,
      });
      setModelStatus(
        isCustomSelected
          ? '未偵測到適用於翻譯的可用模型，已保留您正在輸入的自訂模型名稱。'
          : `未偵測到適用於翻譯的可用模型，已維持目前設定（${currentModel}），翻譯功能仍可使用。`,
        'warn'
      );
      return true;
    }

    lastDetectEmpty[providerId] = false;
    const resolution = resolveModelAfterDetection(providerId, models, currentModel, {
      forceDefaultIfMissing,
      isCustomSelected,
      customInputValue,
    });

    settingsDraft.providers[providerId] = {
      ...settingsDraft.providers[providerId],
      model: resolution.isCustomSelected ? currentModel : resolution.model,
      cachedModels: models,
      modelsUpdatedAt: now,
    };

    renderModelPicker(providerId, {
      preserveStatus: true,
      isCustomSelected: resolution.isCustomSelected,
      customInputValue: resolution.customInputValue,
    });

    if (resolution.isCustomSelected) {
      setModelStatus(
        `已載入 ${models.length} 個可用模型，並保留您正在輸入的自訂模型名稱。`,
        'ok'
      );
    } else if (resolution.missing) {
      setModelStatus(
        `已載入 ${models.length} 個可用模型；目前設定的「${resolution.model}」不在清單中，您可維持使用或改選下方可用模型（建議：${resolution.recommendedModel}）。`,
        'warn'
      );
    } else if (resolution.changed) {
      setModelStatus(
        `已偵測到 ${models.length} 個可用模型，並自動選取 ${resolution.model}。`,
        'ok'
      );
    } else {
      setModelStatus(`已成功載入 ${models.length} 個可用模型。`, 'ok');
    }
    return true;
  } catch (err) {
    if (
      err?.name === 'AbortError' ||
      requestId !== modelDetectRequestId ||
      !settingsDraft ||
      settingsDraft.provider !== providerId
    ) {
      return false;
    }

    setModelStatus(
      `${err?.message || '偵測模型清單失敗。'}（已維持目前模型設定，仍可繼續翻譯）`,
      'err'
    );
    return false;
  } finally {
    if (requestId === modelDetectRequestId) {
      modelDetectAbortController = null;
      setModelRefreshBusy(false);
    }
  }
}

function openSettingsModal() {
  cancelModelDetection();
  settingsDraft = createSettingsDraft(state);
  lastDetectEmpty = { gemini: false, openai: false };
  els.testStatusBox.hidden = true;
  renderSettingsFields(settingsDraft.provider);
  renderThemePills();
  els.settingsBackdrop.hidden = false;

  const activeProvider = settingsDraft.provider;
  if (shouldAutoDetectModels(settingsDraft.providers[activeProvider])) {
    detectModelsForDraft({ trigger: 'auto', forceDefaultIfMissing: false });
  }
}

function closeSettingsModal() {
  cancelModelDetection();
  settingsDraft = null;
  els.settingsBackdrop.hidden = true;
}

function renderSettingsFields(providerId) {
  const meta = PROVIDERS[providerId];
  const saved = settingsDraft?.providers?.[providerId] || state.providers[providerId] || {};

  els.chooseGeminiBtn.classList.toggle('selected', providerId === 'gemini');
  els.chooseOpenAIBtn.classList.toggle('selected', providerId === 'openai');

  els.apiKeyLabel.textContent = `${meta.name} API Key`;
  els.apiKeyHelpLink.href = meta.keyHelpUrl;
  els.apiKeyInput.placeholder = meta.keyPlaceholder;
  els.apiKeyInput.value = saved.apiKey || '';
  els.apiKeyInput.type = 'password';
  els.toggleKeyVisibilityBtn.textContent = '顯示';

  els.baseUrlInput.value = saved.baseUrl || '';
  els.baseUrlInput.placeholder = `預設：${meta.defaultBaseUrl}`;

  renderModelPicker(providerId);
}

function collectDraftProviderConfig() {
  const activeDraftProvider = settingsDraft?.provider || state.provider;
  const meta = PROVIDERS[activeDraftProvider];
  const existingModel = settingsDraft?.providers?.[activeDraftProvider]?.model || '';
  const selectedModel =
    els.modelSelect.value === CUSTOM_MODEL_OPTION
      ? normalizeModelId(activeDraftProvider, els.customModelInput.value) || existingModel || meta.defaultModel
      : normalizeModelId(activeDraftProvider, els.modelSelect.value) || existingModel || meta.defaultModel;

  return {
    apiKey: els.apiKeyInput.value.trim(),
    model: selectedModel,
    baseUrl: els.baseUrlInput.value.trim(),
  };
}

function persistDraftIntoState() {
  commitSettingsDraft(state, settingsDraft, collectDraftProviderConfig());
  saveState(state);
  renderProviderStatus();
}

function renderThemePills() {
  const current = state.preferences.theme || 'auto';
  els.themePills.querySelectorAll('.theme-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === current);
  });
}

async function handleTestConnection() {
  const activeDraftProvider = settingsDraft?.provider || state.provider;
  const draft = collectDraftProviderConfig();
  const validation = validateConnectionTestDraft(draft);
  if (!validation.ok) {
    els.testStatusBox.className = 'status-box err';
    els.testStatusBox.textContent = validation.error;
    els.testStatusBox.hidden = false;
    els.apiKeyInput.focus();
    return;
  }

  const meta = PROVIDERS[activeDraftProvider];
  const config = {
    provider: activeDraftProvider,
    name: meta.name,
    apiKey: draft.apiKey,
    model: draft.model,
    baseUrl: (draft.baseUrl || meta.defaultBaseUrl).replace(/\/+$/, ''),
  };

  els.testConnectionBtn.disabled = true;
  els.testConnectionBtn.textContent = '測試中...';
  els.testStatusBox.hidden = true;

  try {
    const res = await testConnection(config);
    els.testStatusBox.className = 'status-box ok';
    els.testStatusBox.textContent = res.message;
    els.testStatusBox.hidden = false;
  } catch (err) {
    els.testStatusBox.className = 'status-box err';
    els.testStatusBox.textContent = err.message || '連線測試失敗';
    els.testStatusBox.hidden = false;
  } finally {
    els.testConnectionBtn.disabled = false;
    els.testConnectionBtn.textContent = '測試連線';
  }
}

/* ==========================================================================
   Event Bindings
   ========================================================================== */

function bindEvents() {
  // Navigation tabs
  els.tabTextBtn.addEventListener('click', () => switchTab('text'));
  els.tabImageBtn.addEventListener('click', () => switchTab('image'));

  // Language selectors & swap
  els.sourceLangSelect.addEventListener('change', () => {
    const nextSource = els.sourceLangSelect.value;
    let nextTarget = els.targetLangSelect.value;
    if (nextSource !== 'auto' && nextSource === nextTarget) {
      nextTarget = nextSource === 'zh-TW' ? 'ja' : 'zh-TW';
    }
    setCurrentLangPair(nextSource, nextTarget);
  });

  els.targetLangSelect.addEventListener('change', () => {
    let nextSource = els.sourceLangSelect.value;
    const nextTarget = els.targetLangSelect.value;
    if (nextSource === nextTarget) {
      nextSource = nextTarget === 'zh-TW' ? 'auto' : 'zh-TW';
    }
    setCurrentLangPair(nextSource, nextTarget);
  });

  els.swapLangBtn.addEventListener('click', () => {
    els.swapLangBtn.classList.toggle('rotated');
    const { source, target } = getCurrentLangPair();
    if (source === 'auto') {
      // Swap target into source, and default target to Traditional Chinese (or English if already zh-TW)
      const nextTarget = target === 'zh-TW' ? 'ja' : 'zh-TW';
      setCurrentLangPair(target, nextTarget);
    } else {
      setCurrentLangPair(target, source);
    }

    // If text tab has a translation result, swap it into input for quick back-translation
    if (state.preferences.activeTab === 'text' && currentTextResult?.translatedText) {
      els.sourceTextarea.value = currentTextResult.translatedText;
      updateCharCount();
    }
  });

  // Setup banner
  els.bannerSettingsBtn.addEventListener('click', openSettingsModal);
  els.bannerDemoBtn.addEventListener('click', () => {
    if (state.preferences.activeTab === 'image') {
      loadMenuDemo();
    } else {
      loadTextDemo();
    }
  });

  // Text panel events
  els.sourceTextarea.addEventListener('input', updateCharCount);
  els.sourceTextarea.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleTranslateText();
    }
  });

  els.pasteTextBtn.addEventListener('click', async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        els.sourceTextarea.value = clip;
        updateCharCount();
        showToast('已貼上文字');
      }
    } catch {
      showToast('請直接在輸入框長按貼上');
      els.sourceTextarea.focus();
    }
  });

  els.clearTextBtn.addEventListener('click', () => {
    els.sourceTextarea.value = '';
    updateCharCount();
    els.textResultCard.hidden = true;
    els.textErrorBox.hidden = true;
    currentTextResult = null;
    els.sourceTextarea.focus();
  });

  els.translateTextBtn.addEventListener('click', handleTranslateText);
  els.copyTextBtn.addEventListener('click', () => copyToClipboard(currentTextResult?.translatedText || ''));
  els.shareTextLineBtn.addEventListener('click', () => shareToLine(buildTextSharePayload(currentTextResult)));
  els.showLargeTextBtn.addEventListener('click', () => {
    if (!currentTextResult?.translatedText) return;
    const { target } = getCurrentLangPair();
    openLargeOverlay({
      tag: getLanguageByCode(target).label,
      main: currentTextResult.translatedText,
      sub: currentTextResult.pronunciation || '',
    });
  });

  // Image panel events
  els.modeStructuredBtn.addEventListener('click', () => {
    state.preferences.imageStructured = true;
    saveState(state);
    updateImageModeUI();
  });

  els.modePlainBtn.addEventListener('click', () => {
    state.preferences.imageStructured = false;
    saveState(state);
    updateImageModeUI();
  });

  els.takePhotoBtn.addEventListener('click', () => {
    els.cameraInput.value = '';
    els.cameraInput.click();
  });

  els.pickGalleryBtn.addEventListener('click', () => {
    els.galleryInput.value = '';
    els.galleryInput.click();
  });

  els.changePhotoBtn.addEventListener('click', () => {
    els.galleryInput.value = '';
    els.galleryInput.click();
  });

  els.cameraInput.addEventListener('change', (e) => handleImageFileSelected(e.target.files?.[0]));
  els.galleryInput.addEventListener('change', (e) => handleImageFileSelected(e.target.files?.[0]));
  els.retranslateImageBtn.addEventListener('click', () => handleTranslateImage());
  els.tryMenuDemoBtn.addEventListener('click', loadMenuDemo);

  // Drag & drop image support for desktop
  els.imageUploadCard.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.imageUploadCard.classList.add('dragover');
  });
  els.imageUploadCard.addEventListener('dragleave', () => {
    els.imageUploadCard.classList.remove('dragover');
  });
  els.imageUploadCard.addEventListener('drop', (e) => {
    e.preventDefault();
    els.imageUploadCard.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      handleImageFileSelected(file);
    }
  });

  els.toggleRawViewBtn.addEventListener('click', () => {
    showRawImageText = !showRawImageText;
    updateImageResultViewMode();
  });

  els.copyImageResultBtn.addEventListener('click', () => {
    copyToClipboard(buildPlainCopyText(currentImageResult));
  });
  els.shareImageLineBtn.addEventListener('click', () => {
    shareToLine(buildPlainCopyText(currentImageResult));
  });

  // Settings modal events
  els.openSettingsBtn.addEventListener('click', openSettingsModal);
  els.providerBadgeBtn.addEventListener('click', openSettingsModal);
  els.closeSettingsBtn.addEventListener('click', closeSettingsModal);
  els.settingsBackdrop.addEventListener('click', (e) => {
    if (e.target === els.settingsBackdrop) closeSettingsModal();
  });

  const switchSettingsProvider = (nextProvider) => {
    if (!settingsDraft || settingsDraft.provider === nextProvider) return;
    cancelModelDetection();
    switchDraftProvider(settingsDraft, nextProvider, collectDraftProviderConfig());
    els.testStatusBox.hidden = true;
    renderSettingsFields(nextProvider);

    if (shouldAutoDetectModels(settingsDraft.providers[nextProvider])) {
      detectModelsForDraft({ trigger: 'auto', forceDefaultIfMissing: false });
    }
  };

  els.chooseGeminiBtn.addEventListener('click', () => switchSettingsProvider('gemini'));
  els.chooseOpenAIBtn.addEventListener('click', () => switchSettingsProvider('openai'));

  els.toggleKeyVisibilityBtn.addEventListener('click', () => {
    const isHidden = els.apiKeyInput.type === 'password';
    els.apiKeyInput.type = isHidden ? 'text' : 'password';
    els.toggleKeyVisibilityBtn.textContent = isHidden ? '隱藏' : '顯示';
  });

  const handleCredentialAutoDetect = () => {
    if (!settingsDraft) return;
    const providerId = settingsDraft.provider;
    const liveCustomSelected = els.modelSelect.value === CUSTOM_MODEL_OPTION;
    const liveCustomValue = els.customModelInput.value;
    const { config, invalidated } = updateDraftProviderConfig(
      settingsDraft,
      providerId,
      collectDraftProviderConfig()
    );

    if (!invalidated) return;

    lastDetectEmpty[providerId] = false;
    if (!(config.apiKey || '').trim()) {
      cancelModelDetection();
      renderModelPicker(providerId, {
        isCustomSelected: liveCustomSelected,
        customInputValue: liveCustomValue,
      });
      return;
    }

    renderModelPicker(providerId, {
      preserveStatus: true,
      isCustomSelected: liveCustomSelected,
      customInputValue: liveCustomValue,
    });
    detectModelsForDraft({ trigger: 'auto', forceDefaultIfMissing: true });
  };

  els.apiKeyInput.addEventListener('change', handleCredentialAutoDetect);
  els.apiKeyInput.addEventListener('paste', () => {
    setTimeout(handleCredentialAutoDetect, 120);
  });
  els.baseUrlInput.addEventListener('change', handleCredentialAutoDetect);

  els.refreshModelsBtn.addEventListener('click', () => {
    detectModelsForDraft({ trigger: 'manual', forceDefaultIfMissing: false });
  });

  els.modelSelect.addEventListener('change', () => {
    const isCustom = els.modelSelect.value === CUSTOM_MODEL_OPTION;
    els.customModelInput.hidden = !isCustom;
    if (isCustom) {
      renderModelDetail(null);
      els.customModelInput.focus();
      return;
    }

    if (settingsDraft) {
      const providerId = settingsDraft.provider;
      const selected = normalizeModelId(providerId, els.modelSelect.value);
      settingsDraft.providers[providerId] = {
        ...(settingsDraft.providers[providerId] || {}),
        model: selected,
      };
      const cached = settingsDraft.providers[providerId]?.cachedModels || [];
      const matched = cached.find((m) => m.id === selected) || null;
      renderModelDetail(matched);
      if (matched) {
        setModelStatus(`已選擇模型：${selected}`, 'ok');
      }
    }
  });

  els.themePills.querySelectorAll('.theme-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.preferences.theme = btn.dataset.theme;
      saveState(state);
      applyTheme(state.preferences.theme);
      renderThemePills();
    });
  });

  els.testConnectionBtn.addEventListener('click', handleTestConnection);
  els.saveSettingsBtn.addEventListener('click', () => {
    persistDraftIntoState();
    closeSettingsModal();
    showToast('設定已儲存');
  });

  // Long share modal
  els.closeLongShareBtn.addEventListener('click', closeLongShareModal);
  els.longShareBackdrop.addEventListener('click', (e) => {
    if (e.target === els.longShareBackdrop) closeLongShareModal();
  });
  els.longShareNativeBtn.addEventListener('click', async () => {
    if (!pendingLongShareText || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({ title: '隨行譯翻譯結果', text: pendingLongShareText });
      closeLongShareModal();
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast('此瀏覽器不支援系統分享，請改用下方分段分享或複製全文');
      }
    }
  });
  els.longShareCopyBtn.addEventListener('click', () => {
    if (!pendingLongShareText) return;
    copyToClipboard(pendingLongShareText);
    if (!openLineHome()) {
      showToast('已複製完整譯文，請開啟 LINE 貼上給好友');
    }
  });

  // Large overlay
  els.closeLargeOverlayBtn.addEventListener('click', closeLargeOverlay);
  els.largeOverlay.addEventListener('click', (e) => {
    if (e.target === els.largeOverlay) closeLargeOverlay();
  });

  // Escape key closes modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.largeOverlay.hidden) closeLargeOverlay();
      else if (!els.longShareBackdrop.hidden) closeLongShareModal();
      else if (!els.settingsBackdrop.hidden) closeSettingsModal();
    }
  });
}

init();
