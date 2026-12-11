// =============================================================
//  本機 token 實際用量：讀 Claude Code／Codex 的本機紀錄檔裡的「數字」（不讀、不存任何對話內容）
//    claude  ~/.claude/projects/**/*.jsonl   每則回覆的 message.usage
//    codex   ~/.codex/sessions/**/*.jsonl    event_msg / token_count（含額度 %）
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
  return {
    claude: path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects'),
    codex: path.join(env.CODEX_HOME || path.join(home, '.codex'), 'sessions'),
    gemini: path.join(env.GEMINI_CLI_HOME || home, '.gemini', 'tmp')      // 實驗性：欄位對不上就讀不到，不會影響其他來源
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
  return stem;
}

// 不跟隨符號連結，避免繞出紀錄資料夾或無限迴圈
const isJsonl = p => p.endsWith('.jsonl');
// Gemini CLI 的對話紀錄：~/.gemini/tmp/<專案雜湊>/chats/session-*.json（整份 JSON，不是一行一筆）
const isGeminiChat = p => /[\\/]chats[\\/][^\\/]+\.json$/.test(p);
async function listJsonl(dir, out = [], depth = 0, match = isJsonl) {
  if (depth > 8 || out.length > 20000) return out;
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) await listJsonl(p, out, depth + 1, match);
    else if (e.isFile() && match(p)) out.push(p);
  }
  return out;
}

module.exports = function createTokenUsage({ roots = defaultRoots(), cacheFile = null, now = Date.now, yieldEvery = 2000, prices = () => null } = {}) {
  let files = {};      // path → { source, size, off, project, seen[], hours{}, rl, sid, mtime, born, open, stamp, model, last }
  let pushed = {};     // 'source|project' → { source, project, hours{} }
  let remote = {};     // 另一台電腦送來的用量：deviceId → { exportedAt, records[] }（只在記憶體）
  let updated = 0, scanning = null;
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
  function save() {
    if (!cacheFile) return;
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile + '.tmp', JSON.stringify({ v: 1, updated, files, pushed }), { mode: 0o600 });
      fs.renameSync(cacheFile + '.tmp', cacheFile);
    } catch { /* 快取寫不進去不影響功能 */ }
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

  // Codex：Windows 在檔案還開著寫入時不一定更新「修改時間」，忙不忙要看紀錄內容本身（只看每行開頭）
  function codexHead(head, rec) {
    const at = head.indexOf('"timestamp":"');
    if (at >= 0) rec.stamp = head.slice(at + 13, head.indexOf('"', at + 13));
    if (head.includes('"type":"task_started"')) rec.open = true;
    else if (head.includes('"type":"task_complete"') || head.includes('"type":"turn_aborted"')) rec.open = false;
  }
  // 大多數行用不到：先在 Buffer 上比對，需要才解碼成字串（Codex 紀錄一行動輒數 KB～數 MB）
  function lineNeeded(buf, rec, source) {
    if (!rec.project && buf.subarray(0, 4000).includes('"cwd"')) return true;
    if (source === 'claude') return buf.includes('"usage"');
    return buf.includes('token_count') || buf.subarray(0, 200).includes('"type":"turn_context"');
  }

  function line(text, rec, source, seen) {
    if (!rec.project && text.slice(0, 4000).includes('"cwd"')) {
      try { const d = JSON.parse(text); const cwd = d.cwd || (d.payload || {}).cwd; if (cwd) rec.project = shortProject(cwd); } catch { /* 忽略 */ }
    }
    const need = source === 'claude' ? '"usage"' : 'token_count';
    if (!text.includes(need) && !(source === 'codex' && text.slice(0, 200).includes('"type":"turn_context"'))) return;
    let d; try { d = JSON.parse(text); } catch { return; }
    if (source === 'claude') claudeLine(d, rec, seen); else codexLine(d, rec);
  }

  async function readFile(file, rec, source, size) {
    const seen = new Set(rec.seen || []);
    const fh = await fsp.open(file, 'r');
    try {
      let pos = rec.off || 0, rest = Buffer.alloc(0), n = 0;
      const buf = Buffer.allocUnsafe(Math.min(CHUNK, Math.max(1, size - pos)));   // 整個檔案共用同一塊緩衝區
      while (pos < size) {
        const len = Math.min(buf.length, size - pos);
        const { bytesRead } = await fh.read(buf, 0, len, pos);
        if (!bytesRead) break;
        let data = rest.length ? Buffer.concat([rest, buf.subarray(0, bytesRead)]) : buf.subarray(0, bytesRead);
        const base = pos - rest.length;
        pos += bytesRead;
        let start = 0, nl;
        while ((nl = data.indexOf(10, start)) >= 0) {
          const lb = data.subarray(start, nl);
          if (source === 'codex') codexHead(lb.toString('utf8', 0, 240), rec);
          if (lineNeeded(lb, rec, source)) line(lb.toString('utf8'), rec, source, seen);
          start = nl + 1;
          if (++n % yieldEvery === 0) await new Promise(r => setImmediate(r));
        }
        rest = Buffer.from(data.subarray(start));          // 緩衝區下一輪會被覆寫，殘行要複製出來
        rec.off = base + start;                         // 寫到一半的最後一行：下次再讀
      }
    } finally { await fh.close(); }
    rec.seen = [...seen].slice(-4000);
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
    let changed = false;
    for (const [source, base] of Object.entries(roots || {})) {
      if (!base) continue;
      let readable = true; try { await fsp.access(base); } catch { readable = false; }
      const listed = new Set(await listJsonl(base, [], 0, source === 'gemini' ? isGeminiChat : isJsonl));
      // 紀錄檔不見了（在 Claude 裡刪除了對話）：標成 gone，AI 員工馬上下班；用量照算（那些 token 確實用掉了）
      if (readable) {
        const prefix = path.resolve(base) + path.sep;
        for (const [file, rec] of Object.entries(files)) {
          const gone = !listed.has(file);
          if (rec.source === source && path.resolve(file).startsWith(prefix) && !!rec.gone !== gone) {
            files[file] = { ...rec, gone }; changed = true;
          }
        }
      }
      // 逐檔 stat 改成一批 32 個並行；真正有變動的檔才依序讀取
      const all = [...listed], stats = new Map();
      for (let i = 0; i < all.length; i += 32) {
        await Promise.all(all.slice(i, i + 32).map(async f => { try { stats.set(f, await fsp.stat(f)); } catch { /* 檔案剛好消失 */ } }));
      }
      for (const file of listed) {
        const st = stats.get(file); if (!st) continue;
        let rec = files[file];
        if (rec && rec.size === st.size) continue;
        const prev = rec;
        rec = !rec || source === 'gemini' || st.size < (rec.off || 0)
          ? { source, size: 0, off: 0, project: '', seen: [], hours: {}, rl: null, last: null }   // 新檔或被改寫：從頭讀
          : structuredClone(rec);                                                                 // 在副本上讀，網頁同時讀取統計時才不會出錯
        if (source === 'gemini' && prev) rec.born = prev.born;
        try { if (source === 'gemini') await readGemini(file, rec); else await readFile(file, rec, source, st.size); } catch { continue; }
        rec.size = st.size;
        rec.sid = sidOf(file, source);
        rec.mtime = st.mtimeMs;
        const stamped = rec.stamp ? Date.parse(rec.stamp) : NaN;
        if (Number.isFinite(stamped)) rec.mtime = Math.max(rec.mtime, stamped);
        rec.born ||= rec.mtime;
        files[file] = rec;
        changed = true;
      }
    }
    updated = now();
    if (changed) { rev++; save(); }
    return changed;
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
    saveTimer = setTimeout(() => { saveTimer = null; save(); }, 2000);
    if (saveTimer.unref) saveTimer.unref();
  }
  function flush() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; save(); } }

  // 摘要的結果只在資料或日期變動時重算；「掃描中」「更新時間」每次都取最新值
  function summary(days = 14) {
    const base = cached('summary:' + days, rev + ':' + localDay(new Date(now())), () => computeSummary(days));
    return { ...base, updated, scanning: !!scanning };
  }
  function computeSummary(days) {
    const t = new Date(now()), today = localDay(t);
    const dayList = Array.from({ length: days }, (_, k) => localDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() - (days - 1 - k))));
    const d7 = new Set(dayList.slice(-7)), daySet = new Set(dayList);
    const perDay = Object.fromEntries(dayList.map(d => [d, {}]));
    const hours = Array.from({ length: 24 }, () => ({}));
    const models = {}, projects = {}, totals = { today: {}, week: {}, all: {} }, rate = {};
    // 花費估算（美元）：不認得單價的模型不計價，另外列在 unpriced
    const overrides = prices(), ym = today.slice(0, 7), unpriced = new Set();
    const usd = { today: {}, week: {}, all: {} }, dayUsd = {}, modelUsd = {}, projUsd = {};
    let month = 0, todayTotal = 0;
    const addTo = (o, k, v) => { o[k] = (o[k] || 0) + v; };
    for (const r of [...Object.values(files), ...Object.values(pushed), ...remoteRecords()]) {
      const src = r.source || 'other';
      if (r.rl && (!rate[src] || String(r.rl.at || '') > String(rate[src].at || ''))) rate[src] = r.rl;
      for (const [hour, bym] of Object.entries(r.hours || {})) {
        const day = hour.slice(0, 10);
        for (const [model, b] of Object.entries(bym)) {
          fold((totals.all[src] ||= blank()), b);
          const u = costLib.costOf(model, b, overrides);
          if (u == null) unpriced.add(model);
          else { addTo(usd.all, src, u); if (day.startsWith(ym)) month += u; }
          if (!daySet.has(day)) continue;
          fold((perDay[day][src] ||= blank()), b);
          if (u != null) addTo(dayUsd, day, u);
          if (d7.has(day)) {
            const pk = src + '\u0000' + (r.project || '（未命名）');
            fold((totals.week[src] ||= blank()), b);
            fold((models[model] ||= blank()), b);
            fold((projects[pk] ||= blank()), b);
            if (u != null) { addTo(usd.week, src, u); addTo(modelUsd, model, u); addTo(projUsd, pk, u); }
          }
          if (day === today) {
            fold((totals.today[src] ||= blank()), b);
            fold((hours[Number(hour.slice(11, 13))][src] ||= blank()), b);
            if (u != null) { addTo(usd.today, src, u); todayTotal += u; }
          }
        }
      }
    }
    return {
      updated, scanning: !!scanning, today,
      days: dayList.map(date => ({ date, src: perDay[date], usd: dayUsd[date] || 0 })),
      hours, totals,
      models: Object.entries(models).sort((a, b) => total(b[1]) - total(a[1])).slice(0, 8).map(([m, b]) => [m, b, modelUsd[m] ?? null]),
      projects: Object.entries(projects).sort((a, b) => total(b[1]) - total(a[1])).slice(0, 8)
        .map(([k, b]) => { const [source, project] = k.split('\u0000'); return { source, project, b, usd: projUsd[k] ?? null }; }),
      rate,
      costs: { today: usd.today, week: usd.week, all: usd.all, todayTotal, month, estimate: true },
      unpriced: [...unpriced].slice(0, 12),
      devices: 1 + Object.keys(remote).length,
      fields: ['input', 'output', 'cache_read', 'cache_write', 'calls']
    };
  }

  // 每個工作階段的估算花費：'source:session' → 美元（給 AI 員工卡片用）
  const sessionCosts = () => cached('session-costs', rev, () => {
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

  // ---------- 多台電腦合併 ----------
  // 這台電腦自己的用量，依「平台｜專案」彙整成小檔案（只留最近 40 天），放進總 PM 的同步資料夾讓另一台讀；
  // 另一台的用量只在記憶體裡合併進統計，不寫回本機快取，也不會再被轉出去（避免重複計算）。
  const HOUR_KEY = /^\d{4}-\d{2}-\d{2} \d{2}$/;
  function exportShared(deviceId) {
    const t = new Date(now()), cut = localDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 40));
    const agg = {};
    for (const r of [...Object.values(files), ...Object.values(pushed)]) {
      const key = (r.source || 'other') + '|' + (r.project || '');
      const o = (agg[key] ||= { source: r.source || 'other', project: r.project || '', hours: {} });
      for (const [hour, bym] of Object.entries(r.hours || {})) {
        if (hour.slice(0, 10) < cut) continue;
        for (const [model, b] of Object.entries(bym)) fold(((o.hours[hour] ||= {})[model] ||= blank()), b);
      }
    }
    return { app: 'llm-token-sync', format: 1, deviceId: String(deviceId || ''), exportedAt: now(), records: Object.values(agg).filter(r => Object.keys(r.hours).length) };
  }
  function cleanRemote(data) {
    if (!data || data.app !== 'llm-token-sync' || data.format !== 1 || !Array.isArray(data.records)) return null;
    const records = [];
    for (const r of data.records.slice(0, 2000)) {
      if (!r || typeof r.hours !== 'object' || !r.hours) continue;
      const hoursOut = {};
      for (const [h, bym] of Object.entries(r.hours).slice(0, 40 * 24)) {
        if (!HOUR_KEY.test(h) || !bym || typeof bym !== 'object') continue;
        for (const [m, b] of Object.entries(bym).slice(0, 40)) {
          if (!Array.isArray(b)) continue;
          (hoursOut[h] ||= {})[String(m).slice(0, 60)] = [0, 1, 2, 3, 4].map(i => int(b[i]));
        }
      }
      if (Object.keys(hoursOut).length) records.push({ source: String(r.source || 'other').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'other', project: String(r.project || '').slice(0, 60), hours: hoursOut });
    }
    return { exportedAt: Number(data.exportedAt) || 0, records };
  }
  // map：deviceId → 讀到的原始檔案內容；內容沒變就不動快取
  function setRemote(map) {
    const next = {};
    for (const [id, data] of Object.entries(map || {})) { const c = cleanRemote(data); if (c) next[String(id).slice(0, 40)] = c; }
    const same = Object.keys(next).length === Object.keys(remote).length && Object.entries(next).every(([id, c]) => remote[id] && remote[id].exportedAt === c.exportedAt);
    if (same) return false;
    remote = next; rev++; return true;
  }
  function remoteRecords() { return Object.values(remote).flatMap(d => d.records); }

  load();
  return { scan, sessionTokens, sessionCosts, recentSessions, goneSessions, push, summary, flush, exportShared, setRemote, _files: () => files };
};
module.exports.defaultRoots = defaultRoots;
module.exports.sidOf = sidOf;
