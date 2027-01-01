// =============================================================
//  主機檢查：PING 與 TCP 連接埠（等同 Telnet 測試），不需要系統管理員權限
//  監控項目以網址表示：ping://主機、tcp://主機:連接埠，
//  所以加密、匯出、去重與拓撲都和 API 監控共用同一套
// =============================================================
const net = require('net');
const dns = require('dns');
const path = require('path');
const { spawn } = require('child_process');
const { domainToASCII } = require('url');
const { performance } = require('perf_hooks');

const REASONS = {
  ENOTFOUND: '找不到主機名稱（DNS）', EAI_AGAIN: 'DNS 沒有回應', ECONNREFUSED: '連線被拒絕，服務可能沒啟動',
  ECONNRESET: '連線被對方中斷', ETIMEDOUT: '連線逾時', EHOSTUNREACH: '主機無法到達', ENETUNREACH: '網路無法到達'
};
const reasonOf = e => {
  const code = e?.code || e?.errors?.[0]?.code || '';
  return REASONS[code] ? `${REASONS[code]}（${code}）` : code || String(e?.message || e).slice(0, 80);
};

// 把「主機」「主機:埠」「主機 埠」「ping://」「tcp://」「telnet://」或整段網址，整理成固定格式
function normalizeTarget(method, input) {
  const raw = String(input || '').trim();
  const scheme = /^([a-z][a-z\d+.-]*):\/\//i.exec(raw)?.[1].toLowerCase() || '';
  let rest = raw.replace(/^[a-z][a-z\d+.-]*:\/\//i, '').split(/[/?#]/)[0].split('@').pop().trim();
  let host = rest, port = '';
  const v6 = /^\[([^\]]+)\](?::(\d+))?$/.exec(rest);
  if (v6) { host = v6[1]; port = v6[2] || ''; }
  else if (!net.isIPv6(rest)) {
    const hit = /^([^:\s]+)(?:\s*:\s*|\s+)(\S+)$/.exec(rest);
    if (hit) { host = hit[1]; port = hit[2]; }
  }
  if (!host) throw new Error('請填寫主機名稱或 IP');
  if (!net.isIP(host)) {
    host = domainToASCII(host).replace(/\.$/, '');
    // 開頭不能是「-」，避免被系統指令當成參數
    if (host.length > 253 || !host.split('.').every(p => /^[a-z\d_]([a-z\d_-]{0,61}[a-z\d_])?$/i.test(p))) throw new Error('主機格式不正確，請填主機名稱或 IP');
  }
  const shown = net.isIPv6(host) ? `[${host}]` : host;
  if (method === 'PING') return 'ping://' + shown;
  if (!port) port = { https: '443', http: '80' }[scheme] || '';
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('請填寫 1–65535 的連接埠');
  return `tcp://${shown}:${Number(port)}`;
}
function targetOf(url) {
  const u = new URL(url);
  return { host: u.hostname.replace(/^\[|\]$/g, ''), port: Number(u.port) || 0 };
}

// DNS 伺服器偶爾會漏答，重試兩次再算失敗，避免一次漏答變成假警報。仍受整體逾時限制
const DNS_WAITS = [300, 1200];
function lookup(host, options, done) {
  let i = 0;
  const go = () => module.exports.resolve(host, options, (err, ...rest) => {
    if (err && ['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL'].includes(err.code) && i < DNS_WAITS.length) setTimeout(go, DNS_WAITS[i++]);
    else done(err, ...rest);
  });
  go();
}

async function ping(host, timeoutMs, signal) {
  const ip = net.isIP(host) ? host : await new Promise((ok, no) => {
    signal.addEventListener('abort', () => no(signal.reason), { once: true });
    lookup(host, {}, (e, address) => e ? no(e) : ok(address));
  });
  signal.throwIfAborted();
  const win = process.platform === 'win32';
  const exe = win ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ping.exe') : 'ping';
  const args = win ? ['-n', '1', '-w', String(timeoutMs), ip] : ['-c', '1', '-W', String(Math.ceil(timeoutMs / 1000)), ip];
  const text = await new Promise((resolve, reject) => {
    const p = spawn(exe, args, { windowsHide: true, signal, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.setEncoding('latin1').on('data', d => { out += d; });
    p.on('error', reject);
    p.on('close', () => resolve(out));
  });
  // 「無法到達目的地」時 ping 的結束代碼也是 0，所以看有沒有真正的回應時間
  const hit = /[=<]\s*([\d.]+)\s*ms/i.exec(text);
  return hit ? { ok: true, ms: Math.max(1, Math.round(Number(hit[1]))), err: '' } : { ok: false, ms: 0, err: 'PING 沒有回應' };
}

function tcp(host, port, expectText, signal) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const sock = net.connect({ host, port, lookup });
    let text = '', ms = 0;
    const finish = (ok, err = '') => { signal.removeEventListener('abort', onAbort); sock.destroy(); resolve({ ok, ms, err }); };
    // 已連上但等不到指定文字，和連不上要分開說明
    const onAbort = () => {
      if (ms) return finish(false, '連接埠有開，但回應缺少指定文字');
      ms = Math.round(performance.now() - start);
      finish(false, '連線逾時（ETIMEDOUT）');
    };
    signal.addEventListener('abort', onAbort);
    sock.on('connect', () => { ms = Math.max(1, Math.round(performance.now() - start)); if (!expectText) finish(true); });
    sock.on('data', d => { text = (text + d.toString('utf8')).slice(-65536); if (text.includes(expectText)) finish(true); });
    sock.on('end', () => finish(false, '對方關閉連線，回應缺少指定文字'));
    sock.on('error', e => { signal.removeEventListener('abort', onAbort); reject(e); });
  });
}

// m：{ method: 'PING' | 'TCP', url, timeoutSec, expectText, slowMs }
async function probe(m) {
  const t = Date.now(), start = performance.now(), ctrl = new AbortController(), timeoutMs = (Number(m.timeoutSec) || 10) * 1000;
  // ping 自己會計時，多留一秒讓它正常結束
  const timer = setTimeout(() => ctrl.abort(), timeoutMs + (m.method === 'PING' ? 1000 : 0));
  let r;
  try {
    const { host, port } = targetOf(m.url);
    r = m.method === 'PING' ? await ping(host, timeoutMs, ctrl.signal) : await tcp(host, port, m.expectText || '', ctrl.signal);
  } catch (e) {
    r = { ok: false, ms: Math.round(performance.now() - start), err: ctrl.signal.aborted ? '逾時' : reasonOf(e) };
  } finally { clearTimeout(timer); }
  if (r.ok && Number(m.slowMs) > 0 && r.ms > Number(m.slowMs)) { r.ok = false; r.err = `回應太慢（${r.ms} ms）`; }
  return { t, ok: r.ok, ms: r.ms, status: 0, err: r.err };
}

module.exports = { probe, normalizeTarget, isHost: method => method === 'PING' || method === 'TCP', resolve: dns.lookup };
