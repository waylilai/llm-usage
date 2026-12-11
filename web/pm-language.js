// Small, explicit local language rules. This module never calls a model or executes text.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PMLanguage = api;
})(typeof window === 'object' ? window : globalThis, () => {
  function number(text) {
    if (/^\d+$/.test(text)) return Number(text);
    const digits = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    if (text.includes('十')) { const [a, b] = text.split('十'); return (a ? digits[a] : 1) * 10 + (b ? digits[b] : 0); }
    return digits[text];
  }
  function dayStart(time) { const d = new Date(time); d.setHours(0, 0, 0, 0); return d; }
  function temporal(text, now = Date.now()) {
    const d = dayStart(now), warnings = [], consumed = [];
    let explicitDate = false;
    const full = text.match(/(20\d{2})[-/](\d{1,2})[-/](\d{1,2})/), short = !full && text.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|[上下午晚早中凌\d]|$)/);
    if (full || short) {
      const m = full || short, year = full ? +m[1] : d.getFullYear(), month = +(full ? m[2] : m[1]), date = +(full ? m[3] : m[2]);
      d.setFullYear(year, month - 1, date); explicitDate = true; consumed.push(m[0]);
      if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== date) return { invalid: true, warnings: ['日期不存在，請修改日期。'], consumed };
    } else {
      const relative = text.match(/大後天|後天|明天|明日|今天|今日/), week = text.match(/(下週|下周|本週|這週|週|周)([一二三四五六日天])/);
      if (relative) { d.setDate(d.getDate() + ({ 大後天: 3, 後天: 2, 明天: 1, 明日: 1, 今天: 0, 今日: 0 }[relative[0]])); explicitDate = true; consumed.push(relative[0]); }
      else if (week) {
        const target = '一二三四五六日'.indexOf(week[2] === '天' ? '日' : week[2]), weekday = (d.getDay() + 6) % 7;
        let delta = target - weekday;
        if (/下/.test(week[1])) delta += 7;
        else if (/^(週|周)$/.test(week[1]) && delta < 0) delta += 7;
        d.setDate(d.getDate() + delta); explicitDate = true; consumed.push(week[0]);
      }
    }
    const times = [...text.matchAll(/(上午|早上|下午|晚上|中午|凌晨)?\s*(\d{1,2}|[一二三四五六七八九十兩]{1,3})(?::(\d{2})|[點時](?:(半|一刻|三刻)|(\d{1,2})分?)?)/g)];
    const parseClock = m => {
      let hour = number(m[2]), minute = m[3] !== undefined ? +m[3] : m[4] ? ({ 半: 30, 一刻: 15, 三刻: 45 }[m[4]]) : +(m[5] || 0);
      if (hour > 23 || minute > 59 || (m[1] && hour > 12)) return null;
      if (['下午', '晚上', '中午'].includes(m[1]) && hour < 12) hour += 12;
      if (['上午', '早上', '凌晨'].includes(m[1]) && hour === 12) hour = 0;
      const value = new Date(d); value.setHours(hour, minute, 0, 0); return value.getTime();
    };
    const ambiguous = times.some(m => !m[1] && m[3] === undefined && number(m[2]) >= 1 && number(m[2]) <= 12);
    const durationMatch = text.match(/(\d+(?:\.\d+)?|[一二三四五六七八九十兩]{1,3})\s*(小時|分鐘)/);
    let duration = durationMatch ? (number(durationMatch[1]) || Number(durationMatch[1])) * (durationMatch[2] === '小時' ? 60 : 1) : 30;
    if (/半小時/.test(text)) duration = 30;
    if (!Number.isFinite(duration) || duration < 5 || duration > 1440) { warnings.push('時長請設為 5–1440 分鐘。'); duration = 30; }
    let startsAt = times.length && !ambiguous ? parseClock(times[0]) : null;
    if (times.length && startsAt === null) warnings.push(ambiguous ? '時間未指定上午或下午，請在卡片中補上；也可用 15:00。' : '時間格式不正確，請重新設定。');
    let endsAt = startsAt !== null ? startsAt + duration * 60000 : null;
    if (startsAt !== null && times[1]) { endsAt = parseClock(times[1]); if (!endsAt || endsAt <= startsAt) { warnings.push('結束時間必須晚於開始時間，請確認是否跨日。'); endsAt = null; } }
    if (times.length && !explicitDate) warnings.push('未指定日期，先以今天作為草稿，請確認。');
    if (startsAt !== null && startsAt < now) warnings.push('這個時間已過，請確認日期。');
    consumed.push(...times.map(m => m[0])); if (durationMatch) consumed.push(durationMatch[0]);
    return { date: d.getTime(), explicitDate, startsAt, endsAt, duration, warnings, consumed };
  }
  function interpret(text, now = Date.now()) {
    const input = String(text || '').trim();
    if (/^(你好|嗨|hello|hi)[！!。\s]*$/i.test(input)) return { query: 'help' };
    if (/^(?:幫我|請)?(?:排|安排)(?:今天|明天)(?:的)?(?:工作|待辦|任務|行程)?[！!。\s]*$/.test(input)) return { query: 'plan', day: input.includes('明天') ? 1 : 0 };
    if (/^(?:幫我|請)?(?:看看|列出|查看|顯示|整理)?(?:今天|明天|本週|這週)?(?:的)?(?:行程|待辦|任務|收件匣)(?:有哪些|清單)?[？?！!。\s]*$/.test(input)) return { query: input.includes('行程') ? 'agenda' : 'tasks', day: input.includes('明天') ? 1 : 0, week: /本週|這週/.test(input) };
    const kind = /^(?:幫我)?(?:記錄|記下|備忘|筆記)/.test(input) ? 'note' : /待決策|需要決定|決策|要不要/.test(input) ? 'decision' : /會議|開會|看診|吃飯|聚餐|運動|健身|約會|行程|提醒我|預約|休假|放假|旅行|出差|生日/.test(input) || /(?:安排|排定).*(?:點|\d:\d)/.test(input) ? 'event' : 'task';
    const t = temporal(input, now);
    const owner = input.match(/(?:指派給|指派|交給|@)\s*([^\s，,：:]{1,20}?)(?=\s|[，,：:]|今天|明天|後天|下週|週|做|處理|整理|安排|準備|完成|$)/);
    let title = input;
    if (kind !== 'note') { for (const part of t.consumed || []) title = title.replace(part, ' '); if (owner) title = title.replace(owner[0], ' '); }
    title = title.replace(/^(?:幫我|請)?\s*(?:安排|新增|建立|排定|記錄|記下|備忘|筆記|待辦|任務|決策|待決策)?\s*[:：]?\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 160) || input.slice(0, 160);
    const item = { kind, title, details: input, assignee: owner ? owner[1] : '我', project: '個人', priority: /緊急|重要|高優先/.test(input) ? 'high' : 'normal', status: kind === 'decision' ? 'waiting' : 'todo', startsAt: null, endsAt: null, dueAt: null, durationMinutes: t.duration || 30, allDay: false, remindMinutes: kind === 'event' ? 10 : -1, options: [] };
    if (kind === 'event' && !t.invalid) {
      item.startsAt = t.startsAt; item.endsAt = t.endsAt;
      if (t.explicitDate && !t.consumed.some(p => /[點時:]\d?|上午|下午|晚上/.test(p))) { const end = new Date(t.date); end.setDate(end.getDate() + 1); item.startsAt = t.date; item.endsAt = end.getTime(); item.allDay = true; item.remindMinutes = -1; t.warnings.push('未指定時間，先列為整天行程，請確認。'); }
    }
    if (kind === 'task' && t.explicitDate && !t.invalid) { const due = new Date(t.date); due.setHours(23, 59, 0, 0); item.dueAt = t.startsAt || due.getTime(); }
    const options = input.split(/\s*[|｜]\s*/);
    if (kind === 'decision' && options.length > 1) { item.title = options.shift().replace(/^.*?決策[:：]?/, '').trim() || title; item.options = options.slice(0, 5).map((label, i) => ({ id: String(i + 1), label: label.slice(0, 120) })); }
    return { item, warnings: kind === 'note' ? [] : t.warnings, needsTime: kind === 'event' && (!item.startsAt || !item.endsAt) };
  }
  const conflicts = (item, items) => !item.startsAt || !item.endsAt ? [] : items.filter(x => x.id !== item.id && x.status !== 'archived' && x.status !== 'done' && (x.assignee || '我') === (item.assignee || '我') && x.startsAt && x.endsAt && x.startsAt < item.endsAt && x.endsAt > item.startsAt).map(x => ({ id: x.id, title: x.title, startsAt: x.startsAt, endsAt: x.endsAt }));
  return { number, temporal, interpret, conflicts, dayStart };
});
