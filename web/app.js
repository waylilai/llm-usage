// =============================================================
//  網頁版主程式：管理風格切換、建立 / 更新每個額度的面板
//  每種風格只要提供 create() 和 update()，見 themes/*.js
// =============================================================
(() => {
  const C = window.UsageCommon;
  const T = window.UsageThemes;
  const $ = s => document.querySelector(s);
  const scene = $('#scene');
  // 只暫停看不到的插圖，資料與重設倒數照常更新。
  const visibility = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries=>{
    for(const item of entries)item.target.classList.toggle('resting',!item.isIntersecting);
  },{rootMargin:'60px'}) : null;
  let data = [];
  let theme = pickTheme();

  function pickTheme() {
    const fromHash = location.hash.slice(1);
    if (T[fromHash]) return fromHash;
    try {
      const saved = localStorage.getItem('llm-theme');
      if (T[saved]) return saved;
    } catch { /* 有些環境不能用 localStorage */ }
    return T[C.cfg.defaultTheme] ? C.cfg.defaultTheme : Object.keys(T)[0];
  }

  function buildSwitcher() {
    const nav = $('#switcher');
    nav.innerHTML = Object.entries(T).map(([key, t]) =>
      `<button data-theme="${key}" class="${key === theme ? 'on' : ''}"><span>${t.icon}</span>${t.name}</button>`
    ).join('');
    nav.onclick = e => {
      const b = e.target.closest('button');
      if (b && b.dataset.theme !== theme) setTheme(b.dataset.theme);
    };
  }

  function setTheme(key) {
    theme = key;
    try { localStorage.setItem('llm-theme', key); } catch { /* 忽略 */ }
    history.replaceState(null, '', '#' + key);
    document.body.classList.remove(...Array.from(document.body.classList).filter(c=>c.startsWith('theme-')));
    document.body.classList.add('theme-'+key);
    buildSwitcher();
    $('#legend').innerHTML = T[key].legend;
    visibility?.disconnect();
    scene.innerHTML = '';
    scene.classList.remove('enter'); void scene.offsetWidth; scene.classList.add('enter');
    render();
  }

  function render() {
    const t = T[theme];
    if (!data.length) {
      visibility?.disconnect();
      scene.innerHTML = '<div class="empty-msg">尚無帳號資料。請透過上方「帳號」完成設定；連線失敗時請確認桌面程式正在執行。</div>';
      return;
    }
    scene.querySelector('.empty-msg')?.remove();

    // 移除已刪除的帳號，並照帳號順序排列
    const ids = data.map(p => p.id);
    scene.querySelectorAll('.prov').forEach(el => { if (!ids.includes(el.dataset.prov)) {
      el.querySelectorAll('[data-key]').forEach(child=>visibility?.unobserve(child));el.remove();
    } });
    const now = [...scene.querySelectorAll('.prov')].map(el => el.dataset.prov);
    const want = ids.filter(id => now.includes(id));
    if (now.join() !== want.join()) {
      want.forEach(id => scene.appendChild(scene.querySelector(`.prov[data-prov="${id}"]`)));
    }

    data.forEach(p => {
      let sec = scene.querySelector(`[data-prov="${p.id}"]`);
      if (!sec) {
        sec = document.createElement('section');
        sec.className = 'prov';
        sec.dataset.prov = p.id;
        sec.innerHTML = `<h2 class="prov-title"><span class="dot"></span><span class="pname"></span></h2><div class="panels"></div>`;
        scene.appendChild(sec);
      }
      sec.querySelector('.pname').textContent = p.name;
      const panels = sec.querySelector('.panels');

      if (!p.ok) {
        sec.style.setProperty('--pc', '#94a3b8');
        const hint = C.getMode() === 'server'
          ? `請在桌面小工具（或系統匣圖示右鍵）裡${p.needsSetup ? '完成設定' : '登入'}。`
          : '請先登入。';
        panels.querySelectorAll('[data-key]').forEach(child=>visibility?.unobserve(child));
        panels.innerHTML = `<div class="prov-error">😵 ${C.esc(p.name)}：${C.esc(p.error)}。${hint}${p.lastSuccess ? '<br>最後成功：' + C.esc(new Date(p.lastSuccess).toLocaleString()) : ''}</div>`;
        return;
      }
      panels.querySelector('.prov-error')?.remove();
      sec.style.setProperty('--pc', C.colorOf(Math.min(...p.windows.map(C.leftOf))));

      p.windows.forEach((w, i) => {
        const key = `${p.id}-${i}`;
        let el = panels.querySelector(`[data-key="${key}"]`);
        if (!el) {
          el = t.create(p, w, C);
          el.dataset.key = key;
          panels.appendChild(el);
          visibility?.observe(el);
          // 先以 0 畫出來，下兩幀再設成實際數值，動畫才會從頭跑
          requestAnimationFrame(() => requestAnimationFrame(() => update(el, p, w)));
        } else {
          update(el, p, w);
        }
      });
      panels.querySelectorAll('[data-key]').forEach(el => {
        const i = Number(el.dataset.key.split('-').pop());
        if (i >= p.windows.length) {visibility?.unobserve(el);el.remove();}
      });
    });
  }

  // 共用的數值設定：--p = 已用（0~1）、--left = 剩餘（0~1）、--c = 等級顏色
  function update(el, p, w) {
    const left = C.leftOf(w);
    const level = C.levelOf(left);
    el.dataset.level = level;
    el.style.setProperty('--p', (100 - left) / 100);
    el.style.setProperty('--left', left / 100);
    el.style.setProperty('--c', C.colorOf(left));
    el.querySelectorAll('[data-reset]').forEach(x => {
      x.dataset.reset = w.resetAt || '';
      x.textContent = C.countdown(w.resetAt);
    });
    T[theme].update(el, p, w, { left, used: 100 - left, level, C });
  }

  window.addEventListener('settings-data', () => render());
  function onData(d) {
    data = Array.isArray(d) ? d : [];
    window.__usageData = data;
    window.dispatchEvent(new CustomEvent('usage-data', { detail: data })); // 給 3D 能量站的能量槽
    render();
    const latest = Math.max(0, ...data.map(p => p.lastSuccess || p.updated || 0));
    $('#status').textContent = `${C.modeLabel()} · 最後來源更新 ${latest ? new Date(latest).toLocaleTimeString() : '未知'}`;
  }

  $('#btnRefresh').onclick = e => {
    const b = e.currentTarget;
    b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    C.refresh(onData);
  };
  window.addEventListener('hashchange', () => {
    const k = location.hash.slice(1);
    if (T[k] && k !== theme) setTheme(k);
  });

  // ---------- 可拖拉的欄寬 ----------
  // 右側「使用量」欄不再鎖死 33%，拖中間那條線就能改，寬度記在 localStorage。
  (function splitter() {
    const bar = $('#splitter'), layout = document.querySelector('.layout');
    if (!bar || !layout) return;
    const LS = 'llm-right-width';
    const MIN = 260;                                     // 右欄最窄
    const maxOf = () => Math.max(MIN, layout.clientWidth - 360); // 左欄至少留 360

    const apply = px => {
      const w = Math.round(Math.min(maxOf(), Math.max(MIN, px)));
      layout.style.setProperty('--right-w', w + 'px');
      try { localStorage.setItem(LS, String(w)); } catch { /* 忽略 */ }
      window.dispatchEvent(new Event('resize'));          // 讓 3D 島重算畫布大小
      return w;
    };
    const current = () => document.querySelector('.content').getBoundingClientRect().width;
    const reset = () => {
      layout.style.removeProperty('--right-w');
      try { localStorage.removeItem(LS); } catch { /* 忽略 */ }
      window.dispatchEvent(new Event('resize'));
    };

    try {
      const saved = Number(localStorage.getItem(LS));
      if (saved > 0) apply(saved);
    } catch { /* 忽略 */ }

    bar.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      layout.classList.add('resizing');
      const right = layout.getBoundingClientRect().right;
      const move = ev => apply(right - ev.clientX);
      const up = () => {
        layout.classList.remove('resizing');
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
      if (e.key === 'ArrowLeft') { apply(current() + step); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { apply(current() - step); e.preventDefault(); }
      else if (e.key === 'Home' || e.key === 'Escape') { reset(); e.preventDefault(); }
    });

    // 視窗縮小時，別讓右欄把左欄擠爆
    window.addEventListener('resize', () => {
      if (!layout.style.getPropertyValue('--right-w')) return;
      const w = current();
      if (w > maxOf() || w < MIN) apply(w);
    });
  })();

  setTheme(theme);
  C.startCountdowns();
  C.connect(onData);
})();
