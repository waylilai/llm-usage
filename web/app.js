// =============================================================
//  網頁版主程式：管理風格切換、建立 / 更新每個額度的面板
//  每種風格只要提供 create() 和 update()，見 themes/*.js
// =============================================================
(() => {
  const C = window.UsageCommon;
  const T = window.UsageThemes;
  const $ = s => document.querySelector(s);
  const scene = $('#scene');
  // 監控牆已併入常駐看板：舊書籤 ?wall=1 自動改開常駐看板
  const here = new URL(location.href);
  if (here.searchParams.has('wall')) {
    if (here.searchParams.get('wall') === '1') here.searchParams.set('board', '1');
    here.searchParams.delete('wall');
    history.replaceState(null, '', here);
  }
  document.body.classList.toggle('wall-mode', new URLSearchParams(location.search).get('board') === '1');
  // 只暫停看不到的插圖，資料與重設倒數照常更新。
  const visibility = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries=>{
    for(const item of entries)item.target.classList.toggle('resting',!item.isIntersecting);
  },{rootMargin:'60px'}) : null;
  let data = [];
  let theme = pickTheme();

  function pickTheme() {
    const fromHash = location.hash.slice(1);
    if (Object.hasOwn(T, fromHash)) return fromHash;
    try {
      const saved = localStorage.getItem('llm-theme');
      if (Object.hasOwn(T, saved)) return saved;
    } catch { /* 有些環境不能用 localStorage */ }
    return T[C.cfg.defaultTheme] ? C.cfg.defaultTheme : Object.keys(T)[0];
  }

  function buildSwitcher() {
    const nav = $('#switcher');
    nav.innerHTML = Object.entries(T).map(([key, t]) =>
      `<button data-theme="${key}"><span>${t.icon}</span>${t.name}</button>`
    ).join('');
    nav.onclick = e => {
      const b = e.target.closest('button');
      if (b && b.dataset.theme !== theme) setTheme(b.dataset.theme);
    };
  }

  const cssEsc = s => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
  function setTheme(key) {
    theme = key;
    document.body.dataset.quotaTheme = key;
    try { localStorage.setItem('llm-theme', key); } catch { /* 忽略 */ }
    history.replaceState(null, '', '#' + key);
    document.body.classList.remove(...Array.from(document.body.classList).filter(c=>c.startsWith('theme-')));
    document.body.classList.add('theme-'+key);
    // 保留焦點與點擊目標，讓選單可連續預覽不同樣式。
    for (const button of $('#switcher').children) {
      const active = button.dataset.theme === theme;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    }
    $('#legend').innerHTML = T[key].legend;
    visibility?.disconnect();
    scene.innerHTML = '';
    render();
    window.dispatchEvent(new Event('theme-change'));
  }

  function render() {
    if (document.body.classList.contains('wall-mode')) return;
    const t = T[theme];
    if (!data.length) {
      visibility?.disconnect();
      scene.innerHTML = '<div class="empty-msg">尚無帳號資料。請從「偏好設定」開啟「管理帳號」；連線失敗時請確認桌面程式正在執行。</div>';
      return;
    }
    scene.querySelector('.empty-msg')?.remove();

    // 移除已刪除的帳號，並照帳號順序排列
    const ids = data.map(p => p.id);
    scene.querySelectorAll('.prov').forEach(el => { if (!ids.includes(el.dataset.prov)) {
      el.querySelectorAll('[data-key]').forEach(child=>visibility?.unobserve(child));el.remove();
    } });
    data.forEach((p,index) => {
      let sec = scene.querySelector(`[data-prov="${cssEsc(p.id)}"]`);
      if (!sec) {
        sec = document.createElement('section');
        sec.className = 'prov';
        sec.dataset.prov = p.id;
        sec.innerHTML = `<h2 class="prov-title"><span class="dot"></span><span class="pname"></span></h2><div class="panels"></div>`;
        scene.appendChild(sec);
      }
      if (scene.children[index] !== sec) scene.insertBefore(sec, scene.children[index] || null);
      sec.querySelector('.pname').textContent = p.name;
      const panels = sec.querySelector('.panels');

      const wins = Array.isArray(p.windows) ? p.windows : [];
      sec.style.setProperty('--wins', Math.max(1, wins.length));
      if (!p.ok) {
        sec.style.setProperty('--pc', '#94a3b8');
        const hint = p.code === 'LOADING' ? '' : p.needsSetup ? '請開啟帳號設定。' : ['NETWORK','TIMEOUT'].includes(p.code) ? '請確認連線後重新整理。' : '請從桌面程式登入。';
        const isServer = C.getMode() === 'server' && p.code !== 'LOADING';
        const actions = !isServer ? '' : `<div class="prov-err-acts">${
          p.needsSetup
            ? `<button type="button" data-acct-act="open" data-id="${C.esc(p.id)}">⚙️ 開啟帳號設定</button>`
            : ['NETWORK', 'TIMEOUT'].includes(p.code)
              ? `<button type="button" data-acct-act="retry" data-id="${C.esc(p.id)}">🔄 立即重試</button>`
              : `<button type="button" class="pri" data-acct-act="login" data-id="${C.esc(p.id)}">🔑 一鍵重新授權</button><button type="button" data-acct-act="retry" data-id="${C.esc(p.id)}">🔄 重試</button>`
        }</div>`;
        panels.querySelectorAll('[data-key]').forEach(child=>visibility?.unobserve(child));
        panels.innerHTML = `<div class="prov-error"><div>${C.esc(p.error)}。${hint}${p.lastSuccess ? '<br>最後成功：' + C.esc(new Date(p.lastSuccess).toLocaleString()) : ''}</div>${actions}</div>`;
        return;
      }
      panels.querySelector('.prov-error')?.remove();
      sec.style.setProperty('--pc', wins.length ? C.colorOf(Math.min(...wins.map(C.leftOf))) : '#94a3b8');

      wins.forEach((w, i) => {
        const key = `${p.id}-${i}`;
        let el = panels.querySelector(`[data-key="${cssEsc(key)}"]`);
        if (!el) {
          el = t.create(p, w, C);
          el.dataset.key = key;
          panels.appendChild(el);
          visibility?.observe(el);
        }
        update(el, p, w);
      });
      panels.querySelectorAll('[data-key]').forEach(el => {
        const i = Number(el.dataset.key.split('-').pop());
        if (i >= wins.length) {visibility?.unobserve(el);el.remove();}
      });
    });
  }

  const bandOf = left => left <= 0 ? 'empty' : left <= 15 ? 'crit' : left <= 35 ? 'low' : left <= 60 ? 'mid' : left <= 80 ? 'high' : 'full';
  const kindOf = label => {
    const s = String(label || '');
    if (/每週|weekly|7\s*天|week/i.test(s)) return 'week';
    if (/小時|hour|\b\d+h\b/i.test(s)) return 'short';
    return 'other';
  };
  const BAND_COLORS = { full: '#22d3ee', high: '#34d399', mid: '#fbbf24', low: '#ff944d', crit: '#ff5c6c', empty: '#7c8c9c' };
  // 共用的數值設定：--p = 已用（0~1）、--left = 剩餘（0~1）、--c = 等級顏色、--band-c = 五階彩色餘量
  function update(el, p, w) {
    const left = C.leftOf(w);
    const level = C.levelOf(left);
    const band = bandOf(left);
    const kind = kindOf(w.label);
    el.dataset.level = level;
    el.dataset.band = band;
    el.dataset.kind = kind;
    el.style.setProperty('--p', (100 - left) / 100);
    el.style.setProperty('--left', left / 100);
    el.style.setProperty('--c', C.colorOf(left));
    el.style.setProperty('--band-c', BAND_COLORS[band]);
    el.querySelectorAll('[data-reset]').forEach(x => {
      x.dataset.reset = w.resetAt || '';
      x.textContent = C.countdown(w.resetAt);
    });
    T[theme].update(el, p, w, { left, used: 100 - left, level, band, kind, bandColor: BAND_COLORS[band], C });
  }

  let dispatchBar = null, lastDispatchHtml = '';
  function renderDispatch() {
    if (!C.dispatchAdvice || document.body.classList.contains('wall-mode')) return;
    const adv = C.connections.usage?.online === false ? null : C.dispatchAdvice(data);
    if (!adv) { if (dispatchBar) dispatchBar.hidden = true; return; }
    if (!dispatchBar) {
      dispatchBar = document.createElement('div');
      dispatchBar.className = 'dispatch-tip';
      dispatchBar.id = 'dispatchTip';
      dispatchBar.setAttribute('role', 'status');
      scene.before(dispatchBar);
    }
    dispatchBar.hidden = false;
    dispatchBar.dataset.tone = adv.tone || 'ok';
    const nextHtml = `<span class="dp-ico">${adv.icon || '💡'}</span><span class="dp-txt"><b>派工建議：</b>${C.esc(adv.text).replace(/[^；、：，（）]*（剩 [^）]*）/g, s => `<span class="dp-item">${s}</span>`)}</span>`;
    if (lastDispatchHtml !== nextHtml) { lastDispatchHtml = nextHtml; dispatchBar.innerHTML = nextHtml; }
  }

  scene.addEventListener('click', async e => {
    const b = e.target.closest('button[data-acct-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.acctAct, id = b.dataset.id;
    const orig = b.textContent;
    b.disabled = true;
    b.textContent = act === 'retry' ? '重試中…' : '開啟中…';
    try {
      const r = await fetch(`/api/account-action?id=${encodeURIComponent(id)}&act=${encodeURIComponent(act)}`, {
        method: 'POST', headers: { 'x-widget-action': 'account-action' }
      });
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j.results)) onData(j.results);
      }
    } catch { /* 桌面版未連線 */ }
    finally { b.disabled = false; b.textContent = orig; }
  });

  window.addEventListener('settings-data', () => { render(); renderDispatch(); });
  window.addEventListener('wall-change', () => { render(); renderDispatch(); });
  window.addEventListener('connection-state', () => { if (C.connections.usage?.online === false) renderDispatch(); });
  setInterval(() => { if (!document.hidden) renderDispatch(); }, 30000);
  function onData(d) {
    data = Array.isArray(d) ? d : [];
    window.__usageData = data;
    render();
    renderDispatch();
    // 先完成節點增刪，篩選才能在這一輪就套用到新帳號。
    window.dispatchEvent(new CustomEvent('usage-data', { detail: data }));
    const latest = Math.max(0, ...data.map(p => p.lastSuccess || p.updated || 0));
    $('#status').textContent = C.getMode() === 'demo' ? '示範資料' : latest ? '更新於 ' + new Date(latest).toLocaleTimeString('zh-TW',{hour12:false}) : '等待資料更新';
  }

  $('#btnRefresh').onclick = e => {
    const b = e.currentTarget;
    b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    C.refresh(onData);
  };
  window.addEventListener('hashchange', () => {
    const k = location.hash.slice(1);
    if (Object.hasOwn(T,k) && k !== theme) setTheme(k);
  });

  // ---------- 可拖拉的欄寬 ----------
  // 右側「使用量」欄不再鎖死 33%，拖中間那條線就能改，寬度記在 localStorage。
  (function splitter() {
    const bar = $('#splitter'), layout = document.querySelector('.layout');
    if (!bar || !layout) return;
    const LS = 'llm-right-width';
    const MIN = 260;                                     // 右欄最窄
    const maxOf = () => Math.max(MIN, layout.clientWidth - 360); // 左欄至少留 360

    let resizeRaf = 0;
    const emitResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; window.dispatchEvent(new Event('resize')); });
    };
    const isSplitActive = () => getComputedStyle(bar).display !== 'none' && layout.clientWidth > 620;
    const apply = (px, persist = true) => {
      if (!isSplitActive()) return null;
      const w = Math.round(Math.min(maxOf(), Math.max(MIN, px)));
      layout.style.setProperty('--right-w', w + 'px');
      if (persist) { try { localStorage.setItem(LS, String(w)); } catch { /* 忽略 */ } }
      emitResize();          // 讓 3D 島重算畫布大小
      return w;
    };
    const current = () => document.querySelector('.content').getBoundingClientRect().width;
    const reset = () => {
      layout.style.removeProperty('--right-w');
      try { localStorage.removeItem(LS); } catch { /* 忽略 */ }
      emitResize();
    };

    try {
      const saved = Number(localStorage.getItem(LS));
      if (saved > 0 && isSplitActive()) apply(saved, false);
    } catch { /* 忽略 */ }

    bar.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      layout.classList.add('resizing');
      const right = layout.getBoundingClientRect().right;
      let latestW = null;
      const move = ev => { latestW = apply(right - ev.clientX, false); };
      const up = () => {
        layout.classList.remove('resizing');
        if (latestW != null) { try { localStorage.setItem(LS, String(latestW)); } catch { /* 忽略 */ } }
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });

    bar.addEventListener('dblclick', reset);             // 雙擊還原成 33%
    bar.addEventListener('keydown', e => {               // 鍵盤也能調
      const step = e.shiftKey ? 48 : 12;
      if (e.key === 'ArrowLeft') { apply(current() + step, true); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { apply(current() - step, true); e.preventDefault(); }
      else if (e.key === 'Home' || e.key === 'Escape') { reset(); e.preventDefault(); }
    });

    // 視窗縮小時，別讓右欄把左欄擠爆，且不覆寫窄視窗前的儲存欄寬
    window.addEventListener('resize', () => {
      if (!isSplitActive()) return;
      if (!layout.style.getPropertyValue('--right-w')) {
        try { const saved = Number(localStorage.getItem(LS)); if (saved > 0) apply(saved, false); } catch { /* 忽略 */ }
        return;
      }
      const w = current();
      if (w > maxOf() || w < MIN) apply(w, false);
    });
  })();

  buildSwitcher();
  setTheme(theme);
  C.startCountdowns();
  C.connect(onData);
})();
