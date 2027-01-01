// =============================================================
//  常駐看板（?board=1）模組化版面、區塊顯隱、排序與遠距字體倍率（#34）
//  同時支援瀏覽器（window.WallLayout）與 Node 測試（module.exports）。
// =============================================================
(function (root) {
  const PANELS = ['systems', 'quotas', 'sessions'];
  const PANEL_LABELS = { systems: 'API 健康度', quotas: '訂閱額度', sessions: 'AI 工作階段' };
  const PRESETS = ['standard', 'columns', 'stack'];
  const SCALES = [1, 1.25, 1.5];
  const STORAGE_KEY = 'llm-wall-layout-v1';

  // 全域監控態勢佔標題列以下區域的寬、高百分比：[預設, 最小, 最大]
  const SPLIT = { w: [70, 35, 85], h: [70, 30, 85] };
  function clampSplit(axis, v) {
    const [def, min, max] = SPLIT[axis], n = typeof v === 'number' && Number.isFinite(v) ? v : def;
    return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
  }

  const DEFAULTS = Object.freeze({
    split: Object.freeze({ w: SPLIT.w[0], h: SPLIT.h[0] }),
    preset: 'standard',
    scale: 1,
    showStats: true,
    visible: Object.freeze({ systems: true, quotas: true, sessions: true }),
    order: Object.freeze(['systems', 'quotas', 'sessions'])
  });

  function snapScale(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 1;
    let best = SCALES[0], diff = Infinity;
    for (const s of SCALES) {
      const d = Math.abs(n - s);
      if (d < diff) { diff = d; best = s; }
    }
    return best;
  }

  function normalize(input) {
    const src = input && typeof input === 'object' ? input : {};
    const preset = PRESETS.includes(src.preset) ? src.preset : DEFAULTS.preset;
    const scale = snapScale(src.scale);
    const showStats = src.showStats !== false;
    const rawVis = src.visible && typeof src.visible === 'object' ? src.visible : {};
    const visible = {};
    for (const id of PANELS) visible[id] = rawVis[id] !== false;
    // 至少保留一個主要面板，避免看板完全空白
    if (!PANELS.some(id => visible[id])) visible.systems = true;

    const seen = new Set(), order = [];
    for (const id of Array.isArray(src.order) ? src.order : []) {
      if (PANELS.includes(id) && !seen.has(id)) { seen.add(id); order.push(id); }
    }
    for (const id of PANELS) if (!seen.has(id)) order.push(id);
    const split = { w: clampSplit('w', src.split?.w), h: clampSplit('h', src.split?.h) };
    return { preset, scale, showStats, visible, order, split };
  }

  function move(layout, panelId, dir) {
    const cur = normalize(layout);
    const idx = cur.order.indexOf(panelId);
    const nextIdx = idx + (dir < 0 ? -1 : 1);
    if (idx < 0 || nextIdx < 0 || nextIdx >= cur.order.length) return cur;
    const order = cur.order.slice();
    [order[idx], order[nextIdx]] = [order[nextIdx], order[idx]];
    return normalize({ ...cur, order });
  }

  function togglePanel(layout, panelId, on) {
    const cur = normalize(layout);
    if (!PANELS.includes(panelId)) return { layout: cur, blocked: false };
    const nextVis = { ...cur.visible, [panelId]: !!on };
    if (!PANELS.some(id => nextVis[id])) return { layout: cur, blocked: true };
    return { layout: normalize({ ...cur, visible: nextVis }), blocked: false };
  }

  function visibleOrder(layout) {
    const cur = normalize(layout);
    return cur.order.filter(id => cur.visible[id]);
  }

  function exportJSON(layout) {
    return JSON.stringify({ version: 1, ...normalize(layout) }, null, 2);
  }

  function importJSON(text) {
    try {
      const parsed = JSON.parse(String(text || ''));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: '設定檔必須是 JSON 物件' };
      }
      return { ok: true, layout: normalize(parsed) };
    } catch {
      return { ok: false, error: 'JSON 格式不正確，請檢查括號與引號' };
    }
  }

  const api = {
    PANELS, PANEL_LABELS, PRESETS, SCALES, STORAGE_KEY, SPLIT, clampSplit, DEFAULTS,
    normalize, move, togglePanel, visibleOrder, exportJSON, importJSON
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WallLayout = api;
})(typeof window !== 'undefined' ? window : null);
