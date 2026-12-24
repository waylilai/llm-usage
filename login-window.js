// 每個帳號使用原本的 Electron session。重建連線時保留登入 Cookie、儲存空間與系統代理設定。
const path = require('path');
const reconnecting = new WeakMap();
function reconnectSession(ses) {
  if (reconnecting.has(ses)) return reconnecting.get(ses);
  const pending = (async () => {
    let timer;
    try {
      const tasks = ['forceReloadProxyConfig', 'clearHostResolverCache', 'closeAllConnections']
        .map(async method => ses[method]());
      await Promise.race([Promise.allSettled(tasks), new Promise(resolve => { timer = setTimeout(resolve, 3000); })]);
    } finally {
      clearTimeout(timer);
      reconnecting.delete(ses);
    }
  })();
  reconnecting.set(ses, pending);
  return pending;
}

// 只確認有可見的網頁內容，隔離環境僅回傳布林值，不取得表單、網址參數或文字。
const hasContent = `(() => {
  const body = document.body;
  if (!body || !body.checkVisibility({opacityProperty:true, visibilityProperty:true})) return false;
  if (body.innerText.trim()) return true;
  return Array.from(body.querySelectorAll('input,button,iframe,canvas,img,video,[contenteditable=true]'))
    .some(el => el.clientWidth > 1 && el.clientHeight > 1 && el.checkVisibility({opacityProperty:true, visibilityProperty:true}));
})()`;

function createLoginWindow({ name, url, home, ses, cleanUA, reconnect = false, show = true,
                             timeoutMs = 20000, blankMs = 6000 }) {
  const { BrowserWindow, WebContentsView } = require('electron');
  const win = new BrowserWindow({
    show: false, width: 1080, height: 800, minWidth: 500, minHeight: 420,
    title: `AI監控中心 — 登入 ${name}`, backgroundColor: '#101c29',
    icon: path.join(__dirname, 'assets/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'widget/login-preload.js'),
      sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  win.setMenuBarVisibility(false);
  const host = win.webContents;
  host.on('will-navigate', e => e.preventDefault());
  host.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('page-title-updated', e => e.preventDefault());

  let active, attempt = 0, timer, probe, status = 'loading';
  function layout() {
    if (!active || win.isDestroyed()) return;
    const [width, height] = win.getContentSize();
    active.setBounds({ x: 0, y: 48, width, height: Math.max(1, height - 48) });
  }
  function update(state, destination, reason = '') {
    status = state;
    let domain = '';
    try { domain = new URL(destination).hostname; } catch { /* 無效網址不顯示 */ }
    if (!host.isDestroyed()) host.send('login:status', { state, domain, reason, hasHome: !!home });
  }
  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(probe);
  }
  function discardView() {
    clearTimers();
    const prev = active;
    active = null;
    if (!prev) return;
    if (!win.isDestroyed()) win.contentView.removeChildView(prev);
    if (!prev.webContents.isDestroyed()) prev.webContents.close();
  }

  async function load(target, reset, autoRetry) {
    const current = ++attempt;
    discardView();
    update(reset ? 'reconnecting' : 'loading', target);
    if (reset) await reconnectSession(ses);
    if (current !== attempt || win.isDestroyed()) return;
    if (reset) update('loading', target);

    // 只有本機工具列有專用 preload。網站直接使用對應帳號的分區，無法呼叫小工具 IPC。
    const view = new WebContentsView({ webPreferences: {
      session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    } });
    active = view;
    win.contentView.addChildView(view);
    layout();
    view.setVisible(false);
    const page = view.webContents;
    page.setUserAgent(cleanUA(page.getUserAgent()));
    let generation = 0, shown = false;
    const live = () => active === view && !page.isDestroyed() && !win.isDestroyed();

    function fail(reason) {
      if (!live()) return;
      // 只重開程式主動發起的首次 GET。使用者已開始操作後，不能重送登入表單或中斷驗證。
      if (autoRetry && !shown && !/^ERR_(CERT|SSL|BLOCKED|ACCESS_DENIED)/.test(reason)) {
        return start(reason === 'EMPTY_PAGE' && home ? home : target, true, false);
      }
      discardView();
      update('error', target, reason);
    }
    function watch() {
      clearTimers();
      timer = setTimeout(() => fail('ERR_TIMED_OUT'), timeoutMs);
    }
    page.on('did-start-navigation', details => {
      if (!live() || !details.isMainFrame || details.isSameDocument) return;
      generation++;
      clearTimeout(probe);
      if (shown) clearTimeout(timer);
    });
    page.on('did-navigate', () => {
      // 表單顯示後等新文件確實載入才計時，取消導向或等待驗證時保留原表單。
      if (live() && shown) watch();
    });
    page.on('did-fail-load', (_event, code, description, _url, mainFrame) => {
      if (!mainFrame || code === -3) return; // 正常導向也可能取消前一個請求
      fail(/^ERR_[A-Z0-9_]+$/.test(description) ? description : 'ERR_FAILED');
    });
    page.on('render-process-gone', () => fail('RENDERER_EXIT'));
    page.on('dom-ready', () => {
      if (!live()) return;
      const version = generation, deadline = Date.now() + blankMs;
      async function inspect() {
        if (!live() || generation !== version) return;
        let populated = false;
        try {
          populated = await page.executeJavaScriptInIsolatedWorld(1001, [{ code: hasContent }]);
        } catch { /* 重新導向時舊文件可能已經釋放 */ }
        if (!live() || generation !== version) return;
        if (!populated) {
          if (Date.now() >= deadline) return fail('EMPTY_PAGE');
          probe = setTimeout(inspect, 250);
          return;
        }
        clearTimers();
        shown = true;
        update('ready', page.getURL());
        view.setVisible(true);
        if (win.isFocused()) page.focus();
      }
      inspect();
    });
    watch();
    // did-fail-load 涵蓋初始請求和後續導向。loadURL 也可能在尚未發出事件前失敗。
    page.loadURL(target).catch(err => {
      if (live() && err.errno !== -3 && err.code !== 'ERR_ABORTED' && !shown && !page.isLoadingMainFrame()) {
        fail(/^ERR_[A-Z0-9_]+$/.test(err.code) ? err.code : 'ERR_FAILED');
      }
    });
  }

  function start(target, reset = true, autoRetry = false) {
    const task = load(target, reset, autoRetry);
    const current = attempt;
    task.catch(() => {
      if (current !== attempt || win.isDestroyed()) return;
      discardView();
      update('error', target, 'ERR_FAILED');
    });
  }
  host.ipc.on('login:action', (event, action) => {
    if (event.senderFrame !== host.mainFrame || status === 'reconnecting') return;
    if (action === 'retry') start(url);
    if (action === 'home' && home) start(home);
  });
  win.on('resize', layout);
  win.on('closed', () => { attempt++; discardView(); });
  win.loadFile(path.join(__dirname, 'widget/login.html')).then(() => {
    if (win.isDestroyed()) return;
    if (show) win.show();
    start(url, reconnect, true);
  }).catch(() => {
    if (!win.isDestroyed()) {
      win.destroy();
      require('electron').dialog.showErrorBox('AI監控中心', '無法載入登入視窗，請確認程式檔案完整。');
    }
  });
  return {
    win,
    focus() {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      if (status === 'error') start(url);
      else if (status === 'ready') active?.webContents.focus();
    }
  };
}

module.exports = { createLoginWindow, reconnectSession };
