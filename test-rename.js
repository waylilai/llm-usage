// 顯示名稱改為「AI監控中心」：畫面上看得到的字串不可再出現舊名稱。
// 註解、資料夾路徑（%APPDATA%\LLM 能量站）與 productName 刻意保留，不在檢查範圍。
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const OLD = /LLM ?能量站/;
// 略過整行註解（// 開頭）與行尾註解（空白後的 //），只看程式碼裡的字串
const code = (s) => s.split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/\s.*$/, '')).join('\n');

console.log('顯示名稱');
for (const f of ['web/island/island.js', 'web/island/scenes/island.js', 'web/replay.js']) {
  check(`${f} 畫面字串不含舊名稱`, () => {
    const hit = code(read(f)).split(/\r?\n/).find((l) => OLD.test(l));
    assert.equal(hit, undefined, hit);
  });
}
for (const f of ['web/office-lab.html', 'web/replay.html', 'widget/index.html', 'widget/accounts.html', 'widget/monitors.html', 'widget/settings.html']) {
  check(`${f} 不含舊名稱`, () => {
    const hit = read(f).split(/\r?\n/).find((l) => OLD.test(l));
    assert.equal(hit, undefined, hit);
  });
}
check('浮島場景中央名牌是 AI監控中心', () => {
  assert.match(read('web/island/scenes/island.js'), /name: '<i>⚡<\/i>AI監控中心'/);
});

console.log(`\n${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
