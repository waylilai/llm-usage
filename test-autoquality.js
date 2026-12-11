// 驗證自動畫質的升降檔判斷：餵進各種幀時間，確認會收斂到正確解析度且不把閒置當卡頓
const fs=require('fs');
const src=fs.readFileSync(require('path').join(__dirname,'web/island/island.js'),'utf8');
// 取出 autoQuality 的 IIFE 原始碼
const i=src.indexOf('const autoQuality = (() => {');
let d=0,k=src.indexOf('(',i+'const autoQuality = '.length-1);
for(let j=k;j<src.length;j++){if(src[j]==='(')d++;else if(src[j]===')'){d--;if(!d){k=j;break;}}}
const body=src.slice(src.indexOf('(()',i), k+1);

function run(label, frameMs, startPR=2){
  let pixelRatio=startPR, applied=[], now=0;
  const PR_MIN=1, PR_MAX=2.5, prCap=2.5;   // prCap：畫質預設給的上限，測試裡放到最寬
  const renderer={setPixelRatio:v=>{}}, composer={setPixelRatio:v=>{}}, perf={ms:0,pr:0};
  const resize=()=>{};
  global.performance={now:()=>now};
  const aq=eval(body+'()');
  for(let f=1;f<=400;f++){
    now+= typeof frameMs==='function'?frameMs(f,pixelRatio):frameMs;
    const before=pixelRatio;
    aq(f);
    if(pixelRatio!==before) applied.push(f+'幀:'+before+'→'+pixelRatio);
  }
  console.log(label.padEnd(34), '最終 pixelRatio =', pixelRatio, applied.length?('  變更: '+applied.join('  ')):'  （未變更）');
  return pixelRatio;
}

// 每幀毫秒數依解析度縮放，模擬真實情況：解析度越高越慢
const scaled = base => (f,pr) => base*pr*pr/4;

console.log('門檻：連續 10 幀平均 >24ms 立刻降一檔；<10ms 且連續三次才升一檔\n');
// scaled(x) = 在 2 倍解析度下每幀 x 毫秒，解析度降低時依面積等比變快
run('很慢：2倍時 320ms/幀', scaled(320));
run('偏慢：2倍時 40ms/幀', scaled(40));
run('剛好：2倍時 24ms/幀（不該動）', scaled(24));
run('很快：2倍時 8ms/幀（該升檔）', scaled(8));
run('從 1.0 起步、機器很快（該爬上去）', scaled(4), 1);
run('固定 20ms/幀（不該動）', 20);
console.log();
// 不連續的情況
(function gap(){
  let pixelRatio=2,now=0; const PR_MIN=1,PR_MAX=2.5,prCap=2.5;
  const renderer={setPixelRatio:()=>{}},composer={setPixelRatio:()=>{}},resize=()=>{},perf={ms:0,pr:0};
  global.performance={now:()=>now};
  const aq=eval(body+'()');
  // 每次只畫 1 幀，中間隔很久（閒置）—— 不該被當成卡頓
  for(let f=1;f<=400;f+=7){ now+=6000; aq(f); }
  console.log('閒置：每隔 6 秒才畫 1 幀'.padEnd(34),'最終 pixelRatio =',pixelRatio, pixelRatio===2?'  ✓ 正確地沒把閒置當卡頓':'  ★誤判');
})();
