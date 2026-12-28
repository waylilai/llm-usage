// 用本機伺服器模擬空白 HTML、逾時與登入導向。所有 Cookie 都在獨立測試分區中。
const assert = require('node:assert/strict');
const http = require('node:http');
const { session } = require('electron');
const { createLoginWindow } = require('./login-window');

module.exports = async function testLogin({ sleep, capture }) {
  let mode = 'blank', homeWorks = true;
  const requests = [];
  const server = http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    if (route === '/favicon.ico') { res.writeHead(204); return res.end(); }
    requests.push(route);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (route === '/home') return res.end(homeWorks ? '<button>登入</button>' : '<html><body></body></html>');
    if (route === '/auth') return res.end('<form><input type="email"><button>繼續</button></form>');
    if (route === '/cancel') return;
    if (route === '/verify') return req.socket.destroy();
    if (mode === 'submit') return res.end('<form method="post" action="/verify"><button>繼續</button></form>');
    if (mode === 'timeout') return;
    if (mode === 'redirect') { res.writeHead(302, {Location:'/auth'}); return res.end(); }
    if (mode === 'delayed') return res.end('<body><script>setTimeout(()=>document.body.innerHTML="<button>登入</button>",100)</script></body>');
    res.end('<body><div id="root"></div></body>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const ses = session.fromPartition('login-test');
  let blocked = 0;
  ses.webRequest.onBeforeRequest((req, cb) => {
    if (req.url === base + '/blocked') { blocked++; return cb({cancel:true}); }
    cb({cancel:!req.url.startsWith(base + '/')});
  });
  await ses.cookies.set({url:base, name:'test-session', value:'fixture'});
  const opts = {
    ses, url:base+'/usage?secret=NEVER_SHOW', home:base+'/home', cleanUA:ua=>ua,
    show:false, name:'測試帳號', blankMs:430, timeoutMs:6000
  };
  let win;
  const run = code => win.webContents.executeJavaScript(code);
  const view = () => win.contentView.children[0];
  async function until(fn, label) {
    const deadline = Date.now() + 20000;
    do {
      await sleep(50);
      if (await fn()) return;
    } while (Date.now() < deadline);
    throw new Error('登入測試逾時 ' + label + ' ' + requests.join(' ') + ' ' + await run('document.body.innerText'));
  }
  const state = value => until(async () => (await run('document.body?.dataset.state')) === value, value);
  try {
    win = createLoginWindow(opts).win;
    await state('ready');
    assert.deepEqual(requests, ['/usage','/home']);
    assert.equal(view().webContents.session,ses);
    assert.equal(await view().webContents.executeJavaScript('!!(window.require || window.usageAPI || window.accountsAPI)'),false);
    assert.equal(await run('document.body.innerText.includes("NEVER_SHOW")'),false);
    assert.equal((await ses.cookies.get({name:'test-session'})).length,1);
    assert.equal((await session.fromPartition('another-account').cookies.get({name:'test-session'})).length,0);
    console.log('✓ 空白頁自動改開首頁，保留原帳號分區與 Cookie，網站無桌面 IPC 權限');
    const former = view().webContents;
    mode = 'redirect';
    await run("document.getElementById('retry').click()");
    await until(() => view() && view().webContents.getURL() === base+'/auth', '登入導向');
    await state('ready');
    assert(former.isDestroyed());
    assert.equal(await view().webContents.executeJavaScript('!!document.querySelector("input")'),true);
    assert.equal(await run("document.getElementById('domain').textContent"),'127.0.0.1');
    assert.equal(view().getBounds().y,48);
    console.log('✓ 重連後正常處理登入導向，原畫面確實釋放');
    await run("document.getElementById('home').click()");
    await until(() => view()?.webContents.getURL() === base+'/home', '開啟首頁');
    await state('ready');
    const guest = view().webContents;
    win.destroy();
    await until(()=>guest.isDestroyed(),'關閉登入視窗');
    console.log('✓ 首頁按鈕有效，關閉視窗時回收網站');
    requests.length=0;
    mode='timeout';
    win=createLoginWindow({...opts, timeoutMs:2500}).win;
    await state('error');
    assert.deepEqual(requests,['/usage','/usage']);
    assert.equal(await run("document.getElementById('code').textContent"),'ERR_TIMED_OUT');
    assert.equal(await run("document.getElementById('again').disabled"),false);
    assert.equal(win.contentView.children.length,0);
    await capture(win,'login-error');
    console.log('✓ 卡住的連線自動重試一次後給出可操作的錯誤畫面');
    mode='delayed';
    await run("document.getElementById('again').click()");
    await state('ready');
    assert.equal(requests.length,3);
    assert.equal(await view().webContents.executeJavaScript('document.body.innerText.trim()'),'登入');
    console.log('✓ 可手動恢復，延遲渲染的登入表單不會誤判為空白');
    mode='blank';
    homeWorks=false;
    requests.length=0;
    win.destroy();
    win=createLoginWindow(opts).win;
    await state('error');
    assert.deepEqual(requests,['/usage','/home']);
    assert.equal(await run("document.getElementById('code').textContent"),'EMPTY_PAGE');
    await run("document.getElementById('retry').click()");
    await until(()=>requests.length===3,'再次開啟');
    win.destroy();
    await sleep(750);
    assert.equal(requests.length,3);
    console.log('✓ 兩個入口皆空白時停止重試，關窗後無遲到的重新連線');
    win=createLoginWindow({...opts,url:base+'/blocked'}).win;
    await state('error');
    assert.equal(blocked,1);
    assert.equal(await run("document.getElementById('code').textContent"),'ERR_BLOCKED_BY_CLIENT');
    assert.match(await run("document.getElementById('description').textContent"),/封鎖/);
    assert.equal(await run("document.getElementById('again').disabled"),false);
    console.log('✓ 請求被封鎖時顯示原因，不自動重送');
    win.destroy();
    requests.length=0;
    mode='submit';
    win=createLoginWindow({...opts,timeoutMs:4000}).win;   // 太短時，開頁稍慢就會觸發正常的自動重試
    await state('ready');
    const form=view().webContents;
    await form.executeJavaScript("setTimeout(() => location.href='/cancel',0)");
    await until(()=>requests.includes('/cancel'),'取消導向');
    form.stop();
    await sleep(4250);
    assert.equal(await run('document.body.dataset.state'),'ready');
    assert.equal(view().webContents,form);
    console.log('✓ 取消導向後原表單仍可用，不會因舊計時器被關閉');
    await form.executeJavaScript("document.querySelector('button').click()");
    await state('error');
    assert.deepEqual(requests,['/usage','/cancel','/verify']);
    assert.match(await run("document.getElementById('code').textContent"),/^ERR_(EMPTY_RESPONSE|CONNECTION_(RESET|CLOSED))$/);
    console.log('✓ 測試表單送出時斷線，不自動重送或重開登入流程');
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
    server.closeAllConnections();
    server.close();
  }
};
