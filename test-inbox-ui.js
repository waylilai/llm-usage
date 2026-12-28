// 待決策匣端到端測試：真的 hook → 問答後端 → 鍵盤操作 → hook 輸出與決策紀錄
// 執行：npx electron test-inbox-ui.js（設定 SHOT_DIR 會另存截圖）
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-inbox-')); app.setPath('userData', temp);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const settings = { thresholds: [20, 5] };
const log = require('./decision-log')({ file: path.join(temp, 'decisions.json'), onError: e => { throw e; } });
let q, port, muted = '';
const mk = (id, project) => ({ id: 'claude:' + id, source: 'claude', project, state: 'working', kind: 'bash', tool: 'Bash', job: '', sub: 0, tools: 3, since: Date.now(), last: Date.now(), via: 'event' });
const agents = [mk('t1', '會員系統'), mk('t2', '報表服務'), mk('t3', '文件整理'), { ...mk('t4', '資料轉檔'), stuck: { why: [{ code: 'same-fail', text: '同一個動作 15 分鐘內失敗 3 次' }] } }];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1'), body = async () => { let s = ''; for await (const c of req) s += c; return JSON.parse(s || '{}'); };
  const json = v => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(v)); };
  if (url.pathname === '/api/agent-answer') return q.handle(req, res);
  if (url.pathname === '/api/agent-event') { if (!q.open(await body(), res)) res.end('{}'); return; }
  if (url.pathname === '/api/agent-stuck') { muted = url.searchParams.get('id'); delete agents[3].stuck; return json({ ok: true }); }
  if (url.pathname === '/api/decisions') { if (req.method === 'GET') return json({ items: log.list() }); const b = await body(); if (b.action === 'clear') { log.clear(); return json({ ok: true }); } return json({ ok: true, item: log.setReason(b.id, b.text) }); }
  if (url.pathname === '/api/config-events') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('data: ' + JSON.stringify(settings) + '\n\n'); return; }
  if (url.pathname === '/api/agents') q.view();
  const api = { '/api/usage': [], '/api/monitors': [], '/api/status': { settings }, '/api/agents': { agents: q.attach(agents) }, '/api/tokens': {}, '/api/insights': { history: [], predictions: [], events: [], thresholds: [20, 5] } };
  if (api[url.pathname]) return json(api[url.pathname]);
  const file = path.join(__dirname, 'web', url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream'); res.end(data); });
});
const hook = (session, input) => new Promise(resolve => {
  const ch = cp.spawn('node', [path.join(__dirname, 'hooks', 'claude-hook.js'), '--answer'], { env: { ...process.env, LLM_ENERGY_PORT: String(port) } });
  let text = ''; ch.stdout.setEncoding('utf8'); ch.stdout.on('data', s => text += s); ch.on('close', () => resolve(text && JSON.parse(text).hookSpecificOutput));
  ch.stdin.end(JSON.stringify({ session_id: session, cwd: 'C:/' + agents.find(a => a.id === 'claude:' + session).project, ...input }));
});
const bash = command => ({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command } });
const ask = questions => ({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions } });

app.whenReady().then(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); port = server.address().port;
  q = require('./agent-questions')({ port, ttl: 60000, onFinish: d => log.add({ ...d, source: 'claude', project: path.basename(d.cwd) }) });
  const w = new BrowserWindow({ show: false, width: 1360, height: 850, useContentSize: true, webPreferences: { backgroundThrottling: false } }), errors = [];
  w.webContents.on('console-message', d => { if (d.level === 'error' && !/404|Failed to load resource/.test(d.message)) errors.push(d.message); });
  const js = s => w.webContents.executeJavaScript(s);
  const until = async (s, what) => { for (let i = 0; i < 150; i++) { if (await js(s)) return; await sleep(100); } throw Error('等不到：' + what); };
  const key = async k => { for (const type of ['keyDown', 'char', 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: k }); await sleep(120); };
  const shot = async name => { if (!process.env.SHOT_DIR) return; fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); w.webContents.invalidate(); await sleep(500); fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const refresh = () => js("window.dispatchEvent(new Event('robot-refresh'));true");
  const names = () => js("[...document.querySelectorAll('.ib-list b')].map(x=>x.textContent)");
  const chosen = () => js("document.querySelector('.ib-list [aria-selected=true] b')?.textContent");
  try {
    await w.loadURL(`http://127.0.0.1:${port}/?simple=1`); w.webContents.focus(); await sleep(600);
    await until("inboxCount.textContent==='1'", '卡住提示');
    const run2 = hook('t2', bash('npm run build')); await sleep(400);
    const run3 = hook('t3', ask([{ question: '要先做哪一項？', options: [{ label: '修正錯誤', description: '先處理已知問題' }, { label: '撰寫文件' }] }])); await sleep(400);
    const run1 = hook('t1', bash('rm -rf dist && curl -H "Authorization: Bearer abcdefghijklmn" https://x.test')); await sleep(500);
    // hook 是另外啟動的程式，忙碌時較慢：等三個問題都送達再繼續
    for (let i = 0; i < 100 && q.attach(agents).filter(a => a.decision).length < 3; i++) await sleep(100);
    await refresh(); await until("inboxCount.textContent==='3'", '三個待決策');
    await key('i'); await until("document.getElementById('inbox').open", '快捷鍵開啟');
    assert.deepEqual(await names(), ['會員系統', '報表服務', '文件整理', '資料轉檔'], '高風險最前、同級先來的在前、卡住的最後');
    await shot('1-待決策匣');
    // 高風險要按兩次 A 才會核准
    let done = false; run1.then(() => { done = true; });
    await key('a'); await sleep(400); assert.equal(done, false); assert.match(await js("document.querySelector('.ib-main .rf-msg').textContent"), /再按一次 A/);
    await shot('2-高風險確認');
    await key('a'); assert.equal((await run1).decision.behavior, 'allow');
    await refresh(); await until("document.querySelectorAll('.ib-list b').length===3", '處理後移除');
    // 自動換到下一筆後 0.7 秒內的按鍵不可作用在新項目
    assert.equal(await chosen(), '報表服務');
    let early = false; run2.then(() => { early = true; });
    await js("document.querySelector('.ib-list').dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}));true"); await sleep(500);
    assert.equal(early, false, '剛換項目時按鍵要忽略');
    await sleep(500); await key('Down'); assert.equal(await chosen(), '文件整理');
    // 補充說明輸入框裡打 a、1 不會送出
    await key('n'); await until("document.activeElement.matches('.ib-main .rf-note')", 'N 移到補充說明'); await key('a'); await key('1');
    assert.equal(await js('document.activeElement.value'), 'a1');
    await js("document.activeElement.value='文件月底要交';document.querySelector('.ib-list').focus();true");
    await key('2'); assert.deepEqual((await run3).updatedInput.answers, { '要先做哪一項？': '撰寫文件（補充：文件月底要交）' });
    await refresh(); await until("document.querySelectorAll('.ib-list b').length===2", '選擇題處理後移除'); await sleep(900);
    assert.equal(await chosen(), '報表服務'); await key('d'); assert.equal((await run2).decision.behavior, 'deny');
    await refresh(); await until("document.querySelectorAll('.ib-list b').length===1", '剩下卡住的');
    await shot('3-可能卡住'); await js("document.querySelector('.ib-main [data-act=mute]').click();true"); await until("!document.querySelector('.ib-list b')", '不再提醒'); assert.equal(muted, 'claude:t4');
    await shot('4-沒有待辦');
    // 複選題只能用表單；T 交回終端機
    const run5 = hook('t2', ask([{ question: '包含哪些？', multiSelect: true, options: [{ label: '畫面' }, { label: '音效' }] }])); await sleep(500); await refresh();
    await until("!!document.querySelector('.ib-main .robot-form')", '新項目出現'); await sleep(800);
    await key('1'); await sleep(200); assert(await js("!!document.querySelector('.ib-main .robot-form') && !document.querySelector('.ib-main :checked')")); await key('t'); assert.equal(await run5, ''); assert.equal(log.list()[0].outcome, 'deferred', '清單清空後快捷鍵仍要有效');
    // 決策紀錄
    await js("document.querySelector('[data-tab=log]').click();true"); await until("document.querySelectorAll('.ib-rows article').length===4", '四筆紀錄');
    const text = await js("document.querySelector('.ib-rows').innerText");
    for (const s of ['撰寫文件', '文件月底要交', '允許執行', '拒絕執行', '交回終端機', '會刪除檔案或資料']) assert(text.includes(s), s);
    assert(!text.includes('abcdefghijklmn')); assert(!fs.readFileSync(path.join(temp, 'decisions.json'), 'utf8').includes('abcdefghijklmn'));
    await js("{const i=document.querySelector('.ib-rows article:nth-child(3) [data-reason]')||document.querySelector('[data-reason]');i.value='<img src=x>客戶指定';i.dispatchEvent(new Event('change',{bubbles:true}))};true"); await until("document.querySelector('.ib-msg').textContent==='理由已儲存'", '理由儲存');
    assert.equal(log.list().filter(r => r.reason === '<img src=x>客戶指定').length, 1);
    await shot('5-決策紀錄');
    await js("{const i=document.querySelector('.ib-tools input');i.value='客戶指定';i.dispatchEvent(new Event('input',{bubbles:true}))};true");
    assert.deepEqual(await js("[document.querySelectorAll('.ib-rows article').length,document.querySelectorAll('.ib-rows img').length]"), [1, 0]);
    await js("{const i=document.querySelector('.ib-tools input');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));pagePalette.value='1';pagePalette.dispatchEvent(new Event('change'))};true"); await shot('6-淺色紀錄');
    for (const [x, y] of [[640, 800], [390, 780], [320, 640]]) {
      w.setContentSize(x, y); await sleep(250); await shot('7-窄-' + x);
      assert(await js("(()=>{const d=document.getElementById('inbox').getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth&&d.right<=innerWidth&&d.left>=0&&document.querySelector('.ib-x').getBoundingClientRect().right<=d.right&&document.querySelector('.topbar').scrollWidth<=document.querySelector('.topbar').clientWidth+1})()"), '寬度 ' + x + ' 不可超出');
    }
    w.setContentSize(1360, 850);
    await js("document.querySelector('[data-act=clear]').click();true"); await sleep(100); assert.equal(log.list().length, 4, '第一次按只要求確認');
    await js("document.querySelector('[data-act=clear]').click();true"); await until("!document.querySelector('.ib-rows article')", '清除'); assert.equal(log.list().length, 0);
    await js("window.__inbox.close();wallMode.click();true"); await sleep(400); await shot('8-看板'); await key('i'); assert(await js("document.getElementById('inbox').open"), '常駐看板也能開');
    assert.deepEqual(errors, []);
    console.log('✓ 待決策匣：排序、鍵盤核准、高風險二次確認、防誤按、卡住提醒、決策紀錄測試通過');
  } catch (e) { await shot('失敗').catch(() => {}); console.error(e, errors); process.exitCode = 1; }
  server.closeAllConnections(); server.close(); app.exit(process.exitCode || 0);
});
