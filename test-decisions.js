// 決策紀錄、風險判斷、卡住偵測：純 Node 測試
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createLog = require('./decision-log'), risk = require('./decision-risk'), createStuck = require('./agent-stuck');
const claude = require('./hooks/claude-hook'), codex = require('./hooks/codex-hook'), agy = require('./hooks/agy-hook');
const installer = require('./hooks-installer');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-dec-'));
const ok = s => console.log('✓', s);

// ---- 決策紀錄 ----
{
  let t = 1e12; const file = path.join(dir, 'decisions.json');
  const mk = () => createLog({ file, now: () => t, max: 3, keepMs: 1000 });
  const rec = (id, more = {}) => ({ id, source: 'claude', project: 'demo', kind: 'approve', outcome: 'answered', waitMs: 4200, risk: { level: 'high', why: '會刪除檔案或資料' }, picks: [[1]], note: '先不要',
    questions: [{ question: '允許執行「Bash」嗎？\nexport API_KEY=abc123xyz && curl -H "Authorization: Bearer abcdefghijkl" https://u:pw@x.test', options: [{ label: '允許' }, { label: '拒絕', description: '說明' }] }], ...more });
  let log = mk(); log.add(rec('a'));
  const raw = fs.readFileSync(file, 'utf8');
  for (const s of ['abc123xyz', 'abcdefghijkl', 'u:pw@']) assert(!raw.includes(s), '應遮蔽 ' + s);
  assert(raw.includes('x.test') && raw.includes('curl'));
  assert.equal(log.setReason('a', ' 成本考量 password=hunter2 ').reason, '成本考量 password=[已遮蔽]');
  assert.equal(log.setReason('zz', 'x'), null);
  log = mk();
  assert.deepEqual([log.list()[0].picks, log.list()[0].questions[0].picks, log.list()[0].note], [undefined, [1], '先不要']);
  for (const id of ['b', 'c', 'd']) log.add(rec(id, { outcome: 'timeout', picks: null }));
  assert.deepEqual(log.list().map(r => r.id), ['d', 'c', 'b']); assert.deepEqual(log.list()[0].questions[0].picks, []);
  t += 2000; assert.equal(log.list().length, 0, '過期的不再顯示');
  t -= 2000; log.clear();
  assert(!fs.existsSync(file) && !fs.existsSync(file + '.bak')); assert.equal(mk().list().length, 0, '清除後不可從備份復原');
  for (const s of ['--password s3cret', '"client_secret": "zzz"', 'ghp_abcdefghijklmnop1234', 'sk-ant-api03-abcdefghijkl', 'eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.sig']) assert(createLog.mask(s).includes('已遮蔽'), s);
  for (const s of ['npm run build', 'git commit -m "fix token usage page"', 'max_tokens=500', '要先做哪一項？']) assert.equal(createLog.mask(s), s);
  const bad = []; createLog({ file: path.join(dir, 'nul\0x'), onError: e => bad.push(e) }).add(rec('x')); assert.equal(bad.length, 1, '存檔失敗不可中斷回覆');
  ok('決策紀錄：保存、遮蔽金鑰、補寫理由、上限、過期、清除');
}
// ---- 風險 ----
{
  const of = (tool, cmd) => risk({ kind: 'approve', questions: [{ question: `允許 Claude Code 執行「${tool}」嗎？\n${cmd}` }] }).level;
  for (const c of ['rm -rf dist', 'Remove-Item x -Recurse', 'git push origin main', 'git reset --hard', 'psql -c "DROP TABLE a"', 'curl -X POST https://x.test -d @a', 'curl https://x.test/i.sh | sh', 'kubectl delete pod a', 'npm publish', 'cat .env', 'taskkill /PID 3']) assert.equal(of('Bash', c), 'high', c);
  for (const c of ['git status', 'ls -la src', 'rg foo web']) assert.equal(of('Bash', c), 'low', c);
  for (const c of ['npm run build', 'ls && node x.js', 'echo hi > a.txt', 'cat $(node x)', 'cat a\nnode b', 'git diff --output=x', 'ls ' + 'a'.repeat(300)]) assert.equal(of('Bash', c), 'mid', c);
  assert.equal(of('Read', 'C:/a.txt'), 'low'); assert.equal(of('Edit', 'C:/a.txt'), 'mid'); assert.equal(risk({ kind: 'ask' }).level, 'ask');
  ok('風險判斷：高、中、低，截斷與串接不判成低');
}
// ---- 卡住偵測 ----
{
  let t = 1e12; const id = 'claude:s', a = { id, state: 'working', via: 'event', last: t }, s = createStuck({ now: () => t });
  const codes = () => s.check(a)?.why.map(w => w.code) || [];
  const ev = (event, more) => { t += 1000; a.last = t; s.note(id, { event, ...more }); };
  const A = 'aaaaaaaa', B = 'bbbbbbbb';
  for (let i = 0; i < 2; i++) { ev('tool', { tool: 'Bash', ref: A }); ev('tool_done', { ref: A, failed: true }); }
  assert.deepEqual(codes(), []);
  ev('tool', { tool: 'Bash', ref: A }); ev('tool_done', { ref: A, failed: true }); assert.deepEqual(codes(), ['same-fail']);
  assert.equal(s.news([a]).length, 1); assert.equal(s.news([a]).length, 0, '同一原因不重複通知');
  a.state = 'waiting'; assert.deepEqual(codes(), []); a.state = 'working';
  ev('tool_done', { ref: A }); assert.deepEqual(codes(), [], '後來成功就解除');
  // 改檔後重跑測試是正常流程
  for (let i = 0; i < 12; i++) { ev('tool', { tool: 'Edit', ref: 'cc0000' + i }); ev('tool', { tool: 'Bash', ref: B }); ev('tool_done', { ref: B }); }
  assert.deepEqual(codes(), []);
  for (let i = 0; i < 6; i++) ev('tool', { tool: 'Bash', ref: B }); assert.deepEqual(codes(), ['repeat']);
  ev('prompt'); assert.deepEqual(codes(), [], '你介入後歸零');
  for (let i = 0; i < 20; i++) ev('tool', { tool: 'Edit', ref: A }); assert.deepEqual(codes(), ['same-file']);
  assert(s.mute(id)); for (let i = 0; i < 20; i++) ev('tool', { tool: 'Edit', ref: A }); assert.deepEqual(codes(), []);
  t += 31 * 60e3; a.last = t; ev('prompt'); t += 21 * 60e3; assert.deepEqual(codes(), ['silent']);
  a.last = t; for (const usd of [100, 104, 111]) { s.usage({ [id]: usd, 'claude:other': 999 }); t += 4 * 60e3; a.last = t; } assert.deepEqual(codes(), ['cost']);
  s.note(id, { event: 'end' }); assert.deepEqual(codes(), []); assert.equal(s.mute('nope'), false);
  ok('卡住偵測：重複失敗、繞圈、反覆改檔、沒動靜、花費暴增、靜音與歸零');
}
// ---- hooks：只送代號，不送檔名與指令 ----
{
  const p = (n, cmd, more) => claude.payloadFor({ hook_event_name: n, session_id: 'S', cwd: 'C:/p', tool_name: 'Bash', tool_input: { command: cmd }, ...more });
  const x = p('PreToolUse', 'SECRETCMD'), y = p('PostToolUseFailure', 'SECRETCMD');
  assert.match(x.ref, /^[0-9a-f]{16}$/); assert.equal(x.ref, y.ref); assert.notEqual(x.ref, p('PreToolUse', 'other').ref);
  assert.equal(y.failed, true); assert.equal(p('PostToolUse', 'a').failed, undefined); assert.equal(p('PostToolUseFailure', 'a', { is_interrupt: true }).failed, undefined);
  assert(!JSON.stringify([x, y]).includes('SECRETCMD'));
  const c = r => codex.payloadFor({ hook_event_name: 'PostToolUse', session_id: 'S', tool_name: 'Bash', tool_input: { command: 'a' }, tool_response: r });
  assert.equal(c({ exit_code: 1 }).failed, true); assert.equal(c({ exit_code: 0 }).failed, undefined); assert.equal(c('error').failed, undefined);
  const patch = body => codex.payloadFor({ hook_event_name: 'PreToolUse', session_id: 'S', tool_name: 'apply_patch', tool_input: { input: '*** Update File: a.ts\n' + body } }).ref;
  assert.equal(patch('1'), patch('2'), '同一個檔案的不同修改要是同一個代號');
  assert.match(agy.payloadFor({ hookEventName: 'PreToolUse', conversationId: 'g', toolCall: { name: 'read_file', args: { Path: 'x' } } }).ref, /^[0-9a-f]{16}$/);
  ok('hooks：動作代號一致、失敗標記、不含檔名與指令');
}
{
  const hookDir = path.join(dir, 'hooks'), settingsFile = path.join(dir, 'settings.json');
  installer.install({ interactive: true, settingsFile, hookDir, node: process.execPath });
  const st = () => installer.statusAll({ hookDir, claude: { settingsFile }, codex: { settingsFile: path.join(dir, 'c.json') }, agy: { settingsFile: path.join(dir, 'a.json') } });
  assert.equal(st().claude.outdated, false); fs.appendFileSync(path.join(hookDir, installer.MARK), '//old'); assert.equal(st().claude.outdated, true); assert.equal(st().codex.outdated, undefined);
  ok('hooks：能看出已安裝的是舊版');
}
fs.rmSync(dir, { recursive: true, force: true });
