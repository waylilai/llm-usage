// 關聯拓撲同步測試：兩個瀏覽器設定檔、真的 HTTP／SSE 與共用設定檔。執行：npx electron test-topology-ui.js
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-topology-')); app.setPath('userData', temp);
app.on('window-all-closed', () => {});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const streams = new Set(), frame = doc => 'event: topology\ndata: ' + JSON.stringify(doc) + '\n\n';
let modern = true, broken = false, posts = 0;
const imported = [];
const store = require('./topology-store')({ file: path.join(temp, 'topology.json'), onChange: doc => { for (const s of streams) s.write(frame(doc)); } });
const monitors = ['A', 'B', 'C', 'D'].map((n, i) => ({ id: n, name: n + '-api', system: n, host: n.toLowerCase() + '.test/x', enabled: true, level: i ? 'green' : 'red', current: i ? 'green' : 'red', checks: 9, fails: 0, intervalSec: 3600, timeoutSec: 10, recent: [], last: { t: Date.now(), ok: !!i, ms: 5 } }));
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1'), json = v => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(v)); };
  if (url.pathname === '/api/config-events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('data: {}\n\n');
    if (modern) { res.write(frame(store.get())); streams.add(res); }
    req.on('close', () => streams.delete(res)); return;
  }
  if (url.pathname === '/api/topology') {
    posts++;
    if (broken || !modern) { res.writeHead(503); return res.end(); }
    let s = ''; for await (const c of req) s += c;
    return json(store.save(JSON.parse(s)));
  }
  if (url.pathname === '/api/monitor-pack') return json({ ok: true, monitors: [{ name: 'A-api', system: 'A', url: 'https://a.test/x', intervalSec: 30 }] });
  if (url.pathname === '/api/monitor-import') {
    let s = ''; for await (const c of req) s += c;
    imported.push(JSON.parse(s).monitors); return json({ ok: true, added: 1, skipped: 0, invalid: 0 });
  }
  if (url.pathname === '/api/topology-suggest') return json({ items: [{ a: 'C', b: 'D', together: 4, ratio: 80 }] });
  const api = { '/api/usage': [], '/api/monitors': monitors, '/api/status': { settings: {} }, '/api/agents': { agents: [] }, '/api/tokens': {}, '/api/insights': { history: [], predictions: [], events: [], thresholds: [20, 5] } };
  if (api[url.pathname]) return json(api[url.pathname]);
  fs.readFile(path.join(__dirname, 'web', url.pathname === '/' ? 'index.html' : url.pathname), (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.setHeader('Content-Type', MIME[path.extname(url.pathname) || '.html'] || 'application/octet-stream'); res.end(data); });
});
app.whenReady().then(async () => {
  let code = 0;
  try {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const open = async (name, before) => {
      const w = new BrowserWindow({ show: false, width: 1400, height: 900, webPreferences: { partition: 'topology-' + name, backgroundThrottling: false } });
      const js = s => w.webContents.executeJavaScript(s);
      if (before) { await w.loadURL(origin + '/themes/none'); await js(`localStorage.setItem('llm-wall-topology-v1',${JSON.stringify(JSON.stringify(before))});true`); }
      await w.loadURL(origin + '/?board=1');
      const until = async (s, what) => { for (let i = 0; i < 80; i++) { if (await js(s)) return; await sleep(50); } throw Error('等不到：' + what + ' ' + await js("localStorage.getItem('llm-wall-topology-v1')+localStorage.getItem('llm-wall-topology-v1-sync')")); };
      await until("systemRows.children.length>0", '看板資料');
      await js(`document.querySelector('[data-gtab=topology]').click();topologySettings.click();
        window.links=()=>[...document.querySelectorAll('#topologyDlg .tp-pair')].filter(x=>!x.closest('.tp-suggest')).map(x=>x.textContent.replace(/\\s+/g,'')).sort().join();
        window.add=(a,b)=>{const f=topologyDlg.querySelector('form').elements;f.from.value=a;f.to.value=b;topologyDlg.querySelector('form').requestSubmit()};true`);
      return { w, js, until };
    };
    const a = await open('a', { links: [{ from: 'A', to: 'B' }] });
    for (let i = 0; i < 60 && !store.get().rev; i++) await sleep(50);
    assert.equal(store.get().links.length, 1);
    console.log('✓ 原本存在瀏覽器的關聯自動搬到桌面程式');
    const b = await open('b');
    await b.until("links()==='A依賴B'", '另一個瀏覽器看到同一份');
    await a.js("add('B','C');add('C','D');true");
    await b.until("links()==='A依賴B,B依賴C,C依賴D'", '連續新增同步');
    await b.js("document.querySelector('[data-topo-view=api]').click();true");
    assert.equal(await a.js("document.querySelector('[data-topo-view=system]').getAttribute('aria-pressed')"), 'true');
    await b.js("document.querySelector('[data-topo-view=system]').click();true");
    console.log('✓ 兩個畫面即時同步，分類方式各自獨立');
    broken = true;
    await a.js("add('D','A');true"); await a.until("topologyDlg.querySelector('.wl-msg').textContent.includes('自動同步')", '離線提示');
    store.save({ rev: store.get().rev, links: [{ from: 'C', to: 'D' }], hostLinks: [] });
    broken = false;
    await a.until("links()==='C依賴D'||links().includes('D依賴A')", '收到其他畫面修改');
    await b.until("links()==='A依賴B,B依賴C,C依賴D,D依賴A'", '離線期間的關聯補上');
    console.log('✓ 寫入失敗先留在瀏覽器，恢復後合併，不丟關聯');
    const before = posts; await sleep(500); assert.equal(posts, before, '同步完成後不應持續送出');
    await a.js("topologyDlg.querySelector('[data-tp-act=suggest]').click();true");
    await a.until("topologyDlg.querySelectorAll('.tp-suggest .wl-row').length===0&&topologyDlg.querySelector('.tp-suggest').textContent.includes('沒有找到')", '已設定的組合不再建議');
    await a.js("[...topologyDlg.querySelectorAll('[data-tp-del]')].find(x=>x.getAttribute('aria-label')==='移除 C 依賴 D').click();true"); await a.until("topologyDlg.querySelectorAll('.tp-suggest [data-tp-from]').length===2", '移除後重新列出建議');
    await a.js("topologyDlg.querySelector('.tp-suggest [data-tp-from=D]').click();true"); await b.until("links().includes('D依賴C')", '採用建議');
    console.log('✓ 建議關聯可選方向加入，並同步到其他畫面');
    // 設定檔：下載實際檔案，再從檔案匯入
    const saveTo = path.join(temp, 'export.json'), saved = new Promise(r => a.w.webContents.session.once('will-download', (_, item) => { item.setSavePath(saveTo); item.once('done', (_e, state) => r([state, item.getFilename()])); }));
    await a.js("topologyDlg.querySelector('[data-tp-file=all]').click();true");
    const [state, filename] = await saved; assert.equal(state, 'completed'); assert.match(filename, /拓撲與API-\d{8}\.json$/);
    const text = fs.readFileSync(saveTo, 'utf8'), file = JSON.parse(text), count = file.topology.links.length;
    assert(count === store.get().links.length && file.monitors.length === 1);
    await a.js("topologyDlg.querySelector('[data-tp-act=clear]').click();topologyDlg.querySelector('[data-tp-act=clear]').click();true"); await b.until("links()===''", '清空同步');
    const pickFile = s => a.js(`{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(s)}],'設定.json'));const i=topologyDlg.querySelector('input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change'))};true`);
    const msg = "topologyDlg.querySelector('.wl-msg').textContent", apply = "topologyDlg.querySelector('[data-tp-act=apply-import]').click()";
    await pickFile(text); await a.until(msg + ".includes('已讀取')", '讀取檔案');
    assert(!imported.length && !store.get().links.length, '按下套用前不可變更');
    if (process.env.SHOT) { await a.js("topologyDlg.querySelector('.wl-body').scrollTop=9999"); await a.w.webContents.capturePage(); a.w.webContents.invalidate(); await sleep(400); }
    if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await a.w.webContents.capturePage()).toPNG());
    await a.js(apply + ';true'); await a.until(msg + ".includes('已新增 1 支')", '匯入完成'); await b.until(`links().split(',').length===${count}`, '匯入後同步');
    assert.equal(imported[0][0].intervalSec, 30);
    await pickFile(text); await a.until(msg + ".includes('已讀取')", '再次讀取');
    await a.js("topologyDlg.querySelector('[data-tp-part=monitors]').click();" + apply + ';true'); await a.until(msg + ".includes('已匯入')", '只匯入拓撲');
    assert.equal(imported.length, 1, '取消勾選的部分不匯入');
    await pickFile('{壞掉'); await a.until(msg + ".includes('JSON')", '壞檔提示'); await a.js(apply + ';true');
    assert.equal(store.get().links.length, count);
    console.log('✓ 設定檔下載、讀取預覽、勾選匯入，壞檔不變更設定');
    a.w.destroy(); b.w.destroy(); modern = false;
    const c = await open('c'); await c.js("add('A','B');true"); await sleep(200);
    assert.equal(await c.js("links()+topologyDlg.querySelector('.wl-msg').textContent"), 'A依賴B已加入：A 依賴 B');
    console.log('✓ 搭配舊版桌面程式時維持只存瀏覽器');
  } catch (e) { console.error(e); code = 1; }
  console.log(code ? '關聯拓撲同步測試失敗' : '關聯拓撲同步測試通過');
  server.closeAllConnections(); server.close(); app.exit(code);
});
