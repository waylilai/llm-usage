// 主機監控：PING、TCP 連接埠、網頁（只用本機與保留網段，不連外）
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), http = require('http');
const P = require('./host-probes'), createMonitors = require('./monitors');
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('✓ ' + name); };
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-mon-'));
  const banner = net.createServer(s => { s.on('error', () => {}); s.write('SSH-2.0-test\r\n'); }), silent = net.createServer(s => s.on('error', () => {}));
  const web = http.createServer((q, r) => r.end('<title>T</title>頁尾文字'));
  const [bp, sp, wp] = await Promise.all([banner, silent, web].map(listen));
  const dead = net.createServer(), closed = await listen(dead); await new Promise(r => dead.close(r));
  const N = P.normalizeTarget, tcp = (port, x) => P.probe({ method: 'TCP', url: `tcp://127.0.0.1:${port}`, timeoutSec: 1, ...x });
  try {
    await test('目標格式：主機、連接埠、網址、IPv6、中文網域', () => {
      assert.equal(N('PING', ' DB01.example.com. '), 'ping://db01.example.com');
      assert.equal(N('PING', 'https://a.com/x?key=1'), 'ping://a.com');
      for (const x of ['db01:1433', 'db01 1433', 'tcp://db01:1433', 'telnet://db01:1433/']) assert.equal(N('TCP', x), 'tcp://db01:1433');
      assert.equal(N('TCP', 'https://a.com/x'), 'tcp://a.com:443');
      assert.equal(N('TCP', '[::1]:80'), 'tcp://[::1]:80'); assert.equal(N('PING', '::1'), 'ping://[::1]');
      assert.match(N('PING', '例子.tw'), /^ping:\/\/xn--/);
    });
    await test('拒絕非法主機與連接埠', () => {
      for (const x of ['', '-n 5', '-t', 'a b c', 'a&calc', 'a;b', '../x', 'a'.repeat(300)]) assert.throws(() => N('PING', x), /主機/, x);
      for (const x of ['a', 'a:0', 'a:65536', 'a:-1', 'a:1e3', 'a:80,443']) assert.throws(() => N('TCP', x), /連接埠/, x);
    });
    await test('連接埠：開啟、關閉、指定文字、逾時', async () => {
      const [a, b, c, d] = await Promise.all([tcp(bp), tcp(closed), tcp(bp, { expectText: 'SSH-2.0' }), tcp(sp, { expectText: 'X' })]);
      assert.equal(a.ok, true); assert.ok(a.ms >= 1); assert.equal(b.ok, false); assert.match(b.err, /拒絕/); assert.equal(c.ok, true);
      assert.equal(d.ok, false); assert.match(d.err, /有開.*缺少指定文字/);
    });
    await test('PING：本機有回應、保留網段沒有回應', async () => {
      const [a, b] = await Promise.all(['127.0.0.1', '192.0.2.1'].map(h => P.probe({ method: 'PING', url: 'ping://' + h, timeoutSec: 1 })));
      assert.equal(a.ok, true, a.err); assert.equal(b.ok, false);
    });
    await test('DNS 漏答會重試；一直查不到或卡住會在時限內失敗', async () => {
      const real = P.resolve, miss = cb => cb(Object.assign(new Error('x'), { code: 'ENOTFOUND' })); let n = 0;
      try {
        P.resolve = (h, o, cb) => ++n < 3 ? miss(cb) : real('127.0.0.1', o, cb);
        assert.equal((await P.probe({ method: 'TCP', url: `tcp://flaky.test:${bp}`, timeoutSec: 4 })).ok, true); assert.equal(n, 3);
        P.resolve = (h, o, cb) => miss(cb); assert.match((await P.probe({ method: 'PING', url: 'ping://none.test', timeoutSec: 4 })).err, /DNS/);
        P.resolve = () => {}; assert.match((await P.probe({ method: 'PING', url: 'ping://hang.test', timeoutSec: 1 })).err, /逾時/);
      } finally { P.resolve = real; }
    });

    const enc = async v => 'E:' + Buffer.from(v).toString('base64'), dec = async v => v ? Buffer.from(v.slice(2), 'base64').toString() : '';
    const make = name => {
      const d = path.join(dir, name), ipc = {}, notes = []; fs.mkdirSync(d);
      const s = createMonitors({ app: { getPath: () => d, on() {} }, encrypt: enc, decrypt: dec, notify: t => notes.push(t), onChange() {}, net: { fetch } });
      s.registerIpc({ handle: (k, fn) => { ipc[k] = (...a) => fn(null, ...a); } });
      return { s, ipc, notes, d };
    };
    const { s, ipc, notes, d } = make('a'), off = { enabled: false, system: '機房' };
    await test('儲存、檢查、通知名稱、加密存檔', async () => {
      const t = await ipc['monitors:save']({ ...off, method: 'TCP', url: `127.0.0.1:${closed}`, name: '舊服務' });
      const w = await ipc['monitors:save']({ ...off, method: 'WEB', url: `http://127.0.0.1:${wp}/`, expectText: '頁尾文字', body: 'x' });
      const p = await ipc['monitors:save']({ ...off, method: 'PING', url: '127.0.0.1', expectText: '不適用' });
      assert.equal(w.body, ''); assert.equal(p.expectText, ''); assert.equal(p.name, '127.0.0.1');
      await s.checkOne(w.id); await s.checkOne(p.id); await s.checkOne(t.id); await s.checkOne(t.id);
      const of = id => s.summaries().find(x => x.id === id);
      assert.equal(of(w.id).last.ok, true, of(w.id).last.err); assert.equal(of(p.id).last.ok, true); assert.equal(of(t.id).host, `127.0.0.1:${closed}`);
      assert.equal(of(t.id).last.ok, false); assert.equal(of(t.id).ssl, null);
      assert.ok(!fs.readFileSync(path.join(d, 'monitors.json'), 'utf8').includes('tcp://'));
    });
    await test('異常與恢復通知標明是連接埠', async () => {
      const srv = net.createServer(), port = await listen(srv); await new Promise(r => srv.close(r));
      const m = await ipc['monitors:save']({ ...off, enabled: true, method: 'TCP', url: `127.0.0.1:${port}`, name: 'X' });
      await s.checkOne(m.id); await s.checkOne(m.id); await new Promise(r => srv.listen(port, '127.0.0.1', r));
      await s.checkOne(m.id); await s.checkOne(m.id); await new Promise(r => srv.close(r));
      assert.deepEqual(notes, ['🔴 連接埠 異常', '🟢 連接埠 恢復正常']); await ipc['monitors:remove'](m.id);
    });
    await test('API 改成主機檢查時清掉標頭與舊紀錄', async () => {
      const a = await ipc['monitors:save']({ ...off, url: `http://127.0.0.1:${wp}/`, headers: 'Authorization: SECRET' }); assert.equal(a.headersSet, true);
      await s.checkOne(a.id);
      const b = await ipc['monitors:save']({ ...off, id: a.id, method: 'PING', url: 'ping://127.0.0.1', headers: null }); assert.equal(b.headersSet, false);
      assert.equal(s.summaries().find(x => x.id === a.id).checks, 0); await ipc['monitors:remove'](a.id);
      await assert.rejects(ipc['monitors:save']({ ...off, method: 'FTP', url: 'a' }), /不支援/);
      await assert.rejects(ipc['monitors:save']({ ...off, url: 'ftp://a' }), /HTTP/);
    });
    await test('批次加入文字清單；重複略過；格式錯誤有說明', async () => {
      const b = make('b'), text = 'ping 192.0.2.1 備援主機\ntcp db01:1433 SQL\ntelnet db02 23 舊機\nweb www.example.com 官網\nhttps://a.example/health';
      const r = await b.ipc['monitors:importBatch']({ text, system: '機房', enabled: false }); assert.equal(r.added, 5);
      assert.deepEqual(r.monitors.map(m => [m.method, m.url]).slice(0, 4), [['PING', 'ping://192.0.2.1'], ['TCP', 'tcp://db01:1433'], ['TCP', 'tcp://db02:23'], ['WEB', 'https://www.example.com']]);
      assert.equal(r.monitors[1].name, 'SQL');
      assert.equal((await b.ipc['monitors:importBatch']({ text, system: '機房', enabled: false })).skipped, 5);
      await assert.rejects(b.ipc['monitors:importBatch']({ text: 'tcp db01', enabled: false }), /連接埠/);
    });
    await test('完整與脫敏匯出都能匯回，重匯不重複', async () => {
      const full = await s.exportFullPack(''), safe = s.exportSystemPack('');
      assert.ok(safe.some(m => m.url === `tcp://127.0.0.1:${closed}`)); assert.ok(!JSON.stringify(safe).includes('null//'));
      for (const pack of [full.monitors, safe]) assert.equal((await s.importPack(pack)).skipped, pack.length);
      const c = make('c'); const r = await c.ipc['monitors:importBatch']({ text: JSON.stringify(full.monitors), enabled: false }); assert.equal(r.added, full.monitors.length);
    });
    await test('安裝檔包含主機檢查程式', () => assert.ok(require('./package.json').build.files.includes('host-probes.js')));
    console.log(`主機監控：${passed} 項通過`);
  } finally { banner.close(); silent.close(); web.close(); web.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
