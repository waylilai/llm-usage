// 會動的場景部件：摩天輪、遊樂設施、客機與小火車都要接上動畫，而且不能退回「跟著螢幕更新率全速重畫」
const fs = require('fs'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let n = 0; const check = (t, f) => { f(); n++; console.log('✓', t); };
const island = read('web/island/island.js'), garden = read('web/island/garden.js'), park = read('web/island/scenes/park.js');
check('零件工具提供 P.moving，且主迴圈每幀推動', () => {
  assert(island.includes('put.moving = ') && /tickMovers\(time, dt\)/.test(island) && island.includes('pruneMovers();'));
});
check('遊樂園：摩天輪、座艙、旋轉設施、跳樓機、雲霄飛車都有動畫', () => {
  assert(park.includes('wheel(Q, I, H, R, speed)') && park.includes('-t * speed') && park.includes('drop(t)') && park.includes('trackY(u)'));
});
check('機場：客機航線含停等、起飛與著陸；地景把 makeKit 傳進去', () => {
  assert(garden.includes('function addAirliners') && garden.includes('planes.tick(time)') && island.includes('sceneId,makeKit)'));
});
check('效能：依時間限制更新率；環境光遮蔽沿用深度圖，不重畫場景；優先使用獨立顯示卡', () => {
  assert(island.includes('function frameWait()') && island.includes('gtaoPass.setGBuffer(') && island.includes("powerPreference: 'high-performance'"));
});
console.log('場景動態：' + n + ' 項檢查通過');
