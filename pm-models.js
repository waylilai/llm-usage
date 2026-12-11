// Personal subscription adapters. Browser quota sessions are never used as inference credentials.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const nullable = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const properties = {
  action: { type: 'string', enum: ['create', 'update', 'dispatch'] }, itemId: nullable,
  source: nullable, model: nullable, instruction: nullable, reason: nullable,
  kind: { type: 'string', enum: ['task', 'event', 'note', 'decision'] }, title: { type: 'string' }, details: { type: 'string' },
  assignee: { type: 'string' }, project: { type: 'string' }, priority: { type: 'string', enum: ['high', 'normal', 'low'] }, status: { type: 'string', enum: ['todo', 'doing', 'waiting', 'done'] },
  startsAt: nullable, endsAt: nullable, dueAt: nullable, durationMinutes: { type: 'integer', minimum: 5, maximum: 480 },
  allDay: { type: 'boolean' }, remindMinutes: { type: 'integer', enum: [-1, 0, 5, 10, 15, 30, 60, 1440] }, options: { type: 'array', items: { type: 'string' }, maxItems: 5 },
  checklist: { type: 'array', items: { type: 'string' }, maxItems: 30 }
};
const schema = { type: 'object', additionalProperties: false, properties: { reply: { type: 'string' }, remember: { type: ['string', 'null'] }, proposal: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) }] } }, required: ['reply', 'remember', 'proposal'] };
function personalEnv(env = process.env) {
  const out = { ...env };
  for (const key of Object.keys(out)) if (/^(ANTHROPIC_|OPENAI_|AZURE_OPENAI_|CLAUDE_CODE_USE_|CLAUDE_CODE_OAUTH_TOKEN$|CODEX_API_KEY$|GEMINI_API_KEY$|GOOGLE_API_KEY$|GOOGLE_GENAI_|GOOGLE_APPLICATION_CREDENTIALS$|GOOGLE_CLOUD_PROJECT$|VERTEX)/i.test(key)) delete out[key];
  return out;
}
// npm 在 Windows 裝的 claude.cmd／codex.cmd 只是轉呼叫 node 腳本的小檔。
// 不經過 cmd.exe（參數裡有 JSON，交給 cmd 轉義很容易出錯），直接找出背後的腳本，用本程式內建的 Node 執行。
function shimScript(file) {
  if (!/\.cmd$/i.test(file)) return null;
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const m = text.match(/"%~?dp0%?\\([^"%]+?\.(?:c|m)?js)"/i);
  if (!m) return null;
  const script = path.join(path.dirname(file), ...m[1].split(/[\\/]+/));
  try { return fs.statSync(script).isFile() ? script : null; } catch { return null; }
}
function launch(file, args, env) {
  const script = shimScript(file);
  if (script) return { command: process.execPath, args: [script, ...args], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } };
  return { command: file, args, env };
}
function killTree(child) {
  try {
    if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
    else child.kill();
  } catch {}
}
function execute(file, args, { cwd, env, input = '', timeout = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    let stdout = '', stderr = '', settled = false;
    const target = launch(file, args, env);
    const child = spawn(target.command, target.args, { cwd, env: target.env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve(value); };
    const timer = setTimeout(() => { killTree(child); finish(new Error('模型回覆逾時（' + Math.round(timeout / 1000) + ' 秒），沒有切換其他帳號；請稍後再試')); }, timeout);
    child.on('error', () => finish(new Error('無法啟動模型命令列，請確認已安裝並登入')));
    child.stdout.on('data', chunk => { stdout += chunk.toString(); if (Buffer.byteLength(stdout) > 2 * 1024 * 1024) { killTree(child); finish(new Error('模型回覆超過大小限制')); } });
    child.stderr.on('data', chunk => { if (stderr.length < 20000) stderr += chunk.toString(); });
    child.stdin.on('error', () => {});
    child.on('close', code => finish(null, { code, stdout, stderr }));
    child.stdin.end(input);
  });
}
function locate(name, env) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd'] : [''];
  const candidates = (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean).flatMap(dir => exts.map(ext => path.join(dir.replace(/^"|"$/g, ''), name + ext)));
  if (name === 'claude') candidates.push(path.join(os.homedir(), '.local', 'bin', 'claude' + (process.platform === 'win32' ? '.exe' : '')));
  if (name === 'codex' && process.platform === 'win32') candidates.push(path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'Programs/OpenAI/Codex/bin/codex.exe'));
  return candidates.find(file => { try { return fs.statSync(file).isFile() && (!/\.cmd$/i.test(file) || !!shimScript(file)); } catch { return false; } }) || null;
}
const parseJson = text => { try { return JSON.parse(text); } catch { return null; } };
// 個人訂閱方案。不在清單裡的（企業、團隊、教育…）不是壞掉，是預設不自動使用，
// 使用者可以在總 PM 的登入卡片上明確同意後再用。
const PERSONAL_CLAUDE = ['pro', 'max', 'ultra'];
const PERSONAL_CHATGPT = ['plus', 'pro', 'free', 'go'];
// 用訂閱額度付費的登入方式；api_key 這類是按 token 另外計費，預設一律擋下。
const SUBSCRIPTION_AUTH = ['claude.ai', 'oauth_token'];
const BILLED_AUTH = { api_key: 'API 金鑰', api_key_helper: 'API 金鑰（api_key_helper）', third_party: '第三方供應商' };
// 命令列的輸出會原樣顯示在畫面上，先把看起來像金鑰或 JWT 的字串遮掉
const redact = value => String(value ?? '')
  .replace(/\b(sk-[A-Za-z0-9_-]{8,}|[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{8,})\b/g, '［已隱藏］')
  .replace(/\s+/g, ' ').trim().slice(0, 240);
const planOf = auth => String(auth?.subscriptionType ?? auth?.subscription ?? auth?.plan ?? auth?.planType ?? '').toLowerCase();
const step = (key, label, state, detail = '') => ({ key, label, state, detail });
module.exports = function createModels({ dir, accounts = () => [], run = execute, find = locate, env = process.env, policy = () => ({}), read = file => JSON.parse(fs.readFileSync(file, 'utf8')) } = {}) {
  let sources = [], checkedAt = 0, refreshing = null;
  const safeEnv = personalEnv(env);
  // 回傳 { ok, email, plan, models } 或 { ok:false, why }，讓畫面能說清楚是哪一關沒過
  function codexIdentity() {
    const home = env.CODEX_HOME || path.join(os.homedir(), '.codex');
    let auth;
    try { auth = read(path.join(home, 'auth.json')); }
    catch { return { ok: false, why: '讀不到 ' + path.join(home, 'auth.json') }; }
    if (auth.auth_mode !== 'chatgpt') return { ok: false, why: 'auth.json 的登入方式是 ' + redact(auth.auth_mode || '（空白）') + '，不是 ChatGPT 帳號' };
    const jwt = auth.tokens?.id_token;
    if (!jwt) return { ok: false, why: 'auth.json 裡沒有 id_token，請重新執行 codex login' };
    const claims = parseJson(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
    const plan = String(claims?.['https://api.openai.com/auth']?.chatgpt_plan_type ?? '').toLowerCase();
    if (!claims?.email) return { ok: false, why: '登入憑證裡沒有帳號 email，請重新執行 codex login' };
    let models = [];
    try { models = (read(path.join(home, 'models_cache.json')).models || []).filter(x => x.visibility !== 'hide' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(x.slug)).slice(0, 20).map(x => ({ id: x.slug, name: x.display_name || x.slug })); } catch {}
    return { ok: true, email: claims.email, plan, models };
  }
  // 一個來源的檢查結果：ready 代表現在就能用；不能用時，diag 會說是卡在哪一關、怎麼解。
  // 「方案不是個人訂閱」和「用 API 金鑰登入」不算壞掉，是預設不自動使用，
  // 使用者在總 PM 的登入卡片按「仍要使用」之後才會放行（policy().allowManagedPlans）。
  function verdict(base, steps, reason, fix, extra = {}) {
    return { ...base, ...extra, ready: !reason, diag: { steps, reason: reason || null, fix: fix || '' } };
  }
  async function probeClaude(base) {
    const steps = [step('cli', '找到 Claude Code 命令列', 'ok', base.file)];
    const r = await run(base.file, ['auth', 'status'], { env: safeEnv, timeout: 8000 });   // 這個命令預設就輸出 JSON
    const auth = parseJson(r.stdout) || {};
    const loggedIn = r.code === 0 || auth.loggedIn === true;
    if (!loggedIn) {
      steps.push(step('login', '命令列回報已登入', 'fail', redact(r.stdout || r.stderr) || ('結束碼 ' + r.code)));
      return verdict(base, steps, 'not-logged-in', '在終端機執行 claude auth login 登入，再回來按「重新確認登入」。');
    }
    const method = String(auth.authMethod || '').toLowerCase(), plan = planOf(auth), email = String(auth.email || '');
    steps.push(step('login', '命令列回報已登入', 'ok', email ? email : '（命令列沒有回報 email）'));
    if (BILLED_AUTH[method]) {
      steps.push(step('auth', '登入方式用訂閱額度', 'fail', '目前是' + BILLED_AUTH[method] + '，會另外按用量計費'));
      if (!policy().allowManagedPlans) return verdict(base, steps, 'billed-auth', '改用 claude auth login 登入訂閱帳號；若確定要用這個計費帳號，可在下方按「仍要使用」。', { email, plan });
      steps.push(step('allow', '你已同意使用這個登入', 'warn', '費用會算在這個帳號上'));
    } else if (method && !SUBSCRIPTION_AUTH.includes(method)) {
      steps.push(step('auth', '登入方式用訂閱額度', 'warn', '命令列回報的方式是 ' + redact(method) + '，未知是否按用量計費'));
    } else {
      steps.push(step('auth', '登入方式用訂閱額度', 'ok', method || '（命令列沒有回報）'));
    }
    if (plan && !PERSONAL_CLAUDE.includes(plan)) {
      steps.push(step('plan', '是個人訂閱方案', 'fail', '目前方案：' + redact(plan)));
      if (!policy().allowManagedPlans) return verdict(base, steps, 'managed-plan', '這是公司或團隊帳號。要用它跑總 PM，請在下方按「仍要使用」。', { email, plan });
      steps.push(step('allow', '你已同意使用非個人方案', 'warn', redact(plan)));
    } else {
      steps.push(step('plan', '是個人訂閱方案', plan ? 'ok' : 'warn', plan ? redact(plan) : '命令列沒有回報方案，已視為可用'));
    }
    return verdict(base, steps, null, '', { email, plan,
      models: [{ id: 'sonnet', name: 'Sonnet（帳號可用版本）' }, { id: 'opus', name: 'Opus（帳號可用版本）' }, { id: 'haiku', name: 'Haiku（帳號可用版本）' }],
      note: '使用此命令列登入，不沿用額度網頁的 Cookie' });
  }
  async function probeCodex(base) {
    const steps = [step('cli', '找到 Codex 命令列', 'ok', base.file)];
    const r = await run(base.file, ['login', 'status'], { env: safeEnv, timeout: 8000 });
    const output = String(r.stdout || '') + String(r.stderr || '');
    if (r.code !== 0) {
      steps.push(step('login', '命令列回報已登入', 'fail', redact(output) || ('結束碼 ' + r.code)));
      return verdict(base, steps, 'not-logged-in', '在終端機執行 codex login 登入 ChatGPT 帳號，再回來按「重新確認登入」。');
    }
    if (/API key/i.test(output) && !/ChatGPT/i.test(output)) {
      steps.push(step('auth', '登入方式用訂閱額度', 'fail', '目前用 API 金鑰登入，會另外按用量計費'));
      if (!policy().allowManagedPlans) return verdict(base, steps, 'billed-auth', '執行 codex login 改用 ChatGPT 帳號；若確定要用金鑰，可在下方按「仍要使用」。');
      steps.push(step('allow', '你已同意使用這個登入', 'warn', '費用會算在這個金鑰上'));
    } else if (!/ChatGPT/i.test(output)) {
      steps.push(step('login', '命令列回報已登入', 'fail', redact(output) || '看不出登入方式'));
      return verdict(base, steps, 'not-logged-in', '執行 codex login status 看實際訊息；必要時重新 codex login。');
    } else {
      steps.push(step('auth', '登入方式用訂閱額度', 'ok', 'ChatGPT 帳號'));
    }
    const identity = codexIdentity();
    if (!identity.ok) {
      steps.push(step('identity', '讀得到登入身分', 'fail', identity.why));
      return verdict(base, steps, 'no-identity', '重新執行 codex login，讓它重新寫入登入資料。');
    }
    steps.push(step('identity', '讀得到登入身分', 'ok', identity.email));
    const plan = String(identity.plan || '').toLowerCase();
    if (plan && !PERSONAL_CHATGPT.includes(plan)) {
      steps.push(step('plan', '是個人訂閱方案', 'fail', '目前方案：' + redact(plan)));
      if (!policy().allowManagedPlans) return verdict(base, steps, 'managed-plan', '這是公司或團隊帳號。要用它跑總 PM，請在下方按「仍要使用」。', { email: identity.email, plan });
      steps.push(step('allow', '你已同意使用非個人方案', 'warn', redact(plan)));
    } else {
      steps.push(step('plan', '是個人訂閱方案', plan ? 'ok' : 'warn', plan ? redact(plan) : '登入資料沒有方案欄位，已視為可用'));
    }
    return verdict(base, steps, null, '', { email: identity.email, plan, models: identity.models, note: '使用此命令列登入，不沿用額度網頁的 Cookie' });
  }
  // Antigravity CLI（agy）：Google 用來取代 Gemini CLI 的工具，用 Google 帳號登入（Google AI Pro 等訂閱）。
  // agy 沒有「查詢登入狀態」的指令，所以只能確認程式能執行；登入是否有效，要第一次對話才知道。
  async function probeAntigravity(base) {
    const steps = [step('cli', '找到 Antigravity CLI（agy）', 'ok', base.file)];
    const r = await run(base.file, ['--version'], { env: safeEnv, timeout: 8000 });
    if (r.code !== 0) { steps.push(step('run', 'agy 可以執行', 'fail', redact(r.stderr || r.stdout) || ('結束碼 ' + r.code))); return verdict(base, steps, 'error', '在 PowerShell 執行 agy --version 看看；必要時重新安裝。'); }
    const version = redact((r.stdout || r.stderr).trim().split(/\r?\n/)[0]).slice(0, 60);
    steps.push(step('run', 'agy 可以執行', 'ok', version));
    steps.push(step('login', '登入狀態', 'warn', 'agy 沒有查詢登入的指令；第一次對話若失敗，請在 PowerShell 執行 agy 登入 Google 帳號'));
    steps.push(step('auth', '只用 Google 帳號登入（訂閱額度）', 'ok', '已移除 Gemini／Google API 金鑰環境變數，不會改用按量計費的金鑰'));
    steps.push(step('isolation', '隔離方式', 'warn', '以 plan 模式、沙箱、空白暫存資料夾執行；agy 沒有參數能完全關閉讀檔工具，隔離比 Claude／Codex 弱'));
    return verdict(base, steps, null, '', { email: '', plan: 'Google 帳號（方案由 agy 決定）', models: [], version,
      note: '模型名稱可留空（agy 預設），或填 agy models 列出的名稱' });
  }
  async function refresh(force = false) {
    if (refreshing) return refreshing;
    if (!force && checkedAt && Date.now() - checkedAt < 30000) return list();
    refreshing = (async () => {
      const NAMES = { claude: 'Claude Code 個人登入', codex: 'Codex 個人登入', antigravity: 'Antigravity（Gemini）個人登入' };
      const BIN = { claude: 'claude', codex: 'codex', antigravity: 'agy' };
      const INSTALL = { claude: 'claude auth status', codex: 'codex login status', antigravity: 'agy --version' };
      const MISSING = { claude: '這台電腦還沒裝 Claude Code 命令列。裝好並登入後按「重新確認登入」。', codex: '這台電腦還沒裝 Codex 命令列。裝好並登入後按「重新確認登入」。',
        antigravity: '這台電腦還沒裝 Antigravity CLI。在 PowerShell 執行 irm https://antigravity.google/cli/install.ps1 | iex，再執行 agy 登入 Google 帳號，回來按「重新確認登入」。' };
      const results = await Promise.all(['claude', 'codex', 'antigravity'].map(async provider => {
        const file = find(BIN[provider], safeEnv);
        const base = { id: 'personal-' + provider, provider, name: NAMES[provider],
          ready: false, email: '', plan: '', models: [], note: '', file, install: INSTALL[provider] };
        if (!file) return verdict(base, [step('cli', '找到命令列', 'fail', BIN[provider] + ' 不在 PATH 裡')], 'no-cli', MISSING[provider]);
        try { return provider === 'claude' ? await probeClaude(base) : provider === 'codex' ? await probeCodex(base) : await probeAntigravity(base); }
        catch (e) { return verdict(base, [step('cli', '找到命令列', 'ok', file), step('run', '命令列可以執行', 'fail', redact(e && e.message))], 'error', '命令列無法執行，請在終端機自己跑一次上面那行指令看看。'); }
      }));
      sources = results; checkedAt = Date.now(); return list();
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  function list() {
    const order = accounts().filter(a => ['claude', 'codex', 'gemini'].includes(a.type)).map(a => a.type === 'gemini' ? 'antigravity' : a.type);
    const rank = provider => { const index = order.indexOf(provider); return index < 0 ? 999 : index; };
    return sources.slice().sort((a, b) => rank(a.provider) - rank(b.provider)).map(({ file, ...source }) => source);
  }
  function selection(preference = {}) {
    const available = list(), requested = preference.source || 'auto';
    if (requested === 'local') return { mode: 'local', requested, source: null, model: '', sources: available, checkedAt };
    // 「自動」只挑 Claude／Codex；Antigravity 隔離較弱，要使用者明確選它才用（派工時總 PM 仍可以建議它）
    const selected = requested === 'auto' ? available.find(s => s.ready && s.provider !== 'antigravity') : available.find(s => s.id === requested);
    return { mode: selected?.ready ? 'model' : 'unavailable', requested, source: selected || null, model: preference.model || '', sources: available, checkedAt };
  }
  // Antigravity 沒有查詢登入的指令：實際呼叫失敗說「尚未登入」，就把它標成不可用，直到使用者登入後按「重新確認登入」
  function markAntigravity(ok, why = '') {
    const src = sources.find(s => s.id === 'personal-antigravity'); if (!src) return;
    const steps = (src.diag?.steps || []).map(st => st.key === 'login' ? { ...st, state: ok ? 'ok' : 'fail', detail: ok ? '最近一次呼叫成功' : why } : st);
    Object.assign(src, { ready: ok, diag: { ...(src.diag || {}), steps, reason: ok ? null : 'login', fix: ok ? '' : '在 PowerShell 執行 agy，用 Google 帳號登入，回來按「重新確認登入」。' } });
  }
  async function infer(preference, prompt, options = {}) {
    try {
      const result = await inferOnce(preference, prompt, options);
      if (result?.model?.sourceId === 'personal-antigravity') markAntigravity(true);
      return result;
    } catch (error) {
      if (/Antigravity 尚未登入/.test(error.message)) markAntigravity(false, '尚未登入（最近一次呼叫被拒）');
      throw error;
    }
  }
  async function inferOnce(preference, prompt, { timeout = 90000, expectedEmail } = {}) {
    const before = selection(preference);
    if (before.mode !== 'model') {
      const blocked = (before.sources || []).find(x => x.diag && x.diag.reason);
      throw new Error('目前沒有可對話的個人登入。' + (blocked ? blocked.name + '：' + blocked.diag.fix : '請登入 Claude Code／Codex，或在來源選單明確選擇 Antigravity，或切換為本機整理'));
    }
    await refresh(true);
    const source = sources.find(s => s.id === before.source.id);
    if (!source?.ready || source.email !== before.source.email || (expectedEmail !== undefined && source.email !== expectedEmail)) throw new Error('模型登入身分已改變，請重新確認選擇後再送出');
    const model = String(preference.model || '');
    if (model && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model)) throw new Error('模型名稱格式不正確');
    const parent = path.join(dir(), 'pm-model-runs'); fs.mkdirSync(parent, { recursive: true });
    const cwd = fs.mkdtempSync(path.join(parent, 'turn-'));
    try {
      let args, outputFile;
      if (source.provider === 'antigravity') {
        // 回覆格式寫成檔案給 --json-schema；題目太長時（Windows 命令列上限約 32K 字元）改放檔案，請 agy 讀工作區裡的檔案
        const schemaFile = path.join(cwd, 'response-schema.json'); fs.writeFileSync(schemaFile, JSON.stringify(schema));
        let ask = prompt;
        if (prompt.length > 20000) { fs.writeFileSync(path.join(cwd, 'task.md'), prompt, 'utf8'); ask = '請讀取目前工作區的 task.md，完全依照其中的規則與資料回覆，只輸出符合 JSON schema 的結果。不要執行任何指令、不要修改或建立任何檔案。'; }
        args = ['-p', ask, '--output-format', 'json', '--json-schema', schemaFile, '--mode', 'plan', '--sandbox', '--disable-slash-commands',
          '--print-timeout', Math.max(10, Math.floor(timeout / 1000) - 5) + 's', ...(model ? ['--model', model] : [])];
      } else if (source.provider === 'claude') args = ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(schema), '--tools', '', '--safe-mode', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--no-session-persistence', '--permission-mode', 'dontAsk', ...(model ? ['--model', model] : [])];
      else {
        const schemaFile = path.join(cwd, 'response-schema.json'); outputFile = path.join(cwd, 'response.json'); fs.writeFileSync(schemaFile, JSON.stringify(schema));
        args = ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'hooks', '--disable', 'skill_search', '-c', 'mcp_servers={}', '-c', 'web_search="disabled"', '-c', 'project_doc_max_bytes=0', '--json', '--output-schema', schemaFile, '--output-last-message', outputFile, ...(model ? ['--model', model] : []), '-'];
      }
      const result = await run(source.file, args, { cwd, env: safeEnv, input: source.provider === 'antigravity' ? '' : prompt, timeout });
      if (result.code !== 0 && source.provider === 'antigravity' && /authentication required|not (logged|signed) in|sign in/i.test(result.stderr + result.stdout)) throw new Error('Antigravity 尚未登入：請在 PowerShell 執行 agy 登入 Google 帳號，再回來重試');
      if (result.code !== 0 && !(source.provider === 'antigravity' && parseJson(result.stdout)?.status)) throw new Error('模型呼叫失敗；請確認登入、額度與模型權限。沒有改用其他帳號或本機規則');
      let data, actualModel = model || '命令列預設';
      if (source.provider === 'antigravity') {
        const envelope = parseJson(result.stdout);
        if (!envelope) throw new Error('Antigravity 沒有回傳 JSON；請在 PowerShell 執行 agy 確認已登入。未修改任何事項');
        if (envelope.status && envelope.status !== 'SUCCESS') {
          const why = redact(typeof envelope.error === 'string' ? envelope.error : envelope.error?.message || envelope.status);
          throw new Error(/auth/i.test(why) ? 'Antigravity 尚未登入：請在 PowerShell 執行 agy 登入 Google 帳號' : 'Antigravity 未完成回覆（' + why.slice(0, 160) + '）；未修改任何事項');
        }
        data = envelope.structured_output || (typeof envelope.response === 'string' ? parseJson(envelope.response) : null);
        if (typeof envelope.model === 'string' && envelope.model) actualModel = envelope.model;
      } else if (source.provider === 'claude') {
        const envelope = parseJson(result.stdout);
        if (envelope?.is_error) throw new Error('Claude 未完成回覆；請檢查登入與額度');
        data = envelope?.structured_output || (typeof envelope?.result === 'string' ? parseJson(envelope.result) : null);
        const used = Object.keys(envelope?.modelUsage || {}); if (used.length) actualModel = used.join('、');
      } else {
        try { data = read(outputFile); } catch {
          const messages = result.stdout.split(/\r?\n/).map(parseJson).filter(e => e?.type === 'item.completed' && e.item?.type === 'agent_message');
          data = parseJson(messages.at(-1)?.item?.text || '');
        }
      }
      if (!data || typeof data.reply !== 'string' || !Object.prototype.hasOwnProperty.call(data, 'proposal') || (data.proposal !== null && (typeof data.proposal !== 'object' || Array.isArray(data.proposal)))) throw new Error('模型回覆格式不符，未修改任何事項；請重試');
      return { ...data, model: { sourceId: source.id, name: source.name, email: source.email, model: actualModel } };
    } finally {
      if (path.dirname(path.resolve(cwd)) !== path.resolve(parent)) throw new Error('模型暫存路徑不正確');
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  }
  async function cloudSessions(expected) {
    await refresh(true);
    const source=sources.find(s=>s.id===expected.id);
    if(!source?.ready || source.provider!=='codex' || source.email!==expected.email) throw Error('雲端登入身分已改變');
    const items=[],seen=new Set();let cursor,complete=false;const started=Date.now();
    // 給 codex 一個用完即丟的工作目錄：它會在工作目錄留下 error.log（含帳號 ID），不能落在程式資料夾
    const parent=path.join(dir(),'pm-model-runs');fs.mkdirSync(parent,{recursive:true});
    const cwd=fs.mkdtempSync(path.join(parent,'cloud-'));
    try {
    do {
      const args=['cloud','list','--json','--limit','20',...(cursor?['--cursor',cursor]:[])];
      const r=await run(source.file,args,{cwd,env:safeEnv,timeout:12000}),data=parseJson(r.stdout);
      if(r.code!==0 || !data || !Array.isArray(data.tasks))throw Error('無法取得雲端 Session 清單');
      for(const task of data.tasks) if(task?.id && !items.some(x=>x.sessionId===String(task.id)))items.push({id:'cloud-'+String(task.id),sessionId:String(task.id),origin:'cloud',title:String(task.title||task.id).slice(0,160),status:String(task.status||''),updatedAt:Date.parse(task.updated_at)||0,summary:String(typeof task.summary==='string'?task.summary:'').slice(0,12000),ownership:'current-login'});
      cursor=data.cursor||null;
      if(!cursor){complete=true;break;}
      if(typeof cursor!=='string'||seen.has(cursor))break;
      seen.add(cursor);
    }while(Date.now()-started<45000 && seen.size<200);
    } finally { if(path.dirname(path.resolve(cwd))===path.resolve(parent)) fs.rmSync(cwd,{recursive:true,force:true}); }
    return {items,complete,...(!complete?{error:'雲端清單尚未完整取得（分頁或時間限制），不可視為全部 Session。'}:{})};
  }
  return { refresh, list, selection, infer, cloudSessions };
};
module.exports.schema = schema;
module.exports.personalEnv = personalEnv;
module.exports.shimScript = shimScript;
module.exports.launch = launch;
module.exports.locate = locate;
