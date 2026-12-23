// 監控牆模式：純邏輯與接線檢查
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let count = 0;
const check = (name, fn) => { fn(); count++; console.log('✓', name); };
const W = require('./web/wall.js');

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
  assert.equal(W.overall([{ ok: true, windows: [{ used: 86 }] }], [{ current: 'green' }]).level, 'alert');
  assert.equal(W.overall([{ ok: true, windows: [{ used: 85 }] }], [{ current: 'green' }]).level, 'ok');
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
check('recentEvents：新到舊、最多 8 筆、不改原陣列', () => {
  const src = Array.from({ length: 10 }, (_, i) => ({ t: i }));
  const out = W.recentEvents(src);
  assert.equal(out.length, 8); assert.equal(out[0].t, 9); assert.equal(src[0].t, 0);
  assert.deepEqual(W.recentEvents(undefined), []);
});
check('接線：index.html 載入 wall.js／wall.css 並有 #btnWall；island 在 data-wall 時暫停', () => {
  const html = read('web/index.html'), isl = read('web/island/island.js');
  assert(html.includes('src="wall.js"') && html.includes('href="wall.css"') && html.includes('id="btnWall"'));
  assert(isl.includes('[data-wall]') && isl.includes("'data-wall'"));
});
check('wall.js：Esc 離開全螢幕不離開監控牆；離開時釋放 Wake Lock 與計時器', () => {
  const s = read('web/wall.js');
  assert(s.includes('fullscreenchange') && s.includes('wakeLock') && s.includes('clearInterval') && s.includes('release'));
});
check('命令面板有「切換監控牆」與「切換全螢幕」', () => {
  const s = read('web/command-palette.js');
  assert(s.includes('切換監控牆') && s.includes('切換全螢幕') && s.includes('__wall'));
});
check('wall.js：資料取自事件內容（dashboard 重新整理時不會更新 window.__usageData）', () => {
  const s = read('web/wall.js');
  assert(s.includes('e.detail') && s.includes('lastUsage') && s.includes('lastMons') && s.includes('lastAgents'));
});
check('connectionLost：任一資料來源離線＝true；沒有資料＝false', () => {
  assert.equal(W.connectionLost({ usage: { online: true }, monitors: { online: false } }), true);
  assert.equal(W.connectionLost({ usage: { online: true } }), false);
  assert.equal(W.connectionLost(undefined), false);
});
check('審查修正：用 UsageCommon、遊戲中與長按不觸發、Wake Lock 用代號防競爭、監聽 connection-state', () => {
  const s = read('web/wall.js');
  assert(s.includes('UsageCommon') && !s.includes('WidgetCommon'));
  assert(s.includes('playing-room') && s.includes('e.repeat'));
  assert(s.includes('lockToken') && s.includes("'connection-state'"));
});
check('groupBySystem：系統內的 API 也是異常排最前，同級保持原順序', () => {
  const g = W.groupBySystem([{ id: 1, system: 'A', current: 'green' }, { id: 2, system: 'A', current: 'red' }, { id: 3, system: 'A', current: 'yellow' }, { id: 4, system: 'A', current: 'green' }]);
  assert.deepEqual(g[0].list.map(x => x.id), [2, 3, 1, 4]);
});
check('apiDetail：顯示 P95 與成功率；沒有資料用「—」', () => {
  assert.deepEqual(W.apiDetail({ p95Ms: 812.4, uptime: 99.5 }), { p95: '812 ms', uptime: '99.5%' });
  assert.deepEqual(W.apiDetail({}), { p95: '—', uptime: '—' });
});
check('EVENT_LIMIT：事件區只留最近 3 筆', () => {
  assert.equal(W.EVENT_LIMIT, 3);
});
check('wall.css：.w-main 不可用 min-height:0（窄版內容會蓋住事件區）', () => {
  assert(!/\.w-main\s*\{[^}]*min-height:\s*0/.test(read('web/wall.css')));
});
check('quotaCards.windows：5 小時排第一、每週第二、其他在後；每個視窗有剩餘與重置時間', () => {
  const now = 1000000;
  const [c] = W.quotaCards([{ name: 'Claude', ok: true, windows: [
    { label: '每週額度', used: 46, resetAt: now + 3600e3 * 80 },
    { label: 'Opus 專用', used: 10 },
    { label: '5 小時額度', used: 82, resetAt: now + 83 * 60e3 }] }]);
  assert.deepEqual(c.windows.map(w => w.kind), ['5h', 'week', 'other']);
  assert.deepEqual(c.windows.map(w => w.left), [18, 54, 90]);
  assert.equal(c.windows[0].title, '5 小時'); assert.equal(c.windows[1].title, '每週'); assert.equal(c.windows[2].title, 'Opus 專用');
  assert.equal(c.left, 18, '整體剩餘仍取最小值');
  assert.deepEqual(W.quotaCards([{ name: 'X', ok: false, windows: [{ label: '5 小時額度', used: 1 }] }])[0].windows, []);
});
check('resetText：分、小時、天；過期顯示等待更新；ISO 字串可用', () => {
  const now = 1e12;
  assert.equal(W.resetText(now + 83 * 60e3, now), '1 小時 23 分後重置');
  assert.equal(W.resetText(now + 25 * 60e3, now), '25 分後重置');
  assert.equal(W.resetText(now + (3 * 24 + 5) * 3600e3, now), '3 天 5 小時後重置');
  assert.equal(W.resetText(now - 1, now), '等待更新');
  assert.equal(W.resetText(undefined, now), '');
  assert.equal(W.resetText(new Date(now + 90 * 60e3).toISOString(), now), '1 小時 30 分後重置');
});
check('wall.js：每 30 秒重畫一次，重置倒數才會前進', () => {
  assert(read('web/wall.js').includes('tick % 30'));
});
check('quotaLevel：剩餘 ≥50 綠、≥30 黃、≥15 橘、<15 紅；沒有值為 na', () => {
  const L = W.quotaLevel;
  assert.deepEqual([100, 50, 49.9, 30, 29.9, 15, 14.9, 0].map(L), ['green', 'green', 'yellow', 'yellow', 'orange', 'orange', 'red', 'red']);
  assert.equal(L(null), 'na'); assert.equal(L(undefined), 'na');
  assert.equal(W.LOW_QUOTA, 15, '紅色門檻要和異常邊框門檻一致');
});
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
check('中控版面接線：區塊 id、每秒 tick 不重建、減少動態', () => {
  const js = read('web/wall.js'), css = read('web/wall.css');
  for (const id of ['wallLive', 'wallKpis', 'wallLog', 'wallApis', 'wallEvents', 'wallQuota', 'wallAgents']) assert(js.includes('id="' + id + '"'), '缺 #' + id);
  assert(js.includes('function tickLive'), '缺 tickLive');
  const start = js.indexOf('function tickLive'), body = js.slice(start, js.indexOf('\n  }\n', start));
  assert(!/innerHTML/.test(body), 'tickLive 不可重建 HTML');
  assert(css.includes('prefers-reduced-motion'), 'CSS 要處理減少動態');
  for (const c of ['.flash', '.blip', '.bump', '.spark', '.ring']) assert(css.includes(c), 'CSS 缺 ' + c);
});
check('dataTime：資料時間＝最新一次檢查的 last.t；沒有就是 0', () => {
  assert.equal(W.dataTime([{ last: { t: 5 } }, { last: { t: 9 } }, { last: null }, {}]), 9);
  assert.equal(W.dataTime([{ name: 'x' }]), 0);
  assert.equal(W.dataTime(undefined), 0);
});
check('LIVE 只看監控資料：AI 員工或額度資料不會讓過期的監控看起來還活著', () => {
  const js = read('web/wall.js');
  assert(!js.includes("if (e.type !== 'connection-state') lastDataAt"), '其他事件不可更新 lastDataAt');
  assert((js.match(/lastDataAt = dataTime\(/g) || []).length >= 2, 'onData 與 enter 都要用 dataTime');
});
check('全部失敗的 API：折線區要畫出紅點，不可顯示成「沒有資料」', () => {
  const js = read('web/wall.js');
  assert(js.includes('sp.d || sp.fails.length'), '只有失敗點時也要輸出 SVG');
  const s = W.sparkPath([{ ok: false }, { ok: false }, { ok: false }], 96, 22);
  assert.equal(s.d, ''); assert.equal(s.fails.length, 3);
});
check('非監控資料只重畫自己的區塊，不打斷矩陣與紀錄的閃爍', () => {
  const js = read('web/wall.js');
  assert(js.includes('function renderSide'), '缺 renderSide');
  const od = js.slice(js.indexOf('const onData'), js.indexOf('\n  };\n', js.indexOf('const onData')));
  assert(/monitors-data'\)\s*render\(\);\s*else renderSide\(\);/.test(od.replace(/\n\s*/g, ' ')), 'onData：只有 monitors-data 呼叫 render，其他呼叫 renderSide');
  assert(js.includes('% 30 === 0) renderSide()'), '每 30 秒只重畫額度等側邊區塊');
});
console.log(`\n監控牆：${count} 項檢查通過`);
