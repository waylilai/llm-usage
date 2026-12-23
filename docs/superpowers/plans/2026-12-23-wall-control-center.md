# 監控牆中控中心版面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把監控牆重排成中控中心版面，所有動態都由真實監控資料驅動，斷線或過期時動態停止。

**Architecture:** `web/wall.js` 上半部加純邏輯函式（Node 測試直接載入），下半部重寫 `build()`／`render()`，另加每秒的 `tickLive()` 只改文字與倒數圈。`web/wall.css` 重寫版面與動畫。資料來源不變。

**Tech Stack:** 原生 JS、CSS grid、inline SVG；測試用 Node `assert/strict`。

**Spec:** `docs/superpowers/specs/2026-12-23-wall-control-center-design.md`

## Global Constraints
- 不改後端、不加 API；只用現有 4 個事件與 `/api/insights?days=1`。
- 不加和資料無關的特效。
- 資料過期門檻 `STALE_MS = 120000`。即時紀錄 `LOG_LIMIT = 20`。事件 `EVENT_LIMIT = 3`（不變）。
- `prefers-reduced-motion: reduce` 時關閉閃爍、滑入、脈動。
- 保留：W／F 快速鍵、全螢幕、喚醒鎖、`.alert` 紅框、`.lost` 琥珀框、`?wall=`、`window.__wall` 介面、所有現有匯出函式。
- 所有字串經 `esc()`。畫面文字用繁體中文。

## Review Focus
- 單支 API 沒有 `recent`／`last`（剛新增、暫停）：折線顯示「—」，沒有倒數圈，不丟錯。
- `last.t` 在未來或 `intervalSec` 為 0／缺：倒數進度夾在 0–1，不出現 NaN。
- 資料事件連續進來：閃爍只標 `last.t` 真的變了的 API，第一次進入監控牆不全部閃。
- 每秒 tick 不重建 HTML（否則動畫被打斷、CPU 偏高）。
- 離開監控牆後計時器全部清掉，再進入不重複註冊。

---

### Task 1: 純邏輯函式

**Files:**
- Modify: `web/wall.js`（邏輯區與 `logic` 匯出）
- Test: `test-wall.js`

**Interfaces:**
- Produces（加入 `logic` 匯出）：
  - `STALE_MS = 120000`, `LOG_LIMIT = 20`
  - `kpis(monitors, agents) → { total, green, yellow, red, waiting, avgMs|null, busy, asking }`（`waiting` = unknown＋paused；`avgMs` = 有數字 `avgMs` 的平均並四捨五入；`busy`／`asking` 同 `agentSummary` 的 busy／waiting）
  - `sparkPath(recent, w, h) → { d, fails:[{x,y}] }`：成功點連線的 SVG path；x 依序均分；y 以成功點的最大 ms 正規化（最大值在頂端 2px 內，0 在底部）；失敗點 y = h/2 並放入 fails。少於 2 個點時 `d = ''`。
  - `ageText(t, now) → string`：`< 60s` →「N 秒前」，`< 60m` →「N 分前」，否則「N 小時前」；t 無效 → `''`；未來時間視為 0 秒前。
  - `nextCheck(m, now) → number|null`：`(now − m.last.t) / (m.intervalSec*1000)` 夾在 0–1；`m.enabled === false`、level 是 paused、或沒有 `last.t` → `null`；`intervalSec` 無效用 60。
  - `liveLog(monitors, n = LOG_LIMIT) → [{ t, name, system, ok, ms, err }]`：合併所有 `recent`，依 t 新到舊，取 n。
  - `changedIds(prev: Map<id,t>, monitors) → { next: Map, changed: Set }`：`prev` 為空 Map 時 changed 為空（第一次不閃）。
  - `liveState(lastDataAt, now, lost) → 'lost' | 'stale' | 'live' | 'wait'`：lost 優先；沒有資料時間 → `'wait'`；超過 `STALE_MS` → `'stale'`。

- [ ] **Step 1: 寫失敗的測試**（加在 `test-wall.js` 結尾 `console.log` 之前）

```js
check('kpis：分級計數、平均回應、AI 員工', () => {
  const k = W.kpis([{ current: 'green', avgMs: 100 }, { current: 'red', avgMs: 301 }, { current: 'yellow' }, { current: 'paused' }, { level: 'unknown' }],
    [{ state: 'working' }, { state: 'waiting' }, { state: 'idle' }]);
  assert.deepEqual(k, { total: 5, green: 1, yellow: 1, red: 1, waiting: 2, avgMs: 201, busy: 2, asking: 1 });
  assert.equal(W.kpis([], []).avgMs, null);
});
check('sparkPath：成功點連線、失敗點另列、點太少為空', () => {
  const s = W.sparkPath([{ ok: true, ms: 0 }, { ok: false }, { ok: true, ms: 100 }], 100, 20);
  assert.match(s.d, /^M0[ ,]/);
  assert.equal(s.fails.length, 1); assert.equal(s.fails[0].x, 50); assert.equal(s.fails[0].y, 10);
  const ys = s.d.match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2);
  assert(Math.max(...ys) >= 18 && Math.min(...ys) <= 2, '高低點要撐滿高度');
  assert.equal(W.sparkPath([{ ok: true, ms: 5 }], 100, 20).d, '');
  assert.equal(W.sparkPath(undefined, 100, 20).d, '');
});
check('ageText：秒、分、小時；未來時間為 0 秒前；無效為空字串', () => {
  const now = 10_000_000;
  assert.equal(W.ageText(now - 12_000, now), '12 秒前');
  assert.equal(W.ageText(now - 5 * 60_000, now), '5 分前');
  assert.equal(W.ageText(now - 2 * 3_600_000, now), '2 小時前');
  assert.equal(W.ageText(now + 5000, now), '0 秒前');
  assert.equal(W.ageText(undefined, now), '');
});
check('nextCheck：夾在 0–1；暫停或沒有紀錄為 null；間隔無效用 60 秒', () => {
  const now = 1_000_000;
  assert.equal(W.nextCheck({ intervalSec: 60, last: { t: now - 30_000 } }, now), 0.5);
  assert.equal(W.nextCheck({ intervalSec: 60, last: { t: now - 999_000 } }, now), 1);
  assert.equal(W.nextCheck({ intervalSec: 60, last: { t: now + 9000 } }, now), 0);
  assert.equal(W.nextCheck({ intervalSec: 0, last: { t: now - 30_000 } }, now), 0.5);
  assert.equal(W.nextCheck({ enabled: false, intervalSec: 60, last: { t: now } }, now), null);
  assert.equal(W.nextCheck({ current: 'paused', last: { t: now } }, now), null);
  assert.equal(W.nextCheck({ intervalSec: 60 }, now), null);
});
check('liveLog：合併所有 API 的 recent，新到舊，最多 20 筆', () => {
  const mk = (name, ts) => ({ name, system: 'S', recent: ts.map(t => ({ t, ok: t % 2 === 0, ms: t })) });
  const log = W.liveLog([mk('A', [1, 4, 30]), mk('B', Array.from({ length: 25 }, (_, i) => i + 2))]);
  assert.equal(log.length, W.LOG_LIMIT);
  assert.deepEqual(log.slice(0, 3).map(r => [r.name, r.t]), [['A', 30], ['B', 26], ['B', 25]]);
  assert.deepEqual(W.liveLog([{ name: 'X' }]), []);
});
check('changedIds：第一次不閃；之後只標 last.t 變動的 API', () => {
  const a = [{ id: 'a', last: { t: 1 } }, { id: 'b', last: { t: 1 } }, { id: 'c' }];
  const r1 = W.changedIds(new Map(), a);
  assert.equal(r1.changed.size, 0);
  const r2 = W.changedIds(r1.next, [{ id: 'a', last: { t: 2 } }, { id: 'b', last: { t: 1 } }, { id: 'c', last: { t: 5 } }]);
  assert.deepEqual([...r2.changed].sort(), ['a', 'c']);
});
check('liveState：斷線優先，其次過期，沒有資料為 wait', () => {
  const now = 1_000_000;
  assert.equal(W.liveState(now - 1000, now, true), 'lost');
  assert.equal(W.liveState(now - W.STALE_MS - 1, now, false), 'stale');
  assert.equal(W.liveState(now - 1000, now, false), 'live');
  assert.equal(W.liveState(0, now, false), 'wait');
  assert.equal(W.STALE_MS, 120000);
});
```

- [ ] **Step 2: 執行，確認失敗**
Run: `node test-wall.js`
Expected: FAIL，`W.kpis is not a function`。

- [ ] **Step 3: 在 `web/wall.js` 邏輯區實作上述 7 個函式與 2 個常數，加入 `logic` 匯出。**
`changedIds` 以 `m.id || m.name` 當 key。`sparkPath` 座標取到小數 1 位。

- [ ] **Step 4: 執行，確認通過**
Run: `node test-wall.js`
Expected: `監控牆：28 項檢查通過`

---

### Task 2: 中控中心版面、每秒更新與動畫

**Files:**
- Modify: `web/wall.js`（畫面區：`build`、`render`、`renderEvents`、新增 `tickLive`、`onData`、`enter`、`leave`）
- Modify: `web/wall.css`（重寫版面；保留額度色階、`.alert`、`.lost`、`[hidden]`）
- Test: `test-wall.js`（接線檢查）

**Interfaces:**
- Consumes: Task 1 全部函式。
- DOM id（測試與 CSS 依賴）：`wallClock`、`wallStatus`（沿用）、`wallLive`（LIVE 燈＋資料時間）、`wallKpis`、`wallApis`（沿用）、`wallLog`、`wallEvents`（沿用）、`wallQuota`（沿用）、`wallAgents`（沿用）。
- 每支 API 列：`<div class="w-api {lv}" data-id="…">`，內含 `svg.spark`、`.ms`、`svg.ring`（`circle.prog` 用 `stroke-dashoffset` 表示 `nextCheck`）、`.age`（`data-t` 存 `last.t`）。
- 閃爍 class：`.flash`（列）、`.blip`（LIVE 燈）、`.bump`（KPI 格）、`.new`（紀錄新列）。`animationend` 後移除。

- [ ] **Step 1: 寫失敗的接線測試**

```js
check('中控版面接線：區塊 id、每秒 tick 不重建、減少動態', () => {
  const js = read('web/wall.js'), css = read('web/wall.css');
  for (const id of ['wallLive', 'wallKpis', 'wallLog', 'wallApis', 'wallEvents', 'wallQuota', 'wallAgents']) assert(js.includes('id="' + id + '"'), '缺 #' + id);
  const tick = js.slice(js.indexOf('function tickLive'), js.indexOf('}', js.indexOf('function tickLive') + 400) + 1);
  assert(js.includes('function tickLive'), '缺 tickLive');
  assert(!/innerHTML/.test(tick), 'tickLive 不可重建 HTML');
  assert(css.includes('prefers-reduced-motion'), 'CSS 要處理減少動態');
  for (const c of ['.flash', '.blip', '.bump', '.spark', '.ring']) assert(css.includes(c), 'CSS 缺 ' + c);
});
```

- [ ] **Step 2: 執行，確認失敗**
Run: `node test-wall.js`
Expected: FAIL，`缺 #wallLive`。

- [ ] **Step 3: 實作版面與行為**
- `build()`：頂列（h1、`#wallLive`、`#wallStatus`、`#wallClock`、按鈕）、`#wallKpis`、`.w-main`（左 `#wallApis`；右 `.w-side` 含 `#wallLog` 與 `#wallEvents`）、`.w-foot`（`#wallQuota`、`#wallAgents`）。
- `onData`：記下 `lastDataAt = Date.now()`（只在 `monitors-data`／`usage-data`／`agents-data`）；`monitors-data` 時呼叫 `changedIds` 取得要閃的列，並對 `#wallLive` 加 `.blip`。
- `render()`：畫 KPI（和上次值比較，變動的格加 `.bump`）、矩陣（折線用 `sparkPath(recent, 96, 22)`）、紀錄（比上次最新 t 更新的列加 `.new`）、額度、AI 員工；最後呼叫 `tickLive()`。
- `tickLive()`：只用 `textContent`／`setAttribute` 更新時鐘、`#wallLive` 狀態（`liveState`）與文字（「資料 N 秒前」／「資料過期」／「連線中斷」／「等待資料」）、每列 `.age` 文字與 `circle.prog` 進度。`root.dataset.live = state`。
- `enter()`：時鐘計時器改為每秒呼叫 `tickLive()`；移除原本「每 30 秒 render」（改由 tickLive 處理時間，資料事件處理內容）。保留 60 秒載入事件。`leave()` 清掉全部計時器並重設 `prevSeen = new Map()`。
- CSS：深色中控風（深藍底、細格線框、等寬數字）；`#wall[data-live="stale"]`、`[data-live="lost"]` 時所有動畫 `animation: none`；`@media (prefers-reduced-motion: reduce)` 同樣關閉；`≤ 600px` 單欄。

- [ ] **Step 4: 執行，確認通過**
Run: `node test-wall.js && npm test`
Expected: `監控牆：29 項檢查通過`；`npm test` exit 0。

---

### Task 3: 瀏覽器實測

**Files:** 無（只驗證）。

- [ ] **Step 1:** 用 scratchpad 的 `static-server.cjs web 8090` 開 `index.html?demo=1&wall=1`，截圖。
Expected: 六區都出現；折線、倒數圈、「N 秒前」每秒變；主控台無錯誤。
- [ ] **Step 2:** 用 `javascript_tool` 對 window 發 `monitors-data`（把一支 API 的 `last.t` 改成現在並 push 一筆 `recent`）。
Expected: 只有那一列閃；LIVE 燈閃；紀錄最上方多一筆。
- [ ] **Step 3:** 發 `connection-state` `{x:{online:false}}`。
Expected: 琥珀框、「連線中斷」、動畫停止（`getAnimations().length === 0`）。
- [ ] **Step 4:** 390px iframe 截圖。
Expected: 單欄、無重疊。
- [ ] **Step 5:** 按 W 離開再進入 3 次。
Expected: 計時器不重複（時鐘每秒只跳 1 次），無錯誤。
