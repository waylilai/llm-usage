// 全站摘要常駐在一般頁。?board=1 只改這個分頁，不更動工作情境、通知與搜尋。
(() => {
  const C = window.UsageCommon, M = window.WatchModel;
  const WT = window.WarRoomTools, UX = window.WarRoomUX;
  const $ = id => document.getElementById(id);
  const esc = C.esc, icon = window.stationIcon;
  const active = () => document.body.classList.contains('wall-mode');
  const demo = C.getMode() === 'demo';
  const time = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const dateFmt = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const hm = t => time.format(t).slice(0, 5);
  const quotaBand = left => left == null ? '' : left >= 60 ? 'green' : left >= 35 ? 'yellow' : left > 15 ? 'orange' : 'red';
  const input = {
    demo, usage: window.__usageData, monitors: window.__monitorsData?.list,
    agents: window.__agentsData?.agents, sources: C.connections, predictions: window.__quotaPredictions
  };
  let data, onlyIssues = false, nextCycle = 0, globalTab = 'systems';
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const fragments = new WeakMap();
  // 同一份快照不重建節點，保留鍵盤焦點、已選的答案與捲動位置。
  function paint(el, html) {
    if (fragments.get(el) === html) return;
    const focus = el.contains(document.activeElement) ? document.activeElement : null;
    const offset = el.scrollTop;
    el.innerHTML = html;
    fragments.set(el, html);
    // 重畫後讓封包動畫對齊文件時間軸，資料更新時不會跳回起點
    el.getAnimations?.({ subtree: true }).forEach(a => { if (a.animationName === 'linkPacket') a.startTime = 0; });
    if (focus) {
      const replacement = [...el.querySelectorAll('button,.ck-node')].find(b =>
        b.dataset.kind === focus.dataset.kind && b.dataset.id === focus.dataset.id && b.dataset.check === focus.dataset.check
        && b.dataset.openAgent === focus.dataset.openAgent && b.dataset.openTarget === focus.dataset.openTarget
        && b.dataset.winApi === focus.dataset.winApi && b.dataset.win === focus.dataset.win);
      replacement?.focus({ preventScroll: true });
    }
    el.scrollTop = offset;
  }
  const pct = n => n == null ? '—' : (n > 0 && n < 1 ? '<1' : Math.round(n)) + '%';
  const ms = n => n == null ? '—' : n.toLocaleString('en-US') + ' ms';
  const state = level => `<span class="watch-state" data-level="${level}">${M.states[level]}</span>`;
  const agentName = a => ({ claude: 'Claude', codex: 'Codex', agy: 'AGY' })[a.source] || String(a.source || 'AI').toUpperCase();
  const agentState = a => a.state === 'waiting' ? a.wait === 'approve' ? '待批准' : '待回覆'
    : a.state === 'idle' ? '閒置' : a.stuck ? '可能卡住' : a.state === 'thinking' ? '思考中' : '工作中';

  function resetLabel(win) {
    const ts = C.parseResetTs(win?.resetAt);
    if (!ts) return '重置時間未知';
    const min = Math.ceil((ts - Date.now()) / 60000);
    if (min <= 0) return '等待更新';
    if (min < 60) return min + ' 分後重置';
    if (min < 1440) return Math.floor(min / 60) + ' 小時 ' + (min % 60) + ' 分後重置';
    return Math.floor(min / 1440) + ' 天 ' + Math.floor(min % 1440 / 60) + ' 小時後重置';
  }

  function stats() {
    const { counts: c, active: total, minimum, waiting, busy, offline, pending } = data;
    const unavailable = key => offline.includes(key) || pending.includes(key);
    const ring = [];
    let start = 0;
    for (const [level, n] of [['green', c.green], ['yellow', c.yellow + c.recovering], ['red', c.red], ['unknown', c.unknown]]) {
      if (!n) continue;
      const end = start + 100 * n / total;
      ring.push(`var(--watch-${level}) ${start}% ${end}%`);
      start = end;
    }
    const dial = `<i class="watch-dial" style="--sectors:${ring.join(',') || 'var(--line) 0% 100%'}">${icon('pulse')}</i>`;
    const metric = (key, label, value, detail, level, shape, band = '') =>
      `<button type="button" data-kind="${key}" data-level="${level}"${band ? ` data-band="${band}"` : ''} title="${esc(label + ' · ' + detail + '，點選看明細')}">
        <span class="metric-icon">${shape}</span>
        <span class="metric-info"><span>${label}</span><span class="metric-line"><b>${value}</b><small>${esc(detail)}</small></span></span>
      </button>`;
    const notes = [c.unknown && '待確認 ' + c.unknown, c.yellow && '注意 ' + c.yellow, c.recovering && '恢復中 ' + c.recovering].filter(Boolean);
    const missing = data.accounts.filter(a => a.left == null).length;
    const apiDown = unavailable('monitors');
    paint($('watchStats'),
      metric('systems', '正常監控', apiDown || !total ? '—' : `${c.green}<em> / ${total}</em>`,
        apiDown ? '等待同步' : c.paused ? c.paused + ' 已暫停' : total ? data.systems.length + ' 個系統' : '尚無監控',
        apiDown || !total ? 'unknown' : 'green', dial) +
      metric('issues', '異常監控', apiDown || !total ? '—' : c.red,
        apiDown ? '狀態未知' : notes.join(' · ') || (total ? '無其他警示' : '尚無檢查'),
        apiDown || !total ? 'unknown' : c.red ? 'red' : notes.length ? 'yellow' : 'green', icon('alert')) +
      metric('accounts', '最低剩餘額度', esc(pct(minimum?.left)),
        minimum ? minimum.p.name + (missing ? ` · ${missing} 待確認` : '') : missing ? `${missing} 個待確認` : '尚無資料',
        minimum?.level || 'unknown', icon('energy'), quotaBand(minimum?.left)) +
      metric('agents', 'AI 待回應', unavailable('agents') ? '—' : waiting.length,
        unavailable('agents') ? '等待同步' : `工作中 ${busy}`, unavailable('agents') ? 'unknown' : waiting.length ? 'waiting' : 'green', icon('messages')));
  }

  function apiLineSvg(recent, { detailed = false, slowMs = 0, label = '', level = 'unknown', total } = {}) {
    const arr = Array.isArray(recent) ? recent.slice(-60) : [];
    const W = detailed ? 460 : 260, H = detailed ? 82 : 36;
    const L = detailed ? 44 : 5, R = detailed ? 10 : 5, T = detailed ? 10 : 5, B = detailed ? 18 : 4;
    const pw = W - L - R, ph = H - T - B, bot = T + ph;
    const midY = (T + ph * 0.5).toFixed(1);
    const okMs = arr.filter(r => r.ok && Number(r.ms) > 0).map(r => Number(r.ms));
    const allFail = !okMs.length && arr.some(r => !r.ok);
    const peak = detailed
      ? Math.max(100, slowMs > 0 ? Math.ceil(Math.max(slowMs * 1.15, ...okMs, 200) / 50) * 50 : Math.ceil((Math.max(0, ...okMs) || 200) / 50) * 50)
      : Math.max(100, ...okMs);
    const axis = detailed
      ? [0, 0.5, 1].map(k => {
        const y = T + (1 - k) * ph, v = Math.round(peak * k);
        return `<line class="${k === 0 ? 'wl-base' : 'wl-grid'}" x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>` +
          `<text class="wl-ax" x="${L - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end">${k === 1 ? v + 'ms' : v}</text>`;
      }).join('')
      : `<line class="wl-grid" x1="${L}" x2="${W - R}" y1="${midY}" y2="${midY}"/>
         <line class="wl-base" x1="${L}" x2="${W - R}" y1="${bot}" y2="${bot}"/>`;
    if (!arr.length) {
      return `<svg class="watch-spark${detailed ? ' is-detail' : ''}" data-level="${level}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        ${axis}<line class="wl-empty-line" x1="${L}" x2="${W - R}" y1="${midY}" y2="${midY}"/>
        ${detailed ? `<text class="wl-empty-txt" x="${(L + pw / 2).toFixed(1)}" y="${(T + ph * 0.5 - 5).toFixed(1)}" text-anchor="middle">等待首次檢查紀錄</text>` : ''}
      </svg>`;
    }
    const slots = Math.max(detailed ? arr.length : 30, arr.length, 2);
    const offset = slots - arr.length;
    const pts = arr.map((r, i) => {
      const x = L + ((offset + i) / (slots - 1)) * pw;
      const y = r.ok
        ? T + (1 - (0.08 + 0.84 * Math.min(1, (Number(r.ms) || 0) / peak))) * ph
        : T + 1;
      return { x, y, ok: !!r.ok, ms: Number(r.ms) || 0, t: r.t, err: r.err || '' };
    });
    const d = pts.length === 1
      ? `M${Math.max(L, pts[0].x - 14).toFixed(1)} ${pts[0].y.toFixed(1)} L${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
      : pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
    const x0 = pts.length === 1 ? Math.max(L, pts[0].x - 14) : pts[0].x;
    const xLast = pts[pts.length - 1].x;
    const areaD = `${d} L${xLast.toFixed(1)} ${bot} L${x0.toFixed(1)} ${bot} Z`;
    // #42 SLA 門檻虛線（有設定 slowMs 時顯示）
    const slaLine = detailed && slowMs > 0
      ? (() => {
        const sy = T + (1 - (0.08 + 0.84 * Math.min(1, slowMs / peak))) * ph;
        return `<line class="wl-sla" x1="${L}" x2="${W - R}" y1="${sy.toFixed(1)}" y2="${sy.toFixed(1)}"/>` +
          `<text class="wl-sla-lbl" x="${W - R - 2}" y="${(sy - 3).toFixed(1)}" text-anchor="end">SLA ${slowMs}ms</text>`;
      })()
      : '';
    const sampleDots = detailed
      ? pts.filter(p => p.ok).map(p =>
        `<circle class="wl-ok-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.1"/>`
      ).join('')
      : '';
    const failMarks = pts.filter(p => !p.ok).map(p =>
      `<line class="wl-fail-stem" x1="${p.x.toFixed(1)}" x2="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" y2="${bot}"/>` +
      `<circle class="wl-fail-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${detailed ? '3.1' : '2.7'}"/>`
    ).join('');
    const last = pts[pts.length - 1];
    const lastDot = `<circle class="wl-last-dot${last.ok ? '' : ' is-fail'}" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="${detailed ? '3.4' : '2.8'}"/>`;
    const spanLong = arr[0]?.t && last.t && (last.t - arr[0].t) >= 12 * 3600e3;
    const fmtStart = t => {
      if (!t) return 'T-' + arr.length;
      if (!spanLong) return hm(t);
      const d = new Date(t);
      return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${hm(t)}`;
    };
    const xLabels = detailed
      ? `<text class="wl-ax" x="${L}" y="${H - 4}">${esc(fmtStart(arr[0]?.t))}</text>` +
        `<text class="wl-ax" x="${(L + pw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${total ?? arr.length} 次檢查 · ${arr.length} 個圖點</text>` +
        `<text class="wl-ax" x="${W - R}" y="${H - 4}" text-anchor="end">${last.t ? esc(time.format(last.t)) : '最新'}</text>`
      : '';
    // #41 十字準星懸停資料點
    const xhairAttr = detailed
      ? ` data-ytop="${T}" data-ybot="${bot}" data-pts="${esc(JSON.stringify(pts.map(p => ({
        x: Number(p.x.toFixed(1)), y: Number(p.y.toFixed(1)), ok: p.ok,
        name: label || '', t: p.t ? time.format(p.t) : '', v: p.ok ? ms(p.ms) : '檢查失敗', err: p.ok ? '' : (p.err || '異常')
      }))))}"`
      : '';
    const failCls = allFail ? ' is-fail' : '';
    return `<svg class="watch-spark${detailed ? ' is-detail' : ''}" data-level="${level}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"${xhairAttr}>
      ${axis}${slaLine}
      <path class="wl-area${failCls}" d="${areaD}"/>
      <path class="wl-stroke${failCls}" d="${d}"/>
      ${sampleDots}${failMarks}${lastDot}${xLabels}
    </svg>`;
  }

  function nextCallInfo(m, level) {
    const paused = !m.enabled || level === 'paused';
    const ivSec = Math.max(10, Number(m.intervalSec) || 60);
    const nextAt = paused ? 0 : (Number(m.nextCheckAt) || (m.last?.t ? Number(m.last.t) + ivSec * 1000 : 0));
    return { nextAt, ivSec, paused };
  }

  function formatApiCountdown(nextAt, ivSec, paused, offline, nowMs) {
    if (paused) return '已暫停';
    if (offline) return '連線中斷';
    if (!nextAt) return '待排程';
    let diffMs = nextAt - nowMs;
    if (demo && diffMs <= 0) {
      const ivMs = Math.max(10, ivSec || 60) * 1000;
      diffMs = ivMs - ((-diffMs) % ivMs);
    }
    if (diffMs <= 0) return '檢查中…';
    const sec = Math.ceil(diffMs / 1000);
    if (sec >= 60) return `下次 ${Math.floor(sec / 60)}分${String(sec % 60).padStart(2, '0')}秒`;
    return `下次 ${sec} 秒`;
  }

  function updateCountdowns() {
    if (!data) return;
    const nowMs = Date.now();
    const offline = data.offline.includes('monitors');
    for (const root of [$('systemRows'), $('watchDetail')]) {
      if (!root) continue;
      root.querySelectorAll('[data-next-at]').forEach(el => {
        const paused = el.dataset.paused === '1';
        const nextAt = Number(el.dataset.nextAt) || 0;
        const ivSec = Number(el.dataset.iv) || 60;
        const label = formatApiCountdown(nextAt, ivSec, paused, offline, nowMs);
        text(el, label);
        el.classList.toggle('is-due', label === '檢查中…');
      });
    }
  }

  function systemRow(g) {
    const failures = g.recent.filter(r => !r.ok).length;
    const baseLabel = g.issues.length ? g.issues.map(x => x.m.name).join('、') : g.rows.length + ' 項監控';
    // #46 根因 / #47 SSL / #48 維護靜音 / #49 效能劣化 精簡標籤
    const tags = [];
    if (g.rows.some(r => Number(r.m.mutedUntil) > Date.now())) tags.push('維護靜音');
    if (WT) {
      const firstErr = g.issues.map(x => x.m.last && !x.m.last.ok ? (x.m.last.errType || WT.classifyError(x.m.last.err, x.m.last.status)) : null).find(Boolean);
      if (firstErr) tags.push(firstErr.label);
      const sslWarn = g.rows.map(r => WT.sslBadge(r.m.ssl)).find(b => b && b.level !== 'green');
      if (sslWarn) tags.push(sslWarn.label);
      const anom = g.rows.map(r => WT.detectLatencyAnomaly(r.m)).find(Boolean);
      if (anom) tags.push(`劣化×${anom.ratio}`);
    }
    const label = tags.length ? `${baseLabel} · ${tags.join(' / ')}` : baseLabel;
    const activeRows = g.rows.filter(r => r.m.enabled && r.level !== 'paused');
    const soonest = activeRows.map(r => nextCallInfo(r.m, r.level)).filter(x => x.nextAt > 0).sort((a, b) => a.nextAt - b.nextAt)[0];
    const cd = soonest || { nextAt: 0, ivSec: 60, paused: !activeRows.length };
    return `<button class="system-grid" data-kind="system" data-id="${esc(g.name)}" title="${esc(g.name + ' · ' + label)}">
      <span class="watch-name"><b>${esc(g.name)}</b><small>${esc(label)}</small></span>
      ${state(g.level)}
      <span class="watch-line" data-level="${g.level}" role="img" aria-label="目前${M.states[g.level]}，最近 ${g.recent.length} 次檢查，失敗 ${failures} 次">
        ${apiLineSvg(g.recent, { level: g.level })}
      </span>
      <span class="uptime">${g.uptime == null ? '—' : g.uptime + '%'}</span>
      <span class="p95"><b>${ms(g.p95)}</b><small class="api-cd" data-next-at="${cd.nextAt}" data-iv="${cd.ivSec}" data-paused="${cd.paused ? '1' : ''}"></small></span>
    </button>`;
  }

  function pieSlicePath(pctVal) {
    const p = Math.max(0, Math.min(100, Number(pctVal) || 0));
    if (p <= 0) return '';
    if (p >= 99.6) return '<circle cx="32" cy="32" r="26" fill="var(--tone)" stroke="rgba(255,255,255,.78)" stroke-width="1.3"/>';
    const a = (p / 100) * Math.PI * 2 - Math.PI / 2;
    const x = 32 + 26 * Math.cos(a), y = 32 + 26 * Math.sin(a);
    const large = p > 50 ? 1 : 0;
    return `<path d="M32 32 L32 6 A26 26 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z" fill="var(--tone)" stroke="rgba(255,255,255,.82)" stroke-width="1.3" stroke-linejoin="round"/>`;
  }
  function quotaPieSvg(left) {
    return `<svg class="qt-svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="26" fill="rgba(56,189,248,.14)" stroke="rgba(148,163,184,.35)" stroke-width="1.2"/>
      ${left == null ? '' : pieSlicePath(left)}
      <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1"/>
    </svg>`;
  }

  function quotaRow(q) {
    const qi = WT ? WT.quotaInsights(q, input.predictions) : null;
    const baseSub = q.reason || (q.risk ? `${q.risk.label} 預估 ${hm(q.risk.etaAt)} 用完` : resetLabel(q.win));
    // #51 嵌入消耗速率與歸零預估；#53 快重置高餘額標記
    const rateExtra = !q.reason && qi ? [qi.burnText, qi.etaText || (qi.expiringHigh ? '快重置可多用' : '')].filter(Boolean).join(' · ') : '';
    const sub = rateExtra ? `${rateExtra} · ${baseSub}` : baseSub;
    const band = quotaBand(q.left);
    return `<button class="quota-tile" data-kind="account" data-id="${esc(q.p.id)}" data-level="${q.level}"${band ? ` data-band="${band}"` : ''} title="${esc(q.p.name + ' · ' + sub)}">
      <span class="watch-name"><b>${esc(q.p.name)}</b><small>${esc(q.win?.label || '暫無額度')}</small></span>
      <span class="qt-pie">${quotaPieSvg(q.left)}</span>
      <span class="watch-gauge"><i><i style="width:${q.left ?? 0}%"></i></i><small>${esc(sub)}</small></span>
      <strong>${esc(pct(q.left))}</strong>
      <span class="qt-legend"><i></i>剩餘 <em>${esc(pct(q.left))}</em> · ${esc(sub)}</span>
    </button>`;
  }

  // ---------- 高階戰情室：SVG 多線走勢圖 & Global 拓撲／直條比較圖 ----------
  // 圖表高度跟著區塊形狀走，區塊被拉高時圖也會長高，不留大片空白。pad 是標題與圖例佔的高度
  function fitHeight(box, width, base, pad = 0) {
    const w = box.clientWidth - 12, h = box.clientHeight - 8 - pad;
    return w > 60 && h > 40 ? Math.round(Math.min(width * 1.5, Math.max(base, width * h / w))) : base;
  }
  function renderCockpitLines() {
    const latBox = $('cockpitLatChart'), availBox = $('cockpitAvailChart');
    if (!latBox || !availBox) return;
    const sys = data.systems.filter(s => s.recent && s.recent.length);
    const W = 320, H = 104, L = 34, R = 74, T = 10, B = 18;
    const pw = W - L - R, ph = H - T - B;

    // 1. 回應延遲走勢（取前 2 個最受關注系統的最近 12 筆成功檢查，逾時改以紅點標示頂部不壓扁曲線）
    const top2 = sys.slice(0, 2);
    const s1 = (top2[0]?.recent || []).slice(-12);
    const s2 = (top2[1]?.recent || []).slice(-12);
    const okMs = [...s1, ...s2].filter(r => r.ok && Number(r.ms) > 0).map(r => Number(r.ms));
    const maxMs = Math.max(200, Math.ceil((Math.max(0, ...okMs) || 400) / 100) * 100);
    const CW = 350, CH = fitHeight(latBox, CW, 114), CL = 36, CR = 78, CT = 10, CB = 18;
    const cpw = CW - CL - CR, cph = CH - CT - CB;
    const polyOf = (arr, valFn, maxY, minY = 0) => {
      if (!arr.length) return { pts: [], d: '' };
      const pts = arr.map((r, i) => [
        CL + (arr.length === 1 ? cpw / 2 : (i / (arr.length - 1)) * cpw),
        CT + (1 - Math.max(0, Math.min(1, (valFn(r) - minY) / Math.max(1, maxY - minY)))) * cph
      ]);
      return { pts, d: pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') };
    };
    const p1 = polyOf(s1, r => r.ok ? (Number(r.ms) || 0) : maxMs, maxMs);
    const p2 = polyOf(s2, r => r.ok ? (Number(r.ms) || 0) : maxMs, maxMs);
    const latLast = p1.pts[p1.pts.length - 1];
    const latMeta = $('cockpitLatMeta');
    if (latMeta) text(latMeta, okMs.length ? `尖峰 ${Math.max(...okMs)} ms` : '等待樣本');
    const latPtsJson = esc(JSON.stringify(p1.pts.map((p, i) => ({
      x: Number(p[0].toFixed(1)), y: Number(p[1].toFixed(1)), ok: !!s1[i]?.ok,
      name: top2[0]?.name || '系統延遲',
      t: s1[i]?.t ? time.format(s1[i].t) : `T-${s1.length - i}`,
      v: s1[i]?.ok ? ms(s1[i].ms) : '檢查失敗',
      err: s1[i]?.ok ? '' : (s1[i]?.err || '異常')
    }))));
    paint(latBox, okMs.length ? `<svg viewBox="0 0 ${CW} ${CH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="即時回應延遲走勢" data-ytop="${CT}" data-ybot="${CT + cph}" data-pts="${latPtsJson}">
      ${[0, 0.5, 1].map(k => {
        const y = CT + (1 - k) * cph, v = Math.round(maxMs * k);
        return `<line class="ck-grid" x1="${CL}" x2="${CW - CR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="ck-ax" x="${CL - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end">${v}</text>`;
      }).join('')}
      ${p2.d ? `<path class="ck-line s2" d="${p2.d}"/>` + p2.pts.map((p, i) => `<circle class="ck-dot ${s2[i]?.ok ? 's2' : 'err'}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4"/>`).join('') : ''}
      ${p1.d ? `<path class="ck-line s1" d="${p1.d}"/>` + p1.pts.map((p, i) => `<circle class="ck-dot ${s1[i]?.ok ? 's1' : 'err'}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.5"/>`).join('') : ''}
      ${latLast ? `<circle class="ck-now" cx="${latLast[0].toFixed(1)}" cy="${latLast[1].toFixed(1)}" r="4.2"/>` : ''}
      <text class="ck-ax" x="${CL}" y="${CH - 4}">T-12</text><text class="ck-ax" x="${CW - CR}" y="${CH - 4}" text-anchor="end">最新</text>
      <g transform="translate(${CW - CR + 8}, 24)">
        ${top2[0] ? `<circle cx="4" cy="0" r="3" fill="#22d3ee"/><text class="ck-leg" x="11" y="3">${esc(top2[0].name.slice(0, 8))}</text>` : ''}
        ${top2[1] ? `<circle cx="4" cy="16" r="3" fill="#4ade80"/><text class="ck-leg" x="11" y="19">${esc(top2[1].name.slice(0, 8))}</text>` : ''}
        <circle cx="4" cy="32" r="3.5" fill="#facc15"/><text class="ck-leg" x="11" y="35">最新點</text>
      </g>
    </svg>` : '<div class="cockpit-empty">尚無檢查延遲樣本</div>');

    // 2. 系統健康與可用率走勢（依 12 個檢查時序切片統計全站成功率與健康比率）
    const buckets = Array.from({ length: 12 }, (_, idx) => {
      let ok = 0, tot = 0;
      for (const s of sys) {
        const arr = s.recent.slice(-12);
        const item = arr[arr.length - 12 + idx];
        if (item) { tot++; if (item.ok) ok++; }
      }
      return tot ? Math.round((ok / tot) * 100) : null;
    }).filter(v => v != null);
    const ap = polyOf(buckets, v => v, 100, 0);
    const avLast = ap.pts[ap.pts.length - 1];
    const avgOk = buckets.length ? Math.round(buckets.reduce((a, b) => a + b, 0) / buckets.length) : null;
    const availMeta = $('cockpitAvailMeta');
    if (availMeta) text(availMeta, avgOk != null ? `平均 ${avgOk}%` : '等待檢查');
    const avPtsJson = esc(JSON.stringify(ap.pts.map((p, i) => ({
      x: Number(p[0].toFixed(1)), y: Number(p[1].toFixed(1)), ok: buckets[i] >= 95,
      name: '全站可用率', t: i === buckets.length - 1 ? '現在' : `T-${buckets.length - i}`,
      v: `${buckets[i]}%`, err: buckets[i] < 95 ? '低於 95% 目標' : ''
    }))));
    paint(availBox, buckets.length ? `<svg viewBox="0 0 ${CW} ${CH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="系統可用率走勢" data-ytop="${CT}" data-ybot="${CT + cph}" data-pts="${avPtsJson}">
      ${[0, 50, 100].map(v => {
        const y = CT + (1 - v / 100) * cph;
        return `<line class="ck-grid" x1="${CL}" x2="${CW - CR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="ck-ax" x="${CL - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end">${v}%</text>`;
      }).join('')}
      <line class="ck-th" x1="${CL}" x2="${CW - CR}" y1="${(CT + 0.05 * cph).toFixed(1)}" y2="${(CT + 0.05 * cph).toFixed(1)}"/>
      <path class="ck-area" d="${ap.d} L${ap.pts[ap.pts.length - 1][0].toFixed(1)} ${(CT + cph).toFixed(1)} L${ap.pts[0][0].toFixed(1)} ${(CT + cph).toFixed(1)} Z"/>
      <path class="ck-line s2" d="${ap.d}"/>
      ${ap.pts.map(p => `<circle class="ck-dot s2" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4"/>`).join('')}
      ${avLast ? `<circle class="ck-now" cx="${avLast[0].toFixed(1)}" cy="${avLast[1].toFixed(1)}" r="4.2"/>` : ''}
      <text class="ck-ax" x="${CL}" y="${CH - 4}">T-${buckets.length}</text><text class="ck-ax" x="${CW - CR}" y="${CH - 4}" text-anchor="end">現在</text>
      <g transform="translate(${CW - CR + 8}, 24)">
        <circle cx="4" cy="0" r="3" fill="#4ade80"/><text class="ck-leg" x="11" y="3">即時可用率</text>
        <line x1="0" y1="16" x2="9" y2="16" stroke="#f87171" stroke-width="1.5" stroke-dasharray="2 2"/><text class="ck-leg" x="11" y="19">95% 目標</text>
        <circle cx="4" cy="32" r="3.5" fill="#facc15"/><text class="ck-leg" x="11" y="35">目前 ${buckets[buckets.length - 1]}%</text>
      </g>
    </svg>` : '<div class="cockpit-empty">尚無可用率樣本</div>');
  }

  function renderCockpitGlobal() {
    topology.renderBig();
    const mapBox = $('cockpitMap'), barBox = $('cockpitBars');
    if (!mapBox || !barBox) return;
    const isQ = globalTab === 'quotas';
    const isBurn = globalTab === 'burn';
    const sub = $('cockpitGlobalSub');
    mapBox.parentElement.dataset.view = globalTab;
    if (globalTab === 'topology') { topology.render(mapBox, barBox, sub); return; }
    if (sub) text(sub, isBurn ? '24h 消耗熱力與即將重置排程' : isQ ? `${data.accounts.length} 個帳號 · ${data.sessions.length} 個 AI` : `${data.systems.length} 個系統 · ${data.active} 支啟用 API`);

    // #45 第 3 分頁：熱力與重置（供手動切換與電視牆 Playlist 自動巡檢）
    if (isBurn) {
      const hmData = window.__insightsData?.heatmap;
      const daysLbl = ['一', '二', '三', '四', '五', '六', '日'];
      const demoMatrix = [
        [2, 1, 18, 34, 42, 14],
        [1, 0, 22, 46, 52, 18],
        [3, 1, 26, 58, 48, 22],
        [2, 0, 24, 54, 62, 19],
        [1, 1, 20, 44, 38, 12],
        [0, 0, 6, 14, 16, 8],
        [0, 0, 4, 10, 12, 6]
      ];
      const matrix = hmData?.grid && hmData.grid.length === 7
        ? hmData.grid.map(row => Array.from({ length: 6 }, (_, b) => row.slice(b * 4, b * 4 + 4).reduce((s, v) => s + (Number(v) || 0), 0)))
        : demoMatrix;
      const maxCell = Math.max(1, ...matrix.flat());
      paint(mapBox, `
        <div class="ck-map-title">近 7 天時段消耗熱力（每格 4 小時）</div>
        <div class="ck-heat-grid" role="img" aria-label="7 天消耗熱力圖">
          <span class="ck-h-hd"></span>${['00', '04', '08', '12', '16', '20'].map(h => `<span class="ck-h-hd">${h}h</span>`).join('')}
          ${daysLbl.map((dl, r) => `<span class="ck-h-day">週${dl}</span>` + matrix[r].map((v, c) => {
            const lv = v === 0 ? 0 : Math.min(4, Math.ceil((v / maxCell) * 4));
            return `<i class="ck-hc lv${lv}" title="週${dl} ${String(c * 4).padStart(2, '0')}:00 消耗指標 ${v}"></i>`;
          }).join('')).join('')}
        </div>
        <div class="ck-map-foot"><span>低</span><i class="ck-hc lv1"></i><i class="ck-hc lv2"></i><i class="ck-hc lv3"></i><i class="ck-hc lv4"></i><span>尖峰消耗</span></div>`);
      const upcoming = data.accounts
        .filter(q => q.win?.resetAt)
        .map(q => ({ q, ts: C.parseResetTs(q.win.resetAt) || Infinity, qi: WT ? WT.quotaInsights(q, input.predictions) : null }))
        .sort((a, b) => a.ts - b.ts)
        .slice(0, 5);
      paint(barBox, `
        <div class="ck-map-title">即將重置額度排程</div>
        <div class="ck-reset-list">
          ${upcoming.length ? upcoming.map(({ q, qi }) => {
            const band = quotaBand(q.left);
            return `<button type="button" class="ck-reset-row" data-kind="account" data-id="${esc(q.p.id)}" data-level="${q.level}"${band ? ` data-band="${band}"` : ''}>
              <b>${esc(q.p.name)}</b>
              <span>${esc(resetLabel(q.win))}${qi?.expiringHigh ? ' · ★快重置可多用' : ''}</span>
              <strong>${esc(pct(q.left))}</strong>
            </button>`;
          }).join('') : '<div class="cockpit-empty">尚無重置排程資料</div>'}
        </div>`);
      return;
    }

    // 左半：全域戰情雷達拓撲（依分類底下的監控數量標示獨立小點，每點依各自狀態著色，點擊開明細）
    const MH = fitHeight(mapBox, 340, 156, 40), my = MH / 156, hubY = 82 * my;
    const slots = [
      [68, 50], [244, 44], [284, 106], [166, 38], [110, 114], [216, 116], [52, 108], [296, 52]
    ].map(([x, y]) => [x, y * my]);
    const toneColor = (lv, band) => ({
      green: '#34d399', yellow: '#facc15', orange: '#fb923c', red: '#f87171', recovering: '#facc15', waiting: '#a78bfa', paused: '#64748b'
    })[band || lv] || '#38bdf8';

    function clusterLayout(cx, cy, list) {
      const shown = list.slice(0, 16);
      const n = shown.length;
      const ring = (arr, rad, startDeg) => arr.map((item, idx) => {
        const a = (startDeg + (360 * idx) / arr.length) * Math.PI / 180;
        return { x: cx + rad * Math.cos(a), y: cy + rad * Math.sin(a), ...item };
      });
      if (n <= 1) return { ringR: 11, dotR: 4.3, dots: shown.map(item => ({ x: cx, y: cy, ...item })) };
      if (n === 2) return { ringR: 12.5, dotR: 3.7, dots: [{ x: cx - 5, y: cy, ...shown[0] }, { x: cx + 5, y: cy, ...shown[1] }] };
      if (n === 3) return { ringR: 13.5, dotR: 3.4, dots: ring(shown, 5.8, -90) };
      if (n === 4) return { ringR: 14, dotR: 3.2, dots: ring(shown, 6.2, -45) };
      if (n <= 7) return { ringR: 15.5, dotR: 2.85, dots: [{ x: cx, y: cy, ...shown[0] }, ...ring(shown.slice(1), 7.8, -90)] };
      if (n <= 12) return { ringR: 17, dotR: 2.4, dots: [...ring(shown.slice(0, 3), 4.6, -90), ...ring(shown.slice(3), 10.6, -90)] };
      return { ringR: 18, dotR: 2.1, dots: [...ring(shown.slice(0, 5), 5.2, -90), ...ring(shown.slice(5), 11.4, -90)] };
    }

    const nodes = isQ
      ? data.accounts.slice(0, 8).map((q, i) => {
        const wins = Array.isArray(q.p.windows) && q.p.windows.length ? q.p.windows : null;
        const items = wins
          ? wins.map(w => {
            const left = w.used == null ? null : Math.max(0, Math.min(100, 100 - Number(w.used)));
            const col = toneColor(q.level, quotaBand(left));
            return { color: col, tip: `${q.p.name} · ${w.label || '額度'} 剩餘 ${pct(left)}` };
          })
          : [{ color: toneColor(q.level, quotaBand(q.left)), tip: `${q.p.name} · ${pct(q.left)}` }];
        const xy = slots[i % slots.length];
        return {
          kind: 'account', id: q.p.id, name: q.p.name, val: q.left == null ? '—' : Math.round(q.left) + '%',
          total: items.length, color: toneColor(q.level, quotaBand(q.left)),
          alert: q.level === 'red' || (q.left != null && q.left <= 15),
          xy, cluster: clusterLayout(xy[0], xy[1], items)
        };
      })
      : data.systems.slice(0, 8).map((g, i) => {
        const items = g.rows.map(r => ({
          apiId: r.m.id,
          color: toneColor(r.level),
          tip: `${r.m.name} · ${M.states[r.level] || r.level}${r.m.p95Ms ? ' · ' + r.m.p95Ms + ' ms' : ''}（點此直達明細）`
        }));
        const xy = slots[i % slots.length];
        return {
          kind: 'system', id: g.name, name: g.name, val: `${g.rows.length} 項監控`,
          total: g.rows.length, color: toneColor(g.level), alert: g.level === 'red', broken: g.level === 'red',
          xy, cluster: clusterLayout(xy[0], xy[1], items)
        };
      });

    paint(mapBox, `
      <div class="ck-map-title">${isQ ? 'AI 訂閱與代理全域分布' : 'AI監控中心 · 系統節點拓撲'}</div>
      <svg class="ck-map-svg" viewBox="0 0 340 ${MH}" role="img" aria-label="全域系統節點拓撲">
        <g class="ck-world" fill="rgba(226,238,255,.22)" transform="scale(1 ${my.toFixed(3)})">
          <path d="M26 36 L68 28 L96 42 L88 64 L66 78 L46 72 L30 56 Z"/>
          <path d="M74 82 L94 86 L104 114 L88 140 L74 128 L70 100 Z"/>
          <path d="M142 32 L182 26 L194 48 L174 60 L148 54 Z"/>
          <path d="M148 64 L182 64 L196 92 L180 128 L158 124 L144 90 Z"/>
          <path d="M192 28 L272 24 L302 44 L290 78 L254 88 L224 76 L198 56 Z"/>
          <path d="M262 104 L298 102 L306 126 L278 134 L258 120 Z"/>
        </g>
        <g class="ck-links">
          ${nodes.map(n => {
            const [x, y] = n.xy, dx = x - 170, dy = y - hubY, len = Math.hypot(dx, dy) || 1;
            const line = `<line x1="170" y1="${hubY.toFixed(1)}" x2="${x}" y2="${y}" stroke="${n.color}" stroke-opacity=".38" stroke-width="1.1" stroke-dasharray="3 3"/>`;
            // 斷點放在中樞邊緣與系統圈邊緣的正中間，異常時封包只走到斷點
            const t = Math.max(.2, (len + 7 - n.cluster.ringR) / 2 / len), bx = 170 + dx * t, by = hubY + dy * t;
            const broken = !isQ && n.broken;
            const flow = `<line class="ck-flow" x1="170" y1="${hubY.toFixed(1)}" x2="${(broken ? bx : x).toFixed(1)}" y2="${(broken ? by : y).toFixed(1)}" stroke="${n.color}"/>`;
            return line + flow + (broken ? window.brokenLinkIcon(bx, by, `${n.name} 連線異常`) : '');
          }).join('')}
        </g>
        <circle cx="170" cy="${hubY.toFixed(1)}" r="7" fill="#38bdf8" fill-opacity=".28" stroke="#38bdf8" stroke-width="1.5"/>
        <circle cx="170" cy="${hubY.toFixed(1)}" r="2.8" fill="#e0f2fe"/>
        ${nodes.map(n => {
          const { ringR, dotR, dots } = n.cluster;
          return `<g class="ck-node" data-kind="${n.kind}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.name + ' · 共 ' + n.total + ' 項監控')}">
            ${n.alert ? `<circle class="ck-radar-pulse" cx="${n.xy[0]}" cy="${n.xy[1]}" r="${(ringR + 4.5).toFixed(1)}" stroke="${n.color}" fill="${n.color}" fill-opacity=".16"/>` : ''}
            <circle class="ck-cluster" cx="${n.xy[0]}" cy="${n.xy[1]}" r="${ringR.toFixed(1)}" stroke="${n.color}"/>
            ${dots.map(d => `<circle class="ck-subdot" ${d.apiId ? `data-api-id="${esc(d.apiId)}"` : ''} cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${dotR.toFixed(1)}" fill="${d.color}"><title>${esc(d.tip)}</title></circle>`).join('')}
            <text x="${n.xy[0]}" y="${(n.xy[1] + ringR + 10).toFixed(1)}" text-anchor="middle" class="ck-node-lbl">${esc(n.name.slice(0, 8))} <tspan class="ck-node-cnt">(${n.total})</tspan></text>
          </g>`;
        }).join('')}
      </svg>
      <div class="ck-map-foot"><span><i style="background:#34d399"></i>正常</span><span><i style="background:#facc15"></i>注意</span><span><i style="background:#f87171"></i>異常</span><em>每點代表 1 項監控 · 點擊看明細</em></div>`);

    // 右半：垂直柱狀比較圖（上方帶精確數值標籤，仿 Global shipment amount）
    const bars = isQ
      ? data.accounts.slice(0, 8).map(q => {
        const qi = WT ? WT.quotaInsights(q, input.predictions) : null;
        return {
          name: q.p.name, val: q.left == null ? 0 : Math.round(q.left),
          label: q.left == null ? '—' : Math.round(q.left) + '%' + (qi?.expiringHigh ? '★' : ''),
          color: toneColor(q.level, quotaBand(q.left))
        };
      })
      : data.systems.slice(0, 8).map(g => ({
        id: g.name, name: g.name, val: g.p95, label: g.p95 == null ? '—' : String(g.p95),
        color: toneColor(g.level)
      }));
    const maxV = isQ ? 100 : Math.max(200, Math.ceil((Math.max(0, ...bars.map(b => b.val)) || 500) / 100) * 100);
    const BW = 340, BH = fitHeight(barBox, 340, 156, 20), BL = 36, BR = 12, BT = 20, BB = 30;
    const bw = BW - BL - BR, bh = BH - BT - BB;
    const step = bars.length ? bw / bars.length : bw;
    const colW = Math.max(10, Math.min(24, step * 0.52));
    paint(barBox, `
      <div class="ck-map-title">${isQ ? '各帳號剩餘額度分布 (%)' : '各系統最慢 P95 延遲 (ms)'}</div>
      <svg class="ck-bar-svg" viewBox="0 0 ${BW} ${BH}" role="img" aria-label="${isQ ? '各帳號剩餘額度直條圖' : '各系統延遲直條圖'}">
        ${[0, 0.5, 1].map(k => {
          const y = BT + (1 - k) * bh, v = Math.round(maxV * k);
          return `<line class="ck-grid" x1="${BL}" x2="${BW - BR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="ck-ax" x="${BL - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end">${isQ ? v + '%' : v}</text>`;
        }).join('')}
        ${bars.map((b, i) => {
          const cx = BL + step * (i + 0.5);
          const h = b.val == null ? 0 : Math.max(3, (b.val / Math.max(1, maxV)) * bh);
          const y = BT + bh - h;
          return `<rect class="ck-bar"${isQ ? '' : ` data-sys="${esc(b.id)}"`} x="${(cx - colW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${colW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${b.color}" fill-opacity=".92"/>
            <text class="ck-bar-val" x="${cx.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle">${esc(b.label)}</text>
            <text class="ck-bar-lbl" x="${cx.toFixed(1)}" y="${BH - 10}" text-anchor="middle">${esc(b.name.slice(0, 9))}</text>`;
        }).join('')}
      </svg>`);
  }

  function renderNocTop() {
    const alertsEl = $('nocAlerts'), feedEl = $('nocFeed');
    if (!alertsEl || !feedEl) return;
    const { counts: c, accounts: accts, waiting, sessions, issues } = data;
    const stuckList = sessions.filter(a => a.stuck && a.state !== 'waiting');
    const badAccts = accts.filter(a => a.level === 'red' || a.level === 'yellow' || a.left == null);
    const totalAlerts = issues.length + badAccts.length + waiting.length + stuckList.length;
    const critCount = c.red + accts.filter(a => a.level === 'red').length;
    const ringLevel = critCount ? 'red' : totalAlerts ? 'yellow' : 'green';
    const segs = [
      ['正常', 'var(--watch-green)', c.green + accts.filter(a => a.level === 'green').length],
      ['注意', 'var(--watch-yellow)', c.yellow + c.recovering + accts.filter(a => a.level === 'yellow').length + stuckList.length],
      ['異常', 'var(--watch-red)', c.red + accts.filter(a => a.level === 'red' || a.left == null).length],
      ['待回應', 'var(--watch-waiting)', waiting.length]
    ];
    const sum = Math.max(1, segs.reduce((s, x) => s + x[2], 0));
    let off = 0;
    const arcs = segs.filter(x => x[2] > 0).map(([, color, n]) => {
      const len = Math.max(2, (n / sum) * 100);
      const out = `<circle cx="50" cy="50" r="38" pathLength="100" stroke="${color}" stroke-dasharray="${len.toFixed(1)} 100" stroke-dashoffset="${(-off).toFixed(1)}"/>`;
      off += len;
      return out;
    }).join('');
    const alertSub = $('nocAlertSub');
    if (alertSub) text(alertSub, critCount ? `${critCount} 項嚴重` : totalAlerts ? `${totalAlerts} 項待關注` : '全站正常');
    paint(alertsEl, `
      <div class="noc-ring-box" data-level="${ringLevel}">
        <div class="noc-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="r-bg" cx="50" cy="50" r="38" pathLength="100"/>
            <circle cx="50" cy="50" r="38" pathLength="100" stroke="var(--tone)" stroke-dasharray="${totalAlerts ? 100 : 100} 100"/>
          </svg>
          <div class="noc-ring-center"><small>告警項目</small><b>${totalAlerts}</b></div>
        </div>
      </div>
      <div class="noc-donut-col">
        <div class="noc-ring sm">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="r-bg" cx="50" cy="50" r="38" pathLength="100"/>
            ${arcs}
          </svg>
          <div class="noc-ring-center"><b>狀態分布</b></div>
        </div>
        <div class="noc-legend">${segs.map(([lbl, col, n]) => `<div><i style="background:${col}"></i><span>${lbl}</span><b>${n}</b></div>`).join('')}</div>
      </div>`);

    const feed = [];
    for (const x of issues) {
      feed.push({
        rank: x.level === 'red' ? 0 : 1, kind: 'system', id: x.m.system || '未分類', level: x.level,
        src: x.m.system || '未分類', item: x.m.name, type: 'API',
        badge: M.states[x.level] || '異常',
        msg: x.m.last?.err || (x.m.fails ? `近 1 小時異常 ${x.m.fails} 次` : '等待確認結果')
      });
    }
    for (const a of waiting) {
      feed.push({
        rank: 0.5, kind: 'agent', id: a.id, level: 'waiting',
        src: agentName(a), item: a.project, type: 'AI',
        badge: a.wait === 'approve' ? '待批准' : '待回覆',
        msg: window.DecisionText.tool(a.tool) || '等待回應操作'
      });
    }
    for (const a of stuckList) {
      feed.push({
        rank: 1.5, kind: 'agent', id: a.id, level: 'yellow',
        src: agentName(a), item: a.project, type: 'AI',
        badge: '卡住', msg: a.stuck?.why?.[0]?.text || '工作進度停滯'
      });
    }
    for (const q of badAccts) {
      feed.push({
        rank: q.level === 'red' ? 0.2 : 1.2, kind: 'account', id: q.p.id, level: q.level, band: quotaBand(q.left),
        src: q.p.name, item: q.win?.label || '帳號額度', type: '額度',
        badge: q.left == null ? '待確認' : `剩 ${pct(q.left)}`,
        msg: q.reason || (q.risk ? `${q.risk.label} 預估 ${hm(q.risk.etaAt)} 用完` : resetLabel(q.win))
      });
    }
    feed.sort((a, b) => a.rank - b.rank);
    const feedCount = $('nocFeedCount');
    if (feedCount) text(feedCount, feed.length ? `共 ${feed.length} 筆` : '0 筆告警');
    paint(feedEl, feed.length ? feed.slice(0, 6).map(r => `
      <button type="button" class="noc-feed-row" data-kind="${r.kind}" data-id="${esc(r.id)}" data-level="${r.level}"${r.band ? ` data-band="${r.band}"` : ''}>
        <span>${esc(r.src)}</span>
        <span>${esc(r.item)}</span>
        <span>${esc(r.type)}</span>
        <span class="nf-lv">${esc(r.badge)}</span>
        <span>${esc(r.msg)}</span>
      </button>`).join('') : '<div class="noc-feed-ok">✓ 全站運作正常，目前無告警或待處理事件</div>');
  }

  function renderSysTiles(list) {
    const box = $('nocSysTiles');
    if (!box) return;
    paint(box, list.slice(0, 6).map(g => `
      <button type="button" class="noc-sys-tile" data-kind="system" data-id="${esc(g.name)}" data-level="${g.level}" title="${esc(g.name)} · ${M.states[g.level]}">
        <span class="noc-tile-head"><i></i>${esc(M.states[g.level])}</span>
        <span class="noc-tile-name">${esc(g.name)}</span>
        <span class="noc-tile-sub">${g.rows.length} 項${g.p95 ? ' · ' + g.p95 + 'ms' : ''}</span>
      </button>`).join(''));
  }

  // 只送工作階段 ID，專案路徑和視窗切換都由桌面程式處理。
  const opening = new Set();
  const notices = new WeakMap();
  function agentActions(a) {
    const unavailable = demo ? '示範模式無法開啟本機視窗' : data.offline.includes('agents') ? 'AI 來源已中斷' : '';
    const action = (target, shape, label, description) => {
      const busy = opening.has(target + ':' + a.id);
      const title = unavailable || (busy ? '正在開啟…' : description);
      return `<button type="button" data-open-agent="${esc(a.id)}" data-open-target="${target}"
        aria-label="${esc(a.project + ' · ' + description)}" title="${esc(title)}"
        aria-busy="${busy}" ${busy || unavailable ? 'disabled' : ''}>
        ${icon(busy ? 'clock' : shape)}<span>${label}</span>
      </button>`;
    };
    return `<span class="session-actions">
      ${action('terminal','messages','對話','切回對話視窗，已關閉時嘗試續接')}
      ${action('vscode','code','VS Code','用 VS Code 開啟專案')}
    </span>`;
  }
  async function launch(e) {
    const button = e.target.closest('button[data-open-agent]');
    if (!button || button.disabled || demo || data.offline.includes('agents')) return;
    const { openAgent: id, openTarget: target } = button.dataset;
    const agent = data.sessions.find(a => a.id === id);
    const key = target + ':' + id;
    if (!agent || !['terminal', 'vscode'].includes(target) || opening.has(key)) return;
    const dialog = button.closest('dialog');
    const feedback = dialog?.querySelector('.watch-feedback') || $('wallFeedback');
    clearTimeout(notices.get(feedback)?.timer);
    const notice = { view: details.view };
    notices.set(feedback, notice);
    function say(message, error = false) {
      if (notices.get(feedback) !== notice || (dialog && (!dialog.open || details.view !== notice.view))) return;
      clearTimeout(notice.timer);
      feedback.hidden = false;
      feedback.dataset.level = error ? 'red' : 'green';
      text(feedback, agent.project + ' · ' + message);
      notice.timer = setTimeout(() => {
        if (dialog && details.view !== notice.view) return;
        feedback.textContent = '';
        feedback.hidden = !dialog;
      }, error ? 6500 : 3000);
    }
    opening.add(key);
    say(target === 'terminal' ? '正在尋找對話視窗…' : '正在啟動 VS Code…');
    redraw();
    try {
      const query = new URLSearchParams({ id, target });
      if (target === 'vscode') query.set('editor', 'code');
      const result = await C.fetchJSON('/api/agent-open?' + query, {
        method: 'POST', headers: { 'x-widget-action': 'open-agent' }
      });
      if (!result.ok) say(result.error || '無法開啟，請確認專案位置。', true);
      else if (target === 'vscode') say('已啟動 ' + (result.editor || 'VS Code'));
      else if (result.mode === 'focused') say('已切回對話視窗');
      else if (result.mode === 'resumed') say('已啟動對話續接');
      else say('已開啟專案終端機，請手動續接對話');
    } catch {
      say('無法開啟，請確認桌面程式正在執行。', true);
    } finally {
      opening.delete(key);
      redraw();
    }
  }
  $('watch').addEventListener('click', launch);
  $('watchDetail').addEventListener('click', launch);

  function agentRow(node) {
    const a = node.members[0];
    const count = node.members.length;
    if (count > 1) {
      const offline = data.offline.includes('agents');
      const level = offline ? 'unknown' : node.waiting ? 'waiting' : node.stuck ? 'yellow' : node.busy ? 'green' : 'unknown';
      const status = offline ? '已中斷' : node.waiting ? node.waiting + ' 待回應' : node.stuck ? node.stuck + ' 可能卡住'
        : node.busy ? node.busy + ' 工作中' : '閒置';
      return `<div class="session-row" data-level="${level}">
        <button data-kind="agent-group" data-id="${esc(node.key)}" title="${esc(a.project)} · 選擇工作階段與回覆">
          <span class="agent-mark">${esc(agentName(a).slice(0, 2))}</span>
          <span class="watch-name"><b>${esc(a.project)}</b><small>${esc(agentName(a))} · ${count} 個工作階段</small></span>
          <span class="watch-state">${status}</span><span aria-hidden="true">›</span>
        </button>
      </div>`;
    }
    const offline = data.offline.includes('agents');
    const level = offline || a.state === 'idle' ? 'unknown' : a.state === 'waiting' ? 'waiting' : a.stuck ? 'yellow' : 'green';
    return `<div class="session-row" data-level="${level}">
      <button data-kind="agent" data-id="${esc(a.id)}" title="${esc(a.project)} · 查看詳情與回覆">
        <span class="agent-mark">${esc(agentName(a).slice(0, 2))}</span>
        <span class="watch-name"><b>${esc(a.project)}</b><small>${esc([agentName(a), window.DecisionText.tool(a.tool)].filter(Boolean).join(' · '))}</small></span>
        <span class="watch-state">${offline ? '已中斷' : agentState(a)}</span>
      </button>
      ${agentActions(a)}
    </div>`;
  }

  // 每欄依實際可用高度分頁。只在出現新警示或風險升級時跳回第一頁。
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let rotate = !reduced.matches && !document.body.classList.contains('no-animation');
  function panel(id, renderRow, key) {
    const box = $(id), pager = box.parentElement.querySelector('.wall-pages');
    const p = { box, pager, index: 0, pages: 1, renderRow, key, alerts: new Set() };
    pager.innerHTML = `<button title="上一頁" aria-label="上一頁">${icon('arrow')}</button><span></span><button title="下一頁" aria-label="下一頁">${icon('arrow')}</button>`;
    pager.onclick = e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      p.index = (p.index + (btn === pager.firstElementChild ? -1 : 1) + p.pages) % p.pages;
      nextCycle = Date.now() + 15000;
      redraw();
    };
    return p;
  }
  const systems = panel('systemRows', systemRow, g => g.name);
  const accounts = panel('quotaRows', quotaRow, q => q.p.id);
  const sessions = panel('agentRows', agentRow, node => node.key);
  const panels = [systems, accounts, sessions];

  function show(p, rows, empty) {
    const panelEl = p.box.closest('.wall-panel');
    if (panelEl && panelEl.hidden) { p.pages = 1; p.index = 0; p.pager.hidden = true; return; }
    const alerts = new Set(rows.filter(x => x.waiting || x.state === 'waiting' || (x.level && M.isIssue(x.level)))
      .map(x => JSON.stringify([p.key(x), x.level || x.decision?.id || x.members?.filter(a => a.state === 'waiting').map(a => [a.id, a.decision?.id]), x.issues?.map(i => [i.m.id, i.level])])));
    if ([...alerts].some(k => !p.alerts.has(k))) p.index = 0;
    p.alerts = alerts;
    const height = p.rowHeight || parseFloat(getComputedStyle(p.box).getPropertyValue('--min-row'));
    const cols = Math.max(1, parseInt(getComputedStyle(p.box).getPropertyValue('--cols'), 10) || 1);
    const rowsPerPage = Math.max(1, height ? Math.floor(p.box.clientHeight / height) : rows.length);
    const size = Math.max(cols, rowsPerPage * cols);
    p.pages = Math.max(1, Math.ceil(rows.length / size));
    p.index = Math.min(p.index, p.pages - 1);
    p.pager.hidden = p.pages === 1;
    text(p.pager.querySelector('span'), `${p.index + 1} / ${p.pages}`);
    const visible = rows.slice(p.index * size, (p.index + 1) * size);
    paint(p.box, visible.map(p.renderRow).join('') || `<div class="wall-empty">${esc(empty)}</div>`);
  }

  // ---------- 模組化看板版面、排序與遠距大字（#34） ----------
  const WL = window.WallLayout;
  function loadWallLayout() {
    if (!WL) return { preset: 'standard', scale: 1, showStats: true, visible: { systems: true, quotas: true, sessions: true }, order: ['systems', 'quotas', 'sessions'] };
    try { return WL.normalize(JSON.parse(localStorage.getItem(WL.STORAGE_KEY) || 'null')); }
    catch { return WL.normalize(null); }
  }
  let wallLayout = loadWallLayout();
  // 全域監控態勢的寬高：拖曳時只改 CSS 變數，放開才存檔
  function applySplit() {
    const watch = $('watch'), split = wallLayout.split;
    if (!WL || !split) return;
    for (const k of ['w', 'h']) {
      watch.style.setProperty(`--global-${k}`, split[k] + 'fr');
      watch.style.setProperty(`--rest-${k}`, 100 - split[k] + 'fr');
      if (k === 'w') watch.style.setProperty('--split-rest', (100 - split.w) / 100);
      const bar = watch.querySelector(`[data-split=${k}]`), [, min, max] = WL.SPLIT[k];
      for (const [name, v] of [['valuenow', split[k]], ['valuemin', min], ['valuemax', max]]) bar?.setAttribute('aria-' + name, v);
    }
  }
  function setSplit(k, v) { wallLayout = { ...wallLayout, split: { ...wallLayout.split, [k]: WL.clampSplit(k, v) } }; applySplit(); }
  if (WL) for (const bar of document.querySelectorAll('.wall-split')) {
    const k = bar.dataset.split;
    let start = null;
    const end = () => {
      if (!start) return;
      start = null;
      bar.classList.remove('is-on'); document.body.classList.remove('wall-sizing');
      saveWallLayout(wallLayout);
    };
    bar.addEventListener('pointerdown', e => {
      if (e.button) return;
      const box = $('cockpitGlobal').getBoundingClientRect(), all = $('nocTop').getBoundingClientRect();
      const gap = parseFloat(getComputedStyle($('nocTop')).columnGap) || 0;
      const size = k === 'w' ? all.width - gap : all.height + document.querySelector('.wall-body').getBoundingClientRect().height;
      // 以畫面上實際的大小起算，最小高度限制生效時拖曳也不會有空行程
      start = { at: k === 'w' ? e.clientX : e.clientY, v: (k === 'w' ? box.width : box.height) / size * 100, size };
      bar.setPointerCapture(e.pointerId);
      bar.classList.add('is-on'); document.body.classList.add('wall-sizing');
    });
    bar.addEventListener('pointermove', e => {
      if (!start) return;
      const moved = k === 'w' ? start.at - e.clientX : e.clientY - start.at;
      if (moved || start.moved) { start.moved = true; setSplit(k, start.v + moved / start.size * 100); schedule(); }
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(name, end);
    bar.addEventListener('dblclick', () => { setSplit(k); saveWallLayout(wallLayout); });
    bar.addEventListener('keydown', e => {
      const d = (k === 'w' ? { ArrowLeft: 2, ArrowRight: -2 } : { ArrowUp: -2, ArrowDown: 2 })[e.key];
      if (!d && e.key !== 'Home') return;
      e.preventDefault(); e.stopPropagation();
      setSplit(k, d ? wallLayout.split[k] + d : undefined); saveWallLayout(wallLayout);
    });
  }
  // 下方高度不夠排兩列時，標準版面改成三欄，每欄才放得下內容
  function fitBody() {
    const box = document.querySelector('.wall-body');
    $('watch').toggleAttribute('data-flat', wallLayout.preset === 'standard' && box.clientHeight < 400);
    $('watch').toggleAttribute('data-tight', (wallLayout.preset === 'stack' ? box.clientHeight / Math.max(1, +$('watch').dataset.visibleCount) : box.clientHeight) < 230);
  }
  function saveWallLayout(next) {
    wallLayout = WL ? WL.normalize(next) : next;
    if (WL) { try { localStorage.setItem(WL.STORAGE_KEY, JSON.stringify(wallLayout)); } catch { /* 忽略 */ } }
    applyWallLayout();
    if (active()) redraw();
  }
  function applyWallLayout() {
    const watch = $('watch');
    if (!watch) return;
    const vis = WL ? WL.visibleOrder(wallLayout) : ['systems', 'quotas', 'sessions'];
    watch.dataset.layout = wallLayout.preset;
    watch.dataset.scale = String(wallLayout.scale);
    watch.dataset.visibleCount = String(vis.length);
    applySplit();
    watch.style.setProperty('--wall-cols', String(Math.max(1, vis.length)));
    const nocTop = $('nocTop');
    if (nocTop) nocTop.hidden = active() && !wallLayout.showStats;
    const statsEl = $('watchStats');
    if (statsEl) statsEl.hidden = false;
    watch.querySelectorAll('[data-rail-preset]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.railPreset === wallLayout.preset));
    });
    const leadId = wallLayout.preset === 'standard' && vis.length === 3 ? vis[0] : '';
    for (const id of ['systems', 'quotas', 'sessions']) {
      const el = watch.querySelector('.wall-panel.' + id);
      if (!el) continue;
      el.hidden = !wallLayout.visible[id];
      el.style.order = String(wallLayout.order.indexOf(id));
      el.classList.toggle('wall-lead', id === leadId);
    }
    const layoutBtn = $('wallLayout');
    if (layoutBtn) {
      const pctLabel = wallLayout.scale === 1 ? '' : ` · ${Math.round(wallLayout.scale * 100)}%`;
      layoutBtn.setAttribute('aria-label', `版面與字體${pctLabel}`);
    }
  }
  const layoutDlg = document.createElement('dialog');
  layoutDlg.id = 'wallLayoutDlg';
  layoutDlg.setAttribute('aria-labelledby', 'wallLayoutTitle');
  layoutDlg.innerHTML = `
    <header><h2 id="wallLayoutTitle">看板版面與遠距字體</h2><button type="button" class="wl-close" title="關閉" aria-label="關閉">${icon('close')}</button></header>
    <div class="wl-body">
      <div class="wl-sec">
        <div class="wl-label">遠距字體倍率</div>
        <div class="wl-seg" data-wl-group="scale">
          <button type="button" data-scale="1">100% 標準</button>
          <button type="button" data-scale="1.25">125% 副螢幕</button>
          <button type="button" data-scale="1.5">150% 遠距電視</button>
        </div>
      </div>
      <div class="wl-sec">
        <div class="wl-label">欄位配置</div>
        <div class="wl-seg" data-wl-group="preset">
          <button type="button" data-preset="standard">標準主副欄</button>
          <button type="button" data-preset="columns">等寬並列</button>
          <button type="button" data-preset="stack">上下堆疊</button>
        </div>
      </div>
      <div class="wl-sec">
        <div class="wl-label">區塊顯隱與順序</div>
        <label class="wl-row wl-stats-toggle"><input type="checkbox" id="wlShowStats"><span>顯示頂部全站摘要列</span></label>
        <div id="wlPanelList" class="wl-panels"></div>
      </div>
      <div class="wl-sec">
        <div class="wl-label">匯出／匯入版面設定（JSON）</div>
        <div class="wl-io-acts">
          <button type="button" data-wl-act="export">複製設定 JSON</button>
          <button type="button" data-wl-act="toggle-import">匯入設定…</button>
          <button type="button" data-wl-act="reset">重設預設</button>
        </div>
        <div id="wlImportBox" class="wl-import" hidden>
          <textarea id="wlImportText" rows="4" placeholder="貼上先前匯出的版面 JSON…"></textarea>
          <button type="button" data-wl-act="apply-import">套用匯入</button>
        </div>
      </div>
      <p id="wlMsg" class="wl-msg" role="status"></p>
    </div>`;
  document.body.append(layoutDlg);
  function paintLayoutDlg(note = '') {
    layoutDlg.querySelectorAll('[data-scale]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === wallLayout.scale)));
    layoutDlg.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.preset === wallLayout.preset)));
    const cb = layoutDlg.querySelector('#wlShowStats');
    if (cb) cb.checked = !!wallLayout.showStats;
    const labels = WL ? WL.PANEL_LABELS : { systems: 'API 健康度', quotas: '訂閱額度', sessions: 'AI 工作階段' };
    const box = layoutDlg.querySelector('#wlPanelList');
    box.innerHTML = wallLayout.order.map((id, i) => `
      <div class="wl-row" data-panel="${id}">
        <label><input type="checkbox" data-wl-vis="${id}" ${wallLayout.visible[id] ? 'checked' : ''}><span>${esc(labels[id] || id)}</span></label>
        <span class="wl-order-acts">
          <button type="button" data-wl-move="${id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} title="往上移" aria-label="將 ${esc(labels[id])} 往上移">↑</button>
          <button type="button" data-wl-move="${id}" data-dir="1" ${i === wallLayout.order.length - 1 ? 'disabled' : ''} title="往下移" aria-label="將 ${esc(labels[id])} 往下移">↓</button>
        </span>
      </div>`).join('');
    const msgEl = layoutDlg.querySelector('#wlMsg');
    if (msgEl && note !== null) msgEl.textContent = note;
  }
  function openWallLayout() {
    paintLayoutDlg('');
    layoutDlg.querySelector('#wlImportBox').hidden = true;
    if (!layoutDlg.open) layoutDlg.showModal();
  }
  layoutDlg.addEventListener('click', async e => {
    if (e.target === layoutDlg || e.target.closest('.wl-close')) { layoutDlg.close(); return; }
    const sc = e.target.closest('[data-scale]');
    if (sc) { saveWallLayout({ ...wallLayout, scale: Number(sc.dataset.scale) }); paintLayoutDlg(`已切換為 ${Math.round(wallLayout.scale * 100)}% 字體`); return; }
    const pr = e.target.closest('[data-preset]');
    if (pr) { saveWallLayout({ ...wallLayout, preset: pr.dataset.preset }); paintLayoutDlg('已套用欄位配置'); return; }
    const mv = e.target.closest('[data-wl-move]');
    if (mv && WL) { saveWallLayout(WL.move(wallLayout, mv.dataset.wlMove, Number(mv.dataset.dir))); paintLayoutDlg('已調整區塊順序'); return; }
    const act = e.target.closest('[data-wl-act]')?.dataset.wlAct;
    if (act === 'reset' && WL) { saveWallLayout(WL.DEFAULTS); paintLayoutDlg('已重設為預設看板版面'); return; }
    if (act === 'export' && WL) {
      const json = WL.exportJSON(wallLayout);
      try { await navigator.clipboard.writeText(json); paintLayoutDlg('已複製版面設定 JSON 到剪貼簿'); }
      catch {
        const box = layoutDlg.querySelector('#wlImportBox'), ta = layoutDlg.querySelector('#wlImportText');
        box.hidden = false; ta.value = json; ta.select(); paintLayoutDlg('請從下方文字框複製設定 JSON');
      }
      return;
    }
    if (act === 'toggle-import') {
      const box = layoutDlg.querySelector('#wlImportBox');
      box.hidden = !box.hidden;
      if (!box.hidden) layoutDlg.querySelector('#wlImportText').focus();
      return;
    }
    if (act === 'apply-import' && WL) {
      const res = WL.importJSON(layoutDlg.querySelector('#wlImportText').value);
      if (!res.ok) { paintLayoutDlg(res.error); return; }
      saveWallLayout(res.layout);
      layoutDlg.querySelector('#wlImportBox').hidden = true;
      paintLayoutDlg('已匯入並套用看板版面');
    }
  });
  layoutDlg.addEventListener('change', e => {
    if (e.target.id === 'wlShowStats') { saveWallLayout({ ...wallLayout, showStats: e.target.checked }); paintLayoutDlg(''); return; }
    const id = e.target.dataset?.wlVis;
    if (id && WL) {
      const res = WL.togglePanel(wallLayout, id, e.target.checked);
      if (res.blocked) { e.target.checked = true; paintLayoutDlg('至少需保留一個主要監控區塊'); return; }
      saveWallLayout(res.layout); paintLayoutDlg('');
    }
  });
  // #45 電視牆自動巡檢、#54 分級音效、#55 報表快照匯出、#56 快捷鍵、#60 深夜護眼
  let playlistOn = UX ? UX.readBool(UX.STORAGE.playlist, false) : false;
  const GLOBAL_TABS = ['systems', 'topology', 'quotas', 'burn'];
  function setGlobalTab(tab) {
    globalTab = GLOBAL_TABS.includes(tab) ? tab : 'systems';
    $('cockpitGlobal')?.querySelectorAll('[data-gtab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.gtab === globalTab)));
    renderCockpitGlobal();
  }
  function syncRailStates() {
    $('railPlaylist')?.setAttribute('aria-pressed', String(playlistOn));
    if (UX) {
      $('railSound')?.setAttribute('aria-pressed', String(UX.soundOn));
      $('railNight')?.setAttribute('aria-pressed', String(UX.nightOn));
    }
  }
  const exportDlg = document.createElement('dialog');
  exportDlg.id = 'warExportDlg';
  exportDlg.setAttribute('aria-label', '匯出戰情室報表與快照');
  exportDlg.innerHTML = `
    <header><h2>匯出戰情報表與快照</h2><button type="button" class="wl-close" aria-label="關閉">✕</button></header>
    <div class="we-body">
      <button type="button" data-we="md"><b>Markdown 戰情週報（.md）</b><small>含全站摘要、API 健康矩陣、SSL／劣化警訊與額度狀態</small></button>
      <button type="button" data-we="csv"><b>CSV 數據明細表（.csv）</b><small>可直接以 Excel / Google Sheets 開啟分析</small></button>
      <button type="button" data-we="png"><b>高清 PNG 戰情快照（1600×900）</b><small>即時繪製戰情摘要圖，方便貼入 Teams／週報簡報</small></button>
      <p class="we-msg" role="status"></p>
    </div>`;
  document.body.append(exportDlg);
  exportDlg.addEventListener('click', async e => {
    if (e.target === exportDlg || e.target.closest('.wl-close')) { exportDlg.close(); return; }
    const btn = e.target.closest('button[data-we]');
    if (!btn || !UX || !data) return;
    const msg = await UX.exportReport(data, btn.dataset.we);
    const msgEl = exportDlg.querySelector('.we-msg');
    if (msgEl) msgEl.textContent = msg;
  });

  const topology = window.createTopologyView({
    host: $('watch'), paint, icon, states: M.states, demo, getData: () => data,
    onChange: () => { if (active()) renderCockpitGlobal(); }
  });
  window.__topology = { open: topology.open, openBig: topology.openBig };
  $('topologySettings').addEventListener('click', topology.open);
  // SVG 節點不是原生按鈕，補上鍵盤開啟
  $('watch').addEventListener('keydown', e => {
    const node = e.target.closest('.ck-node[data-kind]');
    if (!node || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    details.open(node.dataset.kind, node.dataset.id);
  });

  $('wallLayout')?.addEventListener('click', openWallLayout);
  $('railLayout')?.addEventListener('click', openWallLayout);
  $('railFilter')?.addEventListener('click', () => $('wallFilter')?.click());
  $('railPlaylist')?.addEventListener('click', () => {
    playlistOn = !playlistOn;
    UX?.writeBool(UX.STORAGE.playlist, playlistOn);
    syncRailStates();
    nextCycle = Date.now() + 15000;
  });
  $('railSound')?.addEventListener('click', () => { UX?.setSound(!UX.soundOn); syncRailStates(); });
  $('railNight')?.addEventListener('click', () => { UX?.setNight(!UX.nightOn); syncRailStates(); });
  $('railExport')?.addEventListener('click', () => {
    const m = exportDlg.querySelector('.we-msg'); if (m) m.textContent = '';
    if (!exportDlg.open) exportDlg.showModal();
  });
  $('railKeys')?.addEventListener('click', () => UX?.openHelp());
  $('watch')?.addEventListener('click', e => {
    const rb = e.target.closest('[data-rail-preset]');
    if (rb) saveWallLayout({ ...wallLayout, preset: rb.dataset.railPreset });
    const gt = e.target.closest('[data-gtab]');
    if (gt) setGlobalTab(gt.dataset.gtab);
    // #43 單顆小點點擊直接跳至對應 API 卡片
    const subDot = e.target.closest('.ck-node [data-api-id]');
    const mn = e.target.closest('.ck-node[data-kind]');
    if (mn) details.open(mn.dataset.kind, mn.dataset.id, subDot ? { focusApiId: subDot.dataset.apiId } : undefined);
  });
  window.__wallLayout = {
    get: () => wallLayout,
    set: next => { saveWallLayout(next); return wallLayout; },
    open: openWallLayout,
    reset: () => { if (WL) saveWallLayout(WL.DEFAULTS); return wallLayout; }
  };

  // 系統清單一行一筆；一欄放不下就分成兩欄、三欄，盡量一頁看完，真的放不下才分頁
  function fitSystems(count) {
    const box = systems.box, panelEl = box.closest('.wall-panel'), css = getComputedStyle(box);
    const font = parseFloat(css.fontSize), flowing = !parseFloat(css.getPropertyValue('--min-row'));
    systems.rowHeight = flowing ? 0 : Math.ceil(font * 1.7);
    const rows = flowing ? count : Math.max(1, Math.floor(box.clientHeight / systems.rowHeight));
    const most = flowing ? 1 : Math.max(1, Math.min(3, Math.floor(panelEl.clientWidth / (font * 18))));
    const cols = Math.min(most, Math.max(1, Math.ceil(count / rows)));
    panelEl.dataset.cols = String(cols);
    panelEl.toggleAttribute('data-spark', panelEl.clientWidth / cols >= font * 24);
    panelEl.style.setProperty('--cols', String(cols));
  }
  function body() {
    fitBody();
    const { offline, pending, best } = data;
    const emptyText = (key, fallback) => offline.includes(key) ? M.names[key] + ' 來源中斷，正在重試'
      : pending.includes(key) ? '正在連線…' : fallback;
    text($('systemCount'), `${data.systems.length} 個系統`);
    text($('sessionCount'), data.sessionNodes.length === data.sessions.length ? `${data.sessions.length} 個工作階段`
      : `${data.sessionNodes.length} 節點 · ${data.sessions.length} 工作階段`);
    const sysList = onlyIssues ? data.systems.filter(g => g.issues.length) : data.systems;
    renderCockpitLines();
    renderCockpitGlobal();
    renderSysTiles(sysList);
    fitSystems(sysList.length);
    show(systems, sysList,
      emptyText('monitors', onlyIssues && data.active ? '目前沒有異常或待確認的監控' : data.items.length ? '所有監控都已暫停' : '尚未設定監控項目'));
    show(accounts, data.accounts, emptyText('usage', '尚未加入訂閱帳號'));
    show(sessions, data.sessionNodes, emptyText('agents', '目前沒有 AI 工作階段'));
    const tip = best ? `建議派給 ${best.p.name}，最低仍有 ${pct(best.left)}`
      : !data.minimum ? '等待有效額度，再提供派工建議' : '額度吃緊，建議暫緩大型任務';
    text($('wallAdvice').lastElementChild, tip);
    $('wallAdvice').title = tip;
    const cycle = $('wallCycle');
    cycle.hidden = panels.every(p => p.pages === 1);
    paint(cycle, icon(rotate ? 'pause' : 'play') + (rotate ? '暫停輪播' : '開啟輪播'));
    const problem = offline.map(k => M.names[k]).join('、');
    const checked = Object.values(input.sources).map(s => s.lastGood).filter(Boolean);
    const indicator = $('wallSource');
    indicator.dataset.level = problem ? 'red' : demo || pending.length ? 'yellow' : 'green';
    text(indicator, demo ? '示範資料' : problem ? '連線中斷' : pending.length ? '同步中' : '即時監控');
    text($('wallSync'), demo ? '示範模式 · 不會傳送操作' :
      problem ? `${problem} 來源中斷，保留舊資料並自動重試` :
      pending.length ? '等待 ' + pending.map(k => M.names[k]).join('、') + ' 資料' :
      checked.length ? '最近同步 ' + time.format(Math.max(...checked)) : '已同步');
    $('wallSync').dataset.level = problem ? 'red' : 'unknown';
    $('wallRetry').hidden = demo;
  }

  // #44 即時事件跑馬燈 & #52 額度回血偵測 & #57 個別來源局部降級
  const tickerLog = [];
  let tickerCursor = 0;
  function pushTicker(level, textMsg, kind = '', id = '') {
    const stamp = time.format(Date.now()).slice(0, 5);
    tickerLog.unshift({ level, text: `[${stamp}] ${textMsg}`, kind, id });
    if (tickerLog.length > 24) tickerLog.length = 24;
  }
  function renderTicker() {
    const box = $('wallTicker');
    if (!box || !data) return;
    const liveItems = [...tickerLog];
    if (!liveItems.length) {
      for (const x of data.issues.slice(0, 3)) {
        liveItems.push({ level: x.level, text: `${x.m.system || '未分類'} / ${x.m.name} · ${x.m.last?.err || M.states[x.level]}`, kind: 'system', id: x.m.system || '未分類' });
      }
      for (const a of data.waiting.slice(0, 2)) {
        liveItems.push({ level: 'waiting', text: `${agentName(a)} · ${a.project} 等待你回應`, kind: 'agent', id: a.id });
      }
      if (data.minimum && data.minimum.left <= 20) {
        liveItems.push({ level: data.minimum.level, text: `${data.minimum.p.name} 剩餘額度僅 ${pct(data.minimum.left)}`, kind: 'account', id: data.minimum.p.id });
      }
    }
    if (!liveItems.length) {
      paint(box, '<span class="wt-item" data-level="green"><i></i>全站監控穩定運行中</span>');
      return;
    }
    const item = liveItems[tickerCursor % liveItems.length];
    paint(box, item.kind
      ? `<button type="button" class="wt-item" data-kind="${item.kind}" data-id="${esc(item.id)}" data-level="${item.level}"><i></i><span>${esc(item.text)}</span></button>`
      : `<span class="wt-item" data-level="${item.level}"><i></i><span>${esc(item.text)}</span></span>`);
  }

  function syncPartialOffline() {
    const off = data?.offline || [];
    const map = [['systems', 'monitors'], ['quotas', 'usage'], ['sessions', 'agents']];
    for (const [cls, src] of map) {
      const panelEl = document.querySelector(`.wall-panel.${cls}`);
      if (panelEl) panelEl.dataset.offline = off.includes(src) ? '1' : '';
    }
  }

  const seenQuota = new Map();
  let quotaSeeded = false, prevWaitingIds = new Set();
  function detectQuotaAndAgentEvents() {
    const resetIds = [];
    for (const q of data.accounts) {
      const prev = seenQuota.get(q.p.id);
      if (quotaSeeded && prev != null && q.left != null && q.left - prev >= 25 && q.left >= 85) {
        resetIds.push(q.p.id);
        pushTicker('green', `${q.p.name} 額度已回滿至 ${Math.round(q.left)}%，可切回使用`, 'account', q.p.id);
        UX?.playTone('reset');
      }
      if (q.left != null) seenQuota.set(q.p.id, q.left);
    }
    if (data.accounts.length) quotaSeeded = true;
    const curWait = new Set(data.waiting.map(a => a.id));
    if (prevWaitingIds.size > 0 || seenSeeded) {
      for (const a of data.waiting) {
        if (!prevWaitingIds.has(a.id)) {
          pushTicker('waiting', `${agentName(a)} · ${a.project} ${a.wait === 'approve' ? '需要高風險批准' : '等待回覆'}`, 'agent', a.id);
          UX?.playTone(a.wait === 'approve' ? 'approval' : 'stuck');
        }
      }
    }
    prevWaitingIds = curWait;
    return resetIds;
  }

  const seenApi = new Map();
  let seenSeeded = false;
  function detectApiUpdates(items) {
    const apis = new Map(), systems = new Map();
    if (!items.length) return { apis, systems };
    for (const { m } of items) {
      const recentLast = Array.isArray(m.recent) && m.recent.length ? Number(m.recent[m.recent.length - 1]?.t) || 0 : 0;
      const stamp = Math.max(Number(m.last?.t) || 0, recentLast);
      const checks = Number(m.checks) || 0;
      const prev = seenApi.get(m.id);
      if (seenSeeded && prev && (stamp > prev.stamp || checks > prev.checks)) {
        const tone = m.last?.ok === false ? 'fail' : 'ok';
        apis.set(m.id, tone);
        const sys = m.system || '未分類';
        if (systems.get(sys) !== 'fail') systems.set(sys, tone);
        if (tone === 'fail') {
          pushTicker('red', `${sys} / ${m.name} 檢查失敗（${m.last?.err || '異常'}）`, 'system', sys);
          if (!(Number(m.mutedUntil) > Date.now()) && !(demo && details.isDemoMuted(sys))) UX?.playTone('crit');
        }
      }
      seenApi.set(m.id, { stamp, checks });
    }
    seenSeeded = true;
    return { apis, systems };
  }
  function triggerFlash(el, tone = 'ok') {
    if (!el || reduced.matches || document.body.classList.contains('no-animation')) return;
    el.classList.remove('api-flash-ok', 'api-flash-fail', 'quota-flash-reset');
    void el.getBoundingClientRect();
    el.classList.add(tone === 'reset' ? 'quota-flash-reset' : tone === 'fail' ? 'api-flash-fail' : 'api-flash-ok');
    clearTimeout(el._flashTimer);
    el._flashTimer = setTimeout(() => el.classList.remove('api-flash-ok', 'api-flash-fail', 'quota-flash-reset'), 1100);
  }
  function applyApiFlashes({ apis, systems: sysMap }, resetQuotaIds = []) {
    // 系統延遲態勢：剛檢查完的圓點、系統圈與延遲柱跟著閃一次
    if (sysMap.size && globalTab === 'systems') {
      $('cockpitMap')?.querySelectorAll('.ck-subdot[data-api-id]').forEach(dot => {
        const tone = apis.get(dot.dataset.apiId);
        if (tone) triggerFlash(dot, tone);
      });
      $('cockpitMap')?.querySelectorAll('.ck-node[data-kind="system"]').forEach(node => {
        const tone = sysMap.get(node.dataset.id);
        if (tone) triggerFlash(node.querySelector('.ck-cluster'), tone);
      });
      $('cockpitBars')?.querySelectorAll('.ck-bar[data-sys]').forEach(bar => {
        const tone = sysMap.get(bar.dataset.sys);
        if (tone) triggerFlash(bar, tone);
      });
    }
    if (sysMap.size) {
      $('systemRows')?.querySelectorAll('button[data-kind="system"]').forEach(btn => {
        const tone = sysMap.get(btn.dataset.id);
        if (tone) triggerFlash(btn, tone);
      });
    }
    if (apis.size && $('watchDetail')?.open) {
      $('watchDetail').querySelectorAll('article[data-api-id]').forEach(card => {
        const tone = apis.get(card.dataset.apiId);
        if (tone) triggerFlash(card, tone);
      });
    }
    if (resetQuotaIds.length) {
      $('quotaRows')?.querySelectorAll('button[data-kind="account"]').forEach(btn => {
        if (resetQuotaIds.includes(btn.dataset.id)) triggerFlash(btn, 'reset');
      });
    }
  }

  // #59 桌面小工具與獨立視窗深層聚焦（?focus=system:OneCMS 或 account:claude）
  let pendingFocus = new URLSearchParams(location.search).get('focus') || '';
  function applyFocusString(str) {
    if (!str || !data) return false;
    const idx = str.indexOf(':');
    if (idx <= 0) return false;
    const k = str.slice(0, idx), target = str.slice(idx + 1);
    if (k === 'system' && data.systems.some(g => g.name === target)) { details.open('system', target); return true; }
    if (k === 'account' && data.accounts.some(q => q.p.id === target)) { details.open('account', target); return true; }
    if (k === 'agent' && data.sessions.some(a => a.id === target)) { details.open('agent', target); return true; }
    return false;
  }
  window.addEventListener('warroom-focus', e => { if (e.detail) applyFocusString(String(e.detail)); });

  const details = window.createWatchDetail({
    paint, state, agentName, agentState, agentActions, pct, ms, time, demo,
    apiLineSvg, nextCallInfo, onRender: updateCountdowns
  });
  function redraw() {
    data = M.snapshot(input);
    const updated = detectApiUpdates(data.items);
    const resetQuotas = detectQuotaAndAgentEvents();
    stats();
    renderNocTop();
    if (active()) {
      body();
      syncPartialOffline();
      renderTicker();
      UX?.syncTitleAlert(data.counts.red, data.waiting.length);
    }
    details.update(data);
    updateCountdowns();
    applyApiFlashes(updated, resetQuotas);
    if (pendingFocus && applyFocusString(pendingFocus)) pendingFocus = '';
  }
  let queued = false;
  function schedule() {
    if (queued || document.hidden) return;
    queued = true;
    queueMicrotask(() => { queued = false; redraw(); });
  }
  for (const [event, key, extract] of [
    ['monitors-data', 'monitors', d => d.list], ['usage-data', 'usage'], ['agents-data', 'agents', d => d.agents],
    ['connection-state', 'sources'], ['predictions-data', 'predictions']
  ]) {
    window.addEventListener(event, e => {
      input[key] = extract ? extract(e.detail) : e.detail;
      schedule();
    });
  }
  window.addEventListener('settings-data', schedule);
  $('watch').addEventListener('click', e => {
    const button = e.target.closest('button[data-kind]');
    if (button) details.open(button.dataset.kind, button.dataset.id);
  });
  $('wallFilter').onclick = () => {
    onlyIssues = !onlyIssues;
    systems.index = 0;
    $('wallFilter').setAttribute('aria-pressed', String(onlyIssues));
    $('railFilter')?.setAttribute('aria-pressed', String(onlyIssues));
    text($('wallFilter'), onlyIssues ? '顯示全部' : '只看異常');
    redraw();
  };
  $('wallCycle').onclick = () => { rotate = !rotate; nextCycle = Date.now() + 15000; redraw(); };
  $('wallRetry').onclick = () => {
    $('wallRetry').disabled = true;
    window.dispatchEvent(new Event('snapshot-refresh'));
    setTimeout(() => { $('wallRetry').disabled = false; }, 1500);
  };
  // 面板高度只隨視窗改變。不要在觀察清單高度的回呼裡重新排版同一個清單。
  window.addEventListener('resize', () => { if (active()) schedule(); });

  // 亮屏由使用者選擇。離開頁面、切到背景或取消時立即釋放，遲到的請求也不保留。
  const wake = $('wallWake');
  let requested = false, lock = null, requestId = 0;
  function wakeLabel(label) {
    wake.setAttribute('aria-pressed', String(!!lock));
    wake.setAttribute('aria-label', label);
    wake.title = label;
    text(wake.querySelector('span'), label);
  }
  async function syncWake() {
    const id = ++requestId;
    if (!requested || !active() || document.hidden) {
      const prev = lock;
      lock = null;
      wakeLabel('保持亮屏');
      if (prev) await prev.release().catch(() => {});
      return;
    }
    if (lock) return;
    wakeLabel('申請中…');
    try {
      const next = await navigator.wakeLock.request('screen');
      if (id !== requestId) { await next.release(); return; }
      lock = next;
      wakeLabel('亮屏中');
      next.addEventListener('release', () => {
        if (lock !== next) return;
        lock = null;
        if (!document.hidden) requested = false;
        wakeLabel('亮屏已解除');
      }, { once: true });
    } catch {
      if (id === requestId) { requested = false; wakeLabel('亮屏不可用'); }
    }
  }
  wake.hidden = !navigator.wakeLock;
  wake.onclick = () => { requested = !requested; syncWake(); };
  window.addEventListener('pagehide', () => { requested = false; syncWake(); });
  function fullscreenLabel() {
    const on = !!document.fullscreenElement;
    const label = on ? '退出全螢幕' : '全螢幕';
    $('wallFull').title = label;
    $('wallFull').setAttribute('aria-label', label);
    paint($('wallFull'), icon(on ? 'shrink' : 'expand') + `<span>${label}</span>`);
  }
  $('wallFull').hidden = !document.fullscreenEnabled;
  $('wallFull').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { text($('wallFull').querySelector('span'), '無法全螢幕'); }
  };
  document.addEventListener('fullscreenchange', fullscreenLabel);
  function switchWall(on) {
    const url = new URL(location.href);
    if (on) url.searchParams.set('board', '1');
    else url.searchParams.delete('board');
    history.replaceState(null, '', url);
    document.body.classList.toggle('wall-mode', on);
    applyWallLayout();
    if (!on) {
      requested = false; syncWake();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (layoutDlg.open) layoutDlg.close();
      topology.close();
    }
    window.dispatchEvent(new Event('wall-change'));
    nextCycle = Date.now() + 15000;
    redraw();
    tick();
    $(on ? 'wallExit' : 'wallMode').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  $('wallMode').onclick = () => switchWall(true);
  $('wallExit').onclick = () => switchWall(false);

  let tickSec = 0;
  function tick() {
    if (document.hidden) return;
    updateCountdowns();
    UX?.applyNight();
    if (!active()) return;
    tickSec++;
    if (tickSec % 6 === 0 && !$('wallTicker')?.matches(':hover')) { tickerCursor++; renderTicker(); }
    const nowMs = Date.now();
    const dateEl = $('wallDate');
    if (dateEl) text(dateEl, dateFmt.format(nowMs));
    text($('wallClock'), time.format(nowMs));
    const cdEl = $('wallAutoCd');
    if (cdEl) {
      const sec = Math.max(1, Math.ceil((nextCycle - nowMs) / 1000));
      text(cdEl, playlistOn ? `巡檢輪播：${sec} 秒` : rotate && panels.some(p => p.pages > 1) ? `自動輪播：${sec} 秒` : `自動同步：${sec} 秒`);
    }
    if (nowMs < nextCycle) return;
    nextCycle = Date.now() + 15000;
    if (!$('watchDetail').open) {
      if (playlistOn && !$('cockpitGlobal')?.matches(':hover,:focus-within')) {
        // 還沒設定關聯時，巡檢略過空的拓撲頁
        const tour = GLOBAL_TABS.filter(t => t !== 'topology' || topology.hasLinks());
        setGlobalTab(tour[(tour.indexOf(globalTab) + 1) % tour.length]);
      }
      if (rotate) {
        for (const p of panels) {
          if (p.pages > 1 && !p.box.parentElement.matches(':hover,:focus-within')) p.index = (p.index + 1) % p.pages;
        }
      }
    }
    redraw();
  }
  document.addEventListener('visibilitychange', () => {
    syncWake();
    if (!document.hidden) { nextCycle = Date.now() + 15000; tick(); redraw(); }
  });
  if (UX) {
    UX.bindCrosshair($('watch'));
    UX.bindCrosshair($('watchDetail'));
    UX.bindShortcuts({
      fullscreen: () => $('wallFull')?.click(),
      filter: () => $('wallFilter')?.click(),
      cycleGlobal: () => setGlobalTab(GLOBAL_TABS[(GLOBAL_TABS.indexOf(globalTab) + 1) % GLOBAL_TABS.length]),
      togglePlaylist: () => $('railPlaylist')?.click(),
      toggleNight: () => $('railNight')?.click(),
      toggleSound: () => $('railSound')?.click(),
      refresh: () => $('wallRetry')?.click(),
      topology: () => topology.openBig(),
      openSystemIndex: i => { const g = data?.systems?.[i]; if (g) details.open('system', g.name); }
    });
    UX.applyNight();
  }
  syncRailStates();
  setInterval(tick, 1000);
  setInterval(() => { if (!document.hidden && !active()) redraw(); }, 15000);
  fullscreenLabel();
  applyWallLayout();
  nextCycle = Date.now() + 15000;
  tick();
  redraw();
})();
