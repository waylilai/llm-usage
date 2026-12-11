const vm = require('vm');
const P = require('./providers.js');
const T = P.TYPES;

// 模擬帳號：每種類型都給齊欄位
const acct = t => ({ id:'x', name:'t', type:t,
  options: Object.fromEntries((T[t].fields||[]).map(f=>[f.key, f.key==='url'?'https://example.com/usage':'test'])) });

let bad = 0;
console.log('【測試一】注入網頁的程式碼是否自給自足（不可引用模組層變數）');
for (const [k, t] of Object.entries(T)) {
  if (!t.page) { console.log('  -', k.padEnd(18), '不走網頁注入，略過'); continue; }
  const code = t.page(acct(k));
  // 只給瀏覽器會有的全域，其他一律沒有 → 引用到模組層變數就會 ReferenceError
  const sandbox = {
    fetch: async () => ({ ok:true, status:200, json: async()=>[], text: async()=>'' }),
    location: { href:'https://example.com/usage' },
    document: { title:'t', body:{ innerText:'額度\n已使用 10%\n3 小時後重置' }, querySelectorAll:()=>[] },
    setTimeout, clearTimeout, Date, JSON, Math, console, URL, Promise, Error, parseFloat, parseInt, Object, Array, String, Number, RegExp, Set, Map, isFinite, isNaN
  };
  try {
    const r = vm.runInNewContext(code, sandbox, { timeout: 15000 });
    // page() 的尾巴有 .catch(...)，所以不會 reject，錯誤會變成 { __error }
    Promise.resolve(r).then(v => {
      const err = v && v.__error;
      const isRef = err && /is not defined/.test(err);
      console.log(' ', (isRef?'✗':'✓'), k.padEnd(18), isRef ? '★引用到外部變數：'+err : (err ? '執行到預期錯誤：'+err : '正常回傳'));
      if (isRef) bad++;
    });
  } catch (e) {
    console.log('  ✗', k.padEnd(18), '★語法或立即錯誤：', e.message); bad++;
  }
}

setTimeout(() => {
  console.log('\n【測試二】parse() 餵爛資料是否會爆（null / 空物件 / 字串 / 陣列 / 數字）');
  const junk = [null, undefined, {}, [], '', 'not json', 0, {usage:null}, {usage:{}}, {rate_limit:null}];
  for (const [k, t] of Object.entries(T)) {
    if (!t.parse) { console.log('  -', k.padEnd(18), '無 parse，略過'); continue; }
    const fails = [];
    for (const j of junk) {
      try {
        const r = t.parse(j, acct(k));
        if (r !== undefined && !Array.isArray(r)) fails.push(JSON.stringify(j)+' → 不是陣列('+typeof r+')');
      } catch (e) { fails.push(JSON.stringify(j)+' → 丟出 '+e.message); }
    }
    console.log(' ', (fails.length?'✗':'✓'), k.padEnd(18), fails.length ? '★'+fails.join('；') : '全部安全');
    if (fails.length) bad++;
  }
  console.log('\n問題數：', bad);
}, 2000);
