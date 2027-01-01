// =============================================================
//  常駐監控的「記憶與提醒」：
//    ‧ 用量歷史（每個額度一條時間序列，保留 35 天）
//    ‧ 耗盡預測（照最近的消耗速度，會不會在重置前用完）
//    ‧ 告警（自訂門檻、安靜時段、桌面通知 + Microsoft Teams）
//    ‧ 事件紀錄（保留 90 天，可匯出 CSV）
//    ‧ 每日摘要
//  這個檔案不依賴 Electron，需要的東西都由 main.js 傳進來，所以可以單獨測試
//  （見 test-insights.js）。
// =============================================================
const fs = require('fs');
const storage = require('./storage');
const path = require('path');
const Workspaces = require('./web/workspaces');

const MIN = 60e3, HOUR = 3600e3, DAY = 24 * HOUR;
const SAMPLE_EVERY = 10 * MIN;      // 數值沒變時，最多隔多久記一筆
const KEEP_HISTORY = 35 * DAY;
const COARSE_AFTER = 7 * DAY;       // 超過 7 天的資料降成每小時一筆
const KEEP_EVENTS = 90 * DAY;
const MAX_EVENTS = 5000;

const DEFAULTS = {
  thresholds: [20, 5],              // 剩餘百分比低於這些值時各提醒一次
  predict: true,
  snoozeUntil: 0, maintenanceUntil: 0,
  usageRefreshSec: 60,                    // 預測會在重置前用完時提醒
  quiet: { on: false, from: '22:00', to: '08:00' },
  teams: { on: false, usage: true, api: true, daily: false, format: 'auto' },
  daily: { on: false, time: '09:00' },
  shortcut: { on: true, key: 'Control+Alt+L' },
  costBudget: { on: false, dailyUsd: 0, monthlyUsd: 0 },     // AI 花費預算（估算值）；0＝不限
  agentAlerts: true,                                          // AI 員工進入「等你批准」時通知
  useBeforeReset: true,                                       // 額度將在 30 分鐘內重置且仍剩 ≥60% 時發出防浪費輕提示
  prices: {}                                                  // 覆寫單價：{ "模型名稱的一段": [輸入, 輸出, 快取讀, 快取寫] }（每百萬 tokens 美元）
};

const hhmm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : null; };
const pad = n => String(n).padStart(2, '0');
const fmtTime = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtDate = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${fmtTime(t)}`; };

module.exports = function createInsights({ dir, encrypt, decrypt, fetchImpl, desktopNotify, onAlert, now = () => Date.now(), version = '', dailyExtra = null, explainApi = null }) {
  const file = name => path.join(dir(), name);
  const readJSON = (name, fallback) => storage.read(file(name), fallback, x => Array.isArray(fallback) ? Array.isArray(x) : x && typeof x === 'object' && !Array.isArray(x));
  const writeJSON = (name, data) => storage.write(file(name), data);

  let settings = JSON.parse(JSON.stringify(DEFAULTS));
  let history = {};        // key -> { id, name, label, s: [[t, used], ...] }
  let events = [];         // 新的在後面
  let histDirty = false;
  let histRev = 0;         // 歷史資料異動版本，供 historyFor / burnHeatmap 快取命中
  const histCache = new Map();
  const sampled = new Map();
  const state = {};        // key -> { left, predictedFor }
  let lastDailyDay = '';
  let lastTeamsFail = 0;
  let teamsUrlSet = false; // 公開設定只需知道網址是否可用，不保留解密後的 Webhook
  let lastResults = [];

  // ---------- 設定 ----------
  async function load({ settingsOnly = false } = {}) {
    const s = readJSON('settings.json', {});
    settings = {
      ...DEFAULTS, ...s,
      quiet: { ...DEFAULTS.quiet, ...(s.quiet || {}) },
      teams: { ...DEFAULTS.teams, ...(s.teams || {}) },
      daily: { ...DEFAULTS.daily, ...(s.daily || {}) },
      shortcut: { ...DEFAULTS.shortcut, ...(s.shortcut || {}) },
      costBudget: { ...DEFAULTS.costBudget, ...(s.costBudget || {}) },
      prices: cleanPrices(s.prices)
    };
    settings.thresholds = cleanThresholds(settings.thresholds);
    settings.workspaces = Workspaces.normalize(settings.workspaces);
    teamsUrlSet = !!(await teamsUrl());
    if (settingsOnly) return;
    history = readJSON('usage-history.json', {});
    if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
    events = readJSON('events.json', []);
    if (!Array.isArray(events)) events = [];
    events = events.filter(e => e && typeof e === 'object').map(e => ({ ...e, id: e.id || require('crypto').randomUUID() }));
    lastDailyDay = readJSON('daily-state.json', {}).day || '';
    trim();
    histRev++;
    histCache.clear();
  }

  function cleanPrices(v) {
    const out = {};
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k, p] of Object.entries(v).slice(0, 30)) {
        if (!k || k.length > 60 || !Array.isArray(p) || p.length < 2 || p.length > 4 || !p.every(n => Number.isFinite(Number(n)) && Number(n) >= 0 && Number(n) < 10000)) continue;
        out[k] = p.map(Number);
      }
    }
    return out;
  }
  const money = n => { const x = Number(n); return Number.isFinite(x) && x >= 0 ? Math.min(1e7, Math.round(x * 100) / 100) : 0; };

  function cleanThresholds(v) {
    const list = (Array.isArray(v) ? v : String(v || '').split(/[,，\s]+/))
      .map(Number).filter(n => Number.isFinite(n) && n > 0 && n < 100);
    const uniq = [...new Set(list.map(n => Math.round(n)))].sort((a, b) => b - a).slice(0, 5);
    return uniq.length ? uniq : DEFAULTS.thresholds.slice();
  }

  // 給設定視窗看的版本：Webhook 網址含金鑰，不往外傳，只說有沒有設
  const publicSettings = () => ({
    thresholds: settings.thresholds, predict: !!settings.predict,
    snoozeUntil: settings.snoozeUntil || 0, maintenanceUntil: settings.maintenanceUntil || 0,
    usageRefreshSec: settings.usageRefreshSec || 60,
    workspaces: Workspaces.normalize(settings.workspaces),
    quiet: { ...settings.quiet },
    teams: { on: !!settings.teams.on, usage: !!settings.teams.usage, api: !!settings.teams.api, daily: !!settings.teams.daily, format: settings.teams.format || 'auto', urlSet: teamsUrlSet },
    daily: { ...settings.daily },
    shortcut: { ...settings.shortcut },
    costBudget: { ...settings.costBudget }, agentAlerts: settings.agentAlerts !== false, useBeforeReset: settings.useBeforeReset !== false, prices: { ...settings.prices }
  });

  async function saveSettings(input = {}, commit = true) {
    const next = JSON.parse(JSON.stringify(settings));
    if (input.workspaces !== undefined) next.workspaces = Workspaces.normalize(input.workspaces);
    for (const k of ['snoozeUntil', 'maintenanceUntil']) if (input[k] !== undefined) {
      if (!Number.isFinite(Number(input[k])) || Number(input[k]) < 0) throw new Error('時間格式不正確');
      next[k] = Number(input[k]);
    }
    if (input.usageRefreshSec !== undefined) next.usageRefreshSec = Math.max(30, Math.min(3600, Number(input.usageRefreshSec) || 60));
    if (input.thresholds !== undefined) next.thresholds = cleanThresholds(input.thresholds);
    if (input.predict !== undefined) next.predict = !!input.predict;
    if (input.quiet) {
      next.quiet.on = !!input.quiet.on;
      if (hhmm(input.quiet.from) !== null) next.quiet.from = input.quiet.from;
      if (hhmm(input.quiet.to) !== null) next.quiet.to = input.quiet.to;
    }
    if (input.daily) {
      next.daily.on = !!input.daily.on;
      if (hhmm(input.daily.time) !== null) next.daily.time = input.daily.time;
    }
    if (input.shortcut) {
      next.shortcut.on = !!input.shortcut.on;
      const k = String(input.shortcut.key || '').trim();
      if (k && k.length <= 40) next.shortcut.key = k;
    }
    if (input.costBudget) {
      next.costBudget = { on: !!input.costBudget.on, dailyUsd: money(input.costBudget.dailyUsd), monthlyUsd: money(input.costBudget.monthlyUsd) };
    }
    if (input.agentAlerts !== undefined) next.agentAlerts = !!input.agentAlerts;
    if (input.useBeforeReset !== undefined) next.useBeforeReset = !!input.useBeforeReset;
    if (input.prices !== undefined) next.prices = cleanPrices(input.prices);
    if (input.teams) {
      for (const k of ['on', 'usage', 'api', 'daily']) if (input.teams[k] !== undefined) next.teams[k] = !!input.teams[k];
      if (input.teams.format && ['auto', 'teams', 'discord', 'slack', 'telegram', 'generic'].includes(input.teams.format)) next.teams.format = input.teams.format;
      // url：undefined＝不變、''＝清除、其他＝更新
      if (input.teams.url === '') delete next.teams.urlEnc;
      else if (typeof input.teams.url === 'string') {
        const u = input.teams.url.trim();
        let ok = false;
        try { ok = new URL(u).protocol === 'https:'; } catch { /* 格式不對 */ }
        if (!ok) throw new Error('Teams Webhook 網址必須是 https:// 開頭的完整網址');
        next.teams.urlEnc = await encrypt(u, !!input.teams.temporary);
      }
    }
    if (!commit) return next;
    writeJSON('settings.json', next);
    if (next.teams.urlEnc !== settings.teams.urlEnc) teamsUrlSet = !!next.teams.urlEnc;
    settings = next;
    return publicSettings();
  }

  // ---------- 歷史 ----------
  const keyOf = (id, label) => id + '|' + String(label).replace(/（.*?）/g, '').trim();   // 標籤裡的金額／點數會變，去掉才是穩定的鍵

  function trim() {
    const t = now();
    for (const k of Object.keys(history)) {
      const h = history[k];
      if (!h || !Array.isArray(h.s)) { delete history[k]; continue; }
      let s = h.s.filter(p => Array.isArray(p) && p[0] >= t - KEEP_HISTORY);
      // 舊資料降成每小時一筆，檔案才不會無限長大
      const out = []; let lastHour = -1;
      for (const p of s) {
        if (p[0] >= t - COARSE_AFTER) { out.push(p); continue; }
        const hr = Math.floor(p[0] / HOUR);
        if (hr !== lastHour) { out.push(p); lastHour = hr; }
      }
      if (!out.length) delete history[k]; else h.s = out;
    }
    const cut = t - KEEP_EVENTS;
    events = events.filter(e => e && e.t >= cut).slice(-MAX_EVENTS);
    histRev++;
    histCache.clear();
  }

  function record(results) {
    const t = now();
    let changed = false;
    for (const p of results || []) {
      if (!p || !p.ok) continue;
      for (const w of p.windows || []) {
        if (typeof w.used !== 'number' || !isFinite(w.used)) continue;
        const k = keyOf(p.id, w.label);
        if (p.lastSuccess && sampled.get(k) === p.lastSuccess) continue;
        if (p.lastSuccess) sampled.set(k, p.lastSuccess);
        const h = history[k] || (history[k] = { id: p.id, name: p.name, label: w.label, s: [] });
        h.name = p.name; h.label = w.label;
        const last = h.s[h.s.length - 1];
        const used = Math.round(w.used * 10) / 10;
        if (!last || t - last[0] >= SAMPLE_EVERY || Math.abs(used - last[1]) >= 1) {
          h.s.push([t, used]); histDirty = true; changed = true;
        }
      }
    }
    if (changed) { histRev++; histCache.clear(); }
  }

  // 事件紀錄：通知很少、遺失代價比寫檔高，維持即時寫入（曾試過延後合併，會讓「剛送出的提醒」在 1 秒內關閉時遺失）
  function saveEvents() { writeJSON('events.json', events); }
  function flushEvents() { /* 即時寫入，沒有待寫的資料 */ }

  function flush() {
    flushEvents();
    if (!histDirty) return;
    trim();
    writeJSON('usage-history.json', history);
    histDirty = false;
  }

  // 給網頁畫圖用：指定範圍、每條線最多 points 個點（依 histRev 與每分鐘時間桶快取，避免每 30 秒重掃 35 天歷史）
  function historyFor(rangeMs = 7 * DAY, points = 240) {
    const t = now(), bucket = Math.floor(t / MIN);
    const cacheKey = `h:${histRev}:${rangeMs}:${points}:${bucket}`;
    const hit = histCache.get(cacheKey);
    if (hit) return hit;
    const since = t - rangeMs;
    const out = [];
    for (const [k, h] of Object.entries(history)) {
      let s = h.s.filter(p => p[0] >= since);
      if (s.length > points) {
        const step = s.length / points;
        const thin = [];
        for (let i = 0; i < points; i++) thin.push(s[Math.floor(i * step)]);
        thin.push(s[s.length - 1]);
        s = thin;
      }
      if (s.length) out.push({ key: k, id: h.id, name: h.name, label: h.label, points: s });
    }
    if (histCache.size > 32) histCache.clear();
    histCache.set(cacheKey, out);
    return out;
  }

  // ---------- 24h × 7 天消耗熱力圖與多帳號重置行事曆 ----------
  function burnHeatmap(rangeMs = 7 * DAY) {
    const t = now(), bucket = Math.floor(t / (5 * MIN));
    const cacheKey = `hm:${histRev}:${rangeMs}:${bucket}`;
    const hit = histCache.get(cacheKey);
    if (hit) return hit;
    const since = t - rangeMs;
    const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
    const daySet = new Set();
    for (const h of Object.values(history)) {
      const s = (h.s || []).filter(p => p[0] >= since);
      for (let i = 0; i < s.length; i++) {
        const d1 = new Date(s[i][0]);
        daySet.add(`${d1.getFullYear()}-${d1.getMonth() + 1}-${d1.getDate()}`);
        if (i === 0) continue;
        const dt = s[i][0] - s[i - 1][0];
        const delta = s[i][1] - s[i - 1][1];
        if (dt <= 0 || dt > 2 * HOUR || delta <= 0) continue;
        const dow = (d1.getDay() + 6) % 7; // 0=週一 … 6=週日
        grid[dow][d1.getHours()] += delta;
      }
    }
    const hourly = Array(24).fill(0);
    let max = 0, totalBurn = 0, peak = null;
    for (let d = 0; d < 7; d++) {
      for (let hr = 0; hr < 24; hr++) {
        const v = Math.round(grid[d][hr] * 10) / 10;
        grid[d][hr] = v;
        hourly[hr] = Math.round((hourly[hr] + v) * 10) / 10;
        totalBurn += v;
        if (v > max) { max = v; peak = { dow: d, hour: hr, burn: v }; }
      }
    }
    const res = { days: grid, hourly, max, totalBurn: Math.round(totalBurn * 10) / 10, peak, sampleDays: daySet.size };
    if (histCache.size > 32) histCache.clear();
    histCache.set(cacheKey, res);
    return res;
  }

  function resetSchedule(results = lastResults) {
    const t = now(), out = [];
    for (const p of results || []) {
      if (!p || !p.ok) continue;
      for (const w of p.windows || []) {
        const raw = w.resetAt;
        const resetAt = typeof raw === 'number' ? raw : Date.parse(String(raw || ''));
        if (!Number.isFinite(resetAt) || resetAt <= t) continue;
        const used = Math.max(0, Math.min(100, Number(w.used) || 0));
        const left = Math.round((100 - used) * 10) / 10;
        out.push({
          id: p.id, name: p.name,
          label: String(w.label || '').replace(/（.*?）/g, '').trim() || '額度',
          left, used: Math.round(used * 10) / 10,
          resetAt, inMin: Math.max(1, Math.round((resetAt - t) / MIN))
        });
      }
    }
    return out.sort((a, b) => a.resetAt - b.resetAt);
  }

  // ---------- 預測 ----------
  // 取「這一輪額度」裡最近一段時間的消耗速度往後推。
  // 快重置的額度（5 小時那種）看最近 2 小時；重置還很久的（每週那種）看最近 24 小時，
  // 免得把一小時的爆量當成整週的速度。
  function predict(results) {
    const t = now();
    const out = [];
    for (const p of results || []) {
      if (!p || !p.ok) continue;
      for (const w of p.windows || []) {
        const h = history[keyOf(p.id, w.label)];
        const item = { id: p.id, name: p.name, label: w.label, used: w.used, resetAt: w.resetAt || null, state: 'unknown' };
        out.push(item);
        if (!h || h.s.length < 3) continue;
        const far = w.resetAt && w.resetAt - t > 12 * HOUR;
        const look = far ? 24 * HOUR : 2 * HOUR;
        let s = h.s.filter(x => x[0] >= t - look);
        // 中途重置過（數值大幅下降）就只看重置之後
        for (let i = s.length - 1; i > 0; i--) if (s[i][1] < s[i - 1][1] - 5) { s = s.slice(i); break; }
        if (s.length < 3) continue;
        const span = s[s.length - 1][0] - s[0][0];
        item.samples = s.length; item.sampleFrom = s[0][0]; item.sampleTo = s[s.length - 1][0];
        item.confidence = span >= HOUR && s.length >= 6 ? 'medium' : 'low';
        const maxGap = Math.max(...s.slice(1).map((v, i) => v[0] - s[i][0]));
        if (span < 10 * MIN || maxGap > 30 * MIN || t - item.sampleTo > 15 * MIN) { item.confidence = 'low'; continue; }
        const rate = (s[s.length - 1][1] - s[0][1]) / (span / HOUR);     // 每小時用掉幾 %
        item.ratePerHour = Math.round(rate * 10) / 10;
        if (rate < 0.2 || w.used >= 100) { item.state = 'steady'; continue; }
        const eta = t + (100 - w.used) / rate * HOUR;
        item.etaAt = Math.round(eta);
        item.beforeReset = !!(w.resetAt && eta < w.resetAt);
        item.state = item.beforeReset ? 'short' : 'ok';
      }
    }
    return out;
  }

  // ---------- 告警 ----------
  function inQuiet(t = now()) {
    if (t < settings.snoozeUntil || t < settings.maintenanceUntil) return true;
    if (!settings.quiet.on) return false;
    const a = hhmm(settings.quiet.from), b = hhmm(settings.quiet.to);
    if (a === null || b === null || a === b) return false;
    const d = new Date(t), m = d.getHours() * 60 + d.getMinutes();
    return a < b ? (m >= a && m < b) : (m >= a || m < b);     // 跨午夜（22:00–08:00）也要對
  }

  async function teamsUrl() {
    try { return settings.teams.urlEnc ? await decrypt(settings.teams.urlEnc) : ''; }
    catch { return ''; }
  }

  // Teams 的「工作流程」Webhook（以及舊版連接器）都吃這種 Adaptive Card 包法
  function teamsPayload(title, body, level) {
    const color = { bad: 'Attention', warn: 'Warning', good: 'Good' }[level] || 'Default';
    return {
      type: 'message',
      attachments: [{
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard', version: '1.4',
          body: [
            { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium', color, wrap: true },
            { type: 'TextBlock', text: body, wrap: true },
            { type: 'TextBlock', text: `AI監控中心${version ? ' v' + version : ''} · ${fmtDate(now())}`, isSubtle: true, size: 'Small', wrap: true }
          ]
        }
      }]
    };
  }

  function detectWebhookKind(url, format = 'auto') {
    if (format && format !== 'auto') return format;
    const u = String(url || '').toLowerCase();
    if (u.includes('discord.com/api/webhooks') || u.includes('discordapp.com/api/webhooks')) return 'discord';
    if (u.includes('hooks.slack.com/')) return 'slack';
    if (u.includes('api.telegram.org/bot')) return 'telegram';
    if (u.includes('notify-api.line.me') || u.includes('api.line.me')) return 'generic';
    return 'teams';
  }

  function webhookPayload(url, title, body, level, format = 'auto') {
    const kind = detectWebhookKind(url, format);
    const footer = `AI監控中心${version ? ' v' + version : ''} · ${fmtDate(now())}`;
    if (kind === 'discord') {
      const color = { bad: 0xef4444, warn: 0xf59e0b, good: 0x22c55e }[level] || 0x38bdf8;
      return { embeds: [{ title, description: body, color, footer: { text: footer } }] };
    }
    if (kind === 'slack') {
      return { text: `*${title}*\n${body}\n_${footer}_` };
    }
    if (kind === 'telegram') {
      let chatId;
      try { chatId = new URL(url).searchParams.get('chat_id') || undefined; } catch { /* 略過 */ }
      return { ...(chatId ? { chat_id: chatId } : {}), text: `${title}\n${body}\n(${footer})` };
    }
    if (kind === 'generic') {
      return { title, body, text: `${title}\n${body}`, level, timestamp: now(), source: 'llm-usage-widget' };
    }
    return teamsPayload(title, body, level);
  }

  async function sendTeams(title, body, level) {
    const url = await teamsUrl();
    if (!url) return { ok: false, error: '還沒設定 Webhook 網址' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10e3);
    try {
      const payload = webhookPayload(url, title, body, level, settings.teams.format || 'auto');
      const r = await fetchImpl(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: ctrl.signal
      });
      if (r.status >= 200 && r.status < 300) return { ok: true };
      return { ok: false, error: `Webhook 回應狀態碼 ${r.status}` };
    } catch (e) {
      return { ok: false, error: e && e.name === 'AbortError' ? 'Webhook 連線逾時' : '無法連線到 Webhook' };
    } finally { clearTimeout(timer); }
  }

  // 所有提醒的唯一出口：一定寫進事件紀錄；安靜時段內不彈通知也不發 Teams
  // silent：仍寫進事件紀錄，但不彈通知（例如已由根因的通知涵蓋）
  function alert({ kind, level = 'info', title, body, channel, silent = '' }) {
    const policy = Workspaces.resolve(settings.workspaces)?.notifications || 'all';
    const sceneMuted = policy === 'none' || (policy === 'critical' && level !== 'bad');
    const muted = !!silent || inQuiet() || sceneMuted;
    const event = { id: require('crypto').randomUUID(), t: now(), kind, level, title, body, muted, mutedReason: silent || (sceneMuted ? '情境設定' : muted ? '安靜／維護設定' : ''), acknowledged: false, delivery: muted ? 'muted' : 'desktop' };
    events.push(event);
    if (events.length > MAX_EVENTS) events = events.slice(-MAX_EVENTS);
    saveEvents();
    try { if (onAlert) onAlert(event); } catch { /* 小工具提示失敗不影響通知送出 */ }
    if (muted) return;
    try { desktopNotify && desktopNotify(title, body); } catch { /* 忽略 */ }
    if (settings.teams.on && channel && settings.teams[channel]) {
      sendTeams(title, body, level).then(r => {
        event.delivery = r.ok ? 'teams-sent' : 'teams-failed';
        saveEvents();
        if (r.ok || now() - lastTeamsFail < HOUR) return;      // 失敗一小時內只記一次，免得洗版
        lastTeamsFail = now();
        events.push({ id: require('crypto').randomUUID(), t: now(), kind: 'teams-fail', level: 'warn', title: 'Teams 通知沒送出去', body: r.error, muted: false, acknowledged: false });
        saveEvents();
      });
    }
  }

  function onUsage(results) {
    lastResults = results || [];
    record(results);
    const preds = predict(results);
    const ths = settings.thresholds;                      // 由大到小
    for (const p of results || []) {
      if (!p || !p.ok) continue;
      for (const w of p.windows || []) {
        const k = keyOf(p.id, w.label);
        const left = Math.max(0, 100 - w.used);
        const st = state[k] || (state[k] = {});
        const prev = st.left;
        const name = `${p.name} ${String(w.label).replace(/（.*?）/g, '')}`;
        if (prev !== undefined) {
          // 這次往下跨過了哪些門檻？只報最低的那一個
          const crossed = ths.filter(th => prev > th && left <= th);
          if (crossed.length) {
            const th = Math.min(...crossed);
            const worst = th === ths[ths.length - 1];
            alert({
              kind: 'usage-low', level: worst ? 'bad' : 'warn', channel: 'usage',
              title: worst ? '🪫 額度快用完了' : '⚡ 額度偏低',
              body: `${name}只剩 ${Math.round(left)}%` + (w.resetAt ? `，${fmtTime(w.resetAt)} 重置` : '')
            });
          }
          if (prev <= ths[0] && left >= 90) {
            alert({ kind: 'usage-reset', level: 'good', channel: 'usage', title: '🔋 額度已重置', body: `${name}回到 ${Math.round(left)}%` });
            st.predictedFor = null;
          }
        }
        st.left = left;

        // 預測：照這個速度會在重置前用完，而且一小時內就會發生 → 每一輪額度只提醒一次
        if (settings.predict) {
          const pr = preds.find(x => x.id === p.id && x.label === w.label);
          // 有些服務的重置時間是「現在＋剩餘秒數」算出來的，每次讀取都差一點，
          // 不能用 === 比對，否則每次更新都會被當成新的一輪而重複提醒。
          const sameCycle = st.predictedFor != null && Math.abs(st.predictedFor - w.resetAt) < 15 * MIN;
          if (pr && pr.state === 'short' && pr.etaAt - now() <= HOUR && !sameCycle) {
            st.predictedFor = w.resetAt;
            const early = Math.round((w.resetAt - pr.etaAt) / MIN);
            alert({
              kind: 'usage-predict', level: 'warn', channel: 'usage',
              title: '⏳ 照這個速度會提早用完',
              body: `${name}預計 ${fmtTime(pr.etaAt)} 用完，比重置早 ${early} 分鐘（目前每小時用掉 ${pr.ratePerHour}%）`
            });
          }
        }

        // 防浪費輕提示：額度將在 30 分鐘內重置且仍剩 ≥60% → 每輪重置只提醒一次
        if (settings.useBeforeReset !== false && w.resetAt) {
          const untilMs = w.resetAt - now();
          const sameSurplus = st.surplusFor != null && Math.abs(st.surplusFor - w.resetAt) < 15 * MIN;
          if (untilMs > 2 * MIN && untilMs <= 30 * MIN && left >= 60 && !sameSurplus) {
            st.surplusFor = w.resetAt;
            const minsLeft = Math.max(1, Math.round(untilMs / MIN));
            alert({
              kind: 'usage-surplus', level: 'info', channel: 'usage',
              title: '🎁 額度即將重置但餘額充裕',
              body: `${name}還剩 ${Math.round(left)}%，將在 ${minsLeft} 分鐘後（${fmtTime(w.resetAt)}）重置，適合把握時間跑批次測試或重構`
            });
          }
        }
      }
    }
  }

  // API 監控那邊的通知也走同一個出口
  const apiGroups = new Map();
  function onApiNotify(title, body, group, extra = {}) {
    // 只判讀監控器原始標題，分組後的系統名稱也可能含「異常」。
    const down = /異常/.test(title);
    const send = (title, body, silent) => alert({
      kind: down ? 'api-down' : 'api-up', level: down ? 'bad' : 'good', channel: 'api', title, body, silent
    });
    if (group) {
      const key = group + (down ? '|down' : '|up');
      let batch = apiGroups.get(key);
      if (!batch) {
        batch = { title, bodies: [] }; apiGroups.set(key, batch);
        const timer = setTimeout(() => {
          apiGroups.delete(key);
          let x = {};
          try { x = explainApi?.(group, down) || {}; } catch { /* 推算失敗就照原本的方式通知 */ }
          send(`${batch.title} · ${group}（${batch.bodies.length} 項）`, batch.bodies.concat(x.note || []).join('\n'), x.silent);
        }, 2000);
        if (timer.unref) timer.unref();
      }
      // 同一系統的 API 與主機一起異常時，標題不要只寫其中一種
      if (batch.title !== title) batch.title = down ? '🔴 監控異常' : '🟢 監控恢復正常';
      batch.bodies.push(body); return;
    }
    send(title, body, extra.silent);
  }

  // ---------- 每日摘要 ----------
  function dailyText() {
    const t = now(), since = t - DAY;
    const lines = [];
    for (const h of Object.values(history)) {
      const s = h.s.filter(p => p[0] >= since);
      if (!s.length) continue;
      const peak = Math.max(...s.map(p => p[1]));
      lines.push(`${h.name} ${String(h.label).replace(/（.*?）/g, '')}：最高用到 ${Math.round(peak)}%`);
    }
    const ev = events.filter(e => e.t >= since);
    const down = ev.filter(e => e.kind === 'api-down').length;
    const low = ev.filter(e => e.kind === 'usage-low').length;
    lines.push(`API 異常 ${down} 次，額度告警 ${low} 次`);
    let extra = [];
    try { extra = dailyExtra ? dailyExtra() || [] : []; } catch { /* 附加內容失敗不影響摘要 */ }   // AI 用量與估算花費
    return lines.slice(0, 12).concat(extra).join('\n');
  }

  // ---------- AI 花費預算（估算值）：每個期間 80%、100% 各提醒一次，狀態存檔，重開程式不會重複提醒 ----------
  let costState = null;
  function checkCost({ todayTotal = 0, month = 0 } = {}) {
    const b = settings.costBudget;
    if (!b || !b.on) return [];
    const d = new Date(now());
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, ym = day.slice(0, 7);
    let st = costState || readJSON('cost-state.json', {});
    let dirtyCost = !costState && (st.day !== day || st.ym !== ym);
    if (st.day !== day) { st = { ...st, day, d80: false, d100: false }; dirtyCost = true; }
    if (st.ym !== ym) { st = { ...st, ym, m80: false, m100: false }; dirtyCost = true; }
    const fired = [];
    for (const [p, limit, used, label] of [['d', b.dailyUsd, todayTotal, '今天'], ['m', b.monthlyUsd, month, '本月']]) {
      if (!(limit > 0)) continue;
      const ratio = used / limit, text = `${label}估算花費約 $${used.toFixed(2)}（預算 $${limit}）`;
      if (ratio >= 1 && !st[p + '100']) {
        st[p + '100'] = st[p + '80'] = true; fired.push(p + '100'); dirtyCost = true;
        alert({ kind: 'cost-over', level: 'bad', channel: 'usage', title: '💸 AI 花費超過預算', body: text });
      } else if (ratio >= 0.8 && ratio < 1 && !st[p + '80']) {
        st[p + '80'] = true; fired.push(p + '80'); dirtyCost = true;
        alert({ kind: 'cost-near', level: 'warn', channel: 'usage', title: '💰 AI 花費接近預算', body: text + `，已用 ${Math.round(ratio * 100)}%` });
      }
    }
    costState = st;
    if (dirtyCost) writeJSON('cost-state.json', st);
    return fired;
  }

  // AI 員工進入「等你批准」：同一個工作階段 60 秒內只提醒一次（走同一個出口：事件紀錄、安靜時段、情境靜音）
  const waitingSeen = new Map();
  function agentWaiting({ id, source, project, wait } = {}) {
    if (settings.agentAlerts === false) return false;
    const t = now();
    if (t - (waitingSeen.get(id) || 0) < 60e3) return false;
    waitingSeen.set(id, t);
    if (waitingSeen.size > 200) for (const [k, v] of waitingSeen) if (t - v > 3600e3) waitingSeen.delete(k);
    const ask = wait === 'answer';
    const srcLabel = ({ claude: 'Claude Code', codex: 'Codex', agy: 'AGY', gemini: 'Gemini' })[String(source || '').toLowerCase()] || source || 'AI';
    alert({ kind: 'agent-waiting', level: 'warn', title: ask ? '🙋 AI 員工有問題要問你' : '🖐️ AI 員工在等你批准',
      body: `「${project || '任務'}」（${srcLabel}）${ask ? '在等你回答問題' : '需要你批准才能繼續'}` });
    return true;
  }

  // AI 員工可能卡住或繞圈（agent-stuck.js 判斷，同一組原因只送來一次）
  function agentStuck({ project, source } = {}, why = []) {
    if (settings.agentAlerts === false || !why.length) return false;
    const srcLabel = ({ claude: 'Claude Code', codex: 'Codex', agy: 'AGY' })[source] || source || 'AI';
    alert({ kind: 'agent-stuck', level: 'warn', title: '🌀 AI 員工可能卡住了', body: `「${project || '任務'}」（${srcLabel}）${why.map(w => w.text).join('；')}` });
    return true;
  }

  // AI 員工久候二次輕提醒：持續停在 waiting 超過 3 分鐘仍未處理時補提醒一次（同一段等待不重複打擾）
  const longWaiting = new Map();
  function checkLongWaiting(agentList = []) {
    if (settings.agentAlerts === false) return 0;
    const t = now(), active = new Set();
    let count = 0;
    for (const a of agentList || []) {
      if (!a || a.state !== 'waiting' || !a.id) continue;
      active.add(a.id);
      let rec = longWaiting.get(a.id);
      if (!rec) {
        const since = Number.isFinite(a.last) && a.last <= t ? a.last : t;
        rec = { since, reminded: false };
        longWaiting.set(a.id, rec);
      }
      if (!rec.reminded && t - rec.since >= 3 * MIN) {
        rec.reminded = true;
        count++;
        const mins = Math.max(3, Math.round((t - rec.since) / MIN));
        const ask = a.wait === 'answer';
        const srcLabel = ({ claude: 'Claude Code', codex: 'Codex', agy: 'AGY', gemini: 'Gemini' })[String(a.source || '').toLowerCase()] || a.source || 'AI';
        alert({
          kind: 'agent-waiting-long', level: 'warn',
          title: '⏰ AI 員工仍在等你回應',
          body: `「${a.project || '任務'}」（${srcLabel}）已等待約 ${mins} 分鐘，${ask ? '請回答問題以繼續' : '請回視窗批准權限'}`
        });
      }
    }
    for (const id of [...longWaiting.keys()]) if (!active.has(id)) longWaiting.delete(id);
    return count;
  }

  // 每分鐘呼叫一次：過了設定的時間、今天還沒發過，就發
  function tick() {
    flush();
    if (!settings.daily.on) return false;
    const at = hhmm(settings.daily.time);
    if (at === null) return false;
    const d = new Date(now());
    const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (day === lastDailyDay || d.getHours() * 60 + d.getMinutes() < at) return false;
    lastDailyDay = day;
    writeJSON('daily-state.json', { day });
    alert({ kind: 'daily', level: 'info', channel: 'daily', title: '🗓️ 過去 24 小時摘要', body: dailyText() });
    return true;
  }

  // ---------- 事件 ----------
  const listEvents = (limit = 100) => events.slice(-limit).reverse();

  const KIND_TEXT = {
    // pm-*：已移除的總 PM 功能留下的舊事件（事件紀錄保留 90 天），匯出 CSV 時仍顯示中文類型
    'pm-reminder': '個人行程提醒', 'pm-digest': '總 PM 簡報', 'pm-nudge': '總 PM 催辦', 'pm-job': '派工進度',
    'usage-low': '額度偏低', 'usage-reset': '額度重置', 'usage-predict': '耗盡預測',
    'api-down': 'API 異常', 'api-up': 'API 恢復', daily: '每日摘要', 'teams-fail': 'Teams 失敗', test: '測試',
    'cost-near': 'AI 花費接近預算', 'cost-over': 'AI 花費超過預算', 'agent-waiting': 'AI 員工等你批准',
    'agent-waiting-long': 'AI 員工久候提醒', 'usage-surplus': '重置前餘額提醒'
  };
  function eventsCsv() {
    // 開頭是 = + - @ 的儲存格在 Excel 會被當公式，前面補單引號擋掉
    const cell = v => {
      let s = String(v ?? '').replace(/\r?\n/g, ' / ');
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const rows = [['時間', '類型', '等級', '標題', '內容', '安靜時段內']];
    for (const e of events) rows.push([fmtDate(e.t), KIND_TEXT[e.kind] || e.kind, e.level, e.title, e.body, e.muted ? '是' : '']);
    return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // 系統匣燈號用：目前整體狀況
  function overall(results, monitorList) {
    const ths = settings.thresholds;
    let lv = 'green';
    const up = v => { if (v === 'red' || (v === 'yellow' && lv !== 'red')) lv = v; };
    for (const p of results || []) for (const w of (p.ok && p.windows) || []) {
      const left = 100 - w.used;
      if (left <= ths[ths.length - 1]) up('red'); else if (left <= ths[0]) up('yellow');
    }
    for (const m of monitorList || []) { const v = m.current || m.level; if (v === 'red' || v === 'yellow') up(v); }
    return lv;
  }

  async function testTeams() {
    const r = await sendTeams('✅ 測試通知', '如果你在 Teams 看到這則訊息，代表 AI監控中心的通知設定成功。', 'good');
    events.push({ id: require('crypto').randomUUID(), t: now(), kind: 'test', level: r.ok ? 'good' : 'warn', title: 'Teams 測試' + (r.ok ? '成功' : '失敗'), body: r.ok ? '' : r.error, muted: false, acknowledged: false });
    saveEvents();
    return r;
  }

  return {
    load, flush, tick, onUsage, onApiNotify, alert, checkCost, agentWaiting, checkLongWaiting, agentStuck,
    publicSettings, saveSettings, prepareSettings: input => saveSettings(input, false), settings: () => settings,
    predictions: () => predict(lastResults), historyFor, burnHeatmap, resetSchedule, listEvents, eventsCsv,
    overall, testTeams, inQuiet,
    acknowledge: id => { const e = events.find(x => x.id === id); if (e) { e.acknowledged = true; saveEvents(); } return !!e; },
    _teamsPayload: teamsPayload, _webhookPayload: webhookPayload, _detectWebhookKind: detectWebhookKind, _keyOf: keyOf
  };
};
