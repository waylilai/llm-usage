// =============================================================
//  卡住與繞圈偵測：從 hooks 事件看 AI 是不是一直失敗、重複同一個動作、反覆改同一個檔案、
//  太久沒動靜，或短時間估算花費暴增。只提醒，不會中斷或操作 AI。
//  動作對象用 hooks 算好的代號（ref）比對，這裡看不到檔名與指令；全部只放記憶體。
//  你送出新訊息、或這一輪做完，計數就歸零。
// =============================================================
const MIN = 60e3;
const LIMITS = {
  failStreak: 5,                      // 連續失敗幾次
  sameFail: 3, sameFailMs: 15 * MIN,  // 同一個動作失敗幾次
  repeat: 6, repeatMs: 20 * MIN,      // 中間沒改過檔案，同一個動作做幾次
  sameFile: 20, sameFileMs: 15 * MIN, // 同一個檔案改幾次
  silentMs: 20 * MIN,                 // 工作中卻多久沒有新事件
  costUsd: 10, costMs: 10 * MIN,      // 多久內估算花費增加多少美元
  muteMs: 30 * MIN
};
const EDIT = /^(edit|write|multiedit|notebookedit|apply_?patch|write_?file|edit_?file|str_replace|create_?file)$/i;

module.exports = function createStuck({ now = Date.now, limits = {}, max = 128 } = {}) {
  const L = { ...LIMITS, ...limits };
  const seen = new Map();   // 'source:session' → 計數
  const fresh = () => ({ calls: [], fails: [], edits: [], streak: 0, cost: [], muted: 0, told: '' });
  function of(id) {
    let s = seen.get(id);
    if (!s) {
      if (seen.size >= max) seen.delete(seen.keys().next().value);
      seen.set(id, s = fresh());
    }
    return s;
  }
  const reset = s => Object.assign(s, { calls: [], fails: [], edits: [], streak: 0, cost: s.cost.slice(-1), told: '' });
  const most = (rows, since) => {
    const n = new Map(); let top = 0;
    for (const r of rows) if (r.t >= since) { const c = (n.get(r.ref) || 0) + 1; n.set(r.ref, c); top = Math.max(top, c); }
    return top;
  };

  function note(id, ev) {
    if (!id || !ev) return;
    if (ev.event === 'end') { seen.delete(id); return; }
    const s = of(id), t = now();
    const ref = /^[0-9a-f]{6,64}$/.test(ev.ref || '') ? ev.ref : '';
    if (ev.event === 'prompt' || ev.event === 'idle' || ev.event === 'start') reset(s);
    else if (ev.event === 'tool' && ref) {
      if (EDIT.test(ev.tool)) { s.edits.push({ t, ref }); s.edits.splice(0, s.edits.length - 100); s.calls = []; }   // 改完再跑同一個測試是正常流程
      else { s.calls.push({ t, ref }); s.calls.splice(0, s.calls.length - 100); }
    } else if (ev.event === 'tool_done') {
      if (ev.failed === true) {
        s.streak++;
        if (ref) { s.fails.push({ t, ref }); s.fails.splice(0, s.fails.length - 100); }
      } else {
        s.streak = 0;
        if (ref) s.fails = s.fails.filter(f => f.ref !== ref);   // 同一個動作後來成功了
      }
    }
  }
  // 每次掃描完詞元用量時記一筆累計花費
  function usage(costs = {}) {
    const t = now();
    for (const [id, usd] of Object.entries(costs)) {
      if (!seen.has(id) || !Number.isFinite(usd)) continue;
      const s = seen.get(id);
      s.cost.push({ t, usd });
      while (s.cost.length > 1 && s.cost[1].t <= t - L.costMs) s.cost.shift();   // 留一筆剛好在區間外的當起點
    }
  }

  function check(a) {
    const s = seen.get(a?.id), t = now();
    if (!s || s.muted > t || !['working', 'thinking'].includes(a.state)) return null;
    const why = [], add = (code, text) => why.push({ code, text });
    const same = most(s.fails, t - L.sameFailMs), loops = most(s.calls, t - L.repeatMs), edits = most(s.edits, t - L.sameFileMs);
    if (same >= L.sameFail) add('same-fail', `同一個動作 ${Math.round(L.sameFailMs / MIN)} 分鐘內失敗 ${same} 次`);
    else if (s.streak >= L.failStreak) add('fail', `連續 ${s.streak} 個動作失敗`);
    if (loops >= L.repeat) add('repeat', `沒有修改檔案，卻重複同一個動作 ${loops} 次`);
    if (edits >= L.sameFile) add('same-file', `${Math.round(L.sameFileMs / MIN)} 分鐘內修改同一個檔案 ${edits} 次`);
    if (a.via === 'event' && t - a.last >= L.silentMs) add('silent', `${Math.floor((t - a.last) / MIN)} 分鐘沒有新動靜`);
    const c = s.cost, up = c.length > 1 && t - c[0].t <= 2 * L.costMs ? c.at(-1).usd - c[0].usd : 0;
    if (up >= L.costUsd) add('cost', `約 ${Math.round(L.costMs / MIN)} 分鐘內估算花費增加 US$${up.toFixed(1)}`);
    return why.length ? { why } : null;
  }
  // 新出現的狀況（同一組原因只回報一次），給通知用
  function fresh_(list) {
    const out = [];
    for (const a of list) {
      const s = seen.get(a.id), hit = check(a);
      if (!s) continue;
      if (!hit) { s.told = ''; continue; }
      const news = hit.why.filter(w => !s.told.split(',').includes(w.code));
      s.told = [...new Set([...s.told.split(','), ...hit.why.map(w => w.code)])].filter(Boolean).join(',');
      if (news.length) out.push({ agent: a, why: hit.why });
    }
    return out;
  }
  function mute(id) {
    const s = seen.get(id);
    if (!s) return false;
    reset(s); s.muted = now() + L.muteMs;
    return true;
  }
  return { note, usage, check, news: fresh_, mute };
};
module.exports.LIMITS = LIMITS;
