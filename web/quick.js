// 快速記事小視窗：打一句話按 Enter 就存成事項；Esc 或點到別處就關掉
(() => {
  const input = document.getElementById('quickText'), msg = document.getElementById('quickMsg'), api = window.pmAPI;
  let busy = false;
  document.getElementById('quickForm').addEventListener('submit', async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true; msg.textContent = '';
    try { await api.quickCapture(text); }
    catch (e) { msg.textContent = String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); busy = false; input.focus(); }
  });
  window.addEventListener('keydown', event => { if (event.key === 'Escape') api.quickClose(); });
  input.focus();
})();
