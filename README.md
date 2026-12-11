# 隨行譯 PhoneTranslate

專為 iPhone 打造的雙向語言翻譯 PWA（Progressive Web App），無需 Mac、Xcode 或 App Store，透過 Safari「加入主畫面」即可像原生 iOS App 一樣使用。

## 核心功能

- **雙向語言翻譯**：自由選擇輸入語言與輸出語言（支援自動偵測、繁體中文、日文、英文、韓文、法文、西班牙文、泰文、越南文、德文），並支援一鍵交換語言與快速目標語言切換。
- **文字翻譯**：輸入繁體中文快速翻譯成日文、英文等語言，附帶日文／韓文讀音輔助、一鍵複製與「大字顯示」模式，方便直接出示給對方看。
- **圖片／菜單結構化翻譯**：支援 iPhone 直接拍照或從相簿上傳（內建前端自動壓縮，節省流量並加快速度），自動辨識日文／英文菜單、招牌與商品標籤，將品項、價格、原文對照與料理說明分組整理；點擊任一品項可放大原文「指給店員看」。
- **多 API 引擎自由切換**：在設定頁可隨時切換 **Google Gemini**（`gemini-3.5-flash-lite`、`gemini-3.6-flash`）、**OpenAI**（`gpt-4.1-mini`、`gpt-5.2`、`gpt-5.4`）或 **Ollama Cloud**（`gpt-oss:20b-cloud`、`gpt-oss:120b-cloud`、`gemma4:cloud`、`gemma4:31b-cloud`），支援連線測試、自訂模型與自訂 Base URL。所有 API Key 僅儲存在您手機的本機瀏覽器中。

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
