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
      const r=await monitor.importPack([{...pack[0],id:'EVIL',name:'新電腦',intervalSec:45,yellowFrom:2,enabled:true,headersEnc:'SECRET_IN_FILE',urlEnc:'SECRET_IN_FILE',bodyEnc:'SECRET_IN_FILE'},{url:'file:///x'},null,{name:'a',url:{}}]);
      const m=monitor._list().at(-1);
      test('API 設定檔重複匯入會略過，匯入項目自動啟用且忽略密文欄位',()=>{
        assert.deepEqual([again.added,again.skipped],[0,n]);
        assert.deepEqual(r,{added:1,skipped:0,invalid:3,firstError:r.firstError});assert.match(r.firstError,/第 2 項/);
        assert.equal(m.enabled,true);assert.equal(m.intervalSec,45);assert.equal(m.yellowFrom,2);assert.notEqual(m.id,'EVIL');
        assert(!JSON.stringify(m).includes('SECRET_IN_FILE'));assert.equal(calls,callsBefore);
      });
      const both=await Promise.all([monitor.importPack([{...pack[0],name:'連按'}]),monitor.importPack([{...pack[0],name:'連按'}])]);
      test('連按兩次匯入只新增一份',()=>assert.equal(both[0].added+both[1].added,1));
      await assert.rejects(monitor.importPack([]));await assert.rejects(monitor.importPack(Array(501).fill({})),/第 1 項/);
      const parsed=createMonitors.parseMonitorImport(JSON.stringify({monitors:pack}))[0];
      test('桌面批次匯入保留檢查週期與門檻',()=>assert.deepEqual([parsed.intervalSec,parsed.redAbove],[pack[0].intervalSec,pack[0].redAbove]));
      for(const x of monitor._list().filter(x=>['新電腦','連按'].includes(x.name)))await handlers['monitors:remove'](null,x.id);
    }
    {
      const src=await handlers['monitors:save'](null,{name:'完整匯出',system:'Full',url:'https://full.test/v1?key=SECRET_QUERY',method:'POST',headers:'Authorization: Bearer SECRET_FULL\nX-Trace: 1\n',body:'{"a":"SECRET_BODY"}',expectText:'ok',intervalSec:30,enabled:false});
      const full=await monitor.exportFullPack('Full');
      test('完整匯出包含網址參數、方法、標頭與內容',()=>{
        assert.equal(full.monitors.length,1);const x=full.monitors[0];
        assert.deepEqual([x.url,x.method,x.headers,x.body,x.expectText,x.intervalSec,x.enabled],['https://full.test/v1?key=SECRET_QUERY','POST','Authorization: Bearer SECRET_FULL\nX-Trace: 1','{"a":"SECRET_BODY"}','ok',30,false]);
        assert.deepEqual(full.unreadable,[]);
      });
      const same=await monitor.importPack(full.monitors);
      await handlers['monitors:remove'](null,src.id);
      const back=await monitor.importPack(JSON.parse(JSON.stringify(full.monitors.map(x=>({...x,enabled:true})))));
      const again=await monitor.exportFullPack('Full');
      test('完整設定匯入後可還原、自動啟用、重複匯入會略過',()=>{
        assert.deepEqual([same.added,same.skipped,back.added],[0,1,1]);
        const {id,...a}=again.monitors[0],{id:old,...b}=full.monitors[0];assert.deepEqual(a,b);assert.equal(monitor._list().find(x=>x.id===id).enabled,true);assert(monitor.summaries().find(x=>x.id===id).nextCheckAt>0);
        assert(!monitor.exportConfig().some(m=>JSON.stringify(m).includes('SECRET')));
      });
      await handlers['monitors:remove'](null,again.monitors[0].id);
      // 換電腦後解不開的項目不放進檔案：缺網址匯不回去，缺標頭匯入後只會一直認證失敗
      const ok=await handlers['monitors:save'](null,{name:'讀得到',system:'Lost',url:'https://lost.test/a',headers:'X-Key: 1',enabled:false});
      const lost=await handlers['monitors:save'](null,{name:'標頭壞掉',system:'Lost',url:'https://lost.test/b',headers:'X-Key: 2',enabled:false});
      monitor._list().find(x=>x.id===lost.id).headersEnc='enc:';   // 真的解密失敗時回傳空字串
      const part=await monitor.exportFullPack('Lost');
      test('讀不出加密內容的 API 不放進完整匯出檔，並列出名稱',()=>{
        assert.deepEqual(part.monitors.map(x=>x.name),['讀得到']);assert.deepEqual(part.unreadable,['標頭壞掉']);
      });
      await handlers['monitors:remove'](null,ok.id);await handlers['monitors:remove'](null,lost.id);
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
    // Electron 的 net.fetch 呼叫 body.cancel() 每次會漏一塊共享記憶體，累積到系統記憶體用完就當掉：只能用 abort 放掉內容
    {
      const dir = path.join(temp, 'leak'); fs.mkdirSync(dir);
      let cancelled = 0, signal;
      const net = { fetch: async (_, o) => { signal = o.signal; return { status: 200, body: { cancel: async () => { cancelled++; } } }; } };
      const ipc = {}, mon = createMonitors({ app: { getPath: () => dir, on() {} }, encrypt: enc, decrypt: dec, notify() {}, onChange() {}, net });
      mon.registerIpc({ handle: (k, fn) => { ipc[k] = fn; } });
      const rec = await ipc['monitors:test'](null, { name: 'L', url: 'https://example.test/ok', headers: '' });
      test('不讀內容的檢查用 abort 釋放連線，不呼叫會外洩記憶體的 body.cancel()', () => { assert.equal(rec.ok, true); assert.equal(rec.err, ''); assert.equal(cancelled, 0); assert.equal(signal.aborted, true); });
    }
    // 監控可靠性回歸。使用獨立資料目錄、攔截的 HTTP 與不會實際觸發的排程。
    {
      const dir = path.join(temp, 'monitor-audit');
      const topFile = path.join(dir, 'topology.json');
      const top = require('./topology-store')({ file: topFile });
      const oldTimer = global.setTimeout;
      global.setTimeout = () => ({ unref() {} });
      try {
        const alerts = [], traffic = [], ipc = {};
        let fail = true, hold = null;
        const service = createMonitors({
          app: { getPath: () => dir, on() {} },
          encrypt: async value => { if (value === 'X: hold' && hold) await hold; return enc(value); },
          decrypt: dec, notify: title => alerts.push(title), onChange() {},
          net: { fetch: async (_, options) => { traffic.push(options.method); if (fail) throw Error('reset'); return { status: 200 }; } },
          directFetch: async () => { traffic.push('retry'); throw Error('unexpected retry'); }
        });
        service.registerIpc({ handle: (k, fn) => { ipc[k] = fn; } });
        const row = { name: 'ping', system: 'shop', url: 'http://example.invalid/ping', method: 'POST' };
        const saved = await ipc['monitors:save'](null, row);
        const due = service.summaries()[0].nextCheckAt;
        service.setMaintenance('shop', 15);
        const rec = await service.checkOne(saved.id);
        test('POST 斷線不走備援，立即重測不改倒數', () => {
          assert.deepEqual(traffic, ['POST']); assert.match(rec.err, /結果未知/);
          assert.equal(service.summaries()[0].nextCheckAt, due);
        });
        await service.checkOne(saved.id);
        assert.equal(alerts.length, 0);
        service.setMaintenance('shop', 0);
        await service.checkOne(saved.id); await service.checkOne(saved.id);
        fail = false;
        await service.checkOne(saved.id); await service.checkOne(saved.id);
        test('解除靜音後仍異常只補發一次，恢復也只通知一次', () => {
          assert.equal(alerts.length, 2); assert.match(alerts[0], /異常/); assert.match(alerts[1], /恢復/);
        });
        for (const patch of [{ method: 'PATCH' }, { expectStatus: '500-200' }, { expectStatus: '600' }]) {
          await assert.rejects(service.importPack([{ ...row, ...patch }]), /第 1 項/);
        }
        const variants = [{ ...row, name: 'B', url: row.url + '?id=1' }, { ...row, name: 'B' }, { ...row, name: 'B', expectStatus: '403' }];
        const imported = await service.importPack(variants);
        const repeated = await service.importPack(variants.reverse());
        test('不同查詢與規則皆保留，重送不新增', () => assert.deepEqual([imported.added, repeated.skipped], [3, 3]));
        let releaseHold;
        hold = new Promise(resolve => { releaseHold = resolve; });
        const adding = service.importPack([{ ...row, name: 'C', headers: 'X: hold' }]);
        await new Promise(resolve => setImmediate(resolve));
        const adjusting = service.setSystemInterval('shop', 120);
        releaseHold();
        await Promise.all([adding, adjusting]);
        test('並行匯入與調速保留兩次異動', () => assert(service._list().length === 5 && service._list().every(x => x.intervalSec === 120)));

        const combo = { store: top, input: { rev: 0, links: [{ from: 'A', to: 'B', kind: 'strong' }], hostLinks: [] } };
        const addition = { ...row, name: 'combo' };
        const disk = () => fs.readFileSync(path.join(dir, 'monitors.json'), 'utf8');
        const previous = disk();
        await assert.rejects(service.importPack([addition, { url: 'file:///bad' }], combo), /第 2 項/);
        const rename = fs.renameSync;
        try {
          fs.renameSync = (a, b) => { if (b === topFile) throw Error('simulated disk failure'); return rename(a, b); };
          await assert.rejects(service.importPack([addition], combo), /simulated disk failure/);
        } finally { fs.renameSync = rename; }
        test('合併匯入寫第二檔失敗時回復第一檔與記憶體', () => {
          assert.equal(disk(), previous); assert.equal(service._list().length, 5);
          assert.equal(top.get().rev, 0); assert(!fs.existsSync(topFile));
        });
        const success = await service.importPack([addition], combo);
        await assert.rejects(service.importPack([{ ...row, name: 'stale' }], { store: top, input: { rev: 0, links: [], hostLinks: [] } }), /其他畫面/);
        test('合併匯入一起生效，過期版本無法新增 API', () => {
          assert.equal(success.topology.rev, 1); assert.equal(JSON.parse(disk()).length, 6);
          assert.deepEqual(JSON.parse(fs.readFileSync(topFile, 'utf8')), top.get());
        });
        const pack = Array.from({ length: 501 }, (_, i) => ({ ...row, name: 'API' + i }));
        const urls = pack.slice(0, 110).map(x => x.url + x.name).join('\n');
        assert.equal(createMonitors.parseMonitorImport(urls).length, 110);
        const batch = () => ipc['monitors:importBatch'](null, { text: JSON.stringify(pack), enabled: true });
        const [a, b] = await Promise.all([batch(), batch()]);
        test('桌面匯入 501 筆不截斷，連按只排程一份', () => assert.deepEqual([a.added, b.added, b.skipped], [501, 0, 501]));
        const full = await service.exportFullPack();
        assert.equal((await service.importPack(full.monitors)).skipped, 507);
        const now = Date.now();
        const samples = Array.from({ length: 120 }, (_, i) => ({ t: now - (120 - i) * 1000, ok: false, status: 503 }));
        const bucket = { t: now - 40 * 3600e3, agg: 1, n: 60, g: 59, lat: [22] };
        storage.write(path.join(dir, 'monitor-history.json'), { [saved.id]: [bucket], [service._list()[1].id]: samples });
        await service.start();
        const weekly = service.historyOf(saved.id, '7d');
        const hourly = service.historyOf(service._list()[1].id, '1h');
        test('七天彙總正確計權、不捏造錯因，失敗數獨立於圖點數', () => {
          const s = weekly.stats;
          assert.deepEqual([s.total, s.fails, s.uptime, s.p95, s.breakdown[0].code], [60, 1, 98.3, 22, 'UNKNOWN']);
          assert.deepEqual([hourly.points.length, hourly.stats.fails], [60, 120]);
        });
      } finally { global.setTimeout = oldTimer; }
    }
    console.log(`Reliability: ${checks} checks passed`);
  } finally { for(const timer of timers)clearTimeout(timer);global.setTimeout=originalTimeout;global.setInterval=originalInterval;assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));fs.rmSync(temp,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1;});
