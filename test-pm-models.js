const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const createModels = require('./pm-models'), createPM = require('./pm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-model-test-'));
async function test() {
  let email='personal@example.test', calls=[];
  const models=createModels({dir:()=>root,accounts:()=>[{type:'claude-enterprise'},{type:'codex'},{type:'claude'}],
    env:{CODEX_API_KEY:'secret',OPENAI_API_KEY:'secret'},find:name=>name,
    read:file=>{if(file.endsWith('auth.json')) return {auth_mode:'chatgpt',tokens:{id_token:'x.'+Buffer.from(JSON.stringify({email,'https://api.openai.com/auth':{chatgpt_plan_type:'plus'}})).toString('base64url')+'.x'}};throw Error('no file');},
    run:async(file,args,options)=>{
      calls.push({file,args,options});assert(!options.env.CODEX_API_KEY);assert(!options.env.OPENAI_API_KEY);
      if(args[0]==='auth')return {code:0,stdout:JSON.stringify({loggedIn:true,authMethod:'claude.ai',subscriptionType:'pro',email})};
      if(args[0]==='login')return {code:0,stdout:'',stderr:'Logged in using ChatGPT'};
      return {code:0,stdout:JSON.stringify({structured_output:{reply:'hello',proposal:null},modelUsage:{actual:{}}})};
    }});
  await models.refresh();assert.equal(models.selection().source.id,'personal-codex');assert.equal(models.selection({source:'local'}).mode,'local');assert.equal(models.selection({source:'missing'}).mode,'unavailable');
  const result=await models.infer({source:'personal-claude',model:'sonnet'},'private prompt');assert.equal(result.model.model,'actual');
  const call=calls.find(x=>x.args[0]==='-p');assert(call.args.includes('--safe-mode'));assert.equal(call.args[call.args.indexOf('--tools')+1],'');assert(!call.args.includes('private prompt'));assert.equal(call.options.input,'private prompt');assert(!fs.existsSync(call.options.cwd));
  email='changed@example.test';await assert.rejects(models.infer({source:'personal-claude'},'hello'));
  console.log('PASS personal selection, identity changes, credential isolation and CLI cleanup');
  const dir=path.join(root,'state');fs.mkdirSync(dir);let release,count=0;
  const adapter={list:()=>[{id:'personal-claude'}],selection:p=>({mode:p?.source==='local'?'local':'model'}),infer:async()=>{count++;return new Promise(resolve=>release=resolve);}};
  const pm=createPM({dir:()=>dir,models:adapter});pm.load();pm.action('thread');const threadId=pm.snapshot().threads[0].id;
  pm.action('model-select',{source:'personal-claude',model:'sonnet'});
  const restarted=createPM({dir:()=>dir,models:adapter});restarted.load();assert.deepEqual(restarted.snapshot().modelSelection,{source:'personal-claude',model:'sonnet'});
  const input={threadId,text:'hello',requestId:'one'},first=pm.action('chat',input);assert.equal(pm.action('chat',input),first);assert.equal(count,1);
  release({reply:'hello',proposal:null,model:{name:'Claude',model:'sonnet'}});await first;await pm.action('chat',input);assert.equal(count,1);
  const before=pm.snapshot().threads[0].messages.length,bad=pm.action('chat',{threadId,text:'bad',intent:'capture'});release({reply:'bad',proposal:{action:'update',kind:'task',itemId:'invented'}});await assert.rejects(bad);assert.equal(pm.snapshot().threads[0].messages.length,before);assert.equal(pm.snapshot().items.length,0);
  console.log('PASS persisted selection, duplicate requests and rejected proposals without mutations');
}
test().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
