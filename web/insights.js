// =============================================================
//  趨勢與預測、事件紀錄（資料來自桌面版的 /api/insights）
//  ‧ 每個額度一張小圖：縱軸是「剩餘 %」，虛線是你設的告警門檻
//  ‧ 圖下方一句話：照目前速度什麼時候用完、會不會早於重置
//  沒有連上桌面版（直接開 index.html 的示範模式）時，這一區會顯示說明文字。
// =============================================================
(function () {
  const root = document.getElementById('insights');
  if (!root) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const md = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const strip = s => String(s).replace(/（.*?）/g, '').trim();

  const RANGES = [[1, '24 小時'], [7, '7 天'], [30, '30 天']];
  let days = 7;
  try { const v = Number(localStorage.getItem('llm-insight-days')); if (RANGES.some(r => r[0] === v)) days = v; } catch { /* 忽略 */ }

  root.innerHTML = `
    <div class="ins-head">
      <h2>趨勢與預測</h2>
      <div class="ins-range" role="group" aria-label="時間範圍">
        ${RANGES.map(([d, t]) => `<button data-days="${d}">${t}</button>`).join('')}
      </div>
    </div>
    <div class="ins-charts" id="insCharts"></div>
    <div class="ins-head">
      <h2>事件紀錄</h2>
      <a class="ins-csv" href="/api/events.csv" download>匯出 CSV</a>
    </div>
    <div class="ins-events" id="insEvents"></div>`;
  const chartsEl = root.querySelector('#insCharts'), eventsEl = root.querySelector('#insEvents');
  const markRange = () => root.querySelectorAll('[data-days]').forEach(b => b.classList.toggle('on', Number(b.dataset.days) === days));
  markRange();

  // 一句話說明預測結果
  function verdict(p) {
    if (!p || p.state === 'unknown') return ['資料還不夠，再累積一下', ''];
    if (p.state === 'steady') return ['目前幾乎沒在消耗', 'ok'];
    const rate = `每小時約 ${p.ratePerHour}%`;
    if (p.state === 'short') {
      const early = Math.round((p.resetAt - p.etaAt) / 60000);
      return [`照這個速度 ${hm(p.etaAt)} 用完，比重置早 ${early >= 90 ? Math.round(early / 60) + ' 小時' : early + ' 分鐘'}（${rate}）`, 'bad'];
    }
    return [p.resetAt ? `撐得到重置（${rate}）` : `預計 ${md(p.etaAt)} ${hm(p.etaAt)} 用完（${rate}）`, 'ok'];
  }

  function chart(h, pred, thresholds, since, until) {
    const W = 300, H = 84, L = 26, R = 6, T = 6, B = 16;
    const x = t => L + (t - since) / (until - since) * (W - L - R);
    const y = left => T + (100 - left) / 100 * (H - T - B);
    const pts = h.points.map(p => [x(p[0]), y(100 - p[1])]);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const area = pts.length > 1 ? `${line} L${pts[pts.length - 1][0].toFixed(1)} ${y(0)} L${pts[0][0].toFixed(1)} ${y(0)} Z` : '';
    const last = h.points[h.points.length - 1];
    const left = Math.round(100 - last[1]);
    let [text, cls] = verdict(pred);
    if (pred && pred.samples) text += `；${pred.samples} 筆樣本，${hm(pred.sampleFrom)}–${hm(pred.sampleTo)}，可信程度${pred.confidence === 'medium' ? '中等' : '偏低'}（趨勢推估）`;
    const lo = thresholds[thresholds.length - 1], hi = thresholds[0];
    const tone = left <= lo ? 'bad' : left <= hi ? 'warn' : 'ok';
    const xl = days === 1 ? [hm(since), hm(until)] : [md(since), md(until)];
    return `<article class="ins-card">
      <header><b>${esc(h.name)}</b><span>${esc(strip(h.label))}</span><em class="${tone}">剩 ${left}%</em></header>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(h.name)} ${esc(strip(h.label))} 剩餘額度走勢，目前剩 ${left}%">
        ${[0, 50, 100].map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
        ${thresholds.map(v => `<line class="th" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}
        ${area ? `<path class="area ${tone}" d="${area}"/>` : ''}
        ${pts.length > 1 ? `<path class="line ${tone}" d="${line}"/>` : ''}
        <circle class="dot ${tone}" cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="3"/>
        <text class="ax" x="${L}" y="${H - 3}">${xl[0]}</text><text class="ax" x="${W - R}" y="${H - 3}" text-anchor="end">${xl[1]}</text>
      </svg>
      <p class="${cls}">${esc(text)}</p>
    </article>`;
  }

  function render(d) {
    const until = Date.now(), since = until - days * 86400e3;
    const list = (d.history || []).filter(h => h.points.length);
    chartsEl.innerHTML = list.length
      ? list.map(h => chart(h, (d.predictions || []).find(p => p.id === h.id && strip(p.label) === strip(h.label)), d.thresholds || [20, 5], since, until)).join('')
        + `<p class="ins-note">虛線是告警門檻（剩 ${(d.thresholds || []).join('%、')}%）${d.quietNow ? '。現在是安靜時段，不會彈通知' : ''}。門檻、安靜時段與 Teams 通知請在桌面小工具的「通知」設定。</p>`
      : '<p class="ins-empty">還沒有歷史資料。桌面版每分鐘讀一次用量，開著幾分鐘後這裡就會出現走勢圖。</p>';
    const ev = d.events || [];
    eventsEl.innerHTML = ev.length
      ? ev.map(e => `<div class="ins-ev ${esc(e.level)}"><time>${md(e.t)} ${hm(e.t)}</time><div><b>${esc(e.title)}</b>${e.muted ? '<i>已靜音，未通知</i>' : ''}<span>${esc(e.body)}</span></div></div>`).join('')
      : '<p class="ins-empty">還沒有事件。額度跌破門檻、預測會提早用完、或 API 亮紅燈時會記在這裡。</p>';
  }

  function publishPredictions(list) {
    window.__quotaPredictions = Array.isArray(list) ? list : [];
    window.dispatchEvent(new CustomEvent('predictions-data', { detail: window.__quotaPredictions }));
  }
  let offline = false, reqSeq = 0;
  async function load() {
    if (new URLSearchParams(location.search).has('demo') || location.protocol === 'file:') {
      chartsEl.innerHTML = '<p class="ins-empty">示範模式不讀取個人歷史資料。請從桌面程式開啟即時儀表板查看趨勢。</p>';
      eventsEl.innerHTML = ''; return;
    }
    const seq = ++reqSeq;
    try {
      const wall = document.body.classList.contains('wall-mode');
      const r = await fetch(wall ? '/api/insights?predictions=1' : '/api/insights?days=' + days, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const json = await r.json();
      if (seq !== reqSeq) return;
      offline = false;
      publishPredictions(json.predictions);
      if (!wall && !document.body.classList.contains('wall-mode')) render(json);
    } catch {
      if (seq !== reqSeq || offline) return;
      offline = true;
      publishPredictions([]);
      chartsEl.innerHTML = '<p class="ins-empty">這一區需要桌面版在執行才有資料（歷史、預測與事件都由桌面版記錄）。</p>';
      eventsEl.innerHTML = '';
    }
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('[data-days]');
    if (!b) return;
    days = Number(b.dataset.days);
    try { localStorage.setItem('llm-insight-days', String(days)); } catch { /* 忽略 */ }
    markRange(); offline = false; load();
  });

  window.__insights = { render };     // 方便測試與自訂
  window.addEventListener('wall-change', () => { if (!document.body.classList.contains('wall-mode')) load(); });
  load();
  setInterval(() => { if (!document.hidden) load(); }, 30e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
