// v1.39：總 PM 可以用 Antigravity CLI（agy，Gemini 訂閱）對話與派工。用假的 agy 測，不碰真的帳號。
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createModels = require('./pm-models'), S = require('./pm-smart');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v139-'));
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
const reply = { reply: '好的', remember: null, proposal: null };
function setup({ agy = true, others = false, respond } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'm-')), calls = [];
  const run = async (file, args, opts) => {
    calls.push({ file, args, opts, files: opts.cwd && fs.existsSync(opts.cwd) ? fs.readdirSync(opts.cwd) : [] });
    if (file.endsWith('agy.exe') && args[0] === '--version') return { code: 0, stdout: '1.5.18\n', stderr: '' };
    if (file.endsWith('agy.exe')) return respond ? respond(args, opts) : { code: 0, stdout: JSON.stringify({ status: 'SUCCESS', response: '', structured_output: reply, conversation_id: 'c1' }), stderr: '' };
    return { code: 1, stdout: '', stderr: 'not logged in' };
  };
  const find = name => (name === 'agy' && agy) ? 'C:\\Users\\Wen\\AppData\\Local\\agy\\agy.exe' : (others ? '/bin/' + name : null);
  const models = createModels({ dir: () => dir, run, find, env: { PATH: '/bin', GEMINI_API_KEY: 'secret', GOOGLE_API_KEY: 'k', HOME: '/home/x' }, accounts: () => [{ type: 'claude' }, { type: 'gemini' }], read: () => { throw Error('no'); } });
  return { models, calls, dir };
}

(async () => {
  await check('找到 agy 並確認能執行；標示登入要第一次對話才知道、隔離比 Claude 弱', async () => {
    const { models } = setup(); await models.refresh(true);
    const src = models.list().find(x => x.id === 'personal-antigravity');
    assert(src && src.ready); assert.equal(src.provider, 'antigravity'); assert.equal(src.name, 'Antigravity（Gemini）個人登入');
    const steps = Object.fromEntries(src.diag.steps.map(x => [x.key, x]));
    assert.equal(steps.run.detail, '1.5.18'); assert.equal(steps.login.state, 'warn'); assert.equal(steps.isolation.state, 'warn');
  });
  await check('沒裝 agy 時給安裝指令', async () => {
    const { models } = setup({ agy: false }); await models.refresh(true);
    const src = models.list().find(x => x.id === 'personal-antigravity');
    assert.equal(src.ready, false); assert.match(src.diag.fix, /install\.ps1/);
  });
  await check('「自動」不會挑 Antigravity，要明確選它才用', async () => {
    const { models } = setup(); await models.refresh(true);
    assert.equal(models.selection({ source: 'auto' }).mode, 'unavailable');
    const picked = models.selection({ source: 'personal-antigravity' }); assert.equal(picked.mode, 'model'); assert.equal(picked.source.id, 'personal-antigravity');
  });
  await check('呼叫方式：plan 模式、沙箱、停用斜線指令、JSON schema 檔、逾時、空白暫存資料夾、移除 API 金鑰', async () => {
    const { models, calls, dir } = setup(); await models.refresh(true);
    const r = await models.infer({ source: 'personal-antigravity', model: 'gemini-3-pro' }, '幫我整理今天的事');
    assert.equal(r.reply, '好的'); assert.equal(r.model.sourceId, 'personal-antigravity');
    const c = calls.at(-1), a = c.args;
    assert.equal(a[0], '-p'); assert.equal(a[1], '幫我整理今天的事');
    for (const [k, v] of [['--output-format', 'json'], ['--mode', 'plan'], ['--print-timeout', '85s'], ['--model', 'gemini-3-pro']]) assert.equal(a[a.indexOf(k) + 1], v, k);
    for (const f of ['--sandbox', '--disable-slash-commands']) assert(a.includes(f), f);
    const schemaPath = a[a.indexOf('--json-schema') + 1]; assert.equal(path.dirname(schemaPath), c.opts.cwd); assert.deepEqual(c.files, ['response-schema.json'], '工作區只有 schema 檔');
    assert.equal(path.dirname(c.opts.cwd), path.join(dir, 'pm-model-runs')); assert.equal(fs.existsSync(c.opts.cwd), false, '用完刪除');
    assert.equal(c.opts.env.GEMINI_API_KEY, undefined); assert.equal(c.opts.env.GOOGLE_API_KEY, undefined); assert.equal(c.opts.input, '');
  });
  await check('題目超過 2 萬字改放 task.md，命令列不會爆', async () => {
    const { models, calls } = setup(); await models.refresh(true);
    await models.infer({ source: 'personal-antigravity' }, '資料'.repeat(15000));
    const c = calls.at(-1); assert(c.files.includes('task.md')); assert.match(c.args[1], /task\.md/); assert(c.args[1].length < 200);
  });
  await check('派工用 10 分鐘逾時時，agy 的 --print-timeout 跟著放寬', async () => {
    const { models, calls } = setup(); await models.refresh(true);
    await models.infer({ source: 'personal-antigravity' }, 'x', { timeout: 600000 });
    const a = calls.at(-1).args; assert.equal(a[a.indexOf('--print-timeout') + 1], '595s');
  });
  await check('沒登入：不管是 JSON 錯誤或結束碼，都明確說要執行 agy 登入', async () => {
    let s = setup({ respond: () => ({ code: 1, stdout: JSON.stringify({ status: 'ERROR', error: 'authentication required' }), stderr: '' }) }); await s.models.refresh(true);
    await assert.rejects(s.models.infer({ source: 'personal-antigravity' }, 'x'), /Antigravity 尚未登入/);
    s = setup({ respond: () => ({ code: 1, stdout: '', stderr: 'Error: authentication required' }) }); await s.models.refresh(true);
    await assert.rejects(s.models.infer({ source: 'personal-antigravity' }, 'x'), /Antigravity 尚未登入/);
    s = setup({ respond: () => ({ code: 0, stdout: JSON.stringify({ status: 'SUCCESS', response: 'not json' }), stderr: '' }) }); await s.models.refresh(true);
    await assert.rejects(s.models.infer({ source: 'personal-antigravity' }, 'x'), /格式不符/);
    s = setup({ respond: () => ({ code: 0, stdout: JSON.stringify({ status: 'SUCCESS', response: JSON.stringify(reply) }), stderr: '' }) }); await s.models.refresh(true);
    assert.equal((await s.models.infer({ source: 'personal-antigravity' }, 'x')).reply, '好的', '沒有 structured_output 時讀 response');
  });
  await check('派工確認卡的額度：Antigravity 對應小工具的 Gemini 帳號', () => {
    const q = S.quotaFor('antigravity', [{ account: 'Gemini', type: 'gemini', window: '5 小時', leftPct: 40, resetAt: null }]);
    assert.equal(q.account, 'Gemini'); assert.equal(q.leftPct, 40);
  });
  console.log(`v1.39 Antigravity：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
