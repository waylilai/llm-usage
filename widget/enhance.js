(() => {
  const U = window.usageAPI, S = window.settingsAPI;
  if (!U) return;
  const nav = document.createElement('nav'); nav.className = 'app-nav'; nav.setAttribute('aria-label','應用程式設定');
  const current = location.pathname.split('/').pop();
  const pages = ['accounts.html','monitors.html','settings.html','index.html'];
  const icons = ['users','pulse','bell','web'];
  for (const [text, fn] of [['帳號',()=>U.openAccounts()],['API 監控',()=>U.openMonitors()],['通知與備份',()=>U.openSettings()],['儀表板',()=>U.openWeb()]]) {
    const b = document.createElement('button'), i = nav.children.length;
    b.innerHTML = window.stationIcon(icons[i]) + text;
    if (current === pages[i]) { b.setAttribute('aria-current','page'); b.onclick = () => window.scrollTo(0,0); }
    else b.onclick = fn;
    nav.append(b);
  }
  document.body.prepend(nav);
  const safe = fn => async () => { try { await fn(); } catch(e) { alert(String(e.message || e)); } };
  const list = document.getElementById('list');
  if (list) {
    const tools = document.createElement('div'); tools.className='manage-tools';
    tools.innerHTML='<input id="listSearch" aria-label="搜尋帳號或監控" placeholder="搜尋名稱、系統或服務"><select id="listFilter" aria-label="篩選狀態"><option value="all">全部</option><option value="bad">只看異常</option><option value="favorite">收藏</option></select>';
    list.before(tools);
    const isMonitor = current === 'monitors.html';
    const noResults = document.createElement('p'); noResults.className='empty'; noResults.textContent='沒有符合的項目'; noResults.hidden=true;
    list.after(noResults);
    const apply = () => {
      const q=tools.querySelector('input').value.trim().toLowerCase(), mode=tools.querySelector('select').value;
      const rows = list.querySelectorAll('.acct');
      let visible = 0;
      for (const row of rows) {
        const matches = row.dataset.search.toLowerCase().includes(q)
          && (mode !== 'favorite' || row.dataset.favorite === 'true')
          && (mode !== 'bad' || row.dataset.bad === 'true');
        row.classList.toggle('filtered-out', !matches);
        if (matches) visible++;
      }
      for (const group of list.querySelectorAll('.group-head')) {
        let next=group.nextElementSibling;
        while (next?.classList.contains('filtered-out')) next=next.nextElementSibling;
        group.hidden=!next?.classList.contains('acct');
      }
      noResults.hidden = !rows.length || !!visible;
      tools.querySelectorAll('button').forEach(b => b.disabled = !visible);
    };
    tools.oninput=apply; new MutationObserver(apply).observe(list,{childList:true}); apply();
    if (isMonitor) {
      let batchBusy = false;
      const syncBatch = () => {
        const hasVisible = !!list.querySelector('.acct:not(.filtered-out)');
        tools.querySelectorAll('button').forEach(b => { b.disabled = batchBusy || !hasVisible; });
      };
      for (const [label,enabled] of [['批次暫停',false],['批次啟用',true]]) {
        const b=document.createElement('button');b.textContent=label;b.onclick=safe(async()=>{
          if (batchBusy) return;
          const ids=[...list.querySelectorAll('.acct:not(.filtered-out)')].map(x=>x.dataset.id);
          if (!ids.length || !confirm(`${enabled?'啟用':'暫停'} ${ids.length} 個項目？`)) return;
          batchBusy = true; syncBatch();
          try {
            const d=await window.monitorsAPI.get();
            for (const m of d.monitors.filter(x=>ids.includes(x.id)&&x.enabled!==enabled)) await window.monitorsAPI.toggle(m.id);
            window.dispatchEvent(new Event('monitors-config-changed'));
          } finally { batchBusy = false; syncBatch(); }
        });tools.append(b);
      }
      const preview=()=>{
        const kind=document.getElementById('editor').dataset.kind||'API',method=kind==='API'?document.getElementById('fMethod').value:kind, rawIv=Number(document.getElementById('fInterval').value);
        const interval=Math.max(10, Number.isFinite(rawIv) && rawIv > 0 ? Math.round(rawIv) : 60);
        document.getElementById('requestPreview').textContent=`${method} · 每 ${interval} 秒發送一次 · 每小時約 ${Math.floor(3600/interval)} 次。`+(['POST','PUT'].includes(method)?'此方法可能變更遠端資料；請使用專用測試端點，確認後再勾選啟用。':kind==='PING'?'有些主機會封鎖 PING，沒回應不一定是當機。':kind==='TCP'?'只確認連得上，不會送出資料。':kind==='WEB'?'會下載整頁 HTML，不執行頁面的 JavaScript。':'建議使用唯讀健康檢查端點。');
      };
      document.getElementById('editor').addEventListener('input',preview);
      new MutationObserver(preview).observe(document.getElementById('editor'),{attributes:true,attributeFilter:['hidden']});
      document.getElementById('healthTemplate').onclick=()=>{
        document.getElementById('fMethod').value='HEAD';
        document.getElementById('fExpect').value='200-299';
        document.getElementById('fBody').value='';
        document.getElementById('fText').value='';
        document.getElementById('fEnabled').checked=false;
        document.getElementById('fMethod').dispatchEvent(new Event('input',{bubbles:true}));
      };
    } else if (localStorage.getItem('llm-onboarded') !== '1') {
      const intro=document.createElement('section'); intro.className='onboarding';
      intro.innerHTML='<div><b>設定第一個帳號</b><button data-dismiss>收起引導</button></div><ol><li><button data-step="add">新增服務</button></li><li><button data-step="login">登入或設定</button></li><li><button data-step="verify">驗證額度</button></li></ol><span id="setupStatus" role="status"></span>';
      intro.querySelector('[data-step=add]').onclick=()=>document.getElementById('btnAdd').click();
      intro.querySelector('[data-step=login]').onclick=()=> (list.querySelector('[data-act=login]') || document.getElementById('btnAdd')).click();
      intro.querySelector('[data-step=verify]').onclick=safe(async()=>{const d=await window.accountsAPI.get();const a=d.accounts[0];if(a)await window.accountsAPI.retry(a.id); else intro.querySelector('#setupStatus').textContent='請先新增帳號';});
      tools.before(intro);
      const showIntro = () => { if (intro.isConnected) intro.hidden = !!list.querySelector('.acct .status.ok'); };
      const introObserver = new MutationObserver(showIntro);
      introObserver.observe(list,{childList:true});
      showIntro();
      U.onUpdate(data=>{if(!intro.isConnected)return;const status=intro.querySelector('#setupStatus');if(status)status.textContent=data.some(x=>x.ok)?'已成功讀取，可開始使用':'等待讀取成功；請檢查登入或設定';});
      intro.querySelector('[data-dismiss]').onclick=()=>{localStorage.setItem('llm-onboarded','1');introObserver.disconnect();intro.remove();};
    }
  }
  if (document.getElementById('appTools')) {
    const result=document.getElementById('configResult');
    const sections = [...document.querySelectorAll('main [data-page]')];
    const tabs = document.createElement('nav'); tabs.className='settings-tabs';tabs.setAttribute('aria-label','設定分類');
    document.querySelector('.top').after(tabs);
    for (const name of ['工作情境','告警規則','通知方式','資料與事件']) {
      const btn=document.createElement('button');
      btn.textContent=name;
      btn.onclick=()=>{
        for (const b of tabs.children) b.setAttribute('aria-pressed',String(b===btn));
        for (const section of sections) section.hidden=section.dataset.page!==name;
        window.scrollTo(0,0);
      };
      tabs.append(btn);
    }
    tabs.firstElementChild.click();
    const refreshHealth = () => U.health().then(h=>{
      document.getElementById('healthState').classList.toggle('attention',!h.encryptionAvailable || !!h.storageIssues.length);
      document.getElementById('healthState').textContent=(h.encryptionAvailable?'Windows 加密可用':'加密不可用：憑證儲存已停用')+(h.storageIssues.length?'\n'+h.storageIssues.map(x=>x.file+'：'+x.message).join('\n'):'\n未發現儲存錯誤')+(h.settings.snoozeUntil>Date.now()||h.settings.maintenanceUntil>Date.now()?'\n目前已暫停通知；事件仍會記錄。':'');});
    refreshHealth().catch(e=>result.textContent=e.message);
    document.getElementById('configExport').onclick=safe(async()=>{const r=await S.exportConfig();if(r.ok)result.textContent='已匯出：'+r.file+'。不含登入資料、Token、請求內容或網址查詢參數。';});
    document.getElementById('configImport').onclick=safe(async()=>{
      const r=await S.previewImport();if(r.canceled)return;
      if(!confirm(`將新增帳號 ${r.accounts.length} 個、監控 ${r.monitors.length} 個。\n${r.note}\n\n帳號：${r.accounts.join('、')}\n監控：${r.monitors.join('、')}\n\n確認匯入？`))return;
      result.textContent=(await S.importConfig(r.token)).note;
      window.dispatchEvent(new CustomEvent('config-imported',{detail:await S.get()}));
      await refreshHealth();
    });
    for (const [id,values] of [['snooze',()=>({snoozeUntil:Date.now()+30*60e3})],['maintenance',()=>({maintenanceUntil:Date.now()+3600e3})],['resumeAlerts',()=>({snoozeUntil:0,maintenanceUntil:0})]]) document.getElementById(id).onclick=safe(async()=>{const r=await S.save(values());await refreshHealth();result.textContent=r.ok?(id==='resumeAlerts'?'已恢復通知':'已暫停通知，事件仍持續記錄'):r.error;});
    
    document.getElementById('events').onclick=async e=>{
      const b=e.target.closest('[data-ack]');
      if(!b || b.disabled) return;
      b.disabled=true;
      try { await S.acknowledge(b.dataset.ack); b.textContent='已確認'; }
      catch(err) { b.disabled=false; alert(String(err.message || err)); }
    };
    document.getElementById('fThresholds').addEventListener('input',e=>{const v=e.target.value.split(/[,，\s]+/).map(Number).filter(x=>x>0&&x<100).sort((a,b)=>b-a);document.getElementById('thresholdPreview').textContent=v.length?`注意 ≤ ${v[0]}%，危險 ≤ ${v[v.length-1]}%；儲存後同步至所有畫面。`:'請填入 1–99 的百分比';});
  }
})();
