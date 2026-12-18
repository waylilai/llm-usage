(() => {
  const U = window.usageAPI, C = window.UsageCommon, W = window.Workspaces;
  if (!U || !document.getElementById('dockBar')) return;
  const $ = id => document.getElementById(id);
  let state = {}, usage = [], monitors = [], profile = null, lastAction = 0;
  const NARROW = 160;                                   // 視窗比這窄就是收合狀態
  // 視窗改大小的那一刻，Chromium 會補送一組 mouseenter／mouseleave，
  // 照單全收會變成「展開→馬上又收合」來回跳，所以剛動作完的短時間內不理會滑鼠事件。
  const settling = () => Date.now() - lastAction < 320;
  const call = action => { lastAction = Date.now(); return U.dock(action).then(update).catch(e => { $('status').textContent = e.message; }); };
  // 版面一律跟著「實際視窗寬度」走。主程序是先改視窗大小、才送狀態過來，
  // 中間那一幀如果還照舊狀態畫，就會出現 360 寬的卡片擠在 48 寬的視窗裡（跑版）。
  function applyLayout() {
    const narrow = innerWidth <= NARROW;
    document.body.classList.toggle('dock-collapsed', narrow);
    $('dockBar').hidden = !narrow;
    $('dockAlert').hidden = !state.alertTitle || narrow;
  }
  window.addEventListener('resize', applyLayout);
  const T = (ev, extra) => { try { const c = document.querySelector('.card'), r = c && c.getBoundingClientRect();
    U.dockTrace && U.dockTrace({ ev, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, collapsedClass: document.body.classList.contains('dock-collapsed'),
      card: r ? [Math.round(r.width), Math.round(r.height)] : null, dockBarHidden: $('dockBar').hidden, ...extra }); } catch {} };
  window.addEventListener('resize', () => T('resize'));
  const top = e => e.target === document.body || e.target === document.documentElement || e.target === $('dockBar');
  document.addEventListener('mouseenter', e => { if (top(e)) T('mouseenter', { on: e.target.id || e.target.tagName, settling: settling() }); }, true);
  document.addEventListener('mouseleave', e => { if (top(e)) T('mouseleave', { on: e.target.id || e.target.tagName, settling: settling() }); }, true);
  function update(next) {
    if (!next) return; state = next;
    applyLayout();
    T('state', { collapsed: next.collapsed, edge: next.edge });
    document.body.classList.toggle('dock-edge', !!next.edge);
    $('btnCollapse').setAttribute('aria-label', next.edge ? '保持展開' : '收合到桌邊');
    $('btnCollapse').title = next.edge ? '保持展開，關閉滑鼠離開後自動收合' : '收合到桌邊；滑鼠靠近暫時展開';
    $('dockAlert').textContent = next.alertTitle ? '需要留意：' + next.alertTitle : '';
    $('btnPin').classList.toggle('on', next.top !== false);
    render();
  }
  function render() {
    const relevant = monitors.filter(m => (!profile?.system || String(m.system).toLowerCase() === profile.system.toLowerCase()) && (profile?.filter !== 'favorite' || m.favorite));
    const selected = usage.filter(p => profile?.filter !== 'favorite' || p.favorite);
    const active = relevant.filter(m => m.enabled !== false && (m.current || m.level) !== 'paused');
    const current = selected.filter(p => p.ok && (!p.lastSuccess || Date.now() - p.lastSuccess <= C.staleLimit(p)));
    const b = C.bottleneck(current), red = active.some(m => (m.current || m.level) === 'red') || !!(b && b.left <= C.cfg.dangerAt);
    const warn = active.some(m => ['yellow', 'unknown'].includes(m.current || m.level) || m.stale) || selected.length > current.length || !!(b && b.left <= C.cfg.warnAt);
    $('dockPct').textContent = b ? Math.round(b.left) + '%' : '—';
    $('dockHealth').textContent = red ? '異常' : warn ? '注意' : !current.length && !active.length ? (relevant.length ? '暫停' : '等待') : '正常';
    $('dockScene').textContent = profile?.name || '手動';
    $('dockBar').dataset.level = red ? 'danger' : warn ? 'warn' : 'ok';
    $('dockOpen').setAttribute('aria-label', `展開小工具；${$('dockHealth').textContent}，最低額度 ${$('dockPct').textContent}`);
  }
  let settleLeaveTimer = 0;
  const formFocused = () => !!document.querySelector('dialog[open]') || ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
  const tryLeave = () => { if (state.edge && !formFocused() && !document.body.matches(':hover')) call('leave'); };
  $('btnCollapse').onclick = () => call(state.edge ? 'expand' : 'dock');
  $('dockBar').onmouseenter = () => { clearTimeout(settleLeaveTimer); if (!settling()) call('peek'); };
  $('dockOpen').onclick = () => { clearTimeout(settleLeaveTimer); call('expand'); };
  $('dockOpen').onfocus = e => { if (e.target.matches(':focus-visible') && state.collapsed) call('peek'); };
  document.body.addEventListener('mouseenter', () => { clearTimeout(settleLeaveTimer); if (state.edge && !settling()) call('peek'); });
  document.body.addEventListener('mouseleave', () => {
    clearTimeout(settleLeaveTimer);
    if (settling()) { settleLeaveTimer = setTimeout(tryLeave, 340); return; }
    if (!formFocused()) call('leave');
  });
  window.addEventListener('blur', () => { if (state.edge && !settling() && !formFocused()) call('leave'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.edge) call('dock'); });
  applyLayout();
  U.onDock(update); U.dockState().then(update).catch(() => {});
  U.onUpdate(data => { usage = data; render(); }); U.onMonitors(data => { monitors = data; render(); });
  window.addEventListener('settings-data', e => { profile = W.resolve(e.detail.workspaces); render(); });
  if(window.__widgetSettings) profile = W.resolve(window.__widgetSettings.workspaces);
  setInterval(() => { if (!document.hidden) render(); }, 15000);
})();
