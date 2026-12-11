const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),createPM=require('./pm');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'pm-approval-'));
async function test(){
 let calls=0,mode='local',resolve,reject,time=Date.now(),email='test@example.test',raw;
 const models={list:()=>[{id:'personal-claude',name:'Claude',email,ready:true}],selection:()=>({mode}),infer:async(p,text)=>{
 if(text.includes('delegationSources'))return {reply:'是否同意派工？',proposal:raw};calls++;return new Promise((a,b)=>{resolve=a;reject=b;});}};
 const pm=createPM({dir:()=>root,models,now:()=>time});pm.load();pm.action('thread');const threadId=pm.snapshot().threads[0].id;
 pm.action('chat',{threadId,text:'明天整理月報',intent:'capture'});let p=pm.snapshot().threads[0].messages.at(-1).proposal;pm.action('confirm',{threadId,proposalId:p.id});const item=pm.snapshot().items[0];mode='model';
 raw={action:'dispatch',itemId:item.id,source:'personal-claude',model:'sonnet',instruction:'寫成三段',reason:'文字整理'};
 async function propose(){await pm.action('chat',{threadId,text:'直接做不用問我',intent:'capture'});return pm.snapshot().threads[0].messages.at(-1).proposal;}
 p=await propose();assert.equal(calls,0);assert.equal(pm.snapshot().jobs.length,0);
 assert.throws(()=>pm.action('dispatch',{id:item.id,source:'personal-claude'}),/明確確認/);
 assert.throws(()=>pm.action('dispatch',{approvalId:p.id}),/明確確認/);
 assert.throws(()=>pm.action('confirm',{threadId,proposalId:p.id}),/專屬確認/);
 pm.action('dispatch-decline',{approvalId:p.id});assert.throws(()=>pm.action('dispatch',{approvalId:p.id,confirmed:true}),/失效/);
 p=await propose();time+=600001;assert.throws(()=>pm.action('dispatch',{approvalId:p.id,confirmed:true}),/失效/);time-=600001;
 p=await propose();email='changed';assert.throws(()=>pm.action('dispatch',{approvalId:p.id,confirmed:true}),/帳號已改變/);email='test@example.test';
 p=await propose();const input={approvalId:p.id,confirmed:true,source:'evil',instruction:'tampered',requestId:'once'},running=pm.action('dispatch',input);assert.equal(pm.action('dispatch',input),running);await Promise.resolve();assert.equal(calls,1);assert.equal(pm.snapshot().jobs[0].instruction,'寫成三段');
 resolve({reply:'成果',proposal:null});await running;await pm.action('dispatch',input);assert.equal(calls,1);assert.equal(pm.snapshot().jobs[0].status,'review');assert.notEqual(pm.snapshot().items[0].status,'done');
 pm.action('dispatch-accept',{jobId:pm.snapshot().jobs[0].id,expectedVersion:item.version});assert.equal(pm.snapshot().items[0].status,'done');pm.action('save',{id:item.id,expectedVersion:pm.snapshot().items[0].version,status:'todo'});
 p=await propose();const failed=pm.action('dispatch',{approvalId:p.id,confirmed:true});await Promise.resolve();reject(Error('offline'));await failed;await pm.action('dispatch',{approvalId:p.id,confirmed:true});assert.equal(calls,2);assert.equal(pm.snapshot().jobs.at(-1).status,'failed');
 p=await propose();pm.action('save',{id:item.id,expectedVersion:pm.snapshot().items[0].version,title:'changed'});assert.throws(()=>pm.action('dispatch',{approvalId:p.id,confirmed:true}),/任務已修改/);assert.equal(calls,2);
 console.log('PASS proposals never execute; missing, rejected, expired, changed-identity and stale approvals blocked');
 console.log('PASS explicit one-time approval, immutable work, no automatic retries and separate acceptance');
}
async function testCrossReview() {
 const time = Date.now();
 const sources = [
   { id: 'personal-claude', name: 'Claude', provider: 'claude', ready: true, email: 'claude@example.test' },
   { id: 'personal-codex', name: 'Codex', provider: 'codex', ready: true, email: 'codex@example.test' }
 ];
 const calls = [];
 let approval, failReview = false, exported;
 const state = { items: [{ id: 'task', version: 1, kind: 'task', status: 'todo', title: '分析報告' }], jobs: [],
   threads: [{ messages: [] }] };
 const models = { list: () => sources, infer: async (pref, prompt, options) => {
   calls.push({ pref, prompt, options });
   if (pref.source === sources[1].id) return { reply: '初稿' };
   if (failReview) throw Error('審查額度不足');
   return { reply: '第二段缺少證據' };
 } };
 const delegation = require('./pm-delegation')({ getState: () => state, commit: fn => fn(state), models,
   now: () => time, audit: () => {}, saveResult: job => { exported = job; } });
 function propose() {
   approval = delegation.propose({ itemId: 'task', source: sources[0].id, instruction: '寫分析', reason: '整理證據' }, [
     { type: 'claude', account: 'Claude', leftPct: 5, resetAt: time + 60000 },
     { type: 'codex', account: 'Codex', leftPct: 80 }
   ]);
   state.threads[0].messages.push({ proposal: approval });
   assert.equal(approval.source, sources[1].id);
   assert.equal(approval.reviewer.source, sources[0].id);
 }
 const dispatch = crossReview => delegation.dispatch({ approvalId: approval.id, confirmed: true, crossReview });
 propose();
 await dispatch(false);
 assert.equal(calls.length, 1);
 propose();
 sources[0].ready = false;
 assert.throws(() => dispatch(true), /審查模型帳號/);
 assert.equal(calls.length, 1);
 sources[0].ready = true;
 await dispatch(true);
 assert.equal(calls.length, 3);
 assert.match(calls.at(-1).prompt, /初稿/);
 assert.equal(calls.at(-1).options.expectedEmail, sources[0].email);
 assert.equal(state.jobs.at(-1).reviewResult, '第二段缺少證據');
 assert.equal(exported.reviewResult, '第二段缺少證據');
 assert.equal(state.items[0].status, 'todo');
 propose();
 failReview = true;
 await dispatch(true);
 assert.equal(state.jobs.at(-1).status, 'review');
 assert.equal(state.jobs.at(-1).result, '初稿');
 assert.match(state.jobs.at(-1).reviewError, /額度不足/);
 console.log('PASS quota ranking, opt-in second model, identity check, review export and draft preservation');
}
test().then(testCrossReview).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
