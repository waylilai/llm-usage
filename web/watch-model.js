// 全站摘要與常駐看板共用。只讀取傳入的快照，不改原始一小時燈號或帳號順序。
(() => {
  const C = window.UsageCommon;
  const priority = { red: 0, yellow: 1, unknown: 2, recovering: 3, green: 4, paused: 5 };
  const states = { red: '異常', yellow: '注意', unknown: '待確認', recovering: '恢復中', green: '正常', paused: '暫停' };
  const names = { usage: '額度', monitors: 'API', agents: 'AI' };
  const isIssue = level => !['green', 'paused'].includes(level);
  const byPriority = (a, b) => priority[a.level] - priority[b.level];

  function groupSystems(items) {
    const groups = new Map();
    for (const item of items) {
      const key = item.m.system || '未分類';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return Array.from(groups, ([name, rows]) => {
      const active = rows.filter(x => x.level !== 'paused');
      let checks = 0, fails = 0, p95 = null;
      const recent = [];
      for (const { m } of active) {
        checks += Number(m.checks) || 0;
        fails += Number(m.fails) || 0;
        if (Number.isFinite(m.p95Ms)) p95 = Math.max(p95 ?? 0, m.p95Ms);
        if (Array.isArray(m.recent)) recent.push(...m.recent.slice(-30));
      }
      // 每支 API 都帶回最後 30 筆，合併後再依時間取整個系統最後 30 筆。
      recent.sort((a, b) => a.t - b.t);
      return {
        name, rows, level: rows[0].level, issues: rows.filter(x => isIssue(x.level)),
        active: active.length, checks, fails, p95, recent: recent.slice(-30),
        uptime: checks ? Math.round((checks - fails) * 1000 / checks) / 10 : null
      };
    }).sort(byPriority);
  }

  function account(p, now, offline, predictions) {
    const available = !offline && C.usableQuota(p, now);
    if (!available) {
      const reason = offline ? '來源中斷' : !p.ok ? p.error || '讀取失敗'
        : C.quotaStale(p, now) ? '資料過期' : '等待額度資料';
      return { p, level: 'unknown', left: null, reason };
    }
    const { left, win } = C.bottleneck([p], now);
    // 只使用同帳號、同一重置週期、同一筆用量的近期推估。
    const risk = predictions.filter(r => r.id === p.id && r.state === 'short'
      && r.sampleTo >= now - 15 * 60000 && r.sampleTo <= now && r.etaAt > now && r.etaAt < r.resetAt
      && p.windows.some(w => r.label === w.label && r.used === w.used && C.parseResetTs(w.resetAt) === r.resetAt))
      .sort((a, b) => a.etaAt - b.etaAt)[0];
    const level = left <= C.cfg.dangerAt ? 'red' : left <= C.cfg.warnAt || risk ? 'yellow' : 'green';
    return { p, win, left, level, risk };
  }

  // 同一 ID 的重送只算一次。不同工作階段保留給決策、統計與個別操作。
  function uniqueSessions(agents) {
    const seen = new Map();
    for (const a of agents) {
      const key = a.id || a;
      const old = seen.get(key);
      if (!old || (a.last ?? a.since ?? 0) >= (old.last ?? old.since ?? 0)) seen.set(key, a);
    }
    return [...seen.values()];
  }

  // 看板以平台和專案顯示名稱分組，群組本身不能接收回覆或開啟對話。
  function groupSessions(sessions) {
    const nodes = new Map();
    for (const a of sessions) {
      const key = JSON.stringify([a.source, a.project || a.id]);
      if (!nodes.has(key)) nodes.set(key, { key, members: [], waiting: 0, busy: 0, stuck: 0 });
      const node = nodes.get(key);
      node.members.push(a);
      if (a.state === 'waiting') node.waiting++;
      else if (a.state !== 'idle') node.busy++;
      if (a.stuck) node.stuck++;
    }
    return [...nodes.values()];
  }

  function snapshot({ usage = [], monitors = [], agents = [], sources = {}, predictions = [], demo = false }, now = Date.now()) {
    const offline = [], pending = [];
    if (!demo) {
      for (const key of Object.keys(names)) {
        const s = sources[key];
        if (!s) pending.push(key);
        else if (!s.online || now - s.checkedAt > (key === 'agents' ? 30000 : 105000)) offline.push(key);
      }
    }
    const items = monitors.map(m => {
      let level = C.monitorLevel(m, now, demo);
      if (offline.includes('monitors') && level !== 'paused') level = 'unknown';
      return { m, level };
    }).sort(byPriority);
    const counts = Object.fromEntries(Object.keys(states).map(k => [k, 0]));
    for (const { level } of items) counts[level]++;
    const accounts = usage.map(p => account(p, now, offline.includes('usage'), predictions))
      .sort((a, b) => byPriority(a, b) || a.left - b.left);
    const minimum = accounts.reduce((min, x) => x.left != null && (!min || x.left < min.left) ? x : min, null);
    const eligible = accounts.filter(x => x.level === 'green');
    const advice = C.dispatchAdvice(eligible.map(x => x.p), now);
    const best = eligible.find(x => x.p.id === advice?.bestId) || eligible[0];
    const rank = a => a.state === 'waiting' ? 0 : a.state === 'idle' ? 2 : 1;
    const sessions = uniqueSessions(agents).sort((a, b) => rank(a) - rank(b) || a.since - b.since);
    return {
      offline, pending, counts, items, accounts, minimum, best, sessions, sessionNodes: groupSessions(sessions),
      systems: groupSystems(items), active: items.length - counts.paused,
      issues: items.filter(x => isIssue(x.level)),
      waiting: sessions.filter(a => rank(a) === 0), busy: sessions.filter(a => rank(a) === 1).length
    };
  }
  window.WatchModel = { snapshot, states, names, isIssue };
})();
