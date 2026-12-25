// =============================================================
//  本機詞元實際用量（資料來自桌面版的 /api/tokens，讀 Claude Code／Codex／AGY 本機紀錄檔裡的數字）
//  ‧ 上方：今天／最近 7 天各平台用了多少
//  ‧ 中間：最近 14 天每天的用量（依平台堆疊）
//  ‧ 下方：最近 7 天用最多的專案與模型
//  和上面「訂閱額度」互補：額度看剩多少，這裡看實際花在哪裡。
// =============================================================
(function () {
  const host = document.getElementById('insights');
  if (!host) return;
  const root = document.createElement('section');
  root.className = 'tokens';
  root.id = 'tokens';
  root.setAttribute('aria-label', '本機詞元用量');
  host.before(root);

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SRC = { claude: ['Claude', '#e8865c'], codex: ['Codex', '#2fbfa3'], agy: ['AGY', '#9b7bf7'], gemini: ['Gemini', '#6a8cf0'] };
  const srcName = s => (SRC[s] || [s])[0];
  const srcColor = (s, i = 0) => (SRC[s] || [0, ['#a0a4b8', '#d1a25a', '#7aa874'][i % 3]])[1];
  const tot = b => b ? b[0] + b[1] + b[2] + b[3] : 0;
  const fmt = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
  let mode = 'all';   // all：含快取；fresh：不含快取讀取（比較接近「新消耗」）
  try { if (localStorage.getItem('llm-token-mode') === 'fresh') mode = 'fresh'; } catch { /* 忽略 */ }
  const val = b => !b ? 0 : mode === 'fresh' ? b[0] + b[1] + b[3] : tot(b);
  let last = null, lastHtml = '';
  let filterSrc = '', filterProj = '', editingModel = '', rescanning = false;
  const paintRoot = html => { if (lastHtml !== html) { lastHtml = html; root.innerHTML = html; } };
  const FX_TO_USD = { USD: 1, TWD: 1 / 32, EUR: 1.08, JPY: 1 / 152 };

  function totalsRow(t) {
    const srcs = [...new Set([...Object.keys(t.today || {}), ...Object.keys(t.week || {})])];
    if (!srcs.length) return '';
    return `<div class="tk-totals">${srcs.map((s, i) => {
      const active = filterSrc === s && !filterProj;
      return `<div class="tk-tot${active ? ' on' : ''}" data-filter-src="${esc(s)}" title="點一下只看 ${esc(srcName(s))} 的圖表與模型" style="--sc:${srcColor(s, i)};cursor:pointer">
      <b>${esc(srcName(s))}</b><span>今天 <em>${fmt(val(t.today[s]))}</em></span><span>7 天 <em>${fmt(val(t.week[s]))}</em></span>
      <small>${t.today[s] ? `${t.today[s][4]} 次回覆 · 輸出 ${fmt(t.today[s][1])}` : '今天還沒用'}</small></div>`;
    }).join('')}</div>`;
  }

  function bars(days) {
    const W = 300, H = 92, L = 30, B = 16, T = 6;
    const seriesOf = d => {
      if (filterProj && d.proj) {
        const src = filterProj.split('\u0000')[0];
        return d.proj[filterProj] ? [[src, d.proj[filterProj]]] : [];
      }
      if (filterSrc) return d.src[filterSrc] ? [[filterSrc, d.src[filterSrc]]] : [];
      return Object.entries(d.src || {});
    };
    const max = Math.max(1, ...days.map(d => seriesOf(d).reduce((a, [, b]) => a + val(b), 0)));
    const bw = (W - L - 4) / days.length;
    const y = v => T + (1 - v / max) * (H - T - B);
    let out = '';
    days.forEach((d, i) => {
      let acc = 0;
      const x = L + i * bw + 1;
      seriesOf(d).forEach(([s, b], k) => {
        const v = val(b); if (!v) return;
        out += `<rect x="${x.toFixed(1)}" y="${y(acc + v).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(0.5, y(acc) - y(acc + v)).toFixed(1)}" fill="${srcColor(s, k)}"><title>${esc(d.date)} ${esc(srcName(s))}：${fmt(v)}</title></rect>`;
        acc += v;
      });
    });
    const md = s => s.slice(5).replace('-', '/');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="最近 ${days.length} 天每天的詞元用量">
      <line class="grid" x1="${L}" x2="${W - 2}" y1="${y(0)}" y2="${y(0)}"/><line class="grid" x1="${L}" x2="${W - 2}" y1="${y(max)}" y2="${y(max)}"/>
      <text class="ax" x="${L - 4}" y="${y(max) + 3}" text-anchor="end">${fmt(max)}</text><text class="ax" x="${L - 4}" y="${y(0) + 3}" text-anchor="end">0</text>
      ${out}
      <text class="ax" x="${L}" y="${H - 3}">${md(days[0].date)}</text><text class="ax" x="${W - 2}" y="${H - 3}" text-anchor="end">今天</text>
    </svg>`;
  }

  const usd = v => v == null || !Number.isFinite(v) ? '' : v >= 100 ? '$' + Math.round(v) : v >= 1 ? '$' + v.toFixed(2) : '$' + v.toFixed(3);

  function cacheAndRoiStrip(d) {
    const tWeek = (d.totals && d.totals.week) || {};
    let inp = 0, cr = 0;
    if (filterProj) {
      const hit = (d.projects || []).find(p => (p.key || (p.source + '\u0000' + p.project)) === filterProj);
      if (hit && hit.b) { inp = hit.b[0] || 0; cr = hit.b[2] || 0; }
    } else {
      for (const [s, b] of Object.entries(tWeek)) {
        if (filterSrc && s !== filterSrc) continue;
        inp += b[0] || 0; cr += b[2] || 0;
      }
    }
    const chips = [];
    if (inp + cr > 0 && cr > 0) {
      const hitPct = Math.round(cr / (inp + cr) * 1000) / 10;
      const saved = !filterSrc && !filterProj && d.costs && d.costs.cacheSavedWeek > 0 ? ` · 約省下 <b>${usd(d.costs.cacheSavedWeek)}</b>` : '';
      chips.push(`<span class="tk-badge cache" title="快取讀取佔總輸入比例（提示快取命中率）">⚡ 7 天快取命中 <b>${hitPct}%</b>（讀 ${fmt(cr)}）${saved}</span>`);
    }
    const accts = Array.isArray(window.__usageData) ? window.__usageData : [];
    const subUsd = accts.reduce((sum, a) => sum + (Number(a && a.monthlyCost) || 0) * (FX_TO_USD[a && a.currency] || FX_TO_USD.TWD), 0);
    const monthApi = d.costs && Number(d.costs.month) || 0;
    if (subUsd > 0 && monthApi > 0) {
      const roi = Math.round((monthApi / subUsd) * 10) / 10;
      chips.push(`<span class="tk-badge roi" title="本月本機詞元等值公開 API 單價 ÷ 帳號設定的每月訂閱費">💎 本月等值 <b>${usd(monthApi)}</b>／月費約 ${usd(subUsd)}（<b>${roi}× 回本</b>）</span>`);
    }
    return chips.length ? `<div class="tk-badges">${chips.join('')}</div>` : '';
  }

  function priceEditorHtml() {
    if (!editingModel) return '';
    const cur = (window.__widgetSettings && window.__widgetSettings.prices && window.__widgetSettings.prices[editingModel]) || [];
    return `<form class="tk-price-form" id="tkPriceForm">
      <b>設定模型單價（USD／百萬詞元）</b>
      <div class="tk-pf-row">
        <label>模型關鍵字<input name="model" value="${esc(editingModel)}" maxlength="60" required></label>
        <label>輸入<input name="inP" type="number" min="0" step="0.01" value="${cur[0] ?? 1.25}" required></label>
        <label>輸出<input name="outP" type="number" min="0" step="0.01" value="${cur[1] ?? 10}" required></label>
        <label>快取讀<input name="crP" type="number" min="0" step="0.01" value="${cur[2] ?? 0.3}"></label>
      </div>
      <div class="tk-pf-acts">
        <button type="submit" class="pri">儲存單價</button>
        ${cur.length ? '<button type="button" data-price-del="1">恢復預設</button>' : ''}
        <button type="button" data-price-cancel="1">取消</button>
      </div>
    </form>`;
  }

  function costLine(d) {
    const c = d.costs; if (!c) return '';
    const unp = (d.unpriced || []).map(m => `<button type="button" class="tk-unp" data-price-model="${esc(m)}" title="點擊為 ${esc(m)} 設定單價">${esc(m)} ✎</button>`).join('、');
    return `<p class="ins-note" title="依公開單價換算，訂閱方案實際不是照詞元計費，不等於帳單">估算花費：今天 <b>${usd(c.todayTotal) || '$0'}</b> · 本月 <b>${usd(c.month) || '$0'}</b>${unp ? `（${unp} 沒有單價，點名稱可設定）` : ` · <button type="button" class="tk-unp" data-price-model="custom-model">自訂模型單價 ✎</button>`}</p>${priceEditorHtml()}`;
  }

  function rateText(rate) {
    const r = rate && rate.codex;
    if (!r || !r.primary) return '';
    const p = r.primary, s = r.secondary;
    const pct = v => Math.round(Number(v && v.used_percent) || 0);
    return `<p class="ins-note">Codex 紀錄裡的額度：短期已用 ${pct(p)}%${s ? `、每週已用 ${pct(s)}%` : ''}（${esc(String(r.at || '').slice(0, 16).replace('T', ' '))}）</p>`;
  }

  function filteredModels(d) {
    const list = d.models || [];
    if (!filterSrc && !filterProj) return list.slice(0, 8);
    const out = [];
    for (const [m, , fullUsd, bySrc, byProj] of list) {
      const b = filterProj ? (byProj && byProj[filterProj]) : (bySrc && bySrc[filterSrc]);
      if (b && tot(b) > 0) out.push([m, b, !filterSrc && !filterProj ? fullUsd : null]);
    }
    return out.sort((a, b) => val(b[1]) - val(a[1])).slice(0, 8);
  }

  function render(d) {
    last = d;
    if (document.body.classList.contains('wall-mode')) return;
    if (editingModel && root.contains(document.activeElement) && document.activeElement.closest('#tkPriceForm')) return;
    const has = d && d.days && d.days.some(x => Object.keys(x.src).length);
    const filterLabel = filterProj
      ? `${srcName(filterProj.split('\u0000')[0])} · ${filterProj.split('\u0000')[1]}`
      : filterSrc ? srcName(filterSrc) : '';
    const projects = (d && d.projects || []).filter(p => !filterSrc || p.source === filterSrc).slice(0, 8);
    const models = has ? filteredModels(d) : [];
    paintRoot(`<div class="ins-head"><h2>本機詞元用量</h2>
      <button type="button" class="tk-link tk-scan" data-act="scan" ${rescanning ? 'disabled' : ''} title="立即重新掃描本機 Claude／Codex／AGY 紀錄檔">${rescanning ? '掃描中…' : '🔄 重掃'}</button>
      <a href="replay.html" target="_blank" rel="noopener" class="tk-link" title="把最近的 AI 員工工作過程拖曳回放">回放</a>
      <a href="/api/report?days=7" target="_blank" rel="noopener" class="tk-link" title="最近 7 天的 AI 工作報告（Markdown，可貼到 Teams 或信件）">週報</a>
      <div class="ins-range" role="group" aria-label="計算方式">
        <button data-mode="all" class="${mode === 'all' ? 'on' : ''}" title="輸入＋輸出＋快取讀寫">全部</button>
        <button data-mode="fresh" class="${mode === 'fresh' ? 'on' : ''}" title="不含快取讀取，比較接近實際新消耗">不含快取</button>
      </div></div>
      ${filterLabel ? `<div class="tk-filter-bar"><span>篩選中：<b>${esc(filterLabel)}</b></span><button type="button" data-clear-filter="1">✕ 顯示全部</button></div>` : ''}
      ${has ? `${totalsRow(d.totals || {})}${cacheAndRoiStrip(d)}${costLine(d)}
      <div class="tk-grid">
        <article class="ins-card"><header><b>最近 14 天</b><span>${filterLabel ? esc(filterLabel) : '每天，依平台堆疊'}</span></header>${bars(d.days)}</article>
        <article class="ins-card tk-list"><header><b>7 天用最多的專案</b><span>點選可篩選</span></header>
          ${projects.map((p, i) => {
            const pk = p.key || (p.source + '\u0000' + p.project);
            const on = filterProj === pk;
            return `<div class="tk-proj-row${on ? ' on' : ''}" data-filter-proj="${esc(pk)}" style="cursor:pointer" title="點一下只看「${esc(p.project)}」"><i style="background:${srcColor(p.source, i)}"></i><span>${esc(p.project)}</span><em title="${esc(usd(p.usd))}">${fmt(val(p.b))}${p.usd != null ? ' · ' + usd(p.usd) : ''}</em></div>`;
          }).join('') || '<p class="ins-empty">—</p>'}
        </article>
        <article class="ins-card tk-list"><header><b>7 天用最多的模型</b></header>
          ${models.map(([m, b, u]) => `<div data-price-model="${esc(m)}" style="cursor:pointer" title="點一下可覆寫 ${esc(m)} 單價"><span>${esc(m)}</span><em>${fmt(val(b))}${u != null ? ' · ' + usd(u) : ''}</em></div>`).join('') || '<p class="ins-empty">—</p>'}
        </article>
      </div>${rateText(d.rate)}
      <p class="ins-note">讀這台電腦上 Claude Code（~/.claude/projects）、Codex（~/.codex/sessions）與 AGY（~/.gemini/antigravity*/brain）紀錄檔裡的數字，不讀對話內容；網頁版 claude.ai／chatgpt.com 的對話不在這裡。${d.scanning ? '正在讀取新紀錄…' : ''}</p>`
      : `<p class="ins-empty">${d && d.updated ? '這台電腦上還沒有 Claude Code、Codex 或 AGY 的用量紀錄。' : '正在讀取本機紀錄檔（第一次可能要一兩分鐘）…'}</p>`}`);
  }

  async function load() {
    if (document.body.classList.contains('wall-mode')) return;
    if (new URLSearchParams(location.search).has('demo') || location.protocol === 'file:') {
      paintRoot('<div class="ins-head"><h2>本機詞元用量</h2></div><p class="ins-empty">示範模式不讀取本機紀錄。請從桌面程式開啟即時儀表板查看。</p>');
      return;
    }
    try {
      const r = await fetch('/api/tokens', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      render(await r.json());
    } catch {
      paintRoot('<div class="ins-head"><h2>本機詞元用量</h2></div><p class="ins-empty">這一區需要桌面版在執行才有資料。</p>');
    }
  }
  async function saveModelPrice(model, prices) {
    try {
      const r = await fetch('/api/model-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-widget-action': 'model-price' },
        body: JSON.stringify({ model, prices })
      });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      if (j.settings) window.__widgetSettings = j.settings;
      editingModel = '';
      if (j.summary) render(j.summary); else await load();
    } catch { /* 桌面版未連線 */ }
  }

  root.addEventListener('click', async e => {
    const mBtn = e.target.closest('[data-mode]');
    if (mBtn) {
      mode = mBtn.dataset.mode;
      try { localStorage.setItem('llm-token-mode', mode); } catch { /* 忽略 */ }
      if (last) render(last);
      return;
    }
    const scanBtn = e.target.closest('[data-act="scan"]');
    if (scanBtn && !rescanning) {
      rescanning = true;
      if (last) render(last);
      try {
        const r = await fetch('/api/tokens/scan', { method: 'POST', headers: { 'x-widget-action': 'token-scan' } });
        if (r.ok) { rescanning = false; render(await r.json()); return; }
      } catch { /* 桌面版未連線 */ }
      rescanning = false;
      if (last) render(last);
      return;
    }
    const srcCard = e.target.closest('[data-filter-src]');
    if (srcCard) {
      const s = srcCard.dataset.filterSrc;
      filterProj = '';
      filterSrc = filterSrc === s ? '' : s;
      if (last) render(last);
      return;
    }
    const projRow = e.target.closest('[data-filter-proj]');
    if (projRow) {
      const pk = projRow.dataset.filterProj;
      filterProj = filterProj === pk ? '' : pk;
      filterSrc = filterProj ? pk.split('\u0000')[0] : '';
      if (last) render(last);
      return;
    }
    if (e.target.closest('[data-clear-filter]')) {
      filterSrc = ''; filterProj = '';
      if (last) render(last);
      return;
    }
    const pModel = e.target.closest('[data-price-model]');
    if (pModel) {
      const m = pModel.dataset.priceModel;
      editingModel = editingModel === m ? '' : (m === 'custom-model' ? '' || 'gemini-' : m);
      if (last) render(last);
      return;
    }
    if (e.target.closest('[data-price-cancel]')) {
      editingModel = '';
      if (last) render(last);
      return;
    }
    if (e.target.closest('[data-price-del]') && editingModel) {
      await saveModelPrice(editingModel, null);
    }
  });

  root.addEventListener('submit', async e => {
    const form = e.target.closest('#tkPriceForm');
    if (!form) return;
    e.preventDefault();
    const fd = new FormData(form);
    const model = String(fd.get('model') || '').trim();
    if (!model) return;
    const prices = [Number(fd.get('inP')) || 0, Number(fd.get('outP')) || 0, Number(fd.get('crP')) || 0, 0];
    await saveModelPrice(model, prices);
  });

  window.addEventListener('sse-tokens', e => { if (e.detail) render(e.detail); });
  window.addEventListener('usage-data', () => { if (last) render(last); });
  window.addEventListener('wall-change', () => { if (!document.body.classList.contains('wall-mode')) load(); });
  window.__tokens = { render, rescan: () => root.querySelector('[data-act="scan"]')?.click() };
  load();
  setInterval(() => { if (!document.hidden && !window.__sseLive) load(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
