// =============================================================
//  決策紀錄：你在畫面上回覆過的核准與選擇題，存成一份可查詢的清單（只留在使用者資料夾的 decisions.json）
//  每筆：時間、平台、專案資料夾名稱、題目與選項、選了什麼、補充說明、事後補寫的理由、風險、等了多久
//  存檔前先遮蔽看得出來的金鑰與密碼（盡力而為，不保證找得到所有格式）。最多 max 筆、保留 keepMs。
// =============================================================
const fs = require('fs');
const storage = require('./storage');

const MASK = '[已遮蔽]';
const RULES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, MASK],
  [/\b(Authorization|Proxy-Authorization|Cookie|X-Api-Key)(["']?\s*[:=]\s*["']?)[^"'\r\n]+/gi, `$1$2${MASK}`],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${MASK}`],
  [/\b(sk|pk|rk)[-_][\w-]{12,}|\bgh[pousr]_\w{16,}|\bgithub_pat_\w{16,}|\bglpat-[\w-]{12,}|\bxox[a-z]-[\w-]{8,}|\bAKIA[0-9A-Z]{12,}|\bAIza[\w-]{20,}|\bnpm_\w{20,}/g, MASK],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}(\.[\w-]*)?/g, MASK],
  [/(\w+:\/\/[^\s/:@"']*:)[^\s@/"']+@/g, `$1${MASK}@`],
  // 名稱裡有 password、token… 的變數、參數與 JSON 欄位（--password x、API_KEY=x、"secret": "x"）
  [/([\w-]*(?:password|passwd|pwd|secret|token(?!s)|api[-_]?key|access[-_]?key|private[-_]?key|credential)[\w-]*["']?(?:\s*[:=]\s*|\s+(?=["']?[^\s-]*\d)))("[^"]*"|'[^']*'|[^\s"',;&]+)/gi, `$1${MASK}`]
];
const mask = s => RULES.reduce((text, [re, to]) => text.replace(re, to), String(s ?? ''));
const cut = (s, n) => { const t = mask(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''); return t.length > n ? t.slice(0, n) + '…' : t; };

module.exports = function createDecisionLog({ file, now = Date.now, max = 1000, keepMs = 180 * 86400e3, onError = () => {} } = {}) {
  let rows = null;
  const load = () => rows ||= storage.read(file, [], Array.isArray).filter(r => r && r.id && Number.isFinite(r.t));
  // 寫不進去時不影響回覆 AI，但要留下錯誤紀錄；改理由、清除則由呼叫端回報失敗
  function save(next) {
    storage.write(file, next, { compact: true });
    rows = next;
  }
  function add(rec) {
    try {
      const row = {
        id: String(rec.id), t: now(), source: rec.source, project: cut(rec.project, 60), kind: rec.kind, outcome: rec.outcome,
        waitMs: Math.max(0, Math.round(rec.waitMs || 0)), risk: rec.risk?.level || '', why: cut(rec.risk?.why, 60),
        questions: rec.questions.map((q, i) => ({
          question: cut(q.question, 1000),
          options: q.options.map(o => ({ label: cut(o.label, 200), ...(o.description ? { description: cut(o.description, 300) } : {}) })),
          picks: rec.picks?.[i] || []
        })),
        note: cut(rec.note, 2000), reason: ''
      };
      save([...load(), row].filter(r => now() - r.t <= keepMs).slice(-max));
      return row;
    } catch (e) { onError(e); return null; }
  }
  const list = () => load().filter(r => now() - r.t <= keepMs).slice().reverse();
  function setReason(id, text) {
    if (!load().some(r => r.id === id)) return null;
    save(rows.map(r => r.id === id ? { ...r, reason: cut(text, 1000).trim() } : r));
    return rows.find(r => r.id === id);
  }
  // 清除要連備份一起刪，否則下次讀檔會從備份復原
  function clear() {
    for (const f of [file, file + '.bak', file + '.tmp']) fs.rmSync(f, { force: true });
    rows = [];
  }
  return { add, list, setReason, clear };
};
module.exports.mask = mask;
