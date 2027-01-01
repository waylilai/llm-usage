// 常駐看板「關聯拓撲」分頁、放大檢視與設定視窗。推算邏輯在 topology.js。
// 關聯存在主程式（topology-store.js），localStorage 是離線備份；分類方式、查閱範圍與篩選只屬於這個瀏覽器。
window.createTopologyView = function createTopologyView({ host, paint, icon, states, demo, getData, onChange }) {
  const T = window.Topology, esc = window.UsageCommon.esc;
  // 示範與正式的系統名稱不同，分開儲存，避免互相覆蓋
  const storeKey = T.STORAGE_KEY + (demo ? '-demo' : '');
  const syncKey = storeKey + '-sync';
  const scope = () => config.view, noun = () => T.NOUN[config.view];
  const links = () => config[T.FIELD[config.view]];
  const groups = () => scope() === 'api' ? T.groupHosts(getData().items) : getData().systems;
  const labels = { ...states, impacted: '受影響', degraded: '可能降級', missing: '未監控' };
  let config = load(), sync = loadSync();

  function load() {
    try {
      const raw = localStorage.getItem(storeKey);
      if (raw) return T.normalize(JSON.parse(raw));
    } catch { /* 讀不到或內容損壞時使用預設 */ }
    return T.normalize(demo ? T.DEMO : T.DEFAULTS);
  }
  function save(next, note) {
    const before = JSON.stringify(T.shared(config));
    const normalized = T.normalize(next);
    // 匯入完成時會換成伺服器版本，途中改的關聯會被蓋掉，所以先不接受
    if (importing && JSON.stringify(T.shared(normalized)) !== before) {
      const busy = '匯入中，完成後再修改關聯';
      paintDialog(busy);
      if (big.open) { message = busy; renderBig(); }
      return;
    }
    config = normalized;
    const changed = JSON.stringify(T.shared(config)) !== before;
    if (changed && !demo) sync.dirty = true;
    const stored = persist();
    paintDialog(stored || sync.dirty ? note : '已套用，但瀏覽器無法儲存，重新整理後會消失');
    onChange();
    if (changed) push();
  }
  function persist() {
    try {
      localStorage.setItem(storeKey, JSON.stringify(config));
      localStorage.setItem(syncKey, JSON.stringify(sync));
      return true;
    } catch { return false; }
  }

  // ---------- 與主程式同步 ----------
  // online：主程式支援共用設定（舊版主程式不會送 topology 事件，維持只存瀏覽器）
  function loadSync() {
    try {
      const s = JSON.parse(localStorage.getItem(syncKey));
      if (s && (s.rev === null || Number.isInteger(s.rev))) return { rev: s.rev, dirty: s.dirty === true };
    } catch { /* 當作還沒同步過 */ }
    return { rev: null, dirty: false };
  }
  let online = false, pushing = false, waitingDoc = null, conflictDoc = null, importing = false;
  const same = (a, b) => JSON.stringify(T.shared(a)) === JSON.stringify(T.shared(b));
  function adopt(doc, note) {
    const changed = !same(config, doc);
    config = T.normalize({ ...config, ...T.shared(doc) });
    sync = { rev: doc.rev, dirty: false };
    persist();
    if (!changed) return;
    disarm();
    if (dlg.open) paintDialog(note);
    onChange();
  }
  function receive(doc) {
    if (!doc || !Number.isInteger(doc.rev) || demo) return;
    const first = !online;
    online = true;
    if (pushing) { if (!waitingDoc || doc.rev >= waitingDoc.rev) waitingDoc = doc; return; }
    const local = config.links.length + config.hostLinks.length;
    if (sync.dirty && sync.rev === doc.rev) { push(); return; }
    if ((first || conflictDoc) && sync.dirty && sync.rev !== null && !same(config, doc)) {
      conflictDoc = doc;
      if (dlg.open) paintDialog();
      onChange();          // 設定視窗關著時，拓撲圖上也要看得到衝突
      return;
    }
    conflictDoc = null;
    if (!doc.rev) {
      sync = { rev: 0, dirty: !!local || sync.dirty };
      persist();
      push();
      return;
    }
    if (local && (sync.dirty || sync.rev === null) && !same(config, doc)) {
      // 這個瀏覽器有尚未同步的關聯：合併兩邊，不丟掉任何一邊
      const merged = T.union(doc, config);
      if (!same(merged, doc)) {
        config = T.normalize({ ...config, ...merged });
        sync = { rev: doc.rev, dirty: true };
        persist();
        if (dlg.open) paintDialog('已合併這個瀏覽器與桌面程式的關聯');
        onChange();
        push();
        return;
      }
    }
    adopt(doc, '其他畫面已更新設定');
  }
  async function push() {
    if (demo || !online || pushing || conflictDoc || !sync.dirty) return;
    pushing = true;
    const sent = T.shared(config);
    let failed = false;
    try {
      const res = await window.UsageCommon.fetchJSON('/api/topology', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-widget-action': 'topology' },
        body: JSON.stringify({ rev: sync.rev, ...sent })
      });
      if (res.ok) sync = { rev: res.doc.rev, dirty: !same(config, sent) };
      else if (res.conflict) {
        conflictDoc = res.doc;
        if (dlg.open) paintDialog();
        onChange();
      }
      else throw new Error(res.error);
      persist();
    } catch {
      failed = true;
      if (dlg.open) paintDialog('已存在這個瀏覽器，桌面程式恢復連線後會自動同步');
    } finally { pushing = false; }
    const next = waitingDoc;
    waitingDoc = null;
    if (next && next.rev > (sync.rev ?? -1)) receive(next);
    else if (sync.dirty && !failed) push();
  }

  // 中文字約佔兩個英文字寬
  function clip(name, limit = 13) {
    let used = 0, out = '';
    for (const ch of name) {
      used += ch.charCodeAt(0) > 0xff ? 2 : 1;
      if (used > limit) return out + '…';
      out += ch;
    }
    return out;
  }

  // 連接線中間的斷線圖示：兩段斷開的鏈節
  window.brokenLinkIcon = (x, y, label) => `<g class="link-broken" role="img" aria-label="${esc(label)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><title>${esc(label)}</title><circle r="6"/><path d="M-3.6 .6 L-1.4 -1.6 M-2.8 2.6 L-.8 .6 M3.6 -.6 L1.4 1.6 M2.8 -2.6 L.8 -.6 M-1 -3.8 L-.6 -2.4 M1 3.8 L.6 2.4"/></g>`;

  function edge(l, a, b, editing) {
    const back = b.x <= a.x;
    const x1 = a.x + a.w / 2, x2 = b.x - b.w / 2;
    // 循環依賴的回頭線從節點下緣繞行
    const bend = Math.max(18, (x2 - x1) / 2), low = Math.max(a.y + a.h / 2, b.y + b.h / 2) + 16;
    const d = back
      ? `M${a.x.toFixed(1)} ${(a.y + a.h / 2).toFixed(1)} C${a.x.toFixed(1)} ${low.toFixed(1)} ${b.x.toFixed(1)} ${low.toFixed(1)} ${b.x.toFixed(1)} ${(b.y + b.h / 2 + 3).toFixed(1)}`
      : `M${x1.toFixed(1)} ${a.y.toFixed(1)} C${(x1 + bend).toFixed(1)} ${a.y.toFixed(1)} ${(x2 - bend).toFixed(1)} ${b.y.toFixed(1)} ${(x2 - 3).toFixed(1)} ${b.y.toFixed(1)}`;
    const line = `<path class="tp-link${l.hot ? ' is-hot' : ''}${editing && isPicked(l) ? ' is-picked' : ''}" data-dep="${l.kind}" d="${d}" marker-end="url(#${l.hot ? 'tpHot' : 'tpArrow'})"><title>${esc(`${l.from} 依賴 ${l.to}（${T.KINDS[l.kind]}）`)}</title></path>`;
    // 封包沿「依賴方 → 被依賴方」流動；異常路徑只走到中點的斷線圖示
    const pts = d.match(/-?\d+(\.\d+)?/g).map(Number);
    const [p0, p1, p2, p3] = [0, 2, 4, 6].map(i => [pts[i], pts[i + 1]]);
    const mix = (...ws) => [0, 1].map(k => (ws[0] * p0[k] + ws[1] * p1[k] + ws[2] * p2[k] + ws[3] * p3[k]) / 8);
    const at = p => p.map(n => n.toFixed(1)).join(' ');
    const mid = mix(1, 3, 3, 1);
    const flowD = l.hot ? `M${at(p0)} C${at(mix(4, 4, 0, 0))} ${at(mix(2, 4, 2, 0))} ${at(mid)}` : d;
    const flow = `<path class="tp-flow${l.hot ? ' is-hot' : ''}" d="${flowD}"/>${l.hot ? window.brokenLinkIcon(mid[0], mid[1], `${l.from} → ${l.to} 連線異常`) : ''}`;
    // 編輯時另外鋪一條較寬的透明線，才點得到
    return editing ? `${line}${flow}<path class="tp-link-hit" data-from="${esc(l.from)}" data-to="${esc(l.to)}" d="${d}"/>` : line + flow;
  }

  // 區塊內每支 API 一格，最嚴重的在前；點單支可直達該 API 明細
  function apiCells(n, rows) {
    const over = rows.length > T.MAX_CELLS, shown = over ? rows.slice(0, T.MAX_CELLS - 1) : rows;
    const pos = i => ({
      x: n.x - n.w / 2 + 5 + (i % n.cols) * T.CELL_W,
      y: n.y - n.h / 2 + T.HEAD_H + Math.floor(i / n.cols) * T.CELL_H
    });
    const label = (p, s, cls = '') => `<text${cls} x="${(p.x + 9).toFixed(1)}" y="${(p.y + 7.8).toFixed(1)}">${esc(s)}</text>`;
    return shown.map(({ m, level }, i) => {
      const p = pos(i), tip = `${m.system || '未分類'} / ${m.name} · ${states[level]} · ${m.host}`;
      return `<g class="tp-api" data-api-id="${esc(m.id)}" data-state="${level}"><title>${esc(tip)}</title>
        <rect class="tp-hit" x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" width="${T.CELL_W}" height="${T.CELL_H}"/>
        <circle cx="${(p.x + 4).toFixed(1)}" cy="${(p.y + 5.2).toFixed(1)}" r="2.5"/>
        ${label(p, clip(m.name, 12))}</g>`;
    }).join('') + (over ? label(pos(shown.length), `另有 ${rows.length - shown.length} 支`, ' class="tp-iso"') : '');
  }

  // ---------- 查閱範圍選單（可搜尋） ----------
  const pick = document.createElement('div');
  pick.id = 'topologyPick';
  pick.popover = 'auto';
  pick.innerHTML = `<input type="search" placeholder="搜尋主機或系統…" aria-label="搜尋主機或系統" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="topologyPickList">
    <div id="topologyPickList" role="listbox" aria-label="查閱範圍"></div>`;
  const pickInput = pick.querySelector('input'), pickList = pick.lastElementChild;
  let choices = [], cursor = 0;
  function buildChoices() {
    const data = getData(), out = [{ value: '', name: '全圖', note: '', group: '' }];
    for (const [view, group, list] of [['api', '主機（API 網域）', T.groupHosts(data.items)], ['system', '系統', data.systems]]) {
      const count = new Map(list.map(s => [s.name, s.rows.length]));
      const names = new Set([...count.keys(), ...config[T.FIELD[view]].flatMap(l => [l.from, l.to])]);
      for (const name of [...names].sort((a, b) => a.localeCompare(b, 'zh-TW'))) {
        out.push({ value: `${view}:${name}`, name, group, note: count.has(name) ? `${count.get(name)} 支 API` : '未監控' });
      }
    }
    return out;
  }
  function paintChoices() {
    const q = pickInput.value.trim().toLowerCase(), now = config.focus ? `${config.view}:${config.focus}` : '';
    const hits = choices.filter(c => !q || c.name.toLowerCase().includes(q)).slice(0, 200);
    cursor = Math.max(0, Math.min(cursor, hits.length - 1));
    let group = '';
    pickList.innerHTML = hits.map((c, i) => {
      const head = c.group !== group ? `<div class="tp-pick-group" role="presentation">${group = c.group}</div>` : '';
      return `${head}<div role="option" id="tpOpt${i}" class="${i === cursor ? 'is-on' : ''}" aria-selected="${c.value === now}" data-topo-focus="${esc(c.value)}"><span>${esc(c.name)}</span><small>${c.note}</small></div>`;
    }).join('') || '<p>找不到符合的主機或系統</p>';
    pickInput.setAttribute('aria-activedescendant', hits.length ? 'tpOpt' + cursor : '');
    pickList.querySelector('.is-on')?.scrollIntoView({ block: 'nearest' });
  }
  function openPick(button) {
    // 放在按鈕所在的視窗內，否則放大檢視開啟時會無法操作
    (button.closest('dialog') || button.closest('.cockpit-global') || host).append(pick);
    choices = buildChoices();
    pickInput.value = '';
    cursor = Math.max(0, choices.findIndex(c => c.value === (config.focus ? `${config.view}:${config.focus}` : '')));
    pick.showPopover();
    paintChoices();
    const r = button.getBoundingClientRect();
    pick.style.left = Math.max(8, Math.min(r.left, innerWidth - pick.offsetWidth - 8)) + 'px';
    pick.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - pick.offsetHeight - 8)) + 'px';
    pickInput.focus();
  }
  function choose(value) {
    const from = pick.closest('dialog,.cockpit-global') || host;
    pick.hidePopover();
    setFocus(value);
    from.querySelector('[data-topo-pick]')?.focus({ preventScroll: true });
  }
  pickInput.addEventListener('input', () => { cursor = 0; paintChoices(); });
  pickInput.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { cursor += e.key === 'ArrowDown' ? 1 : -1; e.preventDefault(); paintChoices(); }
    else if (e.key === 'Enter') { e.preventDefault(); const on = pickList.querySelector('.is-on'); if (on) choose(on.dataset.topoFocus); }
  });

  function render(mapBox, sideBox, sub, wide = false) {
    const data = getData(), api = scope() === 'api', list = groups();
    // 放大檢視可自由縮放；看板上的圖依區塊形狀展開，拉大後才會填滿
    const box = mapBox.getBoundingClientRect();
    const aspect = !wide && box.width && box.height > 90 ? Math.min(4, Math.round(box.width / (box.height - 56) * 10) / 10) : 0;
    const g = T.analyze(config, list, scope(), aspect);
    const rowsOf = new Map(list.map(s => [s.name, s.rows]));
    const offline = data.offline.includes('monitors'), pending = data.pending.includes('monitors');
    const blind = offline || pending;
    if (sub) sub.textContent = conflictDoc ? '設定版本衝突，暫停同步' : blind ? '等待 API 資料' : `${config.focus ? `${config.focus} · ` : ''}${g.links.length} 條關聯 · ${g.affected.length} 個受影響`;

    const at = new Map(g.nodes.map(n => [n.name, n]));
    const marker = (id, cls) => `<marker id="${id}" class="${cls}" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 Z"/></marker>`;
    paint(mapBox, `
      <div class="ck-map-title tp-head">
        <span class="tp-views" role="group" aria-label="拓撲分類方式">
          <button type="button" data-topo-view="system" data-id="view-system" aria-pressed="${!api}">依系統</button>
          <button type="button" data-topo-view="api" data-id="view-api" aria-pressed="${api}">依 API</button>
        </span>
        <button type="button" class="tp-pick" data-topo-pick data-id="pick" aria-haspopup="listbox" title="選擇查閱範圍"><span>${esc(config.focus || '全圖')}</span></button>
        ${conflictDoc ? '<button type="button" class="tp-tool tp-conflict" data-topo-open data-topo-conflict data-id="conflict" title="其他畫面也改了關聯。打開設定，選擇保留哪一版">⚠ 版本衝突，請選擇</button>' : ''}
        <button type="button" class="tp-tool" data-topo-issues data-id="issues" aria-pressed="${config.onlyIssues}" title="只顯示異常與受影響的${noun()}">只看異常</button>
        ${wide ? `<button type="button" class="tp-tool" data-topo-edit data-id="edit" aria-pressed="${edit}">編輯關聯</button>
        <span class="tp-views" role="group" aria-label="縮放">
          <button type="button" data-topo-zoom="out" data-id="zoom-out" aria-label="縮小">－</button>
          <button type="button" data-topo-zoom="fit" data-id="zoom-fit">全圖大小</button>
          <button type="button" data-topo-zoom="in" data-id="zoom-in" aria-label="放大">＋</button>
        </span>` : '<button type="button" class="tp-tool" data-topo-big data-id="big" title="放大檢視（快捷鍵 T）">放大</button>'}
      </div>
      <div class="tp-canvas"></div>
      <div class="ck-map-foot"><span><i class="tp-key"></i>強依賴</span><span><i class="tp-key is-weak"></i>弱依賴</span><span><i class="tp-key is-hot"></i>影響路徑</span><span>箭頭指向被依賴方</span></div>`);
    // 圖面另外更新，狀態變動時不會動到上方的下拉選單
    if (wide) last = g;
    paint(mapBox.querySelector('.tp-canvas'), `${g.nodes.length ? `<svg class="ck-map-svg tp-svg" viewBox="0 0 ${g.width} ${g.height}" role="group" aria-label="系統關聯拓撲圖">
        <defs>${marker('tpArrow', 'tp-arrow')}${marker('tpHot', 'tp-arrow is-hot')}</defs>
        ${g.isolated.length ? `<text class="tp-iso" x="${g.width / 2}" y="${(g.isolatedTop + 8).toFixed(1)}" text-anchor="middle">未設定關聯</text>` : ''}
        ${g.links.map(l => edge(l, at.get(l.from), at.get(l.to), wide && edit)).join('')}
        ${g.nodes.map(n => {
          const why = n.causes.length ? `，來源：${n.causes.join('、')}` : '';
          const rows = rowsOf.get(n.name) || [];
          const bad = rows.filter(r => r.level === 'red').length;
          const shared = !api ? 0 : new Set(rows.map(r => r.m.system || '未分類')).size;
          const status = labels[n.state] + (bad ? ` ${bad}/${rows.length}` : '') + (shared > 1 ? ` · ${shared} 個系統共用` : '');
          const tip = `${n.name} · ${status}${why}`;
          const head = n.y - n.h / 2 + 11;
          const small = n.cols === 1;
          return `<g class="${n.missing ? 'tp-node' : 'ck-node tp-node'}${n.name === config.focus ? ' is-focus' : ''}" data-state="${n.state}" data-node="${esc(n.name)}" ${n.missing ? 'role="img"' : `data-kind="${api ? 'host' : 'system'}" data-id="${esc(n.name)}" tabindex="0" role="button"`} aria-label="${esc(tip)}">
            <title>${esc(tip)}</title>
            <rect x="${(n.x - n.w / 2).toFixed(1)}" y="${(n.y - n.h / 2).toFixed(1)}" width="${n.w}" height="${n.h}" rx="5"/>
            <text class="tp-name${small ? ' is-small' : ''}" x="${n.x.toFixed(1)}" y="${(head - 1.5).toFixed(1)}" text-anchor="middle">${esc(clip(n.name, small ? 15 : Math.floor(n.w / 5.4)))}</text>
            <text class="tp-state" x="${n.x.toFixed(1)}" y="${(head + 7.5).toFixed(1)}" text-anchor="middle">● ${esc(small ? labels[n.state] + (bad && rows.length > 1 ? ` ${bad}/${rows.length}` : '') : status)}</text>
            ${apiCells(n, rows)}
          </g>`;
        }).join('')}
      </svg>` : `<div class="cockpit-empty tp-empty">${pending ? '正在連線…' : config.onlyIssues ? `目前沒有異常或受影響的${noun()}` : config.focus ? `目前沒有 ${esc(config.focus)} 的監控資料，請改選其他範圍` : links().length || data.systems.length ? `沒有可顯示的${noun()}` : '尚未設定 API 監控'}</div>`}`);

    paint(sideBox, `<div class="ck-map-title">故障影響範圍</div>${side(g, blind, offline, wide ? 14 : 5)}`);
  }

  function side(g, blind, offline, limit) {
    if (!g.links.length && !(config.onlyIssues && links().length)) {
      return `<div class="cockpit-empty tp-empty"><span>${config.focus ? `${esc(config.focus)} 尚未設定關聯` : `尚未設定${noun()}之間的依賴`}</span>
        <button type="button" class="tp-setup" data-topo-open>設定關聯</button></div>`;
    }
    if (blind) return `<div class="cockpit-empty tp-empty">${offline ? 'API 來源中斷，暫時無法判斷影響' : '正在連線…'}</div>`;
    const size = n => n.blast.strong.length + n.blast.weak.length;
    const rows = g.nodes.filter(n => !n.missing && (n.state === 'red' || size(n) || n.name === config.focus))
      .sort((a, b) => (b.name === config.focus) - (a.name === config.focus) || (b.state === 'red') - (a.state === 'red') || size(b) - size(a));
    const shown = rows.slice(0, limit);
    return `<div class="ck-reset-list">${g.failed.length ? '' : `<p class="tp-ok">目前沒有異常${noun()}</p>`}${shown.map(n => {
      const names = [...n.blast.strong, ...n.blast.weak].join('、');
      const red = n.state === 'red';
      const from = red && n.strongCauses.length ? `可能受 ${n.strongCauses.join('、')} 牽連` : '';
      const text = from || (names ? `${red ? '影響' : '若中斷會影響'} ${names}` : `沒有其他${noun()}依賴它`);
      return `<button type="button" class="ck-reset-row" data-kind="${scope() === 'api' ? 'host' : 'system'}" data-id="${esc(n.name)}" data-level="${red ? 'red' : 'unknown'}" title="${esc(n.name + ' · ' + text)}">
        <b>${esc(n.name)}</b><span>${esc(text)}</span><strong>${size(n)}</strong></button>`;
    }).join('')}${rows.length > shown.length ? `<p class="tp-more">另有 ${rows.length - shown.length} 個${noun()}</p>` : ''}</div>`;
  }

  // ---------- 放大檢視：縮放、拖曳、直接拉線設定關聯 ----------
  const big = document.createElement('dialog');
  big.id = 'topologyBig';
  big.setAttribute('aria-labelledby', 'topologyBigTitle');
  big.innerHTML = `
    <header><h2 id="topologyBigTitle">系統關聯拓撲</h2><span></span>
      <button type="button" data-topo-open>設定</button>
      <button type="button" class="wl-close" title="關閉" aria-label="關閉">${icon('close')}</button></header>
    <div class="cockpit-global-body" data-view="topology"><div class="cockpit-map"></div><div class="cockpit-bars"></div></div>
    <footer><span role="status"></span><span class="tp-link-acts" hidden>
      <button type="button" data-topo-link="strong">強依賴</button><button type="button" data-topo-link="weak">弱依賴</button><button type="button" data-topo-link="del">移除</button></span></footer>`;
  host.append(big);
  const bigMap = big.querySelector('.cockpit-map'), bigNote = big.querySelector('footer [role=status]'), linkActs = big.querySelector('.tp-link-acts');
  let last = null, edit = false, picked = null, message = '';
  let zoom = 1, center = null, drag = null, dragged = false;
  const isPicked = l => picked && l.from === picked.from && l.to === picked.to;
  const svgEl = () => bigMap.querySelector('.tp-svg');

  function renderBig() {
    if (!big.open) return;
    if (picked && !links().some(isPicked)) picked = null;
    render(bigMap, big.querySelector('.cockpit-bars'), big.querySelector('header span'), true);
    applyZoom();
    big.classList.toggle('is-edit', edit);
    linkActs.hidden = !(edit && picked);
    const cur = picked && links().find(isPicked);
    if (cur) linkActs.querySelectorAll('[data-topo-link]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.topoLink === cur.kind)));
    bigNote.textContent = message || (picked && edit ? `${picked.from} 依賴 ${picked.to}`
      : edit ? `從${noun()}拖曳到它依賴的${noun()}即可建立關聯；點選連線可修改或移除`
      : '滾輪縮放，拖曳移動；點區塊看明細');
  }
  function openBig() {
    if (!document.body.classList.contains('wall-mode')) document.getElementById('wallMode')?.click();
    edit = false; picked = null; message = '';
    resetZoom();
    if (!big.open) big.showModal();
    renderBig();
  }
  function resetZoom() { zoom = 1; center = null; }
  function applyZoom() {
    const svg = svgEl();
    if (!svg || !last) return;
    const { width: W, height: H } = last, w = W / zoom, h = H / zoom;
    center ||= { x: W / 2, y: H / 2 };
    center.x = Math.max(w / 2, Math.min(W - w / 2, center.x));
    center.y = Math.max(h / 2, Math.min(H - h / 2, center.y));
    svg.setAttribute('viewBox', `${(center.x - w / 2).toFixed(2)} ${(center.y - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
  }
  function toSvg(e) {
    const m = svgEl()?.getScreenCTM();
    return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null;
  }
  function zoomBy(factor, e) {
    const p = e && toSvg(e), before = zoom;
    zoom = Math.max(1, Math.min(10, zoom * factor));
    // 以滑鼠所在位置為中心縮放
    if (p && center) { const k = before / zoom; center = { x: p.x + (center.x - p.x) * k, y: p.y + (center.y - p.y) * k }; }
    applyZoom();
  }
  bigMap.addEventListener('wheel', e => {
    if (!e.target.closest('.tp-svg')) return;
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e);
  }, { passive: false });
  bigMap.addEventListener('pointerdown', e => {
    dragged = false;
    if (e.button || !e.target.closest('.tp-svg')) return;
    const node = e.target.closest('.tp-node');
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: edit && node ? node.dataset.node : '' };
  });
  window.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!dragged && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    dragged = true;
    const svg = svgEl(), scale = svg?.getScreenCTM()?.a;
    if (!scale) return;
    if (drag.from) {
      // 資料更新可能重畫圖面，拉線中的線每次都確認還在
      const n = last.nodes.find(x => x.name === drag.from), p = toSvg(e);
      if (!n) { drag = null; return; }
      let line = svg.querySelector('.tp-draft');
      if (!line) { line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); line.setAttribute('class', 'tp-draft'); svg.append(line); }
      line.setAttribute('d', `M${n.x} ${n.y} L${p.x} ${p.y}`);
      return;
    }
    if (center) { center.x -= (e.clientX - drag.x) / scale; center.y -= (e.clientY - drag.y) / scale; }
    drag.x = e.clientX; drag.y = e.clientY;
    applyZoom();
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { from } = drag;
    drag = null;
    svgEl()?.querySelector('.tp-draft')?.remove();
    if (e.type !== 'pointerup' || !dragged || !from) return;
    const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('#topologyBig .tp-node')?.dataset.node;
    if (!to || to === from) return;
    const res = T.addLink(config, { from, to, kind: 'strong' }, scope());
    message = res.ok ? '' : res.error;
    if (!res.ok) { renderBig(); return; }
    picked = { from, to };
    save(res.config, `已加入：${from} 依賴 ${to}`);
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  // 拖曳結束或編輯中不要打開明細
  big.addEventListener('click', e => {
    if (e.target === big || e.target.closest('header .wl-close')) { big.close(); return; }
    if (!e.target.closest('.tp-svg')) return;
    if (!dragged && !edit) return;
    e.stopPropagation();
    if (dragged) { dragged = false; return; }
    const hit = e.target.closest('.tp-link-hit');
    picked = hit ? { from: hit.dataset.from, to: hit.dataset.to } : null;
    message = '';
    renderBig();
  }, true);
  big.addEventListener('keydown', e => {
    if (e.target.closest('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step && center && last) { center.x += step[0] * last.width / zoom / 10; center.y += step[1] * last.height / zoom / 10; applyZoom(); }
    else if (e.key === '+' || e.key === '=') zoomBy(1.4);
    else if (e.key === '-') zoomBy(1 / 1.4);
    else if (e.key === '0') { resetZoom(); applyZoom(); }
    else return;
    e.preventDefault();
  });

  // 看板與放大檢視共用的按鈕
  host.addEventListener('click', e => {
    const at = s => e.target.closest(s);
    let b;
    if ((b = at('[data-topo-focus]'))) choose(b.dataset.topoFocus);
    else if ((b = at('[data-topo-pick]'))) openPick(b);
    else if ((b = at('[data-topo-view]'))) setView(b.dataset.topoView);
    else if (at('[data-topo-issues]')) { resetZoom(); save({ ...config, onlyIssues: !config.onlyIssues }, ''); }
    else if (at('[data-topo-big]')) openBig();
    else if (at('[data-topo-open]')) open();
    else if (at('[data-topo-edit]')) { edit = !edit; picked = null; message = ''; renderBig(); }
    else if ((b = at('[data-topo-zoom]'))) {
      if (b.dataset.topoZoom === 'fit') { resetZoom(); applyZoom(); } else zoomBy(b.dataset.topoZoom === 'in' ? 1.4 : 1 / 1.4);
    } else if ((b = at('[data-topo-link]')) && picked) {
      const { from, to } = picked, act = b.dataset.topoLink;
      message = '';
      if (act === 'del') { picked = null; save(T.removeLink(config, from, to, scope()), ''); }
      else save(T.setKind(config, from, to, act, scope()), '');
    }
  });

  // ---------- 設定視窗 ----------
  const dlg = document.createElement('dialog');
  dlg.id = 'topologyDlg';
  dlg.setAttribute('aria-labelledby', 'topologyTitle');
  dlg.innerHTML = `
    <header><h2 id="topologyTitle">系統關聯拓撲設定</h2><button type="button" class="wl-close" title="關閉" aria-label="關閉">${icon('close')}</button></header>
    <div class="wl-body">
      <div data-tp-conflict hidden>
        <p>拓撲版本衝突，這個瀏覽器有未同步的修改。請選擇要保留的版本。</p>
        <div class="wl-io-acts">
          <button type="button" data-tp-act="local">保留本機並同步</button>
          <button type="button" data-tp-act="remote">載入桌面版本</button>
        </div>
      </div>
      <div class="wl-sec">
        <div class="wl-label">分類方式（關聯分開保存）</div>
        <div class="wl-seg tp-scope">
          <button type="button" data-tp-view="system">依系統</button>
          <button type="button" data-tp-view="api">依 API（同網域為同一主機）</button>
        </div>
      </div>
      <form class="wl-sec tp-form">
        <div class="wl-label">新增關聯</div>
        <div class="tp-add">
          <select name="from" aria-label="依賴方"></select><span>依賴</span>
          <select name="to" aria-label="被依賴方"></select>
          <select name="kind" aria-label="依賴強度">${Object.entries(T.KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
          <button type="submit">加入</button>
        </div>
        <p class="tp-hint">強依賴：對方異常時會受影響，並繼續往上傳遞。弱依賴：只標示可能降級，不再傳遞。<span data-tp-hosthint>主機內任一 API 異常，即視為該主機異常。</span></p>
      </form>
      <div class="wl-sec">
        <div class="wl-label" data-tp-count></div>
        <div class="wl-panels tp-list"></div>
      </div>
      <div class="wl-sec">
        <div class="wl-label">建議關聯</div>
        <div class="wl-io-acts"><button type="button" data-tp-act="suggest">分析近 30 天的異常紀錄</button></div>
        <div class="wl-panels tp-suggest"></div>
      </div>
      <label class="wl-row wl-stats-toggle"><input type="checkbox" data-tp-isolated><span>顯示未設定關聯的項目</span></label>
      <div class="wl-sec">
        <div class="wl-label">匯出設定檔</div>
        <div class="wl-io-acts">
          <button type="button" data-tp-file="all">拓撲＋API</button>
          <button type="button" data-tp-file="topology">只匯出拓撲</button>
          <button type="button" data-tp-file="monitors">只匯出 API</button>
        </div>
        <p class="tp-hint">API 設定包含標頭、請求內容與網址參數的<strong>明文</strong>，可能含 Token 或密碼。請勿分享匯出檔。</p>
        <div class="wl-io-acts" data-tp-downloads></div>
        <div class="wl-label">匯入設定檔（每檔上限 12 MiB）</div>
        <div class="wl-io-acts">
          <button type="button" data-tp-act="pick-file">選擇檔案…</button>
          <button type="button" data-tp-act="toggle-import">貼上 JSON…</button>
          <button type="button" data-tp-act="export">複製拓撲 JSON</button>
          <button type="button" data-tp-act="clear">清空關聯</button>
        </div>
        <input type="file" accept=".json,application/json" hidden>
        <div class="wl-import" hidden>
          <textarea rows="4" aria-label="拓撲設定 JSON" placeholder="貼上先前匯出的設定 JSON…"></textarea>
          <label class="tp-check"><input type="checkbox" data-tp-part="topology" checked><span></span></label>
          <label class="tp-check"><input type="checkbox" data-tp-part="monitors" checked><span></span></label>
          <button type="button" data-tp-act="apply-import">套用匯入</button>
        </div>
      </div>
      <p class="wl-msg" role="status"></p>
    </div>`;
  document.body.append(dlg);
  const find = s => dlg.querySelector(s);
  const form = find('form'), clearBtn = find('[data-tp-act=clear]');
  let clearArmed = false, suggested = null;
  function disarm() { clearArmed = false; clearBtn.textContent = '清空關聯'; }

  function paintDialog(note = '') {
    find('[data-tp-conflict]').hidden = !conflictDoc;
    const api = scope() === 'api', cur = links();
    const list = groups().slice().sort((a, b) => a.name.localeCompare(b.name, 'zh-TW')), names = list.map(s => s.name);
    const label = s => !api ? s.name
      : `${s.name}（${s.rows.slice(0, 2).map(r => r.m.name).join('、')}${s.rows.length > 2 ? ` 等 ${s.rows.length} 支` : ''}）`;
    const options = list.map(s => `<option value="${esc(s.name)}">${esc(label(s))}</option>`).join('');
    dlg.querySelectorAll('[data-tp-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tpView === scope())));
    find('[data-tp-hosthint]').hidden = !api;
    for (const [key, fallback] of [['from', names[0]], ['to', names[1]]]) {
      const sel = form.elements[key], keep = sel.value;
      sel.innerHTML = options;
      sel.value = names.includes(keep) ? keep : fallback ?? '';
    }
    form.querySelector('button').disabled = names.length < 2;
    find('[data-tp-count]').textContent = `目前${noun()}關聯（${cur.length}）`;
    const known = new Set(names);
    const tag = n => esc(n) + (known.has(n) ? '' : ' <small>未監控</small>');
    find('.tp-list').innerHTML = cur.map((l, i) => `<div class="wl-row">
      <span class="tp-pair">${tag(l.from)} <em>依賴</em> ${tag(l.to)}</span>
      <select data-tp-kind="${i}" aria-label="${esc(`${l.from} 依賴 ${l.to} 的強度`)}">${Object.entries(T.KINDS).map(([k, v]) => `<option value="${k}"${k === l.kind ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <button type="button" class="tp-del" data-tp-del="${i}" title="移除" aria-label="${esc(`移除 ${l.from} 依賴 ${l.to}`)}">${icon('close')}</button>
    </div>`).join('') || `<p class="tp-hint">${names.length < 2 ? api ? '至少需要兩台不同網域的主機。' : '至少需要兩個系統，請先在 API 監控設定填寫「系統別」。' : '尚無關聯，請從上方加入。'}</p>`;
    find('[data-tp-isolated]').checked = config.showIsolated;
    const left = suggested?.scope === scope() ? suggested.items.filter(s => !cur.some(l => (l.from === s.a && l.to === s.b) || (l.from === s.b && l.to === s.a))) : null;
    find('.tp-suggest').innerHTML = !left ? '' : left.map(s => `<div class="wl-row">
      <span class="tp-pair">${esc(s.a)} <em>與</em> ${esc(s.b)}<small>近 30 天有 ${s.together} 個小時同時異常（重疊 ${s.ratio}%）</small></span>
      <button type="button" data-tp-from="${esc(s.a)}" data-tp-to="${esc(s.b)}">前者依賴後者</button>
      <button type="button" data-tp-from="${esc(s.b)}" data-tp-to="${esc(s.a)}">後者依賴前者</button>
    </div>`).join('') + (left.length ? '<p class="tp-hint">同時異常不代表有依賴，請依實際架構選擇方向。</p>' : '<p class="tp-hint">沒有找到經常同時異常的組合。</p>');
    find('.wl-msg').textContent = note;
  }

  // ---------- 設定檔匯出與匯入 ----------
  const area = find('textarea'), fileInput = find('input[type=file]'), parts = k => find(`[data-tp-part=${k}]`);
  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name;
    dlg.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  const downloads = find('[data-tp-downloads]');
  dlg.addEventListener('close', () => downloads.replaceChildren());
  async function exportFile(kind) {
    downloads.replaceChildren();
    let monitors = null, unreadable = [];
    if (kind !== 'topology') {
      if (demo) { paintDialog('示範模式沒有 API 設定可以匯出，請改用「只匯出拓撲」'); return; }
      try {
        const d = await window.UsageCommon.fetchJSON('/api/monitor-pack-full', { method: 'POST', headers: { 'x-widget-action': 'monitor-export-full' } });
        if (!Array.isArray(d.monitors)) throw new Error();
        monitors = d.monitors;
        unreadable = d.unreadable || [];
      } catch (e) {
        paintDialog(e.message === 'HTTP 404' ? '桌面程式還是舊版本。請從系統匣結束 AI監控中心後重新啟動，再匯出。未產生檔案' : '讀不到 API 設定，請確認桌面程式正在執行。未產生檔案');
        return;
      }
      if (!monitors.length && kind === 'monitors') { paintDialog('目前沒有可匯出的 API（暫存項目不匯出）。未產生檔案'); return; }
    }
    const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const name = `AI監控中心-${({ all: '拓撲與API', topology: '拓撲', monitors: 'API' })[kind]}${monitors ? '-含金鑰' : ''}-${stamp}`;
    let files;
    try { files = T.buildFiles({ topology: kind === 'monitors' ? null : config, monitors }); }
    catch (e) { paintDialog(e.message); return; }
    if (files.length === 1) download(files[0], name + '.json');
    else files.forEach((text, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `下載第 ${i + 1}／${files.length} 份`;
      button.onclick = () => download(text, `${name}-${i + 1}-of-${files.length}.json`);
      downloads.append(button);
    });
    const status = files.length === 1 ? '已匯出' : `超過 12 MiB，請依序下載並逐份匯入全部 ${files.length} 份。共`;
    paintDialog(`${status} ${[kind !== 'monitors' && `${config.links.length + config.hostLinks.length} 條關聯`, monitors && `${monitors.length} 支 API`].filter(Boolean).join('、')}${unreadable.length ? `。${unreadable.join('、')} 的加密內容讀不出來（可能換過電腦），沒有放進檔案，請重新設定後再匯出` : ''}`);
  }
  // 套用前先列出檔案內容，由使用者勾選
  function preview() {
    const f = T.readFile(area.value), has = { topology: f.ok && f.hasTopology, monitors: f.ok && f.monitors.length > 0 };
    const text = { topology: has.topology ? `拓撲：${f.links} 條關聯（取代目前設定）` : '拓撲：檔案內沒有', monitors: has.monitors ? `API：${f.monitors.length} 支（新增後自動啟用，不覆蓋現有項目）` : 'API：檔案內沒有' };
    for (const k of ['topology', 'monitors']) {
      const box = parts(k);
      if (box.disabled || !has[k]) box.checked = has[k];
      box.disabled = !has[k];
      box.nextElementSibling.textContent = text[k];
    }
    return f;
  }
  async function applyFile() {
    if (importing) return;
    const f = preview(), want = k => !parts(k).disabled && parts(k).checked;
    if (!f.ok) { paintDialog(f.error); return; }
    if (!f.hasTopology && !f.monitors.length) { paintDialog('這不是設定檔：找不到拓撲或 API 設定'); return; }
    if (!want('topology') && !want('monitors')) { paintDialog('請至少勾選一項'); return; }
    const res = want('topology') ? T.importJSON(area.value, config) : null;
    if (res && !res.ok) { paintDialog(res.error); return; }
    const notes = [];
    if (res) notes.push(`已匯入 ${res.imported} 條關聯${res.skipped ? `，略過 ${res.skipped} 條無效或重複的項目` : ''}`);
    if (!want('monitors')) save(res.config, '');
    else {
      if (demo) { paintDialog('示範模式不會匯入 API，請改為只匯入拓撲'); return; }
      if (res && (res.skipped || Object.values(T.FIELD).some(k => k in f.topology && !Array.isArray(f.topology[k])))) { paintDialog('關聯無效或重複，整份設定未匯入'); return; }
      if (res && (!online || pushing || sync.dirty || !Number.isInteger(sync.rev))) { paintDialog('請等拓撲同步完成後再匯入，並確認桌面程式已更新'); return; }
      const body = JSON.stringify({ monitors: f.monitors, ...(res ? { topology: T.shared(res.config), rev: sync.rev } : {}) });
      if (!T.fits(body)) { paintDialog(T.TOO_LARGE); return; }
      importing = find('.wl-body').inert = true;
      if (res) pushing = true;
      try {
        paintDialog('匯入設定中…');
        const r = await window.UsageCommon.fetchJSON('/api/monitor-import', {
          timeoutMs: 180000, method: 'POST', headers: { 'Content-Type': 'application/json', 'x-widget-action': res ? 'monitor-import-combined' : 'monitor-import' }, body
        });
        if (!r.ok) throw new Error(r.error || '請重新同步後再試');
        if (res) {
          if (!Number.isInteger(r.topology?.rev)) throw new Error('請更新桌面程式');
          adopt(r.topology);
        }
        notes.push(`已新增 ${r.added} 支 API${r.skipped ? `，略過 ${r.skipped} 支已存在的項目` : ''}${r.invalid ? `，${r.invalid} 支格式不正確` : ''}${r.added ? '，已自動啟用' : ''}`);
        if (r.firstError) notes.push(r.firstError);
      } catch (e) {
        paintDialog(`匯入失敗：${/^HTTP|fetch|abort/i.test(e.message) ? '請確認桌面程式已更新並正在執行' : e.message}`);
        return;
      } finally {
        importing = find('.wl-body').inert = false;
        if (res) {
          pushing = false;
          const next = waitingDoc;
          waitingDoc = null;
          if (next && next.rev > sync.rev) receive(next);
        }
      }
    }
    find('.wl-import').hidden = true;
    area.value = '';
    paintDialog(notes.join('；'));
  }
  area.addEventListener('input', preview);
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';                      // 同一個檔案可以再選一次
    if (!file) return;
    area.value = '';
    preview(); // 清除上一份檔案的勾選狀態
    if (file.size > T.MAX_IMPORT) { paintDialog(T.TOO_LARGE); return; }
    try { area.value = await file.text(); }
    catch { preview(); paintDialog('無法讀取設定檔，請重新選擇'); return; }
    find('.wl-import').hidden = false;
    const f = preview();
    paintDialog(f.ok ? `已讀取 ${file.name}，請確認內容後按「套用匯入」` : f.error);
  });

  function setView(view) {
    disarm();
    picked = null; message = ''; resetZoom();
    save({ ...config, view, focus: view === config.view ? config.focus : '' }, '');
  }
  // value 為「分類:名稱」，空字串代表目前分類的全圖
  function setFocus(value) {
    const cut = value.indexOf(':');
    disarm();
    picked = null; message = ''; resetZoom();
    save({ ...config, view: cut < 0 ? config.view : value.slice(0, cut), focus: value.slice(cut + 1) }, '');
  }

  function open() {
    disarm();
    find('.wl-import').hidden = true;
    paintDialog();
    if (!dlg.open) dlg.showModal();
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    disarm();
    const { from, to, kind } = form.elements;
    const res = T.addLink(config, { from: from.value, to: to.value, kind: kind.value }, scope());
    if (res.ok) save(res.config, `已加入：${from.value} 依賴 ${to.value}`);
    else paintDialog(res.error);
  });
  dlg.addEventListener('change', e => {
    const i = e.target.dataset.tpKind;
    if (i !== undefined) {
      const l = links()[i];
      save(T.setKind(config, l.from, l.to, e.target.value, scope()), '已更新依賴強度');
      find(`[data-tp-kind="${i}"]`)?.focus();
    } else if (e.target.matches('[data-tp-isolated]')) save({ ...config, showIsolated: e.target.checked }, '');
  });
  dlg.addEventListener('click', async e => {
    if (e.target === dlg || e.target.closest('.wl-close')) { dlg.close(); return; }
    const del = e.target.closest('[data-tp-del]');
    if (del) {
      const i = Number(del.dataset.tpDel), l = links()[i];
      disarm();
      save(T.removeLink(config, l.from, l.to, scope()), `已移除：${l.from} 依賴 ${l.to}`);
      (find(`[data-tp-del="${Math.min(i, links().length - 1)}"]`) || form.elements.from).focus();
      return;
    }
    const add = e.target.closest('[data-tp-from]');
    if (add) {
      const { tpFrom: from, tpTo: to } = add.dataset, res = T.addLink(config, { from, to, kind: 'weak' }, scope());
      if (res.ok) save(res.config, `已加入：${from} 依賴 ${to}（弱依賴）`); else paintDialog(res.error);
      return;
    }
    const view = e.target.closest('[data-tp-view]');
    if (view) { setView(view.dataset.tpView); return; }
    const file = e.target.closest('[data-tp-file]');
    if (file) { disarm(); await exportFile(file.dataset.tpFile); return; }
    const act = e.target.closest('[data-tp-act]')?.dataset.tpAct;
    if (!act) return;
    const box = find('.wl-import');
    if (conflictDoc && (act === 'local' || act === 'remote')) {
      const remote = conflictDoc;
      conflictDoc = null;
      if (act === 'remote') adopt(remote);
      else {
        sync.rev = remote.rev;
        persist();
        push();
      }
      paintDialog();
      onChange();
      return;
    }
    if (act === 'clear') {
      if (!links().length) { paintDialog('目前沒有關聯'); return; }
      if (!clearArmed) { clearArmed = true; clearBtn.textContent = `再按一次清空 ${links().length} 條${noun()}關聯`; return; }
      disarm();
      save({ ...config, [T.FIELD[scope()]]: [] }, `已清空所有${noun()}關聯`);
      return;
    }
    disarm();
    if (act === 'export') {
      const json = T.exportJSON(config);
      try { await navigator.clipboard.writeText(json); paintDialog('已複製拓撲設定 JSON'); }
      catch { box.hidden = false; area.value = json; area.select(); paintDialog('請從文字框複製設定 JSON'); }
    } else if (act === 'suggest') {
      if (demo) { paintDialog('示範模式沒有歷史紀錄可以分析'); return; }
      const asked = scope();
      paintDialog('分析中…');
      try {
        const d = await window.UsageCommon.fetchJSON('/api/topology-suggest?scope=' + asked);
        if (!Array.isArray(d.items)) throw new Error();
        suggested = { scope: asked, items: d.items };
        paintDialog('');
      } catch { paintDialog('無法分析：請確認桌面程式已更新並正在執行'); }
    } else if (act === 'toggle-import') {
      box.hidden = !box.hidden;
      if (!box.hidden) { preview(); area.focus(); }
    } else if (act === 'pick-file') {
      fileInput.click();
    } else if (act === 'apply-import') await applyFile();
  });
  // 同一瀏覽器的其他分頁改了設定時跟著更新
  window.addEventListener('storage', e => {
    if (e.key === syncKey) { sync = loadSync(); return; }
    if (e.key !== storeKey && e.key !== null) return;
    config = load();
    disarm();
    if (dlg.open) paintDialog('其他分頁已更新設定');
    onChange();
  });

  window.addEventListener('sse-topology', e => receive(e.detail));
  if (window.__topologyDoc) queueMicrotask(() => receive(window.__topologyDoc));      // 等看板建立完成

  return { render, renderBig, open, openBig, close: () => { for (const d of [dlg, big]) if (d.open) d.close(); }, hasLinks: () => links().length > 0 };
};
