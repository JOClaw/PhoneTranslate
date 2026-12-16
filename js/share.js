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

export function buildPlainCopyText(result) {
  if (!result || !Array.isArray(result.sections) || result.sections.length === 0) return '';
  const lines = [];
  if (result.summary) lines.push(result.summary, '');
  for (const sec of result.sections) {
    if (sec.title) lines.push(`【${sec.title}】`);
    for (const item of sec.items || []) {
      const mainText = item.translated || item.original || '';
      const pricePart = item.price ? ` (${item.price})` : '';
      const hasOriginal = Boolean(item.original && item.original !== mainText);
      const isMultiline = mainText.includes('\n') || (hasOriginal && item.original.includes('\n'));
      if (isMultiline) {
        lines.push(`• ${mainText}${pricePart}`);
        if (hasOriginal) lines.push(item.original);
      } else {
        const origPart = hasOriginal ? ` / ${item.original}` : '';
        lines.push(`• ${mainText}${pricePart}${origPart}`);
      }
      if (item.note) lines.push(`  ${item.note}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}
