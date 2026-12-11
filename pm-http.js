// Local browser transport. No upstream API, subprocess or remote delivery.
const crypto = require('crypto');
module.exports = function pmHttp({ getPM, port = 3939 }) {
  const token = crypto.randomBytes(32).toString('hex');
  const send = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
  const body = req => new Promise((resolve, reject) => {
    const chunks = []; let length = 0, done = false;
    const finish = (err, value) => { if (done) return; done = true; clearTimeout(timer); err ? reject(err) : resolve(value); };
    const timer = setTimeout(() => finish(Object.assign(new Error('請求逾時'), { status: 408 })), 5000);
    req.on('data', chunk => { if (done) return; length += Buffer.byteLength(chunk); if (length > 32768) finish(Object.assign(new Error('內容超過 32 KB'), { status: 413 })); else chunks.push(Buffer.from(chunk)); });
    req.on('end', () => { try { const value = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); finish(null, value); } catch { finish(new Error('內容必須是 JSON 物件')); } });
    req.on('error', err => finish(err)); req.on('aborted', () => finish(new Error('請求已中斷')));
  });
  return async function route(req, res, url) {
    if (!url.pathname.startsWith('/api/pm/')) return false;
    try {
      if (req.headers['x-widget-action'] !== 'pm' || (req.headers.origin && req.headers.origin !== `http://127.0.0.1:${port}`) || (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) { send(res, 403, { error: '只接受本機介面請求' }); return true; }
      if (url.pathname === '/api/pm/session' && req.method === 'GET') { send(res, 200, { token }); return true; }
      const supplied = String(req.headers['x-pm-token'] || '');
      if (supplied.length !== token.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) { send(res, 403, { error: 'PM 連線已失效，請重新開啟對話框' }); return true; }
      const pm = getPM(); if (!pm) { send(res, 503, { error: '總 PM 尚未就緒' }); return true; }
      if (url.pathname === '/api/pm/state' && req.method === 'GET') send(res, 200, pm.snapshot());
      else if (url.pathname === '/api/pm/backup' && req.method === 'GET') send(res, 200, { data: pm.snapshot() });
      else if (url.pathname === '/api/pm/handoff' && req.method === 'GET') send(res, 200, { text: pm.handoffText(url.searchParams.get('id')) });
      else if (url.pathname === '/api/pm/export' && req.method === 'GET') send(res, 200, { text: pm.ics() });
      else if (url.pathname === '/api/pm/action' && req.method === 'POST') {
        if (req.headers.origin !== `http://127.0.0.1:${port}` || !String(req.headers['content-type']).startsWith('application/json')) { send(res, 403, { error: '不接受此來源或格式' }); return true; }
        const input = await body(req);
        // 事故單只由主程式的監控觸發；同步資料夾只能在桌面程式用資料夾對話框選，網頁不能指定路徑
        if (input.action === 'incident' || (input.action === 'smart-settings' && input.input && Object.prototype.hasOwnProperty.call(input.input, 'syncFolder'))) { send(res, 403, { error: '這個操作只能在桌面程式進行' }); return true; }
        send(res, 200, await pm.action(input.action, input.input));
      } else send(res, 405, { error: '不支援的 PM 操作' });
    } catch (e) { send(res, e.status || 400, { error: String(e.message || e) }); }
    return true;
  };
};
