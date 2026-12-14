// =============================================================
//  網頁版：API 監控燈號（依系統別分組，每列 3 格）
//  資料來自桌面程式（/api/monitors）；直接開檔案時顯示示範資料
//  每次資料更新都會發出 'monitors-data' 事件，給 3D 監控島使用
// =============================================================
(() => {
  const C = window.UsageCommon;
  const $ = s => document.querySelector(s);
  const box = $('#apiList');
  let data = [];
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

  const ago = t => {
    if (!t) return '—';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    return s < 60 ? `${s} 秒前` : s < 3600 ? `${Math.round(s / 60)} 分鐘前` : `${Math.round(s / 3600)} 小時前`;
  };

  function card(m) {
    const lv = LEVEL[m.level] || LEVEL.unknown;
    const bars = (m.recent || []).map(r =>
      `<i class="${r.ok ? '' : 'bad'}" style="--h:${r.ok ? Math.max(.25, Math.min(1, .25 + r.ms / 1200)) : 1}"
          title="${C.esc(new Date(r.t).toLocaleTimeString())}　${C.esc(r.ok ? r.ms + ' ms' : r.err)}"></i>`).join('');
    const showErr = m.last && !m.last.ok;
    return `
      <div class="api-card ${lv.cls}" data-id="${m.id}">
        <div class="api-top">
          <span class="api-light"><i></i></span>
          <div class="api-name">
            <b>${C.esc(m.name)}</b>
            <small>${C.esc(m.method)} · ${C.esc(m.host)}</small>
          </div>
          <span class="api-badge">${lv.text}</span>
        </div>
        <div class="api-count">
          <span class="num">${m.fails ?? 0}</span>
          <span class="lbl">次異常<br><em>最近 1 小時 · 共檢查 ${m.checks ?? 0} 次</em></span>
        </div>
        <div class="api-bars" aria-hidden="true">${bars || '<span class="none">尚無紀錄</span>'}</div>
        <div class="api-meta">
          <span>檢查成功率 <b>${m.uptime != null ? m.uptime + '%' : '—'}</b></span>
          <span>平均 <b>${m.avgMs != null ? m.avgMs + ' ms' : '—'}</b></span>
          <span data-ago="${m.last ? m.last.t : ''}">${ago(m.last && m.last.t)}</span>
        </div>
        ${showErr ? `<div class="api-err">最近一次：${C.esc(m.last.err)}</div>` : ''}
        <div class="api-rule">目前：${(LEVEL[m.current] || LEVEL.unknown).text}${m.stale ? "（資料過期）" : ""}${m.hourLevel ? "（已恢復，1 小時內曾有異常）" : ""} · P95 ${m.p95Ms ?? "—"} ms<br>🟡 ≥ ${m.yellowFrom} 次　🔴 &gt; ${m.redAbove} 次</div>
      </div>`;
  }

  // 系統的整體燈號 = 裡面最嚴重的那一個
  const worst = list => list.reduce((w, m) => (ORDER[m.level] ?? 5) < (ORDER[w] ?? 5) ? m.level : w, 'paused');

  function render() {
    const n = (lv, list = data) => list.filter(m => m.level === lv).length;
    $('#sideCount').innerHTML = data.length
      ? `<span class="c g">${n('green')}</span><span class="c y">${n('yellow')}</span><span class="c r">${n('red')}</span>`
      : '';
    if (!data.length) {
      box.innerHTML = `<div class="api-empty">${mode === 'server'
        ? '還沒有監控項目。<br>在桌面小工具按 🩺 逐一新增，並填上「系統別」來分組。'
        : '開著桌面程式時，從 127.0.0.1:3939 開啟就會顯示即時燈號。'}</div>`;
      return;
    }
    // 依系統別分組；有紅燈的系統排前面，組內也是紅燈優先
    const systems = [...new Set(data.map(sysOf))].map(name => {
      const list = data.filter(m => sysOf(m) === name)
        .sort((a, b) => (ORDER[a.level] ?? 5) - (ORDER[b.level] ?? 5));
      return { name, list, level: worst(list) };
    }).sort((a, b) => (ORDER[a.level] ?? 5) - (ORDER[b.level] ?? 5));

    box.innerHTML = (mode === 'demo' ? '<div class="api-demo">示範資料</div>' : '') + systems.map(s => `
      <div class="api-group lv-${(LEVEL[s.level] || LEVEL.unknown).cls}" data-system="${C.esc(s.name)}">
        <div class="api-group-head">
          <span class="api-light"><i></i></span>
          <h3>${C.esc(s.name)}</h3>
          <span class="api-group-sum">${s.list.length} 支 API</span>
          <span class="side-count">
            <span class="c g">${n('green', s.list)}</span><span class="c y">${n('yellow', s.list)}</span><span class="c r">${n('red', s.list)}</span>
          </span>
          <button class="api-goto" data-system="${C.esc(s.name)}" title="在 3D 監控島上看這個系統">🏝️ 看島</button>
        </div>
        <div class="api-grid">${s.list.map(card).join('')}</div>
      </div>`).join('');
  }

  // 「看島」→ 捲到下方 3D 監控島並選取那座島
  box.addEventListener('click', e => {
    const b = e.target.closest('.api-goto');
    if (!b) return;
    document.getElementById('islandWrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.dispatchEvent(new CustomEvent('island-focus', { detail: b.dataset.system }));
  });

  // 「幾秒前」每 5 秒更新
  setInterval(() => {
    if (document.hidden) return;
    box.querySelectorAll('[data-ago]').forEach(el => {
      el.textContent = ago(Number(el.dataset.ago) || null);
    });
  }, 5000);

  C.connectMonitors((list, m) => {
    mode = m;
    const raw = Array.isArray(list) ? list : [];
    data = C.settleLevels(raw);            // 這裡的燈號用「恢復後」的：API 連續成功 2 次就回到綠燈，不用等 1 小時
    render();
    window.__monitorsData = { list: raw, mode };   // 事件給 dashboard（要看 1 小時燈號）和 3D 島（自己再套同一個判斷）用原始資料
    window.dispatchEvent(new CustomEvent('monitors-data', { detail: window.__monitorsData }));
  });
})();
