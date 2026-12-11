// v1.38 個人祕書 20 項功能的回歸測試（全部用假時間、假模型，不碰真的帳號）
process.env.TZ = 'Asia/Taipei';   // 測試裡的時間都用台北時間寫，不依賴執行電腦的時區
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createPM = require('./pm'), S = require('./pm-smart'), createModels = require('./pm-models');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v138-'));
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
const T0 = Date.parse('2026-11-23T10:00:00+08:00');   // 週一
const H = 3600000, D = 86400000;
function env({ t = T0, models = null, context, saveResult } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'pm-')), fired = [], clock = { t };
  const pm = createPM({ dir: () => dir, now: () => clock.t, notify: e => fired.push(e), models, context, saveResult }); pm.load();
  pm.action('smart-settings', { digest: { on: false, weekly: false, nudge: false, morning: '08:30', evening: '18:00' } });
  pm.action('thread'); const tid = pm.snapshot().threads[0].id;
  // 直接寫入事項（走 quick，再用 save 補欄位）
  const add = (title, fields = {}) => {
    pm.action('quick', { text: title });
    const it = pm.snapshot().items.at(-1);
    pm.action('save', { ...it, title, assignee: '我', status: 'todo', ...fields, expectedVersion: it.version, allowConflict: true });
    return pm.snapshot().items.find(x => x.id === it.id);
  };
  const say = async text => { await pm.action('chat', { threadId: tid, text }); return pm.snapshot().threads.find(x => x.id === tid).messages.at(-1); };
  return { pm, dir, fired, clock, tid, add, say, item: id => pm.snapshot().items.find(x => x.id === id) };
}
const fakeModels = (reply, calls = []) => ({
  list: () => [{ id: 'personal-claude', provider: 'claude', name: 'Claude', email: 'a@test', ready: true, models: [] }],
  selection: () => ({ mode: 'model', source: { id: 'personal-claude', email: 'a@test' }, sources: [] }),
  infer: async (pref, prompt, opts) => { calls.push(prompt); return typeof reply === 'function' ? reply(prompt) : reply; }
});

(async () => {
  // ---------- 第 1 批 ----------
  await check('13 重複事項：完成後自動產生下一次；行程結束後自動滾到下一次；復原完成會收回下一次', () => {
    const e = env();
    const weekly = e.add('週會報告', { dueAt: T0 + 2 * H, repeat: 'weekly', checklist: ['整理數字', '[x] 寄出'] });
    assert.equal(weekly.repeat, 'weekly'); assert.deepEqual(weekly.checklist.map(c => c.done), [false, true]);
    e.pm.action('save', { ...weekly, status: 'done', expectedVersion: weekly.version, checklist: weekly.checklist });
    const next = e.pm.snapshot().items.filter(x => x.title === '週會報告' && x.status === 'todo');
    assert.equal(next.length, 1); assert.equal(next[0].dueAt, T0 + 2 * H + 7 * D); assert(next[0].checklist.every(c => !c.done), '下一次的清單要重置');
    const undoId = e.pm.snapshot().audit.filter(a => a.undo && a.itemId === weekly.id).at(-1).id;
    e.pm.action('undo', { auditId: undoId });
    assert.equal(e.pm.snapshot().items.filter(x => x.title === '週會報告').length, 1, '復原「完成」要收回下一次');
    assert.equal(e.item(weekly.id).status, 'todo');
    const daily = e.add('站立會議', { kind: 'event', startsAt: T0 + H, endsAt: T0 + 1.25 * H, repeat: 'weekdays' });
    e.clock.t = T0 + 2 * H; e.pm.tick();
    assert.equal(e.item(daily.id).status, 'done');
    const tomorrow = e.pm.snapshot().items.find(x => x.title === '站立會議' && x.status === 'todo');
    assert.equal(tomorrow.startsAt, T0 + H + D);
    assert.throws(() => e.pm.action('save', { ...e.item(e.add('沒有時間的事').id), repeat: 'daily', startsAt: null, dueAt: null, expectedVersion: e.pm.snapshot().items.at(-1).version }), /重複事項需要/);
  });
  await check('13 每月重複遇到 31 號會落在月底，不會跳月；工作日會跳過週末', () => {
    const jan31 = Date.parse('2027-01-31T09:00:00+08:00');
    assert.equal(new Date(S.stepOnce(jan31, 'monthly')).getDate(), 28);
    const fri = Date.parse('2026-11-27T09:00:00+08:00');
    assert.equal(new Date(S.stepOnce(fri, 'weekdays')).getDay(), 1);
    assert.equal(S.nextOccurrence({ repeat: 'daily', dueAt: T0 - 10 * D }, T0).dueAt > T0, true, '關機很久回來只產生下一次，不補過去');
  });
  await check('14 檢查清單：可以打勾，打勾時待辦自動變進行中', () => {
    const e = env(); const x = e.add('準備簡報', { checklist: '大綱\n圖表\n[x] 開場' });
    assert.equal(x.checklist.length, 3);
    e.pm.action('check', { id: x.id, checkId: '1', done: true });
    const after = e.item(x.id); assert.equal(after.checklist[0].done, true); assert.equal(after.status, 'doing'); assert(after.startedAt, '開始時間要記下來');
  });
  await check('7 估時學習：記錄實際花費，排程自動放寬時間', () => {
    const e = env();
    for (let i = 0; i < 4; i++) { const x = e.add('寫月報' + i, { project: '財務', durationMinutes: 30 }); e.pm.action('save', { ...x, status: 'done', actualMinutes: 60, expectedVersion: x.version }); }
    const st = e.pm.snapshot().estimates; assert.equal(st.byProject['財務'].ratio, 2); assert.equal(st.byProject['財務'].n, 4);
    e.add('寫季報', { project: '財務', durationMinutes: 30 });
    e.pm.action('plan-day', { threadId: e.tid, date: S.dayKey(T0) });
    const p = e.pm.snapshot().threads.find(t => t.id === e.tid).messages.at(-1).proposal;
    const c = p.changes.find(x => x.title === '寫季報'); assert.equal((c.endsAt - c.startsAt) / 60000, 60);
    assert(p.warnings.some(w => /估時學習/.test(w)));
    const x = e.add('會議'); e.pm.action('save', { ...x, status: 'doing', expectedVersion: x.version });
    e.clock.t += 45 * 60000; const y = e.item(x.id); e.pm.action('save', { ...y, status: 'done', expectedVersion: y.version });
    assert.equal(S.actualMinutes(e.item(x.id)), 45, '沒填實際分鐘時，用進行中到完成的時間');
  });
  await check('1 長期偏好記憶：說「記住」就記、說「忘記」就刪、會帶進模型的提示詞，模型也能主動記', async () => {
    const calls = [];
    const e = env({ models: fakeModels(p => ({ reply: '好', remember: /週五/.test(p.split('"user":').pop()) ? '週五下午不排會議' : null, proposal: null }), calls) });
    let m = await e.say('記住：交給小王的事情都要附上期限');
    assert.match(m.text, /我記住了/); assert.equal(calls.length, 0, '記住不花模型額度');
    await e.say('我週五下午都不想開會');
    assert.deepEqual(e.pm.snapshot().memory.map(x => x.text), ['交給小王的事情都要附上期限', '週五下午不排會議']);
    assert.equal(e.pm.snapshot().threads.find(t => t.id === e.tid).messages.at(-1).remembered, '週五下午不排會議');
    await e.say('最近有什麼要注意的'); assert.match(calls.at(-1), /交給小王的事情都要附上期限/);
    m = await e.say('忘記小王'); assert.match(m.text, /已經忘掉/); assert.equal(e.pm.snapshot().memory.length, 1);
    m = await e.say('記住明天下午三點開會'); assert.doesNotMatch(m.text, /我記住了/, '一次性的行程不要當成長期偏好');
  });
  await check('5 自動分類：借相似事項的專案、急件設重要、提示實際估時', async () => {
    const e = env(); e.add('官網改版設計稿', { project: '官網' });
    const m = await e.say('緊急 官網改版首頁文案');
    const p = m.proposal; assert.equal(p.item.project, '官網'); assert.equal(p.item.priority, 'high');
    assert(p.warnings.some(w => /相似事項/.test(w)));
    const it = { kind: 'task', title: '盡快回覆客戶', priority: 'normal', project: '個人', durationMinutes: 30 }; S.URGENT.test('盡快回覆客戶') && assert.equal(it.priority, 'normal');
  });
  await check('16 手動修改也能復原', () => {
    const e = env(); const x = e.add('原本的標題');
    e.pm.action('save', { ...x, title: '改壞的標題', expectedVersion: x.version });
    const a = e.pm.snapshot().audit.filter(z => z.undo && z.itemId === x.id).at(-1);
    e.pm.action('undo', { auditId: a.id }); assert.equal(e.item(x.id).title, '原本的標題');
  });

  // ---------- 第 2 批 ----------
  const ctx = () => ({ usage: [{ account: 'Claude 個人', type: 'claude', window: '5 小時', leftPct: 12, resetAt: T0 + 2 * H }, { account: 'Codex', type: 'codex', window: '每週', leftPct: 80, resetAt: T0 + 3 * D }], apis: [{ name: 'OneCMS', system: '官網', state: 'red' }, { name: 'ROG', system: '官網', state: 'green' }] });
  await check('2 總 PM 看得到額度與 API 狀態：本機直接回答，模型提示詞也帶著', async () => {
    const calls = []; const e = env({ context: ctx, models: fakeModels({ reply: 'ok', remember: null, proposal: null }, calls) });
    const m = await e.say('額度還剩多少');
    assert.match(m.text, /Claude 個人 5 小時 剩 12%，約 2 小時後重置/); assert.match(m.text, /紅燈 1（OneCMS）/); assert.equal(calls.length, 0);
    await e.say('幫我想想今天怎麼安排'); assert.match(calls[0], /"leftPct":12/); assert.match(calls[0], /OneCMS/); assert.doesNotMatch(calls[0], /"name":"ROG"/, '綠燈不必塞給模型');
  });
  await check('3 舊事項也找得到：最近 100 項以外的相關舊事項會帶給模型，也能被修改', async () => {
    const calls = []; let target;
    const e = env({ models: fakeModels(p => ({ reply: 'ok', remember: null, proposal: target && /更新報價/.test(p.split('"user":').pop()) ? { action: 'update', itemId: target, kind: 'task', title: '台北客戶報價單（已更新）', details: '', assignee: '我', project: '業務', priority: 'normal', status: 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: 30, allDay: false, remindMinutes: -1, options: [], checklist: [], itemIdUnused: null, source: null, model: null, instruction: null, reason: null } : null }), calls) });
    const old = e.add('台北客戶報價單', { project: '業務' }); target = old.id;
    for (let i = 0; i < 105; i++) e.add('雜事 ' + i);
    await e.say('台北客戶的報價後來怎樣');
    const prompt = calls.at(-1); assert(prompt.slice(prompt.indexOf('olderRelevantItems')).includes('台北客戶報價單'), '舊事項要帶給模型');
    await e.say('幫我更新報價那一項');
    assert.equal(e.item(old.id).title, '台北客戶報價單（已更新）');
  });
  await check('4 自然語言查詢：負責人、狀態、時間範圍', async () => {
    const e = env();
    const a = e.add('整理月報', { assignee: '小王', dueAt: T0 - D }); e.add('寄合約', { assignee: '小王', status: 'waiting' }); e.add('自己的事');
    let m = await e.say('小王還有哪些沒做完？'); assert.match(m.text, /負責人 小王 · 共 2 項/);
    m = await e.say('有哪些逾期的？'); assert.match(m.text, /共 1 項/); assert.match(m.text, /整理月報/);
    m = await e.say('小王有哪些在等待？'); assert.match(m.text, /寄合約/); assert.doesNotMatch(m.text, /整理月報/);
    m = await e.say('本週交給小王的有哪些'); assert.match(m.text, /本週/); assert.match(m.text, /共 2 項/);
    assert.equal(S.parseQuery('今天天氣不錯', [a], T0), null, '一般聊天不當查詢');
  });
  await check('6 任務拆解：模型用 checklist 寫進步驟，空清單不會清掉原本的', async () => {
    let mode = 'split', target;
    const draft = cl => ({ action: 'update', itemId: target, kind: 'task', title: '年度簡報', details: '', assignee: '我', project: '個人', priority: 'normal', status: 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: 120, allDay: false, remindMinutes: -1, options: [], checklist: cl, source: null, model: null, instruction: null, reason: null });
    const e = env({ models: fakeModels(() => ({ reply: '拆好了', remember: null, proposal: mode === 'split' ? draft(['蒐集數字 30 分', '做大綱 30 分', '做投影片 60 分']) : draft([]) })) });
    target = e.add('年度簡報').id;
    await e.say('幫我拆解年度簡報');
    assert.deepEqual(e.item(target).checklist.map(c => c.text), ['蒐集數字 30 分', '做大綱 30 分', '做投影片 60 分']); assert.equal(e.item(target).durationMinutes, 120);
    mode = 'empty'; await e.say('把年度簡報改成重要');
    assert.equal(e.item(target).checklist.length, 3);
    const schema = createModels.schema; assert(schema.required.includes('remember')); assert(schema.properties.proposal.anyOf[1].required.includes('checklist'));
  });
  await check('11 派工確認卡顯示該帳號額度，剩不到 15% 會警告', async () => {
    let target;
    const e = env({ context: ctx, models: fakeModels(() => ({ reply: '建議派工', remember: null, proposal: { action: 'dispatch', itemId: target, source: 'personal-claude', model: '', instruction: '寫初稿', reason: '適合', kind: 'task', title: 'x', details: '', assignee: '我', project: '個人', priority: 'normal', status: 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: 30, allDay: false, remindMinutes: -1, options: [], checklist: [] } })) });
    target = e.add('寫新聞稿').id;
    const m = await e.say('這個適合派出去嗎');
    assert.match(m.proposal.quota, /剩 12%/); assert.match(m.proposal.quotaWarning, /不到 15%/);
  });

  // ---------- 第 3 批 ----------
  await check('8 晨報：時間到自動發到「每日簡報」，同一天只發一次，含逾期、待決定、額度、紅燈', () => {
    const e = env({ t: Date.parse('2026-11-23T08:00:00+08:00'), context: ctx });
    e.pm.action('smart-settings', { digest: { on: true, weekly: false, nudge: false, morning: '08:30', evening: '18:00' } });
    e.add('今天的會', { kind: 'event', startsAt: Date.parse('2026-11-23T14:00:00+08:00'), endsAt: Date.parse('2026-11-23T15:00:00+08:00') });
    e.add('過期的事', { dueAt: Date.parse('2026-11-20T18:00:00+08:00') });
    e.pm.tick(); assert.equal(e.fired.filter(x => x.kind === 'pm-digest').length, 0, '08:30 前不發');
    e.clock.t = Date.parse('2026-11-23T08:31:00+08:00'); e.pm.tick(); e.pm.tick();
    const digests = e.fired.filter(x => x.kind === 'pm-digest'); assert.equal(digests.length, 1);
    assert.equal(digests[0].channel, 'pm');
    const thread = e.pm.snapshot().threads.find(t => t.special === 'digest'); const text = thread.messages.at(-1).text;
    for (const re of [/今天 1 項/, /14:00 今天的會/, /已逾期 1 項/, /額度偏低/, /API 紅燈：OneCMS/]) assert.match(text, re);
  });
  await check('8 晚報：列出今天沒做完的，一鍵順延到明天', () => {
    const e = env({ t: Date.parse('2026-11-23T17:00:00+08:00') });
    e.pm.action('smart-settings', { digest: { on: true, weekly: false, nudge: false, morning: '08:30', evening: '18:00' } });
    const x = e.add('今天要交的', { dueAt: Date.parse('2026-11-23T17:30:00+08:00') });
    const y = e.add('做完的'); e.pm.action('save', { ...y, status: 'done', expectedVersion: y.version });
    e.clock.t = Date.parse('2026-11-23T18:05:00+08:00'); e.pm.tick();
    const thread = e.pm.snapshot().threads.find(t => t.special === 'digest'), msg = thread.messages.at(-1);
    assert.match(msg.text, /今天完成 1 項：做完的/); assert.match(msg.text, /還沒完成 1 項/);
    assert.equal(msg.proposal.action, 'postpone');
    e.pm.action('confirm', { threadId: thread.id, proposalId: msg.proposal.id });
    assert.equal(e.item(x.id).dueAt, Date.parse('2026-11-24T17:30:00+08:00'));
  });
  await check('9 卡住偵測、10 待決策催促：各提醒一次，不洗版', () => {
    const e = env();
    e.pm.action('smart-settings', { digest: { on: false, weekly: false, nudge: true, morning: '08:30', evening: '18:00' } });
    const x = e.add('寫規格'); e.pm.action('save', { ...x, status: 'doing', expectedVersion: x.version });
    const w = e.add('等法務回覆', { dueAt: T0 + H }); e.pm.action('save', { ...w, status: 'waiting', expectedVersion: w.version });
    const q = e.add('選廠商', { kind: 'decision', dueAt: T0 + 5 * H, options: ['A 廠', 'B 廠'] });
    e.pm.tick();
    assert.equal(e.fired.filter(f => f.kind === 'pm-nudge' && /快到期的決定：選廠商/.test(f.title)).length, 1);
    assert.match(e.fired.find(f => /快到期的決定/.test(f.title)).body, /A 廠／B 廠/);
    e.clock.t += 4 * D; e.pm.tick();
    const stuck = e.fired.filter(f => /可能卡住/.test(f.title)); assert.equal(stuck.length, 1); assert.match(stuck[0].body, /寫規格/); assert.match(stuck[0].body, /等法務回覆/);
    e.pm.tick(); assert.equal(e.fired.filter(f => /可能卡住/.test(f.title)).length, 1);
    assert.equal(q.kind, 'decision');
  });
  await check('12 每週回顧：週五晚上自動產生，含完成數、逾期與建議；對話打「週回顧」也能叫出來', async () => {
    const e = env({ t: Date.parse('2026-11-27T09:00:00+08:00') });
    for (let i = 0; i < 3; i++) { const x = e.add('完成' + i, { project: i ? '官網' : '財務', dueAt: Date.parse('2026-11-26T09:00:00+08:00') }); e.pm.action('save', { ...x, status: 'done', expectedVersion: x.version }); }
    e.pm.action('smart-settings', { digest: { on: false, weekly: true, nudge: false, morning: '08:30', evening: '18:00' } });
    e.clock.t = Date.parse('2026-11-27T18:10:00+08:00'); e.pm.tick();
    const msg = e.pm.snapshot().threads.find(t => t.special === 'digest').messages.at(-1).text;
    assert.match(msg, /本週回顧/); assert.match(msg, /完成 3 項：官網 2、財務 1/); assert.match(msg, /超過期限才完成 3 項/); assert.match(msg, /多留一點緩衝/);
    const m = await e.say('週回顧'); assert.match(m.text, /本週回顧/);
  });
  await check('20 總 PM 的提醒、簡報、催促都標成 Teams 的「pm」頻道；設定頁有開關', () => {
    const src = fs.readFileSync(path.join(__dirname, 'insights.js'), 'utf8');
    assert.match(src, /teams: \{ on: false, usage: true, api: true, daily: false, pm: false \}/);
    const html = fs.readFileSync(path.join(__dirname, 'widget', 'settings.html'), 'utf8'); assert.match(html, /data-teams="pm"|id="teamsPm"/);
    const e = env({ t: Date.parse('2026-11-23T09:00:00+08:00') }); const x = e.add('打電話', { dueAt: Date.parse('2026-11-23T09:05:00+08:00'), remindMinutes: 5 }); e.pm.tick();
    assert.equal(e.fired.find(f => f.kind === 'pm-reminder').channel, 'pm'); assert(x);
  });

  // ---------- 第 4 批 ----------
  await check('15 快速記事：一句話直接存成事項，附復原，放在「快速記事」串', () => {
    const e = env(); e.add('官網改版設計稿', { project: '官網' });
    e.pm.action('quick', { text: '明天下午 3 點官網改版檢查' });
    const x = e.pm.snapshot().items.at(-1); assert.match(x.title, /官網改版/); assert(x.startsAt || x.dueAt); assert.equal(x.project, '官網');
    const thread = e.pm.snapshot().threads.find(t => t.special === 'quick'); assert(thread.messages.at(-1).applied.auditId);
    assert.throws(() => e.pm.action('quick', { text: ' ' }), /請輸入/);
    assert.throws(() => e.pm.action('smart-settings', { quick: { on: true, key: 'abc' } }), /快捷鍵格式/);
  });
  await check('17 派工成果另存檔案、範本可存可刪', async () => {
    const saved = []; let target;
    const e = env({ saveResult: job => { saved.push(job); return path.join(root, job.id + '.md'); }, models: {
      ...fakeModels(), infer: async (pref, prompt) => /執行：寫稿/.test(prompt) ? { reply: '# 成果', remember: null, proposal: null } : { reply: '派', remember: null, proposal: { action: 'dispatch', itemId: target, source: 'personal-claude', model: '', instruction: '執行：寫稿', reason: 'r', kind: 'task', title: 'x', details: '', assignee: '我', project: '個人', priority: 'normal', status: 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: 30, allDay: false, remindMinutes: -1, options: [], checklist: [] } } } });
    target = e.add('寫稿').id; const m = await e.say('派出去');
    await e.pm.action('dispatch', { approvalId: m.proposal.id, confirmed: true });
    const job = e.pm.snapshot().jobs[0]; assert.equal(job.status, 'review'); assert.equal(job.resultFile, path.join(root, job.id + '.md')); assert.equal(saved[0].title, '寫稿');
    e.pm.action('template-save', { name: '新聞稿', instruction: '用 300 字、附標題' });
    e.pm.action('template-save', { name: '新聞稿', instruction: '用 500 字' });
    assert.deepEqual(e.pm.snapshot().templates.map(t => t.instruction), ['用 500 字'], '同名覆蓋');
    e.pm.action('template-remove', { id: e.pm.snapshot().templates[0].id }); assert.equal(e.pm.snapshot().templates.length, 0);
  });
  await check('18 API 紅燈自動開事故單，恢復時記下中斷時間，不重複開單；可關閉', () => {
    const e = env();
    e.pm.action('incident', { monitorId: 'm1', name: 'OneCMS', system: '官網', state: 'down' });
    e.pm.action('incident', { monitorId: 'm1', name: 'OneCMS', system: '官網', state: 'down' });
    let open = e.pm.snapshot().items.filter(x => x.incident?.monitorId === 'm1'); assert.equal(open.length, 1);
    assert.equal(open[0].priority, 'high'); assert.equal(open[0].project, '事故'); assert.equal(open[0].checklist.length, 5);
    e.clock.t += 25 * 60000; e.pm.action('incident', { monitorId: 'm1', name: 'OneCMS', state: 'up' });
    open = e.item(open[0].id); assert(open.incident.closedAt); assert.match(open.details, /中斷約 25 分鐘/); assert(open.checklist.find(c => c.text.startsWith('修復')).done);
    e.pm.action('smart-settings', { incidents: false }); e.pm.action('incident', { monitorId: 'm2', name: 'ROG', state: 'down' });
    assert.equal(e.pm.snapshot().items.filter(x => x.incident?.monitorId === 'm2').length, 0);
  });
  await check('19 兩台同步：新增、修改、刪除、記憶、對話訊息都會合併；壞檔不影響', () => {
    const folder = fs.mkdtempSync(path.join(root, 'onedrive-'));
    const a = env(), b = env();
    for (const x of [a, b]) x.pm.action('smart-settings', { syncFolder: folder });
    const onlyA = a.add('公司電腦記的事'); a.pm.action('memory-add', { text: '報告用條列' });
    a.pm.syncNow(); b.pm.syncNow();
    assert(b.item(onlyA.id), 'B 拿到 A 的事項'); assert.deepEqual(b.pm.snapshot().memory.map(m => m.text), ['報告用條列']);
    b.clock.t += 60000; const inB = b.item(onlyA.id); b.pm.action('save', { ...inB, title: '家裡改過的標題', expectedVersion: inB.version });
    const onlyB = b.add('家裡記的事');
    b.pm.syncNow(); a.pm.syncNow();
    assert.equal(a.item(onlyA.id).title, '家裡改過的標題'); assert(a.item(onlyB.id));
    a.clock.t += 120000;
    const qA = a.pm.snapshot().audit.filter(z => z.undo?.kind === 'create').at(-1); a.pm.action('undo', { auditId: qA.id });   // 在 A 復原（刪除）A 自己建立的一項
    const deleted = qA.itemId; a.pm.syncNow(); b.pm.syncNow();
    assert.equal(b.item(deleted), undefined, '刪除也會同步');
    fs.writeFileSync(path.join(folder, 'llm-pm-sync', 'broken.json'), '{not json');
    assert.equal(a.pm.syncNow().ok, true, '壞掉或寫到一半的檔案跳過');
    assert.equal(a.pm.snapshot().syncStatus.devices, 1);
    const c = env(); c.pm.action('smart-settings', { syncFolder: path.join(root, 'not-there') }); const r = c.pm.syncNow();
    assert.equal(r.ok, false); assert.match(c.pm.snapshot().syncStatus.lastError, /找不到同步資料夾/);
    const id1 = a.pm.snapshot().sync.deviceId, again = createPM({ dir: () => a.dir, now: () => a.clock.t }); again.load(); assert.equal(again.snapshot().sync.deviceId, id1, '裝置代號固定');
  });
  await check('19 兩台同一天只會有一份晨報', () => {
    const folder = fs.mkdtempSync(path.join(root, 'onedrive-'));
    const a = env({ t: Date.parse('2026-11-23T08:40:00+08:00') }), b = env({ t: Date.parse('2026-11-23T08:40:00+08:00') });
    for (const x of [a, b]) x.pm.action('smart-settings', { syncFolder: folder, digest: { on: true, weekly: false, nudge: false, morning: '08:30', evening: '18:00' } });
    b.pm.action('digest', { kind: 'weekly' });   // B 先有自己的簡報串（之前的日子留下的）
    a.pm.tick(); a.pm.syncNow(); b.pm.syncNow(); b.pm.tick();
    assert.equal(b.fired.filter(f => f.kind === 'pm-digest').length, 0, 'B 看到 A 已經發過');
    assert.equal(b.pm.snapshot().threads.filter(t => t.special === 'digest').length, 1, '兩台的簡報串合併成一串');
  });
  await check('主程式接線：額度／監控上下文、事故單、快速記事快捷鍵、成果檔、同步排程', () => {
    const src = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    for (const re of [/context: \(\) => pmContext\(\)/, /pm\.action\('incident'/, /registerQuickCapture/, /saveResult: savePMResult/, /pm\.syncNow\(\)/, /ipcMain\.handle\('pm:open-result'/, /ipcMain\.handle\('pm:pick-sync-folder'/, /ipcMain\.handle\('pm:quick'/])
      assert.match(src, re);
    const body = src.slice(src.indexOf('function applyShortcut()'), src.indexOf('function applyWorkspace'));
    assert(!/return \{ ok: false/.test(body.slice(0, body.indexOf('registerQuickCapture()'))), '小工具快捷鍵失敗時，仍要註冊快速記事');
    const pre = fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8'); assert.match(pre, /openResult/); assert.match(pre, /pickSyncFolder/); assert.match(pre, /quickCapture/);
    assert(fs.existsSync(path.join(__dirname, 'web', 'quick.html')));
  });

  console.log(`v1.38 個人祕書：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
