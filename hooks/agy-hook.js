// =============================================================
//  AGY (Google Antigravity) 轉接器：把 AGY hooks 事件轉成 AI監控中心的「通用事件」，送到本機。
//
//  AGY（~/.gemini/config/hooks.json）使用 camelCase protojson 透過 stdin 送入事件：
//    { hookEventName, conversationId, cwd, workspacePaths, toolCall: { id, name, args }, invocationNum, ... }
//  一般事件只送出「事件類型、工具名稱、專案資料夾、工作類別代號、動作代號（雜湊）」，不送對話、參數或程式碼內容。
//  AGY hooks 為同步執行並以嚴格 protojson 解析 stdout：固定輸出 "{}" 保持完全被動，不干擾原生權限判斷。
//  只用 Node 內建模組，安裝時會複製到 使用者資料目錄的 hooks 子資料夾 執行。
// =============================================================
const http = require('http');
const crypto = require('crypto');
const path = require('path');

const PORT = Number(process.env.LLM_ENERGY_PORT) || 3939;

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
const QUIET = new Set(['read_file', 'view_file', 'grep', 'glob', 'ls', 'search_web', 'update_steps']);

function jobFor(tool, args, cwd) {
  const t = String(tool || '').toLowerCase();
  if (QUIET.has(t)) return '';
  const a = args && typeof args === 'object' ? args : {};
  let target = String(a.Path || a.path || a.file_path || a.TargetFile || a.AbsolutePath || '');
  if (t === 'run_command') target = String(a.CommandLine || a.command || '').slice(0, 400);
  const folder = path.basename(String(cwd || '').replace(/[\\/]+$/, ''));
  if (cwd && target.toLowerCase().startsWith(String(cwd).toLowerCase())) target = target.slice(String(cwd).length);
  const text = `${t.startsWith('mcp__') ? t : ''} ${target}`.toLowerCase();
  const hit = JOB_RULES.find(([, re]) => re.test(text));
  const job = hit ? hit[0] : '';
  if (/game|遊戲/i.test(folder) && (['data', 'admin', 'teach'].includes(job) || DOC.test(text) || /level|關卡|\.json\b/.test(text))) return 'game';
  if (!job && DOC.test(text)) return /教|課|班|learn|teach/i.test(folder) ? 'teach' : 'admin';
  return job;
}

function needsApproval(toolName, args) {
  const t = String(toolName || '').toLowerCase();
  const a = args && typeof args === 'object' ? args : {};
  // 沙箱外執行指令（BypassSandbox）會跳出使用者權限核准
  if (t === 'run_command' && a.BypassSandbox === true) return true;
  // 建立／更新請求使用者回饋的 Artifact（例如計畫書 RequestFeedback: true）
  if ((t === 'write_file' || t === 'edit_file') && a.ArtifactMetadata && a.ArtifactMetadata.RequestFeedback === true) return true;
  return false;
}

// 動作對象的代號：同一個檔案或指令每次都算出同一個代號，用來發現「一直重複同一件事」。
// 只送雜湊值，不送檔名與指令；AI監控中心只放在記憶體。
function refOf(tool, input) {
  const inp = input && typeof input === 'object' ? input : {};
  const patch = /^\*\*\* (?:Update|Add) File: (.+)$/m.exec(String(inp.input || inp.patch || inp.command || ''));
  const target = inp.file_path || inp.notebook_path || inp.TargetFile || inp.AbsolutePath || (patch && patch[1]) || JSON.stringify(inp);
  return crypto.createHash('sha256').update(String(tool || '').toLowerCase() + '\0' + target).digest('hex').slice(0, 16);
}

function payloadFor(data) {
  if (!data || typeof data !== 'object') return null;
  const name = String(data.hookEventName || data.hook_event_name || '');
  const session = String(data.conversationId || data.session_id || '');
  const cwd = String(data.cwd || (Array.isArray(data.workspacePaths) && data.workspacePaths[0]) || '');
  if (!session) return null;

  if (name === 'SessionStart') return { source: 'agy', session, cwd, event: 'start' };
  if (name === 'PreInvocation') return { source: 'agy', session, cwd, event: 'prompt' };
  if (name === 'PostInvocation') return { source: 'agy', session, cwd, event: 'tool_done' };
  if (name === 'PostToolUse') return { source: 'agy', session, cwd, event: 'tool_done' };
  if (name === 'Stop') return { source: 'agy', session, cwd, event: 'idle' };

  if (name === 'PreToolUse') {
    const tc = data.toolCall && typeof data.toolCall === 'object' ? data.toolCall : {};
    const tool = String(tc.name || data.tool_name || '');
    const args = tc.args && typeof tc.args === 'object' ? tc.args : (data.tool_input || {});
    if (needsApproval(tool, args)) {
      return { source: 'agy', session, cwd, event: 'waiting' };
    }
    const p = { source: 'agy', session, cwd, event: 'tool', tool, ref: refOf(tool, args) };
    const job = jobFor(tool, args, cwd);
    if (job) p.job = job;
    return p;
  }
  return null;
}

function send(payload) {
  return new Promise(resolve => {
    const body = Buffer.from(JSON.stringify(payload));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: '/api/agent-event', method: 'POST', timeout: 400,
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

function normalizeAgyQuestions(raw) {
  if (!Array.isArray(raw) || !raw.length) return [];
  return raw.slice(0, 4).map(q => {
    if (!q || typeof q !== 'object' || typeof q.question !== 'string' || !q.question.trim()) return null;
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const seen = new Set();
    const options = [];
    for (const o of rawOpts) {
      const label = typeof o === 'string' ? o.trim() : (o && typeof o.label === 'string' ? o.label.trim() : '');
      const description = o && typeof o === 'object' && typeof o.description === 'string' ? o.description.trim() : '';
      if (!label || seen.has(label)) continue;
      seen.add(label);
      options.push({ label: label.slice(0, 200), description: description.slice(0, 400) });
      if (options.length >= 12) break;
    }
    if (options.length < 2) return null;
    return {
      question: q.question.trim().slice(0, 1000),
      multiSelect: !!(q.is_multi_select || q.multiSelect),
      allowCustom: true,
      options
    };
  }).filter(Boolean);
}

async function answer(data, p) {
  const name = String(data.hookEventName || data.hook_event_name || '');
  if (name !== 'PreToolUse') return '{}';
  const tc = data.toolCall && typeof data.toolCall === 'object' ? data.toolCall : {};
  const tool = String(tc.name || data.tool_name || '');
  const args = tc.args && typeof tc.args === 'object' ? tc.args : (data.tool_input || {});

  // 1. AGY 呼叫 ask_question：將題目送到 3D 頁面讓使用者直接選擇／回覆，透過 PreToolUse reason 直接交給模型繼續執行
  if (tool === 'ask_question') {
    const questions = normalizeAgyQuestions(args.questions);
    if (!questions.length) return '{}';
    const resp = await waitDecision({ ...p, kind: 'ask', questions });
    if (!resp || !Array.isArray(resp.picks) || resp.picks.length !== questions.length) return '{}';
    const note = typeof resp.note === 'string' ? resp.note.trim() : '';
    const lines = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i], row = resp.picks[i];
      if (!Array.isArray(row)) return '{}';
      const chosen = row.filter(n => Number.isInteger(n) && n >= 0 && n < q.options.length).map(n => q.options[n].label);
      if (!chosen.length && !note) return '{}';
      lines.push(`Q${i + 1}: ${q.question}\nA${i + 1}: ${chosen.length ? chosen.join('、') : note}`);
    }
    if (note && lines.every(l => !l.includes(note))) lines.push(`補充指示：${note}`);
    return JSON.stringify({
      decision: 'deny',
      reason: '使用者已在 3D 儀表板直接回覆以下決策（不需再次呼叫 ask_question，請直接依使用者決定繼續執行）：\n' + lines.join('\n')
    });
  }

  // 2. AGY 沙箱外指令授權（BypassSandbox）或計畫書審核（RequestFeedback）
  if (needsApproval(tool, args)) {
    let promptText = '';
    if (tool === 'run_command') {
      const cmd = String(args.CommandLine || args.toolSummary || '').trim().slice(0, 320);
      promptText = `允許 AGY 在沙箱外執行指令嗎？${cmd ? '\n' + cmd : ''}`;
    } else {
      const base = path.basename(String(args.Path || args.path || '計畫書'));
      promptText = `AGY 請求審核「${base}」，要直接核准繼續嗎？`;
    }
    const questions = [{
      question: promptText,
      multiSelect: false,
      allowCustom: true,
      options: [
        { label: '✅ 允許並繼續執行', description: '立即放行，不需切回 CLI' },
        { label: '❌ 拒絕／先暫停', description: '可於下方輸入修正建議' }
      ]
    }];
    const resp = await waitDecision({ ...p, kind: 'approve', questions });
    if (!resp || !Array.isArray(resp.picks) || resp.picks.length !== 1) return '{}';
    const row = resp.picks[0], note = typeof resp.note === 'string' ? resp.note.trim() : '';
    if (Array.isArray(row) && row[0] === 0) {
      return JSON.stringify({ decision: 'allow', reason: note ? `使用者已在 3D 儀表板核准：${note}` : '使用者已在 3D 儀表板核准執行' });
    }
    if ((Array.isArray(row) && row[0] === 1) || note) {
      return JSON.stringify({ decision: 'deny', reason: note ? `使用者在 3D 儀表板拒絕並指示：${note}` : '使用者已在 3D 儀表板拒絕此操作' });
    }
  }
  return '{}';
}

async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '') || '{}'); } catch { data = null; }
  const p = payloadFor(data);
  if (p && p.session) {
    if (process.argv.includes('--answer')) {
      const out = await answer(data, p);
      process.stdout.write(out || '{}');
      return;
    }
    await send(p);
  }
  process.stdout.write('{}');
}

if (require.main === module) {
  const limit = process.argv.includes('--answer') ? 95000 : 1200;
  setTimeout(() => { try { process.stdout.write('{}'); } catch {} process.exit(0); }, limit).unref();
  main().catch(() => { try { process.stdout.write('{}'); } catch {} });
}

module.exports = { jobFor, payloadFor, needsApproval };
