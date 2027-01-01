// =============================================================
//  API 監控設定視窗：逐一新增 / 編輯 / 測試 / 暫停 / 排序 / 移除
// =============================================================
(() => {
  const M = window.monitorsAPI;
  if (!M) {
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

  let monitors = [];
  let summaries = [];
  let editing = null;
  let headersCleared = false;
  const checkingIds = new Set();

  const LEVEL_TEXT = { green: '正常', yellow: '注意', red: '異常', unknown: '等待第一次檢查', paused: '已暫停' };

  const ago = t => {
    if (!t) return '—';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    return s < 60 ? `${s} 秒前` : s < 3600 ? `${Math.round(s / 60)} 分鐘前` : `${Math.round(s / 3600)} 小時前`;
  };

  // 燈點和群組計數用「恢復後」的燈號：API 連續成功 2 次就回到綠燈，不用等 1 小時（判斷在 web/common.js，網頁版也用同一個）
  // 原本的 1 小時燈號留在 hourLevel，下面「一小時健康度」那行照實顯示
  const settle = list => (window.UsageCommon && window.UsageCommon.settleLevels ? window.UsageCommon.settleLevels(list) : list);

  async function load() {
    const r = await M.get();
    monitors = r.monitors; summaries = settle(r.summaries);
    render();
  }

  function render() {
    const list = $('#list');
    if (!monitors.length) {
      list.innerHTML = '<div class="empty">還沒有監控項目，按右上角「＋ 新增監控」加入 API、網頁、主機或連接埠。</div>';
      return;
    }
    // 依系統別分組（保留原本的排列順序）
    const expanded = new Set([...list.querySelectorAll('.acct details[open]')].map(el=>el.closest('.acct').dataset.id));
    const systems = [...new Set(monitors.map(m => m.system || '未分類'))];
    $('#systemList').innerHTML = systems.map(s => `<option value="${esc(s)}">`).join('');
    const ordered = systems.flatMap(sys => monitors.filter(m => (m.system || '未分類') === sys));
    let lastSys = null;
    list.innerHTML = ordered.map(m => {
      const i = monitors.indexOf(m);
      const sys = m.system || '未分類';
      let head = '';
      if (sys !== lastSys) {
        lastSys = sys;
        const inSys = summaries.filter(x => (x.system || '未分類') === sys);
        const n = lv => inSys.filter(x => x.level === lv).length;
        head = `<div class="group-head">${esc(sys)}<span class="cnt"><span class="g">${n('green')}</span><span class="y">${n('yellow')}</span><span class="r">${n('red')}</span></span></div>`;
      }
      return head + renderOne(m, i);
    }).join('');
    for (const row of list.querySelectorAll('.acct')) {
      if (expanded.has(row.dataset.id)) row.querySelector('details').open = true;
    }
  }

  function renderOne(m, i) {
      const s = summaries.find(x => x.id === m.id) || {};
      const bars = (s.recent || []).map(r =>
        `<i class="${r.ok ? '' : 'bad'}" style="height:${r.ok ? Math.max(4, Math.min(16, 4 + r.ms / 80)) : 16}px" title="${esc(r.ok ? r.ms + ' ms' : r.err)}"></i>`).join('');
      return `
        <div class="acct" data-id="${esc(m.id)}" data-search="${esc([m.name,m.system,s.host,m.method].join(' '))}" data-favorite="${!!m.favorite}" data-bad="${['red','yellow'].includes(s.level) || ['red','yellow'].includes(s.current)}">
          <span class="light ${s.level || 'unknown'}" title="${LEVEL_TEXT[s.level] || ''}${s.hourLevel ? '（已恢復）' : ''}"></span>
          <div>
            <div class="name">${esc(m.name)}<span class="badge">${esc(m.method)}</span></div>
            <div class="meta">${esc(s.host || m.url)}</div>
            <div class="stats">
              <span>1 小時異常 <b>${s.fails ?? 0}</b> 次</span>
              <span>檢查成功率 <b>${s.uptime ?? '—'}${s.uptime != null ? '%' : ''}</b></span>
              <span>P95 <b>${s.p95Ms == null ? '—' : s.p95Ms + ' ms'}</b></span><span>平均 <b>${s.avgMs ?? '—'}${s.avgMs != null ? ' ms' : ''}</b></span>
              <span>上次檢查 <b>${ago(s.last && s.last.t)}</b></span>
            </div>
            ${s.last && !s.last.ok ? `<div class="err">最近一次：${esc(s.last.err)}</div>` : ''}
            <div>目前：${LEVEL_TEXT[s.current] || '等待'} · 一小時健康度：${LEVEL_TEXT[s.hourLevel || s.level] || '等待'}${s.hourLevel ? '（已恢復）' : ''}${s.stale && s.last && m.enabled ? ' · 資料過期' : ''}</div><details><summary>長期統計與故障時間軸</summary>${(s.periods || []).map(p => `<p>${p.days} 天：${p.samples} 次，成功 ${p.successRate ?? '—'}%，P95 ${p.p95 ?? '—'} ms</p>`).join('')}<p>統計為有執行檢查期間的樣本，程式關閉期間不計入。</p>${(s.timeline || []).slice(-20).reverse().map(r => `<div>${new Date(r.t).toLocaleString()} ${esc(r.err)}</div>`).join('')}</details><div class="bars">${bars}</div>
          </div>
          <div class="btns">
            <button class="primary" data-act="check" ${checkingIds.has(m.id) ? 'disabled' : ''}>${checkingIds.has(m.id) ? '檢查中…' : '立即檢查'}</button>
            <button data-act="edit">編輯</button><button data-act="copy">複製</button>
            <button data-act="toggle">${m.enabled ? '暫停' : '啟用'}</button>
            <button class="icon" data-act="up" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="icon" data-act="down" ${i === monitors.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="danger" data-act="remove">移除</button>
          </div>
        </div>`;
  }

  $('#list').onclick = async e => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled) return;
    const id = b.closest('.acct')?.dataset.id;
    const m = monitors.find(x => x.id === id);
    if (!m) return;
    try {
      switch (b.dataset.act) {
        case 'check':
          if (checkingIds.has(id)) return;
          checkingIds.add(id); b.disabled = true; b.textContent = '檢查中…';
          try { await M.checkNow(id); }
          catch (err) { alert('檢查失敗：' + err.message); }
          finally { checkingIds.delete(id); render(); }
          break;
        case 'edit': openEditor(m); break;
        case 'copy': openEditor({ ...m, id: null, name: m.name + ' 副本', enabled: false, headersSet: false }); break;
        case 'toggle': await M.toggle(id); await load(); break;
        case 'up': await M.move(id, -1); await load(); break;
        case 'down': await M.move(id, 1); await load(); break;
        case 'remove':
          if (confirm(`確定要移除「${m.name}」嗎？它的檢查紀錄也會一起刪除。`)) { await M.remove(id); closeEditor(); await load(); }
          break;
      }
    } catch (err) { alert('操作失敗：' + (err.message || err)); }
  };

  // ---------- 編輯器 ----------
  const F = id => $('#' + id);
  let testVersion = 0;
  function invalidateTest() {
    testVersion++;
    F('edTest').disabled = false;
    F('testResult').hidden = true;
    for (const id of ['fUrl', 'fHost', 'fPort']) F(id).style.borderColor = '';
  }
  F('editor').addEventListener('input', invalidateTest);

  function updateHint() {
    const yRaw = Number(F('fYellow').value), rRaw = Number(F('fRed').value);
    const y = Number.isFinite(yRaw) && yRaw >= 1 ? Math.round(yRaw) : 1;
    const r = F('fRed').value === '' ? 5 : (Number.isFinite(rRaw) && rRaw >= 0 ? Math.round(rRaw) : 5);
    const ivRaw = Number(F('fInterval').value);
    const iv = Number.isFinite(ivRaw) && ivRaw > 0 ? ivRaw : 60;
    const perHour = Math.floor(3600 / Math.max(10, iv));
    const range = r === 0 ? '正常 0 次，異常 1 次即亮紅燈'
      : y > r ? '黃燈門檻不可大於紅燈門檻'
      : `正常 0${y > 1 ? `～${y - 1}` : ''} 次，注意 ${y}～${r} 次，異常超過 ${r} 次`;
    F('lightHint').textContent = `近 1 小時內的失敗次數　${range}。每小時約檢查 ${perHour} 次。`;
  }
  ['fYellow', 'fRed', 'fInterval'].forEach(id => F(id).addEventListener('input', updateHint));

  let kind = 'API';
  const kindFor = m => ['WEB', 'PING', 'TCP'].includes(m?.method) ? m.method : 'API';
  // 換類型時只切換欄位顯示，已經填的內容不清掉
  function setKind(k) {
    kind = k;
    for (const b of F('fKind').children) b.setAttribute('aria-pressed', String(b.dataset.kind === k));
    for (const el of F('editor').querySelectorAll('[data-for]')) el.hidden = !el.dataset.for.split(' ').includes(k);
    F('fUrl').placeholder = k === 'WEB' ? 'https://www.example.com' : 'https://api.example.com/health';
    F('textLabel').textContent = k === 'WEB' ? '頁面要包含的文字（選填）' : k === 'TCP' ? '連線後要收到的文字（選填）' : '回應要包含的文字（選填）';
    F('fText').placeholder = k === 'TCP' ? '例如 SSH-2.0' : k === 'WEB' ? '例如 頁尾文字' : '例如 "status":"ok"';
    F('editor').dataset.kind = k;
    F('editor').dispatchEvent(new Event('input'));
  }
  const mainField = () => ['PING', 'TCP'].includes(kind) ? F('fHost') : F('fUrl');
  F('fKind').onclick = e => { const b = e.target.closest('[data-kind]'); if (b) { setKind(b.dataset.kind); mainField().focus(); } };

  function openEditor(m) {
    editing = m ? m.id : null;
    F('fSessionOnly').checked = !!m?.sessionOnly;
    F('fEnabled').checked = m ? m.enabled : false; F('fFavorite').checked = !!m?.favorite; F('fFailStreak').value = m?.failStreak || 2; F('fRecoverStreak').value = m?.recoverStreak || 2;
    headersCleared = false;
    F('edTitle').textContent = editing ? `編輯「${m.name}」` : '新增監控';
    F('fSystem').value = m && m.system !== '未分類' ? m.system : '';
    F('fName').value = m ? m.name : '';
    F('fMethod').value = m && kindFor(m) === 'API' ? m.method : 'GET';
    const target = ['PING', 'TCP'].includes(m?.method) ? /^\w+:\/\/(.*?)(?::(\d+))?$/.exec(m.url) : null;
    F('fUrl').value = m && !target ? m.url : '';
    F('fHost').value = target ? target[1] : ''; F('fPort').value = target?.[2] || '';
    F('fBody').value = m ? m.body : '';
    F('fHeaders').value = '';
    F('fHeaders').placeholder = m && m.headersSet ? '已設定（留空則不變更）' : 'Authorization: Bearer xxx';
    F('clearHeaders').hidden = !(m && m.headersSet);
    F('fExpect').value = m ? m.expectStatus : '';
    F('fTimeout').value = m ? m.timeoutSec : '';
    F('fText').value = m ? m.expectText : '';
    F('fSlow').value = m && m.slowMs ? m.slowMs : '';
    F('fInterval').value = m ? m.intervalSec : '';
    F('fYellow').value = m ? m.yellowFrom : '';
    F('fRed').value = m ? m.redAbove : '';
    $('#editor').querySelectorAll('details').forEach(d => { d.open = false; });
    setKind(kindFor(m));
    invalidateTest();
    updateHint();
    $('#editor').hidden = false;
    $('#editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
    mainField().focus();
  }

  function closeEditor() { $('#editor').hidden = true; editing = null; }

  F('clearHeaders').onclick = () => {
    F('fHeaders').value = '';
    headersCleared = true;
    F('fHeaders').placeholder = '將會清除';
    F('clearHeaders').hidden = true;
    invalidateTest();
  };

  function formValue() {
    const host = ['PING', 'TCP'].includes(kind), h = host ? '' : F('fHeaders').value, name = F('fHost').value.trim();
    const url = !host ? F('fUrl').value : kind === 'PING' ? 'ping://' + name : `tcp://${/^[^[]*:.*:/.test(name) ? `[${name}]` : name}:${F('fPort').value.trim()}`;
    return {
      id: editing, sessionOnly: F('fSessionOnly').checked, enabled: F('fEnabled').checked, favorite: F('fFavorite').checked, failStreak: F('fFailStreak').value, recoverStreak: F('fRecoverStreak').value,
      system: F('fSystem').value, name: F('fName').value, method: kind === 'API' ? F('fMethod').value : kind, url,
      body: F('fBody').value,
      headers: h.trim() ? h : (editing && !headersCleared && !host ? null : ''),
      expectStatus: F('fExpect').value, timeoutSec: F('fTimeout').value,
      expectText: F('fText').value, slowMs: F('fSlow').value,
      intervalSec: F('fInterval').value, yellowFrom: F('fYellow').value, redAbove: F('fRed').value
    };
  }

  function needUrl() {
    const miss = [mainField(), ...(kind === 'TCP' ? [F('fPort')] : [])].find(el => !el.value.trim());
    if (!miss) return false;
    miss.focus(); miss.style.borderColor = '#f87171';
    return true;
  }

  F('edTest').onclick = async () => {
    if (F('edTest').disabled || needUrl()) return;
    const version = ++testVersion;
    F('edTest').disabled = true;
    const box = F('testResult');
    box.hidden = false; box.className = 'test'; box.textContent = '測試中…';
    try {
      const r = await M.test(formValue());
      if (version !== testVersion) return;
      box.className = 'test ' + (r.ok ? 'ok' : 'bad');
      box.textContent = r.ok
        ? `正常 · ${r.status ? `狀態碼 ${r.status}，` : ''}${r.ms} ms`
        : `異常 · ${r.err}${r.status ? `（狀態碼 ${r.status}）` : ''}，${r.ms} ms`;
    } catch (e) {
      if (version !== testVersion) return;
      box.className = 'test bad';
      box.textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    } finally { if (version === testVersion) F('edTest').disabled = false; }
  };

  F('edSave').onclick = async () => {
    if (needUrl()) return;
    if (F('edSave').disabled) return;
    if (editing && !monitors.find(m=>m.id===editing)?.sessionOnly && F('fSessionOnly').checked && !confirm('此監控將改為本次使用；原本儲存的監控會移除，關閉程式後不會保留。繼續？')) return;
    F('edSave').disabled = true;
    invalidateTest();
    try {
      await M.save(formValue());
      closeEditor();
      await load();
    } catch (e) {
      const box = F('testResult');
      box.hidden = false; box.className = 'test bad';
      box.textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    } finally { F('edSave').disabled = false; }
  };
  F('edCancel').onclick = closeEditor;
  $('#btnAdd').onclick = () => { if ($('#importBox')) $('#importBox').hidden = true; openEditor(null); };
  if ($('#btnImportBox')) {
    $('#btnImportBox').onclick = () => {
      closeEditor();
      const box = $('#importBox');
      box.hidden = !box.hidden;
      if (!box.hidden) { $('#impMsg').textContent = ''; $('#impText').focus(); }
    };
    $('#impCancel').onclick = () => { $('#importBox').hidden = true; };
    $('#impFile').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 12 * 1024 * 1024) { $('#impMsg').textContent = '檔案超過 12 MiB，請分檔匯入'; return; }
      $('#impText').value = await file.text();
      $('#impMsg').textContent = `已讀取 ${file.name}，按「一鍵匯入」加入`;
    };
    $('#impRun').onclick = async () => {
      const text = $('#impText').value.trim();
      if (!text) { $('#impText').focus(); return; }
      if (!M.importBatch) return;
      $('#impRun').disabled = true;
      $('#impMsg').textContent = '解析與匯入中…';
      try {
        const r = await M.importBatch({ text, system: $('#impSystem').value.trim(), enabled: $('#impEnable').checked });
        $('#impText').value = '';
        $('#impFile').value = '';
        $('#importBox').hidden = true;
        await load();
        window.dispatchEvent(new Event('monitors-config-changed'));
        alert(`成功匯入 ${r.added} 項監控，略過 ${r.skipped || 0} 項重複項目。`);
      } catch (e) {
        $('#impMsg').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      } finally { $('#impRun').disabled = false; }
    };
  }

  // ---------- 即時更新 ----------
  U.onMonitors(list => {
    summaries = settle(list);
    const sameIds = monitors.length === list.length && monitors.every((m, idx) => list[idx]?.id === m.id);
    if (sameIds) { if ($('#editor').hidden) render(); } else load();
  });
  window.addEventListener('monitors-config-changed', load);
  setInterval(() => { if (!document.hidden && $('#editor').hidden) render(); }, 15000); // 讓「幾秒前」保持正確
  M.onFocus(id => {
    const m = monitors.find(x => x.id === id);
    if (m) openEditor(m);
  });

  load().then(() => {
    const focus = new URLSearchParams(location.search).get('focus');
    const m = focus && monitors.find(x => x.id === focus);
    if (m) openEditor(m);
  });
})();
