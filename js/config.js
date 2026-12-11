export const LANGUAGES = [
  { code: 'auto', label: '自動偵測', short: '自動', promptName: 'Auto-detect', sourceOnly: true },
  { code: 'zh-TW', label: '繁體中文', short: '繁中', promptName: 'Traditional Chinese (Taiwan usage)' },
  { code: 'ja', label: '日文', short: '日文', promptName: 'Japanese' },
  { code: 'en', label: '英文', short: '英文', promptName: 'English' },
  { code: 'ko', label: '韓文', short: '韓文', promptName: 'Korean' },
  { code: 'fr', label: '法文', short: '法文', promptName: 'French' },
  { code: 'es', label: '西班牙文', short: '西文', promptName: 'Spanish' },
  { code: 'th', label: '泰文', short: '泰文', promptName: 'Thai' },
  { code: 'vi', label: '越南文', short: '越文', promptName: 'Vietnamese' },
  { code: 'de', label: '德文', short: '德文', promptName: 'German' },
];

export const QUICK_TARGET_LANGS = ['ja', 'en', 'zh-TW', 'ko'];

export const PROVIDERS = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    badge: '推薦・圖片辨識佳',
    defaultModel: 'gemini-3.6-flash',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyPlaceholder: 'AIzaSy...',
    keyHelpUrl: 'https://aistudio.google.com/apikey',
    keyHelpLabel: '前往 Google AI Studio 取得 API Key',
    models: [
      { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite（輕量快速）' },
      { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash（推薦・快速精準）' },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    badge: 'GPT-4o 多模態',
    defaultModel: 'gpt-4.1-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
    keyHelpUrl: 'https://platform.openai.com/api-keys',
    keyHelpLabel: '前往 OpenAI Platform 取得 API Key',
    models: [
      { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
      { id: 'gpt-5.2', label: 'gpt-5.2' },
      { id: 'gpt-5.4', label: 'gpt-5.4' },
    ],
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama Cloud',
    badge: '雲端開源模型',
    defaultModel: 'gemma4:cloud',
    defaultBaseUrl: 'https://ollama.com/api',
    keyPlaceholder: 'Ollama API Key...',
    keyHelpUrl: 'https://ollama.com/settings/keys',
    keyHelpLabel: '前往 Ollama 取得 API Key',
    models: [
      { id: 'gpt-oss:20b-cloud', label: 'gpt-oss:20b-cloud' },
      { id: 'gpt-oss:120b-cloud', label: 'gpt-oss:120b-cloud' },
      { id: 'gemma4:cloud', label: 'gemma4:cloud' },
      { id: 'gemma4:31b-cloud', label: 'gemma4:31b-cloud' },
    ],
  },
};

export function getLanguageByCode(code) {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[1];
}

export const DEMO_TEXT_SAMPLE = {
  sourceLang: 'zh-TW',
  targetLang: 'ja',
  input: '不好意思，請問這道料理有含牛肉或堅果嗎？我想要一份不要太辣的，謝謝！',
  result: {
    detectedLanguage: '繁體中文',
    translatedText: 'すみません、この料理には牛肉やナッツは入っていますか？あまり辛くないものを一つお願いします。ありがとうございます！',
    pronunciation: 'Sumimasen, kono ryōri ni wa gyūniku ya nattsu wa haitte imasu ka? Amari karakunai mono o hitotsu onegaishimasu. Arigatō gozaimasu!',
    notes: '自然禮貌的餐廳點餐用語，適合直接給店員看或口頭詢問。',
  },
};

export const DEMO_MENU_SAMPLE = {
  sourceLang: 'ja',
  targetLang: 'zh-TW',
  result: {
    detectedLanguage: '日文',
    sceneType: '餐廳菜單（範例）',
    summary: '日式拉麵專賣店菜單，包含招牌拉麵、單點飯食與加點配料。',
    sections: [
      {
        title: '招牌拉麵（ラーメン）',
        items: [
          {
            translated: '特製濃厚豚骨拉麵',
            original: '特製濃厚豚骨ラーメン',
            price: '¥1,180',
            note: '人氣第一・含厚切叉燒 3 片、溏心蛋、海苔與木耳',
          },
          {
            translated: '柚子鹽味雞白湯拉麵',
            original: '柚子塩鶏白湯ラーメン',
            price: '¥980',
            note: '清爽微酸柚子香氣，搭配舒肥雞胸叉燒',
          },
          {
            translated: '辛味噌沾麵（大盛免費）',
            original: '辛味噌つけ麺（大盛り無料）',
            price: '¥1,050',
            note: '微辣味噌湯頭，可免費升級大碗麵量',
          },
        ],
      },
      {
        title: '單點與配料（サイド・トッピング）',
        items: [
          {
            translated: '炙燒叉燒飯（小碗）',
            original: '炙りチャーシュー丼（小）',
            price: '¥380',
            note: '淋上特製甜鹹醬汁與蔥花',
          },
          {
            translated: '半熟溏心蛋',
            original: '味付玉子',
            price: '¥150',
            note: '',
          },
          {
            translated: '替玉（加麵一份）',
            original: '替え玉',
            price: '¥180',
            note: '可選硬度：超硬 / 硬 / 普通 / 軟',
          },
        ],
      },
    ],
    fullText: '特製濃厚豚骨拉麵 ¥1,180\n柚子鹽味雞白湯拉麵 ¥980\n辛味噌沾麵（大盛免費） ¥1,050\n炙燒叉燒飯（小碗） ¥380\n半熟溏心蛋 ¥150\n替玉（加麵一份） ¥180',
  },
};
