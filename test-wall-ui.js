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
  await verify("systemRows.querySelector('b').textContent==='System-69' && !systemRows.querySelector('img') && systemRows.innerText.includes('<img src=x>')");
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
    window.fetch=async(url,options)=>{
      if(!String(url).startsWith('/api/monitor-check'))return original(url,options);
      if(options.method!=='POST'||options.headers['x-widget-action']!=='monitor-check')throw Error('missing header');
      rechecks++;
      await new Promise(r=>setTimeout(r,80));
      return Response.json({ok:true,result:{ok:true},list:[{...item,current:'green',streak:3,last:{ok:true,t:Date.now(),ms:90}}]});
    };
    true;
  `);
  await confirm("systemRows.innerText.includes('異常') && watchStats.querySelector('[data-kind=issues] b').textContent==='1'");
  await simulate("systemRows.querySelector('button').click(); watchDetail.querySelector('[data-check]').click();watchDetail.querySelector('[data-check]').click()");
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
  await simulate("window.UsageCommon.setConnection('agents',false,'測試斷線')");
  await confirm("!document.querySelector('[data-open-agent]:enabled') && launches.length===4");
  await simulate("window.UsageCommon.setConnection('agents',true);watchDetail.close();wallExit.click()");
  await confirm("document.body.classList.contains('dashboard-simple') && document.querySelector('.simple-view').innerText.includes('會員服務') && !location.search.includes('wall')");
  await simulate("localStorage.clear()");
  live.destroy();
};
