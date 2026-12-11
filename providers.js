// =============================================================
//  各家服務的讀取方式（新增或修改服務都在這個檔案）
//
//  每種類型可以有：
//    label      顯示名稱
//    home       登入時開啟的網址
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

// ---------- 在網頁裡執行的函式（會被轉成文字注入頁面，所以必須自給自足） ----------

async function claudeUsage(orgWanted) {
  const want = (orgWanted || '').trim().toLowerCase();
  const o = await fetch('/api/organizations', { credentials: 'include' });
  if (!o.ok) throw new Error('NOT_LOGGED_IN');
  const orgs = await o.json();
  if (!Array.isArray(orgs) || !orgs.length) throw new Error('NO_ORG');
  const chat = orgs.filter(x => (x.capabilities || []).includes('chat'));
  let pool = chat.length ? chat : orgs;
  // 有填組織名稱就只看符合的；否則全部都試
  if (want) {
    const m = pool.filter(x => (x.name || '').toLowerCase().includes(want));
    if (m.length) pool = m;
  }
  // 一個帳號可能同時屬於個人與公司組織，而且兩邊都有 chat 權限。
  // 以前只取 pool[0]，若第一個組織的 /usage 全是 null 就什麼都讀不到，
  // 所以改成逐一嘗試，取第一個真的有資料的組織。
  let fallback = null, lastStatus = 0;
  for (const org of pool.slice(0, 5)) {
    const r = await fetch('/api/organizations/' + org.uuid + '/usage', { credentials: 'include' });
    lastStatus = r.status;
    if (!r.ok) continue;
    let usage = null;
    try { usage = await r.json(); } catch { continue; }
    const hasData = usage && Object.values(usage).some(
      v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length
    );
    if (hasData) return { usage, org: org.name };
    if (!fallback) fallback = { usage, org: org.name };
  }
  if (fallback) return fallback;          // 全部都空，交給 parse 回報 EMPTY
  throw new Error('HTTP_' + lastStatus);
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

async function claudeApi(ses, orgWanted) {
  const B = 'https://claude.ai';
  const want = (orgWanted || '').trim().toLowerCase();
  const o = await sessionFetch(ses, B, '/api/organizations');
  if (!o.ok) throw new Error('NOT_LOGGED_IN');
  const orgs = await o.json();
  if (!Array.isArray(orgs) || !orgs.length) throw new Error('NO_ORG');
  const chat = orgs.filter(x => (x.capabilities || []).includes('chat'));
  let pool = chat.length ? chat : orgs;
  if (want) {
    const m = pool.filter(x => (x.name || '').toLowerCase().includes(want));
    if (m.length) pool = m;
  }
  let fallback = null, lastStatus = 0;
  for (const org of pool.slice(0, 5)) {
    const r = await sessionFetch(ses, B, '/api/organizations/' + org.uuid + '/usage');
    lastStatus = r.status;
    if (!r.ok) continue;
    let usage = null;
    try { usage = await r.json(); } catch { continue; }
    const hasData = usage && Object.values(usage).some(
      v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length
    );
    if (hasData) return { usage, org: org.name };
    if (!fallback) fallback = { usage, org: org.name };
  }
  if (fallback) return fallback;
  throw new Error('HTTP_' + lastStatus);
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
    if (r.status === 401 || r.status === 403) throw new Error('NOT_LOGGED_IN');
    if (!r.ok) continue;
    out.push({ model: m, ...(await r.json()) });
  }
  if (!out.length) throw new Error('EMPTY');
  return out;
}

async function codexUsage() {
  const s = await fetch('/api/auth/session', { credentials: 'include' }).then(r => r.json());
  if (!s || !s.accessToken) throw new Error('NOT_LOGGED_IN');
  const h = { Authorization: 'Bearer ' + s.accessToken };
  if (s.account && s.account.id) h['ChatGPT-Account-Id'] = s.account.id;
  const r = await fetch('/backend-api/wham/usage', { headers: h, credentials: 'include' });
  if (!r.ok) throw new Error('HTTP_' + r.status);
  return r.json();
}

async function grokUsage(models) {
  const out = [];
  for (const m of models) {
    const r = await fetch('/rest/rate-limits', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestKind: 'DEFAULT', modelName: m })
    });
    if (r.status === 401 || r.status === 403) throw new Error('NOT_LOGGED_IN');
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

// Gemini 的用量頁是 Angular 應用，在隱藏／背景視窗裡常常不會把介面畫出來。
// 但伺服器已經把資料以 GraphQL 串流的形式預先塞在 HTML 裡（window.__BG3_DATA__ 之後的
// {"events":[...]} 區塊），直接解析那段比等它渲染可靠得多。
// 讀不到的話再退回讀畫面文字。
async function geminiUsage() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const deepText = DEEP_TEXT_PLACEHOLDER;

  const pools = () => {
    // 內層 JSON 被轉義過一層（\" ），先還原再比對
    const raw = document.documentElement.innerHTML;
    const text = raw.indexOf('poolType') < 0 ? '' : raw.replace(/\\"/g, '"');
    if (!text) return [];
    const out = [];
    const re = /"poolType"\s*:\s*"([A-Z0-9_]+)"([\s\S]{0,500}?)(?="poolType"|$)/g;
    let m;
    while ((m = re.exec(text))) {
      const [, type, body] = m;
      const pct = body.match(/"percentageUsed"\s*:\s*([\d.]+)/);
      if (!pct) continue;                       // 另一份只有 remainingCredits，跳過
      const at = body.match(/"windowRefreshesAt"\s*:\s*"([^"]+)"/);
      const left = body.match(/"remainingCredits"\s*:\s*"?([\d.]+)"?/);
      if (!out.some(o => o.type === type)) {
        out.push({ type, used: Number(pct[1]), resetAt: at ? at[1] : null, left: left ? Number(left[1]) : null });
      }
    }
    // 剩餘點數在另一個區塊，補進來
    const cre = /"poolType"\s*:\s*"([A-Z0-9_]+)"\s*,\s*"remainingCredits"\s*:\s*"?([\d.]+)"?/g;
    while ((m = cre.exec(text))) {
      const hit = out.find(o => o.type === m[1]);
      if (hit && hit.left == null) hit.left = Number(m[2]);
    }
    return out;
  };

  for (let i = 0; i < 12; i++) {
    const p = pools();
    if (p.length) return { pools: p };
    await sleep(800);
  }
  // 資料區塊找不到：退回讀畫面文字（頁面若真的有渲染就讀得到）
  if (/(sign-?in|log-?in|accounts\.google\.com|\/auth\b)/i.test(location.href)) throw new Error('NOT_LOGGED_IN');
  if (/gemini\.google\.com/.test(location.href) && !/\/usage\b/.test(location.href)) {
    throw new Error('這個 Google 帳號還看不到 Gemini 用量頁（被導回首頁）。Google 是分批開放的；'
      + '若你有多個 Google 帳號，請在設定裡調整「Google 帳號順位」。');
  }
  const lines = deepText();
  if (!lines.length) throw new Error('頁面沒有資料，也沒有文字可讀');
  return { lines };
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
  if (typeof v.utilization === 'number') return { key, label, used: v.utilization, resetAt };
  for (const k of ['used_percent', 'percent_used', 'percentage', 'percent']) {
    if (typeof v[k] === 'number') return { key, label, used: v[k], resetAt };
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

const GEMINI_LABEL = {
  GXU_FIVE_HOURLY: '5 小時額度', GXU_WEEKLY: '每週額度',
  GXU_DAILY: '每日額度', GXU_MONTHLY: '每月額度'
};
function parseGemini(raw) {
  if (!raw || typeof raw !== 'object') return [];
  if (Array.isArray(raw.lines)) return [];          // 退回文字模式時交給通用解析（這裡不再處理）
  if (!Array.isArray(raw.pools)) return [];
  return raw.pools.map(p => ({
    label: (GEMINI_LABEL[p.type] || p.type.replace(/^GXU_/, '').replace(/_/g, ' '))
      + (p.left != null ? `（剩 ${p.left.toLocaleString('en-US')} 點）` : ''),
    used: Math.max(0, Math.min(100, p.used)),
    resetAt: p.resetAt ? new Date(p.resetAt).getTime() : null
  })).filter(w => isFinite(w.used));
}

function parseClaude(raw) {
  const usage = (raw && raw.usage) || raw || {};
  const out = [];
  // 巢狀結構：{ five_hour: {...}, credits: {...} }
  for (const [k, v] of Object.entries(usage)) {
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
  const toWin = (w, label) => w && ({
    label,
    used: w.used_percent ?? 0,
    resetAt: w.reset_at ? w.reset_at * 1000
      : w.reset_after_seconds ? Date.now() + w.reset_after_seconds * 1000 : null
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
      used: (1 - x.remainingQueries / x.totalQueries) * 100,
      resetAt: x.waitTimeSeconds ? Date.now() + x.waitTimeSeconds * 1000 : null
    }));
}

function parseOllamaApi(j) {
  if (!j || typeof j !== 'object') return [];
  const L = j.limits || {};
  const names = { session: '工作階段額度', weekly: '每週額度', monthly: '每月額度' };
  return Object.entries(names)
    .filter(([k]) => L[k] && typeof L[k].usage === 'number')
    .map(([k, label]) => ({ label, used: L[k].usage * 100, resetAt: null }));
}

// ---------- 類型定義 ----------

const TYPES = {
  claude: {
    label: 'Claude 個人版（Pro / Max）',
    home: 'https://claude.ai/settings/usage',
    fields: [{ key: 'org', label: '組織名稱', placeholder: '可留空；同一帳號有多個組織時才需要' }],
    api: (a, ses) => claudeApi(ses, a.options.org || ''),
    page: a => inject(claudeUsage, a.options.org || ''),
    parse: parseClaude
  },
  'claude-enterprise': {
    label: 'Claude 企業版（Team / Enterprise）',
    home: 'https://claude.ai/settings/usage',
    note: '用公司信箱或 SSO 單一登入。企業版若沒有設定固定額度，可能讀不到資料。',
    fields: [{ key: 'org', label: '組織名稱', placeholder: '可留空；填公司名稱的一部分即可' }],
    api: (a, ses) => claudeApi(ses, a.options.org || ''),
    page: a => inject(claudeUsage, a.options.org || ''),
    parse: parseClaude,
    emptyHint: '這個組織的額度欄位全是空的。按「診斷」可匯出網站的原始回應確認。'
  },
  codex: {
    label: 'ChatGPT / Codex（Plus / Pro / Team）',
    home: 'https://chatgpt.com/codex/settings/usage',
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
    label: 'Gemini（Google AI Pro / Ultra）',
    home: 'https://gemini.google.com/u/0/usage',
    // 同一個瀏覽器可以登入多個 Google 帳號，/u/0/ 是第一個、/u/1/ 是第二個，以此類推
    usageUrl: a => `https://gemini.google.com/u/${Number(a.options.gu) || 0}/usage`,
    experimental: true,
    fields: [{ key: 'gu', label: 'Google 帳號順位', placeholder: '0＝第一個登入的帳號，第二個填 1' }],
    note: '直接解析 gemini.google.com/u/<順位>/usage 預先載入的用量資料。這頁 Google 是分批開放的，'
      + '帳號還沒拿到就會被導回 Gemini 首頁，這時讀不到額度不是程式的問題。'
      + '登入多個 Google 帳號時，請填對「帳號順位」。',
    page: () => inject(geminiUsage),
    parse: parseGemini,
    reload: true,
    emptyHint: '頁面裡找不到用量資料。這頁 Google 是分批開放的，帳號還沒拿到就讀不到。'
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

module.exports = { TYPES, publicTypes, scrapeUsage, parseClaude, parseCodex, parseGrok, parseOllamaApi };
