const vm=require('vm'),fs=require('fs'),assert=require('assert/strict');
const code=fs.readFileSync(require.resolve('./web/common.js'),'utf8');
async function scenario({fail=false,search='',protocol='http:',usage=[]}={}){
  const callbacks=[],events=[],data=[],monitorData=[];
  const context={console,setTimeout,clearTimeout,setInterval:fn=>callbacks.push(fn),URLSearchParams,Date,AbortController,
    location:{protocol,search},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},
    fetch:async url=>{if(fail)throw new Error('offline');return {ok:true,json:async()=>url==='/api/status'?{settings:{thresholds:[30,10],usageRefreshSec:120}}:usage};},
    window:{WIDGET_CONFIG:{warnAt:20,dangerAt:5,demoData:()=>[{demo:true}],demoMonitors:()=>[{demo:true}]},dispatchEvent:e=>events.push(e)}};
  vm.createContext(context);vm.runInContext(code,context);const C=context.window.UsageCommon;
  await C.connect(d=>data.push(d));await C.connectMonitors(d=>monitorData.push(d));
  return {C,context,events,data,monitorData,callbacks,setFail:value=>{fail=value;}};
}
(async()=>{
  let s=await scenario({fail:true});assert.equal(s.C.getMode(),'server');assert.equal(s.data.length,0);assert.equal(s.monitorData.length,0);assert(!s.C.connections.usage.online);console.log('✓ initial server failure never substitutes demo usage or monitors');
  s.setFail(false);for(const poll of s.callbacks)await poll();assert(s.C.connections.usage.online);assert.equal(s.data.length,1);assert.equal(s.C.cfg.warnAt,30);assert.equal(s.C.cfg.dangerAt,10);console.log('✓ reconnect recovers automatically and synchronizes display thresholds');
  s.setFail(true);for(const poll of s.callbacks)await poll();assert.equal(s.data.length,1);assert(!s.C.connections.usage.online);console.log('✓ later failures retain cached data and explicitly mark source offline');
  s=await scenario({search:'?demo=1'});assert.equal(s.C.getMode(),'demo');assert(s.data[0][0].demo);assert(s.monitorData[0][0].demo);console.log('✓ explicit demo mode uses demo data for both sources');
  s=await scenario({protocol:'file:'});assert.equal(s.C.getMode(),'demo');console.log('✓ standalone HTML remains an explicit demonstration');
  {
    const live=await scenario();
    live.context.window.__sseLive=true;
    for(const poll of live.callbacks)await poll();
    assert.equal(live.data.length,1);assert.equal(live.monitorData.length,1);
    for(const src of Object.values(live.C.connections))src.checkedAt-=61000;
    for(const poll of live.callbacks)await poll();
    assert.equal(live.data.length,2);assert.equal(live.monitorData.length,2);
    live.C.setConnection('monitors',false);
    for(const poll of live.callbacks)await poll();
    assert.equal(live.monitorData.length,3);assert.equal(live.data.length,2);
    console.log('✓ silent push streams get a fallback snapshot and disconnected sources retry independently');
  }
  {  // API 恢復後的燈號：連續成功 2 次就回綠燈；其他情況維持原本的 level，也不改動傳進來的資料
    const {C}=await scenario();
    const mk=o=>({id:'x',level:'red',current:'green',streak:2,fails:3,...o});
    const input=[mk(),mk({streak:1}),mk({current:'yellow',streak:1}),mk({level:'yellow'}),mk({level:'green'}),mk({current:undefined,streak:undefined}),mk({level:'paused',current:'paused'}),mk({current:'unknown'})];
    const out=C.settleLevels(input);
    assert.equal(C.settleLevels([mk({recoverStreak:3})])[0].level,'red');
    assert.equal(C.settleLevels([mk({recoverStreak:1,streak:1})])[0].level,'green');
    console.log('✓ per-monitor recovery settings override the two-success default');
    assert.equal(out[0].level,'green');assert.equal(out[0].hourLevel,'red');assert.equal(out[0].fails,3);
    assert.equal(out[1].level,'red');assert.equal(out[1].hourLevel,undefined);                       // 只成功 1 次：還不算恢復
    assert.equal(out[2].level,'red');                                                                // 最新一次失敗：不算恢復
    assert.equal(out[3].level,'green');assert.equal(out[3].hourLevel,'yellow');                      // 黃燈也一樣
    assert.equal(out[4].level,'green');assert.equal('hourLevel' in out[4],false);                    // 本來就是綠燈：原樣
    assert.equal(out[5].level,'red');                                                                // 示範資料沒有 current／streak：原樣
    assert.equal(out[6].level,'paused');assert.equal(out[7].level,'red');                            // 暫停、資料過期（unknown）：原樣
    assert.equal(input[0].level,'red');assert.equal(C.settleLevels(null).length,0);                  // 不改動原始資料；壞資料不丟錯
    console.log('✓ settleLevels: an API that succeeded twice in a row returns to green; everything else keeps its hourly level');
    // 每個顯示「1 小時燈號」的地方都要走同一個判斷；dashboard 要看原始的 1 小時燈號，不能用
    const read=f=>fs.readFileSync(require.resolve('./'+f),'utf8');
    for(const f of ['web/api-side.js','web/island/island.js','widget/monitors.js','widget/widget.js'])assert(read(f).includes('settleLevels'),f+' 要用 settleLevels');
    assert(!read('web/dashboard.js').includes('settleLevels'),'dashboard 要看原始的 1 小時燈號');
    const html=read('widget/monitors.html');assert(html.indexOf('../web/common.js')>0&&html.indexOf('../web/config.js')<html.indexOf('../web/common.js')&&html.indexOf('../web/common.js')<html.indexOf('monitors.js"'),'監控視窗要先載入 config.js、common.js');
    console.log('✓ every hourly-level light (web cards, 3D island, desktop monitor window, widget filter) uses settleLevels; the dashboard keeps raw levels');
  }
  {
    // 大量匯入時主程式要加密每一筆，10 秒等不完；呼叫端可以延長，預設仍是 10 秒
    const delays=[],inits=[];
    const ctx={console,setTimeout:(fn,ms)=>{delays.push(ms);return 0;},clearTimeout(){},setInterval(){},URLSearchParams,Date,AbortController,location:{protocol:'file:',search:''},CustomEvent:class{},
      fetch:async(url,init)=>{inits.push(init);return {ok:true,json:async()=>({ok:true})};},window:{WIDGET_CONFIG:{},dispatchEvent(){}}};
    vm.createContext(ctx);vm.runInContext(code,ctx);const F=ctx.window.UsageCommon.fetchJSON;
    await F('/a');await F('/b',{method:'POST',timeoutMs:120000});
    assert.deepEqual(delays,[10000,120000]);assert.equal('timeoutMs' in inits[1],false);assert.equal(inits[1].method,'POST');
    const view=fs.readFileSync(require.resolve('./web/topology-view.js'),'utf8');
    assert(/fetchJSON\('\/api\/monitor-import', \{[^}]*timeoutMs: \d{5,}/.test(view),'匯入 API 要延長等待時間');
    console.log('✓ fetchJSON 可延長等待時間，匯入 API 不會在主程式寫完前就判定失敗');
  }
  console.log('Connection checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
