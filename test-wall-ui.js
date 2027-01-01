// Runs in the same isolated Electron profile and local server as test-ui.js.
module.exports = async function testWall({origin,open,capture,check,sleep}) {
  const w = await open(origin + '/?demo=1&board=1', false);
  const run = code => w.webContents.executeJavaScript(code);
  const verify = code => check(w, code);
  await capture(w, 'wall');
  // 監控牆已移除，舊書籤 ?wall=1 要自動改開常駐看板
  const old = await open(origin + '/?demo=1&wall=1', false);
  await check(old, "document.body.classList.contains('wall-mode') && location.search.includes('board=1') && !location.search.includes('wall=') && !document.getElementById('btnWall') && !document.getElementById('wall')");
  await verify("document.title.includes('AI監控中心') && document.querySelector('#watch h2 span').textContent==='AI監控中心'");
  await verify("document.body.classList.contains('wall-mode') && !document.querySelector('#islStage canvas') && !window.__islandDebug");
  await verify("document.querySelectorAll('#watchStats button').length===4 && document.querySelector('#systemRows b').textContent==='OneCMS'");
  await verify("document.querySelector('#quotaRows b').textContent==='Grok' && document.querySelector('#agentRows b').textContent==='brainhub-rag'");
  await verify("agentRows.querySelectorAll('[data-open-agent]').length===2*agentRows.childElementCount && !agentRows.querySelector('[data-open-agent]:enabled')");
  await verify("document.querySelector('#wallAdvice').textContent.includes('Codex') && document.querySelector('#wallSource').textContent==='示範資料'");
  await verify("document.querySelector('#systemRows button').click(); watchDetail.open && watchDetail.innerText.includes('內容發布') && !watchDetail.querySelector('[data-check]') && watchDetail.querySelectorAll('.detail-api-chart svg').length===5 && watchDetail.querySelector('.api-cd-pill').textContent.includes('下次') && watchDetail.querySelectorAll('[data-win-api]').length===20");
  await verify("watchDetail.querySelector('[data-win=\"24h\"]').click(); watchDetail.querySelector('[data-win=\"24h\"]').getAttribute('aria-pressed')==='true'");
  await verify("watchDetail.querySelector('[data-sys-mute]').click(); watchDetail.querySelector('[data-sys-mute]').textContent.includes('解除靜音')");
  await run("watchDetail.querySelector('[data-sys-mute]').click()");
  await capture(w, 'wall-detail');
  await run("watchDetail.close()");
  await sleep(80);
  await verify("document.querySelector('[data-gtab=\"burn\"]').click(); !!document.querySelector('.ck-heat-grid') && !!document.querySelector('.ck-reset-list')");
  await capture(w, 'wall-burn');
  await verify("document.querySelector('[data-gtab=\"systems\"]').click(); !!document.querySelector('.ck-subdot[data-api-id]') && !!document.getElementById('wallTicker').textContent.trim()");
  // 關聯拓撲：示範關聯、影響推算、設定視窗的新增／重複／移除／匯入／清空
  await verify("document.querySelector('[data-gtab=topology]').click(); cockpitMap.querySelectorAll('.tp-link').length===4 && cockpitMap.querySelector('[data-id=ROG]').dataset.state==='impacted' && cockpitMap.querySelector('[data-id=OneCMS]').dataset.state==='red'");
  await capture(w, 'wall-topology');
  await verify("cockpitMap.querySelector('[data-id=OneCMS]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); watchDetail.open && detailHeading.textContent==='OneCMS'");
  await run("watchDetail.close()");
  await run(`
    topologySettings.click();
    window.tpForm=topologyDlg.querySelector('form');
    window.tpLinks=()=>JSON.parse(localStorage.getItem('llm-wall-topology-v1-demo')).links;
    window.tpMsg=()=>topologyDlg.querySelector('.wl-msg').textContent;
    window.tpAct=a=>topologyDlg.querySelector('[data-tp-act='+a+']').click();
    window.tpImport=t=>{topologyDlg.querySelector('textarea').value=t;tpAct('apply-import');};
    window.tpAdd=(a,b)=>{tpForm.elements.from.value=a;tpForm.elements.to.value=b;tpForm.requestSubmit();};true;
  `);
  await verify("topologyDlg.open && topologyDlg.querySelectorAll('.tp-list .wl-row').length===4");
  await verify("tpAdd('ProArt','ENW'); tpAdd('ProArt','ENW'); tpLinks().length===5 && tpMsg().includes('已存在') && cockpitMap.querySelectorAll('.tp-link').length===5");
  await verify("tpAdd('ENW','ENW'); tpLinks().length===5 && tpMsg().includes('自己')");
  await capture(w, 'wall-topology-settings');
  await verify("topologyDlg.querySelector('[data-tp-del=\"4\"]').click(); tpLinks().length===4 && topologyDlg.contains(document.activeElement)");
  await verify("tpImport('{壞掉'); tpLinks().length===4 && tpMsg().includes('JSON')");
  await verify("tpImport(JSON.stringify({links:[{from:'<img src=x onerror=1>',to:'OneCMS'},{from:'OneCMS',to:'ROG'},{from:'ROG',to:'OneCMS'},{from:'ROG',to:'ROG'}]})); tpLinks().length===3 && tpMsg().includes('略過 1') && !document.querySelector('#cockpitMap img,#topologyDlg img') && cockpitMap.querySelector('[data-state=missing]').textContent.includes('<img')");
  await verify("tpAct('clear'); tpLinks().length===3 && (tpAct('clear'), tpLinks().length===0) && !!cockpitBars.querySelector('[data-topo-open]')");
  // 依 API：同網域合併為主機、點單支 API 直達明細、關聯與系統檢視分開保存
  await verify("tpImport(JSON.stringify({links:[],hostLinks:[{from:'rog.example.com',to:'cms.example.com'},{from:'agent.example.com',to:'api.openai.com'}]})); topologyDlg.querySelector('[data-tp-view=api]').click(); tpForm.elements.from.options.length===8 && topologyDlg.querySelectorAll('.tp-list .wl-row').length===2 && tpLinks().length===0");
  await verify("topologyDlg.close(); cockpitMap.querySelectorAll('.tp-node').length===8 && cockpitMap.querySelector('[data-id=\"cms.example.com\"]').querySelectorAll('.tp-api').length===5 && cockpitMap.querySelector('[data-id=\"rog.example.com\"]').dataset.state==='impacted'");
  await verify("cockpitMap.querySelector('[data-id=\"cms.example.com\"] .tp-api text').dispatchEvent(new MouseEvent('click',{bubbles:true})); watchDetail.open && detailHeading.textContent==='cms.example.com' && watchDetail.querySelectorAll('article[data-api-id]').length===5");
  await run("watchDetail.close(); localStorage.removeItem('llm-wall-topology-v1-demo'); window.dispatchEvent(new StorageEvent('storage',{key:'llm-wall-topology-v1-demo'})); document.querySelector('[data-topo-view=api]').click()");
  await capture(w, 'wall-topology-api');
  // 下拉選單：全圖／單一主機／單一系統，資料更新時選單不重建
  await run("window.tpPick=(q,root=cockpitMap)=>{root.querySelector('[data-topo-pick]').click();const i=topologyPick.querySelector('input');i.value=q;i.dispatchEvent(new Event('input'));return i};window.tpFocus=v=>{tpPick('');[...topologyPick.querySelectorAll('[data-topo-focus]')].find(o=>o.dataset.topoFocus===v).click();};window.tpNames=()=>[...cockpitMap.querySelectorAll('.tp-node')].map(n=>n.dataset.node).sort().join();window.tpKey=(el,key)=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));true");
  await verify("tpPick(''); topologyPick.matches(':popover-open') && topologyPick.querySelectorAll('.tp-pick-group').length===2 && topologyPick.querySelector('[aria-selected=true]').textContent==='全圖'");
  await capture(w, 'wall-topology-pick');
  await verify("tpPick('<img src=x>').value && topologyPick.querySelectorAll('[role=option],img').length===0 && (tpKey(topologyPick.querySelector('input'),'Enter'), topologyPick.matches(':popover-open'))");
  await verify("topologyPick.hidePopover(); tpKey(tpPick('AGENT.ex'),'Enter'); tpNames()==='agent.example.com,api.anthropic.com,api.openai.com,brainhub.example.com' && document.activeElement.matches('[data-topo-pick]') && !topologyPick.matches(':popover-open')");
  await capture(w, 'wall-topology-focus');
  await verify("(async()=>{const old=window.__monitorsData.list,send=async list=>{window.dispatchEvent(new CustomEvent('monitors-data',{detail:{list}}));await new Promise(r=>setTimeout(r,50))};const i=tpPick('cms');await send(old.map(m=>({...m,current:'red',level:'red'})));const kept=i.value==='cms'&&topologyPick.matches(':popover-open')&&document.activeElement===i&&cockpitMap.querySelectorAll('.tp-node[data-state=red]').length===4;await send(old);topologyPick.hidePopover();return kept})()");
  await verify("tpFocus('system:OneCMS'); tpNames()==='ENW,OneCMS,ROG' && document.querySelector('[data-topo-view=system]').getAttribute('aria-pressed')==='true'");
  await verify("tpFocus('system:ProArt'); tpNames()==='ProArt' && !!cockpitBars.querySelector('[data-topo-open]')");
  await verify("tpFocus(''); cockpitMap.querySelectorAll('.tp-link').length===4 && cockpitMap.querySelectorAll('.tp-node').length>4");
  await verify("cockpitMap.querySelector('[data-topo-issues]').click(); !tpNames().includes('ProArt') && tpNames().includes('OneCMS') && !cockpitMap.querySelector('.tp-node[data-state=green]')");
  await verify("cockpitMap.querySelector('[data-topo-issues]').click(); tpNames().includes('ProArt')");
  // 放大檢視：縮放、拖曳不誤開明細、拉線新增、點線改強度與移除
  await run(`
    window.tpAt=(n)=>{const r=topologyBig.querySelector('[data-node="'+n+'"]>rect').getBoundingClientRect();return {clientX:r.x+r.width/2,clientY:r.y+6}};
    window.tpDrag=(from,to)=>{const o={bubbles:true,pointerId:1,button:0},a=tpAt(from),b=typeof to==='string'?tpAt(to):to,el=document.elementFromPoint(a.clientX,a.clientY);
      el.dispatchEvent(new PointerEvent('pointerdown',{...o,...a}));window.dispatchEvent(new PointerEvent('pointermove',{...o,...b}));
      const mid=!!topologyBig.querySelector('.tp-draft');window.dispatchEvent(new PointerEvent('pointerup',{...o,...b}));el.isConnected&&el.dispatchEvent(new MouseEvent('click',{bubbles:true}));return mid};
    window.tpBox=()=>topologyBig.querySelector('.tp-svg').getAttribute('viewBox').split(' ').map(Number);true`);
  await verify("document.activeElement.blur(); tpKey(document.body,'t'); topologyBig.open && topologyBig.querySelectorAll('.tp-node').length===cockpitMap.querySelectorAll('.tp-node').length");
  await capture(w, 'wall-topology-big');
  await verify("(()=>{const a=tpBox()[2];topologyBig.querySelector('.tp-svg').dispatchEvent(new WheelEvent('wheel',{deltaY:-600,bubbles:true,cancelable:true,...tpAt('ROG')}));const b=tpBox();const p=tpAt('ROG');tpDrag('ROG',{clientX:p.clientX-60,clientY:p.clientY-30});const c=tpBox();return b[2]<a*.6&&(c[0]!==b[0]||c[1]!==b[1])&&!watchDetail.open})()");
  await verify("topologyBig.querySelector('[data-topo-zoom=fit]').click(); tpKey(tpPick('rog',topologyBig),'Enter'); topologyBig.querySelectorAll('.tp-node').length>1 && topologyPick.parentElement===topologyBig");
  await verify("[...(topologyBig.querySelector('[data-topo-pick]').click(),topologyPick).querySelectorAll('[data-topo-focus]')][0].click(); topologyBig.querySelector('[data-topo-edit]').click(); if(topologyBig.querySelector('[data-topo-view=system]').getAttribute('aria-pressed')!=='true')topologyBig.querySelector('[data-topo-view=system]').click(); tpDrag('ProArt','ENW') && topologyBig.querySelectorAll('.tp-link').length===5 && !topologyBig.querySelector('.tp-link-acts').hidden && !watchDetail.open");
  await capture(w, 'wall-topology-edit');
  await verify("tpDrag('ProArt','ENW'); topologyBig.querySelectorAll('.tp-link').length===5 && topologyBig.querySelector('footer').textContent.includes('已存在')");
  await verify("topologyBig.querySelector('[data-topo-link=weak]').click(); topologyBig.querySelector('.tp-link.is-picked').dataset.dep==='weak'");
  await verify("topologyBig.querySelector('[data-topo-link=del]').click(); topologyBig.querySelectorAll('.tp-link').length===4 && topologyBig.querySelector('.tp-link-acts').hidden");
  await verify("topologyBig.querySelector('.wl-close').click(); !topologyBig.open");
  // 小視窗改由 API 區塊的按鈕進入
  w.setContentSize(1000, 760); await sleep(150);
  await verify("getComputedStyle(cockpitGlobal).display==='none'||!cockpitGlobal.offsetWidth ? (wallTopology.offsetWidth>0 && (wallTopology.click(), topologyBig.open)) : false");
  await capture(w, 'wall-topology-small');
  await run("topologyBig.close();true");
  w.setContentSize(1360, 900); await sleep(150);
  await verify("wallTopology.offsetWidth===0");
  await run("topologySettings.click(); tpAct('clear'); tpAct('clear'); topologyDlg.close()");
  // 區塊依 API 數量配置：5 支的 OneCMS 大於 3 支的 ProArt
  await verify("(()=>{const a=n=>{const r=cockpitMap.querySelector('[data-id='+n+']>rect');return r.getAttribute('width')*r.getAttribute('height')};return a('OneCMS')>a('ProArt') && cockpitMap.querySelectorAll('.tp-api').length===22})()");
  // 先把全域監控態勢調矮，讓六個系統同時出現在第一頁
  await run("for(let i=0;i<14;i++)document.querySelector('[data-split=h]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));true");
  // 折線顏色依目前狀態變化
  await verify("new Set(['red','yellow','green'].map(l=>getComputedStyle(systemRows.querySelector('.watch-spark[data-level='+l+'] .wl-stroke')).stroke)).size===3");
  await verify("cockpitBars.querySelector('[data-topo-open]').click(); topologyDlg.open");
  await run("topologyDlg.close(); document.querySelector('[data-gtab=systems]').click()");
  await verify("document.getElementById('railNight').click(); document.body.dataset.night==='1'");
  await run("document.getElementById('railNight').click()");
  await verify("document.querySelector('#agentRows button').click(); watchDetail.open && !!watchDetail.querySelector('.robot-form')");
  await run(`
    window.answerInput=watchDetail.querySelector('.rf-note');
    answerInput.focus();answerInput.value='保留我的輸入';
    window.answerTile=watchDetail.querySelector('.rf-tile');
    window.dispatchEvent(new CustomEvent('agents-data',{detail:window.__agentsData}));
  `);
  await verify("document.activeElement===answerInput && answerInput.value==='保留我的輸入' && watchDetail.querySelector('.rf-tile')===answerTile");
  await capture(w, 'wall-question');
  await verify("watchDetail.querySelector('.rf-tile').click();watchDetail.innerText.includes('未傳送')");
  await run("watchDetail.close()");
  await sleep(80);
  await verify("wallFilter.click(); systemRows.childElementCount===5 && !systemRows.innerText.includes('ProArt')");
  await verify("wallFilter.click(); systemRows.childElementCount===6");
  await verify("watchStats.querySelector('[data-kind=accounts]').click(); watchDetail.querySelectorAll('.detail-quota').length===7");
  await run("watchDetail.close()");
  await run("document.querySelector('[data-split=h]').dispatchEvent(new MouseEvent('dblclick'));true");
  for (const [x,y] of [[1920,1080],[1280,720],[1024,768],[840,640],[768,1024],[390,844],[320,640]]) {
    w.setContentSize(x,y);
    await sleep(170);
    await capture(w,'wall-'+x);
    await verify("document.documentElement.scrollWidth<=innerWidth && document.getElementById('watchStats').getBoundingClientRect().right<=innerWidth && document.querySelector('.wall-head h2 span').clientWidth>0 && document.querySelector('.wall-head h2 span').getBoundingClientRect().right<=wallClock.getBoundingClientRect().left");
    if (x>820) await verify("document.documentElement.scrollHeight<=innerHeight && [...document.querySelectorAll('.wall-panel')].every(el=>el.scrollHeight<=el.clientHeight+1)");
    await verify("[...document.querySelectorAll('.wall-rows button')].every(b=>b.scrollHeight<=b.clientHeight+1 && b.scrollWidth<=b.clientWidth+1)");
    await verify("[...agentRows.querySelectorAll('.session-actions')].every(el=>el.getBoundingClientRect().right<=agentRows.getBoundingClientRect().right+1 && el.querySelectorAll('button').length===2)");
    if (x<=390) {
      await run("document.querySelector('.sessions').scrollIntoView({block:'end',behavior:'instant'})");
      await capture(w,'wall-agents-'+x);
      await run("window.scrollTo({top:0,behavior:'instant'})");
    }
  }
  w.setContentSize(1360,900);
  await sleep(180);
  await run("pagePalette.value='1';pagePalette.dispatchEvent(new Event('change'))");
  await capture(w,'wall-light');
  await verify("document.body.dataset.tone==='light' && systemRows.clientHeight>0");
  await run(`
    pagePalette.value='0';pagePalette.dispatchEvent(new Event('change'));
    window.sendMonitors=list=>window.dispatchEvent(new CustomEvent('monitors-data',{detail:{list}}));
    window.many=Array.from({length:70},(_,i)=>({...window.__monitorsData.list[0],id:'api'+i,system:'System-'+i,name:'API-'+i}));
    sendMonitors(many);
  `);
  await verify("!wallCycle.hidden && systemRows.childElementCount<70 && document.querySelector('.systems .wall-pages span').textContent.startsWith('1 /')");
  await verify("document.querySelector('.systems .wall-pages button:last-child').click(); !systemRows.innerText.includes('System-0')");
  await verify("wallCycle.click(); wallCycle.textContent.includes('開啟輪播')");
  await run("many[69].current='red';many[69].name='<img src=x>API';sendMonitors(many)");
  await verify("systemRows.querySelector('b').textContent==='System-69' && !systemRows.querySelector('img') && systemRows.textContent.includes('<img src=x>')");
  await capture(w,'wall-many');
  await run(`
    window.firstRow=systemRows.firstElementChild;
    for(let i=0;i<150;i++)sendMonitors(many);
  `);
  await verify("window.firstRow===systemRows.firstElementChild && document.querySelectorAll('.wall-pages').length===3");
  await run(`
    window.fullNode=null;
    Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>fullNode});
    document.documentElement.requestFullscreen=async()=>{
      fullNode=document.documentElement;document.dispatchEvent(new Event('fullscreenchange'));
    };
    document.exitFullscreen=async()=>{
      fullNode=null;document.dispatchEvent(new Event('fullscreenchange'));
    };
    wallFull.click();
  `);
  await verify("document.fullscreenElement===document.documentElement && wallFull.getAttribute('aria-label')==='退出全螢幕'");
  await verify("wallFull.click();!document.fullscreenElement && wallFull.getAttribute('aria-label')==='全螢幕'");
  await run(`
    window.wakeCount=0;window.releaseCount=0;
    Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async type=>{
      if(type!=='screen')throw Error('wrong type');
      wakeCount++;
      const sentinel=new EventTarget();
      window.activeSentinel=sentinel;
      sentinel.release=async()=>{releaseCount++;sentinel.dispatchEvent(new Event('release'))};
      return sentinel;
    }}});
    wallWake.click();
  `);
  await verify("wakeCount===1 && wallWake.getAttribute('aria-pressed')==='true'");
  await run("activeSentinel.dispatchEvent(new Event('release')); wallWake.click()");
  await verify("wakeCount===2 && wallWake.getAttribute('aria-pressed')==='true'");
  await run("wallWake.click()");
  await verify("releaseCount===1 && wallWake.getAttribute('aria-pressed')==='false'");
  await run(`
    navigator.wakeLock.request=()=>new Promise(resolve=>window.completeWake=resolve);
    wallWake.click();wallWake.click();completeWake({release:async()=>{releaseCount++}});
  `);
  await verify("releaseCount===2 && wallWake.getAttribute('aria-pressed')==='false'");
  await run("navigator.wakeLock.request=async()=>{throw Error('denied')};wallWake.click()");
  await verify("wallWake.getAttribute('aria-pressed')==='false' && wallWake.innerText.includes('不可用')");
  await run(`
    sendMonitors([]);
    window.dispatchEvent(new CustomEvent('usage-data',{detail:[]}));
    window.dispatchEvent(new CustomEvent('agents-data',{detail:{agents:[]}}));
  `);
  await verify("systemRows.innerText.includes('尚未設定') && quotaRows.innerText.includes('尚未加入') && agentRows.innerText.includes('沒有 AI')");
  await capture(w,'wall-empty');
  await run("localStorage.clear()");
  w.destroy();
  const live = await open(origin + '/?board=1',false);
  const simulate = code => live.webContents.executeJavaScript(code);
  const confirm = code => check(live,code);
  await confirm("wallSource.textContent==='即時監控' && systemRows.innerText.includes('暫停') && !wallRetry.hidden");
  await capture(live,'wall-live');
  await simulate(`
    window.UsageCommon.setConnection('usage',false,'測試斷線');
    window.UsageCommon.setConnection('monitors',false,'測試斷線');
    window.UsageCommon.setConnection('agents',false,'測試斷線');
  `);
  await confirm("wallSource.textContent==='連線中斷' && wallSync.textContent.includes('額度、API、AI') && quotaRows.innerText.includes('來源中斷') && !wallAdvice.innerText.includes('建議派給') && document.querySelector('.wall-panel.systems').dataset.offline==='1'");
  await capture(live,'wall-offline');
  await simulate('wallRetry.click()');
  await sleep(300);
  await confirm("wallSource.textContent==='即時監控' && quotaRows.innerText.includes('18%') && !quotaRows.innerText.includes('中斷')");
  await simulate(`
    window.send=list=>window.dispatchEvent(new CustomEvent('sse-monitors',{detail:list}));
    window.item={...window.__monitorsData.list[0], enabled:true, current:'red',level:'red',last:{ok:false,t:Date.now(),err:'失敗測試'}};
    send([item]);
    const original=window.fetch;
    window.rechecks=0;
    window.tones=[];
    window.WarRoomUX.playTone=kind=>tones.push(kind);
    window.historyCalls=[];
    window.historyResponse=(p95=null)=>Response.json({ok:true,
      points:Array.from({length:60},(_,i)=>({t:Date.now()-(60-i)*30000,ok:p95!=null,ms:p95})),
      stats:{total:120,fails:p95==null?120:0,p95}});
    window.historyFetch=async win=>historyResponse();
    window.fetch=async(url,options)=>{
      const u=new URL(url, location.href);
      if(u.pathname==='/api/monitor-history'){
        const win=u.searchParams.get('window');
        historyCalls.push(win);
        return historyFetch(win);
      }
      if(!String(url).startsWith('/api/monitor-check'))return original(url,options);
      if(options.method!=='POST'||options.headers['x-widget-action']!=='monitor-check')throw Error('missing header');
      rechecks++;
      await new Promise(r=>setTimeout(r,80));
      return Response.json({ok:true,result:{ok:true},list:[{...item,current:'green',streak:3,last:{ok:true,t:Date.now(),ms:90}}]});
    };
    true;
  `);
  await confirm("systemRows.innerText.includes('異常') && watchStats.querySelector('[data-kind=issues] b').textContent==='1'");
  await confirm("cockpitBars.querySelector('.ck-bar-val').textContent==='—' && +cockpitBars.querySelector('.ck-bar').getAttribute('height')===0");
  await simulate(`
    window.nextFailure=mutedUntil=>{
      item={...item,mutedUntil,last:{...item.last,t:item.last.t+1}};
      send([item]);
    };
    tones.length=0;
    nextFailure(Date.now()+60000);
  `);
  await confirm("!tones.includes('crit') && systemRows.innerText.includes('異常')");
  await simulate("nextFailure(Date.now()-1)");
  await confirm("tones.filter(t=>t==='crit').length===1");
  await simulate(`
    window.tabWin=win=>watchDetail.querySelector('[data-win="'+win+'"]').click();
    window.chartLabel=()=>watchDetail.querySelector('.detail-api-chart').getAttribute('aria-label');
    systemRows.querySelector('button').click();
  `);
  await confirm("historyCalls.join()==='1h' && chartLabel().includes('60 個圖點，共 120 次檢查，失敗 120 次') && watchDetail.querySelector('.detail-sla-txt').textContent.includes('P95 —')");
  await simulate("window.historyFetch=async()=>{throw Error('offline')}; tabWin('6h')");
  await confirm("!watchDetail.querySelector('.detail-api-chart svg') && watchDetail.innerText.includes('歷史載入失敗')");
  await simulate("window.historyFetch=()=>new Promise(r=>window.resolveOld=r); tabWin('6h'); tabWin('6h')");
  await confirm("historyCalls.join()==='1h,6h,6h' && watchDetail.innerText.includes('歷史載入中') && !chartLabel()");
  await simulate("window.historyFetch=async()=>historyResponse(123); nextFailure(Date.now()+60000)");
  await simulate("resolveOld(historyResponse(999)); send([item])");
  await confirm("historyCalls.join()==='1h,6h,6h,6h' && watchDetail.querySelector('.detail-sla-txt').textContent.includes('P95 123 ms')");
  await simulate("watchDetail.close(); systemRows.querySelector('button').click()");
  await confirm("historyCalls.join()==='1h,6h,6h,6h,6h' && chartLabel().includes('6h')");
  await simulate("watchDetail.querySelector('[data-check]').click();watchDetail.querySelector('[data-check]').click()");
  await sleep(250);
  await confirm("rechecks===1 && watchDetail.innerText.includes('重測成功') && systemRows.innerText.includes('正常') && !systemRows.innerText.includes('異常') && (document.body.classList.contains('no-animation') || matchMedia('(prefers-reduced-motion: reduce)').matches || (!!watchDetail.querySelector('article.api-flash-ok') && !!systemRows.querySelector('button.api-flash-ok')))");
  await simulate(`
    watchDetail.close();
    window.launches=[];
    window.wallAgents=[
      {source:'codex',project:'會員服務',id:'codex:wall & 8+9',state:'waiting',since:Date.now()-45000,tool:'需要確認'},
      {source:'claude',project:'會員服務',id:'claude:wall-b',state:'working',since:Date.now()-90000,tool:'測試中'},
      {source:'agy',project:'數據儀表板',id:'agy:wall-c',state:'idle',since:Date.now()-95000}
    ];
    const priorFetch=window.fetch;
    window.fetch=async(url,options)=>{
      const u=new URL(url,location.href);
      if(u.pathname==='/api/agents')return Response.json({agents:wallAgents});
      if(u.pathname!=='/api/agent-open')return priorFetch(url,options);
      const params=Object.fromEntries(u.searchParams);
      launches.push({...params,method:options.method,header:options.headers['x-widget-action']});
      await new Promise(r=>setTimeout(r,100));
      return Response.json(window.noCode ? {ok:false,error:'找不到 VS Code'} :
        params.target==='terminal'?{ok:true,mode:'focused'}:{ok:true,editor:'VS Code'});
    };
    window.dispatchEvent(new CustomEvent('agents-data',{detail:{agents:wallAgents}}));
  `);
  await sleep(80);
  await confirm("agentRows.querySelectorAll('[data-open-agent]:enabled').length===6");
  await capture(live,'wall-actions');
  await confirm(`
    const chat=()=>agentRows.querySelector('[data-open-target=terminal]');
    chat().click();chat().click();
    chat().disabled && chat().getAttribute('aria-busy')==='true' && !watchDetail.open
  `);
  await sleep(200);
  await confirm("launches.length===1 && launches[0].target==='terminal' && launches[0].id===wallAgents[0].id && wallFeedback.innerText.includes('已切回對話視窗') && !watchDetail.open");
  await simulate("agentRows.querySelectorAll('[data-open-target=vscode]')[1].click()");
  await sleep(200);
  await confirm("launches.length===2 && launches[1].target==='vscode' && launches[1].id===wallAgents[1].id && launches[1].editor==='code' && wallFeedback.innerText.includes('已啟動 VS Code')");
  await confirm("launches.every(x=>x.method==='POST' && x.header==='open-agent' && !x.path && !x.cwd) && !watchDetail.open");
  await simulate("window.noCode=true;agentRows.querySelector('[data-kind=agent]').click(); watchDetail.querySelector('[data-open-target=vscode]').click()");
  await sleep(200);
  await confirm("watchDetail.open && watchDetail.querySelector('.watch-feedback').innerText.includes('找不到 VS Code') && watchDetail.querySelectorAll('[data-open-agent]:enabled').length===2");
  await simulate("watchDetail.close();watchStats.querySelector('[data-kind=agents]').click()");
  await sleep(60);
  await confirm("watchDetail.open && watchDetail.querySelectorAll('[data-open-agent]:enabled').length===6");
  await simulate("watchDetail.querySelector('[data-open-target=vscode]').click();watchDetail.querySelector('[data-kind=agent]').click()");
  await sleep(200);
  await confirm("watchDetail.open && !watchDetail.querySelector('.watch-feedback').innerText && detailHeading.textContent===wallAgents[0].project");
  await simulate(`
    watchDetail.close();
    wallAgents.push({...wallAgents[0], id:'codex:other-1234', state:'working'}, {...wallAgents[0]});
    window.dispatchEvent(new CustomEvent('agents-data',{detail:{agents:wallAgents}}));
  `);
  await sleep(100);
  await confirm("agentRows.childElementCount===3 && sessionCount.textContent.includes('4 工作階段') && agentRows.querySelector('[data-kind=agent-group]').innerText.includes('待回應')");
  await simulate("agentRows.querySelector('[data-kind=agent-group]').click()");
  await confirm("watchDetail.open && watchDetail.querySelectorAll('.detail-agent').length===2 && watchDetail.querySelectorAll('[data-open-agent]').length===4");
  await simulate("watchDetail.querySelectorAll('.detail-agent')[1].click()");
  await confirm("watchDetail.querySelector('[data-open-agent]').dataset.openAgent==='codex:other-1234'");
  await simulate("window.UsageCommon.setConnection('agents',false,'測試斷線')");
  await confirm("!document.querySelector('[data-open-agent]:enabled') && launches.length===4");
  await simulate("window.UsageCommon.setConnection('agents',true);watchDetail.close();wallExit.click()");
  await confirm("document.body.classList.contains('dashboard-simple') && document.querySelector('.simple-view').innerText.includes('會員服務') && !location.search.includes('wall')");
  await simulate("localStorage.clear()");
  live.destroy();
};
