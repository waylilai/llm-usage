// =============================================================
//  監控牆模式：放在獨立螢幕長時間監看。可在視窗與全螢幕之間切換。
//  只監聽 usage-data／monitors-data／agents-data 三個現有事件。
//  上半部是純邏輯（Node 測試直接載入），下半部是畫面。
// =============================================================
(function () {
  const LOW_QUOTA = 15;
  const RANK = { red: 0, yellow: 1, green: 2, unknown: 3, paused: 4 };
  const levelOf = m => (m && (m.current || m.level)) || 'unknown';
  const clamp = n => Math.max(0, Math.min(100, n));

  const shouldEnter = (search, stored) => {
    const v = new URLSearchParams(search || '').get('wall');
    if (v === '1') return true;
    if (v === '0') return false;
    return stored === '1';
  };

  const kindOf = label => /(^|\D)5\s*(小時|hour|h\b)/i.test(label || '') ? '5h' : /每週|每周|週|weekly|week/i.test(label || '') ? 'week' : 'other';
  const KIND_ORDER = { '5h': 0, week: 1, other: 2 };
  const TITLE = { '5h': '5 小時', week: '每週' };

  const quotaLevel = left => (left === null || left === undefined || !Number.isFinite(left)) ? 'na'
    : left >= 50 ? 'green' : left >= 30 ? 'yellow' : left >= LOW_QUOTA ? 'orange' : 'red';

  const resetText = (resetAt, now = Date.now()) => {
    if (resetAt === undefined || resetAt === null || resetAt === '') return '';
    const t = typeof resetAt === 'number' ? resetAt : Date.parse(resetAt);
    if (!Number.isFinite(t)) return '';
    const ms = t - now;
    if (ms <= 0) return '等待更新';
    const min = Math.round(ms / 60000);
    if (min < 60) return min + ' 分後重置';
    const h = Math.floor(min / 60);
    if (h < 24) return h + ' 小時' + (min % 60 ? ' ' + (min % 60) + ' 分' : '') + '後重置';
    return Math.floor(h / 24) + ' 天' + (h % 24 ? ' ' + (h % 24) + ' 小時' : '') + '後重置';
  };

  const quotaCards = usage => (Array.isArray(usage) ? usage : []).map(p => {
    const wins = Array.isArray(p && p.windows) ? p.windows : [];
    const ok = !!(p && p.ok);
    const rows = ok ? wins.map((w, i) => {
      const kind = kindOf(w.label);
      return { kind, title: TITLE[kind] || w.label || '額度', left: clamp(100 - Number(w.used || 0)), resetAt: w.resetAt, i };
    }).sort((a, b) => (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || a.i - b.i).map(({ i, ...r }) => r) : [];
    const left = rows.length ? Math.min(...rows.map(r => r.left)) : null;
    return { name: (p && p.name) || '', left, ok, windows: rows };
  });

  const groupBySystem = monitors => {
    const map = new Map();
    for (const m of Array.isArray(monitors) ? monitors : []) {
      const name = (m && m.system) || '未分類';
      if (!map.has(name)) map.set(name, { name, list: [], worst: 'paused' });
      const g = map.get(name);
      g.list.push(m);
      const lv = levelOf(m);
      if ((RANK[lv] ?? 3) < (RANK[g.worst] ?? 3)) g.worst = lv;
    }
    for (const g of map.values()) g.list = g.list.map((m, i) => [m, i]).sort((a, b) => ((RANK[levelOf(a[0])] ?? 3) - (RANK[levelOf(b[0])] ?? 3)) || a[1] - b[1]).map(x => x[0]);
    return [...map.values()].sort((a, b) => (RANK[a.worst] ?? 3) - (RANK[b.worst] ?? 3));
  };

  const agentSummary = agents => {
    let busy = 0, waiting = 0;
    for (const a of Array.isArray(agents) ? agents : []) {
      if (!a || !a.state || a.state === 'idle') continue;
      busy++;
      if (a.state === 'waiting') waiting++;
    }
    return { busy, waiting };
  };

  const overall = (usage, monitors) => {
    const mons = Array.isArray(monitors) ? monitors : [];
    const reds = mons.filter(m => levelOf(m) === 'red').length;
    const known = mons.filter(m => ['red', 'yellow', 'green'].includes(levelOf(m))).length;
    const cards = quotaCards(usage).filter(c => c.left !== null);
    const low = cards.filter(c => c.left < LOW_QUOTA).length;
    if (!known && !cards.length) return { level: 'empty', reds, low };
    return { level: reds + low > 0 ? 'alert' : 'ok', reds, low };
  };

  const recentEvents = (events, n = 8) =>
    (Array.isArray(events) ? events.slice() : []).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, n);

  const EVENT_LIMIT = 3;
  const apiDetail = m => ({
    p95: m && Number.isFinite(Number(m.p95Ms)) && m.p95Ms !== null ? Math.round(m.p95Ms) + ' ms' : '—',
    uptime: m && Number.isFinite(Number(m.uptime)) && m.uptime !== null ? m.uptime + '%' : '—'
  });
  const connectionLost = conns => Object.values(conns || {}).some(c => c && c.online === false);

  // ---------- 中控中心版面用的即時資料 ----------
  const STALE_MS = 120000, LOG_LIMIT = 20;
  const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const kpis = (monitors, agents) => {
    const k = { total: 0, green: 0, yellow: 0, red: 0, waiting: 0, avgMs: null, busy: 0, asking: 0 };
    const ms = [];
    for (const m of Array.isArray(monitors) ? monitors : []) {
      k.total++;
      const lv = levelOf(m);
      if (lv === 'green' || lv === 'yellow' || lv === 'red') k[lv]++; else k.waiting++;
      if (Number.isFinite(num(m && m.avgMs))) ms.push(Number(m.avgMs));
    }
    if (ms.length) k.avgMs = Math.round(ms.reduce((s, v) => s + v, 0) / ms.length);
    const a = agentSummary(agents);
    k.busy = a.busy; k.asking = a.waiting;
    return k;
  };
  const r1 = v => Math.round(v * 10) / 10;
  const sparkPath = (recent, w, h) => {
    const rows = Array.isArray(recent) ? recent : [];
    if (rows.length < 2) return { d: '', fails: [] };
    const step = w / (rows.length - 1);
    const max = Math.max(0, ...rows.filter(r => r && r.ok && Number.isFinite(num(r.ms))).map(r => Number(r.ms)));
    const pts = [], fails = [];
    rows.forEach((r, i) => {
      const x = r1(i * step);
      if (r && r.ok && Number.isFinite(num(r.ms))) pts.push(x + ',' + r1(max ? h - Number(r.ms) / max * (h - 2) : h));
      else fails.push({ x, y: r1(h / 2) });
    });
    return { d: pts.length >= 2 ? 'M' + pts.join(' L') : '', fails };
  };
  const ageText = (t, now = Date.now()) => {
    if (!Number.isFinite(num(t))) return '';
    const s = Math.max(0, Math.floor((now - Number(t)) / 1000));
    if (s < 60) return s + ' 秒前';
    if (s < 3600) return Math.floor(s / 60) + ' 分前';
    return Math.floor(s / 3600) + ' 小時前';
  };
  const nextCheck = (m, now = Date.now()) => {
    if (!m || m.enabled === false || levelOf(m) === 'paused' || !m.last || !Number.isFinite(num(m.last.t))) return null;
    const sec = Number(m.intervalSec) > 0 ? Number(m.intervalSec) : 60;
    return Math.max(0, Math.min(1, (now - Number(m.last.t)) / (sec * 1000)));
  };
  const liveLog = (monitors, n = LOG_LIMIT) => {
    const out = [];
    for (const m of Array.isArray(monitors) ? monitors : [])
      for (const r of Array.isArray(m && m.recent) ? m.recent : [])
        if (r && Number.isFinite(num(r.t))) out.push({ t: Number(r.t), name: m.name || '', system: m.system || '', ok: !!r.ok, ms: r.ms, err: r.err });
    return out.sort((a, b) => b.t - a.t).slice(0, n);
  };
  const changedIds = (prev, monitors) => {
    const next = new Map(), changed = new Set(), first = !prev || prev.size === 0;
    for (const m of Array.isArray(monitors) ? monitors : []) {
      const id = m && (m.id || m.name); if (!id) continue;
      const t = m.last && Number.isFinite(num(m.last.t)) ? Number(m.last.t) : null;
      next.set(id, t);
      if (!first && t !== null && prev.get(id) !== t) changed.add(id);
    }
    return { next, changed };
  };
  // 監控資料的時間＝所有 API 最新一次檢查的時間（不是網頁收到資料的時間）
  const dataTime = monitors => (Array.isArray(monitors) ? monitors : []).reduce((t, m) => { const v = Number(m && m.last && m.last.t); return Number.isFinite(v) && v > t ? v : t; }, 0);
  const liveState = (lastDataAt, now, lost) => lost ? 'lost' : !lastDataAt ? 'wait' : now - lastDataAt > STALE_MS ? 'stale' : 'live';

  const logic = { STALE_MS, LOG_LIMIT, dataTime, kpis, sparkPath, ageText, nextCheck, liveLog, changedIds, liveState, quotaLevel, resetText, EVENT_LIMIT, apiDetail, connectionLost, LOW_QUOTA, shouldEnter, quotaCards, groupBySystem, agentSummary, overall, recentEvents };
  if (typeof module !== 'undefined' && module.exports) module.exports = logic;
  if (typeof window !== 'undefined') window.WallLogic = logic;
  if (typeof document === 'undefined') return;

  // ---------------- 畫面（只在瀏覽器執行） ----------------
  const C = window.UsageCommon || {};
  const esc = C.esc || (s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const LV = { red: '異常', yellow: '注意', green: '正常', unknown: '等待檢查', paused: '已暫停' };
  const ST = { working: '工作中', thinking: '思考中', waiting: '等你回應', idle: '休息' };
  const STATUS = { empty: '等待資料', ok: '全部正常', alert: '需要注意' };
  const KEY = 'wall-mode';
  const LIVE_TXT = { stale: '資料過期', lost: '連線中斷', wait: '等待資料' };
  const LIVE_LBL = { live: 'LIVE', stale: '停止', lost: '離線', wait: '待機' };
  let root = null, on = false, clockTimer = 0, eventTimer = 0, wakeLock = null, lockToken = 0, events = [], eventsNote = '';
  // 即時動態的狀態：最後收到資料的時間、每支 API 上次的 last.t、要閃的列、上次的總數、紀錄最新時間
  let lastDataAt = 0, prevSeen = new Map(), flashIds = new Set(), prevK = null, lastLogT = 0;

  const store = v => { try { localStorage.setItem(KEY, v); } catch { /* 無痕模式 */ } };
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  // 資料以事件內容為準；開啟時先讀目前已有的全域值
  let lastUsage = [], lastMons = [], lastAgents = [], lastConns = {};
  const seed = () => {
    lastUsage = window.__usageData || [];
    lastMons = (window.__monitorsData && window.__monitorsData.list) || [];
    lastAgents = (window.__agentsData && window.__agentsData.agents) || [];
  };
  const lost = () => connectionLost(lastConns);
  const monitors = () => (C.settleLevels ? C.settleLevels(lastMons) : lastMons);
  const usage = () => lastUsage;
  const agents = () => lastAgents;

  function build() {
    root = document.createElement('section');
    root.id = 'wall';
    root.setAttribute('aria-label', '監控牆');
    root.innerHTML = '<header class="w-head"><h1>AI監控中心</h1>' +
      '<span id="wallLive" class="w-live" role="status"><i class="dot"></i><b class="lbl">LIVE</b><small class="age"></small></span>' +
      '<b id="wallStatus"></b><time id="wallClock"></time>' +
      '<span class="w-btns"><button id="wallFs" type="button">全螢幕</button><button id="wallLeave" type="button">離開</button></span></header>' +
      '<div class="w-kpis" id="wallKpis"></div>' +
      '<div class="w-main"><section class="w-apis"><h2>系統狀態矩陣</h2><div id="wallApis"></div></section>' +
      '<aside class="w-side"><section class="w-logbox"><h2>即時檢查紀錄</h2><div id="wallLog"></div></section>' +
      '<section class="w-events"><h2>最近事件</h2><div id="wallEvents"></div></section></aside></div>' +
      '<div class="w-foot"><section class="w-quotabox"><h2>訂閱額度</h2><div class="w-quota" id="wallQuota"></div></section>' +
      '<section class="w-agents"><h2>AI 員工</h2><div id="wallAgents"></div></section></div>';
    root.querySelector('#wallFs').onclick = () => toggleFullscreen();
    root.querySelector('#wallLeave').onclick = () => leave();
    // 閃一次的動畫跑完就拿掉 class，下次資料進來才能再閃
    root.addEventListener('animationend', e => { if (e.target && e.target.classList) e.target.classList.remove('flash', 'blip', 'bump', 'new'); });
    document.body.appendChild(root);
  }
  const $ = id => root.querySelector('#' + id);

  // 側邊區塊：整體狀態、額度、總數列、AI 員工。不動矩陣與紀錄，才不會打斷正在播的閃爍與滑入
  function renderSide() {
    if (!on || !root) return;
    const u = usage(), m = monitors(), o = overall(u, m);
    const down = lost();
    root.classList.toggle('alert', o.level === 'alert' || down);
    root.classList.toggle('lost', down);
    const st = $('wallStatus');
    st.textContent = (o.level === 'alert' ? '● ' : o.level === 'ok' ? '● ' : '○ ') + STATUS[o.level] + (o.level === 'alert' ? '（' + [o.reds ? o.reds + ' 支異常' : '', o.low ? o.low + ' 個額度偏低' : ''].filter(Boolean).join('、') + '）' : '');
    if (down) { st.textContent = '● 連線中斷：以下是最後一次的資料'; st.dataset.level = 'alert'; } else st.dataset.level = o.level;
    const now = Date.now();
    $('wallQuota').innerHTML = quotaCards(u).map(c => {
      const body = c.windows.length ? c.windows.map(w => {
        const cls = 'lv-' + quotaLevel(w.left), rt = resetText(w.resetAt, now);
        return '<div class="w-win ' + cls + '"><span class="t" title="' + esc(w.title) + '">' + esc(w.title) + '</span><b>' + Math.round(w.left) + '%</b>' +
          '<i class="bar"><u style="width:' + Math.round(w.left) + '%"></u></i><small>' + esc(rt) + '</small></div>';
      }).join('') : '<div class="w-win lv-na"><b>資料不可用</b></div>';
      return '<div class="w-q lv-' + quotaLevel(c.left) + '"><h3>' + esc(c.name) + '</h3>' + body + '</div>';
    }).join('') || '<p class="w-empty">等待額度資料</p>';
    // 總數列：數字變了的格子亮一下
    const k = kpis(m, agents());
    const cells = [['total', 'API', k.total], ['green', '正常', k.green], ['yellow', '注意', k.yellow], ['red', '異常', k.red], ['waiting', '等待／暫停', k.waiting],
      ['avg', '平均回應', k.avgMs === null ? '—' : k.avgMs + ' ms'], ['ai', 'AI 員工', k.busy + (k.asking ? '／等你 ' + k.asking : '')]];
    $('wallKpis').innerHTML = cells.map(([key, label, v]) =>
      '<div class="w-kpi k-' + key + (key === 'red' && k.red ? ' hot' : '') + (key === 'yellow' && k.yellow ? ' warm' : '') + (prevK && prevK[key] !== v ? ' bump' : '') + '"><small>' + esc(label) + '</small><b>' + esc(v) + '</b></div>').join('');
    prevK = Object.fromEntries(cells.map(([key, , v]) => [key, v]));
    const list = agents().filter(a => a && a.state && a.state !== 'idle');
    const sum = agentSummary(agents());
    $('wallAgents').innerHTML = '<p class="w-sum">' + sum.busy + ' 位工作中' + (sum.waiting ? '，<b>' + sum.waiting + ' 位等你回應</b>' : '') + '</p>' +
      (list.map(a => '<div class="w-ag ' + esc(a.state) + '"><b>' + esc(a.name || a.project || a.source || 'AI') + '</b><span>' + esc(ST[a.state] || a.state) + '</span></div>').join('') || '<p class="w-empty">目前沒有工作中的 AI 員工</p>');
    tickLive();
  }

  // 監控資料進來時：側邊區塊＋系統狀態矩陣＋即時紀錄
  function render() {
    if (!on || !root) return;
    renderSide();
    const m = monitors(), now = Date.now();
    // 系統狀態矩陣：燈號、迷你折線、最後回應、倒數圈＋距上次檢查
    $('wallApis').innerHTML = groupBySystem(m).map(g => {
      const bad = g.list.filter(x => ['red', 'yellow'].includes(levelOf(x))).length;
      return '<article class="w-sys ' + esc(g.worst) + '"><h3>' + esc(g.name) + '<em>' + (bad ? bad + ' / ' + g.list.length + ' 需注意' : g.list.length + ' 支' + esc(LV[g.worst] || '')) + '</em></h3>' +
        g.list.map(x => {
          const lv = levelOf(x), d = apiDetail(x), id = x.id || x.name || '', sp = sparkPath(x.recent, 96, 22), f = nextCheck(x, now);
          const lt = x.last && Number.isFinite(Number(x.last.t)) ? Number(x.last.t) : '';
          const ms = x.last ? (x.last.ok && Number.isFinite(Number(x.last.ms)) ? Math.round(x.last.ms) + ' ms' : '失敗') : '—';
          // 全部失敗時 d 是空的，但仍要畫出紅點（最該被看到的異常）
          const spark = sp.d || sp.fails.length ? '<svg class="spark" viewBox="0 0 96 22" preserveAspectRatio="none" aria-hidden="true">' + (sp.d ? '<path d="' + esc(sp.d) + '"/>' : '') +
            sp.fails.map(p => '<circle cx="' + p.x + '" cy="' + p.y + '" r="2.2"/>').join('') + '</svg>' : '<span class="spark none">—</span>';
          const ring = f === null ? '<span class="ring none"></span>' : '<svg class="ring" viewBox="0 0 20 20" aria-hidden="true"><circle class="trk" cx="10" cy="10" r="8"/>' +
            '<circle class="prog" cx="10" cy="10" r="8" pathLength="100" stroke-dasharray="100" stroke-dashoffset="' + Math.round(100 - f * 100) + '" data-iv="' + esc(x.intervalSec || 60) + '"/></svg>';
          return '<div class="w-api ' + esc(lv) + (flashIds.has(id) ? ' flash' : '') + '" data-id="' + esc(id) + '" title="P95 ' + esc(d.p95) + '・可用率 ' + esc(d.uptime) + '">' +
            '<i class="lamp ' + esc(lv) + '" role="img" aria-label="' + esc(LV[lv] || '') + '" title="' + esc(LV[lv] || '') + '"></i><span class="n">' + esc(x.name || '') + '</span>' + spark +
            '<small class="ms">' + esc(ms) + '</small>' + ring + '<small class="age" data-t="' + esc(lt) + '">' + esc(lt ? ageText(lt, now) : '') + '</small></div>';
        }).join('') + '</article>'; }).join('') || '<p class="w-empty">等待 API 監控資料</p>';
    flashIds = new Set();
    // 即時檢查紀錄：所有 API 的最近檢查合併，新進來的列從上方滑入
    const log = liveLog(m), hms = t => new Date(t).toLocaleTimeString('zh-TW', { hour12: false });
    $('wallLog').innerHTML = log.map(r => '<div class="w-log ' + (r.ok ? 'ok' : 'bad') + (lastLogT && r.t > lastLogT ? ' new' : '') + '"><time>' + esc(hms(r.t)) + '</time>' +
      '<b>' + esc(r.name) + '</b><span>' + esc(r.ok ? '成功' : (r.err || '失敗')) + '</span><small>' + esc(r.ok && Number.isFinite(Number(r.ms)) ? Math.round(r.ms) + ' ms' : '') + '</small></div>').join('') ||
      '<p class="w-empty">等待檢查紀錄</p>';
    if (log.length) lastLogT = Math.max(lastLogT, log[0].t);
    tickLive();
  }

  function renderEvents() {
    if (!on || !root) return;
    const hm = t => { const d = new Date(t); return d.toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' }) + ' ' + d.toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }); };
    const ev = recentEvents(events, EVENT_LIMIT);
    $('wallEvents').innerHTML = ev.length
      ? ev.map(e => '<div class="w-ev ' + esc(e.level) + '"><time>' + esc(hm(e.t)) + '</time><b>' + esc(e.title) + '</b></div>').join('')
      : '<p class="w-empty">' + esc(eventsNote || '最近沒有事件') + '</p>';
  }

  async function loadEvents() {
    if (new URLSearchParams(location.search).has('demo') || location.protocol === 'file:') { events = []; eventsNote = '示範模式沒有事件資料'; return renderEvents(); }
    try {
      const r = await fetch('/api/insights?days=1', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      events = Array.isArray(j.events) ? j.events : []; eventsNote = '';
    } catch { events = []; eventsNote = '沒有事件資料（桌面版未連線）'; }
    renderEvents();
  }

  // 每秒只改文字與倒數圈，不重建 HTML（重建會打斷動畫）
  function tickLive() {
    if (!on || !root) return;
    const now = Date.now();
    const c = $('wallClock'); if (c) c.textContent = new Date(now).toLocaleTimeString('zh-TW', { hour12: false });
    const st = liveState(lastDataAt, now, lost());
    root.dataset.live = st;
    const lv = $('wallLive');
    if (lv) {
      lv.querySelector('.lbl').textContent = LIVE_LBL[st];
      lv.querySelector('.age').textContent = st === 'live' ? '資料 ' + ageText(lastDataAt, now) : LIVE_TXT[st];
    }
    for (const row of root.querySelectorAll('.w-api[data-id]')) {
      const age = row.querySelector('.age'), t = Number(age && age.dataset.t);
      if (!age || !t) continue;
      age.textContent = ageText(t, now);
      const p = row.querySelector('circle.prog');
      if (p) {
        const iv = Number(p.dataset.iv) > 0 ? Number(p.dataset.iv) : 60;
        p.setAttribute('stroke-dashoffset', String(Math.round(100 - Math.max(0, Math.min(1, (now - t) / (iv * 1000))) * 100)));
      }
    }
  }

  async function getLock() {
    if (!on || document.hidden || !navigator.wakeLock || wakeLock) return;
    const token = ++lockToken;   // 離開或重複呼叫時代號會變，晚到的鎖要立刻放掉
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!on || token !== lockToken || wakeLock) { try { lock.release(); } catch { /* 略過 */ } return; }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch { /* 不支援或被拒絕：略過 */ }
  }
  function dropLock() { lockToken++; try { if (wakeLock) wakeLock.release(); } catch { /* 略過 */ } wakeLock = null; }

  const onData = e => {
    const d = e && e.detail;
    if (e.type === 'usage-data') lastUsage = Array.isArray(d) ? d : [];
    else if (e.type === 'monitors-data') lastMons = (d && Array.isArray(d.list)) ? d.list : [];
    else if (e.type === 'agents-data') lastAgents = (d && Array.isArray(d.agents)) ? d.agents : [];
    else if (e.type === 'connection-state') lastConns = d || {};
    if (e.type === 'monitors-data') {
      lastDataAt = dataTime(lastMons);
      const r = changedIds(prevSeen, lastMons);
      prevSeen = r.next; flashIds = r.changed;
      const lv = root && $('wallLive');
      if (lv && !lost()) { lv.classList.remove('blip'); void lv.offsetWidth; lv.classList.add('blip'); }
    }
    if (e.type === 'monitors-data') render();
    else renderSide();
  };
  const onFs = () => { const b = root && $('wallFs'); if (b) b.textContent = document.fullscreenElement ? '退出全螢幕' : '全螢幕'; };
  const onVis = () => { if (!document.hidden) getLock(); };

  function enter() {
    if (on) return;
    on = true;
    if (!root) build();
    seed();
    prevSeen = changedIds(new Map(), lastMons).next; flashIds = new Set(); prevK = null; lastLogT = 0;
    lastDataAt = dataTime(lastMons);
    root.hidden = false;
    document.body.dataset.wall = '1';
    store('1');
    for (const ev of ['usage-data', 'monitors-data', 'agents-data', 'connection-state']) window.addEventListener(ev, onData);
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('visibilitychange', onVis);
    let tick = 0;   // 每秒更新時間類文字；每 30 秒重畫一次，讓額度的重置倒數前進
    clockTimer = setInterval(() => { tickLive(); if (++tick % 30 === 0) renderSide(); }, 1000);
    eventTimer = setInterval(loadEvents, 60000);
    onFs(); render(); renderEvents(); loadEvents(); getLock();
    const b = document.getElementById('btnWall'); if (b) b.setAttribute('aria-pressed', 'true');
  }

  function leave() {
    if (!on) return;
    on = false;
    for (const ev of ['usage-data', 'monitors-data', 'agents-data', 'connection-state']) window.removeEventListener(ev, onData);
    document.removeEventListener('fullscreenchange', onFs);
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(clockTimer); clearInterval(eventTimer); clockTimer = eventTimer = 0;
    prevSeen = new Map(); flashIds = new Set(); prevK = null; lastLogT = 0; lastDataAt = 0;
    dropLock();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    if (root) root.hidden = true;
    delete document.body.dataset.wall;
    store('0');
    const b = document.getElementById('btnWall'); if (b) b.setAttribute('aria-pressed', 'false');
  }

  const toggle = () => (on ? leave() : enter());
  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
      const el = document.documentElement;
      if (el.requestFullscreen) return el.requestFullscreen().catch(() => {});
    } catch { /* 不支援：略過 */ }
  }

  window.__wall = { enter, leave, toggle, toggleFullscreen, isOn: () => on };

  const btn = document.getElementById('btnWall');
  if (btn) btn.addEventListener('click', toggle);
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (document.body.classList.contains('playing-room')) return;   // 玩小遊戲時 W／F 是遊戲按鍵
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|CANVAS)$/.test(t.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'w') toggle();
    else if (k === 'f' && on) toggleFullscreen();
  });
  if (shouldEnter(location.search, stored())) enter();
})();
