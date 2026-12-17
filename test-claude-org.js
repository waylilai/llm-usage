'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {TYPES}=require('./providers');
const provider=TYPES['claude-enterprise'];
async function check(org,expected,orgs,denied=false){
  const a={type:'claude-enterprise',options:{org}};
  const fetch=async url=>{
    if(url.endsWith('/organizations'))return Response.json(orgs);
    if(denied)return Response.json({},{status:403});
    return Response.json(url.includes('/bad/')?{extra_usage:{is_enabled:false}}:{five_hour:{utilization:0}});
  };
  const main=await provider.api(a,{fetch}).catch(e=>({__error:e.message}));
  const page=await vm.runInNewContext(provider.page(a),{fetch});
  for(const result of [main,page]){
    assert.equal(result.__error||result.org,expected);
    if(!result.__error)assert.equal(provider.parse(result)[0].used,0);
  }
}
(async()=>{
  const list=[{name:'Home',uuid:'home',capabilities:['chat']},{name:'Corp West',uuid:'bad',rate_limit_tier:'team'},{name:'Corp',uuid:'ok',rate_limit_tier:'enterprise'}];
  await check('Corp','Corp',list);
  await check('','Corp',list);
  await check('wrong','ORG_MISMATCH',list);
  await check('cor','ORG_AMBIGUOUS',list);
  await check('Corp','ORG_DENIED',list,true);
  await check('','ORG_AMBIGUOUS',list.map(({name,uuid})=>({name,uuid})));
  console.log('企業組織比對、空額度、零用量及拒絕存取測試通過');
})().catch(e=>{console.error(e);process.exitCode=1});
