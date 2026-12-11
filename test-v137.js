// v1.37 修正的回歸測試：自動派工不鎖對話、派工逾時、codex 工作目錄、.cmd 啟動、提示詞一致、錯過提醒補發、除錯紀錄預設關閉
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createPM = require('./pm');
const createModels = require('./pm-models');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v137-'));
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
const draft = (title, extra = {}) => ({ action: 'create', kind: 'task', title, details: '', assignee: '我', project: '', priority: 'normal', status: 'todo',
  startsAt: null, endsAt: null, dueAt: null, durationMinutes: 30, allDay: false, remindMinutes: -1, options: [], itemId: null, source: null, model: null, instruction: null, reason: null, ...extra });
const withTimeout = (p, ms = 500) => Promise.race([p.then(() => 'done'), new Promise(r => setTimeout(() => r('timeout'), ms))]);

function autoPM({ jobForever = true } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'pm-')); let next = null; const calls = [];
  const models = {
    list: () => [{ id: 'personal-claude', name: 'Claude', email: 'a@test', ready: true, models: [] }],
    selection: () => ({ mode: 'model', source: { id: 'personal-claude', email: 'a@test' }, sources: [] }),
    infer: async (pref, prompt, opts) => { calls.push({ prompt, opts }); if (/執行工作X/.test(prompt)) return jobForever ? new Promise(() => {}) : { reply: '成果', proposal: null }; return next; }
  };
  const pm = createPM({ dir: () => dir, models }); pm.load();
  pm.action('automation', { apply: true, dispatch: true }); pm.action('thread');
  return { pm, calls, tid: pm.snapshot().threads[0].id, say: v => { next = v; } };
}

(async () => {
  await check('自動派工在背景執行，同一個對話可以馬上繼續講話', async () => {
    const m = autoPM();
    m.say({ reply: '記', proposal: draft('T0') }); await m.pm.action('chat', { threadId: m.tid, text: '記一下' });
    const item = m.pm.snapshot().items[0];
    m.say({ reply: '派給 Claude', proposal: { action: 'dispatch', itemId: item.id, source: 'personal-claude', model: '', instruction: '執行工作X', reason: 'r' } });
    assert.equal(await withTimeout(m.pm.action('chat', { threadId: m.tid, text: '幫我做' })), 'done', '送出不能等到派工做完');
    assert.equal(m.pm.snapshot().jobs[0].status, 'running');
    m.say({ reply: '好的', proposal: null });
    assert.equal(await withTimeout(m.pm.action('chat', { threadId: m.tid, text: '另外一件事' })), 'done', '派工跑的時候還能繼續對話');
  });

  await check('自動派工被擋下時（已有三項在跑），對話裡會說明原因而不是默默失敗', async () => {
    const m = autoPM();
    for (let i = 0; i < 4; i++) { m.say({ reply: '記', proposal: draft('T' + i) }); await m.pm.action('chat', { threadId: m.tid, text: '記' + i }); }
    const items = m.pm.snapshot().items;
    for (let i = 0; i < 4; i++) {
      m.say({ reply: '派', proposal: { action: 'dispatch', itemId: items[i].id, source: 'personal-claude', model: '', instruction: '執行工作X', reason: 'r' } });
      assert.equal(await withTimeout(m.pm.action('chat', { threadId: m.tid, text: '做' + i })), 'done');
    }
    assert.equal(m.pm.snapshot().jobs.length, 3);
    assert.match(m.pm.snapshot().threads[0].messages.at(-1).text, /自動派工沒有執行：已有三項工作執行中/);
  });

  await check('派出去的工作有 10 分鐘可以跑，一般對話維持 90 秒', async () => {
    const m = autoPM({ jobForever: false });
    m.say({ reply: '記', proposal: draft('T0') }); await m.pm.action('chat', { threadId: m.tid, text: '記一下' });
    const item = m.pm.snapshot().items[0];
    m.say({ reply: '派', proposal: { action: 'dispatch', itemId: item.id, source: 'personal-claude', model: '', instruction: '執行工作X', reason: 'r' } });
    await m.pm.action('chat', { threadId: m.tid, text: '幫我做' }); await new Promise(r => setTimeout(r, 20));
    const job = m.calls.find(c => /執行工作X/.test(c.prompt));
    assert.equal(job.opts.timeout, 10 * 60 * 1000);
    assert.equal(m.calls[0].opts, undefined, '一般對話不另外加長時間');
    assert.equal(m.pm.snapshot().jobs[0].status, 'review');
  });

  await check('提示詞跟著自動化開關走，不再同時說「直接寫入」和「都要確認」', async () => {
    const m = autoPM();
    m.say({ reply: 'ok', proposal: null }); await m.pm.action('chat', { threadId: m.tid, text: 'hi' });
    assert.match(m.calls[0].prompt, /使用者已開啟「自動派工」/);
    assert.doesNotMatch(m.calls[0].prompt, /絕對不能執行/);
    assert.doesNotMatch(m.calls[0].prompt, /所有實際寫入都由使用者確認/);
    m.pm.action('automation', { apply: false, dispatch: false });
    await m.pm.action('chat', { threadId: m.tid, text: 'hi2' });
    assert.match(m.calls[1].prompt, /絕對不能執行/);
    assert.match(m.calls[1].prompt, /事項寫入都由使用者確認/);
  });

  await check('codex 雲端清單在暫存工作目錄執行，用完刪除（error.log 不會再落在程式資料夾）', async () => {
    const dir = fs.mkdtempSync(path.join(root, 'cloud-')); const seen = [];
    const run = async (file, args, opts) => {
      if (args[0] === 'cloud') { seen.push(opts.cwd); assert(fs.existsSync(opts.cwd)); fs.writeFileSync(path.join(opts.cwd, 'error.log'), 'x'); return { code: 0, stdout: JSON.stringify({ tasks: [{ id: 1, title: 'a' }], cursor: null }), stderr: '' }; }
      if (args[0] === 'login') return { code: 0, stdout: 'Logged in using ChatGPT', stderr: '' };
      return { code: 1, stdout: '', stderr: '' };
    };
    const models = createModels({ dir: () => dir, run, find: () => '/bin/codex', env: {}, accounts: () => [{ type: 'codex' }],
      read: file => { if (file.endsWith('auth.json')) return { auth_mode: 'chatgpt', tokens: { id_token: 'x.' + Buffer.from(JSON.stringify({ email: 'a@test', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } })).toString('base64url') + '.y' } }; throw Error('no'); } });
    await models.refresh(true);
    const src = models.list().find(s => s.provider === 'codex' && s.ready);
    assert(src, '測試用 codex 來源要可用');
    const r = await models.cloudSessions(src);
    assert.equal(r.items.length, 1);
    assert.equal(path.dirname(seen[0]), path.join(dir, 'pm-model-runs'));
    assert.equal(fs.existsSync(seen[0]), false, '暫存目錄要刪掉');
  });

  await check('npm 安裝的 .cmd 版命令列可以找到並啟動，含 JSON 參數也不經過 cmd.exe 轉義', async () => {
    const dir = fs.mkdtempSync(path.join(root, 'shim-'));
    fs.mkdirSync(path.join(dir, 'node_modules', 'fake'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'fake', 'cli.js'), 'process.stdout.write(JSON.stringify({args:process.argv.slice(2),node:process.env.ELECTRON_RUN_AS_NODE}))');
    const cmd = path.join(dir, 'fake.cmd');
    fs.writeFileSync(cmd, '@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\fake\\cli.js" %*\r\n');
    assert.equal(createModels.shimScript(cmd), path.join(dir, 'node_modules', 'fake', 'cli.js'));
    const target = createModels.launch(cmd, ['-p', '{"a":"b c"}'], { X: '1' });
    assert.equal(target.command, process.execPath); assert.equal(target.env.ELECTRON_RUN_AS_NODE, '1');
    const out = await new Promise((resolve, reject) => {
      const { spawn } = require('child_process'); const c = spawn(target.command, target.args, { env: target.env }); let o = '';
      c.stdout.on('data', d => o += d); c.on('close', () => resolve(JSON.parse(o))); c.on('error', reject);
    });
    assert.deepEqual(out.args, ['-p', '{"a":"b c"}']);
    fs.writeFileSync(path.join(dir, 'broken.cmd'), '@echo off\r\nsomething.exe %*\r\n');
    assert.equal(createModels.shimScript(path.join(dir, 'broken.cmd')), null, '看不懂的 .cmd 不使用');
    assert.equal(createModels.launch('/usr/bin/claude', ['x'], {}).command, '/usr/bin/claude', '.exe／一般檔案照舊直接執行');
  });

  await check('錯過的提醒（24 小時內）合併成一則補發，只補一次；太舊的不補；正常提醒照舊', async () => {
    let t = Date.parse('2026-11-20T09:00:00+08:00'); const fired = [];
    const dir = fs.mkdtempSync(path.join(root, 'rem-'));
    const base = { kind: 'task', assignee: '我', project: '', priority: 'normal', status: 'todo', details: '', remindMinutes: 0, version: 1, createdAt: t, updatedAt: t, options: [] };
    const items = [
      { ...base, id: 'i-old', title: '三天前', dueAt: t - 72 * 3600000 },
      { ...base, id: 'i-miss1', title: '昨晚', dueAt: t - 12 * 3600000, priority: 'high' },
      { ...base, id: 'i-miss2', title: '今早', startsAt: t - 3 * 3600000, endsAt: t - 2 * 3600000, kind: 'event' },
      { ...base, id: 'i-now', title: '現在', dueAt: t + 60000 },
      { ...base, id: 'i-done', title: '已提醒過', dueAt: t - 5 * 3600000, remindedFor: `${t - 5 * 3600000}:0` }
    ];
    const pm0 = createPM({ dir: () => dir, now: () => t }); pm0.load(); pm0.action('thread');
    const file = path.join(dir, 'pm-state.json'); const st = JSON.parse(fs.readFileSync(file, 'utf8')); st.items = items; fs.writeFileSync(file, JSON.stringify(st));
    const pm = createPM({ dir: () => dir, now: () => t, notify: e => { if (e.kind === 'pm-reminder') fired.push(e); } }); pm.load();
    pm.tick();
    assert.equal(fired.length, 1, '現在這項還沒到時間，只有補發那一則'); assert.match(fired[0].title, /錯過的提醒（2 項）/);
    assert.equal(fired[0].level, 'bad', '有重要事項時用重要等級'); assert.match(fired[0].body, /昨晚/); assert.match(fired[0].body, /今早/); assert.doesNotMatch(fired[0].body, /三天前|已提醒過/);
    pm.tick(); assert.equal(fired.length, 1, '不重複補發');
    t += 60000; pm.tick(); assert.equal(fired.length, 2); assert.equal(fired[1].title, '📅 現在');
    t += 60000; pm.tick(); assert.equal(fired.length, 2, '正常提醒也只一次');
  });

  await check('收合除錯紀錄預設關閉，開啟時寫在使用者資料夾', () => {
    const src = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    assert.match(src, /const DOCK_TRACE_ON = process\.env\?\.LLM_DOCK_TRACE === '1'/);
    assert.match(src, /if \(!DOCK_TRACE_ON\) return;/);
    assert.doesNotMatch(src, /path\.join\(__dirname, 'dock-trace\.log'\)/);
  });

  console.log(`v1.37 修正：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
