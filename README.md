# 隨行譯 PhoneTranslate

專為 iPhone 打造的雙向語言翻譯 PWA（Progressive Web App），無需 Mac、Xcode 或 App Store，透過 Safari「加入主畫面」即可像原生 iOS App 一樣使用。

## 核心功能

- **雙向語言翻譯**：自由選擇輸入語言與輸出語言（支援自動偵測、繁體中文、日文、英文、韓文、法文、西班牙文、泰文、越南文、德文），並支援一鍵交換語言與快速目標語言切換。
- **文字翻譯**：輸入繁體中文快速翻譯成日文、英文等語言，附帶日文／韓文讀音輔助、一鍵複製與「大字顯示」模式，方便直接出示給對方看。
- **圖片／菜單結構化翻譯**：支援 iPhone 直接拍照或從相簿上傳（內建前端自動壓縮，節省流量並加快速度），自動辨識日文／英文菜單、招牌與商品標籤，將品項、價格、原文對照與料理說明分組整理；點擊任一品項可放大原文「指給店員看」。
- **多 API 引擎與自動模型偵測**：在設定頁可隨時切換 **Google Gemini** 或 **OpenAI**，輸入 API Key 後會自動偵測該金鑰可用的翻譯模型（支援手動重新整理、依適用性過濾與優先排序，並於本機快取清單），透過下拉選單選擇模型；亦支援連線測試、自訂模型名稱與自訂 Base URL，偵測失敗或無快取時仍保留既有設定可繼續翻譯。所有 API Key 僅儲存在您手機的本機瀏覽器中。

## 快速部署到 GitHub Pages（讓 iPhone 直接打開）

本專案為純靜態網頁（無需編譯步驟），推送到 GitHub 後即可直接啟用 GitHub Pages：

1. 前往 GitHub 專案的 **Settings → Pages**。
2. **Source** 選擇 **Deploy from a branch**。
3. **Branch** 選擇 `main`，資料夾選擇 `/ (root)`，點擊 **Save**。
4. 等待約 1 分鐘後，用 iPhone Safari 開啟產生的網址（例如 `https://<你的帳號>.github.io/PhoneTranslate/`）。

## 在 iPhone 安裝為桌面 App

1. 使用 iPhone 內建的 **Safari** 開啟網站。
2. 點擊畫面底部的 **分享（Share）** 按鈕。
3. 往下滑選擇 **「加入主畫面」（Add to Home Screen）** → 點擊 **新增**。
4. 從 iPhone 桌面打開「隨行譯」，點擊右上角 **設定** 填入 Gemini 或 OpenAI API Key 即可使用。

## 本機開發預覽

```bash
python3 -m http.server 8080
```

接著開啟 `http://localhost:8080` 即可預覽。

## 執行測試

本專案使用 Node.js 內建的測試執行器（`node:test`），沒有任何第三方套件，**不需要執行 `npm install`**。

- **環境需求**：Node.js 20 以上（使用穩定的 `node:test` 測試執行器，以及內建的 `AbortSignal`、`DOMException`、`Response`、`structuredClone` 等 Web API）。

執行全部測試（以下兩種指令皆可）：

```bash
node --test
# 或
npm test
```

執行單一測試檔範例：

```bash
node --test tests/api.test.js
```

各測試檔涵蓋範圍：

- `tests/api.test.js`：Gemini 以 Header 傳送 API Key、請求逾時中止、回應截斷偵測、非 JSON 200 回應處理、OpenAI 400 參數降級重試、圖片翻譯全圖覆蓋提示詞與去重（含 `[?]` 保留與空結果錯誤處理），以及 `listModels` 模型偵測與錯誤安全處理。
- `tests/models.test.js`：可用模型過濾與排序、預設模型挑選、空清單／偵測失敗與已儲存模型不在清單中的保留邏輯，以及舊版儲存相容性。
- `tests/image-translator.test.js`：圖片翻譯競態條件保護（切換圖片時捨棄過期結果與錯誤、防止重複觸發與取消進行中請求）。
- `tests/image-utils.test.js`：圖片一律經 Canvas 重編碼以移除 EXIF 與縮放尺寸，並以 `URL.createObjectURL` 解碼與釋放資源。
- `tests/settings-draft.test.js`：設定視窗切換供應商時的草稿隔離、儲存提交，以及測試連線前的空白 API Key 檢查。
- `tests/share.test.js`：LINE 分享開新分頁與彈窗封鎖降級處理，以及依翻譯結果組裝分享文字。
- `tests/sw.test.js`：Service Worker 離線快取與降級回應（導覽頁回退 `index.html`、快取未命中回傳 503、略過非 GET 與跨來源請求）。

> 注意：自動化測試僅涵蓋不依賴 DOM 的邏輯，畫面行為與互動仍需在 iPhone Safari 實機確認。
