// Window geometry and docking lifecycle, independent of Electron for deterministic tests.
module.exports = function createDock({ window: win, screen, bounds, collapsed = false, persist = () => {}, publish = () => {}, repaint = () => {},
  // Windows 的透明視窗在執行期切換 resizable 會改視窗樣式（WS_THICKFRAME），
  // Electron 官方文件明講透明視窗不該是可調整大小的，實務上會留下殘影／破圖。
  // 收合時光靠最小＝最大尺寸就已經鎖死大小，所以 Windows 上不再動這個屬性。
  styleResizable = process.platform !== 'win32', trace = () => {},
  timers = { setTimeout, clearTimeout } }) {
  let expanded = { ...bounds }, manualEdge = !!collapsed, edge = !!collapsed, small = false, side = 'right';
  let hideTimer, alertTimer, alertUntil = 0, alertTitle = '', hovering = false, applying = false, applyingUntil = 0, disposed = false;
  const areaFor = b => screen.getDisplayMatching(b).workArea;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  function fit(b) {
    const a = areaFor(b), width = Math.min(360, a.width), height = Math.min(Math.max(420, b.height), a.height);
    return { x: clamp(b.x, a.x, a.x + a.width - width), y: clamp(b.y, a.y, a.y + a.height - height), width, height };
  }
  function state() { return { collapsed: small, edge, side, alertTitle, alertUntil, top: win.isAlwaysOnTop() }; }
  function save() { persist({ ...expanded, top: win.isAlwaysOnTop(), collapsed: manualEdge }); }
  function apply(collapse) {
    if (disposed || win.isDestroyed()) return;
    expanded = fit(expanded);
    const a = areaFor(expanded), width = Math.min(48, a.width), height = Math.min(176, a.height);
    side = expanded.x + expanded.width / 2 < a.x + a.width / 2 ? 'left' : 'right';
    if (edge) expanded.x = side === 'left' ? a.x : a.x + a.width - expanded.width;
    small = !!collapse; applying = true;
    const before = win.getBounds();
    try {
      win.setMaximumSize(Math.max(10000, a.width), Math.max(10000, a.height));
      win.setMinimumSize(small ? width : expanded.width, small ? height : Math.min(420, a.height));
      win.setMaximumSize(small ? width : expanded.width, small ? height : Math.max(10000, a.height));
      if (styleResizable) win.setResizable(!small);
      win.setBounds(small ? { x: side === 'left' ? a.x : a.x + a.width - width, y: clamp(expanded.y, a.y, a.y + a.height - height), width, height } : expanded);
    } finally { applying = false; applyingUntil = Date.now() + 400; }
    const after = win.getBounds(), want = small ? 'collapsed' : 'expanded';
    trace('apply', { want, before, after, expanded, area: a, scale: screen.getDisplayMatching(after).scaleFactor });
    publish(state());
    repaint();        // 改完大小強制整頁重畫，清掉透明視窗上的殘影
  }
  function cancelHide() { timers.clearTimeout(hideTimer); hideTimer = null; }
  function leave() {
    hovering = false; cancelHide();
    if (edge && !small) hideTimer = timers.setTimeout(() => { if (!hovering && Date.now() >= alertUntil) apply(true); }, 700);
  }
  function action(name) {
    trace('action', { name, small, edge, hovering });
    if (disposed) return state();
    cancelHide();
    if (name === 'dock') { edge = manualEdge = true; apply(true); save(); }
    else if (name === 'expand') { edge = manualEdge = false; apply(false); save(); }
    else if (name === 'peek') { hovering = true; if (small) apply(false); }
    else if (name === 'leave') leave();
    else throw new Error('不支援的小工具操作');
    return state();
  }
  function setProfile(profile) {
    edge = profile ? profile.widget === 'edge' : manualEdge;
    trace('profile', { name: profile && profile.name, widget: profile && profile.widget, edge });
    cancelHide(); apply(edge && !hovering && Date.now() >= alertUntil);
  }
  function onBounds() {
    // Windows 的 moved／resized 是非同步送來的，等它到的時候 applying 已經歸 false，
    // 自己改的尺寸會被當成使用者拖曳而存成新的展開尺寸，所以多一道時間窗。
    if (!disposed && !win.isDestroyed()) trace('bounds-event', { b: win.getBounds(), applying, ignored: applying || Date.now() < applyingUntil, small });
    if (disposed || applying || Date.now() < applyingUntil || win.isDestroyed()) return;
    const b = win.getBounds();
    if (small) { const a = areaFor(b); expanded = fit({ ...expanded, x: b.x + b.width / 2 < a.x + a.width / 2 ? a.x : a.x + a.width - expanded.width, y: b.y }); }
    else expanded = fit(b);
    save();
  }
  function reveal(title) {
    if (!edge || !win.isVisible() || disposed) return;
    alertTitle = String(title).slice(0, 100); alertUntil = Date.now() + 12000;
    cancelHide(); timers.clearTimeout(alertTimer); apply(false);
    alertTimer = timers.setTimeout(() => { alertUntil = 0; alertTitle = ''; if (edge && !hovering) apply(true); else publish(state()); }, 12000);
  }
  function dispose() { disposed = true; cancelHide(); timers.clearTimeout(alertTimer); }
  win.on('moved', onBounds); win.on('resized', onBounds); win.on('close', save); win.on('closed', dispose);
  apply(edge);
  return { state, action, setProfile, reveal, save, dispose, displayChanged: () => { apply(small); save(); } };
};
