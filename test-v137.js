// v1.37 修正的回歸測試（總 PM 相關的檢查已隨總 PM 功能移除）：除錯紀錄預設關閉
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };

(async () => {
  await check('收合除錯紀錄預設關閉，開啟時寫在使用者資料夾', () => {
    const src = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    assert.match(src, /const DOCK_TRACE_ON = process\.env\?\.LLM_DOCK_TRACE === '1'/);
    assert.match(src, /if \(!DOCK_TRACE_ON\) return;/);
    assert.doesNotMatch(src, /path\.join\(__dirname, 'dock-trace\.log'\)/);
  });

  console.log(`v1.37 修正：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; });
