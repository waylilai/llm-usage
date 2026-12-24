// =============================================================
//  3D 場景新聞看板：輪播 AI 與科技新聞標題（資料來自桌面版 /api/news）。點擊開啟原始連結。
//  上半部是純邏輯（Node 測試直接載入），下半部是畫面（只在瀏覽器執行）。
//  看板外型由各場景包的 billboard.build(P, B) 用場景零件畫；這裡只畫「螢幕」。
// =============================================================
(function () {
  const INTERVAL = 12000, FADE = 600, POLL = 360000, RETRY = 30000;   // 每 6 分鐘更新一次；失敗時 30 秒後重試

  const safeLink = link => (typeof link === 'string' && /^https?:\/\//i.test(link) ? link : '');
  const keyOf = it => (it && (it.link || it.title)) || '';

  // 輪播狀態：每 interval 毫秒換下一則，換則後 fade 毫秒內淡入。holding（滑鼠停在看板上）時不換則。
  function createRotator({ interval = INTERVAL, fade = FADE } = {}) {
    let list = [], idx = -1, startedAt = null, fadeAt = null, holdFrom = null, lastIndex = -2, lastAlpha = -1;
    return {
      set(items, now) {
        const next = Array.isArray(items) ? items.slice() : [];
        const curKey = idx >= 0 && list[idx] ? keyOf(list[idx]) : null;
        const found = curKey ? next.findIndex(x => keyOf(x) === curKey) : -1;
        list = next;
        if (found >= 0) { idx = found; return; }
        idx = list.length ? 0 : -1;
        startedAt = now; fadeAt = now; lastIndex = -2;
      },
      step(now, holding) {
        if (!list.length) { const changed = lastIndex !== -1; lastIndex = -1; return { index: -1, alpha: 1, changed }; }
        if (startedAt === null) { startedAt = now; fadeAt = now; }
        let alpha;
        if (holding) {
          if (holdFrom === null) holdFrom = now;
          alpha = 1;
        } else {
          if (holdFrom !== null) { startedAt += now - holdFrom; holdFrom = null; }
          while (now - startedAt >= interval) { idx = (idx + 1) % list.length; startedAt += interval; fadeAt = startedAt; }
          alpha = Math.max(0, Math.min(1, (now - fadeAt) / fade));
        }
        const changed = idx !== lastIndex || alpha !== lastAlpha;
        lastIndex = idx; lastAlpha = alpha;
        return { index: idx, alpha, changed };
      },
      current() { return idx >= 0 ? list[idx] || null : null; },
      progress(now) { return startedAt === null ? 0 : Math.max(0, Math.min(1, ((holdFrom ?? now) - startedAt) / interval)); }
    };
  }

  // 依寬度切行：英數字以單字為單位，中日韓文字逐字；超過行數時最後一行結尾加「…」
  function wrapLines(text, maxWidth, maxLines, measure) {
    const tokens = String(text || '').match(/[\x21-\x7e]+|\s+|[^\s\x21-\x7e]/gu) || [];
    const lines = []; let line = '';
    const push = () => { if (line.trim()) lines.push(line.trim()); line = ''; };
    for (const tk of tokens) {
      if (measure(line + tk) <= maxWidth) { line += tk; continue; }
      if (/^\s+$/.test(tk)) { push(); continue; }
      if (line.trim()) push();
      if (measure(tk) <= maxWidth) { line = tk; continue; }
      for (const ch of tk) { if (measure(line + ch) > maxWidth) push(); line += ch; }
    }
    push();
    if (lines.length <= maxLines) return lines;
    const out = lines.slice(0, maxLines);
    let last = out[maxLines - 1];
    while (last && measure(last + '…') > maxWidth) last = [...last].slice(0, -1).join('');
    out[maxLines - 1] = last + '…';
    return out;
  }

  const DEMO_ITEMS = [
    { title: '示範新聞：AI 代理開始協助團隊處理日常監控與排程', source: '示範', t: 0, link: '' },
    { title: '示範新聞：新一代 AI 晶片提升推論效能並降低耗電', source: '示範', t: 0, link: '' },
    { title: '示範新聞：開源模型社群釋出新的程式碼助理工具', source: '示範', t: 0, link: '' }
  ];

  const logic = { INTERVAL, FADE, POLL, RETRY, safeLink, createRotator, wrapLines, DEMO_ITEMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = logic;
  if (typeof window !== 'undefined') window.BillboardLogic = logic;
  if (typeof document === 'undefined') return;

  // ---------------- 新聞來源：全頁只有一個，所有場景的看板共用 ----------------
  const isDemo = () => new URLSearchParams(location.search).has('demo') || location.protocol === 'file:';
  const IslandNews = (() => {
    let items = [], started = false, note = '新聞載入中…', loadedAt = 0, timer = 0;
    const subs = new Set();
    async function load() {
      let ok = true;
      clearTimeout(timer);
      if (isDemo()) items = DEMO_ITEMS.slice();
      else {
        try {
          const r = await fetch('/api/news', { cache: 'no-store' });
          if (r.status === 404) throw new Error('請重新開啟桌面程式以啟用新聞');
          if (!r.ok) throw new Error('新聞暫時無法取得，稍後重試');
          const j = await r.json();
          const next = (Array.isArray(j.items) ? j.items : []).filter(x => x && typeof x.title === 'string' && x.title);
          if (!next.length) throw new Error('新聞來源沒有回應，稍後重試');
          items = next;
        } catch (e) {
          ok = false;
          note = /新聞/.test(e.message) ? e.message : '桌面程式未連線，稍後重試';
          if (Date.now() - loadedAt > 2 * 3600e3) items = [];   // 短暫失敗時保留上一批新聞
        }
      }
      if (ok) loadedAt = Date.now();
      timer = setTimeout(load, ok ? POLL : RETRY);
      for (const fn of subs) { try { fn(items); } catch (e) { console.warn('[看板] 更新失敗', e); } }
    }
    return {
      items: () => items,
      note: () => note,
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      start() { if (started) return; started = true; load(); }
    };
  })();
  window.IslandNews = IslandNews;

  const W = 1024, H = 512, PAD = 44;
  const timeText = t => {
    if (!t) return '';
    const d = new Date(t), p = n => String(n).padStart(2, '0');
    const today = new Date().toDateString() === d.toDateString();
    return (today ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ') + p(d.getHours()) + ':' + p(d.getMinutes());
  };

  // ---------------- 每座城市一塊看板 ----------------
  // 場景包欄位：billboard: { at(bounds, top) → {x,y,z,yaw}, screen: {w,h}, style: {bg,fg,accent,header,headerFg?}, build(P, B) → 螢幕中心 {x,y,z} }
  window.buildBillboard = function ({ T, group, pickables, kit, SCN, bounds, top }) {
    const BB = SCN && SCN.billboard;
    if (!BB || typeof BB.at !== 'function' || typeof BB.build !== 'function') return null;
    const at = BB.at(bounds, top), yaw = at.yaw || 0;
    const B = new T.Matrix4().compose(new T.Vector3(at.x, at.y, at.z), new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0)), new T.Vector3(1, 1, 1));
    const c = BB.build(kit.put, B) || { x: 0, y: 1, z: 0 };
    const sw = (BB.screen && BB.screen.w) || 4, sh = (BB.screen && BB.screen.h) || 2;
    const S = Object.assign({ bg: '#0b1220', fg: '#f1f5f9', accent: '#38bdf8', header: '即時熱門新聞', headerFg: '#0b1220', font: 'system-ui, "Microsoft JhengHei", sans-serif' }, BB.style || {});

    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 16;
    const mat = new T.MeshBasicMaterial({ map: tex, toneMapped: false });
    const mesh = new T.Mesh(new T.PlaneGeometry(sw, sh), mat);
    mesh.position.set(c.x, c.y, (c.z || 0) + 0.01).applyMatrix4(B);
    mesh.rotation.y = yaw;
    mesh.userData = { type: 'billboard', noInstance: true };
    group.add(mesh); pickables.push(mesh);

    const rot = createRotator({});
    let hover = false, newsChanged = true, lastDraw = -Infinity;
    const unsub = IslandNews.subscribe(items => { rot.set(items, performance.now()); newsChanged = true; });
    rot.set(IslandNews.items(), performance.now());
    IslandNews.start();

    function draw(now, alpha) {
      const it = rot.current(), link = safeLink(it && it.link);
      g.globalAlpha = 1;
      g.fillStyle = S.bg; g.fillRect(0, 0, W, H);
      g.fillStyle = S.accent; g.fillRect(0, 0, W, 96);
      g.fillStyle = S.headerFg; g.font = '700 54px ' + S.font; g.textBaseline = 'middle';
      g.fillText(S.header, PAD, 50);
      if (link && hover) { g.textAlign = 'right'; g.font = '600 36px ' + S.font; g.fillText('點擊開啟 ↗', W - PAD, 50); g.textAlign = 'left'; }
      if (!it) {
        g.fillStyle = S.fg; g.globalAlpha = 0.7; g.font = '600 48px ' + S.font; g.textAlign = 'center';
        g.fillText(IslandNews.note(), W / 2, H / 2 + 30); g.textAlign = 'left'; g.globalAlpha = 1;
      } else {
        g.globalAlpha = alpha;
        g.fillStyle = S.fg; g.font = '700 76px ' + S.font; g.textBaseline = 'top';
        const lines = wrapLines(it.title, W - PAD * 2, 3, t => g.measureText(t).width);
        lines.forEach((ln, i) => g.fillText(ln, PAD, 124 + i * 94));
        g.globalAlpha = alpha * 0.8; g.font = '500 44px ' + S.font;
        g.fillText([it.source, timeText(it.t)].filter(Boolean).join(' · '), PAD, 424);
        g.globalAlpha = 1;
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, H - 14, W, 14);
        g.fillStyle = S.accent; g.fillRect(0, H - 14, W * rot.progress(now), 14);
      }
      tex.needsUpdate = true;
      lastDraw = now;
    }

    // 看板在城市群組座標裡的範圍：螢幕四周加外框與頂部裝飾的餘裕，供總覽鏡頭框進畫面
    const half = new T.Vector3(sw / 2 + 0.8, sh / 2 + 1.2, 0.8).applyEuler(new T.Euler(0, yaw, 0));
    half.set(Math.abs(half.x), Math.abs(half.y), Math.abs(half.z));
    const box = new T.Box3().setFromCenterAndSize(mesh.position, half.multiplyScalar(2));
    return {
      mesh, box,
      // 只在換則、淡入、新聞更新、或進度條每 0.5 秒前進時重畫貼圖；回傳 true 表示需要重畫 3D 畫面
      tick(now) {
        const s = rot.step(now, hover);
        if (!s.changed && !newsChanged && (hover || now - lastDraw < 500)) return false;
        newsChanged = false;
        draw(now, s.alpha);
        return true;
      },
      setHover(on) { if (hover !== !!on) { hover = !!on; newsChanged = true; } },
      link() { const it = rot.current(); return safeLink(it && it.link); },
      dispose() { unsub(); }
    };
  };
})();
