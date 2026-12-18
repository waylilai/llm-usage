// =============================================================
//  共用工具：資料來源、倒數計時、顏色等級（小工具和網頁版共用）
// =============================================================
(() => {
  const cfg = window.WIDGET_CONFIG;

  // 分頁在背景時不輪詢，切回來立刻補一次（沒有 document 的測試環境照常運作）
  const pageHidden = () => typeof document !== 'undefined' && !!document.hidden;
  const onVisible = fn => { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); }); };

  const clamp = v => Math.max(0, Math.min(100, Number(v) || 0));
  const leftOf = w => clamp(100 - w.used);              // 剩餘百分比
  const levelOf = left =>
    left <= 0 ? 'empty'
      : left <= cfg.dangerAt ? 'danger'
      : left <= cfg.warnAt ? 'warn'
      : 'ok';
  const colorOf = left => {
    const lv = levelOf(left);
    return cfg.colors[lv === 'empty' ? 'danger' : lv];
  };

  function parseResetTs(ts) {
    if (ts == null || ts === '') return null;
    if (typeof ts === 'number') return Number.isFinite(ts) && ts > 0 ? ts : null;
    const n = Number(ts);
    if (Number.isFinite(n) && n > 0) return n;
    const parsed = Date.parse(String(ts));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  function countdown(ts) {
    const t = parseResetTs(ts);
    if (!t) return '重置時間未知';
    const diffSec = Math.floor((t - Date.now()) / 1000);
    if (diffSec <= -30) return '等待更新';
    if (diffSec <= 0) return '即將重置';
    let s = diffSec;
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60); s %= 60;
    const p = n => String(n).padStart(2, '0');
    return d > 0 ? `${d} 天 ${h} 小時後重置` : `${p(h)}:${p(m)}:${p(s)} 後重置`;
  }

  // 每秒更新所有帶 data-reset 的元素（單例、隱藏頁簽自動暫停）
  let countdownTimer = null;
  function startCountdowns() {
    if (countdownTimer) return;
    countdownTimer = setInterval(() => {
      if (pageHidden()) return;
      document.querySelectorAll('[data-reset]').forEach(el => {
        const next = countdown(el.dataset.reset || null);
        if (el.textContent !== next) el.textContent = next;
      });
    }, 1000);
  }

  // 數字滾動動畫
  const animations = new WeakMap();
  function animateNumber(el, to, dur = 500) {
    if (animations.has(el)) cancelAnimationFrame(animations.get(el));
    animations.delete(el);
    if (to == null) { delete el.dataset.num; el.textContent = '--'; return; }
    if (document.hidden || !el.dataset.num || document.body.classList.contains('no-animation') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { el.dataset.num = to; el.textContent = Math.round(to); return; }
    const from = Number(el.textContent) || 0;
    if (from === to) return;
    el.dataset.num = to;
    const start = performance.now();
    const step = t => {
      const k = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * eased);
      if (k < 1) animations.set(el, requestAnimationFrame(step));
      else animations.delete(el);
    };
    animations.set(el, requestAnimationFrame(step));
  }

  // 找出所有額度中剩餘最少的那一個（電電俠的能量就看它）
  function bottleneck(providers) {
    let best = null;
    for (const p of providers || []) {
      if (!p.ok) continue;
      for (const w of p.windows) {
        const left = leftOf(w);
        if (!best || left < best.left) best = { left, provider: p, win: w };
      }
    }
    return best;
  }

  // 多久沒更新算「資料過期」：一般看抓取間隔；要開網頁讀取的帳號抓得比較慢（p.refreshMs），照它的間隔放寬
  const staleLimit = p => Math.max(cfg.staleAfterMs || 150000, (Number(p && p.refreshMs) || 0) * 2.5);

  // ---------- 資料來源 ----------
  // desktop：在 Electron 小工具裡
  // server ：用瀏覽器開啟 http://127.0.0.1:3939（桌面程式要開著）
  // demo   ：直接雙擊 HTML 檔案，顯示示範資料
  let mode = 'demo';

  const connections = {};
  const setConnection = (key, online, error = '') => {
    connections[key] = { online, checkedAt: Date.now(), error };
    window.dispatchEvent(new CustomEvent('connection-state', { detail: connections }));
  };
  function applySettings(settings) {
    if (!settings || typeof settings !== 'object') return;
    window.__widgetSettings = settings;
    if (Array.isArray(settings.thresholds) && settings.thresholds.length) {
      cfg.warnAt = settings.thresholds[0];
      cfg.dangerAt = settings.thresholds[settings.thresholds.length - 1];
    }
    cfg.staleAfterMs = Math.max(120000, (Number(settings.usageRefreshSec) || 60) * 2500);
    window.dispatchEvent(new CustomEvent('settings-data', { detail: settings }));
  }
  async function fetchJSON(url, init = {}) {
    const ctrl = new AbortController(), timeout = setTimeout(() => ctrl.abort(), 10000);
    try { const r = await fetch(url, { cache: 'no-store', ...init, signal: ctrl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(timeout); }
  }
  async function connect(onData) {
    if (window.usageAPI) {
      mode = 'desktop';
      window.usageAPI.onConfig(applySettings);
      window.usageAPI.health().then(h => applySettings(h.settings)).catch(() => {});
      window.usageAPI.onUpdate(d => { setConnection('usage', true); onData(d); });
      window.usageAPI.refresh(); return mode;
    }
    if (location.protocol.startsWith('http') && !new URLSearchParams(location.search).has('demo')) {
      mode = 'server';
      let polling = false;
      const poll = async () => {
        if (polling) return;
        polling = true;
        try {
          const [data, status] = await Promise.all([fetchJSON('/api/usage'), fetchJSON('/api/status')]);
          applySettings(status.settings); setConnection('usage', true); onData(data);
        } catch(e) { setConnection('usage', false, e.message); }
        finally { polling = false; }
      };
      await poll();
      if (typeof EventSource === 'function') {
        const events = new EventSource('/api/config-events');
        events.onmessage = event => { try { applySettings(JSON.parse(event.data)); } catch { /* 輪詢仍可恢復設定 */ } };
        window.addEventListener('pagehide', () => events.close());
        window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
      }
      // 分頁在背景時不輪詢（省本機伺服器與 CPU），切回來立刻補一次
      setInterval(() => pageHidden() ? undefined : poll(), (cfg.webPollSeconds || 30) * 1000);
      onVisible(poll);
      return mode;
    }
    mode = 'demo'; onData(cfg.demoData()); return mode;
  }
  async function refresh(onData) {
    if (mode === 'desktop') return window.usageAPI.refresh();
    if (mode === 'server') {
      try { const data = await fetchJSON('/api/refresh', { method: 'POST' }); setConnection('usage', true); onData(data); }
      catch(e) { setConnection('usage', false, e.message); }
      return;
    }
    onData(cfg.demoData());
  }

  const modeLabel = short => short
    ? ({ desktop: '即時資料', server: '即時資料', demo: '示範資料' })[mode]
    : ({
      desktop: '即時資料',
      server: '即時資料（來自桌面程式）',
      demo: '示範資料 · 開著桌面程式時開啟 127.0.0.1:3939 可看即時資料'
    })[mode];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- API 監控資料 ----------
  async function connectMonitors(onData) {
    if (location.protocol.startsWith('http') && !new URLSearchParams(location.search).has('demo')) {
      let monPolling = false;
      const poll = async () => {
        if (monPolling) return;
        monPolling = true;
        try { const d = await fetchJSON('/api/monitors'); setConnection('monitors', true); onData(d, 'server'); }
        catch(e) { setConnection('monitors', false, e.message); }
        finally { monPolling = false; }
      };
      await poll();
      setInterval(() => pageHidden() ? undefined : poll(), 15000);
      onVisible(poll);
      return;
    }
    onData(cfg.demoMonitors ? cfg.demoMonitors() : [], 'demo');
  }

  // ---------- API 恢復後的燈號 ----------
  // monitors 的 level 是「最近 1 小時的失敗次數」算的：API 已經恢復，舊的失敗還要等滑出 1 小時才會消失，
  // 燈號和 3D 島的動畫（冒煙、著火、居民驚慌）會一直停在異常。所以 API 連續成功 RECOVER_STREAK 次
  // （和「恢復正常」通知同一個標準）就當作正常：level 改成 green，原本的燈號留在 hourLevel。
  // current／streak 看的是最新幾次檢查；沒有這兩個欄位（示範資料）就維持原本的 level。
  // 1 小時異常次數（fails）、成功率等統計不變。要看「1 小時燈號」的地方（dashboard）請用原始資料。
  const RECOVER_STREAK = 2;
  const recovered = m => !!m && (m.level === 'red' || m.level === 'yellow') && m.current === 'green' && (m.streak || 0) >= (m.recoverStreak || RECOVER_STREAK);
  const settleLevels = list => (Array.isArray(list) ? list : []).map(m => recovered(m) ? { ...m, level: 'green', hourLevel: m.level } : m);

  window.UsageCommon = {
    connectMonitors, connections, applySettings, fetchJSON, settleLevels,
    esc, cfg, leftOf, levelOf, colorOf, countdown, startCountdowns, staleLimit,
    animateNumber, bottleneck, connect, refresh,
    getMode: () => mode, modeLabel
  };
})();
