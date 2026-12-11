(() => {
  const U = window.usageAPI, S = window.settingsAPI;
  if (!U) return;
  const nav = document.createElement('nav'); nav.className = 'app-nav'; nav.setAttribute('aria-label','應用程式設定');
  for (const [text, fn] of [['帳號',()=>U.openAccounts()],['API 監控',()=>U.openMonitors()],['通知與備份',()=>U.openSettings()],['儀表板',()=>U.openWeb()]]) {
    const b = document.createElement('button'); b.textContent = text; b.onclick = fn; nav.append(b);
  }
  document.body.prepend(nav);
  const safe = fn => async () => { try { await fn(); } catch(e) { alert(String(e.message || e)); } };
  const list = document.getElementById('list');
  if (list) {
    const tools = document.createElement('div'); tools.className='manage-tools';
    tools.innerHTML='<input id="listSearch" aria-label="搜尋帳號或監控" placeholder="搜尋名稱、系統或服務"><select id="listFilter" aria-label="篩選狀態"><option value="all">全部</option><option value="bad">只看異常</option><option value="favorite">收藏</option></select>';
    list.before(tools);
    let favorites = new Set();
    const isMonitor = location.pathname.endsWith('monitors.html');
    async function updateFavorites() { const d = await (isMonitor ? window.monitorsAPI : window.accountsAPI).get(); favorites = new Set((d.monitors || d.accounts).filter(x=>x.favorite).map(x=>x.id)); apply(); }
    function apply() {
      const q=tools.querySelector('input').value.trim().toLowerCase(), mode=tools.querySelector('select').value;
      list.querySelectorAll('.acct').forEach(row=> { row.classList.toggle('filtered-out', !row.textContent.toLowerCase().includes(q) || mode==='favorite' && !favorites.has(row.dataset.id) || mode==='bad' && !row.querySelector('.bad,.red,.yellow')); });
    }
    tools.oninput=apply; new MutationObserver(apply).observe(list,{childList:true});
    updateFavorites(); U.onUpdate(updateFavorites); if (isMonitor) U.onMonitors(updateFavorites);
    if (isMonitor) {
      for (const [label,enabled] of [['暫停符合搜尋的監控',false],['啟用符合搜尋的監控',true]]) {
        const b=document.createElement('button');b.textContent=label;b.onclick=safe(async()=>{
          const ids=[...list.querySelectorAll('.acct:not(.filtered-out)')].map(x=>x.dataset.id);
          if (!confirm(`${enabled?'啟用':'暫停'} ${ids.length} 個項目？`)) return;
          const d=await window.monitorsAPI.get();
          for (const m of d.monitors.filter(x=>ids.includes(x.id)&&x.enabled!==enabled)) await window.monitorsAPI.toggle(m.id);
          window.dispatchEvent(new Event('monitors-config-changed'));
        });tools.append(b);
      }
      const preview=()=>{
        const method=document.getElementById('fMethod').value, interval=Number(document.getElementById('fInterval').value)||60;
        document.getElementById('requestPreview').textContent=`${method} · 每 ${interval} 秒發送一次 · 每小時約 ${Math.floor(3600/interval)} 次。`+(['POST','PUT'].includes(method)?'此方法可能變更遠端資料；請使用專用測試端點，確認後再勾選啟用。':'建議使用唯讀健康檢查端點。');
      };
      document.getElementById('editor').addEventListener('input',preview);
      new MutationObserver(preview).observe(document.getElementById('editor'),{attributes:true,attributeFilter:['hidden']});
      document.getElementById('healthTemplate').onclick=()=>{document.getElementById('fMethod').value='HEAD';document.getElementById('fExpect').value='200-299';document.getElementById('fBody').value='';document.getElementById('fText').value='';document.getElementById('fEnabled').checked=false;preview();};
    } else {
      const intro=document.createElement('section'); intro.className='onboarding';
      intro.innerHTML='<b>首次設定：三步完成</b><ol><li><button data-step="add">1. 選擇服務／新增帳號</button></li><li><button data-step="login">2. 登入或設定第一個帳號</button></li><li><button data-step="verify">3. 驗證額度讀取</button><span id="setupStatus" role="status"></span></li></ol><p>實驗性服務可能受網站改版影響；登入後關閉登入視窗會自動抓取額度。</p><button data-dismiss>收起引導</button>';
      intro.querySelector('[data-step=add]').onclick=()=>document.getElementById('btnAdd').click();
      intro.querySelector('[data-step=login]').onclick=()=>list.querySelector('[data-act=login]')?.click();
      intro.querySelector('[data-step=verify]').onclick=safe(async()=>{const d=await window.accountsAPI.get();const a=d.accounts[0];if(a)await window.accountsAPI.retry(a.id);});
      U.onUpdate(data=>{const status=intro.querySelector('#setupStatus');if(status)status.textContent=data.some(x=>x.ok)?' ✓ 已成功讀取，可開始使用':' 等待讀取成功；請檢查登入或設定';});
      intro.querySelector('[data-dismiss]').onclick=()=>{localStorage.setItem('llm-onboarded','1');intro.remove();};
      if(localStorage.getItem('llm-onboarded')!=='1') tools.before(intro);
    }
  }
  if (document.getElementById('appTools')) {
    const result=document.getElementById('configResult');
    U.health().then(h=>{document.getElementById('healthState').textContent=(h.encryptionAvailable?'✓ Windows 加密可用':'⚠ 加密不可用：憑證儲存已停用')+(h.storageIssues.length?'\n'+h.storageIssues.map(x=>x.file+'：'+x.message).join('\n'):'\n✓ 未發現儲存錯誤')+(h.settings.snoozeUntil>Date.now()||h.settings.maintenanceUntil>Date.now()?'\n目前已暫停通知；事件仍會記錄。':'');});
    document.getElementById('configExport').onclick=safe(async()=>{const r=await S.exportConfig();if(r.ok)result.textContent='已匯出：'+r.file+'。不含登入資料、Token、請求內容或網址查詢參數。';});
    document.getElementById('configImport').onclick=safe(async()=>{
      const r=await S.previewImport();if(r.canceled)return;
      if(!confirm(`將新增帳號 ${r.accounts.length} 個、監控 ${r.monitors.length} 個。\n${r.note}\n\n帳號：${r.accounts.join('、')}\n監控：${r.monitors.join('、')}\n\n確認匯入？`))return;
      result.textContent=(await S.importConfig(r.token)).note;
    });
    for (const [id,values] of [['snooze',()=>({snoozeUntil:Date.now()+30*60e3})],['maintenance',()=>({maintenanceUntil:Date.now()+3600e3})],['resumeAlerts',()=>({snoozeUntil:0,maintenanceUntil:0})]]) document.getElementById(id).onclick=safe(async()=>{const r=await S.save(values());result.textContent=r.ok?(id==='resumeAlerts'?'已恢復通知':'已暫停通知，事件仍持續記錄'):r.error;});
    
    document.getElementById('events').onclick=async e=>{const b=e.target.closest('[data-ack]');if(b){await S.acknowledge(b.dataset.ack);b.disabled=true;b.textContent='已確認';}};
    document.getElementById('fThresholds').addEventListener('input',e=>{const v=e.target.value.split(/[,，\s]+/).map(Number).filter(x=>x>0&&x<100).sort((a,b)=>b-a);document.getElementById('thresholdPreview').textContent=v.length?`注意 ≤ ${v[0]}%，危險 ≤ ${v[v.length-1]}%；儲存後同步至所有畫面。`:'請填入 1–99 的百分比';});
  }
})();
