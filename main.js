// =============================================================
//  AI監控中心 — Electron 主程式
//  負責：帳號清單、背景讀取用量、桌面小窗、系統匣、本地網頁版伺服器、通知
//  各家服務怎麼讀取，請看 providers.js
// =============================================================
const {
  app, BrowserWindow, ipcMain, Tray, Menu, nativeImage,
  shell, screen, Notification, safeStorage, session, net, globalShortcut, dialog, powerMonitor, clipboard, crashReporter
} = require('electron');
// Chromium 內部的偶發警告（例如 DNS config watch failed）不影響功能，卻會印在啟動用的 cmd 視窗。
// 只保留致命錯誤。程式自己的錯誤仍會顯示，也會寫入 error.log。除錯時可先 set LLM_CHROMIUM_LOG=1。
if (!process.env?.LLM_CHROMIUM_LOG) app.commandLine?.appendSwitch('log-level', '3');
const path = require('path');
const os = require('os');
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn } = require('child_process');
// 在讀取設定、取得單例鎖和建立瀏覽器工作階段之前套用。
require('./profile-dir').useExistingProfile(app);
// 把編譯好的 JS 存起來，下次啟動少編譯一次（Node 22+ 才有；沒有就略過）
try { require('module').enableCompileCache?.(path.join(app.getPath('userData'), 'code-cache')); } catch { /* 略過 */ }
const storage = require('./storage');
const redact = require('./privacy');
const { TYPES, publicTypes } = require('./providers');
const { createLoginWindow, reconnectSession } = require('./login-window');
const createMonitors = require('./monitors');
const createInsights = require('./insights');
const createNews = require('./news');
const createSelfHealth = require('./self-health');
const selfHealth = createSelfHealth();
const Workspaces = require('./web/workspaces');
const createDock = require('./widget-dock');
const Topology = require('./web/topology');
const createTopologyStore = require('./topology-store');
const createAlertMerge = require('./alert-merge');
let topologyStore = null;                 // 關聯拓撲設定（app ready 後才知道放哪）
const alertMerge = createAlertMerge({ getConfig: () => topologyStore ? topologyStore.get() : {}, getMonitors: () => monitors ? monitors.summaries() : [] });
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
// hooks 狀態要讀並解析設定檔（Claude Code / Codex / AGY）；網頁每 5 秒輪詢 /api/agents，快取 30 秒就夠
let hooksStatusCache = null;
const hooksStatus = () => {
  if (!hooksStatusCache || Date.now() - hooksStatusCache.at > 30000) hooksStatusCache = { at: Date.now(), v: claudeHooks.statusAll({ hookDir: path.join(app.getPath('userData'), 'hooks') }) };
  return hooksStatusCache.v;
};
// ---- AI 員工（Claude Code／Codex 即時狀態）與本機 token 用量 ----
const createAgentLog = require('./agent-log');
const createDecisionLog = require('./decision-log');
const stuck = require('./agent-stuck')();
let decisionLog = null;                   // 決策紀錄（app ready 後才知道放哪）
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
const questions = require('./agent-questions')({ port: WEB_PORT, isViewed: () => fullStreams.size > 0,
  onFinish: d => { if (decisionLog) decisionLog.add({ ...d, source: d.agent.split(':')[0], project: createAgents.projectOf(d.cwd) }); } });                    // 網頁版網址：http://127.0.0.1:3939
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

// 當機紀錄：傾印檔只留在本機（使用者資料夾的 Crashpad），不上傳
try { crashReporter?.start({ uploadToServer: false }); } catch { /* 沒有也不影響使用 */ }
// 畫面程序死掉時視窗會變成空白或直接看不見：寫進 error.log，並重新載入。10 分鐘內最多救 3 次，避免反覆當掉
const rendererCrashes = [];
app.on('render-process-gone', (_, wc, d) => {
  if (d.reason === 'clean-exit') return;
  logError(new Error(`畫面程序結束：${d.reason}（代碼 ${d.exitCode}）`));
  const win = [widget, wallWin].find(w => alive(w) && w.webContents === wc);
  while (rendererCrashes.length && Date.now() - rendererCrashes[0] > 600e3) rendererCrashes.shift();
  if (!win || rendererCrashes.length >= 3) return;
  rendererCrashes.push(Date.now());
  setTimeout(() => { if (alive(win)) win.webContents.reload(); }, 1000);
});
app.on('child-process-gone', (_, d) => {
  if (d.reason !== 'clean-exit') logError(new Error(`${d.type} 程序結束：${d.reason}（代碼 ${d.exitCode}）`));
});

// 去掉 User-Agent 裡的 Electron 與產品名稱字樣，減少被網站當成機器人的機會
const cleanUA = ua => String(ua || '')
  .replace(/\s(Electron|llm-usage-widget)\/\S+/g, '')
  .replace(/ Electron\/[\d.]+/g, '')
  .replace(/\(KHTML, like Gecko\)[\s\S]*?(?=Chrome\/)/, '(KHTML, like Gecko) ');
app.userAgentFallback = cleanUA(app.userAgentFallback);

// ---------- 帳號清單（使用者資料目錄下的 accounts.json） ----------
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
let news = null;
let monitors = null;      // API 監控（見 monitors.js）
let lastMonitors = [];
let lastResults = [];
let refreshing = null;
const workers = {};      // 帳號 id -> { win, born }
const loginWins = new Map();
let webServer = null, webServerV6 = null;
let refreshTimer = null;
let scheduleRefresh = () => {};
const configStreams = new Set();
const fullStreams = new Set();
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
const streamLastFrame = new WeakMap(); // res -> Map(event -> dedupKey)
function publishStream(event, payload) {
  if (!fullStreams.size) return;
  let frame = '', dedupKey = '';
  try {
    const json = JSON.stringify(payload);
    frame = `event: ${event}\ndata: ${json}\n\n`;
    // agents 夾帶 now 時間戳；去重比對忽略 now，避免內容沒變卻每 30 秒推送整包給所有分頁
    dedupKey = event === 'agents' ? json.replace(/"now":\d+,?/, '') : json;
  } catch { return; }
  for (const res of fullStreams) {
    try {
      if (res.destroyed || res.writableEnded) { fullStreams.delete(res); continue; }
      let seen = streamLastFrame.get(res);
      if (!seen) { seen = new Map(); streamLastFrame.set(res, seen); }
      if (seen.get(event) === dedupKey) continue;
      seen.set(event, dedupKey);
      res.write(frame);
    } catch { fullStreams.delete(res); }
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

// 常駐後網路切換可能讓分區保留失效的連線。只重試兩家服務的唯讀用量 GET。
async function readUsageApi(a) {
  const ses = session.fromPartition(partitionOf(a));
  const read = () => TYPES[a.type].api(a, ses);
  const epoch = epochOf(a.id);
  const canRetry = () => !loginWins.has(a.id) && epoch === epochOf(a.id) && accounts.includes(a);
  try { return await read(); }
  catch (e) {
    if (e.message !== 'NETWORK' || !['claude', 'claude-enterprise', 'codex'].includes(a.type) || !canRetry()) throw e;
    await reconnectSession(ses);
    if (!canRetry()) throw e;
    return read();
  }
}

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
    if (t.node) {
      windows = await withTimeout(t.node(a, await secretsOf(a), net), FETCH_TIMEOUT_MS);
      if (windows && windows.length) { pageFetchAt.delete(a.id); destroyWorker(a.id); }
    }

    // 先試 api 模式：用該帳號分區的 cookie 在主程序直接打，不開隱藏網頁。
    // 只有被 Cloudflare 擋下（CF_BLOCK）才退回開網頁的做法。
    if (!windows && t.api) {
      try {
        const raw = await withTimeout(readUsageApi(a), FETCH_TIMEOUT_MS);
        windows = t.parse(raw, a);
        if (windows && windows.length) { pageFetchAt.delete(a.id); destroyWorker(a.id); }
      } catch (e) {
        if (e.message !== 'CF_BLOCK' || !t.page) throw e;
      }
    }

    if (!windows && t.page) {
      if (loginWins.has(a.id)) return fail('LOADING');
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
  publishStream('usage', lastResults);
}

function broadcastMonitors(list) {
  lastMonitors = list;
  updateTrayTip();
  for (const w of [widget, monitorWin]) {
    if (alive(w)) w.webContents.send('monitors-update', list);
  }
  publishStream('monitors', list);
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
  if (!accounts.includes(a) || epochOf(a.id) !== ep || loginWins.has(a.id)) return;
  const retry = retryState.get(a.id);
  if (!force && retry && retry.next > Date.now()) return;
  // 每次都要重開隱藏網頁讀取的帳號（Gemini、自訂網址、沒填金鑰的 Ollama）：自動抓取最多每 5 分鐘一次。
  // 每次重開都是一個新的 100～200 MB 頁面，從頭載入整個網站；手動按「重新整理」不受限制
  const t = TYPES[a.type];
  if (!force && t && t.reload && Date.now() - (pageFetchAt.get(a.id) || 0) < PAGE_REFRESH_MIN_MS) return;
  if (!force && t && t.reload && selfHealth.isEco() && Date.now() - (pageFetchAt.get(a.id) || 0) < PAGE_REFRESH_MIN_MS * 2) return;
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
  const startedAt = Date.now();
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
  })().finally(() => {
    selfHealth.noteRefresh(Date.now() - startedAt);
    refreshing = null; pendingForce = false;
  });
  return refreshing;
}

// ---------- 通知 ----------
// 門檻、安靜時段、Webhook、事件紀錄都在 insights.js，這裡只負責把桌面通知彈出來（點通知可跳出小工具或登入頁）
function desktopNotify(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body });
  n.on('click', () => {
    if (typeof onClick === 'function') return onClick();
    if (!alive(widget)) createWidget();
    else { if (widgetDock) widgetDock.action('expand'); widget.show(); widget.focus(); }
  });
  n.show();
}

// ---------- 本機 AI 工具自動偵測與專案外部開啟 ----------
function detectLocalAccounts(env = process.env) {
  const home = os.homedir();
  const localApp = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const gemHome = env.GEMINI_CLI_HOME || path.join(home, '.gemini');
  const hasType = t => accounts.some(a => a.type === t);
  const out = [];
  const hasAgy = fs.existsSync(path.join(localApp, 'agy', 'bin', 'agy.exe'))
    || fs.existsSync(path.join(gemHome, 'antigravity-cli'))
    || fs.existsSync(path.join(gemHome, 'antigravity'));
  if (hasAgy && !hasType('gemini')) out.push({ type: 'gemini', name: 'Gemini（AGY）', reason: '已偵測到本機 AGY' });
  if (fs.existsSync(path.join(gemHome, 'oauth_creds.json')) && !hasType('gemini-cli')) out.push({ type: 'gemini-cli', name: 'Gemini CLI', reason: '已偵測到 oauth_creds.json' });
  if (fs.existsSync(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude')) && !hasType('claude')) out.push({ type: 'claude', name: 'Claude 個人版', reason: '已偵測到 Claude Code 設定' });
  if (fs.existsSync(env.CODEX_HOME || path.join(home, '.codex')) && !hasType('codex')) out.push({ type: 'codex', name: 'Codex', reason: '已偵測到 Codex 設定' });
  if (fs.existsSync(path.join(home, '.ollama')) && !hasType('ollama')) out.push({ type: 'ollama', name: 'Ollama', reason: '已偵測到本機 Ollama' });
  return out;
}

const addDetectedAccounts = storage.configChange(async typesFilter => {
  const want = Array.isArray(typesFilter) && typesFilter.length ? new Set(typesFilter) : null;
  const cands = detectLocalAccounts().filter(c => TYPES[c.type] && (!want || want.has(c.type)));
  if (!cands.length) return { added: 0, accounts: await Promise.all(accounts.map(publicAccount)) };
  const additions = cands.map(c => ({
    id: crypto.randomUUID().slice(0, 8), type: c.type, name: c.name,
    options: {}, secrets: {}, favorite: false, temporarySecrets: false, monthlyCost: 0, currency: 'TWD'
  }));
  await saveAccounts([...accounts, ...additions]);
  buildTray(); refreshAll(true);
  return { added: additions.length, accounts: await Promise.all(accounts.map(publicAccount)) };
});

const sessionPids = new Map(); // 'source:session' → CLI PID（僅存記憶體，供直接切回該對話終端機視窗）

const SESSION_WIN_CS = `
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class LlmSessionWin {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct PROCESSENTRY32 {
    public uint dwSize; public uint cntUsage; public uint th32ProcessID; public IntPtr th32DefaultHeapID;
    public uint th32ModuleID; public uint cntThreads; public uint th32ParentProcessID; public int pcPriClassBase;
    public uint dwFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
  }
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern bool Process32First(IntPtr h, ref PROCESSENTRY32 lppe);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern bool Process32Next(IntPtr h, ref PROCESSENTRY32 lppe);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  class WinInfo { public IntPtr Hwnd; public uint Pid; public string Title; public string Cls; public int Z; }

  static bool IsMultiTabHost(string exe) {
    return exe == "windowsterminal.exe" || exe == "code.exe" || exe == "code - insiders.exe"
      || exe == "cursor.exe" || exe == "windsurf.exe" || exe == "antigravity.exe";
  }
  static bool IsShellOrHost(string exe) {
    return IsMultiTabHost(exe) || exe == "powershell.exe" || exe == "pwsh.exe" || exe == "cmd.exe"
      || exe == "bash.exe" || exe == "zsh.exe" || exe == "openconsole.exe" || exe == "conhost.exe" || exe == "node.exe";
  }

  public static string FocusSession(string source, string project, uint hintPid, uint selfPid) {
    var parentOf = new Dictionary<uint, uint>();
    var exeOf = new Dictionary<uint, string>();
    IntPtr snap = CreateToolhelp32Snapshot(2, 0);
    if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return "ERR_SNAP";
    try {
      PROCESSENTRY32 pe = new PROCESSENTRY32();
      pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
      if (Process32First(snap, ref pe)) {
        do {
          parentOf[pe.th32ProcessID] = pe.th32ParentProcessID;
          exeOf[pe.th32ProcessID] = (pe.szExeFile ?? "").ToLowerInvariant();
        } while (Process32Next(snap, ref pe));
      }
    } finally { CloseHandle(snap); }

    // Exclude AI Monitor own launcher chain (start.bat -> npm -> electron), keep multi-tab hosts
    var selfChain = new HashSet<uint>();
    uint sc = selfPid;
    for (int i = 0; i < 10 && sc != 0 && !selfChain.Contains(sc); i++) {
      string sexe = exeOf.ContainsKey(sc) ? exeOf[sc] : "";
      if (sexe == "explorer.exe" || IsMultiTabHost(sexe)) break;
      selfChain.Add(sc);
      sc = parentOf.ContainsKey(sc) ? parentOf[sc] : 0;
    }

    var winsByPid = new Dictionary<uint, List<WinInfo>>();
    var allWins = new List<WinInfo>();
    int z = 0;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      var sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim();
      if (title.Length == 0) return true;
      var cb = new StringBuilder(128);
      GetClassName(hWnd, cb, 128);
      string cls = cb.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd") return true;
      uint wpid; GetWindowThreadProcessId(hWnd, out wpid);
      if (selfChain.Contains(wpid)) return true;
      if (cls == "ConsoleWindowClass" && (title.Contains("AI監控中心") || title.Contains("LLM \u80fd\u91cf\u7ad9"))) return true;
      var wi = new WinInfo { Hwnd = hWnd, Pid = wpid, Title = title, Cls = cls, Z = z++ };
      allWins.Add(wi);
      if (!winsByPid.ContainsKey(wpid)) winsByPid[wpid] = new List<WinInfo>();
      winsByPid[wpid].Add(wi);
      return true;
    }, IntPtr.Zero);

    string projLow = (project ?? "").ToLowerInvariant();
    string srcLow = (source ?? "").ToLowerInvariant();
    string[] srcKw = srcLow == "agy" ? new[] { "agy", "antigravity" }
      : srcLow == "codex" ? new[] { "codex", "openai" }
      : new[] { "claude" };

    Func<WinInfo, int, int> scoreWin = (w, baseScore) => {
      int score = baseScore - Math.Min(w.Z, 25);
      string tl = w.Title.ToLowerInvariant();
      if (projLow.Length > 0 && tl.Contains(projLow)) score += 85;
      foreach (var kw in srcKw) if (tl.Contains(kw)) { score += 45; break; }
      if (w.Cls == "CASCADIA_HOSTING_WINDOW_CLASS" || w.Cls == "ConsoleWindowClass") score += 25;
      return score;
    };

    var candidates = new List<uint>();
    if (hintPid != 0 && exeOf.ContainsKey(hintPid) && !selfChain.Contains(hintPid)) candidates.Add(hintPid);
    foreach (var kv in exeOf) {
      uint pid = kv.Key; string exe = kv.Value;
      if (selfChain.Contains(pid)) continue;
      uint p = parentOf.ContainsKey(pid) ? parentOf[pid] : 0;
      if (p != 0 && selfChain.Contains(p)) continue;
      bool liveParent = p != 0 && exeOf.ContainsKey(p);
      string pexe = liveParent ? exeOf[p] : "";
      if (srcLow == "agy") {
        // Interactive agy CLI always has a live parent shell/terminal; orphaned agy server daemons do not
        if (exe == "agy.exe" && liveParent && IsShellOrHost(pexe)) candidates.Add(pid);
        else if (exe == "language_server.exe" && liveParent && pexe == "antigravity.exe") candidates.Add(pid);
      } else if (srcLow == "codex") {
        if (exe == "codex.exe" && liveParent && (IsShellOrHost(pexe) || pexe == "explorer.exe")) candidates.Add(pid);
        else if (exe == "node.exe" && liveParent && (pexe == "powershell.exe" || pexe == "pwsh.exe" || pexe == "cmd.exe" || pexe == "windowsterminal.exe")) candidates.Add(pid);
      } else if (srcLow == "claude") {
        if (exe == "claude.exe" && liveParent && (IsShellOrHost(pexe) || pexe == "explorer.exe")) candidates.Add(pid);
        else if (exe == "node.exe" && liveParent && (pexe == "powershell.exe" || pexe == "pwsh.exe" || pexe == "cmd.exe" || pexe == "windowsterminal.exe")) candidates.Add(pid);
      }
    }

    WinInfo best = null; int bestScore = int.MinValue;
    bool hasLiveCli = candidates.Count > 0;

    foreach (uint startPid in candidates) {
      int bonus = (startPid == hintPid) ? 320 : 110;
      uint cur = startPid;
      var visited = new HashSet<uint>();
      for (int hop = 0; hop < 12 && cur != 0 && !visited.Contains(cur); hop++) {
        visited.Add(cur);
        string cexe = exeOf.ContainsKey(cur) ? exeOf[cur] : "";
        if (cexe == "explorer.exe") break;
        if (winsByPid.ContainsKey(cur)) {
          foreach (var w in winsByPid[cur]) {
            // Without the session PID, an unrelated CLI or node.exe may belong to another project.
            if (startPid != hintPid && (projLow.Length == 0 || !w.Title.ToLowerInvariant().Contains(projLow))) continue;
            int sc2 = scoreWin(w, bonus - hop * 3);
            if (sc2 > bestScore) { bestScore = sc2; best = w; }
          }
          break;
        }
        cur = parentOf.ContainsKey(cur) ? parentOf[cur] : 0;
      }
    }

    // Windows 11 DefTerm / ConPTY: interactive CLI is alive under explorer-parented shell hosted in WindowsTerminal
    if (best == null && hasLiveCli) {
      foreach (var w in allWins) {
        if (projLow.Length == 0 || !w.Title.ToLowerInvariant().Contains(projLow)) continue;
        string wexe = exeOf.ContainsKey(w.Pid) ? exeOf[w.Pid] : "";
        if (wexe == "windowsterminal.exe" || w.Cls == "CASCADIA_HOSTING_WINDOW_CLASS" || w.Cls == "ConsoleWindowClass"
          || wexe == "powershell.exe" || wexe == "pwsh.exe" || wexe == "cmd.exe") {
          int sc2 = scoreWin(w, 70);
          if (sc2 > bestScore) { bestScore = sc2; best = w; }
        }
      }
    }

    if (best == null) return "NOT_FOUND";
    if (IsIconic(best.Hwnd)) ShowWindowAsync(best.Hwnd, 9);
    else ShowWindowAsync(best.Hwnd, 5);
    IntPtr fg = GetForegroundWindow();
    uint fgPid;
    uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
    uint myTid = GetCurrentThreadId();
    bool attached = false;
    if (fgTid != 0 && fgTid != myTid) attached = AttachThreadInput(fgTid, myTid, true);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    BringWindowToTop(best.Hwnd);
    SetForegroundWindow(best.Hwnd);
    if (attached) AttachThreadInput(fgTid, myTid, false);
    return "FOCUSED:" + best.Title;
  }
}
`;

function focusLiveSessionWindow({ source, project, hintPid = 0 }) {
  if (process.platform !== 'win32' || !source) return Promise.resolve(false);
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const winPs = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (!fs.existsSync(winPs)) return Promise.resolve(false);
  let dllPath = '';
  try { dllPath = path.join(app.getPath('userData'), 'llm-session-win-v2.dll'); } catch { dllPath = ''; }
  const psScript = `
$ErrorActionPreference = 'Stop'
$dll = $env:LLM_SW_DLL
$loaded = $false
if ($dll -and (Test-Path -LiteralPath $dll)) {
  try { Add-Type -Path $dll; $loaded = $true } catch {}
}
if (-not $loaded) {
  $cs = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:LLM_SW_CS))
  if ($dll) {
    try { Add-Type -TypeDefinition $cs -OutputAssembly $dll; Add-Type -Path $dll; $loaded = $true } catch {}
  }
  if (-not $loaded) { Add-Type -TypeDefinition $cs }
}
$res = [LlmSessionWin]::FocusSession($env:LLM_SW_SOURCE, $env:LLM_SW_PROJECT, [uint32]$env:LLM_SW_HINT_PID, [uint32]$env:LLM_SW_SELF_PID)
Write-Output $res
`;
  const b64 = Buffer.from(psScript, 'utf16le').toString('base64');
  return new Promise(resolve => {
    let out = '', done = false;
    const finish = ok => { if (!done) { done = true; clearTimeout(timer); resolve(ok); } };
    let child;
    try {
      child = spawn(winPs, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', b64], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: {
          ...process.env,
          LLM_SW_SOURCE: String(source || ''),
          LLM_SW_PROJECT: String(project || ''),
          LLM_SW_HINT_PID: String(Number(hintPid) > 0 ? Number(hintPid) : 0),
          LLM_SW_SELF_PID: String(process.pid),
          LLM_SW_DLL: dllPath,
          LLM_SW_CS: Buffer.from(SESSION_WIN_CS, 'utf8').toString('base64')
        }
      });
    } catch { return resolve(false); }
    const timer = setTimeout(() => { try { child.kill(); } catch {} finish(false); }, 3500);
    child.stdout.on('data', d => { out += d.toString('utf8'); });
    child.on('error', () => finish(false));
    child.on('close', () => finish(out.includes('FOCUSED:')));
  });
}

function buildSessionResumeEncoded(aid, localApp) {
  const s = String(aid || '');
  const idx = s.indexOf(':');
  if (idx <= 0) return '';
  const source = s.slice(0, idx).toLowerCase();
  const sid = s.slice(idx + 1).trim();
  // 僅針對真實 UUID 格式工作階段自動帶入 --resume，杜絕任何指令注入風險
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid)) return '';
  let psCmd = '';
  if (source === 'agy') {
    const agyExe = path.join(localApp, 'agy', 'bin', 'agy.exe');
    psCmd = fs.existsSync(agyExe)
      ? `& '${agyExe.replace(/'/g, "''")}' --resume ${sid}`
      : `if (Get-Command agy -ErrorAction SilentlyContinue) { agy --resume ${sid} }`;
  } else if (source === 'claude') {
    psCmd = `if (Get-Command claude -ErrorAction SilentlyContinue) { claude --resume ${sid} }`;
  } else if (source === 'codex') {
    psCmd = `if (Get-Command codex -ErrorAction SilentlyContinue) { codex resume ${sid} }`;
  }
  return psCmd ? Buffer.from(psCmd, 'utf16le').toString('base64') : '';
}

function spawnAsync(bin, args, opts = {}) {
  return new Promise(resolve => {
    try {
      const child = spawn(bin, args, {
        detached: opts.detached !== false,
        stdio: 'ignore',
        windowsHide: !!opts.windowsHide,
        windowsVerbatimArguments: !!opts.windowsVerbatimArguments,
        cwd: opts.cwd
      });
      let settled = false;
      const done = ok => { if (!settled) { settled = true; if (ok) child.unref(); resolve(ok); } };
      child.once('spawn', () => done(true));
      child.once('error', () => done(false));
    } catch { resolve(false); }
  });
}

function findInPath(fileName) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const entry of dirs) {
    const d = entry.replace(/^"(.*)"$/, '$1');
    if (!path.isAbsolute(d)) continue;
    const full = path.join(d, fileName);
    try { if (fs.existsSync(full)) return full; } catch { /* WindowsApps 別名可能無 stat 權限 */ }
  }
  return '';
}

async function openProjectTarget(rawDir, target = 'explorer', aid = '', codeOnly = false) {
  const dir = path.resolve(rawDir);
  if (target === 'vscode') {
    if (process.platform === 'win32') {
      const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
      const prog = process.env.ProgramFiles || 'C:\\Program Files';
      const prog86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
      const agyExe = path.join(localApp, 'Programs', 'Antigravity', 'Antigravity.exe');
      const codeBins = [
        [path.join(localApp, 'Programs', 'Microsoft VS Code', 'Code.exe'), 'VS Code', ['-r', dir]],
        [path.join(prog, 'Microsoft VS Code', 'Code.exe'), 'VS Code', ['-r', dir]],
        [path.join(prog86, 'Microsoft VS Code', 'Code.exe'), 'VS Code', ['-r', dir]],
        [path.join(localApp, 'Programs', 'Microsoft VS Code Insiders', 'Code - Insiders.exe'), 'VS Code Insiders', ['-r', dir]]
      ];
      // 常駐看板明確指定 VS Code。其他入口保留既有的相容編輯器備援。
      if (!codeOnly) codeBins.push(
        [path.join(localApp, 'Programs', 'cursor', 'Cursor.exe'), 'Cursor', [dir]],
        [path.join(localApp, 'Programs', 'Windsurf', 'Windsurf.exe'), 'Windsurf', [dir]],
        [agyExe, 'Antigravity', [dir]]
      );
      if (!codeOnly && String(aid).startsWith('agy:') && fs.existsSync(agyExe) && !fs.existsSync(codeBins[0][0]) && !fs.existsSync(codeBins[1][0])) {
        if (await spawnAsync(agyExe, [dir], { cwd: dir })) return { ok: true, editor: 'Antigravity' };
      }
      for (const [bin, label, args] of codeBins) {
        if (fs.existsSync(bin) && await spawnAsync(bin, args, { cwd: dir })) return { ok: true, editor: label };
      }
      const portableCode = findInPath('Code.exe');
      if (portableCode && await spawnAsync(portableCode, ['-r', dir], { cwd: dir })) return { ok: true, editor: 'VS Code' };
      const codeCmd = findInPath('code.cmd');
      if (codeCmd && !/["%\r\n]/.test(codeCmd)) {
        // 自訂安裝的 PATH 通常只含 bin。優先開啟它上層的 Code.exe。
        const installed = path.resolve(path.dirname(codeCmd), '..', 'Code.exe');
        if (fs.existsSync(installed) && await spawnAsync(installed, ['-r', dir], { cwd: dir })) return { ok: true, editor: 'VS Code' };
        const cmdExe = process.env.ComSpec || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
        if (await spawnAsync(cmdExe, ['/d', '/v:off', '/s', '/c', `""${codeCmd}" -r ."`], { cwd: dir, windowsHide: true, windowsVerbatimArguments: true })) return { ok: true, editor: 'VS Code' };
      }
      return { ok: false, error: codeOnly ? '無法啟動 VS Code，請確認已安裝並可在 PATH 中找到 code。' : '找不到本機安裝的 VS Code（或 Cursor／Antigravity）' };
    }
    const bins = process.platform === 'darwin'
      ? ['/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code', '/Applications/Cursor.app/Contents/Resources/app/bin/cursor', 'code']
      : ['code', 'cursor'];
    for (const bin of bins) {
      if (codeOnly && /cursor/i.test(bin)) continue;
      if ((!path.isAbsolute(bin) || fs.existsSync(bin)) && await spawnAsync(bin, ['-r', dir], { cwd: dir })) return { ok: true };
    }
    return { ok: false, error: '找不到本機安裝的 VS Code' };
  }
  if (target === 'terminal') {
    if (process.platform === 'win32') {
      const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
      const sysRoot = process.env.SystemRoot || 'C:\\Windows';
      const cmdExe = process.env.ComSpec || path.join(sysRoot, 'System32', 'cmd.exe');
      const colon = String(aid || '').indexOf(':');
      const source = colon > 0 ? String(aid).slice(0, colon) : '';
      // 0. 優先直接尋找並切回該 AI Session 目前正在執行的終端機／IDE 視窗！
      if (source && await focusLiveSessionWindow({ source, project: path.basename(dir), hintPid: sessionPids.get(aid) || 0 })) {
        return { ok: true, mode: 'focused' };
      }
      // 若該對話視窗已關閉，開新終端機並自動以 --resume 續接同一個 Session（非 UUID 則單純開啟該專案目錄終端機）
      const resumeB64 = buildSessionResumeEncoded(aid, localApp);
      const pwsh7 = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
      const winPs = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const psBin = fs.existsSync(pwsh7) ? pwsh7 : winPs;
      const mode = resumeB64 && fs.existsSync(psBin) ? 'resumed' : 'opened';
      // 1. 優先嘗試開啟全新 Windows Terminal 視窗（-w new 確保跳到前景）
      const wtArgs = mode === 'resumed'
        ? ['-w', 'new', '-d', dir, psBin, '-NoExit', '-EncodedCommand', resumeB64]
        : ['-w', 'new', '-d', dir];
      if (await spawnAsync('wt.exe', wtArgs, { cwd: dir })) return { ok: true, mode };
      // 2. WindowsApps 執行別名若被 libuv 擋下 EACCES，透過 cmd start（ShellExecute）啟動 wt.exe
      if (fs.existsSync(path.join(localApp, 'Packages', 'Microsoft.WindowsTerminal_8wekyb3d8bbwe'))) {
        const wtCmd = mode === 'resumed'
          ? `start "" wt.exe -w new -d . "${psBin}" -NoExit -EncodedCommand ${resumeB64}`
          : 'start "" wt.exe -w new -d .';
        if (await spawnAsync(cmdExe, ['/d', '/c', wtCmd], { cwd: dir, windowsHide: true, windowsVerbatimArguments: true })) return { ok: true, mode };
      }
      // 3. 後備：透過 cmd start 配置獨立可見主控台視窗開啟 PowerShell 7／Windows PowerShell／CMD
      const psTail = resumeB64 ? ` -NoExit -EncodedCommand ${resumeB64}` : ' -NoExit';
      const shells = [
        [pwsh7, psTail],
        [winPs, psTail],
        [cmdExe, ' /k']
      ];
      for (const [sh, flag] of shells) {
        if (fs.existsSync(sh) && await spawnAsync(cmdExe, ['/d', '/c', `start "" "${sh}"${flag}`], { cwd: dir, windowsHide: true, windowsVerbatimArguments: true })) {
          return { ok: true, mode: sh === cmdExe ? 'opened' : mode };
        }
      }
      return { ok: false, error: '無法啟動 Windows 終端機或 PowerShell' };
    }
    if (process.platform === 'darwin') {
      if (await spawnAsync('open', ['-a', 'Terminal', dir], { cwd: dir })) return { ok: true };
    } else {
      for (const bin of ['x-terminal-emulator', 'gnome-terminal', 'konsole', 'xfce4-terminal']) {
        if (await spawnAsync(bin, [], { cwd: dir })) return { ok: true };
      }
    }
    return { ok: false, error: '找不到可用的終端機程式' };
  }
  // target === 'explorer'：Windows 以 explorer.exe /n, 開啟獨立新視窗，避免同路徑已開在背景時被瀏覽器擋住看不見
  if (process.platform === 'win32') {
    const explorerExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe');
    if (fs.existsSync(explorerExe) && await spawnAsync(explorerExe, ['/n,', `"${dir}"`], { cwd: dir, windowsVerbatimArguments: true })) {
      return { ok: true };
    }
  }
  const err = await shell.openPath(dir);
  return err ? { ok: false, error: err } : { ok: true };
}

// ---------- 登入 ----------
function closeLogin(id) {
  const current = loginWins.get(id);
  loginWins.delete(id);
  if (alive(current?.win)) current.win.destroy();
}

function openLogin(id) {
  const a = accounts.find(x => x.id === id);
  if (!a) return;
  const t = TYPES[a.type];
  // 只用 Token 的服務（例如 GitHub Copilot）→ 開設定視窗
  const url = usageUrlOf(a);
  if (t.tokenOnly || !url) return openManager(id);
  const existing = loginWins.get(id);
  if (alive(existing?.win)) return existing.focus();
  bumpEpoch(id);
  destroyWorker(id);
  const last = lastResults.find(x => x.id === id);
  const login = createLoginWindow({
    name: a.name, url, home: t.loginHome, cleanUA, ses: session.fromPartition(partitionOf(a)),
    reconnect: last?.code === 'NETWORK' || last?.code === 'TIMEOUT'
  });
  loginWins.set(id, login);
  login.win.on('closed', () => {
    if (loginWins.get(id) !== login) return;
    loginWins.delete(id);
    bumpEpoch(id);
    destroyWorker(id);
    retryState.delete(id);
    pageFetchAt.delete(id);
    const current = accounts.find(x => x.id === id);
    if (current) refreshOne(current, true).catch(logError);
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
    title: `AI監控中心 v${VERSION} — 管理帳號`,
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
    title: `AI監控中心 v${VERSION} — 告警與通知`,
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
  const name = `AI監控中心-事件紀錄-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`;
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
    title: `AI監控中心 v${VERSION} — API 監控`,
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
ipcMain.handle('accounts:detect', () => ({ candidates: detectLocalAccounts() }));
ipcMain.handle('accounts:addDetected', (_, types) => addDetectedAccounts(types));
ipcMain.handle('settings:hooks', () => hooksStatus());
ipcMain.handle('settings:toggleHook', (_, target) => setAgentHooks(target, 'toggle'));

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
  closeLogin(id);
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
  closeLogin(id);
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
      // 讀網頁文字：把正式的擷取器（以及若支援 node / api 模式也測一次）跑一次，比對它到底抓到什麼
      let parsed = null, parseErr = null, apiParsed = null, apiErr = null, nodeParsed = null, nodeErr = null;
      if (t.node) {
        try {
          nodeParsed = await withTimeout(t.node(a, await secretsOf(a), net), FETCH_TIMEOUT_MS);
        } catch (e) { nodeErr = String(e.message || e); }
      }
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
        版本: app.getVersion(), 帳號類型: a.type, 讀取方式: t.node ? '本機 CLI (AGY) 優先＋網頁備援' : t.api ? 'API 優先＋網頁備援' : '讀取網頁文字',
        設定的網址: usageUrlOf(a) || null,
        本機CLI結果: nodeParsed, 本機CLI錯誤: nodeErr,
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
        擷取出幾項額度: ((nodeParsed && nodeParsed.length) ? nodeParsed : (apiParsed && apiParsed.length) ? apiParsed : (parsed || [])).length,
        錯誤: parseErr || apiErr || nodeErr || '無'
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
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.hdr': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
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
  let hasLocalThree = null;
  const checkLocalThree = () => hasLocalThree ??= fs.existsSync(path.join(root, 'vendor/three/build/three.module.js'));
  const STATIC_STAT_TTL = 2000;
  const sendJSON = (res, data) => {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  const isLocalHost = (h, port = WEB_PORT) => h === `127.0.0.1:${port}` || h === `localhost:${port}`;
  const isLocalOrigin = (o, port = WEB_PORT) => o === `http://127.0.0.1:${port}` || o === `http://localhost:${port}`;
  const handleWeb = (req, res) => { (async () => {
    if (!isLocalHost(req.headers.host)) { res.writeHead(403); return res.end(); }
    const url = new URL(req.url, 'http://localhost');
    // YouTube 會限制純 IP（127.0.0.1）網域嵌入音樂，頁面請求自動轉往 localhost 以確保串流正常播放
    if (req.method === 'GET' && req.headers.host === `127.0.0.1:${WEB_PORT}` && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(302, { Location: `http://localhost:${WEB_PORT}${req.url}` });
      return res.end();
    }
    if (url.pathname === '/api/config-events' && req.method === 'GET') {
      if (configStreams.size >= 16) { res.writeHead(503); return res.end(); }
      const wantAll = url.searchParams.get('stream') === 'all';
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('data: ' + JSON.stringify(insights.publicSettings()) + '\n\n');
      configStreams.add(res);
      if (wantAll) {
        fullStreams.add(res);
        if (topologyStore) res.write('event: topology\ndata: ' + JSON.stringify(topologyStore.get()) + '\n\n');   // 重新連線時也能補到最新版
      }
      const heartbeat = setInterval(() => {
        try { if (!res.destroyed && !res.writableEnded) res.write(': keepalive\n\n'); } catch { close(); }
      }, 20000);
      if (heartbeat.unref) heartbeat.unref();
      const close = () => { clearInterval(heartbeat); configStreams.delete(res); fullStreams.delete(res); };
      req.on('close', close); res.on('close', close); res.on('error', close); return;
    }
    const readJsonBody = (limit = 16 * 1024) => new Promise((resolve, reject) => {
      let size = 0; const parts = [];
      req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too big')); req.destroy(); } else parts.push(c); });
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { reject(e); } });
      req.on('error', reject);
    });
    if (url.pathname === '/api/topology') {
      if (!topologyStore) { res.writeHead(503); return res.end(); }
      if (req.method === 'GET') return sendJSON(res, topologyStore.get());
      if (req.method !== 'POST' || !isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'topology') { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(256 * 1024); } catch { res.writeHead(400); return res.end(); }
      return sendJSON(res, topologyStore.save(body));
    }
    if (url.pathname === '/api/topology-suggest' && req.method === 'GET') {
      const scope = url.searchParams.get('scope') === 'api' ? 'api' : 'system';
      const rows = monitors ? monitors.failHours().map(r => ({ ...r, name: scope === 'api' ? Topology.hostOf(r.host) : r.system })) : [];
      return sendJSON(res, { items: Topology.suggest(rows, topologyStore ? topologyStore.get()[Topology.FIELD[scope]] : []) });
    }
    if (url.pathname === '/api/workspace' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'workspace') { res.writeHead(403); return res.end(); }
      try { return sendJSON(res, await changeWorkspace('select', url.searchParams.get('id'))); } catch (e) { res.writeHead(400); return res.end(JSON.stringify({ error: e.message })); }
    }
    if (url.pathname === '/api/status') return sendJSON(res, { serverTime: Date.now(), ecoMode: selfHealth.isEco(), settings: insights.publicSettings(), storageIssues: storage.issues, encryptionAvailable: await encryptionAvailable() });
    if (url.pathname === '/api/self-health') {
      const snap = () => {
        let appMetrics = null;
        try { if (typeof app.getAppMetrics === 'function') appMetrics = app.getAppMetrics(); } catch { /* 忽略 */ }
        const procMem = typeof process !== 'undefined' && typeof process.memoryUsage === 'function' ? process.memoryUsage() : null;
        let dataDir = '';
        try { dataDir = app.getPath('userData'); } catch { /* 忽略 */ }
        return selfHealth.snapshot({
          appMetrics, processMemory: procMem,
          sseClients: configStreams.size, fullSseClients: fullStreams.size,
          workers: Object.keys(workers).length, loginWindows: loginWins.size,
          staticCache, dataDir
        });
      };
      if (req.method === 'GET') return sendJSON(res, snap());
      if (req.method !== 'POST' || !isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'self-health') { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(); } catch { res.writeHead(400); return res.end(); }
      if (body?.action === 'cleanup') {
        const workerIds = Object.keys(workers);
        for (const id of workerIds) destroyWorker(id);
        const clearedCacheFiles = staticCache.size;
        staticCache.clear();
        try { insights && insights.flush && insights.flush(); } catch { /* 忽略 */ }
        try { tokenUsage && tokenUsage.flush && tokenUsage.flush(); } catch { /* 忽略 */ }
        try { agentLog && agentLog.flush && agentLog.flush(); } catch { /* 忽略 */ }
        try { if (typeof global !== 'undefined' && typeof global.gc === 'function') global.gc(); } catch { /* 忽略 */ }
        selfHealth.noteCleanup({ freedWorkers: workerIds.length, clearedCacheFiles });
        return sendJSON(res, { ok: true, freedWorkers: workerIds.length, clearedCacheFiles, snapshot: snap() });
      }
      if (body?.action === 'eco') {
        const eco = selfHealth.setEco(!!body.on);
        if (eco) { for (const id of Object.keys(workers)) destroyWorker(id); }
        if (typeof scheduleRefresh === 'function') scheduleRefresh();
        return sendJSON(res, { ok: true, ecoMode: eco, snapshot: snap() });
      }
      res.writeHead(400); return res.end(JSON.stringify({ ok: false, error: '不支援的操作' }));
    }
    if (url.pathname === '/api/open' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (!isLocalOrigin(origin) || req.headers['x-widget-action'] !== 'open') { res.writeHead(403); return res.end(); }
      const target = url.searchParams.get('target');
      if (target === 'accounts') openManager(); else if (target === 'monitors') openMonitorsWindow(); else if (target === 'settings') openSettingsWindow();
      return sendJSON(res, { ok: true });
    }
    // 通用事件：只收這台電腦上的程式（hooks）。網頁一律不行：
    // 瀏覽器送出的請求都會帶 Origin；自訂標頭 X-Agent-Event 也會觸發預檢，而這裡不回應 CORS，跨站網頁送不進來。
    if (url.pathname === '/api/agent-answer') {
      await questions.handle(req, res);
      publishStream('agents', { now: Date.now(), agents: agentList(), hasDecision: questions.hasPending(), hooks: hooksStatus() });
      return;
    }
    // 決策紀錄含題目與指令：讀取也要自訂標頭，別的網站讀不到也叫不動
    if (url.pathname === '/api/decisions') {
      if (req.headers['x-widget-action'] !== 'decisions' || (req.headers.origin && !isLocalOrigin(req.headers.origin))) { res.writeHead(403); return res.end(); }
      if (req.method === 'GET') return sendJSON(res, { items: decisionLog ? decisionLog.list() : [] });
      if (req.method !== 'POST' || !isLocalOrigin(req.headers.origin) || !decisionLog) { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(); } catch { res.writeHead(400); return res.end(); }
      if (body?.action === 'clear') { decisionLog.clear(); return sendJSON(res, { ok: true }); }
      const item = body?.action === 'reason' ? decisionLog.setReason(String(body.id || ''), String(body.text || '')) : null;
      if (!item) { res.writeHead(404); return res.end(); }
      return sendJSON(res, { ok: true, item });
    }
    if (url.pathname === '/api/agent-stuck' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'agent-stuck') { res.writeHead(403); return res.end(); }
      const ok = stuck.mute(url.searchParams.get('id'));
      publishStream('agents', { now: Date.now(), agents: agentList(), hasDecision: questions.hasPending(), hooks: hooksStatus() });
      return sendJSON(res, { ok });
    }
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
      const hookPid = Number(req.headers['x-agent-pid']);
      if (ev?.source && ev?.session) {
        const pidKey = String(ev.source).toLowerCase() + ':' + String(ev.session).trim();
        if (ev.event === 'end') sessionPids.delete(pidKey);
        else if (Number.isInteger(hookPid) && hookPid > 0) {
          if (sessionPids.size >= 128 && !sessionPids.has(pidKey)) sessionPids.delete(sessionPids.keys().next().value);
          sessionPids.set(pidKey, hookPid);
        }
      }
      if (tokenUsage && ev?.session && ev?.cwd) tokenUsage.noteProject(ev.source, ev.session, ev.cwd);
      if (ev?.questions) {
        if (questions.open(ev, res)) {
          agents.apply(ev);
          const key = String(ev.source || '').toLowerCase() + ':' + String(ev.session || '').trim();
          const list = agentList().map(a => a.id === key ? { ...a, state: 'waiting', wait: 'answer' } : a);
          publishStream('agents', { now: Date.now(), agents: list, hasDecision: true, hooks: hooksStatus() });
          return;
        }
        return sendJSON(res, { picks: null });
      }
      if (['end','idle','prompt','tool_done'].includes(ev?.event)) questions.cancel(ev.source+':'+ev.session);
      const ok = agents.apply(ev);
      if (ok) stuck.note(String(ev.source || '').toLowerCase() + ':' + String(ev.session).trim(), ev);
      if (ok) publishStream('agents', { now: Date.now(), agents: agentList(), hasDecision: questions.hasPending(), hooks: hooksStatus() });
      res.writeHead(ok ? 200 : 400, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok }));
    }
    if (url.pathname === '/api/hooks') {
      if (req.method === 'GET') return sendJSON(res, { ok: true, hooks: hooksStatus() });
      if (req.method !== 'POST' || !isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'hooks') { res.writeHead(403); return res.end(); }
      const r = setAgentHooks(url.searchParams.get('target') || 'claude', url.searchParams.get('mode') || 'toggle');
      return sendJSON(res, r);
    }
    if (url.pathname === '/api/accounts-detect') {
      if (req.method === 'GET') return sendJSON(res, { candidates: detectLocalAccounts() });
      if (req.method !== 'POST' || !isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'accounts-detect') { res.writeHead(403); return res.end(); }
      const body = await readJsonBody().catch(() => ({}));
      return sendJSON(res, await addDetectedAccounts(body.types));
    }
    if (url.pathname === '/api/account-action' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'account-action') { res.writeHead(403); return res.end(); }
      const id = url.searchParams.get('id'), act = url.searchParams.get('act') || 'retry';
      const a = accounts.find(x => x.id === id);
      if (!a) { res.writeHead(404); return res.end(JSON.stringify({ ok: false, error: '找不到此帳號' })); }
      if (act === 'login') openLogin(id);
      else if (act === 'open') openManager(id);
      else await refreshOne(a, true);
      return sendJSON(res, { ok: true, results: lastResults });
    }
    if (url.pathname === '/api/tokens/scan' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'token-scan') { res.writeHead(403); return res.end(); }
      if (tokenUsage) { await tokenUsage.scan(); afterTokenScan(); }
      return sendJSON(res, tokenUsage ? tokenUsage.summary() : { updated: 0 });
    }
    if (url.pathname === '/api/model-price' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'model-price') { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(); } catch { res.writeHead(400); return res.end(); }
      const key = String(body.model || '').trim().slice(0, 60);
      if (!key) { res.writeHead(400); return sendJSON(res, { ok: false, error: '請指定模型名稱' }); }
      const cur = { ...(insights.publicSettings().prices || {}) };
      if (body.prices === null) delete cur[key];
      else cur[key] = body.prices;
      const saved = await insights.saveSettings({ prices: cur });
      broadcast();
      const summary = tokenUsage ? tokenUsage.summary() : { updated: 0 };
      publishStream('tokens', summary);
      return sendJSON(res, { ok: true, settings: saved, summary });
    }
    if (url.pathname === '/api/monitor-check' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'monitor-check') { res.writeHead(403); return res.end(); }
      const id = url.searchParams.get('id');
      const rec = monitors && monitors.checkOne ? await monitors.checkOne(id) : null;
      if (!rec) { res.writeHead(404); return sendJSON(res, { ok: false, error: '找不到此監控項目' }); }
      return sendJSON(res, { ok: true, result: rec, list: lastMonitors });
    }
    if (url.pathname === '/api/monitor-history' && req.method === 'GET') {
      const id = url.searchParams.get('id');
      const win = url.searchParams.get('window') || '1h';
      const data = monitors && monitors.historyOf ? monitors.historyOf(id, win) : null;
      if (!data) { res.writeHead(404); return sendJSON(res, { ok: false, error: '找不到此監控項目' }); }
      return sendJSON(res, { ok: true, ...data });
    }
    if (url.pathname === '/api/monitor-check-system' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'monitor-check-system') { res.writeHead(403); return res.end(); }
      const sys = url.searchParams.get('system') || '';
      const out = monitors && monitors.checkSystem ? await monitors.checkSystem(sys) : { checked: 0 };
      return sendJSON(res, { ok: true, ...out, list: lastMonitors });
    }
    if (url.pathname === '/api/monitor-maintenance' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'monitor-maintenance') { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(); } catch { res.writeHead(400); return res.end(); }
      const out = monitors && monitors.setMaintenance ? monitors.setMaintenance(body.system, body.minutes) : { mutedUntil: 0 };
      return sendJSON(res, { ok: true, ...out, list: lastMonitors });
    }
    if (url.pathname === '/api/monitor-system-interval' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'monitor-system-interval') { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(); } catch { res.writeHead(400); return res.end(); }
      const out = monitors && monitors.setSystemInterval ? await monitors.setSystemInterval(body.system, body.intervalSec) : { updated: 0 };
      return sendJSON(res, { ok: true, ...out, list: lastMonitors });
    }
    if (url.pathname === '/api/monitor-pack' && req.method === 'GET') {
      const sys = url.searchParams.get('system') || '';
      const pack = monitors && monitors.exportSystemPack ? monitors.exportSystemPack(sys) : [];
      return sendJSON(res, { ok: true, system: sys || 'all', exportedAt: new Date().toISOString(), monitors: pack });
    }
    // 含金鑰的完整匯出：只回應本機頁面的主動要求
    if (url.pathname === '/api/monitor-pack-full') {
      if (req.method !== 'POST' || !isLocalOrigin(req.headers.origin) || req.headers['x-widget-action'] !== 'monitor-export-full') { res.writeHead(403); return res.end(); }
      if (!monitors || !monitors.exportFullPack) { res.writeHead(503); return res.end(); }
      return sendJSON(res, { ok: true, ...await monitors.exportFullPack('') });
    }
    if (url.pathname === '/api/monitor-import' && req.method === 'POST') {
      const action = req.headers['x-widget-action'];
      const combined = action === 'monitor-import-combined';
      if (!isLocalOrigin(req.headers.origin) || (!combined && action !== 'monitor-import')) { res.writeHead(403); return res.end(); }
      let body; try { body = await readJsonBody(12 * 1024 * 1024); } catch { res.writeHead(400); return res.end(); }
      try {
        if (combined && (!topologyStore || !body?.topology || !Number.isInteger(body.rev))) throw new Error('請等待拓撲同步完成再匯入');
        const options = combined ? { store: topologyStore, input: { ...body.topology, rev: body.rev } } : null;
        return sendJSON(res, { ok: true, ...await monitors.importPack(body?.monitors, options) });
      }
      catch (e) { return sendJSON(res, { ok: false, error: e.message }); }
    }
    if (url.pathname === '/api/warroom-report' && req.method === 'GET') {
      const fmt = url.searchParams.get('format') === 'csv' ? 'csv' : 'md';
      const warTools = require('./web/warroom-tools');
      const groups = new Map();
      for (const m of (lastMonitors || [])) {
        const k = m.system || '未分類';
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ m, level: m.level || 'unknown' });
      }
      const sysList = Array.from(groups, ([name, rows]) => ({
        name, rows, level: rows[0]?.level || 'unknown',
        issues: rows.filter(x => !['green', 'paused'].includes(x.level)),
        fails: rows.reduce((s, x) => s + (Number(x.m.fails) || 0), 0),
        uptime: rows[0]?.m.uptime ?? null,
        p95: Math.max(0, ...rows.map(x => Number(x.m.p95Ms) || 0)) || null
      }));
      const accts = (lastResults || []).map(p => {
        const wins = Array.isArray(p.windows) ? p.windows : [];
        const minW = wins.reduce((best, w) => (best == null || (100 - w.used) < (100 - best.used)) ? w : best, null);
        const left = minW ? Math.max(0, 100 - Number(minW.used || 0)) : null;
        return { p, win: minW, left, level: left == null ? 'unknown' : left <= 15 ? 'red' : left <= 35 ? 'yellow' : 'green', reason: p.ok ? '' : (p.error || '') };
      });
      const text = warTools.buildWarRoomReport({
        active: (lastMonitors || []).filter(m => m.enabled).length,
        counts: {
          green: (lastMonitors || []).filter(m => m.level === 'green').length,
          yellow: (lastMonitors || []).filter(m => m.level === 'yellow').length,
          recovering: (lastMonitors || []).filter(m => m.level === 'recovering').length,
          red: (lastMonitors || []).filter(m => m.level === 'red').length,
          unknown: (lastMonitors || []).filter(m => m.enabled && !['green','yellow','recovering','red'].includes(m.level)).length
        },
        systems: sysList, accounts: accts,
        minimum: accts.filter(a => a.left != null).sort((a, b) => a.left - b.left)[0] || null,
        sessions: agentList(), waiting: agentList().filter(a => a.state === 'waiting'), busy: agentList().filter(a => a.state === 'working').length
      }, { format: fmt });
      res.writeHead(200, {
        'Content-Type': fmt === 'csv' ? 'text/csv; charset=utf-8' : 'text/markdown; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="warroom-report.${fmt}"`
      });
      return res.end(text);
    }
    if (url.pathname === '/api/agents') {
      const view = req.method==='GET' && req.headers['x-widget-action']==='robot-questions' &&
        (!req.headers.origin || isLocalOrigin(req.headers.origin));
      if(view)questions.view();
      const hs = hooksStatus();
      const { installed, partial, interactive, claude, codex, agy } = hs;
      return sendJSON(res, { now: Date.now(), agents: view ? questions.attach(agentList()) : agentList(), hooks: { installed, partial, interactive, claude, codex, agy } });
    }
    if (url.pathname === '/api/news') return sendJSON(res, news ? await news.list() : { updated: 0, items: [] });
    if (url.pathname === '/api/tokens') return sendJSON(res, tokenUsage ? tokenUsage.summary() : { updated: 0 });
    // 回放：最近的 AI 員工事件（只有類型、工具名稱、專案資料夾名稱，沒有內容與路徑）
    if (url.pathname === '/api/agent-log') {
      const hours = Math.min(168, Math.max(1, Number(url.searchParams.get('hours')) || 24));
      return sendJSON(res, { now: Date.now(), events: agentLog ? agentLog.read({ sinceMs: Date.now() - hours * 3600e3, limit: 8000 }) : [] });
    }
    // 在檔案總管／VS Code／終端機開啟某位 AI 員工正在做的專案資料夾（路徑只在主程式記憶體；只接受本機網頁的 POST）
    if (url.pathname === '/api/agent-open' && req.method === 'POST') {
      if (!isLocalOrigin(req.headers.origin, WEB_PORT) || req.headers['x-widget-action'] !== 'open-agent') { res.writeHead(403); return res.end(); }
      const aid = url.searchParams.get('id');
      let dir = agents.cwdOf(aid) || (tokenUsage && tokenUsage.cwdOf ? tokenUsage.cwdOf(aid) : '');
      if (!dir && tokenUsage && tokenUsage.ensureCwd) dir = await tokenUsage.ensureCwd(aid);
      let ok = false;
      try { ok = !!dir && path.isAbsolute(dir) && fs.statSync(dir).isDirectory(); } catch { ok = false; }
      if (!ok) return sendJSON(res, { ok: false, error: '找不到這個專案的本機資料夾（路徑可能已移除或尚未掃描到）' });
      const target = url.searchParams.get('target') || 'explorer';
      return sendJSON(res, await openProjectTarget(dir, target, aid, url.searchParams.get('editor') === 'code'));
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
      if (url.searchParams.get('predictions') === '1') return sendJSON(res, { predictions: insights.predictions() });
      const days = Math.min(35, Math.max(1, Number(url.searchParams.get('days')) || 7));
      return sendJSON(res, {
        predictions: insights.predictions(),
        history: insights.historyFor(days * 24 * 3600e3),
        heatmap: typeof insights.burnHeatmap === 'function' ? insights.burnHeatmap(Math.max(days, 7) * 24 * 3600e3) : null,
        resets: typeof insights.resetSchedule === 'function' ? insights.resetSchedule() : [],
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
      if (!isLocalOrigin(req.headers.origin)) { res.writeHead(403); return res.end(); }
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
    // 靜態檔：記憶體快取（2 秒內免重做 fs.stat）＋ ETag（304）＋ brotli／gzip 預壓縮
    const cachedEntry = staticCache.get(file);
    if (cachedEntry && Date.now() - (cachedEntry.checkedAt || 0) < STATIC_STAT_TTL) {
      return sendStatic(req, res, file, cachedEntry);
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
      // 背景音樂採串流，避免輪播後把整份曲庫留在 Electron 的靜態快取。
      if (/\.(mp3|ogg)$/.test(file)) {
        return sendStatic(req,res,file,{size:st.size,etag:'"'+st.size+'-'+st.mtimeMs+'"'});
      }
      let entry = staticCache.get(file);
      const nowMs = Date.now();
      if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
        fs.readFile(file, (err2, buf) => {
          if (err2) { res.writeHead(404); return res.end('Not found'); }
          if (path.extname(file) === '.html' && checkLocalThree()) buf = Buffer.from(buf.toString('utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.160.0/', '/vendor/three/'));
          if (staticCache.size >= 180) staticCache.delete(staticCache.keys().next().value);
          entry = { mtimeMs: st.mtimeMs, size: st.size, checkedAt: nowMs, buf, etag: '"' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20) + '"', br: null, gz: null };
          staticCache.set(file, entry); sendStatic(req, res, file, entry);
        });
      } else { entry.checkedAt = nowMs; sendStatic(req, res, file, entry); }
    });
  })().catch(e => { logError(e); if (!res.headersSent) res.writeHead(500); res.end('Request failed'); }); };
  webServer = http.createServer(handleWeb)
    .listen(WEB_PORT, '127.0.0.1')
    .on('error', e => console.warn('網頁版伺服器啟動失敗：', e.message));
  // localhost 在 Windows 先解析成 ::1。只聽 IPv4 時，每條新連線都要等 IPv6 失敗才改走 IPv4。
  // ::1 同樣只有本機連得到；電腦停用 IPv6 時略過，網頁仍可用 127.0.0.1。
  webServerV6 = http.createServer(handleWeb)
    .listen(WEB_PORT, '::1')
    .on('error', () => { webServerV6 = null; });
}

let pendingImport = null;
ipcMain.handle('app:health', async () => ({ storageIssues: storage.issues, encryptionAvailable: await encryptionAvailable(), settings: insights.publicSettings() }));
ipcMain.handle('config:export', async () => {
  const r = await dialog.showSaveDialog({ defaultPath: 'llm-energy-config.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  const cleanOptions = a => Object.fromEntries(Object.entries(a.options || {}).filter(([k]) => ['org','models','gu','username','monthlyQuota','credsPath','project'].includes(k)));
  const data = { format: 'llm-energy-config', version: 1, accounts: accounts.map(a => ({ name: a.name, type: a.type, favorite: !!a.favorite, monthlyCost: a.monthlyCost || 0, currency: a.currency || 'TWD', temporarySecrets: !!a.temporarySecrets, options: cleanOptions(a) })), monitors: monitors.exportConfig(), topology: Topology.shared(topologyStore ? topologyStore.get() : {}), settings: { ...insights.publicSettings(), teams: { on: false }, snoozeUntil: 0, maintenanceUntil: 0 } };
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
  // 拓撲與現有關聯合併，不覆蓋；舊版備份沒有這一段
  if (topologyStore && data.topology && typeof data.topology === 'object') {
    const cur = topologyStore.get();
    try { topologyStore.save({ rev: cur.rev, ...Topology.union(cur, data.topology) }); } catch (e) { logError(e); }
  }
  applyWorkspace();
  scheduleRefresh();
  broadcast();
  if (alive(manager)) manager.webContents.send('accounts-imported');
  applyShortcut(); buildTray(); refreshAll(true);
  return { ok: true, note: '匯入完成。請重新登入、填入憑證並檢查監控網址後，再啟用。已還原一般設定；Teams 保持關閉，Webhook 需重新確認。' };
}));

let wallWin = null;
const wallWinFile = () => path.join(app.getPath('userData'), 'wall-window.json');
function readWallWinState() {
  return storage.read(wallWinFile(), { autoOpen: false }, x => x && typeof x === 'object');
}
function saveWallWinState(patch) {
  const cur = readWallWinState();
  storage.write(wallWinFile(), { ...cur, ...patch });
}
function openWallWindow(focus = '') {
  const focusStr = typeof focus === 'string' && focus.trim() ? focus.trim() : '';
  const targetUrl = `http://localhost:${WEB_PORT}/?board=1${focusStr ? '&focus=' + encodeURIComponent(focusStr) : ''}`;
  if (alive(wallWin)) {
    if (wallWin.isMinimized()) wallWin.restore();
    wallWin.show();
    wallWin.focus();
    if (focusStr) wallWin.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('warroom-focus',{detail:${JSON.stringify(focusStr)}}))`).catch(() => {});
    return wallWin;
  }
  const saved = readWallWinState();
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const preferred = displays.find(d => d.id !== primary.id) || primary;
  const area = preferred.workArea;
  const bounds = {
    x: Number.isFinite(saved.x) ? saved.x : area.x + 24,
    y: Number.isFinite(saved.y) ? saved.y : area.y + 24,
    width: Number.isFinite(saved.width) ? Math.max(960, saved.width) : Math.min(1600, area.width - 48),
    height: Number.isFinite(saved.height) ? Math.max(640, saved.height) : Math.min(960, area.height - 48)
  };
  const onAny = displays.some(d => bounds.x >= d.workArea.x - 100 && bounds.x < d.workArea.x + d.workArea.width && bounds.y >= d.workArea.y - 60 && bounds.y < d.workArea.y + d.workArea.height);
  if (!onAny) { bounds.x = area.x + 24; bounds.y = area.y + 24; }
  wallWin = new BrowserWindow({
    ...bounds,
    minWidth: 820, minHeight: 560,
    title: 'AI監控中心 — 系統資訊戰情室',
    backgroundColor: '#0b1128',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  const persistBounds = () => {
    if (!alive(wallWin) || wallWin.isMinimized()) return;
    const b = wallWin.getBounds();
    saveWallWinState({ x: b.x, y: b.y, width: b.width, height: b.height, fullscreen: wallWin.isFullScreen() });
  };
  wallWin.on('moved', persistBounds);
  wallWin.on('resized', persistBounds);
  wallWin.on('enter-full-screen', persistBounds);
  wallWin.on('leave-full-screen', persistBounds);
  wallWin.on('closed', () => { wallWin = null; });
  wallWin.loadURL(targetUrl).catch(logError);
  if (saved.fullscreen) wallWin.setFullScreen(true);
  return wallWin;
}
const openWeb = () => shell.openExternal(`http://localhost:${WEB_PORT}/`);
const openWall = (focus = '') => {
  const focusStr = typeof focus === 'string' && focus.trim() ? focus.trim() : '';
  if (alive(wallWin)) return openWallWindow(focusStr);
  shell.openExternal(`http://localhost:${WEB_PORT}/?board=1${focusStr ? '&focus=' + encodeURIComponent(focusStr) : ''}`);
};

// ---------- AI 員工清單：hooks 事件＋紀錄檔 ----------
function agentList() {
  return agents.list({
    logSessions: tokenUsage ? tokenUsage.recentSessions() : {},
    gone: tokenUsage ? tokenUsage.goneSessions() : null,
    tokens: tokenUsage ? tokenUsage.sessionTokens() : {},
    costs: tokenUsage ? tokenUsage.sessionCosts() : {},
    hasCwd: id => tokenUsage && tokenUsage.hasCwd ? tokenUsage.hasCwd(id) : false
  }).map(a => { const s = stuck.check(a); return s ? { ...a, stuck: s } : a; });
}
// 每次掃描後：檢查花費預算並推播最新 Token 摘要與 AI 員工清單（含最新 canOpen 狀態）
function afterTokenScan() {
  try {
    if (!tokenUsage) return;
    const s = tokenUsage.summary();
    if (insights) insights.checkCost(s.costs || {});
    stuck.usage(tokenUsage.sessionCosts());
    publishStream('tokens', s);
    publishStream('agents', { now: Date.now(), agents: agentList(), hasDecision: questions.hasPending(), hooks: hooksStatus() });
  } catch (e) { logError(e); }
}
const aiReport = (days = 7) => reportLib.buildReport({
  summary: tokenUsage ? tokenUsage.summary(days) : {}, events: agentLog ? agentLog.read({ sinceMs: Date.now() - days * 86400e3, limit: Infinity }) : [], days });
function startTokenScan() {
  tokenUsage = createTokenUsage({ cacheFile: path.join(app.getPath('userData'), 'token-usage-cache.json'), prices: () => (insights ? insights.settings().prices : null) });
  // 螢幕鎖定或睡眠時沒人在用 AI，也沒人看畫面：暫停掃描，回來立刻補掃一次
  let scanPaused = false;
  const run = () => { if (!scanPaused) tokenUsage.scan().then(afterTokenScan).catch(logError); };
  const t0 = setTimeout(run, 800);                   // 開機讓小工具先畫出第一幀，隨即掃描紀錄檔與專案路徑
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
// 系統匣：安裝／移除 AI 員工即時事件 hooks（支援 Claude Code、Codex、AGY；一定先問、先備份）
const HOOK_META = {
  claude: {
    name: 'Claude Code',
    backupName: 'settings.json.bak-llm-energy',
    installNote: '事件、權限確認與選擇題傳至本機。3D 頁面開啟時最多等待 90 秒，可直接在 3D 網頁回答與核准，免切回 CLI；題目與你的回覆會存在這台電腦的決策紀錄（可隨時清除）。\n需要電腦裝有 Node.js；裝好後開「新的」Claude Code 對話才會生效。',
    doneMsg: '已安裝（含 3D 頁面直接回答／核准），請開一個新的 Claude Code 對話。',
    interactive: true
  },
  codex: {
    name: 'Codex',
    backupName: 'hooks.json.bak-llm-energy',
    installNote: 'Codex 執行指令、詢問選擇或等待權限核准（PermissionRequest）時，可直接在 3D 頁面點選允許／拒絕或回答，免切回 CLI；題目與你的回覆會存在這台電腦的決策紀錄（可隨時清除）。\n需要電腦裝有 Node.js；裝好後請在 Codex 終端機執行 /hooks 信任設定並開新對話即可生效。',
    doneMsg: '已安裝（含 3D 頁面直接核准／回答）。請在 Codex 終端機執行 /hooks 確認信任後開啟新對話。',
    interactive: true
  },
  agy: {
    name: 'AGY（Antigravity）',
    backupName: 'hooks.json.bak-llm-energy',
    installNote: 'AGY 提出選擇題（ask_question）、沙箱外指令授權或計畫書審核時，會直接在 3D 頁面彈出決策卡片讓你回覆，免切回 CLI；題目與你的回覆會存在這台電腦的決策紀錄（可隨時清除）。\n需要電腦裝有 Node.js；裝好後開一個新的 AGY 對話即可生效。',
    doneMsg: '已安裝（含 3D 頁面直接回答／核准），請開一個新的 AGY 對話即可生效。',
    interactive: true
  }
};

function setAgentHooks(target = 'claude', mode = 'toggle') {
  if (!Object.hasOwn(HOOK_META, target)) return { ok: false, error: '不支援的 Hooks 目標' };
  const meta = HOOK_META[target];
  const st = claudeHooks.statusTarget(target);
  if (!st.ok) return { ok: false, error: `讀不到 ${meta.name} 設定：${st.error}` };
  const removing = mode === 'remove' || (mode === 'toggle' && (st.installed || st.partial));
  try {
    const out = removing
      ? claudeHooks.removeTarget(target)
      : claudeHooks.installTarget(target, { interactive: meta.interactive, hookDir: path.join(app.getPath('userData'), 'hooks') });
    hooksStatusCache = null;
    try { buildTray(); } catch { /* 測試環境無系統匣 */ }
    const hs = hooksStatus();
    publishStream('agents', { now: Date.now(), agents: agentList(), hooks: hs });
    return { ok: true, removed: removing, message: removing ? `${meta.name} Hooks 已移除` : meta.doneMsg, backup: out.backup || '', hooks: hs };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

async function toggleAgentHooks(target = 'claude') {
  const meta = HOOK_META[target] || HOOK_META.claude;
  const st = claudeHooks.statusTarget(target);
  if (!st.ok) { dialog.showErrorBox(`${meta.name} 即時事件`, `讀不到 ${meta.name} 設定：` + st.error); return; }
  const removing = st.installed || st.partial;
  const r = await dialog.showMessageBox({
    type: 'question', buttons: [removing ? '移除' : '安裝', '取消'], defaultId: 1, cancelId: 1, title: `${meta.name} 即時事件`,
    message: removing ? `要移除 AI監控中心的 ${meta.name} hooks 嗎？` : `要讓 ${meta.name} 即時把工作與待審核狀態送到 3D 島嗎？`,
    detail: removing
      ? '只會移除 AI監控中心自己加的項目，其他 hooks 不動。'
      : `會在 ${st.settingsFile} 加入 hooks（先備份成 ${meta.backupName}）。\n${meta.installNote}`
  });
  if (r.response !== 0) return;
  try {
    const out = removing
      ? claudeHooks.removeTarget(target)
      : claudeHooks.installTarget(target, { interactive: meta.interactive, hookDir: path.join(app.getPath('userData'), 'hooks') });
    dialog.showMessageBox({ type: 'info', title: `${meta.name} 即時事件`, message: removing ? '已移除。' : meta.doneMsg, detail: out.backup ? '備份：' + out.backup : '' });
  } catch (e) { dialog.showErrorBox(`${meta.name} 即時事件`, '沒有完成：' + e.message); }
  hooksStatusCache = null;
  buildTray();
}
const toggleClaudeHooks = () => toggleAgentHooks('claude');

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
  tray.setToolTip([`AI監控中心 v${VERSION}`, ...lines].join('\n').slice(0, 127));
}

function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.setToolTip('AI監控中心');
    tray.on('click', toggleWidget);
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '顯示 / 隱藏小工具', click: toggleWidget },
    { label: '開啟網頁版', click: openWeb },
    { label: '開啟常駐看板（瀏覽器）', click: () => openWall() },
    { label: '開啟獨立戰情室視窗（副螢幕）', click: () => openWallWindow() },
    {
      label: '啟動時自動開啟戰情室視窗', type: 'checkbox',
      checked: !!readWallWinState().autoOpen,
      click: item => { saveWallWinState({ autoOpen: !!item.checked }); if (item.checked) openWallWindow(); }
    },
    { label: '立即重新整理', click: refreshAll },
    { type: 'separator' },
    {
      label: '登入帳號',
      submenu: accounts.length
        ? accounts.map(a => ({ label: a.name, click: () => openLogin(a.id) }))
        : [{ label: '（還沒有帳號）', enabled: false }]
    },
    { label: '管理帳號…', click: () => openManager() },
    { label: '監控設定（API／網頁／主機）…', click: () => openMonitorsWindow() },
    { label: 'AI 工作回放（網頁）', click: () => shell.openExternal(`http://localhost:${WEB_PORT}/replay.html`) },
    { label: '複製 AI 工作報告（7 天）', click: () => { clipboard.writeText(aiReport(7)); desktopNotify('AI 工作報告', '已複製到剪貼簿，可以直接貼到 Teams 或信件'); } },
    { label: '匯出 AI 工作報告…', click: () => exportAiReport().catch(logError) },
    { label: '告警與通知設定…', click: () => openSettingsWindow() },
    {
      label: 'AI 員工即時事件（Hooks）',
      submenu: (() => {
        const hs = hooksStatus();
        const labelFor = (name, st) => st && st.installed ? `${name}：已安裝（點此移除）…`
          : st && st.partial ? `${name}：部分安裝（點此移除）…` : `${name}：安裝…`;
        return [
          { label: labelFor('Claude Code', hs.claude || hs), click: () => toggleAgentHooks('claude').catch(logError) },
          { label: labelFor('Codex', hs.codex), click: () => toggleAgentHooks('codex').catch(logError) },
          { label: labelFor('AGY（Antigravity）', hs.agy), click: () => toggleAgentHooks('agy').catch(logError) }
        ];
      })()
    },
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
      dailyExtra: () => reportLib.dailyLines({ summary: tokenUsage ? tokenUsage.summary() : null }),   // 每日摘要附上 AI 用量與估算花費
      explainApi: alertMerge.explain
    });
    await insights.load();
    news = createNews({ fetchImpl: (u, i) => net.fetch(u, i) });   // 3D 場景新聞看板（AI 與科技新聞）
    agentLog = createAgentLog({ file: path.join(app.getPath('userData'), 'agent-events.jsonl') });
    decisionLog = createDecisionLog({ file: path.join(app.getPath('userData'), 'decisions.json'), onError: logError });
    topologyStore = createTopologyStore({ file: path.join(app.getPath('userData'), 'topology.json'), onChange: doc => publishStream('topology', doc) });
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
    if (readWallWinState().autoOpen) setTimeout(() => openWallWindow(), 1200);
    for (const name of ['display-removed', 'display-metrics-changed']) screen.on(name, () => { if (widgetDock) widgetDock.displayChanged(); });

    ipcMain.on('refresh', () => { if (lastResults.length || !accounts.length) broadcast(); refreshAll(); });
    ipcMain.on('login', (_, id) => openLogin(id));
    ipcMain.on('hide', () => { if (alive(widget)) widget.hide(); });
    ipcMain.on('dock-trace', (_, data) => dockTrace('page', data && typeof data === 'object' ? data : { raw: String(data) }));
    ipcMain.on('open-web', openWeb);
    ipcMain.on('open-wall', (_, focus) => openWall(focus));
    ipcMain.on('open-wall-window', (_, focus) => openWallWindow(focus));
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
    // 定時工作：每 60 秒更新額度歷史、每日摘要與 AI 員工久候二次提醒
    const heartbeat = setInterval(() => {
      try {
        insights.tick();
        const list = agentList();
        if (insights.checkLongWaiting) insights.checkLongWaiting(list);
        for (const { agent, why } of stuck.news(list)) insights.agentStuck(agent, why);
        for (const x of alertMerge.overdue()) insights.alert({ kind: 'api-down', level: 'bad', channel: 'api', title: `🔴 API 異常 · ${x.name}`, body: x.body });
      } catch (e) { logError(e); }
    }, 60 * 1000);
    if (heartbeat.unref) heartbeat.unref();

    refreshAll();
    // 用量抓取：每次抓完才排下一次（間隔讀目前設定）。螢幕鎖定或電腦睡眠時不抓，回來立刻補抓一次
    let paused = false;
    const nextDelay = () => {
      const base = Math.max(30, Number(insights.settings().usageRefreshSec) || REFRESH_MS / 1000) * 1000;
      return selfHealth.isEco() ? Math.max(120000, base * 2) : base;
    };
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
    try { dialog.showErrorBox('AI監控中心啟動失敗', '初始化設定或視窗時發生錯誤：\n' + String(e && e.message || e)); } catch { /* 忽略 */ }
    app.exit(1);
  });

  app.on('before-quit', () => {
    clearTimeout(refreshTimer);
    for (const id of Object.keys(workers)) destroyWorker(id);
    for (const id of loginWins.keys()) closeLogin(id);
    for (const res of [...configStreams]) { try { if (!res.destroyed) res.end(); } catch { /* 忽略 */ } }
    configStreams.clear();
    fullStreams.clear();
    try { webServer && webServer.close(); webServerV6 && webServerV6.close(); } catch { /* 忽略 */ }
    try { insights && insights.flush(); } catch { /* 忽略 */ }
    try { tokenUsage && tokenUsage.flush(); } catch { /* 忽略 */ }
    try { agentLog && agentLog.flush(); } catch { /* 忽略 */ }
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());

  // 關閉所有視窗時不結束，繼續留在系統匣
  app.on('window-all-closed', e => e.preventDefault());
}
