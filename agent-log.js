// =============================================================
//  AI 員工事件日誌（給「工作階段回放」用）：每個 hooks 事件一行 JSON，只留在使用者資料夾
//  內容只有：時間、平台、工作階段代號、專案資料夾名稱、事件類型、工具名稱、工具類別、工作類別
//  不存對話內容、檔名、完整路徑。超過 maxBytes 就換檔（保留一份 .old），讀取時超過 keepMs 的不回傳。
// =============================================================
const fs = require('fs'), path = require('path');

module.exports = function createAgentLog({ file, now = Date.now, maxBytes = 2 * 1024 * 1024, keepMs = 7 * 24 * 3600e3, flushMs = 1000 } = {}) {
  let buf = [], timer = null, size = -1;

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!buf.length || !file) return;
    const text = buf.join(''); buf = [];
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (size < 0) { try { size = fs.statSync(file).size; } catch { size = 0; } }
      if (size > maxBytes) { try { fs.renameSync(file, file + '.old'); } catch { /* 忽略 */ } size = 0; }
      fs.appendFileSync(file, text, 'utf8');
      size += Buffer.byteLength(text);
    } catch { /* 日誌寫不進去不影響功能 */ }
  }

  function append(rec) {
    if (!file || !rec) return;
    buf.push(JSON.stringify({ t: now(), ...rec }) + '\n');
    if (!timer) { timer = setTimeout(flush, flushMs); if (timer.unref) timer.unref(); }
  }

  function parse(f, since, out) {
    let text; try { text = fs.readFileSync(f, 'utf8'); } catch { return; }
    for (const ln of text.split('\n')) {
      if (!ln) continue;
      try { const r = JSON.parse(ln); if (r && Number.isFinite(r.t) && r.t >= since) out.push(r); } catch { /* 寫到一半的行 */ }
    }
  }

  // sinceMs：只要這個時間之後的；limit：最多回幾筆（取最新的）
  function read({ sinceMs = now() - 24 * 3600e3, limit = 5000 } = {}) {
    flush();
    const since = Math.max(sinceMs, now() - keepMs), out = [];
    if (file) { parse(file + '.old', since, out); parse(file, since, out); }
    out.sort((a, b) => a.t - b.t);
    return out.length > limit ? out.slice(-limit) : out;
  }

  return { append, read, flush };
};
