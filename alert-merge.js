// 依關聯設定合併 API 異常通知：
//   根因：通知內加上可能影響的系統
//   被強依賴牽連的系統：只留事件紀錄，不重複彈通知。根因恢復後它仍然異常，才補發通知
// 只看「已經通知過、而且現在仍異常」的根因，所以不會有完全沒通知到的異常。
const T = require('./web/topology');

module.exports = function createAlertMerge({ getConfig, getMonitors }) {
  const announced = new Set(), deferred = new Map();       // deferred：系統 → 根因消失後連續幾次仍異常
  const live = () => getMonitors().filter(m => m.enabled !== false);
  const systemOf = m => m.system || '未分類';
  const redOnes = name => live().filter(m => systemOf(m) === name && m.current === 'red');

  function view(scope) {
    const items = live().map(m => ({ m, level: m.current === 'red' ? 'red' : 'green' })).sort((a, b) => (b.level === 'red') - (a.level === 'red'));
    const groups = new Map();
    if (scope === 'system') {
      for (const x of items) {
        if (!groups.has(systemOf(x.m))) groups.set(systemOf(x.m), { name: systemOf(x.m), level: x.level, rows: [] });
        groups.get(systemOf(x.m)).rows.push(x);
      }
    }
    const list = scope === 'system' ? [...groups.values()] : T.groupHosts(items);
    const all = T.normalize(getConfig());
    return T.analyze({ ...all, focus: '', onlyIssues: false }, list, scope);
  }
  function causesOf(name) {
    const out = new Set(view('system').nodes.find(n => n.name === name)?.strongCauses || []);
    const mine = redOnes(name);
    if (!out.size && mine.length) {
      // 主機關聯：這個系統每一支異常的 API 都要找得到根因，才算被牽連
      const nodes = new Map(view('api').nodes.map(n => [n.name, n.strongCauses]));
      const per = mine.map(m => {
        const hosts = new Set(nodes.get(T.hostOf(m.host)) || []);
        return live().filter(x => x.current === 'red' && hosts.has(T.hostOf(x.host)) && systemOf(x) !== name).map(systemOf);
      });
      if (per.every(list => list.length)) per.flat().forEach(n => out.add(n));
    }
    out.delete(name);
    return [...out].filter(n => announced.has(n));
  }

  // 每次要發系統通知前呼叫。回傳 { note, silent }
  function explain(name, down) {
    if (!down) {
      if (redOnes(name).length) return {};              // 只恢復了一部分
      announced.delete(name);
      return deferred.delete(name) ? { silent: '異常時未另外通知' } : {};
    }
    const causes = causesOf(name);
    if (causes.length && !announced.has(name)) {
      deferred.set(name, 0);
      return { silent: '可能由其他系統造成', note: `可能受 ${causes.join('、')} 牽連（依關聯設定推算）` };
    }
    deferred.delete(name);
    announced.add(name);
    const b = view('system').nodes.find(n => n.name === name)?.blast;
    const hit = b ? [...b.strong, ...b.weak] : [];
    return hit.length ? { note: `可能影響：${hit.join('、')}（依關聯設定推算）` } : {};
  }

  // 定時呼叫：根因已排除、但仍異常的系統，連續兩次確認後補發
  function overdue() {
    const out = [];
    for (const [name, seen] of deferred) {
      const red = redOnes(name);
      if (!red.length || causesOf(name).length) { deferred.set(name, 0); continue; }
      if (seen < 1) { deferred.set(name, seen + 1); continue; }
      deferred.delete(name);
      announced.add(name);
      out.push({ name, body: red.map(m => `${name} / ${m.name}：仍然異常（${m.last?.err || '沒有回應'}）`).join('\n') });
    }
    return out;
  }
  return { explain, overdue };
};
