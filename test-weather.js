// 驗證天氣系統：狀態判斷、穩定時間、閃電排程、音效、雨傘規則。
// 不需要瀏覽器：用 eval 載入 web/island/*.js，假的環境由這個檔案提供。
const fs = require('fs'), path = require('path');
let bad = 0; const ok = (c, l, e = '') => { console.log(c ? '✓' : '✗', l, e); if (!c) bad++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

const store = {};
global.window = global;
global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
const load = f => (0, eval)(fs.readFileSync(path.join(__dirname, 'web/island', f), 'utf8'));

// ======================= Task 1：純邏輯 =======================
load('weather.js');
const L = window.IslandWeatherLogic;
ok(!!L, 'IslandWeatherLogic 已載入');
if (L) {
  ok(L.levelFromIslands(['green', 'green']) === 'clear', '全部正常 → clear');
  ok(L.levelFromIslands(['green', 'yellow']) === 'cloudy', '有黃燈 → cloudy');
  ok(L.levelFromIslands(['yellow', 'red']) === 'storm', '有紅燈 → storm');
  ok(L.levelFromIslands(['unknown', 'paused', 'off']) === 'clear', 'unknown／paused／off 視為正常');
  ok(L.levelFromIslands(['orange'], ['orange']) === 'storm', '自訂異常等級');
  ok(L.levelFromIslands([]) === 'clear', '沒有任何島嶼 → clear');

  // 狀態機：穩定 5000 ms 才生效
  let s = L.createWeatherState();
  ok(s.current() === 'clear', '初始是 clear');
  s.push('storm', 0); s.push('storm', 4999);
  ok(s.current() === 'clear', '4999 ms 還不換天氣');
  s.push('storm', 5000);
  ok(s.current() === 'storm', '5000 ms 換成 storm');

  // 燈號閃動：沒有任何新等級穩定 5 秒，天氣不得跳
  s = L.createWeatherState();
  s.push('storm', 0); s.push('clear', 2000); s.push('storm', 4000); s.push('clear', 6000);
  ok(s.current() === 'clear', '燈號 5 秒內來回閃動，天氣不跳');

  // 漸變：朝目標前進，永遠在 [0,1]
  s = L.createWeatherState();
  s.push('storm', 0); s.push('storm', 5000);
  let m = s.mix(1);
  ok(near(m.storm, 0.5), '漸變 1 秒約 0.5', JSON.stringify(m));
  m = s.mix(1);
  ok(m.storm === 1 && m.cloudy === 0, '漸變 2 秒後 storm=1', JSON.stringify(m));
  m = s.mix(100);
  ok(m.storm >= 0 && m.storm <= 1, 'mix 不超出 [0,1]');
  s.push('clear', 6000); s.push('clear', 11000);
  m = s.mix(100);
  ok(m.storm === 0, '回到 clear 後 storm 漸變回 0');

  // 閃電排程
  let t = L.createLightning(() => 0);
  ok(t.tick(3.99) === null, 'rng=0：3.99 秒還沒閃');
  let ev = t.tick(0.02);
  ok(ev && near(ev.thunderDelay, 0.3), 'rng=0：4 秒閃電，雷聲延遲 0.3', JSON.stringify(ev));
  ok(t.flash() > 0.5, '閃電剛發生時 flash > 0.5');
  t.tick(0.4);
  ok(t.flash() === 0, '0.4 秒後 flash 歸零');
  t = L.createLightning(() => 1);
  ok(t.tick(11.99) === null, 'rng=1：11.99 秒還沒閃');
  ev = t.tick(0.02);
  ok(ev && near(ev.thunderDelay, 1.5), 'rng=1：12 秒閃電，雷聲延遲 1.5', JSON.stringify(ev));
}

// ======================= Task 2：雨聲與雷聲 =======================
function fakeAudio() {
  const log = { ctx: 0, sources: 0, stops: 0, suspend: 0, resume: 0, master: null };
  const param = v => ({ value: v, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = extra => ({ connect(n) { return n; }, disconnect() {}, ...extra });
  class Ctx {
    constructor() { log.ctx++; this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = node({}); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { log.sources++; return node({ buffer: null, loop: false, start() {}, stop() { log.stops++; } }); }
    createBiquadFilter() { return node({ type: '', frequency: param(0), Q: param(1) }); }
    createGain() { const g = node({ gain: param(1) }); if (!log.master) log.master = g; return g; }
    suspend() { log.suspend++; this.state = 'suspended'; return Promise.resolve(); }
    resume() { log.resume++; this.state = 'running'; return Promise.resolve(); }
  }
  return { Ctx, log };
}
const mkStorage = () => ({ getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } });

load('weather-audio.js');
ok(typeof window.createWeatherAudio === 'function', 'createWeatherAudio 已載入');
if (typeof window.createWeatherAudio === 'function') {
  delete store['island-weather-muted'];
  let { Ctx, log } = fakeAudio();
  const storage = mkStorage();
  let a = window.createWeatherAudio({ AudioContextCtor: Ctx, storage });
  ok(a.isMuted() === false, '預設不靜音');
  a.setStorm(true); a.thunder();
  ok(log.ctx === 0 && log.sources === 0, '使用者點擊前：不建立 AudioContext、不報錯');
  a.unlock();
  ok(log.ctx === 1, 'unlock 後建立 1 個 AudioContext');
  ok(log.sources === 1, 'unlock 後，先前要求的雨聲開始（1 個來源）');
  a.unlock();
  ok(log.ctx === 1, '重複 unlock 不再建立');
  a.thunder();
  ok(log.sources === 2, '雷聲新增 1 個來源');
  a.setStorm(false);
  ok(log.stops >= 1, '雷雨結束時雨聲被停止');
  ok(near(log.master.gain.value, 0.25), '主音量預設 0.25（低音量）', String(log.master.gain.value));

  a.setMuted(true);
  ok(store['island-weather-muted'] === '1', '靜音寫入 localStorage');
  ok(log.master.gain.value === 0, '靜音時主音量為 0');
  const before = log.sources;
  a.thunder();
  ok(log.sources === before, '靜音時雷聲不建立新來源');
  const b = window.createWeatherAudio({ AudioContextCtor: Ctx, storage });
  ok(b.isMuted() === true, '重開後仍記得靜音');

  a.pause();
  ok(log.suspend === 1, 'pause 呼叫 suspend');
  const r0 = log.resume;
  a.resume();
  ok(log.resume === r0 + 1, '靜音時 resume 仍恢復 context（主音量是 0，取消靜音才不會沒聲音）');
  a.setMuted(false);
  ok(near(log.master.gain.value, 0.25), '取消靜音後音量回到 0.25');
  a.pause(); a.resume();
  ok(log.resume === r0 + 2, '未靜音時 resume 呼叫 ctx.resume');
}

// ======================= Task 3：天氣畫面 =======================
// 假的 THREE：只記錄「建了什麼、有沒有 dispose」
const made = [];
class FakeObj3D { constructor() { this.visible = true; this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } }; this.children = []; made.push(this); } add(c) { this.children.push(c); } }
class FakeGeom { constructor() { this.attributes = {}; this.drawRange = { start: 0, count: Infinity }; made.push(this); } setAttribute(k, v) { this.attributes[k] = v; return this; } setDrawRange(s, c) { this.drawRange = { start: s, count: c }; } dispose() { this.disposed = (this.disposed || 0) + 1; } }
class FakeMat { constructor(o = {}) { Object.assign(this, o); made.push(this); } dispose() { this.disposed = (this.disposed || 0) + 1; } }
const FakeTHREE = {
  Group: FakeObj3D,
  LineSegments: class extends FakeObj3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
  Line: class extends FakeObj3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
  BufferGeometry: FakeGeom,
  BufferAttribute: class { constructor(arr, n) { this.array = arr; this.itemSize = n; this.needsUpdate = false; } },
  LineBasicMaterial: FakeMat
};
load('weather.js');
ok(typeof window.createWeather === 'function', 'createWeather 已載入');
if (typeof window.createWeather === 'function') {
  const DAY_MAX = 1.2;
  const mkWeather = (indoor = false) => {
    const audio = { storm: null, thunders: 0, setStorm(on) { this.storm = on; }, thunder() { this.thunders++; } };
    const hemi = { intensity: 1.0 }, sun = { intensity: 2.0 };
    const w = window.createWeather({ THREE: FakeTHREE, scene: { add() {}, remove() {} }, hemi, sun, audio, indoor: () => indoor, dayMax: DAY_MAX, rng: () => 0.5 });
    return { w, audio, hemi, sun };
  };
  const toStorm = w => { w.setLevel('storm', 0); w.setLevel('storm', 5000); for (let i = 0; i < 40; i++) w.tick(0.1, 0, { x: 0, y: 0, z: 0 }); };

  // 室內：不畫雨
  let c = mkWeather(true); toStorm(c.w);
  ok(c.w.rain.visible === false, '室內：雨粒子不可見');
  ok(c.audio.storm === true, '室內：雷雨音效仍然開啟');
  ok(c.w.dimFactor() < 0.7, '室內：畫面仍然調暗', String(c.w.dimFactor()));

  // 室外雷雨
  c = mkWeather(false); toStorm(c.w);
  ok(c.w.stormMix() === 1, '雷雨：stormMix 漸變到 1');
  ok(c.w.dimFactor() < 0.7, '雷雨：dimFactor < 0.7', String(c.w.dimFactor()));
  ok(c.w.rain.visible === true, '室外：雨粒子可見');
  ok(c.w.rainCount() > 0 && c.w.rainCount() <= 2000, '雨滴數量在 1–2000', String(c.w.rainCount()));
  ok(c.hemi.intensity < 1.0 && c.sun.intensity < 2.0, '雷雨：半球光與太陽光變暗');

  // 閃電：增亮不超過白天上限、雷聲在閃光之後出現
  for (const night of [0, 1]) {
    c = mkWeather(false); c.w.setLevel('storm', 0); c.w.setLevel('storm', 5000);
    let maxI = 0, over = 0;
    for (let i = 0; i < 400; i++) { c.w.tick(0.1, night, { x: 0, y: 0, z: 0 }); maxI = Math.max(maxI, c.hemi.intensity); if (c.hemi.intensity > DAY_MAX + 1e-9) over++; }
    ok(over === 0, `閃電（night=${night}）：亮度不超過白天上限 ${DAY_MAX}`, 'max=' + maxI.toFixed(3));
    ok(maxI > 1.0 * c.w.dimFactor() + 0.05, `閃電（night=${night}）：確實有增亮`, 'max=' + maxI.toFixed(3));
    ok(c.audio.thunders >= 1, `閃電（night=${night}）：有播放雷聲`, String(c.audio.thunders));
  }

  // 雨停：完全還原
  c = mkWeather(false); toStorm(c.w);
  for (let i = 0; i < 200; i++) c.w.tick(0.1, 0, { x: 0, y: 0, z: 0 });
  c.w.setLevel('clear', 100000); c.w.setLevel('clear', 106000);
  for (let i = 0; i < 100; i++) c.w.tick(0.1, 0, { x: 0, y: 0, z: 0 });
  ok(near(c.hemi.intensity, 1.0) && near(c.sun.intensity, 2.0), '雨停後光線完全還原', `${c.hemi.intensity} / ${c.sun.intensity}`);
  ok(c.w.rain.visible === false && c.audio.storm === false, '雨停後雨粒子隱藏、雨聲關閉');

  // dispose：每個建出來的幾何與材質恰好釋放一次
  made.length = 0;
  c = mkWeather(false); toStorm(c.w); c.w.dispose();
  const res = made.filter(o => o instanceof FakeGeom || o instanceof FakeMat);
  ok(res.length >= 4 && res.every(o => o.disposed === 1), 'dispose：所有幾何與材質各釋放一次', `${res.length} 個，` + res.map(o => o.disposed).join(','));
}

// ======================= Task 4：NPC 撐傘與走路 =======================
{
  const L4 = window.IslandWeatherLogic;
  const have = !!(L4 && L4.wantUmbrella && L4.rainWalkMode && L4.applyUmbrellas);
  ok(have, 'wantUmbrella／rainWalkMode／applyUmbrellas 已提供');
  if (have) {
    ok(L4.wantUmbrella({ storm: true, outdoor: true }) === true, '雷雨＋室外 → 撐傘');
    ok(L4.wantUmbrella({ storm: true, outdoor: false }) === false, '雷雨＋室內 → 不撐傘');
    ok(L4.wantUmbrella({ storm: false, outdoor: true }) === false, '沒雷雨 → 不撐傘');

    const W = { storm: true, outdoor: true };
    ok(L4.rainWalkMode(W, 'work', true) === 'leaving', '雷雨：在工作站的人離開工作站走路');
    ok(L4.rainWalkMode(W, 'work', false) === 'work', '雷雨：沒有工作站的人不變');
    ok(L4.rainWalkMode(W, 'roam', true) === 'roam', '雷雨：已在走動的人不變');
    ok(L4.rainWalkMode(W, 'leaving', true) === 'leaving', '雷雨：正在離開的人不變');
    ok(L4.rainWalkMode({ storm: true, outdoor: false }, 'work', true) === 'work', '室內：不改模式');
    ok(L4.rainWalkMode({ storm: false, outdoor: true }, 'work', true) === 'work', '沒雷雨：不改模式');

    // applyUmbrellas：每人恰好一把；撤掉時 dispose；空清單不報錯
    let made2 = 0, disposed2 = 0;
    const makeUmbrella = () => { made2++; return { dispose() { disposed2++; }, removeFromParent() { this.gone = true; } }; };
    const chars = [{}, {}, {}];
    L4.applyUmbrellas(chars, true, makeUmbrella);
    L4.applyUmbrellas(chars, true, makeUmbrella);
    ok(made2 === 3 && chars.every(c => c.umbrella), '開傘兩次：每人仍只有一把', `made=${made2}`);
    const umbs = chars.map(c => c.umbrella);
    L4.applyUmbrellas(chars, false, makeUmbrella);
    ok(chars.every(c => !c.umbrella) && disposed2 === 3 && umbs.every(u => u.gone), '收傘：每把都被移除並釋放');
    let threw = false; try { L4.applyUmbrellas([], true, makeUmbrella); L4.applyUmbrellas([], false, makeUmbrella); } catch { threw = true; }
    ok(!threw, '沒有居民時不報錯');
    // 新加入的居民在雷雨中也會拿到傘
    const late = [{}]; L4.applyUmbrellas(late, true, makeUmbrella);
    ok(!!late[0].umbrella, '新居民在雷雨中拿到傘');
  }
}

console.log(bad ? `\n${bad} 項失敗` : '\n全部通過');
process.exit(bad ? 1 : 0);
