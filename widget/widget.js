// =============================================================
//  桌面小工具邏輯：剩餘額度與各帳號的重置時間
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
    ok: '額度充足', warn: '額度偏低', danger: '額度即將用盡', empty: '額度已用盡', unknown: '等待帳號資料'
  };

  // 依剩餘額度分為 4 階：綠（≥60%）／黃（35–59%）／橙（16–34%）／紅（≤15%）。顏色定義在 widget.css 的 --q-*
  function quotaBand(left) {
    const v = Number(left) || 0;
    if (v >= 60) return { band: 'green', name: '充足' };
    if (v >= 35) return { band: 'yellow', name: '留意' };
    if (v > 15) return { band: 'orange', name: '偏低' };
    return { band: 'red', name: '告急' };
  }

  // 階段計量：20 格、每格 5%，每格固定是所屬階段的顏色（紅 3 格 → 橙 4 格 → 黃 5 格 → 綠 8 格），剩多少就亮到哪一格
  const SEGMENTS = 20;
  function stageArc(cx, cy, r, from, sweep) {
    const at = deg => { const a = deg * Math.PI / 180; return (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2); };
    const step = sweep / SEGMENTS, gap = step * .1;
    let out = '';
    for (let i = 0; i < SEGMENTS; i++) {
      out += `<path class="seg" data-band="${quotaBand((i + .5) * 100 / SEGMENTS).band}" d="M${at(from + i * step + gap)} A${r} ${r} 0 0 1 ${at(from + (i + 1) * step - gap)}"/>`;
    }
    return out;
  }
  function lightStages(el, left) {
    const band = left == null ? '' : quotaBand(left).band;
    el.querySelectorAll('.seg').forEach((seg, i, all) => {
      const start = i * 100 / SEGMENTS;
      // 剛好踩在 35%、60% 時點亮新階段的第一格，讓最高的亮格和數字同色
      seg.classList.toggle('lit', left != null && (left > start || (left === start && i > 0 && seg.dataset.band === band && all[i - 1].dataset.band !== band)));
    });
  }

  function gaugeSVG() {
    return `<svg class="g-svg" viewBox="0 0 120 68" aria-hidden="true">
      ${stageArc(60, 62, 50, 180, 180)}
      <g class="g-needle"><path d="M60 20 L55.5 29 H64.5 Z"/></g>
    </svg>`;
  }

  function createGauge() {
    const el = document.createElement('div');
    el.className = 'gauge';
    el.innerHTML = `<div class="g-dial">${gaugeSVG()}</div>
      <div class="g-val"><span class="num">0</span><small>%</small></div>
      <div class="g-lbl"></div>
      <div class="g-cd" data-reset=""></div>`;
    return el;
  }

  function updateGauge(el, w) {
    const left = C.leftOf(w);
    const { band, name } = quotaBand(left);
    el.dataset.level = C.levelOf(left);
    el.dataset.band = band;
    el.style.setProperty('--left', left / 100);
    el.title = `剩餘 ${Math.round(left)}% · ${name}`;
    lightStages(el, left);
    const lbl = el.querySelector('.g-lbl');
    lbl.textContent = w.label;
    lbl.title = w.label;
    const cd = el.querySelector('.g-cd');
    cd.dataset.reset = w.resetAt || '';
    cd.textContent = C.countdown(w.resetAt);
    C.animateNumber(el.querySelector('.num'), Math.round(left));
  }

  const cssEsc = s => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
  function renderGauges() {
    const box = $('#gauges');
    const present = new Set(data.map(p => p.id));
    box.querySelectorAll('.prov').forEach(el => { if (!present.has(el.dataset.prov)) el.remove(); });
    box.querySelector('.empty')?.remove();
    if (!data.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = rawData.length ? '目前沒有符合情境的帳號' : '可在下方「帳號」新增服務或登入';
      box.append(empty);
    }
    data.forEach((p, index) => {
      let sec = box.querySelector(`[data-prov="${cssEsc(p.id)}"]`);
      if (!sec) {
        sec = document.createElement('div');
        sec.className = 'prov';
        sec.dataset.prov = p.id;
        sec.innerHTML = `<h3><span class="dot"></span><span class="pname"></span></h3><div class="g-row"></div>`;
        sec.addEventListener('click', e => {
          if (e.target.closest('button')) return;
          if (api && api.openWall) api.openWall('account:' + sec.dataset.prov);
        });
        sec.title = '點擊在戰情室檢視此帳號額度明細';
        box.appendChild(sec);
      }
      if (box.children[index] !== sec) box.insertBefore(sec, box.children[index] || null);
      sec.querySelector('.pname').textContent = p.name;
      const row = sec.querySelector('.g-row');

      const wins = Array.isArray(p.windows) ? p.windows : [];
      if (!C.usableQuota(p)) {
        delete sec.dataset.band;
        row.innerHTML = `<div class="prov-error"><span>${esc(p.ok ? (C.quotaStale(p) ? '資料過期' : '等待有效額度') : p.error)}</span>
          ${api ? `<button data-login="${esc(p.id)}">${p.needsSetup ? '設定' : '登入'}</button>` : ''}</div>`;
        const b = row.querySelector('button');
        if (b) {
          if (p.code === 'LOADING') b.remove();
          else if (p.needsSetup) b.onclick = () => api.openAccounts(p.id);
          else if (p.ok || ['NETWORK','TIMEOUT'].includes(p.code)) { b.textContent = '重試'; b.onclick = () => window.accountsAPI.retry(p.id); }
          else b.onclick = () => api.login(p.id);
        }
        return;
      }
      row.querySelector('.prov-error')?.remove();

      const minLeft = wins.length ? Math.min(...wins.map(C.leftOf)) : 100;
      sec.dataset.band = quotaBand(minLeft).band;

      const gauges = [...row.querySelectorAll('.gauge')];
      wins.forEach((w, i) => {
        let g = gauges[i];
        if (!g) {
          g = createGauge();
          row.appendChild(g);
        }
        updateGauge(g, w);
      });
      gauges.slice(wins.length).forEach(g => g.remove());
    });
  }

  // ---------- VOLT：選擇要顯示哪個額度 ----------
  // 'auto' = 自動顯示最吃緊的額度；其他值像 'claude:0' = Claude 的第 1 個額度
  const pick = $('#heroPick');
  let heroChoice = 'auto';
  try { heroChoice = localStorage.getItem('llm-hero-pick') || 'auto'; } catch { /* 忽略 */ }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function buildPicker() {
    const groups = data.filter(p => C.usableQuota(p)).map(p =>
      `<optgroup label="${esc(p.name)}">` +
      (p.windows || []).map((w, i) => `<option value="${esc(p.id)}:${i}">${esc(p.name)} · ${esc(w.label)}</option>`).join('') +
      '</optgroup>').join('');
    const html = '<option value="auto">自動選擇最低額度</option>' + groups;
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
    window.dispatchEvent(new CustomEvent('hero-target-change'));
  };

  function cycleHero(step = 1) {
    buildPicker();
    const opts = [...pick.options];
    if (opts.length <= 1) return null;
    const cur = Math.max(0, opts.findIndex(o => o.value === pick.value));
    const next = (cur + (step >= 0 ? 1 : -1) + opts.length) % opts.length;
    pick.value = heroChoice = opts[next].value;
    try { localStorage.setItem('llm-hero-pick', heroChoice); } catch { /* 忽略 */ }
    renderHero();
    window.dispatchEvent(new CustomEvent('hero-target-change'));
    return selectedTarget();
  }
  zone.addEventListener('wheel', e => {
    if (!e.deltaY) return;
    e.preventDefault();
    cycleHero(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  window.__widgetHero = { cycle: cycleHero, target: () => selectedTarget() };

  function selectedTarget() {
    const choice = pick.value || 'auto';
    if (choice !== 'auto') {
      const cut = choice.lastIndexOf(':');
      const p = data.find(x => x.id === choice.slice(0, cut) && C.usableQuota(x));
      const w = p && p.windows[Number(choice.slice(cut + 1))];
      if (w) return { left: C.leftOf(w), provider: p, win: w, auto: false };
    }
    const b = C.bottleneck(data);
    return b && { ...b, auto: true };
  }

  const ring = $('#heroRing'), stageTag = $('#heroStage');
  ring.innerHTML = stageArc(60, 60, 54, 135, 270);
  function renderHero() {
    buildPicker();
    const b = selectedTarget();
    const state = b ? C.levelOf(b.left) : 'unknown';
    zone.dataset.state = state;
    $('#heroMsg').textContent = b ? b.provider.name + ' · ' + b.win.label
      : data.length ? '請檢查帳號狀態' : rawData.length ? '目前無符合的帳號' : HERO_MSG.unknown;
    $('#heroMsg').title = $('#heroMsg').textContent;
    $('#heroPct').title = HERO_MSG[state];
    const cd = $('#heroCd');
    if (!b) {
      delete zone.dataset.band;
      stageTag.hidden = true;
      lightStages(ring, null);
      C.animateNumber($('#heroPct'), null);
      cd.textContent = '';
      delete cd.dataset.reset;
      return;
    }
    const stage = quotaBand(b.left);
    zone.dataset.band = stage.band;
    stageTag.hidden = false;
    stageTag.textContent = stage.name;
    lightStages(ring, b.left);
    C.animateNumber($('#heroPct'), Math.round(b.left));
    cd.dataset.reset = b.win.resetAt || '';
    cd.textContent = C.countdown(b.win.resetAt);
  }

  // 視窗看不到時（隱藏到系統匣、被蓋住）暫停動畫與倒數，省 CPU／GPU
  const syncVisible = () => document.body.classList.toggle('paused', document.hidden);
  document.addEventListener('visibilitychange', syncVisible); syncVisible();

  // 每秒更新倒數：VOLT（前面要帶上是哪個額度）＋每個油表。合併成一個計時器，看不到時不更新
  function tickCountdowns() {
    if (document.hidden) return;
    const cd = $('#heroCd');
    if (cd.dataset.reset !== undefined) {
      const next = C.countdown(cd.dataset.reset || null);
      if (cd.textContent !== next) cd.textContent = next;
    }
    document.querySelectorAll('.g-cd[data-reset]').forEach(el => {
      const next = C.countdown(el.dataset.reset || null);
      if (el.textContent !== next) el.textContent = next;
    });
  }
  setInterval(tickCountdowns, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tickCountdowns(); });

  function syncStatus() {
    const stale = data.filter(p => p.ok && p.lastSuccess && Date.now() - p.lastSuccess > C.staleLimit(p));
    const st = $('#status');
    if (stale.length) {
      st.dataset.stale = 'true';
      st.textContent = '資料過期：' + stale.map(p => p.name).join('、') + '；請重試';
      return;
    }
    delete st.dataset.stale;
    const latest = Math.max(0, ...rawData.map(p => p.lastSuccess || p.updated || 0));
    st.textContent = `${C.modeLabel(true)} · 來源更新 ${latest ? new Date(latest).toLocaleTimeString() : '未知'}${currentProfile ? ` · 符合 ${data.length}/${rawData.length}` : ''}`;
  }
  function onData(d) {
    rawData = Array.isArray(d) ? d : [];
    data = rawData.filter(p => !currentProfile || currentProfile.filter === 'all' || (currentProfile.filter === 'favorite' ? p.favorite : !C.usableQuota(p) || p.windows.some(w => C.leftOf(w) <= C.cfg.warnAt)));
    renderHero();
    renderGauges();
    syncStatus();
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
    strip.onclick = e => {
      const focusEl = e.target.closest('.api-focus');
      if (focusEl && focusEl.dataset.sys && api.openWall) {
        e.stopPropagation();
        api.openWall('system:' + focusEl.dataset.sys);
        return;
      }
      api.openMonitors();
    };
    renderMonitors = list => {
      list = C.settleLevels(list);        // 已恢復的 API（連續成功 2 次）不算異常，「只看異常」也不再列出它
      if(currentProfile?.system) list = list.filter(m => String(m.system).toLowerCase() === currentProfile.system.toLowerCase());
      if(currentProfile?.filter === 'favorite') list = list.filter(m => m.favorite);
      if(currentProfile?.filter === 'bad') list = list.filter(m => !['green','paused'].includes(C.monitorLevel(m)));
      strip.title = '';
      if (!list.length) {
        strip.innerHTML = monitorData.length ? '<span class="muted">目前沒有符合情境的 API</span>' : '<span class="muted">還沒有 API 監控，點這裡新增</span>';
        return;
      }
      const n = lv => list.filter(m => C.monitorLevel(m) === lv).length;
      const labels = [['red','r','異常'],['yellow','y','注意'],['recovering','y','恢復中'],['unknown','','待確認'],['green','g','正常'],['paused','','暫停']];
      const counts = labels.filter(([lv]) => n(lv)).map(([lv,cls,label]) =>
        `<span class="lt ${cls}"><i></i>${n(lv)} ${label}</span>`).join('');
      const first = labels.slice(0, 4).map(([lv]) => list.find(m => C.monitorLevel(m) === lv)).find(Boolean);
      strip.dataset.level = first ? C.monitorLevel(first) : 'normal';
      const html = `<strong>API 監控</strong>${counts}` + (first
        ? `<span class="api-focus" data-sys="${esc(first.system || '未分類')}" title="點此在戰情室直接開啟 ${esc(first.system || '未分類')} 明細折線圖">${esc([first.system, first.name].filter(Boolean).join(' / '))}</span>` : '');
      if (strip._lastHtml !== html) { strip._lastHtml = html; strip.innerHTML = html; }
      strip.title = list.map(m => `${m.name}：1 小時異常 ${m.fails} 次`).join('\n');
    };
    api.onMonitors(list => { monitorData = list; renderMonitors(list); });
  }
  $('#btnMonitors').onclick = () => api ? api.openMonitors() : alert('請在桌面小工具裡設定 API 監控');
  $('#btnSettings').onclick = () => api && api.openSettings ? api.openSettings() : alert('請在桌面小工具裡設定告警與通知');
  $('#btnAccounts').onclick = () => api ? api.openAccounts() : alert('請在桌面小工具裡管理帳號');
  $('#btnWeb').onclick = () => api ? api.openWeb() : window.open('../web/index.html');
  $('#btnWall').onclick = () => api ? api.openWall() : window.open('../web/index.html?board=1');

  window.addEventListener('settings-data', event => { currentProfile = window.Workspaces.resolve(event.detail.workspaces); document.body.classList.toggle('no-animation', !!currentProfile?.noMotion); onData(rawData); renderMonitors(monitorData); });
  if(window.__widgetSettings) { currentProfile = window.Workspaces.resolve(window.__widgetSettings.workspaces); document.body.classList.toggle('no-animation', !!currentProfile?.noMotion); }
  function refreshAge() {
    if (document.hidden) return;
    if (rawData.some(p => p.ok && C.quotaStale(p))) onData(rawData);
    else syncStatus();
    renderMonitors(monitorData);
  }
  setInterval(refreshAge, 15000);
  document.addEventListener('visibilitychange', refreshAge);
  C.connect(onData);
})();
