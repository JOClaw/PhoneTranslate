export const LINE_SHARE_BASE_URL = 'https://line.me/R/share?text=';
export const LINE_HOME_URL = 'https://line.me/R/';
export const MAX_LINE_SHARE_URL_LEN = 2000;

export function openPopupSafely(url, win = globalThis.window) {
  const popup = win.open(url, '_blank');
  if (popup) {
    popup.opener = null;
    return true;
  }
  return false;
}

export function openLineShareUrl(text, win = globalThis.window) {
  const shareUrl = `${LINE_SHARE_BASE_URL}${encodeURIComponent(text)}`;
  const opened = openPopupSafely(shareUrl, win);
  if (!opened) {
    win.location.href = shareUrl;
  }
  return opened;
}

export function openLineHome(win = globalThis.window) {
  return openPopupSafely(LINE_HOME_URL, win);
}

export function buildTextSharePayload(result) {
  if (!result?.translatedText) return '';
  const parts = [result.translatedText];
  if (result.pronunciation) {
    parts.push(`（讀音：${result.pronunciation}）`);
  }
  const sourceText = typeof result.sourceText === 'string' ? result.sourceText.trim() : '';
  if (sourceText) {
    parts.push('', `原文：${sourceText}`);
  }
  return parts.join('\n');
}
