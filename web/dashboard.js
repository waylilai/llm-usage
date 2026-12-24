(() => {
  const C=window.UsageCommon, esc=C.esc;
  const storage={get:(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}}};
  const tools=document.createElement('nav');tools.className='dashboard-tools';tools.setAttribute('aria-label','儀表板工具');
  tools.innerHTML=`<h2>全站總覽</h2>
    <label class="search" data-icon="search"><input id="dashboardSearch" type="search" aria-label="搜尋帳號或系統" placeholder="搜尋帳號、API 或系統"></label>
    <select id="dashboardFilter" aria-label="篩選狀態"><option value="all">全部狀態</option><option value="bad">異常或低額度</option><option value="favorite">收藏</option></select>
    <button id="viewMode">精簡表格</button>
    <button id="wallMode" data-icon="wall" title="開啟全站常駐看板"><span>常駐看板</span></button>`;
  document.querySelector('.topbar').after(tools);
  const preferences=document.querySelector('.preferences');
  const demoLink=document.getElementById('demoLink');
  if (demoLink && C.getMode()==='demo') {
    demoLink.href=location.protocol==='file:'?'http://127.0.0.1:3939/':'./';
    demoLink.textContent='返回即時資料';
  }
  if (preferences) {
    document.addEventListener('click',e=>{ if(!preferences.contains(e.target))preferences.open=false; });
    document.addEventListener('keydown',e=>{if(e.key==='Escape' && preferences.open){preferences.open=false;preferences.querySelector('summary').focus();}});
  }
  const banner=document.createElement('div');banner.className='connection-banner';banner.setAttribute('role','status');banner.hidden=true;tools.after(banner);
  const simple=document.createElement('section');simple.className='simple-view';
  (document.getElementById('watch') || banner).after(simple);
  let simpleMode=new URLSearchParams(location.search).has('simple') || storage.get('llm-simple',false), noMotion=storage.get('llm-no-motion',matchMedia('(prefers-reduced-motion: reduce)').matches), islandLoaded=false;
  let activeScene = 'manual', currentProfile = null, profileSignature = '', sceneReady = C.getMode() === 'demo';
  let transientAlert = '', transientUntil = 0;
  const levelText={green:'正常',yellow:'注意',red:'異常',paused:'暫停',unknown:'等待／過期',recovering:'恢復中'};
  const wallActive = () => document.body.classList.contains('wall-mode');
  let usage=window.__usageData || [], monitors=window.__monitorsData?.list || [], sources=C.connections || {};
  async function loadIsland(){if(islandLoaded)return;islandLoaded=true;
    const script=document.createElement('script');script.src='island/island.js';
    script.onerror=()=>{islandLoaded=false;document.getElementById('islLoading').textContent='3D 模組無法載入，請重新整理或切換精簡表格。';};
    document.body.append(script);}
  function rememberManual() {
    storage.set('llm-manual-display', { simple: simpleMode, noMotion, filter: document.getElementById('dashboardFilter').value, search: document.getElementById('dashboardSearch').value, theme: location.hash.slice(1) || C.cfg.defaultTheme || 'overview' });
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
    document.getElementById('viewMode').textContent=simpleMode?'儀表板':'精簡表格';
    document.getElementById('motionMode').textContent=noMotion?'恢復動畫':'關閉動畫';
    const island=document.getElementById('islandWrap');island.style.display=noMotion?'none':'';
    if(!simpleMode&&!noMotion&&!wallActive())loadIsland();
    storage.set('llm-simple',simpleMode);storage.set('llm-no-motion',noMotion);
    if(activeScene === 'manual' && sceneReady) rememberManual();
    window.dispatchEvent(new Event('resize'));
  }
  document.getElementById('viewMode').onclick=()=>{simpleMode=!simpleMode;modes();render();};
  document.getElementById('motionMode').onclick=()=>{noMotion=!noMotion;modes();};
  function connection(){
    const bad=Object.entries(sources).filter(([,v])=>!v.online);
    if (transientAlert && Date.now() < transientUntil) {
      banner.hidden = false;
      banner.textContent = transientAlert;
      return;
    }
    transientAlert = '';
    banner.hidden=!bad.length;
    banner.textContent=bad.length ? bad.map(([k])=>({usage:'額度',monitors:'API',agents:'AI'}[k])).join('、')+' 來源連線中斷，已保留上次資料。請確認桌面程式正在執行，系統會自動重試。' : '';
  }
  document.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{
    if (preferences) preferences.open=false;
    try{const r=await fetch('/api/open?target='+b.dataset.open,{method:'POST',headers:{'X-Widget-Action':'open'}});if(!r.ok)throw new Error();}
    catch{transientAlert='請先啟動桌面程式，再從 http://127.0.0.1:3939 開啟此頁。設定將在桌面視窗開啟。';transientUntil=Date.now()+8000;connection();}
  });
  // ---------- 偏好設定：Hooks 狀態燈與一鍵安裝／本機帳號自動偵測 ----------
  const hooksBox = document.getElementById('prefHooks');
  function paintHooks(hs) {
    if (!hooksBox || !hs) return;
    const rows = [
      ['claude', 'Claude Code', hs.claude || hs],
      ['codex',  'Codex',       hs.codex],
      ['agy',    'AGY',         hs.agy]
    ];
    hooksBox.innerHTML = rows.map(([k, label, st]) => {
      const on = !!(st && st.installed), part = !!(st && st.partial), inter = !!(st && st.interactive);
      const old = on && !!st.outdated;
      const cls = on && inter && !old ? 'on' : (on || part) ? 'part' : 'off';
      const txt = old ? '有新版可更新' : on && inter ? '已啟用 3D 回覆' : on ? '需升級互動' : part ? '部分' : '未安裝';
      const mode = old || (on && !inter) ? 'install' : 'toggle';
      const btnTxt = old ? '更新' : on && !inter ? '升級 3D 回覆' : (on || part ? '移除' : '一鍵安裝');
      return `<div class="hk-row"><span><i class="hk-dot ${cls}"></i>${esc(label)} <small>${txt}</small></span>
        <button type="button" data-hook="${k}" data-hook-mode="${mode}">${btnTxt}</button></div>`;
    }).join('');
  }
  if (hooksBox && C.getMode() === 'server') {
    fetch('/api/hooks', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => d && paintHooks(d.hooks)).catch(() => {});
    hooksBox.addEventListener('click', async e => {
      const b = e.target.closest('button[data-hook]');
      if (!b || b.disabled) return;
      b.disabled = true; b.textContent = '處理中…';
      try {
        const mode = b.dataset.hookMode || 'toggle';
        const r = await fetch('/api/hooks?target=' + encodeURIComponent(b.dataset.hook) + '&mode=' + encodeURIComponent(mode), { method: 'POST', headers: { 'x-widget-action': 'hooks' } });
        const d = await r.json();
        if (d.hooks) paintHooks(d.hooks);
        transientAlert = d.ok ? d.message : ('Hooks 設定失敗：' + (d.error || '未知錯誤'));
        transientUntil = Date.now() + 6000; connection();
      } catch {
        transientAlert = '無法連線到桌面版設定 Hooks'; transientUntil = Date.now() + 6000; connection();
      }
    });
  }
  window.addEventListener('agents-data', e => { if (e.detail && e.detail.hooks) paintHooks(e.detail.hooks); });
  const detectBtn = document.getElementById('prefDetect');
  if (detectBtn) {
    detectBtn.onclick = async () => {
      if (preferences) preferences.open = false;
      if (C.getMode() !== 'server') {
        transientAlert = '請從桌面版開啟即時儀表板後再執行自動偵測。'; transientUntil = Date.now() + 6000; connection(); return;
      }
      try {
        const g = await fetch('/api/accounts-detect', { cache: 'no-store' }).then(r => r.json());
        const cands = g.candidates || [];
        if (!cands.length) {
          transientAlert = '✓ 本機已安裝的 AI 工具皆已在監控清單中。'; transientUntil = Date.now() + 5000; connection(); return;
        }
        const add = await fetch('/api/accounts-detect', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-widget-action': 'accounts-detect' }, body: '{}' }).then(r => r.json());
        transientAlert = `✓ 已自動加入 ${add.added} 個本機 AI 帳號（${cands.map(c => c.name).join('、')}），正在讀取額度…`;
        transientUntil = Date.now() + 7000; connection();
        C.refresh(d => window.dispatchEvent(new CustomEvent('usage-data', { detail: d })));
      } catch {
        transientAlert = '自動偵測失敗，請確認桌面程式正在執行。'; transientUntil = Date.now() + 6000; connection();
      }
    };
  }
  function selected(name, bad, favorite, system){if(system !== undefined && currentProfile?.system && String(system).toLowerCase() !== currentProfile.system.toLowerCase()) return false;const q=document.getElementById('dashboardSearch').value.trim().toLowerCase(),f=document.getElementById('dashboardFilter').value;return String(name || '').toLowerCase().includes(q)&&(f!=='bad'||bad)&&(f!=='favorite'||favorite);}
  function render(){
    connection();
    if (wallActive()) return;
    const now=Date.now(), stale=p=>sources.usage?.online===false||!C.usableQuota(p,now);
    const needsAttention=p=>stale(p)||p.windows.some(w=>C.leftOf(w)<=C.cfg.warnAt);
    const level=m=>C.monitorLevel(m,now,C.getMode()==='demo');
    const accountsById=new Map(usage.map(p=>[String(p.id),p]));
    const matching=monitors.filter(m=>selected(m.name+' '+m.system,!['green','paused'].includes(level(m)),m.favorite,m.system));
    window.dispatchEvent(new CustomEvent('monitor-filter',{detail:matching.map(m=>m.id)}));
    document.querySelectorAll('.prov').forEach(el=>{const p=accountsById.get(el.dataset.prov);if(p){el.classList.toggle('data-stale',p.ok && !!stale(p));el.classList.toggle('filtered-out',!selected(p.name,needsAttention(p),p.favorite));}});
    const quota=document.getElementById('scene');
    if (quota) quota.classList.toggle('no-results', usage.length>0 && !quota.querySelector('.prov:not(.filtered-out)'));
    if(!simpleMode)return;
    const rows=usage.filter(p=>selected(p.name,needsAttention(p),p.favorite)).flatMap(p=>(p.windows?.length?p.windows:[{}]).map(w=>`<tr><td>${esc(p.name)}</td><td>${esc(w.label||'—')}</td><td class="num">${p.ok&&!stale(p)?Math.round(C.leftOf(w))+'%':'資料不可用／過期'}</td><td>${esc(w.resetAt?new Date(w.resetAt).toLocaleString():'未知')}</td><td><span class="st-chip ${p.error||stale(p)?'bad':C.leftOf(w)<=C.cfg.dangerAt?'bad':C.leftOf(w)<=C.cfg.warnAt?'warn':'ok'}">${esc(p.error || (stale(p) ? '資料過期' : C.leftOf(w) <= C.cfg.warnAt ? '額度偏低' : '正常'))}</span></td></tr>`));
    const mr=matching.map(m=>{const cur=level(m),hr=m.hourLevel||m.level;return `<tr><td>${esc(m.system)} / ${esc(m.name)}</td><td><span class="st-chip ${cur==='red'?'bad':['yellow','recovering'].includes(cur)?'warn':cur==='green'?'ok':'mute'}">${esc(levelText[cur]||levelText.unknown)}</span></td><td><span class="st-chip ${hr==='red'?'bad':hr==='yellow'?'warn':hr==='green'?'ok':'mute'}">${esc(levelText[hr]||levelText.unknown)}</span></td><td class="num">${m.checks ?? 0} 次</td><td class="num">${m.uptime == null?'—':m.uptime+'%'}</td><td class="num">${m.p95Ms == null?'—':m.p95Ms+' ms'}</td></tr>`;});
    simple.innerHTML='<h2>訂閱額度</h2><div class="table-scroll"><table><thead><tr><th>帳號</th><th>額度</th><th class="num">剩餘</th><th>重置時間</th><th>狀態</th></tr></thead><tbody>'+(rows.join('')||'<tr><td colspan="5">沒有符合的帳號</td></tr>')+'</tbody></table></div><h2>API 監控</h2><div class="table-scroll"><table><thead><tr><th>系統／API</th><th>目前狀態</th><th>一小時健康度</th><th class="num">樣本數</th><th class="num">檢查成功率</th><th class="num">P95</th></tr></thead><tbody>'+(mr.join('')||'<tr><td colspan="6">沒有符合的監控</td></tr>')+'</tbody></table></div>';
  }
  tools.oninput=()=>{if(activeScene === 'manual' && sceneReady) rememberManual();render();};
  window.addEventListener('wall-change',()=>{modes();render();});
  window.addEventListener('settings-data',e=>applyWorkspace(e.detail));
  window.addEventListener('theme-change',()=>{if(activeScene === 'manual' && sceneReady)rememberManual();render();});
  window.addEventListener('hashchange',()=>{if(activeScene === 'manual' && sceneReady) rememberManual();});
  window.addEventListener('connection-state',e=>{sources=e.detail;connection();});
  window.addEventListener('usage-data',e=>{usage=e.detail;render();});
  window.addEventListener('monitors-data',e=>{monitors=e.detail.list;render();});
  // app.js replaces body.className during theme changes.
  new MutationObserver(()=>{if(document.body.classList.contains('dashboard-simple')!==simpleMode||document.body.classList.contains('no-animation')!==noMotion)modes();}).observe(document.body,{attributes:true,attributeFilter:['class']});
  if(window.__widgetSettings) applyWorkspace(window.__widgetSettings); else { modes();render(); }
  setInterval(()=>{if(!document.hidden)render();},15000);
})();
