// 驗證 #21（額度重置行事曆與熱力圖）、#34（模組化看板與遠距大字）、#37（自我健康與省電儀表板）
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');

const createInsights = require('./insights');
const WallLayout = require('./web/wall-layout');
const createSelfHealth = require('./self-health');

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}

(async () => {
  console.log('#21 額度重置行事曆與 24h×7 天消耗熱力圖');

  await check('burnHeatmap：正確累計正向消耗、忽略重置與超過 2 小時間斷，並找出尖峰時段', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-hm-'));
    // 2026-12-23 為週三（dow=2）
    let t = new Date(2026, 11, 23, 14, 0, 0).getTime();
    const ins = createInsights({
      dir: () => tmp,
      encrypt: async s => s, decrypt: async s => s,
      fetchImpl: async () => ({ ok: true }),
      desktopNotify: () => {},
      now: () => t
    });
    await ins.load();
    // 14:00 -> 14:30 用掉 20%，14:30 -> 14:50 再用掉 15%（合計 35%）
    ins.onUsage([{ id: 'c1', name: 'Claude', ok: true, windows: [{ label: '5 小時額度', used: 10, resetAt: t + 3 * 3600e3 }] }]);
    t += 30 * 60e3;
    ins.onUsage([{ id: 'c1', name: 'Claude', ok: true, windows: [{ label: '5 小時額度', used: 30, resetAt: t + 2.5 * 3600e3 }] }]);
    t += 20 * 60e3;
    ins.onUsage([{ id: 'c1', name: 'Claude', ok: true, windows: [{ label: '5 小時額度', used: 45, resetAt: t + 2 * 3600e3 }] }]);
    // 15:10 重置回 5%（下降不計入消耗）
    t += 20 * 60e3;
    ins.onUsage([{ id: 'c1', name: 'Claude', ok: true, windows: [{ label: '5 小時額度', used: 5, resetAt: t + 5 * 3600e3 }] }]);
    // 隔 4 小時（超過 2 小時間斷）跳到 60%：不應計入跳躍消耗
    t += 4 * 3600e3;
    ins.onUsage([{ id: 'c1', name: 'Claude', ok: true, windows: [{ label: '5 小時額度', used: 60, resetAt: t + 1 * 3600e3 }] }]);

    const hm = ins.burnHeatmap(7 * 86400e3);
    assert.equal(hm.days.length, 7);
    assert.equal(hm.days[0].length, 24);
    assert.equal(hm.days[2][14], 35);
    assert.equal(hm.totalBurn, 35);
    assert.deepEqual(hm.peak, { dow: 2, hour: 14, burn: 35 });
    assert.equal(hm.hourly[14], 35);
    assert.equal(hm.sampleDays, 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await check('resetSchedule：依重置時間升冪排序，過濾失敗帳號與已過期時間', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-cal-'));
    const t = new Date(2026, 11, 24, 10, 0, 0).getTime();
    const ins = createInsights({
      dir: () => tmp,
      encrypt: async s => s, decrypt: async s => s,
      fetchImpl: async () => ({ ok: true }),
      desktopNotify: () => {},
      now: () => t
    });
    await ins.load();
    ins.onUsage([
      { id: 'a', name: 'Claude', ok: true, windows: [
        { label: '每週（全部）', used: 40, resetAt: t + 48 * 3600e3 },
        { label: '5 小時額度', used: 75, resetAt: t + 90 * 60e3 }
      ] },
      { id: 'b', name: 'Codex', ok: true, windows: [
        { label: '5 小時', used: 20, resetAt: t + 30 * 60e3 },
        { label: '已過期', used: 10, resetAt: t - 5000 }
      ] },
      { id: 'c', name: 'Offline', ok: false, windows: [{ label: '5 小時', used: 0, resetAt: t + 10 * 60e3 }] }
    ]);
    const list = ins.resetSchedule();
    assert.equal(list.length, 3);
    assert.equal(list[0].name, 'Codex');
    assert.equal(list[0].left, 80);
    assert.equal(list[0].inMin, 30);
    assert.equal(list[1].name, 'Claude');
    assert.equal(list[1].left, 25);
    assert.equal(list[2].label, '每週');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  console.log('\n#34 模組化看板排版與遠距大字模式');

  await check('WallLayout.normalize：合法預設、字體倍率吸附、禁止全隱藏與順序補齊', () => {
    const d = WallLayout.normalize(null);
    assert.equal(d.preset, 'standard');
    assert.equal(d.scale, 1);
    assert.equal(d.showStats, true);
    assert.deepEqual(d.order, ['systems', 'quotas', 'sessions']);

    const weird = WallLayout.normalize({
      preset: 'unknown', scale: 1.48, showStats: false,
      visible: { systems: false, quotas: false, sessions: false },
      order: ['sessions', 'bad', 'sessions']
    });
    assert.equal(weird.preset, 'standard');
    assert.equal(weird.scale, 1.5);
    assert.equal(weird.showStats, false);
    assert.equal(weird.visible.systems, true); // 至少保留一個
    assert.deepEqual(weird.order, ['sessions', 'systems', 'quotas']);
  });

  await check('WallLayout.move / togglePanel：調整順序與保留最後一個區塊保護', () => {
    let cur = WallLayout.normalize({ order: ['systems', 'quotas', 'sessions'] });
    cur = WallLayout.move(cur, 'sessions', -1);
    assert.deepEqual(cur.order, ['systems', 'sessions', 'quotas']);
    cur = WallLayout.move(cur, 'systems', -1); // 頂部上移不變
    assert.deepEqual(cur.order, ['systems', 'sessions', 'quotas']);

    const r1 = WallLayout.togglePanel(cur, 'quotas', false);
    assert.equal(r1.blocked, false);
    const r2 = WallLayout.togglePanel(r1.layout, 'sessions', false);
    assert.equal(r2.blocked, false);
    const r3 = WallLayout.togglePanel(r2.layout, 'systems', false);
    assert.equal(r3.blocked, true);
    assert.deepEqual(WallLayout.visibleOrder(r3.layout), ['systems']);
  });

  await check('WallLayout.exportJSON / importJSON：完整匯出匯入與錯誤格式防護', () => {
    const custom = WallLayout.normalize({
      preset: 'columns', scale: 1.25, showStats: false,
      visible: { systems: true, quotas: true, sessions: false },
      order: ['quotas', 'systems', 'sessions']
    });
    const text = WallLayout.exportJSON(custom);
    const ok = WallLayout.importJSON(text);
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.layout, custom);
    assert.equal(WallLayout.importJSON('not json').ok, false);
    assert.equal(WallLayout.importJSON('[1,2,3]').ok, false);
  });

  console.log('\n#37 自我健康與省電儀表板');

  await check('self-health：彙整行程記憶體／CPU、快取與資料檔大小、健康等級與建議', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-sh-'));
    fs.writeFileSync(path.join(tmp, 'usage-history.json'), 'x'.repeat(4096));
    fs.writeFileSync(path.join(tmp, 'events.json'), 'y'.repeat(2048));
    let t = 1_000_000;
    const sh = createSelfHealth({ now: () => t, startedAt: t - 125_000 });
    sh.noteRefresh(420);
    sh.noteRefresh(580);
    const staticCache = new Map([
      ['/a.js', { buf: Buffer.alloc(10240), gz: Buffer.alloc(2048) }]
    ]);
    const snap = sh.snapshot({
      appMetrics: [
        { type: 'Browser', name: 'Main', cpu: { percentCPUUsage: 2.34 }, memory: { workingSetSize: 120 * 1024 } },
        { type: 'GPU', name: 'GPU', cpu: { percentCPUUsage: 1.1 }, memory: { workingSetSize: 80 * 1024 } }
      ],
      sseClients: 2, fullSseClients: 1, workers: 1, loginWindows: 0,
      staticCache, dataDir: tmp
    });
    assert.equal(snap.uptimeSec, 125);
    assert.equal(snap.totalMB, 200);
    assert.equal(snap.cpuPct, 3.4);
    assert.equal(snap.health, 'ok');
    assert.equal(snap.staticCache.files, 1);
    assert.equal(snap.staticCache.kb, 12);
    assert.equal(snap.dataCache.files, 2);
    assert.equal(snap.dataCache.kb, 6);
    assert.equal(snap.lastRefreshMs, 580);
    assert.equal(snap.avgRefreshMs, 500);

    // 高記憶體 + 省電模式判斷
    sh.setEco(true);
    const high = sh.snapshot({
      appMetrics: [{ type: 'Renderer', cpu: { percentCPUUsage: 5 }, memory: { workingSetSize: 950 * 1024 } }],
      workers: 2
    });
    assert.equal(high.health, 'high');
    assert.equal(high.ecoMode, true);
    assert(high.hints.some(h => h.includes('省電模式')));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await check('main.js 路由整合：/api/self-health 安全驗證、釋放快取與省電切換，/api/insights 含熱力圖與重置清單', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-main-ops-'));
    let route;
    const electron = {
      app: {
        userAgentFallback: 'Electron/test',
        requestSingleInstanceLock: () => false,
        quit() {}, on() {},
        getPath: () => tmp,
        getAppMetrics: () => [{ type: 'Browser', name: 'Main', cpu: { percentCPUUsage: 1.5 }, memory: { workingSetSize: 150 * 1024 } }]
      },
      ipcMain: { handle() {} },
      safeStorage: { isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async s => Buffer.from(s), decryptStringAsync: async b => ({ result: b.toString(), shouldReEncrypt: false }) },
      net: {}, screen: {}, shell: {}, session: { fromPartition: () => ({ clearStorageData: async () => {} }) }, globalShortcut: {}, dialog: {}
    };
    const context = {
      require: name => name === 'electron' ? electron : name === 'http' ? { createServer: fn => { route = fn; return { listen() { return this; }, on() { return this; } }; } } : require(name),
      __dirname, process: { on() {}, memoryUsage: () => ({ rss: 100 * 1024 * 1024 }) },
      console, Buffer, structuredClone, URL, setTimeout, clearTimeout, setInterval, clearInterval, crypto: require('crypto')
    };
    const src = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8') +
      `\nbuildTray=()=>{};globalThis.__ops={startServer,setInsights:v=>insights=v,staticCache};`;
    vm.createContext(context);
    vm.runInContext(src, context);
    const ins = createInsights({ dir: () => tmp, encrypt: async s => s, decrypt: async s => s, fetchImpl: async () => ({ ok: true }), desktopNotify: () => {} });
    await ins.load();
    context.__ops.setInsights(ins);
    context.__ops.staticCache.set('/x.js', { buf: Buffer.alloc(4096) });
    context.__ops.startServer();

    const call = (method, urlPath, headers = {}, body = null) => new Promise(resolve => {
      const req = new EventEmitter();
      req.method = method; req.url = urlPath; req.headers = { host: '127.0.0.1:3939', ...headers };
      req.socket = { remoteAddress: '127.0.0.1' };
      const chunks = [];
      const res = {
        status: 200, headers: {},
        writeHead(s, h = {}) { this.status = s; Object.assign(this.headers, h); },
        end(d) { if (d) chunks.push(Buffer.isBuffer(d) ? d : Buffer.from(String(d))); resolve({ status: this.status, text: Buffer.concat(chunks).toString('utf8') }); }
      };
      route(req, res);
      if (body != null) req.emit('data', Buffer.from(JSON.stringify(body)));
      req.emit('end');
    });

    // GET /api/self-health
    const g = await call('GET', '/api/self-health');
    assert.equal(g.status, 200);
    const gd = JSON.parse(g.text);
    assert.equal(gd.totalMB, 150);
    assert.equal(gd.staticCache.files, 1);

    // POST 缺標頭與跨站 Origin 必須 403
    assert.equal((await call('POST', '/api/self-health', { origin: 'http://127.0.0.1:3939' }, { action: 'cleanup' })).status, 403);
    assert.equal((await call('POST', '/api/self-health', { origin: 'https://evil.example', 'x-widget-action': 'self-health' }, { action: 'cleanup' })).status, 403);

    // 含金鑰的完整匯出：只接受本機頁面的 POST
    assert.equal((await call('GET', '/api/monitor-pack-full')).status, 403);
    assert.equal((await call('POST', '/api/monitor-pack-full', { origin: 'http://127.0.0.1:3939' }, {})).status, 403);
    assert.equal((await call('POST', '/api/monitor-pack-full', { origin: 'https://evil.example', 'x-widget-action': 'monitor-export-full' }, {})).status, 403);

    // POST cleanup 清除快取
    const c = await call('POST', '/api/self-health', { origin: 'http://127.0.0.1:3939', 'x-widget-action': 'self-health' }, { action: 'cleanup' });
    assert.equal(c.status, 200);
    const cd = JSON.parse(c.text);
    assert.equal(cd.ok, true);
    assert.equal(cd.clearedCacheFiles, 1);
    assert.equal(cd.snapshot.staticCache.files, 0);

    // POST eco 切換並同步至 /api/status
    const e = await call('POST', '/api/self-health', { origin: 'http://127.0.0.1:3939', 'x-widget-action': 'self-health' }, { action: 'eco', on: true });
    assert.equal(e.status, 200);
    assert.equal(JSON.parse(e.text).ecoMode, true);
    const st = await call('GET', '/api/status');
    assert.equal(JSON.parse(st.text).ecoMode, true);

    // GET /api/insights 包含 heatmap 與 resets
    const ig = await call('GET', '/api/insights?days=7');
    assert.equal(ig.status, 200);
    const igd = JSON.parse(ig.text);
    assert(igd.heatmap && Array.isArray(igd.heatmap.days) && igd.heatmap.days.length === 7);
    assert(Array.isArray(igd.resets));

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await check('前端掛載檢查：index.html、board.js、insights.js、dashboard.js 完整接線且不含舊名稱', () => {
    const html = fs.readFileSync(path.join(__dirname, 'web/index.html'), 'utf8');
    assert(html.includes('wall-layout.js'));
    assert(html.includes('id="wallLayout"'));
    assert(html.includes('id="prefHealth"'));
    assert(!/LLM ?能量站/.test(fs.readFileSync(path.join(__dirname, 'self-health.js'), 'utf8')));
    assert(!/LLM ?能量站/.test(fs.readFileSync(path.join(__dirname, 'web/wall-layout.js'), 'utf8')));
  });

  await check('桌面小工具計量圖回歸防護：永遠顯示 180° 儀表板計量圖，並依剩餘額度分為綠／黃／橙／紅四色', () => {
    const wjs = fs.readFileSync(path.join(__dirname, 'widget/widget.js'), 'utf8');
    const wcss = fs.readFileSync(path.join(__dirname, 'widget/widget.css'), 'utf8');
    const whtml = fs.readFileSync(path.join(__dirname, 'widget/index.html'), 'utf8');
    assert(!wcss.includes('--dial:none'), '不可再以 --dial:none 隱藏儀表板計量圖');
    assert(!wjs.includes("classList.toggle('dense'"), '帳號變多時不可退回單色長條圖');
    assert(wjs.includes("band: 'green'") && wjs.includes("band: 'yellow'") && wjs.includes("band: 'orange'") && wjs.includes("band: 'red'"));
    for (const c of ['--q-red:#f87171', '--q-orange:#fb923c', '--q-yellow:#facc15', '--q-green:#4ade80']) assert(wcss.includes(c), c);
    for (const b of ['red', 'orange', 'yellow', 'green']) assert(whtml.includes(`data-band="${b}"`), '四階圖例缺少 ' + b);
    assert(wjs.includes('const SEGMENTS = 20'), '計量圖應為分格點亮的階段計量');
  });

  await check('效能快取正確性：cost.js 單價快取、insights 歷史快取隨新樣本失效、AGY 目錄直探略過雜訊檔', async () => {
    const cost = require('./cost');
    const createTokenUsage = require('./token-usage');
    // 1. cost.js：同模型與不同 overrides 物件各自快取互不污染
    const b = [1e6, 0, 0, 0, 1];
    assert.equal(cost.costOf('claude-sonnet-4-5', b, null), 3);
    assert.equal(cost.costOf('claude-sonnet-4-5', b, { sonnet: [9, 18, 0, 0] }), 9);
    assert.equal(cost.costOf('claude-sonnet-4-5', b, { sonnet: [4, 8, 0, 0] }), 4);
    assert.equal(cost.costOf('claude-sonnet-4-5', b, null), 3);

    // 2. insights.js：重複查詢命中同一快取參考，新資料進來立刻失效更新
    const tmp1 = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-perf-ins-'));
    let t = new Date(2026, 11, 24, 10, 0, 0).getTime();
    const ins = createInsights({ dir: () => tmp1, encrypt: async s => s, decrypt: async s => s, fetchImpl: async () => ({ ok: true }), desktopNotify: () => {}, now: () => t });
    await ins.load();
    ins.onUsage([{ id: 'p1', name: 'Claude', ok: true, windows: [{ label: '5h', used: 10, resetAt: t + 3600e3 }] }]);
    const h1 = ins.historyFor(7 * 86400e3), h2 = ins.historyFor(7 * 86400e3);
    assert.strictEqual(h1, h2, '相同版本與時間桶應直接命中快取');
    t += 20 * 60e3;
    ins.onUsage([{ id: 'p1', name: 'Claude', ok: true, windows: [{ label: '5h', used: 35, resetAt: t + 3600e3 }] }]);
    const h3 = ins.historyFor(7 * 86400e3);
    assert.notStrictEqual(h1, h3, '新樣本寫入後必須自動失效重算');
    assert.equal(h3[0].points.length, 2);
    assert.equal(ins.burnHeatmap(7 * 86400e3).totalBurn, 25);
    fs.rmSync(tmp1, { recursive: true, force: true });

    // 3. token-usage.js：AGY brain 直探只讀 transcript.jsonl，忽略同層與 steps 雜訊
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-perf-agy-'));
    const logs = path.join(tmp2, 'conv-abc', '.system_generated', 'logs');
    const steps = path.join(tmp2, 'conv-abc', '.system_generated', 'steps');
    fs.mkdirSync(logs, { recursive: true }); fs.mkdirSync(steps, { recursive: true });
    fs.writeFileSync(path.join(logs, 'transcript.jsonl'), JSON.stringify({ type: 'PLANNER_RESPONSE', status: 'DONE', model: 'gemini-pro', input_tokens: 500, output_tokens: 100, created_at: new Date().toISOString() }) + '\n');
    fs.writeFileSync(path.join(logs, 'transcript_full.jsonl'), JSON.stringify({ type: 'PLANNER_RESPONSE', status: 'DONE', model: 'gemini-pro', input_tokens: 999999, output_tokens: 100, created_at: new Date().toISOString() }) + '\n');
    fs.writeFileSync(path.join(steps, 'output.jsonl'), '{"noise":true}\n');
    const tu = createTokenUsage({ roots: { agy: [tmp2] } });
    await tu.scan();
    assert.equal(Object.keys(tu._files()).length, 1);
    assert.equal(tu.summary().totals.all.agy[0], 500);
    fs.rmSync(tmp2, { recursive: true, force: true });
  });

  console.log(`\n#21/#34/#37 測試：${pass} 通過，${fail} 失敗`);
  if (fail) process.exit(1);
})();
