// =============================================================
//  API 監控：定時檢查每個 API，統計「最近 1 小時」的異常次數
//    綠燈：1 小時內沒有異常
//    黃燈：異常次數 ≥ 黃燈門檻（預設 1 次）
//    紅燈：異常次數 > 紅燈門檻（預設超過 5 次）
//  「異常」= 連不上、逾時、狀態碼不在預期範圍、回應缺少指定文字、回應太慢
// =============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tls = require('tls');
const storage = require('./storage');
const hostProbes = require('./host-probes');
const warTools = require('./web/warroom-tools');

const HOUR = 3600e3;
const KEEP_MS = 30 * 24 * HOUR;          // 檢查紀錄保留 30 天
const SAVE_EVERY_MS = 5 * 60e3;    // 紀錄多久寫回硬碟一次（結束程式時一定會補寫）
const RAW_KEEP_MS = 24 * HOUR;     // 逐筆紀錄只留 24 小時，更早的合併成每小時統計

const UNGROUPED = '未分類';
// 檢查方式放在 method：GET／POST／HEAD／PUT 是 API，WEB 是載入整個網頁，PING 與 TCP 是主機檢查
const KIND_NAME = { WEB: '網頁', PING: '主機', TCP: '連接埠' };
const kindOf = m => KIND_NAME[m.method] || 'API';

const PACK_FIELDS = ['intervalSec', 'timeoutSec', 'expectText', 'slowMs', 'yellowFrom', 'redAbove', 'failStreak', 'recoverStreak', 'favorite'];
const MAX_IMPORT_BYTES = 12 * 1024 * 1024;
const DEFAULTS = {
  method: 'GET', intervalSec: 60, timeoutSec: 10, expectStatus: '200-399',
  expectText: '', slowMs: 0, yellowFrom: 1, redAbove: 5, enabled: true
};

// 解析貼上的 cURL 指令、OpenAPI 3／Swagger 2 JSON 或監控陣列 JSON → 監控設定草稿清單
function tokenizeCurl(cmd) {
  const out = [];
  const s = String(cmd || '').replace(/\\\r?\n|\^\r?\n/g, ' ');
  const re = /'([^']*)'|"((?:\\.|[^"\\])*)"|(\S+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1] !== undefined) out.push(m[1]);
    else if (m[2] !== undefined) out.push(m[2].replace(/\\(["\\nrt])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t' }[c] || c)));
    else out.push(m[3]);
  }
  return out;
}

function parseSingleCurl(cmd, defaultSystem = '') {
  const toks = tokenizeCurl(cmd);
  if (!toks.length) return null;
  let url = '', method = '', body = '';
  const headers = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (i === 0 && /^curl(\.exe)?$/i.test(t)) continue;
    if ((t === '-X' || t === '--request') && toks[i + 1]) { method = toks[++i].toUpperCase(); continue; }
    if ((t === '-H' || t === '--header') && toks[i + 1]) { headers.push(toks[++i]); continue; }
    if ((t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary') && toks[i + 1] !== undefined) {
      body = body ? body + '&' + toks[++i] : toks[++i];
      continue;
    }
    if ((t === '-u' || t === '--user') && toks[i + 1]) {
      headers.push('Authorization: Basic ' + Buffer.from(toks[++i]).toString('base64'));
      continue;
    }
    if (t === '-I' || t === '--head') { method = 'HEAD'; continue; }
    if (t === '--url' && toks[i + 1]) { url = toks[++i]; continue; }
    if (!t.startsWith('-') && /^https?:\/\//i.test(t)) url = t;
  }
  if (!url) return null;
  if (!method) method = body ? 'POST' : 'GET';
  let name = '';
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean).slice(-2).join('/');
    name = (seg ? `${u.hostname}/${seg}` : u.hostname).slice(0, 40);
  } catch { name = url.slice(0, 40); }
  return { name, system: defaultSystem || UNGROUPED, url, method, headers: headers.join('\n'), body, enabled: false };
}

// 「ping 主機 名稱」「tcp 主機:埠 名稱」「telnet 主機 埠 名稱」「web 網址 名稱」
function parseHostLine(line, defaultSystem) {
  const hit = /^(ping|tcp|telnet|web)(?:\s+|:\/\/)(.+)$/i.exec(line);
  if (!hit) return null;
  const method = { ping: 'PING', web: 'WEB' }[hit[1].toLowerCase()] || 'TCP';
  let [target, ...words] = hit[2].trim().split(/\s+/);
  if (method === 'TCP' && /^\d+$/.test(words[0] || '') && !/:\d+$/.test(target)) target += ':' + words.shift();
  return { name: words.join(' ').slice(0, 40), system: defaultSystem || UNGROUPED, url: method === 'WEB' ? target : hostProbes.normalizeTarget(method, target), method, headers: '', body: '', enabled: false };
}

function parseMonitorImport(raw, defaultSystem = '') {
  const text = String(raw || '').trim();
  if (!text) return [];
  if (text.startsWith('{') || text.startsWith('[')) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('JSON 格式無法解析'); }
    if (Array.isArray(data)) {
      const invalid = data.findIndex(x => !x || typeof x.url !== 'string' || !x.url.trim());
      if (invalid >= 0) throw new Error('第 ' + (invalid + 1) + ' 項缺少有效網址');
      return data.map(x => ({
        redacted: x.redacted === true,
        name: String(x.name || '').slice(0, 40),
        system: String(x.system || defaultSystem || UNGROUPED).slice(0, 30),
        url: String(x.url),
        method: String(x.method || 'GET').toUpperCase(),
        headers: typeof x.headers === 'string' ? x.headers : '',
        body: typeof x.body === 'string' ? x.body : (x.body ? JSON.stringify(x.body) : ''),
        expectStatus: x.expectStatus || DEFAULTS.expectStatus,
        // 本程式匯出的檢查設定原樣帶回
        ...Object.fromEntries(PACK_FIELDS.filter(k => x[k] !== undefined && x[k] !== null && typeof x[k] !== 'object').map(k => [k, x[k]])),
        enabled: !!x.enabled
      }));
    }
    if (data && typeof data === 'object' && Array.isArray(data.monitors)) return parseMonitorImport(JSON.stringify(data.monitors), defaultSystem);
    // OpenAPI 3.x / Swagger 2.0
    if (data && typeof data.paths === 'object') {
      let base = '';
      if (Array.isArray(data.servers) && data.servers[0]?.url) base = String(data.servers[0].url).replace(/\/+$/, '');
      else if (data.host) base = `${(Array.isArray(data.schemes) && data.schemes[0]) || 'https'}://${data.host}${String(data.basePath || '').replace(/\/+$/, '')}`;
      if (!/^https?:\/\//i.test(base)) throw new Error('OpenAPI 缺少完整伺服器網址（servers[0].url 或 host）');
      const sys = String(defaultSystem || data.info?.title || UNGROUPED).slice(0, 30);
      const out = [];
      for (const [p, ops] of Object.entries(data.paths)) {
        if (!ops || typeof ops !== 'object') continue;
        for (const m of ['get', 'head', 'post', 'put']) {
          const op = ops[m];
          if (!op || typeof op !== 'object') continue;
          const fullUrl = base + (p.startsWith('/') ? p : '/' + p);
          const tag = Array.isArray(op.tags) && op.tags[0] ? String(op.tags[0]).slice(0, 30) : sys;
          const title = String(op.summary || op.operationId || `${m.toUpperCase()} ${p}`).slice(0, 40);
          out.push({ name: title, system: defaultSystem ? sys : tag, url: fullUrl, method: m.toUpperCase(), headers: '', body: '', enabled: false });
        }
      }
      return out;
    }
    throw new Error('不認得的 JSON 格式（支援 OpenAPI 3／Swagger 2 或監控清單陣列）');
  }
  // 支援一次貼上多段 curl 指令或純網址清單
  const chunks = text.split(/(?:^|\r?\n)\s*(?=curl(?:\.exe)?\s)/i).map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const ch of chunks) {
    if (/^curl(\.exe)?\s/i.test(ch)) {
      const item = parseSingleCurl(ch, defaultSystem);
      if (item) out.push(item);
    } else {
      for (const line of ch.split(/\r?\n/)) {
        const u = line.trim();
        if (/^https?:\/\//i.test(u)) out.push(parseSingleCurl('curl ' + u, defaultSystem));
        else out.push(parseHostLine(u, defaultSystem));
      }
    }
  }
  return out.filter(Boolean);
}

module.exports = function createMonitors({ app, net, encrypt, decrypt, notify, onChange, directFetch = typeof fetch === 'function' ? fetch : null }) {
  const dir = () => app.getPath('userData');
  const listFile = () => path.join(dir(), 'monitors.json');
  const histFile = () => path.join(dir(), 'monitor-history.json');

  let list = [];
  let history = {};      // id -> [{ t, ok, ms, status, err }]
  const timers = {};
  const nextCheckAt = {};
  const lastLevel = {};
  const incidents = {};
  const maintenance = {};   // systemName -> untilMs（#48 維護時段靜音）
  const sslCache = new Map(); // host:port -> { checkedAt, info }（#47 SSL 憑證到期掃描）
  const sslInFlight = new Set();
  const inFlight = new Map();
  const scheduledChecks = new WeakSet();
  let dirty = false;

  // #47 非同步背景探測 HTTPS 憑證到期日（快取 6 小時，絕不阻塞正常 API 檢查）
  function probeTlsSoon(urlStr) {
    let u;
    try { u = new URL(urlStr); } catch { return; }
    if (u.protocol !== 'https:' || !u.hostname || /^(127\.|localhost$|::1$)/i.test(u.hostname)) return;
    const port = Number(u.port) || 443;
    const key = `${u.hostname}:${port}`;
    const cached = sslCache.get(key);
    if ((cached && Date.now() - cached.checkedAt < 6 * HOUR) || sslInFlight.has(key)) return;
    sslInFlight.add(key);
    try {
      const sock = tls.connect({ host: u.hostname, port, servername: u.hostname, rejectUnauthorized: false, timeout: 3500 }, () => {
        try {
          const cert = sock.getPeerCertificate();
          const exp = cert && cert.valid_to ? Date.parse(cert.valid_to) : NaN;
          if (Number.isFinite(exp)) {
            const daysLeft = Math.floor((exp - Date.now()) / 86400e3);
            sslCache.set(key, { checkedAt: Date.now(), info: { expiresAt: exp, daysLeft, subject: cert.subject?.CN || u.hostname } });
          } else {
            sslCache.set(key, { checkedAt: Date.now(), info: null });
          }
        } catch { sslCache.set(key, { checkedAt: Date.now(), info: null }); }
        sock.destroy();
      });
      sock.on('error', () => { sslCache.set(key, { checkedAt: Date.now(), info: null }); sock.destroy(); });
      sock.on('timeout', () => { sslCache.set(key, { checkedAt: Date.now(), info: null }); sock.destroy(); });
      sock.on('close', () => sslInFlight.delete(key));
      if (sock.unref) sock.unref();
    } catch { sslInFlight.delete(key); }
  }
  function sslOf(urlStr) {
    try {
      const u = new URL(urlStr);
      if (u.protocol !== 'https:') return null;
      const key = `${u.hostname}:${Number(u.port) || 443}`;
      const c = sslCache.get(key);
      if (!c || !c.info) return null;
      const daysLeft = Math.floor((c.info.expiresAt - Date.now()) / 86400e3);
      return { ...c.info, daysLeft };
    } catch { return null; }
  }
  function mutedUntilOf(sysName) {
    const k = sysName || UNGROUPED;
    const until = Number(maintenance[k]) || 0;
    if (until && until <= Date.now()) { delete maintenance[k]; return 0; }
    return until;
  }

  // ---------- 存取 ----------
  async function load(reloading = false) {
    const entries = storage.read(listFile(), [], Array.isArray);
    const saved = await Promise.all(entries.map(async m => ({
      ...m,
      url: m.urlEnc ? await decrypt(m.urlEnc) : m.url,
      body: m.bodyEnc ? await decrypt(m.bodyEnc) : m.body || ''
    })));
    // 匯入不會結束這次工作階段，保留未寫回的檢查紀錄與暫存監控。
    list = reloading ? saved.concat(list.filter(m => m.sessionOnly)) : saved;
    if (!reloading) history = storage.read(histFile(), {}, x => x && typeof x === 'object' && !Array.isArray(x));
    trim();
  }
  const serialize = entries => Promise.all(entries.filter(m => !m.sessionOnly).map(async m => {
    m.urlEnc ||= await encrypt(m.url);
    if (m.body) m.bodyEnc ||= await encrypt(m.body);
    const { url, body, ...rest } = m;
    return rest;
  }));
  async function saveList(next) {
    storage.write(listFile(), await serialize(next));
    list = next;
  }
  function saveHistory() {
    if (!dirty) return;
    const saved = Object.fromEntries(list.filter(m => !m.sessionOnly && history[m.id]).map(m => [m.id, history[m.id]]));
    storage.write(histFile(), saved, { compact: true });
    dirty = false;
  }
  let lastTrim = 0;
  // 每次檢查都掃全部歷史很浪費：最多每分鐘整理一次（check 內用 trimSoon）
  function trimSoon() { if (Date.now() - lastTrim >= 60e3) trim(); }
  function trim() {
    lastTrim = Date.now();
    const since = Date.now() - KEEP_MS;
    for (const id of Object.keys(history)) {
      if (!list.find(m => m.id === id)) { delete history[id]; continue; }
      history[id] = compact(history[id].filter(r => r.t >= since), Date.now());
    }
  }

  // 超過 RAW_KEEP_MS 的逐筆紀錄，合併成「每小時一筆」的統計：{ t: 該小時起點, agg: 1, n: 次數, g: 成功次數, lat: 成功延遲的分位數樣本 }
  // 近 24 小時維持逐筆（燈號、連續失敗、最近紀錄都靠它）；1／7／30 天的成功率與 P95 由逐筆＋統計一起算
  // 以「整點」為單位一次合併，不會把同一小時反覆重新取樣
  const LAT_KEEP = 20;
  function compact(arr, t) {
    const cut = Math.floor((t - RAW_KEEP_MS) / HOUR) * HOUR;
    let i = 0;
    while (i < arr.length && arr[i].t < cut) i++;
    if (i === 0) return arr;
    let alreadyCompact = true;
    for (let k = 0; k < i; k++) {
      if (!arr[k].agg || (k > 0 && arr[k].t === arr[k - 1].t)) { alreadyCompact = false; break; }
    }
    if (alreadyCompact) return arr;
    const buckets = new Map(), out = [];
    for (let k = 0; k < i; k++) {
      const r = arr[k], hr = Math.floor(r.t / HOUR) * HOUR;
      let b = buckets.get(hr);
      if (!b) { b = { t: hr, agg: 1, n: 0, g: 0, lat: [] }; buckets.set(hr, b); out.push(b); }
      if (r.agg) { b.n += r.n; b.g += r.g; for (const v of r.lat) b.lat.push(v); }
      else { b.n++; if (r.ok) { b.g++; b.lat.push(r.ms); } }
    }
    for (const b of out) {
      if (b.lat.length > LAT_KEEP) {
        const s = b.lat.sort((x, y) => x - y), L = s.length;
        // 每個樣本代表等量的資料（取各等分區間的中點分位數），不會讓極端值的權重被放大
        b.lat = Array.from({ length: LAT_KEEP }, (_, j) => s[Math.min(L - 1, Math.floor((j + .5) * L / LAT_KEEP))]);
      }
    }
    return out.concat(arr.slice(i));
  }
  // 加權百分位數：逐筆成功的延遲權重 1；統計裡每個樣本的權重 = 該小時成功次數 / 樣本數
  function weightedPercentile(items, p = .95) {
    if (!items.length) return null;
    items.sort((a, b) => a.v - b.v);
    const total = items.reduce((s, x) => s + x.w, 0), need = total * p - 1e-9;
    let cum = 0;
    for (const x of items) { cum += x.w; if (cum >= need) return x.v; }
    return items[items.length - 1].v;
  }

  // ---------- 判斷 ----------
  // 「200-299」「200,204」「200-299,304」都可以
  function statusOk(spec, status) {
    const parts = String(spec || DEFAULTS.expectStatus).split(',').map(s => s.trim()).filter(Boolean);
    return parts.some(p => {
      const [a, b] = p.split('-').map(Number);
      return b ? status >= a && status <= b : status === a;
    });
  }

  function parseHeaders(text) {
    const h = {};
    String(text || '').split(/\r?\n/).forEach(line => {
      const i = line.indexOf(':');
      if (i > 0) h[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    });
    return h;
  }

  // 網址可能帶金鑰（?key=...），對外只顯示主機和路徑
  function safeUrl(u) {
    try { const x = new URL(u); return x.host + (x.pathname === '/' ? '' : x.pathname); } catch { return '無效網址'; }
  }

  // 錯誤細節（例如 net::ERR_PROXY_CONNECTION_FAILED、ENOTFOUND、CERT_HAS_EXPIRED），讓使用者看得出真正原因
  function errDetail(e) {
    const parts = [e && e.message, e && e.cause && (e.cause.code || e.cause.message)].filter(Boolean).map(String);
    const code = parts.join(' ').match(/net::ERR_[A-Z_]+|\b(E[A-Z]{3,}|[A-Z_]*CERT[A-Z_]*|UNABLE_TO_[A-Z_]+|DEPTH_ZERO_SELF_SIGNED_CERT)\b/);
    return code ? code[0] : (parts[0] || '').slice(0, 80);
  }

  async function runCheck(m, headersText) {
    if (hostProbes.isHost(m.method)) return hostProbes.probe(m);
    const started = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), (Number(m.timeoutSec) || DEFAULTS.timeoutSec) * 1000);
    const web = m.method === 'WEB', method = web ? 'GET' : (m.method || 'GET').toUpperCase();
    const init = () => ({
      method,
      headers: parseHeaders(headersText),
      body: ['GET', 'HEAD'].includes(method) || !m.body ? undefined : m.body,
      signal: ctrl.signal,
      cache: 'no-store',
      redirect: 'follow'
    });
    try {
      let r;
      try {
        r = await net.fetch(m.url, init());
      } catch (e) {
        // Chromium 網路層（net.fetch）長時間執行後可能因網路／Proxy 切換卡在錯誤狀態，
        // 而直接呼叫同一個網址是通的。逾時以外的連線錯誤改用 Node 直接連線再試一次。
        if (ctrl.signal.aborted || !directFetch || !['GET', 'HEAD'].includes(method)) throw e;
        try { r = await directFetch(m.url, init()); }
        catch (e2) { if (!ctrl.signal.aborted) e2.firstErr = e; throw e2; }
      }
      let ok = statusOk(m.expectStatus, r.status);
      let err = ok ? '' : `狀態碼 ${r.status}`;
      // 不需要比對內容、也沒設「太慢」門檻時，拿到標頭就取消下載 body，不用每分鐘把整頁載完
      // （此時量到的是「收到回應標頭」的時間；有設 expectText 或 slowMs 的監控仍維持完整下載）
      let text = '';
      if (m.expectText || web) text = await r.text();   // 網頁要整頁載完才算數
      else if (Number(m.slowMs) > 0) await r.arrayBuffer();
      const ms = Date.now() - started;
      // 不要用 r.body.cancel()：Electron 的 net.fetch 每次會漏一塊約 2 MB 的共享記憶體，跑久了耗盡系統記憶體而當掉。abort 會正常釋放
      if (!text && !(Number(m.slowMs) > 0)) ctrl.abort();
      if (ok && m.expectText && !text.includes(m.expectText)) { ok = false; err = '回應缺少指定文字'; }
      if (ok && Number(m.slowMs) > 0 && ms > Number(m.slowMs)) { ok = false; err = `回應太慢（${ms} ms）`; }
      return { t: started, ok, ms, status: r.status, err };
    } catch (e) {
      const aborted = ctrl.signal.aborted || (e && (e.name === 'AbortError' || /abort/i.test(e.message)));
      const detail = aborted ? '' : [...new Set([e && e.firstErr && errDetail(e.firstErr), errDetail(e)].filter(Boolean))].join(' / ');
      return {
        t: started, ok: false, ms: Date.now() - started, status: 0,
        err: (!['GET', 'HEAD'].includes(method) ? '執行結果未知，未重送。' : '') + (aborted ? '逾時' : '無法連線' + (detail ? `（${detail}）` : '（請檢查網路、DNS 或憑證）'))
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function summary(m) {
    const all = history[m.id] || [];
    let firstRaw = 0;                                   // 統計（agg）都排在最前面；其餘判斷只看逐筆紀錄
    while (firstRaw < all.length && all[firstRaw].agg) firstRaw++;
    const h = firstRaw ? all.slice(firstRaw) : all;
    const since = Date.now() - HOUR;
    const hour = h.filter(r => r.t >= since);
    const fails = hour.filter(r => !r.ok).length;
    const okOnes = hour.filter(r => r.ok);
    let level = 'unknown';
    if (!m.enabled) level = 'paused';
    else if (hour.length) {
      level = fails > Number(m.redAbove ?? DEFAULTS.redAbove) ? 'red'
        : fails >= Number(m.yellowFrom ?? DEFAULTS.yellowFrom) ? 'yellow'
        : 'green';
    }
    const last = h[h.length - 1] || null;
    const stale = !last || Date.now() - last.t > Math.max(120000, (m.intervalSec + m.timeoutSec) * 2000);
    let streak = 0;
    for (let i = h.length - 1; i >= 0 && last && h[i].ok === last.ok; i--) streak++;
    const current = !m.enabled ? 'paused' : stale ? 'unknown' : last.ok ? 'green' : streak >= (m.failStreak || 2) ? 'red' : 'yellow';
    const sorted = okOnes.map(r => r.ms).sort((a,b) => a-b);
    const periods = [1,7,30].map(days => {
      const from = Date.now() - days * 86400e3;
      const rows = h.filter(r => r.t >= from), good = rows.filter(r => r.ok);
      let samples = rows.length, goodCount = good.length;
      const items = good.map(r => ({ v: r.ms, w: 1 }));
      for (let i = 0; i < firstRaw; i++) {              // 逐筆紀錄之前的每小時統計
        const a = all[i];
        if (a.t + HOUR <= from) continue;               // 整個小時都在期間之外
        samples += a.n; goodCount += a.g;
        for (const v of a.lat) items.push({ v, w: a.g / a.lat.length });
      }
      return { days, samples, successRate: samples ? Math.round(goodCount / samples * 1000) / 10 : null, p95: weightedPercentile(items) };
    });
    const sysName = m.system || UNGROUPED;
    const recentRows = h.slice(-30).map(r => ({
      ok: r.ok, ms: r.ms, t: r.t, err: r.err, status: r.status,
      errType: r.ok ? null : warTools.classifyError(r.err, r.status)
    }));
    const lastOut = last ? { ...last, errType: last.ok ? null : warTools.classifyError(last.err, last.status) } : null;
    const p7 = periods[1];
    const baselineMs = p7 && p7.samples >= 20 && p7.p95 ? Math.round(p7.p95 * 0.65) : null;
    const baseObj = {
      id: m.id, name: m.name, system: sysName, host: safeUrl(m.url), method: m.method || 'GET',
      enabled: !!m.enabled, level, current, stale, streak, recoverStreak: m.recoverStreak || 2, periods, favorite: !!m.favorite,
      p95Ms: sorted.length ? sorted[Math.ceil(sorted.length * .95) - 1] : null,
      p50Ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * .5)] : null,
      slowMs: Number(m.slowMs) || 0,
      baselineMs,
      ssl: sslOf(m.url),
      mutedUntil: mutedUntilOf(sysName),
      timeline: h.slice(-200).filter(r => !r.ok).map(r => ({ t: r.t, err: r.err, errType: warTools.classifyError(r.err, r.status) })),
      fails, checks: hour.length,
      yellowFrom: Number(m.yellowFrom ?? DEFAULTS.yellowFrom),
      redAbove: Number(m.redAbove ?? DEFAULTS.redAbove),
      intervalSec: Number(m.intervalSec) || DEFAULTS.intervalSec,
      timeoutSec: Number(m.timeoutSec) || DEFAULTS.timeoutSec,
      nextCheckAt: m.enabled ? (nextCheckAt[m.id] || (last ? last.t + (Number(m.intervalSec) || DEFAULTS.intervalSec) * 1000 : null)) : null,
      uptime: hour.length ? Math.round(okOnes.length / hour.length * 1000) / 10 : null,
      avgMs: okOnes.length ? Math.round(okOnes.reduce((s, r) => s + r.ms, 0) / okOnes.length) : null,
      last: lastOut,
      recent: recentRows
    };
    baseObj.anomaly = warTools.detectLatencyAnomaly(baseObj);
    return baseObj;
  }

  // 每個監控的摘要快取：檢查完一支 API 時只重算那一支，其他沿用快取（最多 60 秒，讓「一小時內」「資料過期」照時間更新）。
  // 原本每檢查一支就把全部監控重算一遍，監控越多越重（N 支 × 每分鐘 N 次）。
  // 設定變動（新增、修改、啟停、刪除、匯入）都走 summaries()，會全部重算並更新快取
  const sumCache = new WeakMap(), SUM_TTL = 60e3;
  const remember = (m, s) => { sumCache.set(m, { at: Date.now(), s }); return s; };
  const cachedSummary = m => { const c = sumCache.get(m); return c && Date.now() - c.at < SUM_TTL ? c.s : remember(m, summary(m)); };
  const summaries = () => list.map(m => remember(m, summary(m)));

  function check(m) {
    // 同一版設定共用請求。編輯會建立新物件，避免新網址誤用舊回應。
    if (inFlight.has(m)) return inFlight.get(m);
    const task = (async () => {
      const rec = await runCheck(m, await decrypt(m.headersEnc));
      if (!list.includes(m)) return rec;
      probeTlsSoon(m.url);
      (history[m.id] = history[m.id] || []).push(rec);
      dirty = true; trimSoon();
      // 只有排程器在等這次請求時，下一次檢查才從完成時間起算。
      if (scheduledChecks.has(m)) nextCheckAt[m.id] = Date.now() + Math.max(10, Number(m.intervalSec) || DEFAULTS.intervalSec) * 1000;
      const s = remember(m, summary(m));
      const isMuted = mutedUntilOf(m.system || UNGROUPED) > Date.now();
      if (!isMuted && s.current === 'red' && !incidents[m.id]) {
        incidents[m.id] = true;
        notify(`🔴 ${kindOf(m)} 異常`, `${m.system || UNGROUPED} / ${m.name}：連續異常 ${s.streak} 次（${rec.err}）`, m.system || UNGROUPED);
      }
      if (incidents[m.id] && rec.ok && s.streak >= (m.recoverStreak || 2)) {
        incidents[m.id] = false;
        if (!isMuted) notify(`🟢 ${kindOf(m)} 恢復正常`, `${m.system || UNGROUPED} / ${m.name}：連續成功 ${s.streak} 次`, m.system || UNGROUPED);
      }
      lastLevel[m.id] = s.level;
      onChange(list.map(x => x === m ? s : cachedSummary(x))); return rec;
    })().finally(() => inFlight.delete(m));
    inFlight.set(m, task); return task;
  }

  // ---------- 排程 ----------
  const timerGen = {};
  function schedule(m, delay = 0) {
    clearTimeout(timers[m.id]);
    const gen = (timerGen[m.id] = (timerGen[m.id] || 0) + 1);
    if (!m.enabled) { delete nextCheckAt[m.id]; return; }
    nextCheckAt[m.id] = Date.now() + Math.max(0, delay);
    timers[m.id] = setTimeout(async function tick() {
      if (timerGen[m.id] !== gen) return;
      const cur = list.find(x => x.id === m.id);
      if (!cur || !cur.enabled) { delete nextCheckAt[m.id]; return; }
      scheduledChecks.add(cur);
      try { await check(cur); } catch (e) { console.error(e); }
      finally { scheduledChecks.delete(cur); }
      if (timerGen[m.id] === gen && list.find(x => x.id === m.id) === cur && cur.enabled) {
        const ivMs = Math.max(10, Number(cur.intervalSec) || DEFAULTS.intervalSec) * 1000;
        nextCheckAt[cur.id] = Date.now() + ivMs;
        timers[m.id] = setTimeout(tick, ivMs);
      }
    }, delay);
  }

  async function start() {
    await load();
    list.forEach((m, i) => schedule(m, 800 + i * 400)); // 錯開，避免一次全部打出去
    const saveIv = setInterval(() => { try { saveHistory(); } catch (e) { console.error(e.message); } }, SAVE_EVERY_MS);
    if (saveIv.unref) saveIv.unref();
    app.on('before-quit', saveHistory);
  }

  // ---------- 給設定視窗 ----------
  const publicMonitor = m => ({
    id: m.id, name: m.name, system: m.system || UNGROUPED, url: m.url, method: m.method || 'GET', body: m.body || '',
    intervalSec: m.intervalSec, timeoutSec: m.timeoutSec, expectStatus: m.expectStatus,
    expectText: m.expectText || '', slowMs: m.slowMs || 0,
    yellowFrom: m.yellowFrom, redAbove: m.redAbove, enabled: !!m.enabled,
    sessionOnly: !!m.sessionOnly, favorite: !!m.favorite, failStreak: m.failStreak || 2, recoverStreak: m.recoverStreak || 2, headersSet: !!m.headersEnc
  });

  function clean(input, old = {}) {
    const n = (v, d, min = 0) => { if (v == null || v === '') return d; const x = Number(v); return Number.isFinite(x) && x >= min ? x : d; };
    let url = String(input.url || '').trim();
    const method = String(input.method || { ping: 'PING', tcp: 'TCP', telnet: 'TCP' }[/^([a-z]+):\/\//i.exec(url)?.[1].toLowerCase()] || DEFAULTS.method).trim().toUpperCase();
    if (!['GET', 'POST', 'HEAD', 'PUT', 'WEB', 'PING', 'TCP'].includes(method)) throw new Error('不支援的檢查方式，僅接受 GET、POST、HEAD、PUT、WEB、PING 或 TCP');
    const host = hostProbes.isHost(method);
    if (host) url = hostProbes.normalizeTarget(method, url);
    else if (/^[a-z][a-z\d+.-]*:/i.test(url) && !/^https?:\/\//i.test(url)) throw new Error('只接受 HTTP / HTTPS 網址');
    if (!host && url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!host) try { if (!['http:', 'https:'].includes(new URL(url).protocol)) throw new Error(); } catch { throw new Error('網址格式不正確，只接受 HTTP / HTTPS'); }
    const spec = String(input.expectStatus || DEFAULTS.expectStatus).trim();
    for (const part of spec.split(',')) {
      const range = /^([1-5]\d{2})(?:-([1-5]\d{2}))?$/.exec(part.trim());
      if (!range || (range[2] && Number(range[1]) > Number(range[2]))) throw new Error('狀態碼格式不正確，請使用 100–599 並依小到大設定範圍');
    }
    const m = {
      ...old,
      name: String(input.name || '').trim().slice(0, 40) || safeUrl(url),
      system: String(input.system || '').trim().slice(0, 30) || UNGROUPED,
      url,
      method,
      body: ['WEB', 'PING', 'TCP'].includes(method) ? '' : String(input.body || ''),
      intervalSec: n(input.intervalSec, DEFAULTS.intervalSec, 10),
      timeoutSec: n(input.timeoutSec, DEFAULTS.timeoutSec, 1),
      expectStatus: spec,
      expectText: method === 'PING' ? '' : String(input.expectText || ''),
      slowMs: n(input.slowMs, 0),
      yellowFrom: n(input.yellowFrom, DEFAULTS.yellowFrom, 1),
      redAbove: n(input.redAbove, DEFAULTS.redAbove, 0),
      sessionOnly: input.sessionOnly === undefined ? !!old.sessionOnly : !!input.sessionOnly,
      favorite: input.favorite === undefined ? !!old.favorite : !!input.favorite,
      failStreak: Math.max(1, Math.min(20, Math.round(Number(input.failStreak) || 2))), recoverStreak: Math.max(1, Math.min(20, Math.round(Number(input.recoverStreak) || 2))),
      enabled: input.enabled === undefined ? old.enabled !== false : !!input.enabled
    };
    if (m.redAbove > 0 && m.yellowFrom > m.redAbove) throw new Error('黃燈門檻不可大於紅燈門檻');
    // 沿用未更動欄位的密文，避免每次儲存都要解密整份清單。
    if (m.url !== old.url) delete m.urlEnc;
    if (m.body !== old.body) delete m.bodyEnc;
    if (host) delete m.headersEnc;             // 主機檢查用不到標頭，不留下舊的 Token
    return m;
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('monitors:get', () => ({ monitors: list.map(publicMonitor), summaries: summaries() }));

    ipcMain.handle('monitors:save', storage.configChange(async (_, input) => {
      const old = list.find(m => m.id === input.id);
      const m = clean(input, old || { id: crypto.randomUUID().slice(0, 8) });
      // 標頭可能含 Token：null = 不變、'' = 清除
      if (input.headers === '') delete m.headersEnc;
      else if (typeof input.headers === 'string' && !hostProbes.isHost(m.method)) m.headersEnc = await encrypt(input.headers, m.sessionOnly);
      else if (old?.sessionOnly && !m.sessionOnly && m.headersEnc) {
        const headers = await decrypt(m.headersEnc);
        if (!headers) throw new Error('無法讀取暫存標頭，請重新填寫或清除標頭');
        m.headersEnc = await encrypt(headers);
      }
      await saveList(old ? list.map(x => x === old ? m : x) : [...list, m]);
      if (old && old.sessionOnly !== m.sessionOnly) dirty = true;
      if (old && (old.url !== m.url || old.method !== m.method)) {
        delete history[m.id];
        delete incidents[m.id];
        dirty = true;
      }
      schedule(m, 300);
      onChange(summaries());
      return publicMonitor(m);
    }));

    ipcMain.handle('monitors:remove', storage.configChange(async (_, id) => {
      await saveList(list.filter(m => m.id !== id));
      clearTimeout(timers[id]); delete timers[id]; delete nextCheckAt[id]; timerGen[id] = (timerGen[id] || 0) + 1; delete history[id]; delete lastLevel[id]; delete incidents[id];
      dirty = true; onChange(summaries());
      return true;
    }));

    ipcMain.handle('monitors:toggle', storage.configChange(async (_, id) => {
      const old = list.find(x => x.id === id);
      if (!old) return false;
      const m = { ...old, enabled: !old.enabled };
      await saveList(list.map(x => x === old ? m : x));
      schedule(m, 300); onChange(summaries());
      return m.enabled;
    }));

    ipcMain.handle('monitors:move', storage.configChange(async (_, id, dir) => {
      const i = list.findIndex(x => x.id === id), j = i + (dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= list.length) return false;
      const next = list.slice();
      [next[i], next[j]] = [next[j], next[i]];
      await saveList(next);
      onChange(summaries());
      return true;
    }));

    // 立即檢查一個已存在的項目（會計入統計）
    ipcMain.handle('monitors:checkNow', async (_, id) => {
      const m = list.find(x => x.id === id);
      return m ? check(m) : null;
    });

    // 測試尚未儲存的設定（不計入統計）
    ipcMain.handle('monitors:test', async (_, input) => {
      const old = list.find(m => m.id === input.id);
      const m = clean(input, old || {});
      const headers = typeof input.headers === 'string' ? input.headers : await decrypt(m.headersEnc);
      return runCheck(m, headers);
    });

    // 批次匯入 cURL／OpenAPI／JSON 清單
    ipcMain.handle('monitors:importBatch', storage.configChange(async (_, payload) => {
      if (typeof payload?.text === 'string' && Buffer.byteLength(payload.text) > MAX_IMPORT_BYTES) throw new Error('設定內容超過 12 MiB，請分批匯入');
      const items = typeof payload?.text === 'string'
        ? parseMonitorImport(payload.text, payload.system || '')
        : (Array.isArray(payload) ? payload : []);
      if (!items.length) throw new Error('沒有解析到有效的項目（支援 http(s) 網址、cURL、ping 主機、tcp 主機:連接埠）');
      const result = await addMonitors(items, { desktop: true, enabled: payload?.enabled });
      return { ...result, monitors: list.map(publicMonitor) };
    }));
  }

  const checkOne = id => { const m = list.find(x => x.id === id); return m ? check(m) : null; };
  // #48 整組系統一次重測
  async function checkSystem(sysName) {
    const targets = list.filter(m => (m.system || UNGROUPED) === sysName && m.enabled);
    if (!targets.length) return { checked: 0, results: [] };
    const results = await Promise.all(targets.map(m => check(m).catch(() => null)));
    return { checked: targets.length, results };
  }
  // #48 維護時段靜音（minutes <= 0 代表立即解除）
  function setMaintenance(sysName, minutes) {
    const k = String(sysName || UNGROUPED).trim();
    const mins = Number(minutes) || 0;
    if (mins <= 0) delete maintenance[k];
    else maintenance[k] = Date.now() + Math.min(24 * 60, mins) * 60000;
    onChange(summaries());
    return { system: k, mutedUntil: mutedUntilOf(k) };
  }
  // #50 系統批次調整檢查週期
  const setSystemInterval = storage.configChange(async (sysName, intervalSec) => {
    const k = String(sysName || UNGROUPED).trim();
    const sec = Math.max(10, Math.min(3600, Math.round(Number(intervalSec) || DEFAULTS.intervalSec)));
    let updated = 0;
    const next = list.map(m => {
      if ((m.system || UNGROUPED) !== k) return m;
      updated++;
      return { ...m, intervalSec: sec };
    });
    if (!updated) return { updated: 0, intervalSec: sec };
    await saveList(next);
    next.filter(m => (m.system || UNGROUPED) === k && m.enabled).forEach((m, i) => schedule(m, 300 + i * 200));
    onChange(summaries());
    return { updated, system: k, intervalSec: sec };
  });
  // #42 單支 API 多時間窗歷史查詢（1h / 6h / 24h / 7d）
  function historyOf(id, winKey = '1h') {
    const m = list.find(x => x.id === id);
    if (!m) return null;
    const all = history[m.id] || [];
    const spanHours = ({ '1h': 1, '6h': 6, '24h': 24, '7d': 168 })[winKey] || 1;
    const from = Date.now() - spanHours * HOUR;
    const raw = [], latencies = [];
    let samples = 0, failures = 0, unknownFailures = 0;
    for (const r of all) {
      if (r.agg) {
        if (r.t + HOUR <= from) continue;
        samples += r.n;
        failures += r.n - r.g;
        unknownFailures += r.n - r.g;
        for (const v of r.lat) latencies.push({ v, w: r.g / r.lat.length });
        const avg = Array.isArray(r.lat) && r.lat.length ? Math.round(r.lat.reduce((a, b) => a + b, 0) / r.lat.length) : 0;
        raw.push({ t: r.t, agg: true, ok: r.g >= r.n, ms: avg, err: r.g < r.n ? `失敗 ${r.n - r.g}/${r.n}` : '' });
      } else if (r.t >= from) {
        samples++;
        if (r.ok) latencies.push({ v: r.ms, w: 1 });
        else failures++;
        raw.push({ t: r.t, ok: r.ok, ms: r.ms, status: r.status, err: r.err, errType: r.ok ? null : warTools.classifyError(r.err, r.status) });
      }
    }
    const maxPts = 60;
    let points = raw;
    if (raw.length > maxPts) {
      const step = raw.length / maxPts;
      points = Array.from({ length: maxPts }, (_, i) => {
        const chunk = raw.slice(Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step)));
        const fail = chunk.find(c => !c.ok);
        if (fail) return fail;
        const okMs = chunk.filter(c => c.ok).map(c => Number(c.ms) || 0);
        return { t: chunk[chunk.length - 1].t, ok: true, ms: okMs.length ? Math.round(Math.max(...okMs)) : 0, err: '' };
      });
    }
    // 折線圖只留代表點，統計使用實際樣本數。彙總後無法還原原始錯誤類型。
    const breakdown = warTools.errorBreakdown(raw.filter(r => !r.agg));
    if (unknownFailures) breakdown.push({ code: 'UNKNOWN', label: '已彙總，原因未知', tone: 'yellow', count: unknownFailures });
    const stats = {
      total: samples, fails: failures, uptime: samples ? Math.round((samples - failures) * 1000 / samples) / 10 : null,
      p50: weightedPercentile(latencies, .5), p95: weightedPercentile(latencies), p99: weightedPercentile(latencies, .99),
      breakdown: breakdown.sort((a, b) => b.count - a.count)
    };
    return { id: m.id, name: m.name, system: m.system || UNGROUPED, window: winKey, slowMs: Number(m.slowMs) || 0, ssl: sslOf(m.url), points, stats };
  }
  // 給「建議關聯」用：每支 API 近 30 天哪些小時有檢查、哪些小時有失敗
  function failHours() {
    return list.filter(m => m.enabled).map(m => {
      const seen = new Set(), failed = new Set();
      for (const r of history[m.id] || []) {
        const h = Math.floor(r.t / HOUR);
        seen.add(h);
        if (r.agg ? r.g < r.n : !r.ok) failed.add(h);
      }
      return { system: m.system || UNGROUPED, host: safeUrl(m.url), seen, failed };
    });
  }
  // 匯入本程式匯出的 API 設定：只新增、匯入後自動啟用；接受明文的網址參數、標頭與內容，不接受密文欄位。
  // 完整設定依請求與檢查規則去重。明確標示脫敏的清單只能比較匯出時可見的部分。
  function importKey(m, headers, redacted = false) {
    return JSON.stringify([m.system || UNGROUPED, m.name, m.method || 'GET',
      redacted ? exportUrl(m.url) : m.url, redacted ? '' : m.body || '', redacted ? '' : headers,
      m.expectStatus || DEFAULTS.expectStatus, ...PACK_FIELDS.map(k => m[k] ?? DEFAULTS[k] ?? (k === 'favorite' ? false : 2))]);
  }
  const importPack = storage.configChange((items, combined) => addMonitors(items, { combined }));
  async function addMonitors(items, { desktop = false, enabled, combined } = {}) {
    if (!Array.isArray(items) || !items.length) throw new Error('檔案內沒有 API 設定');
    const seen = new Set(), publicKeys = new Set(), additions = [];
    for (const x of list) {
      const headers = x.headersEnc ? (await decrypt(x.headersEnc)).trim() : '';
      seen.add(importKey(x, headers));
      publicKeys.add(importKey(x, '', true));
    }
    let skipped = 0, invalid = 0, firstError;
    for (const [index, raw] of items.entries()) {
      let m, headers;
      try {
        const src = raw && typeof raw === 'object' ? raw : {};
        if (typeof src.url !== 'string' || (src.method != null && typeof src.method !== 'string')) throw new Error('網址或方法格式不正確');
        const picked = Object.fromEntries(['name', 'system', 'url', 'method', 'expectStatus', ...PACK_FIELDS]
          .filter(k => src[k] == null || typeof src[k] !== 'object').map(k => [k, src[k]]));
        headers = typeof src.headers === 'string' ? src.headers.trim() : '';
        const body = src.body && typeof src.body === 'object' ? JSON.stringify(src.body) : src.body;
        m = clean({ ...picked, body, enabled: desktop ? !!(enabled ?? src.enabled) : true, sessionOnly: desktop && !!src.sessionOnly },
          { id: crypto.randomUUID().slice(0, 8) });
      } catch (e) {
        const reason = '第 ' + (index + 1) + ' 項：' + e.message;
        if (desktop || combined) throw new Error(reason);
        firstError ||= reason;
        invalid++;
        continue;
      }
      const key = importKey(m, headers);
      if (seen.has(key) || (raw.redacted === true && publicKeys.has(importKey(m, '', true)))) { skipped++; continue; }
      seen.add(key);
      publicKeys.add(importKey(m, '', true));
      if (headers && !hostProbes.isHost(m.method)) m.headersEnc = await encrypt(headers, m.sessionOnly);
      additions.push(m);
    }
    if (invalid === items.length) throw new Error(firstError);
    const next = list.concat(additions);
    const result = { added: additions.length, skipped, invalid };
    if (firstError) result.firstError = firstError;
    if (combined) {
      // 先完成所有非同步加密，再同步檢查版本與寫檔。衝突時不新增也不啟動任何監控。
      const encrypted = additions.length ? await serialize(next) : null;
      let savedTogether = false;
      const saved = combined.store.save(combined.input, (file, doc) => {
        if (encrypted) storage.saveMonitorTopology(dir(), encrypted, doc);
        else storage.write(file, doc);
        savedTogether = true;
      });
      if (!saved.ok) throw new Error(saved.error || '拓撲已由其他畫面修改，請重新確認再匯入');
      if (!savedTogether && encrypted) storage.write(listFile(), encrypted); // 拓撲內容沒有變動
      result.topology = saved.doc;
      list = next;
    } else if (additions.length) await saveList(next);
    if (additions.length) {
      additions.forEach((m, i) => schedule(m, 400 + i * 250));
      onChange(summaries());
    }
    return result;
  }
  const exportUrl = u => { try { const p = new URL(u); return /^https?:$/.test(p.protocol) ? p.origin + p.pathname : `${p.protocol}//${p.host}`; } catch { return ''; } };
  const exportSystemPack = sysName => list
    .filter(m => !m.sessionOnly && (!sysName || (m.system || UNGROUPED) === sysName))
    .map(m => ({ ...publicMonitor(m), redacted: true, url: exportUrl(m.url), body: '', headersSet: false, enabled: false, sessionOnly: false }));
  // 使用者主動匯出的完整設定：明文包含網址參數、標頭與請求內容。暫存項目不匯出。
  // 解不開的項目（例如換過電腦）不放進檔案：缺網址匯不回去，缺標頭匯入後只會一直認證失敗。
  const exportFullPack = async sysName => {
    const unreadable = [];
    const rows = await Promise.all(list
      .filter(m => !m.sessionOnly && (!sysName || (m.system || UNGROUPED) === sysName))
      .map(async m => {
        const headers = m.headersEnc ? (await decrypt(m.headersEnc)).trim() : '';
        if ((m.headersEnc && !headers) || (m.bodyEnc && !m.body) || !m.url) { unreadable.push(m.name); return null; }
        return { ...publicMonitor(m), headers, headersSet: !!headers, enabled: false };
      }));
    return { monitors: rows.filter(Boolean), unreadable };
  };
  return { exportConfig: () => exportSystemPack(''),
    exportSystemPack, exportFullPack, checkSystem, setMaintenance, setSystemInterval, historyOf, failHours, importPack,
    prepareImport: entries => serialize([...list, ...entries.map(input => clean({ ...input, enabled: false, sessionOnly: false, headers: '', body: '' }, { id: crypto.randomUUID().slice(0,8) }))]),
    reload: async () => {
      for (const id of Object.keys(timers)) { clearTimeout(timers[id]); delete timers[id]; delete nextCheckAt[id]; }
      for (const id of new Set([...Object.keys(timerGen), ...list.map(m => m.id)])) timerGen[id] = (timerGen[id] || 0) + 1;
      await load(true);
      list.forEach((m, i) => schedule(m, 800 + i * 400));
      onChange(summaries());
    },
    start, summaries, registerIpc, statusOk, parseHeaders, safeUrl, checkOne, _check: check, _list: () => list };
};
module.exports.parseMonitorImport = parseMonitorImport;
