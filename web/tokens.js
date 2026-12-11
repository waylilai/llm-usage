// =============================================================
//  本機 token 實際用量（資料來自桌面版的 /api/tokens，讀 Claude Code／Codex 本機紀錄檔裡的數字）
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
  root.setAttribute('aria-label', '本機 token 用量');
  host.before(root);

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SRC = { claude: ['Claude', '#e8865c'], codex: ['Codex', '#2fbfa3'], gemini: ['Gemini', '#6a8cf0'], pm: ['總 PM', '#b48cff'] };
  const srcName = s => (SRC[s] || [s])[0];
  const srcColor = (s, i = 0) => (SRC[s] || [0, ['#a0a4b8', '#d1a25a', '#7aa874'][i % 3]])[1];
  const tot = b => b ? b[0] + b[1] + b[2] + b[3] : 0;
  const fmt = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
  let mode = 'all';   // all：含快取；fresh：不含快取讀取（比較接近「新消耗」）
  try { if (localStorage.getItem('llm-token-mode') === 'fresh') mode = 'fresh'; } catch { /* 忽略 */ }
  const val = b => !b ? 0 : mode === 'fresh' ? b[0] + b[1] + b[3] : tot(b);
  let last = null;

  function totalsRow(t) {
    const srcs = [...new Set([...Object.keys(t.today || {}), ...Object.keys(t.week || {})])];
    if (!srcs.length) return '';
    return `<div class="tk-totals">${srcs.map((s, i) => `<div class="tk-tot" style="--sc:${srcColor(s, i)}">
      <b>${esc(srcName(s))}</b><span>今天 <em>${fmt(val(t.today[s]))}</em></span><span>7 天 <em>${fmt(val(t.week[s]))}</em></span>
      <small>${t.today[s] ? `${t.today[s][4]} 次回覆 · 輸出 ${fmt(t.today[s][1])}` : '今天還沒用'}</small></div>`).join('')}</div>`;
  }

  function bars(days) {
    const W = 300, H = 92, L = 30, B = 16, T = 6;
    const srcs = [...new Set(days.flatMap(d => Object.keys(d.src)))];
    const max = Math.max(1, ...days.map(d => srcs.reduce((a, s) => a + val(d.src[s]), 0)));
    const bw = (W - L - 4) / days.length;
    const y = v => T + (1 - v / max) * (H - T - B);
    let out = '';
    days.forEach((d, i) => {
      let acc = 0;
      const x = L + i * bw + 1;
      srcs.forEach((s, k) => {
        const v = val(d.src[s]); if (!v) return;
        out += `<rect x="${x.toFixed(1)}" y="${y(acc + v).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(0.5, y(acc) - y(acc + v)).toFixed(1)}" fill="${srcColor(s, k)}"><title>${esc(d.date)} ${esc(srcName(s))}：${fmt(v)}</title></rect>`;
        acc += v;
      });
    });
    const md = s => s.slice(5).replace('-', '/');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="最近 ${days.length} 天每天的 token 用量">
      <line class="grid" x1="${L}" x2="${W - 2}" y1="${y(0)}" y2="${y(0)}"/><line class="grid" x1="${L}" x2="${W - 2}" y1="${y(max)}" y2="${y(max)}"/>
      <text class="ax" x="${L - 4}" y="${y(max) + 3}" text-anchor="end">${fmt(max)}</text><text class="ax" x="${L - 4}" y="${y(0) + 3}" text-anchor="end">0</text>
      ${out}
      <text class="ax" x="${L}" y="${H - 3}">${md(days[0].date)}</text><text class="ax" x="${W - 2}" y="${H - 3}" text-anchor="end">今天</text>
    </svg>`;
  }

  const usd = v => v == null || !Number.isFinite(v) ? '' : v >= 100 ? '$' + Math.round(v) : v >= 1 ? '$' + v.toFixed(2) : '$' + v.toFixed(3);
  function costLine(d) {
    const c = d.costs; if (!c) return '';
    const dev = d.devices > 1 ? ` · 已合併 ${d.devices} 台電腦` : '';
    return `<p class="ins-note" title="依公開單價換算，訂閱方案實際不是照 token 計費，不等於帳單">💲 估算花費：今天 <b>${usd(c.todayTotal) || '$0'}</b> · 本月 <b>${usd(c.month) || '$0'}</b>${dev}${(d.unpriced || []).length ? `（${esc(d.unpriced.join('、'))} 沒有單價，未計入）` : ''}</p>`;
  }

  function rateText(rate) {
    const r = rate && rate.codex;
    if (!r || !r.primary) return '';
    const p = r.primary, s = r.secondary;
    const pct = v => Math.round(Number(v && v.used_percent) || 0);
    return `<p class="ins-note">Codex 紀錄裡的額度：短期已用 ${pct(p)}%${s ? `、每週已用 ${pct(s)}%` : ''}（${esc(String(r.at || '').slice(0, 16).replace('T', ' '))}）</p>`;
  }

  function render(d) {
    last = d;
    const has = d && d.days && d.days.some(x => Object.keys(x.src).length);
    root.innerHTML = `<div class="ins-head"><h2>🔢 本機 token 用量</h2>
      <a href="replay.html" target="_blank" rel="noopener" class="tk-link" title="把最近的 AI 員工工作過程拖曳回放">🎞️ 回放</a>
      <a href="/api/report?days=7" target="_blank" rel="noopener" class="tk-link" title="最近 7 天的 AI 工作報告（Markdown，可貼到 Teams 或信件）">📝 週報</a>
      <div class="ins-range" role="group" aria-label="計算方式">
        <button data-mode="all" class="${mode === 'all' ? 'on' : ''}" title="輸入＋輸出＋快取讀寫">全部</button>
        <button data-mode="fresh" class="${mode === 'fresh' ? 'on' : ''}" title="不含快取讀取，比較接近實際新消耗">不含快取</button>
      </div></div>
      ${has ? `${totalsRow(d.totals || {})}${costLine(d)}
      <div class="tk-grid">
        <article class="ins-card"><header><b>最近 14 天</b><span>每天，依平台堆疊</span></header>${bars(d.days)}</article>
        <article class="ins-card tk-list"><header><b>7 天用最多的專案</b></header>
          ${(d.projects || []).map((p, i) => `<div><i style="background:${srcColor(p.source, i)}"></i><span>${esc(p.project)}</span><em title="${esc(usd(p.usd))}">${fmt(val(p.b))}${p.usd != null ? ' · ' + usd(p.usd) : ''}</em></div>`).join('') || '<p class="ins-empty">—</p>'}
        </article>
        <article class="ins-card tk-list"><header><b>7 天用最多的模型</b></header>
          ${(d.models || []).map(([m, b, u]) => `<div><span>${esc(m)}</span><em>${fmt(val(b))}${u != null ? ' · ' + usd(u) : ''}</em></div>`).join('') || '<p class="ins-empty">—</p>'}
        </article>
      </div>${rateText(d.rate)}
      <p class="ins-note">讀這台電腦上 Claude Code（~/.claude/projects）與 Codex（~/.codex/sessions）紀錄檔裡的數字，不讀對話內容；網頁版 claude.ai／chatgpt.com 的對話不在這裡。${d.scanning ? '正在讀取新紀錄…' : ''}</p>`
      : `<p class="ins-empty">${d && d.updated ? '這台電腦上還沒有 Claude Code 或 Codex 的用量紀錄。' : '正在讀取本機紀錄檔（第一次可能要一兩分鐘）…'}</p>`}`;
  }

  async function load() {
    if (new URLSearchParams(location.search).has('demo') || location.protocol === 'file:') {
      root.innerHTML = '<div class="ins-head"><h2>🔢 本機 token 用量</h2></div><p class="ins-empty">示範模式不讀取本機紀錄。請從桌面程式開啟即時儀表板查看。</p>';
      return;
    }
    try {
      const r = await fetch('/api/tokens', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      render(await r.json());
    } catch {
      root.innerHTML = '<div class="ins-head"><h2>🔢 本機 token 用量</h2></div><p class="ins-empty">這一區需要桌面版在執行才有資料。</p>';
    }
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    mode = b.dataset.mode;
    try { localStorage.setItem('llm-token-mode', mode); } catch { /* 忽略 */ }
    if (last) render(last);
  });
  window.__tokens = { render };
  load();
  setInterval(() => { if (!document.hidden) load(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
