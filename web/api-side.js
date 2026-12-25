// =============================================================
//  網頁版：API 監控燈號（每個系統（島）一張卡片）
//  資料來自桌面程式（/api/monitors）；直接開檔案時顯示示範資料
//  每次資料更新都會發出 'monitors-data' 事件，給 3D 監控島使用
// =============================================================
(() => {
  const C = window.UsageCommon;
  const $ = s => document.querySelector(s);
  const box = $('#apiList');
  let data = [], all = [], activeIds = null, filterKey = '';
  window.addEventListener('monitor-filter', e => {
    const key = JSON.stringify(e.detail);
    if (key === filterKey && activeIds !== null) return;
    filterKey = key;
    activeIds = new Set(e.detail);
    data = all.filter(m => activeIds.has(m.id));
    render();
  });
  let mode = 'demo';

  const LEVEL = {
    green: { text: '正常', cls: 'g' },
    yellow: { text: '注意', cls: 'y' },
    red: { text: '異常', cls: 'r' },
    unknown: { text: '等待檢查', cls: 'u' },
    paused: { text: '已暫停', cls: 'p' }
  };
  const ORDER = { red: 0, yellow: 1, green: 2, unknown: 3, paused: 4 };
  const sysOf = m => m.system || '未分類';

  const CAP = 6;   // 每座島最多畫 6 支 API（和 3D 島一致）；超過的仍在監控

  const checkingIds = new Set();
  // 島卡片裡的一列 API（class 也帶 api-card，儀表板的篩選才找得到）
  function row(m) {
    const lv = LEVEL[m.level] || LEVEL.unknown;
    const showErr = m.last && !m.last.ok;
    const busy = checkingIds.has(m.id);
    const checkBtn = mode === 'server'
      ? `<button type="button" class="api-recheck-mini" data-check-id="${C.esc(m.id)}" ${busy ? 'disabled' : ''} title="立即重測此 API">${busy ? '…' : '↻'}</button>`
      : '';
    return `
      <div class="api-card api-row ${lv.cls}" data-id="${C.esc(m.id)}" title="${C.esc(m.method)} · ${C.esc(m.host)} · 注意 ≥ ${m.yellowFrom} 次 · 異常 > ${m.redAbove} 次">
        <span class="api-light"><i></i></span>
        <span class="api-name"><b>${C.esc(m.name)}</b>${showErr ? `<small class="err">${C.esc(m.last.err)}</small>` : `<small>${C.esc(m.method)} · ${C.esc(m.host)}</small>`}</span>
        <span class="api-row-stat">${m.fails ?? 0} 異常<br><em>成功率 ${m.uptime != null ? m.uptime + '%' : '—'}</em></span>
        <span class="api-badge">${lv.text}</span>
        ${checkBtn}
      </div>`;
  }

  // 系統的整體燈號 = 裡面最嚴重的那一個
  const worst = list => list.reduce((w, m) => (ORDER[m.level] ?? 5) < (ORDER[w] ?? 5) ? m.level : w, 'paused');

  let lastCountHtml = '', lastBoxHtml = '';
  const paintCount = html => { if (lastCountHtml !== html) { lastCountHtml = html; $('#sideCount').innerHTML = html; } };
  const paintBox = html => { if (lastBoxHtml !== html) { lastBoxHtml = html; box.innerHTML = html; } };

  function render() {
    if (document.body.classList.contains('wall-mode')) return;
    const n = (lv, list = data) => list.filter(m => m.level === lv).length;
    paintCount(data.length
      ? `<span class="c g">${n('green')}</span><span class="c y">${n('yellow')}</span><span class="c r">${n('red')}</span>`
      : '');
    if (all.length && !data.length) {
      paintBox('<div class="api-empty">沒有符合的監控</div>');
      return;
    }
    if (!data.length) {
      paintBox(`<div class="api-empty">${mode === 'server'
        ? '還沒有監控項目。<br>請從「偏好設定」開啟 API 監控設定。'
        : '開著桌面程式時，從 127.0.0.1:3939 開啟就會顯示即時燈號。'}</div>`);
      return;
    }
    // 依系統別分組；有紅燈的系統排前面，組內也是紅燈優先
    const systems = [...new Set(data.map(sysOf))].map(name => {
      const list = data.filter(m => sysOf(m) === name)
        .sort((a, b) => (ORDER[a.level] ?? 5) - (ORDER[b.level] ?? 5));
      return { name, list, level: worst(list) };
    }).sort((a, b) => (ORDER[a.level] ?? 5) - (ORDER[b.level] ?? 5));

    paintBox('<div class="isle-grid">' + systems.map(s => {
      const cls = (LEVEL[s.level] || LEVEL.unknown).cls;
      const raw = all.filter(m => sysOf(m) === s.name);
      const shown = s.list, hidden = Math.max(0, raw.length - CAP);
      const ups = s.list.filter(m => m.uptime != null).map(m => m.uptime);
      const up = ups.length ? Math.round(ups.reduce((x, y) => x + y, 0) / ups.length * 10) / 10 + '%' : '—';
      const p95 = Math.max(0, ...s.list.map(m => m.p95Ms || 0));
      const bad = n('red', s.list) + n('yellow', s.list);
      return `
      <article class="isle-card lv-${cls}" data-system="${C.esc(s.name)}">
        <header class="isle-head">
          <span class="api-light"><i></i></span>
          <h3>${C.esc(s.name)}</h3>
          <span class="api-badge">${(LEVEL[s.level] || LEVEL.unknown).text}</span>
        </header>
        <div class="isle-stats">
          <div><span class="num">${bad}</span><span class="lbl">需注意<br><em>共 ${s.list.length} 支 API</em></span></div>
          <div><span class="num sm">${up}</span><span class="lbl">平均成功率</span></div>
          <div><span class="num sm">${p95 ? p95 + ' ms' : '—'}</span><span class="lbl">最慢 P95</span></div>
        </div>
        <span class="side-count">
          <span class="c g" title="正常">${n('green', s.list)}</span><span class="c y" title="注意">${n('yellow', s.list)}</span><span class="c r" title="異常">${n('red', s.list)}</span>
        </span>
        <div class="isle-rows">${shown.map(row).join('')}</div>
        ${hidden > 0 ? `<div class="isle-more">+${hidden} 支未畫在島上，仍在監控</div>` : ''}
        <button class="api-goto" data-system="${C.esc(s.name)}" title="在 3D 監控島上看這個系統">定位場景 ↗</button>
      </article>`;
    }).join('') + '</div>');
  }

  window.addEventListener('wall-change', () => { if (!document.body.classList.contains('wall-mode')) render(); });

  // 定位到對應的 3D 場景，或單支 API 立即重測
  box.addEventListener('click', async e => {
    const chk = e.target.closest('button[data-check-id]');
    if (chk && !chk.disabled) {
      e.stopPropagation();
      const id = chk.dataset.checkId;
      checkingIds.add(id); render();
      try {
        const r = await fetch('/api/monitor-check?id=' + encodeURIComponent(id), { method: 'POST', headers: { 'x-widget-action': 'monitor-check' } });
        if (r.ok) {
          const j = await r.json();
          if (Array.isArray(j.list)) window.dispatchEvent(new CustomEvent('sse-monitors', { detail: j.list }));
        }
      } catch { /* 桌面版未連線 */ }
      finally { checkingIds.delete(id); render(); }
      return;
    }
    const b = e.target.closest('.api-goto');
    if (!b) return;
    document.getElementById('islandWrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.dispatchEvent(new CustomEvent('island-focus', { detail: b.dataset.system }));
  });

  C.connectMonitors((list, m) => {
    mode = m;
    const raw = Array.isArray(list) ? list : [];
    all = C.settleLevels(raw);            // 這裡的燈號用「恢復後」的：API 達到設定的連續成功次數就回到綠燈，不用等 1 小時
    filterKey = '';
    window.__monitorsData = { list: raw, mode };   // 事件給 dashboard（要看 1 小時燈號）和 3D 島（自己再套同一個判斷）用原始資料
    window.dispatchEvent(new CustomEvent('monitors-data', { detail: window.__monitorsData }));
    // 若 dashboard 尚未同步套用篩選，保留目前篩選結果或全部顯示，避免每 15 秒閃現未篩選列表
    if (filterKey === '' && !document.body.classList.contains('wall-mode')) {
      data = activeIds ? all.filter(x => activeIds.has(x.id)) : all;
      render();
    }
  });
})();
