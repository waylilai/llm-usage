// 驗證小遊戲的規則本身沒有壞掉：不需要瀏覽器，用假的畫布把每一款實際跑一輪。
// 重點檢查「玩得完嗎」這類看畫面看不出來的問題（關卡無解、牌排到畫布外…）。
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'web/island/games.js'), 'utf8').replace(/\r\n/g, '\n');
let bad = 0; const ok = (c, l, e = '') => { console.log(c ? '✓' : '✗', l, e); if (!c) bad++; };

// 假的瀏覽器環境
const store = {};
global.window = global; global.devicePixelRatio = 1;
global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
global.performance = global.performance || { now: () => Date.now() };
eval(src);
const { GAMES: ALL_GAMES, DIFFS, W, H } = global.__ISLAND_GAMES;
const GAMES = ALL_GAMES.filter(g => g.mode !== '3d');   // 3D 街機的規則另由 test-arcade.js 驗證

// 記錄畫了什麼、畫在哪裡
function fakeCtx() {
  const calls = [];
  const g = new Proxy({}, { get: (_, k) => k === '__calls' ? calls
    : k === 'createLinearGradient' ? () => ({ addColorStop() {} })
    : k === 'measureText' ? () => ({ width: 10 })
    : (...a) => { calls.push([k, a]); }, set: () => true });
  return g;
}
const paintSrc = src.match(/function paint\(g\) \{[\s\S]*?\n  \}\n/)[0];
const C = eval('(' + src.match(/const C = (\{[\s\S]*?\});/)[1] + ')');
const paint = eval('(function(){ const W=' + W + ',H=' + H + '; ' + paintSrc + ' return paint; })()');

ok(GAMES.length === 16, '2D 遊戲數量', GAMES.length + ' 款');
ok(new Set(ALL_GAMES.map(g => g.id)).size === ALL_GAMES.length, '遊戲 id 沒有重複');

for (const def of GAMES) {
  ok(Array.isArray(def.medals) && def.medals.length === 3 && def.medals[0] < def.medals[1] && def.medals[1] < def.medals[2],
    `${def.name}：獎牌門檻由低到高`, JSON.stringify(def.medals));
  for (const D of DIFFS) {
    let err = null, outOfBounds = 0;
    try {
      const game = def.create(D);
      const g = fakeCtx(), p = paint(g);
      for (let i = 0; i < 240; i++) {                       // 跑 4 秒，中間塞一些操作
        if (i % 30 === 5 && game.pointer) game.pointer(W * ((i * 37) % 100) / 100, H * (0.3 + ((i * 13) % 50) / 100), 'down', 0);
        if (i % 40 === 9 && game.key) for (const key of ['ArrowRight', 'ArrowDown', 'd', ' ']) {
          game.key({ key, preventDefault() {} }, true); game.key({ key, preventDefault() {} }, false);
        }
        game.update(1 / 60); game.draw(p, g);
        const s = game.score();
        if (typeof s !== 'number' || !isFinite(s)) throw new Error('分數不是數字：' + s);
      }
      // 所有矩形都要在畫布範圍內（允許飛行中的物件稍微出界）
      for (const [k, a] of g.__calls) if (k === 'roundRect') {
        const [x, y, w, h] = a;
        if (x < -40 || y < -40 || x + w > W + 40 || y + h > H + 40) outOfBounds++;
      }
    } catch (e) { err = e; }
    ok(!err, `${def.name}／${D.name}：跑 4 秒不出錯`, err ? String(err.message) : '');
    if (!['brick', 'packet', 'rhythm', 'stack'].includes(def.id))   // 這幾款本來就有東西飛進飛出
      ok(outOfBounds === 0, `${def.name}／${D.name}：沒有畫到畫布外`, outOfBounds ? outOfBounds + ' 個矩形出界' : '');
  }
}

// ---- 推箱子：每一關都要有解，而且金牌門檻不能超過關卡數 ----
const LV = eval(src.match(/const LV = (\[[\s\S]*?\n      \]);/)[1]);
function solve(rows) {
  const g = rows.map(r => r.split('')); let px, py; const boxes = [], goals = [];
  g.forEach((r, y) => r.forEach((c, x) => { if (c === '@') { px = x; py = y; } if (c === '$' || c === '*') boxes.push(x + ',' + y); if (c === '.' || c === '*') goals.push(x + ',' + y); }));
  if (px === undefined || boxes.length !== goals.length) return -1;
  const wall = (x, y) => !g[y] || g[y][x] === undefined || g[y][x] === '#';
  const key = (x, y, b) => x + ',' + y + '|' + [...b].sort().join(';');
  const seen = new Set([key(px, py, boxes)]); let q = [[px, py, boxes, 0]];
  while (q.length) {
    const nq = [];
    for (const [x, y, b, d] of q) {
      if (b.every(k => goals.includes(k))) return d;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (wall(nx, ny)) continue;
        let nb = b; const bk = nx + ',' + ny;
        if (b.includes(bk)) { const bx = nx + dx, by = ny + dy; if (wall(bx, by) || b.includes(bx + ',' + by)) continue; nb = b.map(k => k === bk ? bx + ',' + by : k); }
        const k = key(nx, ny, nb); if (seen.has(k)) continue; seen.add(k); nq.push([nx, ny, nb, d + 1]);
      }
    }
    q = nq; if (seen.size > 2e6) return -1;
  }
  return -1;
}
LV.forEach((l, i) => { const n = solve(l); ok(n > 0, `搬運機櫃第 ${i + 1} 關有解`, n > 0 ? `最少 ${n} 步` : '無解'); });
const soko = GAMES.find(g => g.id === 'sokoban');
ok(soko.medals[2] <= LV.length, '搬運機櫃金牌門檻不超過關卡數', `金牌 ${soko.medals[2]} 關／共 ${LV.length} 關`);

// ---- 服務配對：每個難度的每一張牌都點得到、全部配完會結束 ----
for (const D of DIFFS) {
  const game = GAMES.find(g => g.id === 'memory').create(D);
  const g = fakeCtx(), p = paint(g);
  game.draw(p, g);
  const cards = g.__calls.filter(([k, a]) => k === 'roundRect' && a[2] < 110 && a[3] < 80 && a[1] >= 60);
  const inside = cards.every(([, a]) => a[0] >= 0 && a[1] >= 0 && a[0] + a[2] <= W && a[1] + a[3] <= H);
  ok(inside, `服務配對／${D.name}：${cards.length} 張牌都在畫布內`);
  // 把每一對牌都點過；單輪可能因為前一張還翻著而漏掉某一對，所以多跑幾輪直到配完
  const centres = cards.map(([, a]) => [a[0] + a[2] / 2, a[1] + a[3] / 2]);
  for (let pass = 0; pass < 8 && !game.done(); pass++)
    for (let i = 0; i < centres.length && !game.done(); i++) for (let j = i + 1; j < centres.length && !game.done(); j++) {
      game.pointer(...centres[i], 'down', 0); game.pointer(...centres[j], 'down', 0);
      for (let k = 0; k < 60; k++) game.update(1 / 60);
    }
  ok(game.done(), `服務配對／${D.name}：可以全部配完`);
}

console.log('\ngames 問題數：', bad);
process.exit(bad ? 1 : 0);
