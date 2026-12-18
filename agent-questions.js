// 問題只保存在等待中的 HTTP 連線，與事件紀錄分離。
const crypto = require('crypto');
module.exports = function createQuestions({port, now=Date.now, ttl=90000}) {
  const pending = new Map();
  let lastView = -Infinity;
  function finish(item, picks=null) {
    if (pending.get(item.agent)!==item) return;
    pending.delete(item.agent);
    clearTimeout(item.timer);
    if(!item.res.destroyed) item.res.end(JSON.stringify({picks}));
  }
  function cancel(agent){const item=pending.get(agent);if(item)finish(item);}
  function attach(list) {
    return list.map(a=>{
      const item=pending.get(a.id);
      return item ? {...a,state:'waiting',wait:'answer',decision:{id:item.id,questions:item.questions,until:item.until}} : a;
    });
  }
  function open(ev,res) {
    const qs=ev.questions;
    if(now()-lastView>12000 || ev.source!=='claude'|| ev.event!=='tool'||ev.tool!=='AskUserQuestion' ||
      !/^[\w.-]{1,120}$/.test(ev.session)||!Array.isArray(qs)||!qs.length||qs.length>4)return false;
    const valid=s=>typeof s==='string'&&s.trim()&&s.length<=4096;
    if(!qs.every(q=>q&&valid(q.question)&&Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=12 &&
      q.options.every(o=>o&&valid(o.label)&&(!o.description||valid(o.description))) &&
      new Set(q.options.map(o=>o.label)).size===q.options.length) ||
      new Set(qs.map(q=>q.question)).size!==qs.length)return false;
    const agent='claude:'+ev.session;
    if(pending.has(agent)||pending.size>=32)return false;
    const item={agent,res,id:crypto.randomUUID(),until:now()+ttl,
      questions:qs.map(q=>({question:q.question,multiSelect:q.multiSelect===true,
        options:q.options.map(o=>({label:o.label,description:o.description||''}))}))};
    pending.set(agent,item);
    item.timer=setTimeout(()=>finish(item),ttl);
    res.on('close',()=>finish(item));
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.flushHeaders();
    return true;
  }
  async function handle(req,res){
    const fail=n=>{res.writeHead(n);res.end();};
    if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:'+port ||
       req.headers['x-widget-action']!=='answer'||!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']||'')))return fail(403);
    try {
      const chunks=[];let size=0;
      for await(const c of req){if((size+=c.length)>8192)return fail(413);chunks.push(c);}
      const {agent,id,picks}=JSON.parse(Buffer.concat(chunks).toString());
      const item=pending.get(agent);
      if(!item||item.id!==id||item.until<=now()||item.res.destroyed)return fail(409);
      if(picks!==null&&(!Array.isArray(picks)||picks.length!==item.questions.length||
        !picks.every((row,i)=>Array.isArray(row)&&row.length>0&&(item.questions[i].multiSelect||row.length===1)
          &&new Set(row).size===row.length&&row.every(n=>Number.isInteger(n)&&n>=0&&n<item.questions[i].options.length))))return fail(400);
      finish(item,picks);
      res.writeHead(204);res.end();
    }catch{return fail(400);}
  }
  return {open,handle,cancel,attach,view(){lastView=now();}};
};
