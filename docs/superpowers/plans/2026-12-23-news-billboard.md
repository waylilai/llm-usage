# 3D 場景新聞看板 實作計畫

> **給執行者：** 必須使用 superpowers:subagent-driven-development 或 superpowers:executing-plans，逐項執行本計畫。步驟用 `- [ ]` 追蹤。

**目標：** 六個 3D 場景各有一塊主題化的大型看板，輪播 AI 與科技新聞標題；點擊開啟原始連結。

**架構：** 後端 `news.js` 抓 RSS、快取，經 `GET /api/news` 提供。前端 `web/island/billboard.js` 有一個全頁共用的新聞來源（`window.IslandNews`）與每座城市一塊的看板螢幕（`window.buildBillboard`）。看板外型由各場景包的 `billboard.build(P, B)` 用現有零件畫。

**技術：** Node 內建 `assert` 測試、Electron `net.fetch`、Three.js 0.160 `CanvasTexture`、Canvas 2D。

**規格：** `docs/superpowers/specs/2026-12-23-news-billboard-design.md`

## 全域限制

- 不提交（commit），除非使用者要求。不新增 npm 套件。
- 來源白名單（寫死在 `news.js`）：`{ id: 'ithome', name: 'iThome', url: 'https://www.ithome.com.tw/rss' }`、`{ id: 'verge', name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' }`。
- 快取 **10 分鐘**；失敗時保留上次成功結果最多 **2 小時**；單次逾時 **10 秒**；回應最大 **2 MB**；最多 **8** 則；標題最長 **120** 字。
- 請求標頭 `User-Agent: AI-Monitor-Center RSS reader`，不帶任何個人資料。
- 輪播每則 **12 秒**，淡入淡出 **600 ms**；前端每 **10 分鐘** 取一次 `/api/news`。
- 只開 `http://`、`https://` 連結，用 `window.open(link, '_blank', 'noopener,noreferrer')`。
- 看板外型只用零件種類 `box rbox cyl cone sphere ico dome torus hip prism` 與現有發光色名。
- `npm test` 必須全部通過；不得破壞 `test-v144.js` 對 `island.js` 的字樣檢查。
- 檔案換行格式：改檔前偵測 `\r\n`，改完寫回原格式（`HANDOFF.md` 第 9 節）。

## 審查重點

1. RSS 含 CDATA、HTML 實體（`&amp;`、`&#8217;`）、Atom `<link href>`：標題要乾淨，連結要正確。
2. 一個來源失敗、另一個成功：仍顯示成功那一個的新聞，不整個變空。
3. 新聞清單在輪播中途更新：目前顯示的那則不跳掉，點擊仍開對的連結。
4. 切換場景 10 次：不留下舊看板的貼圖與事件監聽（WebGL 記憶體不增加）。
5. 觸控裝置沒有 hover：點一下就直接開連結，不需先停留。

---

## 任務 1：後端新聞模組與端點

**檔案：** 建立 `news.js`、`test-news.js`；修改 `main.js`（`require`、`whenReady` 內建立、`/api/news` 路由放在 `/api/tokens` 那一行旁邊）、`package.json` 的 `scripts.test`（加 `&& node test-news.js`）。

**介面（`news.js` 以 `module.exports = createNews` 匯出，並掛 `createNews.parseFeed`、`createNews.merge`、`createNews.SOURCES`）：**
- `parseFeed(xml: string, source: {id,name}): {title, source, t, link}[]` — 支援 RSS `<item>`（`title`、`link`、`pubDate`）與 Atom `<entry>`（`title`、`<link href>`、`updated`／`published`）。`t` 為毫秒，解析不到用 0。連結不是 `http(s)://` 時設為 `''`。
- `merge(lists: item[][], n = 8): item[]` — 合併、依 `t` 新到舊、以 `link`（沒有就用 `title`）去重、取前 `n`。
- `createNews({ fetchImpl, now = Date.now, sources = SOURCES }): { list(): Promise<{updated: number, items: item[], error?: string}> }`。

- [ ] **步驟 1：寫失敗測試 `test-news.js`**（風格同 `test-wall.js`，`async check`）

測試名稱與斷言：
- `parseFeed RSS：CDATA 與實體解碼、120 字截斷、pubDate 轉毫秒` — 輸入含 `<title><![CDATA[AI &amp; 晶片]]></title>`、`<title>It&#8217;s here</title>`、一個 150 字標題。斷言標題為 `'AI & 晶片'`、`'It’s here'`，長標題 `length <= 120`，`t === Date.parse(pubDate)`。
- `parseFeed Atom：link href 與 updated` — 斷言 `link === 'https://x.test/a'`、`t > 0`。
- `parseFeed：javascript: 連結清成空字串` — `link === ''`。
- `merge：新到舊、去重、最多 8 則` — 12 則含 2 則重複連結，斷言長度 8、第一則 `t` 最大、沒有重複。
- `list：一個來源失敗仍回傳另一個` — 假 `fetchImpl` 對 verge 丟錯、ithome 回 RSS。斷言 `items.length > 0` 且全部 `source === 'iThome'`。
- `list：10 分鐘內不重抓；同時兩次呼叫只抓一次` — 計數 `fetchImpl` 呼叫次數，斷言為來源數（2），不是 4。前進 `now` 10 分 1 秒後再呼叫，計數變 4。
- `list：全部失敗時保留舊資料 2 小時，之後回傳空清單並帶 error` — 先成功一次，之後全部丟錯。前進 1 小時：`items` 不變；前進 2 小時 1 分：`items` 為 `[]` 且有 `error`。
- `list：超過 2 MB 的回應不採用` — 假回應 `text()` 回傳 2 MB + 1 字元，斷言該來源沒有項目。
- `list：請求帶通用 User-Agent 與 10 秒逾時` — 斷言 `init.headers['User-Agent'] === 'AI-Monitor-Center RSS reader'` 且 `init.signal` 存在。
- `main.js 接上 /api/news` — `read('main.js')` 含 `'/api/news'` 與 `require('./news')`。

- [ ] **步驟 2：執行並確認失敗** — `node test-news.js`，預期 `Cannot find module './news'`。
- [ ] **步驟 3：實作 `news.js`**。逾時用 `AbortSignal.timeout(10000)`。同時呼叫用一個進行中的 Promise 合併。
- [ ] **步驟 4：接上 `main.js`** — 頂部 `const createNews = require('./news');`；`let news = null;`；`whenReady` 內 `news = createNews({ fetchImpl: (u, i) => net.fetch(u, i) });`；路由 `if (url.pathname === '/api/news') return sendJSON(res, news ? await news.list() : { updated: 0, items: [] });`。
- [ ] **步驟 5：加入 `npm test` 並執行** — `node test-news.js && npm test`，預期全部 ✓、exit code 0。

---

## 任務 2：看板純邏輯

**檔案：** 建立 `web/island/billboard.js`（本任務只放純邏輯）、`test-billboard.js`；`package.json` 的 `scripts.test` 加 `&& node test-billboard.js`。

**介面（`module.exports` 與 `window.BillboardLogic` 同一物件）：**
- `INTERVAL = 12000`、`FADE = 600`、`POLL = 600000`
- `safeLink(link): string` — 只接受 `/^https?:\/\//i`，其他回傳 `''`。
- `createRotator({ interval = INTERVAL, fade = FADE })` → `{ set(items, now), step(now, holding): { index, alpha, changed }, current(): item|null }`
  - `set`：保留目前顯示那則（以 `link||title` 比對）在新清單中的位置；找不到就從 0 開始，計時重來。
  - `step`：`holding` 為 true 時不換則、`alpha = 1`。每 `interval` 換下一則；換則後 `fade` 毫秒內 `alpha` 由 0 升到 1。`changed` 表示這一步需要重畫貼圖（換則或淡入中）。
- `wrapLines(text, maxWidth, maxLines, measure: (s) => number): string[]` — 依字元切行（中英文都可），超過行數時最後一行結尾加 `…`。
- `DEMO_ITEMS`：3 則，`source: '示範'`，`link: ''`。

- [ ] **步驟 1：寫失敗測試 `test-billboard.js`**

- `safeLink：只開 http／https` — `https://a.test` 原樣；`javascript:alert(1)`、`data:text/html,x`、`''`、`undefined` 都回傳 `''`。
- `rotator：每 12 秒換一則，循環` — 3 則，`step(0)`、`step(12000)`、`step(24000)`、`step(36000)` 的 `index` 為 0、1、2、0。
- `rotator：淡入 600 ms 內 alpha 由 0 到 1 且 changed` — `step(12000).alpha === 0`、`step(12300).alpha` 約 0.5、`step(12600).alpha === 1`、`step(13000).changed === false`。
- `rotator：holding 時不換則` — `step(13000, true)` 之後 `step(30000, true).index` 仍是原 index。
- `rotator：清單更新時保留目前那則` — 顯示第 2 則時 `set` 一份在前面多插一則的新清單，`current().link` 不變。
- `wrapLines：中文切行、超過兩行加 …` — 以 `measure = s => s.length * 10`、`maxWidth = 50`、`maxLines = 2` 切 12 字，得到 2 行，第 2 行以 `…` 結尾，每行 `measure <= 50`。
- `DEMO_ITEMS 沒有連結` — 全部 `safeLink(link) === ''`。

- [ ] **步驟 2：執行並確認失敗** — `node test-billboard.js`，預期 `Cannot find module`。
- [ ] **步驟 3：實作純邏輯**。檔尾匯出寫法同 `web/wall.js`；`typeof document === 'undefined'` 時停在這裡。
- [ ] **步驟 4：加入 `npm test` 並執行** — 預期全部 ✓、exit code 0。

---

## 任務 3：看板螢幕、island.js 接線、辦公室看板

**檔案：** 修改 `web/island/billboard.js`（畫面部分）、`web/island/island.js`、`web/index.html`（在 `island/arcade-center.js` 之後加 `<script src="island/billboard.js"></script>`）、`web/island/scenes/office.js`（加 `billboard` 欄位）、`test-billboard.js`。

**介面：**
- `window.IslandNews`：`{ items(): item[], subscribe(fn): unsubscribe, start() }`。全頁只有一個。`start()` 第一次呼叫時立即取一次，之後每 `POLL` 取一次；示範模式（網址有 `demo` 或 `file:`）用 `DEMO_ITEMS`；失敗時給 `[]`。
- `window.buildBillboard({ T, group, pickables, kit, SCN, bounds, top, sceneId })` → `{ mesh, tick(nowMs): boolean, setHover(on: boolean), link(): string, dispose() }` 或 `null`（場景沒有 `billboard` 欄位或為 `false`）。
  - 場景包欄位：`billboard: { at(bounds, top) → {x, y, z, yaw}, screen: {w, h}, style: {bg, fg, accent, header}, build(P, B) → {x, y, z} }`。`B` 是 `at` 位置與 `yaw` 組成的矩陣；`build` 用 `P` 畫外型，回傳螢幕中心（`B` 的本地座標）。螢幕是 `PlaneGeometry(w, h)`，面向本地 +z，略往前 0.01 防 z-fighting。
  - 畫布 1024 × 512。內容：頂部 `style.header` 標題列、標題（`wrapLines` 最多 2 行）、來源與時間、底部進度條。沒有新聞時顯示「新聞暫時無法取得」。
  - 螢幕 `mesh.userData = { type: 'billboard' }`，加入 `pickables`。
  - `tick` 只在 `rotator.step(...).changed` 或新聞更新時重畫畫布並設 `texture.needsUpdate = true`，回傳 true；其他時候回傳 false。
  - `dispose()`：取消訂閱 `IslandNews`。貼圖與幾何由 `disposeCity()` 的走訪釋放（材質不可標 `shared`）。
- `island.js`：
  - 建城市時，在 `buildArcadeCenter` 那一行之後：用一個新的 `makeKit` 呼叫 `window.buildBillboard`，結果存進 `city.billboard`，並把 `kit.build()` 加入 `group`。用 `try/catch` 包起來，失敗時 `console.warn` 並略過。
  - `disposeCity()` 開頭呼叫 `city.billboard?.dispose()`。
  - `tick()` 在 `if (!dirty) return;` 之前加 `if (city?.billboard?.tick(performance.now())) dirty = true;`。
  - 點擊：在 `if (u.type === 'arcade')` 之前加 `if (u.type === 'billboard') { const l = city?.billboard?.link(); if (l) window.open(l, '_blank', 'noopener,noreferrer'); return; }`。
  - Hover：在 `renderer.domElement` 加 `pointermove`（每 100 ms 最多判斷一次），只對 `city.billboard.mesh` 做 raycast；命中且 `link()` 非空時 `style.cursor = 'pointer'` 並 `setHover(true)`，否則還原。`pointerleave` 時 `setHover(false)`。

- [ ] **步驟 1：寫失敗的接線測試**（加在 `test-billboard.js`）
  - `接線：index.html 載入 billboard.js；island.js 建立、更新、釋放、點擊看板` — `index.html` 含 `island/billboard.js`；`island.js` 含 `buildBillboard`、`city.billboard?.dispose()`、`city?.billboard?.tick(`、`u.type === 'billboard'`、`noopener,noreferrer`。
  - `辦公室場景有 billboard 欄位，build 回傳有限數字的螢幕中心` — 用 `vm` 載入 `web/island/scenes/office.js`（方式同 `test-v144.js`），以記錄呼叫的假 `P` 執行 `build(P, B)`。斷言 `at`、`build` 是函式，`screen.w`、`screen.h` 為正數，回傳的 `x,y,z` 為有限數字，`P` 被呼叫時的零件種類都在白名單內。
- [ ] **步驟 2：執行並確認失敗**。
- [ ] **步驟 3：實作畫面部分、`island.js` 接線、`index.html`、辦公室看板**。辦公室造型：牆面寬螢幕、深灰細框、底座支架；`style` 配辦公室暖色。位置用 `bounds` 推算，放在不擋建築的一側。
- [ ] **步驟 4：執行 `node test-billboard.js && npm test`**，預期全部 ✓、exit code 0。
- [ ] **步驟 5：瀏覽器實測辦公室**（靜態伺服器 + `?demo=1&scene=office`）：全景看得到看板、不擋建築；示範新聞每 12 秒換一則；示範項目點擊不開分頁、游標不變；用 DevTools 注入一則有 `https://` 連結的項目後，滑鼠停留暫停輪播、游標變手指；主控台無錯誤；切換場景 10 次後 `renderer.info.memory.textures` 不持續增加。

---

## 任務 4：其他五個場景的看板

**檔案：** 修改 `web/island/scenes/{island,cafe,market,airport,park}.js`；修改 `test-billboard.js`。

**介面：** 消耗任務 3 的場景包欄位格式。

| 場景 | 造型 |
|---|---|
| 浮島 `island` | 島緣石柱加木框 LED 牌 |
| 咖啡廳 `cafe` | 黑板菜單風格看板，木框 |
| 夜市 `market` | 霓虹燈箱，彩色燈管邊框（發光色） |
| 機場 `airport` | 航班資訊板風格，頂部黃色標題列（`style.header` 黃底） |
| 遊樂園 `park` | 嘉年華跑馬燈招牌，邊框一圈燈泡（`sphere` + 發光色） |

- [ ] **步驟 1：把任務 3 的辦公室場景測試改成六個場景都檢查**，並加斷言：六個場景的 `style` 互不完全相同。
- [ ] **步驟 2：執行並確認失敗**（五個場景還沒有欄位）。
- [ ] **步驟 3：逐一實作五個場景的 `billboard`**。
- [ ] **步驟 4：執行 `node test-billboard.js && npm test`**，預期全部 ✓、exit code 0。
- [ ] **步驟 5：瀏覽器實測六個場景**：每個場景全景截圖一張，確認看板可見、不擋建築與機器人；主控台無錯誤。

## 自我檢查

- 規格涵蓋：來源與白名單、快取與失敗處理、大小與逾時（任務 1）；輪播、淡入、停留暫停、連結檢查（任務 2）；畫布螢幕、點擊、釋放、暫停不重畫（任務 3，3D 暫停時 `tick` 不被呼叫）；六種造型（任務 3、4）。
- 名稱一致：`buildBillboard`、`IslandNews`、`BillboardLogic`、`createRotator`、`safeLink`、`wrapLines` 在各任務相同。
