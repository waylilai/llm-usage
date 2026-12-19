// =============================================================
//  帳號管理視窗：新增 / 編輯 / 登入 / 登出 / 排序 / 移除
// =============================================================
(() => {
  const A = window.accountsAPI;
  if (!A) {
    // 正常情況下 preload.js 會建立這個橋接。萬一載入失敗，至少給一句看得懂的話，
    // 而不是整個視窗白掉。
    document.body.innerHTML =
      '<p style="padding:24px;font:14px/1.7 system-ui;color:#b91c1c">'
      + '無法連接主程式（preload 橋接未載入）。請關閉視窗後重新開啟；'
      + '若持續發生，請重新安裝。</p>';
    return;
  }
  const U = window.usageAPI;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const cssEsc = s => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
  let state = { accounts: [], types: {}, results: [] };
  let editing = null; // null = 新增，否則是帳號 id
  const busyActs = new Map(); // id -> 'retry' | 'diag' | 'busy'

  async function load() {
    state = await A.get();
    $('#btnAdd').disabled = false;
    renderList();
    refreshDetect();
  }

  async function refreshDetect(showEmpty = false) {
    if (!A.detect) return;
    const box = $('#detectBanner');
    if (!box) return;
    try {
      const r = await A.detect();
      const cands = (r && r.candidates) || [];
      if (!cands.length) {
        if (showEmpty) {
          box.hidden = false;
          box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px"><span>✓ 已涵蓋所有偵測到的本機 AI 工具</span><button type="button" class="ghost" data-close-detect>關閉</button></div>';
          box.querySelector('[data-close-detect]').onclick = () => { box.hidden = true; };
        } else box.hidden = true;
        return;
      }
      box.hidden = false;
      box.innerHTML = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between">
        <div style="font-size:12.5px"><b>🔍 偵測到 ${cands.length} 個本機 AI 服務尚未加入：</b>${cands.map(c => `${esc(c.name)}（${esc(c.reason)}）`).join('、')}</div>
        <div style="display:flex;gap:6px">
          <button type="button" class="primary" id="btnAddAllDetected">一鍵全部加入</button>
          ${cands.map(c => `<button type="button" data-add-det="${esc(c.type)}">＋ ${esc(c.name)}</button>`).join('')}
        </div>
      </div>`;
      box.querySelector('#btnAddAllDetected').onclick = async e => {
        e.currentTarget.disabled = true;
        await A.addDetected(cands.map(c => c.type));
        await load();
      };
      box.querySelectorAll('[data-add-det]').forEach(btn => btn.onclick = async () => {
        btn.disabled = true;
        await A.addDetected([btn.dataset.addDet]);
        await load();
      });
    } catch { box.hidden = true; }
  }

  function statusOf(id) {
    const r = state.results.find(x => x.id === id);
    if (!r || r.code === 'LOADING') return { cls: '', text: '讀取中…' };
    const action = ['NOT_LOGGED_IN','NO_ORG'].includes(r.code) ? '請重新登入' : ['BAD_TOKEN','NEED_SETUP','NO_URL'].includes(r.code) ? '請編輯設定或檢查權限' : ['NETWORK','TIMEOUT'].includes(r.code) ? '請檢查網路後重試' : '可先重試；持續失敗請產生診斷';
    if (!r.ok) return { cls: 'bad', text: r.error + ' · ' + action + (r.lastSuccess ? '（上次成功：' + new Date(r.lastSuccess).toLocaleString() + '）' : '') };
    const parts = (r.windows || []).map(w => `${w.label} 剩 ${Math.round(100 - w.used)}%`);
    return { cls: 'ok', text: parts.join(' · ') };
  }

  function renderList() {
    const list = $('#list');
    if (!state.accounts.length) {
      list.innerHTML = '<div class="empty">還沒有帳號，按右上角「＋ 新增帳號」開始。</div>';
      return;
    }
    list.innerHTML = state.accounts.map((a, i) => {
      const t = state.types[a.type] || { label: a.type };
      const s = statusOf(a.id);
      return `
        <div class="acct" data-id="${esc(a.id)}" data-search="${esc([a.name,t.label,a.options.org].join(' '))}" data-favorite="${!!a.favorite}" data-bad="${s.cls==='bad'}">
          <span class="dot ${s.cls}"></span>
          <div>
            <div class="name">${esc(a.name)}${t.experimental ? '<span class="badge exp">實驗性</span>' : ''}</div>
            <div class="meta">${esc(t.label)}${a.options.org ? ' · 組織：' + esc(a.options.org) : ''}</div>
            <div class="status ${s.cls}">${esc(s.text)}</div>
          </div>
          <div class="btns">
            <button class="primary" data-act="login">${t.tokenOnly ? '設定' : '登入'}</button>
            <button data-act="retry" ${busyActs.get(a.id) === 'retry' ? 'disabled' : ''}>${busyActs.get(a.id) === 'retry' ? '重試中…' : '重試'}</button><button data-act="edit">編輯</button><button data-act="copy" title="複製此帳號設定並自動遞增順位">複製</button>
            ${t.tokenOnly ? '' : '<button data-act="logout" title="清除這個帳號的登入資料">登出</button>'}
            ${t.tokenOnly ? '' : `<button data-act="diag" title="讀不到額度時，把網站的原始回應存成檔案" ${busyActs.get(a.id) === 'diag' ? 'disabled' : ''}>${busyActs.get(a.id) === 'diag' ? '讀取中…' : '診斷'}</button>`}
            <button class="icon" data-act="up" title="往上移" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="icon" data-act="down" title="往下移" ${i === state.accounts.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="danger" data-act="remove">移除</button>
          </div>
        </div>`;
    }).join('');
  }

  $('#list').onclick = async e => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled) return;
    const id = b.closest('.acct')?.dataset.id;
    const a = state.accounts.find(x => x.id === id);
    if (!a) return;
    const t = state.types[a.type] || { label: a.type };
    try {
      switch (b.dataset.act) {
        case 'login': t.tokenOnly ? openEditor(a) : U.login(id); break;
        case 'edit': openEditor(a); break;
        case 'copy': openDuplicateEditor(a); break;
        case 'retry':
          if (busyActs.has(id)) return;
          busyActs.set(id, 'retry'); b.disabled = true; b.textContent = '重試中…';
          try { await A.retry(id); } finally { busyActs.delete(id); renderList(); }
          break;
        case 'logout':
          if (confirm(`要登出「${a.name}」嗎？之後需要重新登入。`)) { await A.logout(id); await load(); }
          break;
        case 'diag': {
          if (busyActs.has(id)) return;
          busyActs.set(id, 'diag'); b.disabled = true; b.textContent = '讀取中…';
          let r;
          try { r = await A.diagnose(id); } finally { busyActs.delete(id); renderList(); }
          if (!r.ok) { alert('診斷失敗：' + r.error); break; }
          const s = r.summary || {};
          if (confirm(
            `診斷完成\n\n` +
            Object.entries(s).map(([k, v]) => `${k}：${v}`).join('\n') + `\n\n` +
            `原始回應已存成：\n${r.file}\n\n` +
            `（已移除組織名稱、uuid 與長字串憑證；檔案內容可自行開啟確認）\n\n` +
            `要開啟存放資料夾嗎？`
          )) await A.openDiagFolder();
          break;
        }
        case 'up': await A.move(id, -1); await load(); break;
        case 'down': await A.move(id, 1); await load(); break;
        case 'remove':
          if (confirm(`確定要移除「${a.name}」嗎？這個帳號的登入資料也會一起清除。`)) {
            await A.remove(id); closeEditor(); await load();
          }
          break;
      }
    } catch (err) { alert('操作失敗：' + (err.message || err)); }
  };

  // ---------- 編輯器 ----------
  function buildTypeOptions(selected, lock) {
    const sel = $('#edType');
    sel.innerHTML = Object.entries(state.types).map(([k, t]) =>
      `<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(t.label)}${t.experimental ? '（實驗性）' : ''}</option>`
    ).join('');
    sel.disabled = !!lock;
  }

  function renderFields(typeKey, acct) {
    const t = state.types[typeKey] || { label: typeKey, fields: [] };
    $('#edNote').textContent = t.note || '';
    $('#edFields').innerHTML = (t.fields || []).map(f => {
      const isSet = acct && acct.secretsSet && acct.secretsSet[f.key];
      const val = acct && !f.secret ? (acct.options[f.key] || '') : '';
      const ph = f.secret && isSet ? '已設定（留空則不變更）' : (f.placeholder || '');
      return `
        <label class="field">
          <span>${esc(f.label)}${f.required ? ' *' : ''}</span>
          <div class="sub">
            <input data-key="${esc(f.key)}" ${f.secret ? 'type="password" autocomplete="off"' : ''}
                   value="${esc(val)}" placeholder="${esc(ph)}">
            ${f.secret && isSet ? `<button type="button" class="ghost" data-clear="${esc(f.key)}">清除</button>` : ''}
          </div>
        </label>`;
    }).join('');
    $('#edFields').querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { inp.style.borderColor = ''; }));
    $('#edFields').querySelectorAll('[data-clear]').forEach(b => b.onclick = () => {
      const inp = $(`#edFields input[data-key="${cssEsc(b.dataset.clear)}"]`);
      if (!inp) return;
      inp.value = '';
      inp.dataset.cleared = '1';
      inp.placeholder = '將會清除';
      b.remove();
    });
  }

  function openDuplicateEditor(acct) {
    const opts = { ...(acct.options || {}) };
    let nextName = `${acct.name} (2)`;
    if (acct.type === 'gemini') {
      const usedGu = new Set(state.accounts.filter(x => x.type === 'gemini').map(x => Number(x.options?.gu) || 0));
      let nextGu = (Number(opts.gu) || 0) + 1;
      while (usedGu.has(nextGu)) nextGu++;
      opts.gu = String(nextGu);
      nextName = `${acct.name.replace(/\s*\(\/u\/\d+\)|\s*\(\d+\)$/g, '')} (/u/${nextGu})`;
    } else {
      let n = 2;
      const base = acct.name.replace(/\s*\(\d+\)$/, '');
      const names = new Set(state.accounts.map(x => x.name));
      while (names.has(`${base} (${n})`)) n++;
      nextName = `${base} (${n})`;
    }
    openEditor({ ...acct, id: null, name: nextName.slice(0, 40), options: opts, secretsSet: {} }, true);
  }

  function openEditor(acct, isDuplicate = false) {
    editing = acct && !isDuplicate ? acct.id : null;
    document.getElementById('edTemporarySecrets').checked = !!acct?.temporarySecrets;
    document.getElementById('edFavorite').checked = !!acct?.favorite; document.getElementById('edCost').value = acct?.monthlyCost || 0; document.getElementById('edCurrency').value = acct?.currency || 'TWD';
    $('#edTitle').textContent = editing ? `編輯「${acct.name}」` : isDuplicate ? `複製「${acct.name}」` : '新增帳號';
    const typeKey = acct ? acct.type : Object.keys(state.types)[0];
    buildTypeOptions(typeKey, !!editing);
    $('#edName').value = acct ? acct.name : '';
    $('#edName').placeholder = (state.types[typeKey] || { label: typeKey }).label;
    renderFields(typeKey, acct);
    $('#editor').hidden = false;
    $('#editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#edName').focus();
  }

  function closeEditor() {
    $('#editor').hidden = true;
    editing = null;
  }

  $('#edType').onchange = () => {
    const k = $('#edType').value;
    $('#edName').placeholder = (state.types[k] || { label: k }).label;
    renderFields(k, null);
  };
  $('#btnAdd').disabled = true;
  $('#btnAdd').onclick = () => openEditor(null);
  if ($('#btnDetect')) $('#btnDetect').onclick = () => refreshDetect(true);
  $('#edCancel').onclick = closeEditor;

  $('#edSave').onclick = async () => {
    const type = $('#edType').value;
    const t = state.types[type];
    const values = {};
    for (const f of t.fields || []) {
      const inp = $(`#edFields input[data-key="${f.key}"]`);
      let v = inp.value.trim();
      if (f.secret && !v) v = editing && !inp.dataset.cleared ? null : '';
      values[f.key] = v;
      const acct = state.accounts.find(x => x.id === editing);
      const hasOld = f.secret && acct && acct.secretsSet[f.key] && !inp.dataset.cleared;
      if (f.required && !v && !hasOld) {
        inp.focus();
        inp.style.borderColor = '#f87171';
        return;
      }
    }
    const isNew = !editing;
    if ($('#edSave').disabled) return;
    $('#edSave').disabled = true;
    let saved; try { saved = await A.save({ id: editing, type, name: $('#edName').value.trim() || t.label, temporarySecrets: document.getElementById('edTemporarySecrets').checked, favorite: document.getElementById('edFavorite').checked, monthlyCost: document.getElementById('edCost').value, currency: document.getElementById('edCurrency').value, values }); } catch (e) { alert('無法儲存：' + e.message); return; }
    finally { $('#edSave').disabled = false; }
    closeEditor();
    await load();
    // 新增的網頁登入型帳號 → 直接打開登入視窗
    if (isNew && !t.tokenOnly) U.login(saved.id);
  };

  // ---------- 即時狀態 ----------
  U.onUpdate(results => { state.results = results; renderList(); });
  A.onImported(load);
  A.onFocus(id => flash(id));

  function flash(id) {
    const el = document.querySelector(`.acct[data-id="${cssEsc(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    const a = state.accounts.find(x => x.id === id);
    if (a && (state.types[a.type]?.tokenOnly || a.type === 'custom')) openEditor(a);
  }

  load().then(() => {
    const focus = new URLSearchParams(location.search).get('focus');
    if (focus) flash(focus);
  });
})();
