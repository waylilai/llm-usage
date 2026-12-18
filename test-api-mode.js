// 驗證 api 模式與 page 模式對同一份資料給出相同結果（兩邊邏輯必須保持一致）
const fs=require('fs'), vm=require('vm');
const P=require('./providers.js'), T=P.TYPES;
const A=t=>({id:'x',name:'t',type:t,options:{}});
// 可選：傳入一份 diagnose JSON 當真實樣本；沒傳就用內建樣本
let real;
try {
  real = JSON.parse(fs.readFileSync(process.argv[2] || '', 'utf8'))
    .原始回應.filter(s => s.label === 'usage').map(s => s.body);
} catch {
  real = [
    JSON.stringify({ five_hour: null, seven_day: null, extra_usage: null, spend: null }),
    JSON.stringify({ five_hour: null, extra_usage: { is_enabled: true, monthly_limit: 30000,
      used_credits: 2143, utilization: 7.1433333333333335, currency: 'USD', decimal_places: 2 } })
  ];
}

 const grokRoute = {'/rest/rate-limits':[200,JSON.stringify({remainingQueries:17,totalQueries:20,windowSizeSeconds:7200})]};
 const geminiGql = JSON.stringify({
   data: { viewer: { rpcs: { getUsageInfo: { usagePools: [
     { poolType: 'GXU_FIVE_HOURLY', gxu: { percentageUsed: 0.35, windowRefreshesAt: '2026-12-20T12:00:00Z' } },
     { poolType: 'GXU_WEEKLY', gxu: { percentageUsed: 0.15, windowRefreshesAt: '2026-12-25T00:00:00Z' } }
   ] } } } }
 });
const ROUTES={
 claude:{'/api/organizations':[200,JSON.stringify([{uuid:'u1',name:'personal',capabilities:['chat']},{uuid:'u2',name:'ASUS',capabilities:['chat']}])],
         '/api/organizations/u1/usage':[200,real[0]],'/api/organizations/u2/usage':[200,real[1]]},
 codex:{'/api/auth/session':[200,JSON.stringify({accessToken:'tok',account:{id:'acc'}})],
        '/backend-api/wham/usage':[200,JSON.stringify({rate_limit:{primary_window:{used_percent:40,reset_after_seconds:3600},secondary_window:{used_percent:8,reset_after_seconds:86400}}})]},
 grok: grokRoute,
 gemini:{'/u/0/usage':[200,'<html><body></body></html>','text/html'],
         '/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery':[200,geminiGql]}
};
const resp=r=>({ok:r[0]>=200&&r[0]<300,status:r[0],
  headers:{get:k=>k.toLowerCase()==='content-type'?(r[2]||'application/json'):null},
  json:async()=>JSON.parse(r[1]),text:async()=>r[1]});

(async()=>{
for (const [type,routes] of Object.entries(ROUTES)) {
  const t=T[type];
  // api 路徑
  const ses={fetch:async u=>{const r=routes[new URL(u).pathname]; if(!r) throw new Error('x'); return resp(r);}};
  const viaApi=t.parse(await t.api(A(type),ses),A(type));
  // page 路徑：在沙箱裡跑注入碼，fetch 用相對路徑
  const sandbox={fetch:async(u,init)=>{const p=u.startsWith('http')?new URL(u).pathname:u.split('?')[0];
      const r=routes[p]; if(!r) throw new Error('no route '+p); return resp(r);},
    location:{href:'https://gemini.google.com/u/0/usage',pathname:'/u/0/usage'},
    document:{title:'',documentElement:{innerHTML:''},body:{innerText:'',childNodes:[],querySelectorAll:()=>[]},querySelectorAll:()=>[]},
    encodeURIComponent,setTimeout,clearTimeout,Date,JSON,Math,console,URL,Promise,Error,parseFloat,parseInt,Object,Array,String,Number,RegExp,Set,Map,isFinite,isNaN};
  const viaPage=t.parse(await vm.runInNewContext(t.page(A(type)),sandbox),A(type));
  // 有些重置時間是 Date.now() + 秒數 算出來的，兩次呼叫會差幾毫秒，比對時容許 2 秒誤差
  const norm = ws => ws.map(w => ({ ...w, resetAt: w.resetAt == null ? null : Math.round(w.resetAt / 2000) }));
  const same = JSON.stringify(norm(viaApi)) === JSON.stringify(norm(viaPage));
  console.log(same?'✓':'✗', type.padEnd(8), same?'兩條路徑結果一致':'★不一致');
  if(!same){ console.log('   api :',JSON.stringify(viaApi)); console.log('   page:',JSON.stringify(viaPage)); process.exitCode = 1; }
}
})();
