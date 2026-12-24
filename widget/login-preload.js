// 僅供本機登入工具列使用，網站在另一個沒有 preload 的 WebContentsView 裡。
const { ipcRenderer } = require('electron');
const $ = id => document.getElementById(id);

function explain(reason, hasHome) {
  if (reason === 'EMPTY_PAGE') return hasHome
    ? '網站已連線，但沒有顯示登入內容。請按「開啟首頁」從網站登入。'
    : '網站已連線，但沒有顯示登入內容。請確認用量頁面網址後重試。';
  if (reason === 'RENDERER_EXIT') return '登入頁面意外關閉。請重試以重新開啟。';
  if (/^ERR_(CERT|SSL)/.test(reason)) return '無法驗證網站的安全連線。請確認系統時間、網路或公司的憑證設定。';
  if (/^ERR_(BLOCKED|ACCESS_DENIED)/.test(reason)) return '連線遭到封鎖。請確認網路是否允許開啟這個網站。';
  if (reason === 'ERR_CONNECTION_REFUSED') return '網站拒絕連線。請稍後重試，或檢查代理伺服器設定。';
  if (/PROXY|TUNNEL/.test(reason)) return '無法透過代理伺服器連線。請檢查代理伺服器或 VPN 設定後重試。';
  if (/NAME_NOT_RESOLVED|DNS/.test(reason)) return '無法解析網站名稱。請檢查網路與 DNS 設定後重試。';
  if (reason === 'ERR_TIMED_OUT') return '網站回應時間過長。請確認網路後重試。';
  return '請檢查網路或 VPN 後重試。若瀏覽器能開啟網站，請從系統匣結束 AI監控中心並重新啟動。';
}

window.addEventListener('DOMContentLoaded', () => {
  $('home').onclick = () => ipcRenderer.send('login:action', 'home');
  $('again').onclick = $('retry').onclick = () => ipcRenderer.send('login:action', 'retry');
  ipcRenderer.on('login:status', (_event, { state, domain, reason, hasHome }) => {
    const failed = state === 'error', rebuilding = state === 'reconnecting';
    document.body.dataset.state = state;
    $('domain').textContent = domain || '登入帳號';
    $('home').hidden = !hasHome;
    $('home').disabled = $('retry').disabled = rebuilding;
    document.querySelector('main').hidden = state === 'ready';
    $('mark').textContent = failed ? '!' : '';
    $('message').textContent = failed ? '登入頁面無法顯示' : rebuilding ? '正在重新建立連線' : '正在開啟登入頁面';
    $('description').textContent = failed ? explain(reason, hasHome) : rebuilding ? '保留此帳號的登入資料，重新連線到服務網站。' : '正在連線到服務網站，請稍候。';
    $('code').textContent = reason;
    $('again').hidden = !failed;
  });
});
