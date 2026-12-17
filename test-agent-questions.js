const assert=require('node:assert/strict');
const http=require('node:http'),cp=require('node:child_process'),path=require('node:path');
const make=require('./agent-questions');
(async()=>{
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/api/agent-answer')return q.handle(req,res);
    let body='';req.setEncoding('utf8');
    for await (const c of req)body+=c;
    const ev=JSON.parse(body);
    if(!q.open(ev,res))res.end('{}');
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const port=server.address().port,base='http://127.0.0.1:'+port;
  const q=make({port,ttl:3000});
  const questions=[{question:'選哪一種？',options:[{label:'甲'},{label:'乙'}]},
    {question:'要包含什麼？',multiSelect:true,options:[{label:'畫面'},{label:'音效'}]}];
  const hook=(session,tool='AskUserQuestion')=>new Promise(resolve=>{
    const ch=cp.spawn(process.execPath,[path.join(__dirname,'hooks','claude-hook.js'),'--answer'],{env:{...process.env,LLM_ENERGY_PORT:String(port)}});
    let text='';ch.stdout.setEncoding('utf8');ch.stdout.on('data',s=>text+=s);
    ch.on('close',()=>resolve(text));
    ch.stdin.end(JSON.stringify({hook_event_name:'PreToolUse',session_id:session,tool_name:tool,tool_input:{questions}}));
  });
  try{
    assert.equal(await hook('none'),'');
    q.view();assert.equal(await hook('none','Bash'),'');
    const pending=hook('one'),other=hook('two');
    const list=()=>q.attach([{id:'claude:one'},{id:'claude:two'}]);
    for(let i=0;i<100&&!list().every(a=>a.decision);i++)await new Promise(r=>setTimeout(r,15));
    const [a,b]=list();
    const post=async(agent,id,picks,origin=base)=>(await fetch(base+'/api/agent-answer',{method:'POST',
      headers:{origin,'x-widget-action':'answer','content-type':'application/json'},body:JSON.stringify({agent,id,picks})})).status;
    const id=a.decision.id,picks=[[1],[0,1]];
    assert.equal(await post(a.id,id,picks,'https://example.com'),403);
    assert.equal(await post(b.id,id,picks),409);
    assert.equal(await post(a.id,id,[[0,1],[0]]),400);
    assert.equal(await post(a.id,id,[[4],[0]]),400);
    assert.equal(await post(a.id,id,picks),204);
    assert.equal(await post(a.id,id,picks),409);
    assert.equal(await post(b.id,b.decision.id,null),204);
    const result=JSON.parse(await pending).hookSpecificOutput;
    assert.equal(result.permissionDecision,'allow');
    assert.deepEqual(result.updatedInput,{questions,answers:{'選哪一種？':'乙','要包含什麼？':'畫面, 音效'}});
    assert.equal(await other,'');
    assert.equal(await hook('expire'),'');
    assert(!list().some(a=>a.decision));
    console.log('✓ 選擇題回覆、隔離、逾時、轉回、跨站與重複送出測試通過');
  }finally{server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
