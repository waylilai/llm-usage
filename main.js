// =============================================================
//  LLM 能量站 — Electron 主程式
//  負責：帳號清單、背景讀取用量、桌面小窗、系統匣、本地網頁版伺服器、通知
//  各家服務怎麼讀取，請看 providers.js
// =============================================================
const {
  app, BrowserWindow, ipcMain, Tray, Menu, nativeImage,
  shell, screen, Notification, safeStorage, session, net, globalShortcut, dialog, powerMonitor, clipboard
} = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
// 把編譯好的 JS 存起來，下次啟動少編譯一次（Node 22+ 才有；沒有就略過）
try { require('module').enableCompileCache?.(path.join(app.getPath('userData'), 'code-cache')); } catch { /* 略過 */ }
const storage = require('./storage');
const redact = require('./privacy');
const { TYPES, publicTypes } = require('./providers');
const createMonitors = require('./monitors');
const createInsights = require('./insights');
const Workspaces = require('./web/workspaces');
const createDock = require('./widget-dock');
// ---- 收合診斷紀錄：預設關閉。要查收合跑版時，用 set LLM_DOCK_TRACE=1 再啟動 ----
// 紀錄寫在使用者資料夾（%APPDATA%），不寫程式資料夾；打包後程式資料夾是唯讀的 asar
const DOCK_TRACE_ON = process.env?.LLM_DOCK_TRACE === '1';
let DOCK_TRACE = null;
function dockTrace(src, data) {
  if (!DOCK_TRACE_ON) return;
  try {
    DOCK_TRACE ||= path.join(app.getPath('userData'), 'dock-trace.log');
    if (fs.existsSync(DOCK_TRACE) && fs.statSync(DOCK_TRACE).size > 400 * 1024) fs.renameSync(DOCK_TRACE, DOCK_TRACE + '.old');
    fs.appendFileSync(DOCK_TRACE, JSON.stringify({ t: Date.now(), src, ...data }) + '\n');
  } catch {}
}
const createAgents = require('./agents');
const createTokenUsage = require('./token-usage');
const claudeHooks = require('./hooks-installer');
// hooks 狀態要讀並解析 ~/.claude/settings.json；網頁每 5 秒輪詢 /api/agents，快取 30 秒就夠
let hooksStatusCache = null;
const hooksStatus = () => {
  if (!hooksStatusCache || Date.now() - hooksStatusCache.at > 30000) hooksStatusCache = { at: Date.now(), v: claudeHooks.status() };
  return hooksStatusCache.v;
};
// ---- AI 員工（Claude Code／Codex 即時狀態）與本機 token 用量 ----
const createAgentLog = require('./agent-log');
const reportLib = require('./report');
let agentLog = null;                      // 回放用事件日誌（app ready 後才知道放哪）
const agents = createAgents({
  onEvent: rec => { if (agentLog) agentLog.append(rec); },
  onWaiting: info => { if (insights) insights.agentWaiting(info); }   // 進入「等你批准」→ 走通知出口（安靜時段、情境靜音都適用）
});
let tokenUsage = null;                    // app ready 之後才知道快取放哪裡
const TOKEN_SCAN_MS = 30 * 1000;

// ---------- 可調整的設定 ----------
const REFRESH_MS = 60 * 1000;             // 多久抓一次用量
const WEB_PORT = 3939;
const questions = require('./agent-questions')({port:WEB_PORT});                    // 網頁版網址：http://127.0.0.1:3939
const FETCH_TIMEOUT_MS = 30 * 1000;       // 單次抓取逾時
const WORKER_MAX_AGE_MS = 30 * 60 * 1000; // 背景頁面多久重新載入一次

const VERSION = require('./package.json').version;

// 視窗還活著嗎？（關掉的視窗再呼叫任何方法都會出現「Object has been destroyed」）
const alive = w => !!w && !w.isDestroyed();

// 萬一還有沒想到的錯誤：寫進記錄檔，不要跳出錯誤視窗中斷使用
function logError(e) {
  try {
    const line = `[${new Date().toISOString()}] v${VERSION} ${e && e.stack || e}\n`;
    fs.appendFileSync(path.join(app.getPath('userData'), 'error.log'), line, 'utf8');
  } catch { /* 忽略 */ }
  console.error(e);
}
process.on('uncaughtException', logError);
process.on('unhandledRejection', logError);

// 去掉 User-Agent 裡的 Electron 與產品名稱字樣，減少被網站當成機器人的機會
const cleanUA = ua => String(ua || '')
  .replace(/\s(Electron|llm-usage-widget)\/\S+/g, '')
  .replace(/ Electron\/[\d.]+/g, '')
  .replace(/\(KHTML, like Gecko\)[\s\S]*?(?=Chrome\/)/, '(KHTML, like Gecko) ');
app.userAgentFallback = cleanUA(app.userAgentFallback);

// ---------- 帳號清單（存在 %APPDATA%\llm-usage-widget\accounts.json） ----------
const DEFAULT_ACCOUNTS = [
  { id: 'claude', type: 'claude', name: 'Claude 個人版', options: {}, secrets: {} },
  { id: 'codex', type: 'codex', name: 'Codex', options: {}, secrets: {} }
];
// 舊版的登入資料放在這兩個分區，保留下來就不用重新登入
const LEGACY_PARTITION = { claude: 'persist:claude', codex: 'persist:chatgpt' };
const partitionOf = a => LEGACY_PARTITION[a.id] || `persist:acct-${a.id}`;

let accounts = [];
const accountsFile = () => path.join(app.getPath('userData'), 'accounts.json');

async function loadAccounts() {
  try {
    const list = storage.read(accountsFile(), DEFAULT_ACCOUNTS, Array.isArray);
    accounts = await Promise.all(list.filter(a => a && TYPES[a.type]).map(async a => {
      const options = { ...a.options };
      if (options.urlEnc) options.url = await decrypt(options.urlEnc);
      return { ...a, options };
    }));
  } catch {
    accounts = JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
  }
}
function releaseTemp(v) {
  if (typeof v === 'string' && v.startsWith('temp:')) volatileSecrets.delete(v);
}
function serializeAccounts(entries) {
  return Promise.all(entries.map(async a => {
    const options = { ...(a.options || {}) };
    if (options.url) {
      if (a.temporarySecrets) {
        if (!options.urlEnc || !options.urlEnc.startsWith('temp:')) {
          releaseTemp(options.urlEnc);
          a.options.urlEnc = await encrypt(options.url, true);
        }
        delete options.urlEnc;
      } else {
        if (!options.urlEnc || options.urlEnc.startsWith('temp:')) {
          const prev = options.urlEnc;
          options.urlEnc = await encrypt(options.url, false);
          a.options.urlEnc = options.urlEnc;
          releaseTemp(prev);
        }
      }
      delete options.url;
    } else if (a.temporarySecrets) {
      delete options.urlEnc;
    }
    const secrets = {};
    for (const [key, value] of Object.entries(a.secrets || {})) {
      if (typeof value !== 'string' || !value) continue;
      if (value.startsWith('raw:')) {
        const encVal = await encrypt(value.slice(4), a.temporarySecrets);
        a.secrets[key] = encVal;
        if (!a.temporarySecrets) secrets[key] = encVal;
      } else if (value.startsWith('temp:')) {
        if (a.temporarySecrets) continue; // 暫存憑證不寫入磁碟
        const plain = await decrypt(value);
        if (!plain) throw new Error('無法讀取暫存憑證，請重新填寫或清除');
        const encVal = await encrypt(plain, false);
        a.secrets[key] = encVal;
        releaseTemp(value);
        secrets[key] = encVal;
      } else if (a.temporarySecrets) {
        const plain = await decrypt(value);
        if (plain) a.secrets[key] = await encrypt(plain, true);
      } else {
        secrets[key] = value;
      }
    }
    return { ...a, options, secrets };
  }));
}
async function saveAccounts(next) {
  storage.write(accountsFile(), await serializeAccounts(next));
  accounts = next;
}

// Token / API 金鑰用 Windows 的資料保護加密後才存檔
const volatileSecrets = new Map();
async function encryptionAvailable() {
  try { return await safeStorage.isAsyncEncryptionAvailable(); }
  catch { return false; }
}
const encrypt = async (v, temporary = false) => {
  if (temporary) { const key = 'temp:' + crypto.randomUUID(); volatileSecrets.set(key, v); return key; }
  if (!await encryptionAvailable()) throw new Error('系統加密不可用，未儲存憑證。請修復 Windows 加密後重試。');
  const encrypted = await safeStorage.encryptStringAsync(v);
  return 'enc:' + encrypted.toString('base64');
};
const decrypt = async v => {
  if (typeof v !== 'string' || !v) return '';
  if (v.startsWith('temp:')) return volatileSecrets.get(v) || '';
  try {
    if (v.startsWith('enc:')) {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(v.slice(4), 'base64'));
      return result;
    }
    if (v.startsWith('raw:')) return v.slice(4);
  } catch { /* 換了電腦就解不開 */ }
  return '';
};
const secretsOf = async a => Object.fromEntries(await Promise.all(
  Object.entries(a.secrets || {}).map(async ([k, v]) => [k, await decrypt(v)])
));

// 給設定視窗看的版本：不含密碼本身，只告訴它「有沒有設定」
const publicAccount = async a => ({
  id: a.id, type: a.type, name: a.name, favorite: !!a.favorite, monthlyCost: a.monthlyCost || 0, currency: a.currency || 'TWD', temporarySecrets: !!a.temporarySecrets, options: a.options || {},
  secretsSet: Object.fromEntries(Object.entries(await secretsOf(a)).map(([k, v]) => [k, !!v]))
});

// ---------- 狀態 ----------
let widget = null;
let widgetDock = null;
let dockProfileKey = '';
let tray = null;
let manager = null;
let monitorWin = null;
let settingsWin = null;
let insights = null;      // 歷史、預測、告警、Teams（見 insights.js）
let monitors = null;      // API 監控（見 monitors.js）
let lastMonitors = [];
let lastResults = [];
let refreshing = null;
const workers = {};      // 帳號 id -> { win, born }
const loginWins = new Map();
let webServer = null;
let refreshTimer = null;
let scheduleRefresh = () => {};
const configStreams = new Set();
let lastWebConfig = '';
function publishWebConfig(cfg) {
  if (!insights) return;
  const data = JSON.stringify(cfg || insights.publicSettings());
  if (data === lastWebConfig) return;
  lastWebConfig = data;
  for (const res of configStreams) {
    try { if (res.destroyed) configStreams.delete(res); else res.write('data: ' + data + '\n\n'); }
    catch { configStreams.delete(res); }
  }
}

// ---------- 小窗 ----------
function createWidget() {
  const { workArea } = screen.getPrimaryDisplay();
  const W = 360, H = Math.min(760, workArea.height - 24);
  const savedWindow = storage.read(path.join(app.getPath('userData'), 'window.json'), {}, x => x && typeof x === 'object' && !Array.isArray(x));
  const hasX = Number.isFinite(savedWindow.x), hasY = Number.isFinite(savedWindow.y), hasH = Number.isFinite(savedWindow.height);
  const probeBounds = { x: Math.round(hasX ? savedWindow.x : workArea.x), y: Math.round(hasY ? savedWindow.y : workArea.y), width: W, height: Math.round(hasH ? savedWindow.height : H) };
  const area = screen.getDisplayMatching(probeBounds).workArea;
  const height = Math.round(Math.min(Math.max(420, hasH ? savedWindow.height : H), area.height));
  const width = Math.round(Math.min(W, area.width));
  const bounds = {
    x: Math.round(Math.max(area.x, Math.min(hasX ? savedWindow.x : area.x + area.width - width - 12, area.x + area.width - width))),
    y: Math.round(Math.max(area.y, Math.min(hasY ? savedWindow.y : area.y + area.height - height - 12, area.y + area.height - height))),
    width, height
  };
  widget = new BrowserWindow({
    width, height,
    minWidth: width, maxWidth: width, minHeight: Math.min(420, area.height),
    ...bounds, frame: false, transparent: true, alwaysOnTop: savedWindow.top !== false,
    resizable: true, skipTaskbar: true, hasShadow: false,
    icon: path.join(__dirname, 'assets/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  widgetDock = createDock({ window: widget, screen, bounds, collapsed: !!savedWindow.collapsed,
    persist: value => { try { storage.write(path.join(app.getPath('userData'), 'window.json'), value); } catch (e) { logError(e); } },
    publish: value => { if (alive(widget)) widget.webContents.send('dock-update', value); },
    repaint: () => { if (alive(widget)) widget.webContents.invalidate(); },
    trace: (ev, data) => dockTrace('main', { ev, ...data })
  });
  dockProfileKey = ''; applyWorkspace();
  widget.loadFile(path.join(__dirname, 'widget/index.html'));
  widget.on('closed', () => { widgetDock = null; widget = null; dockProfileKey = ''; });
}

// ---------- 抓取 ----------
const usageUrlOf = a => {
  const t = TYPES[a.type];
  if (typeof t.usageUrl === 'function') return t.usageUrl(a);   // 網址要吃帳號設定時用
  return t.usageUrl || t.home || a.options.url;
};

function waitLoaded(w) {
  if (!alive(w)) return Promise.reject(new Error('NETWORK'));
  if (!w.webContents.isLoading()) {
    return w.__failed ? Promise.reject(new Error('NETWORK')) : Promise.resolve();
  }
  return withTimeout(new Promise((resolve, reject) => {
    const onClosed = () => reject(new Error('NETWORK')); // 讀到一半被關掉（例如剛好在登入）
    w.once('closed', onClosed);
    w.webContents.once('did-stop-loading', () => {
      w.removeListener('closed', onClosed);
      w.__failed ? reject(new Error('NETWORK')) : resolve();
    });
  }), FETCH_TIMEOUT_MS);
}

function destroyWorker(id) {
  const cur = workers[id];
  delete workers[id];
  if (cur && alive(cur.win)) cur.win.destroy();
}

function trackFailure(win) {
  win.webContents.on('did-start-loading', () => { win.__failed = false; });
  win.webContents.on('did-fail-load', (_e, code, _desc, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) win.__failed = true; // -3 = 被新的導向取消，不算失敗
  });
}

async function getWorker(a) {
  const t = TYPES[a.type];
  const cur = workers[a.id];
  if (cur && alive(cur.win) && !cur.win.__failed && Date.now() - cur.born < WORKER_MAX_AGE_MS) {
    try {
      if (t.reload) cur.win.webContents.reload();
      await waitLoaded(cur.win);
      return cur.win;
    } catch (e) {
      destroyWorker(a.id);
      throw e;
    }
  }
  destroyWorker(a.id);
  const win = new BrowserWindow({
    show: false,
    width: 1280, height: 900,          // 給桌機版的尺寸，免得網站回傳窄螢幕版面
    webPreferences: {
      partition: partitionOf(a),
      // 隱藏視窗會被 Chromium 節流：requestAnimationFrame 停掉、計時器降速。
      // Gemini 這類單頁應用靠它們把畫面畫出來，不關掉節流就會讀到一片空白。
      backgroundThrottling: false
    }
  });
  win.webContents.setUserAgent(cleanUA(win.webContents.getUserAgent()));
  trackFailure(win);
  win.loadURL(usageUrlOf(a)).catch(() => { /* 由 did-fail-load 處理 */ });
  workers[a.id] = { win, born: Date.now() };
  try {
    await waitLoaded(win);
    return win;
  } catch (e) {
    destroyWorker(a.id);
    throw e;
  }
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('TIMEOUT')), ms); })]).finally(() => clearTimeout(timer));
}

const ERROR_TEXT = {
  NOT_LOGGED_IN: '尚未登入',
  NO_ORG: '找不到帳戶資料',
  TIMEOUT: '連線逾時',
  NEED_SETUP: '需要先完成設定',
  BAD_TOKEN: 'Token 或 API 金鑰無效、權限不足',
  ORG_MISMATCH: '登入成功，但找不到指定的 Claude 組織。請核對組織名稱或登入帳號。',
  ORG_AMBIGUOUS: '找到多個 Claude 組織，請在帳號設定填寫完整企業組織名稱。',
  ORG_DENIED: 'Claude 拒絕讀取該組織的用量（403），請確認使用者權限。',
  EMPTY: '沒有讀到額度資料',
  NO_URL: '還沒填用量頁面網址',
  NETWORK: '無法連線到網站，請檢查網路'
};

async function fetchAccount(a) {
  const t = TYPES[a.type];
  const base = { id: a.id, name: a.name, type: a.type, favorite: !!a.favorite, monthlyCost: a.monthlyCost || 0, currency: a.currency || 'TWD', updated: Date.now() }; 
  const fail = (code, extra) => {
    let msg = extra || ERROR_TEXT[code];
    if (!msg && code) {
      if (code.startsWith('HTTP_')) msg = `讀取失敗（${code.slice(5)}，網站 API 可能已變更）`;
      else if (!/^[A-Z0-9_]+$/.test(code)) msg = code;
      else msg = '讀取失敗';
    }
    if (!extra && a.type === 'gemini-cli') {
      if (code === 'NEED_SETUP') msg = '找不到本機 ~/.gemini/oauth_creds.json，請先執行 gemini 登入或在帳號設定填寫憑證路徑';
      else if (code === 'NOT_LOGGED_IN') msg = 'Gemini CLI 憑證已過期或未授權，請在終端機執行一次 gemini 重新登入';
    }
    return {
      ...base, ok: false, code,
      needsSetup: code === 'NEED_SETUP' || code === 'BAD_TOKEN' || code === 'NO_URL',
      error: msg || '讀取失敗'
    };
  };
  try {
    let windows = null;
    if (t.node) windows = await withTimeout(t.node(a, await secretsOf(a), net), FETCH_TIMEOUT_MS);

    // 先試 api 模式：用該帳號分區的 cookie 在主程序直接打，不開隱藏網頁。
    // 只有被 Cloudflare 擋下（CF_BLOCK）才退回開網頁的做法。
    if (!windows && t.api) {
      try {
        const raw = await withTimeout(t.api(a, session.fromPartition(partitionOf(a))), FETCH_TIMEOUT_MS);
        windows = t.parse(raw, a);
        if (windows && windows.length) { pageFetchAt.delete(a.id); destroyWorker(a.id); }
      } catch (e) {
        if (e.message !== 'CF_BLOCK' || !t.page) throw e;
      }
    }

    if (!windows && t.page) {
      if (!usageUrlOf(a)) return fail('NO_URL');
      pageFetchAt.set(a.id, Date.now());
      try {
        const w = await getWorker(a);
        if (!alive(w)) throw new Error('NETWORK');
            // 平常讓隱藏的頁面被節流（省 CPU）；只有讀取當下才關掉節流，單頁應用才畫得出來
        if (w.__throttled) {
          try { w.webContents.setBackgroundThrottling(false); } catch { /* 忽略 */ }
          w.__throttled = false;
          await new Promise(r => setTimeout(r, 400));          // 讓頁面把這段時間欠的畫面補畫出來再讀
        }
        const run = () => withTimeout(w.webContents.executeJavaScript(t.page(a), true), FETCH_TIMEOUT_MS);
        let raw = await run();
        // 單頁應用（Gemini 之類）對「看不見的視窗」可能整個不繪製。
        // 第一次讀到空白時，把視窗搬到螢幕外真的顯示一次，讓它以為自己可見，再讀一遍。
        // 沒登入、或被導回首頁這類「再讀一次也不會變」的情況就不重試，免得每分鐘白跑兩輪
        const pointless = raw && raw.__error && /NOT_LOGGED_IN|NO_ORG|ORG_MISMATCH|ORG_AMBIGUOUS|ORG_DENIED|導回首頁/.test(raw.__error);
        if (!pointless && (!raw || raw.__error || !(t.parse(raw, a) || []).length)) {
          if (alive(w) && !w.isVisible()) {
            try {
              w.setPosition(-32000, -32000);
              w.setSkipTaskbar(true);
              w.showInactive();
              raw = await run();
            } finally { if (alive(w)) w.hide(); }
          }
        }
        if (raw && raw.__error) return fail(raw.__error);
        windows = t.parse(raw, a);
      } finally {
        // 這幾類每次讀取都會重新載入頁面，常駐沒有好處 → 讀完就關，平常不佔記憶體
        // 抓取間隔 3 分鐘以上時，常駐的頁面也在兩次讀取之間關掉（每次重載的成本遠小於一直佔著 100～200 MB）
        const idleLong = ((insights && insights.settings().usageRefreshSec) || 60) >= 180;
        const cur = workers[a.id];
        if (t.reload || idleLong) destroyWorker(a.id);
        else if (cur && alive(cur.win)) { try { cur.win.webContents.setBackgroundThrottling(true); cur.win.__throttled = true; } catch { /* 忽略 */ } }
      }
    }
    windows = (windows || []).filter(w => w && typeof w.used === 'number' && isFinite(w.used));
    if (!windows.length) return fail('EMPTY', t.emptyHint);
    const refreshMs = pageFetchAt.has(a.id) && t.reload ? PAGE_REFRESH_MIN_MS : undefined;   // 讓畫面照這個間隔判斷「資料過期」
    return { ...base, ok: true, windows, lastSuccess: Date.now(), refreshMs };
  } catch (e) {
    return fail(e.message);
  }
}

// 每個視窗上次收到的設定：設定沒變就不再送 config-update。
// 原本每抓完一個帳號就連設定一起送，小工具會把整個畫面多畫一次（設定其實沒變）
const sentConfig = new WeakMap();
function broadcast() {
  const cfg = insights ? insights.publicSettings() : null;      // 只算一次，不要每個視窗各算一遍
  const sig = cfg ? JSON.stringify(cfg) : '';
  for (const w of [widget, manager, settingsWin, monitorWin]) {
    if (!alive(w)) continue;
    w.webContents.send('usage-update', lastResults);
    if (cfg && sentConfig.get(w.webContents) !== sig) { w.webContents.send('config-update', cfg); sentConfig.set(w.webContents, sig); }
  }
  publishWebConfig(cfg);
}

function broadcastMonitors(list) {
  lastMonitors = list;
  updateTrayTip();
  for (const w of [widget, monitorWin]) {
    if (alive(w)) w.webContents.send('monitors-update', list);
  }
}

const retryState = new Map();
const accountInFlight = new Map();
const pageFetchAt = new Map();            // 帳號 id -> 上次用隱藏網頁讀取的時間
const accountEpoch = new Map();
const epochOf = id => accountEpoch.get(id) || 0;
const bumpEpoch = id => accountEpoch.set(id, epochOf(id) + 1);
const PAGE_REFRESH_MIN_MS = 5 * 60 * 1000;
function refreshOne(a, force = false) {
  const active = accountInFlight.get(a.id);
  const ep = epochOf(a.id);
  if (active) return (active.account === a && active.epoch === ep) ? active.promise : active.promise.then(() => refreshOne(a, force));
  const promise = runAccountRefresh(a, force, ep).finally(() => {
    if (accountInFlight.get(a.id)?.promise === promise) accountInFlight.delete(a.id);
  });
  accountInFlight.set(a.id, { account: a, epoch: ep, promise });
  return promise;
}
async function runAccountRefresh(a, force = false, ep = epochOf(a.id)) {
  if (!accounts.includes(a) || epochOf(a.id) !== ep) return;
  const retry = retryState.get(a.id);
  if (!force && retry && retry.next > Date.now()) return;
  // 每次都要重開隱藏網頁讀取的帳號（Gemini、自訂網址、沒填金鑰的 Ollama）：自動抓取最多每 5 分鐘一次。
  // 每次重開都是一個新的 100～200 MB 頁面，從頭載入整個網站；手動按「重新整理」不受限制
  const t = TYPES[a.type];
  if (!force && t && t.reload && Date.now() - (pageFetchAt.get(a.id) || 0) < PAGE_REFRESH_MIN_MS) return;
  const result = await fetchAccount(a);
  if (!accounts.includes(a) || epochOf(a.id) !== ep) return;
  const old = lastResults.find(x => x.id === a.id);
  if (!result.ok) {
    result.lastSuccess = old && old.lastSuccess || null;
    result.lastKnownWindows = old && (old.windows || old.lastKnownWindows) || [];
    const failures = (retry && retry.failures || 0) + 1;
    retryState.set(a.id, { failures, next: Date.now() + Math.min(15 * 60e3, 60e3 * 2 ** Math.min(failures - 1, 4)) });
  } else retryState.delete(a.id);
  lastResults = accounts.map(x => x.id === a.id ? result : lastResults.find(r => r.id === x.id) || { id: x.id, name: x.name, ok: false, code: 'LOADING', error: '等待讀取' });
  if (insights) insights.onUsage(lastResults);
  broadcast(); updateTrayTip();
}
let refreshAgain = false;
let pendingForce = false;
function refreshAll(force = true) {
  if (refreshing) { if (force) { refreshAgain = true; pendingForce = true; } return refreshing; }
  let runForce = !!force;
  refreshing = (async () => {
    do {
      refreshAgain = false;
      const curForce = runForce;
      const queue = [...accounts];
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
        while (queue.length) await refreshOne(queue.shift(), curForce);
      }));
      runForce = pendingForce;
      pendingForce = false;
    } while (refreshAgain);
  })().finally(() => { refreshing = null; pendingForce = false; });
  return refreshing;
}

// ---------- 通知 ----------
// 門檻、安靜時段、Teams、事件紀錄都在 insights.js，這裡只負責把桌面通知彈出來
function desktopNotify(title, body) {
  if (Notification.isSupported()) new Notification({ title, body }).show();
}

// ---------- 登入 ----------
function openLogin(id) {
  const a = accounts.find(x => x.id === id);
  if (!a) return;
  const t = TYPES[a.type];
  // 只用 Token 的服務（例如 GitHub Copilot）→ 開設定視窗
  if (t.tokenOnly || !usageUrlOf(a)) return openManager(id);
  const existing = loginWins.get(id);
  if (alive(existing)) { existing.show(); existing.focus(); return; }
  const win = new BrowserWindow({
    width: 1080, height: 800,
    title: `登入 ${a.name}（登入完成後關閉此視窗即可）`,
    icon: path.join(__dirname, 'assets/icon.png'),
    webPreferences: { partition: partitionOf(a) }
  });
  loginWins.set(id, win);
  win.setMenuBarVisibility(false);
  win.webContents.setUserAgent(cleanUA(win.webContents.getUserAgent()));
  win.loadURL(usageUrlOf(a) || t.home || a.options.url);
  win.on('closed', () => {
    if (loginWins.get(id) === win) loginWins.delete(id);
    bumpEpoch(id);
    destroyWorker(id);
    retryState.delete(id);
    pageFetchAt.delete(id);
    refreshAll(true);
  });
}

// ---------- 帳號管理視窗 ----------
function openManager(focusId) {
  if (alive(manager)) {
    manager.show(); manager.focus();
    if (focusId) manager.webContents.send('focus-account', focusId);
    return;
  }
  manager = new BrowserWindow({
    width: 560, height: 720, minWidth: 460, minHeight: 520,
    title: `LLM 能量站 v${VERSION} — 管理帳號`,
    icon: path.join(__dirname, 'assets/icon.png'),
    backgroundColor: '#14142a',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  manager.setMenuBarVisibility(false);
  manager.loadFile(path.join(__dirname, 'widget/accounts.html'),
    focusId ? { query: { focus: focusId } } : undefined);
  manager.on('closed', () => { manager = null; });
}

// ---------- 告警與通知設定視窗 ----------
function openSettingsWindow() {
  if (alive(settingsWin)) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 560, height: 760, minWidth: 460, minHeight: 520,
    title: `LLM 能量站 v${VERSION} — 告警與通知`,
    icon: path.join(__dirname, 'assets/icon.png'),
    backgroundColor: '#14142a',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  settingsWin.setMenuBarVisibility(false);
  settingsWin.loadFile(path.join(__dirname, 'widget/settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

// 全域快捷鍵：在任何程式裡按下去都能叫出／收起小工具
function applyShortcut() {
  globalShortcut.unregisterAll();
  const sc = insights.settings().shortcut, errors = [];
  if (sc.on && sc.key) {
    try { if (!globalShortcut.register(sc.key, toggleWidget)) errors.push(`快捷鍵 ${sc.key} 註冊失敗，可能已被其他程式占用`); }
    catch { errors.push(`「${sc.key}」不是有效的快捷鍵寫法（範例：Control+Alt+L）`); }
  }
  return errors.length ? { ok: false, error: errors.join('；') } : { ok: true };
}

function applyWorkspace(force = false) {
  if (!insights || !widgetDock) return;
  const profile = Workspaces.resolve(insights.publicSettings().workspaces);
  const key = JSON.stringify(profile);
  if (force || key !== dockProfileKey) { dockProfileKey = key; widgetDock.setProfile(profile); }
}
const changeWorkspace = storage.configChange(async (action, input) => {
  const state = Workspaces.normalize(insights.publicSettings().workspaces);
  if (action === 'select') {
    if (input !== 'manual' && ![...Workspaces.presets, ...state.custom].some(p => p.id === input)) throw new Error('找不到此情境');
    state.active = input;
  } else if (action === 'save') {
    if (!input || typeof input !== 'object') throw new Error('情境格式不正確');
    const old = state.custom.find(p => p.id === input.id);
    if (!old && state.custom.length >= 8) throw new Error('最多儲存 8 個自訂情境，請先刪除一個');
    const profile = Workspaces.profile({ ...input, id: old ? old.id : 'custom-' + crypto.randomUUID() });
    state.custom = old ? state.custom.map(p => p.id === old.id ? profile : p) : [...state.custom, profile];
    state.active = profile.id;
  } else if (action === 'remove') {
    if (!state.custom.some(p => p.id === input)) throw new Error('只能刪除自訂情境');
    state.custom = state.custom.filter(p => p.id !== input);
    if (state.active === input) state.active = 'manual';
  } else throw new Error('不支援的情境操作');
  state.revision++;
  const saved = await insights.saveSettings({ workspaces: state });
  applyWorkspace(true); broadcast();
  return saved;
});
ipcMain.handle('workspace:select', (_, id) => changeWorkspace('select', id));
ipcMain.handle('workspace:save', (_, profile) => changeWorkspace('save', profile));
ipcMain.handle('workspace:remove', (_, id) => changeWorkspace('remove', id));
ipcMain.handle('dock:get', () => widgetDock ? widgetDock.state() : null);
ipcMain.handle('dock:action', (_, action) => widgetDock ? widgetDock.action(action) : null);

ipcMain.handle('settings:get', async () => ({ ...insights.publicSettings(), storageIssues: storage.issues, encryptionAvailable: await encryptionAvailable() }));
ipcMain.handle('settings:ack', (_, id) => insights.acknowledge(id));
ipcMain.handle('accounts:retry', (_, id) => { const a = accounts.find(x => x.id === id); return a ? refreshOne(a, true) : false; });
ipcMain.handle('settings:save', storage.configChange(async (_, input) => {
  try {
    const prevSec = insights.settings().usageRefreshSec;
    const saved = await insights.saveSettings(input);
    if (saved.usageRefreshSec !== prevSec) scheduleRefresh();
    applyWorkspace(); broadcast();
    const sc = applyShortcut();
    updateTrayTip();
    return { ok: true, settings: saved, warn: sc.ok ? '' : sc.error };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}));
ipcMain.handle('settings:testTeams', () => insights.testTeams());
ipcMain.handle('settings:events', () => insights.listEvents(60));
ipcMain.handle('settings:exportCsv', async () => {
  const d = new Date();
  const name = `LLM能量站-事件紀錄-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`;
  const r = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  try { fs.writeFileSync(r.filePath, insights.eventsCsv(), 'utf8'); return { ok: true, file: r.filePath }; }
  catch (e) { return { ok: false, error: String(e.message || e) }; }
});

// ---------- API 監控設定視窗 ----------
function openMonitorsWindow(focusId) {
  if (alive(monitorWin)) {
    monitorWin.show(); monitorWin.focus();
    if (focusId) monitorWin.webContents.send('focus-monitor', focusId);
    return;
  }
  monitorWin = new BrowserWindow({
    width: 600, height: 760, minWidth: 480, minHeight: 520,
    title: `LLM 能量站 v${VERSION} — API 監控`,
    icon: path.join(__dirname, 'assets/icon.png'),
    backgroundColor: '#14142a',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  monitorWin.setMenuBarVisibility(false);
  monitorWin.loadFile(path.join(__dirname, 'widget/monitors.html'),
    focusId ? { query: { focus: focusId } } : undefined);
  monitorWin.on('closed', () => { monitorWin = null; });
}

ipcMain.handle('accounts:get', async () => ({
  accounts: await Promise.all(accounts.map(publicAccount)),
  types: publicTypes(),
  results: lastResults
}));

ipcMain.handle('accounts:save', storage.configChange(async (_, input) => {
  if (!input || !TYPES[input.type]) throw new Error('類型不正確');
  const t = TYPES[input.type];
  const old = accounts.find(x => x.id === input.id);
  if (old && old.type !== input.type) throw new Error('不可變更既有帳號的服務類型');
  const a = old ? structuredClone(old) : { id: crypto.randomUUID().slice(0, 8), type: input.type, options: {}, secrets: {} };
  a.name = String(input.name || t.label).slice(0, 40);
  a.temporarySecrets = !!input.temporarySecrets;
  a.favorite = input.favorite === undefined ? !!a.favorite : !!input.favorite;
  a.monthlyCost = Math.max(0, Math.min(100000000, Number(input.monthlyCost) || 0));
  a.currency = ['TWD', 'USD', 'EUR', 'JPY'].includes(input.currency) ? input.currency : 'TWD';
  const tempToRelease = [];
  for (const f of t.fields || []) {
    const v = (input.values || {})[f.key];
    if (f.required && !(v || (f.secret && v == null && await decrypt(a.secrets[f.key])))) throw new Error('請填寫 ' + f.label);
    if (f.key === 'url' && v) { let parsed; try { parsed = new URL(v); } catch { throw new Error('網址格式不正確'); } if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('只接受 HTTP / HTTPS 網址'); }
    if (f.secret) {
      if (v === null || v === undefined) {
        if (old && old.temporarySecrets !== a.temporarySecrets && a.secrets[f.key]) {
          const prevVal = a.secrets[f.key];
          const plain = await decrypt(prevVal);
          if (!plain) throw new Error('無法讀取既有憑證，請重新填寫或清除');
          a.secrets[f.key] = await encrypt(plain, a.temporarySecrets);
          tempToRelease.push(prevVal);
        }
        continue;
      }
      if (v === '') {
        tempToRelease.push(a.secrets[f.key]);
        delete a.secrets[f.key];
      } else {
        tempToRelease.push(a.secrets[f.key]);
        a.secrets[f.key] = await encrypt(String(v).trim(), a.temporarySecrets);
      }
    } else {
      const value = String(v || '').trim();
      if (f.key === 'url' && (value !== a.options.url || (old && old.temporarySecrets !== a.temporarySecrets))) {
        tempToRelease.push(a.options.urlEnc);
        delete a.options.urlEnc;
      }
      a.options[f.key] = value;
    }
  }
  // Commit only after all validation and encrypted storage succeed.
  const next = old ? accounts.map(x => x === old ? a : x) : [...accounts, a];
  await saveAccounts(next);
  tempToRelease.forEach(releaseTemp);
  bumpEpoch(a.id);
  retryState.delete(a.id);
  pageFetchAt.delete(a.id);
  destroyWorker(a.id);
  buildTray(); refreshAll(true);
  return publicAccount(a);
}));

ipcMain.handle('accounts:remove', storage.configChange(async (_, id) => {
  const a = accounts.find(x => x.id === id);
  if (!a) return false;
  await saveAccounts(accounts.filter(x => x.id !== id));
  releaseTemp(a.options?.urlEnc);
  Object.values(a.secrets || {}).forEach(releaseTemp);
  bumpEpoch(id);
  lastResults = lastResults.filter(r => r.id !== id);
  if (!accounts.length) insights?.onUsage([]);
  retryState.delete(id);
  pageFetchAt.delete(id);
  broadcast();
  updateTrayTip();
  destroyWorker(id);
  // 清掉這個帳號的登入資料
  try { await session.fromPartition(partitionOf(a)).clearStorageData(); } catch { /* 忽略 */ }
  buildTray(); refreshAll();
  return true;
}));

ipcMain.handle('accounts:move', storage.configChange(async (_, id, dir) => {
  const i = accounts.findIndex(x => x.id === id);
  const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= accounts.length) return false;
  const next = accounts.slice();
  [next[i], next[j]] = [next[j], next[i]];
  await saveAccounts(next);
  buildTray(); refreshAll();
  return true;
}));

ipcMain.handle('accounts:logout', async (_, id) => {
  const a = accounts.find(x => x.id === id);
  if (!a) return false;
  bumpEpoch(id);
  destroyWorker(id);
  retryState.delete(id);
  pageFetchAt.delete(id);
  lastResults = lastResults.filter(r => r.id !== id);
  broadcast();
  updateTrayTip();
  try { await session.fromPartition(partitionOf(a)).clearStorageData(); } catch { /* 忽略 */ }
  refreshAll(true);
  return true;
});

// ---------- 診斷：把網站原始回應存成檔案 ----------
// 企業版 / 不同方案的額度格式不一樣，看不到數字時用這個把原始 JSON 撈出來。
// 只在使用者按下「診斷」時執行，不會自動跑。
const DIAG_SCRIPT = `(async () => {
  const out = { href: location.href, at: new Date().toISOString(), steps: [] };
  const grab = async (url, label, keepBody) => {
    const s = { label, url: label === 'usage' ? '/api/organizations/<uuid>/usage' : url };
    let body = '';
    try {
      const r = await fetch(url, { credentials: 'include' });
      s.status = r.status;
      body = await r.text();
      if (keepBody) s.body = body.slice(0, 4000);
    } catch (e) { s.error = String(e && e.message || e); }
    return { step: s, body };
  };
  // 組織清單含名稱與 uuid，只拿來往下查，原始內容不寫進報告
  const o = await grab('/api/organizations', 'organizations', false);
  out.steps.push(o.step);
  let orgs = null;
  try { orgs = JSON.parse(o.body); } catch { /* 不是 JSON，可能是登入頁 */ }
  if (!Array.isArray(orgs)) {
    out.steps[0].bodyShape = o.body.slice(0, 200).replace(/[A-Za-z0-9_-]{12,}/g, '<略>');
    return out;
  }
  out.orgCount = orgs.length;
  out.orgs = orgs.map(x => ({
    caps: (x.capabilities || []).join(','),
    type: x.organization_type || x.billing_type || null,
    rateLimitTier: x.rate_limit_tier || null,
    settingKeys: Object.keys(x.settings || {})
  }));
  // /usage 的內容才是要看的，它不含名稱與 uuid
  for (const x of orgs.slice(0, 5)) {
    const u = await grab('/api/organizations/' + x.uuid + '/usage', 'usage', true);
    if (u.step.body) u.step.body = u.step.body.split(x.uuid).join('<uuid>');
    out.steps.push(u.step);
  }
  return out;
})().catch(e => ({ __error: String(e && e.message || e) }))`;

// 讀網頁文字的類型（Gemini、Grok…）用這支：把頁面實際長什麼樣子錄下來，
// 才知道是被擋在登入頁，還是文字格式對不上。
const DIAG_SCRAPE = `(async () => {
  await new Promise(r => setTimeout(r, 4000));   // 等單頁應用程式畫完
  const hide = s => String(s)
    .replace(/[\\w.+-]+@[\\w.-]+\\.\\w+/g, '<email>')
    .replace(/[A-Za-z0-9_-]{24,}/g, '<略>');
  // 往下鑽 shadow DOM 與同源 iframe；innerText 需要版面計算，背景視窗可能沒跑，所以也看 textContent
  const deep = [];
  const walk = (root, d) => {
    if (!root || d > 6) return;
    let ns = []; try { ns = root.querySelectorAll('*'); } catch { return; }
    for (const el of ns) {
      if (el.shadowRoot) walk(el.shadowRoot, d + 1);
      if (el.tagName === 'IFRAME') { try { if (el.contentDocument) walk(el.contentDocument.body, d + 1); } catch {} }
    }
    const t = (root.innerText && root.innerText.trim()) ? root.innerText : (root.textContent || '');
    if (t) deep.push(t);
  };
  walk(document.body, 0);
  const seen = new Set();
  const lines = deep.join('\\n').split('\\n').map(s => s.trim())
    .filter(s => s && !seen.has(s) && seen.add(s));
  const b = document.body;
  const html = (document.documentElement && document.documentElement.innerHTML) || '';
  const poolSnippets = [];
  try {
    let unesc = html.replace(/&quot;/g, '"').replace(/\\\\"/g, '"').replace(/\\"/g, '"');
    const rePool = /"poolType"\s*:\s*"([A-Z0-9_]+)"/g;
    let pm;
    while ((pm = rePool.exec(unesc)) && poolSnippets.length < 8) {
      poolSnippets.push(hide(unesc.slice(Math.max(0, pm.index - 220), Math.min(unesc.length, pm.index + 380))));
    }
  } catch {}
  const bars = [];
  try {
    document.querySelectorAll('[role="progressbar"][aria-valuenow], mat-progress-bar[aria-valuenow], progress[value]').forEach(el => {
      if (bars.length >= 10) return;
      const card = el.closest('section, article, [class*="card"], [class*="usage"], [class*="quota"], li, div') || el.parentElement;
      bars.push({
        label: hide(el.getAttribute('aria-label') || ''),
        val: el.getAttribute('aria-valuenow') ?? el.getAttribute('value'),
        max: el.getAttribute('aria-valuemax') ?? el.getAttribute('max') ?? '100',
        ctx: hide(((card && (card.innerText || card.textContent)) || '').replace(/\\s+/g, ' ').trim().slice(0, 140))
      });
    });
  } catch {}
  return {
    href: hide(location.href),
    title: hide(document.title),
    看起來像登入頁: /(sign-?in|log-?in|accounts\\.google\\.com|\\/auth\\b)/i.test(location.href),
    診斷_innerText長度: (b && b.innerText || '').length,
    診斷_textContent長度: (b && b.textContent || '').length,
    診斷_html長度: html.length,
    診斷_poolType命中: (html.match(/poolType/g) || []).length,
    診斷_percentageUsed命中: (html.match(/percentageUsed|percentageRemaining|remainingFraction/g) || []).length,
    診斷_windowRefreshesAt命中: (html.match(/windowRefreshesAt|resetsAt|resetAt/g) || []).length,
    診斷_元素數: b ? b.querySelectorAll('*').length : 0,
    診斷_shadowRoot數: b ? [...b.querySelectorAll('*')].filter(e => e.shadowRoot).length : 0,
    診斷_iframe數: b ? b.querySelectorAll('iframe').length : 0,
    診斷_可見狀態: document.visibilityState,
    診斷_動畫影格有在跑: await new Promise(r => {
      try {
        let n = 0; const t = setTimeout(() => r(n + ' 幀/秒'), 1000);
        const f = () => { n++; if (n < 120) requestAnimationFrame(f); else { clearTimeout(t); r('>120 幀/秒'); } };
        requestAnimationFrame(f);
      } catch (e) { r('量不到：' + (e && e.message)); }
    }),
    診斷_瀏覽器識別: hide(navigator.userAgent).slice(0, 120),
    診斷_視窗大小: innerWidth + '×' + innerHeight,
    pool片段: poolSnippets,
    進度條元件: bars,
    文字行數: lines.length,
    含百分比的行: lines.filter(l => /\\d{1,3}(\\.\\d+)?\\s*%/.test(l)).slice(0, 30).map(hide),
    含重置字樣的行: lines.filter(l => /reset|refresh|renew|重置|重設|恢復/i.test(l)).slice(0, 20).map(hide),
    頁面前段文字: lines.slice(0, 60).map(l => hide(l.slice(0, 120)))
  };
})().catch(e => ({ __error: String(e && e.message || e) }))`;

ipcMain.handle('accounts:diagnose', async (_, id) => {
  const a = accounts.find(x => x.id === id);
  if (!a) return { ok: false, error: '找不到這個帳號' };
  const t = TYPES[a.type];
  if (t && t.tokenOnly && t.node) {
    let windows = null, err = null;
    try {
      windows = await withTimeout(t.node(a, await secretsOf(a), net), FETCH_TIMEOUT_MS);
    } catch (e) { err = String(e && e.message || e); }
    const report = {
      版本: app.getVersion(), 帳號類型: a.type, 讀取方式: '本機憑證 / API',
      擷取結果: windows, 錯誤: err
    };
    const summary = {
      讀取方式: '本機憑證 / API',
      擷取出幾項額度: Array.isArray(windows) ? windows.length : 0,
      錯誤: err || '無'
    };
    const file = path.join(app.getPath('userData'), `diagnose-${a.type}-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify(redact(report), null, 2), 'utf8');
    return { ok: true, file, summary };
  }
  if (!usageUrlOf(a)) return { ok: false, error: '請先填寫用量頁面網址' };
  try {
    const w = await getWorker(a);
    if (!alive(w)) return { ok: false, error: '無法開啟網站，請檢查網路或先登入' };
    // Claude 走內部 API，其他（Gemini、Grok…）是讀網頁文字，兩種要用不同的診斷腳本
    const isClaude = a.type === 'claude' || a.type === 'claude-enterprise';
    const raw = await withTimeout(
      w.webContents.executeJavaScript(isClaude ? DIAG_SCRIPT : DIAG_SCRAPE, true), FETCH_TIMEOUT_MS);
    if (raw && raw.__error) return { ok: false, error: raw.__error };

    let report, summary;

    if (isClaude) {
      // 順便跑一次正式的解析，看看是卡在「抓不到」還是「抓到但解析不出來」
      let parsed = null;
      try {
        const usage = (raw.steps || []).filter(s => s.label === 'usage' && s.status === 200);
        parsed = usage.map(s => { try { return t.parse(JSON.parse(s.body), a); } catch { return null; } });
      } catch { /* 忽略 */ }
      report = {
        版本: app.getVersion(), 帳號類型: a.type, 讀取方式: '網站內部 API',
        組織數: raw.orgCount ?? null, 組織權限: raw.orgs || null,
        解析結果: parsed, 原始回應: raw.steps
      };
      summary = {
        組織數: raw.orgCount ?? '讀不到（網站沒有回傳組織清單，通常代表沒登入）',
        狀態碼: (raw.steps || []).map(s => `${s.label}:${s.status ?? s.error}`).join('　'),
        解析出幾項額度: (parsed || []).flat().filter(Boolean).length
      };
    } else {
      // 讀網頁文字：把正式的擷取器（以及若支援 api 模式也測一次）跑一次，比對它到底抓到什麼
      let parsed = null, parseErr = null, apiParsed = null, apiErr = null;
      if (t.api) {
        try {
          const gotApi = await withTimeout(t.api(a, session.fromPartition(partitionOf(a))), FETCH_TIMEOUT_MS);
          apiParsed = t.parse(gotApi, a);
        } catch (e) { apiErr = String(e.message || e); }
      }
      try {
        const got = await withTimeout(w.webContents.executeJavaScript(t.page(a), true), FETCH_TIMEOUT_MS);
        parsed = got && got.__error ? null : t.parse(got, a);
        if (got && got.__error) parseErr = got.__error;
      } catch (e) { parseErr = String(e.message || e); }
      report = {
        版本: app.getVersion(), 帳號類型: a.type, 讀取方式: t.api ? 'API 優先＋網頁備援' : '讀取網頁文字',
        設定的網址: usageUrlOf(a) || null,
        API結果: apiParsed, API錯誤: apiErr,
        擷取器結果: parsed, 擷取器錯誤: parseErr,
        頁面內容: raw
      };
      summary = {
        最後停在: raw.href,
        看起來像登入頁: raw.看起來像登入頁 ? '是（所以讀不到額度）' : '否',
        頁面診斷: `元素 ${raw.診斷_元素數}　innerText ${raw.診斷_innerText長度} 字　`
          + `textContent ${raw.診斷_textContent長度} 字　shadowRoot ${raw.診斷_shadowRoot數}　iframe ${raw.診斷_iframe數}`
          + (raw.診斷_poolType命中 ? `　poolType ${raw.診斷_poolType命中}` : ''),
        畫面有在更新: `${raw.診斷_動畫影格有在跑}（可見狀態 ${raw.診斷_可見狀態}，視窗 ${raw.診斷_視窗大小}）`,
        頁面文字行數: raw.文字行數,
        含百分比的行數: (raw.含百分比的行 || []).length,
        擷取出幾項額度: ((apiParsed && apiParsed.length) ? apiParsed : (parsed || [])).length,
        錯誤: parseErr || apiErr || '無'
      };
    }

    const file = path.join(app.getPath('userData'), `diagnose-${a.type}-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify(redact(report), null, 2), 'utf8');
    return { ok: true, file, summary };
  } catch (e) {
    return { ok: false, error: e.message === 'TIMEOUT' ? '連線逾時' : String(e.message || e) };
  } finally {
    destroyWorker(a.id);   // 診斷是一次性的，任何路徑離開都回收視窗
  }
});

ipcMain.handle('accounts:openDiagFolder', () => {
  shell.openPath(app.getPath('userData'));
  return true;
});

// ---------- 本地網頁版伺服器 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8'
};

const staticCache = new Map();
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json']);
function sendStatic(req, res, file, entry) {
  const ext = path.extname(file);
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: entry.etag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304, headers); return res.end(); }
  let body = entry.buf;
  if (ext === '.mp3' || ext === '.ogg') {
    const stream = (status, range) => {
      res.writeHead(status, headers);
      if (req.method === 'HEAD' || !entry.size || res.destroyed) return res.end();
      const input = fs.createReadStream(file, range);
      res.once('close', () => input.destroy());
      input.once('error', () => res.destroy());
      input.pipe(res);
    };
    headers['Accept-Ranges'] = 'bytes';
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (match && (match[1] || match[2])) {
      const size = entry.size;
      const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size });
        return res.end();
      }
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
      headers['Content-Length'] = end - start + 1;
      return stream(206,{start,end});
    }
    headers['Content-Length'] = entry.size;
    return stream(200);
  }
  if (COMPRESSIBLE.has(ext) && body.length > 1024) {
    const accept = String(req.headers['accept-encoding'] || '');
    if (/\bbr\b/.test(accept)) { entry.br ||= zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } }); body = entry.br; headers['Content-Encoding'] = 'br'; }
    else if (/\bgzip\b/.test(accept)) { entry.gz ||= zlib.gzipSync(body); body = entry.gz; headers['Content-Encoding'] = 'gzip'; }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function startServer() {
  const root = path.join(__dirname, 'web');
  const sendJSON = (res, data) => {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  webServer = http.createServer((req, res) => { (async () => {
    if (req.headers.host !== `127.0.0.1:${WEB_PORT}`) { res.writeHead(403); return res.end(); }
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/api/config-events' && req.method === 'GET') {
      if (configStreams.size >= 16) { res.writeHead(503); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('data: ' + JSON.stringify(insights.publicSettings()) + '\n\n');
      configStreams.add(res);
      const heartbeat = setInterval(() => {
        try { if (!res.destroyed && !res.writableEnded) res.write(': keepalive\n\n'); } catch { close(); }
      }, 20000);
      if (heartbeat.unref) heartbeat.unref();
      const close = () => { clearInterval(heartbeat); configStreams.delete(res); };
      req.on('close', close); res.on('close', close); res.on('error', close); return;
    }
    if (url.pathname === '/api/workspace' && req.method === 'POST') {
      if (req.headers.origin !== `http://127.0.0.1:${WEB_PORT}` || req.headers['x-widget-action'] !== 'workspace') { res.writeHead(403); return res.end(); }
      try { return sendJSON(res, await changeWorkspace('select', url.searchParams.get('id'))); } catch (e) { res.writeHead(400); return res.end(JSON.stringify({ error: e.message })); }
    }
    if (url.pathname === '/api/status') return sendJSON(res, { serverTime: Date.now(), settings: insights.publicSettings(), storageIssues: storage.issues, encryptionAvailable: await encryptionAvailable() });
    if (url.pathname === '/api/open' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin !== `http://127.0.0.1:${WEB_PORT}` || req.headers['x-widget-action'] !== 'open') { res.writeHead(403); return res.end(); }
      const target = url.searchParams.get('target');
      if (target === 'accounts') openManager(); else if (target === 'monitors') openMonitorsWindow(); else if (target === 'settings') openSettingsWindow();
      return sendJSON(res, { ok: true });
    }
    // 通用事件：只收這台電腦上的程式（hooks）。網頁一律不行：
    // 瀏覽器送出的請求都會帶 Origin；自訂標頭 X-Agent-Event 也會觸發預檢，而這裡不回應 CORS，跨站網頁送不進來。
    if (url.pathname === '/api/agent-answer') return questions.handle(req,res);
    if (url.pathname === '/api/agent-event') {
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      if (req.method !== 'POST' || !local || req.headers.origin || req.headers['x-agent-event'] !== '1'
        || !/^application\/json\b/i.test(req.headers['content-type'] || '')) { res.writeHead(403); return res.end(); }
      let body = '';
      try {
        body = await new Promise((resolve, reject) => {
          let size = 0; const parts = [];
          req.on('data', c => { size += c.length; if (size > 64 * 1024) { reject(new Error('too big')); req.destroy(); } else parts.push(c); });
          req.on('end', () => resolve(Buffer.concat(parts).toString('utf8'))); req.on('error', reject);
        });
      } catch { if (!res.headersSent) res.writeHead(413); return res.end(); }
      let ev; try { ev = JSON.parse(body || '{}'); } catch { res.writeHead(400); return res.end(); }
      if (ev && ev.event === 'usage') { if (tokenUsage) tokenUsage.push(ev); return sendJSON(res, { ok: true }); }
      if (ev?.questions) {
        if (questions.open(ev,res)) { agents.apply(ev); return; }
        return sendJSON(res,{picks:null});
      }
      if (['end','idle','prompt','tool_done'].includes(ev?.event)) questions.cancel(ev.source+':'+ev.session);
      const ok = agents.apply(ev);
      res.writeHead(ok ? 200 : 400, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok }));
    }
    if (url.pathname === '/api/agents') {
      const view = req.method==='GET' && req.headers['x-widget-action']==='robot-questions' &&
        (!req.headers.origin || req.headers.origin==='http://127.0.0.1:'+WEB_PORT);
      if(view)questions.view();
      const {installed,partial,interactive}=hooksStatus();
      return sendJSON(res,{now:Date.now(),agents:view?questions.attach(agentList()):agentList(),hooks:{installed,partial,interactive}});
    }
    if (url.pathname === '/api/tokens') return sendJSON(res, tokenUsage ? tokenUsage.summary() : { updated: 0 });
    // 回放：最近的 AI 員工事件（只有類型、工具名稱、專案資料夾名稱，沒有內容與路徑）
    if (url.pathname === '/api/agent-log') {
      const hours = Math.min(168, Math.max(1, Number(url.searchParams.get('hours')) || 24));
      return sendJSON(res, { now: Date.now(), events: agentLog ? agentLog.read({ sinceMs: Date.now() - hours * 3600e3, limit: 8000 }) : [] });
    }
    // 在檔案總管開啟某位 AI 員工正在做的專案資料夾（路徑只在主程式記憶體；只接受本機網頁的 POST）
    if (url.pathname === '/api/agent-open' && req.method === 'POST') {
      if (req.headers.origin !== `http://127.0.0.1:${WEB_PORT}` || req.headers['x-widget-action'] !== 'open-agent') { res.writeHead(403); return res.end(); }
      const dir = agents.cwdOf(url.searchParams.get('id'));
      let ok = false;
      try { ok = !!dir && path.isAbsolute(dir) && fs.statSync(dir).isDirectory(); } catch { ok = false; }
      if (!ok) return sendJSON(res, { ok: false, error: '找不到這個專案的資料夾（沒有裝 Claude Code 即時事件，或資料夾已不存在）' });
      shell.openPath(dir);
      return sendJSON(res, { ok: true });
    }
    if (url.pathname === '/api/report') {
      const days = Math.min(31, Math.max(1, Number(url.searchParams.get('days')) || 7));
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(aiReport(days));
    }
    if (url.pathname === '/api/usage') return sendJSON(res, lastResults);
    if (url.pathname === '/api/monitors') return sendJSON(res, lastMonitors);
    // 以下都是唯讀：設定（含 Teams 網址）只能從桌面的設定視窗改，不開放從網頁改
    if (url.pathname === '/api/insights') {
      const days = Math.min(35, Math.max(1, Number(url.searchParams.get('days')) || 7));
      return sendJSON(res, {
        predictions: insights.predictions(),
        history: insights.historyFor(days * 24 * 3600e3),
        events: insights.listEvents(40),
        thresholds: insights.publicSettings().thresholds,
        quietNow: insights.inQuiet()
      });
    }
    if (url.pathname === '/api/events.csv') {
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': 'attachment; filename="llm-energy-events.csv"'
      });
      return res.end(insights.eventsCsv());
    }
    if (url.pathname === '/api/refresh' && req.method === 'POST') {
      if (req.headers.origin !== `http://127.0.0.1:${WEB_PORT}`) { res.writeHead(403); return res.end(); }
      await refreshAll();
      return sendJSON(res, lastResults);
    }
    let rel; try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
    // 反斜線在網址路徑裡沒有正當用途，而且 Windows 會把它當成目錄分隔，
    // 變成 /..%5c 這種可以跳出網頁資料夾的寫法；在哪個系統上都直接擋掉。
    if (rel.includes('\\')) { res.writeHead(403); return res.end(); }
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(root, rel));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    // 靜態檔：記憶體快取（檔案改了就重讀）＋ ETag（瀏覽器重驗證回 304）＋ brotli／gzip 壓縮（壓一次，之後重複使用）
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
      // 背景音樂採串流，避免輪播後把整份曲庫留在 Electron 的靜態快取。
      if (/\.(mp3|ogg)$/.test(file)) {
        return sendStatic(req,res,file,{size:st.size,etag:'"'+st.size+'-'+st.mtimeMs+'"'});
      }
      let entry = staticCache.get(file);
      if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
        fs.readFile(file, (err2, buf) => {
          if (err2) { res.writeHead(404); return res.end('Not found'); }
          if (path.extname(file) === '.html' && fs.existsSync(path.join(root, 'vendor/three/build/three.module.js'))) buf = Buffer.from(buf.toString('utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.160.0/', '/vendor/three/'));
          entry = { mtimeMs: st.mtimeMs, size: st.size, buf, etag: '"' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20) + '"', br: null, gz: null };
          staticCache.set(file, entry); sendStatic(req, res, file, entry);
        });
      } else sendStatic(req, res, file, entry);
    });
  })().catch(e => { logError(e); if (!res.headersSent) res.writeHead(500); res.end('Request failed'); }); })
    .listen(WEB_PORT, '127.0.0.1')
    .on('error', e => console.warn('網頁版伺服器啟動失敗：', e.message));
}

let pendingImport = null;
ipcMain.handle('app:health', async () => ({ storageIssues: storage.issues, encryptionAvailable: await encryptionAvailable(), settings: insights.publicSettings() }));
ipcMain.handle('config:export', async () => {
  const r = await dialog.showSaveDialog({ defaultPath: 'llm-energy-config.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  const cleanOptions = a => Object.fromEntries(Object.entries(a.options || {}).filter(([k]) => ['org','models','gu','username','monthlyQuota','credsPath','project'].includes(k)));
  const data = { format: 'llm-energy-config', version: 1, accounts: accounts.map(a => ({ name: a.name, type: a.type, favorite: !!a.favorite, monthlyCost: a.monthlyCost || 0, currency: a.currency || 'TWD', temporarySecrets: !!a.temporarySecrets, options: cleanOptions(a) })), monitors: monitors.exportConfig(), settings: { ...insights.publicSettings(), teams: { on: false }, snoozeUntil: 0, maintenanceUntil: 0 } };
  storage.write(r.filePath, data); return { ok: true, file: r.filePath };
});
ipcMain.handle('config:preview', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled) return { canceled: true };
  const source = r.filePaths[0];
  if (fs.statSync(source).size > 2 * 1024 * 1024) throw new Error('設定檔超過 2 MB');
  const data = JSON.parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
  if (data.format !== 'llm-energy-config' || data.version !== 1 || !Array.isArray(data.accounts) || !Array.isArray(data.monitors) || data.accounts.length + data.monitors.length > 500) throw new Error('不支援的設定格式');
  for (const a of data.accounts) if (!a || typeof a !== 'object' || !TYPES[a.type]) throw new Error('不支援的服務：' + (a && a.type));
  for (const m of data.monitors) if (!m || typeof m !== 'object') throw new Error('監控項目格式不正確');
  const token = crypto.randomUUID(); pendingImport = { token, data, expires: Date.now() + 5 * 60e3 };
  return { token, accounts: data.accounts.map(a => String(a.name).slice(0,40)), monitors: data.monitors.map(m => String(m.name).slice(0,40)), note: '新增項目，不覆蓋現有項目。監控保持暫停；所有帳號與標頭需重新授權。' };
});
ipcMain.handle('config:import', storage.configChange(async (_, token) => {
  if (!pendingImport || token !== pendingImport.token || Date.now() > pendingImport.expires) throw new Error('匯入預覽已失效');
  const { data } = pendingImport;
  const monitorConfig = await monitors.prepareImport(data.monitors);
  const additions = data.accounts.map(a => ({ id: crypto.randomUUID().slice(0,8), type: a.type, name: String(a.name || TYPES[a.type].label).slice(0,40), options: Object.fromEntries((TYPES[a.type].fields || []).filter(f => !f.secret && f.key !== 'url').map(f => [f.key, String((a.options || {})[f.key] || '')])), secrets: {}, favorite: !!a.favorite, temporarySecrets: !!a.temporarySecrets, monthlyCost: Math.max(0, Number(a.monthlyCost) || 0), currency: ['TWD','USD','EUR','JPY'].includes(a.currency) ? a.currency : 'TWD' }));
  const incoming = data.settings || {};
  const nextSettings = await insights.prepareSettings({ thresholds: incoming.thresholds, predict: incoming.predict, quiet: incoming.quiet, daily: incoming.daily, shortcut: incoming.shortcut, usageRefreshSec: incoming.usageRefreshSec, teams: { on: false }, workspaces: incoming.workspaces, costBudget: incoming.costBudget, agentAlerts: incoming.agentAlerts, prices: incoming.prices });
  const nextAccounts = [...accounts, ...additions];
  storage.transaction(app.getPath('userData'), [{ name: 'accounts.json', value: await serializeAccounts(nextAccounts) }, { name: 'monitors.json', value: monitorConfig }, { name: 'settings.json', value: nextSettings }]);
  pendingImport = null;
  accounts = nextAccounts;
  await insights.load({ settingsOnly: true });
  await monitors.reload();
  applyWorkspace();
  scheduleRefresh();
  broadcast();
  if (alive(manager)) manager.webContents.send('accounts-imported');
  applyShortcut(); buildTray(); refreshAll(true);
  return { ok: true, note: '匯入完成。請重新登入、填入憑證並檢查監控網址後，再啟用。已還原一般設定；Teams 保持關閉，Webhook 需重新確認。' };
}));

const openWeb = () => shell.openExternal(`http://127.0.0.1:${WEB_PORT}/`);

// ---------- AI 員工清單：hooks 事件＋紀錄檔 ----------
function agentList() {
  return agents.list({
    logSessions: tokenUsage ? tokenUsage.recentSessions() : {},
    gone: tokenUsage ? tokenUsage.goneSessions() : null,
    tokens: tokenUsage ? tokenUsage.sessionTokens() : {},
    costs: tokenUsage ? tokenUsage.sessionCosts() : {}
  });
}
// 每次掃描後：檢查花費預算
function afterTokenScan() {
  try { if (insights && tokenUsage) { const s = tokenUsage.summary(); insights.checkCost(s.costs || {}); } } catch (e) { logError(e); }
}
const aiReport = (days = 7) => reportLib.buildReport({
  summary: tokenUsage ? tokenUsage.summary(days) : {}, events: agentLog ? agentLog.read({ sinceMs: Date.now() - days * 86400e3 }) : [], days });
function startTokenScan() {
  tokenUsage = createTokenUsage({ cacheFile: path.join(app.getPath('userData'), 'token-usage-cache.json'), prices: () => (insights ? insights.settings().prices : null) });
  // 螢幕鎖定或睡眠時沒人在用 AI，也沒人看畫面：暫停掃描，回來立刻補掃一次
  let scanPaused = false;
  const run = () => { if (!scanPaused) tokenUsage.scan().then(afterTokenScan).catch(logError); };
  const t0 = setTimeout(run, 5000);                  // 開機先讓小工具畫好，再開始讀紀錄檔
  if (t0.unref) t0.unref();
  const iv = setInterval(run, TOKEN_SCAN_MS);
  if (iv.unref) iv.unref();
  for (const ev of ['lock-screen', 'suspend']) powerMonitor.on(ev, () => { scanPaused = true; });
  for (const ev of ['unlock-screen', 'resume']) powerMonitor.on(ev, () => { if (scanPaused) { scanPaused = false; run(); } });
}
async function exportAiReport() {
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const r = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('documents'), `AI工作報告-${stamp}.md`), filters: [{ name: 'Markdown', extensions: ['md'] }] });
  if (r.canceled || !r.filePath) return;
  fs.writeFileSync(r.filePath, aiReport(7), 'utf8');
}
// 系統匣：安裝／移除 Claude Code hooks（會動到 ~/.claude/settings.json，一定先問、先備份）
async function toggleClaudeHooks() {
  const st = claudeHooks.status();
  if (!st.ok) { dialog.showErrorBox('Claude Code 即時事件', '讀不到 Claude Code 設定：' + st.error); return; }
  const removing = st.installed || st.partial;
  const r = await dialog.showMessageBox({
    type: 'question', buttons: [removing ? '移除' : '安裝', '取消'], defaultId: 1, cancelId: 1, title: 'Claude Code 即時事件',
    message: removing ? '要移除 LLM 能量站的 Claude Code hooks 嗎？' : '要讓 Claude Code 即時把工作狀態送到 3D 島嗎？',
    detail: (removing ? '只會移除能量站自己加的項目，其他 hooks 不動。' : '會在 ' + st.settingsFile + ' 加入 hooks（先備份成 settings.json.bak-llm-energy）。\n事件與選擇題傳至本機。監控頁開啟時，Claude 選擇題最多等待 90 秒，可點機器人回答。問題與答案不寫入事件紀錄。\n需要電腦裝有 Node.js；裝好後開「新的」Claude Code 對話才會生效。')
  });
  if (r.response !== 0) return;
  try {
    const out = removing ? claudeHooks.remove() : claudeHooks.install({ interactive:true, hookDir: path.join(app.getPath('userData'), 'hooks') });
    dialog.showMessageBox({ type: 'info', title: 'Claude Code 即時事件', message: removing ? '已移除。' : '已安裝，請開一個新的 Claude Code 對話。', detail: out.backup ? '備份：' + out.backup : '' });
  } catch (e) { dialog.showErrorBox('Claude Code 即時事件', '沒有完成：' + e.message); }
  hooksStatusCache = null;
  buildTray();
}

// ---------- 系統匣 ----------
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets/icon.png'));
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16 });
}

// 畫一顆 16×16 的純色圓點當系統匣圖示：不用開視窗就看得到整體狀況
const dotCache = {};
function dotIcon(level) {
  if (dotCache[level]) return dotCache[level];
  const rgb = { green: [74, 222, 128], yellow: [251, 191, 36], red: [248, 113, 113] }[level];
  if (!rgb) return null;
  try {
    const S = 16, buf = Buffer.alloc(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      const a = Math.max(0, Math.min(1, 7.2 - d));            // 邊緣柔化
      const i = (y * S + x) * 4;
      buf[i] = rgb[2] * a; buf[i + 1] = rgb[1] * a; buf[i + 2] = rgb[0] * a; buf[i + 3] = 255 * a;  // BGRA、預乘 alpha
    }
    const img = nativeImage.createFromBitmap(buf, { width: S, height: S });
    return (dotCache[level] = img.isEmpty() ? null : img);
  } catch { return null; }
}

function updateTrayTip() {
  if (!tray) return;
  if (insights) {
    const icon = dotIcon(insights.overall(lastResults, lastMonitors));
    try { tray.setImage(icon || trayIcon()); } catch { /* 畫不出來就維持原圖示 */ }
  }
  const lines = lastResults.map(p => p.ok
    ? `${p.name}：` + (p.windows || []).map(w => `剩 ${Math.max(0, Math.min(100, Math.round(100 - w.used)))}%`).join(' / ')
    : `${p.name}：${p.error}`);
  tray.setToolTip([`LLM 能量站 v${VERSION}`, ...lines].join('\n').slice(0, 127));
}

function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.setToolTip('LLM 能量站');
    tray.on('click', toggleWidget);
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '顯示 / 隱藏小工具', click: toggleWidget },
    { label: '開啟網頁版', click: openWeb },
    { label: '立即重新整理', click: refreshAll },
    { type: 'separator' },
    {
      label: '登入帳號',
      submenu: accounts.length
        ? accounts.map(a => ({ label: a.name, click: () => openLogin(a.id) }))
        : [{ label: '（還沒有帳號）', enabled: false }]
    },
    { label: '管理帳號…', click: () => openManager() },
    { label: 'API 監控設定…', click: () => openMonitorsWindow() },
    { label: 'AI 工作回放（網頁）', click: () => shell.openExternal(`http://127.0.0.1:${WEB_PORT}/replay.html`) },
    { label: '複製 AI 工作報告（7 天）', click: () => { clipboard.writeText(aiReport(7)); desktopNotify('AI 工作報告', '已複製到剪貼簿，可以直接貼到 Teams 或信件'); } },
    { label: '匯出 AI 工作報告…', click: () => exportAiReport().catch(logError) },
    { label: '告警與通知設定…', click: () => openSettingsWindow() },
    { label: (() => { const hs = hooksStatus(); return hs.installed ? 'Claude Code 即時事件：已安裝（點此移除）…' : hs.partial ? 'Claude Code 即時事件：部分安裝（點此移除）…' : 'Claude Code 即時事件：安裝…'; })(), click: () => toggleClaudeHooks().catch(logError) },
    { type: 'separator' },
    {
      label: '開機自動啟動', type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: item => app.setLoginItemSettings({ openAtLogin: item.checked })
    },
    { label: '結束', click: () => app.quit() }
  ]));
}

function toggleWidget() {
  if (!alive(widget)) return createWidget();
  if (!widget.isVisible()) { if (widgetDock) widgetDock.action('expand'); widget.show(); }
  else if (widgetDock && widgetDock.state().collapsed) widgetDock.action('expand');
  else widget.hide();
}

// ---------- 啟動 ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!alive(widget)) return createWidget();
    if (widgetDock) widgetDock.action('expand'); widget.show(); widget.focus();
  });

  app.whenReady().then(async () => {
    storage.recover(app.getPath('userData'));
    await loadAccounts();
    insights = createInsights({
      dir: () => app.getPath('userData'), encrypt, decrypt,
      fetchImpl: (url, init) => net.fetch(url, init),
      desktopNotify, onAlert: event => { if (!event.muted && (event.level === 'bad' || event.kind === 'agent-waiting') && widgetDock) widgetDock.reveal(event.title); }, version: VERSION,
      dailyExtra: () => reportLib.dailyLines({ summary: tokenUsage ? tokenUsage.summary() : null })   // 每日摘要附上 AI 用量與估算花費
    });
    await insights.load();
    agentLog = createAgentLog({ file: path.join(app.getPath('userData'), 'agent-events.jsonl') });
    monitors = createMonitors({
      app, net, encrypt, decrypt,
      notify: (title, body, group) => insights.onApiNotify(title, body, group),   // 走同一個出口：事件紀錄＋安靜時段＋Teams
      onChange: broadcastMonitors
    });
    await monitors.start();
    monitors.registerIpc(ipcMain);
    lastMonitors = monitors.summaries();
    createWidget();
    dockTrace('main', { ev: 'start', version: VERSION, platform: process.platform, electron: process.versions.electron,
      displays: screen.getAllDisplays().map(d => ({ bounds: d.bounds, workArea: d.workArea, scale: d.scaleFactor })) });
    buildTray();
    startServer();
    startTokenScan();
    for (const name of ['display-removed', 'display-metrics-changed']) screen.on(name, () => { if (widgetDock) widgetDock.displayChanged(); });

    ipcMain.on('refresh', () => { if (lastResults.length || !accounts.length) broadcast(); refreshAll(); });
    ipcMain.on('login', (_, id) => openLogin(id));
    ipcMain.on('hide', () => { if (alive(widget)) widget.hide(); });
    ipcMain.on('dock-trace', (_, data) => dockTrace('page', data && typeof data === 'object' ? data : { raw: String(data) }));
    ipcMain.on('open-web', openWeb);
    ipcMain.on('open-accounts', (_, id) => openManager(id));
    ipcMain.on('open-monitors', (_, id) => openMonitorsWindow(id));
    ipcMain.on('open-settings', () => openSettingsWindow());
    ipcMain.on('monitors-request', e => e.sender.send('monitors-update', lastMonitors));
    ipcMain.on('open-external', (_, url) => {
      if (/^https:\/\//.test(url)) shell.openExternal(url);
    });
    ipcMain.handle('toggle-top', () => {
      if (!alive(widget)) return false;
      widget.setAlwaysOnTop(!widget.isAlwaysOnTop());
      if (widgetDock) widgetDock.save();
      return widget.isAlwaysOnTop();
    });

    const sc = applyShortcut();
    if (!sc.ok) logError(new Error(sc.error));
    // 定時工作：每 60 秒更新額度歷史、每日摘要
    const heartbeat = setInterval(() => {
      try { insights.tick(); } catch (e) { logError(e); }
    }, 60 * 1000);
    if (heartbeat.unref) heartbeat.unref();

    refreshAll();
    // 用量抓取：每次抓完才排下一次（間隔讀目前設定）。螢幕鎖定或電腦睡眠時不抓，回來立刻補抓一次
    let paused = false;
    const nextDelay = () => Math.max(30, Number(insights.settings().usageRefreshSec) || REFRESH_MS / 1000) * 1000;
    scheduleRefresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        if (paused) return scheduleRefresh();
        refreshAll(false).catch(logError).finally(scheduleRefresh);
      }, nextDelay());
      if (refreshTimer.unref) refreshTimer.unref();
    };
    scheduleRefresh();
    for (const ev of ['lock-screen', 'suspend']) powerMonitor.on(ev, () => { paused = true; });
    for (const ev of ['unlock-screen', 'resume']) powerMonitor.on(ev, () => { if (paused) { paused = false; refreshAll(false); } });
    // 效能量測：用 set LLM_PERF=1 啟動，每 5 分鐘把各行程的 CPU／記憶體寫進使用者資料夾的 perf.log
    if (process.env.LLM_PERF === '1') {
      const sample = () => { try {
        const m = app.getAppMetrics().map(p => ({ type: p.type, name: p.name, cpu: Math.round(p.cpu.percentCPUUsage * 10) / 10, mb: Math.round((p.memory.workingSetSize || 0) / 1024) }));
        fs.appendFileSync(path.join(app.getPath('userData'), 'perf.log'), JSON.stringify({ t: new Date().toISOString(), procs: m, totalMB: m.reduce((s, p) => s + p.mb, 0) }) + '\n');
      } catch (e) { logError(e); } };
      setTimeout(sample, 30e3); setInterval(sample, 5 * 60e3);
    }
  }).catch(e => {
    logError(e);
    try { dialog.showErrorBox('LLM 能量站啟動失敗', '初始化設定或視窗時發生錯誤：\n' + String(e && e.message || e)); } catch { /* 忽略 */ }
    app.exit(1);
  });

  app.on('before-quit', () => {
    clearTimeout(refreshTimer);
    for (const id of Object.keys(workers)) destroyWorker(id);
    for (const win of loginWins.values()) { if (alive(win)) win.destroy(); }
    loginWins.clear();
    for (const res of [...configStreams]) { try { if (!res.destroyed) res.end(); } catch { /* 忽略 */ } }
    configStreams.clear();
    try { webServer && webServer.close(); } catch { /* 忽略 */ }
    try { insights && insights.flush(); } catch { /* 忽略 */ }
    try { tokenUsage && tokenUsage.flush(); } catch { /* 忽略 */ }
    try { agentLog && agentLog.flush(); } catch { /* 忽略 */ }
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());

  // 關閉所有視窗時不結束，繼續留在系統匣
  app.on('window-all-closed', e => e.preventDefault());
}
