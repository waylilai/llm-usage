// =============================================================
//  AI 工作報告（Markdown）：把 token-usage 的彙整結果、花費估算、AI 員工事件日誌整理成一份可貼到 Teams／信件的文字
//  不依賴 Electron，可單獨測試。
// =============================================================
const { fmtUsd } = require('./cost');

const total = b => b ? b[0] + b[1] + b[2] + b[3] : 0;
const fmtN = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
const SRC = { claude: 'Claude', codex: 'Codex', agy: 'AGY', gemini: 'Gemini' };
const srcName = s => SRC[s] || s;
const pad = n => String(n).padStart(2, '0');
const dateText = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// 事件日誌 → 每個工具類別被用了幾次、有幾個工作階段、總共「工作中」大約多久
function activityStats(events) {
  const tools = {}, sessions = new Set();
  const last = new Map();      // 工作階段 → { t, state }
  let busyMs = 0;
  for (const e of events || []) {
    sessions.add(e.id);
    if (e.e === 'tool') tools[e.k || 'other'] = (tools[e.k || 'other'] || 0) + 1;
    const prev = last.get(e.id);
    if (prev && prev.busy) busyMs += Math.max(0, Math.min(10 * 60e3, e.t - prev.t));   // 兩個事件間隔超過 10 分鐘不算一直在忙
    last.set(e.id, { t: e.t, busy: e.e === 'tool' || e.e === 'prompt' || e.e === 'subagent_start' || e.e === 'tool_done' });
  }
  return { tools, sessions: sessions.size, busyMinutes: Math.round(busyMs / 60e3) };
}

// summary：token-usage.summary()；events：agent-log.read()；days：要寫幾天的每日表
function buildReport({ summary, events = [], days = 7, now = Date.now(), title = 'AI 工作報告' } = {}) {
  const lines = [`# ${title}`, '', `產生時間：${dateText(now)} ${pad(new Date(now).getHours())}:${pad(new Date(now).getMinutes())}　（花費為依公開單價換算的估算，不等於實際帳單）`, ''];
  const s = summary || {};
  const t = s.totals || {}, c = s.costs || {};
  const srcs = [...new Set([...Object.keys(t.today || {}), ...Object.keys(t.week || {})])];
  if (srcs.length) {
    lines.push('## 用量總覽', '', '| 平台 | 今天 | 7 天 | 7 天估算花費 |', '|---|---|---|---|');
    for (const x of srcs) lines.push(`| ${srcName(x)} | ${fmtN(total((t.today || {})[x]))} | ${fmtN(total((t.week || {})[x]))} | ${fmtUsd((c.week || {})[x])} |`);
    lines.push('', `本月累計估算花費：**${fmtUsd(c.month)}**　今天：**${fmtUsd(c.todayTotal)}**`, '');
  } else lines.push('這段期間沒有本機詞元用量紀錄。', '');
  const list = (s.days || []).slice(-days);
  if (list.length) {
    lines.push(`## 最近 ${list.length} 天`, '', '| 日期 | 詞元 | 估算花費 |', '|---|---|---|');
    for (const d of list) lines.push(`| ${d.date} | ${fmtN(Object.values(d.src || {}).reduce((a, b) => a + total(b), 0))} | ${fmtUsd(d.usd)} |`);
    lines.push('');
  }
  if ((s.projects || []).length) {
    lines.push('## 7 天用最多的專案', '');
    for (const p of s.projects.slice(0, 5)) lines.push(`- ${p.project}（${srcName(p.source)}）：${fmtN(total(p.b))}${p.usd != null ? `，約 ${fmtUsd(p.usd)}` : ''}`);
    lines.push('');
  }
  if ((s.models || []).length) {
    lines.push('## 7 天用最多的模型', '');
    for (const [m, b, usd] of s.models.slice(0, 5)) lines.push(`- ${m}：${fmtN(total(b))}${usd != null ? `，約 ${fmtUsd(usd)}` : '（未計價）'}`);
    lines.push('');
  }
  if (events.length) {
    const a = activityStats(events);
    const toolText = Object.entries(a.tools).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, n]) => `${k} ${n}`).join('、');
    lines.push('## AI 員工活動', '',
      `- 本機保留日誌：${events.length} 筆（${dateText(events[0].t)} 至 ${dateText(events.at(-1).t)}，已輪替移除的事件不計）`,
      `- 工作階段：${a.sessions} 個`, `- 工作中時間（估計）：約 ${a.busyMinutes} 分鐘`, `- 工具使用次數：${toolText || '—'}`, '');
  }
  if ((s.unpriced || []).length) lines.push(`> 以下模型沒有單價，未計入花費：${s.unpriced.join('、')}`, '');
  return lines.join('\n');
}

// 每日摘要要附的幾行（insights.dailyText 會接在後面）
function dailyLines({ summary, now = Date.now() } = {}) {
  const s = summary || {};
  const c = s.costs || {};
  const t = (s.totals || {}).today || {};
  const all = Object.values(t).reduce((a, b) => a + total(b), 0);
  if (!all) return [];
  const per = Object.entries(t).map(([k, b]) => `${srcName(k)} ${fmtN(total(b))}`).join('、');
  return [`AI 用量（今天）：${per}，約 ${fmtUsd(c.todayTotal)}`];
}

module.exports = { buildReport, dailyLines, activityStats };
