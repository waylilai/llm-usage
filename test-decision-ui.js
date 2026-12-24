// 3D 機器人頭上決策的端到端測試：真的 hook 程式 → 真的問答後端 → 真的滑鼠點擊 → hook 輸出
// 執行：npx electron test-decision-ui.js（設定 SHOT_DIR 會另存截圖）
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'llm-decision-')));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const settings = { thresholds: [20, 5] };
let q, port;
const agent = { id: 'claude:t1', source: 'claude', project: 'demo', state: 'working', kind: 'bash', tool: 'Bash', job: '', sub: 0, tools: 3, since: Date.now(), last: Date.now(), via: 'event' };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/agent-answer') return q.handle(req, res);
  if (url.pathname === '/api/agent-event') {
    let body = ''; for await (const c of req) body += c;
    if (!q.open(JSON.parse(body), res)) res.end('{}');
    return;
  }
  if (url.pathname === '/api/config-events') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('data: ' + JSON.stringify(settings) + '\n\n'); return; }
  if (url.pathname === '/api/agents') q.view();
  const api = { '/api/usage': [], '/api/monitors': [], '/api/status': { settings }, '/api/agents': { agents: q.attach([agent]) }, '/api/tokens': {}, '/api/insights': { history: [], predictions: [], events: [], thresholds: [20, 5] } };
  if (api[url.pathname]) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(api[url.pathname])); }
  const file = path.join(__dirname, 'web', url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    if (file.endsWith('.html')) data = data.toString().replaceAll('https://cdn.jsdelivr.net/npm/three@0.160.0/', '/vendor/three/');
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream'); res.end(data);
  });
});
const hook = input => new Promise(resolve => {
  const ch = cp.spawn('node', [path.join(__dirname, 'hooks', 'claude-hook.js'), '--answer'], { env: { ...process.env, LLM_ENERGY_PORT: String(port) } });
  let text = ''; ch.stdout.setEncoding('utf8'); ch.stdout.on('data', s => text += s); ch.on('close', () => resolve(text));
  ch.stdin.end(JSON.stringify({ session_id: 't1', cwd: 'C:/demo', ...input }));
});

app.whenReady().then(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  q = require('./agent-questions')({ port, ttl: 60000 });
  const w = new BrowserWindow({ show: false, width: 1600, height: 1000, useContentSize: true, webPreferences: { backgroundThrottling: false } });
  const errors = [];
  w.webContents.on('console-message', d => { if (d.level === 'error' && !/404|Failed to load resource/.test(d.message)) errors.push(d.message); });
  const js = s => w.webContents.executeJavaScript(s);
  const until = async (s, what) => { for (let i = 0; i < 100; i++) { const v = await js(s); if (v) return v; await sleep(200); } throw Error('等不到：' + what); };
  const shot = async name => { if (process.env.SHOT_DIR) { fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), (await w.webContents.capturePage()).toPNG()); } };
  // 用真實座標點擊；同時確認按鈕最上層就是它自己，沒有被別的介面蓋住
  const click = async sel => {
    await sleep(1200);
    const p = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x:Math.round(x),y:Math.round(y),top:e.contains(document.elementFromPoint(x,y))}})()`);
    assert(p, '找不到 ' + sel); assert(p.top, '按鈕被蓋住：' + sel);
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) w.webContents.sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  };
  // hook 的 Promise 包在物件裡回傳，不然 await start() 會一直等到作答
  const start = async input => { const box = { out: hook(input) }; await sleep(700); await js("window.dispatchEvent(new Event('robot-refresh'))"); await until("!!document.querySelector('.isl-bot.deciding')", '機器人決策泡泡'); return box; };
  const settle = async () => { await js("window.dispatchEvent(new Event('robot-refresh'))"); await until("!document.querySelector('.isl-bot.deciding')", '泡泡收起'); };
  try {
    await w.loadURL(`http://127.0.0.1:${port}/`);
    await js("if(document.body.classList.contains('dashboard-simple'))document.getElementById('viewMode')?.click();true");
    await until("!!document.getElementById('islLoading')?.classList.contains('hide')", '3D 載入');
    await js("document.getElementById('islStage').scrollIntoView({block:'start'});true");
    await until("!!document.querySelector('.isl-bot')", '機器人');

    const bash = { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm run build' } };
    let run = await start(bash);
    const text = await js("document.querySelector('.isl-bot.deciding').textContent");
    assert.match(text, /執行指令/); assert.match(text, /npm run build/); assert.doesNotMatch(text, /CLI|「Bash」/);
    await sleep(1200); await shot('1-核准');
    assert.equal(await js("document.getElementById('islDecisionDock').hidden"), true, '泡泡看得到時不應再跳出浮動卡');
    await click('[data-bot-pick="0"]');
    assert.equal(JSON.parse(await run.out).hookSpecificOutput.decision.behavior, 'allow'); await settle();

    run = await start(bash); await click('[data-bot-pick="1"]');
    assert.equal(JSON.parse(await run.out).hookSpecificOutput.decision.behavior, 'deny'); await settle();

    const questions = [{ question: '要先做哪一項？', options: [{ label: '修正錯誤' }, { label: '新增功能' }, { label: '撰寫文件' }] }];
    run = await start({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions } });
    await sleep(1200); await shot('2-選擇題');
    await click('[data-bot-pick="2"]');
    assert.deepEqual(JSON.parse(await run.out).hookSpecificOutput.updatedInput.answers, { '要先做哪一項？': '撰寫文件' }); await settle();

    // 點機器人 → 左側卡片出現選項圖卡 → 點圖卡送出
    const viaCard = async (input, tile, name) => {
      const r = await start(input);
      await sleep(1200); await click('.isl-bot.deciding .bot-q');
      await until("!!document.querySelector('.isl-card:not([hidden]) .rf-tile')", '左側選項圖卡');
      await until("!document.querySelector('.isl-bot.deciding')", '頭上按鈕收起');
      assert.equal(await js("document.getElementById('islDecisionDock').hidden && !document.querySelector('.agent-more').open"), true);
      w.webContents.invalidate(); await sleep(1500); await shot(name);
      await click(`.isl-card .rf-tile:nth-of-type(${tile})`);
      const out = JSON.parse(await r.out).hookSpecificOutput;
      await js("window.dispatchEvent(new Event('robot-refresh'))"); await until("!document.querySelector('.isl-card .robot-form')", '選項收起');
      await js("document.querySelector('.isl-card [data-act=close]').click();true"); await sleep(900);
      return out;
    };
    assert.deepEqual((await viaCard({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: '要先做哪一項？', options: [{ label: '修正錯誤', description: '先處理已知問題' }, { label: '新增功能', description: '開發下一個項目' }, { label: '撰寫文件', description: '補齊使用說明' }] }] } }, 2, '5-左側選擇題')).updatedInput.answers, { '要先做哪一項？': '新增功能' });
    assert.equal((await viaCard(bash, 2, '6-左側核准')).decision.behavior, 'deny');

    const multi = [{ question: '包含哪些？', multiSelect: true, options: [{ label: '畫面' }, { label: '音效' }] }];
    run = await start({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: multi } });
    assert.equal(await js("document.querySelectorAll('[data-bot-pick]').length"), 0);
    await click('.bot-picks button'); await until("!!document.querySelector('.isl-card:not([hidden]) .robot-form')", '完整表單');
    await sleep(800); w.webContents.invalidate(); await sleep(1500); await shot('3-複選');
    await js("document.querySelectorAll('.isl-card .rf-opt input').forEach(x=>x.click());document.querySelector('.isl-card .rf-send').click();true");
    assert.deepEqual(JSON.parse(await run.out).hookSpecificOutput.updatedInput.answers, { '包含哪些？': '畫面, 音效' });
    await js("document.querySelector('.isl-card [data-act=close]').click();true"); await settle();
    // 泡泡無法顯示時，浮動卡要接手
    run = await start(bash);
    await js("document.head.insertAdjacentHTML('beforeend','<style id=noBubble>.isl-bot.deciding{width:5000px!important;max-width:none!important}</style>');true");
    await until("!document.getElementById('islDecisionDock').hidden", '備援浮動卡');
    await sleep(500); await shot('4-備援浮動卡'); await click('#islDecisionDock .rf-allow');
    assert.equal(JSON.parse(await run.out).hookSpecificOutput.decision.behavior, 'allow');
    assert.deepEqual(errors, []);
    console.log('✓ 3D 機器人頭上核准、拒絕、單選與複選決策測試通過');
  } catch (e) { await shot('失敗').catch(() => {}); console.error(e, errors); process.exitCode = 1; }
  server.closeAllConnections(); server.close(); app.exit(process.exitCode || 0);
});
