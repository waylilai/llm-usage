// 告警與通知設定視窗
(function () {
  const A = window.settingsAPI;
  if (!A) {
    document.body.innerHTML =
      '<p style="padding:24px;font:14px/1.7 system-ui;color:#b91c1c">'
      + '無法連接主程式（preload 橋接未載入）。請關閉視窗後重新開啟。</p>';
    return;
  }
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let clearUrl = false;

  function say(text, kind) {
    const m = $('#msg');
    m.textContent = text; m.className = 'msg' + (kind ? ' ' + kind : ''); m.hidden = !text;
    if (text) m.scrollIntoView({ block: 'nearest' });
  }

  function fill(s) {
    $('#fThresholds').value = s.thresholds.join(', ');
    $('#fUsageRefresh').value = s.usageRefreshSec || 60;
    $('#thresholdPreview').textContent = '畫面與通知共用門檻：注意 ≤ ' + s.thresholds[0] + '%，危險 ≤ ' + s.thresholds[s.thresholds.length - 1] + '%';
    $('#fPredict').checked = s.predict;
    if ($('#fUseBeforeReset')) $('#fUseBeforeReset').checked = s.useBeforeReset !== false;
    $('#fQuietOn').checked = s.quiet.on; $('#fQuietFrom').value = s.quiet.from; $('#fQuietTo').value = s.quiet.to;
    $('#fTeamsOn').checked = s.teams.on; $('#fTeamsUsage').checked = s.teams.usage;
    $('#fTeamsApi').checked = s.teams.api; $('#fTeamsDaily').checked = s.teams.daily;
    if ($('#fTeamsFormat')) $('#fTeamsFormat').value = s.teams.format || 'auto';
    $('#fTeamsTemp').checked = !!s.teams.temporary;
    $('#fTeamsUrl').value = '';
    $('#urlState').textContent = s.teams.urlSet ? '已設定' : '尚未設定';
    $('#fDailyOn').checked = s.daily.on; $('#fDailyTime').value = s.daily.time;
    $('#fScOn').checked = s.shortcut.on; $('#fScKey').value = s.shortcut.key;
    const cb = s.costBudget || {};
    $('#fCostOn').checked = !!cb.on; $('#fCostDay').value = cb.dailyUsd || 0; $('#fCostMonth').value = cb.monthlyUsd || 0;
    $('#fAgentWait').checked = s.agentAlerts !== false;
    clearUrl = false;
  }

  function collect() {
    const url = $('#fTeamsUrl').value.trim();
    const teams = { temporary: $('#fTeamsTemp').checked, on: $('#fTeamsOn').checked, usage: $('#fTeamsUsage').checked, api: $('#fTeamsApi').checked, daily: $('#fTeamsDaily').checked, format: $('#fTeamsFormat') ? $('#fTeamsFormat').value : 'auto' };
    if (url) teams.url = url; else if (clearUrl) teams.url = '';
    return {
      usageRefreshSec: $('#fUsageRefresh').value, thresholds: $('#fThresholds').value, predict: $('#fPredict').checked,
      useBeforeReset: $('#fUseBeforeReset') ? $('#fUseBeforeReset').checked : true,
      quiet: { on: $('#fQuietOn').checked, from: $('#fQuietFrom').value, to: $('#fQuietTo').value },
      teams,
      daily: { on: $('#fDailyOn').checked, time: $('#fDailyTime').value },
      shortcut: { on: $('#fScOn').checked, key: $('#fScKey').value },
      costBudget: { on: $('#fCostOn').checked, dailyUsd: $('#fCostDay').value, monthlyUsd: $('#fCostMonth').value },
      agentAlerts: $('#fAgentWait').checked
    };
  }

  async function save() {
    if ($('#btnSave').disabled) return false;
    $('#btnSave').disabled = true;
    let r;
    try { r = await A.save(collect()); }
    catch (e) { say('無法儲存：' + e.message, 'bad'); return false; }
    finally { $('#btnSave').disabled = false; }
    if (!r.ok) { say('沒有儲存：' + r.error, 'bad'); return false; }
    fill(r.settings);
    say(r.warn ? '已儲存，但' + r.warn : '已儲存', r.warn ? 'warn' : '');
    return true;
  }

  const pad = n => String(n).padStart(2, '0');
  const when = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  async function loadEvents() {
    const list = await A.events();
    $('#events').innerHTML = list.length
      ? list.map(e => `<div class="ev ${esc(e.level)}"><time>${when(e.t)}</time><div><b>${esc(e.title)}${e.muted ? '<i class="muted">已靜音，未通知</i>' : ''}</b><span>${esc(e.body)} · ${esc(e.delivery || '')}</span>${e.id ? `<button data-ack="${esc(e.id)}" ${e.acknowledged ? 'disabled' : ''}>${e.acknowledged ? '已確認' : '確認事件'}</button>` : ''}</div></div>`).join('')
      : '<p class="empty">還沒有任何事件。額度跌破門檻或 API 亮紅燈時會出現在這裡。</p>';
  }

  $('#btnSave').onclick = save;
  $('#btnClearUrl').onclick = () => { clearUrl = true; $('#fTeamsUrl').value = ''; $('#urlState').textContent = '（按儲存後清除）'; };
  $('#btnTest').onclick = async () => {
    if ($('#btnTest').disabled) return;
    $('#btnTest').disabled = true;
    try {
      if (!(await save())) return;
      say('傳送中…');
      const r = await A.testTeams();
      say(r.ok ? '已送出，請到 Teams 頻道確認有沒有收到' : '沒送成功：' + r.error, r.ok ? '' : 'bad');
      loadEvents();
    } catch (e) { say('測試失敗：' + e.message, 'bad'); }
    finally { $('#btnTest').disabled = false; }
  };
  $('#btnCsv').onclick = async () => {
    const r = await A.exportCsv();
    if (r.ok) say('已匯出到 ' + r.file); else if (r.error) say('匯出失敗：' + r.error, 'bad');
  };

  async function loadHooksUI() {
    const box = $('#settingsHooks');
    if (!box || !A.hooks) return;
    try {
      const hs = await A.hooks();
      if (!hs) return;
      const items = [['claude', 'Claude Code', hs.claude || hs], ['codex', 'Codex', hs.codex], ['agy', 'AGY', hs.agy]];
      box.innerHTML = items.map(([k, name, st]) => {
        const on = !!(st && st.installed), part = !!(st && st.partial);
        return `<button type="button" class="${on ? 'ghost' : 'primary'}" data-hook-btn="${k}">${on ? '🟢' : part ? '🟡' : '⚪'} ${esc(name)}：${on ? '已安裝（點擊移除）' : part ? '部分（點擊移除）' : '一鍵安裝 Hooks'}</button>`;
      }).join('');
      box.querySelectorAll('[data-hook-btn]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await A.toggleHook(b.dataset.hookBtn);
          say(r && r.ok ? r.message : ('Hooks 操作失敗：' + (r && r.error || '')), r && r.ok ? '' : 'bad');
        } catch (err) { say('Hooks 操作失敗：' + err.message, 'bad'); }
        await loadHooksUI();
      });
    } catch { /* 測試環境無 hooks IPC 時略過 */ }
  }

  window.addEventListener('config-imported',e=>fill(e.detail));
  $('#btnSave').disabled=true;
  A.get().then(s=>{fill(s);$('#btnSave').disabled=false;}).catch(e=>say('無法載入設定：'+e.message,'bad'));
  loadHooksUI();
  loadEvents().catch(() => {});
  setInterval(() => { if (!document.hidden) loadEvents().catch(() => {}); }, 30e3);
})();
