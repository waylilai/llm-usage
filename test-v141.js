// v1.41：派工按鈕找不到、待驗收卡住、agy 沒登入還被推薦
process.env.TZ = 'Asia/Taipei';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createPM = require('./pm'), createModels = require('./pm-models');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v141-'));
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
  const dispatch = async () => { await pm.action('chat', { threadId: pm.snapshot().threads.find(t => !t.special).id, text: '派出去' }); const card = pm.snapshot().threads.find(t => !t.special).messages.at(-1).proposal; return pm.action('dispatch', { approvalId: card.id, confirmed: true }); };
  return { pm, fired, dir, dispatch, item: () => pm.snapshot().items.find(x => x.id === target) };
}
(async () => {
  await check('任務完成後，同一任務還在「待驗收」的派工自動結束（不再卡在待驗收）', async () => {
    const e = env(async () => ({ reply: '成果', remember: null, proposal: null }));
    await e.dispatch(); await e.dispatch();
    assert.deepEqual(e.pm.snapshot().jobs.map(j => j.status), ['review', 'review']);
    const it = e.item(); e.pm.action('save', { ...it, status: 'done', expectedVersion: it.version });
    const jobs = e.pm.snapshot().jobs; assert.deepEqual(jobs.map(j => j.status), ['closed', 'closed']); assert.match(jobs[0].closedReason, /不需要再驗收/);
    assert.equal(jobs[0].result, '成果', '成果保留');
  });
  await check('派工還在跑時任務就被標成完成，晚到的成果直接結束，不會變成待驗收', async () => {
    let release; const e = env(() => new Promise(r => { release = () => r({ reply: '晚到的成果', remember: null, proposal: null }); }));
    const running = e.dispatch(); await new Promise(r => setTimeout(r, 20));
    const it = e.item(); e.pm.action('save', { ...it, status: 'done', expectedVersion: it.version });
    release(); await running;
    const late = e.pm.snapshot().jobs[0]; assert.equal(late.status, 'closed'); assert.equal(late.result, '晚到的成果');
    assert(e.fired.some(f => f.kind === 'pm-job' && /不需要驗收/.test(f.body)));
  });
  await check('舊資料裡卡住的待驗收，啟動時自動整理', async () => {
    const e = env(async () => ({ reply: '成果', remember: null, proposal: null }));
    await e.dispatch();
    const file = path.join(e.dir, 'pm-state.json'), st = JSON.parse(fs.readFileSync(file, 'utf8'));
    st.items.find(x => x.id === st.jobs[0].itemId).status = 'done'; st.jobs[0].status = 'review'; fs.writeFileSync(file, JSON.stringify(st));
    const again = createPM({ dir: () => e.dir }); again.load();
    assert.equal(again.snapshot().jobs[0].status, 'closed');
    assert.equal(again.snapshot().items.length, 1, '事項不受影響');
  });
  await check('agy 回「尚未登入」後標成需要登入，派工不再把它當可用來源；登入後成功一次就恢復', async () => {
    let loggedIn = false;
    const run = async (file, args) => {
      if (args[0] === '--version') return { code: 0, stdout: '1.5.18', stderr: '' };
      if (file.endsWith('agy.exe')) return loggedIn ? { code: 0, stdout: JSON.stringify({ status: 'SUCCESS', structured_output: { reply: 'ok', remember: null, proposal: null } }), stderr: '' } : { code: 1, stdout: '', stderr: 'authentication required' };
      return { code: 1, stdout: '', stderr: '' };
    };
    const dir = fs.mkdtempSync(path.join(root, 'm-'));
    const models = createModels({ dir: () => dir, run, find: n => n === 'agy' ? 'C:\\agy\\agy.exe' : null, env: { PATH: '' }, accounts: () => [], read: () => { throw Error('no'); } });
    await models.refresh(true);
    const src = () => models.list().find(s => s.id === 'personal-antigravity');
    assert.equal(src().ready, true);
    await assert.rejects(models.infer({ source: 'personal-antigravity' }, 'x'), /尚未登入/);
    assert.equal(src().ready, false); assert.equal(src().diag.reason, 'login'); assert.match(src().diag.fix, /agy/);
    assert.equal(src().diag.steps.find(s => s.key === 'login').state, 'fail');
    loggedIn = true; await models.refresh(true); await models.infer({ source: 'personal-antigravity' }, 'x');
    assert.equal(src().ready, true); assert.equal(src().diag.steps.find(s => s.key === 'login').state, 'ok');
  });
  await check('介面：存入的任務直接有「派給模型做」、撤銷會先確認、過期卡可重新產生、已結束的派工有分組', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'web', 'pm-ui.js'), 'utf8');
    for (const re of [/function appliedHtml\(applied\)/, />派給模型做</, /撤銷（刪除這項）/, /window\.confirm\('撤銷會刪除/, /重新產生確認卡/, /前有效。/, /closed: '任務已完成，不需驗收'/, /已驗收／結束/])
      assert.match(ui, re);
    assert.match(fs.readFileSync(path.join(__dirname, 'web', 'pm.html'), 'utf8'), /<link rel="icon" href="data:,">/);
  });
  console.log(`v1.41 派工修正：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
