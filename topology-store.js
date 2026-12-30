// 關聯拓撲的共用設定：存在主程式，所有開著看板的畫面看到同一份。
// rev 每次儲存加一。畫面送來的 rev 不是最新版時不寫入，避免兩邊同時修改互相覆蓋。
const storage = require('./storage');
const Topology = require('./web/topology');

module.exports = function createTopologyStore({ file, onChange = () => {}, read = storage.read, write = storage.write }) {
  const saved = read(file, {}, x => x && typeof x === 'object' && !Array.isArray(x));
  let doc = { rev: Math.max(0, Math.floor(Number(saved.rev)) || 0), ...Topology.shared(saved) };

  function save(input, persist = write) {
    if (!input || typeof input !== 'object' || !Array.isArray(input.links) || !Array.isArray(input.hostLinks)) return { ok: false, error: '拓撲設定格式不正確' };
    const next = Topology.shared(input);
    // 同一份內容重送不算修改
    if (JSON.stringify(next) === JSON.stringify(Topology.shared(doc)) && doc.rev) return { ok: true, doc };
    if (Number(input.rev) !== doc.rev) return { ok: false, conflict: true, doc };
    const saving = { rev: doc.rev + 1, ...next };
    persist(file, saving);          // 寫入失敗會丟出例外，記憶體維持原本的版本
    doc = saving;
    onChange(doc);
    return { ok: true, doc };
  }
  return { get: () => doc, save };
};
