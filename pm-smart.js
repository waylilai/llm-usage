// 總 PM 的「聰明」功能：全部是純函式（不碰檔案、不碰時間來源），方便測試。
// pm.js 負責把結果寫進紀錄；這裡只負責計算。
const DAY = 86400000, HOUR = 3600000;
const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];
const REPEAT_TEXT = { none: '不重複', daily: '每天', weekdays: '每個工作日', weekly: '每週', monthly: '每月' };
const ACTIVE = x => !['done', 'archived'].includes(x.status);
const clean = (v, max = 400) => String(v ?? '').trim().slice(0, max);

// ---------- 13 重複事項 ----------
function stepOnce(t, repeat) {
  const d = new Date(t);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'monthly') {
    const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();   // 1/31 → 2/28，不跳到 3 月
    d.setDate(Math.min(day, last));
  } else if (repeat === 'weekdays') { do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); }
  return d.getTime();
}
// 下一次的時間：至少往後一次，而且要晚於 now（關機很久回來不會補一堆過去的）
function nextOccurrence(item, now) {
  if (!REPEATS.includes(item.repeat) || item.repeat === 'none') return null;
  const anchor = item.startsAt || item.dueAt;
  if (!anchor) return null;
  let next = stepOnce(anchor, item.repeat), guard = 0;
  while (next <= now && guard++ < 1000) next = stepOnce(next, item.repeat);
  const shift = next - anchor;
  return {
    startsAt: item.startsAt ? item.startsAt + shift : null,
    endsAt: item.endsAt ? item.endsAt + shift : null,
    dueAt: item.dueAt ? item.dueAt + shift : null
  };
}

// ---------- 14 檢查清單 ----------
// 接受 ['a','[x] b'] 或 [{text,done}]；最多 30 項
function normalizeChecklist(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 30).map((x, i) => {
    if (typeof x === 'string') { const m = x.match(/^\s*\[(x|X| )\]\s*(.*)$/); return { id: String(i + 1), text: clean(m ? m[2] : x, 200), done: !!m && m[1].toLowerCase() === 'x' }; }
    return { id: String(i + 1), text: clean(x?.text, 200), done: !!x?.done };
  }).filter(x => x.text);
}
const checklistText = list => (list || []).map(x => (x.done ? '[x] ' : '') + x.text).join('\n');

// ---------- 7 估時學習 ----------
// 實際花費：使用者填的 actualMinutes 優先；否則用「開始進行 → 完成」的時間（超過 12 小時不算，多半是中間放著）
function actualMinutes(x) {
  if (Number(x.actualMinutes) > 0) return Number(x.actualMinutes);
  if (x.startedAt && x.completedAt && x.completedAt > x.startedAt && x.completedAt - x.startedAt <= 12 * HOUR) return Math.round((x.completedAt - x.startedAt) / 60000);
  return null;
}
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function estimateStats(items) {
  const samples = items.filter(x => x.kind === 'task' && x.status === 'done' && x.durationMinutes > 0).map(x => ({ project: x.project || '個人', ratio: actualMinutes(x) / x.durationMinutes, at: x.completedAt || x.updatedAt || 0 }))
    .filter(x => Number.isFinite(x.ratio) && x.ratio > 0.1 && x.ratio < 10).sort((a, b) => b.at - a.at);
  const sum = list => list.length >= 3 ? { ratio: Math.round(median(list.map(x => x.ratio)) * 100) / 100, n: list.length } : null;
  const byProject = {};
  for (const p of new Set(samples.map(x => x.project))) { const r = sum(samples.filter(x => x.project === p).slice(0, 30)); if (r) byProject[p] = r; }
  return { overall: sum(samples.slice(0, 30)), byProject };
}
function adjustedMinutes(item, stats) {
  const r = stats?.byProject?.[item.project] || stats?.overall;
  if (!r || Math.abs(r.ratio - 1) < 0.15) return item.durationMinutes;
  return Math.max(5, Math.min(480, Math.round(item.durationMinutes * r.ratio / 5) * 5));
}

// ---------- 3 舊事項檢索 ----------
// 中文沒有空白分詞：用「兩字一組」比對，英數字用整個詞
function grams(text) {
  const s = String(text || '').toLowerCase(), out = new Set();
  for (const w of s.match(/[a-z0-9]{2,}/g) || []) out.add(w);
  const han = s.replace(/[^㐀-鿿]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of han) for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
  return out;
}
function relevance(query, item) {
  const q = grams(query); if (!q.size) return 0;
  const t = grams([item.title, item.title, item.project, item.assignee, item.details].join(' '));
  let hit = 0; for (const g of q) if (t.has(g)) hit++;
  return hit / q.size;
}
// 給模型的事項：最近 100 項 + 和這次問題最相關的 20 項舊的（包含已完成、已封存）
function contextItems(items, query, recent = 100, extra = 20) {
  const live = items.filter(x => x.status !== 'archived'), base = live.slice(-recent), ids = new Set(base.map(x => x.id));
  const queries = (Array.isArray(query) ? query : [query]).filter(Boolean);
  const older = items.filter(x => !ids.has(x.id)).map(x => ({ x, s: Math.max(0, ...queries.map(q => relevance(q, x))) })).filter(r => r.s >= 0.25).sort((a, b) => b.s - a.s).slice(0, extra).map(r => r.x);
  return { base, older };
}
// 5 自動分類：找最像的既有事項，借它的專案
function similarity(a, b) {
  const x = grams(a), y = grams(b); if (!x.size || !y.size) return 0;
  let hit = 0; for (const g of x) if (y.has(g)) hit++;
  return hit / Math.min(x.size, y.size);
}
function similarItem(title, items) {
  let best = null, score = 0;
  for (const x of items) { if (!x.project || x.project === '個人') continue; const s = similarity(title, x.title); if (s > score) { score = s; best = x; } }
  return score >= 0.5 ? best : null;
}
const URGENT = /緊急|很急|急件|盡快|儘快|馬上|立刻|asap|urgent|重要/i;

// ---------- 4 自然語言查詢 ----------
function dayStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function weekStart(t) { const d = new Date(dayStart(t)); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); }
function parseQuery(text, items, now) {
  const s = String(text || '');
  if (!/有哪些|有什麼|哪些|列出|清單|多少|幾件|幾個|還沒|還有沒有|查一下|找一下|找出|\?|？/.test(s)) return null;
  const f = { description: [] };
  const names = [...new Set(items.map(x => x.assignee).filter(n => n && n !== '我'))].sort((a, b) => b.length - a.length);
  const who = names.find(n => s.includes(n)); if (who) { f.assignee = who; f.description.push('負責人 ' + who); }
  else if (/我的|我自己|給我/.test(s)) { f.assignee = '我'; f.description.push('我的'); }
  const projects = [...new Set(items.map(x => x.project).filter(p => p && p !== '個人'))].sort((a, b) => b.length - a.length);
  const proj = projects.find(p => s.includes(p)); if (proj) { f.project = proj; f.description.push('專案 ' + proj); }
  if (/逾期|過期|超過期限|遲了/.test(s)) { f.status = 'overdue'; f.description.push('已逾期'); }
  else if (/等待|等回覆|等人|沒回|還沒回/.test(s)) { f.status = 'waiting'; f.description.push('等待中'); }
  else if (/沒做完|未完成|沒完成|還沒|尚未/.test(s)) { f.status = 'active'; }
  else if (/完成了|做完|已完成|完成的/.test(s)) { f.status = 'done'; f.description.push('已完成'); }
  else if (/進行中|正在做/.test(s)) { f.status = 'doing'; f.description.push('進行中'); }
  else { f.status = 'active'; }
  if (/決策|要決定|待決定/.test(s)) f.kind = 'decision'; else if (/行程|會議|開會/.test(s)) f.kind = 'event'; else if (/筆記|記錄的想法/.test(s)) f.kind = 'note';
  const ws = weekStart(now), ds = dayStart(now);
  const ranges = [[/上週|上星期|上禮拜/, ws - 7 * DAY, ws, '上週'], [/本週|這週|這星期|這禮拜/, ws, ws + 7 * DAY, '本週'], [/下週|下星期|下禮拜/, ws + 7 * DAY, ws + 14 * DAY, '下週'],
    [/今天/, ds, ds + DAY, '今天'], [/明天/, ds + DAY, ds + 2 * DAY, '明天'], [/昨天/, ds - DAY, ds, '昨天'], [/本月|這個月/, new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime(), new Date(new Date(now).getFullYear(), new Date(now).getMonth() + 1, 1).getTime(), '本月']];
  for (const [re, a, b, label] of ranges) if (re.test(s)) { f.from = a; f.to = b; f.description.push(label); f.byCreated = /交給|交代|指派|派給|記的|新增/.test(s); break; }
  if (!f.assignee && !f.project && !f.from && f.status === 'active' && !f.kind && !/事|任務|待辦|工作/.test(s)) return null;   // 太模糊就不當查詢
  return f;
}
function runQuery(f, items, now) {
  return items.filter(x => {
    if (f.assignee && x.assignee !== f.assignee) return false;
    if (f.project && x.project !== f.project) return false;
    if (f.kind && x.kind !== f.kind) return false;
    if (f.status === 'active' && !ACTIVE(x)) return false;
    if (f.status === 'overdue' && !(ACTIVE(x) && x.dueAt && x.dueAt < now)) return false;
    if (['waiting', 'done', 'doing'].includes(f.status) && x.status !== f.status) return false;
    if (f.from) { const t = f.byCreated ? x.createdAt : (x.startsAt || x.dueAt || x.createdAt); if (!t || t < f.from || t >= f.to) return false; }
    return x.status !== 'archived' || f.status === 'done';
  }).sort((a, b) => (a.dueAt || a.startsAt || Infinity) - (b.dueAt || b.startsAt || Infinity));
}

// ---------- 2 / 11 額度與監控 ----------
// usage：[{account,type,window,leftPct,resetAt}]；apis：[{name,system,state}]
function quotaFor(provider, usage) {
  const type = provider === 'antigravity' ? 'gemini' : provider;   // Antigravity 用的是 Gemini 訂閱，額度看小工具的 Gemini 帳號
  const rows = (usage || []).filter(u => u.type === type && Number.isFinite(u.leftPct));
  if (!rows.length) return null;
  const worst = rows.reduce((a, b) => (a.leftPct <= b.leftPct ? a : b));
  // 耗盡預測（insights.predictions）：任何一個額度「照目前速度會在重置前用完」，派工時要當成吃緊
  const shortRows = rows.filter(u => u.short && Number.isFinite(u.etaAt));
  const soon = shortRows.length ? shortRows.reduce((a, b) => (a.etaAt <= b.etaAt ? a : b)) : null;
  return { account: worst.account, window: worst.window, leftPct: Math.round(worst.leftPct), resetAt: worst.resetAt || null,
    ...(soon ? { short: true, etaAt: soon.etaAt, shortWindow: soon.window } : {}) };
}
function quotaText(q, now) {
  if (!q) return '';
  const reset = q.resetAt && q.resetAt > now ? `，約 ${Math.max(1, Math.round((q.resetAt - now) / HOUR))} 小時後重置` : '';
  const eta = q.short && q.etaAt > now ? `；照目前速度約 ${Math.max(1, Math.round((q.etaAt - now) / 60000))} 分鐘後用完` : '';
  return `${q.account} ${q.window} 剩 ${q.leftPct}%${reset}${eta}`;
}

// ---------- 8 / 9 / 10 / 12 主動提醒與簡報 ----------
const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function stuckItems(items, now) {
  return items.filter(x => ACTIVE(x) && ((x.status === 'doing' && (x.updatedAt || 0) < now - 3 * DAY) || (x.status === 'waiting' && x.kind !== 'decision' && x.dueAt && x.dueAt < now)));
}
function decisionsDue(items, now) { return items.filter(x => x.kind === 'decision' && ACTIVE(x) && x.dueAt && x.dueAt < now + DAY); }
function morningDigest({ items, now, usage = [], apis = [] }) {
  const ds = dayStart(now), de = ds + DAY, lines = [];
  const today = items.filter(x => ACTIVE(x) && x.assignee === '我' && ((x.startsAt && x.startsAt < de && x.endsAt > ds) || (x.dueAt && x.dueAt >= ds && x.dueAt < de))).sort((a, b) => (a.startsAt || a.dueAt) - (b.startsAt || b.dueAt));
  const overdue = items.filter(x => ACTIVE(x) && x.dueAt && x.dueAt < ds);
  const decisions = decisionsDue(items, now), stuck = stuckItems(items, now);
  lines.push(`☀️ 早安，今天（${new Date(now).getMonth() + 1}/${new Date(now).getDate()}）的簡報`);
  lines.push(today.length ? `\n📅 今天 ${today.length} 項：\n` + today.slice(0, 12).map(x => `・${x.startsAt ? fmt(x.startsAt).slice(-5) : '期限 ' + fmt(x.dueAt).slice(-5)} ${x.title}`).join('\n') : '\n📅 今天沒有已排定的行程或到期事項。');
  if (overdue.length) lines.push(`\n⚠️ 已逾期 ${overdue.length} 項：\n` + overdue.slice(0, 8).map(x => `・${x.title}（${x.assignee}，期限 ${fmt(x.dueAt)}）`).join('\n'));
  if (decisions.length) lines.push(`\n🤔 待你決定 ${decisions.length} 項：\n` + decisions.slice(0, 5).map(x => `・${x.title}${x.options?.length ? '（' + x.options.map(o => o.label).join('／') + '）' : ''}`).join('\n'));
  if (stuck.length) lines.push(`\n🧱 可能卡住 ${stuck.length} 項：\n` + stuck.slice(0, 5).map(x => `・${x.title}（${x.status === 'doing' ? '進行中但 3 天沒更新' : '等待已超過期限'}）`).join('\n'));
  const low = (usage || []).filter(u => Number.isFinite(u.leftPct) && u.leftPct <= 30);
  if (low.length) lines.push('\n🔋 額度偏低：\n' + low.slice(0, 5).map(u => '・' + quotaText({ ...u, leftPct: Math.round(u.leftPct) }, now)).join('\n'));
  const red = (apis || []).filter(a => a.state === 'red');
  if (red.length) lines.push('\n🚨 API 紅燈：' + red.map(a => a.name).join('、'));
  return { text: lines.join('\n'), counts: { today: today.length, overdue: overdue.length, decisions: decisions.length, stuck: stuck.length } };
}
function eveningDigest({ items, now }) {
  const ds = dayStart(now), de = ds + DAY;
  const left = items.filter(x => ACTIVE(x) && x.assignee === '我' && x.kind === 'task' && ((x.startsAt && x.startsAt >= ds && x.startsAt < de) || (x.dueAt && x.dueAt >= ds && x.dueAt < de)));
  const done = items.filter(x => x.status === 'done' && x.completedAt >= ds && x.completedAt < de);
  const text = `🌙 今天完成 ${done.length} 項` + (done.length ? '：' + done.slice(0, 8).map(x => x.title).join('、') : '') +
    (left.length ? `\n還沒完成 ${left.length} 項：\n` + left.slice(0, 10).map(x => '・' + x.title).join('\n') + '\n要順延到明天嗎？' : '\n今天排的都處理完了 👍');
  return { text, leftIds: left.map(x => x.id) };
}
function weeklyReview({ items, now, stats }) {
  const ws = weekStart(now), we = ws + 7 * DAY;
  const done = items.filter(x => x.status === 'done' && x.completedAt >= ws && x.completedAt < we);
  const late = done.filter(x => x.dueAt && x.completedAt > x.dueAt);
  const overdue = items.filter(x => ACTIVE(x) && x.dueAt && x.dueAt < now);
  const waiting = items.filter(x => ACTIVE(x) && x.status === 'waiting');
  const byProject = {}; for (const x of done) byProject[x.project || '個人'] = (byProject[x.project || '個人'] || 0) + 1;
  const tips = [];
  if (done.length && late.length / done.length >= 0.3) tips.push('有三成以上是超過期限才完成，下週設期限時可以多留一點緩衝。');
  if (stats?.overall && stats.overall.ratio >= 1.3) tips.push(`實際花費平均是預估的 ${stats.overall.ratio} 倍，「排這天待辦」已自動放寬時間。`);
  if (waiting.length >= 5) tips.push(`等待他人的事項有 ${waiting.length} 項，建議挑最久的幾項催一下。`);
  if (overdue.length) tips.push(`還有 ${overdue.length} 項逾期，建議先決定要做、改期限或封存。`);
  if (!tips.length) tips.push('節奏不錯，維持就好。');
  const text = `📊 本週回顧（${fmt(ws).slice(0, -6)}～${fmt(we - DAY).slice(0, -6)}）\n完成 ${done.length} 項` +
    (Object.keys(byProject).length ? '：' + Object.entries(byProject).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p} ${n}`).join('、') : '') +
    `\n超過期限才完成 ${late.length} 項 · 目前逾期 ${overdue.length} 項 · 等待中 ${waiting.length} 項\n\n💡 建議：\n` + tips.map(t => '・' + t).join('\n');
  return { text, counts: { done: done.length, late: late.length, overdue: overdue.length, waiting: waiting.length } };
}
// "HH:MM" → 今天那個時間點
function todayAt(hhmm, now) { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); if (!m) return null; const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0); return d.getTime(); }
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- 19 兩台同步：合併 ----------
// 事項：同一個 id 取 updatedAt 較新的（相同時取 version 較大）；被刪除的用 tombstone 記住
// 對話：同一個 id 合併訊息（依訊息 id 去重、依時間排序）
function mergeState(local, remote) {
  const tomb = new Map();
  for (const t of [...(local.tombstones || []), ...(remote.tombstones || [])]) if (!tomb.has(t.id) || tomb.get(t.id) < t.at) tomb.set(t.id, t.at);
  const newer = (a, b) => (b.updatedAt || 0) > (a.updatedAt || 0) || ((b.updatedAt || 0) === (a.updatedAt || 0) && (b.version || 0) > (a.version || 0));
  const items = new Map(); let changed = 0;
  for (const x of local.items || []) items.set(x.id, x);
  for (const x of remote.items || []) {
    const cur = items.get(x.id);
    if (!cur) { items.set(x.id, x); changed++; } else if (newer(cur, x)) { items.set(x.id, { ...x, remindedFor: cur.remindedFor, nudgedAt: cur.nudgedAt }); changed++; }
  }
  for (const [id, at] of tomb) { const x = items.get(id); if (x && (x.updatedAt || 0) <= at) { items.delete(id); changed++; } }
  const threads = new Map();
  for (const t of local.threads || []) threads.set(t.id, t);
  for (const t of remote.threads || []) {
    const cur = threads.get(t.id);
    if (!cur) { threads.set(t.id, t); changed++; continue; }
    const seen = new Set(cur.messages.map(m => m.id)), add = t.messages.filter(m => !seen.has(m.id));
    if (add.length) { threads.set(t.id, { ...cur, messages: [...cur.messages, ...add].sort((a, b) => a.at - b.at).slice(-400), updatedAt: Math.max(cur.updatedAt || 0, t.updatedAt || 0) }); changed++; }
  }
  const byId = (a, b) => { const m = new Map(); for (const x of a || []) m.set(x.id, x); for (const x of b || []) if (!m.has(x.id)) { m.set(x.id, x); changed++; } return [...m.values()].filter(x => !tomb.has(x.id)); };
  const memory = byId(local.memory, remote.memory).slice(-50), templates = byId(local.templates, remote.templates).slice(-30);
  const threadList = [...threads.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 50);
  return { items: [...items.values()].slice(-2000), threads: threadList, memory, templates, tombstones: [...tomb].map(([id, at]) => ({ id, at })).slice(-2000), changed };
}

module.exports = { REPEATS, REPEAT_TEXT, nextOccurrence, stepOnce, normalizeChecklist, checklistText, actualMinutes, estimateStats, adjustedMinutes,
  grams, relevance, similarity, contextItems, similarItem, URGENT, parseQuery, runQuery, quotaFor, quotaText, stuckItems, decisionsDue,
  morningDigest, eveningDigest, weeklyReview, todayAt, dayKey, dayStart, weekStart, mergeState, fmt };
