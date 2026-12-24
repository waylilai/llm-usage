// =============================================================
//  各家服務的讀取方式（新增或修改服務都在這個檔案）
//
//  每種類型可以有：
//    label      顯示名稱
//    home       登入時開啟的網址
//    loginHome  用量頁面空白時的備援入口，沿用原帳號的 Session
//    usageUrl   背景讀取時載入的網址（預設 = home）
//    fields     帳號設定欄位（secret: true 的欄位會加密存放）
//    page(acct) 回傳「在網頁裡執行」的函式與參數 → 回傳原始資料
//    node(acct, secrets) 直接在程式裡呼叫 API（用 Token / API 金鑰）
//    parse(raw) 把原始資料轉成 [{ label, used(0~100), resetAt(毫秒) }]
//    reload     每次讀取前都重新載入頁面（網頁擷取類需要）
//
//  ⚠️ Claude、ChatGPT、Grok、Gemini 都沒有公開的訂閱用量 API，
//     這裡用的是網站自己的內部 API 或直接讀網頁文字，網站改版就可能失效。
// =============================================================

const fs = require('fs'), path = require('path'), os = require('os');
const { execFile } = require('child_process');

// ---------- 在網頁裡執行的函式（會被轉成文字注入頁面，所以必須自給自足） ----------

// 主程序與登入頁共用同一套篩選，只有可解析的額度才算成功。
async function claudeUsage(request, orgWanted, enterprise) {
  const want = String(orgWanted || '').trim().toLowerCase();
  const response = await request('/api/organizations');
  if (!response.ok) throw new Error(response.status === 401 ? 'NOT_LOGGED_IN' : 'HTTP_' + response.status);
  const orgs = await response.json();
  if (!Array.isArray(orgs) || !orgs.length) throw new Error('NO_ORG');
  const name = x => String(x.name || '').trim().toLowerCase();
  const company = x => /enterprise|team/i.test([x.organization_type,x.plan_type,x.billing_type,x.rate_limit_tier,x.capabilities].join(' '));
  let pool = orgs.filter(x => x && x.uuid);
  if (want) {
    const exact = pool.filter(x => name(x) === want);
    pool = exact.length ? exact : pool.filter(x => name(x).includes(want));
    if (!pool.length) throw new Error('ORG_MISMATCH');
    if (pool.length > 1) throw new Error('ORG_AMBIGUOUS');
  } else {
    const matches = pool.filter(x => company(x) === enterprise);
    if (matches.length) pool = matches;
    if (enterprise && pool.length > 1 && !pool.some(company)) throw new Error('ORG_AMBIGUOUS');
    pool.sort((a,b) => Number(!!b.capabilities?.includes?.('chat')) - Number(!!a.capabilities?.includes?.('chat')));
  }
  let status = 0, empty = null;
  for (const org of pool.slice(0,5)) {
    const r = await request('/api/organizations/' + encodeURIComponent(org.uuid) + '/usage');
    if (!r.ok) { status = r.status; continue; }
    const raw = { usage: await r.json(), org: org.name };
    if (parseClaude(raw).length) return raw;
    empty = raw;
  }
  if (empty) return empty;
  throw new Error(status === 401 ? 'NOT_LOGGED_IN' : status === 403 ? 'ORG_DENIED' : 'HTTP_' + status);
}

function claudePage(a) {
  const keys = Object.entries(KEY).map(([k,v]) => k + ':' + v).join(',');
  return '(async()=>{const KEY={' + keys + '}, CLAUDE_LABELS=' + JSON.stringify(CLAUDE_LABELS) + ';' +
    claudeWindow.toString() + '\n' + parseClaude.toString() + '\n' + claudeUsage.toString() +
    '\nreturn claudeUsage(path=>fetch(path,{credentials:"include"}),' +
    JSON.stringify(a.options?.org || '') + ',' + (a.type === 'claude-enterprise') +
    ')})().catch(e=>({__error:String(e.message||e)}))';
}
// =============================================================
//  api 模式：在主程序直接用該帳號分區的 cookie 呼叫網站 API，
//  不必為每個帳號常駐一個隱藏網頁（一個 renderer 動輒上百 MB）。
//  被 Cloudflare 擋下時丟 CF_BLOCK，由 main.js 自動退回 page 模式。
//  下面三支的判斷邏輯必須和對應的 xxxUsage() 保持一致。
// =============================================================
async function sessionFetch(ses, base, p, init = {}) {
  let r;
  try {
    r = await ses.fetch(base + p, {
      credentials: 'include',
      ...init,
      headers: { Accept: 'application/json', Origin: base, Referer: base + '/', ...(init.headers || {}) }
    });
  } catch { throw new Error('NETWORK'); }
  // Cloudflare 的挑戰頁會回 HTML，或帶 cf-mitigated 標頭
  const json = /json/i.test(r.headers.get('content-type') || '');
  if (!r.ok && (r.headers.get('cf-mitigated') || !json)) throw new Error('CF_BLOCK');
  return r;
}

function claudeApi(ses, a) {
  return claudeUsage(path => sessionFetch(ses, 'https://claude.ai', path), a.options?.org, a.type === 'claude-enterprise');
}

async function codexApi(ses) {
  const B = 'https://chatgpt.com';
  const sr = await sessionFetch(ses, B, '/api/auth/session');
  let s = null;
  try { s = await sr.json(); } catch { throw new Error('CF_BLOCK'); }
  if (!s || !s.accessToken) throw new Error('NOT_LOGGED_IN');
  const h = { Authorization: 'Bearer ' + s.accessToken };
  if (s.account && s.account.id) h['ChatGPT-Account-Id'] = s.account.id;
  const r = await sessionFetch(ses, B, '/backend-api/wham/usage', { headers: h });
  if (r.status === 401 || r.status === 403) throw new Error('NOT_LOGGED_IN');
  if (!r.ok) throw new Error('HTTP_' + r.status);
  return r.json();
}

async function grokApi(ses, models) {
  const out = [];
  for (const m of models) {
    const r = await sessionFetch(ses, 'https://grok.com', '/rest/rate-limits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestKind: 'DEFAULT', modelName: m })
    });
    if (r.status === 401 || r.status === 403 || (r.url && /(accounts\.x\.ai|\/sign-?in|\/log-?in)/i.test(r.url))) throw new Error('NOT_LOGGED_IN');
    if (!r.ok) continue;
    out.push({ model: m, ...(await r.json()) });
  }
  if (!out.length) throw new Error('EMPTY');
  return out;
}

async function codexUsage() {
  if (typeof location !== 'undefined' && /(auth\.openai\.com|\/auth\/login|\/login\b)/i.test(location.href)) throw new Error('NOT_LOGGED_IN');
  const sr = await fetch('/api/auth/session', { credentials: 'include' });
  if (sr.status === 401 || sr.status === 403) throw new Error('NOT_LOGGED_IN');
  let s = null;
  try { s = await sr.json(); } catch { throw new Error('NOT_LOGGED_IN'); }
  if (!s || !s.accessToken) throw new Error('NOT_LOGGED_IN');
  const h = { Authorization: 'Bearer ' + s.accessToken };
  if (s.account && s.account.id) h['ChatGPT-Account-Id'] = s.account.id;
  const r = await fetch('/backend-api/wham/usage', { headers: h, credentials: 'include' });
  if (r.status === 401 || r.status === 403) throw new Error('NOT_LOGGED_IN');
  if (!r.ok) throw new Error('HTTP_' + r.status);
  return r.json();
}

async function grokUsage(models) {
  if (typeof location !== 'undefined' && /(accounts\.x\.ai|\/sign-?in|\/log-?in)/i.test(location.href)) throw new Error('NOT_LOGGED_IN');
  const out = [];
  for (const m of models) {
    const r = await fetch('/rest/rate-limits', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestKind: 'DEFAULT', modelName: m })
    });
    if (r.status === 401 || r.status === 403 || (r.url && /(accounts\.x\.ai|\/sign-?in|\/log-?in)/i.test(r.url))) throw new Error('NOT_LOGGED_IN');
    if (!r.ok) continue;
    out.push({ model: m, ...(await r.json()) });
  }
  if (!out.length) throw new Error('EMPTY');
  return out;
}

// 通用網頁擷取：讀頁面文字，找出「xx%」以及附近的「重置 / resets in 3 小時」
// 把頁面文字抓出來。三個重點：
//   1. innerText 需要版面計算，背景視窗（show:false）可能根本沒跑 layout → 退回 textContent
//   2. Gemini 這類用 Web Components 的網站，內容在 shadow DOM 裡，body 讀不到 → 要往下鑽
//   3. 同源 iframe 也要一起看
// 這段會被原封不動塞進 scrapeUsage，所以不能引用外部變數。
const DEEP_TEXT_FN = function deepText() {
  // 直接走訪文字節點：不會把同一段文字從外層和內層各撈一次，
  // 也不會把 <script> 裡的原始碼當成畫面文字。
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1 };
  const out = [];
  const rec = (node, depth) => {
    if (!node || depth > 40 || out.length > 4000) return;
    if (node.nodeType === 3) {                       // 文字節點
      const s = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (s) out.push(s);
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 11 && node.nodeType !== 9) return;
    if (node.tagName && SKIP[node.tagName.toUpperCase()]) return;
    if (node.shadowRoot) rec(node.shadowRoot, depth + 1);
    if (node.tagName === 'IFRAME') {
      try { if (node.contentDocument) rec(node.contentDocument.body, depth + 1); } catch { /* 跨來源 */ }
    }
    const kids = node.childNodes || [];
    for (let i = 0; i < kids.length; i++) rec(kids[i], depth + 1);
  };
  rec(document.body, 0);
  const seen = new Set();
  return out.filter(s => !seen.has(s) && seen.add(s));
};

// Gemini Web（gemini.google.com/u/<gu>/usage）：
//   1. 主程序先用該帳號分區 Cookie 直接抓用量頁 HTML 與 Relay GraphQL executeQuery（快速、省記憶體）
//   2. 若需執行前端 JS 或被擋，退回隱藏網頁 geminiUsage（同時支援 HTML 串流、頁內 GraphQL、DOM 文字與 ARIA 進度條）
const GEMINI_GQL_PATH = '/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery';
const GEMINI_USAGE_SIG = '2/5lDNmBrHIZkSoin7wYb4bP/STTnKMgWgTsrorauoKeg=';
const GEMINI_USAGE_VARS = JSON.stringify({
  g1Request: { entrypoints: ['GEMINI_USAGE_SETTINGS_UPGRADE_BANNER'] },
  workspaceRequest: { recommendationsForSurfaceRequests: [] },
  includeUsageLimits: true
});

function parseTimestampAny(v) {
  if (v == null) return null;
  if (typeof v === 'number') {
    const ms = v > 1e12 ? v : v * 1000;
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    if (/^\d{10,13}$/.test(s)) {
      const n = Number(s);
      return n > 1e12 ? n : n * 1000;
    }
    const ms = Date.parse(s);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof v === 'object') {
    const sec = Number(v.seconds ?? v.sec ?? v.epochSeconds);
    if (Number.isFinite(sec) && sec > 0) return sec * 1000 + Math.round((Number(v.nanos) || 0) / 1e6);
  }
  return null;
}

function unescapeGeminiPayload(raw) {
  let text = String(raw || '');
  if (text.includes('&quot;')) text = text.replace(/&quot;/g, '"');
  // 還原多層跳脫的 JSON 引號（例如 \\\" → \" → "）
  for (let i = 0; i < 3 && text.includes('\\"'); i++) {
    text = text.replace(/\\\\"/g, '\\"').replace(/\\"/g, '"');
  }
  return text;
}

function mergeGeminiPool(map, item) {
  if (!item || !item.type) return;
  const prev = map.get(item.type);
  if (!prev) { map.set(item.type, { ...item }); return; }
  const score = o => (o.usedPct != null || o.remainingPct != null || o.remainingFraction != null || o.usedFraction != null ? 2 : 0)
    + (o.resetAt ? 2 : 0)
    + (o.left != null ? 1 : 0)
    + (o.total != null ? 1 : 0)
    + ((Number(o.usedPct) > 0 || Number(o.usedFraction) > 0 || (o.remainingPct != null && Number(o.remainingPct) < 100) || (o.remainingFraction != null && Number(o.remainingFraction) < 1)) ? 3 : 0);
  const base = score(item) >= score(prev) ? { ...prev, ...item } : { ...item, ...prev };
  // 任何一方有非空欄位就補齊，避免前段空殼 0 蓋掉後段真實數值
  if (base.resetAt == null) base.resetAt = prev.resetAt ?? item.resetAt ?? null;
  if (base.left == null) base.left = prev.left ?? item.left ?? null;
  if (base.total == null) base.total = prev.total ?? item.total ?? null;
  if (base.usedCredits == null) base.usedCredits = prev.usedCredits ?? item.usedCredits ?? null;
  map.set(item.type, base);
}

function poolFromObject(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const nested = ['gxu', 'creditPool', 'usage', 'quota', 'details', 'limit']
    .map(k => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? o[k] : null))
    .filter(Boolean);
  const src = Object.assign({}, ...nested, o);
  const type = typeof src.poolType === 'string' ? src.poolType : typeof src.type === 'string' && /^GXU_|OVERAGE|BOUNDED/i.test(src.type) ? src.type : null;
  if (!type) return null;
  const num = k => {
    const cands = [o[k], ...nested.map(n => n[k])].map(v => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v))
      .filter(v => typeof v === 'number' && Number.isFinite(v));
    if (!cands.length) return null;
    const nonZero = cands.find(v => v > 0);
    return nonZero != null ? nonZero : cands[0];
  };
  const usedPct = num('percentageUsed') ?? num('usedPercentage') ?? num('percentUsed') ?? num('usagePercentage') ?? num('utilization');
  const remainingPct = num('percentageRemaining') ?? num('remainingPercentage') ?? num('percentRemaining');
  const remainingFraction = num('remainingFraction');
  const usedFraction = num('usedFraction') ?? num('fractionUsed');
  const left = num('remainingCredits') ?? num('creditsRemaining') ?? num('remainingAmount');
  const total = num('totalCredits') ?? num('creditLimit') ?? num('maxCredits') ?? num('totalAmount') ?? num('initialCredits') ?? num('allocatedCredits') ?? num('quotaCredits');
  const usedCredits = num('usedCredits') ?? num('consumedCredits') ?? num('creditsUsed');
  const resetCands = [
    src.windowRefreshesAt, src.resetAt, src.resetsAt, src.refreshAt, src.nextRefreshTime, src.refreshesAt, src.resetTime,
    ...nested.flatMap(n => [n.windowRefreshesAt, n.resetAt, n.resetsAt, n.refreshAt, n.nextRefreshTime, n.refreshesAt, n.resetTime])
  ];
  let resetAt = null;
  for (const c of resetCands) { const ts = parseTimestampAny(c); if (ts) { resetAt = ts; break; } }
  if (usedPct == null && remainingPct == null && remainingFraction == null && usedFraction == null && left == null && usedCredits == null) return null;
  return { type, usedPct, remainingPct, remainingFraction, usedFraction, left, total, usedCredits, resetAt };
}

function extractGeminiPoolsFromObject(obj, outMap = new Map(), depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 14) return [...outMap.values()];
  if (Array.isArray(obj)) {
    for (const item of obj) extractGeminiPoolsFromObject(item, outMap, depth + 1);
    return [...outMap.values()];
  }
  const hit = poolFromObject(obj);
  if (hit) mergeGeminiPool(outMap, hit);
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') extractGeminiPoolsFromObject(v, outMap, depth + 1);
  }
  return [...outMap.values()];
}

function extractGeminiPoolsFromText(raw) {
  const rawStr = String(raw || '');
  if (!/poolType|percentageUsed|percentageRemaining|remainingFraction|getUsageInfo/i.test(rawStr)) return [];
  const text = unescapeGeminiPayload(rawStr);
  const outMap = new Map();

  // 先嘗試直接解析乾淨的 JSON（例如 GraphQL executeQuery 回應，含 XSSI 前綴 )]}'）
  const cleaned = text.replace(/^\s*\)\]\}'\s*/, '').trim();
  if (cleaned.startsWith('{') || cleaned.startsWith('[')) {
    try { extractGeminiPoolsFromObject(JSON.parse(cleaned), outMap); } catch { /* 改走區段解析 */ }
  }
  // 多行 JSON 串流
  if (!outMap.size && cleaned.includes('\n')) {
    for (const line of cleaned.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || (s[0] !== '{' && s[0] !== '[')) continue;
      if (!/poolType|getUsageInfo|percentage/i.test(s)) continue;
      try { extractGeminiPoolsFromObject(JSON.parse(s), outMap); } catch { /* 忽略非 JSON 行 */ }
    }
  }

  // 再從 HTML / JS 字串中以大括號平衡抽取每個包含 poolType 的物件（前後順序不限、支援巢狀 gxu）
  const re = /"poolType"\s*:\s*"([A-Z0-9_]+)"/g;
  let m;
  while ((m = re.exec(text))) {
    const type = m[1];
    const pos = m.index;
    const prevPool = text.lastIndexOf('"poolType"', pos - 1);
    const leftBound = Math.max(prevPool >= 0 ? prevPool + 10 : 0, pos - 1200);
    let start = pos, depth = 0, foundStart = false;
    for (let i = pos; i >= leftBound; i--) {
      const ch = text[i];
      if (ch === '}') depth++;
      else if (ch === '{') {
        if (depth === 0) { start = i; foundStart = true; break; }
        depth--;
      }
    }
    const nextPool = text.indexOf('"poolType"', pos + m[0].length);
    const rightBound = Math.min(nextPool >= 0 ? nextPool : text.length, pos + 1200);
    let end = rightBound;
    if (foundStart) {
      depth = 0;
      for (let i = start; i < Math.min(text.length, start + 2400); i++) {
        const ch = text[i];
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) { end = i + 1; break; }
        }
      }
    } else {
      let cut = Math.max(leftBound, pos - 600), d = 0;
      for (let i = cut; i < pos; i++) {
        if (text[i] === '{') d++;
        else if (text[i] === '}') { if (d === 0) cut = i + 1; else d--; }
      }
      start = cut;
    }
    const chunk = text.slice(start, end);
    let parsed = null;
    if (foundStart) {
      try { parsed = poolFromObject(JSON.parse(chunk)); } catch { /* 退回正則擷取該物件欄位 */ }
    }
    if (parsed) { mergeGeminiPool(outMap, parsed); continue; }

    const pickNum = pat => { const mm = chunk.match(pat); return mm ? Number(mm[1]) : null; };
    const usedPct = pickNum(/"(?:percentageUsed|usedPercentage|percentUsed|utilization)"\s*:\s*"?([\d.]+)"?/);
    const remainingPct = pickNum(/"(?:percentageRemaining|remainingPercentage|percentRemaining)"\s*:\s*"?([\d.]+)"?/);
    const remainingFraction = pickNum(/"remainingFraction"\s*:\s*"?([\d.]+)"?/);
    const usedFraction = pickNum(/"(?:usedFraction|fractionUsed)"\s*:\s*"?([\d.]+)"?/);
    const left = pickNum(/"(?:remainingCredits|creditsRemaining|remainingAmount)"\s*:\s*"?([\d.]+)"?/);
    const total = pickNum(/"(?:totalCredits|creditLimit|maxCredits|totalAmount)"\s*:\s*"?([\d.]+)"?/);
    const usedCredits = pickNum(/"(?:usedCredits|consumedCredits)"\s*:\s*"?([\d.]+)"?/);
    let resetAt = null;
    const atStr = chunk.match(/"(?:windowRefreshesAt|resetAt|resetsAt|refreshAt|nextRefreshTime|refreshesAt|resetTime)"\s*:\s*"([^"]+)"/);
    if (atStr) resetAt = parseTimestampAny(atStr[1]);
    if (resetAt == null) {
      const atSec = chunk.match(/"(?:windowRefreshesAt|resetAt|resetsAt|refreshAt|nextRefreshTime|refreshesAt)"\s*:\s*\{[^}]{0,80}"seconds"\s*:\s*"?(\d+)"?/);
      if (atSec) resetAt = parseTimestampAny(Number(atSec[1]));
    }
    if (resetAt == null) {
      const atNum = chunk.match(/"(?:windowRefreshesAt|resetAt|resetsAt|refreshAt|nextRefreshTime|refreshesAt)"\s*:\s*(\d{10,13})\b/);
      if (atNum) resetAt = parseTimestampAny(Number(atNum[1]));
    }
    if (usedPct == null && remainingPct == null && remainingFraction == null && usedFraction == null && left == null && usedCredits == null) continue;
    mergeGeminiPool(outMap, { type, usedPct, remainingPct, remainingFraction, usedFraction, left, total, usedCredits, resetAt });
  }
  return [...outMap.values()];
}

async function geminiApi(ses, a) {
  const gu = Math.max(0, Number(a && a.options && a.options.gu) || 0);
  const base = 'https://gemini.google.com';
  const htmlRes = await sessionFetch(ses, base, `/u/${gu}/usage`, {
    headers: { Accept: 'text/html,application/xhtml+xml' }
  });
  if (htmlRes.status === 401 || htmlRes.status === 403) throw new Error('NOT_LOGGED_IN');
  const finalUrl = htmlRes.url || '';
  if (/(sign-?in|log-?in|accounts\.google\.com|\/auth\b)/i.test(finalUrl)) throw new Error('NOT_LOGGED_IN');
  if (finalUrl && /gemini\.google\.com/.test(finalUrl) && !/\/usage\b/.test(finalUrl)) {
    throw new Error('這個 Google 帳號還看不到 Gemini 用量頁（被導回首頁）。Google 是分批開放的；'
      + '若你有多個 Google 帳號，請在設定裡調整「Google 帳號順位」。');
  }
  const hasNonZero = list => list.some(p =>
    (Number(p.usedPct) > 0) || (Number(p.usedFraction) > 0)
    || (p.remainingPct != null && Number(p.remainingPct) < 100)
    || (p.remainingFraction != null && Number(p.remainingFraction) < 1)
    || (p.left != null && p.total != null && p.total > 0)
  );
  let htmlPools = [];
  if (htmlRes.ok) {
    const html = await htmlRes.text();
    htmlPools = extractGeminiPoolsFromText(html);
    if (htmlPools.length && hasNonZero(htmlPools)) {
      return { pools: htmlPools };
    }
  }
  // HTML 沒有內嵌用量，或只拿到全為 0 的初始殼資料 → 再補打 GEMINI_WEB_GRAPHQL executeQuery 合併
  const qs = new URLSearchParams({
    authuser: String(gu),
    operationName: 'UsagePageQuery',
    query_signature: GEMINI_USAGE_SIG,
    variables: GEMINI_USAGE_VARS
  });
  try {
    const gRes = await sessionFetch(ses, base, `${GEMINI_GQL_PATH}?${qs.toString()}`, {
      headers: { Accept: 'application/json, text/plain, */*', Referer: `${base}/u/${gu}/usage` }
    });
    if (gRes.status === 401 || gRes.status === 403) throw new Error('NOT_LOGGED_IN');
    if (gRes.ok) {
      const body = await gRes.text();
      const gPools = extractGeminiPoolsFromText(body);
      if (gPools.length) {
        const merged = new Map();
        for (const p of htmlPools) mergeGeminiPool(merged, p);
        for (const p of gPools) mergeGeminiPool(merged, p);
        return { pools: [...merged.values()] };
      }
    }
  } catch (e) {
    if (e && e.message === 'NOT_LOGGED_IN') throw e;
  }
  if (htmlPools.length && htmlPools.some(p => p.usedPct != null || p.remainingPct != null || p.remainingFraction != null || p.usedFraction != null || (p.left != null && p.total != null))) {
    return { pools: htmlPools };
  }
  // 退回隱藏網頁（可能需執行 Angular SPA 才能取得最新簽章或 DOM 文字）
  throw new Error('CF_BLOCK');
}

async function geminiUsage() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const deepText = DEEP_TEXT_PLACEHOLDER;

  const parseTs = v => {
    if (v == null) return null;
    if (typeof v === 'number') { const ms = v > 1e12 ? v : v * 1000; return Number.isFinite(ms) && ms > 0 ? ms : null; }
    if (typeof v === 'string') {
      const s = v.trim();
      if (!s) return null;
      if (/^\d{10,13}$/.test(s)) { const n = Number(s); return n > 1e12 ? n : n * 1000; }
      const ms = Date.parse(s); return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof v === 'object') {
      const sec = Number(v.seconds ?? v.sec);
      if (Number.isFinite(sec) && sec > 0) return sec * 1000 + Math.round((Number(v.nanos) || 0) / 1e6);
    }
    return null;
  };

  const extractPools = rawInput => {
    let text = String(rawInput || '');
    if (!/poolType|percentageUsed|percentageRemaining|remainingFraction|getUsageInfo/i.test(text)) return [];
    if (text.includes('&quot;')) text = text.replace(/&quot;/g, '"');
    for (let i = 0; i < 3 && text.includes('\\"'); i++) text = text.replace(/\\\\"/g, '\\"').replace(/\\"/g, '"');
    const outMap = new Map();
    const merge = item => {
      if (!item || !item.type) return;
      const prev = outMap.get(item.type);
      if (!prev) { outMap.set(item.type, item); return; }
      const sc = o => (o.usedPct != null || o.remainingPct != null || o.remainingFraction != null || o.usedFraction != null ? 2 : 0)
        + (o.resetAt ? 2 : 0) + (o.left != null ? 1 : 0)
        + ((Number(o.usedPct) > 0 || Number(o.usedFraction) > 0 || (o.remainingPct != null && Number(o.remainingPct) < 100)) ? 3 : 0);
      const base = sc(item) >= sc(prev) ? { ...prev, ...item } : { ...item, ...prev };
      if (base.resetAt == null) base.resetAt = prev.resetAt ?? item.resetAt ?? null;
      if (base.left == null) base.left = prev.left ?? item.left ?? null;
      if (base.total == null) base.total = prev.total ?? item.total ?? null;
      outMap.set(item.type, base);
    };
    const re = /"poolType"\s*:\s*"([A-Z0-9_]+)"/g;
    let m;
    while ((m = re.exec(text))) {
      const type = m[1], pos = m.index;
      const prevPool = text.lastIndexOf('"poolType"', pos - 1);
      const leftBound = Math.max(prevPool >= 0 ? prevPool + 10 : 0, pos - 1200);
      let start = pos, depth = 0, foundStart = false;
      for (let i = pos; i >= leftBound; i--) {
        if (text[i] === '}') depth++;
        else if (text[i] === '{') { if (depth === 0) { start = i; foundStart = true; break; } depth--; }
      }
      const nextPool = text.indexOf('"poolType"', pos + m[0].length);
      const rightBound = Math.min(nextPool >= 0 ? nextPool : text.length, pos + 1200);
      let end = rightBound;
      if (foundStart) {
        depth = 0;
        for (let i = start; i < Math.min(text.length, start + 2400); i++) {
          if (text[i] === '{') depth++;
          else if (text[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
        }
      } else {
        let cut = Math.max(leftBound, pos - 600), d = 0;
        for (let i = cut; i < pos; i++) {
          if (text[i] === '{') d++;
          else if (text[i] === '}') { if (d === 0) cut = i + 1; else d--; }
        }
        start = cut;
      }
      const chunk = text.slice(start, end);
      const pick = pat => { const mm = chunk.match(pat); return mm ? Number(mm[1]) : null; };
      const usedPct = pick(/"(?:percentageUsed|usedPercentage|percentUsed|utilization)"\s*:\s*"?([\d.]+)"?/);
      const remainingPct = pick(/"(?:percentageRemaining|remainingPercentage|percentRemaining)"\s*:\s*"?([\d.]+)"?/);
      const remainingFraction = pick(/"remainingFraction"\s*:\s*"?([\d.]+)"?/);
      const usedFraction = pick(/"(?:usedFraction|fractionUsed)"\s*:\s*"?([\d.]+)"?/);
      const left = pick(/"(?:remainingCredits|creditsRemaining|remainingAmount)"\s*:\s*"?([\d.]+)"?/);
      const total = pick(/"(?:totalCredits|creditLimit|maxCredits|totalAmount)"\s*:\s*"?([\d.]+)"?/);
      const usedCredits = pick(/"(?:usedCredits|consumedCredits)"\s*:\s*"?([\d.]+)"?/);
      let resetAt = null;
      const atStr = chunk.match(/"(?:windowRefreshesAt|resetAt|resetsAt|refreshAt|nextRefreshTime|refreshesAt|resetTime)"\s*:\s*"([^"]+)"/);
      if (atStr) resetAt = parseTs(atStr[1]);
      if (resetAt == null) {
        const atSec = chunk.match(/"(?:windowRefreshesAt|resetAt|resetsAt|refreshAt|nextRefreshTime|refreshesAt)"\s*:\s*\{[^}]{0,80}"seconds"\s*:\s*"?(\d+)"?/);
        if (atSec) resetAt = parseTs(Number(atSec[1]));
      }
      if (usedPct == null && remainingPct == null && remainingFraction == null && usedFraction == null && left == null && usedCredits == null) continue;
      merge({ type, usedPct, remainingPct, remainingFraction, usedFraction, left, total, usedCredits, resetAt });
    }
    return [...outMap.values()];
  };

  const tryGraphQL = async () => {
    try {
      const locStr = typeof location !== 'undefined' ? (location.pathname || location.href || '') : '';
      const mGu = locStr.match(/\/u\/(\d+)\//);
      const gu = mGu ? mGu[1] : '0';
      const vars = JSON.stringify({
        g1Request: { entrypoints: ['GEMINI_USAGE_SETTINGS_UPGRADE_BANNER'] },
        workspaceRequest: { recommendationsForSurfaceRequests: [] },
        includeUsageLimits: true
      });
      const qs = `authuser=${encodeURIComponent(gu)}&operationName=UsagePageQuery&query_signature=${encodeURIComponent('2/5lDNmBrHIZkSoin7wYb4bP/STTnKMgWgTsrorauoKeg=')}&variables=${encodeURIComponent(vars)}`;
      const r = await fetch(`/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery?${qs}`, { credentials: 'include' });
      if (r.status === 401 || r.status === 403) throw new Error('NOT_LOGGED_IN');
      if (!r.ok) return [];
      return extractPools(await r.text());
    } catch (e) {
      if (e && e.message === 'NOT_LOGGED_IN') throw e;
      return [];
    }
  };

  let gqlTried = false;
  for (let i = 0; i < 10; i++) {
    const html = document.documentElement.innerHTML;
    const p = extractPools(html);
    if (p.length && p.some(x => x.usedPct != null || x.remainingPct != null || x.remainingFraction != null || x.usedFraction != null || (x.left != null && x.total != null))) {
      return { pools: p };
    }
    if (!gqlTried && i >= 1) {
      gqlTried = true;
      const gp = await tryGraphQL();
      if (gp.length) return { pools: gp };
    }
    await sleep(800);
  }
  // 資料區塊找不到：退回讀畫面文字與 ARIA 進度條
  if (/(sign-?in|log-?in|accounts\.google\.com|\/auth\b)/i.test(location.href)) throw new Error('NOT_LOGGED_IN');
  if (/gemini\.google\.com/.test(location.href) && !/\/usage\b/.test(location.href)) {
    throw new Error('這個 Google 帳號還看不到 Gemini 用量頁（被導回首頁）。Google 是分批開放的；'
      + '若你有多個 Google 帳號，請在設定裡調整「Google 帳號順位」。');
  }
  const lines = deepText();
  const bars = [];
  if (document.querySelectorAll) {
    document.querySelectorAll('[role="progressbar"][aria-valuenow], mat-progress-bar[aria-valuenow], progress[value]').forEach(el => {
      const val = Number(el.getAttribute('aria-valuenow') ?? el.getAttribute('value'));
      const max = Number(el.getAttribute('aria-valuemax') ?? el.getAttribute('max') ?? 100) || 100;
      if (!Number.isFinite(val)) return;
      const card = el.closest('section, article, [class*="card"], [class*="usage"], [class*="quota"], [class*="pool"], li, div') || el.parentElement;
      const ctxText = (card && (card.innerText || card.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 240);
      bars.push({ label: (el.getAttribute('aria-label') || '').trim(), val, max, ctxText });
    });
  }
  if (!lines.length && !bars.length) throw new Error('頁面沒有資料，也沒有文字可讀');
  return { lines, bars };
}

async function scrapeUsage() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const deepText = DEEP_TEXT_PLACEHOLDER;
  // 等到頁面真的畫出東西為止；固定等 4 秒對慢的單頁應用程式不夠，
  // 但也不能無限等，否則背景更新會卡住。
  let lines = [];
  for (let i = 0; i < 12; i++) {
    await sleep(1000);
    lines = deepText();
    if (lines.some(l => /\d{1,3}(\.\d+)?\s*%/.test(l))) break;   // 找到百分比就不用再等
    if (i >= 4 && lines.length) break;                           // 有內容但沒百分比，等滿 5 秒就算了
    if (i >= 6 && !lines.length) break;                          // 7 秒還是完全空白，再等也沒用
  }
  if (/(sign-?in|log-?in|accounts\.google\.com|\/auth\b)/i.test(location.href)) throw new Error('NOT_LOGGED_IN');
  // Gemini 的用量頁是分批開放的，帳號還沒拿到就會被導回首頁 —— 這跟「頁面上沒有數字」要分開講
  if (/gemini\.google\.com/.test(location.href) && !/\/usage\b/.test(location.href)) {
    throw new Error('這個 Google 帳號還看不到 Gemini 用量頁（被導回首頁）。Google 是分批開放的；'
      + '若你有多個 Google 帳號，請在設定裡調整「Google 帳號順位」。');
  }
  if (!lines.length) throw new Error('頁面沒有任何文字（可能還沒載完，或內容擋在背景視窗讀不到）');
  const UNIT = {
    h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, '小時': 3600, '小时': 3600, '時': 3600,
    m: 60, min: 60, mins: 60, minute: 60, minutes: 60, '分鐘': 60, '分钟': 60, '分': 60,
    d: 86400, day: 86400, days: 86400, '天': 86400, '日': 86400
  };
  const parseReset = s => {
    const k = s.search(/reset|refresh|renew|重置|重設|恢復/i);
    if (k < 0) return null;
    const tail = s.slice(Math.max(0, k - 16), k + 60); // 中文是「3 小時後重置」，數字在前面
    const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|days?|d|小時|小时|時|分鐘|分钟|分|天|日)(?![a-z])/gi;
    let sec = 0, m;
    while ((m = re.exec(tail))) sec += parseFloat(m[1]) * (UNIT[m[2].toLowerCase()] || 0);
    return sec > 0 ? Date.now() + sec * 1000 : null;
  };
  const out = [], seen = new Set();
  lines.forEach((line, i) => {
    const m = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (!m) return;
    const pct = parseFloat(m[1]);
    if (pct > 100) return;
    // 先找百分比之後的「重置」文字，找不到才往前找
    const after = lines.slice(i, i + 3).join('  ');
    const before = lines.slice(Math.max(0, i - 2), i).join('  ');
    const isRemaining = /(remaining|left|available|剩餘|剩下|剩余|可用)/i.test(line);
    let label = lines.slice(Math.max(0, i - 3), i).reverse()
      .find(l => !/%/.test(l) && l.length <= 40 && !/reset|重置/i.test(l)) || '額度';
    if (seen.has(label)) label += ' ' + (out.length + 1);
    seen.add(label);
    out.push({ label, used: isRemaining ? 100 - pct : pct, resetAt: parseReset(after) ?? parseReset(before) });
  });
  return out.slice(0, 6);
}

// 需要和 scrapeUsage 一起注入（見下面 ollama 的 page）
async function ollamaUsage() {
  try {
    const r = await fetch('/api/usage', { credentials: 'include' });
    if (r.ok) {
      const j = await r.json();
      if (j && j.limits) return { api: j };
    }
  } catch { /* 改用網頁擷取 */ }
  return { scrape: await scrapeUsage() }; // eslint-disable-line no-undef
}

// 把函式包成可以在網頁裡執行的文字
// 注入的程式碼不能引用外部變數，所以把共用的 deepText 原始碼直接填進去
const srcOf = fn => fn.toString().replace('DEEP_TEXT_PLACEHOLDER', `(${DEEP_TEXT_FN.toString()})`);

const inject = (fn, ...args) =>
  `(${srcOf(fn)})(${args.map(a => JSON.stringify(a)).join(',')})` +
  `.catch(e => ({ __error: String(e && e.message || e) }))`;

// ---------- 解析 ----------

// Claude 的 /usage 在不同方案回傳的格式不一樣：
//   個人版（Pro / Max）：{ five_hour: { utilization: 42, resets_at: ... }, ... }
//   企業版（Team / Enterprise）：額度是「數量」而不是百分比，
//     例如 { credits: { used: 1792, limit: 30000, period_end: ... } }
//     欄位名稱各方案不一致，所以用關鍵字比對，兩種格式都吃。
const CLAUDE_LABELS = {
  five_hour: '5 小時額度', seven_day: '每週額度',
  seven_day_opus: '每週 Opus', seven_day_sonnet: '每週 Sonnet',
  credits: '額度', tokens: 'Token', seats: '席位', spend: '花費', cost: '花費'
};

const KEY = {
  used: /^(used|usage|consumed|spent|current)(_|$)|_used$|^total_used$/i,
  limit: /^(limit|total|quota|cap|allowance|max|included)(_|$)|_limit$|_total$|_quota$|_cap$/i,
  left: /^(remaining|left|available|balance)(_|$)|_remaining$|_left$/i,
  reset: /reset|period_end|ends_at|expires|renew|next_/i
};

const clampPct = n => Math.max(0, Math.min(100, Number(n)));
const validTs = t => (typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : null);

// 從一個物件裡找出 已用 / 上限 / 剩餘 / 重置時間
function claudeWindow(key, v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const num = k => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? v[k] : null);
  const pick = re => Object.keys(v).filter(k => re.test(k) && num(k) !== null)[0] || null;

  let resetAt = null;
  for (const k of Object.keys(v)) {
    if (!KEY.reset.test(k) || v[k] == null) continue;
    const t = typeof v[k] === 'number'
      ? (v[k] > 1e12 ? v[k] : v[k] * 1000)          // 秒 or 毫秒
      : Date.parse(v[k]);
    if (Number.isFinite(t) && t > 0) { resetAt = t; break; }
  }

  const label = CLAUDE_LABELS[key] || key;

  // 金額：{ amount_minor: 2143, exponent: 2, currency: 'USD' } → $21.43
  const money = m => {
    if (!m || typeof m.amount_minor !== 'number') return null;
    const e = typeof m.exponent === 'number' ? m.exponent : 2;
    const sym = m.currency === 'USD' ? '$' : m.currency ? m.currency + ' ' : '';
    return sym + (m.amount_minor / Math.pow(10, e))
      .toLocaleString('en-US', { minimumFractionDigits: e, maximumFractionDigits: e });
  };

  // 企業版的「用量額度」：是美金花費，不是 token，單位是「分」。
  // 只有在金額齊全時才顯示；只有一個 percent 的話沒有參考價值，直接跳過
  // （不往下掉到通用百分比分支，否則個人版會多出一個沒有重置時間的「花費」）。
  if (key === 'spend') {
    if (!v.used || !v.limit) return null;
    const u = money(v.used), l = money(v.limit);
    if (!u || !l) return null;
    const pct = typeof v.percent === 'number' ? v.percent
      : v.limit.amount_minor > 0 ? v.used.amount_minor / v.limit.amount_minor * 100 : null;
    return pct == null ? null : { key, label: `用量額度（${u} / ${l}）`, used: pct, resetAt };
  }
  if (key === 'extra_usage' && typeof v.used_credits === 'number' && v.monthly_limit > 0) {
    const d = typeof v.decimal_places === 'number' ? v.decimal_places : 2;
    const cur = { currency: v.currency, exponent: d };
    const u = money({ ...cur, amount_minor: v.used_credits });
    const l = money({ ...cur, amount_minor: v.monthly_limit });
    const pct = typeof v.utilization === 'number' ? v.utilization : v.used_credits / v.monthly_limit * 100;
    if (u && l) return { key, label: `額外用量（${u} / ${l}）`, used: pct, resetAt };
  }

  // 格式一：直接給百分比
  if (typeof v.utilization === 'number' && Number.isFinite(v.utilization)) return { key, label, used: Math.max(0, Math.min(100, v.utilization)), resetAt };
  for (const k of ['used_percent', 'percent_used', 'percentage', 'percent']) {
    if (typeof v[k] === 'number' && Number.isFinite(v[k])) return { key, label, used: Math.max(0, Math.min(100, v[k])), resetAt };
  }

  // 格式二：給數量，自己換算成百分比
  const uk = pick(KEY.used), lk = pick(KEY.limit), rk = pick(KEY.left);
  let used = uk ? v[uk] : null;
  let limit = lk ? v[lk] : null;
  const left = rk ? v[rk] : null;
  if (used == null && left != null && limit != null) used = limit - left;
  if (limit == null && used != null && left != null) limit = used + left;
  if (used == null || !(limit > 0)) return null;

  const n = x => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return {
    key,
    label: `${label}（${n(used)} / ${n(limit)}）`,
    used: Math.max(0, Math.min(100, used / limit * 100)),
    resetAt
  };
}

const MONTHS_EN = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// 解析相對重置時間（3 小時後重置 / resets in 2h 15m）與絕對重置時間（下午 4:30 重置 / Resets Dec 20, 4:30 PM）
function parseResetText(s, now = Date.now()) {
  const str = String(s || '');
  const k = str.search(/reset|refresh|renew|重置|重設|恢復|刷新|更新/i);
  if (k < 0) return null;
  const tail = str.slice(Math.max(0, k - 28), k + 72);
  // 1. 相對時間（先遮掉「X月Y日」日期寫法，避免把「20日」誤當 20 天後）
  const relTail = tail.replace(/\d{1,2}\s*[月/]\s*\d{1,2}\s*日?/g, ' ');
  const UNIT = {
    h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, '小時': 3600, '小时': 3600, '時': 3600,
    m: 60, min: 60, mins: 60, minute: 60, minutes: 60, '分鐘': 60, '分钟': 60, '分': 60,
    d: 86400, day: 86400, days: 86400, '天': 86400, '日': 86400
  };
  const relRe = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|days?|d|小時|小时|時|分鐘|分钟|分|天|日)(?![a-z])/gi;
  let sec = 0, rm;
  while ((rm = relRe.exec(relTail))) sec += parseFloat(rm[1]) * (UNIT[rm[2].toLowerCase()] || 0);
  if (sec > 0) return now + sec * 1000;

  // 2. 絕對時間（含可選日期＋上午/下午/AM/PM＋HH:MM）
  const tm = tail.match(/(上午|下午|凌晨|中午|晚上)?\s*(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i);
  if (!tm) return null;
  let hour = Number(tm[2]), min = Number(tm[3]);
  if (hour > 23 || min > 59) return null;
  const zhMer = tm[1] || '', enMer = (tm[4] || '').toUpperCase();
  if ((zhMer === '下午' || zhMer === '晚上' || enMer === 'PM') && hour < 12) hour += 12;
  if ((zhMer === '上午' || zhMer === '凌晨' || enMer === 'AM') && hour === 12) hour = 0;

  const base = new Date(now);
  let target = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, min, 0, 0);
  const zhDate = tail.match(/(\d{1,2})\s*[月/]\s*(\d{1,2})\s*日?/);
  const enDate = tail.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/i);
  if (zhDate) {
    target = new Date(base.getFullYear(), Number(zhDate[1]) - 1, Number(zhDate[2]), hour, min, 0, 0);
    if (target.getTime() < now - 12 * 3600e3) target.setFullYear(target.getFullYear() + 1);
  } else if (enDate) {
    const mon = MONTHS_EN[enDate[1].slice(0, 3).toLowerCase()];
    target = new Date(base.getFullYear(), mon, Number(enDate[2]), hour, min, 0, 0);
    if (target.getTime() < now - 12 * 3600e3) target.setFullYear(target.getFullYear() + 1);
  } else if (/明天|明日|tomorrow/i.test(tail)) {
    target.setDate(target.getDate() + 1);
  } else if (target.getTime() <= now) {
    target.setDate(target.getDate() + 1);
  }
  return validTs(target.getTime());
}

function parseScrapedLines(lines, now = Date.now()) {
  if (!Array.isArray(lines) || !lines.length) return [];
  const RE_REM = /(remaining|left|available|剩餘|剩下|剩余|可用)/i;
  const RE_USED = /(used|consumed|spent|已使用|已用|消耗)/i;
  const out = [], seen = new Set();
  lines.forEach((rawLine, i) => {
    const line = String(rawLine || '');
    const m = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (!m) return;
    const pct = parseFloat(m[1]);
    if (!Number.isFinite(pct) || pct > 100) return;
    const after = lines.slice(i, i + 3).join('  ');
    const before = lines.slice(Math.max(0, i - 2), i).join('  ');
    // 先看百分比同一行；若同一行只有純數字（如 "80%"），再看緊鄰前後 1 行（排除其他百分比行避免跨卡片誤判）
    let isRemaining = false;
    if (RE_REM.test(line) && !RE_USED.test(line)) isRemaining = true;
    else if (!RE_USED.test(line)) {
      const prev1 = i > 0 && !/%/.test(String(lines[i - 1] || '')) ? String(lines[i - 1]) : '';
      const next1 = i + 1 < lines.length && !/%/.test(String(lines[i + 1] || '')) ? String(lines[i + 1]) : '';
      const near = prev1 + ' ' + next1;
      if (RE_REM.test(near) && !RE_USED.test(near)) isRemaining = true;
    }
    let label = lines.slice(Math.max(0, i - 3), i).reverse()
      .find(l => typeof l === 'string' && !/%/.test(l) && l.length <= 40
        && !/reset|refresh|重置|重設|恢復/i.test(l)
        && !/^(remaining|left|used|available|剩餘|剩下|已使用|已用)$/i.test(l.trim())) || '額度';
    if (seen.has(label)) label += ' ' + (out.length + 1);
    seen.add(label);
    out.push({ label, used: clampPct(isRemaining ? 100 - pct : pct), resetAt: parseResetText(after, now) ?? parseResetText(before, now) });
  });
  return out.slice(0, 6);
}

const GEMINI_LABEL = {
  GXU_FIVE_HOURLY: '5 小時額度', GXU_WEEKLY: '每週額度',
  GXU_DAILY: '每日額度', GXU_MONTHLY: '每月額度',
  BOUNDED_CAP_DAILY: '每日上限', GXU_BOUNDED_CAP_DAILY: '每日上限',
  OVERAGE_CREDITS: '額外點數', AI_CREDITS: 'AI 點數'
};
function parseGemini(raw, _acct, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return [];
  let pools = Array.isArray(raw.pools) ? raw.pools : null;
  if (!pools && (raw.data || raw.viewer || raw.rpcs || raw.getUsageInfo)) {
    pools = extractGeminiPoolsFromObject(raw);
  }
  if (pools && pools.length) {
    // 偵測這批資料的 percentageUsed / percentageRemaining 是否使用 0–1 小數制
    const rawPcts = pools.flatMap(p => [p.usedPct ?? p.used, p.remainingPct]).filter(v => typeof v === 'number' && Number.isFinite(v));
    const hasDecimalFrac = rawPcts.some(v => v > 0 && v < 1);
    const hasOverOne = rawPcts.some(v => v > 1);
    const isFracScale = !hasOverOne && (hasDecimalFrac || pools.some(p => (p.usedPct === 1 || p.used === 1) && p.left === 0));
    const scalePct = v => isFracScale && v <= 1 ? v * 100 : v;

    const out = [];
    for (const p of pools) {
      if (!p || typeof p !== 'object' || typeof p.type !== 'string') continue;
      let used = null;
      const rawUsedPct = typeof p.usedPct === 'number' ? p.usedPct : typeof p.used === 'number' ? p.used : null;
      if (typeof p.remainingFraction === 'number' && Number.isFinite(p.remainingFraction)) {
        used = (1 - (p.remainingFraction > 1 ? p.remainingFraction / 100 : p.remainingFraction)) * 100;
      } else if (typeof p.usedFraction === 'number' && Number.isFinite(p.usedFraction)) {
        used = (p.usedFraction > 1 ? p.usedFraction : p.usedFraction * 100);
      } else if (typeof p.remainingPct === 'number' && Number.isFinite(p.remainingPct)) {
        used = 100 - scalePct(p.remainingPct);
      } else if (rawUsedPct != null && Number.isFinite(rawUsedPct)) {
        used = scalePct(rawUsedPct);
      } else if (typeof p.left === 'number' && typeof p.total === 'number' && p.total > 0) {
        used = (1 - p.left / p.total) * 100;
      } else if (typeof p.usedCredits === 'number' && typeof p.total === 'number' && p.total > 0) {
        used = (p.usedCredits / p.total) * 100;
      }
      if (used == null || !Number.isFinite(used)) continue;
      const baseLabel = GEMINI_LABEL[p.type] || p.type.replace(/^GXU_/, '').replace(/_/g, ' ');
      out.push({
        label: baseLabel + (p.left != null && Number.isFinite(Number(p.left)) ? `（剩 ${Number(p.left).toLocaleString('en-US')} 點）` : ''),
        used: clampPct(used),
        resetAt: parseTimestampAny(p.resetAt)
      });
    }
    if (out.length) return out;
  }
  if (Array.isArray(raw.lines) && raw.lines.length) {
    const fromLines = parseScrapedLines(raw.lines, now);
    if (fromLines.length) return fromLines;
  }
  if (Array.isArray(raw.bars) && raw.bars.length) {
    const out = [];
    for (const b of raw.bars) {
      if (!b || !Number.isFinite(Number(b.val)) || !(Number(b.max) > 0)) continue;
      const pct = clampPct(Number(b.val) / Number(b.max) * 100);
      const ctx = String(b.ctxText || b.label || '');
      const isRemaining = /(remaining|left|available|剩餘|剩下|可用)/i.test(ctx) && !/(used|consumed|已使用|已用)/i.test(ctx);
      const label = b.label || (/5\s*(小時|hour)/i.test(ctx) ? '5 小時額度' : /(每週|weekly|7\s*day)/i.test(ctx) ? '每週額度' : `額度 ${out.length + 1}`);
      out.push({ label, used: clampPct(isRemaining ? 100 - pct : pct), resetAt: parseResetText(ctx, now) });
    }
    return out.slice(0, 6);
  }
  return [];
}

// ---------- Google Antigravity (AGY) CLI（agy usage --json） ----------
const AGY_WINDOW_ORDER = { '5h': 0, daily: 1, weekly: 2, monthly: 3 };
const AGY_WINDOW_LABEL = { '5h': '5 小時額度', daily: '每日額度', weekly: '每週額度', monthly: '每月額度' };

function agyBucketLabel(b) {
  const win = String(b && b.window || '').toLowerCase();
  if (AGY_WINDOW_LABEL[win]) return AGY_WINDOW_LABEL[win];
  const n = String(b && b.name || '');
  if (/five\s*hour|5\s*h/i.test(n)) return '5 小時額度';
  if (/week/i.test(n)) return '每週額度';
  if (/day|daily/i.test(n)) return '每日額度';
  return n.replace(/\s*Remaining$/i, '').trim() || '額度';
}

function parseAgyUsage(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const data = (raw.command && raw.command.data) || raw.data || raw;
  const groups = Array.isArray(data && data.groups) ? data.groups : [];
  if (groups.length) {
    const geminiGroup = groups.find(g => g && (/gemini/i.test(String(g.name || ''))
      || (Array.isArray(g.buckets) && g.buckets.some(b => /^gemini/i.test(String(b && b.id || ''))))))
      || groups[0];
    const buckets = Array.isArray(geminiGroup && geminiGroup.buckets) ? geminiGroup.buckets : [];
    const sorted = [...buckets].sort((a, b) => {
      const oa = AGY_WINDOW_ORDER[String(a && a.window || '').toLowerCase()] ?? 9;
      const ob = AGY_WINDOW_ORDER[String(b && b.window || '').toLowerCase()] ?? 9;
      return oa - ob;
    });
    const out = [];
    for (const b of sorted) {
      if (!b || typeof b !== 'object') continue;
      const fracRaw = typeof b.remaining_fraction === 'number' ? b.remaining_fraction
        : typeof b.remainingFraction === 'number' ? b.remainingFraction : null;
      if (fracRaw == null || !Number.isFinite(fracRaw)) continue;
      const frac = fracRaw > 1 ? fracRaw / 100 : fracRaw;
      out.push({
        label: agyBucketLabel(b),
        used: clampPct((1 - Math.max(0, Math.min(1, frac))) * 100),
        resetAt: parseTimestampAny(b.reset_time ?? b.resetTime ?? b.resetAt)
      });
    }
    if (out.length) return out;
  }
  // 備援：若無 groups 結構，解析 response 裡的 TSV 行（Gemini Models\tFive Hour Limit Remaining\t95%\tISO）
  if (typeof raw.response === 'string' && raw.response.trim()) {
    const rows = [];
    for (const line of raw.response.split(/\r?\n/)) {
      const cols = line.split('\t').map(s => s.trim());
      if (cols.length < 3 || !/gemini/i.test(cols[0])) continue;
      const m = cols[2].match(/(\d+(?:\.\d+)?)\s*%/);
      if (!m) continue;
      const pct = Number(m[1]);
      if (!Number.isFinite(pct) || pct > 100) continue;
      const win = /five\s*hour|5\s*h/i.test(cols[1]) ? '5h' : /week/i.test(cols[1]) ? 'weekly' : 'other';
      rows.push({
        order: AGY_WINDOW_ORDER[win] ?? 9,
        label: agyBucketLabel({ window: win, name: cols[1] }),
        used: clampPct(100 - pct),
        resetAt: parseTimestampAny(cols[3] || null)
      });
    }
    if (rows.length) {
      return rows.sort((a, b) => a.order - b.order).map(({ order, ...w }) => w);
    }
  }
  return [];
}

function resolveAgyCandidates(customPath) {
  const list = [];
  if (customPath && String(customPath).trim()) list.push(String(customPath).trim());
  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    list.push(path.join(localApp, 'agy', 'bin', 'agy.exe'));
    list.push(path.join(os.homedir(), '.local', 'bin', 'agy.exe'));
    list.push('agy.exe', 'agy');
  } else {
    list.push(path.join(os.homedir(), '.local', 'bin', 'agy'), '/usr/local/bin/agy', 'agy');
  }
  return [...new Set(list)];
}

function execAgyJson(bin) {
  return new Promise((resolve, reject) => {
    execFile(bin, ['usage', '--json'], { timeout: 12000, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) return reject(err);
      resolve(String(stdout || ''));
    });
  });
}

async function geminiAgyNode(a, _sec, _net, runner = execAgyJson) {
  if (String(a && a.options && a.options.source || '').toLowerCase() === 'web') return null;
  const bins = resolveAgyCandidates(a && a.options && a.options.agyPath);
  for (const bin of bins) {
    // 絕對路徑不存在直接跳下一個，省掉不必要的 spawn 失敗
    if (path.isAbsolute(bin) && runner === execAgyJson && !fs.existsSync(bin)) continue;
    try {
      const stdout = await runner(bin);
      const text = String(stdout || '').trim();
      if (!text) continue;
      let parsed = null;
      try { parsed = JSON.parse(text); } catch {
        const idx = text.lastIndexOf('{"');
        if (idx >= 0) { try { parsed = JSON.parse(text.slice(idx)); } catch { /* 略過 */ } }
      }
      const windows = parseAgyUsage(parsed);
      if (windows.length) return windows;
    } catch { /* 換下一個候選路徑或退回網頁版 */ }
  }
  return null;
}

// ---------- Gemini CLI / Code Assist（本機 ~/.gemini/oauth_creds.json → retrieveUserQuota） ----------
const GEMINI_CLI_HOSTS = ['https://cloudcode-pa.googleapis.com', 'https://daily-cloudcode-pa.googleapis.com'];

function geminiCliCredsPath(a) {
  const custom = String(a && a.options && a.options.credsPath || '').trim();
  if (custom) return custom;
  const home = process.env.GEMINI_CLI_HOME || path.join(os.homedir(), '.gemini');
  return path.join(home, 'oauth_creds.json');
}

function prettyGeminiModel(id) {
  return String(id || 'Gemini')
    .replace(/^models\//i, '')
    .replace(/-preview$/i, '')
    .replace(/-latest$/i, '')
    .split('-')
    .map(w => (w.toLowerCase() === 'gemini' ? 'Gemini' : /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function parseGeminiCli(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const buckets = Array.isArray(raw.buckets) ? raw.buckets
    : Array.isArray(raw.quotaBuckets) ? raw.quotaBuckets
    : Array.isArray(raw) ? raw : [];
  if (!buckets.length) return [];
  // 同模型若有多個 bucket（如輸入/輸出分開），取剩餘最少（最吃緊）的那筆
  const byModel = new Map();
  for (const b of buckets) {
    if (!b || typeof b !== 'object') continue;
    const rawId = b.modelId || b.model || b.quotaId || '';
    if (!rawId) continue;
    let frac = null;
    if (typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction)) {
      frac = b.remainingFraction > 1 ? b.remainingFraction / 100 : b.remainingFraction;
    } else if (typeof b.remainingAmount === 'number' && typeof b.totalAmount === 'number' && b.totalAmount > 0) {
      frac = b.remainingAmount / b.totalAmount;
    } else if (b.remainingFraction == null && b.remainingAmount == null) {
      // Google Code Assist 已知行為：滿格 100% 時後端省略 remainingFraction / remainingAmount
      frac = 1;
    }
    if (frac == null || !Number.isFinite(frac)) continue;
    const used = clampPct((1 - Math.max(0, Math.min(1, frac))) * 100);
    const resetAt = parseTimestampAny(b.resetTime ?? b.resetAt ?? b.windowRefreshesAt);
    const label = prettyGeminiModel(rawId);
    const prev = byModel.get(label);
    if (!prev || used > prev.used || (used === prev.used && !prev.resetAt && resetAt)) {
      byModel.set(label, { label, used, resetAt });
    }
  }
  return [...byModel.values()].sort((a, b) => b.used - a.used || a.label.localeCompare(b.label)).slice(0, 8);
}

async function geminiCliNode(a, _sec, net) {
  const file = geminiCliCredsPath(a);
  if (!fs.existsSync(file)) throw new Error('NEED_SETUP');
  let creds;
  try { creds = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('BAD_TOKEN'); }
  const token = creds && (creds.access_token || creds.accessToken);
  if (!token) throw new Error('NOT_LOGGED_IN');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const postJson = async (host, endpoint, body) => {
    const r = await net.fetch(host + endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    if (r.status === 401 || r.status === 403) throw new Error('NOT_LOGGED_IN');
    if (!r.ok) throw new Error('HTTP_' + r.status);
    return r.json();
  };
  let project = String(a && a.options && a.options.project || '').trim();
  let lastErr = null;
  for (const host of GEMINI_CLI_HOSTS) {
    try {
      if (!project) {
        try {
          const info = await postJson(host, '/v1internal:loadCodeAssist', { metadata: { ideType: 'IDE_UNSPECIFIED' } });
          const p = info && info.cloudaicompanionProject;
          project = typeof p === 'string' ? p : (p && p.id) || '';
        } catch (e) {
          if (e && e.message === 'NOT_LOGGED_IN') throw e;
        }
      }
      const data = await postJson(host, '/v1internal:retrieveUserQuota', project ? { project } : {});
      const windows = parseGeminiCli(data);
      if (windows.length) return windows;
    } catch (e) {
      if (e && e.message === 'NOT_LOGGED_IN') throw e;
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  return [];
}

function parseClaude(raw) {
  const usage = (raw && raw.usage) || raw || {};
  const out = [];
  // 巢狀結構：{ five_hour: {...}, credits: {...} }
  for (const [k, v] of Object.entries(usage)) {
    // 過濾 Anthropic 內部實驗性代號欄位，避免個人版出現多餘額度
    if (String(k).toLowerCase() === 'maple_sundial') continue;
    const w = claudeWindow(k, v);
    if (w) out.push(w);
  }
  // 扁平結構：{ used: 1792, limit: 30000, period_end: ... } 直接長在最外層
  if (!out.length) {
    const w = claudeWindow('額度', usage);
    if (w) out.push(w);
  }
  // extra_usage 與 spend 是同一筆金額的兩種寫法，只留精度較高的 extra_usage
  if (out.some(w => w.key === 'extra_usage')) {
    const i = out.findIndex(w => w.key === 'spend');
    if (i >= 0) out.splice(i, 1);
  }
  return out.map(({ key, ...w }) => w);   // key 只是內部用來去重，不往外傳
}

function parseCodex(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const rl = raw.rate_limit || raw;
  if (!rl || typeof rl !== 'object') return [];
  const toWin = (w, label) => w && typeof w === 'object' && ({
    label,
    used: clampPct(Number.isFinite(Number(w.used_percent)) ? w.used_percent : 0),
    resetAt: validTs(w.reset_at ? Number(w.reset_at) * 1000
      : w.reset_after_seconds ? Date.now() + Number(w.reset_after_seconds) * 1000 : null)
  });
  return [toWin(rl.primary_window, '5 小時額度'), toWin(rl.secondary_window, '每週額度')].filter(Boolean);
}

const fmtWindow = s => !s ? '' : s % 86400 === 0 ? `${s / 86400} 天` : s % 3600 === 0 ? `${s / 3600} 小時` : `${Math.round(s / 60)} 分鐘`;

function parseGrok(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(x => x && typeof x.remainingQueries === 'number' && x.totalQueries > 0)
    .map(x => ({
      label: x.windowSizeSeconds ? `${x.model}（每 ${fmtWindow(x.windowSizeSeconds)}）` : x.model,
      used: clampPct((1 - x.remainingQueries / x.totalQueries) * 100),
      resetAt: validTs(x.waitTimeSeconds ? Date.now() + Number(x.waitTimeSeconds) * 1000 : null)
    }));
}

function parseOllamaApi(j) {
  if (!j || typeof j !== 'object') return [];
  const L = j.limits || {};
  const names = { session: '工作階段額度', weekly: '每週額度', monthly: '每月額度' };
  return Object.entries(names)
    .filter(([k]) => L[k] && typeof L[k].usage === 'number' && Number.isFinite(L[k].usage))
    .map(([k, label]) => ({ label, used: clampPct(L[k].usage * 100), resetAt: null }));
}

// ---------- 類型定義 ----------

const TYPES = {
  claude: {
    label: 'Claude 個人版（Pro / Max）',
    home: 'https://claude.ai/settings/usage',
    loginHome: 'https://claude.ai/',
    fields: [{ key: 'org', label: '組織名稱', placeholder: '可留空；同一帳號有多個組織時才需要' }],
    api: (a, ses) => claudeApi(ses, a),
    page: claudePage,
    parse: parseClaude
  },
  'claude-enterprise': {
    label: 'Claude 企業版（Team / Enterprise）',
    home: 'https://claude.ai/settings/usage',
    loginHome: 'https://claude.ai/',
    note: '用公司信箱或 SSO 單一登入。企業版若沒有設定固定額度，可能讀不到資料。',
    fields: [{ key: 'org', label: '組織名稱', placeholder: '多組織帳號請填公司完整組織名稱' }],
    api: (a, ses) => claudeApi(ses, a),
    page: claudePage,
    parse: parseClaude,
    emptyHint: '已連上 Claude，但組織沒有回傳可辨識的額度。請確認企業用量頁是否顯示上限及所選組織。'
  },
  codex: {
    label: 'ChatGPT / Codex（Plus / Pro / Team）',
    home: 'https://chatgpt.com/codex/settings/usage',
    loginHome: 'https://chatgpt.com/',
    api: (a, ses) => codexApi(ses),
    page: () => inject(codexUsage),
    parse: parseCodex
  },
  grok: {
    label: 'Grok（SuperGrok / X Premium）',
    home: 'https://grok.com',
    experimental: true,
    fields: [{ key: 'models', label: '要查的模型', placeholder: 'grok-4,grok-3（逗號分隔）' }],
    api: (a, ses) => grokApi(ses,
      (a.options.models || 'grok-4,grok-3').split(',').map(s => s.trim()).filter(Boolean)),
    page: a => inject(grokUsage,
      (a.options.models || 'grok-4,grok-3').split(',').map(s => s.trim()).filter(Boolean)),
    parse: parseGrok
  },
  gemini: {
    label: 'Gemini（AGY / Google AI Pro / Ultra）',
    home: 'https://gemini.google.com/u/0/usage',
    // 同一個瀏覽器可以登入多個 Google 帳號，/u/0/ 是第一個、/u/1/ 是第二個，以此類推
    usageUrl: a => `https://gemini.google.com/u/${Number(a.options.gu) || 0}/usage`,
    experimental: true,
    fields: [{ key: 'gu', label: 'Google 帳號順位', placeholder: '0＝第一個登入的帳號，第二個填 1（有裝 AGY 時優先讀 AGY）' }],
    note: '優先讀取本機 Google Antigravity（agy usage --json）的 Gemini Models 剩餘額度與重置時間；'
      + '若未安裝或未登入 AGY，會自動改讀 gemini.google.com 用量頁與 GraphQL。',
    node: geminiAgyNode,
    api: (a, ses) => geminiApi(ses, a),
    page: () => inject(geminiUsage),
    parse: parseGemini,
    reload: true,
    emptyHint: '讀不到 AGY 與 Gemini 網頁額度。請確認已登入 agy（終端機執行 agy usage 測試）或調整 Google 帳號順位。'
  },
  'gemini-cli': {
    label: 'Gemini CLI（本機 Code Assist 額度）',
    home: 'https://gemini.google.com/u/0/usage',
    experimental: true,
    tokenOnly: true,
    note: '讀取本機 Gemini CLI 登入後的 ~/.gemini/oauth_creds.json 並查詢各模型剩餘額度與重置時間。'
      + '若顯示尚未登入或權限過期，請在終端機執行一次 gemini 指令重新授權即可。',
    fields: [
      { key: 'credsPath', label: 'OAuth 憑證檔路徑', placeholder: '可留空，預設讀取 ~/.gemini/oauth_creds.json' },
      { key: 'project', label: 'Google Cloud 專案 ID', placeholder: '可留空，自動向 Code Assist 查詢' }
    ],
    node: geminiCliNode,
    parse: parseGeminiCli,
    emptyHint: '已連上 Code Assist，但目前沒有回傳模型額度資料。請確認已在終端機登入 Gemini CLI。'
  },
  ollama: {
    label: 'Ollama Cloud',
    home: 'https://ollama.com/settings',
    experimental: true,
    note: '本機執行的 Ollama 沒有額度限制，這裡只監控 Ollama Cloud。填 API 金鑰最穩定（ollama.com/settings/keys）。',
    fields: [{ key: 'apiKey', label: 'API 金鑰', placeholder: '可留空，改用網頁登入', secret: true }],
    node: async (a, sec, net) => {
      if (!sec.apiKey) return null; // 沒金鑰 → 改用網頁
      const r = await net.fetch('https://ollama.com/api/usage', { headers: { Authorization: 'Bearer ' + sec.apiKey } });
      if (r.status === 401 || r.status === 403) throw new Error('BAD_TOKEN');
      if (!r.ok) throw new Error('HTTP_' + r.status);
      return parseOllamaApi(await r.json());
    },
    page: () => `(async () => { ${srcOf(scrapeUsage)}\n${ollamaUsage.toString()}\nreturn ollamaUsage(); })()` +
      '.catch(e => ({ __error: String(e && e.message || e) }))',
    parse: raw => !raw || typeof raw !== 'object' ? []
      : raw.api ? parseOllamaApi(raw.api) : (Array.isArray(raw.scrape) ? raw.scrape : []),
    reload: true
  },
  copilot: {
    label: 'GitHub Copilot',
    home: 'https://github.com/settings/personal-access-tokens/new',
    experimental: true,
    tokenOnly: true,
    note: '在 GitHub 建立 Fine-grained Token，帳號權限給「Plan：唯讀」。',
    fields: [
      { key: 'username', label: 'GitHub 使用者名稱', required: true },
      { key: 'token', label: 'Fine-grained Token', secret: true, required: true },
      { key: 'monthlyQuota', label: '每月進階請求額度', placeholder: '300（Pro）／1500（Pro+）' }
    ],
    node: async (a, sec, net) => {
      const user = (a.options.username || '').trim();
      if (!user || !sec.token) throw new Error('NEED_SETUP');
      const r = await net.fetch(
        `https://api.github.com/users/${encodeURIComponent(user)}/settings/billing/premium_request/usage`,
        { headers: { Authorization: 'Bearer ' + sec.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
      if ([401, 403, 404].includes(r.status)) throw new Error('BAD_TOKEN');
      if (!r.ok) throw new Error('HTTP_' + r.status);
      const items = (await r.json()).usageItems || [];
      const used = items.reduce((s, x) => s + (Number(x.grossQuantity) || 0), 0);
      const apiLimit = Math.max(0, ...items.map(x => Number(x.limit) || 0));
      const quota = apiLimit || Number(a.options.monthlyQuota) || 300;
      const now = new Date();
      return [{
        label: '每月進階請求',
        used: Math.min(100, used / quota * 100),
        resetAt: Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
      }];
    }
  },
  custom: {
    label: '其他服務（自訂用量頁面）',
    experimental: true,
    note: '適用 Perplexity、Cursor、Mistral 等有「用量頁面」的服務：填入顯示百分比的那一頁。',
    fields: [{ key: 'url', label: '用量頁面網址', required: true, placeholder: 'https://…' }],
    home: null, // 用帳號裡填的網址
    page: () => inject(scrapeUsage),
    parse: raw => Array.isArray(raw) ? raw : [],
    reload: true
  }
};

// 給設定視窗用的（不含函式）
function publicTypes() {
  return Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, {
    label: t.label, note: t.note || '', experimental: !!t.experimental,
    tokenOnly: !!t.tokenOnly, fields: t.fields || []
  }]));
}

module.exports = {
  TYPES, publicTypes, scrapeUsage,
  parseClaude, parseCodex, parseGrok, parseOllamaApi,
  parseGemini, parseGeminiCli, parseAgyUsage, geminiAgyNode,
  parseScrapedLines, parseResetText, extractGeminiPoolsFromText
};
