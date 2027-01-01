// 常駐看板「全域監控態勢」大小測試：預設 70%、滑鼠拖曳、鍵盤、存檔與還原。執行：npx electron test-board-split-ui.js
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'llm-split-')));
app.on('window-all-closed', () => {});
const sleep = ms => new Promise(r => setTimeout(r, ms)), SHOTS = process.env.SPLIT_SHOTS;
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  fs.readFile(path.join(__dirname, 'web', p === '/' ? 'index.html' : p), (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', MIME[path.extname(p) || '.html'] || 'application/octet-stream'); res.end(data);
  });
});
app.whenReady().then(async () => {
  let code = 0;
  try {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}/?demo=1&board=1`;
    const w = new BrowserWindow({ show: false, width: 1920, height: 1080, useContentSize: true, webPreferences: { backgroundThrottling: false } });
    const js = s => w.webContents.executeJavaScript(s);
    const load = async () => { await w.loadURL(url); for (let i = 0; i < 100 && !await js('systemRows.children.length>0'); i++) await sleep(50); await sleep(300); };
    const size = () => js(`(()=>{const g=cockpitGlobal.getBoundingClientRect(),t=nocTop.getBoundingClientRect(),b=document.querySelector('.wall-body').getBoundingClientRect(),gap=parseFloat(getComputedStyle(nocTop).columnGap);
      return {w:g.width/(t.width-gap)*100,h:g.height/(t.height+b.height)*100,x:g.left-gap/2,y:g.bottom+gap/2,cx:g.left+g.width/2,cy:g.top+g.height/2,tw:t.width-gap,th:t.height+b.height,
        over:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight}})()`);
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1, `${what}：${a.toFixed(1)} 應為 ${b}`);
    const shot = async n => { if (SHOTS) { await sleep(400); await w.webContents.capturePage(); await sleep(300); fs.writeFileSync(path.join(SHOTS, n + '.png'), (await w.webContents.capturePage()).toPNG()); } };
    const drag = async (x, y, dx, dy) => {
      const send = (type, x, y) => w.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] });
      send('mouseDown', x, y); for (let i = 1; i <= 5; i++) { send('mouseMove', x + dx * i / 5, y + dy * i / 5); await sleep(20); } send('mouseUp', x + dx, y + dy); await sleep(150);
    };
    await load();
    for (const [W, H] of [[1920, 1080], [1536, 730], [1366, 768], [2560, 1440]]) {
      w.setContentSize(W, H); await sleep(300);
      const s = await size(); near(s.w, 70, `${W} 寬`); near(s.h, 70, `${H} 高`); assert.equal(s.over, false, `${W}x${H} 不該出現捲軸`);
      for (const t of ['systems', 'topology', 'quotas', 'burn']) { await js(`document.querySelector('[data-gtab=${t}]').click()`); await shot(`${W}-${t}`); }
      await js(`document.querySelector('[data-gtab=systems]').click()`);
    }
    console.log('✓ 四種螢幕大小預設都是 70% × 70%，沒有捲軸');
    // 11 個系統：預設大小一頁就要看完，不需要換頁
    await js(`(()=>{const old=window.__monitorsData.list,names=[...new Set(old.map(m=>m.system))];window.__eleven=[...old,...Array.from({length:11-names.length},(_,i)=>({...old[i],id:'more'+i,system:'測試系統'+i}))];
      window.__push=()=>dispatchEvent(new CustomEvent('monitors-data',{detail:{list:window.__eleven}}))})()`);
    for (const [W, H] of [[1536, 730], [1366, 768], [1920, 1080], [2560, 1440]]) {
      w.setContentSize(W, H); await sleep(200); await js('__push();true'); await sleep(150);
      const r = await js(`({n:systemRows.children.length,pager:!document.querySelector('.systems .wall-pages').hidden,cut:[...systemRows.children].some(b=>b.scrollHeight>b.clientHeight+1||b.scrollWidth>b.clientWidth+1),name:[...systemRows.querySelectorAll('.watch-name b')].some(b=>b.scrollWidth>b.clientWidth+1),font:parseFloat(getComputedStyle(systemRows).fontSize)})`);
      await shot(`eleven-${W}`);
      assert.deepEqual([r.n, r.pager, r.cut, r.name], [11, false, false, false], `${W}x${H} ${JSON.stringify(r)}`);
    }
    console.log('✓ 11 個系統在四種螢幕大小都一頁看完，沒有文字被切掉');
    await load(); w.setContentSize(1920, 1080); await sleep(300);
    let s = await size();
    await drag(s.x, s.cy, s.tw * .15, 0); near((await size()).w, 55, '拖曳左緣後的寬');
    s = await size(); await drag(s.cx, s.y, 0, -s.th * .2); near((await size()).h, 50, '拖曳下緣後的高');
    await shot('dragged');
    await load(); s = await size(); near(s.w, 55, '重新整理後的寬'); near(s.h, 50, '重新整理後的高');
    console.log('✓ 拖曳左緣與下緣即時改變大小，重新整理後保留');
    await drag(s.x, s.cy, -3000, 0); near((await size()).w, 85, '最寬'); s = await size();
    await drag(s.cx, s.y, 0, -3000); near((await size()).h, 30, '最矮'); s = await size();
    await drag(s.cx, s.y, 0, 3000); s = await size(); assert.ok(s.h > 78 && s.h <= 85.5, '最高 ' + s.h); assert.equal(s.over, false);
    assert.ok(await js(`systemRows.getBoundingClientRect().bottom<=systemRows.closest('.wall-panel').getBoundingClientRect().bottom+1&&systemRows.firstElementChild.scrollHeight<=systemRows.clientHeight+1`), '最小的下方區塊仍放得下一列');
    assert.ok(await js(`[...watchStats.querySelectorAll('button')].every(b=>b.scrollWidth<=b.clientWidth+1)`), '最窄的摘要卡沒有被切掉'); await shot('max');
    console.log('✓ 拖到極限會停在上下限，版面不會壞掉');
    await js(`for(const b of document.querySelectorAll('.wall-split'))b.dispatchEvent(new MouseEvent('dblclick'));true`); s = await size(); near(s.w, 70, '還原寬'); near(s.h, 70, '還原高');
    await js(`document.querySelector('[data-split=w]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));true`); near((await size()).w, 72, '鍵盤調整');
    console.log('✓ 雙擊還原 70%，方向鍵可微調');
    await js(`document.querySelector('[data-rail-preset=stack]').click()`); await sleep(200); await shot('stack');
    assert.ok(await js(`[...document.querySelectorAll('.wall-panel')].every(x=>x.clientHeight>110)`), '上下堆疊時每個區塊仍有空間');
    assert.ok(await js(`systemRows.firstElementChild.scrollHeight<=systemRows.clientHeight+1`), '上下堆疊時系統列沒有被切掉');
    await js(`document.querySelector('[data-rail-preset=columns]').click()`); await sleep(200); await shot('columns');
    await js(`localStorage.setItem('llm-wall-layout-v1','{"preset":"standard","showStats":false,"split":{"w":"x","h":null}}');true`); await load();
    assert.ok(await js(`document.querySelector('.wall-body').getBoundingClientRect().height>innerHeight*.8`)); await shot('nostats');
    console.log('✓ 上下堆疊、隱藏摘要列與壞掉的設定都正常');
  } catch (e) { console.error('✗', e); code = 1; }
  app.exit(code);
});
