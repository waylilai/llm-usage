// 常駐看板「關聯拓撲」分頁與設定視窗。推算邏輯在 topology.js。
window.createTopologyView = function createTopologyView({ paint, icon, states, demo, getData, onChange }) {
  const T = window.Topology, esc = window.UsageCommon.esc;
  // 示範與正式的系統名稱不同，分開儲存，避免互相覆蓋
  const storeKey = T.STORAGE_KEY + (demo ? '-demo' : '');
  const scope = () => config.view, noun = () => T.NOUN[config.view];
  const links = () => config[T.FIELD[config.view]];
  const groups = () => scope() === 'api' ? T.groupHosts(getData().items) : getData().systems;
  const labels = { ...states, impacted: '受影響', degraded: '可能降級', missing: '未監控' };
  let config = load();

  function load() {
    try {
      const raw = localStorage.getItem(storeKey);
      if (raw) return T.normalize(JSON.parse(raw));
    } catch { /* 讀不到或內容損壞時使用預設 */ }
    return T.normalize(demo ? T.DEMO : T.DEFAULTS);
  }
  function save(next, note) {
    config = T.normalize(next);
    let message = note;
    try { localStorage.setItem(storeKey, JSON.stringify(config)); }
    catch { message = '已套用，但瀏覽器無法儲存，重新整理後會消失'; }
    paintDialog(message);
    onChange();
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

  function edge(l, a, b) {
    const back = b.x <= a.x;
    const x1 = a.x + a.w / 2, x2 = b.x - b.w / 2;
    // 循環依賴的回頭線從節點下緣繞行
    const bend = Math.max(18, (x2 - x1) / 2), low = Math.max(a.y + a.h / 2, b.y + b.h / 2) + 16;
    const d = back
      ? `M${a.x.toFixed(1)} ${(a.y + a.h / 2).toFixed(1)} C${a.x.toFixed(1)} ${low.toFixed(1)} ${b.x.toFixed(1)} ${low.toFixed(1)} ${b.x.toFixed(1)} ${(b.y + b.h / 2 + 3).toFixed(1)}`
      : `M${x1.toFixed(1)} ${a.y.toFixed(1)} C${(x1 + bend).toFixed(1)} ${a.y.toFixed(1)} ${(x2 - bend).toFixed(1)} ${b.y.toFixed(1)} ${(x2 - 3).toFixed(1)} ${b.y.toFixed(1)}`;
    return `<path class="tp-link${l.hot ? ' is-hot' : ''}" data-dep="${l.kind}" d="${d}" marker-end="url(#${l.hot ? 'tpHot' : 'tpArrow'})"><title>${esc(`${l.from} 依賴 ${l.to}（${T.KINDS[l.kind]}）`)}</title></path>`;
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

  // 下拉選單：全圖，或單獨查閱某台主機（網域）／某個系統。選項不含狀態，避免資料更新時重建而收起選單。
  function focusOptions() {
    const data = getData();
    const group = (view, label, list) => {
      const count = new Map(list.map(s => [s.name, s.rows.length]));
      const names = new Set([...count.keys(), ...config[T.FIELD[view]].flatMap(l => [l.from, l.to])]);
      const picked = config.view === view ? config.focus : '';
      if (picked) names.add(picked);
      const options = [...names].sort((a, b) => a.localeCompare(b, 'zh-TW')).map(n =>
        `<option value="${esc(`${view}:${n}`)}"${n === picked ? ' selected' : ''}>${esc(n)}（${count.has(n) ? `${count.get(n)} 支 API` : '未監控'}）</option>`).join('');
      return options && `<optgroup label="${label}">${options}</optgroup>`;
    };
    return `<option value="">全圖</option>${group('api', '主機（API 網域）', T.groupHosts(data.items))}${group('system', '系統', data.systems)}`;
  }

  function render(mapBox, sideBox, sub) {
    const data = getData(), api = scope() === 'api', list = groups();
    const g = T.analyze(config, list, scope());
    const rowsOf = new Map(list.map(s => [s.name, s.rows]));
    const offline = data.offline.includes('monitors'), pending = data.pending.includes('monitors');
    const blind = offline || pending;
    if (sub) sub.textContent = blind ? '等待 API 資料' : `${config.focus ? `${config.focus} · ` : ''}${g.links.length} 條關聯 · ${g.affected.length} 個受影響`;

    const at = new Map(g.nodes.map(n => [n.name, n]));
    const marker = (id, cls) => `<marker id="${id}" class="${cls}" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 Z"/></marker>`;
    paint(mapBox, `
      <div class="ck-map-title tp-head">
        <span class="tp-views" role="group" aria-label="拓撲分類方式">
          <button type="button" data-topo-view="system" data-id="view-system" aria-pressed="${!api}">依系統</button>
          <button type="button" data-topo-view="api" data-id="view-api" aria-pressed="${api}">依 API</button>
        </span>
        <select class="tp-focus" data-topo-focus data-id="focus" aria-label="查閱範圍">${focusOptions()}</select>
        <span class="tp-note" title="${api ? '同網域視為同一主機。' : ''}箭頭指向被依賴的${noun()}">箭頭指向被依賴方</span>
      </div>
      <div class="tp-canvas"></div>
      <div class="ck-map-foot"><span><i class="tp-key"></i>強依賴</span><span><i class="tp-key is-weak"></i>弱依賴</span><span><i class="tp-key is-hot"></i>影響路徑</span></div>`);
    // 圖面另外更新，狀態變動時不會動到上方的下拉選單
    paint(mapBox.querySelector('.tp-canvas'), `${g.nodes.length ? `<svg class="ck-map-svg tp-svg" viewBox="0 0 ${g.width} ${g.height}" role="group" aria-label="系統關聯拓撲圖">
        <defs>${marker('tpArrow', 'tp-arrow')}${marker('tpHot', 'tp-arrow is-hot')}</defs>
        ${g.isolated.length ? `<text class="tp-iso" x="${g.width / 2}" y="${(g.isolatedTop + 8).toFixed(1)}" text-anchor="middle">未設定關聯</text>` : ''}
        ${g.links.map(l => edge(l, at.get(l.from), at.get(l.to))).join('')}
        ${g.nodes.map(n => {
          const why = n.causes.length ? `，來源：${n.causes.join('、')}` : '';
          const rows = rowsOf.get(n.name) || [];
          const bad = rows.filter(r => r.level === 'red').length;
          const shared = !api ? 0 : new Set(rows.map(r => r.m.system || '未分類')).size;
          const status = labels[n.state] + (bad ? ` ${bad}/${rows.length}` : '') + (shared > 1 ? ` · ${shared} 個系統共用` : '');
          const tip = `${n.name} · ${status}${why}`;
          const head = n.y - n.h / 2 + 11;
          const small = n.cols === 1;
          return `<g class="${n.missing ? 'tp-node' : 'ck-node tp-node'}${n.name === config.focus ? ' is-focus' : ''}" data-state="${n.state}" ${n.missing ? 'role="img"' : `data-kind="${api ? 'host' : 'system'}" data-id="${esc(n.name)}" tabindex="0" role="button"`} aria-label="${esc(tip)}">
            <title>${esc(tip)}</title>
            <rect x="${(n.x - n.w / 2).toFixed(1)}" y="${(n.y - n.h / 2).toFixed(1)}" width="${n.w}" height="${n.h}" rx="5"/>
            <text class="tp-name${small ? ' is-small' : ''}" x="${n.x.toFixed(1)}" y="${(head - 1.5).toFixed(1)}" text-anchor="middle">${esc(clip(n.name, small ? 15 : Math.floor(n.w / 5.4)))}</text>
            <text class="tp-state" x="${n.x.toFixed(1)}" y="${(head + 7.5).toFixed(1)}" text-anchor="middle">● ${esc(small ? labels[n.state] + (bad && rows.length > 1 ? ` ${bad}/${rows.length}` : '') : status)}</text>
            ${apiCells(n, rows)}
          </g>`;
        }).join('')}
      </svg>` : `<div class="cockpit-empty tp-empty">${pending ? '正在連線…' : config.focus ? `目前沒有 ${esc(config.focus)} 的監控資料，請改選其他範圍` : links().length || data.systems.length ? `沒有可顯示的${noun()}` : '尚未設定 API 監控'}</div>`}`);

    paint(sideBox, `<div class="ck-map-title">故障影響範圍</div>${side(g, blind, offline)}`);
  }

  function side(g, blind, offline) {
    if (!g.links.length) {
      return `<div class="cockpit-empty tp-empty"><span>${config.focus ? `${esc(config.focus)} 尚未設定關聯` : `尚未設定${noun()}之間的依賴`}</span>
        <button type="button" class="tp-setup" data-topo-open>設定關聯</button></div>`;
    }
    if (blind) return `<div class="cockpit-empty tp-empty">${offline ? 'API 來源中斷，暫時無法判斷影響' : '正在連線…'}</div>`;
    const size = n => n.blast.strong.length + n.blast.weak.length;
    const rows = g.nodes.filter(n => !n.missing && (n.state === 'red' || size(n) || n.name === config.focus))
      .sort((a, b) => (b.name === config.focus) - (a.name === config.focus) || (b.state === 'red') - (a.state === 'red') || size(b) - size(a));
    const shown = rows.slice(0, 5);
    return `<div class="ck-reset-list">${g.failed.length ? '' : `<p class="tp-ok">目前沒有異常${noun()}</p>`}${shown.map(n => {
      const names = [...n.blast.strong, ...n.blast.weak].join('、');
      const red = n.state === 'red';
      const from = red && n.strongCauses.length ? `可能受 ${n.strongCauses.join('、')} 牽連` : '';
      const text = from || (names ? `${red ? '影響' : '若中斷會影響'} ${names}` : `沒有其他${noun()}依賴它`);
      return `<button type="button" class="ck-reset-row" data-kind="${scope() === 'api' ? 'host' : 'system'}" data-id="${esc(n.name)}" data-level="${red ? 'red' : 'unknown'}" title="${esc(n.name + ' · ' + text)}">
        <b>${esc(n.name)}</b><span>${esc(text)}</span><strong>${size(n)}</strong></button>`;
    }).join('')}${rows.length > shown.length ? `<p class="tp-more">另有 ${rows.length - shown.length} 個${noun()}</p>` : ''}</div>`;
  }

  // ---------- 設定視窗 ----------
  const dlg = document.createElement('dialog');
  dlg.id = 'topologyDlg';
  dlg.setAttribute('aria-labelledby', 'topologyTitle');
  dlg.innerHTML = `
    <header><h2 id="topologyTitle">系統關聯拓撲設定</h2><button type="button" class="wl-close" title="關閉" aria-label="關閉">${icon('close')}</button></header>
    <div class="wl-body">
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
      <label class="wl-row wl-stats-toggle"><input type="checkbox" data-tp-isolated><span>顯示未設定關聯的項目</span></label>
      <div class="wl-sec">
        <div class="wl-label">匯出／匯入關聯設定（JSON）</div>
        <div class="wl-io-acts">
          <button type="button" data-tp-act="export">複製設定 JSON</button>
          <button type="button" data-tp-act="toggle-import">匯入設定…</button>
          <button type="button" data-tp-act="clear">清空關聯</button>
        </div>
        <div class="wl-import" hidden>
          <textarea rows="4" aria-label="拓撲設定 JSON" placeholder="貼上先前匯出的拓撲 JSON…"></textarea>
          <button type="button" data-tp-act="apply-import">套用匯入（取代目前設定）</button>
        </div>
      </div>
      <p class="wl-msg" role="status"></p>
    </div>`;
  document.body.append(dlg);
  const find = s => dlg.querySelector(s);
  const form = find('form'), clearBtn = find('[data-tp-act=clear]');
  let clearArmed = false;
  function disarm() { clearArmed = false; clearBtn.textContent = '清空關聯'; }

  function paintDialog(note = '') {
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
    find('.wl-msg').textContent = note;
  }

  function setView(view) {
    disarm();
    save({ ...config, view, focus: view === config.view ? config.focus : '' }, '');
  }
  // value 為「分類:名稱」，空字串代表目前分類的全圖
  function setFocus(value) {
    const cut = value.indexOf(':');
    disarm();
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
    const view = e.target.closest('[data-tp-view]');
    if (view) { setView(view.dataset.tpView); return; }
    const act = e.target.closest('[data-tp-act]')?.dataset.tpAct;
    if (!act) return;
    const box = find('.wl-import'), area = find('textarea');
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
    } else if (act === 'toggle-import') {
      box.hidden = !box.hidden;
      if (!box.hidden) area.focus();
    } else if (act === 'apply-import') {
      const res = T.importJSON(area.value, config);
      if (!res.ok) { paintDialog(res.error); return; }
      box.hidden = true;
      area.value = '';
      save(res.config, `已匯入 ${res.imported} 條關聯${res.skipped ? `，略過 ${res.skipped} 條無效或重複的項目` : ''}`);
    }
  });
  // 同一瀏覽器的其他分頁改了設定時跟著更新
  window.addEventListener('storage', e => {
    if (e.key !== storeKey && e.key !== null) return;
    config = load();
    disarm();
    if (dlg.open) paintDialog('其他分頁已更新設定');
    onChange();
  });

  return { render, open, setView, setFocus, close: () => { if (dlg.open) dlg.close(); }, hasLinks: () => links().length > 0 };
};
