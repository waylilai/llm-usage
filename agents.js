// =============================================================
//  AI 員工：把「AI 現在正在做什麼」整理成一份工作階段清單（不依賴 Electron，可單獨測試）
//
//  來源有兩種，全部轉成同一個格式，3D 島只看這份清單：
//    1. 通用事件：POST /api/agent-event（Claude Code hooks 由 hooks/claude-hook.js 轉送；其他平台照格式送即可）
//    2. 紀錄檔：沒有 hooks 的工作階段（Codex，或沒裝 hooks 的 Claude Code）看紀錄檔有沒有在更新（token-usage.js）
//
//  通用事件格式
//    { source: 'claude'|'codex'|'gemini'|…, session: '工作階段 id', cwd: '專案資料夾',
//      event: 'start'|'prompt'|'tool'|'tool_done'|'waiting'|'idle'|'end'|'subagent_start'|'subagent_end',
//      tool: '工具名稱', kind: 'edit|read|…'（選填）, job: 'code|test|…'（選填，代表上場用） }
//  只保留專案資料夾的「最後一層名稱」，不存完整路徑、檔名或對話內容。
// =============================================================
const path = require('path');

const EVENTS = new Set(['start', 'prompt', 'tool', 'tool_done', 'waiting', 'idle', 'end', 'subagent_start', 'subagent_end']);
const JOBS = new Set(['voice', 'test', 'slides', 'art', 'layout', 'teach', 'data', 'admin', 'code', 'game']);
const KIND_RULES = [
  ['edit', /^(edit|write|multiedit|notebookedit|apply_?patch|write_?file|edit_?file|str_replace|create_?file)$/],
  ['read', /^(read|read_?file|view|view_?file|cat|open_?file)$/],
  ['search', /^(grep|glob|ls|search|find|list_?dir|codebase_?search|file_?search)$/],
  ['bash', /^(bash|powershell|shell|exec(_command)?|run(_command)?|terminal|local_shell)$/],
  ['web', /^(webfetch|websearch|web_?search|search_?web|fetch|browse|web)$/],
  ['agent', /^(task|agent|spawn_?agent|invoke_?subagent|subagent)$/],
  ['task', /^(todowrite|taskcreate|taskupdate|update_?plan|update_?steps|todo)$/],
  ['mcp', /^mcp__/]
];
const KINDS = new Set([...KIND_RULES.map(r => r[0]), 'other']);
// 這些「工具」其實是 AI 在問你問題、等你回答（選項題、計畫核准、要你補資料），不是它自己在做事
const ASK_TOOLS = /^(askuserquestion|ask_?user|ask_?question|request_?user_?input|exitplanmode|elicit(ation)?)$/;
const isAskTool = tool => ASK_TOOLS.test(String(tool || '').trim().toLowerCase());

function classify(tool) {
  const t = String(tool || '').trim().toLowerCase();
  const hit = KIND_RULES.find(([, re]) => re.test(t));
  return hit ? hit[0] : 'other';
}
// 去掉控制字元與壞掉的字（例如解碼錯誤的路徑），一個壞事件不能弄壞整份清單
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f\ud800-\udfff]/g, '').slice(0, n);
const projectOf = cwd => { const s = clean(cwd, 500).replace(/[\\/]+$/, ''); return clean(path.basename(s.replace(/\\/g, '/')) || s, 60) || '任務'; };
const sourceOf = s => { const v = String(s || '').toLowerCase(); return /^[a-z0-9_-]{1,24}$/.test(v) ? v : 'other'; };

// onEvent(rec)：每個被接受的事件（給回放日誌）；onWaiting(info)：工作階段剛進入「等你批准」
module.exports = function createAgents({ now = Date.now, sessionTimeoutMs = 30 * 60e3, idleTimeoutMs = 10 * 60e3, max = 64, onEvent = null, onWaiting = null } = {}) {
  const sessions = new Map();     // 'source:session' → 狀態
  const ended = new Map();        // 剛結束的工作階段：紀錄檔還會新一陣子，別讓它又「回來上班」
  // 完整的專案路徑只放在記憶體、不進清單也不寫檔；只有「在檔案總管開啟專案」會用到（見 cwdOf）
  const cwds = new Map();

  function prune(t = now()) {
    for (const [k, s] of sessions) if (t - s.last > (s.state === 'idle' ? idleTimeoutMs : sessionTimeoutMs)) sessions.delete(k);
    for (const [k, at] of ended) if (t - at > sessionTimeoutMs) ended.delete(k);
    for (const k of cwds.keys()) if (!sessions.has(k)) cwds.delete(k);
  }
  const emit = (rec) => { if (onEvent) { try { onEvent(rec); } catch { /* 日誌失敗不影響狀態 */ } } };

  function apply(ev) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return false;
    const sid = clean(ev.session, 120).trim(), kind = String(ev.event || '');
    if (!sid || !EVENTS.has(kind)) return false;
    const t = now(), src = sourceOf(ev.source), key = src + ':' + sid;
    prune(t);
    if (kind === 'end') {
      const old = sessions.get(key);
      emit({ id: key, s: src, p: old ? old.project : projectOf(ev.cwd), e: 'end' });
      sessions.delete(key); cwds.delete(key); ended.set(key, t); return true;
    }
    let s = sessions.get(key);
    if (!s) {
      if (sessions.size >= max) {      // 太多了：請最久沒動靜的先下班
        const oldest = [...sessions.values()].sort((a, b) => a.last - b.last)[0];
        sessions.delete(oldest.id);
      }
      s = { id: key, source: src, project: projectOf(ev.cwd), state: 'idle', kind: '', tool: '', job: '', sub: 0, tools: 0, since: t, last: t, via: 'event' };
      sessions.set(key, s);
      ended.delete(key);
    }
    s.last = t;
    const was = s.state;
    const cwdFull = clean(ev.cwd, 500).trim();
    if (cwdFull) cwds.set(key, cwdFull);
    // 狀態：thinking＝模型在想（剛收到你的訊息、或工具做完在決定下一步）；working＝正在用工具；
    // waiting＝等你：wait 'approve'（批准工具權限）或 'answer'（AI 問你問題、等你回答）；idle＝這一輪做完
    if (kind === 'prompt') Object.assign(s, { state: 'thinking', tool: '', kind: '', job: '', wait: '' });
    else if (kind === 'tool') {
      s.tool = clean(ev.tool, 60);
      if (isAskTool(s.tool)) Object.assign(s, { state: 'waiting', wait: 'answer', kind: '' });
      else {
        Object.assign(s, { state: 'working', wait: '' });
        s.kind = KINDS.has(ev.kind) ? ev.kind : classify(s.tool);
        if (JOBS.has(ev.job)) s.job = ev.job;
      }
      s.tools += 1;
    } else if (kind === 'tool_done') { if (s.state !== 'idle') Object.assign(s, { state: 'thinking', wait: '', kind: '' }); }   // 工具做完：回到「想下一步」
    else if (kind === 'waiting') { if (s.state !== 'waiting' || !s.wait) s.wait = 'approve'; s.state = 'waiting'; }
    else if (kind === 'idle') { s.state = 'idle'; s.sub = 0; s.job = ''; s.wait = ''; }
    else if (kind === 'subagent_start') s.sub = Math.min(20, s.sub + 1);
    else if (kind === 'subagent_end') s.sub = Math.max(0, s.sub - 1);
    emit({ id: key, s: src, p: s.project, e: kind, ...(kind === 'tool' ? { tool: s.tool, k: s.kind, j: s.job || undefined } : {}) });
    if (s.state === 'waiting' && was !== 'waiting' && onWaiting) {
      try { onWaiting({ id: key, source: src, project: s.project, wait: s.wait }); } catch { /* 通知失敗不影響狀態 */ }
    }
    return true;
  }

  // 這個工作階段的完整專案路徑（只有 hooks 送過 cwd 的才有）；呼叫端要自己驗證它是存在的資料夾
  const cwdOf = id => cwds.get(String(id)) || '';

  // logSessions：token-usage.js 的 recentSessions()；tokens：'source:session' → 用量
  // gone：紀錄檔已被刪除的工作階段（使用者刪了對話）→ 就算 hooks 沒送 end，也當作下班
  function list({ logSessions = {}, tokens = {}, gone = null, costs = {}, hasCwd = null } = {}) {
    const t = now();
    prune(t);
    if (gone) for (const key of gone) if (sessions.delete(key)) ended.set(key, t);
    const out = [...sessions.values()].map(s => ({ ...s }));
    const ids = new Set(out.map(s => s.id));
    for (const [key, r] of Object.entries(logSessions || {})) {
      if (ids.has(key) || ended.has(key)) continue;
      const age = t - r.mtime;
      // 紀錄寫著「這一輪還沒結束」→ 工作中（跑很久的指令中間沒有紀錄也算）；寫著結束 → 休息；看不出來才用時間猜
      const busy = age < (r.open ? 600e3 : r.open == null ? 75e3 : 0);
      if (!busy && age > idleTimeoutMs) continue;
      out.push({ id: key, source: sourceOf(r.source), project: clean(r.project, 60) || '任務', state: busy ? 'working' : 'idle',
        kind: '', tool: '', job: '', sub: 0, tools: 0, since: Math.round(r.born || r.mtime), last: Math.round(r.mtime), via: 'log' });
      ids.add(key);
    }
    for (const s of out) {
      if (tokens[s.id]) s.tokens = tokens[s.id];
      if (Number.isFinite(costs[s.id])) s.costUsd = Math.round(costs[s.id] * 1000) / 1000;
      if (cwds.has(s.id) || logSessions[s.id]?.hasCwd || (typeof hasCwd === 'function' && hasCwd(s.id))) s.canOpen = true; // 只告訴畫面「能開」，不給路徑
    }
    return out.sort((a, b) => a.since - b.since);
  }

  return { apply, list, prune, cwdOf, size: () => sessions.size };
};
module.exports.classify = classify;
module.exports.projectOf = projectOf;
module.exports.JOBS = [...JOBS];
