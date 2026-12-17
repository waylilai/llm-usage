// =============================================================
//  AI 員工資料來源（3D 島用）：每 5 秒向桌面版要一次 /api/agents，送出 'agents-data' 事件
//  示範模式（直接開 HTML 或網址加 ?demo）用 config.js 的 demoAgents()
// =============================================================
(function () {
  const cfg = window.WIDGET_CONFIG || {};
  const emit = (agents, extra = {}) => {
    window.__agentsData = { agents, ...extra };
    window.dispatchEvent(new CustomEvent('agents-data', { detail: window.__agentsData }));
  };
  if (!location.protocol.startsWith('http') || new URLSearchParams(location.search).has('demo')) {
    const demo = () => emit(cfg.demoAgents ? cfg.demoAgents() : [], { demo: true });
    demo(); setInterval(demo, 5000);
    return;
  }
  let busy = false;
  async function poll() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const r = await fetch('/api/agents', { cache: 'no-store', headers:{'x-widget-action':'robot-questions'} });
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      emit(Array.isArray(d.agents) ? d.agents : [], { hooks: d.hooks, now: d.now });
    } catch { /* 桌面版沒開：島上的 AI 員工維持原樣，等下次 */ }
    finally { busy = false; }
  }
  window.addEventListener('robot-refresh',poll);
  poll();
  setInterval(poll, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
})();
