// Execute main.js against an Electron fixture. No real windows, user profile or network.
const vm=require('vm'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
const root=__dirname,temp=fs.mkdtempSync(path.join(os.tmpdir(),'llm-main-')),handlers={},sent=[];
let encryption=true, route;
const electron={app:{userAgentFallback:'Electron/test',requestSingleInstanceLock:()=>false,quit(){},on(){},getPath:()=>temp},
  ipcMain:{handle:(name,fn)=>handlers[name]=fn},
  safeStorage:{
    isAsyncEncryptionAvailable:async()=>encryption,
    encryptStringAsync:async s=>Buffer.from(s),
    decryptStringAsync:async b=>({result:b.toString(),shouldReEncrypt:false})
  },
  net:{},screen:{},shell:{},session:{fromPartition:()=>({clearStorageData:async()=>{}})},globalShortcut:{},dialog:{}};
const context={require:name=>name==='electron'?electron:name==='http'?{createServer:fn=>{route=fn;return {listen(){return this;},on(){return this;}};}}:require(name),__dirname:root,process:{on(){}},console,Buffer,structuredClone,URL,setTimeout,clearTimeout,setInterval,clearInterval,crypto:require('crypto')};
const source=fs.readFileSync(path.join(root,'main.js'),'utf8')+`\nbuildTray=()=>{};globalThis.fixture={startServer,setAccounts:v=>accounts=v,getAccounts:()=>accounts,getResults:()=>lastResults,refreshOne,refreshAll,loadAccounts,secretsOf,decrypt,setFetcher:fn=>fetchAccount=fn,encrypt,setInsights:v=>insights=v,setRefresh:fn=>refreshAll=fn};`;
vm.createContext(context);vm.runInContext(source,context);const fixture=context.fixture;const realRefreshAll=fixture.refreshAll;fixture.setRefresh(()=>{});
(async()=>{try{
  encryption=false;
  await assert.rejects(()=>handlers['accounts:save'](null,{type:'copilot',name:'New',values:{username:'u',token:'secret'}}), /系統加密不可用/);
  assert.equal(fixture.getAccounts().length,0);
  assert(!fs.existsSync(path.join(temp,'accounts.json')));
  console.log('✓ account save fails closed without encryption and does not create a ghost account');
  encryption=true;
  const a=await handlers['accounts:save'](null,{type:'copilot',name:'New',values:{username:'u',token:'secret'},monthlyCost:10,currency:'USD'});
  assert.equal(a.monthlyCost,10);assert(a.secretsSet.token);assert(!JSON.stringify(a).includes('secret"'));
  assert(!fs.readFileSync(path.join(temp,'accounts.json'),'utf8').includes('"token": "secret"'));
  console.log('✓ account credentials are encrypted while public data includes cost and currency');
  encryption=false;await assert.rejects(()=>handlers['accounts:save'](null,{id:a.id,type:'copilot',name:'Wrong',values:{username:'u',token:'replacement'}}));
  assert.equal(fixture.getAccounts()[0].name,'New');console.log('✓ failed edits preserve both live and saved account data');
  encryption=true;await assert.rejects(()=>handlers['accounts:save'](null,{id:a.id,type:'custom',values:{url:'https://example.test'}}));
  await assert.rejects(()=>handlers['accounts:save'](null,{type:'custom',values:{url:'file:///secret'}}));console.log('✓ account type changes and unsafe custom URL protocols rejected');
  await assert.rejects(()=>handlers['accounts:save'](null,{type:'copilot',values:{username:'u'}}));console.log('✓ required account fields validated in main process');
  const custom=await handlers['accounts:save'](null,{type:'custom',name:'Private page',values:{url:'https://example.test/usage?key=PRIVATE_QUERY'}});
  assert(!fs.readFileSync(path.join(temp,'accounts.json'),'utf8').includes('PRIVATE_QUERY'));console.log('✓ custom usage-page query credentials are encrypted on disk');
  encryption=false;const ephemeral=await handlers['accounts:save'](null,{type:'copilot',name:'Temporary',temporarySecrets:true,values:{username:'u',token:'TEMP_SECRET'}});
  assert(ephemeral.secretsSet.token);assert(!fs.readFileSync(path.join(temp,'accounts.json'),'utf8').includes('TEMP_SECRET'));console.log('✓ temporary credentials work without system encryption and never persist plaintext');
  encryption=true;
  const newUrl='https://example.test/updated?key=NEW_QUERY';
  const [,other]=await Promise.all([
    handlers['accounts:save'](null,{id:custom.id,type:'custom',values:{url:newUrl}}),
    handlers['accounts:save'](null,{type:'copilot',name:'Other',values:{username:'v',token:'SECOND_TOKEN'}})
  ]);
  await fixture.loadAccounts();
  const reloaded=fixture.getAccounts();
  assert.equal(reloaded.find(x=>x.id===custom.id).options.url,newUrl);
  assert.equal((await fixture.secretsOf(reloaded.find(x=>x.id===other.id))).token,'SECOND_TOKEN');
  assert.equal((await fixture.secretsOf(reloaded[0])).token,'secret');
  assert.equal((await handlers['accounts:get']()).accounts[0].secretsSet.token,true);
  const persisted=fs.readFileSync(path.join(temp,'accounts.json'),'utf8');
  assert(!persisted.includes('NEW_QUERY') && !persisted.includes('SECOND_TOKEN'));
  console.log('✓ overlapping account edits survive a reload with the new URL and encrypted tokens');
  let resolve,calls=0;fixture.setFetcher(()=>{calls++;return new Promise(r=>resolve=r);});
  const account=fixture.getAccounts()[0], first=fixture.refreshOne(account,true), second=fixture.refreshOne(account,true);
  assert.equal(first,second);assert.equal(calls,1);
  resolve({id:account.id,name:account.name,ok:true,lastSuccess:Date.now(),windows:[{label:'quota',used:25}]});await first;
  assert.equal(fixture.getResults()[0].windows[0].used,25);console.log('✓ account retries coalesce and publish results independently');
  fixture.setFetcher(async()=>{calls++;return {id:account.id,name:account.name,ok:false,code:'NETWORK',error:'offline'};});
  await fixture.refreshOne(account,true);assert(fixture.getResults()[0].lastSuccess);assert.equal(fixture.getResults()[0].lastKnownWindows[0].used,25);
  const before=calls;await fixture.refreshOne(account,false);assert.equal(calls,before);console.log('✓ failed accounts retain last success metadata and automatically back off');
  for (const entry of [...fixture.getAccounts()].reverse()) await handlers['accounts:remove'](null,entry.id);
  assert.equal(fixture.getResults().length,0);
  assert.equal((await handlers['accounts:get']()).accounts.length,0);
  console.log('✓ removing the final account clears all displayed results without another successful fetch');
  // 回歸測試：temporarySecrets 雙向切換與帳號登出競爭
  const toggleAcct=await handlers['accounts:save'](null,{type:'copilot',name:'ToggleSec',temporarySecrets:true,values:{username:'u',token:'TEMP_TO_PERM'}});
  assert(!fs.readFileSync(path.join(temp,'accounts.json'),'utf8').includes('temp:'));
  await handlers['accounts:save'](null,{id:toggleAcct.id,type:'copilot',name:'ToggleSec',temporarySecrets:false,values:{username:'u'}});
  await fixture.loadAccounts();
  assert.equal((await fixture.secretsOf(fixture.getAccounts().find(x=>x.id===toggleAcct.id))).token,'TEMP_TO_PERM');
  await handlers['accounts:save'](null,{id:toggleAcct.id,type:'copilot',name:'ToggleSec',temporarySecrets:true,values:{username:'u'}});
  assert(!fs.readFileSync(path.join(temp,'accounts.json'),'utf8').includes('enc:'));
  assert.equal((await fixture.secretsOf(fixture.getAccounts().find(x=>x.id===toggleAcct.id))).token,'TEMP_TO_PERM');
  console.log('✓ toggling temporarySecrets re-encrypts or scrubs disk secrets without losing active credentials');
  let resolveStale;
  fixture.setFetcher(()=>new Promise(r=>resolveStale=r));
  const liveAcct=fixture.getAccounts().find(x=>x.id===toggleAcct.id);
  const inFlightLogout=fixture.refreshOne(liveAcct,true);
  await handlers['accounts:logout'](null,liveAcct.id);
  resolveStale({id:liveAcct.id,name:liveAcct.name,ok:true,lastSuccess:Date.now(),windows:[{label:'5h',used:10}]});
  await inFlightLogout;
  assert.equal(fixture.getResults().length,0);
  console.log('✓ logging out invalidates in-flight stale fetches and clears cached quota immediately');
  // 回歸測試：refreshAll(false) 期間呼叫 refreshAll(true) 第二輪必須強制穿透退避
  const slowAcct=await handlers['accounts:save'](null,{type:'claude',name:'Slow',values:{}});
  fixture.setFetcher(async a=>({id:a.id,name:a.name,ok:false,code:'NETWORK',error:'err'}));
  await fixture.refreshOne(liveAcct,true); // 觸發退避
  fixture.setRefresh(realRefreshAll);
  let slowRelease, forcedHits=0;
  fixture.setFetcher(async a=>{
    if(a.id===slowAcct.id && !slowRelease) return new Promise(r=>slowRelease=()=>r({id:a.id,name:a.name,ok:true,lastSuccess:Date.now(),windows:[{label:'5h',used:1}]}));
    if(a.id===liveAcct.id) forcedHits++;
    return {id:a.id,name:a.name,ok:true,lastSuccess:Date.now(),windows:[{label:'5h',used:5}]};
  });
  const bg=realRefreshAll(false);
  await new Promise(r=>setTimeout(r,20));
  const fg=realRefreshAll(true);
  slowRelease();
  await Promise.all([bg,fg]);
  assert(forcedHits>=1);
  fixture.setRefresh(()=>{});
  for (const entry of [...fixture.getAccounts()].reverse()) await handlers['accounts:remove'](null,entry.id);
  console.log('✓ forced refresh queued during background refresh bypasses retry backoff on rerun');
  const sceneInsights=require('./insights')({dir:()=>temp,encrypt:fixture.encrypt,decrypt:fixture.decrypt,fetchImpl:async()=>({status:200})});await sceneInsights.load();fixture.setInsights(sceneInsights);
  let scene=await handlers['workspace:select'](null,'work');assert.equal(scene.workspaces.active,'work');assert.equal(scene.usageRefreshSec,60);
  scene=await handlers['workspace:save'](null,{name:'My duty',notifications:'critical',simple:true,widget:'edge',system:'OneCMS'});
  const customId=scene.workspaces.active;assert(customId.startsWith('custom-'));assert.equal(scene.workspaces.custom[0].system,'OneCMS');
  scene=await handlers['workspace:save'](null,{id:customId,name:'Updated',notifications:'none'});assert.equal(scene.workspaces.custom.length,1);assert.equal(scene.workspaces.custom[0].name,'Updated');
  await assert.rejects(()=>handlers['workspace:remove'](null,'work'));await assert.rejects(()=>handlers['workspace:select'](null,'missing'));
  scene=await handlers['workspace:remove'](null,customId);assert.equal(scene.workspaces.active,'manual');assert.equal(scene.workspaces.custom.length,0);
  console.log('✓ workspace IPC selects, saves, edits and deletes custom profiles without changing polling or presets');
  fixture.startServer();
  const request=(url,headers={host:'127.0.0.1:3939'},method='GET')=>new Promise(resolve=>{const response={status:200,writeHead(code){this.status=code;this.headersSent=true;},end(body){resolve({status:this.status,body});}};route({url,headers,method},response);});
  assert.equal((await request('/api/usage',{host:'foreign.example:3939'})).status,403);
  assert.equal((await request('/api/refresh',{host:'127.0.0.1:3939',origin:'https://foreign.example'},'POST')).status,403);
  assert.equal((await request('/api/open?target=settings',{host:'127.0.0.1:3939',origin:'https://foreign.example','x-widget-action':'open'},'POST')).status,403);
  assert.equal((await request('/%E0%A4%A')).status,400);
  assert.equal((await request('/..%5cmain.js')).status,403);
  const status=await request('/api/status');assert.equal(status.status,200);assert(JSON.parse(status.body).settings.thresholds);
  for (const available of [false,true]) {
    encryption=available;
    assert.equal((await handlers['settings:get']()).encryptionAvailable,available);
    assert.equal((await handlers['app:health']()).encryptionAvailable,available);
    assert.equal(JSON.parse((await request('/api/status')).body).encryptionAvailable,available);
  }
  const checkAvailable=electron.safeStorage.isAsyncEncryptionAvailable;
  electron.safeStorage.isAsyncEncryptionAvailable=async()=>{throw new Error('unavailable');};
  assert.equal((await handlers['app:health']()).encryptionAvailable,false);
  await assert.rejects(fixture.encrypt('probe'), /系統加密不可用/);
  electron.safeStorage.isAsyncEncryptionAvailable=checkAvailable;
  console.log('✓ async safeStorage status is boolean across IPC and HTTP and fails closed on error');
  assert.equal((await request('/api/workspace?id=work',{host:'127.0.0.1:3939',origin:'https://foreign.example','x-widget-action':'workspace'},'POST')).status,403);
  const selectedScene=await request('/api/workspace?id=work',{host:'127.0.0.1:3939',origin:'http://127.0.0.1:3939','x-widget-action':'workspace'},'POST');assert.equal(JSON.parse(selectedScene.body).workspaces.active,'work');
  assert.equal((await request('/api/workspace?id=invalid',{host:'127.0.0.1:3939',origin:'http://127.0.0.1:3939','x-widget-action':'workspace'},'POST')).status,400);
  const streamed=[], closeHandlers=[];
  route({url:'/api/config-events',method:'GET',headers:{host:'127.0.0.1:3939'},on:(name,fn)=>closeHandlers.push(fn)}, {writeHead:()=>{},write:data=>streamed.push(data),on:(name,fn)=>closeHandlers.push(fn)});
  await handlers['workspace:select'](null,'rest');assert(streamed.some(data=>data.includes('"active":"rest"')));closeHandlers.forEach(fn=>fn());
  console.log('✓ scene changes stream immediately to open dashboards and clean up when disconnected');
  console.log('✓ local HTTP routes reject foreign hosts, cross-origin mutations, malformed paths and traversal');
  console.log('Main IPC checks passed');
}finally{assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));fs.rmSync(temp,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
