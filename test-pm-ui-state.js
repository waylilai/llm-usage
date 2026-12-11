// Actual PM controller exercised with a minimal DOM, without a native browser.
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),{randomUUID}=require('crypto');
async function test(){
 const nodes=new Map(),elements=[],storage=new Map(),calls=[];let update;
 class Element{
  constructor(){this.dataset={};this.value='';this.listeners={};this.hidden=false;this.scrollHeight=100;this.scrollTop=0;this.clientHeight=100;this.classList={contains:x=>x==='pm-standalone'};}
  set innerHTML(s){this.html=s;for(const [,id]of s.matchAll(/id="([^"]+)"/g))if(!nodes.has(id))nodes.set(id,new Element());}
  get innerHTML(){return this.html||'';} querySelector(s){return nodes.get(s.replace(/^#/,''))||null;}querySelectorAll(){return [];}
  setAttribute(){}append(){}replaceChildren(){}focus(){}addEventListener(k,f){this.listeners[k]=f;}
 }
 const state={revision:1,modelSelection:{source:'auto'},modelRuntime:{mode:'model',requested:'auto',source:{id:'personal-codex',email:'a@test',name:'Codex',models:[]},sources:[]},mode:'model',threads:[{id:'thread',title:'test',messages:[]}],items:[{id:'task',kind:'task',title:'Scheduled external task',assignee:'Other',status:'todo',startsAt:Date.now(),endsAt:Date.now()+60000,priority:'normal',options:[]}],audit:[],jobs:[]};
 const document={body:new Element(),activeElement:null,hidden:false,createElement:()=>{const e=new Element();elements.push(e);return e;}};
 const api={get:async()=>structuredClone(state),onUpdate:fn=>update=fn,action:async(name)=>{calls.push(name);if(name==='sessions-refresh')return {local:[{id:'session',title:'<img src=x>',sessionId:'s',origin:'local'}],cloud:[],errors:[],complete:false};throw Error('unexpected '+name);}};
 const window={pmAPI:api,addEventListener(){},close(){},PMLanguage:{conflicts:()=>[]}};
 vm.runInNewContext(fs.readFileSync('web/pm-ui.js','utf8'),{window,document,location:{protocol:'file:',search:''},crypto:{randomUUID},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},setInterval:()=>1,clearInterval(){},URLSearchParams,Date,console});
 for(let i=0;i<10;i++)await Promise.resolve();assert.equal(calls.filter(x=>x==='sessions-refresh').length,1);
 const panel=elements.find(e=>e.className==='pm-panel');const click=async dataset=>panel.listeners.click({target:{closest:()=>({dataset})}});
 await click({tab:'schedule'});assert(nodes.get('pmView').innerHTML.includes('Scheduled external task'));
 await click({tab:'sessions'});assert(nodes.get('pmView').innerHTML.includes('&lt;img src=x&gt;'));assert(!nodes.get('pmView').innerHTML.includes('<img src=x>'));
 update({...structuredClone(state),modelRuntime:{...state.modelRuntime,source:{...state.modelRuntime.source,id:'personal-claude',email:'b@test'}}});for(let i=0;i<10;i++)await Promise.resolve();assert.equal(calls.filter(x=>x==='sessions-refresh').length,2);
 assert(!calls.includes('dispatch'));console.log('PASS schedule includes all owners, automatic source refresh, safe Session text and no implicit dispatch');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
