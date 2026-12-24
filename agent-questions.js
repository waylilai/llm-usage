// 等待中的問題只保存在 HTTP 連線；結束後交給 onFinish 存成決策紀錄（decision-log.js），不進 AI 事件紀錄。
// 支援 Claude Code（AskUserQuestion／PermissionRequest）、AGY（ask_question／沙箱外授權／計畫審核）與 Codex（PermissionRequest／request_user_input）。
const crypto = require('crypto');
const riskOf = require('./decision-risk');
const SOURCES = new Set(['claude', 'agy', 'codex']);
const ASK_TOOLS = { claude: new Set(['AskUserQuestion']), agy: new Set(['ask_question']), codex: new Set(['request_user_input']) };

module.exports = function createQuestions({ port, now = Date.now, ttl = 90000, isViewed = null, onFinish = null }) {
  const pending = new Map();
  let lastView = -Infinity;

  // outcome：answered 已回覆、deferred 交回終端機、timeout 逾時、cancelled AI 已繼續或中斷
  function finish(item, outcome, picks = null, note = '') {
    if (pending.get(item.agent) !== item) return;
    pending.delete(item.agent);
    clearTimeout(item.timer);
    if (onFinish) { try { onFinish({ id: item.id, agent: item.agent, cwd: item.cwd, kind: item.kind, questions: item.questions, risk: item.risk, waitMs: now() - item.at, outcome, picks, note }); } catch { /* 紀錄失敗不影響回覆 */ } }
    if (!item.res.destroyed) {
      const payload = note ? { picks, note } : { picks };
      item.res.end(JSON.stringify(payload));
    }
  }
  function cancel(agent) { const item = pending.get(agent); if (item) finish(item, 'cancelled'); }
  function attach(list) {
    return list.map(a => {
      const item = pending.get(a.id);
      return item
        ? { ...a, state: 'waiting', wait: 'answer', decision: { id: item.id, kind: item.kind, questions: item.questions, until: item.until, at: item.at, risk: item.risk } }
        : a;
    });
  }
  function open(ev, res) {
    const qs = ev && ev.questions;
    const viewed = (now() - lastView <= 12000) || (typeof isViewed === 'function' && !!isViewed());
    if (!viewed || !ev || !SOURCES.has(ev.source)) return false;
    const isAsk = ev.event === 'tool' && ASK_TOOLS[ev.source]?.has(ev.tool);
    const isApprove = ev.event === 'waiting';
    if ((!isAsk && !isApprove) || !/^[\w.-]{1,120}$/.test(String(ev.session || '')) || !Array.isArray(qs) || !qs.length || qs.length > 4) return false;
    const valid = s => typeof s === 'string' && s.trim() && s.length <= 4096;
    if (!qs.every(q => q && valid(q.question) && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 12 &&
      q.options.every(o => o && valid(o.label) && (!o.description || valid(o.description))) &&
      new Set(q.options.map(o => o.label)).size === q.options.length) ||
      new Set(qs.map(q => q.question)).size !== qs.length) return false;
    const agent = ev.source + ':' + ev.session;
    if (pending.has(agent) || pending.size >= 32) return false;
    const kind = ev.kind === 'approve' || isApprove ? 'approve' : 'ask';
    const item = {
      agent, res, kind, id: crypto.randomUUID(), at: now(), until: now() + ttl, cwd: String(ev.cwd || ''),
      questions: qs.map(q => ({
        question: q.question,
        multiSelect: q.multiSelect === true,
        allowCustom: q.allowCustom === true,
        options: q.options.map(o => ({ label: o.label, description: o.description || '' }))
      }))
    };
    item.risk = riskOf(item);
    pending.set(agent, item);
    item.timer = setTimeout(() => finish(item, 'timeout'), ttl);
    res.on('close', () => finish(item, 'cancelled'));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.flushHeaders();
    return true;
  }
  async function handle(req, res) {
    const fail = n => { res.writeHead(n); res.end(); };
    const okOrigin = req.headers.origin === 'http://127.0.0.1:' + port || req.headers.origin === 'http://localhost:' + port;
    if (req.method !== 'POST' || !okOrigin ||
      req.headers['x-widget-action'] !== 'answer' || !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return fail(403);
    try {
      const chunks = []; let size = 0;
      for await (const c of req) { if ((size += c.length) > 12288) return fail(413); chunks.push(c); }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const { agent, id, picks } = body;
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 2000) : '';
      const item = pending.get(agent);
      if (!item || item.id !== id || item.until <= now() || item.res.destroyed) return fail(409);
      if (picks !== null) {
        if (!Array.isArray(picks) || picks.length !== item.questions.length) return fail(400);
        const okRows = picks.every((row, i) => {
          const q = item.questions[i];
          if (!Array.isArray(row)) return false;
          if (!row.length) return !!(note && item.questions.length === 1 && q.allowCustom);
          if (!q.multiSelect && row.length !== 1) return false;
          return new Set(row).size === row.length && row.every(n => Number.isInteger(n) && n >= 0 && n < q.options.length);
        });
        if (!okRows) return fail(400);
      }
      finish(item, picks === null ? 'deferred' : 'answered', picks, note);
      res.writeHead(204); res.end();
    } catch { return fail(400); }
  }
  return { open, handle, cancel, attach, hasPending: () => pending.size > 0, view() { lastView = now(); } };
};
