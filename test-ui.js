// Launch with Electron, using an isolated profile, hidden windows and in-memory IPC fixtures.
// No real account logins, API probes or Teams messages are sent.
const { app, BrowserWindow, ipcMain, session } = require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),assert=require('assert/strict');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'llm-ui-'));app.setPath('userData',temp);app.disableHardwareAcceleration();
const root=__dirname, errors=[], windows=[];let server;
const settings={thresholds:[20,5],predict:true,usageRefreshSec:60,snoozeUntil:0,maintenanceUntil:0,quiet:{on:false,from:'22:00',to:'08:00'},teams:{on:false,usage:true,api:true,daily:false,urlSet:false},daily:{on:false,time:'09:00'},shortcut:{on:true,key:'Control+Alt+L'}};
const usage=[{id:'a',type:'claude',name:'Test Claude',ok:true,lastSuccess:Date.now(),updated:Date.now(),monthlyCost:500,currency:'TWD',windows:[{label:'5 小時額度',used:35,resetAt:Date.now()+3600000}]}];
const monitors=[{id:'m',name:'Health',system:'Test System',url:'https://example.test/health',method:'HEAD',enabled:false,level:'paused',current:'paused',intervalSec:60,yellowFrom:1,redAbove:5,checks:0,fails:0,recent:[],periods:[],timeline:[],headersSet:false}];
const accounts=[{id:'a',name:'Test Claude',type:'claude',options:{},secretsSet:{},monthlyCost:500,currency:'TWD'}];
const types=require('./providers').publicTypes();
const event={id:'event1',t:Date.now(),kind:'api-down',level:'bad',title:'API 異常',body:'Test incident',delivery:'muted'};
const handle=(name,fn)=>ipcMain.handle(name,fn);
const pmFixture=require('./pm')({dir:()=>path.join(temp,'pm')});pmFixture.load();
handle('pm:get',()=>pmFixture.snapshot());handle('pm:action',(_,action,input)=>pmFixture.action(action,input));
handle('pm:handoff',(_,id)=>({text:pmFixture.handoffText(id)}));handle('pm:export',()=>({canceled:true}));handle('pm:backup',()=>({canceled:true}));
const Workspaces=require('./web/workspaces');
let dockState={collapsed:false,edge:false,top:true};
handle('workspace:select',(e,id)=>{settings.workspaces=Workspaces.normalize({active:id,custom:[]});e.sender.send('config-update',settings);return settings;});
handle('dock:get',()=>dockState);
handle('dock:action',(e,action)=>{if(action==='dock')dockState={...dockState,collapsed:true,edge:true};if(action==='expand')dockState={...dockState,collapsed:false,edge:false};if(action==='peek')dockState={...dockState,collapsed:false};e.sender.send('dock-update',dockState);return dockState;});
handle('app:health',()=>({settings,storageIssues:[],encryptionAvailable:true}));handle('settings:get',()=>settings);
handle('settings:events',()=>[event]);handle('settings:save',(_,v)=>({ok:true,settings:Object.assign(settings,v)}));handle('settings:ack',()=>true);
handle('accounts:get',()=>({accounts,types,results:usage}));handle('accounts:retry',()=>true);
handle('accounts:save',(_,a)=>{const next={...a,options:a.values,secretsSet:{}};accounts.push(next);return next;});
handle('monitors:get',()=>({monitors,summaries:monitors}));handle('monitors:save',(_,m)=>m);
ipcMain.on('refresh',e=>{e.sender.send('usage-update',usage);e.sender.send('config-update',settings);});
ipcMain.on('monitors-request',e=>e.sender.send('monitors-update',monitors));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function open(url,preload=true){
  const w=new BrowserWindow({show:false,width:1280,height:900,webPreferences:preload?{preload:path.join(root,'preload.js')}:{}});windows.push(w);
  w.webContents.on('console-message',(_e,d)=>{if(d && d.level==='error')errors.push(d.message);});
  await w.loadURL(url);await sleep(500);return w;
}
async function check(w,code){const result=await w.webContents.executeJavaScript(code);assert(result,code);console.log('✓',code.slice(0,90));}
app.whenReady().then(async()=>{
  session.defaultSession.webRequest.onBeforeRequest((details,cb)=>cb({cancel:/^https?:/.test(details.url)&&!details.url.startsWith('http://127.0.0.1:')}));
  try{
    let w=await open(require('url').pathToFileURL(path.join(root,'widget/accounts.html')).href);
    await check(w,"document.querySelectorAll('.app-nav button').length === 4 && document.querySelectorAll('.acct').length === 1");
    await check(w,"document.getElementById('btnAdd').click(); !document.getElementById('editor').hidden && !!document.getElementById('edCost')");
    await check(w,"document.getElementById('listSearch').value='missing'; document.getElementById('listSearch').dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.acct').classList.contains('filtered-out')");
    w=await open(require('url').pathToFileURL(path.join(root,'widget/monitors.html')).href);
    await check(w,"document.getElementById('btnAdd').click(); !document.getElementById('fEnabled').checked");
    await check(w,"document.getElementById('healthTemplate').click(); document.getElementById('fMethod').value === 'HEAD' && document.getElementById('requestPreview').textContent.includes('HEAD')");
    await check(w,"document.querySelectorAll('.manage-tools button').length === 2 && document.body.textContent.includes('長期統計')");
    w=await open(require('url').pathToFileURL(path.join(root,'widget/settings.html')).href);
    await check(w,"document.getElementById('fUsageRefresh').value === '60' && document.getElementById('healthState').textContent.includes('Windows')");
    await check(w,"document.getElementById('sceneList').options.length === 5 && !!document.getElementById('sceneSave')");
    await check(w,"document.getElementById('sceneList').value='work'; document.getElementById('sceneApply').click(); true");await sleep(100);
    await check(w,"document.getElementById('sceneList').value === 'work'");
    await check(w,"document.querySelector('[data-ack]').click(); true");await sleep(100);
    await check(w,"document.querySelector('[data-ack]').disabled");
    w=await open(require('url').pathToFileURL(path.join(root,'widget/index.html')).href);
    await check(w,"document.getElementById('workspaceSelect').value === 'work'");
    await check(w,"document.getElementById('btnCollapse').click(); true");await sleep(100);
    await check(w,"document.body.classList.contains('dock-collapsed') && !document.getElementById('dockBar').hidden");
    await check(w,"document.getElementById('dockOpen').click(); true");await sleep(100);
    await check(w,"!document.body.classList.contains('dock-collapsed')");
    w=await open(require('url').pathToFileURL(path.join(root,'web/pm.html')).href);
    await check(w,"!!document.querySelector('.pm-thread') && document.getElementById('pmTitle').textContent === '總 PM'");
    await check(w,"document.getElementById('pmInput').value='記錄：介面測試';document.getElementById('pmCompose').requestSubmit();true");await sleep(150);
    await check(w,"document.querySelector('[data-proposal]').click();!document.getElementById('pmEditor').hidden");
    await check(w,"document.getElementById('pmEditForm').requestSubmit();true");await sleep(150);
    await check(w,"document.getElementById('pmEditor').hidden && document.body.textContent.includes('已存入本機')");
    server=http.createServer((req,res)=>{
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname==='/api/config-events'){res.writeHead(200,{'Content-Type':'text/event-stream'});res.write('data: '+JSON.stringify(settings)+'\n\n');return;}
      const api={'/api/usage':usage,'/api/monitors':monitors,'/api/status':{settings},'/api/insights':{history:[],predictions:[],events:[],thresholds:[20,5]}};
      if(api[url.pathname]){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(api[url.pathname]));return;}
      const file=path.join(root,'web',url.pathname==='/'?'index.html':url.pathname);
      if(!file.startsWith(path.join(root,'web')+path.sep)){res.writeHead(403);res.end();return;}
      fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html');res.end(data);});
    });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    w=await open(`http://127.0.0.1:${server.address().port}/?simple=1`,false);
    await check(w,"document.body.classList.contains('dashboard-simple') && document.querySelector('.simple-view').textContent.includes('Test Claude')");
    await check(w,"document.querySelector('.simple-view').textContent.includes('Test System') && document.querySelector('#costSummary').textContent.includes('500')");
    await check(w,"window.UsageCommon.cfg.warnAt === 20 && window.UsageCommon.getMode() === 'server'");
    await check(w,"window.dispatchEvent(new CustomEvent('connection-state',{detail:{usage:{online:false,error:'test disconnect'}}})); !document.querySelector('.connection-banner').hidden && document.querySelector('.connection-banner').textContent.includes('中斷')");
    await check(w,"document.querySelector('[data-theme=rocket]').click(); document.body.classList.contains('theme-rocket')");await sleep(100);
    await check(w,"document.body.classList.contains('dashboard-simple')");
    fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});fs.writeFileSync(path.join(root,'artifacts/dashboard-simple.png'),(await w.webContents.capturePage()).toPNG());
    assert.deepEqual(errors.filter(x=>!x.includes('favicon')),[]);console.log('UI smoke checks passed');
    app.exit(0);
  }catch(e){console.error(e);app.exit(1);}
}).catch(e=>{console.error(e);app.exit(1);});
