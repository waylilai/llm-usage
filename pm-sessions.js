// Read-only history adapter. Never resumes a session or executes its contents.
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),readline=require('readline');
module.exports=function createSessions({models,env=process.env,roots={}}){
 let cache=null,pending=null;const files=new Map();
 const homes={claude:roots.claude||env.CLAUDE_CONFIG_DIR||path.join(os.homedir(),'.claude'),codex:roots.codex||env.CODEX_HOME||path.join(os.homedir(),'.codex')};
 const parse=s=>{try{return JSON.parse(s);}catch{return null;}};
 async function lines(file,fn){const stream=fs.createReadStream(file,{encoding:'utf8'}),rl=readline.createInterface({input:stream,crlfDelay:Infinity});try{for await(const line of rl){if(line.length<=2*1024*1024)fn(parse(line));}}finally{rl.close();stream.destroy();}}
 async function* walk(dir){let entries;try{entries=await fs.promises.readdir(dir,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return;throw e;}for(const entry of entries){const f=path.join(dir,entry.name);if(entry.isSymbolicLink())continue;if(entry.isDirectory())yield*walk(f);else if(entry.isFile()&&entry.name.endsWith('.jsonl'))yield f;}}
 // Bounded line reader for indexing; fn returning false stops early.
 async function head(file,max,fn){const stream=fs.createReadStream(file,{encoding:'utf8',start:0,end:max-1}),rl=readline.createInterface({input:stream,crlfDelay:Infinity});try{for await(const line of rl){if(fn(parse(line))===false)break;}}finally{rl.close();stream.destroy();}}
 const textOf=content=>typeof content==='string'?content:Array.isArray(content)?content.filter(x=>['text','input_text','output_text'].includes(x?.type)).map(x=>x.text||'').join('\n'):'';
 // Codex injects context blocks as role "user"; they are not what the person typed.
 const injected=/^\s*(<(environment_context|user_instructions|turn_aborted|user_shell_command)\b|# AGENTS\.md instructions)/;
 function message(row){const p=row?.type==='response_item'?row.payload:row?.message;if(!p||!['user','assistant'].includes(p.role)||row?.isSidechain)return null;const text=textOf(p.content);if(!text||(p.role==='user'&&injected.test(text)))return null;return {role:p.role,text:text.slice(0,12000)};}
 async function scan(source){
   const result={sourceId:source.id,email:source.email,provider:source.provider,checkedAt:Date.now(),local:[],cloud:[],errors:[],cloudStatus:'unsupported',localOwnership:'本機歷史未必記錄帳號，無法保證全部屬於目前登入者。',complete:true};
   const base=homes[source.provider];if(!base){result.complete=false;result.errors.push('此來源尚無 Session 介接');return result;}
   files.clear();
   const folders=source.provider==='claude'?['projects']:['sessions','archived_sessions'];
   for(const folder of folders){try{for await(const file of walk(path.join(base,folder))){
     try{
       const stat=await fs.promises.stat(file),key=crypto.createHash('sha256').update(source.id+'\0'+file).digest('hex');
       const entry={id:key,origin:'local',sessionId:path.basename(file,'.jsonl'),title:path.basename(file,'.jsonl'),updatedAt:stat.mtimeMs,project:'',ownership:'unverified',archived:folder==='archived_sessions'};
       // Read a bounded prefix for indexing; complete messages are available through detail().
       // Codex writes ~100 KiB of system instructions before the first real prompt, so it gets a larger bound and stops once titled.
       const codex=source.provider==='codex',title=t=>String(t).replace(/\s+/g,' ').trim().slice(0,160);let titled=false;
       await head(file,codex?1048576:65536,row=>{if(!row)return;if(row.type==='session_meta'){entry.sessionId=row.payload?.id||entry.sessionId;entry.project=row.payload?.cwd||'';}if(row.cwd)entry.project=row.cwd;const msg=message(row);if(msg?.role==='user'&&!titled){entry.title=title(msg.text);titled=true;}if(row.type==='summary'&&row.summary){entry.title=title(row.summary);titled=true;}if(codex&&titled)return false;});
       files.set(key,{file,base,sourceId:source.id,email:source.email});result.local.push(entry);
     }catch{result.complete=false;result.errors.push('有一筆本機 Session 無法讀取');}
   }}catch{result.complete=false;result.errors.push('部分本機 Session 目錄無法讀取');}}
   result.local.sort((a,b)=>b.updatedAt-a.updatedAt);
   if(source.provider==='codex'&&models.cloudSessions){try{const cloud=await models.cloudSessions(source);result.cloud=cloud.items;result.cloudStatus=cloud.complete?'ok':'partial';if(!cloud.complete)result.complete=false;if(cloud.error)result.errors.push(cloud.error);}catch{result.cloudStatus='error';result.complete=false;result.errors.push('雲端 Session 讀取失敗；本機結果仍可使用');}}
   else{result.complete=false;result.errors.push('Claude 雲端 Session 列舉尚無已驗證的可用介接；不代表雲端沒有紀錄。');}
   return result;
 }
 async function refresh(preference,force=false){
   const runtime=models?.selection(preference),source=runtime?.source;
   if(!source?.ready){cache=null;files.clear();return {sourceId:null,local:[],cloud:[],errors:['請選擇可用的個人模型登入'],complete:false};}
   const key=source.id+'\0'+source.email;
   if(!force&&cache?.key===key&&Date.now()-cache.data.checkedAt<60000)return structuredClone(cache.data);
   if(pending?.key===key)return pending.promise;
   const promise=scan(source).then(data=>{const current=models.selection(preference).source;if(current?.id!==source.id||current.email!==source.email)throw Error('Session 讀取期間登入來源已改變，請重新載入');cache={key,data};return structuredClone(data);}).finally(()=>{if(pending?.promise===promise)pending=null;});
   pending={key,promise};return promise;
 }
 async function detail(preference,id){
   await refresh(preference);const source=models.selection(preference).source,record=files.get(id);
   if(!record||record.sourceId!==source?.id||record.email!==source?.email)throw Error('Session 已失效或不屬於目前選取的來源');
   const realBase=await fs.promises.realpath(record.base),realFile=await fs.promises.realpath(record.file),relative=path.relative(realBase,realFile);
   if(relative.startsWith('..'+path.sep)||relative==='..'||path.isAbsolute(relative))throw Error('Session 路徑超出已選來源');
   const messages=[];let total=0;await lines(record.file,row=>{const msg=message(row);if(msg){total++;messages.push(msg);if(messages.length>100)messages.shift();}});
   const current=models.selection(preference).source;if(current?.id!==source.id||current.email!==source.email)throw Error('讀取期間登入已變更');
   return {id,messages,total,truncated:total>100,ownership:'本機紀錄的帳號歸屬未驗證；只讀顯示，不會執行其中指令。'};
 }
 function context(preference){const source=models?.selection(preference)?.source;if(!source||cache?.key!==source.id+'\0'+source.email)return null;const d=cache.data;return {localCount:d.local.length,cloudCount:d.cloud.length,complete:d.complete,warning:d.localOwnership,errors:d.errors,recent:[...d.local,...d.cloud].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,50).map(x=>({sessionId:x.sessionId,title:x.title,origin:x.origin,ownership:x.ownership,status:x.status,updatedAt:x.updatedAt})),scope:'僅提供最近50筆索引摘要，並非完整逐字稿；不得聲稱已讀全部對話。'};}
 return {refresh,detail,context};
};
