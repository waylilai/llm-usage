// Optional browser smoke fixture. Serves only local assets and a throwaway PM store.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, 'web'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-browser-'));
const pm = require('./pm')({ dir: () => temp }); pm.load(); let transport;
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (await transport(req, res, url)) return;
  if (url.pathname === '/smoke.js') { res.setHeader('Content-Type','text/javascript'); return res.end(fs.readFileSync(path.join(__dirname,'test-pm-browser.js'))); }
  const file = path.normalize(path.join(root, url.pathname === '/' ? 'pm.html' : url.pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, bytes) => { if (err) { res.writeHead(404); return res.end(); } res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'); res.end(file.endsWith('pm.html') ? bytes.toString().replace('</body>', '<script src="/smoke.js"></script></body>') : bytes); });
});
server.listen(0, '127.0.0.1', () => { transport = require('./pm-http')({ getPM: () => pm, port: server.address().port }); console.log('PM_BROWSER_URL=http://127.0.0.1:' + server.address().port + '/'); });
let stopping = false;
function stop() { if (stopping) return; stopping = true; server.closeAllConnections(); server.close(() => { if (path.dirname(path.resolve(temp)) !== path.resolve(os.tmpdir())) throw new Error('非預期的測試目錄'); fs.rmSync(temp, { recursive: true, force: true }); process.exit(0); }); }
process.stdin.on('data', stop); process.on('SIGINT', stop); process.on('SIGTERM', stop); setTimeout(stop, 180000).unref();
