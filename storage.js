// Atomic JSON storage with last-known-good recovery. Never silently replace damaged files.
const fs = require('fs');
const path = require('path');
const issues = [];
// 讀取、等待系統加密、寫回設定必須依序完成，避免兩次修改用同一份舊資料互相覆蓋。
let pendingWrite = Promise.resolve();
function configChange(handler) {
  return (...args) => {
    const result = pendingWrite.then(() => handler(...args));
    pendingWrite = result.catch(() => {}); // 錯誤交給呼叫端，下一次儲存仍可執行
    return result;
  };
}

function report(file, error) {
  const item = { file: path.basename(file), message: String(error.message || error), at: Date.now() };
  issues.push(item);
  if (issues.length > 30) issues.shift();
}
function read(file, fallback, valid = () => true) {
  for (const candidate of [file, file + '.bak']) {
    try {
      const value = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!valid(value)) throw new Error('資料格式不正確');
      if (candidate !== file) report(file, new Error('已從備份復原；原始檔保留供檢查'));
      return value;
    } catch (e) { if (e.code !== 'ENOENT') report(candidate, e); }
  }
  return structuredClone(fallback);
}
// 本程序自己寫入過的檔案：內容一定是合法 JSON，下次不必再讀回來解析驗證
// 以「大小＋修改時間」比對：檔案被外部程式動過就當作沒驗證過，照舊解析檢查
const verified = new Map();
const stamp = st => st.size + ':' + st.mtimeMs;
// 大檔案（例如監控歷史）的 .bak 最多每 BIG_BAK_EVERY_MS 更新一次，避免每分鐘複製數 MB
const BIG = 256 * 1024, BIG_BAK_EVERY_MS = 5 * 60e3;
const lastBak = new Map();
function write(file, value, { compact = false } = {}) {
  const temp = file + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(temp, compact ? JSON.stringify(value) : JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
    let st = null; try { st = fs.statSync(file); } catch { /* 還沒有舊檔 */ }
    if (st) {
      const trusted = verified.get(file) === stamp(st);
      const skipBak = st.size > BIG && trusted && Date.now() - (lastBak.get(file) || 0) < BIG_BAK_EVERY_MS;
      if (!skipBak) {
        try {
          if (!trusted) JSON.parse(fs.readFileSync(file, 'utf8'));
          fs.copyFileSync(file, file + '.bak'); lastBak.set(file, Date.now());
        } catch (e) { report(file, e); }
      }
    }
    fs.renameSync(temp, file);
    try { verified.set(file, stamp(fs.statSync(file))); } catch { verified.delete(file); }
  } catch (e) { report(file, e); throw new Error('無法儲存 ' + path.basename(file) + '：' + e.message); }
}
const allowed = new Set(['accounts.json', 'monitors.json', 'settings.json']);
// API 與拓撲共同匯入。寫入任一檔前先記下原值，若程序中斷，下次開啟先還原。
const pairNames = ['monitors.json', 'topology.json'];
const rollbackFile = dir => path.join(dir, 'monitor-topology.rollback.json');
function rollbackPair(dir) {
  const journal = rollbackFile(dir);
  if (!fs.existsSync(journal)) return;
  const previous = JSON.parse(fs.readFileSync(journal, 'utf8'));
  if (!Array.isArray(previous) || previous.length !== pairNames.length ||
      previous.some(v => v !== null && typeof v !== 'string')) throw new Error('無法還原監控匯入紀錄');
  for (const [i, name] of pairNames.entries()) {
    const file = path.join(dir, name);
    const old = previous[i];
    if (old === null) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } else if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== old) {
      fs.writeFileSync(file + '.restore', old, { mode: 0o600 });
      fs.renameSync(file + '.restore', file);
    }
    verified.delete(file);
  }
  fs.unlinkSync(journal);
}
function saveMonitorTopology(dir, monitors, topology) {
  const journal = rollbackFile(dir);
  if (fs.existsSync(journal)) throw new Error('前次匯入尚未還原，請重新啟動');
  const previous = pairNames.map(name => {
    const file = path.join(dir, name);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  });
  write(journal, previous, { compact: true });
  try {
    write(path.join(dir, pairNames[0]), monitors);
    write(path.join(dir, pairNames[1]), topology);
    fs.unlinkSync(journal);
  } catch (e) {
    rollbackPair(dir);
    throw e;
  }
}
function recover(dir) {
  rollbackPair(dir);
  const journal = path.join(dir, 'config-import.pending.json');
  if (!fs.existsSync(journal)) return;
  const entries = read(journal, null, x => Array.isArray(x) && x.length === 3 && new Set(x.map(e => e.name)).size === 3 && x.every(e => allowed.has(e.name) && e.value && typeof e.value === 'object'));
  if (!entries) throw new Error('設定匯入日誌無法讀取；請從備份復原後重新啟動');
  for (const entry of entries) write(path.join(dir, entry.name), entry.value);
  fs.unlinkSync(journal);
}
function transaction(dir, entries) {
  if (entries.length !== 3 || new Set(entries.map(e => e.name)).size !== 3 || entries.some(e => !allowed.has(e.name))) throw new Error('不支援的設定交易');
  write(path.join(dir, 'config-import.pending.json'), entries);
  recover(dir);
}
module.exports = { read, write, issues, saveMonitorTopology, transaction, recover, configChange };
