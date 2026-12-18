(() => {
  const U = window.usageAPI, S = window.settingsAPI, W = window.Workspaces;
  if (!U || !S || !W) return;
  const section = document.createElement('section'); section.className = 'card'; section.id = 'workspaceSettings'; section.dataset.page = '工作情境';
  section.innerHTML = `<h2>工作情境</h2><p class="hint">情境會同步調整儀表板、篩選、通知與桌邊收合。</p>
    <label class="field"><span>選擇情境</span><select id="sceneList"></select></label>
    <div class="row"><button id="sceneApply" type="button">套用選取情境</button><button id="sceneNew" type="button">建立新情境</button></div>
    <details id="sceneEditor"><summary>自訂情境（最多 8 個；修改預設會另存副本）</summary>
      <label class="field"><span>情境名稱</span><input id="sceneName" maxlength="24" placeholder="例如：公司值班"></label>
      <div class="grid2">
        <label class="field"><span>畫面</span><select id="sceneSimple"><option value="true">精簡表格</option><option value="false">3D 儀表板</option></select></label>
        <label class="field"><span>動畫</span><select id="sceneMotion"><option value="true">關閉動畫與 3D</option><option value="false">開啟動畫</option></select></label>
        <label class="field"><span>關注項目</span><select id="sceneFilter"><option value="all">全部</option><option value="bad">異常／低額度</option><option value="favorite">收藏</option></select></label>
        <label class="field"><span>只關注此 API 系統（留空看全部）</span><input id="sceneSystem" maxlength="60" placeholder="例如：OneCMS"></label>
        <label class="field"><span>通知程度</span><select id="sceneNotifications"><option value="all">依原通知設定</option><option value="critical">只提醒重要事件（API 故障／額度危險）</option><option value="none">全部靜音，保留事件</option></select></label>
        <label class="field"><span>桌面小工具</span><select id="sceneWidget"><option value="edge">收合到桌邊</option><option value="expanded">保持展開</option></select></label>
        <label class="field"><span>視覺主題</span><select id="sceneTheme"><option value="overview">總覽</option><option value="miner">礦工</option><option value="canal">運河</option><option value="rocket">火箭</option></select></label>
      </div><div class="row"><button id="sceneSave" type="button">儲存並套用</button><button id="sceneDelete" type="button">刪除此自訂情境</button></div>
    </details><p id="sceneMessage" role="status"></p>`;
  document.querySelector('main').prepend(section);
  const $ = id => section.querySelector('#' + id);
  let state = W.normalize(), editing = null, saving = false, dirty = false;
  $('sceneEditor').addEventListener('input', () => { dirty = true; });
  function fill(profile) {
    dirty = false;
    const p = profile || { ...W.presets[0], id: '', name: '我的情境', theme: 'overview' };
    editing = state.custom.some(x => x.id === p.id) ? p.id : null;
    $('sceneName').value = p.name; $('sceneSimple').value = String(p.simple); $('sceneMotion').value = String(p.noMotion);
    for (const key of ['filter','system','notifications','widget','theme']) $('scene' + key[0].toUpperCase() + key.slice(1)).value = p[key];
    $('sceneDelete').disabled = !editing;
  }
  function update(settings, reset = true) {
    state = W.normalize(settings.workspaces);
    const chosen = $('sceneList').value;
    const list = [{ id: 'manual', name: '手動設定（保留個別偏好）' }, ...W.presets, ...state.custom];
    $('sceneList').replaceChildren(...list.map(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; return o; }));
    const keepChosen = !reset && list.some(p => p.id === chosen);
    $('sceneList').value = keepChosen ? chosen : state.active;
    if (!keepChosen) fill([...W.presets, ...state.custom].find(p => p.id === state.active));
  }
  const run = fn => async () => {
    if (saving) return;
    saving = true;
    try { await fn(); }
    catch (e) { $('sceneMessage').textContent = '未完成：' + e.message; }
    finally { saving = false; }
  };
  $('sceneList').onchange = () => fill([...W.presets, ...state.custom].find(p => p.id === $('sceneList').value));
  $('sceneNew').onclick = () => { fill(); $('sceneEditor').open = true; $('sceneName').focus(); };
  $('sceneApply').onclick = run(async () => { update(await U.selectWorkspace($('sceneList').value)); $('sceneMessage').textContent = '已套用，桌面與儀表板會同步更新。'; });
  $('sceneSave').onclick = run(async () => {
    if (!$('sceneName').value.trim()) throw new Error('請填寫情境名稱');
    const profile = { id: editing, name: $('sceneName').value, simple: $('sceneSimple').value === 'true', noMotion: $('sceneMotion').value === 'true' };
    for (const key of ['filter','system','notifications','widget','theme']) profile[key] = $('scene' + key[0].toUpperCase() + key.slice(1)).value;
    update(await U.saveWorkspace(profile)); $('sceneMessage').textContent = '已儲存並套用。預設情境不受影響。';
  });
  $('sceneDelete').onclick = run(async () => { if (editing && confirm('刪除此自訂情境？')) { update(await U.removeWorkspace(editing)); $('sceneMessage').textContent = '已刪除；若刪除的是目前情境，已回到手動設定。'; } });
  window.addEventListener('config-imported', e => update(e.detail));
  S.get().then(update).catch(e => { $('sceneMessage').textContent = e.message; });
  // Refresh choices without replacing an unfinished form when another window changes a profile.
  U.onConfig(settings => update(settings, !dirty && !saving && !section.contains(document.activeElement)));
})();
