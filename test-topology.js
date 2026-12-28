// 驗證系統關聯拓撲：設定清洗、匯入匯出、故障影響推算、循環依賴與座標
const assert = require('assert');
const T = require('./web/topology');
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
console.log(`\n系統關聯拓撲測試：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
