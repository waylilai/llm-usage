// 全站摘要常駐在一般頁。?board=1 只改這個分頁，不更動工作情境、通知與搜尋。
(() => {
  const C = window.UsageCommon, M = window.WatchModel;
  const $ = id => document.getElementById(id);
  const esc = C.esc, icon = window.stationIcon;
  const active = () => document.body.classList.contains('wall-mode');
  const demo = C.getMode() === 'demo';
  const time = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const hm = t => time.format(t).slice(0, 5);
  const input = {
    demo, usage: window.__usageData, monitors: window.__monitorsData?.list,
    agents: window.__agentsData?.agents, sources: C.connections, predictions: window.__quotaPredictions
  };
  let data, onlyIssues = false, nextCycle = 0;
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const fragments = new WeakMap();
  // 同一份快照不重建節點，保留鍵盤焦點、已選的答案與捲動位置。
  function paint(el, html) {
    if (fragments.get(el) === html) return;
    const focus = el.contains(document.activeElement) ? document.activeElement : null;
    const offset = el.scrollTop;
    el.innerHTML = html;
    fragments.set(el, html);
    if (focus) {
      const replacement = [...el.querySelectorAll('button')].find(b =>
        b.dataset.kind === focus.dataset.kind && b.dataset.id === focus.dataset.id && b.dataset.check === focus.dataset.check
        && b.dataset.openAgent === focus.dataset.openAgent && b.dataset.openTarget === focus.dataset.openTarget);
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
    const metric = (key, label, value, detail, level, shape) =>
      `<button type="button" data-kind="${key}" data-level="${level}" title="${esc(label + ' · ' + detail + '，點選看明細')}">
        <span class="metric-icon">${shape}</span>
        <span class="metric-info"><span>${label}</span><span class="metric-line"><b>${value}</b><small>${esc(detail)}</small></span></span>
      </button>`;
    const notes = [c.unknown && '待確認 ' + c.unknown, c.yellow && '注意 ' + c.yellow, c.recovering && '恢復中 ' + c.recovering].filter(Boolean);
    const missing = data.accounts.filter(a => a.left == null).length;
    const apiDown = unavailable('monitors');
    paint($('watchStats'),
      metric('systems', '正常 API', apiDown || !total ? '—' : `${c.green}<em> / ${total}</em>`,
        apiDown ? '等待同步' : c.paused ? c.paused + ' 已暫停' : total ? data.systems.length + ' 個系統' : '尚無監控',
        apiDown || !total ? 'unknown' : 'green', dial) +
      metric('issues', '異常 API', apiDown || !total ? '—' : c.red,
        apiDown ? '狀態未知' : notes.join(' · ') || (total ? '無其他警示' : '尚無檢查'),
        apiDown || !total ? 'unknown' : c.red ? 'red' : notes.length ? 'yellow' : 'green', icon('alert')) +
      metric('accounts', '最低剩餘額度', esc(pct(minimum?.left)),
        minimum ? minimum.p.name + (missing ? ` · ${missing} 待確認` : '') : missing ? `${missing} 個待確認` : '尚無資料',
        minimum?.level || 'unknown', icon('energy')) +
      metric('agents', 'AI 待回應', unavailable('agents') ? '—' : waiting.length,
        unavailable('agents') ? '等待同步' : `工作中 ${busy}`, unavailable('agents') ? 'unknown' : waiting.length ? 'waiting' : 'green', icon('messages')));
  }

  function systemRow(g) {
    const failures = g.recent.filter(r => !r.ok).length;
    const peak = Math.max(1, ...g.recent.map(r => r.ok ? Number(r.ms) || 0 : 0));
    const bars = g.recent.map(r => {
      const h = r.ok ? 20 + Math.round(75 * (Number(r.ms) || 0) / peak) : 100;
      return `<i class="${r.ok ? 'ok' : 'fail'}" style="height:${h}%" title="${esc((r.t ? time.format(r.t) + ' · ' : '') + (r.ok ? ms(r.ms) : '失敗'))}"></i>`;
    }).join('');
    const label = g.issues.length ? g.issues.map(x => x.m.name).join('、') : g.rows.length + ' 支 API';
    return `<button class="system-grid" data-kind="system" data-id="${esc(g.name)}" title="${esc(g.name + ' · ' + label)}">
      <span class="watch-name"><b>${esc(g.name)}</b><small>${esc(label)}</small></span>
      ${state(g.level)}
      <span class="watch-bars" role="img" aria-label="最近 ${g.recent.length} 次檢查，失敗 ${failures} 次">
        ${'<i class="absent"></i>'.repeat(30 - g.recent.length)}${bars}
      </span>
      <span class="uptime">${g.uptime == null ? '—' : g.uptime + '%'}</span>
      <span class="p95">${ms(g.p95)}</span>
    </button>`;
  }

  function quotaRow(q) {
    const sub = q.reason || (q.risk ? `${q.risk.label} 預估 ${hm(q.risk.etaAt)} 用完` : resetLabel(q.win));
    return `<button data-kind="account" data-id="${esc(q.p.id)}" data-level="${q.level}" title="${esc(q.p.name + ' · ' + sub)}">
      <span class="watch-name"><b>${esc(q.p.name)}</b><small>${esc(q.win?.label || '暫無額度')}</small></span>
      <span class="watch-gauge"><i><i style="width:${q.left ?? 0}%"></i></i><small>${esc(sub)}</small></span>
      <strong>${esc(pct(q.left))}</strong>
    </button>`;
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

  function agentRow(a) {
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
  const sessions = panel('agentRows', agentRow, a => a.id);
  const panels = [systems, accounts, sessions];

  function show(p, rows, empty) {
    const panelEl = p.box.closest('.wall-panel');
    if (panelEl && panelEl.hidden) { p.pages = 1; p.index = 0; p.pager.hidden = true; return; }
    const alerts = new Set(rows.filter(x => x.state === 'waiting' || (x.level && M.isIssue(x.level)))
      .map(x => JSON.stringify([p.key(x), x.level || x.decision?.id, x.issues?.map(i => [i.m.id, i.level])])));
    if ([...alerts].some(k => !p.alerts.has(k))) p.index = 0;
    p.alerts = alerts;
    const height = parseFloat(getComputedStyle(p.box).getPropertyValue('--min-row'));
    const size = Math.max(1, height ? Math.floor(p.box.clientHeight / height) : rows.length);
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
    watch.style.setProperty('--wall-cols', String(Math.max(1, vis.length)));
    const statsEl = $('watchStats');
    if (statsEl) statsEl.hidden = active() && !wallLayout.showStats;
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
  $('wallLayout')?.addEventListener('click', openWallLayout);
  window.__wallLayout = {
    get: () => wallLayout,
    set: next => { saveWallLayout(next); return wallLayout; },
    open: openWallLayout,
    reset: () => { if (WL) saveWallLayout(WL.DEFAULTS); return wallLayout; }
  };

  function body() {
    const { offline, pending, best } = data;
    const emptyText = (key, fallback) => offline.includes(key) ? M.names[key] + ' 來源中斷，正在重試'
      : pending.includes(key) ? '正在連線…' : fallback;
    text($('systemCount'), `${data.systems.length} 個系統`);
    text($('sessionCount'), `${data.sessions.length} 個工作階段`);
    show(systems, onlyIssues ? data.systems.filter(g => g.issues.length) : data.systems,
      emptyText('monitors', onlyIssues && data.active ? '目前沒有異常或待確認的 API' : data.items.length ? '所有 API 都已暫停' : '尚未設定 API 監控'));
    show(accounts, data.accounts, emptyText('usage', '尚未加入訂閱帳號'));
    show(sessions, data.sessions, emptyText('agents', '目前沒有 AI 工作階段'));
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

  const details = window.createWatchDetail({ paint, state, agentName, agentState, agentActions, pct, ms, time, demo });
  function redraw() {
    data = M.snapshot(input);
    stats();
    if (active()) body();
    details.update(data);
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

  function tick() {
    if (document.hidden || !active()) return;
    text($('wallClock'), time.format(Date.now()));
    if (Date.now() < nextCycle) return;
    nextCycle = Date.now() + 15000;
    if (rotate && !$('watchDetail').open) {
      for (const p of panels) {
        if (p.pages > 1 && !p.box.parentElement.matches(':hover,:focus-within')) p.index = (p.index + 1) % p.pages;
      }
    }
    redraw();
  }
  document.addEventListener('visibilitychange', () => {
    syncWake();
    if (!document.hidden) { nextCycle = Date.now() + 15000; tick(); redraw(); }
  });
  setInterval(tick, 1000);
  setInterval(() => { if (!document.hidden && !active()) redraw(); }, 15000);
  fullscreenLabel();
  applyWallLayout();
  nextCycle = Date.now() + 15000;
  tick();
  redraw();
})();
