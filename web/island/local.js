// 固定關渡站附近的格點，無需取得使用者定位。
(() => {
  const clock=document.getElementById('islClock'), label=document.getElementById('guandu');
  const taipei=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const tick=()=>{if(!document.hidden && clock)clock.textContent=taipei.format(Date.now())};
  tick();setInterval(tick,1000);
  const key='guandu-weather-v1', ttl=15*60000;
  let busy=false, last=0, saved;
  try { saved=JSON.parse(localStorage.getItem(key)) } catch {}
  function display(c,stale=false){
    if(!c||!Number.isFinite(c.time)||!Number.isFinite(c.temperature_2m)||!Number.isInteger(c.weather_code)||Math.abs(Date.now()-c.time*1000)>4*ttl) return false;
    const k=c.weather_code;
    const [level,name]=k>=95?['storm','雷雨']:k>=51||c.precipitation>0?['rain',k<60?'細雨':'下雨']:k>=45?['cloudy','霧']:k>=2?['cloudy',k===3?'陰天':'多雲']:['clear','晴'];
    label.textContent='關渡 '+name+' '+Math.round(c.temperature_2m)+'°'+(stale?' · 快取':'');
    label.title='Open-Meteo · 台北 '+taipei.format(c.time*1000)+' · 查看資料來源';
    window.guanduWeather=level;
    return true;
  }
  async function refresh(){
    tick();
    if(document.hidden||busy||Date.now()-last<60000)return;
    if(saved&&Date.now()-saved.time*1000<ttl&&display(saved))return;
    busy=true;last=Date.now();
    try{
      const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude=25.1257&longitude=121.4672&current=temperature_2m,weather_code,precipitation&timeformat=unixtime',{signal:AbortSignal.timeout(9000),credentials:'omit',referrerPolicy:'no-referrer'});
      if(!r.ok)throw Error();
      const c=(await r.json()).current;
      if(!display(c))throw Error();
      saved=c;try{localStorage.setItem(key,JSON.stringify(c))}catch{}
    }catch{
      if(!display(saved,true)){label.textContent='關渡 · 暫無資料';window.guanduWeather='clear'}
    }finally{busy=false}
  }
  refresh();setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);
  const palettes=[
    ['翡翠星夜','101923','20344b','162934','83e5cc'],
    ['海灣藍','08182c','215998','142e50','81dfff'],
    ['紫藤花','1b142c','5c4184','33264b','d9b2ff'],
    ['櫻花莓果','291420','85405d','442638','ffb5ca'],
    ['琥珀咖啡','20160f','805131','3e2d21','ffd08a'],
    ['松林綠','101f1c','355f41','1e392c','b7eb97'],
    ['珊瑚日落','281821','8e493d','472732','ffab8a'],
    ['北極冰川','111e29','36687a','203848','acf5f5'],
    ['石墨銀','16181d','424954','282c34','e1e6ef'],
    ['靛青檸黃','11142c','353c89','252953','edfa86']
  ];
  const select=document.getElementById('pagePalette');
  palettes.forEach(([name],i)=>select.add(new Option(name,String(i))));
  try{select.value=localStorage.getItem('page-palette')||'0'}catch{}
  function paint(){
    if(select.selectedIndex<0)select.selectedIndex=0;
    const [,base,sky,glass,accent]=palettes[select.selectedIndex];
    const style=document.body.style;
    for(const [key,value] of Object.entries({base,sky,glass,mint:accent,accent}))style.setProperty('--'+key,'#'+value);
    try{localStorage.setItem('page-palette',select.value)}catch{}
  }
  select.onchange=paint;paint();
})();
