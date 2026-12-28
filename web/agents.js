// =============================================================
//  AI 員工資料來源（3D 島用）：每 5 秒向桌面版要一次 /api/agents，送出 'agents-data' 事件
//  示範模式（直接開 HTML 或網址加 ?demo）用 config.js 的 demoAgents()
// =============================================================
(function () {
  const cfg = window.WIDGET_CONFIG || {};
  const BASE_TITLE = (typeof document !== 'undefined' && document.title) || 'AI監控中心';
  let lastBadgeKey = '';

  function updateTabBadge(agents) {
    if (typeof document === 'undefined') return;
    const list = Array.isArray(agents) ? agents : [];
    const waiting = list.filter(a => a && a.state === 'waiting').length;
    const busy = list.filter(a => a && ['working', 'thinking'].includes(a.state)).length;
    const key = waiting + '|' + busy;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;
    document.title = waiting > 0
      ? `🔴 (${waiting} 等你回應) ${BASE_TITLE}`
      : busy > 0
        ? `🟢 (${busy} 工作中) ${BASE_TITLE}`
        : BASE_TITLE;
    const link = document.querySelector('link[rel~="icon"]');
    if (!link) return;
    if (!link.dataset.origHref) link.dataset.origHref = link.getAttribute('href') || 'station.svg';
    if (!waiting && !busy) { link.href = link.dataset.origHref; return; }
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 32;
      const g = cv.getContext('2d');
      if (!g) return;
      g.fillStyle = '#152232';
      g.beginPath(); g.roundRect(2, 2, 28, 28, 7); g.fill();
      g.fillStyle = waiting > 0 ? '#fbbf24' : '#5eead4';
      g.beginPath();
      g.moveTo(18, 5); g.lineTo(10, 17); g.lineTo(16, 17); g.lineTo(13, 27); g.lineTo(22, 14); g.lineTo(16, 14);
      g.closePath(); g.fill();
      g.fillStyle = waiting > 0 ? '#ef4444' : '#22c55e';
      g.beginPath(); g.arc(24, 23, 7.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#0f172a'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = '#ffffff';
      g.font = 'bold 10px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(Math.min(9, waiting || busy)), 24, 23.5);
      link.href = cv.toDataURL('image/png');
    } catch { /* 無 Canvas 支援時僅更新標題 */ }
  }

  const emit = (agents, extra = {}) => {
    window.__agentsData = { agents, ...extra };
    if (!extra.demo) window.UsageCommon.setConnection('agents', true);
    updateTabBadge(agents);
    window.dispatchEvent(new CustomEvent('agents-data', { detail: window.__agentsData }));
  };
  if (!location.protocol.startsWith('http') || new URLSearchParams(location.search).has('demo')) {
    const demo = () => emit(cfg.demoAgents ? cfg.demoAgents() : [], { demo: true });
    demo(); setInterval(demo, 5000);
    return;
  }
  let busy = false, version = 0, queued = false;
  async function poll() {
    if (busy || document.hidden) return;
    busy = true;
    const started = version;
    try {
      const d = await window.UsageCommon.fetchJSON('/api/agents', { headers:{'x-widget-action':'robot-questions'} });
      if (started !== version) return;
      if (!Array.isArray(d.agents)) throw new Error('AI 工作階段格式錯誤');
      emit(d.agents, { hooks: d.hooks, now: d.now });
    } catch (e) {
      if (started === version) window.UsageCommon.setConnection('agents', false, e.message);
    } finally {
      busy = false;
      if (queued) { queued = false; poll(); }
    }
  }
  window.addEventListener('sse-agents', e => {
    const d = e.detail;
    if (!d || !Array.isArray(d.agents)) return;
    // 若有等待決策或選擇題（decision），立即補打一次帶 x-widget-action 的 /api/agents 取得完整題目
    if (d.hasDecision || d.agents.some(a => a.state === 'waiting')) {
      if (busy) queued = true;
      else poll();
    } else {
      version++;
      emit(d.agents, { hooks: d.hooks, now: d.now });
    }
  });
  // 上一次讀取還沒回來時先記下，結束後補抓一次，否則會停在較舊的清單
  const refresh = () => { if (busy) queued = true; else poll(); };
  window.addEventListener('snapshot-refresh', refresh);
  window.addEventListener('robot-refresh', refresh);
  poll();
  // 每 5 秒（SSE 連線中則每 10 秒）保持 view() 活躍，讓本機 Hooks 知道 3D 頁面正開著可以接收互動提問
  let tickN = 0;
  setInterval(() => {
    tickN++;
    if (!window.__sseLive || (window.__agentsData?.agents || []).some(a => a.state === 'waiting') || tickN % 2 === 0) poll();
  }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
})();
