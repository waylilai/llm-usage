// =============================================================
//  AI 工作回放：讀 /api/agent-log（桌面版把 hooks 事件存成的日誌），畫成每個工作階段一條時間軸，可拖曳、可播放
//  顏色＝工具類別（和 3D 島上機器人的光環同一套）：寫檔藍、跑指令橘、讀檔青…
// =============================================================
(function () {
  const $ = id => document.getElementById(id);
  const COLORS = { edit: '#4aa3ff', bash: '#ff9f43', read: '#34d1d1', search: '#7bd88f', web: '#b48cff', agent: '#ff6ad5', task: '#ffd166', mcp: '#9aa5ff', other: '#8f99b3', thinking: '#5b6489', waiting: '#f59e0b' };
  const SRC = { claude: 'Claude', codex: 'Codex', agy: 'AGY', gemini: 'Gemini' };
  const NAMES = { edit: '修改檔案', bash: '執行指令', read: '讀資料', search: '搜尋', web: '上網', agent: '小幫手', task: '整理待辦', mcp: '外部工具', other: '其他工具', thinking: '思考中', waiting: '等你回應' };
  const GAP = 10 * 60e3;                 // 兩個事件間隔超過 10 分鐘，不當成一直在忙
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const clock = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

  let lanes = [], t0 = 0, t1 = 1, cursor = 0, timer = null;

  // 事件 → 區段：{ from, to, kind }；idle／end 之後沒有區段
  function segmentsOf(events) {
    const segs = [];
    for (let i = 0; i < events.length; i++) {
      const e = events[i], next = events[i + 1];
      let kind = null;
      if (e.e === 'tool') kind = e.k || 'other';
      else if (e.e === 'prompt') kind = 'thinking';
      else if (e.e === 'waiting') kind = 'waiting';
      else if (e.e === 'tool_done' || e.e === 'subagent_start' || e.e === 'subagent_end') kind = i && segs.length ? segs[segs.length - 1].kind : 'thinking';
      if (!kind) continue;
      const to = next ? Math.min(next.t, e.t + GAP) : e.t + 30e3;
      const last = segs[segs.length - 1];
      if (last && last.kind === kind && e.t - last.to < 2000) last.to = Math.max(last.to, to); else segs.push({ from: e.t, to, kind });
    }
    return segs;
  }

  function build(events) {
    const by = new Map();
    for (const e of events) { if (!by.has(e.id)) by.set(e.id, []); by.get(e.id).push(e); }
    lanes = [...by.entries()].map(([id, list]) => ({
      id, project: list[0].p || '任務', source: list[0].s || 'ai', events: list, segs: segmentsOf(list),
      tools: list.filter(x => x.e === 'tool').length, start: list[0].t, end: list[list.length - 1].t
    })).sort((a, b) => a.start - b.start);
    t0 = events.length ? events[0].t : 0; t1 = events.length ? Math.max(events[events.length - 1].t, t0 + 1) : 1;
    cursor = t0;
    $('legend').innerHTML = Object.keys(NAMES).map(k => `<span><i style="background:${COLORS[k]}"></i>${NAMES[k]}</span>`).join('');
    const box = $('lanes');
    if (!lanes.length) { box.innerHTML = '<p class="empty">這段時間沒有 AI 員工事件。需要先在桌面版系統匣安裝「AI 員工即時事件（Claude Code／Codex／AGY）」，之後新開的對話才會被記錄。</p>'; draw(); return; }
    box.innerHTML = lanes.map((l, i) => `<section class="lane"><header><b>${esc(SRC[l.source] || l.source)} · ${esc(l.project)}</b><span id="st${i}"></span></header><canvas id="cv${i}" height="34"></canvas></section>`).join('');
    draw();
  }

  function stateAt(l, t) {
    let cur = null;
    for (const s of l.segs) { if (s.from <= t && t <= s.to) cur = s; else if (s.from > t) break; }
    if (cur) return `${NAMES[cur.kind] || cur.kind}`;
    return t < l.start ? '尚未上班' : t > l.end + 30e3 ? '已下班' : '休息中';
  }

  function draw() {
    $('scrub').value = String(Math.round((cursor - t0) / (t1 - t0) * 1000));
    $('clock').textContent = lanes.length ? clock(cursor) : '—';
    lanes.forEach((l, i) => {
      const cv = $('cv' + i); if (!cv) return;
      const w = cv.clientWidth * (window.devicePixelRatio || 1), h = 34 * (window.devicePixelRatio || 1);
      if (cv.width !== w) cv.width = w; cv.height = h;
      const g = cv.getContext('2d'); g.clearRect(0, 0, w, h);
      const x = t => (t - t0) / (t1 - t0) * w;
      for (const s of l.segs) { g.fillStyle = COLORS[s.kind] || COLORS.other; g.fillRect(x(s.from), 6, Math.max(1.5, x(s.to) - x(s.from)), h - 12); }
      g.fillStyle = '#ffffffcc'; g.fillRect(Math.round(x(cursor)) - 1, 0, 2, h);
      $('st' + i).textContent = `${stateAt(l, cursor)} · 工具 ${l.tools} 次`;
    });
  }

  function stop() { if (timer) { clearInterval(timer); timer = null; } $('play').textContent = '▶ 播放'; }
  function play() {
    if (timer) return stop();
    if (cursor >= t1) cursor = t0;
    $('play').textContent = '⏸ 暫停';
    let last = performance.now();
    timer = setInterval(() => {
      const now = performance.now(), dt = now - last; last = now;
      cursor = Math.min(t1, cursor + dt * Number($('speed').value));
      draw(); if (cursor >= t1) stop();
    }, 100);
  }

  async function load() {
    stop();
    try {
      const r = await fetch('/api/agent-log?hours=' + encodeURIComponent($('range').value), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      build((await r.json()).events || []);
    } catch { $('lanes').innerHTML = '<p class="empty">連不上桌面版。請先開啟 LLM 能量站，再重新整理這一頁。</p>'; }
  }
  $('range').onchange = load;
  $('play').onclick = play;
  $('scrub').oninput = e => { stop(); cursor = t0 + (t1 - t0) * Number(e.target.value) / 1000; draw(); };
  window.addEventListener('resize', draw);
  load();
})();
