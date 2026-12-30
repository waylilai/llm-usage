// v1.43：花費估算、花費預算告警、回放日誌、工具顏色、等你批准通知、開專案資料夾、AI 工作報告、Gemini 來源
process.env.TZ = 'Asia/Taipei';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createAgents = require('./agents'), createTokenUsage = require('./token-usage'), createInsights = require('./insights');
const createAgentLog = require('./agent-log'), cost = require('./cost'), report = require('./report');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v143-'));
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const NOW = Date.parse('2026-12-10T12:00:00+08:00');
const claudeLine = (id, model, i, o, ts = '2026-12-10T10:00:00+08:00') => JSON.stringify({ timestamp: ts, cwd: '/work/proj-a', message: { id, model, usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });

(async () => {
  // ---------------- 花費估算 ----------------
  await check('花費估算：依模型比對單價；不認得的不計價；可用設定覆寫', () => {
    assert.deepEqual(cost.priceFor('claude-sonnet-4-5'), [3, 15, 0.3, 3.75]);
    assert.deepEqual(cost.priceFor('claude-opus-4-5-20251101'), [5, 25, 0.5, 6.25]);
    assert.deepEqual(cost.priceFor('claude-opus-4-1'), [15, 75, 1.5, 18.75]);
    assert.equal(cost.priceFor('some-new-model'), null);
    assert.equal(cost.costOf('claude-sonnet-4-5', [1e6, 1e5, 0, 0, 1]), 4.5);
    assert.equal(cost.costOf('some-new-model', [1e6, 0, 0, 0, 1]), null);
    assert.equal(cost.costOf('some-new-model', [1e6, 0, 0, 0, 1], { 'new-model': [2, 4] }), 2);
    assert.equal(cost.fmtUsd(0.1234), '$0.123'); assert.equal(cost.fmtUsd(12.345), '$12.35'); assert.equal(cost.fmtUsd(null), '—');
  });

  // ---------------- token 用量：花費、Gemini ----------------
  const logs = path.join(root, 'claude'); fs.mkdirSync(path.join(logs, 'p'), { recursive: true });
  fs.writeFileSync(path.join(logs, 'p', 's1.jsonl'), [claudeLine('m1', 'claude-sonnet-4-5', 1e6, 1e5), claudeLine('m2', 'mystery-model-9', 5000, 500)].join('\n') + '\n');
  const gem = path.join(root, 'gemini'); fs.mkdirSync(path.join(gem, 'abcdef123456', 'chats'), { recursive: true });
  fs.writeFileSync(path.join(gem, 'abcdef123456', 'chats', 'session-1.json'), JSON.stringify({ sessionId: 's', projectHash: 'abcdef123456', messages: [
    { type: 'user', content: 'hi' },
    { type: 'gemini', timestamp: '2026-12-10T10:00:00+08:00', model: 'gemini-2.5-pro', tokens: { input: 1000, output: 200, cached: 400, thoughts: 50, tool: 0, total: 1650 } }] }));
  const tu = createTokenUsage({ roots: { claude: logs, gemini: gem }, now: () => NOW });
  await tu.scan();
  await check('token 用量：摘要含估算花費（今天、本月、每天、模型、專案），沒單價的模型另外列出', () => {
    const s = tu.summary();
    assert.equal(s.costs.estimate, true);
    assert(Math.abs(s.costs.todayTotal - (4.5 + cost.costOf('gemini-2.5-pro', [600, 250, 400, 0, 1]))) < 1e-9);
    assert.equal(s.costs.month, s.costs.todayTotal);
    assert(Math.abs(s.days.at(-1).usd - s.costs.todayTotal) < 1e-9);
    assert(s.models.some(([m, b, u]) => m === 'claude-sonnet-4-5' && u === 4.5));
    assert.deepEqual(s.unpriced, ['mystery-model-9']);
    assert(s.projects.some(p => p.project === 'proj-a' && p.usd === 4.5));
  });
  await check('token 用量：每個工作階段的估算花費（給 AI 員工卡片）', () => {
    const c = tu.sessionCosts();
    assert.equal(c['claude:s1'], 4.5);
  });
  await check('Gemini（實驗性）：讀 chats/*.json 裡每則回覆的 tokens；快取另算、思考算輸出；不存對話內容', () => {
    const g = tu.summary().totals.all.gemini;
    assert.deepEqual(g, [600, 250, 400, 0, 1]);
    assert(!fs.existsSync(path.join(root, 'cache')) && !JSON.stringify(tu._files()).includes('"hi"'));
    assert(tu.summary().projects.some(p => p.project === 'gemini-abcdef12'));
  });
  await check('AGY（Antigravity）：掃描 brain/*/.system_generated/logs/transcript.jsonl，排除 transcript_full 與工具輸出雜訊，推斷專案並計價', async () => {
    const dr = createTokenUsage.defaultRoots({ GEMINI_CLI_HOME: '/home/u/.gemini' });
    assert(Array.isArray(dr.agy) && dr.agy.length >= 2);
    assert.deepEqual(cost.priceFor('gemini-4-neon-high'), [1.25, 10, 0.31, 0]);
    assert.deepEqual(cost.priceFor('gemini-4-carbon-high'), [1.25, 10, 0.31, 0]);
    assert.deepEqual(cost.priceFor('gemini-4-helium-medium'), [0.3, 2.5, 0.075, 0]);
    assert.deepEqual(cost.priceFor('gemini-4-hydrogen-low'), [0.1, 0.4, 0.025, 0]);

    const agyCli = path.join(root, 'agy-cli', 'brain'), agyIde = path.join(root, 'agy-ide', 'brain');
    const cid = 'conv-agy-001';
    const logDir = path.join(agyCli, cid, '.system_generated', 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    const lines = [
      JSON.stringify({ step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: '2026-12-10T02:00:00Z', content: 'PRIVATE SECRET PROMPT' }),
      JSON.stringify({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-10T02:00:05Z', model: 'gemini-4-neon-high', input_tokens: 10000, cache_read_tokens: 0, output_tokens: 400, tool_calls: [{ name: 'read_file', args: { Path: '"C:\\\\Users\\\\Wen\\\\Downloads\\\\llm-usage-widget\\\\web\\\\tokens.js"' } }] }),
      // 同一個 step_index 重複行不得重複計入
      JSON.stringify({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-10T02:00:05Z', model: 'gemini-4-neon-high', input_tokens: 10000, cache_read_tokens: 0, output_tokens: 400 }),
      // GENERIC 工具輸出即使文字內含 "input_tokens" 也絕不可誤算
      JSON.stringify({ step_index: 2, source: 'MODEL', type: 'GENERIC', status: 'DONE', created_at: '2026-12-10T02:00:06Z', content: '{"type":"PLANNER_RESPONSE","input_tokens":999999,"output_tokens":999999}' }),
      // 快取命中時 input_tokens 已是不含快取的新增輸入，不得再減去 cache_read_tokens
      JSON.stringify({ step_index: 3, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-10T02:00:12Z', model: 'gemini-4-carbon-high', input_tokens: 3000, cache_read_tokens: 10000, output_tokens: 600, content: 'FINAL REPLY' })
    ].join('\n') + '\n';
    fs.writeFileSync(path.join(logDir, 'transcript.jsonl'), lines);
    // 同目錄的 transcript_full.jsonl 必須被排除，不可重複計算
    fs.writeFileSync(path.join(logDir, 'transcript_full.jsonl'), lines);

    const tuAgy = createTokenUsage({ roots: { agy: [agyCli, agyIde] }, now: () => NOW });
    await tuAgy.scan();
    const s = tuAgy.summary();
    assert.deepEqual(s.totals.today.agy, [13000, 1000, 10000, 0, 2]);
    assert.deepEqual(tuAgy.sessionTokens()['agy:' + cid], [13000, 1000, 10000, 0, 2]);
    assert(tuAgy.sessionCosts()['agy:' + cid] > 0);
    assert(s.projects.some(p => p.source === 'agy' && p.project === 'llm-usage-widget'));
    assert(!JSON.stringify(tuAgy._files()).includes('PRIVATE SECRET PROMPT'));

    // hooks 即時送來 cwd 時可覆寫對齊專案名
    tuAgy.noteProject('agy', cid, 'D:\\work\\custom-workspace');
    assert(tuAgy.summary().projects.some(p => p.source === 'agy' && p.project === 'custom-workspace'));
    const md = report.buildReport({ summary: tuAgy.summary(), now: NOW });
    assert(md.includes('| AGY |') && md.includes('custom-workspace（AGY）'));
    assert(read('web/tokens.js').includes("agy: ['AGY'"));
  });
  // ---------------- AI 員工：事件日誌、工具顏色資料、等你批准、開專案資料夾 ----------------
  await check('AI 員工：每個事件都交給日誌（只含類型、工具、類別、專案資料夾名稱）；等你批准只通知一次', () => {
    const events = [], waits = []; let t = 1000;
    const ag = createAgents({ now: () => t, onEvent: e => events.push(e), onWaiting: w => waits.push(w) });
    ag.apply({ source: 'claude', session: 's1', cwd: 'C:\\Users\\me\\secret\\proj-z', event: 'start' });
    ag.apply({ source: 'claude', session: 's1', event: 'tool', tool: 'Bash', job: 'test' });
    ag.apply({ source: 'claude', session: 's1', event: 'waiting' });
    ag.apply({ source: 'claude', session: 's1', event: 'waiting' });
    ag.apply({ source: 'claude', session: 's1', event: 'tool_done' });
    ag.apply({ source: 'claude', session: 's1', event: 'waiting' });
    ag.apply({ source: 'claude', session: 's1', event: 'end' });
    assert.deepEqual(events.map(e => e.e), ['start', 'tool', 'waiting', 'waiting', 'tool_done', 'waiting', 'end']);
    assert.deepEqual([events[1].tool, events[1].k, events[1].j, events[1].p], ['Bash', 'bash', 'test', 'proj-z']);
    assert.equal(waits.length, 2);                               // 兩段「進入等待」，重複的 waiting 不算
    assert.deepEqual(waits[0], { id: 'claude:s1', source: 'claude', project: 'proj-z', wait: 'approve' });   // v1.45：帶上等待種類（批准／回答）
    assert(!JSON.stringify(events).includes('secret'));
  });
  await check('開專案資料夾：完整路徑只存在記憶體，清單只告訴畫面「能開」；結束後就忘掉', () => {
    const ag = createAgents();
    ag.apply({ source: 'claude', session: 'o', cwd: root, event: 'start' });
    const s = ag.list()[0];
    assert.equal(s.canOpen, true); assert(!JSON.stringify(s).includes(root));
    assert.equal(ag.cwdOf('claude:o'), root);
    ag.apply({ source: 'claude', session: 'o', event: 'end' });
    assert.equal(ag.cwdOf('claude:o'), '');
    ag.apply({ source: 'claude', session: 'n', event: 'start' });
    assert.equal(ag.list()[0].canOpen, undefined);              // 沒送過 cwd 的（例如從紀錄檔看出來的）沒有按鈕
  });
  await check('AI 員工清單帶每個工作階段的估算花費', () => {
    const ag = createAgents();
    ag.apply({ source: 'claude', session: 's1', event: 'start' });
    assert.equal(ag.list({ costs: { 'claude:s1': 1.23456 } })[0].costUsd, 1.235);
  });
  await check('回放日誌：寫入、依時間範圍讀取、超過上限換檔、壞行略過', async () => {
    const file = path.join(root, 'log', 'agent-events.jsonl'); let t = 10e6;
    const log = createAgentLog({ file, now: () => t, maxBytes: 300, keepMs: 1e9, flushMs: 5 });
    log.append({ id: 'a', e: 'start' }); t += 1000; log.append({ id: 'a', e: 'tool', tool: 'Edit', k: 'edit' }); log.flush();
    fs.appendFileSync(file, '{壞掉的行\n');
    t += 1000; log.append({ id: 'a', e: 'idle' });
    const all = log.read({ sinceMs: 0 });
    assert.deepEqual(all.map(e => e.e), ['start', 'tool', 'idle']);
    assert.equal(log.read({ sinceMs: 10e6 + 1500 }).length, 1);
    for (let i = 0; i < 20; i++) { t += 10; log.append({ id: 'a', e: 'tool', tool: 'Bash', k: 'bash' }); log.flush(); }
    assert(fs.existsSync(file + '.old'));                         // 超過 300 位元組就換檔
    const kept = log.read({ sinceMs: 0 });                        // 只保留目前檔＋一份 .old，不會無限成長；最新的一定在
    assert(kept.length >= 5 && kept.length < 23 && kept.at(-1).tool === 'Bash');
    assert(fs.statSync(file).size <= 300 + 200 && fs.statSync(file + '.old').size <= 300 + 200);
    assert.equal(log.read({ sinceMs: 0, limit: 5 }).length, 5);
  });

  // ---------------- 預算告警、等你批准通知、每日摘要 ----------------
  const insDir = path.join(root, 'ins'); fs.mkdirSync(insDir);
  const shown = []; let clock = NOW;
  const mkIns = extra => createInsights({ dir: () => insDir, encrypt: v => v, decrypt: v => v, fetchImpl: async () => ({ status: 200 }), desktopNotify: (t, b) => shown.push([t, b]), now: () => clock, ...extra });
  let ins = mkIns({ dailyExtra: () => ['AI 用量（今天）：測試'] });
  await ins.load();
  await check('花費預算：80% 與 100% 各提醒一次，重開程式也不重複；隔天重新計算', async () => {
    await ins.saveSettings({ costBudget: { on: true, dailyUsd: 10, monthlyUsd: 0 } });
    assert.deepEqual(ins.checkCost({ todayTotal: 5, month: 5 }), []);
    assert.deepEqual(ins.checkCost({ todayTotal: 8.5, month: 8.5 }), ['d80']);
    assert.deepEqual(ins.checkCost({ todayTotal: 9, month: 9 }), []);
    assert.deepEqual(ins.checkCost({ todayTotal: 12, month: 12 }), ['d100']);
    assert.deepEqual(ins.checkCost({ todayTotal: 13, month: 13 }), []);
    assert(shown.some(([t]) => t.includes('接近預算')) && shown.some(([t]) => t.includes('超過預算')));
    ins = mkIns(); await ins.load();
    assert.deepEqual(ins.checkCost({ todayTotal: 13, month: 13 }), []);          // 重開後狀態還在
    clock += 24 * 3600e3;
    assert.deepEqual(ins.checkCost({ todayTotal: 11, month: 30 }), ['d100']);    // 新的一天
    await ins.saveSettings({ costBudget: { on: false, dailyUsd: 10 } });
    assert.deepEqual(ins.checkCost({ todayTotal: 99, month: 99 }), []);          // 關掉就不提醒
  });
  await check('預算與單價設定：數字會被清乾淨，單價覆寫只收合法格式', async () => {
    const s = await ins.saveSettings({ costBudget: { on: true, dailyUsd: '-3', monthlyUsd: 'abc' }, prices: { good: [1, 2], bad: ['x'], '': [1, 2], neg: [-1, 2] }, agentAlerts: false });
    assert.deepEqual(s.costBudget, { on: true, dailyUsd: 0, monthlyUsd: 0 });
    assert.deepEqual(s.prices, { good: [1, 2] });
    assert.equal(s.agentAlerts, false);
  });
  await check('AI 員工等你批准：走通知出口、同一個工作階段 60 秒內只提醒一次、可關閉', async () => {
    await ins.saveSettings({ agentAlerts: true });
    const n = shown.length;
    assert.equal(ins.agentWaiting({ id: 'claude:s1', source: 'claude', project: 'proj-z' }), true);
    assert.equal(ins.agentWaiting({ id: 'claude:s1', source: 'claude', project: 'proj-z' }), false);
    clock += 61e3;
    assert.equal(ins.agentWaiting({ id: 'claude:s1', source: 'claude', project: 'proj-z' }), true);
    assert.equal(shown.length, n + 2);
    assert(ins.listEvents(5).some(e => e.kind === 'agent-waiting' && e.body.includes('proj-z')));
    await ins.saveSettings({ agentAlerts: false });
    assert.equal(ins.agentWaiting({ id: 'claude:other', source: 'claude', project: 'x' }), false);
  });

  // ---------------- 報告 ----------------
  await check('日表查一天仍保留七日統計、花費、專案和模型，排除第八天', () => {
    let t = NOW - 7 * 86400e3;
    const usage = createTokenUsage({ roots: {}, now: () => t });
    const push = input => usage.push({ source: 'claude', project: 'demo', model: 'claude-sonnet-4-5', input });
    push(999);
    t = NOW - 86400e3; push(100);
    t = NOW; push(200);
    const one = usage.summary(1), week = usage.summary(7);
    assert.equal(one.days.length, 1);
    assert.equal(one.totals.week.claude[0], 300);
    assert.deepEqual(one.costs.week, week.costs.week);
    assert.deepEqual(one.models, week.models);
    assert.deepEqual(one.projects, week.projects);
    assert(report.buildReport({ summary: one, days: 1, now: NOW }).includes('| Claude | 200 | 300 |'));
  });
  await check('報告讀取保留的所有事件，回放維持上限，讀到中斷的行也不重複計數', () => {
    const file = path.join(root, 'high-activity.jsonl');
    const log = createAgentLog({ file, now: () => NOW });
    log.append({ id: 'early', e: 'tool', k: 'edit' });
    for (let i = 0; i < 5000; i++) log.append({ id: 'later', e: 'tool', k: 'bash' });
    log.flush();
    fs.appendFileSync(file, '{"t":');
    assert.equal(log.read().length, 5000);
    const build = () => report.buildReport({ events: log.read({ limit: Infinity }), now: NOW });
    const md = build();
    assert(md.includes('5001 筆') && md.includes('工作階段：2') && md.includes('edit 1') && md.includes('bash 5000'));
    assert.equal(build(), md);
    assert.match(read('main.js'), /const aiReport[^;]*agentLog\.read\(\{[^}]*limit:\s*Infinity/);
  });
  await check('AI 工作報告：用量、估算花費、專案、模型、AI 員工活動；每日摘要附一行', () => {
    const events = [{ t: 1000, id: 'a', e: 'prompt' }, { t: 2000, id: 'a', e: 'tool', k: 'edit' }, { t: 62000, id: 'a', e: 'tool', k: 'bash' }, { t: 63000, id: 'a', e: 'idle' }];
    const md = report.buildReport({ summary: tu.summary(), events, days: 7, now: NOW });
    for (const need of ['# AI 工作報告', '用量總覽', '| Claude |', '最近', 'proj-a', 'claude-sonnet-4-5', 'AI 員工活動', '工作階段：1', 'edit 1', 'bash 1', 'mystery-model-9', '估算']) assert(md.includes(need), need);
    assert(report.dailyLines({ summary: tu.summary() })[0].startsWith('AI 用量（今天）：'));
    assert.deepEqual(report.dailyLines({ summary: { totals: { today: {} } } }), []);
    assert.equal(report.activityStats(events).tools.edit, 1);
  });

  // ---------------- 主程式與介面接線 ----------------
  await check('主程式：回放、開專案、報告端點；開專案只收本機網頁 POST 並驗證是資料夾；系統匣有報告與回放；新模組都有打包', () => {
    const main = read('main.js'), pkg = JSON.parse(read('package.json'));
    assert(main.includes("'/api/agent-log'") && main.includes("'/api/report'"));
    const open = main.slice(main.indexOf("'/api/agent-open'"), main.indexOf("'/api/report'"));
    assert(open.includes("req.method === 'POST'") && open.includes("x-widget-action'] !== 'open-agent'") && open.includes('isDirectory()') && open.includes('WEB_PORT'));
    assert(main.includes('複製 AI 工作報告') && main.includes('匯出 AI 工作報告') && main.includes('replay.html'));
    assert(main.includes('insights.checkCost') && main.includes('onWaiting'));
    for (const f of ['cost.js', 'agent-log.js', 'report.js']) assert(pkg.build.files.includes(f), f);
    assert(pkg.scripts.test.includes('test-v143.js'));
  });
  await check('介面：工具顏色、專案顏色、開專案按鈕、花費、回放頁、預算設定', () => {
    const crew = read('web/island/crew.js'), island = read('web/island/island.js'), tokens = read('web/tokens.js'), settingsHtml = read('widget/settings.html'), settingsJs = read('widget/settings.js');
    assert(crew.includes('TOOL_COLOR') && crew.includes('ringMat.color.set') && crew.includes('--proj') && crew.includes('data-open-agent') && crew.includes('估算花費'));
    assert(island.includes("'x-widget-action': 'open-agent'") && island.includes('data-proj-color'));
    assert(tokens.includes('估算花費') && tokens.includes('replay.html') && tokens.includes('/api/report'));
    assert(fs.existsSync(path.join(__dirname, 'web/replay.html')) && read('web/replay.js').includes('/api/agent-log'));
    assert(settingsHtml.includes('fCostDay') && settingsHtml.includes('fAgentWait') && settingsJs.includes('costBudget') && settingsJs.includes('agentAlerts'));
  });

  console.log(`v1.43 花費、回放、報告與新功能：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; });
