// v1.40：派工進度一眼看得到、對話不再彈到最上面
process.env.TZ = 'Asia/Taipei';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createPM = require('./pm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v140-'));
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
function env(job) {
  const dir = fs.mkdtempSync(path.join(root, 'pm-')), fired = []; let target;
  const models = { list: () => [{ id: 'personal-claude', provider: 'claude', name: 'Claude', email: 'a@test', ready: true, models: [] }],
    selection: () => ({ mode: 'model', source: { id: 'personal-claude', email: 'a@test' }, sources: [] }),
    infer: async (pref, prompt) => /你是總 PM 指派的工作模型/.test(prompt) ? job() : { reply: '派', remember: null, proposal: { action: 'dispatch', itemId: target, source: 'personal-claude', model: '', instruction: '寫摘要', reason: 'r', kind: 'task', title: 'x', details: '', assignee: '我', project: '個人', priority: 'normal', status: 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: 30, allDay: false, remindMinutes: -1, options: [], checklist: [] } } };
  const pm = createPM({ dir: () => dir, models, notify: e => fired.push(e) }); pm.load();
  pm.action('smart-settings', { digest: { on: false, weekly: false, nudge: false, morning: '08:30', evening: '18:00' } });
  pm.action('thread'); pm.action('quick', { text: '寫季報摘要' }); target = pm.snapshot().items.at(-1).id;
  return { pm, fired, tid: pm.snapshot().threads.find(t => !t.special).id };
}
(async () => {
  await check('派工完成時通知「待驗收」一次（Teams 的 pm 頻道），失敗時通知原因', async () => {
    let e = env(async () => ({ reply: '成果', remember: null, proposal: null }));
    await e.pm.action('chat', { threadId: e.tid, text: '派出去' });
    const card = e.pm.snapshot().threads.find(t => t.id === e.tid).messages.at(-1).proposal;
    await e.pm.action('dispatch', { approvalId: card.id, confirmed: true });
    const done = e.fired.filter(f => f.kind === 'pm-job'); assert.equal(done.length, 1);
    assert.match(done[0].title, /派工完成，待驗收：寫季報摘要/); assert.equal(done[0].channel, 'pm');
    e = env(async () => { throw new Error('額度用完'); });
    await e.pm.action('chat', { threadId: e.tid, text: '派出去' });
    const card2 = e.pm.snapshot().threads.find(t => t.id === e.tid).messages.at(-1).proposal;
    await e.pm.action('dispatch', { approvalId: card2.id, confirmed: true });
    const bad = e.fired.filter(f => f.kind === 'pm-job'); assert.equal(bad.length, 1); assert.match(bad[0].title, /派工失敗/); assert.match(bad[0].body, /額度用完/);
  });
  await check('派工一開始就看得到「處理中」：建立工作時就寫入，不必等模型做完', async () => {
    let release; const e = env(() => new Promise(r => { release = () => r({ reply: '成果', remember: null, proposal: null }); }));
    await e.pm.action('chat', { threadId: e.tid, text: '派出去' });
    const card = e.pm.snapshot().threads.find(t => t.id === e.tid).messages.at(-1).proposal;
    const running = e.pm.action('dispatch', { approvalId: card.id, confirmed: true });
    await new Promise(r => setTimeout(r, 20));
    const job = e.pm.snapshot().jobs[0]; assert.equal(job.status, 'running'); assert(job.startedAt);
    release(); await running; assert.equal(e.pm.snapshot().jobs[0].status, 'review');
  });
  await check('介面：派工分頁、頂端進度列、各階段、每秒計時、同意後立即刷新', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'web', 'pm-ui.js'), 'utf8');
    for (const re of [/data-tab="jobs"/, /id="pmJobBar"/, /function renderJobs\(\)/, /function renderJobBar\(\)/, /等你確認/, /待驗收/, /data-since=/, /setTimeout\(\(\) => \{ refresh\(\)/, /class="pm-jobsteps"/])
      assert.match(ui, re);
    const css = fs.readFileSync(path.join(__dirname, 'web', 'pm.css'), 'utf8');
    const login = css.slice(0, css.indexOf('/* v1.40'));
    assert.doesNotMatch(css.slice(css.indexOf('/* v1.40')), /\.pm-steps\b/, '不能覆蓋登入診斷的 .pm-steps 樣式'); assert.match(login, /\.pm-steps li/);
  });
  await check('介面：對話捲動依「對話自己」的位置判斷，剛進入對話一律到最新訊息', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'web', 'pm-ui.js'), 'utf8'), chat = ui.slice(ui.indexOf('function renderChat()'), ui.indexOf('function renderChat()') + 1600);
    assert.doesNotMatch(chat, /const nearBottom = \$\('pmView'\)\.scrollHeight/, '不能再用上一個分頁的捲動位置判斷');
    assert.match(chat, /if \(chatView !== key\) \{ chatView = key; chatStick = true; \}/);
    assert.match(ui, /addEventListener\('scroll', \(\) => \{\n    if \(tab !== 'chat'\) return;/);
  });
  console.log(`v1.40 派工進度與捲動：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
