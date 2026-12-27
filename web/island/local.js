// 固定關渡站附近的格點，無需取得使用者定位。
(() => {
  const clock=document.getElementById('islClock'), label=document.getElementById('guandu');
  const taipei=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const taipeiHour=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'numeric'});
  const tick=()=>{if(!document.hidden && clock)clock.textContent=taipei.format(Date.now())};
  tick();setInterval(tick,1000);
  // 依 WMO 天氣代碼、降水量（mm/h）與風速／陣風（km/h）明確區分：
  // 颱風（typhoon）、暴雨（storm）、大雨（heavy）、小雨（light）、細雨（drizzle）、陰／霧（cloudy）、晴（clear）
  function classifyGuanduWeather(c, isNight = false) {
    const k = c.weather_code;
    const p = Number.isFinite(c.precipitation) ? c.precipitation : 0;
    const w = Number.isFinite(c.wind_speed_10m) ? c.wind_speed_10m : 0;
    const g = Number.isFinite(c.wind_gusts_10m) ? c.wind_gusts_10m : 0;
    if (w >= 62 || g >= 85) return ['typhoon', '颱風', '🌀'];
    if (k >= 95 || k === 65 || k === 82 || p >= 10) return ['storm', '暴雨', '⛈️'];
    if (k === 63 || k === 81 || k === 55 || p >= 3.5) return ['heavy', '大雨', '🌧️'];
    if (k === 61 || k === 80 || k === 53 || p >= 0.8) return ['light', '小雨', '🌦️'];
    if (k >= 51 || p > 0) return ['drizzle', '細雨', '🌦️'];
    if (k >= 45) return ['cloudy', '霧', '🌫️'];
    if (k >= 2) return ['cloudy', k === 3 ? '陰天' : '多雲', k === 3 ? '☁️' : '⛅'];
    return ['clear', '晴', isNight ? '🌙' : '☀️'];
  }
  window.classifyGuanduWeather = classifyGuanduWeather;

  const key='guandu-weather-v2', ttl=15*60000;
  let busy=false, last=0, saved;
  try { saved=JSON.parse(localStorage.getItem(key) || localStorage.getItem('guandu-weather-v1')) } catch {}
  function display(c,stale=false){
    if(!c||!Number.isFinite(c.time)||!Number.isFinite(c.temperature_2m)||!Number.isInteger(c.weather_code)||Math.abs(Date.now()-c.time*1000)>4*ttl) return false;
    const hour=Number(taipeiHour.format(c.time*1000));
    const isNight=hour<6||hour>=18;
    const [level,name,icon]=classifyGuanduWeather(c,isNight);
    if(label){
      label.innerHTML='';
      const iconEl=document.createElement('span');
      iconEl.className='wx-icon';
      iconEl.setAttribute('aria-hidden','true');
      iconEl.textContent=icon;
      label.append(iconEl,'關渡 '+name+' '+Math.round(c.temperature_2m)+'°'+(stale?' · 快取':''));
      label.dataset.weather=level;
      label.title='Open-Meteo · 台北 '+taipei.format(c.time*1000)+' · 查看資料來源';
    }
    window.guanduWeather=level;
    window.dispatchEvent(new CustomEvent('guandu-weather',{detail:level}));
    return true;
  }
  async function refresh(){
    tick();
    if(document.hidden||busy||Date.now()-last<60000||new URLSearchParams(location.search).get('board')==='1')return;
    if(saved&&Date.now()-saved.time*1000<ttl&&display(saved))return;
    busy=true;last=Date.now();
    try{
      const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude=25.1257&longitude=121.4672&current=temperature_2m,weather_code,precipitation,wind_speed_10m,wind_gusts_10m&timeformat=unixtime',{signal:AbortSignal.timeout(9000),credentials:'omit',referrerPolicy:'no-referrer'});
      if(!r.ok)throw Error();
      const c=(await r.json()).current;
      if(!display(c))throw Error();
      saved=c;try{localStorage.setItem(key,JSON.stringify(c))}catch{}
    }catch{
      if(!display(saved,true)){if(label)label.textContent='關渡 · 暫無資料';window.guanduWeather='clear'}
    }finally{busy=false}
  }
  refresh();setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);
  // 介面配色：以室內與居家設計常用配色為主（含工業風、北歐白、日式風、侘寂奶油、莫蘭迪等），並保留經典夜色
  // 欄位：[名稱, base, sky, surface1, surface2, accent, tone('light'|'dark'), group]
  const palettes=[
    ['戰情深海藍','071220','13345b','0d1e34','122946','38bdf8','dark','經典夜色'],
    ['北歐極簡白','f5f6f4','dde6ec','ffffff','edf1f4','237a6d','light','居家設計 · 淺色系'],
    ['日式無印木質','f4efe6','e3d5c0','fdfbf7','ebe2d4','8f5e32','light','居家設計 · 淺色系'],
    ['侘寂奶油風','eee8de','d8cec0','f9f6f0','e6dfd3','5b6f50','light','居家設計 · 淺色系'],
    ['法式莫蘭迪灰','ebedf0','cfd9e4','f9fafb','e2e7ee','466a8c','light','居家設計 · 淺色系'],
    ['現代輕奢石紋','f2f3f5','dce1e8','ffffff','e8ebef','9a712c','light','居家設計 · 淺色系'],
    ['Loft 工業水泥','1b1e22','343a42','24282e','2e343c','e28e54','dark','工業與深色居家'],
    ['工業紅磚鐵件','1c1716','543028','26201e','332926','f0b56a','dark','工業與深色居家'],
    ['美式胡桃木','1b1511','543a27','261e18','332820','e6bc78','dark','工業與深色居家'],
    ['英倫墨綠書房','101c19','25463b','172823','20362f','d9ba73','dark','工業與深色居家'],
    ['低調奢華黑金','111216','2a2e36','1a1c22','242730','e3c17a','dark','工業與深色居家'],
    ['海灣藍','08182c','215998','0f243d','173454','81dfff','dark','經典夜色'],
    ['紫藤花','1b142c','5c4184','251c3b','32264e','d9b2ff','dark','經典夜色'],
    ['珊瑚日落','281821','8e493d','34202b','452b38','ffab8a','dark','經典夜色']
  ];
  const select=document.getElementById('pagePalette');
  if(select){
    const groups=new Map();
    palettes.forEach(([name,,,,,,,group],i)=>{
      let g=groups.get(group);
      if(!g){g=document.createElement('optgroup');g.label=group;select.append(g);groups.set(group,g);}
      g.append(new Option(name,String(i)));
    });
    try{select.value=localStorage.getItem('page-palette')||'0'}catch{}
    function paint(){
      const idx=Math.max(0,Math.min(palettes.length-1,Number(select.value)||0));
      select.value=String(idx);
      const [,base,sky,s1,s2,accent,tone]=palettes[idx];
      const root=document.documentElement.style;
      document.body.classList.add('palette-switching');
      document.body.dataset.tone=tone||'dark';
      for(const [k,v] of Object.entries({base,sky,glass:s1,'surface-1':s1,'surface-2':s2,well:s1,mint:accent,accent}))root.setProperty('--'+k,'#'+v);
      void document.body.offsetWidth;
      document.body.classList.remove('palette-switching');
      try{localStorage.setItem('page-palette',select.value)}catch{}
    }
    select.onchange=paint;paint();
  }
})();
