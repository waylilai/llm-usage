// 3D 場景新聞看板：純邏輯（輪播、淡入、連結檢查、切行）與接線檢查
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let count = 0;
const check = (name, fn) => { fn(); count++; console.log('✓', name); };
const L = require('./web/island/billboard.js');
const items = n => Array.from({ length: n }, (_, i) => ({ title: 't' + i, link: 'https://n.test/' + i, source: 's', t: i }));

check('safeLink：只開 http／https', () => {
  assert.equal(L.safeLink('https://a.test'), 'https://a.test');
  assert.equal(L.safeLink('http://a.test'), 'http://a.test');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '', undefined, null, ' https://a.test']) assert.equal(L.safeLink(bad), '', String(bad));
});
check('rotator：每 12 秒換一則，循環', () => {
  const r = L.createRotator({}); r.set(items(3), 0);
  assert.deepEqual([0, 12000, 24000, 36000].map(t => r.step(t, false).index), [0, 1, 2, 0]);
});
check('rotator：淡入 600 ms 內 alpha 由 0 到 1 且 changed', () => {
  const r = L.createRotator({}); r.set(items(3), 0); r.step(0, false);
  assert.equal(r.step(12000, false).alpha, 0);
  assert(Math.abs(r.step(12300, false).alpha - 0.5) < 0.01);
  assert.equal(r.step(12600, false).alpha, 1);
  assert.equal(r.step(13000, false).changed, false);
});
check('rotator：holding 時不換則', () => {
  const r = L.createRotator({}); r.set(items(3), 0); r.step(0, false);
  const i = r.step(13000, true).index;
  assert.equal(r.step(30000, true).index, i);
  assert.equal(r.step(30000, true).alpha, 1);
});
check('rotator：清單更新時保留目前那則', () => {
  const r = L.createRotator({}); r.set(items(3), 0); r.step(0, false); r.step(12000, false); r.step(24000, false);
  const before = r.current().link;
  r.set([{ title: 'new', link: 'https://n.test/new', t: 99 }, ...items(3)], 25000);
  assert.equal(r.current().link, before);
});
check('rotator：空清單 current 為 null', () => {
  const r = L.createRotator({}); r.set([], 0);
  assert.equal(r.current(), null);
  assert.equal(r.step(5000, false).index, -1);
});
check('wrapLines：中文切行、超過兩行加 …', () => {
  const m = s => s.length * 10;
  const out = L.wrapLines('一二三四五六七八九十十一', 50, 2, m);
  assert.equal(out.length, 2);
  assert(out[1].endsWith('…'));
  assert(out.every(s => m(s) <= 50));
  assert.deepEqual(L.wrapLines('短', 50, 2, m), ['短']);
});
check('DEMO_ITEMS 沒有連結', () => {
  assert(L.DEMO_ITEMS.length >= 3);
  assert(L.DEMO_ITEMS.every(x => L.safeLink(x.link) === ''));
});
check('常數：12 秒、600 ms、10 分鐘', () => {
  assert.equal(L.INTERVAL, 12000); assert.equal(L.FADE, 600); assert.equal(L.POLL, 300000);
});
check('接線：index.html 載入 billboard.js；island.js 建立、更新、釋放、點擊看板', () => {
  const html = read('web/index.html'), isl = read('web/island/island.js');
  assert(html.includes('island/billboard.js'));
  for (const need of ['buildBillboard', 'city.billboard?.dispose()', 'city?.billboard?.tick(', "u.type === 'billboard'", 'noopener,noreferrer', 'pointerleave']) assert(isl.includes(need), 'island.js 缺 ' + need);
  const bb = read('web/island/billboard.js');
  for (const need of ['window.IslandNews', 'window.buildBillboard', 'CanvasTexture', "'/api/news'", 'needsUpdate']) assert(bb.includes(need), 'billboard.js 缺 ' + need);
});

// 依 index.html 的順序把場景檔載入同一個 window（office-real.js 會沿用 office.js 的欄位）
const sceneWin = {};
for (const f of ['island', 'cafe', 'office', 'office-real', 'market', 'airport', 'park']) vm.runInNewContext(read('web/island/scenes/' + f + '.js'), { window: sceneWin, console });
const KINDS = new Set(['box', 'rbox', 'cyl', 'cone', 'sphere', 'ico', 'dome', 'torus', 'hip', 'prism']);
const GLOWS = new Set([false, undefined, true, 'teal', 'amber', 'orange', 'pink', 'blue', 'red', 'green', 'white', 'violet', 'cyan', 'yellow', 'glass']);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const BILLBOARD_SCENES = ['island', 'cafe', 'office', 'market', 'airport', 'park'];
check('場景看板：有 billboard 欄位，build 只用合法零件，回傳有限數字的螢幕中心', () => {
  const bounds = { min: { x: -6, y: 1.2, z: -5 }, max: { x: 6, y: 3.8, z: 5 } };
  for (const id of BILLBOARD_SCENES) {
    const BB = sceneWin.IslandScenes[id].billboard;
    assert(BB && typeof BB.at === 'function' && typeof BB.build === 'function', id + ' 缺 billboard.at／build');
    assert(BB.screen && BB.screen.w > 0 && BB.screen.h > 0, id + ' screen 尺寸');
    assert(BB.style && /^#/.test(BB.style.bg) && /^#/.test(BB.style.fg) && /^#/.test(BB.style.accent) && BB.style.header, id + ' style');
    const at = BB.at(bounds, 1.55);
    assert([at.x, at.y, at.z].every(fin) && (at.yaw === undefined || fin(at.yaw)), id + ' at 要回傳有限數字');
    const parts = [];
    const P = (B, kind, p, sc, rot, color, glow) => { assert(KINDS.has(kind), id + ' 未知零件 ' + kind); assert(GLOWS.has(glow), id + ' 未知發光 ' + glow); assert(p.every(fin) && sc.every(fin), id + ' 零件數字'); parts.push(kind); };
    const c = BB.build(P, {});
    assert(parts.length >= 6 && parts.length <= 160, id + ' 零件數 ' + parts.length);
    assert(c && [c.x, c.y, c.z].every(fin), id + ' build 要回傳螢幕中心');
  }
});
check('看板放大：螢幕至少 12×6，build 的背板與 screen 同尺寸，裝飾零件跟著寬度分布', () => {
  for (const id of BILLBOARD_SCENES) {
    const BB = sceneWin.IslandScenes[id].billboard, { w, h } = BB.screen;
    assert(w >= 12 && h >= 6, `${id} 螢幕 ${w}×${h} 太小`);
    const parts = [];
    BB.build((B, kind, p, sc) => parts.push({ p, sc }), {});
    assert(parts.some(o => o.sc[0] >= w && o.sc[0] <= w + 1 && o.sc[1] >= h && o.sc[1] <= h + 1), id + ' 沒有框住螢幕的背板或外框');
    const xs = parts.map(o => Math.abs(o.p[0]));
    assert(Math.max(...xs) <= w / 2 + 1.5, id + ' 有零件超出看板太遠');
    assert(Math.max(...xs) >= w * 0.3, id + ' 支柱或裝飾沒有跟著看板變寬');
  }
});
check('總覽鏡頭要把整塊看板框進畫面', () => {
  const bb = read('web/island/billboard.js'), isl = read('web/island/island.js');
  assert(/box:\s*new T\.Box3\(\)/.test(bb) || /box = new T\.Box3\(\)/.test(bb), 'billboard.js 要回傳看板範圍 box');
  assert(isl.includes('view.union(billboard.box)'), 'island.js 要把看板範圍併進 view');
  assert(isl.includes('area = city?.view || city?.bounds'), 'overview 預設要框 city.view');
});
check('看板標題改成即時熱門新聞，不再寫 AI／科技', () => {
  for (const id of BILLBOARD_SCENES) {
    const h = sceneWin.IslandScenes[id].billboard.style.header;
    assert(h.includes('即時熱門'), id + ' 標題：' + h);
    assert(!/AI|科技/.test(h), id + ' 標題仍寫 AI／科技：' + h);
  }
});
check('六個場景的看板配色互不相同', () => {
  const keys = BILLBOARD_SCENES.map(id => JSON.stringify(sceneWin.IslandScenes[id].billboard.style));
  assert.equal(new Set(keys).size, keys.length);
});
console.log(`\n新聞看板：${count} 項檢查通過`);
