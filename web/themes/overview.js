// 額度預設用同一個 0–100% 刻度，方便跨帳號比較。
window.UsageThemes = window.UsageThemes || {};
window.UsageThemes.overview = {
  name: '總覽', icon: '', legend: '',
  create() {
    const el = document.createElement('div');
    el.className = 'quota-row';
    el.innerHTML = '<span class="quota-label"></span><span data-reset></span><b class="remaining"></b><div class="quota-meter"><i></i></div>';
    return el;
  },
  update(el, p, w, { left }) {
    const band = left <= 0 ? 'empty' : left <= 15 ? 'crit' : left <= 35 ? 'low' : left <= 60 ? 'mid' : left <= 80 ? 'high' : 'full';
    el.dataset.band = band;
    el.querySelector('.quota-label').textContent = w.label;
    el.querySelector('.remaining').textContent = Math.round(left) + '%';
    el.querySelector('[data-reset]').title = w.resetAt ? new Date(w.resetAt).toLocaleString() : '';
  }
};
