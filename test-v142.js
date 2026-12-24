// v1.42：AI 員工（通用事件＋Claude Code hooks＋紀錄檔）、代表上場、本機 token 用量
process.env.TZ = 'Asia/Taipei';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process');
const createAgents = require('./agents'), createTokenUsage = require('./token-usage'), hooks = require('./hooks-installer');
const { jobFor, payloadFor } = require('./hooks/claude-hook');
const codexHook = require('./hooks/codex-hook');
const agyHook = require('./hooks/agy-hook');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v142-'));
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

(async () => {
  // ---------------- A：通用事件 ----------------
  await check('通用事件：prompt → tool → waiting → tool_done → idle 的狀態變化', () => {
    let t = 1000; const ag = createAgents({ now: () => t });
    assert.equal(ag.apply({ source: 'claude', session: 's1', cwd: 'C:\\Users\\me\\work\\onecms-admin\\', event: 'start' }), true);
    ag.apply({ source: 'claude', session: 's1', event: 'prompt' });
    assert.equal(ag.list()[0].state, 'thinking');
    ag.apply({ source: 'claude', session: 's1', event: 'tool', tool: 'Edit', job: 'code' });
    let s = ag.list()[0];
    assert.deepEqual([s.state, s.kind, s.job, s.tools, s.project], ['working', 'edit', 'code', 1, 'onecms-admin']);
    ag.apply({ source: 'claude', session: 's1', event: 'waiting' }); assert.equal(ag.list()[0].state, 'waiting');
    ag.apply({ source: 'claude', session: 's1', event: 'tool_done' }); assert.equal(ag.list()[0].state, 'thinking');   // v1.45：工具做完回到「思考中」
    ag.apply({ source: 'claude', session: 's1', event: 'subagent_start' }); assert.equal(ag.list()[0].sub, 1);
    ag.apply({ source: 'claude', session: 's1', event: 'idle' });
    s = ag.list()[0]; assert.deepEqual([s.state, s.sub, s.job], ['idle', 0, '']);
  });
  await check('通用事件：只留專案資料夾名稱，不存完整路徑；格式不對、未知事件、不明 job 一律不收', () => {
    const ag = createAgents();
    ag.apply({ source: 'claude', session: 'p', cwd: '/home/me/secret-client/proj-x', event: 'tool', tool: 'Bash', job: 'rm -rf' });
    const s = ag.list()[0];
    assert.equal(s.project, 'proj-x'); assert.equal(s.job, ''); assert.equal(s.kind, 'bash');
    assert(!JSON.stringify(s).includes('secret-client'));
    for (const bad of [null, [], 'x', {}, { session: 'a' }, { session: 'a', event: 'hack' }, { session: '', event: 'start' }]) assert.equal(ag.apply(bad), false);
    ag.apply({ source: 'Evil<script>', session: 'q', event: 'start' });
    assert.equal(ag.list().find(x => x.id.endsWith(':q')).source, 'other');
  });
  await check('通用事件：end 之後紀錄檔還在更新也不會又回來上班；閒置與逾時會自動下班；數量有上限', () => {
    let t = 0; const ag = createAgents({ now: () => t, max: 3 });
    ag.apply({ source: 'claude', session: 'e', event: 'start' });
    ag.apply({ source: 'claude', session: 'e', event: 'end' });
    assert.equal(ag.list({ logSessions: { 'claude:e': { source: 'claude', project: 'x', mtime: t, born: t, open: null } } }).length, 0);
    ag.apply({ source: 'codex', session: 'i', event: 'idle' });
    t += 11 * 60e3; assert.equal(ag.list().length, 0, '休息超過 10 分鐘下班');
    for (const k of ['a', 'b', 'c', 'd']) { t += 1000; ag.apply({ source: 'claude', session: k, event: 'prompt' }); }
    assert.deepEqual(ag.list().map(s => s.id), ['claude:b', 'claude:c', 'claude:d']);
  });
  await check('AI 員工清單：合併紀錄檔（沒裝 hooks 的 Codex／Claude）與每個對話的 token', () => {
    const t = 10_000_000; const ag = createAgents({ now: () => t });
    ag.apply({ source: 'claude', session: 'hook', event: 'prompt' });
    const list = ag.list({
      logSessions: {
        'claude:hook': { source: 'claude', project: 'dup', mtime: t, born: t },               // 已有 hooks 資料：不重複
        'codex:open': { source: 'codex', project: 'report', mtime: t - 5 * 60e3, born: t - 9e5, open: true },
        'codex:done': { source: 'codex', project: 'old', mtime: t - 60e3, born: t - 9e5, open: false },
        'codex:stale': { source: 'codex', project: 'gone', mtime: t - 20 * 60e3, born: t - 3e6, open: false }
      },
      tokens: { 'claude:hook': [1, 2, 3, 4, 5] }
    });
    const by = Object.fromEntries(list.map(s => [s.id, s]));
    assert.deepEqual(Object.keys(by).sort(), ['claude:hook', 'codex:done', 'codex:open']);
    assert.equal(by['codex:open'].state, 'working'); assert.equal(by['codex:open'].via, 'log');
    assert.equal(by['codex:done'].state, 'idle');
    assert.deepEqual(by['claude:hook'].tokens, [1, 2, 3, 4, 5]);
  });

  // ---------------- B：Claude Code 轉接器 ----------------
  await check('轉接器：依檔名與指令判斷由誰代表上場（讀檔、搜尋不換人）', () => {
    const cwd = 'C:\\work\\app';
    assert.equal(jobFor('Edit', { file_path: 'C:\\work\\app\\src\\main.ts' }, cwd), 'code');
    assert.equal(jobFor('Bash', { command: 'npm test' }, cwd), 'test');
    assert.equal(jobFor('Write', { file_path: 'C:\\work\\app\\deck\\q3.pptx' }, cwd), 'slides');
    assert.equal(jobFor('Edit', { file_path: 'C:\\work\\app\\web\\style.css' }, cwd), 'layout');
    assert.equal(jobFor('Write', { file_path: 'C:\\work\\app\\data\\sales.csv' }, cwd), 'data');
    assert.equal(jobFor('Edit', { file_path: 'C:\\work\\app\\README.md' }, cwd), 'admin');
    assert.equal(jobFor('Read', { file_path: 'C:\\work\\app\\a.py' }, cwd), '');
    assert.equal(jobFor('Edit', { file_path: 'C:\\tests\\app\\x.md' }, 'C:\\tests\\app'), 'admin', '上層資料夾名稱不算數');
  });
  await check('轉接器：只送事件類型、工具名稱、資料夾、類別；不送 tool_input 內容', () => {
    const p = payloadFor({ hook_event_name: 'PreToolUse', session_id: 'S', cwd: 'C:\\w\\proj', tool_name: 'Bash', tool_input: { command: 'echo SECRET-TOKEN > x.py' } });
    assert.deepEqual(Object.keys(p).sort(), ['cwd', 'event', 'job', 'ref', 'session', 'source', 'tool']); assert.match(p.ref, /^[0-9a-f]{16}$/);
    assert(!JSON.stringify(p).includes('SECRET'));
    assert.equal(payloadFor({ hook_event_name: 'Notification', notification_type: 'permission_prompt', session_id: 'S' }).event, 'waiting');
    assert.equal(payloadFor({ hook_event_name: 'Notification', notification_type: 'idle_prompt', session_id: 'S' }), null);
    assert.equal(payloadFor({ hook_event_name: 'Stop', session_id: 'S' }).event, 'idle');
  });
  await check('轉接器實際執行：送到本機 /api/agent-event（帶 X-Agent-Event、不帶 Origin），stdout 一個字都不印；能量站沒開也安靜結束', async () => {
    const got = [];
    const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { got.push({ url: req.url, h: req.headers, body: JSON.parse(b) }); res.end('{}'); }); });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const run = (env, input) => new Promise(resolve => {
      const ch = cp.spawn(process.execPath, [path.join(__dirname, 'hooks', 'claude-hook.js')], { env: { ...process.env, ...env } });
      let out = ''; ch.stdout.on('data', d => out += d); ch.on('close', code => resolve({ code, out }));
      ch.stdin.end(JSON.stringify(input));
    });
    const r1 = await run({ LLM_ENERGY_PORT: String(port) }, { hook_event_name: 'UserPromptSubmit', session_id: 'abc', cwd: 'D:\\p\\demo', prompt: 'TOP SECRET PROMPT' });
    assert.equal(r1.code, 0); assert.equal(r1.out, '');
    assert.equal(got.length, 1); assert.equal(got[0].url, '/api/agent-event'); assert.equal(got[0].h['x-agent-event'], '1'); assert.equal(got[0].h.origin, undefined);
    assert.deepEqual(got[0].body, { source: 'claude', session: 'abc', cwd: 'D:\\p\\demo', event: 'prompt' });
    srv.close();
    const r2 = await run({ LLM_ENERGY_PORT: String(port) }, { hook_event_name: 'Stop', session_id: 'abc' });
    assert.equal(r2.code, 0); assert.equal(r2.out, '');
  });

  // ---------------- B：安裝工具 ----------------
  await check('安裝 hooks：先備份、保留使用者原有的 hooks 與設定、重複安裝不會重複加入', () => {
    const dir = fs.mkdtempSync(path.join(root, 'claude-')), file = path.join(dir, 'settings.json');
    const mine = { hooks: [{ type: 'command', command: 'my-own-hook.sh' }] };
    fs.writeFileSync(file, JSON.stringify({ model: 'opus', hooks: { PreToolUse: [mine] } }));
    const hookDir = path.join(root, 'hookdir');
    const r = hooks.install({ settingsFile: file, hookDir, node: 'C:\\Program Files\\nodejs\\node.exe' });
    assert(fs.existsSync(r.backup)); assert.deepEqual(JSON.parse(fs.readFileSync(r.backup, 'utf8')).hooks.PreToolUse, [mine]);
    assert(fs.existsSync(path.join(hookDir, hooks.MARK)));
    hooks.install({ settingsFile: file, hookDir, node: 'C:\\node.exe' });
    assert(!fs.readFileSync(r.backup, 'utf8').includes(hooks.MARK), '重裝不覆蓋原始備份');
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(s.model, 'opus');
    assert.equal(s.hooks.PreToolUse.length, 2); assert.deepEqual(s.hooks.PreToolUse[0], mine);
    for (const ev of hooks.EVENTS) { const ours = s.hooks[ev].filter(g => JSON.stringify(g).includes(hooks.MARK)); assert.equal(ours.length, 1, ev); assert.equal(ours[0].hooks[0].async, true); }
    assert.equal(hooks.status({ settingsFile: file }).installed, true);
  });
  await check('hook 指令在 bash／cmd／PowerShell 都能跑：程式路徑不加引號（有空白改用 8.3 短路徑或 PATH 上的 node）', () => {
    const hf = 'C:\\Users\\me\\AppData\\Roaming\\LLM 能量站\\hooks\\' + hooks.MARK;
    assert.equal(hooks.commandFor('C:\\node\\node.exe', hf, () => null), `C:/node/node.exe "C:/Users/me/AppData/Roaming/LLM 能量站/hooks/${hooks.MARK}"`);
    assert.equal(hooks.commandFor('C:\\Program Files\\nodejs\\node.exe', hf, () => 'C:\\PROGRA~1\\nodejs\\node.exe'), `C:/PROGRA~1/nodejs/node.exe "C:/Users/me/AppData/Roaming/LLM 能量站/hooks/${hooks.MARK}"`);
    assert.match(hooks.commandFor('C:\\Program Files\\nodejs\\node.exe', hf, () => null), /^node "/);
    for (const c of [hooks.commandFor('C:\\Program Files\\nodejs\\node.exe', hf)]) assert(!c.startsWith('"'), 'PowerShell 不能以引號字串開頭');
    if (process.platform === 'win32') {   // 實際用 PowerShell 跑一次
      const ps = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${hooks.commandFor(process.execPath, path.join(__dirname, 'hooks', 'claude-hook.js'))}; exit $LASTEXITCODE`],
        { input: '{}', encoding: 'utf8', windowsHide: true, timeout: 20000, env: { ...process.env, LLM_ENERGY_PORT: '1' } });
      assert.equal(ps.status, 0, ps.stderr);
      assert.equal(ps.stdout.trim(), '', 'stdout 一個字都不印');
    }
  });
  await check('移除 hooks：只拿掉能量站的項目；設定檔壞掉時不覆蓋；找不到 node 時不安裝', () => {
    const dir = fs.mkdtempSync(path.join(root, 'claude-')), file = path.join(dir, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'keep.sh' }] }] } }));
    hooks.install({ settingsFile: file, hookDir: path.join(root, 'h2'), node: '/usr/bin/node' });
    const r = hooks.remove({ settingsFile: file });
    assert.equal(r.removed, hooks.EVENTS.length);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'keep.sh' }] }] } });
    assert.equal(hooks.remove({ settingsFile: file }).removed, 0);
    fs.writeFileSync(file, '{ broken');
    assert.throws(() => hooks.install({ settingsFile: file, hookDir: path.join(root, 'h3'), node: '/n' }));
    assert.equal(fs.readFileSync(file, 'utf8'), '{ broken');
    const fresh = path.join(fs.mkdtempSync(path.join(root, 'c-')), 'settings.json');
    assert.throws(() => hooks.install({ settingsFile: fresh, hookDir: path.join(root, 'h4'), node: null }), /Node\.js/);
    assert(!fs.existsSync(fresh));
  });

  // ---------------- C：Codex & AGY 轉接器、安裝器與待審核通知 ----------------
  await check('Codex 轉接器：PermissionRequest 進入等你批准、apply_patch 辨識類別、stdout 靜默', async () => {
    const pWait = codexHook.payloadFor({ hook_event_name: 'PermissionRequest', session_id: 'cx1', cwd: 'C:\\w\\app', tool_name: 'Bash', tool_input: { command: 'rm -rf SECRET' } });
    assert.deepEqual(pWait, { source: 'codex', session: 'cx1', cwd: 'C:\\w\\app', event: 'waiting' });
    assert(!JSON.stringify(pWait).includes('SECRET'));
    const pPatch = codexHook.payloadFor({ hook_event_name: 'PreToolUse', session_id: 'cx1', cwd: 'C:\\w\\app', tool_name: 'apply_patch', tool_input: { input: '*** Update File: src/app.ts\n@@' } });
    assert.match(pPatch.ref, /^[0-9a-f]{16}$/); assert.deepEqual(pPatch, { ref: pPatch.ref, source: 'codex', session: 'cx1', cwd: 'C:\\w\\app', event: 'tool', tool: 'apply_patch', job: 'code' });

    const got = [];
    const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { got.push(JSON.parse(b)); res.end('{}'); }); });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const r = await new Promise(resolve => {
      const ch = cp.spawn(process.execPath, [path.join(__dirname, 'hooks', 'codex-hook.js')], { env: { ...process.env, LLM_ENERGY_PORT: String(port) } });
      let out = ''; ch.stdout.on('data', d => out += d); ch.on('close', code => resolve({ code, out }));
      ch.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: 'cx2', cwd: 'D:\\work\\demo' }));
    });
    srv.close();
    assert.equal(r.code, 0); assert.equal(r.out, '');
    assert.deepEqual(got[0], { source: 'codex', session: 'cx2', cwd: 'D:\\work\\demo', event: 'waiting' });
  });

  await check('AGY 轉接器：BypassSandbox／RequestFeedback／ask_question 觸發待審核與等待回答、stdout 嚴格輸出 {}', async () => {
    const waitingCalls = [];
    const ag = createAgents({ onWaiting: info => waitingCalls.push(info) });
    const pBypass = agyHook.payloadFor({ hookEventName: 'PreToolUse', conversationId: 'ag1', cwd: 'C:\\w\\proj', toolCall: { name: 'run_command', args: { CommandLine: 'npm run test:ui', BypassSandbox: true } } });
    assert.deepEqual(pBypass, { source: 'agy', session: 'ag1', cwd: 'C:\\w\\proj', event: 'waiting' });
    ag.apply(pBypass);
    assert.equal(ag.list()[0].state, 'waiting'); assert.equal(ag.list()[0].wait, 'approve');
    ag.apply(agyHook.payloadFor({ hookEventName: 'PostToolUse', conversationId: 'ag1', cwd: 'C:\\w\\proj', toolCall: { name: 'run_command' } }));
    assert.equal(ag.list()[0].state, 'thinking');

    const pAsk = agyHook.payloadFor({ hookEventName: 'PreToolUse', conversationId: 'ag1', cwd: 'C:\\w\\proj', toolCall: { name: 'ask_question', args: {} } });
    assert.equal(pAsk.event, 'tool'); assert.equal(pAsk.tool, 'ask_question');
    ag.apply(pAsk);
    assert.equal(ag.list()[0].state, 'waiting'); assert.equal(ag.list()[0].wait, 'answer');

    const pPlan = agyHook.payloadFor({ hookEventName: 'PreToolUse', conversationId: 'ag2', workspacePaths: ['D:\\code\\site'], toolCall: { name: 'write_file', args: { ArtifactMetadata: { RequestFeedback: true } } } });
    assert.deepEqual(pPlan, { source: 'agy', session: 'ag2', cwd: 'D:\\code\\site', event: 'waiting' });
    ag.apply(pPlan);
    assert.equal(waitingCalls.length, 3);
    assert.equal(waitingCalls[0].source, 'agy');

    const got = [];
    const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { got.push(JSON.parse(b)); res.end('{}'); }); });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const r = await new Promise(resolve => {
      const ch = cp.spawn(process.execPath, [path.join(__dirname, 'hooks', 'agy-hook.js')], { env: { ...process.env, LLM_ENERGY_PORT: String(port) } });
      let out = ''; ch.stdout.on('data', d => out += d); ch.on('close', code => resolve({ code, out }));
      ch.stdin.end(JSON.stringify({ hookEventName: 'PreToolUse', conversationId: 'ag3', cwd: 'D:\\work\\demo', toolCall: { name: 'run_command', args: { CommandLine: 'git push', BypassSandbox: true } } }));
    });
    srv.close();
    assert.equal(r.code, 0); assert.equal(r.out, '{}');
    assert.deepEqual(got[0], { source: 'agy', session: 'ag3', cwd: 'D:\\work\\demo', event: 'waiting' });
  });

  await check('Codex 與 AGY 安裝／移除：保留使用者原有設定、符合各自 hooks.json 結構', () => {
    const hookDir = path.join(root, 'hooks-multi');
    // Codex
    const cxFile = path.join(fs.mkdtempSync(path.join(root, 'codex-')), 'hooks.json');
    const keepCx = { matcher: 'Bash', hooks: [{ type: 'command', command: 'my-codex-check.sh' }] };
    fs.writeFileSync(cxFile, JSON.stringify({ hooks: { PreToolUse: [keepCx] } }));
    const rc = hooks.installCodex({ settingsFile: cxFile, hookDir, node: '/usr/bin/node' });
    assert(fs.existsSync(rc.backup));
    assert.equal(hooks.codexStatus({ settingsFile: cxFile }).installed, true);
    const cxData = JSON.parse(fs.readFileSync(cxFile, 'utf8'));
    assert.deepEqual(cxData.hooks.PreToolUse[0], keepCx);
    assert(cxData.hooks.PermissionRequest.some(g => JSON.stringify(g).includes(hooks.CODEX_MARK)));
    assert.equal(hooks.removeCodex({ settingsFile: cxFile }).removed, hooks.CODEX_EVENTS.length);
    assert.deepEqual(JSON.parse(fs.readFileSync(cxFile, 'utf8')), { hooks: { PreToolUse: [keepCx] } });

    // AGY（頂層具名 hook；Flat vs Grouped 事件結構）
    const agFile = path.join(fs.mkdtempSync(path.join(root, 'agy-')), 'hooks.json');
    const keepAg = { PostToolUse: [{ matcher: 'run_command', hooks: [{ type: 'command', command: './lint.sh' }] }] };
    fs.writeFileSync(agFile, JSON.stringify({ 'my-lint': keepAg }));
    const ra = hooks.installAgy({ settingsFile: agFile, hookDir, node: '/usr/bin/node' });
    assert(fs.existsSync(ra.backup));
    assert.equal(hooks.agyStatus({ settingsFile: agFile }).installed, true);
    const agData = JSON.parse(fs.readFileSync(agFile, 'utf8'));
    assert.deepEqual(agData['my-lint'], keepAg);
    assert.equal(agData[hooks.AGY_HOOK_KEY].PreToolUse[0].matcher, '*');
    assert(Array.isArray(agData[hooks.AGY_HOOK_KEY].PreToolUse[0].hooks));
    assert(agData[hooks.AGY_HOOK_KEY].Stop[0].command.includes(hooks.AGY_MARK));
    assert.equal(hooks.removeAgy({ settingsFile: agFile }).removed, 1);
    assert.deepEqual(JSON.parse(fs.readFileSync(agFile, 'utf8')), { 'my-lint': keepAg });
  });

  // ---------------- D：本機 token 用量 ----------------
  const H = new Date('2026-12-10T09:30:00+08:00').getTime();
  const claudeDir = path.join(root, 'claude', 'projects', 'C--work-onecms'), codexDir = path.join(root, 'codex', '2026', '12', '10');
  fs.mkdirSync(claudeDir, { recursive: true }); fs.mkdirSync(codexDir, { recursive: true });
  const cFile = path.join(claudeDir, 'sess-1.jsonl'), xFile = path.join(codexDir, 'rollout-2026-12-10T09-00-00-0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b.jsonl');
  const cl = (id, model, i, o, cr = 0, cw = 0) => JSON.stringify({ timestamp: '2026-12-10T01:20:00Z', cwd: 'C:\\work\\onecms', message: { id, model, usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: cr, cache_creation_input_tokens: cw }, content: 'PRIVATE CHAT TEXT' } }) + '\n';
  fs.writeFileSync(cFile, cl('m1', 'claude-opus-5-5', 100, 20, 1000, 50) + cl('m1', 'claude-opus-5-5', 100, 20, 1000, 50) + cl('m2', 'claude-opus-5-5', 10, 5));
  const cx = o => JSON.stringify(o) + '\n';
  fs.writeFileSync(xFile, cx({ timestamp: '2026-12-10T01:00:00Z', type: 'session_meta', payload: { cwd: '/home/me/quarterly-report' } })
    + cx({ timestamp: '2026-12-10T01:00:01Z', type: 'turn_context', payload: { type: 'turn_context', model: 'gpt-5-codex' } })
    + cx({ timestamp: '2026-12-10T01:00:02Z', type: 'event_msg', payload: { type: 'task_started' } })
    + cx({ timestamp: '2026-12-10T01:00:03Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { a: 1 }, last_token_usage: { input_tokens: 500, cached_input_tokens: 200, output_tokens: 40 } }, rate_limits: { primary: { used_percent: 12 }, secondary: { used_percent: 30 } } } })
    + cx({ timestamp: '2026-12-10T01:00:04Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { a: 1 }, last_token_usage: { input_tokens: 500, cached_input_tokens: 200, output_tokens: 40 } } } }));
  const cache = path.join(root, 'tok-cache.json');
  const mk = () => createTokenUsage({ roots: { claude: path.join(root, 'claude', 'projects'), codex: path.join(root, 'codex') }, cacheFile: cache, now: () => H, yieldEvery: 2 });

  await check('token 用量：同一則回覆只算一次、Codex 重複的累計值跳過、快取讀取另外算；不存任何對話文字', async () => {
    const tu = mk(); await tu.scan();
    const s = tu.summary();
    assert.deepEqual(s.totals.today.claude, [110, 25, 1000, 50, 2]);
    assert.deepEqual(s.totals.today.codex, [300, 40, 200, 0, 1]);
    assert.equal(s.projects.find(p => p.source === 'codex').project, 'quarterly-report');
    assert.equal(s.projects.find(p => p.source === 'claude').project, 'onecms');
    assert.deepEqual(s.models.map(m => m[0]).sort(), ['claude-opus-5-5', 'gpt-5-codex']);
    assert.equal(s.rate.codex.primary.used_percent, 12);
    assert.equal(s.hours[9].claude[4], 2, '依本機時區的小時');
    assert(!fs.readFileSync(cache, 'utf8').includes('PRIVATE'));
    const tok = tu.sessionTokens();
    assert.deepEqual(tok['claude:sess-1'], [110, 25, 1000, 50, 2]);
    assert(tok['codex:0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'], 'Codex 的工作階段 id 取檔名最後 36 碼');
  });
  await check('token 用量：只讀新增的部分；寫到一半的最後一行下次再讀；重開時從快取接著算', async () => {
    fs.appendFileSync(cFile, cl('m3', 'claude-haiku-5-5', 7, 3).slice(0, 40));          // 寫到一半
    const tu = mk(); await tu.scan();
    assert.equal(tu.summary().totals.today.claude[4], 2, '半行不算');
    fs.appendFileSync(cFile, cl('m3', 'claude-haiku-5-5', 7, 3).slice(40));
    await tu.scan();
    assert.deepEqual(tu.summary().totals.today.claude, [117, 28, 1000, 50, 3]);
    const again = mk();
    assert.deepEqual(again.summary().totals.today.claude, [117, 28, 1000, 50, 3], '從快取載入');
    await again.scan();
    assert.deepEqual(again.summary().totals.today.claude, [117, 28, 1000, 50, 3], '沒有重複計算');
  });
  await check('token 用量：最近寫紀錄的工作階段（給 AI 員工判斷忙不忙），Codex 看 task_started／task_complete', async () => {
    const tu = mk(); await tu.scan();
    const r = tu.recentSessions(1e12);
    assert.equal(r['codex:0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'].open, true);
    assert.equal(r['claude:sess-1'].project, 'onecms');
    fs.appendFileSync(xFile, cx({ timestamp: '2026-12-10T01:05:00Z', type: 'event_msg', payload: { type: 'task_complete' } }));
    await tu.scan();
    assert.equal(tu.recentSessions(1e12)['codex:0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'].open, false);
  });
  await check('token 用量：其他平台用 POST 回報的用量也算進去；同時呼叫掃描只跑一次', async () => {
    const tu = mk();
    tu.push({ event: 'usage', source: 'Gemini', model: 'gemini-3-pro', input: 40, output: '6', cache_read: -5, project: 'x' });
    assert.deepEqual(tu.summary().totals.today.gemini, [40, 6, 0, 0, 1]);
    const [a, b] = [tu.scan(), tu.scan()]; assert.equal(a, b); await a;
  });

  await check('刪除對話：紀錄檔不見了，AI 員工馬上下班（不必等逾時），用量照算；資料夾讀不到時不誤判', async () => {
    const dir2 = path.join(root, 'claude', 'projects', 'C--work-brainhub');
    fs.mkdirSync(path.join(dir2, 'sess-del', 'subagents'), { recursive: true });
    const f2 = path.join(dir2, 'sess-del.jsonl'), sub = path.join(dir2, 'sess-del', 'subagents', 'agent-1.jsonl');
    fs.writeFileSync(f2, cl('d1', 'claude-opus-5-5', 9, 1)); fs.writeFileSync(sub, cl('d2', 'claude-opus-5-5', 1, 1));
    const tu = mk(); await tu.scan();
    let t = H; const ag = createAgents({ now: () => t });
    ag.apply({ source: 'claude', session: 'sess-del', cwd: 'C:\\work\\brainhub', event: 'tool', tool: 'Edit' });   // 用 hooks 上班
    const view = () => ag.list({ logSessions: tu.recentSessions(1e12), gone: tu.goneSessions() }).map(s => s.id);
    assert(view().includes('claude:sess-del'));
    fs.rmSync(f2); await tu.scan();
    assert(view().includes('claude:sess-del'), '子代理的檔案還在：還沒刪完');
    fs.rmSync(path.join(dir2, 'sess-del'), { recursive: true }); await tu.scan();
    assert(tu.goneSessions().has('claude:sess-del'));
    assert(!view().includes('claude:sess-del'), '刪除對話後下班');
    ag.apply({ source: 'claude', session: 'sess-del', event: 'idle' });                  // 晚到的事件也不會讓它回來
    assert(!view().includes('claude:sess-del'));
    assert(view().includes('claude:sess-1'), '其他對話不受影響');
    assert.equal(tu.sessionTokens()['claude:sess-del'][4], 2, '刪掉的對話用量照算');
    const blind = createTokenUsage({ roots: { claude: path.join(root, 'nope') }, cacheFile: cache, now: () => H });
    await blind.scan();
    assert(!blind.goneSessions().has('claude:sess-1'), '資料夾讀不到不等於刪除');
  });

  // ---------------- 主程式、網頁接線 ----------------
  await check('主程式：/api/agent-event 只收本機程式（擋 Origin、要 X-Agent-Event、限 JSON 與 64 KB），新模組都有打包', () => {
    const main = read('main.js');
    for (const re of [/url\.pathname === '\/api\/agent-event'/, /req\.headers\.origin \|\| req\.headers\['x-agent-event'\] !== '1'/, /64 \* 1024/, /remoteAddress/,
      /url\.pathname === '\/api\/agents'/, /url\.pathname === '\/api\/tokens'/, /startTokenScan\(\)/, /toggleClaudeHooks/, /bak-llm-energy/])
      assert.match(main, re);
    const files = require('./package.json').build.files;
    for (const f of ['agents.js', 'token-usage.js', 'hooks-installer.js', 'hooks/**']) assert(files.includes(f), f);
    assert.match(require('./package.json').version, /^1\.4[2-9]\.\d+$/);
  });
  await check('島放大：地面用同一個 ISLE 倍率，居民與 AI 員工都走同一圈步道；機器人固定間距、滿了往內排', () => {
    const crew = read('web/island/crew.js'), island = read('web/island/island.js');
    const isle = Number((island.match(/const ISLE = ([\d.]+);/) || [])[1]);
    assert(isle >= 1 && isle <= 2, 'ISLE');
    for (const re of [/const R = 2\.02 \* ISLE/, /const SPACING_DEFAULT = 3\.05 \* ISLE/, /const RING = 1\.72 \* ISLE/, /createIslandLife\(THREE, \{ CSS2DObject, TOP, ISLE,/])
      assert.match(island, re);
    assert(!/\* 1\.72;/.test(island), '不可再用寫死的步道半徑');
    for (const re of [/\{ CSS2DObject, TOP, ISLE = 1,/, /const RING = 1\.72 \* ISLE/, /\[0, 1\.3 \* ISLE\]/, /BOT_GAP/, /PER_LAP/, /dutyOff/])
      assert.match(crew, re);
    assert.match(read('web/island/island.css'), /\.isl-bot:hover small, \.isl-bot\.waiting small \{ display: block; \}/);
  });
  await check('網頁：AI 員工每 5 秒更新、島上機器人與代表上場、token 面板都有接上', () => {
    const html = read('web/index.html'), crew = read('web/island/crew.js'), island = read('web/island/island.js');
    assert(html.indexOf('tokens.js') > 0 && html.indexOf('agents.js') > 0 && html.indexOf('agents.js') < html.indexOf('island/crew.js'));
    for (const re of [/function setAgents/, /function assignDuties/, /JOB_ROLES/, /function islandFor/, /C\.agentRules/, /tickBots\(dt, time, moving\)/, /c\.duty\.t/])
      assert.match(crew, re);
    for (const re of [/life\.setHub\(hub\.group, group\)/, /'agents-data'/, /life\.botPickables/, /type: 'agent'/])
      assert.match(island, re);
    assert.match(read('web/agents.js'), /\/api\/agents/);
    assert.match(read('web/tokens.js'), /\/api\/tokens/);
    assert.equal(typeof new Function('window', read('web/config.js') + ';return window.WIDGET_CONFIG')({}).demoAgents, 'function');
  });
  console.log(`v1.42 AI 員工與本機 token 用量：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
