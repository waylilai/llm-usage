(() => {
  const C=window.UsageCommon, esc=C.esc;
  const storage={get:(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}}};
  const tools=document.createElement('nav');tools.className='dashboard-tools';tools.setAttribute('aria-label','儀表板工具');
  tools.innerHTML='<button data-open="accounts">帳號</button><button data-open="monitors">API 設定</button><button data-open="settings">通知與備份</button><button id="viewMode">精簡表格</button><button id="motionMode">關閉動畫</button><input id="dashboardSearch" aria-label="搜尋帳號或系統" placeholder="搜尋帳號、API 或系統"><select id="dashboardFilter" aria-label="篩選狀態"><option value="all">全部</option><option value="bad">只看異常／低額度</option><option value="favorite">收藏</option></select><a href="?demo=1">查看示範</a>';
  document.querySelector('.topbar').after(tools);
  const banner=document.createElement('div');banner.className='connection-banner';banner.setAttribute('role','status');banner.hidden=true;tools.after(banner);
  const simple=document.createElement('section');simple.className='simple-view';banner.after(simple);
  let simpleMode=new URLSearchParams(location.search).has('simple') || storage.get('llm-simple',false), noMotion=storage.get('llm-no-motion',matchMedia('(prefers-reduced-motion: reduce)').matches), islandLoaded=false;
  let activeScene = 'manual', currentProfile = null, profileSignature = '', sceneReady = false;
  const levelText={green:'正常',yellow:'注意',red:'異常',paused:'暫停',unknown:'等待／過期'};
  let usage=window.__usageData || [], monitors=window.__monitorsData?.list || [], sources=C.connections || {};
  async function loadIsland(){if(islandLoaded)return;islandLoaded=true;const script=document.createElement('script');script.src='island/island.js';document.body.append(script);}
  function rememberManual() {
    storage.set('llm-manual-display', { simple: simpleMode, noMotion, filter: document.getElementById('dashboardFilter').value, search: document.getElementById('dashboardSearch').value, theme: location.hash.slice(1) || 'miner' });
  }
  function applyWorkspace(settings) {
    sceneReady = true;
    const state = window.Workspaces.normalize(settings?.workspaces), next = window.Workspaces.resolve(state);
    const signature = JSON.stringify({ active: state.active, profile: next, revision: state.revision });
    if (signature === profileSignature) return;
    const first = !profileSignature;
    if (activeScene === 'manual' && next && !storage.get('llm-manual-display', null)) rememberManual();
    const previous = activeScene; activeScene = state.active; currentProfile = next; profileSignature = signature;
    const display = next || (previous !== 'manual' || first ? storage.get('llm-manual-display', null) : null);
    if (display) {
      simpleMode = display.simple || (!next && first && new URLSearchParams(location.search).has('simple')); noMotion = display.noMotion;
      document.getElementById('dashboardFilter').value = display.filter;
      document.getElementById('dashboardSearch').value = next ? '' : display.search || '';
      if (display.theme && location.hash !== '#' + display.theme) location.hash = display.theme;
    }
    modes(); render();
  }
  function modes(){
    document.body.classList.toggle('dashboard-simple',simpleMode);document.body.classList.toggle('no-animation',noMotion);
    document.getElementById('viewMode').textContent=simpleMode?'切換 3D 儀表板':'精簡表格';
    document.getElementById('motionMode').textContent=noMotion?'恢復動畫':'關閉動畫';
    const island=document.getElementById('islandWrap');island.style.display=noMotion?'none':'';
    if(!simpleMode&&!noMotion)loadIsland();
    storage.set('llm-simple',simpleMode);storage.set('llm-no-motion',noMotion);
    if(activeScene === 'manual' && sceneReady) rememberManual();
    window.dispatchEvent(new Event('resize'));
  }
  document.getElementById('viewMode').onclick=()=>{simpleMode=!simpleMode;modes();render();};
  document.getElementById('motionMode').onclick=()=>{noMotion=!noMotion;modes();};
  function connection(){
    const bad=Object.entries(sources).filter(([,v])=>!v.online);
    const demo=C.getMode()==='demo';
    banner.hidden=!bad.length&&!demo;
    banner.textContent=demo?'示範模式：所有額度與 API 都是範例，並非你的即時資料。':bad.map(([k,v])=>`${k==='usage'?'額度':'API'}來源連線中斷：${v.error}。目前保留上次資料，請啟動桌面程式並重新整理。`).join('\n');
  }
  tools.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{
    try{const r=await fetch('/api/open?target='+b.dataset.open,{method:'POST',headers:{'X-Widget-Action':'open'}});if(!r.ok)throw new Error();}
    catch{banner.hidden=false;banner.textContent='請先啟動桌面程式，再從 http://127.0.0.1:3939 開啟此頁。設定將在桌面視窗開啟。';}
  });
  function selected(name, bad, favorite, system){if(system !== undefined && currentProfile?.system && String(system).toLowerCase() !== currentProfile.system.toLowerCase()) return false;const q=document.getElementById('dashboardSearch').value.trim().toLowerCase(),f=document.getElementById('dashboardFilter').value;return name.toLowerCase().includes(q)&&(f!=='bad'||bad)&&(f!=='favorite'||favorite);}
  function render(){
    connection();
    const now=Date.now(), stale=p=>!p.ok||(p.lastSuccess&&now-p.lastSuccess>C.staleLimit(p));
    const accountsById=new Map(usage.map(p=>[String(p.id),p])), monitorsById=new Map(monitors.map(m=>[String(m.id),m]));
    document.querySelectorAll('.prov').forEach(el=>{const p=accountsById.get(el.dataset.prov);if(p){el.classList.toggle('data-stale',!!stale(p));el.classList.toggle('filtered-out',!selected(p.name,!p.ok||p.windows?.some(w=>C.leftOf(w)<=C.cfg.warnAt),p.favorite));}});
    document.querySelectorAll('.api-card').forEach(el=>{const m=monitorsById.get(el.dataset.id);if(m)el.classList.toggle('filtered-out',!selected(m.name+' '+m.system,['red','yellow'].includes(m.current)||['red','yellow'].includes(m.level),m.favorite,m.system));});
    if(!simpleMode)return;
    const rows=usage.filter(p=>selected(p.name,!p.ok||p.windows?.some(w=>C.leftOf(w)<=C.cfg.warnAt),p.favorite)).flatMap(p=>(p.windows?.length?p.windows:[{}]).map(w=>`<tr><td>${esc(p.name)}</td><td>${esc(w.label||'—')}</td><td>${p.ok&&!stale(p)?Math.round(C.leftOf(w))+'%':'資料不可用／過期'}</td><td>${esc(w.resetAt?new Date(w.resetAt).toLocaleString():'未知')}</td><td>${esc(p.error||'正常')}</td></tr>`));
    const mr=monitors.filter(m=>selected(m.name+' '+m.system,['red','yellow'].includes(m.current)||['red','yellow'].includes(m.level),m.favorite,m.system)).map(m=>`<tr><td>${esc(m.system)} / ${esc(m.name)}</td><td>${esc(levelText[m.current]||levelText.unknown)}</td><td>${esc(levelText[m.level]||levelText.unknown)}</td><td>${m.checks} 次</td><td>${m.uptime??'—'}%</td><td>${m.p95Ms??'—'} ms</td></tr>`);
    simple.innerHTML='<h2>額度</h2><table><thead><tr><th>帳號</th><th>額度</th><th>剩餘</th><th>重置時間</th><th>狀態</th></tr></thead><tbody>'+rows.join('')+'</tbody></table><h2>API</h2><p>目前狀態與近一小時健康度分開顯示；成功率依執行中的檢查樣本計算。</p><table><thead><tr><th>系統／API</th><th>目前狀態</th><th>一小時健康度</th><th>樣本數</th><th>檢查成功率</th><th>P95</th></tr></thead><tbody>'+mr.join('')+'</tbody></table>';
  }
  tools.oninput=()=>{if(activeScene === 'manual') rememberManual();render();};
  window.addEventListener('settings-data',e=>applyWorkspace(e.detail));
  window.addEventListener('hashchange',()=>{if(activeScene === 'manual') rememberManual();});
  window.addEventListener('connection-state',e=>{sources=e.detail;connection();});
  window.addEventListener('usage-data',e=>{usage=e.detail;setTimeout(render,0);});
  window.addEventListener('monitors-data',e=>{monitors=e.detail.list;setTimeout(render,0);});
  // app.js replaces body.className during theme changes.
  new MutationObserver(()=>{if(document.body.classList.contains('dashboard-simple')!==simpleMode||document.body.classList.contains('no-animation')!==noMotion)modes();}).observe(document.body,{attributes:true,attributeFilter:['class']});
  if(window.__widgetSettings) applyWorkspace(window.__widgetSettings); else { modes();render(); }
  setInterval(()=>{if(!document.hidden)render();},15000);
})();
