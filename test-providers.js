const vm = require('vm');
const fs = require('fs');
const os = require('os');
const path = require('path');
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
  // 【測試三】Gemini 文字 fallback、HTML/GraphQL 解析、0~1 小數制、重置時間與 Gemini CLI
  const assert = (cond, msg) => {
    if (!cond) { console.log('  ✗', msg); bad++; }
    else console.log('  ✓', msg);
  };
  const gLines = T.gemini.parse({ lines: ['5 小時額度', '已使用 35%', '2 小時後重置'] });
  assert(gLines.length === 1 && gLines[0].used === 35 && !!gLines[0].resetAt, 'gemini             文字 fallback 解析正常');

  // 相鄰行「80%」+「剩餘」不得反算成已用 80%，且需解析中文絕對時間
  const fixedNow = new Date(2026, 11, 18, 10, 0, 0).getTime(); // 2026-12-18 10:00
  const gSplit = P.parseScrapedLines(['5 小時額度', '80%', '剩餘', '將於 下午 4:30 重置', '每週額度', '已使用 40%', '12月20日 16:30 重置'], fixedNow);
  assert(gSplit.length === 2 && gSplit[0].used === 20 && gSplit[1].used === 40,
    'gemini             相鄰行「剩餘」與「已使用」方向正確不反算');
  const d0 = new Date(gSplit[0].resetAt), d1 = new Date(gSplit[1].resetAt);
  assert(d0.getHours() === 16 && d0.getMinutes() === 30 && d1.getMonth() === 11 && d1.getDate() === 20 && d1.getHours() === 16,
    'gemini             中文絕對重置時間（下午 4:30 / 12月20日 16:30）解析正確');
  const enAbs1 = P.parseResetText('Resets at 4:30 PM', fixedNow);
  const enAbs2 = P.parseResetText('Resets Dec 20, 4:30 PM', fixedNow);
  assert(enAbs1 && new Date(enAbs1).getHours() === 16 && enAbs2 && new Date(enAbs2).getDate() === 20,
    'gemini             英文絕對重置時間（Resets at / Resets Dec 20）解析正確');

  // HTML 轉義、前段空殼 0 + 後段真實資料合併、欄位順序顛倒、Protobuf seconds
  const sampleHtml = [
    '<script>var shell = "{\\"poolType\\":\\"GXU_FIVE_HOURLY\\",\\"percentageUsed\\":0}";</script>',
    '<script>var real = "&quot;windowRefreshesAt&quot;:{&quot;seconds&quot;:&quot;1797600000&quot;},&quot;percentageUsed&quot;:0.35,&quot;poolType&quot;:&quot;GXU_FIVE_HOURLY&quot;";</script>',
    '<script>var w = "{\\\\\\"poolType\\\\\\":\\\\\\"GXU_WEEKLY\\\\\\",\\\\\\"gxu\\\\\\":{\\\\\\"percentageRemaining\\\\\\":0.75,\\\\\\"windowRefreshesAt\\\\\\":\\\\\\"2026-12-25T00:00:00Z\\\\\\"}}";</script>',
    '<script>var cr = "{\\"poolType\\":\\"OVERAGE_CREDITS\\",\\"remainingCredits\\":600,\\"totalCredits\\":1000}";</script>'
  ].join('\n');
  const extracted = P.extractGeminiPoolsFromText(sampleHtml);
  const parsedPools = P.parseGemini({ pools: extracted }, null, fixedNow);
  const fiveH = parsedPools.find(w => w.label.includes('5 小時'));
  const weekly = parsedPools.find(w => w.label.includes('每週'));
  const credits = parsedPools.find(w => w.label.includes('額外點數'));
  assert(fiveH && Math.round(fiveH.used) === 35 && fiveH.resetAt === 1797600000 * 1000,
    'gemini             空殼合併、0~1 小數自動換算、欄位亂序與 Protobuf 時間正確');
  assert(weekly && Math.round(weekly.used) === 25 && weekly.resetAt === Date.parse('2026-12-25T00:00:00Z'),
    'gemini             巢狀 gxu + percentageRemaining 雙重轉義解析正確');
  assert(credits && Math.round(credits.used) === 40 && credits.label.includes('剩 600 點'),
    'gemini             剩餘點數 + 總點數換算與標籤正確');

  // 0~100 百分比制不可誤乘 100（例：1% 與 42%）
  const pct100 = P.parseGemini({ pools: [
    { type: 'GXU_FIVE_HOURLY', usedPct: 1, resetAt: '2026-12-18T16:00:00Z' },
    { type: 'GXU_WEEKLY', usedPct: 42, resetAt: '2026-12-25T00:00:00Z' }
  ] });
  assert(pct100.length === 2 && pct100[0].used === 1 && pct100[1].used === 42,
    'gemini             0~100 百分比制不誤乘 100');

  // ARIA progressbar fallback
  const fromBars = P.parseGemini({ bars: [
    { label: '', val: 80, max: 100, ctxText: '5 小時額度 80% 剩餘 Resets in 2h' },
    { label: '每週額度', val: 60, max: 100, ctxText: '已使用 60%' }
  ] }, null, fixedNow);
  assert(fromBars.length === 2 && fromBars[0].used === 20 && fromBars[0].resetAt > fixedNow && fromBars[1].used === 60,
    'gemini             ARIA progressbar 備援解析正確');

  // Gemini CLI：parseGeminiCli（remainingFraction、滿格省略、同模型取最吃緊）
  const cliWin = P.parseGeminiCli({ buckets: [
    { modelId: 'gemini-2.5-pro-preview', remainingFraction: 0.65, resetTime: '2026-12-19T00:00:00Z' },
    { modelId: 'gemini-2.5-pro-preview', remainingFraction: 0.25, resetTime: '2026-12-19T00:00:00Z' },
    { modelId: 'gemini-2.5-flash', resetTime: '2026-12-19T00:00:00Z' } // 滿格時省略 remainingFraction
  ] });
  const cliPro = cliWin.find(w => w.label === 'Gemini 2.5 Pro');
  const cliFlash = cliWin.find(w => w.label === 'Gemini 2.5 Flash');
  assert(cliPro && Math.round(cliPro.used) === 75 && cliPro.resetAt === Date.parse('2026-12-19T00:00:00Z'),
    'gemini-cli         同模型多 bucket 取最吃緊值並正確轉換剩餘比例');
  assert(cliFlash && cliFlash.used === 0,
    'gemini-cli         滿格省略 remainingFraction 時正確視為剩餘 100%（已用 0%）');

  const clamped = T.codex.parse({ rate_limit: { primary_window: { used_percent: 140, reset_at: 'bad' }, secondary_window: { used_percent: -10 } } });
  assert(clamped.length === 2 && clamped[0].used === 100 && clamped[0].resetAt === null && clamped[1].used === 0,
    'codex              百分比與重置時間邊界正規化正常');

  const claudeFiltered = T.claude.parse({
    five_hour: { utilization: 10, resets_at: '2026-12-19T05:00:00Z' },
    seven_day: { utilization: 36, resets_at: '2026-12-22T00:00:00Z' },
    maple_sundial: { utilization: 6.18, resets_at: '2026-12-22T00:00:00Z' }
  });
  assert(claudeFiltered.length === 2 && !claudeFiltered.some(w => /maple_sundial/i.test(w.label)),
    'claude             已過濾多餘的 maple_sundial 欄位');

  // AGY usage JSON（優先取 Gemini Models、5 小時在前、每週在後、不混入第三方模型）
  const agySample = {
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Gemini Models',
            buckets: [
              { id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 0.8367332, reset_time: '2026-12-24T07:17:44Z' },
              { id: 'gemini-5h', name: 'Five Hour Limit Remaining', window: '5h', remaining_fraction: 0.9511143, reset_time: '2026-12-18T23:51:13Z' }
            ]
          },
          {
            name: 'Claude and GPT models',
            buckets: [
              { id: '3p-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 0.5 },
              { id: '3p-5h', name: 'Five Hour Limit Remaining', window: '5h', remaining_fraction: 0.5 }
            ]
          }
        ]
      }
    }
  };
  const agyWin = P.parseAgyUsage(agySample);
  assert(agyWin.length === 2
    && agyWin[0].label === '5 小時額度' && Math.round(100 - agyWin[0].used) === 95 && agyWin[0].resetAt === Date.parse('2026-12-18T23:51:13Z')
    && agyWin[1].label === '每週額度' && Math.round(100 - agyWin[1].used) === 84 && agyWin[1].resetAt === Date.parse('2026-12-24T07:17:44Z'),
    'gemini (AGY)       parseAgyUsage 正確擷取 Gemini Models（5h 在前、每週在後）');

  const agyTsv = P.parseAgyUsage({
    response: 'Gemini Models\tWeekly Limit Remaining\t84%\t2026-12-24T07:17:44Z\nGemini Models\tFive Hour Limit Remaining\t95%\t2026-12-18T23:51:13Z\nClaude and GPT models\tWeekly Limit Remaining\t50%\t\n'
  });
  assert(agyTsv.length === 2 && agyTsv[0].label === '5 小時額度' && agyTsv[0].used === 5 && agyTsv[1].used === 16,
    'gemini (AGY)       TSV 備援解析正常');

  // Gemini CLI + AGY node 整合測試（臨時憑證檔 + mock runner / net.fetch）
  (async () => {
    const agyOk = await P.geminiAgyNode({ options: {} }, {}, null, async () => JSON.stringify(agySample));
    assert(Array.isArray(agyOk) && agyOk.length === 2 && agyOk[0].label === '5 小時額度',
      'gemini (AGY)       geminiAgyNode 正常讀取 agy usage --json');
    const agyMissing = await P.geminiAgyNode({ options: {} }, {}, null, async () => { throw new Error('ENOENT'); });
    assert(agyMissing === null, 'gemini (AGY)       未安裝 AGY 時回傳 null 自動退回網頁版');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-cli-test-'));
    const credsFile = path.join(tmpDir, 'oauth_creds.json');
    try {
      // 1. 找不到憑證檔 → NEED_SETUP
      let errCode = '';
      try { await T['gemini-cli'].node({ options: { credsPath: credsFile } }, {}, { fetch: async () => { throw new Error('should not call'); } }); }
      catch (e) { errCode = e.message; }
      assert(errCode === 'NEED_SETUP', 'gemini-cli         缺 oauth_creds.json 回報 NEED_SETUP');

      // 2. 正常呼叫 loadCodeAssist + retrieveUserQuota
      fs.writeFileSync(credsFile, JSON.stringify({ access_token: 'tok-123' }), 'utf8');
      const calls = [];
      const mockNet = {
        fetch: async (url, init) => {
          calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
          if (url.includes('loadCodeAssist')) return { ok: true, status: 200, json: async () => ({ cloudaicompanionProject: 'proj-abc' }) };
          if (url.includes('retrieveUserQuota')) return {
            ok: true, status: 200,
            json: async () => ({ buckets: [{ modelId: 'gemini-2.5-pro', remainingFraction: 0.4, resetTime: '2026-12-19T08:00:00Z' }] })
          };
          return { ok: false, status: 404, json: async () => ({}) };
        }
      };
      const got = await T['gemini-cli'].node({ options: { credsPath: credsFile } }, {}, mockNet);
      assert(got.length === 1 && Math.round(got[0].used) === 60 && calls.some(c => c.body.project === 'proj-abc'),
        'gemini-cli         loadCodeAssist + retrieveUserQuota 端對端流程正常');

      // 3. 401 → NOT_LOGGED_IN
      let authErr = '';
      try {
        await T['gemini-cli'].node({ options: { credsPath: credsFile, project: 'proj-abc' } }, {}, {
          fetch: async () => ({ ok: false, status: 401, json: async () => ({}) })
        });
      } catch (e) { authErr = e.message; }
      assert(authErr === 'NOT_LOGGED_IN', 'gemini-cli         401 權限過期回報 NOT_LOGGED_IN');
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
    console.log('\n問題數：', bad);
    if (bad > 0) process.exitCode = 1;
  })();
}, 2000);
