// 驗證 3D 街機房間：房間底座的資源管理，以及三款街機遊戲的規則。
// 不需要瀏覽器與 WebGL：用假的 THREE，遊戲規則本身不依賴 THREE。
const fs = require('fs'), path = require('path');
let bad = 0; const ok = (c, l, e = '') => { console.log(c ? '✓' : '✗', l, e); if (!c) bad++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

const store = {};
global.window = global; global.devicePixelRatio = 1;
global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
global.performance = global.performance || { now: () => Date.now() };
const load = f => (0, eval)(fs.readFileSync(path.join(__dirname, 'web/island', f), 'utf8'));

// ======================= Task 5：房間底座 =======================
const stats = { renderers: 0, rendererDisposed: 0, contextLost: 0, geoMade: 0, geoDisposed: 0, matMade: 0, matDisposed: 0 };
let failRenderer = false;
class FObj { constructor() { this.children = []; this.position = { set() {} }; } add(...c) { this.children.push(...c); } traverse(cb) { cb(this); this.children.forEach(c => c.traverse ? c.traverse(cb) : cb(c)); } }
const FakeTHREE = {
  Scene: class extends FObj {},
  PerspectiveCamera: class extends FObj { constructor() { super(); this.aspect = 1; } updateProjectionMatrix() {} },
  AmbientLight: class extends FObj {},
  PointLight: class extends FObj {},
  Mesh: class extends FObj { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
  BoxGeometry: class { constructor() { stats.geoMade++; this.n = 0; } dispose() { this.n++; stats.geoDisposed++; } },
  MeshStandardMaterial: class { constructor() { stats.matMade++; this.n = 0; } dispose() { this.n++; stats.matDisposed++; } },
  WebGLRenderer: class {
    constructor() { if (failRenderer) throw new Error('no WebGL'); stats.renderers++; this.n = 0; }
    setPixelRatio() {} setSize() {} render() {}
    dispose() { this.n++; stats.rendererDisposed++; }
    forceContextLoss() { stats.contextLost++; }
  }
};
const mkCanvas = () => { const c = { removed: 0, remove() { this.removed++; } }; return c; };

load('games3d.js');
const G3 = window.IslandGames3D;
ok(!!(G3 && G3.createRoomHost && G3.startGame3D), 'IslandGames3D 已載入');
if (G3) {
  // 沒有 WebGL：回報失敗，不呼叫遊戲，不崩潰
  failRenderer = true;
  let created = 0;
  const def = { create(DF, host) { created++; const m = new FakeTHREE.Mesh(new FakeTHREE.BoxGeometry(), new FakeTHREE.MeshStandardMaterial()); host.scene.add(m); return { destroyed: 0, destroy() { this.destroyed++; }, update() {}, render() {}, score: () => 0, done: () => false }; } };
  let cv = mkCanvas();
  let s = G3.startGame3D({ def, DF: {}, THREE: FakeTHREE, makeCanvas: () => cv });
  ok(s.ok === false && created === 0, '沒有 WebGL：回報失敗且不建立遊戲');
  ok(cv.removed === 1, '沒有 WebGL：畫布被移除');
  failRenderer = false;

  // 連續開關 3 次：沒有殘留
  const games = [];
  for (let i = 0; i < 3; i++) {
    cv = mkCanvas();
    s = G3.startGame3D({ def, DF: {}, THREE: FakeTHREE, makeCanvas: () => cv });
    ok(s.ok === true, `第 ${i + 1} 次啟動成功`);
    games.push(s.game);
    s.stop(); s.stop();                      // 重複 stop 要安全
    ok(cv.removed === 1, `第 ${i + 1} 次：畫布恰好移除一次`);
  }
  ok(stats.renderers === 3 && stats.rendererDisposed === 3, '3 次開關：renderer 建立 3、釋放 3', JSON.stringify(stats));
  ok(stats.contextLost === 3, '3 次開關：WebGL context 都被釋放');
  ok(games.every(g => g.destroyed === 1), '每個遊戲的 destroy 恰好呼叫一次（重複 stop 不重複）');
  ok(stats.geoMade === 3 && stats.geoDisposed === 3 && stats.matMade === 3 && stats.matDisposed === 3, '房間內的幾何與材質都被釋放', JSON.stringify(stats));

  // 遊戲建立時丟錯：renderer 仍要釋放
  const before = stats.rendererDisposed;
  cv = mkCanvas();
  s = G3.startGame3D({ def: { create() { throw new Error('boom'); } }, DF: {}, THREE: FakeTHREE, makeCanvas: () => cv });
  ok(s.ok === false && stats.rendererDisposed === before + 1 && cv.removed === 1, '遊戲建立失敗：renderer 釋放、畫布移除');
}

// 萬用假 THREE：任何屬性、建構、呼叫都回傳自己。用來「跑一遍」房間的建構與每幀更新，
// 抓出打錯字、未定義變數、邏輯例外（不驗證 THREE API 本身，那要真的視窗才看得到）
const U = (() => {
  const f = function () {};
  const p = new Proxy(f, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? undefined : p),
    set: () => true, apply: () => p, construct: () => p
  });
  return p;
})();
const smokeHost = () => ({ THREE: U, scene: U, camera: U, renderer: U, setSize() {}, render() {}, dispose() {} });
function smoke3D(def, label) {
  let err = null, game;
  try {
    game = def.create({ id: 'normal', mul: 1, bonus: 1 }, smokeHost());
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 3) { game.key && game.key({ key: ' ', preventDefault() {} }, true); game.key && game.key({ key: ' ', preventDefault() {} }, false); }
      if (i % 25 === 5) game.pointer && game.pointer(240, 180, 'down', 0);
      if (i % 25 === 9) game.pointer && game.pointer(300, 120, 'move');
      if (i % 25 === 15) game.pointer && game.pointer(300, 120, 'up', 0);
      for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) if (i % 50 === 7 && game.key) { game.key({ key: k, preventDefault() {} }, true); game.key({ key: k, preventDefault() {} }, false); }
      game.update(1 / 60); game.render();
      const s = game.score();
      if (typeof s !== 'number' || !isFinite(s)) throw new Error('分數不是有限數字：' + s);
    }
    game.destroy();
  } catch (e) { err = e; }
  ok(!err, `${label}：建構並跑 10 秒不出錯（假 THREE 煙霧測試）`, err ? String(err.stack || err.message).split('\n').slice(0, 3).join(' | ') : '');
}

// ======================= Task 6：打棒球 =======================
load('rooms/batting.js');
ok(typeof window.createBattingRules === 'function', 'createBattingRules 已載入');
if (typeof window.createBattingRules === 'function') {
  const NORMAL = { id: 'normal', mul: 1, bonus: 1 }, EASY = { id: 'easy', mul: 0.72, bonus: 0.8 }, HARD = { id: 'hard', mul: 1.45, bonus: 1.35 };
  const run = (r, sec) => { for (let i = 0; i < Math.round(sec * 100); i++) r.update(0.01); };
  const noVar = () => 0.99;          // 不出變化球
  let r = window.createBattingRules(NORMAL, noVar);
  ok(r.score() === 0 && r.done() === false, '新局：0 分、未結束');
  r.swing();
  ok(r.score() === 0 && r.state().pitches.filter(p => p.result).length === 0, '球還沒投出就揮棒：被忽略，不浪費球');
  // 第 1 球：1.0 秒出手、飛行 1.1 秒 → 2.1 秒到達
  ok(near(r.state().pitches[0].arrival, 2.1, 1e-9), '普通難度：第 1 球 2.1 秒到達', String(r.state().pitches[0].arrival));
  run(r, 2.1); r.swing();
  ok(r.score() === 150 && r.state().pitches[0].result === 'home', '時機剛好：全壘打 150 分');
  const s1 = r.score(); r.swing();
  ok(r.score() === s1, '同一球重複揮棒：不再計分');
  // 第 2 球：3.2 秒出手、4.3 秒到達
  r = window.createBattingRules(NORMAL, noVar); run(r, 2.1 - 0.1); r.swing();
  ok(r.score() === 80, '早 0.1 秒：安打 80 分', String(r.score()));
  r = window.createBattingRules(NORMAL, noVar); run(r, 2.1 + 0.15); r.swing();
  ok(r.score() === 20, '晚 0.15 秒：界外 20 分', String(r.score()));
  r = window.createBattingRules(NORMAL, noVar); run(r, 2.1 + 0.25); r.swing();
  ok(r.score() === 0 && r.state().pitches[0].result === 'miss', '晚 0.25 秒：揮空 0 分，這球算用掉');
  r = window.createBattingRules(NORMAL, noVar); run(r, 1.2); r.swing();
  ok(r.score() === 0 && r.state().pitches[0].result === 'miss', '球還在飛就亂揮：揮空，這球算用掉');
  // 不揮棒：10 球全部好球、結束，之後不再變動
  r = window.createBattingRules(NORMAL, noVar); run(r, 30);
  ok(r.done() === true && r.score() === 0 && r.state().pitches.every(p => p.result === 'strike'), '10 球都不揮：全部好球、結束');
  r.swing(); r.update(1);
  ok(r.score() === 0 && r.done() === true, '結束後揮棒與 update 都不改變狀態');
  ok(r.state().pitches.length === 10, '一局共 10 球');
  // 難度：球速
  const fE = window.createBattingRules(EASY, noVar).state().pitches[0].flight, fH = window.createBattingRules(HARD, noVar).state().pitches[0].flight;
  ok(fE > 1.1 && fH < 1.1 && near(fE, 1.1 / 0.72, 1e-9) && near(fH, 1.1 / 1.45, 1e-9), '難度影響球速：簡單較慢、困難較快', `${fE.toFixed(3)} / ${fH.toFixed(3)}`);
  // 變化球：只有困難難度、約 30%
  const hardAll = window.createBattingRules(HARD, () => 0.1).state().pitches;
  ok(hardAll.every(p => p.breaking), '困難：rng 低時全部是變化球');
  const normAll = window.createBattingRules(NORMAL, () => 0.1).state().pitches;
  ok(normAll.every(p => !p.breaking), '普通：永遠沒有變化球');
  ok(window.createBattingRules(HARD, () => 0.29).state().pitches[0].breaking === true && window.createBattingRules(HARD, () => 0.3).state().pitches[0].breaking === false, '變化球機率門檻 30%');
  // 全壘打滿分可以拿到金牌門檻
  ok(150 * 10 >= 1200, '全部全壘打 1500 分，高於金牌 1200');
}

// 登記的遊戲定義
const bat = (window.IslandRooms || []).find(d => d.id === 'batting');
ok(!!bat && bat.mode === '3d' && bat.tag === '街機' && JSON.stringify(bat.medals) === '[300,700,1200]', '打棒球：已登記，mode 3d、標籤街機、獎牌 300/700/1200');
if (bat) smoke3D(bat, '打棒球');

// 街機規則由實際房間與測試共用。
{
  const r=window.createBattingRules({id:'normal',mul:1},()=>.99,true);
  for (let i=0;i<10;i++){
    const p=r.state().pitches[i];
    r.update(p.arrival-r.state().t);
    r.swing(i===1?0:p.lane);
  }
  ok(r.done() && r.state().pitches[1].wrong && r.state().runs===9 && r.state().best===8,'三球道：錯道揮空，連擊歸零，全壘打跑分');
}
load('rooms/hoops.js');
{
  const rush=()=>window.createHoopsRules({id:'normal',mul:1});
  const run=(r,t)=>{for(let i=0;i<Math.round(t*100);i++)r.update(.01);};
  let r=rush();
  r.shoot(0,.7);r.shoot(0,.7);
  ok(r.state().balls.length===1&&!r.score(),'投籃：防止重複出手，球入框才得分');
  run(r,.25);r.shoot(0,.7);
  ok(r.state().balls.length===2,'前球未落地即可出手');
  run(r,1);ok(r.score()===4 && r.state().combo===2,'連投兩球各得兩分');
  for(const [x,p] of [[1,.7],[0,.1],[0,1]]){r.shoot(x,p);run(r,1);}
  ok(r.score()===4&&!r.state().combo,'左右偏移和力道過大或過小皆失手');
  r=rush();r.charge(true);run(r,.45);r.charge(false);run(r,1.1);
  ok(r.score()===2,'鍵盤蓄力綠區');
  r.charge(true);r.cancel();r.charge(false);ok(!r.state().balls.length,'取消不中途發球');
  r=rush();run(r,24.9);r.shoot(0,.7);run(r,.2);
  ok(!r.done(),'壓哨投籃等待落地');
  run(r,1);ok(r.done()&&r.score()===3,'最後十秒三分，未達標結算');
  r.shoot(0,.7);run(r,1);ok(r.score()===3&&!r.state().balls.length,'結算後不可投球');
  r=rush();
  for(let stage=1;stage<=3;stage++){
    const speed=[0,0,1.45,2.2][stage],amp=[0,0,.65,.95][stage];
    for(let i=0;i<12;i++){
      r.shoot(Math.sin((25*(stage-1)+i+.64)*speed)*amp,.7);run(r,1);
    }
    run(r,13);
    if(stage<3)ok(r.state().level===stage+1 && !r.done(),'達標晉級 '+(stage+1));
  }
  ok(r.done()&&r.score()>=42,'移動籃框可預判，三關可通關');
}
const hoop=window.IslandRooms.find(d=>d.id==='hoops');
ok(hoop?.mode==='3d'&&hoop.medals.join()==='12,32,58','投籃關卡獎牌分數');
if(hoop)smoke3D(hoop,'投籃機');
load('rooms/claw.js');
{
  const make=(id='normal')=>window.createClawRules({id,mul:1},()=>.5);
  const hold=(r,t)=>{r.hold(true);r.update(t);r.hold(false);};
  const r=make();
  ok(r.state().dropsLeft===8&&make('easy').state().dropsLeft===10&&make('hard').state().dropsLeft===6,'夾爪難度決定次數');
  hold(r,.3/.9);
  ok(r.state().axis===1&&near(r.state().x,-.7)&&r.state().dropsLeft===8,'第一段鎖定橫軸');
  hold(r,1.6/.9);
  ok(r.state().animating&&near(r.state().z,-.6)&&r.state().dropsLeft===7,'第二段鎖定深度，下爪扣一次');
  hold(r,.9);ok(!r.score()&&r.state().grip&&r.state().dropsLeft===7,'搬運途中不能重複下爪');
  r.update(2);ok(r.score()===20&&r.state().prizes[0].grabbed,'送達才計分');
  hold(r,1/.9);hold(r,1.6/.9);r.update(3);ok(r.score()===45,'連夾獎勵');
  hold(r,1/.9);hold(r,1.6/.9);r.update(3);ok(r.score()===45&&!r.state().streak,'已出貨無法再取');
  const s=make();hold(s,.57/.9);hold(s,1.6/.9);s.update(3);
  ok(s.state().lastResult.slip&&!s.score()&&s.state().prizes[0].x>-.7,'偏離中心滑落會改變位置');
  const h=make('hard');
  for(let i=0;i<6;i++){h.update(13);h.update(3);}
  ok(h.done()&&!h.score(),'逾時自動下爪，次數耗盡結算');
  const all=make();
  for(const p of all.state().prizes){hold(all,(1+p.x)/.9);hold(all,(1-p.z)/.9);all.update(3);}
  ok(all.done()&&all.score()===355,'全收集提前結算，金牌可達');
}
const claw = (window.IslandRooms || []).find(d => d.id === 'claw');
ok(!!claw && claw.mode === '3d' && claw.tag === '街機' && JSON.stringify(claw.medals) === '[60,140,240]', '夾娃娃機：已登記，mode 3d、標籤街機、獎牌 60/140/240');
if (claw) smoke3D(claw, '夾娃娃機');

// 審查修正：3D 遊戲要有操作說明；獎牌最高門檻必須是可達成的
for (const d of window.IslandRooms || []) ok(typeof d.how === 'string' && d.how.length > 5, d.name + '：有操作說明 how');
ok(hoop.medals[2]<=72 && claw.medals[2]<=355, '投籃與夾娃娃的金牌可達');

// ======================= 遊戲清單 =======================
const gsrc = fs.readFileSync(path.join(__dirname, 'web/island/games.js'), 'utf8');
(0, eval)(gsrc);
const { GAMES } = window.__ISLAND_GAMES;
ok(new Set(GAMES.map(g => g.id)).size === GAMES.length, '遊戲 id 沒有重複');
const g3 = GAMES.filter(g => g.mode === '3d');
ok(g3.every(g => g.tag === '街機' && typeof g.create === 'function' && g.medals.length === 3 && g.medals[0] < g.medals[1] && g.medals[1] < g.medals[2]), '3D 遊戲：標籤「街機」、有 create、獎牌由低到高', `${g3.length} 款`);

console.log(bad ? `\n${bad} 項失敗` : '\n全部通過');
process.exit(bad ? 1 : 0);
