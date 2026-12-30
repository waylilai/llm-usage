// 驗證 #41–#60 戰情室全套進階優化：根因分型、SSL 判讀、延遲基線劣化、多時間窗、維護靜音、批次調速、監控包、額度速率、報表與前後端接線
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WT = require('./web/warroom-tools');
const createMonitors = require('./monitors');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); console.log('  ✓', name); pass++; }
  catch (e) { console.error('  ✗', name, '\n   ', e.message); fail++; }
}

(async () => {
  console.log('#41–#60 戰情室進階優化驗證');

  await test('#46 classifyError：精準分類 TLS / DNS / TIMEOUT / 5XX / 4XX / CONTENT / SLOW / NET', () => {
    assert.strictEqual(WT.classifyError('無法連線（CERT_HAS_EXPIRED）', 0).code, 'TLS');
    assert.strictEqual(WT.classifyError('無法連線（ENOTFOUND）', 0).code, 'DNS');
    assert.strictEqual(WT.classifyError('逾時', 0).code, 'TIMEOUT');
    assert.strictEqual(WT.classifyError('狀態碼 502', 502).code, '5XX');
    assert.strictEqual(WT.classifyError('狀態碼 429', 429).code, '4XX');
    assert.strictEqual(WT.classifyError('回應缺少指定文字', 200).code, 'CONTENT');
    assert.strictEqual(WT.classifyError('回應太慢（1850 ms）', 200).code, 'SLOW');
    assert.strictEqual(WT.classifyError('無法連線（ECONNREFUSED）', 0).code, 'NET');
    assert.strictEqual(WT.classifyError('', 200), null);
  });

  await test('#47 sslBadge：依剩餘天數區分紅（≤7天）／黃（≤30天）／綠（>30天）', () => {
    assert.strictEqual(WT.sslBadge({ daysLeft: -2 }).level, 'red');
    assert.strictEqual(WT.sslBadge({ daysLeft: 5 }).level, 'red');
    assert.strictEqual(WT.sslBadge({ daysLeft: 20 }).level, 'yellow');
    assert.strictEqual(WT.sslBadge({ daysLeft: 90 }).level, 'green');
    assert.strictEqual(WT.sslBadge(null), null);
    const now = Date.now();
    assert.equal(WT.sslBadge({ expiresAt: now + 12 * 3600e3, daysLeft: 0 }, now).label, 'SSL 剩 12 小時');
    assert.equal(WT.sslBadge({ expiresAt: now + 1 }, now).label, 'SSL 剩不到 1 小時');
    assert.equal(WT.sslBadge({ expiresAt: now, daysLeft: 1 }, now).label, 'SSL 已過期');
  });

  await test('#49 detectLatencyAnomaly：正常 200 OK 但延遲達基線 ≥2.5 倍且 ≥250ms 標記效能劣化', () => {
    const okFast = { enabled: true, baselineMs: 120, recent: Array.from({ length: 6 }, () => ({ ok: true, ms: 160 })) };
    assert.strictEqual(WT.detectLatencyAnomaly(okFast), null);
    const degraded = { enabled: true, baselineMs: 110, recent: Array.from({ length: 6 }, () => ({ ok: true, ms: 340 })) };
    const res = WT.detectLatencyAnomaly(degraded);
    assert(res && res.degraded && res.ratio >= 2.5);
  });

  await test('#42 summarizePoints & synthesizeWindowPoints：正確計算 P50/P95/P99 與多時間窗點列', () => {
    const pts = [100, 150, 200, 250, 300, 350, 400, 450, 500, 900].map((v, i) => ({ t: i * 1000, ok: true, ms: v }));
    pts.push({ t: 11000, ok: false, ms: 10000, err: '逾時' });
    const s = WT.summarizePoints(pts);
    assert.strictEqual(s.total, 11);
    assert.strictEqual(s.fails, 1);
    assert.strictEqual(s.p50, 300);
    assert.strictEqual(s.p95, 900);
    assert.strictEqual(s.breakdown[0].code, 'TIMEOUT');
    const syn = WT.synthesizeWindowPoints({ id: 'a1', recent: pts }, '24h', 100000000);
    assert.strictEqual(syn.length, 36);
  });

  await test('#51 & #53 quotaInsights：輸出消耗速率、歸零預估與即將重置高餘額防浪費標記', () => {
    const now = Date.now();
    const resetAt = now + 90 * 60000;
    const q = { p: { id: 'claude', name: 'Claude' }, left: 78, win: { label: '5h', used: 22, resetAt: new Date(resetAt).toISOString() } };
    const preds = [{ id: 'claude', label: '5h', used: 22, resetAt, sampleTo: now, state: 'ok', ratePerHour: 15.4, etaAt: now + 300 * 60000 }];
    const qi = WT.quotaInsights(q, preds, now);
    assert.strictEqual(qi.ratePerHour, 15.4);
    assert.strictEqual(qi.burnText, '-15.4%/h');
    assert.strictEqual(qi.expiringHigh, true);
    assert.equal(qi.etaText, '');
    const short = { ...preds[0], state: 'short', etaAt: now + 60 * 60000 };
    assert.equal(WT.quotaInsights(q, [short], now).etaMin, 60);
    for (const invalid of [{ id: 'b' }, { label: 'week' }, { resetAt: resetAt + 1 }, { used: 23 },
      { sampleTo: now - 16 * 60000 }, { sampleTo: now + 1 }, { sampleTo: null }]) {
      const stale = WT.quotaInsights(q, [{ ...short, ...invalid }], now);
      assert.equal(stale.etaMin, null);
      assert.equal(stale.ratePerHour, null);
    }
    for (const etaAt of [now, resetAt, resetAt + 1, undefined]) {
      assert.equal(WT.quotaInsights(q, [{ ...short, etaAt }], now).etaText, '');
    }
  });

  await test('#55 buildWarRoomReport：正確產出 Markdown 與 UTF-8 BOM CSV 報表', () => {
    const snap = {
      active: 2, counts: { green: 1, yellow: 0, recovering: 0, red: 1 },
      systems: [{ name: 'OneCMS', level: 'red', rows: [{ m: { name: '內容發布', ssl: { daysLeft: 6 } } }], issues: [{ m: { name: '內容發布' } }], fails: 3, uptime: 95, p95: 774 }],
      accounts: [{ p: { name: 'Grok' }, win: { label: '2h' }, left: 6, level: 'red' }],
      minimum: { p: { name: 'Grok' }, left: 6 },
      sessions: [{ project: 'brainhub-rag', state: 'waiting', source: 'claude', tool: 'Edit' }],
      waiting: [{}], busy: 0
    };
    const md = WT.buildWarRoomReport(snap, { format: 'md' });
    assert(md.includes('AI監控中心 — 戰情室營運報告') && md.includes('OneCMS') && md.includes('SSL 剩 6 天'));
    const csv = WT.buildWarRoomReport(snap, { format: 'csv' });
    assert(csv.startsWith('\uFEFF') && csv.includes('"API系統","OneCMS"') && csv.includes('"訂閱額度","Grok"'));
  });

  await test('報告標出當地時區與待確認數，名稱含直線及換行時仍維持表格欄位', () => {
    const now = new Date('2026-12-30T01:00:00Z');
    const md = WT.buildWarRoomReport({
      active: 2, counts: { recovering: 1, unknown: 1 },
      systems: [{ name: 'A|B', level: 'unknown', rows: [{ m: {} }], issues: [{ m: { name: 'A\r\nB|C' } }] }],
      accounts: [{ p: { name: '訂閱|帳號' }, win: { label: '5|h' } }]
    }, { now });
    assert(md.includes('正常 0／注意 1／異常 0／待確認 1'));
    assert(md.includes('A\\|B') && md.includes('A B\\|C') && md.includes('訂閱\\|帳號') && md.includes('5\\|h'));
    const ts = WT.formatReportTime(now);
    assert(md.includes(ts) && /[+-]\d\d:\d\d$/.test(ts));
    assert.equal(Date.parse(ts.replace(' ', 'T').replace(' ', '')), now.getTime());
    assert(WT.buildWarRoomReport({ active: 1, counts: {} }).includes('待確認 1'));
  });

  await test('#42/#48/#50 monitors.js：整組重測、維護靜音壓抑通知、批次調速、多時間窗查詢與系統監控包', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'warroom-mon-'));
    const alerts = [];
    const handlers = {};
    const mon = createMonitors({
      app: { getPath: () => tmp, on: () => {} },
      net: { fetch: async () => ({ status: 500, body: { cancel: async () => {} } }) },
      encrypt: async s => s,
      decrypt: async s => s,
      notify: (t, b) => alerts.push({ t, b }),
      onChange: () => {}
    });
    mon.registerIpc({ handle: (ch, fn) => { handlers[ch] = fn; } });
    const m1 = await handlers['monitors:save'](null, { name: 'A1', system: 'Core', url: 'http://127.0.0.1:9/a1', enabled: true, intervalSec: 60, failStreak: 1 });
    const m2 = await handlers['monitors:save'](null, { name: 'A2', system: 'Core', url: 'http://127.0.0.1:9/a2', enabled: true, intervalSec: 60, failStreak: 1 });
    // 維護靜音 30 分鐘後整組重測不應發出告警
    const muteRes = mon.setMaintenance('Core', 30);
    assert(muteRes.mutedUntil > Date.now());
    const chk = await mon.checkSystem('Core');
    assert.strictEqual(chk.checked, 2);
    assert.strictEqual(alerts.length, 0, '維護靜音期間不應發送異常通知');
    // 多時間窗歷史查詢
    const hist = mon.historyOf(m1.id, '24h');
    assert(hist && hist.points.length >= 1 && hist.stats.breakdown[0].code === '5XX');
    // 批次調速與系統監控包
    const ivRes = await mon.setSystemInterval('Core', 15);
    assert.strictEqual(ivRes.updated, 2);
    assert.strictEqual(ivRes.intervalSec, 15);
    const pack = mon.exportSystemPack('Core');
    assert.strictEqual(pack.length, 2);
    assert(pack.every(x => x.enabled === false && x.body === '' && x.headersSet === false));
    // 解除靜音與清理排程
    mon.setMaintenance('Core', 0);
    await handlers['monitors:remove'](null, m1.id);
    await handlers['monitors:remove'](null, m2.id);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await test('#58/#59/#41–#60 前後端接線與獨立戰情窗／小工具聯動契約', () => {
    const mainJs = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    const preloadJs = fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8');
    const widgetJs = fs.readFileSync(path.join(__dirname, 'widget', 'widget.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(__dirname, 'web', 'index.html'), 'utf8');
    const boardJs = fs.readFileSync(path.join(__dirname, 'web', 'board.js'), 'utf8');
    for (const route of ['/api/monitor-history', '/api/monitor-check-system', '/api/monitor-maintenance', '/api/monitor-system-interval', '/api/monitor-pack', '/api/warroom-report']) {
      assert(mainJs.includes(route), `main.js 缺少路由 ${route}`);
    }
    assert(mainJs.includes('function openWallWindow(') && mainJs.includes('wall-window.json'));
    assert(preloadJs.includes('openWallWindow'));
    assert(widgetJs.includes("'account:' + sec.dataset.prov") && widgetJs.includes("'system:' + focusEl.dataset.sys"));
    assert(indexHtml.includes('warroom-tools.js') && indexHtml.includes('warroom-ux.js') && indexHtml.includes('wallTicker') && indexHtml.includes('data-gtab="burn"'));
    assert(boardJs.includes('applyFocusString') && boardJs.includes('bindCrosshair') && boardJs.includes('bindShortcuts') && boardJs.includes('syncPartialOffline'));
  });

  console.log(`\n#41–#60 戰情室進階測試：${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})();
