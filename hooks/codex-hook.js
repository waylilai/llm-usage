// =============================================================
//  Codex 轉接器：把 Codex CLI hooks 事件轉成 AI監控中心的「通用事件」，送到本機。
//
//  Codex CLI（~/.codex/hooks.json）會在事件時透過 stdin 送入 JSON：
//    { hook_event_name, session_id, cwd, tool_name, tool_input, ... }
//  一般事件只送出「事件類型、工具名稱、專案資料夾、工作類別代號、動作代號（雜湊）、成功或失敗」，不送對話或指令內容。
//  被動通知模式：stdout 一個字都不印、exit 0，不干擾 Codex 原生權限審核流程。
//  只用 Node 內建模組，安裝時會複製到 使用者資料目錄的 hooks 子資料夾 執行。
// =============================================================
const http = require('http');
const crypto = require('crypto');
const path = require('path');

const PORT = Number(process.env.LLM_ENERGY_PORT) || 3939;

const EVENT_MAP = {
  SessionStart: 'start',
  UserPromptSubmit: 'prompt',
  PreToolUse: 'tool',
  PostToolUse: 'tool_done',
  PostToolUseFailure: 'tool_done',
  PermissionRequest: 'waiting',
  Stop: 'idle',
  StopFailure: 'idle',
  SubagentStart: 'subagent_start',
  SubagentStop: 'subagent_end',
  SessionEnd: 'end'
};

const JOB_RULES = [
  ['voice', /(?<!in)voice|speak|(?<![a-z])tts(?![a-z])|配音|旁白|念稿|\.(mp3|wav|m4a)\b/],
  ['test', /pytest|unittest|\bjest\b|vitest|\b(npm|pnpm|yarn)( run)? test|playwright|verify|screenshot|\btests?[_./\\]|[_.-]test\.|驗證|測試/],
  ['slides', /\.(pptx?|potx)\b|pptx|slides?\b|slide[_-]|\bdeck\b|簡報|投影片/],
  ['art', /\.(png|jpe?g|webp|gif|svg)\b|illustrat|sprite|插畫|繪圖|角色圖/],
  ['layout', /\.(css|scss|less)\b|poster|海報|版面|排版/],
  ['teach', /lesson|worksheet|quiz|教案|課程|學習單|教材|出題|考卷/],
  ['data', /\.(csv|tsv|xlsx?|ipynb)\b|analysis|thesis|分析|論文|文獻|問卷/],
  ['admin', /(?<![a-z])todo|changelog|待辦|日誌|紀錄|記錄|會議|memory[/\\]/],
  ['code', /\.(html?|jsx?|tsx?|mjs|cjs|vue|py|pyw|sql|java|cs|cpp|go|rs|php|sh|ps1|json|ya?ml)\b/]
];
const DOC = /\.(md|txt|docx?)\b/;
const QUIET = new Set(['read', 'read_file', 'grep', 'glob', 'ls', 'webfetch', 'websearch', 'web_search', 'todowrite', 'toolsearch']);

function jobFor(tool, input, cwd) {
  const t = String(tool || '').toLowerCase();
  if (QUIET.has(t)) return '';
  const inp = input && typeof input === 'object' ? input : {};
  let target = String(inp.file_path || inp.notebook_path || inp.path || inp.skill || '');
  if (/^(bash|powershell|shell|exec(_command)?|local_shell)$/i.test(t)) {
    target = String(inp.command || inp.cmd || '').slice(0, 400);
  } else if (t === 'apply_patch' && typeof inp.input === 'string') {
    const m = inp.input.match(/\*\*\*\s+(?:Update|Add|Delete)\s+File:\s*([^\r\n]+)/);
    if (m) target = m[1].trim();
  }
  const folder = path.basename(String(cwd || '').replace(/[\\/]+$/, ''));
  if (cwd && target.toLowerCase().startsWith(String(cwd).toLowerCase())) target = target.slice(String(cwd).length);
  const text = `${t.startsWith('mcp__') || t === 'skill' ? t : ''} ${target}`.toLowerCase();
  const hit = JOB_RULES.find(([, re]) => re.test(text));
  const job = hit ? hit[0] : '';
  if (/game|遊戲/i.test(folder) && (['data', 'admin', 'teach'].includes(job) || DOC.test(text) || /level|關卡|\.json\b/.test(text))) return 'game';
  if (!job && DOC.test(text)) return /教|課|班|learn|teach/i.test(folder) ? 'teach' : 'admin';
  return job;
}

// 動作對象的代號：同一個檔案或指令每次都算出同一個代號，用來發現「一直重複同一件事」。
// 只送雜湊值，不送檔名與指令；AI監控中心只放在記憶體。
function refOf(tool, input) {
  const inp = input && typeof input === 'object' ? input : {};
  const patch = /^\*\*\* (?:Update|Add) File: (.+)$/m.exec(String(inp.input || inp.patch || inp.command || ''));
  const target = inp.file_path || inp.notebook_path || inp.TargetFile || inp.AbsolutePath || (patch && patch[1]) || JSON.stringify(inp);
  return crypto.createHash('sha256').update(String(tool || '').toLowerCase() + '\0' + target).digest('hex').slice(0, 16);
}

// 有明確的非零結束碼才算失敗；看不出來就不算
function failedOf(name, r) {
  if (name === 'PostToolUseFailure') return true;
  if (!r || typeof r !== 'object') return false;
  const code = r.exit_code ?? r.exitCode ?? r.metadata?.exit_code;
  return Number.isInteger(code) && code !== 0;
}

function payloadFor(data) {
  if (!data || typeof data !== 'object') return null;
  const name = data.hook_event_name || data.event || '';
  let event = EVENT_MAP[name];
  if (name === 'Notification') {
    const nt = String(data.notification_type || data.type || '').toLowerCase();
    event = /permission|approval|elicitation/.test(nt) ? 'waiting' : null;
  }
  if (!event) return null;
  const session = String(data.session_id || data.thread_id || data.conversation_id || '');
  const p = { source: 'codex', session, cwd: String(data.cwd || ''), event };
  if (event === 'tool') {
    p.tool = String(data.tool_name || '');
    const job = jobFor(p.tool, data.tool_input, p.cwd);
    if (job) p.job = job;
  }
  if ((event === 'tool' || event === 'tool_done') && data.tool_name) p.ref = refOf(data.tool_name, data.tool_input);
  if (event === 'tool_done' && failedOf(name, data.tool_response)) p.failed = true;
  return p;
}

function send(payload) {
  return new Promise(resolve => {
    const body = Buffer.from(JSON.stringify(payload));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: '/api/agent-event', method: 'POST', timeout: 500,
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'X-Agent-Event': '1', 'X-Agent-Pid': String(process.ppid || '') }
    }, res => { res.resume(); res.on('end', resolve); });
    req.on('timeout', () => req.destroy());
    req.on('error', resolve);
    req.end(body);
  });
}

function waitDecision(payload) {
  return new Promise(resolve => {
    const body = Buffer.from(JSON.stringify(payload));
    if (body.length > 65536) return resolve(null);
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: '/api/agent-event', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'X-Agent-Event': '1', 'X-Agent-Pid': String(process.ppid || '') }
    }, res => {
      clearTimeout(connect);
      let text = '';
      res.on('data', c => { if (text.length < 16384) text += c; });
      res.on('error', () => resolve(null));
      res.on('end', () => { try { resolve(JSON.parse(text)); } catch { resolve(null); } });
    });
    const connect = setTimeout(() => req.destroy(), 1500);
    req.on('error', () => { clearTimeout(connect); resolve(null); });
    req.end(body);
  });
}

async function answer(data, p) {
  const name = data.hook_event_name || data.event || '';
  if (name === 'PermissionRequest') {
    const tool = String(data.tool_name || '工具');
    const inp = data.tool_input && typeof data.tool_input === 'object' ? data.tool_input : {};
    const detail = String(inp.command || inp.cmd || inp.file_path || inp.path || '').trim().slice(0, 260);
    const questions = [{
      question: `允許 Codex 執行「${tool}」嗎？${detail ? '\n' + detail : ''}`,
      multiSelect: false,
      allowCustom: true,
      options: [
        { label: '✅ 允許執行', description: '立即核准此次操作，不需切回 CLI' },
        { label: '❌ 拒絕執行', description: '可於下方補充修正指示' }
      ]
    }];
    const resp = await waitDecision({ ...p, event: 'waiting', kind: 'approve', questions });
    if (!resp || !Array.isArray(resp.picks) || resp.picks.length !== 1) return;
    const row = resp.picks[0], note = typeof resp.note === 'string' ? resp.note.trim() : '';
    if (Array.isArray(row) && row[0] === 0) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } }));
    } else if ((Array.isArray(row) && row[0] === 1) || note) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: note || '使用者已在 3D 儀表板拒絕此操作' } } }));
    }
    return;
  }
  if (name === 'PreToolUse' && data.tool_name === 'request_user_input') {
    const rawQs = Array.isArray(data.tool_input?.questions) ? data.tool_input.questions : [];
    const questions = rawQs.slice(0, 4).map(q => q && q.question && Array.isArray(q.options) && q.options.length >= 2 ? {
      question: String(q.question), multiSelect: !!q.multiSelect, allowCustom: true,
      options: q.options.map(o => ({ label: String(typeof o === 'string' ? o : o.label || ''), description: String(o?.description || '') })).filter(o => o.label)
    } : null).filter(q => q && q.options.length >= 2);
    if (!questions.length) return;
    const resp = await waitDecision({ ...p, kind: 'ask', questions });
    if (!resp || !Array.isArray(resp.picks) || resp.picks.length !== questions.length) return;
    const note = typeof resp.note === 'string' ? resp.note.trim() : '';
    const answers = Object.create(null);
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i], row = resp.picks[i];
      if (!Array.isArray(row)) return;
      const chosen = row.filter(n => Number.isInteger(n) && n >= 0 && n < q.options.length).map(n => q.options[n].label);
      if (!chosen.length && !note) return;
      answers[q.question] = chosen.length ? chosen.join(', ') : note;
    }
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { ...data.tool_input, answers } } }));
  }
}

async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '') || '{}'); } catch { return; }
  const p = payloadFor(data);
  if (p && p.session) {
    if (process.argv.includes('--answer')) await answer(data, p);
    else await send(p);
  }
}

if (require.main === module) {
  setTimeout(() => process.exit(0), process.argv.includes('--answer') ? 95000 : 1500).unref();
  main().catch(() => {});
}

module.exports = { jobFor, payloadFor };
