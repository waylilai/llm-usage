// 總 PM 一個輸入框：模型自己判斷該聊還是該動手；動手之後要能復原；派工預設仍先問。
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createPM = require('./pm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-auto-'));
let count = 0;
const check = (name, fn) => { fn(); count++; console.log('✓', name); };
const lastMsg = pm => pm.snapshot().threads[0].messages.at(-1);
const draft = extra => ({ action: 'create', kind: 'task', title: '整理報價表', details: '', assignee: '我', project: '個人',
  priority: 'normal', status: 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: 30, allDay: false,
  remindMinutes: -1, options: [], itemId: null, source: null, model: null, instruction: null, reason: null, ...extra });

function modelPM(script, automation) {
  const dir = fs.mkdtempSync(path.join(root, 'm-')); const prompts = [];
  const models = {
    list: () => [{ id: 'personal-claude', ready: true, name: 'Claude', models: [] }],
    selection: () => ({ mode: 'model', source: { id: 'personal-claude', email: 'a@test' }, sources: [] }),
    infer: async (pref, prompt) => { prompts.push(prompt); const next = script.shift(); return typeof next === 'function' ? next(pm) : next; }
  };
  let pm; pm = createPM({ dir: () => dir, models }); pm.load();
  if (automation) pm.action('automation', automation);
  pm.action('thread');
  return { pm, prompts, threadId: pm.snapshot().threads[0].id };
}

async function test() {
  // 預設：事項直接做掉、派工先問
  let m = modelPM([{ reply: '好，記下來了。', proposal: draft() }]);
  check('預設設定是事項自動套用、派工先問', () => assert.deepEqual(m.pm.snapshot().automation, { apply: true, dispatch: false }));
  await m.pm.action('chat', { threadId: m.threadId, text: '幫我記一下要整理報價表' });
  check('要我記的時候直接存入，不再丟草稿要人按確認', () => {
    const items = m.pm.snapshot().items;
    assert.equal(items.length, 1); assert.equal(items[0].title, '整理報價表');
    assert(lastMsg(m.pm).applied, '訊息要帶著復原用的 audit id');
    assert.equal(lastMsg(m.pm).proposal.confirmed, true);
  });
  check('提示詞讓模型自己判斷，而不是每次都記或每次都問', () => {
    assert.match(m.prompts[0], /你自己判斷這一輪該不該動手/);
    assert.match(m.prompts[0], /會直接套用並顯示復原按鈕/);
  });

  // 復原
  const auditId = lastMsg(m.pm).applied.auditId;
  m.pm.action('undo', { auditId });
  check('復原會把剛剛建立的事項拿掉', () => assert.equal(m.pm.snapshot().items.length, 0));
  assert.throws(() => m.pm.action('undo', { auditId }), /沒有可以復原/);
  check('同一個復原點不能用第二次', () => true);

  // 修改既有事項：自動套用之後，復原要回到原本的內容
  m = modelPM([
    { reply: '記下來了', proposal: draft() },
    pm => ({ reply: '改成加急了', proposal: draft({ action: 'update', itemId: pm.snapshot().items[0].id, title: '整理報價表（加急）', priority: 'high' }) })
  ]);
  await m.pm.action('chat', { threadId: m.threadId, text: '記一下整理報價表' });
  await m.pm.action('chat', { threadId: m.threadId, text: '那件事改成加急' });
  check('要我改的時候直接改掉', () => {
    const it = m.pm.snapshot().items[0];
    assert.equal(it.title, '整理報價表（加急）'); assert.equal(it.priority, 'high');
    assert.equal(m.pm.snapshot().items.length, 1, '是修改不是又開一筆');
  });
  m.pm.action('undo', { auditId: lastMsg(m.pm).applied.auditId });
  check('復原會回到修改前的內容，而不是把事項刪掉', () => {
    const it = m.pm.snapshot().items[0];
    assert.equal(m.pm.snapshot().items.length, 1);
    assert.equal(it.title, '整理報價表'); assert.equal(it.priority, 'normal');
  });

  // 只是在想事情 → 模型回 null，什麼都不會被記下來
  m = modelPM([{ reply: '你比較在意哪一點？', proposal: null }]);
  await m.pm.action('chat', { threadId: m.threadId, text: '我在想週會要不要改線上' });
  check('純聊天不會留下任何事項', () => {
    assert.equal(m.pm.snapshot().items.length, 0);
    assert.equal(lastMsg(m.pm).proposal, undefined);
    assert.equal(lastMsg(m.pm).applied, undefined);
  });

  // 關掉自動套用 → 回到先確認
  m = modelPM([{ reply: '這樣可以嗎？', proposal: draft() }], { apply: false, dispatch: false });
  await m.pm.action('chat', { threadId: m.threadId, text: '記一下' });
  check('關掉自動套用時改回先給草稿確認', () => {
    assert.equal(m.pm.snapshot().items.length, 0);
    assert.equal(lastMsg(m.pm).proposal.confirmed, false);
    assert.equal(lastMsg(m.pm).applied, undefined);
    assert.match(m.prompts[0], /先給使用者確認後才寫入/);
  });
  const proposalId = lastMsg(m.pm).proposal.id;
  m.pm.action('confirm', { threadId: m.threadId, proposalId });
  check('草稿確認後照樣存入', () => assert.equal(m.pm.snapshot().items.length, 1));

  // 自動套用失敗（例如版本對不上）不可以讓整輪對話消失
  m = modelPM([{ reply: '改好了', proposal: draft({ action: 'update', itemId: 'not-exist' }) }]);
  await assert.rejects(() => m.pm.action('chat', { threadId: m.threadId, text: '改一下' }));
  check('模型引用不存在的事項時整輪拒絕，不會亂寫', () => assert.equal(m.pm.snapshot().items.length, 0));

  // ---- 派工 ----
  // 預設先問：模型提出派工建議時只出確認卡，不會自己跑
  function dispatchPM(automation) {
    const dir = fs.mkdtempSync(path.join(root, 'd-'));
    let ran = 0, raw = null, pm;
    const models = {
      list: () => [{ id: 'personal-claude', name: 'Claude', email: 'a@test', ready: true, models: [] }],
      selection: () => ({ mode: 'model', source: { id: 'personal-claude', email: 'a@test' }, sources: [] }),
      infer: async (pref, prompt) => {
        // 派工真正執行時，instruction 會被送進來；此時回報工作結果
        if (/整理成三段/.test(prompt)) { ran++; return { reply: '跑完了', proposal: null }; }
        if (raw) return { reply: '要不要我丟給模型跑？', proposal: raw };
        return { reply: '記下來了', proposal: draft() };
      }
    };
    pm = createPM({ dir: () => dir, models }); pm.load();
    pm.action('automation', automation); pm.action('thread');
    const threadId = pm.snapshot().threads[0].id;
    return { pm, threadId, setDispatch: v => { raw = v; }, ran: () => ran };
  }
  let d = dispatchPM({ apply: true, dispatch: false });
  await d.pm.action('chat', { threadId: d.threadId, text: '記一下整理報價表' });
  let task = d.pm.snapshot().items[0];
  d.setDispatch({ action: 'dispatch', itemId: task.id, source: 'personal-claude', model: 'sonnet', instruction: '整理成三段', reason: '文字整理' });
  await d.pm.action('chat', { threadId: d.threadId, text: '這件事你幫我做' });
  check('派工預設只出確認卡，不會自己開跑', () => {
    const p = lastMsg(d.pm).proposal;
    assert.equal(p.action, 'dispatch'); assert.equal(p.status, 'pending');
    assert.equal(d.pm.snapshot().jobs.length, 0);
  });

  // 打開自動派工：同一個情境就直接執行
  d = dispatchPM({ apply: true, dispatch: true });
  await d.pm.action('chat', { threadId: d.threadId, text: '記一下整理報價表' });
  task = d.pm.snapshot().items[0];
  d.setDispatch({ action: 'dispatch', itemId: task.id, source: 'personal-claude', model: 'sonnet', instruction: '整理成三段', reason: '文字整理' });
  await d.pm.action('chat', { threadId: d.threadId, text: '這件事你幫我做' });
  await new Promise(r => setTimeout(r, 10));
  check('打開自動派工後，同樣的建議會直接執行', () => {
    const jobs = d.pm.snapshot().jobs;
    assert.equal(jobs.length, 1, '應該要產生一筆工作');
    assert.equal(lastMsg(d.pm).proposal === undefined || lastMsg(d.pm).proposal.status !== 'pending', true);
  });

  console.log(`總 PM 自動化：${count} 項檢查通過`);
}
test().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
