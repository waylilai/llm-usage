// Behavioral regressions: storage recovery, encrypted monitor files, incident recovery,
// paused edits, in-flight deduplication, and stale prediction rejection. No real API calls.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const storage = require('./storage'), createMonitors = require('./monitors'), createInsights = require('./insights');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-reliability-'));
const timers = new Set(), originalTimeout = global.setTimeout, originalInterval = global.setInterval;
let checks = 0;
const test = (name, fn) => { fn(); checks++; console.log('✓', name); };
const enc = async v => 'enc:' + Buffer.from(v).toString('base64'), dec = async v => v ? Buffer.from(v.slice(4), 'base64').toString() : '';
(async () => {
  try {
    const file = path.join(temp, 'atomic.json');
    storage.write(file, { value: 1 }); storage.write(file, { value: 2 });
    fs.writeFileSync(file, '{damaged');
    test('damaged primary recovers last valid backup', () => assert.deepEqual(storage.read(file, {}), { value: 1 }));
    storage.write(file, { value: 3 });
    test('writing after damage preserves valid backup', () => assert.deepEqual(JSON.parse(fs.readFileSync(file + '.bak')), { value: 1 }));
    fs.writeFileSync(file, '[]');
    test('schema validation recovers backup', () => assert.deepEqual(storage.read(file, {}, x => !Array.isArray(x)), { value: 1 }));
    const transactionDir=path.join(temp,'transaction');fs.mkdirSync(transactionDir);
    const entries=[{name:'accounts.json',value:[{id:'a'}]},{name:'monitors.json',value:[]},{name:'settings.json',value:{thresholds:[20,5]}}];
    storage.transaction(transactionDir,entries);
    test('configuration transaction commits all three files',()=>{assert.equal(JSON.parse(fs.readFileSync(path.join(transactionDir,'accounts.json')))[0].id,'a');assert(!fs.existsSync(path.join(transactionDir,'config-import.pending.json')));});
    storage.write(path.join(transactionDir,'config-import.pending.json'),entries);fs.writeFileSync(path.join(transactionDir,'settings.json'),'{}');storage.recover(transactionDir);
    test('interrupted configuration imports replay safely on restart',()=>assert.deepEqual(JSON.parse(fs.readFileSync(path.join(transactionDir,'settings.json'))).thresholds,[20,5]));
    test('transaction refuses filenames outside the configuration allowlist',()=>assert.throws(()=>storage.transaction(transactionDir,[{name:'../outside',value:{}},...entries.slice(1)])));
    test('diagnostics redact nested credentials and URL query parameters',()=>{const redact=require('./privacy');const text=JSON.stringify(redact({body:JSON.stringify({token:'short-secret',nested:{apiKey:'another-secret'}}),href:'https://example.test/path?key=query-secret',email:'person@example.test'}));for(const secret of ['short-secret','another-secret','query-secret','person@example.test'])assert(!text.includes(secret));});
    // Prevent background schedulers from firing while exercising all IPC commands directly.
    global.setTimeout = (fn, ms) => { const timer = originalTimeout(fn, ms); timers.add(timer); timer.unref(); return timer; };
    global.setInterval = () => ({ unref() {} });
    let response = 500, release, calls = 0, lastRequest;
    const handlers = {}, notices = [];
    const appEvents = {}, volatile = new Map();
    const app = { getPath: () => temp, on(name,fn) { appEvents[name]=fn; } };
    const encrypt = async (value,sessionOnly) => {
      if(!sessionOnly) return enc(value);
      const key = 'temp:'+volatile.size;volatile.set(key,value);return key;
    };
    const decrypt = async value => value?.startsWith('temp:') ? volatile.get(value) : dec(value);
    const monitor = createMonitors({ app, encrypt, decrypt, notify: (...a) => notices.push(a), onChange() {}, net: { fetch: async (url, init) => { lastRequest={url,...init}; calls++; if(release) await new Promise(resolve=>{release=resolve;}); return { status: response, arrayBuffer: async () => new ArrayBuffer(0), text: async () => 'healthy' }; } } });
    await monitor.start(); monitor.registerIpc({ handle: (name, fn) => { handlers[name] = fn; } });
    const input = { name: 'Health', url: 'https://example.test/health?token=SECRET_QUERY', body: 'SECRET_BODY', headers: 'Authorization: Bearer SECRET_HEADER', method: 'POST', enabled: false, intervalSec: 3600, failStreak: 2, recoverStreak: 2 };
    const created = await handlers['monitors:save'](null, {...input,redAbove:'',yellowFrom:''});
    test('blank monitoring thresholds use defaults',()=>{assert.equal(created.yellowFrom,1);assert.equal(created.redAbove,5);});
    await assert.rejects(handlers['monitors:save'](null,{...input,redAbove:'',yellowFrom:6}),/黃燈門檻/);
    const raw = fs.readFileSync(path.join(temp, 'monitors.json'), 'utf8');
    test('URL, body and headers are encrypted on disk', () => { for(const secret of ['SECRET_QUERY','SECRET_BODY','SECRET_HEADER'])assert(!raw.includes(secret)); });
    test('public monitor hides credentials', () => assert(!JSON.stringify(handlers['monitors:get']()).includes('SECRET_HEADER')));
    await monitor.reload();
    let edited = await handlers['monitors:save'](null, { ...created, headers: null, name: 'Edited' });
    test('editing a paused monitor preserves paused state', () => assert.equal(edited.enabled, false));
    edited = await handlers['monitors:save'](null, { ...edited, enabled: true, headers: null });
    await monitor.reload();
    // Long scheduled delay; manual checks below are the only requests.
    for(const timer of timers) clearTimeout(timer); timers.clear();
    await handlers['monitors:checkNow'](null, edited.id);
    test('saved monitor decrypts URL, body and headers before fetch', () => {
      assert.equal(lastRequest.url, input.url);
      assert.equal(lastRequest.body, input.body);
      assert.equal(lastRequest.headers.Authorization, 'Bearer SECRET_HEADER');
    });
    test('one failed check does not prematurely open incident', () => { assert.equal(notices.length,0);assert.equal(monitor.summaries()[0].current,'yellow'); });
    await handlers['monitors:checkNow'](null, edited.id);
    test('consecutive failures open exactly one incident', () => { assert.equal(notices.length,1);assert.equal(monitor.summaries()[0].current,'red'); });
    await handlers['monitors:checkNow'](null, edited.id);
    test('ongoing failure does not repeat alert', () => assert.equal(notices.length,1));
    response=200;
    await handlers['monitors:checkNow'](null, edited.id);
    test('first success changes current state, not recovery confirmation', () => { assert.equal(monitor.summaries()[0].current,'green');assert.equal(notices.length,1); });
    await handlers['monitors:checkNow'](null, edited.id);
    test('confirmed recovery is independent of historical failures', () => { const s=monitor.summaries()[0];assert.equal(notices.length,2);assert.equal(s.level,'yellow');assert.equal(s.current,'green');assert.equal(s.periods.length,3);assert.equal(s.periods[0].samples,5); });
    const exported=monitor.exportConfig()[0];
    test('portable monitor exports omit secrets and stay paused', () => { assert(!JSON.stringify(exported).includes('SECRET'));assert.equal(exported.enabled,false);assert.equal(exported.body,''); });
    await assert.rejects(handlers['monitors:save'](null,{url:'file:///secret'}), /HTTP/);
    await assert.rejects(handlers['monitors:save'](null,{url:'https://example.test',expectStatus:'bad'}), /狀態碼/);
    release=true; const before=calls;
    const first=handlers['monitors:checkNow'](null, edited.id), second=handlers['monitors:checkNow'](null, edited.id);
    await new Promise(resolve => setImmediate(resolve));
    test('simultaneous manual checks share one network request', () => assert.equal(calls,before+1));
    release();release=null;await Promise.all([first,second]);
    test('concurrent checks record a single sample', () => assert.equal(monitor.summaries()[0].checks,6));
    {
      const n=monitor._list().length, callsBefore=calls, pack=JSON.parse(JSON.stringify(monitor.exportConfig()));
      const again=await monitor.importPack(pack);
      const r=await monitor.importPack([{...pack[0],id:'EVIL',name:'新電腦',intervalSec:45,yellowFrom:2,enabled:true,headers:'X: SECRET_IN_FILE',headersEnc:'SECRET_IN_FILE',body:'SECRET_IN_FILE'},{url:'file:///x'},null,{name:'a',url:{}}]);
      const m=monitor._list().at(-1);
      test('API 設定檔重複匯入會略過，匯入項目一律暫停且不帶憑證',()=>{
        assert.deepEqual([again.added,again.skipped],[0,n]);
        assert.deepEqual(r,{added:1,skipped:0,invalid:3});
        assert.equal(m.enabled,false);assert.equal(m.intervalSec,45);assert.equal(m.yellowFrom,2);assert.notEqual(m.id,'EVIL');
        assert(!JSON.stringify(m).includes('SECRET_IN_FILE'));assert.equal(calls,callsBefore);
      });
      const both=await Promise.all([monitor.importPack([{...pack[0],name:'連按'}]),monitor.importPack([{...pack[0],name:'連按'}])]);
      test('連按兩次匯入只新增一份',()=>assert.equal(both[0].added+both[1].added,1));
      await assert.rejects(monitor.importPack([]));await assert.rejects(monitor.importPack(Array(501).fill({})),/500/);
      const parsed=createMonitors.parseMonitorImport(JSON.stringify({monitors:pack}))[0];
      test('桌面批次匯入保留檢查週期與門檻',()=>assert.deepEqual([parsed.intervalSec,parsed.redAbove],[pack[0].intervalSec,pack[0].redAbove]));
      for(const x of monitor._list().filter(x=>['新電腦','連按'].includes(x.name)))await handlers['monitors:remove'](null,x.id);
    }
    const temporary=await handlers['monitors:save'](null,{...input,name:'Session Monitor',sessionOnly:true});
    test('session-only monitors are usable but omitted from persistent configuration',()=>{assert(monitor._list().some(m=>m.id===temporary.id));assert(!fs.readFileSync(path.join(temp,'monitors.json'),'utf8').includes(temporary.id));});
    await monitor.reload();
    test('import reload retains session monitors and recent samples',()=>{
      assert.equal(monitor.summaries()[0].checks,6);
      assert(monitor._list().some(m=>m.id===temporary.id));
    });
    await handlers['monitors:checkNow'](null,temporary.id);
    appEvents['before-quit']();
    test('session monitors stay out of exports and history files',()=>{
      assert(!monitor.exportConfig().some(m=>m.id===temporary.id));
      assert(!fs.readFileSync(path.join(temp,'monitor-history.json'),'utf8').includes(temporary.id));
    });
    await handlers['monitors:save'](null,{...temporary,sessionOnly:false,headers:null});
    volatile.clear();
    await monitor.reload();
    await handlers['monitors:checkNow'](null,temporary.id);
    test('converting a temporary monitor keeps its headers after restart',()=>{
      assert.equal(lastRequest.headers.Authorization,'Bearer SECRET_HEADER');
      assert(!/temp:|SECRET_HEADER/.test(fs.readFileSync(path.join(temp,'monitors.json'),'utf8')));
    });
    const replacement = {...edited,url:'https://example.test/next?key=NEW_URL',body:'NEW_BODY',headers:'',enabled:false,recoverStreak:3};
    await handlers['monitors:save'](null,replacement);
    await monitor.reload();
    test('changing the target resets old samples and persists the new encrypted request',()=>{
      const next=handlers['monitors:get']().monitors[0];
      assert.equal(next.url,replacement.url);assert.equal(next.body,replacement.body);
      assert.equal(next.headersSet,false);assert.equal(monitor.summaries()[0].checks,0);
      assert.equal(monitor.summaries()[0].recoverStreak,3);
      assert(!/NEW_URL|NEW_BODY/.test(fs.readFileSync(path.join(temp,'monitors.json'),'utf8')));
    });
    release=true;
    const oldCheck=handlers['monitors:checkNow'](null,edited.id);
    await new Promise(resolve=>setImmediate(resolve));
    const finishOld=release;release=null;
    const nextUrl='https://example.test/changed-during-check';
    await handlers['monitors:save'](null,{...replacement,url:nextUrl});
    const newCheck=handlers['monitors:checkNow'](null,edited.id);
    await new Promise(resolve=>setImmediate(resolve));
    finishOld();await Promise.all([oldCheck,newCheck]);
    test('changing URL during a pending check only records the new target',()=>{
      assert.equal(lastRequest.url,nextUrl);
      assert.equal(monitor.summaries()[0].checks,1);
    });
    let now=Date.now();const desk=[];
    const ins=createInsights({dir:()=>temp,encrypt:enc,decrypt:dec,fetchImpl:async()=>({status:200}),desktopNotify:(...a)=>desk.push(a),now:()=>now});await ins.load();
    await ins.saveSettings({snoozeUntil:now+60000});ins.onApiNotify('API 異常','test');
    test('snoozed notifications remain recorded but are not sent',()=>{assert.equal(desk.length,0);assert.equal(ins.listEvents()[0].muted,true);});
    const event=ins.listEvents()[0];ins.acknowledge(event.id);
    test('event acknowledgement persists',()=>{const saved=JSON.parse(fs.readFileSync(path.join(temp,'events.json')));assert(saved.some(e=>e.id===event.id&&e.acknowledged));});
    await ins.saveSettings({snoozeUntil:0,maintenanceUntil:now+60000});
    assert(ins.inQuiet());await ins.saveSettings({maintenanceUntil:0});
    test('maintenance mode can be resumed',()=>assert(!ins.inQuiet()));
    const result=(used)=>[{id:'a',name:'A',ok:true,lastSuccess:now,windows:[{label:'quota',used,resetAt:now+86400000}]}];
    ins.onUsage(result(10));now+=10*60000;ins.onUsage(result(20));now+=10*60000;ins.onUsage(result(30));
    await ins.load({settingsOnly:true});
    test('importing settings preserves unsaved usage history',()=>assert.equal(ins.historyFor()[0].points.length,3));
    test('prediction includes sample range and confidence',()=>{const pred=ins.predictions()[0];assert.equal(pred.samples,3);assert(pred.sampleFrom);assert.equal(pred.confidence,'low');});
    now+=40*60000;ins.onUsage(result(35));
    test('large sampling gaps invalidate depletion estimates',()=>assert.equal(ins.predictions()[0].state,'unknown'));
    ins.flush();
    const count=ins.historyFor()[0].points.length;now+=600000;const same=result(35);same[0].lastSuccess-=600000;ins.onUsage(same);
    test('cached samples are not recorded as new measurements',()=>assert.equal(ins.historyFor()[0].points.length,count));
    // Chromium net.fetch 卡在錯誤狀態時（直接呼叫同網址卻可以），改用直接連線重試，並保留真實錯誤碼
    {
      const fbDir = path.join(temp, 'fallback'); fs.mkdirSync(fbDir);
      let directOk = true, directCalls = 0;
      const brokenNet = { fetch: async () => { throw new TypeError('net::ERR_PROXY_CONNECTION_FAILED'); } };
      const directFetch = async () => { directCalls++; if (directOk) return { status: 200, body: { cancel: async () => {} } }; const e = new TypeError('fetch failed'); e.cause = { code: 'ENOTFOUND' }; throw e; };
      const fb = createMonitors({ app: { getPath: () => fbDir, on() {} }, encrypt: enc, decrypt: dec, notify() {}, onChange() {}, net: brokenNet, directFetch });
      const fbHandlers = {}; fb.registerIpc({ handle: (k, fn) => { fbHandlers[k] = fn; } });
      const saved = await fbHandlers['monitors:save'](null, { name: 'FB', url: 'https://example.test/ok', enabled: false, intervalSec: 3600 });
      const okRec = await fb.checkOne(saved.id);
      test('broken Chromium network falls back to a direct request', () => { assert.equal(okRec.ok, true); assert.equal(okRec.status, 200); assert.equal(directCalls, 1); });
      directOk = false;
      const badRec = await fb.checkOne(saved.id);
      test('connection failures keep the real error codes', () => { assert.equal(badRec.ok, false); assert.match(badRec.err, /ERR_PROXY_CONNECTION_FAILED/); assert.match(badRec.err, /ENOTFOUND/); });
    }
    console.log(`Reliability: ${checks} checks passed`);
  } finally { for(const timer of timers)clearTimeout(timer);global.setTimeout=originalTimeout;global.setInterval=originalInterval;assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));fs.rmSync(temp,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1;});
