// =============================================================
//  桌面小工具邏輯：電電俠能量 + 每個額度的油量表
// =============================================================
(() => {
  const C = window.UsageCommon;
  const api = window.usageAPI;              // 只有在 Electron 裡才有
  const $ = s => document.querySelector(s);
  const zone = $('#heroZone');
  let data = [];
  let rawData = [], currentProfile = null, monitorData = [], renderMonitors = () => {};

  $('#heroName').textContent = C.cfg.heroName;

  const HERO_MSG = {
    ok: '能量充足，隨時可以出任務！',
    warn: '有點累了…省著點用喔',
    danger: '快沒電了！只能執行小任務',
    empty: '能量耗盡，無法執行任何任務…',
    unknown: '還沒連上能量站，先登入一下吧'
  };

  // 移除已刪除的帳號，並照帳號順序排列（順序沒變就不動，避免動畫重播）
  function syncSections(box, list, sel) {
    const ids = list.map(p => p.id);
    box.querySelectorAll(sel).forEach(el => { if (!ids.includes(el.dataset.prov)) el.remove(); });
    const now = [...box.querySelectorAll(sel)].map(el => el.dataset.prov);
    const want = ids.filter(id => now.includes(id));
    if (now.join() !== want.join()) {
      want.forEach(id => box.appendChild(box.querySelector(`${sel}[data-prov="${id}"]`)));
    }
  }

  // ---------- 油量表 ----------
  function gaugeSVG() {
    let ticks = '';
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (1 - i / 10);
      const major = i % 5 === 0;
      const r1 = major ? 34 : 37, r2 = 42;
      const x1 = 60 + r1 * Math.cos(a), y1 = 62 - r1 * Math.sin(a);
      const x2 = 60 + r2 * Math.cos(a), y2 = 62 - r2 * Math.sin(a);
      ticks += `<line class="g-tick${major ? ' major' : ''}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    }
    return `
      <svg class="g-svg" viewBox="0 0 120 76">
        <path class="g-track" d="M12 62 A48 48 0 0 1 108 62"/>
        <path class="g-arc" d="M12 62 A48 48 0 0 1 108 62"/>
        ${ticks}
        <text class="g-t" x="4" y="75">E</text>
        <text class="g-t" x="56" y="10">½</text>
        <text class="g-t" x="109" y="75">F</text>
        <text class="g-pump" x="53" y="50">⛽</text>
        <g class="g-needle"><line x1="60" y1="62" x2="60" y2="24"/></g>
        <circle class="g-hub" cx="60" cy="62" r="6"/>
      </svg>`;
  }

  function createGauge() {
    const el = document.createElement('div');
    el.className = 'gauge';
    el.innerHTML = `${gaugeSVG()}
      <div class="g-val"><span class="num">0</span><small>%</small></div>
      <div class="g-lbl"></div>
      <div class="g-cd" data-reset=""></div>`;
    return el;
  }

  function updateGauge(el, w) {
    const left = C.leftOf(w);
    el.dataset.level = C.levelOf(left);
    el.style.setProperty('--left', left / 100);
    el.style.setProperty('--c', C.colorOf(left));
    el.querySelector('.g-lbl').textContent = w.label;
    const cd = el.querySelector('.g-cd');
    cd.dataset.reset = w.resetAt || '';
    cd.textContent = C.countdown(w.resetAt);
    C.animateNumber(el.querySelector('.num'), Math.round(left));
  }

  function renderGauges() {
    const box = $('#gauges');
    syncSections(box, data, '.prov');
    data.forEach(p => {
      let sec = box.querySelector(`[data-prov="${p.id}"]`);
      if (!sec) {
        sec = document.createElement('div');
        sec.className = 'prov';
        sec.dataset.prov = p.id;
        sec.innerHTML = `<h3><span class="dot"></span><span class="pname"></span></h3><div class="g-row"></div>`;
        box.appendChild(sec);
      }
      sec.querySelector('.pname').textContent = p.name;
      const row = sec.querySelector('.g-row');

      if (!p.ok) {
        sec.style.setProperty('--c', '#94a3b8');
        row.innerHTML = `<div class="prov-error"><span>😵 ${esc(p.error)}</span>
          ${api ? `<button data-login="${p.id}">${p.needsSetup ? '設定' : '登入'}</button>` : ''}</div>`;
        const b = row.querySelector('button');
        if (b) b.onclick = () => api.login(p.id);
        return;
      }
      row.querySelector('.prov-error')?.remove();

      const minLeft = Math.min(...p.windows.map(C.leftOf));
      sec.style.setProperty('--c', C.colorOf(minLeft));

      const gauges = [...row.querySelectorAll('.gauge')];
      p.windows.forEach((w, i) => {
        let g = gauges[i];
        if (!g) {
          g = createGauge();
          row.appendChild(g);
          // 下兩幀再設定數值，指標才會從 E 掃到目標位置
          requestAnimationFrame(() => requestAnimationFrame(() => updateGauge(g, w)));
        } else {
          updateGauge(g, w);
        }
      });
      gauges.slice(p.windows.length).forEach(g => g.remove());
    });
  }

  // ---------- 電電俠：選擇要顯示哪個額度 ----------
  // 'auto' = 自動顯示最吃緊的額度；其他值像 'claude:0' = Claude 的第 1 個額度
  const pick = $('#heroPick');
  let heroChoice = 'auto';
  try { heroChoice = localStorage.getItem('llm-hero-pick') || 'auto'; } catch { /* 忽略 */ }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function buildPicker() {
    const groups = data.filter(p => p.ok).map(p =>
      `<optgroup label="${esc(p.name)}">` +
      p.windows.map((w, i) => `<option value="${p.id}:${i}">${esc(p.name)} · ${esc(w.label)}</option>`).join('') +
      '</optgroup>').join('');
    const html = '<option value="auto">⚡ 自動（最吃緊的額度）</option>' + groups;
    if (pick.dataset.html !== html) {       // 選項有變才重建，避免下拉選單被打斷
      pick.innerHTML = html;
      pick.dataset.html = html;
    }
    const exists = [...pick.options].some(o => o.value === heroChoice);
    pick.value = exists ? heroChoice : 'auto';
  }

  pick.onchange = () => {
    heroChoice = pick.value;
    try { localStorage.setItem('llm-hero-pick', heroChoice); } catch { /* 忽略 */ }
    renderHero();
  };

  function selectedTarget() {
    const [id, idx] = (pick.value || 'auto').split(':');
    if (id !== 'auto') {
      const p = data.find(x => x.id === id && x.ok);
      const w = p && p.windows[Number(idx)];
      if (w) return { left: C.leftOf(w), provider: p, win: w, auto: false };
    }
    const b = C.bottleneck(data);
    return b && { ...b, auto: true };
  }

  function renderHero() {
    buildPicker();
    const b = selectedTarget();
    const state = b ? C.levelOf(b.left) : 'unknown';
    $('#heroMsg').textContent = state === 'unknown' && rawData.length && currentProfile ? '目前沒有符合情境的可用額度' : HERO_MSG[state];
    if (zone.dataset.state !== state || !zone.dataset.init) {
      zone.dataset.init = '1';
      zone.dataset.state = state;
      const msg = $('#heroMsg');
      msg.textContent = state === 'unknown' && rawData.length && currentProfile ? '目前沒有符合情境的可用額度' : HERO_MSG[state];
      msg.style.animation = 'none'; void msg.offsetWidth; msg.style.animation = '';
    }
    const cd = $('#heroCd');
    if (!b) {
      zone.style.setProperty('--e', 0);
      $('#heroPct').textContent = '--';
      cd.textContent = '';
      delete cd.dataset.reset;
      delete cd.dataset.prefix;
      return;
    }
    zone.style.setProperty('--e', b.left / 100);
    zone.style.setProperty('--c', C.colorOf(b.left));
    C.animateNumber($('#heroPct'), Math.round(b.left));
    // 自動模式時標出是哪個額度最吃緊
    const who = b.auto ? `最低：${b.provider.name} ${b.win.label}` : `${b.provider.name} ${b.win.label}`;
    cd.dataset.reset = b.win.resetAt || '';
    cd.dataset.prefix = who;
    cd.textContent = `${who} · ${C.countdown(b.win.resetAt)}`;
  }

  // 視窗看不到時（隱藏到系統匣、被蓋住）暫停動畫與倒數，省 CPU／GPU
  const syncVisible = () => document.body.classList.toggle('paused', document.hidden);
  document.addEventListener('visibilitychange', syncVisible); syncVisible();

  // 每秒更新倒數：電電俠（前面要帶上是哪個額度）＋每個油表。合併成一個計時器，看不到時不更新
  function tickCountdowns() {
    if (document.hidden) return;
    const cd = $('#heroCd');
    if (cd.dataset.prefix && cd.dataset.reset !== undefined) {
      cd.textContent = `${cd.dataset.prefix} · ${C.countdown(Number(cd.dataset.reset) || null)}`;
    }
    document.querySelectorAll('.g-cd[data-reset]').forEach(el => {
      el.textContent = C.countdown(Number(el.dataset.reset) || null);
    });
  }
  setInterval(tickCountdowns, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tickCountdowns(); });

  function onData(d) {
    rawData = Array.isArray(d) ? d : [];
    data = rawData.filter(p => !currentProfile || currentProfile.filter === 'all' || (currentProfile.filter === 'favorite' ? p.favorite : !p.ok || p.windows?.some(w => C.leftOf(w) <= C.cfg.warnAt)));
    renderHero();
    renderGauges();
    const latest = Math.max(0, ...rawData.map(p => p.lastSuccess || p.updated || 0));
    $('#status').textContent = `${C.modeLabel(true)} · 來源更新 ${latest ? new Date(latest).toLocaleTimeString() : '未知'}${currentProfile ? ` · 符合 ${data.length}/${rawData.length}` : ''}`;
  }

  // ---------- 按鈕 ----------
  $('#btnRefresh').onclick = e => {
    const b = e.currentTarget;
    b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    C.refresh(onData);
  };
  $('#btnPin').onclick = async e => {
    const b = e.currentTarget;
    if (api) b.classList.toggle('on', await api.toggleTop());
  };
  $('#btnHide').onclick = () => api && api.hide();
  // ---------- API 監控狀態列 ----------
  const strip = $('#apiStrip');
  if (api) {
    strip.hidden = false;
    strip.onclick = () => api.openMonitors();
    renderMonitors = list => {
      list = C.settleLevels(list);        // 已恢復的 API（連續成功 2 次）不算異常，「只看異常」也不再列出它
      if(currentProfile?.system) list = list.filter(m => String(m.system).toLowerCase() === currentProfile.system.toLowerCase());
      if(currentProfile?.filter === 'favorite') list = list.filter(m => m.favorite);
      if(currentProfile?.filter === 'bad') list = list.filter(m => ['red','yellow'].includes(m.current || m.level) || ['red','yellow'].includes(m.level));
      if (!list.length) {
        strip.innerHTML = monitorData.length ? '🩺 <span class="muted">目前沒有符合情境的 API</span>' : '🩺 <span class="muted">還沒有 API 監控，點這裡新增</span>';
        return;
      }
      const n = lv => list.filter(m => (m.current || m.level) === lv).length;
      const red = list.filter(m => (m.current || m.level) === 'red').map(m => m.name);
      strip.innerHTML = `🩺 API
        <span class="lt g"><i></i>${n('green')}</span>
        <span class="lt y"><i></i>${n('yellow')}</span>
        <span class="lt r"><i></i>${n('red')}</span>
        ${red.length ? `<span class="muted">· ${esc(red.slice(0, 2).join('、'))}${red.length > 2 ? '…' : ''}</span>` : ''}`;
      strip.title = list.map(m => `${m.name}：1 小時異常 ${m.fails} 次`).join('\n');
    };
    api.onMonitors(list => { monitorData = list; renderMonitors(list); });
  }
  $('#btnMonitors').onclick = () => api ? api.openMonitors() : alert('請在桌面小工具裡設定 API 監控');
  $('#btnSettings').onclick = () => api && api.openSettings ? api.openSettings() : alert('請在桌面小工具裡設定告警與通知');
  $('#btnAccounts').onclick = () => api ? api.openAccounts() : alert('請在桌面小工具裡管理帳號');
  $('#btnWeb').onclick = () => api ? api.openWeb() : window.open('../web/index.html');

  window.addEventListener('settings-data', event => { currentProfile = window.Workspaces.resolve(event.detail.workspaces); document.body.classList.toggle('no-animation', !!currentProfile?.noMotion); onData(rawData); renderMonitors(monitorData); });
  if(window.__widgetSettings) { currentProfile = window.Workspaces.resolve(window.__widgetSettings.workspaces); document.body.classList.toggle('no-animation', !!currentProfile?.noMotion); }
  setInterval(() => {
    const stale = data.filter(p => p.ok && p.lastSuccess && Date.now() - p.lastSuccess > C.staleLimit(p));
    if (stale.length) $('#status').textContent = '⚠ 資料過期：' + stale.map(p => p.name).join('、') + '；請重試';
  }, 15000);
  C.connect(onData);
})();
