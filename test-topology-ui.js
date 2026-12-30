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
let failImport = false, attempts = 0, slowImport = 0;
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
  if (modern && url.pathname === '/api/monitor-pack-full') return json({ ok: true, monitors: [{ name: 'A-api', system: 'A', url: 'https://a.test/x', intervalSec: 30 }] });
  if (url.pathname === '/api/monitor-import') {
    let s = ''; for await (const c of req) s += c;
    const body = JSON.parse(s);
    attempts++;
    if (slowImport) await sleep(slowImport);
    if (failImport) { res.writeHead(503); return res.end(); }
    let topology;
    if (body.topology) {
      if (req.headers['x-widget-action'] !== 'monitor-import-combined') return json({ ok: false });
      const result = store.save({ ...body.topology, rev: body.rev });
      if (!result.ok) return json(result);
      topology = result.doc;
    }
    if (!topology && req.headers['x-widget-action'] !== 'monitor-import') return json({ ok: false });
    imported.push(body.monitors);
    const invalid = body.monitors.filter(m => !m.url).length;
    return json({ ok: true, added: 1, skipped: 0, invalid, firstError: invalid ? '第 2 項：缺少網址' : '', topology });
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
    const open = async (name, before, rev) => {
      const w = new BrowserWindow({ show: false, width: 1400, height: 900, webPreferences: { partition: 'topology-' + name, backgroundThrottling: false } });
      const js = s => w.webContents.executeJavaScript(s);
      if (before) { await w.loadURL(origin + '/themes/none'); await js(`localStorage.setItem('llm-wall-topology-v1',${JSON.stringify(JSON.stringify(before))});true`); }
      if (rev !== undefined) await js(`localStorage.setItem('llm-wall-topology-v1-sync',JSON.stringify({rev:${rev},dirty:false}));true`);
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
    const [state, filename] = await saved; assert.equal(state, 'completed'); assert.match(filename, /拓撲與API-含金鑰-\d{8}\.json$/);
    const text = fs.readFileSync(saveTo, 'utf8'), file = JSON.parse(text), count = file.topology.links.length;
    assert(count === store.get().links.length && file.monitors.length === 1);
    await a.js("topologyDlg.querySelector('[data-tp-act=clear]').click();topologyDlg.querySelector('[data-tp-act=clear]').click();true"); await b.until("links()===''", '清空同步');
    const pickFile = s => a.js(`{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(s)}],'設定.json'));const i=topologyDlg.querySelector('input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change'))};true`);
    const msg = "topologyDlg.querySelector('.wl-msg').textContent", apply = "topologyDlg.querySelector('[data-tp-act=apply-import]').click()";
    await pickFile(text); await a.until(msg + ".includes('已讀取')", '讀取檔案');
    assert(!imported.length && !store.get().links.length, '按下套用前不可變更');
    if (process.env.SHOT) { await a.js("topologyDlg.querySelector('.wl-body').scrollTop=9999"); await a.w.webContents.capturePage(); a.w.webContents.invalidate(); await sleep(400); }
    if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await a.w.webContents.capturePage()).toPNG());
    failImport = true;
    const cleared = store.get().rev;
    await a.js(apply + ';' + apply + ';true');
    await a.until(msg + ".includes('匯入失敗')", '整包寫入失敗');
    assert.equal(store.get().rev, cleared);
    assert.equal(await a.js('links()'), '');
    assert.equal(attempts, 1);
    assert.equal(imported.length, 0);
    failImport = false;
    await a.js(apply + ';' + apply + ';true'); await a.until(msg + ".includes('已新增 1 支')", '匯入完成'); await b.until(`links().split(',').length===${count}`, '匯入後同步');
    assert.equal(imported[0][0].intervalSec, 30);
    assert.equal(attempts, 2);
    console.log('✓ 整包寫入失敗保留拓撲與 API，重試連按只送出一次');
    // 匯入途中從其他入口改關聯，不可以被匯入結果蓋掉：直接拒絕並提示
    await pickFile(text); await a.until(msg + ".includes('已讀取')", '讀取後再匯入');
    slowImport = 1500;
    const linksBefore = await a.js('links()');
    await a.js(apply + ";true"); await a.until(msg + ".includes('匯入設定中')", '匯入進行中');
    await a.js("{const have=links().split(',');const n=['A','B','C','D'];const [x,y]=n.flatMap(p=>n.map(q=>[p,q])).find(([p,q])=>p!==q&&!have.includes(p+'依賴'+q));const f=topologyDlg.querySelector('form').elements;f.from.value=x;f.to.value=y;topologyDlg.querySelector('form').requestSubmit()};true");
    assert.match(await a.js(msg), /匯入中/);
    assert.equal(await a.js('links()'), linksBefore, '匯入中不接受修改');
    slowImport = 0;
    await a.until(msg + ".includes('已略過') || " + msg + ".includes('已新增') || " + msg + ".includes('已匯入')", '慢速匯入完成');
    console.log('✓ 匯入進行中拒絕修改關聯，不會被匯入結果蓋掉');
    const importsBefore = imported.length;
    await pickFile(text); await a.until(msg + ".includes('已讀取')", '再次讀取');
    await a.js("topologyDlg.querySelector('[data-tp-part=monitors]').click();" + apply + ';true'); await a.until(msg + ".includes('已匯入')", '只匯入拓撲');
    assert.equal(imported.length, importsBefore, '取消勾選的部分不匯入');
    await pickFile(JSON.stringify({ monitors: [...file.monitors, {}] }));
    await a.until(msg + ".includes('已讀取')", '讀取純 API');
    await a.js(apply + ';true');
    await a.until(msg + ".includes('第 2 項：缺少網址')", '部分匯入提示錯誤位置');
    assert.equal(imported.length, importsBefore + 1);
    await pickFile('{壞掉'); await a.until(msg + ".includes('JSON')", '壞檔提示'); await a.js(apply + ';true');
    assert.equal(store.get().links.length, count);
    console.log('✓ 設定檔下載、讀取預覽、勾選匯入，壞檔不變更設定');
    const selectLarge = size => a.js(`{const d=new DataTransfer();d.items.add(new File([JSON.stringify({monitors:[{body:'中'.repeat(${size})}]})],'大量.json'));const i=topologyDlg.querySelector('input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change'))};true`);
    await selectLarge(1500000);
    await a.until(msg + ".includes('已讀取 大量')", '大於 4 MB 的中文檔');
    await selectLarge(4200000);
    await a.until(msg + ".includes('12 MiB')", 'UTF-8 超限檔');
    assert.equal(await a.js("topologyDlg.querySelector('textarea').value"), '');
    console.log('✓ 依 UTF-8 檔案大小驗證，拒絕超限時不會誤匯前一份檔案');
    a.w.destroy(); b.w.destroy(); modern = false;
    const c = await open('c'); await c.js("add('A','B');true"); await sleep(200);
    assert.equal(await c.js("links()+topologyDlg.querySelector('.wl-msg').textContent"), 'A依賴B已加入：A 依賴 B');
    console.log('✓ 搭配舊版桌面程式時維持只存瀏覽器');
    await c.js("topologyDlg.querySelector('[data-tp-file=all]').click();true");
    await c.until("topologyDlg.querySelector('.wl-msg').textContent.includes('重新啟動')", '舊版桌面程式匯出時提示重新啟動');
    console.log('✓ 舊版桌面程式匯出時提示重新啟動');
    c.w.destroy();
    const doc = store.get();
    const d = await open('d', doc, doc.rev);
    const e = await open('e', doc, doc.rev);
    modern = true;
    const edit = "const clear=topologyDlg.querySelector('[data-tp-act=clear]');clear.click();clear.click();add('B','D');";
    const receive = doc => `dispatchEvent(new CustomEvent('sse-topology',{detail:${JSON.stringify(doc)}}));true`;
    const dirty = "JSON.parse(localStorage.getItem('llm-wall-topology-v1-sync')).dirty";
    await d.js(edit + 'true');
    assert(await d.js(dirty));
    await d.js(receive(doc));
    await d.until('!' + dirty, '同版先推送編輯');
    assert.equal(await d.js('links()'), 'B依賴D');
    assert.deepEqual(store.get().links.map(l => l.from+l.to), ['BD']);
    await e.js("document.querySelector('[data-gtab=topology]').click();" + edit.replace("add('B','D')","add('C','A')") + "topologyDlg.close();" + receive(store.get()));
    assert.equal(await e.js('links()'), 'C依賴A');
    // 設定視窗關著時，衝突也要在拓撲圖上看得到，並能直接打開選擇
    await e.until("!!cockpitMap.querySelector('[data-topo-conflict]')&&cockpitGlobalSub.textContent.includes('衝突')", '關閉設定視窗時顯示版本衝突');
    await e.js("cockpitMap.querySelector('[data-topo-conflict]').click();true");
    const visible = "topologyDlg.querySelector('[data-tp-conflict]').getClientRects().length>0";
    assert.equal(await e.js('topologyDlg.open'), true);
    assert.equal(await e.js(visible), true);
    await e.js("topologyDlg.querySelector('[data-tp-act=remote]').click();true");
    assert.equal(await e.js('links()'), 'B依賴D');
    assert.equal(await e.js(visible), false);
    await e.until("!cockpitMap.querySelector('[data-topo-conflict]')", '選擇後拓撲圖不再顯示衝突');
    console.log('✓ 首次同步前編輯同版送出，版本衝突由使用者選擇，關閉設定視窗時也看得到');
    d.w.destroy(); e.w.destroy();
  } catch (e) { console.error(e); code = 1; }
  console.log(code ? '關聯拓撲同步測試失敗' : '關聯拓撲同步測試通過');
  server.closeAllConnections(); server.close(); app.exit(code);
});
