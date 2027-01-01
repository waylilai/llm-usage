# LLM 能量站修復交接

> 2026-12-18 08:15 台北時間，已接手完成全專案後端、前端、3D 場景深度 BUG 排查與修復、UI/UX 全面質感升級，以及 **Gemini 網頁版（Google AI Pro / Ultra）與 Gemini CLI（Code Assist 本機額度）剩餘額度抓取修復**。完整 19 支單元測試（含新增回歸測試與 Gemini 雙軌／CLI 測試）與 58 項 Electron 實機介面檢查（含 390×840 窄螢幕三筆同時等待提示零遮擋驗證）全部通過、零主控台錯誤。

更新於 2026-12-18 08:15，台北時間。使用者希望用繁體中文溝通。工作中若目前帳號剩餘額度低於 10%，先更新本檔，列出待修、已修和最後一次驗證，方便換帳號接手。

## 接手位置

- 請在同一台電腦開啟 `C:\Users\Wen\Downloads\llm-usage-widget`。原有 `HANDOFF.md` 記錄 12 月 15 日的舊環境及 3D 場景歷史，其中的舊路徑、預設樣式和 API 列表上限已不適用。
- 目前分支 `main`，基準 `60144bd`，專案 1.45.0，Windows，Node.js 26.13.0，Electron 45.3.2，Three.js 0.160.0。
- 本輪修改保留在本機工作目錄，尚未提交或推送。先看 `git status --short` 和 `git diff --stat`。留意未追蹤的新檔 `web/controls.js`、`web/station.svg`、`web/themes/overview.js` 和本交接檔。只重新 clone 遠端會缺少本輪改動。

## 待修與待驗證

本輪重現的兩個畫面問題已修妥，最後一次測試全部通過。下列項目尚未完成實機或邊界驗證。若重現，請先加入回歸測試再修復。

| 優先順序 | 接手時先檢查 | 驗證方式與完成條件 |
|---|---|---|
| 1 | 正式帳號實機授權與 Teams 送達 | 本機自動化已覆蓋登出競爭、401 誤判、暫存/永久密文雙向切換與強制刷新穿透退避；實際正式 Claude、Codex、Grok、Gemini 帳號與 Teams Webhook 送達仍需使用者以實帳驗證。 |
| 2 | 實機多螢幕 DPI 與實體手機 | 混合 DPI `setBounds` 校正、收合拖曳自動貼邊、拔螢幕不覆寫設定，以及 390×840 窄螢幕三筆等待提示零遮擋皆已透過自動化測試與截圖驗證；實體多螢幕與實體手機觸控可做最後人工確認。 |

## 本輪接手新增修復與升級（2026-12-18 06:35）

| 範圍 | 處理內容 | 對應檔案與測試 |
|---|---|---|
| 帳號與刷新競爭 | 修復 `refreshAll(false)` 期間重入 `refreshAll(true)` 遺失強制旗標；加入 `accountEpoch` 阻止登出後舊 Cookie 回應覆寫狀態並立即清快取；修復 `temporarySecrets` 雙向切換時憑證遺失／殘留磁碟；`openLogin` 防重複開窗並統一清理 UA；修正 Codex 401 與 Grok 登入重導誤判、Gemini `{ lines }` fallback 失效與百分比／時間邊界正規化。 | `main.js`、`providers.js`、`test-main.js`、`test-providers.js` |
| 多螢幕與桌邊收合 | 修正 `createWidget` 座標 0 誤判與高度 clamp；`widget-dock.js` 座標取整、混合 DPI 偏差二次校正、收合拖曳自動貼邊更新 `side`、拔螢幕不覆寫持久化位置、`isDestroyed()` 保護；`widget/dock.js` 修正 `#dockOpen` 雙 IPC 競爭、快速滑過桌邊卡死展開、健康燈號忽略已暫停監控。 | `main.js`、`widget-dock.js`、`widget/dock.js`、`test-workspaces.js` |
| 穩定性與記憶體 | 回收 `workers` 隱藏視窗（`t.api` 恢復、`getWorker` 逾時、`accounts:diagnose` `finally`）；`monitors.js` 加排程世代號根治 `sessionOnly` 幽靈計時器、最佳化 `compact()`；`insights.js` 補事件 UUID、100% 不誤預測與 `cost-state` 記憶體快取；`token-usage.js` 納入自訂單價快取、防巨行爆記憶體、清空已刪檔 `seen`；修正 `/api/report?days=30`、互動選擇題 `Content-Type`／`tool_done`／`agents.apply` 與 `before-quit` 資源回收。 | `main.js`、`monitors.js`、`insights.js`、`token-usage.js`、`agent-questions.js`、`hooks-installer.js`、`report.js` |
| 3D 場景、AI 員工與遊戲 | 修復關閉「封包」導致 3D 凍結、`flag` 高度寫死穿模、監控變動誤關 AI 提問卡片、「🙋 點我回答」字串賦值失效、示範題永久鎖死、離場機器人殘留 `.waiting` 標籤、`setRole` 未更新外觀；重寫 `arrangeBadges`/`declutter` 支援多欄網格與 `.local-time`/`.isl-zoom`/`.arcade-sign` 避讓並修正 `islBotWait` CSS 動畫覆寫位移；保護共用材質／貼圖並修復多處 WebGL 洩漏；恢復 `office.js` 暖木紋地板、修正掛牆時鐘與 `cafe`/`airport` 室內外天氣、調和遊樂中心配色並納入場景陰影範圍；修復 2D/3D 小遊戲穿板與掉落穿地板。 | `web/island/island.js`、`crew.js`、`island.css`、`garden.js`、`arcade-center.js`、`scenes/{office,cafe,airport,market}.js`、`weather-audio.js`、`local.js`、`games.js`、`games3d.js`、`rooms/claw.js` |
| 前端 BUG 與現代化 UI/UX | 修復 Teams 暫存回填、15 秒監控輪詢閃爍、窄視窗壓毀儲存欄寬、倒數計時支援 ISO 與過期顯示「等待更新」、`enhance.js` 監聽器與 observer 洩漏、事件確認與批次操作防連點、`insights.js` 請求版本競爭、選擇器 `CSS.escape()` 防呆；全面升級 `web/finish.css`、`widget/widget.css`、`widget/enhance.css`，建立統一設計 Token、微表面層次與髮絲框、全站 6px 無箭頭深色細捲軸、清除多餘 Emoji、修補 320/360/390px 窄視窗與 `360×420` 緊湊模式排版。 | `web/{common,app,dashboard,api-side,insights,tokens}.js`、`web/finish.css`、`widget/{widget,settings,accounts,monitors,enhance,workspace-settings}.js`、`widget/{widget,enhance,accounts}.css`、`test-ui.js` |
| Gemini 剩餘額度修復與 CLI 支援 | **Gemini 網頁版 (`gemini`)**：新增主程序 `geminiApi`（Cookie 直接抓 `/u/<gu>/usage` HTML 與 `GEMINI_WEB_GRAPHQL` `UsagePageQuery`，失敗再退回隱藏網頁 `geminiUsage`）；重寫 `extractGeminiPoolsFromText` / `parseGemini`，解決 `0~1` 小數制顯示成 `0%/100%`、HTML 前段空殼 `0` 覆蓋真實數值與重置時間、多層轉義 (`&quot;`/`\\\"`) 與欄位順序顛倒、Protobuf `{ seconds }` 時間、相鄰行「`80%` / `剩餘`」反算方向、以及中英文絕對重置時間（如「下午 4:30 重置」「12月20日 16:30 重置」「Resets Dec 20, 4:30 PM」）與 ARIA `progressbar` 解析。<br>**Gemini CLI (`gemini-cli`)**：新增本機 `~/.gemini/oauth_creds.json` 類型，自動呼叫 `cloudcode-pa.googleapis.com` `loadCodeAssist` + `retrieveUserQuota`，處理滿格省略 `remainingFraction` 視為剩餘 `100%` 與同模型多 bucket 取最吃緊值。<br>**主程式與診斷**：`main.js` 透傳詳細中文錯誤、`gemini-cli` 友善錯誤提示、API 成功清除 `pageFetchAt`、`config:export` 支援 `credsPath`/`project`，強化 `DIAG_SCRAPE` 與 `accounts:diagnose`。 | `providers.js`、`main.js`、`test-providers.js`、`test-api-mode.js` |

## 已修與驗證方式

| 範圍 | 這次處理的問題 | 對應檢查 |
|---|---|---|
| Electron 加密 | 改用非同步可用性檢查、加密及解密。新版能解開舊密文。系統加密不可用時會拒絕持久化，失敗不留下未完成帳號。 | `main.js`、`insights.js`、`monitors.js`，見 `test-main.js`、`test-insights.js` 及原生 Electron 測試。 |
| 資料保存 | 序列化設定寫入，避免同時編輯互相覆蓋。修正換網址沿用舊密文、刪除最後帳號仍顯示舊額度、匯入後遺失未寫回紀錄及暫存監控。 | `storage.js`、`preload.js`、`test-main.js`、`test-reliability.js`。 |
| API 監控 | 空白門檻採用預設 1、5，使用個別恢復次數。換目標後重設事件與歷史。暫存監控不寫入設定、匯出檔及歷史檔，改為長期保存時會重新加密標頭。 | `test-reliability.js`、`test-connections.js`。 |
| 表單與搜尋 | 清除金鑰後可重填。避免重複儲存、重複測試及顯示前一次網址的測試結果。搜尋可比對系統名，空群組會隱藏，無符合項目時停用批次操作。 | `widget/` 及 `test-ui.js` 的隔離資料。 |
| 介面 | 桌面小工具改成主額度、進度條與底部導覽。統一深色底和細分隔線。設定分成工作情境、告警規則、通知方式、資料與事件。保留 VOLT 、四種額度樣式和六種 3D 場景。 | `widget/widget.css`、`widget/enhance.css`、`web/finish.css`、`web/themes/overview.js`。 |
| 網頁與 3D | 偏好設定可連續預覽樣式。API 搜尋同步過濾列表和統計，超過六支仍列出，3D 每個系統保留六支的繪圖限制。修正首次出圖前隱藏載入提示、窄視窗排版和無資料時殘留的額度與倒數。 | `web/app.js`、`web/api-side.js`、`web/dashboard.js`、`web/island/island.js`。 |
| Windows 測試 | 統一遊戲測試讀取的換行格式，修正 Electron 主控台錯誤擷取。 | `test-games.js`、`test-ui.js`。 |

### 最後重現並修復的請求問題

用本機延遲回應重現了舊請求尚未回覆時修改監控網址，新檢查誤用舊回應的問題。已在 `monitors.js` 將進行中的請求改為依同一份設定物件合併，舊結果不計入新目標。新增的回歸測試修正前失敗，修正後 `node test-reliability.js` 的 33 項檢查全數通過。

### 最後兩項畫面修正

- 連續切換樣式時，舊的進場動畫會暫時把右欄文字變透明。已移除清單的淡入，測試會檢查每個帳號的透明度和高度。
- 手機上等待回覆標籤會擋住辦公室的系統號碼。已在 3D 避讓計算納入系統標籤，改變視窗大小後重新計算。已用 390 × 840 截圖及元素位置確認六個編號都可見，且與等待標籤沒有交疊。

## 驗證紀錄

1. `npm.cmd test` 已通過全部 19 支測試程式。
2. `npm.cmd run test:ui` 已通過 58 項檢查，使用暫存使用者設定、隱藏的 Electron 視窗與範例資料。測試涵蓋 360 × 420 小工具、管理視窗、桌面、390 與 320 像素寬的儀表板、四種額度樣式和六種 3D 場景。Windows 沙箱若擋住子程序，需要在獲准的環境執行。
3. `git diff --check` 通過。預覽檔在本機 `artifacts/`，可重跑介面測試更新。建議檢查 `widget.png`、`settings.png`、`dashboard.png`、`dashboard-mobile.png`、`dashboard-apis.png`。
4. 本輪沒有登入正式帳號，沒有對使用者的實際 API 發送請求，也沒有向 Teams 發訊息。登入過期、真實服務額度、Teams 實際送達、多螢幕與實體手機仍待驗證。沒有重新打包安裝檔。

## 重新開啟

若舊程式仍在系統匣，先按右鍵選「結束」，再執行本目錄的 `start.bat`。儀表板在 `http://127.0.0.1:3939/`，加上 `?demo=1` 可以查看示範。舊偏好會保留，想看新版額度清單可選「偏好設定」→「總覽」。
