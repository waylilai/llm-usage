// 個人登入判斷：卡在哪一關、怎麼解，以及「仍要使用」的放行行為。
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createModels = require('./pm-models');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-login-test-'));
let count = 0;
const check = (name, fn) => { fn(); count++; console.log('✓', name); };

// claudeOut：claude auth status 的回應；codexOut：codex login status 的回應；authFile：~/.codex/auth.json
function build({ claudeOut = { code: 0, stdout: '{}' }, codexOut = { code: 0, stdout: 'Method: ChatGPT OAuth' }, authFile = null, allow = false, missing = [] } = {}) {
  const calls = [];
  const models = createModels({
    dir: () => root, accounts: () => [],
    env: {}, policy: () => ({ allowManagedPlans: allow }),
    find: name => missing.includes(name) ? null : name,
    read: file => { if (file.endsWith('auth.json') && authFile) return authFile; throw Error('no file'); },
    run: async (file, args) => { calls.push({ file, args }); return file === 'claude' ? claudeOut : codexOut; }
  });
  return { models, calls, of: id => models.list().find(x => x.id === id) };
}
const jwt = payload => 'x.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.x';
const chatgpt = (plan, email = 'me@example.test') => ({ auth_mode: 'chatgpt', tokens: { id_token: jwt({ email, 'https://api.openai.com/auth': { chatgpt_plan_type: plan } }) } });

async function test() {
  // 這一條是這次的回歸測試：claude auth status 本來就輸出 JSON，多傳 --json 是未定義的旗標
  let f = build({ claudeOut: { code: 0, stdout: JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', email: 'me@example.test' }) } });
  await f.models.refresh(true);
  check('只呼叫 claude auth status，不加未定義的旗標', () => {
    const call = f.calls.find(c => c.file === 'claude');
    assert.deepEqual(call.args, ['auth', 'status']);
  });
  check('個人訂閱登入成功時可用', () => {
    const s = f.of('personal-claude');
    assert.equal(s.ready, true); assert.equal(s.email, 'me@example.test'); assert.equal(s.diag.reason, null);
  });

  f = build({ missing: ['claude'] }); await f.models.refresh(true);
  check('沒安裝命令列時說是沒安裝，不說成未登入', () => {
    const s = f.of('personal-claude');
    assert.equal(s.ready, false); assert.equal(s.diag.reason, 'no-cli'); assert.match(s.diag.fix, /還沒裝/);
  });

  f = build({ claudeOut: { code: 1, stdout: '', stderr: 'Not logged in' } }); await f.models.refresh(true);
  check('命令列回報未登入時給出登入指令', () => {
    const s = f.of('personal-claude');
    assert.equal(s.diag.reason, 'not-logged-in'); assert.match(s.diag.fix, /claude auth login/);
  });

  // 登入成功但命令列沒有回報方案：舊版會因為方案不在白名單而永遠判成未登入
  f = build({ claudeOut: { code: 0, stdout: JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'me@example.test' }) } });
  await f.models.refresh(true);
  check('沒有回報方案時仍可用，只標記方案未知', () => {
    const s = f.of('personal-claude');
    assert.equal(s.ready, true);
    assert.equal(s.diag.steps.find(x => x.key === 'plan').state, 'warn');
  });

  // 公司／團隊方案：預設擋下，但說得出是哪個方案；同意後放行
  const enterprise = { code: 0, stdout: JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'enterprise', email: 'me@corp.test' }) };
  f = build({ claudeOut: enterprise }); await f.models.refresh(true);
  check('非個人方案預設擋下並說出實際方案', () => {
    const s = f.of('personal-claude');
    assert.equal(s.ready, false); assert.equal(s.diag.reason, 'managed-plan');
    assert.match(s.diag.steps.find(x => x.key === 'plan').detail, /enterprise/);
  });
  f = build({ claudeOut: enterprise, allow: true }); await f.models.refresh(true);
  check('使用者同意後，非個人方案可用', () => assert.equal(f.of('personal-claude').ready, true));

  // API 金鑰會另外計費，和「未登入」要分開講
  const apiKey = { code: 0, stdout: JSON.stringify({ loggedIn: true, authMethod: 'api_key', email: 'me@example.test' }) };
  f = build({ claudeOut: apiKey }); await f.models.refresh(true);
  check('API 金鑰登入被擋下，理由是計費而不是未登入', () => {
    const s = f.of('personal-claude');
    assert.equal(s.diag.reason, 'billed-auth'); assert.match(s.diag.steps.find(x => x.key === 'auth').detail, /計費/);
  });
  f = build({ claudeOut: apiKey, allow: true }); await f.models.refresh(true);
  check('同意後 API 金鑰登入可用', () => assert.equal(f.of('personal-claude').ready, true));

  // Codex
  f = build({ authFile: chatgpt('plus') }); await f.models.refresh(true);
  check('Codex 個人方案可用', () => { const s = f.of('personal-codex'); assert.equal(s.ready, true); assert.equal(s.email, 'me@example.test'); });
  f = build({ authFile: chatgpt('business') }); await f.models.refresh(true);
  check('Codex 企業方案預設擋下', () => assert.equal(f.of('personal-codex').diag.reason, 'managed-plan'));
  f = build({ authFile: chatgpt('business'), allow: true }); await f.models.refresh(true);
  check('Codex 企業方案同意後可用', () => assert.equal(f.of('personal-codex').ready, true));
  f = build({ codexOut: { code: 0, stdout: 'Method: API key' } }); await f.models.refresh(true);
  check('Codex 用 API 金鑰時說明計費問題', () => assert.equal(f.of('personal-codex').diag.reason, 'billed-auth'));
  f = build({ authFile: { auth_mode: 'apikey' } }); await f.models.refresh(true);
  check('Codex 登入資料不是 ChatGPT 時說得出原因', () => {
    const s = f.of('personal-codex');
    assert.equal(s.diag.reason, 'no-identity'); assert.match(s.diag.steps.find(x => x.key === 'identity').detail, /apikey/);
  });

  // 命令列輸出會顯示在畫面上，不可以把憑證一起顯示出去
  f = build({ claudeOut: { code: 1, stdout: '', stderr: 'token sk-ant-abcdefghijklmnop expired' } }); await f.models.refresh(true);
  check('診斷訊息會遮掉看起來像金鑰的字串', () => {
    const detail = f.of('personal-claude').diag.steps.find(x => x.key === 'login').detail;
    assert(!detail.includes('sk-ant-abcdefghijklmnop'), detail); assert.match(detail, /已隱藏/);
  });

  // 沒有可用登入時，錯誤訊息要帶著解法，不是只說「沒有登入」
  f = build({ claudeOut: enterprise, authFile: chatgpt('business') }); await f.models.refresh(true);
  await assert.rejects(() => f.models.infer({ source: 'auto' }, 'hi'), e => /仍要使用|公司/.test(e.message));
  check('無可用登入時的錯誤訊息包含解法', () => assert.equal(f.models.selection({ source: 'auto' }).mode, 'unavailable'));

  console.log(`PM 登入判斷：${count} 項檢查通過`);
}
test().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
