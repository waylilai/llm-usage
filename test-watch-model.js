const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const context = vm.createContext({ window: {} });
for (const file of ['config', 'common', 'watch-model']) {
  vm.runInContext(fs.readFileSync(require.resolve('./web/' + file + '.js'), 'utf8'), context);
}
const { WatchModel: { snapshot }, UsageCommon: C } = context.window;
const now = 1800000000000;
const sources = Object.fromEntries(['usage', 'monitors', 'agents'].map(key => [key, { online: true, checkedAt: now }]));
const usage = (id, left, extra) => ({ id, name: id, ok: true, lastSuccess: now,
  windows: [{ label: '5 小時', used: 100 - left, resetAt: now + 7200000 }], ...extra });
const monitor = (id, extra) => ({ id, system: 'ERP', name: id, enabled: true, current: 'green', level: 'green',
  last: { ok: true, t: now }, checks: 10, fails: 0, p95Ms: 86, ...extra });
const view = input => snapshot({ sources, ...input }, now);

function group(name, tests) {
  for (const [label, test] of Object.entries(tests)) {
    try { test(); }
    catch (e) { console.error(name, label); throw e; }
  }
  const n = Object.keys(tests).length;
  console.log('✓ ' + name + ' ' + n + '/' + n);
}

group('API 狀態與統計', {
  '初次等待與全部暫停不報正常'() {
    const s = view({ monitors: [monitor('p', { enabled: false }), monitor('u', { current: 'unknown' })] });
    assert.equal(s.counts.green, 0);
    assert.equal(s.active, 1);
    assert.equal(s.issues.length, 1);
    assert.equal(s.counts.paused, 1);
  },
  '連續失敗優先於小時燈號'() {
    const s = view({ monitors: [monitor('warn', { current: 'yellow' }), monitor('fault', { current: 'red' })] });
    assert.equal(s.issues[0].m.id, 'fault');
    assert.equal(s.systems[0].level, 'red');
  },
  '依恢復次數轉綠並保留原始值'() {
    const m = monitor('test', { level: 'red', recoverStreak: 3, streak: 2 });
    assert.equal(C.monitorLevel(m, now), 'recovering');
    assert.equal(C.monitorLevel({ ...m, streak: 3 }, now), 'green');
    assert.equal(m.level, 'red');
  },
  '成功率依檢查數加權，最慢 P95 只計啟用中的 API'() {
    const m = [monitor('a', { checks: 90, fails: 9 }), monitor('b', { p95Ms: 99 }),
      monitor('c', { enabled: false, p95Ms: 1500, fails: 10 })];
    const g = view({ monitors: m }).systems[0];
    assert.equal(g.uptime, 91);
    assert.equal(g.p95, 99);
    assert.equal(g.active, 2);
  },
  '沒有樣本不報 100%'() {
    const g = view({ monitors: [monitor('test', { checks: 0, p95Ms: null, current: 'unknown' })] }).systems[0];
    assert.equal(g.uptime, null);
    assert.equal(g.p95, null);
  },
  '跨 API 最近 30 筆依時序保留，輸入不變'() {
    const series = offset => Array.from({ length: 30 }, (_, i) => ({ t: i * 2 + offset, ok: true }));
    const a = series(0);
    const g = view({ monitors: [monitor('a', { recent: a }), monitor('b', { recent: series(1) })] }).systems[0];
    assert.deepEqual(Array.from(g.recent, x => x.t), Array.from({ length: 30 }, (_, i) => i + 30));
    assert.equal(a[0].t, 0);
  },
  '沒有 3D 每組六支上限'() {
    const list = Array.from({ length: 80 }, (_, i) => monitor(i, { current: i === 79 ? 'red' : 'green' }));
    const s = view({ monitors: list });
    assert.equal(s.systems[0].rows.length, 80);
    assert.equal(s.systems[0].rows[0].m.id, 79);
    assert.equal(list[0].id, 0);
  }
});
group('額度與派工', {
  '零額度及門檻等值'() {
    const s = view({ usage: [usage('a', 20), usage('b', 5), usage('c', 0)] });
    assert.equal(s.minimum.left, 0);
    assert.deepEqual(Array.from(s.accounts, q => q.level), ['red', 'red', 'yellow']);
    assert.equal(s.best, undefined);
  },
  '跨週與短窗選擇最低額度'() {
    const p = usage('test', 82);
    p.windows.push({ label: '每週', used: 99 });
    const s = view({ usage: [p, usage('b', 35)] });
    assert.equal(s.minimum.win.label, '每週');
    assert.equal(s.best.p.id, 'b');
  },
  '無資料及無效百分比不當成空額度或可用額度'() {
    for (const windows of [undefined, [], [{}], [null], [{ used: -1 }], [{ used: 101 }], [{ used: null }]]) {
      const s = view({ usage: [usage('bad', 10, { windows })] });
      assert.equal(s.minimum, null);
      assert.equal(s.best, undefined);
      assert.equal(s.accounts[0].level, 'unknown');
    }
  },
  '過期與失敗帳號不列入建議'() {
    const old = usage('old', 99, { lastSuccess: now - 600000 });
    const bad = usage('bad', 0, { ok: false });
    const s = view({ usage: [old, bad, usage('fresh', 62)] });
    assert.equal(s.minimum.p.id, 'fresh');
    assert.equal(s.best.p.id, 'fresh');
    assert.equal(C.bottleneck([old, bad], now), null);
  },
  '頁面型帳號依實際刷新週期判斷'() {
    assert.ok(C.usableQuota(usage('slow', 30, { lastSuccess: now - 600000, refreshMs: 300000 }), now));
  },
  '提前耗盡預測避免派工'() {
    const p = usage('soon', 92);
    const f = { ...p.windows[0], id: p.id, state: 'short', sampleTo: now, etaAt: now + 900000 };
    const s = view({ usage: [p, usage('safe', 48)], predictions: [f] });
    assert.equal(s.accounts[0].risk, f);
    assert.equal(s.best.p.id, 'safe');
  },
  '舊週期、舊用量或過時預測不影響派工'() {
    const p = usage('soon', 92);
    const f = { ...p.windows[0], id: p.id, state: 'short', sampleTo: now, etaAt: now + 900000 };
    for (const extra of [{ resetAt: f.resetAt - 60000 }, { used: 31 }, { sampleTo: now - 16 * 60000 }, { etaAt: now - 1 }]) {
      assert.equal(view({ usage: [p], predictions: [{ ...f, ...extra }] }).accounts[0].risk, undefined);
    }
  }
});
group('資料時效與 AI 等待', {
  '斷線保留來源快照但不當成即時'() {
    const s = view({ sources: { usage: { online: false }, monitors: { online: false } },
      usage: [usage('x', 80)], monitors: [monitor('m')] });
    assert.equal(s.best, undefined);
    assert.equal(s.items[0].level, 'unknown');
    assert.equal(s.items[0].m.current, 'green');
    assert.equal(s.offline.length, 2);
    assert.equal(s.pending[0], 'agents');
  },
  '逾期來源不維持綠燈'() {
    const s = snapshot({ sources, usage: [usage('x', 80)] }, now + 120000);
    assert.equal(s.offline.length, 3);
    assert.equal(s.minimum, null);
  },
  '個別 API 檢查逾期與長間隔'() {
    const last = { t: now - 180000, ok: true };
    assert.equal(C.monitorLevel(monitor('test', { last }), now), 'unknown');
    assert.equal(C.monitorLevel(monitor('slow', { last, timeoutSec: 60, intervalSec: 60 }), now), 'green');
  },
  '示範不會誤報連線問題'() {
    const s = snapshot({ demo: true, monitors: C.cfg.demoMonitors(), usage: C.cfg.demoData() }, now + 86400000);
    assert.equal(s.offline.length + s.pending.length, 0);
    assert.equal(s.counts.red, 3);
    assert.equal(s.minimum.left, 6);
  },
  '同平台同專案只佔一列，保留不同對話並略過同 ID 舊資料'() {
    const a = { id:'codex:a', source:'codex', project:'demo', state:'waiting', last:20 };
    const s = view({ agents:[a, { ...a, state:'idle', last:10 }, { ...a, id:'codex:b', state:'working' },
      { ...a, id:'claude:a', source:'claude', state:'idle' }, { ...a, id:'codex:c', project:'other', state:'idle' }] });
    assert.equal(s.sessions.length, 4);
    assert.equal(s.sessionNodes.length, 3);
    assert.equal(s.sessionNodes[0].members.length, 2);
    assert.equal(s.sessionNodes[0].waiting, 1);
    assert.equal(s.sessionNodes[0].busy, 1);
    assert.equal(s.waiting[0].id, a.id);
  },
  '等待與工作互斥，思考中算工作'() {
    const agents = ['idle', 'thinking', 'waiting', 'working', 'waiting'].map((state, since) => ({ state, since }));
    const s = view({ agents });
    assert.equal(s.busy, 2);
    assert.equal(s.waiting.length, 2);
    assert.equal(s.sessions[0].since, 2);
    assert.equal(s.sessions.at(-1).state, 'idle');
    assert.equal(agents[0].state, 'idle');
  }
});
