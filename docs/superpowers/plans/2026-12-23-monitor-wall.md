# 監控牆模式 實作計畫

> **給執行者：** 必須使用 superpowers:subagent-driven-development（建議）或 superpowers:executing-plans，逐項執行本計畫。步驟用 `- [ ]` 追蹤。

**目標：** 在現有網頁儀表板加「監控牆」模式。它能在一般視窗與全螢幕之間切換，一頁顯示額度、API 燈號、AI 員工與最近事件。

**架構：** 新增 `web/wall.js`（純邏輯加 DOM）和 `web/wall.css`。它只監聽現有事件 `usage-data`、`monitors-data`、`agents-data`。3D 場景在監控牆模式下暫停。

**技術：** 純瀏覽器 JavaScript（無打包）、Fullscreen API、Screen Wake Lock API、Node 內建 `assert` 測試。

**規格：** `docs/superpowers/specs/2026-12-23-monitor-wall-design.md`

## 全域限制

- 不改後端，不新增後端 API。
- 不提交（commit）程式碼，除非使用者要求。每項任務結束只跑測試。
- 顯示名稱用「AI監控中心」。`productName` 和 `%APPDATA%` 路徑不動。
- 模式記在 `localStorage` 鍵 `wall-mode`（值 `'1'`）。網址 `?wall=1` 進入，`?wall=0` 離開。
- 按鍵：`W` 切換監控牆，`F` 切換全螢幕。輸入框內、按住 Ctrl／Alt／Meta 時忽略。
- 額度低於 **15%** 或任一 API 為紅燈，才算異常（紅色邊框）。
- 事件時間線顯示最近 **8** 筆。
- 所有顯示的名稱都要用 `WidgetCommon.esc()` 跳脫。
- `npm test` 必須全部通過。`test-v144.js` 對 `island.js` 的字樣檢查不可被破壞。

## 審查重點

1. 沒有任何資料（空陣列）：顯示「等待資料」，不顯示「全部正常」，也不亮紅框。
2. 所有 API 都是 `paused` 或 `unknown`：不算異常，也不算「全部正常」。
3. 帳號 `ok: false`（讀取失敗）：卡片顯示「資料不可用」，不亮紅框。
4. 使用者按 `Esc` 離開全螢幕：仍留在監控牆（視窗）。按鈕文字要同步。
5. 全螢幕或 Wake Lock 被拒絕、瀏覽器不支援：不丟錯誤，不影響監控牆。
6. 離開監控牆後：計時器與事件監聽全部移除，Wake Lock 釋放，3D 恢復繪製。

---

## 任務 1：純邏輯與測試

**檔案：**
- 建立：`web/wall.js`（本任務只放純邏輯與匯出）
- 建立：`test-wall.js`
- 修改：`package.json` 的 `scripts.test`（在最後加 `&& node test-wall.js`）

**介面：**
- 產出（`web/wall.js` 以 `module.exports` 匯出，同時掛在 `window.WallLogic`）：
  - `LOW_QUOTA = 15`
  - `shouldEnter(search: string, stored: string|null): boolean` — `?wall=1`→true，`?wall=0`→false，否則 `stored === '1'`。
  - `quotaCards(usage: object[]): {name: string, left: number|null, ok: boolean}[]` — `left` 是各視窗剩餘百分比的最小值（`100 - w.used`，限制在 0–100）。`ok` 為 false 或沒有視窗時 `left` 為 `null`。
  - `groupBySystem(monitors: object[]): {name: string, list: object[], worst: string}[]` — 依 `m.system`（空值用「未分類」）分組。每支 API 的燈號為 `m.current || m.level || 'unknown'`。`worst` 依「red > yellow > green > unknown > paused」取最差。紅燈系統排最前。
  - `agentSummary(agents: object[]): {busy: number, waiting: number}` — `waiting` 是 `state === 'waiting'` 的數量。`busy` 是 `state` 非空且不是 `idle` 的數量（含 waiting）。
  - `overall(usage, monitors): {level: 'empty'|'ok'|'alert', reds: number, low: number}` — 見下方測試。

- [ ] **步驟 1：寫失敗測試 `test-wall.js`**

用現有測試風格（`check(name, fn)`、`assert/strict`）。檔頭 `const W = require('./web/wall.js')`。測試與斷言：

```js
check('shouldEnter：網址優先於記憶值', () => {
  assert.equal(W.shouldEnter('?wall=1', null), true);
  assert.equal(W.shouldEnter('?wall=0', '1'), false);
  assert.equal(W.shouldEnter('', '1'), true);
  assert.equal(W.shouldEnter('', null), false);
});
check('quotaCards：取最小剩餘；讀取失敗或無視窗為 null', () => {
  const c = W.quotaCards([
    { name: 'Claude', ok: true, windows: [{ used: 28 }, { used: 85 }] },
    { name: 'Codex', ok: false, windows: [{ used: 10 }] },
    { name: 'Grok', ok: true, windows: [] }]);
  assert.deepEqual(c.map(x => x.left), [15, null, null]);
  assert.deepEqual(c.map(x => x.ok), [true, false, true]);
});
check('overall：空資料＝empty；全 paused／unknown 不算 ok 也不算 alert', () => {
  assert.equal(W.overall([], []).level, 'empty');
  assert.equal(W.overall([], [{ current: 'paused' }, { level: 'unknown' }]).level, 'empty');
});
check('overall：紅燈或額度低於 15% 才算 alert；帳號 ok:false 不算', () => {
  assert.equal(W.overall([], [{ current: 'green' }]).level, 'ok');
  assert.deepEqual(W.overall([], [{ current: 'red' }, { level: 'green' }]), { level: 'alert', reds: 1, low: 0 });
  assert.equal(W.overall([{ ok: true, windows: [{ used: 86 }] }], [{ current: 'green' }]).level, 'alert'); // 剩 14%
  assert.equal(W.overall([{ ok: true, windows: [{ used: 85 }] }], [{ current: 'green' }]).level, 'ok');    // 剩 15%
  assert.equal(W.overall([{ ok: false, windows: [{ used: 99 }] }], [{ current: 'green' }]).level, 'ok');
});
check('groupBySystem：紅燈系統排最前；空 system 歸「未分類」', () => {
  const g = W.groupBySystem([{ system: 'A', current: 'green' }, { system: 'B', current: 'red' }, { current: 'yellow' }]);
  assert.deepEqual(g.map(x => x.name), ['B', '未分類', 'A']);
  assert.equal(g[0].worst, 'red');
});
check('agentSummary：waiting 也算 busy', () => {
  assert.deepEqual(W.agentSummary([{ state: 'working' }, { state: 'waiting' }, { state: 'idle' }, {}]), { busy: 2, waiting: 1 });
});
```

- [ ] **步驟 2：執行並確認失敗**

執行：`node test-wall.js`
預期：失敗，訊息含 `Cannot find module './web/wall.js'`。

- [ ] **步驟 3：實作 `web/wall.js` 的純邏輯**

用 IIFE。檔尾：`if (typeof module !== 'undefined' && module.exports) module.exports = logic; if (typeof window !== 'undefined') window.WallLogic = logic;`。邏輯函式不可引用 `document` 或 `window`（Node 要能載入）。`overall` 的規則：沒有任何燈號為 red／yellow／green 的 API，且沒有任何 `ok` 帳號有剩餘值時回傳 `empty`；否則 `reds + low > 0` 為 `alert`，其他為 `ok`。

- [ ] **步驟 4：加入 `npm test`**

在 `package.json` 的 `scripts.test` 字串結尾加 ` && node test-wall.js`。

- [ ] **步驟 5：執行並確認通過**

執行：`node test-wall.js && npm test`
預期：新測試全部顯示 ✓，`npm test` 的 exit code 為 0。

---

## 任務 2：監控牆畫面、切換與 3D 暫停

**檔案：**
- 修改：`web/wall.js`（在純邏輯後加 DOM 部分，只在 `typeof document !== 'undefined'` 時執行）
- 建立：`web/wall.css`
- 修改：`web/index.html`（載入 `wall.css`、`wall.js`；頁首加按鈕 `#btnWall`；`wall.js` 放在 `dashboard.js` 之後、`controls.js` 之前）
- 修改：`web/island/island.js:2745-2749`（`scheduleScene` 的 `matches(...)` 選擇器加 `,[data-wall]`；`MutationObserver` 的 `attributeFilter` 加 `'data-wall'`）
- 修改：`test-wall.js`（加接線檢查）

**介面：**
- 消耗：任務 1 的 `WallLogic`；`WidgetCommon`（`esc`、`leftOf`）；事件 `usage-data`（`detail` 為帳號陣列）、`monitors-data`（`detail.list`）、`agents-data`（`detail.agents`）；啟動時可讀 `window.__usageData`、`window.__monitorsData`、`window.__agentsData`。
- 產出：`window.__wall = { enter(), leave(), toggle(), toggleFullscreen(), isOn(): boolean }`（任務 3 的命令面板使用）。

- [ ] **步驟 1：寫失敗的接線測試**

在 `test-wall.js` 加：

```js
check('接線：index.html 載入 wall.js／wall.css 並有 #btnWall；island 在 data-wall 時暫停', () => {
  const html = read('web/index.html'), isl = read('web/island/island.js');
  assert(html.includes('src="wall.js"') && html.includes('href="wall.css"') && html.includes('id="btnWall"'));
  assert(isl.includes('[data-wall]') && isl.includes("'data-wall'"));
});
check('wall.js：Esc 離開全螢幕不離開監控牆；離開時釋放 Wake Lock 與計時器', () => {
  const s = read('web/wall.js');
  assert(s.includes('fullscreenchange') && s.includes('wakeLock') && s.includes('clearInterval') && s.includes('release'));
});
```

（`read` 與 `check` 沿用 `test-v145.js` 的寫法。）

- [ ] **步驟 2：執行並確認失敗**

執行：`node test-wall.js`
預期：新增的兩項失敗。

- [ ] **步驟 3：實作畫面與切換**

`web/wall.js` 的 DOM 部分，簽名與行為：

- `enter()`：設 `document.body.dataset.wall = '1'`，建立（或顯示）`<section id="wall">`，寫入 `localStorage['wall-mode']='1'`，開始監聽三個資料事件與 `fullscreenchange`、`visibilitychange`，啟動每秒更新時鐘的計時器，請求 Wake Lock，立即用現有的 `window.__*Data` 繪製一次。
- `leave()`：移除 `data-wall`，隱藏 `#wall`，寫入 `'0'`，移除全部監聽，`clearInterval`，釋放 Wake Lock，若在全螢幕則呼叫 `document.exitFullscreen()`。
- `toggle()`、`toggleFullscreen()`（`requestFullscreen()` 的 Promise 要 `catch`，失敗不丟錯誤）、`isOn()`。
- 啟動時：`shouldEnter(location.search, localStorage.getItem('wall-mode'))` 為 true 就 `enter()`。
- 按鍵 `W`、`F`：忽略輸入框、`<dialog open>`、按住 Ctrl／Alt／Meta。
- `fullscreenchange`：只更新按鈕文字，不呼叫 `leave()`。
- `visibilitychange` 回到可見時，若監控牆開著，重新請求 Wake Lock（瀏覽器會在頁面隱藏時自動釋放）。
- `#wall` 的畫面分區：頁首（標題、時鐘、整體狀態、[全螢幕]、[離開]）、額度列（`quotaCards`，`left` 為 null 顯示「資料不可用」）、API 系統格（`groupBySystem`，每支 API 一顆燈）、AI 員工（`agentSummary` 加每位員工名稱與狀態）、事件區（任務 3 填入，本任務先放空容器 `#wallEvents`）。
- `overall().level`：`alert` 時 `#wall` 加 class `alert`（紅色邊框、放大字）；`empty` 時狀態文字為「等待資料」；`ok` 為「全部正常」。
- 所有名稱用 `WidgetCommon.esc()`。

`web/wall.css`：`#wall` 為 `position: fixed; inset: 0`，z-index 高於頁首。用 CSS 格線。視窗寬度 ≤ 600px 時改單欄。字體基準用 `clamp(...)`，在約 3 公尺可讀。`#wall.alert` 加 `box-shadow: inset 0 0 0 8px var(--bad, #ef4444)`。

`island.js`：只改 `scheduleScene` 的選擇器與 `MutationObserver` 的 `attributeFilter`，不動其他程式。

- [ ] **步驟 4：執行並確認通過**

執行：`node test-wall.js && npm test`
預期：全部 ✓，exit code 為 0。

- [ ] **步驟 5：瀏覽器實測（示範資料）**

用 `HANDOFF.md` 第 3 節的靜態伺服器提供 `web/`，開 `index.html?demo=1&wall=1`。確認：
1. 畫面顯示額度、API 系統格、AI 員工。時鐘每秒跳動。
2. 按 `F` 進全螢幕，按 `Esc` 退出後仍是監控牆。按 `W` 回到一般儀表板。
3. 在 DevTools 確認監控牆開著時 3D 不再繪製（`requestAnimationFrame` 不再被 `island.js` 呼叫，或 CPU 明顯下降）。離開後 3D 恢復。
4. 主控台沒有錯誤。截圖 1920 與 390 像素寬各一張。

---

## 任務 3：事件時間線與命令面板入口

**檔案：**
- 修改：`web/wall.js`（填入 `#wallEvents`）
- 修改：`web/command-palette.js`（在建立 `out` 清單的地方，「3D 場景與視角」之前，加兩個指令）
- 修改：`test-wall.js`

**介面：**
- 消耗：`GET /api/insights?days=1`（現有端點）回傳 `{ events: [{ t, level, title, body, muted }] }`；任務 2 的 `window.__wall`。
- 產出：`WallLogic.recentEvents(events: object[], n = 8): object[]` — 依 `t` 由新到舊排序，取前 `n` 筆，不修改輸入陣列。

- [ ] **步驟 1：寫失敗測試**

```js
check('recentEvents：新到舊、最多 8 筆、不改原陣列', () => {
  const src = Array.from({ length: 10 }, (_, i) => ({ t: i }));
  const out = W.recentEvents(src);
  assert.equal(out.length, 8); assert.equal(out[0].t, 9); assert.equal(src[0].t, 0);
  assert.deepEqual(W.recentEvents(undefined), []);
});
check('命令面板有「切換監控牆」與「切換全螢幕」', () => {
  const s = read('web/command-palette.js');
  assert(s.includes('切換監控牆') && s.includes('切換全螢幕') && s.includes('__wall'));
});
```

- [ ] **步驟 2：執行並確認失敗**

執行：`node test-wall.js`
預期：這兩項失敗。

- [ ] **步驟 3：實作**

- `recentEvents` 加進純邏輯並匯出。
- `wall.js`：`enter()` 時立即、之後每 60 秒向 `/api/insights?days=1` 取一次（`cache: 'no-store'`，失敗或 `demo` 模式時顯示「沒有事件資料」，不丟錯誤）。`leave()` 時停止這個計時器。畫出 `recentEvents` 的時間、標題、內文（全部跳脫），`level` 為 `red` 的事件用紅字。注意：規格寫「不新增請求」，這裡只呼叫現有端點，不新增後端，請在最終回報中說明。
- `command-palette.js`：加兩個項目，格式同現有項目 `{ group: '監控牆', icon, title, kw, run }`。`run` 分別呼叫 `window.__wall.toggle()` 與 `window.__wall.toggleFullscreen()`。

- [ ] **步驟 4：執行並確認通過**

執行：`node test-wall.js && npm test`
預期：全部 ✓，exit code 為 0。

- [ ] **步驟 5：長時間執行與紅框實測**

在監控牆模式用實際桌面版（`npm start`，開 `http://127.0.0.1:3939/?wall=1`）放置 10 分鐘。確認：
1. 事件區有資料（或顯示「沒有事件」）。
2. 在 DevTools 用 `window.dispatchEvent(new CustomEvent('monitors-data',{detail:{list:[{id:'x',system:'T',name:'t',current:'red'}]}}))` 模擬紅燈，邊框變紅。再送綠燈，邊框消失。
3. 主控台無錯誤。記憶體（DevTools Memory）10 分鐘內沒有持續上升。
4. 離開監控牆後，Performance 面板確認 3D 恢復繪製，且沒有殘留計時器。

---

## 自我檢查

- 規格涵蓋：切換（任務 2）、四區畫面（任務 2、3）、異常邊框（任務 1、2）、記住模式（任務 1、2）、命令面板（任務 3）、3D 暫停與防休眠（任務 2）、`test-wall.js` 納入 `npm test`（任務 1）。
- 型別一致：`WallLogic` 的函式名稱在任務 1、2、3 相同；`window.__wall` 的方法在任務 2 定義、任務 3 使用。
- 規格差異：事件時間線需要呼叫現有 `/api/insights`，規格寫「不新增請求」。已在任務 3 標明，需使用者知悉。
