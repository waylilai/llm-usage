// 待決策匣：所有 AI 的核准、提問與「可能卡住」集中一處，可用鍵盤處理；另一頁是決策紀錄。
// 排序：即將逾時 → 高風險 → 其他，同級先來的在前。選取跟著項目走，不跟著位置走，清單變動不會按錯對象。
(() => {
  const C = window.UsageCommon, esc = C.esc, $ = id => document.getElementById(id);
  const isDemo = () => C.getMode() === 'demo' || !!window.__agentsData?.demo;
  const dlg = document.createElement('dialog');
  dlg.id = 'inbox';
  dlg.tabIndex = -1;
  dlg.setAttribute('aria-labelledby', 'inboxTitle');
  dlg.innerHTML = `
    <header><h2 id="inboxTitle">待決策匣</h2>
      <nav role="tablist">
        <button type="button" role="tab" data-tab="todo">待處理 <b></b></button>
        <button type="button" role="tab" data-tab="log">決策紀錄</button>
      </nav>
      <button type="button" class="ib-x" title="關閉（Esc）" aria-label="關閉">${window.stationIcon('close')}</button>
    </header>
    <section class="ib-todo">
      <div class="ib-list" role="listbox" tabindex="0" aria-label="待處理項目"></div>
      <div class="ib-main"><div class="ib-info"></div></div>
    </section>
    <section class="ib-log" hidden>
      <div class="ib-tools">
        <input type="search" placeholder="搜尋專案、題目、選擇或理由" aria-label="搜尋決策紀錄">
        <select aria-label="篩選紀錄"><option value="">全部</option><option value="ask">提問</option><option value="approve">核准</option><option value="high">高風險</option><option value="open">沒有回覆</option></select>
        <button type="button" data-act="csv">匯出 CSV</button>
        <button type="button" data-act="clear">清除全部</button>
      </div>
      <div class="ib-rows" tabindex="-1"></div>
    </section>
    <footer><span class="ib-keys"></span><span class="ib-msg" role="status"></span></footer>`;
  document.body.append(dlg);
  const q = s => dlg.querySelector(s);
  const list = q('.ib-list'), info = q('.ib-info'), main = q('.ib-main'), rowsBox = q('.ib-rows'), msg = q('.ib-msg');
  const { questionForm, prune } = window.createDecisionForms(isDemo);

  let agents = window.__agentsData?.agents || [], items = [], current = '', tab = 'todo';
  let safeAt = 0, armed = null, log = [], clearArmed = 0, logError = '';
  const KIND = { claude: 'Claude', codex: 'Codex', agy: 'AGY' };
  const srcName = s => KIND[s] || String(s || 'AI').toUpperCase();
  const RISK = { high: ['高風險', 0], ask: ['提問', 1], mid: ['需核准', 1], low: ['低風險', 2] };
  const say = text => { if (msg.textContent !== text) msg.textContent = text; };

  function build(now = Date.now()) {
    const out = [];
    for (const a of agents) {
      if (!a) continue;
      if (a.state === 'waiting') {
        const d = a.decision, level = d ? d.risk?.level || (d.kind === 'approve' ? 'mid' : 'ask') : '';
        const soon = d?.until && d.until - now < 20000;
        out.push({ key: d ? 'd:' + d.id : 'w:' + a.id, a, d, level, at: d?.at || a.last || now, rank: !d ? 3 : soon ? -1 : RISK[level][1] });
      } else if (a.stuck) out.push({ key: 's:' + a.id, a, at: a.last || now, rank: 4 });
    }
    return out.sort((x, y) => x.rank - y.rank || x.at - y.at);
  }
  const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分鐘'; };
  const headline = it => it.d ? window.DecisionText.question(it.d, it.d.questions[0]).split('\n') : [it.a.stuck && it.key[0] === 's' ? it.a.stuck.why[0].text : it.a.wait === 'approve' ? '等你在原視窗批准' : '等你在原視窗回答'];

  function paintBadge() {
    const n = items.filter(i => i.key[0] !== 's').length, stuckN = items.length - n;
    const badge = $('inboxCount');
    badge.hidden = !items.length;
    badge.textContent = n || stuckN;
    for (const b of [$('btnInbox'), $('wallInbox')]) {
      b.dataset.level = n ? 'wait' : stuckN ? 'stuck' : '';
      b.setAttribute('aria-label', `待決策匣，${n} 項待回覆${stuckN ? `，${stuckN} 位可能卡住` : ''}`);
    }
    q('[data-tab=todo] b').textContent = items.length || '';
  }
  function detail(it) {
    if (!it) return '<p class="ib-empty">目前沒有需要你處理的事。<br><small>AI 提問、等你核准或可能卡住時，會出現在這裡。</small></p>';
    const a = it.a, stuckHere = it.key[0] === 's';
    const off = isDemo() ? 'disabled title="示範模式無法使用"' : '';
    return `<h3>${esc(a.project)} <small>${esc(srcName(a.source))}</small></h3>
      ${stuckHere ? `<ul class="ib-why">${a.stuck.why.map(w => `<li>${esc(w.text)}</li>`).join('')}</ul><p>這是依動作次數推測的，不一定真的有問題。建議切回對話看一下，必要時中斷並補充指示。</p>`
        : it.d ? '' : '<p>這個請求沒有可以在這裡回覆的選項，請切回原本的對話視窗處理。</p>'}
      <div class="ib-acts">${it.d ? '' : `<button type="button" data-act="terminal" ${off}>切回對話</button>`}
        ${stuckHere ? `<button type="button" data-act="mute" ${off}>30 分鐘內不提醒</button>` : ''}</div>`;
  }
  let infoHtml = null, listHtml = null;
  function renderTodo() {
    let it = items.find(i => i.key === current);
    if (!it) {
      if (items.length) safeAt = performance.now() + 700;   // 剛換到下一筆：短暫不收按鍵，避免把上一筆的按鍵送給下一筆
      armed = null; it = items[0]; current = it?.key || '';
    }
    const html = items.map(i => {
      const [head, sub] = headline(i), stuckHere = i.key[0] === 's';
      const tag = stuckHere ? ['stuck', '可能卡住'] : i.d ? [i.level, RISK[i.level][0]] : ['term', '回原視窗'];
      return `<div role="option" id="ib-${esc(i.key)}" data-key="${esc(i.key)}" aria-selected="${i.key === current}">
        <span class="ib-tag" data-risk="${tag[0]}">${tag[1]}</span><b>${esc(i.a.project)}</b><time>${stuckHere ? '' : ago(i.at)}</time>
        <span class="ib-q">${esc(head)}</span>${sub ? `<code>${esc(sub)}</code>` : ''}</div>`;
    }).join('');
    if (html !== listHtml) { const top = list.scrollTop; list.innerHTML = listHtml = html; list.scrollTop = top; }
    list.setAttribute('aria-activedescendant', current ? 'ib-' + current : '');
    dlg.classList.toggle('ib-none', !items.length);
    const next = detail(it);
    if (next !== infoHtml) info.innerHTML = infoHtml = next;
    const form = it?.d ? questionForm(it.a) : null, old = main.querySelector('form');
    if (old !== form) { old?.remove(); if (form) info.after(form); }
    // 處理完的按鈕或清單消失後焦點會掉到頁面上，要接回來，快捷鍵才有用
    if (!dlg.contains(document.activeElement) || (document.activeElement === dlg && items.length)) (items.length ? list : dlg).focus({ preventScroll: true });
    const one = it?.d && it.d.questions.length === 1 && !it.d.questions[0].multiSelect;
    q('.ib-keys').textContent = !it ? 'Esc 關閉' : !it.d ? '↑↓ 選擇　Esc 關閉'
      : `↑↓ 選擇　${!one ? '在右側勾選後送出' : it.d.kind === 'approve' ? 'A 允許　D 拒絕' : '1～' + Math.min(9, it.d.questions[0].options.length) + ' 選項'}　N 補充說明　T 交回終端機`;
  }
  function select(key) {
    if (!key || key === current) return;
    current = key; armed = null; say('');
    renderTodo();
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }
  function update() {
    items = build();
    prune(agents);
    paintBadge();
    if (dlg.open && tab === 'todo') renderTodo();
  }

  // ---------- 決策紀錄 ----------
  const OUT = { answered: '已回覆', deferred: '交回終端機', timeout: '逾時，交回終端機', cancelled: '未回覆，AI 已繼續或中斷' };
  const dt = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hourCycle: 'h23', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const label = s => String(s).replace(/^(✅|❌)\s*/, '');
  const answerOf = (r, x) => x.picks.map(n => label(x.options[n]?.label || '')).filter(Boolean).join('、') || (r.outcome === 'answered' ? '自訂回覆' : OUT[r.outcome] || '');
  const askOf = (r, x) => window.DecisionText.question(r, x);
  const api = (init = {}) => C.fetchJSON('/api/decisions', { ...init, headers: { 'content-type': 'application/json', 'x-widget-action': 'decisions' } });
  async function loadLog() {
    logError = '';
    if (isDemo()) { log = []; logError = '示範模式不會保存決策紀錄。'; return renderLog(); }
    try { log = (await api()).items || []; } catch { logError = '讀不到決策紀錄，請確認桌面程式已更新並正在執行。'; }
    renderLog();
  }
  function matches() {
    const words = q('.ib-tools input').value.trim().toLowerCase().split(/\s+/).filter(Boolean), f = q('.ib-tools select').value;
    return log.filter(r => (!f || (f === 'high' ? r.risk === 'high' : f === 'open' ? r.outcome !== 'answered' : r.kind === f))
      && words.every(w => [r.project, srcName(r.source), r.note, r.reason, ...r.questions.flatMap(x => [askOf(r, x), answerOf(r, x)])].join('\n').toLowerCase().includes(w)));
  }
  function renderLog() {
    const hit = matches();
    q('.ib-keys').textContent = log.length ? `共 ${log.length} 筆${hit.length !== log.length ? `，符合 ${hit.length} 筆` : ''}${hit.length > 200 ? '，顯示最近 200 筆' : ''}` : '';
    q('[data-act=csv]').disabled = !hit.length; q('[data-act=clear]').disabled = !log.length;
    rowsBox.innerHTML = hit.slice(0, 200).map(r => `<article data-id="${esc(r.id)}">
      <div class="ib-meta"><time>${dt.format(r.t)}</time><b>${esc(r.project)}</b><span>${esc(srcName(r.source))}</span>
        ${r.risk === 'high' ? `<span class="ib-tag" data-risk="high">${esc(r.why || '高風險')}</span>` : ''}<span class="ib-wait">${r.outcome === 'answered' ? `${Math.max(1, Math.round(r.waitMs / 1000))} 秒後回覆` : ''}</span></div>
      ${r.questions.map(x => { const [h, ...c] = askOf(r, x).split('\n'); return `<p>${esc(h)}</p>${c.length ? `<code>${esc(c.join('\n'))}</code>` : ''}
        <p class="ib-ans" data-out="${esc(r.outcome)}">→ ${esc(answerOf(r, x))}</p>
        <details><summary>當時的選項</summary><ul>${x.options.map((o, n) => `<li${x.picks.includes(n) ? ' class="on"' : ''}>${esc(label(o.label))}${o.description ? `<small>${esc(o.description)}</small>` : ''}</li>`).join('')}</ul></details>`; }).join('')}
      ${r.note ? `<p class="ib-note">補充說明：${esc(r.note)}</p>` : ''}
      <label>理由<input maxlength="1000" value="${esc(r.reason)}" placeholder="可事後補寫為什麼這樣決定" data-reason></label></article>`).join('')
      || `<p class="ib-empty">${esc(logError || (log.length ? '沒有符合的紀錄' : '還沒有決策紀錄。在畫面上回覆 AI 後會自動記下來；在終端機回覆的不會記錄。'))}</p>`;
  }
  async function saveReason(input) {
    const id = input.closest('article').dataset.id, r = log.find(x => x.id === id), text = input.value.trim();
    if (!r || r.reason === text) return;
    try { Object.assign(r, (await api({ method: 'POST', body: JSON.stringify({ action: 'reason', id, text }) })).item); input.value = r.reason; say('理由已儲存'); }
    catch { say('理由沒有存成功，請再試一次'); }
  }
  function csv() {
    // 開頭是 = + - @ 的內容補上單引號，避免試算表當成公式執行
    const cell = v => { const s = String(v ?? ''); return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'; };
    const lines = [['時間', '專案', '平台', '類型', '風險', '題目', '選項', '決定', '補充說明', '理由', '等待秒數']];
    for (const r of matches()) for (const x of r.questions) lines.push([new Date(r.t).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }), r.project, srcName(r.source),
      r.kind === 'approve' ? '核准' : '提問', r.risk === 'high' ? '高：' + r.why : '', askOf(r, x), x.options.map(o => label(o.label)).join('／'), answerOf(r, x), r.note, r.reason, Math.round(r.waitMs / 1000)]);
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = '決策紀錄.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ---------- 開關與操作 ----------
  function show(next) {
    tab = next; say(''); disarmClear();
    dlg.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    q('.ib-todo').hidden = tab !== 'todo'; q('.ib-log').hidden = tab !== 'log';
    if (tab === 'todo') { update(); list.focus({ preventScroll: true }); } else { q('.ib-keys').textContent = ''; loadLog(); q('.ib-tools input').focus(); }
  }
  function open(next = 'todo') {
    if (!dlg.open) { items = build(); current = items[0]?.key || ''; dlg.showModal(); }
    show(next);
  }
  function disarmClear() { clearArmed = 0; q('[data-act=clear]').textContent = '清除全部'; }
  const act = {
    async terminal() {
      const it = items.find(i => i.key === current); if (!it) return;
      say('正在尋找對話視窗…');
      try {
        const r = await C.fetchJSON('/api/agent-open?' + new URLSearchParams({ id: it.a.id, target: 'terminal' }), { method: 'POST', headers: { 'x-widget-action': 'open-agent' } });
        say(!r.ok ? r.error || '無法開啟對話視窗' : r.mode === 'focused' ? '已切回對話視窗' : r.mode === 'resumed' ? '已啟動對話續接' : '已開啟專案終端機，請手動續接對話');
      } catch { say('無法開啟，請確認桌面程式正在執行'); }
    },
    async mute() {
      const it = items.find(i => i.key === current); if (!it) return;
      try { await C.fetchJSON('/api/agent-stuck?id=' + encodeURIComponent(it.a.id), { method: 'POST', headers: { 'x-widget-action': 'agent-stuck' } }); window.dispatchEvent(new Event('robot-refresh')); }
      catch { say('設定失敗，請確認桌面程式正在執行'); }
    },
    csv,
    async clear() {
      if (Date.now() - clearArmed > 4000) { clearArmed = Date.now(); q('[data-act=clear]').textContent = '再按一次確認清除'; setTimeout(() => { if (Date.now() - clearArmed >= 4000) disarmClear(); }, 4100); return; }
      disarmClear();
      try { await api({ method: 'POST', body: '{"action":"clear"}' }); log = []; renderLog(); say('決策紀錄已清除'); } catch { say('清除失敗，請再試一次'); }
    }
  };
  dlg.addEventListener('click', e => {
    if (e.target === dlg || e.target.closest('.ib-x')) return dlg.close();
    const t = e.target.closest('[data-tab]'); if (t) return show(t.dataset.tab);
    const row = e.target.closest('[data-key]'); if (row) return select(row.dataset.key);
    const b = e.target.closest('[data-act]'); if (b && !b.disabled) act[b.dataset.act]();
  });
  q('.ib-tools').addEventListener('input', renderLog);
  rowsBox.addEventListener('change', e => { if (e.target.matches('[data-reason]')) saveReason(e.target); });
  dlg.addEventListener('keydown', async e => {
    e.stopPropagation();                                   // 不讓 3D 場景與命令面板收到
    if (tab !== 'todo' || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input[type=text],input[type=search]')) return;
    const i = items.findIndex(x => x.key === current), it = items[i];
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.target.matches('input')) {
      e.preventDefault();
      return select(items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.key);
    }
    if (!it?.d || e.repeat || performance.now() < safeAt) return;
    const form = questionForm(it.a), key = e.key.toLowerCase(), qs = it.d.questions, approve = it.d.kind === 'approve';
    if (key === 'n') { e.preventDefault(); return form.querySelector('.rf-note')?.focus(); }
    if (key === 't' && !isDemo()) { e.preventDefault(); return form.defer(); }
    if (qs.length !== 1 || qs[0].multiSelect) return;
    const pick = approve ? { a: 0, d: 1 }[key] : /^[1-9]$/.test(key) ? +key - 1 : undefined;
    if (pick === undefined || pick >= qs[0].options.length) return;
    e.preventDefault();
    if (approve && pick === 0 && it.level === 'high' && !(armed?.id === it.d.id && Date.now() - armed.t < 4000)) {
      armed = { id: it.d.id, t: Date.now() };
      return form.say('高風險操作：確認要允許，請在 4 秒內再按一次 A。');
    }
    armed = null;
    await form.decide(pick);
  });
  window.addEventListener('keydown', e => {
    if (e.key.toLowerCase() !== 'i' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]') || document.querySelector('.isl-games:not([hidden])')) return;
    e.preventDefault(); open();
  });
  $('btnInbox').onclick = () => open();
  $('wallInbox').onclick = () => open();
  window.addEventListener('agents-data', e => { agents = e.detail?.agents || []; update(); });
  setInterval(() => { if (dlg.open && tab === 'todo' && !document.hidden) { items = build(); renderTodo(); } }, 1000);
  update();
  window.__inbox = { open, close: () => dlg.close() };
})();
