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
  console.log('Connection checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
