(() => {
  const W = window.Workspaces, C = window.UsageCommon, U = window.usageAPI;
  const host = U ? document.querySelector('.card > header') : document.querySelector('.topbar');
  if (!W || !C || !host) return;
  const bar = document.createElement('div'); bar.className = 'workspace-control no-drag';
  const label = document.createElement('label'); label.textContent = '工作情境 ';
  const select = document.createElement('select'); select.id = 'workspaceSelect'; select.setAttribute('aria-label', '切換工作情境'); label.append(select);
  const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = '自訂…'; edit.title = '建立或修改自己的工作情境';
  const status = document.createElement('span'); status.className = 'workspace-status'; status.setAttribute('role', 'status');
  bar.append(label, edit, status); host.after(bar);
  let state = W.normalize();
  const notificationText = { all: '依通知設定提醒', critical: '僅提醒重要事件', none: '通知靜音，持續監控' };
  function update(settings) {
    state = W.normalize(settings?.workspaces);
    const options = [{ id: 'manual', name: '手動設定' }, ...W.presets, ...state.custom];
    const signature = JSON.stringify(options);
    if (select.dataset.options !== signature) {
      select.replaceChildren(...options.map(p => { const option = document.createElement('option'); option.value = p.id; option.textContent = p.name; return option; }));
      select.dataset.options = signature;
    }
    select.value = state.active;
    const profile = W.resolve(state);
    status.textContent = profile ? notificationText[profile.notifications] : '保留個別顯示與通知設定';
    bar.title = '情境會同步顯示方式、關注篩選、通知程度與小工具收合；不會暫停監控。';
  }
  select.onchange = async () => {
    select.disabled = true;
    try {
      if (!U && C.getMode() === 'demo') {
        C.applySettings({ thresholds: [C.cfg.warnAt, C.cfg.dangerAt], workspaces: { ...state, active: select.value } });
        status.textContent = '示範預覽，未變更桌面設定'; return;
      }
      const settings = U ? await U.selectWorkspace(select.value) : await C.fetchJSON('/api/workspace?id=' + encodeURIComponent(select.value), { method: 'POST', headers: { 'X-Widget-Action': 'workspace' } });
      C.applySettings(settings);
    } catch (e) { select.value = state.active; status.textContent = '切換失敗：' + e.message; }
    finally { select.disabled = false; }
  };
  edit.onclick = async () => {
    if (U) return U.openSettings();
    try { await C.fetchJSON('/api/open?target=settings', { method: 'POST', headers: { 'X-Widget-Action': 'open' } }); }
    catch { status.textContent = '請從桌面程式開啟「通知與備份」設定情境'; }
  };
  window.addEventListener('settings-data', event => update(event.detail));
  update();
  if (U) U.health().then(h => C.applySettings(h.settings)).catch(e => { status.textContent = e.message; });
})();
