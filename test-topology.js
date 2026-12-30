// 驗證系統關聯拓撲：設定清洗、匯入匯出、故障影響推算、循環依賴與座標
const assert = require('assert');
const T = require('./web/topology');
const createStore = require('./topology-store');
const createMerge = require('./alert-merge');
let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); console.log('  ✓', name); pass++; }
  catch (e) { console.error('  ✗', name, '\n   ', e.message); fail++; }
}
const L = (from, to, kind = 'strong') => ({ from, to, kind });
const S = (levels) => Object.entries(levels).map(([name, level]) => ({ name, level }));
const stateOf = (g, name) => g.nodes.find(n => n.name === name)?.state;

console.log('系統關聯拓撲');
test('normalize：丟棄壞資料、自我依賴與重複，並限制條數', () => {
  for (const bad of [null, undefined, 3, 'x', [], { links: {} }, { links: [null, 1, {}, { from: 'A' }, L('A', 'A'), L(' ', 'B'), L('A', 'x'.repeat(121)), { from: {}, to: [] }] }]) {
    assert.deepStrictEqual(T.normalize(bad).links, []);
  }
  assert.deepStrictEqual(T.normalize({ links: [L(' A ', 'B', '亂填'), L('A', 'B', 'weak')] }).links, [L('A', 'B')]);
  assert.strictEqual(T.normalize({ links: Array.from({ length: 5000 }, (_, i) => L('A' + i, 'B')) }).links.length, T.MAX_LINKS);
});
test('addLink：重複、自我依賴、空白與超過上限會回報且不變更', () => {
  const one = T.addLink(null, L('A', 'B'));
  assert(one.ok);
  for (const bad of [L('A', 'B', 'weak'), L('A', 'A'), L('', 'B'), {}, null]) {
    const r = T.addLink(one.config, bad);
    assert(!r.ok && r.error);
    assert.strictEqual(r.config.links.length, 1);
  }
  assert(T.addLink(one.config, L('B', 'A')).ok, '允許互相依賴');
  const full = { links: Array.from({ length: T.MAX_LINKS }, (_, i) => L('A' + i, 'B')) };
  assert(!T.addLink(full, L('new', 'B')).ok);
  assert.strictEqual(T.removeLink(T.removeLink(one.config, 'A', 'B'), 'A', 'B').links.length, 0);
  assert.strictEqual(T.setKind(one.config, 'A', 'B', 'weak').links[0].kind, 'weak');
});
test('匯入匯出：往返一致，錯誤內容不會被當成空設定', () => {
  const cfg = T.normalize({ showIsolated: false, links: [L('A', 'B'), L('B', 'C', 'weak')] });
  assert.deepStrictEqual(T.importJSON(T.exportJSON(cfg)).config, cfg);
  for (const bad of ['', '{', 'null', '[]', '{"preset":"standard"}', '{"links":[{"from":"A","to":"A"}]}', ' '.repeat(200001)]) {
    assert.strictEqual(T.importJSON(bad).ok, false, bad.slice(0, 20));
  }
  assert.strictEqual(T.importJSON(JSON.stringify({ links: [L('A', 'B'), L('A', 'A')] })).skipped, 1);
});
test('影響推算：強依賴逐層傳遞，弱依賴只影響一層', () => {
  const g = T.analyze({ links: [L('Web', 'API'), L('API', 'DB'), L('Report', 'API', 'weak'), L('Mail', 'Report')] },
    S({ Web: 'green', API: 'green', DB: 'red', Report: 'green', Mail: 'green' }));
  assert.deepStrictEqual(['DB', 'API', 'Web', 'Report', 'Mail'].map(n => stateOf(g, n)), ['red', 'impacted', 'impacted', 'degraded', 'green']);
  assert(g.links.slice(0, 3).every(l => l.hot) && !g.links[3].hot);
  assert.strictEqual(g.affected.length, 3);
});
test('只有異常會推算影響；注意、待確認、恢復中、暫停都不會', () => {
  for (const level of ['yellow', 'unknown', 'recovering', 'paused', 'green']) {
    const g = T.analyze({ links: [L('A', 'B')] }, S({ A: 'green', B: level }));
    assert.strictEqual(stateOf(g, 'A'), 'green');
    assert(!g.links[0].hot);
  }
});
test('被依賴方也異常時，標出可能的根因', () => {
  const g = T.analyze({ links: [L('A', 'B')] }, S({ A: 'red', B: 'red' }));
  assert.deepStrictEqual(g.nodes.find(n => n.name === 'A').strongCauses, ['B']);
  assert.deepStrictEqual(g.nodes.find(n => n.name === 'B').strongCauses, []);
});
test('循環依賴、未監控系統與特殊名稱都能處理', () => {
  const g = T.analyze({ links: [L('A', 'B'), L('B', 'C'), L('C', 'A'), L('__proto__', 'gone')] }, S({ A: 'red', B: 'green', C: 'green' }));
  assert.strictEqual(stateOf(g, 'B'), 'impacted');
  assert.strictEqual(stateOf(g, 'gone'), 'missing');
  assert.strictEqual(stateOf(g, '__proto__'), 'missing');
  assert(g.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)));
});
test('座標：節點互不重疊、不出界，且不隨健康狀態改變', () => {
  const links = [...Array.from({ length: 12 }, (_, i) => L('L' + i, 'Hub')), L('Hub', 'DB'), L('L0', 'DB'), ...Array.from({ length: 30 }, (_, i) => L('C' + i, 'C' + (i + 1)))];
  const names = [...new Set(links.flatMap(l => [l.from, l.to])), ...Array.from({ length: 70 }, (_, i) => 'Solo' + i)];
  for (const cfg of [{ links }, { links: [] }, T.DEMO]) {
    const lines = new Map(names.map((n, i) => [n, i % 31]));
    const g = T.analyze(cfg, names.map(name => ({ name, level: 'green', rows: Array(lines.get(name)) })));
    g.nodes.forEach((a, i) => {
      assert(a.x - a.w / 2 >= 0 && a.x + a.w / 2 <= g.width && a.y - a.h / 2 >= 0 && a.y + a.h / 2 <= g.height, a.name + ' 出界');
      for (const b of g.nodes.slice(i + 1)) assert(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, `${a.name} 與 ${b.name} 重疊`);
    });
    const other = T.analyze(cfg, [...names].reverse().map(name => ({ name, level: 'red', rows: Array(lines.get(name)) })));
    const pos = x => x.nodes.map(n => [n.name, n.x, n.y]).sort();
    assert.deepStrictEqual(pos(other), pos(g));
  }
  assert.strictEqual(T.analyze({ showIsolated: false, links: [] }, S({ A: 'green' })).nodes.length, 0);
});
test('hostOf：同網域不同路徑、連接埠、大小寫視為同一主機，子網域分開', () => {
  for (const v of ['A.example.com/x', 'a.example.com:8443/y?z=1', 'https://a.example.com', 'a.example.com.', 'a.example.com?q']) assert.strictEqual(T.hostOf(v), 'a.example.com');
  assert.strictEqual(T.hostOf('b.example.com'), 'b.example.com');
  assert.strictEqual(T.hostOf('[::1]:3000/x'), '[::1]');
  assert.strictEqual(T.hostOf('10.0.0.1:80'), '10.0.0.1');
  for (const v of [null, undefined, '', '/x']) assert.strictEqual(T.hostOf(v), '未知主機');
});
test('依 API：跨系統同網域合併為一台主機，取最嚴重狀態推算影響', () => {
  const it = (id, system, host, level) => ({ level, m: { id, name: id, system, host } });
  const hosts = T.groupHosts([it('1', 'S1', 'db.test/a', 'red'), it('2', 'S2', 'db.test:81/b', 'green'), it('3', 'S3', 'web.test/', 'green')]);
  assert.deepStrictEqual(hosts.map(h => [h.name, h.level, h.rows.length]), [['db.test', 'red', 2], ['web.test', 'green', 1]]);
  const g = T.analyze({ links: [L('web.test', 'x')], hostLinks: [L('web.test', 'db.test')] }, hosts, 'api');
  assert.strictEqual(stateOf(g, 'web.test'), 'impacted');
  assert.strictEqual(g.links.length, 1, '不混入系統關聯');
});
test('兩種檢視的關聯互不影響，匯入舊版設定保留主機關聯', () => {
  const both = T.addLink(T.addLink(null, L('A', 'B')).config, L('a.test', 'b.test'), 'api').config;
  assert.deepStrictEqual([both.links.length, both.hostLinks.length], [1, 1]);
  assert.strictEqual(T.removeLink(both, 'a.test', 'b.test', 'api').links.length, 1);
  assert.match(T.addLink(both, L('a.test', 'a.test'), 'api').error, /主機/);
  const old = T.importJSON('{"version":1,"links":[{"from":"X","to":"Y"}]}', both);
  assert(old.ok && old.imported === 1);
  assert.deepStrictEqual([old.config.links[0].from, old.config.hostLinks.length], ['X', 1]);
});
test('單獨查閱：只留上下游，狀態與全圖一致，不受其他設定影響', () => {
  const links = [L('Web', 'API'), L('API', 'DB'), L('Other', 'DB'), L('Web', 'Cache'), L('X', 'Y')];
  const sys = S({ Web: 'green', API: 'green', DB: 'green', Other: 'green', Cache: 'red', X: 'red', Y: 'green', Solo: 'green' });
  const names = g => g.nodes.map(n => n.name).sort();
  const full = T.analyze({ links }, sys), g = T.analyze({ links, focus: 'API' }, sys);
  assert.deepStrictEqual(names(g), ['API', 'DB', 'Web'], '不含共用 DB 的 Other');
  assert.strictEqual(stateOf(g, 'Web'), 'impacted', '原因在畫面外仍要標示');
  for (const n of g.nodes) assert.strictEqual(n.state, stateOf(full, n.name));
  assert.deepStrictEqual(g.failed, []);
  assert.deepStrictEqual(names(T.analyze({ links, focus: 'Solo', showIsolated: false }, sys)), ['Solo']);
  assert.deepStrictEqual(names(T.analyze({ links, focus: '不存在' }, sys)), []);
  const loop = [L('A', 'B'), L('B', 'C'), L('C', 'A')];
  assert.strictEqual(T.analyze({ links: loop, focus: 'B' }, S({ A: 'red' })).links.length, 3);
  assert(!T.exportJSON({ links, focus: 'API' }).includes('focus'));
  assert.strictEqual(T.importJSON(T.exportJSON({ links }), { focus: 'API' }).config.focus, '');
});
test('區塊大小隨 API 數量增加，單支 API 是最小的區塊', () => {
  const area = n => { const b = T.blockSize(n); return b.w * b.h; };
  for (let n = 2; n <= T.MAX_CELLS; n++) assert(area(n) >= area(n - 1), `${n} 支不應小於 ${n - 1} 支`);
  assert(area(5) > area(1) * 2 && area(12) > area(5) * 1.5);
  assert.deepStrictEqual(T.blockSize(5000), T.blockSize(T.MAX_CELLS));
});
test('只看異常：只留異常與受影響的節點，可與單獨查閱並用', () => {
  const links = [L('A', 'B'), L('B', 'C'), L('D', 'E')];
  const sys = S({ A: 'green', B: 'green', C: 'red', D: 'green', E: 'green', F: 'red', G: 'green' });
  const names = cfg => T.analyze({ links, onlyIssues: true, ...cfg }, sys).nodes.map(n => n.name).sort().join();
  assert.strictEqual(names({}), 'A,B,C,F');
  assert.strictEqual(names({ showIsolated: false }), 'A,B,C,F', '沒有關聯的異常項目也要出現');
  assert.strictEqual(names({ focus: 'B' }), 'A,B,C');
  assert.strictEqual(names({ focus: 'D' }), '');
});
test('建議關聯：排除斷網、長期異常、偶發與已設定的組合', () => {
  const hours = n => Array.from({ length: n }, (_, i) => i), row = (name, failed, seen = hours(100)) => ({ name, seen, failed });
  const base = [row('A', [1, 2, 3, 50]), row('B', [1, 2, 3, 50]), row('C', [7, 50]), row('D', [50]), row('E', hours(90))];
  assert.deepStrictEqual(T.suggest(base).map(s => [s.a, s.b, s.together]), [['A', 'B', 3]]);
  assert.deepStrictEqual(T.suggest(base, [L('B', 'A')]), []);
  assert.deepStrictEqual(T.suggest([row('A', [1, 2]), row('B', [1, 2])]), [], '不到三次不建議');
  assert.deepStrictEqual(T.suggest([]), []);
});
test('共用設定：版本不符不覆蓋，重送不重複，寫入失敗維持原版', () => {
  const files = {}, sent = [];
  const make = write => createStore({ file: 'x', read: (f, d) => files[f] || d, write: write || ((f, v) => { files[f] = v; }), onChange: d => sent.push(d.rev) });
  const s = make(), body = { rev: 0, links: [L('A', 'B')], hostLinks: [], view: 'api', focus: 'A' };
  assert(s.save(body).ok && s.save(body).ok);
  assert.deepStrictEqual([s.get().rev, sent.length, 'view' in files.x], [1, 1, false]);
  const stale = s.save({ rev: 0, links: [], hostLinks: [] });
  assert(!stale.ok && stale.conflict && stale.doc.links.length === 1);
  for (const bad of [null, [], {}, { links: 1, hostLinks: [] }]) assert.strictEqual(s.save(bad).ok, false);
  assert.strictEqual(make().get().rev, 1, '重開後讀回');
  const broken = make(() => { throw new Error('disk'); });
  assert.throws(() => broken.save({ rev: 1, links: [], hostLinks: [] }));
  assert.strictEqual(broken.get().links.length, 1);
});
test('合併：兩邊的關聯都保留，強度衝突以前者為準', () => {
  const u = T.union({ links: [L('A', 'B')] }, { links: [L('A', 'B', 'weak'), L('C', 'D')], hostLinks: [L('x', 'y')] });
  assert.deepStrictEqual([u.links, u.hostLinks.length], [[L('A', 'B'), L('C', 'D')], 1]);
});
test('告警合併：根因通知一次，被牽連的只留紀錄，根因恢復後仍異常會補發', () => {
  let down = ['DB'];
  const cfg = { links: [L('Web', 'DB'), L('Log', 'DB', 'weak')] };
  const m = createMerge({ getConfig: () => cfg, getMonitors: () => ['DB', 'Web', 'Log'].map(n => ({ system: n, name: n, host: n, current: down.includes(n) ? 'red' : 'green' })) });
  assert.match(m.explain('DB', true).note, /Web、Log/);
  down = ['DB', 'Web', 'Log'];
  assert(m.explain('Web', true).silent);
  assert(!m.explain('Log', true).silent, '弱依賴照常通知');
  assert.deepStrictEqual(m.overdue(), []);
  down = ['Web'];
  assert(!m.explain('DB', false).silent);
  assert.deepStrictEqual([m.overdue().length, m.overdue().length, m.overdue().length], [0, 1, 0]);
  down = [];
  assert(!m.explain('Web', false).silent, '補發過就要有恢復通知');
});
test('告警合併：根因還沒通知過時照常通知；牽連後自行恢復不另外通知', () => {
  let down = ['Web', 'DB'];
  const m = createMerge({ getConfig: () => ({ links: [L('Web', 'DB')] }), getMonitors: () => ['DB', 'Web'].map(n => ({ system: n, name: n, host: n, current: down.includes(n) ? 'red' : 'green' })) });
  assert(!m.explain('Web', true).silent);
  assert(!m.explain('DB', true).silent);
  down = ['DB']; assert(!m.explain('Web', false).silent);
  down = ['DB', 'Web']; assert(m.explain('Web', true).silent);
  down = ['DB']; assert(m.explain('Web', false).silent);
  assert.deepStrictEqual(m.overdue(), []);
});
test('告警合併：主機關聯需要每支異常 API 都找得到根因', () => {
  const rows = [['Shop', 'shop.test', 'red'], ['Shop', 'other.test', 'red'], ['Core', 'db.test', 'red']];
  const m = createMerge({ getConfig: () => ({ hostLinks: [L('shop.test', 'db.test')] }), getMonitors: () => rows.map(([system, host, current], i) => ({ system, host, current, name: 'n' + i })) });
  m.explain('Core', true);
  assert(!m.explain('Shop', true).silent, '另一支與根因無關');
  rows[1][2] = 'green';
  const n = createMerge({ getConfig: () => ({ hostLinks: [L('shop.test', 'db.test')] }), getMonitors: () => rows.map(([system, host, current], i) => ({ system, host, current, name: 'n' + i })) });
  n.explain('Core', true);
  assert(n.explain('Shop', true).silent);
});
test('設定檔：拓撲與 API 可同檔或分開，接受舊格式，不含查閱範圍', () => {
  const cfg = { links: [L('A', 'B')], focus: 'A', view: 'api' }, mons = [{ name: 'x', url: 'https://x.test/' }];
  const all = T.readFile('\uFEFF' + T.buildFile({ topology: cfg, monitors: mons }));
  assert.deepStrictEqual([all.hasTopology, all.links, all.monitors.length], [true, 1, 1]);
  assert(!T.buildFile({ topology: cfg }).includes('focus'));
  assert.strictEqual(T.importJSON(T.buildFile({ topology: cfg }), {}).config.links.length, 1);
  const api = T.readFile(T.buildFile({ monitors: mons }));
  assert.deepStrictEqual([api.hasTopology, api.monitors.length], [false, 1]);
  assert.strictEqual(T.importJSON(T.buildFile({ monitors: mons })).ok, false, '沒有拓撲時不可清空關聯');
  assert.strictEqual(T.readFile(T.exportJSON(cfg)).links, 1);
  for (const bad of ['', '{', 'x'.repeat(2000001)]) assert.strictEqual(T.readFile(bad).ok, false);
  for (const odd of ['null', '[]', '3', '{"topology":[]}']) assert.deepStrictEqual([T.readFile(odd).hasTopology, T.readFile(odd).monitors.length], [false, 0]);
});
test('設定檔以 UTF-8 計算 12 MiB，501 支與多位元中文設定可原樣讀回', () => {
  const monitors = Array.from({ length: 501 }, (_, i) => ({ name: String(i), body: '中'.repeat(3000) }));
  const files = T.buildFiles({ monitors });
  assert.strictEqual(files.length, 1);
  assert(Buffer.byteLength(files[0]) > 4e6);
  assert.deepStrictEqual(T.readFile(files[0]).monitors, monitors);
  const limit = '{"monitors":[]}' + ' '.repeat(T.MAX_IMPORT - 15);
  assert(T.readFile(limit).ok);
  assert.strictEqual(T.readFile(limit + ' ').error, T.TOO_LARGE);
  assert.strictEqual(T.readFile('"'+ '中'.repeat(T.MAX_IMPORT / 3) + '"').error, T.TOO_LARGE);
});
test('分檔逐一回匯保留所有 API 和第一份拓撲，無法分割的單筆拒絕匯出', () => {
  const topology = { links: [L('A', 'B')] };
  const monitors = Array.from({ length: 501 }, (_, i) => ({ name: String(i), body: '中'.repeat(9000) }));
  const files = T.buildFiles({ topology, monitors });
  assert(files.length > 1);
  const parsed = files.map(T.readFile);
  assert(parsed.every((f, i) => f.ok && f.hasTopology === (i === 0)));
  assert.deepStrictEqual(parsed[0].topology, T.shared(topology));
  assert.deepStrictEqual(parsed.flatMap(f => f.monitors), monitors);
  assert.throws(() => T.buildFiles({ topology, monitors: [{ body: 'x'.repeat(T.MAX_IMPORT) }] }), /單支 API/);
});
console.log(`\n系統關聯拓撲測試：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
