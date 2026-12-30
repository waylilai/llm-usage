// 驗證歷史、預測、告警、安靜時段、Teams、CSV（用假時鐘與暫存資料夾，不需要 Electron）
const fs = require('fs'), os = require('os'), path = require('path');
const createInsights = require('./insights');
let bad = 0;
const ok = (c, label, extra = '') => { console.log((c ? '✓' : '✗'), label, extra); if (!c) bad++; };

async function setup(start) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ins-'));
  const ctx = { t: new Date(start).getTime(), desk: [], sent: [], status: 200 };
  const ins = createInsights({
    dir: () => tmp,
    encrypt: async v => 'enc:' + Buffer.from(v).toString('base64'), decrypt: async v => Buffer.from(v.slice(4), 'base64').toString(),
    fetchImpl: async (url, init) => { ctx.sent.push({ url, body: JSON.parse(init.body) }); return { status: ctx.status }; },
    desktopNotify: (title, body) => ctx.desk.push(title + '｜' + body),
    now: () => ctx.t, version: 'test'
  });
  await ins.load();
  ctx.tmp = tmp;
  return { ins, ctx };
}
const MIN = 60e3, HOUR = 3600e3;
const res = (used, resetAt, label = '5 小時額度') => [{ id: 'a1', name: 'Claude', ok: true, windows: [{ label, used, resetAt }] }];
const wait = () => new Promise(r => setTimeout(r, 20));

(async () => {
  // ---- 門檻告警 ----
  {
    const { ins, ctx } = await setup('2026-11-13T10:00:00');
    const reset = ctx.t + 3 * HOUR;
    ins.onUsage(res(50, reset));
    ok(ctx.desk.length === 0, '第一次看到數值不告警');
    ctx.t += MIN; ins.onUsage(res(81, reset));
    ok(ctx.desk.length === 1 && /偏低/.test(ctx.desk[0]) && /19%/.test(ctx.desk[0]), '跌破 20% 提醒一次', ctx.desk[0]);
    ctx.t += MIN; ins.onUsage(res(83, reset));
    ok(ctx.desk.length === 1, '同一門檻不重複提醒');
    ctx.t += MIN; ins.onUsage(res(96, reset));
    ok(ctx.desk.length === 2 && /快用完/.test(ctx.desk[1]), '跌破 5% 再提醒一次', ctx.desk[1]);
    ctx.t += MIN; ins.onUsage(res(2, reset + 5 * HOUR));
    ok(ctx.desk.length === 3 && /重置/.test(ctx.desk[2]), '重置後通知', ctx.desk[2]);
    // 一口氣跨過兩個門檻只報一次
    const b = await setup('2026-11-13T10:00:00');
    b.ins.onUsage(res(50, reset)); b.ctx.t += MIN; b.ins.onUsage(res(97, reset));
    ok(b.ctx.desk.length === 1 && /快用完/.test(b.ctx.desk[0]), '一次跨過兩個門檻只報最嚴重的');
  }
  // ---- 預測 ----
  {
    const { ins, ctx } = await setup('2026-11-13T10:00:00');
    const reset = ctx.t + 4 * HOUR;
    // 每 10 分鐘用掉 5%（每小時 30%），從 20% 開始
    for (let i = 0; i <= 6; i++) { ins.onUsage(res(20 + i * 5, reset)); ctx.t += 10 * MIN; }
    ctx.t -= 10 * MIN;
    const p = ins.predictions()[0];
    ok(Math.abs(p.ratePerHour - 30) < 0.6, '消耗速度估算', `每小時 ${p.ratePerHour}%（應為 30）`);
    const etaMin = (p.etaAt - ctx.t) / MIN;
    ok(Math.abs(etaMin - 100) < 3, '用完時間估算', `${etaMin.toFixed(0)} 分鐘後（應為 100）`);
    ok(p.state === 'short' && p.beforeReset, '判定會在重置前用完');
    ok(!ctx.desk.some(x => /提早/.test(x)), '離用完還超過 1 小時，先不提醒');
    // 繼續用到剩不到一小時
    for (let i = 7; i <= 10; i++) { ctx.t += 10 * MIN; ins.onUsage(res(20 + i * 5, reset)); }
    const n = ctx.desk.filter(x => /提早/.test(x)).length;
    ok(n === 1, '一小時內會用完 → 提醒，且同一輪只提醒一次', ctx.desk.find(x => /提早/.test(x)) || '');
    // 重置時間每次讀取都抖動幾百毫秒（Codex、Grok 是用剩餘秒數換算的）→ 仍然只能提醒一次
    const j = await setup('2026-11-13T10:00:00'); const jEnd = j.ctx.t + 3 * HOUR;
    for (let i = 0; i <= 14; i++) { j.ins.onUsage(res(20 + i * 5, jEnd + Math.round(Math.random() * 900))); j.ctx.t += 10 * MIN; }
    ok(j.ctx.desk.filter(x => /提早/.test(x)).length === 1, '重置時間抖動時預測提醒不重複', j.ctx.desk.filter(x => /提早/.test(x)).length + ' 次');
    // 用得很慢 → 不會提早用完
    const s = await setup('2026-11-13T10:00:00');
    for (let i = 0; i <= 6; i++) { s.ins.onUsage(res(20 + i * 0.5, s.ctx.t + 2 * HOUR)); s.ctx.t += 10 * MIN; }
    ok(['ok', 'steady'].includes(s.ins.predictions()[0].state), '慢速使用不誤報', s.ins.predictions()[0].state);
    // 中途重置：不能拿重置前的數字算速度
    const r = await setup('2026-11-13T10:00:00');
    [80, 90, 95, 2, 3, 4, 5].forEach(u => { r.ins.onUsage(res(u, r.ctx.t + 5 * HOUR)); r.ctx.t += 10 * MIN; });
    const pr = r.ins.predictions()[0];
    ok(pr.ratePerHour > 0 && pr.ratePerHour < 10, '重置後只用重置之後的資料', `每小時 ${pr.ratePerHour}%`);
  }
  // ---- 安靜時段 ----
  {
    const { ins, ctx } = await setup('2026-11-13T23:30:00');
    await ins.saveSettings({ quiet: { on: true, from: '22:00', to: '08:00' } });
    ok(ins.inQuiet(), '23:30 在 22:00–08:00 內');
    ctx.t = new Date('2026-11-14T07:59:00').getTime(); ok(ins.inQuiet(), '跨午夜後 07:59 仍在內');
    ctx.t = new Date('2026-11-14T08:00:00').getTime(); ok(!ins.inQuiet(), '08:00 結束');
    ctx.t = new Date('2026-11-13T23:30:00').getTime();
    ins.onUsage(res(50, ctx.t + HOUR)); ctx.t += MIN; ins.onUsage(res(90, ctx.t + HOUR));
    ok(ctx.desk.length === 0, '安靜時段內不彈通知');
    ok(ins.listEvents()[0].muted === true, '但事件仍然有記錄');
  }
  // ---- API 分組以原始事件分類，不能從合併後的標題推斷 ----
  {
    const { ins } = await setup('2026-11-13T10:00:00');
    const jobs = [], original = global.setTimeout;
    try {
      global.setTimeout = fn => { jobs.push(fn); return {}; };
      ins.onApiNotify('🟢 API 恢復正常', 'A', '異常追蹤');
      ins.onApiNotify('🟢 API 恢復正常', 'B', '異常追蹤');
      ins.onApiNotify('🔴 API 異常', 'C', '異常追蹤');
    } finally { global.setTimeout = original; }
    for (const fire of jobs) fire();
    const events = ins.listEvents();
    ok(events.length === 2 && events.some(e => e.kind === 'api-up' && e.level === 'good' && e.body === 'A\nB')
      && events.some(e => e.kind === 'api-down' && e.level === 'bad'), '系統名含異常，恢復與故障仍分別合併及分類');
  }
  // ---- Teams ----
  {
    const { ins, ctx } = await setup('2026-11-13T10:00:00');
    let threw = false; try { await ins.saveSettings({ teams: { url: 'http://insecure.example/x' } }); } catch { threw = true; }
    ok(threw, '拒絕非 https 的 Webhook 網址');
    await ins.saveSettings({ teams: { on: true, usage: true, api: false, url: 'https://example.webhook.office.com/hook/SECRET123' } });
    const pub = JSON.stringify(ins.publicSettings());
    ok(!pub.includes('SECRET123') && ins.publicSettings().teams.urlSet, '對外的設定不含 Webhook 網址');
    ok(!fs.readFileSync(path.join(ctx.tmp, 'settings.json'), 'utf8').includes('https://example'), '存檔的網址有加密');
    await ins.load();
    ok(ins.publicSettings().teams.urlSet === true, '重新載入後可辨識加密的 Webhook 網址');
    ins.onUsage(res(50, ctx.t + HOUR)); ctx.t += MIN; ins.onUsage(res(85, ctx.t + HOUR)); await wait();
    ok(ctx.sent.length === 1, '額度告警有送到 Teams');
    ok(ctx.sent[0].url === 'https://example.webhook.office.com/hook/SECRET123', '送出前已解密 Webhook 網址');
    const card = ctx.sent[0].body.attachments[0];
    ok(card.contentType === 'application/vnd.microsoft.card.adaptive' && card.content.type === 'AdaptiveCard', 'Adaptive Card 格式');
    ins.onApiNotify('🔴 API 異常', '訂單 API：1 小時內異常 7 次'); await wait();
    ok(ctx.sent.length === 1, 'API 類關閉時不送 Teams');
    ok(ctx.desk.some(x => /API 異常/.test(x)), '但桌面通知照常');
    ctx.status = 500;
    const t = await ins.testTeams();
    ok(!t.ok && /500/.test(t.error), 'Teams 回錯誤時回報原因', t.error);
    await ins.saveSettings({ teams: { url: '' } });
    ok(!ins.publicSettings().teams.urlSet, '清除 Webhook 後設定顯示尚未設定');
  }
  // ---- 每日摘要 ----
  {
    const { ins, ctx } = await setup('2026-11-13T08:00:00');
    await ins.saveSettings({ daily: { on: true, time: '09:00' } });
    ins.onUsage(res(40, ctx.t + HOUR));
    ok(ins.tick() === false, '還沒到時間不發');
    ctx.t = new Date('2026-11-13T09:01:00').getTime();
    ok(ins.tick() === true && ctx.desk.some(x => /摘要/.test(x) && /40%/.test(x)), '到時間發一次');
    ctx.t += MIN; ok(ins.tick() === false, '當天不重複');
    ctx.t = new Date('2026-11-14T09:05:00').getTime(); ok(ins.tick() === true, '隔天再發');
  }
  // ---- 歷史、CSV、整體燈號 ----
  {
    const { ins, ctx } = await setup('2026-11-13T10:00:00');
    for (let i = 0; i < 30; i++) { ins.onUsage(res(10, ctx.t + HOUR)); ctx.t += MIN; }
    const pts = ins.historyFor()[0].points.length;
    ok(pts === 3, '數值沒變時每 10 分鐘才記一筆', `30 分鐘記了 ${pts} 筆`);
    ins.onUsage(res(10, ctx.t + HOUR, '額外用量（$21.43 / $300.00）')); ctx.t += MIN;
    ins.onUsage(res(11, ctx.t + HOUR, '額外用量（$24.00 / $300.00）'));
    ok(ins.historyFor().length === 2, '標籤裡的金額變動不會被當成新的額度');
    ins.alert({ kind: 'api-down', level: 'bad', title: '=cmd|calc', body: '含"引號"與\n換行' });
    const csv = ins.eventsCsv();
    ok(csv.startsWith('﻿') && csv.includes(`"'=cmd|calc"`) && csv.includes('""引號""'), 'CSV：有 BOM、擋公式注入、引號跳脫');
    ok(ins.overall(res(50)) === 'green' && ins.overall(res(85)) === 'yellow' && ins.overall(res(97)) === 'red', '整體燈號：綠／黃／紅');
    ok(ins.overall(res(10), [{ level: 'red' }]) === 'red', 'API 紅燈會帶動整體燈號');
    ins.flush();
    const again = createInsights({ dir: () => ctx.tmp, encrypt: async v => v, decrypt: async v => v, fetchImpl: async () => ({ status: 200 }), now: () => ctx.t });
    await again.load();
    ok(again.historyFor().length === 2 && again.listEvents().length >= 1, '重新啟動後歷史與事件都還在');
    ok(JSON.stringify((await ins.saveSettings({ thresholds: '30, 10，abc, 200, 10' })).thresholds) === '[30,10]', '門檻輸入會清理', '「30, 10，abc, 200, 10」→ [30,10]');
  }
  console.log('\ninsights 問題數：', bad);
  process.exit(bad ? 1 : 0);
})();
