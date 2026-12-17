window.islandSound = (() => {
  const tracks = {
  "island": [
    "青翠山丘",
    "green-hills.mp3"
  ],
  "cafe": [
    "魔法小鎮",
    "magic-town.mp3"
  ],
  "office": [
    "塗鴉時光",
    "doodle-menu-like-song.mp3"
  ],
  "market": [
    "夏日公園",
    "summer-park-8bit-tune-loop.mp3"
  ],
  "airport": [
    "快樂旅程",
    "happy-adventure-loop.mp3"
  ],
  "park": [
    "旋轉樂園",
    "carnival-rides.ogg"
  ],
  "batting": [
    "冒險時刻",
    "adventure-time.mp3"
  ],
  "hoops": [
    "八位元英雄",
    "8-bit-the-hero.ogg"
  ],
  "claw": [
    "冬日糖果",
    "happy-synths-loop-with-slight-christmas-feeling.ogg"
  ]
};
  const prefs = { track: '', music: 24, fx: 38, mute: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('island-radio'))); } catch {}
  const player = new Audio();
  player.loop = true;
  let scene = 'island', ctx, effects, unlocked = false;
  const current = () => tracks[prefs.track] || tracks[scene] || tracks.island;
  function mix() {
    // 切到背景時只關閉提示音，配樂繼續播放。
    const quietEffects = prefs.mute || document.hidden;
    if (effects) effects.gain.setTargetAtTime(quietEffects ? 0 : prefs.fx / 100,ctx.currentTime,.025);
    const [title,file] = current();
    if (player.dataset.file !== file) {
      player.dataset.file = file;
      player.src = new URL('island/music/'+file,document.baseURI).href;
    }
    player.volume = prefs.music/100;
    if (prefs.mute || !player.volume) player.pause();
    else if (unlocked && player.paused) player.play().catch(()=>{});
    document.querySelectorAll('.radio select').forEach(select=>{
      select.value=prefs.track;
      select.options[0].text='自動 · '+(tracks[scene] || tracks.island)[0];
    });
    const btn=document.querySelector('[data-act=next]');
    if(btn) btn.title='播放中：'+title+' · 下一首';
  }
  function save() {
    mix();
    try {localStorage.setItem('island-radio', JSON.stringify(prefs));} catch {}
  }
  function next() {
    const order=Object.values(tracks);
    prefs.track=Object.keys(tracks)[(order.indexOf(current())+1)%order.length];
    save();
  }
  function tone(out, midi, at, length, volume, type = 'sine') {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(volume, at + .014);
    env.gain.exponentialRampToValueAtTime(.0001, at + length);
    osc.connect(env).connect(out);
    osc.start(at); osc.stop(at + length);
  }
  function unlock() {
    if (!unlocked || player.paused) { unlocked=true; mix(); }
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      effects=ctx.createGain(); effects.connect(ctx.destination); mix();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(()=>{});
  }
  for (const event of ['pointerdown','keydown']) window.addEventListener(event, unlock, true);
  document.addEventListener('visibilitychange', mix);
  function cue(name) {
    if (!ctx || prefs.mute || !+prefs.fx || document.hidden) return;
    const seq = { enter:[72,79], win:[72,76,79,84], hit:[79,84], miss:[62,55], go:[67,72], action:[60] }[name];
    seq?.forEach((n,i) => tone(effects,n,ctx.currentTime + i*.085,.28,.34,'triangle'));
  }
  function controls(el) {
    el.innerHTML = '<select aria-label="曲目"><option value="">跟隨場景</option>' +
      Object.entries(tracks).map(([id,t]) => '<option value="'+id+'">'+t[0]+'</option>').join('') +
      '</select><button type="button" class="next-track">⏭ 下一首</button><label>音樂 <input type="range" name="music"></label><label>音效 <input type="range" name="fx"></label><label><input type="checkbox"> 配樂與提示靜音</label>';
    const select = el.querySelector('select'), mute = el.querySelector('[type=checkbox]');
    el.querySelector('button').onclick=next;
    select.value = prefs.track; mute.checked = prefs.mute;
    el.querySelectorAll('[name]').forEach(x => x.value = prefs[x.name]);
    el.oninput = ({target:x}) => {
      if (x === select) { prefs.track = x.value; }
      else if (x === mute) prefs.mute = x.checked;
      else prefs[x.name] = +x.value;
      save();
    };
    el.onchange = e => { if (e.target.name === 'fx') cue('hit'); };
    select.options[0].text = '自動 · ' + (tracks[scene] || tracks.island)[0];
  }
  return { controls, next, cue, scene(id) {
    scene = id;
    mix();
    cue('enter');
  }};
})();
