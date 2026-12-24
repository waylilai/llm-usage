// 驗證自動畫質的升降檔判斷：餵進各種幀間隔，確認會收斂到正確解析度，且不把停頓、閒置、載入當成卡頓
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(require('path').join(__dirname, 'web/island/island.js'), 'utf8');
const i = src.indexOf('const autoQuality = (() => {');
let d = 0, k = src.indexOf('(', i + 'const autoQuality = '.length - 1);
for (let j = k; j < src.length; j++) { if (src[j] === '(') d++; else if (src[j] === ')') { d--; if (!d) { k = j; break; } } }
const body = src.slice(src.indexOf('(()', i), k + 1);

function run(label, frameMs, { start = 2, frames = 1500, active = false, focus = true, warm = 0 } = {}) {
  let pixelRatio = start, changes = 0, now = 5000, lastActive = 0;
  const PR_MIN = 1, PR_MAX = 2.5, prCap = 2.5, warmUntil = warm;
  const renderer = { setPixelRatio() {} }, composer = { setPixelRatio() {} }, perf = {}, resize = () => {};
  const document = { hasFocus: () => focus }, performance = { now: () => now };
  const aq = eval(body + '()');
  for (let f = 0; f < frames; f++) {
    const gap = typeof frameMs === 'function' ? frameMs(f, pixelRatio) : frameMs, before = pixelRatio;
    now += gap; lastActive = active ? now : now - 5000;
    aq(gap, 2);
    if (before !== pixelRatio) changes++;
  }
  console.log('✓', label, '→', pixelRatio + '（換檔 ' + changes + ' 次）');
  return { pr: pixelRatio, changes };
}
const scaled = base => (f, pr) => Math.max(16.7, base * pr * pr / 4);     // 解析度越高越慢，最快 60fps
assert.equal(run('很慢：降到最低', scaled(320)).pr, 1);
const slow = run('偏慢：降檔後穩定，不來回跳', scaled(40)); assert(slow.pr < 2 && slow.changes <= 3);
assert.equal(run('很順：升到上限', scaled(8), { start: 1 }).pr, 2.5);
assert.equal(run('操作中很順：不升檔，避免換解析度的停頓', scaled(8), { start: 1, active: true }).pr, 1);
assert.equal(run('20ms 左右：不動', 20).changes, 0);
assert.equal(run('失焦時本來就是 30fps：不算卡', 33, { focus: false }).changes, 0);
assert.equal(run('單次長停頓：不算卡', f => f % 40 ? 16.7 : 900, { start: 2.5 }).changes, 0);
assert.equal(run('剛載入場景：不算卡', 60, { warm: 1e9 }).changes, 0);
console.log('自動畫質：8 項檢查通過');
