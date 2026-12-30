// =============================================================
//  本機 token 實際用量：讀 Claude Code／Codex／AGY 的本機紀錄檔裡的「數字」（不讀、不存任何對話內容）
//    claude  ~/.claude/projects/**/*.jsonl                                           每則回覆的 message.usage
//    codex   ~/.codex/sessions/**/*.jsonl                                            event_msg / token_count（含額度 %）
//    agy     ~/.gemini/antigravity(-cli)/brain/*/.system_generated/logs/transcript.jsonl  PLANNER_RESPONSE 的 input/output/cache_read tokens
//  其他平台：POST /api/agent-event  { event:'usage', source:'gemini', model, input, output, cache_read, cache_write, project }
//
//  紀錄檔可能很大（Codex 動輒數 GB），所以：
//    * 每個檔案記住讀到哪個位元組，之後只讀新增的部分
//    * 先用字串比對篩掉不相關的行，才做 JSON 解析
//    * 分段讀、每段之間讓出主執行緒，不會讓小工具卡住
//    * 結果快取在 token-usage-cache.json，重開不必重掃
//  同一支掃描也順便知道「哪些工作階段最近在寫紀錄」，給 agents.js 判斷沒裝 hooks 的 AI 在不在工作。
// =============================================================
const fs = require('fs'), fsp = fs.promises, path = require('path'), os = require('os');
const costLib = require('./cost');

const F_IN = 0, F_OUT = 1, F_CR = 2, F_CW = 3, F_N = 4;      // 每個桶子：[input, output, cache_read, cache_write, 次數]
const CHUNK = 4 * 1024 * 1024;
const pad = n => String(n).padStart(2, '0');
const localHour = ts => { const d = new Date(ts); return isNaN(d) ? null : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}`; };
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const blank = () => [0, 0, 0, 0, 0];
const fold = (b, x) => { for (let k = 0; k < 5; k++) b[k] += x[k] || 0; };
const total = b => b[F_IN] + b[F_OUT] + b[F_CR] + b[F_CW];
function add(hours, hour, model, i, o, cr, cw) {
  const b = ((hours[hour] ||= {})[String(model || '?').slice(0, 60)] ||= blank());
  b[F_IN] += i; b[F_OUT] += o; b[F_CR] += cr; b[F_CW] += cw; b[F_N] += 1;
}
const shortProject = cwd => { const s = String(cwd || '').replace(/[\\/]+$/, ''); return (s.split(/[\\/]/).pop() || s).slice(0, 60); };

function defaultRoots(env = process.env) {
  const home = os.homedir();
  const gemHome = env.GEMINI_CLI_HOME || path.join(home, '.gemini');
  const agy = env.AGY_BRAIN_DIR
    ? [env.AGY_BRAIN_DIR]
    : [
        env.AGY_DATA_DIR && path.join(env.AGY_DATA_DIR, 'brain'),
        path.join(gemHome, 'antigravity-cli', 'brain'),
        path.join(gemHome, 'antigravity', 'brain')
      ].filter(Boolean);
  return {
    claude: path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects'),
    codex: path.join(env.CODEX_HOME || path.join(home, '.codex'), 'sessions'),
    agy,
    gemini: path.join(gemHome, 'tmp')      // 實驗性：欄位對不上就讀不到，不會影響其他來源
  };
}

// 紀錄檔 → 工作階段 id（和 hooks 送來的 session 對得上）
function sidOf(file, source) {
  const stem = path.basename(file, '.jsonl');
  if (source === 'claude') {
    const parts = path.normalize(file).split(path.sep);
    const i = parts.indexOf('subagents');              // 子代理的用量算進主工作階段
    return i > 0 ? parts[i - 1] : stem;
  }
  if (source === 'codex') return stem.slice(-36);       // rollout-<時間>-<uuid>
  if (source === 'agy') {
    const logsDir = path.dirname(file), sysDir = path.dirname(logsDir);
    if (path.basename(logsDir) === 'logs' && path.basename(sysDir) === '.system_generated') {
      return path.basename(path.dirname(sysDir));
    }
    return stem;
  }
  return stem;
}

// 不跟隨符號連結，避免繞出紀錄資料夾或無限迴圈
const isJsonl = p => p.endsWith('.jsonl');
// AGY 的對話紀錄：只讀精簡主檔 transcript.jsonl，排除同目錄的 transcript_full.jsonl 以免重複計算
const isAgyTranscript = p => /[\\/]\.system_generated[\\/]logs[\\/]transcript\.jsonl$/.test(p);
// Gemini CLI 的對話紀錄：~/.gemini/tmp/<專案雜湊>/chats/session-*.json（整份 JSON，不是一行一筆）
const isGeminiChat = p => /[\\/]chats[\\/][^\\/]+\.json$/.test(p);
// AGY brain 目錄下可能有數萬個步驟輸出與截圖：直接探測 <conv>/.system_generated/logs/transcript.jsonl，免遞迴掃描整個樹
async function listAgyTranscripts(base) {
  let ents; try { ents = await fsp.readdir(base, { withFileTypes: true }); } catch { return []; }
  const dirs = ents.filter(e => e.isDirectory() && !e.isSymbolicLink());
  const out = [];
  for (let i = 0; i < dirs.length && out.length < 20000; i += 32) {
    await Promise.all(dirs.slice(i, i + 32).map(async e => {
      const target = path.join(base, e.name, '.system_generated', 'logs', 'transcript.jsonl');
      try {
        const st = await fsp.lstat(target);
        if (st.isFile() && !st.isSymbolicLink()) out.push(target);
      } catch { /* 此對話尚無 transcript.jsonl */ }
    }));
  }
  return out;
}
// 有限並行廣度優先掃描：比逐層串行 await 快 5–15 倍，同時維持上限與深度保護
async function listJsonl(dir, out = [], depth = 0, match = isJsonl) {
  let queue = [{ dir, depth }];
  while (queue.length && out.length < 20000) {
    const batch = queue.splice(0, 16);
    const next = [];
    await Promise.all(batch.map(async ({ dir: cur, depth: d }) => {
      if (d > 8 || out.length >= 20000) return;
      let ents; try { ents = await fsp.readdir(cur, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (e.isSymbolicLink()) continue;
        const p = path.join(cur, e.name);
        if (e.isDirectory()) { if (d < 8) next.push({ dir: p, depth: d + 1 }); }
        else if (e.isFile() && match(p)) out.push(p);
      }
    }));
    if (next.length) queue.push(...next);
  }
  return out;
}

// 預先配置的 Buffer 比對針：避免讀大紀錄檔時每行重複配置暫時 UTF-8 Buffer
const BUF_PLANNER = Buffer.from('"PLANNER_RESPONSE"');
const BUF_INPUT_TOKENS = Buffer.from('"input_tokens"');
const BUF_CWD = Buffer.from('"cwd"');
const BUF_USAGE = Buffer.from('"usage"');
const BUF_TOKEN_COUNT = Buffer.from('token_count');
const BUF_TURN_CONTEXT = Buffer.from('"type":"turn_context"');

module.exports = function createTokenUsage({ roots = defaultRoots(), cacheFile = null, now = Date.now, yieldEvery = 2000, prices = () => null } = {}) {
  let files = {};      // path → { source, size, off, project, seen[], hours{}, rl, sid, mtime, born, open, stamp, model, last }
  let pushed = {};     // 'source|project' → { source, project, hours{} }
  const projHints = new Map();   // 'source:sid' → hooks 即時回報的專案名稱
  const sessionCwds = new Map(); // 'source:sid' → 完整專案資料夾路徑（僅存記憶體、絕不寫入快取檔）
  let updated = 0, scanning = null, scanCount = 0;
  const COLD_MS = 24 * 3600e3, COLD_EVERY = 10;   // 掃描每 30 秒一次 → 舊檔約每 5 分鐘才檢查一次
  // 資料版本：files／pushed 有變動才 +1。下面幾個彙整函式用它快取結果（網頁每 5 秒就問一次，資料多半沒變）
  let rev = 0;
  const memo = new Map();
  const cached = (key, stamp, compute) => {
    const hit = memo.get(key);
    if (hit && hit.stamp === stamp) return hit.value;
    const value = compute(); memo.set(key, { stamp, value }); return value;
  };

  function load() {
    if (!cacheFile) return;
    try {
      const d = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (d && d.v === 1) { files = d.files || {}; pushed = d.pushed || {}; updated = d.updated || 0; }
    } catch { /* 沒有或壞掉：重掃 */ }
  }
  let saveChain = Promise.resolve();
  function saveSync() {
    if (!cacheFile) return;
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile + '.tmp', JSON.stringify({ v: 1, updated, files, pushed }), { mode: 0o600 });
      fs.renameSync(cacheFile + '.tmp', cacheFile);
    } catch { /* 快取寫不進去不影響功能 */ }
  }
  // 非阻塞背景寫入：避免數 MB 快取檔在主執行緒同步寫入造成 UI 與 HTTP 短暫卡頓
  function saveAsync() {
    if (!cacheFile) return Promise.resolve();
    const payload = JSON.stringify({ v: 1, updated, files, pushed });
    saveChain = saveChain.then(async () => {
      try {
        await fsp.mkdir(path.dirname(cacheFile), { recursive: true });
        await fsp.writeFile(cacheFile + '.tmp', payload, { mode: 0o600 });
        await fsp.rename(cacheFile + '.tmp', cacheFile);
      } catch { /* 快取寫不進去不影響功能 */ }
    });
    return saveChain;
  }

  function claudeLine(d, rec, seen) {
    const m = d.message || {}, u = m.usage;
    if (!u || typeof u !== 'object') return;
    const mid = m.id || d.requestId || d.uuid;
    if (mid && seen.has(mid)) return;                  // 同一則回覆會分成好幾行寫，用量只算一次
    if (mid) seen.add(mid);
    if (m.model === '<synthetic>') return;
    const hour = localHour(d.timestamp);
    if (!hour) return;
    add(rec.hours, hour, m.model || '?', int(u.input_tokens), int(u.output_tokens), int(u.cache_read_input_tokens), int(u.cache_creation_input_tokens));
  }
  function codexLine(d, rec) {
    const p = d.payload || {};
    if ((d.type === 'turn_context' || p.type === 'turn_context') && p.model) rec.model = String(p.model).slice(0, 60);
    if (p.type !== 'token_count') return;
    const rl = p.rate_limits;
    if (rl && typeof rl === 'object' && rl.primary) rec.rl = { at: d.timestamp, primary: rl.primary, secondary: rl.secondary || null };
    const info = p.info || {}, tot = info.total_token_usage, last = info.last_token_usage;
    if (!last || typeof last !== 'object') return;
    const key = tot ? JSON.stringify(tot) : null;
    if (key && key === rec.last) return;               // 同樣的累計值重複送出：跳過
    rec.last = key;
    const hour = localHour(d.timestamp);
    if (!hour) return;
    const cached = int(last.cached_input_tokens);
    add(rec.hours, hour, rec.model || 'codex', Math.max(0, int(last.input_tokens) - cached), int(last.output_tokens), cached, int(last.cache_write_input_tokens));
  }

  const normCwd = s => { const v = String(s || '').trim(); return /^[a-zA-Z]:[\\/]/.test(v) ? path.win32.normalize(v) : v; };
  const AGY_CONTAINERS = new Set(['downloads', 'desktop', 'documents', 'projects', 'repos', 'work', 'workspace', 'workspaces', 'code', 'dev', 'github', 'gitlab']);
  const AGY_IGNORE_PARTS = new Set(['.gemini', '.claude', '.codex', 'appdata', 'temp', 'tmp', 'node_modules']);
  function dirFromAgyPath(raw) {
    let s = String(raw || '').trim();
    if (s.startsWith('"') && s.endsWith('"')) { try { s = JSON.parse(s); } catch { s = s.slice(1, -1); } }
    if (!s || (!path.isAbsolute(s) && !/^[a-zA-Z]:[\\/]/.test(s) && !s.startsWith('/'))) return '';
    const sep = s.includes('\\') ? '\\' : '/';
    const leadSlash = s.startsWith('/') ? '/' : '';
    const parts = s.split(/[\\/]+/).filter(Boolean);
    if (parts.length < 2) return '';
    const lower = parts.map(p => p.toLowerCase());
    if (lower.some(p => AGY_IGNORE_PARTS.has(p))) return '';
    const joinParts = n => leadSlash + parts.slice(0, n).join(sep);
    for (let i = 0; i < lower.length - 1; i++) {
      if (AGY_CONTAINERS.has(lower[i]) && parts[i + 1] && !parts[i + 1].includes('.')) return joinParts(i + 2);
    }
    if ((lower[0] === 'users' || lower[0] === 'home') && parts.length >= 4 && !parts[2].includes('.')) return joinParts(3);
    if (/^[a-z]:$/i.test(lower[0]) && lower[1] === 'users' && parts.length >= 5 && !parts[3].includes('.')) return joinParts(4);
    if (/^[a-z]:$/i.test(lower[0]) && lower[1] !== 'users' && lower[1] !== 'windows' && parts.length >= 3 && !parts[1].includes('.')) return joinParts(2);
    return '';
  }
  function projectFromAgyPath(raw) {
    const dir = dirFromAgyPath(raw);
    return dir ? shortProject(dir) : '';
  }

  function agyHead(head, rec) {
    const at = head.indexOf('"created_at":"');
    if (at >= 0) {
      const end = head.indexOf('"', at + 14);
      if (end > at + 14) rec.stamp = head.slice(at + 14, end);
    }
    if (head.includes('"type":"USER_INPUT"') || head.includes('"status":"RUNNING"')) rec.open = true;
  }

  function agyLine(d, rec, seen) {
    if (d.type && d.type !== 'PLANNER_RESPONSE') return;
    if (d.status && d.status !== 'DONE') return;
    if (!rec.project || !rec._cwd) {
      const cwd = d.cwd || (Array.isArray(d.workspacePaths) && d.workspacePaths[0]);
      if (cwd) { rec._cwd = normCwd(cwd); rec.project ||= shortProject(cwd); }
      else if (Array.isArray(d.tool_calls)) {
        for (const tc of d.tool_calls) {
          const a = tc && tc.args;
          if (!a || typeof a !== 'object') continue;
          const dir = dirFromAgyPath(a.Path || a.path || a.file_path || a.DirectoryPath || a.SearchPath || a.TargetFile);
          if (dir) { rec._cwd = normCwd(dir); rec.project ||= shortProject(dir); break; }
        }
      }
    }
    rec.open = Array.isArray(d.tool_calls) && d.tool_calls.length > 0;
    const inp = int(d.input_tokens);
    const out = int(d.output_tokens) + int(d.thought_tokens || d.thinking_tokens);
    const cr = int(d.cache_read_tokens || d.cache_read_input_tokens);
    const cw = int(d.cache_write_tokens || d.cache_creation_input_tokens);
    if (!inp && !out && !cr && !cw) return;
    const sid = d.step_index != null ? 's:' + d.step_index : (d.id || d.uuid || null);
    if (sid && seen.has(sid)) return;
    if (sid) seen.add(sid);
    const hour = localHour(d.created_at || d.timestamp);
    if (!hour) return;
    add(rec.hours, hour, d.model || 'agy', inp, out, cr, cw);
  }

  // Codex：Windows 在檔案還開著寫入時不一定更新「修改時間」，忙不忙要看紀錄內容本身（只看每行開頭）
  function codexHead(head, rec) {
    const at = head.indexOf('"timestamp":"');
    if (at >= 0) {
      const end = head.indexOf('"', at + 13);
      if (end > at + 13) rec.stamp = head.slice(at + 13, end);
    }
    if (head.includes('"type":"task_started"')) rec.open = true;
    else if (head.includes('"type":"task_complete"') || head.includes('"type":"turn_aborted"')) rec.open = false;
  }
  // 大多數行用不到：先用預配置的 Buffer 針直接比對，需要才解碼成字串（Codex／AGY 紀錄一行動輒數 KB～數 MB）
  function lineNeeded(buf, rec, source) {
    if (source === 'agy') {
      const head = buf.subarray(0, 360);
      return head.includes(BUF_PLANNER) || head.includes(BUF_INPUT_TOKENS) || ((!rec.project || !rec._cwd) && head.includes(BUF_CWD));
    }
    if ((!rec.project || !rec._cwd) && buf.subarray(0, 4000).includes(BUF_CWD)) return true;
    if (source === 'claude') return buf.includes(BUF_USAGE);
    return buf.includes(BUF_TOKEN_COUNT) || buf.subarray(0, 200).includes(BUF_TURN_CONTEXT);
  }

  function line(text, rec, source, seen) {
    if ((!rec.project || !rec._cwd) && text.slice(0, 4000).includes('"cwd"')) {
      try { const d = JSON.parse(text); const cwd = d.cwd || (d.payload || {}).cwd; if (cwd) { rec._cwd = normCwd(cwd); rec.project ||= shortProject(cwd); } } catch { /* 忽略 */ }
    }
    if (source === 'agy') {
      let d; try { d = JSON.parse(text); } catch { return; }
      agyLine(d, rec, seen);
      return;
    }
    const need = source === 'claude' ? '"usage"' : 'token_count';
    if (!text.includes(need) && !(source === 'codex' && text.slice(0, 200).includes('"type":"turn_context"'))) return;
    let d; try { d = JSON.parse(text); } catch { return; }
    if (source === 'claude') claudeLine(d, rec, seen); else codexLine(d, rec);
  }

  const MAX_LINE_BYTES = 16 * 1024 * 1024;
  async function readFile(file, rec, source, size) {
    const seen = new Set(rec.seen || []);
    const fh = await fsp.open(file, 'r');
    try {
      let pos = rec.off || 0, rest = Buffer.alloc(0), n = 0, skipping = false;
      const buf = Buffer.allocUnsafe(Math.min(CHUNK, Math.max(1, size - pos)));   // 整個檔案共用同一塊緩衝區
      while (pos < size) {
        const len = Math.min(buf.length, size - pos);
        const { bytesRead } = await fh.read(buf, 0, len, pos);
        if (!bytesRead) break;
        const slice = buf.subarray(0, bytesRead);
        if (skipping) {
          const nl = slice.indexOf(10);
          pos += bytesRead;
          if (nl < 0) { rec.off = pos; continue; }
          skipping = false;
          rest = Buffer.from(slice.subarray(nl + 1));
          rec.off = pos - rest.length;
          continue;
        }
        let data = rest.length ? Buffer.concat([rest, slice]) : slice;
        const base = pos - rest.length;
        pos += bytesRead;
        let start = 0, nl;
        while ((nl = data.indexOf(10, start)) >= 0) {
          const lb = data.subarray(start, nl);
          if (source === 'codex') codexHead(lb.toString('utf8', 0, 240), rec);
          else if (source === 'agy') agyHead(lb.toString('utf8', 0, 240), rec);
          if (lineNeeded(lb, rec, source)) line(lb.toString('utf8'), rec, source, seen);
          start = nl + 1;
          if (++n % yieldEvery === 0) await new Promise(r => setImmediate(r));
        }
        const remLen = data.length - start;
        if (remLen > MAX_LINE_BYTES) {
          rest = Buffer.alloc(0);
          skipping = true;
          rec.off = pos;
        } else {
          rest = Buffer.from(data.subarray(start));          // 緩衝區下一輪會被覆寫，殘行要複製出來
          rec.off = base + start;                         // 寫到一半的最後一行：下次再讀
        }
      }
    } finally { await fh.close(); }
    rec.seen = [...seen].slice(-4000);
  }

  // 重啟程式或增量續讀後，為近期活躍紀錄檔快速取回記憶體內的 cwd（不重算 token、不寫磁碟）
  const cwdPeeked = new Set();
  function extractCwdFromChunk(chunkText, source) {
    const lines = chunkText.split('\n');
    const tmp = { project: '', _cwd: '' };
    for (let i = 0; i < Math.min(lines.length, 400); i++) {
      const s = lines[i];
      if (!s) continue;
      if (source === 'agy') {
        if (s.includes('"PLANNER_RESPONSE"') || s.includes('"cwd"')) {
          try { agyLine(JSON.parse(s), tmp, new Set()); } catch { /* 略過 */ }
        }
        if (!tmp._cwd && (s.includes(':\\\\') || s.includes('/Users/') || s.includes('/home/'))) {
          const m = s.match(/[A-Za-z]:\\\\[^"'\r\n<>|?*]+|\/(?:Users|home)\/[^"'\r\n<>|?*\s]+/g);
          if (m) {
            for (const raw of m) {
              const dir = dirFromAgyPath(raw.replace(/\\\\/g, '\\'));
              if (dir) { tmp._cwd = normCwd(dir); break; }
            }
          }
        }
      } else if (s.slice(0, 4000).includes('"cwd"')) {
        try { const d = JSON.parse(s); const c = d.cwd || (d.payload || {}).cwd; if (c) tmp._cwd = normCwd(c); } catch { /* 略過 */ }
      }
      if (tmp._cwd) return tmp._cwd;
    }
    return '';
  }
  async function peekCwdOnce(file, source, sid, force = false) {
    const key = source + ':' + sid;
    if (sessionCwds.has(key) || (!force && cwdPeeked.has(file)) || source === 'gemini') return false;
    cwdPeeked.add(file);
    let fh;
    try {
      fh = await fsp.open(file, 'r');
      const st = await fh.stat();
      const headSize = Math.min(st.size, 512 * 1024);
      if (!headSize) return false;
      const buf = Buffer.allocUnsafe(headSize);
      const { bytesRead } = await fh.read(buf, 0, headSize, 0);
      if (bytesRead > 0) {
        const found = extractCwdFromChunk(buf.subarray(0, bytesRead).toString('utf8'), source);
        if (found) { sessionCwds.set(key, found); return true; }
      }
      if (source === 'agy' && st.size > headSize) {
        const tailSize = Math.min(st.size - headSize, 256 * 1024);
        const tbuf = Buffer.allocUnsafe(tailSize);
        const { bytesRead: tr } = await fh.read(tbuf, 0, tailSize, Math.max(0, st.size - tailSize));
        if (tr > 0) {
          const tailStr = tbuf.subarray(0, tr).toString('utf8');
          const nl = tailStr.indexOf('\n');
          const found = extractCwdFromChunk(nl >= 0 ? tailStr.slice(nl + 1) : tailStr, source);
          if (found) { sessionCwds.set(key, found); return true; }
        }
      }
    } catch { /* 略過 */ }
    finally { if (fh) await fh.close().catch(() => {}); }
    return false;
  }
  // Gemini：整份 JSON，每次有變就整份重算（單檔很小）。每則 gemini 回覆的 tokens：{ input, output, cached, thoughts, tool, total }
  async function readGemini(file, rec) {
    const st = await fsp.stat(file);
    if (st.size > 20 * 1024 * 1024) throw new Error('too big');
    const d = JSON.parse(await fsp.readFile(file, 'utf8'));
    const msgs = Array.isArray(d && d.messages) ? d.messages : [];
    const hash = String((d && d.projectHash) || path.basename(path.dirname(path.dirname(file)))).slice(0, 8);
    rec.project = 'gemini-' + hash;
    rec.hours = {};
    let lastStamp = '';
    for (const m of msgs) {
      const tk = m && m.tokens;
      if (!tk || typeof tk !== 'object') continue;
      const hour = localHour(m.timestamp);
      if (!hour) continue;
      const cached = int(tk.cached);
      add(rec.hours, hour, String(m.model || 'gemini').slice(0, 60), Math.max(0, int(tk.input) - cached), int(tk.output) + int(tk.thoughts), cached, 0);
      lastStamp = m.timestamp;
    }
    if (lastStamp) rec.stamp = lastStamp;
  }

  async function scanOnce() {
    let changed = false, cwdAdded = false;
    for (const [source, baseRaw] of Object.entries(roots || {})) {
      const bases = (Array.isArray(baseRaw) ? baseRaw : [baseRaw]).filter(Boolean);
      const matcher = source === 'gemini' ? isGeminiChat : source === 'agy' ? isAgyTranscript : isJsonl;
      for (const base of bases) {
        let readable = true; try { await fsp.access(base); } catch { readable = false; }
        const listed = new Set(source === 'agy' ? await listAgyTranscripts(base) : await listJsonl(base, [], 0, matcher));
        // 紀錄檔不見了（在 Claude 裡刪除了對話）：標成 gone，AI 員工馬上下班；用量照算（那些 token 確實用掉了）
        if (readable) {
          const prefix = path.resolve(base) + path.sep;
          for (const [file, rec] of Object.entries(files)) {
            const gone = !listed.has(file);
            if (rec.source === source && path.resolve(file).startsWith(prefix) && !!rec.gone !== gone) {
              files[file] = gone ? { ...rec, gone: true, seen: [] } : { ...rec, gone: false }; changed = true;
            }
          }
        }
        // 逐檔 stat 改成一批 32 個並行；真正有變動的檔才依序讀取。
        // 超過 24 小時沒動的舊紀錄檔，每 COLD_EVERY 輪才 stat 一次（紀錄越積越多，這部分成本會一直長）
        const fullStat = scanCount % COLD_EVERY === 0, wall = Date.now();
        const all = [...listed].filter(f => {
          if (fullStat) return true;
          const r = files[f];
          return !r || r.gone || source === 'gemini' || wall - (r.mtime || 0) < COLD_MS;
        }), stats = new Map();
        for (let i = 0; i < all.length; i += 32) {
          await Promise.all(all.slice(i, i + 32).map(async f => { try { stats.set(f, await fsp.stat(f)); } catch { /* 檔案剛好消失 */ } }));
        }
        for (const file of listed) {
          const st = stats.get(file); if (!st) continue;
          let rec = files[file];
          if (rec && rec.size === st.size) {
            if (wall - (rec.mtime || 0) < COLD_MS && await peekCwdOnce(file, source, rec.sid || sidOf(file, source))) cwdAdded = true;
            continue;
          }
          const prev = rec;
          rec = !rec || source === 'gemini' || st.size < (rec.off || 0)
            ? { source, size: 0, off: 0, project: '', seen: [], hours: {}, rl: null, last: null }   // 新檔或被改寫：從頭讀
            : structuredClone(rec);                                                                 // 在副本上讀，網頁同時讀取統計時才不會出錯
          if (source === 'gemini' && prev) rec.born = prev.born;
          try { if (source === 'gemini') await readGemini(file, rec); else await readFile(file, rec, source, st.size); } catch { continue; }
          rec.size = st.size;
          rec.sid = sidOf(file, source);
          if (rec._cwd) { sessionCwds.set(source + ':' + rec.sid, normCwd(rec._cwd)); delete rec._cwd; cwdAdded = true; }
          else if (!sessionCwds.has(source + ':' + rec.sid) && wall - Math.max(st.mtimeMs, rec.mtime || 0) < COLD_MS) {
            if (await peekCwdOnce(file, source, rec.sid)) cwdAdded = true;
          }
          const hinted = projHints.get(source + ':' + rec.sid);
          if (hinted) rec.project = hinted;
          rec.mtime = st.mtimeMs;
          const stamped = rec.stamp ? Date.parse(rec.stamp) : NaN;
          if (Number.isFinite(stamped)) rec.mtime = Math.max(rec.mtime, stamped);
          rec.born ||= rec.mtime;
          files[file] = rec;
          changed = true;
        }
      }
    }
    updated = now();
    scanCount++;
    if (changed) { rev++; await saveAsync(); }
    else if (cwdAdded) { rev++; }
    return changed || cwdAdded;
  }
  // 同一時間只掃一次；重複呼叫拿到同一個結果
  function scan() { return scanning ||= scanOnce().finally(() => { scanning = null; }); }

  const sessionTokens = () => cached('tokens', rev, computeSessionTokens);
  function computeSessionTokens() {
    const out = {};
    for (const [file, r] of Object.entries(files)) {
      const b = (out[(r.source || 'other') + ':' + (r.sid || sidOf(file, r.source))] ||= blank());
      for (const bym of Object.values(r.hours || {})) for (const x of Object.values(bym)) fold(b, x);
    }
    return out;
  }

  // 最近有寫紀錄檔的工作階段：'source:session' → { source, project, mtime, born, open }
  // 結果會隨時間變，所以每 5 秒才失效一次
  const recentSessions = (withinMs = 600e3) => cached('recent:' + withinMs, rev + ':' + Math.floor(now() / 5000), () => computeRecent(withinMs));
  function computeRecent(withinMs) {
    const t = now(), out = {};
    for (const [file, r] of Object.entries(files)) {
      const mt = r.mtime || 0;
      if (r.gone || t - mt > withinMs) continue;
      const key = (r.source || 'other') + ':' + (r.sid || sidOf(file, r.source));
      const o = (out[key] ||= { source: r.source || 'other', project: '', mtime: 0, born: mt });
      if (sessionCwds.has(key)) o.hasCwd = true;
      if (mt >= o.mtime) o.open = r.open;
      o.mtime = Math.max(o.mtime, mt);
      o.born = Math.min(o.born, r.born || mt);
      if (r.project && !o.project) o.project = r.project;
    }
    return out;
  }

  // 紀錄檔已被刪除的工作階段（主檔不在了；子代理的檔案一起算）：'source:session' 的集合
  const goneSessions = () => cached('gone', rev, computeGone);
  function computeGone() {
    const alive = new Set(), gone = new Set();
    for (const [file, r] of Object.entries(files)) {
      const key = (r.source || 'other') + ':' + (r.sid || sidOf(file, r.source));
      (r.gone ? gone : alive).add(key);
    }
    for (const k of alive) gone.delete(k);
    return gone;
  }

  function push(ev) {
    const src = String(ev.source || 'other').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'other';
    const project = String(ev.project || '').replace(/[\u0000-\u001f]/g, '').slice(0, 60);
    const rec = (pushed[src + '|' + project] ||= { source: src, project, hours: {} });
    add(rec.hours, localHour(now()), String(ev.model || src).slice(0, 60), int(ev.input), int(ev.output), int(ev.cache_read), int(ev.cache_write));
    rev++;
    saveSoon();
  }
  // 外部平台每則回報都寫檔太頻繁：合併成最多每 2 秒一次
  let saveTimer = null;
  function saveSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; saveAsync(); }, 2000);
    if (saveTimer.unref) saveTimer.unref();
  }
  function flush() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveSync(); } }

  const priceStamp = () => { try { return JSON.stringify(prices() || ''); } catch { return ''; } };
  // 摘要的結果只在資料、日期或自訂單價變動時重算；「掃描中」「更新時間」每次都取最新值
  function summary(days = 14) {
    const base = cached('summary:' + days, rev + ':' + localDay(new Date(now())) + ':' + priceStamp(), () => computeSummary(days));
    return { ...base, updated, scanning: !!scanning };
  }
  function computeSummary(days) {
    const t = new Date(now()), today = localDay(t);
    // 日表可短於一週，週用量、花費與排行榜固定統計今天及前六天。
    const span = Math.max(7, days);
    const dayList = Array.from({ length: span }, (_, k) => localDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() - (span - 1 - k))));
    const d7 = new Set(dayList.slice(-7)), daySet = new Set(dayList);
    const perDay = Object.fromEntries(dayList.map(d => [d, {}]));
    const perDayProj = Object.fromEntries(dayList.map(d => [d, {}]));
    const hours = Array.from({ length: 24 }, () => ({}));
    const models = {}, modelBySrc = {}, modelByProj = {}, projects = {}, totals = { today: {}, week: {}, all: {} }, rate = {};
    // 花費估算（美元）：不認得單價的模型不計價，另外列在 unpriced
    const overrides = prices(), ym = today.slice(0, 7), unpriced = new Set();
    const usd = { today: {}, week: {}, month: {}, all: {} }, dayUsd = {}, modelUsd = {}, projUsd = {};
    let month = 0, todayTotal = 0, cacheSavedWeek = 0, cacheSavedMonth = 0;
    const addTo = (o, k, v) => { o[k] = (o[k] || 0) + v; };
    for (const r of [...Object.values(files), ...Object.values(pushed)]) {
      const src = r.source || 'other';
      const pk = src + '\u0000' + (r.project || '（未命名）');
      if (r.rl && (!rate[src] || String(r.rl.at || '') > String(rate[src].at || ''))) rate[src] = r.rl;
      for (const [hour, bym] of Object.entries(r.hours || {})) {
        const day = hour.slice(0, 10);
        for (const [model, b] of Object.entries(bym)) {
          fold((totals.all[src] ||= blank()), b);
          const u = costLib.costOf(model, b, overrides);
          const saved = costLib.savedByCache ? costLib.savedByCache(model, b, overrides) : 0;
          if (u == null) unpriced.add(model);
          else {
            addTo(usd.all, src, u);
            if (day.startsWith(ym)) { month += u; addTo(usd.month, src, u); cacheSavedMonth += saved; }
          }
          if (!daySet.has(day)) continue;
          fold((perDay[day][src] ||= blank()), b);
          fold((perDayProj[day][pk] ||= blank()), b);
          if (u != null) addTo(dayUsd, day, u);
          if (d7.has(day)) {
            fold((totals.week[src] ||= blank()), b);
            fold((models[model] ||= blank()), b);
            fold(((modelBySrc[model] ||= {})[src] ||= blank()), b);
            fold(((modelByProj[model] ||= {})[pk] ||= blank()), b);
            fold((projects[pk] ||= blank()), b);
            cacheSavedWeek += saved;
            if (u != null) { addTo(usd.week, src, u); addTo(modelUsd, model, u); addTo(projUsd, pk, u); }
          }
          if (day === today) {
            fold((totals.today[src] ||= blank()), b);
            const hi = Number(hour.slice(11, 13));
            if (Number.isInteger(hi) && hi >= 0 && hi < 24) fold((hours[hi][src] ||= blank()), b);
            if (u != null) { addTo(usd.today, src, u); todayTotal += u; }
          }
        }
      }
    }
    return {
      updated, scanning: !!scanning, today,
      days: dayList.slice(span - days).map(date => ({ date, src: perDay[date], proj: perDayProj[date], usd: dayUsd[date] || 0 })),
      hours, totals,
      models: Object.entries(models).sort((a, b) => total(b[1]) - total(a[1])).slice(0, 12)
        .map(([m, b]) => [m, b, modelUsd[m] ?? null, modelBySrc[m] || {}, modelByProj[m] || {}]),
      projects: Object.entries(projects).sort((a, b) => total(b[1]) - total(a[1])).slice(0, 12)
        .map(([k, b]) => { const [source, project] = k.split('\u0000'); return { source, project, key: k, b, usd: projUsd[k] ?? null }; }),
      rate,
      costs: { today: usd.today, week: usd.week, monthBySource: usd.month, all: usd.all, todayTotal, month, cacheSavedWeek, cacheSavedMonth, estimate: true },
      unpriced: [...unpriced].slice(0, 12),
      fields: ['input', 'output', 'cache_read', 'cache_write', 'calls']
    };
  }

  // 每個工作階段的估算花費：'source:session' → 美元（給 AI 員工卡片用）
  const sessionCosts = () => cached('session-costs', rev + ':' + priceStamp(), () => {
    const out = {}, overrides = prices();
    for (const [file, r] of Object.entries(files)) {
      const key = (r.source || 'other') + ':' + (r.sid || sidOf(file, r.source));
      for (const bym of Object.values(r.hours || {})) for (const [model, b] of Object.entries(bym)) {
        const u = costLib.costOf(model, b, overrides);
        if (u != null) out[key] = (out[key] || 0) + u;
      }
    }
    return out;
  });

  // hooks 送來 cwd 時順便記下工作階段對應的專案名稱（AGY 的 transcript.jsonl 不含頂層 cwd 欄位時可直接對齊）
  function noteProject(source, sid, cwd) {
    const src = String(source || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
    const id = String(sid || '').trim();
    const rawCwd = String(cwd || '').trim();
    const proj = shortProject(rawCwd);
    if (!src || !id || !proj) return;
    if (rawCwd) sessionCwds.set(src + ':' + id, normCwd(rawCwd));
    projHints.set(src + ':' + id, proj);
    let hit = false;
    for (const r of Object.values(files)) {
      if (r.source === src && r.sid === id && r.project !== proj) { r.project = proj; hit = true; }
    }
    if (hit) { rev++; saveSoon(); }
  }

  const cwdOf = key => sessionCwds.get(String(key || '')) || '';
  const hasCwd = key => sessionCwds.has(String(key || ''));
  async function ensureCwd(key) {
    const k = String(key || '');
    if (!k) return '';
    if (sessionCwds.has(k)) return sessionCwds.get(k);
    if (!Object.keys(files).length) await scan();
    if (sessionCwds.has(k)) return sessionCwds.get(k);
    for (const [file, r] of Object.entries(files)) {
      const sid = r.sid || sidOf(file, r.source);
      if ((r.source || 'other') + ':' + sid === k) {
        if (await peekCwdOnce(file, r.source, sid, true)) rev++;
        if (sessionCwds.has(k)) return sessionCwds.get(k);
      }
    }
    return '';
  }

  load();
  return { scan, sessionTokens, sessionCosts, recentSessions, goneSessions, push, noteProject, cwdOf, hasCwd, ensureCwd, summary, flush, _files: () => files };
};
module.exports.defaultRoots = defaultRoots;
module.exports.sidOf = sidOf;
