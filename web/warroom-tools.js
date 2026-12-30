// =============================================================
//  戰情室進階分析與診斷工具（#41–#60）
//  同時支援瀏覽器（window.WarRoomTools）與 Node.js（module.exports）
// =============================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WarRoomTools = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  // #46 API 異常根因分型
  function classifyError(err, status) {
    const s = String(err || '');
    const st = Number(status) || 0;
    if (/CERT|TLS|SSL|UNABLE_TO_VERIFY|DEPTH_ZERO_SELF_SIGNED/i.test(s)) {
      return { code: 'TLS', label: 'TLS憑證', tone: 'red' };
    }
    if (/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|DNS/i.test(s)) {
      return { code: 'DNS', label: 'DNS', tone: 'red' };
    }
    if (/逾時|ETIMEDOUT|ERR_TIMED_OUT|AbortError|timeout/i.test(s)) {
      return { code: 'TIMEOUT', label: '逾時', tone: 'red' };
    }
    if (st >= 500 || /狀態碼\s*5\d\d/.test(s)) {
      return { code: '5XX', label: '5xx', tone: 'red' };
    }
    if ((st >= 400 && st < 500) || /狀態碼\s*4\d\d/.test(s)) {
      return { code: '4XX', label: '4xx', tone: 'yellow' };
    }
    if (/缺少指定文字|expectText/i.test(s)) {
      return { code: 'CONTENT', label: '內容不符', tone: 'yellow' };
    }
    if (/回應太慢|slow/i.test(s)) {
      return { code: 'SLOW', label: '慢回應', tone: 'yellow' };
    }
    if (s) {
      return { code: 'NET', label: '連線異常', tone: 'red' };
    }
    return null;
  }

  // 統計近期錯誤根因分布
  function errorBreakdown(records) {
    const counts = {};
    for (const r of (records || [])) {
      if (r && r.ok === false) {
        const cls = r.errType || classifyError(r.err, r.status);
        if (!cls) continue;
        const k = cls.code;
        if (!counts[k]) counts[k] = { ...cls, count: 0 };
        counts[k].count++;
      }
    }
    return Object.values(counts).sort((a, b) => b.count - a.count);
  }

  // #47 SSL 憑證到期狀態判讀
  function sslBadge(ssl, nowMs = Date.now()) {
    const remaining = Number.isFinite(ssl?.expiresAt) ? ssl.expiresAt - nowMs
      : Number.isFinite(ssl?.daysLeft) ? ssl.daysLeft * 86400e3 : NaN;
    if (!Number.isFinite(remaining)) return null;
    const d = Math.floor(remaining / 86400e3);
    if (remaining <= 0) return { level: 'red', label: 'SSL 已過期', daysLeft: d };
    if (d === 0) {
      const hours = Math.floor(remaining / 3600e3);
      return { level: 'red', label: hours ? `SSL 剩 ${hours} 小時` : 'SSL 剩不到 1 小時', daysLeft: 0 };
    }
    if (d <= 7) return { level: 'red', label: `SSL 剩 ${d} 天`, daysLeft: d };
    if (d <= 30) return { level: 'yellow', label: `SSL 剩 ${d} 天`, daysLeft: d };
    return { level: 'green', label: `SSL ${d} 天`, daysLeft: d };
  }

  // #49 延遲基線異常偵測（即使 200 OK，延遲達基線 >= 2.5 倍且 >= 250ms 標記劣化）
  function detectLatencyAnomaly(m) {
    if (!m || !m.enabled) return null;
    if (m.anomaly && typeof m.anomaly === 'object') return m.anomaly.degraded ? m.anomaly : null;
    const recentOk = (Array.isArray(m.recent) ? m.recent : []).filter(r => r && r.ok && Number(r.ms) > 0).map(r => Number(r.ms));
    if (recentOk.length < 3) return null;
    const tail = recentOk.slice(-5);
    const current = Math.round(tail.reduce((a, b) => a + b, 0) / tail.length);
    const p7 = Array.isArray(m.periods) ? m.periods.find(p => p.days === 7) : null;
    let baseline = Number(m.baselineMs) || 0;
    if (!baseline && p7 && Number(p7.samples) >= 20 && Number(p7.p95) > 0) {
      baseline = Math.round(p7.p95 * 0.65);
    }
    if (!baseline && recentOk.length >= 10) {
      const head = recentOk.slice(0, -5).sort((a, b) => a - b);
      baseline = head[Math.floor(head.length / 2)] || 0;
    }
    if (baseline < 20) return null;
    const ratio = Math.round((current / baseline) * 10) / 10;
    if (ratio >= 2.5 && current >= 250) {
      return { degraded: true, ratio, baseline, current };
    }
    return null;
  }

  // #42 計算 P50 / P95 / P99 與多時間窗（1h / 6h / 24h / 7d）摘要
  function percentile(sorted, p) {
    if (!sorted.length) return null;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
    return Math.round(sorted[idx]);
  }

  function summarizePoints(points) {
    const arr = Array.isArray(points) ? points : [];
    const okMs = arr.filter(r => r && r.ok && Number(r.ms) > 0).map(r => Number(r.ms)).sort((a, b) => a - b);
    const fails = arr.filter(r => r && r.ok === false).length;
    return {
      total: arr.length,
      fails,
      uptime: arr.length ? Math.round(((arr.length - fails) / arr.length) * 1000) / 10 : null,
      p50: percentile(okMs, 0.5),
      p95: percentile(okMs, 0.95),
      p99: percentile(okMs, 0.99),
      breakdown: errorBreakdown(arr)
    };
  }

  // 示範模式或無後端歷史時，依現有 recent 合成多時間窗視圖（成功樣本只取正常延遲，不混入逾時尖峰）
  function synthesizeWindowPoints(m, winKey, nowMs = Date.now()) {
    const base = Array.isArray(m?.recent) ? m.recent : [];
    if (winKey === '1h' || !base.length) return base.slice(-30);
    const okBase = base.filter(r => r && r.ok && Number(r.ms) > 0);
    const fallbackMs = okBase.length ? okBase[0].ms : 220;
    const spanMs = ({ '6h': 6, '24h': 24, '7d': 168 }[winKey] || 1) * 3600e3;
    const count = winKey === '7d' ? 42 : 36;
    const step = spanMs / Math.max(1, count - 1);
    const seed = String(m.id || m.name || 'x').split('').reduce((s, c) => s + c.charCodeAt(0), 0);
    return Array.from({ length: count }, (_, i) => {
      const ref = base[i % base.length];
      const okRef = okBase.length ? okBase[i % okBase.length] : { ms: fallbackMs };
      const wave = 0.85 + 0.28 * Math.abs(Math.sin((i + seed) * 0.63));
      const ok = i >= count - 4 ? !!ref.ok : (!!ref.ok || (i + seed) % 5 !== 0);
      const msVal = ok ? Math.max(25, Math.round((Number(okRef.ms) || fallbackMs) * wave)) : Number(ref.ms) || 10000;
      return { t: Math.round(nowMs - spanMs + i * step), ok, ms: msVal, err: ok ? '' : (ref.err || '逾時') };
    });
  }

  // #51 & #53 額度速率、歸零倒數與防浪費標記
  function resetTimestamp(value) {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string' || !value.trim()) return NaN;
    return Number.isFinite(Number(value)) ? Number(value) : Date.parse(value);
  }

  function quotaInsights(q, predictions, nowMs = Date.now()) {
    const left = q?.left;
    const preds = Array.isArray(predictions) ? predictions : [];
    const win = q?.win, reset = resetTimestamp(win?.resetAt);
    const resetMin = Number.isFinite(reset) && reset > nowMs ? Math.ceil((reset - nowMs) / 60000) : null;
    const match = resetMin && q?.p?.id && win.label && Number.isFinite(win.used) && preds.find(r =>
      r && r.id === q.p.id && r.label === win.label && r.used === win.used && resetTimestamp(r.resetAt) === reset
      && Number.isFinite(r.sampleTo) && r.sampleTo >= nowMs - 15 * 60000 && r.sampleTo <= nowMs);
    const ratePerHour = match && Number.isFinite(match.ratePerHour) && match.ratePerHour > 0.2
      ? Math.round(match.ratePerHour * 10) / 10
      : null;
    let etaMin = null;
    if (match && match.state === 'short' && match.beforeReset !== false
        && Number.isFinite(match.etaAt) && match.etaAt > nowMs && match.etaAt < reset) {
      etaMin = Math.max(1, Math.round((match.etaAt - nowMs) / 60000));
    }
    const expiringHigh = left != null && left >= 60 && resetMin != null && resetMin <= 180;
    const burnText = ratePerHour ? `-${ratePerHour}%/h` : '';
    const etaText = etaMin == null ? ''
      : etaMin < 60 ? `約 ${etaMin}分耗盡`
      : etaMin < 1440 ? `約 ${(etaMin / 60).toFixed(1)}h 耗盡` : '';
    return { ratePerHour, etaMin, resetMin, expiringHigh, burnText, etaText };
  }

  // #48 維護靜音狀態輔助
  function activeMuteUntil(systemName, mutes, nowMs = Date.now()) {
    if (!systemName || !mutes) return 0;
    const until = Number(mutes[systemName]) || 0;
    return until > nowMs ? until : 0;
  }

  // #55 產出戰情室 Markdown / CSV 報表
  function formatReportTime(now = new Date()) {
    const offset = -now.getTimezoneOffset(), abs = Math.abs(offset);
    const pad = n => String(n).padStart(2, '0');
    const local = new Date(now.getTime() + offset * 60000).toISOString().slice(0, 19).replace('T', ' ');
    return `${local} ${offset < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  }

  const mdCell = value => String(value ?? '').replace(/[\\|]/g, '\\$&').replace(/[\r\n]+/g, ' ');
  const mdRow = cells => '| ' + cells.map(mdCell).join(' | ') + ' |';

  function buildWarRoomReport(snapshot, opts = {}) {
    const now = opts.now || new Date();
    const fmt = opts.format === 'csv' ? 'csv' : 'md';
    const systems = Array.isArray(snapshot?.systems) ? snapshot.systems : [];
    const accounts = Array.isArray(snapshot?.accounts) ? snapshot.accounts : [];
    const sessions = Array.isArray(snapshot?.sessions) ? snapshot.sessions : [];
    const ts = formatReportTime(now);

    if (fmt === 'csv') {
      const escCsv = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = ['類別,名稱,狀態,數值/可用率,P95/重置,備註'];
      for (const g of systems) {
        const sslWarn = g.rows.map(r => sslBadge(r.m.ssl, now.getTime())).filter(b => b && b.level !== 'green').map(b => b.label).join(';');
        lines.push([
          'API系統', g.name, g.level,
          g.uptime == null ? '' : g.uptime + '%',
          g.p95 == null ? '' : g.p95 + 'ms',
          [`${g.rows.length} API`, g.fails ? `近1h失敗 ${g.fails}` : '', sslWarn].filter(Boolean).join(' / ')
        ].map(escCsv).join(','));
      }
      for (const q of accounts) {
        lines.push([
          '訂閱額度', q.p?.name || '', q.level || '',
          q.left == null ? '' : Math.round(q.left) + '%',
          q.win?.label || '', q.reason || ''
        ].map(escCsv).join(','));
      }
      for (const a of sessions) {
        lines.push(['AI工作階段', a.project || '', a.state || '', a.source || '', a.tool || '', a.stuck ? '可能卡住' : ''].map(escCsv).join(','));
      }
      return '\uFEFF' + lines.join('\r\n');
    }

    const { green = 0, yellow = 0, recovering = 0, red = 0 } = snapshot?.counts || {};
    const unknown = snapshot?.counts?.unknown ?? Math.max(0, (snapshot?.active ?? 0) - green - yellow - recovering - red);
    const out = [
      `# AI監控中心 — 戰情室營運報告`,
      `> 產出時間：${ts}`,
      ``,
      `## 1. 全站摘要`,
      `- 啟用 API：${snapshot?.active ?? 0} 支（正常 ${green}／注意 ${yellow + recovering}／異常 ${red}／待確認 ${unknown}）`,
      `- 訂閱帳號：${accounts.length} 個（最低剩餘：${snapshot?.minimum ? `${mdCell(snapshot.minimum.p.name)} ${Math.round(snapshot.minimum.left)}%` : '—'}）`,
      `- AI 工作階段：${sessions.length} 個（待回應 ${snapshot?.waiting?.length ?? 0}／工作中 ${snapshot?.busy ?? 0}）`,
      ``,
      `## 2. 系統與 API 健康矩陣`,
      `| 系統 | 狀態 | API 數 | 近 1h 成功率 | 最慢 P95 | 備註 / SSL / 劣化 |`,
      `|---|---|---:|---:|---:|---|`
    ];
    for (const g of systems) {
      const notes = [];
      if (g.issues?.length) notes.push(`需關注：${g.issues.map(x => x.m.name).join('、')}`);
      const sslWarns = g.rows.map(r => sslBadge(r.m.ssl, now.getTime())).filter(b => b && b.level !== 'green');
      if (sslWarns.length) notes.push(sslWarns.map(b => b.label).join('、'));
      const anom = g.rows.map(r => detectLatencyAnomaly(r.m)).filter(Boolean);
      if (anom.length) notes.push(`效能劣化 ×${Math.max(...anom.map(a => a.ratio))}`);
      out.push(mdRow([g.name, g.level, g.rows.length, g.uptime == null ? '—' : g.uptime + '%',
        g.p95 == null ? '—' : g.p95 + ' ms', notes.join('；') || (g.level === 'green' ? '正常' : '—')]));
    }
    out.push(``, `## 3. 訂閱額度餘量`, `| 平台 | 週期 | 剩餘額度 | 狀態 |`, `|---|---|---:|---|`);
    for (const q of accounts) {
      out.push(mdRow([q.p?.name || '—', q.win?.label || '—', q.left == null ? '—' : Math.round(q.left) + '%', q.level || 'unknown']));
    }
    return out.join('\n');
  }

  return {
    classifyError,
    errorBreakdown,
    sslBadge,
    detectLatencyAnomaly,
    percentile,
    summarizePoints,
    synthesizeWindowPoints,
    quotaInsights,
    activeMuteUntil,
    formatReportTime,
    buildWarRoomReport
  };
});
