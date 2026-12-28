// =============================================================
//  全域命令面板（Ctrl+K／Cmd+K／點頂部「⌘K 快速指令」按鈕）
//  可秒搜並執行：切換 3D 場景、切換額度主題、切換居家配色、定位 AI 員工、定位／重測 API、重抓額度、重掃 Token、開啟回放或週報
// =============================================================
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dlg = document.createElement('dialog');
  dlg.className = 'cmdk-dialog';
  dlg.id = 'cmdkDialog';
  dlg.innerHTML = `
    <div class="cmdk-box">
      <div class="cmdk-head">
        <span class="cmdk-mag">⌘</span>
        <input id="cmdkInput" type="search" autocomplete="off" spellcheck="false" placeholder="輸入指令、API 名稱、AI 員工、場景或配色…">
        <kbd>Esc</kbd>
      </div>
      <div id="cmdkList" class="cmdk-list" role="listbox"></div>
      <footer class="cmdk-foot"><span>↑↓ 選擇 · Enter 執行 · Esc 關閉</span><span>快捷鍵 Ctrl+K 或 /</span></footer>
    </div>`;
  document.body.append(dlg);

  const inp = dlg.querySelector('#cmdkInput');
  const listEl = dlg.querySelector('#cmdkList');
  let items = [], activeIdx = 0;

  function collectItems() {
    const out = [];
    out.push({ group: '快速操作', icon: '▣', title: '開啟全站常駐看板', kw: 'wall monitor 常駐 看板 全螢幕', run: () => document.getElementById('wallMode')?.click() });
    out.push({ group: '快速操作', icon: '📐', title: '看板版面與遠距字體設定', sub: '調整區塊顯隱、欄位順序與 100%/125%/150% 字體', kw: 'wall layout font scale 看板 版面 遠距 字體 排序', run: () => { if (!document.body.classList.contains('wall-mode')) document.getElementById('wallMode')?.click(); window.__wallLayout?.open?.(); } });
    out.push({ group: '戰情室指揮', icon: '🕸️', title: '放大檢視關聯拓撲', sub: '縮放、拖曳，或直接拉線設定關聯', kw: 'topology map zoom 拓撲 關聯 放大 全圖', run: () => window.__topology?.openBig() });
    out.push({ group: '戰情室指揮', icon: '🔗', title: '系統關聯拓撲設定', sub: '設定系統之間的依賴，推算故障影響範圍', kw: 'topology dependency 拓撲 關聯 依賴 影響', run: () => { if (!document.body.classList.contains('wall-mode')) document.getElementById('wallMode')?.click(); window.__topology?.open(); } });
    out.push({ group: '戰情室指揮', icon: '🎬', title: '切換戰情室自動巡檢劇本（Playlist）', sub: '快捷鍵 P · 自動輪播系統態勢／關聯拓撲／額度分布／熱力重置', kw: 'playlist tour auto 輪播 巡檢 戰情室', run: () => document.getElementById('railPlaylist')?.click() });
    out.push({ group: '戰情室指揮', icon: '🌙', title: '切換深夜護眼暗光模式', sub: '快捷鍵 N · 柔和低藍光並保留異常高對比', kw: 'night dim oled 護眼 暗光 夜間', run: () => document.getElementById('railNight')?.click() });
    out.push({ group: '戰情室指揮', icon: '🔔', title: '切換分級告警提示音', sub: '快捷鍵 M · 異常／待批准／額度回血音效', kw: 'sound audio mute chime 音效 提醒音 靜音', run: () => document.getElementById('railSound')?.click() });
    out.push({ group: '戰情室指揮', icon: '📤', title: '匯出戰情室報表／PNG 快照', sub: 'Markdown 週報、CSV 或高清 PNG 快照', kw: 'export report png csv markdown 匯出 快照 報表', run: () => document.getElementById('railExport')?.click() });
    out.push({ group: '戰情室指揮', icon: '⌨️', title: '檢視戰情室鍵盤快捷鍵', sub: '快捷鍵 ?', kw: 'shortcut keys help 快捷鍵 說明', run: () => window.WarRoomUX?.openHelp?.() });
    out.push({ group: '快速操作', icon: '🩺', title: '開啟自我健康與省電儀表板', sub: '檢視記憶體／CPU／快取、一鍵釋放記憶體與省電模式', kw: 'health memory ram cpu eco 自我健康 記憶體 省電 釋放', run: () => window.__selfHealth?.open?.() });
    out.push({ group: '快速操作', icon: '🌿', title: '切換省電模式', sub: '降頻自動輪詢並暫停 3D 動畫', kw: 'eco power save 省電 降頻', run: () => window.__selfHealth?.toggleEco?.() });
    // 1. 常用快捷動作
    out.push(
      { group: '快速操作', icon: '🗳️', title: '開啟待決策匣', sub: '快捷鍵 I', kw: 'inbox decision 決策 核准 批准 待決策 卡住', run: () => window.__inbox?.open('todo') },
      { group: '快速操作', icon: '📒', title: '查詢決策紀錄', kw: 'decision log history 決策 紀錄 歷史 理由', run: () => window.__inbox?.open('log') },
      { group: '快速操作', icon: '🔄', title: '立即重抓所有訂閱額度', kw: 'refresh reload 重新整理 額度', run: () => document.getElementById('btnRefresh')?.click() },
      { group: '快速操作', icon: '⚡', title: '立即重掃本機詞元用量（Claude／Codex／AGY）', kw: 'token scan 重掃 統計 agy', run: () => window.__tokens?.rescan?.() },
      { group: '快速操作', icon: '🔍', title: '一鍵自動偵測本機 AI 帳號', kw: 'detect account 偵測 帳號 agy gemini', run: () => document.getElementById('prefDetect')?.click() },
      { group: '快速操作', icon: '📋', title: '切換 精簡表格／3D 儀表板', kw: 'simple table 精簡 表格 3d', run: () => document.getElementById('viewMode')?.click() },
      { group: '快速操作', icon: '🎬', title: '開啟 AI 員工工作回放', kw: 'replay 回放 時間軸', run: () => window.open('replay.html', '_blank', 'noopener') },
      { group: '快速操作', icon: '📝', title: '開啟最近 7 天 AI 工作週報（Markdown）', kw: 'report weekly 週報 報告', run: () => window.open('/api/report?days=7', '_blank', 'noopener') }
    );

    // 2. AI 員工（等待回應優先排最前）
    const agents = (window.__agentsData && window.__agentsData.agents) || [];
    for (const a of agents) {
      const wait = a.state === 'waiting';
      const badge = wait ? '🔴 等你回應' : a.state === 'idle' ? '⚪ 休息中' : '🟢 工作中';
      out.push({
        group: 'AI 員工定位',
        icon: wait ? '🙋' : '🤖',
        title: `${a.source.toUpperCase()} · ${a.project}`,
        sub: `${badge}${a.tool ? ' · ' + window.DecisionText.tool(a.tool) : ''}`,
        kw: `agent ai 員工 ${a.source} ${a.project} ${a.state}`,
        priority: wait ? -10 : 0,
        run: () => {
          document.getElementById('islandWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.__islandActions?.select?.({ type: 'agent', id: a.id });
        }
      });
      if (!window.__agentsData?.demo) {
        out.push({
          group: 'AI 員工定位',
          icon: '⌨️',
          title: `切回／續接「${a.project}」的對話終端機（${a.source.toUpperCase()}）`,
          sub: '直接跳到該 Session 正在執行的視窗；若已關閉則自動以 --resume 續接',
          kw: `terminal session resume 終端機 對話 視窗 ${a.source} ${a.project}`,
          priority: wait ? -9.5 : 0.8,
          run: () => {
            fetch('/api/agent-open?id=' + encodeURIComponent(a.id) + '&target=terminal', { method: 'POST', headers: { 'x-widget-action': 'open-agent' } }).catch(() => {});
          }
        });
        out.push({
          group: 'AI 員工定位',
          icon: '💻',
          title: `以 VS Code 開啟「${a.project}」（${a.source.toUpperCase()}）`,
          sub: '一鍵切換至該 AI 員工所在的本機專案視窗',
          kw: `vscode code open 開啟 專案 ${a.source} ${a.project}`,
          priority: wait ? -9 : 1,
          run: () => {
            fetch('/api/agent-open?id=' + encodeURIComponent(a.id) + '&target=vscode', { method: 'POST', headers: { 'x-widget-action': 'open-agent' } }).catch(() => {});
          }
        });
      }
    }

    // 3. 3D 場景與視角
    const ia = window.__islandActions;
    if (ia && ia.scenes) {
      for (const sc of ia.scenes()) {
        out.push({
          group: '3D 場景',
          icon: sc.icon,
          title: `切換場景：${sc.name}`,
          sub: ia.getScene?.() === sc.id ? '目前場景' : '',
          kw: `scene 場景 ${sc.id} ${sc.name}`,
          run: () => {
            document.getElementById('islandWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            ia.applyScene(sc.id);
          }
        });
      }
      out.push(
        { group: '3D 場景', icon: '🗺️', title: '3D 視角：回到全景', kw: 'overview 全景 視角', run: () => ia.overview() },
        { group: '3D 場景', icon: '🛰️', title: '3D 視角：正上方鳥瞰', kw: 'bird 鳥瞰 視角', run: () => ia.birdView() }
      );
    }

    // 4. API 監控（異常優先）
    const mons = (window.__monitorsData && window.__monitorsData.list) || [];
    const lvIcon = { red: '🔴', yellow: '🟡', green: '🟢', paused: '⏸️', unknown: '⚪' };
    for (const m of mons) {
      const lv = m.current || m.level || 'unknown';
      out.push({
        group: 'API 監控',
        icon: lvIcon[lv] || '⚪',
        title: `${m.system || '未分類'} ／ ${m.name}`,
        sub: `${m.method || 'GET'} · ${m.host || ''}${lv === 'red' ? ' · 點選定位並可立即重測' : ''}`,
        kw: `api monitor 監控 ${m.system} ${m.name} ${m.host} ${lv}`,
        priority: lv === 'red' ? -5 : lv === 'yellow' ? -2 : 1,
        run: () => {
          document.getElementById('islandWrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (window.__islandActions?.select) {
            window.__islandActions.select({ type: 'api', sys: m.system || '未分類', id: m.id });
          } else {
            window.dispatchEvent(new CustomEvent('island-focus', { detail: m.system || '未分類' }));
          }
        }
      });
    }

    // 5. 額度視覺樣式
    const themes = window.UsageThemes || {};
    for (const [k, t] of Object.entries(themes)) {
      out.push({
        group: '額度樣式',
        icon: t.icon || '📊',
        title: `額度樣式：${t.name}`,
        kw: `theme 額度 樣式 ${k} ${t.name}`,
        run: () => document.querySelector(`#switcher button[data-theme="${k}"]`)?.click()
      });
    }

    // 6. 介面配色
    const palSel = document.getElementById('pagePalette');
    if (palSel) {
      for (const opt of palSel.options) {
        out.push({
          group: '介面配色',
          icon: '🎨',
          title: `配色：${opt.textContent}`,
          sub: palSel.value === opt.value ? '使用中' : (opt.parentElement?.label || ''),
          kw: `palette color 配色 主題 ${opt.textContent} ${opt.parentElement?.label || ''}`,
          run: () => { palSel.value = opt.value; palSel.dispatchEvent(new Event('change')); }
        });
      }
    }
    return out;
  }

  let allCached = [];
  function filterAndRender() {
    const q = inp.value.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    items = allCached
      .filter(it => !terms.length || terms.every(t => `${it.title} ${it.sub || ''} ${it.kw || ''} ${it.group}`.toLowerCase().includes(t)))
      .sort((a, b) => (a.priority || 0) - (b.priority || 0))
      .slice(0, 40);
    if (activeIdx >= items.length) activeIdx = 0;
    if (!items.length) {
      listEl.innerHTML = '<div class="cmdk-empty">找不到符合的指令或項目</div>';
      return;
    }
    let lastGroup = '';
    listEl.innerHTML = items.map((it, i) => {
      const head = it.group !== lastGroup ? `<div class="cmdk-grp">${esc(lastGroup = it.group)}</div>` : '';
      return `${head}<button type="button" role="option" class="cmdk-item${i === activeIdx ? ' on' : ''}" data-idx="${i}">
        <span class="cmdk-ico">${esc(it.icon)}</span>
        <span class="cmdk-main"><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
      </button>`;
    }).join('');
    listEl.querySelector('.cmdk-item.on')?.scrollIntoView({ block: 'nearest' });
  }

  function openPalette() {
    if (dlg.open) return;
    allCached = collectItems();
    inp.value = '';
    activeIdx = 0;
    filterAndRender();
    dlg.showModal();
    inp.focus();
  }

  function closePalette() {
    if (dlg.open) dlg.close();
  }

  function execute(idx) {
    const it = items[idx];
    if (!it) return;
    closePalette();
    it.run();
  }

  inp.addEventListener('input', () => { activeIdx = 0; filterAndRender(); });
  listEl.addEventListener('click', e => {
    const b = e.target.closest('.cmdk-item');
    if (b) execute(Number(b.dataset.idx));
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) closePalette(); });

  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { activeIdx = (activeIdx + 1) % items.length; filterAndRender(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { activeIdx = (activeIdx - 1 + items.length) % items.length; filterAndRender(); } }
    else if (e.key === 'Enter') { e.preventDefault(); execute(activeIdx); }
  });

  window.addEventListener('keydown', e => {
    if (document.body.classList.contains('wall-mode') || document.getElementById('watchDetail')?.open) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      dlg.open ? closePalette() : openPalette();
      return;
    }
    if (e.key === '/' && !dlg.open && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.activeElement?.isContentEditable) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      openPalette();
    }
  });

  document.getElementById('btnCmdK')?.addEventListener('click', openPalette);
  window.__commandPalette = { open: openPalette, close: closePalette, collectItems };
})();
