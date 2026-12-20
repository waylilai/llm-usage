// Launch with Electron, using an isolated profile, hidden windows and in-memory IPC fixtures.
// No real account logins, API probes or Teams messages are sent.
const { app, BrowserWindow, ipcMain, session, safeStorage } = require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),assert=require('assert/strict');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'llm-ui-'));app.setPath('userData',temp);
const root=__dirname, errors=[], windows=[];let server;
const settings={thresholds:[20,5],predict:true,usageRefreshSec:60,snoozeUntil:0,maintenanceUntil:0,quiet:{on:false,from:'22:00',to:'08:00'},teams:{on:false,usage:true,api:true,daily:false,urlSet:false},daily:{on:false,time:'09:00'},shortcut:{on:true,key:'Control+Alt+L'}};
const usage=[{id:'a',type:'claude',name:'Claude 個人版',ok:true,lastSuccess:Date.now(),updated:Date.now(),monthlyCost:500,currency:'TWD',windows:[{label:'5 小時額度',used:35,resetAt:Date.now()+3600000}]}];
const monitors=[{id:'m',name:'登入狀態',system:'會員服務',url:'https://example.test/health',method:'HEAD',enabled:false,level:'paused',current:'paused',intervalSec:60,yellowFrom:1,redAbove:5,checks:0,fails:0,recent:[],periods:[],timeline:[],headersSet:false}];
const accounts=[{id:'a',name:'Claude 個人版',type:'claude',options:{},secretsSet:{},monthlyCost:500,currency:'TWD'}];
const types=require('./providers').publicTypes();
const event={id:'event1',t:Date.now(),kind:'api-down',level:'bad',title:'API 異常',body:'Test incident',delivery:'muted'};
const handle=(name,fn)=>ipcMain.handle(name,fn);
const Workspaces=require('./web/workspaces');
let dockState={collapsed:false,edge:false,top:true};
handle('workspace:select',(e,id)=>{settings.workspaces=Workspaces.normalize({active:id,custom:[]});e.sender.send('config-update',settings);return settings;});
handle('dock:get',()=>dockState);
handle('dock:action',(e,action)=>{if(action==='dock')dockState={...dockState,collapsed:true,edge:true};if(action==='expand')dockState={...dockState,collapsed:false,edge:false};if(action==='peek')dockState={...dockState,collapsed:false};e.sender.getOwnerBrowserWindow().setContentSize(dockState.collapsed?48:360,dockState.collapsed?164:760);e.sender.send('dock-update',dockState);return dockState;});
handle('app:health',()=>({settings,storageIssues:[],encryptionAvailable:true}));handle('settings:get',()=>settings);
handle('settings:events',()=>[event]);handle('settings:save',(_,v)=>({ok:true,settings:Object.assign(settings,v)}));handle('settings:ack',()=>true);
handle('accounts:get',()=>({accounts,types,results:usage}));handle('accounts:retry',()=>true);
handle('accounts:detect',()=>({candidates:[]}));handle('settings:hooks',()=>({installed:false}));
const savedAccounts=[];
handle('accounts:save',(_,a)=>{
  savedAccounts.push(a);
  const next={id:a.id||'new',name:a.name,type:a.type,options:{username:a.values.username},secretsSet:{token:!!a.values.token}};
  const index=accounts.findIndex(x=>x.id===a.id);
  if(index<0)accounts.push(next);else accounts[index]=next;
  return next;
});
let probeCount=0;
handle('monitors:test',async()=>{probeCount++;await sleep(60);return {ok:true,status:200,ms:60};});
handle('monitors:get',()=>({monitors,summaries:monitors}));handle('monitors:save',(_,m)=>m);
ipcMain.on('refresh',e=>{e.sender.send('usage-update',usage);e.sender.send('config-update',settings);});
ipcMain.on('monitors-request',e=>e.sender.send('monitors-update',monitors));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function open(url,preload=true){
  const width=!preload?1360:url.endsWith('index.html')?360:url.endsWith('monitors.html')?600:560;
  const w=new BrowserWindow({show:false,width,height:preload?760:900,frame:false,useContentSize:true,webPreferences:{backgroundThrottling:false,...(preload?{preload:path.join(root,'preload.js')}:{})}});windows.push(w);
  w.webContents.on('console-message',d=>{if(d.level==='error')errors.push(d.sourceId+':'+d.lineNumber+' '+d.message);});
  await w.loadURL(url);await sleep(500);return w;
}
async function capture(w,name){
  await w.webContents.capturePage();
  w.webContents.invalidate();await sleep(330);
  fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});
  fs.writeFileSync(path.join(root,'artifacts',name+'.png'),(await w.webContents.capturePage()).toPNG());
}
async function check(w,code){const result=await w.webContents.executeJavaScript(code);assert(result,code);console.log('✓',code.slice(0,90));}
app.whenReady().then(async()=>{
  session.defaultSession.webRequest.onBeforeRequest((details,cb)=>cb({cancel:/^https?:/.test(details.url)&&!details.url.startsWith('http://127.0.0.1:')}));
  try{
    if(await safeStorage.isAsyncEncryptionAvailable()){
      const encrypted=await safeStorage.encryptStringAsync('測試資料');
      assert.equal((await safeStorage.decryptStringAsync(encrypted)).result,'測試資料');
      console.log('✓ Electron async safeStorage round trip');
    }
    let w=await open(require('url').pathToFileURL(path.join(root,'widget/accounts.html')).href);
    await capture(w,'accounts');
    await check(w,"document.querySelectorAll('.app-nav button').length === 4 && document.querySelectorAll('.acct').length === 1");
    await check(w,"document.querySelector('.onboarding').hidden");
    await check(w,"document.getElementById('listSearch').value='missing'; document.getElementById('listSearch').dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.acct').classList.contains('filtered-out')");
    await check(w,"document.getElementById('btnAdd').click(); !document.getElementById('editor').hidden && !!document.getElementById('edCost')");
    await capture(w,'account-editor');
    await check(w,"document.getElementById('edCancel').click(); document.getElementById('editor').hidden");
    await w.webContents.executeJavaScript(`
      document.getElementById('listSearch').value='';
      document.getElementById('btnAdd').click();
      document.getElementById('edType').value='copilot';
      document.getElementById('edType').dispatchEvent(new Event('change'));
      document.querySelector('[data-key=username]').value='example';
      document.querySelector('[data-key=token]').value='test-only';
      document.getElementById('edSave').click();
      document.getElementById('edSave').click();
    `);await sleep(180);
    assert.equal(savedAccounts.length,1);
    await check(w,"document.querySelector('[data-id=new] [data-act=edit]').click(); document.querySelector('[data-clear=token]').click(); document.querySelector('[data-key=token]').value='replacement'; document.getElementById('edSave').click(); true");
    await sleep(150);assert.equal(savedAccounts[1].values.token,'replacement');
    console.log('✓ double save and replacement after clearing a credential');
    w=await open(require('url').pathToFileURL(path.join(root,'widget/monitors.html')).href);
    await capture(w,'monitors');
    await check(w,"document.getElementById('listSearch').value='absent'; document.getElementById('listSearch').dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.group-head').hidden && document.querySelector('.manage-tools button').disabled");
    await check(w,"document.getElementById('listSearch').value='會員服務'; document.getElementById('listSearch').dispatchEvent(new Event('input',{bubbles:true})); !document.querySelector('.group-head').hidden && !document.querySelector('.manage-tools button').disabled");
    await check(w,"document.getElementById('btnAdd').click(); !document.getElementById('fEnabled').checked");
    await check(w,"document.getElementById('healthTemplate').click(); document.getElementById('fMethod').value === 'HEAD' && document.getElementById('requestPreview').textContent.includes('HEAD')");
    await check(w,"document.querySelectorAll('.manage-tools button').length === 2 && document.body.textContent.includes('長期統計')");
    await capture(w,'monitor-editor');
    await w.webContents.executeJavaScript(`
      document.getElementById('fUrl').value='https://example.test/old';
      document.getElementById('edTest').click();
      document.getElementById('edTest').click();
      document.getElementById('fUrl').value='https://example.test/new';
      document.getElementById('fUrl').dispatchEvent(new Event('input',{bubbles:true}));
    `);await sleep(200);
    assert.equal(probeCount,1);
    await check(w,"document.getElementById('testResult').hidden && !document.getElementById('edTest').disabled");
    w=await open(require('url').pathToFileURL(path.join(root,'widget/settings.html')).href);
    await capture(w,'settings');
    await check(w,"document.getElementById('fUsageRefresh').value === '60' && document.getElementById('healthState').textContent.includes('Windows')");
    await check(w,"document.getElementById('sceneList').options.length === 5 && !!document.getElementById('sceneSave')");
    await check(w,"document.getElementById('sceneList').value='work'; document.getElementById('sceneApply').click(); true");await sleep(100);
    await check(w,"document.getElementById('sceneList').value === 'work'");
    await check(w,"document.querySelector('.settings-tabs button:last-child').click(); !document.getElementById('appTools').hidden && !document.getElementById('sceneList').getClientRects().length");
    await check(w,"document.querySelector('[data-ack]').click(); true");await sleep(100);
    await check(w,"document.querySelector('[data-ack]').disabled");
    usage[0].windows.push({label:'每週額度',used:62,resetAt:Date.now()+3*86400e3});
    usage.push({...usage[0],id:'b',type:'codex',name:'Codex',windows:[{label:'5 小時額度',used:21,resetAt:Date.now()+7200000},{label:'每週額度',used:82,resetAt:Date.now()+2*86400e3}]});
    w=await open(require('url').pathToFileURL(path.join(root,'widget/index.html')).href);
    await capture(w,'widget');
    await check(w,"document.getElementById('workspaceSelect').value === 'work'");
    await check(w,"document.getElementById('heroPct').textContent==='18' && document.querySelectorAll('.gauge').length===4 && document.getElementById('apiStrip').innerText.includes('暫停')");
    w.setContentSize(360,420);await sleep(180);
    await check(w,"document.querySelector('.shortcuts').getBoundingClientRect().bottom<=innerHeight && document.getElementById('gauges').clientHeight>0");
    await capture(w,'widget-compact');
    w.webContents.send('usage-update',[]);await sleep(100);
    await check(w,"document.getElementById('heroPct').textContent==='--' && !document.querySelector('.gauge') && !document.getElementById('heroCd').textContent");
    w.webContents.send('usage-update',usage);
    await check(w,"document.getElementById('btnCollapse').click(); true");await sleep(100);
    await check(w,"document.body.classList.contains('dock-collapsed') && !document.getElementById('dockBar').hidden");
    await check(w,"document.getElementById('dockOpen').click(); true");await sleep(100);
    await check(w,"!document.body.classList.contains('dock-collapsed')");
    server=http.createServer((req,res)=>{
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname==='/api/config-events'){res.writeHead(200,{'Content-Type':'text/event-stream'});res.write('data: '+JSON.stringify(settings)+'\n\n');return;}
      const api={'/api/usage':usage,'/api/monitors':monitors,'/api/status':{settings},'/api/agents':{agents:[]},'/api/tokens':{},'/api/insights':{history:[],predictions:[],events:[],thresholds:[20,5]}};
      if(api[url.pathname]){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(api[url.pathname]));return;}
      const file=path.join(root,'web',url.pathname==='/'?'index.html':url.pathname);
      if(!file.startsWith(path.join(root,'web')+path.sep)){res.writeHead(403);res.end();return;}
      fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end();return;}if(file.endsWith('.html'))data=data.toString().replaceAll('https://cdn.jsdelivr.net/npm/three@0.160.0/','/vendor/three/');res.setHeader('Content-Type',({'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.glb':'model/gltf-binary','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.hdr':'application/octet-stream'})[path.extname(file)]||'text/html');res.end(data);});
    });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    w=await open(`http://127.0.0.1:${server.address().port}/?simple=1`,false);
    await capture(w,'dashboard-simple');
    await check(w,"document.body.classList.contains('dashboard-simple') && document.querySelector('.simple-view').textContent.includes('Claude 個人版')");
    await check(w,"document.querySelector('.simple-view').textContent.includes('會員服務')");
    await check(w,"window.UsageCommon.cfg.warnAt === 20 && window.UsageCommon.getMode() === 'server'");
    await check(w,"window.dispatchEvent(new CustomEvent('connection-state',{detail:{usage:{online:false,error:'test disconnect'}}})); !document.querySelector('.connection-banner').hidden && document.querySelector('.connection-banner').textContent.includes('中斷')");
    await check(w,"document.querySelector('.preferences summary').click(); document.querySelector('[data-theme=rocket]').getClientRects().length>0");
    await check(w,"document.querySelector('[data-theme=rocket]').click(); document.body.classList.contains('theme-rocket')");await sleep(100);
    await check(w,"document.body.classList.contains('dashboard-simple')");
    await w.webContents.executeJavaScript('localStorage.clear()');
    w=await open(`http://127.0.0.1:${server.address().port}/?demo=1`,false);
    await w.webContents.executeJavaScript("if(document.body.classList.contains('dashboard-simple')) document.getElementById('viewMode').click(); if(document.body.classList.contains('no-animation')) document.getElementById('motionMode').click();");
    for(let i=0;i<60;i++) {
      if(await w.webContents.executeJavaScript("document.getElementById('islLoading').classList.contains('hide')"))break;
      await sleep(250);
    }
    await check(w,"document.querySelector('.logo').naturalWidth>0 && document.querySelector('#islStage canvas').clientWidth>0 && !document.getElementById('islLoading').getClientRects().length");
    await w.webContents.capturePage();
    await sleep(1550);
    await check(w,"window.__islandDebug.renderer.info.render.frame>0 && document.querySelectorAll('.quota-row').length>0");
    await w.webContents.executeJavaScript("document.getElementById('apiSide').scrollIntoView({behavior:'instant'})");
    await capture(w,'dashboard-apis');
    await check(w,"document.getElementById('dashboardSearch').value='onecms'; document.getElementById('dashboardSearch').dispatchEvent(new Event('input',{bubbles:true})); document.querySelectorAll('.isle-card').length===1 && document.querySelector('.isle-card').dataset.system==='OneCMS'");
    await check(w,"document.getElementById('dashboardSearch').value=''; document.getElementById('dashboardSearch').dispatchEvent(new Event('input',{bubbles:true})); document.querySelectorAll('.isle-card').length>1");
    await w.webContents.executeJavaScript("window.scrollTo(0,0);document.querySelector('.preferences summary').click()");
    await capture(w,'preferences');
    for(const theme of ['miner','canal','rocket','overview']){
      await check(w,`document.querySelector('[data-theme=${theme}]').click(); document.body.classList.contains('theme-${theme}') && document.querySelectorAll('#scene .prov [data-key]').length===7 && document.querySelector('.preferences').open`);
    }
    await check(w,"document.querySelector('.preferences summary').click(); !document.querySelector('.preferences').open");
    await check(w,"[...document.querySelectorAll('#scene .prov')].every(p=>getComputedStyle(p).opacity==='1' && p.clientHeight>0)");
    await capture(w,'dashboard');
    w.setContentSize(390,840);await sleep(1100);
    await capture(w,'dashboard-mobile');
    await check(w,"document.documentElement.scrollWidth<=innerWidth && document.querySelector('#islStage canvas').clientWidth<=innerWidth");
    await check(w,`(()=>{
      const badge=document.querySelector('#islStage .isl-bot.waiting');
      const labels=[...document.querySelectorAll('#islStage .isl-pill')];
      if(!badge || getComputedStyle(badge).visibility==='hidden' || labels.length!==6) return false;
      const b=badge.getBoundingClientRect();
      return b.width>0 && labels.every(el=>{
        const r=el.getBoundingClientRect();
        return r.width>0 && (r.left>=b.right || r.right<=b.left || r.top>=b.bottom || r.bottom<=b.top);
      });
    })()`);
    // 回歸驗證：窄螢幕同時出現 3 筆等待回覆提示，皆須可見且不遮擋任何系統編號
    await w.webContents.executeJavaScript(`
      window.dispatchEvent(new CustomEvent('agents-data', { detail: { demo: true, agents: [
        { id: 'w1', source: 'claude', project: 'brainhub', state: 'waiting', wait: 'answer', tool: 'AskUserQuestion', since: Date.now() - 5000 },
        { id: 'w2', source: 'codex', project: 'onecms-api', state: 'waiting', wait: 'approve', tool: 'Bash', since: Date.now() - 4000 },
        { id: 'w3', source: 'claude', project: 'proart-web', state: 'waiting', wait: 'approve', tool: 'Edit', since: Date.now() - 3000 }
      ] } }));
      window.__islandDebug.setDirty();
    `);
    await sleep(600);
    await capture(w,'dashboard-mobile-multiwait');
    await check(w,`(()=>{
      const badges=[...document.querySelectorAll('#islStage .isl-bot.waiting')];
      const labels=[...document.querySelectorAll('#islStage .isl-pill')];
      if(badges.length!==3 || labels.length!==6) return false;
      const bRects=badges.map(el=>({el,r:el.getBoundingClientRect(),vis:getComputedStyle(el).visibility}));
      if(bRects.some(x=>x.vis==='hidden' || x.r.width<=0 || x.r.height<=0)) return false;
      const lRects=labels.map(el=>el.getBoundingClientRect());
      const disjoint=(a,b)=>a.left>=b.right || a.right<=b.left || a.top>=b.bottom || a.bottom<=b.top;
      return bRects.every(b=>lRects.every(l=>disjoint(b.r,l)));
    })()`);
    for(const name of ['island','market','park','airport','cafe','office']){
      await check(w,`document.querySelector('[data-act=scene]').click(); document.querySelector('[data-destination=${name}]').click(); localStorage.getItem('island-scene')==='${name}' && !document.querySelector('.room-directory').open`);
      await sleep(150);
    }
    w.setContentSize(320,650);await sleep(280);
    await check(w,"document.documentElement.scrollWidth<=innerWidth && document.getElementById('dashboardSearch').clientWidth>40");
    await check(w,"document.querySelector('.preferences summary').click(); document.querySelector('[data-theme=rocket]').click(); document.querySelector('.preferences').open && document.querySelector('.pref-menu').getBoundingClientRect().right<=innerWidth");
    await check(w,"document.getElementById('dashboardSearch').click(); !document.querySelector('.preferences').open && document.body.classList.contains('theme-rocket')");
    assert.deepEqual(errors.filter(x=>!x.includes('favicon')),[]);console.log('UI smoke checks passed');
    app.exit(0);
  }catch(e){console.error(e);app.exit(1);}
}).catch(e=>{console.error(e);app.exit(1);});
