import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LINE_HOME_URL,
  LINE_SHARE_BASE_URL,
  buildPlainCopyText,
  buildTextSharePayload,
  openLineHome,
  openLineShareUrl,
} from '../js/share.js';

function createMockWindow({ blockPopup = false } = {}) {
  const openCalls = [];
  const popup = { opener: { mockParent: true } };
  const location = { href: 'https://phonetranslate.example/' };

  const win = {
    location,
    open(url, target, features) {
      openCalls.push({ url, target, features });
      // Per HTML spec, passing noopener or noreferrer forces window.open to return null.
      if (blockPopup || (typeof features === 'string' && /\b(noopener|noreferrer)\b/i.test(features))) {
        return null;
      }
      return popup;
    },
  };

  return { win, openCalls, popup, location };
}

describe('C1: LINE share popup handling', () => {
  it('opens LINE share URL in a new tab without navigating the app away when popup succeeds', () => {
    const { win, openCalls, popup, location } = createMockWindow();

    const opened = openLineShareUrl('こんにちは', win);

    assert.equal(opened, true);
    assert.equal(openCalls.length, 1);
    assert.equal(openCalls[0].url, `${LINE_SHARE_BASE_URL}${encodeURIComponent('こんにちは')}`);
    assert.equal(openCalls[0].target, '_blank');
    assert.equal(openCalls[0].features, undefined);
    assert.equal(popup.opener, null);
    assert.equal(location.href, 'https://phonetranslate.example/');
  });

  it('falls back to location.href only when popup is actually blocked', () => {
    const { win, openCalls, location } = createMockWindow({ blockPopup: true });

    const opened = openLineShareUrl('測試文字', win);

    assert.equal(opened, false);
    assert.equal(openCalls.length, 1);
    assert.equal(location.href, `${LINE_SHARE_BASE_URL}${encodeURIComponent('測試文字')}`);
  });

  it('opens LINE home without noopener feature and clears opener when popup succeeds', () => {
    const { win, openCalls, popup } = createMockWindow();

    const opened = openLineHome(win);

    assert.equal(opened, true);
    assert.equal(openCalls.length, 1);
    assert.equal(openCalls[0].url, LINE_HOME_URL);
    assert.equal(openCalls[0].target, '_blank');
    assert.equal(openCalls[0].features, undefined);
    assert.equal(popup.opener, null);
  });

  it('returns false from openLineHome when popup is blocked so caller can show fallback toast', () => {
    const { win } = createMockWindow({ blockPopup: true });

    const opened = openLineHome(win);

    assert.equal(opened, false);
  });
});

describe('m1: buildTextSharePayload uses saved sourceText from translation result', () => {
  it('uses result.sourceText rather than any live external textarea content', () => {
    const result = {
      sourceText: '請給我一杯冰水',
      translatedText: 'お冷やを一杯ください',
      pronunciation: 'Ohiya o ippai kudasai',
    };

    const payload = buildTextSharePayload(result);

    assert.equal(
      payload,
      'お冷やを一杯ください\n（讀音：Ohiya o ippai kudasai）\n\n原文：請給我一杯冰水'
    );
  });

  it('omits pronunciation and trims sourceText when formatting payload', () => {
    const payload = buildTextSharePayload({
      sourceText: '  謝謝  ',
      translatedText: 'ありがとうございます',
      pronunciation: '',
    });

    assert.equal(payload, 'ありがとうございます\n\n原文：謝謝');
  });

  it('omits original text section when sourceText is empty or missing', () => {
    const payload = buildTextSharePayload({
      translatedText: 'Hello',
      pronunciation: '',
    });

    assert.equal(payload, 'Hello');
  });

  it('returns empty string when result or translatedText is missing', () => {
    assert.equal(buildTextSharePayload(null), '');
    assert.equal(buildTextSharePayload({ sourceText: '你好', translatedText: '' }), '');
  });
});

describe('buildPlainCopyText builds plain text from sections without fullText', () => {
  it('formats structured sections with summary, prices, notes, and [?] entries', () => {
    const text = buildPlainCopyText({
      summary: '日式菜單',
      sections: [
        {
          title: '主餐',
          items: [
            { translated: '豚骨拉麵', original: '豚骨ラーメン', price: '¥980', note: '濃厚湯頭' },
            { translated: '無法辨識', original: '[?]', price: '¥500', note: '' },
          ],
        },
      ],
    });

    assert.equal(
      text,
      '日式菜單\n\n【主餐】\n• 豚骨拉麵 (¥980) / 豚骨ラーメン\n  濃厚湯頭\n• 無法辨識 (¥500) / [?]'
    );
  });

  it('preserves paragraphs and internal line breaks in plain text translation mode', () => {
    const text = buildPlainCopyText({
      sceneType: '一般文字翻譯',
      summary: '',
      sections: [
        {
          title: '營業時間',
          items: [
            {
              translated: '週一至週五 11:00 - 21:00\n最後點餐 20:30',
              original: '月〜金 11:00 - 21:00\nラストオーダー 20:30',
              price: '',
              note: '',
            },
          ],
        },
        {
          title: '注意事項',
          items: [
            {
              translated: '店內全面禁菸',
              original: '店内全面禁煙',
              price: '',
              note: '',
            },
          ],
        },
      ],
    });

    assert.equal(
      text,
      '【營業時間】\n• 週一至週五 11:00 - 21:00\n最後點餐 20:30\n月〜金 11:00 - 21:00\nラストオーダー 20:30\n\n【注意事項】\n• 店內全面禁菸 / 店内全面禁煙'
    );
  });

  it('returns empty string when sections are empty even if legacy fullText is present', () => {
    assert.equal(buildPlainCopyText(null), '');
    assert.equal(buildPlainCopyText({ sections: [], fullText: 'should not be used' }), '');
  });
});
