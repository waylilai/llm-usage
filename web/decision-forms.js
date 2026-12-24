// 看板與 3D 監控島共用同一套回覆流程，各自保留正在編輯的表單。
// 工具名稱與固定用語統一以中文顯示；指令、檔名、AI 自己寫的題目保持原文，才不會看錯要核准的內容。
window.DecisionText = (() => {
  const TOOLS = {
    Bash: '執行指令', PowerShell: '執行 PowerShell 指令', shell: '執行指令', exec_command: '執行指令', run_command: '執行指令',
    Edit: '編輯檔案', MultiEdit: '編輯檔案', edit_file: '編輯檔案', apply_patch: '修改檔案', Write: '寫入檔案', write_file: '寫入檔案',
    NotebookEdit: '編輯筆記本', Read: '讀取檔案', Glob: '尋找檔案', Grep: '搜尋內容', WebFetch: '讀取網頁', WebSearch: '搜尋網路',
    Agent: '指派小幫手', Task: '指派小幫手', Skill: '使用技能', ExitPlanMode: '核准計畫', AskUserQuestion: '提問',
    ask_question: '提問', request_user_input: '提問'
  };
  const tool = name => Object.hasOwn(TOOLS, name) ? TOOLS[name] : String(name || '');
  const phrase = s => String(s || '').replace(/切回 CLI/g, '切回終端機');
  function question(decision, q) {
    if (decision.kind !== 'approve') return q.question;
    const [head, ...rest] = q.question.split('\n');
    return [head.replace(/執行「([^」]+)」/, (all, name) => Object.hasOwn(TOOLS, name) ? `「${TOOLS[name]}」` : all), ...rest].join('\n');
  }
  // 單一題的單選（含核准／拒絕）可以在機器人頭上一鍵送出；多題、複選或選項太多時改開完整表單
  const quick = d => !!d && d.questions.length === 1 && !d.questions[0].multiSelect && d.questions[0].options.length <= 4;
  return { tool, phrase, question, quick };
})();
window.createDecisionForms = function createDecisionForms(isDemo) {
  // 保留表單節點，避免監控輪詢重繪時遺失已選答案。
  const forms = new Map();
  function questionForm(agent) {
    const decision = agent.decision;
    const demo = isDemo();
    if (forms.has(decision.id)) return forms.get(decision.id);
    const form = document.createElement('form');
    forms.set(decision.id, form);
    form.className = 'robot-form' + (decision.kind === 'approve' ? ' is-approve' : '');
    const add = (parent, tag, text) => {
      const el = document.createElement(tag);
      if (text) el.textContent = text;
      parent.append(el); return el;
    };
    const head = add(form, 'div'); head.className = 'rf-head';
    const ttl = add(head, 'strong', demo ? '示範題 · 不會傳送' : (decision.kind === 'approve' ? '🛡️ 權限／審核決策' : '🙋 AI 提問決策'));
    ttl.className = 'rf-title';
    const cd = add(head, 'span'); cd.className = 'rf-cd';
    if (decision.until) {
      const paintCd = () => {
        const sec = Math.max(0, Math.ceil((decision.until - Date.now()) / 1000));
        cd.textContent = sec > 0 ? `剩 ${sec} 秒` : '即將交回終端機';
        cd.classList.toggle('urg', sec > 0 && sec <= 20);
      };
      paintCd();
      const iv = setInterval(() => {
        if (!forms.has(decision.id)) { clearInterval(iv); return; }
        paintCd();
      }, 1000);
    }
    if (decision.risk?.level === 'high') add(form, 'p', '⚠️ 高風險：' + decision.risk.why).className = 'rf-risk';
    // 只有一題單選：選項做成圖卡，點一下就送出；複選或多題則勾選後再送出
    const oneTap = decision.questions.length === 1 && !decision.questions[0].multiSelect;
    const rows = decision.questions.map((q, i) => {
      const group = add(form, 'fieldset');
      add(group, 'legend', window.DecisionText.question(decision, q) + (q.multiSelect ? '（可複選）' : ''));
      return q.options.map((o, j) => {
        if (oneTap) {
          const approve = decision.kind === 'approve';
          const tile = add(group, 'button');
          tile.type = 'button';
          tile.className = 'rf-tile' + (approve ? (j ? ' rf-deny' : ' rf-allow') : '');
          const mark = /^(✅|❌)\s*/.exec(o.label);
          add(tile, 'b', approve && mark ? mark[1] : String(j + 1));
          const body = add(tile, 'span', approve && mark ? o.label.slice(mark[0].length) : o.label);
          if (o.description) add(body, 'small', approve ? window.DecisionText.phrase(o.description) : o.description);
          tile.onclick = () => submit(false, [[j]]);
          return { checked: false, value: j };
        }
        const label = add(group, 'label');
        label.className = 'rf-opt';
        const input = add(label, 'input');
        input.type = q.multiSelect ? 'checkbox' : 'radio'; input.name = 'q' + i; input.value = j;
        const span = add(label, 'span', o.label);
        if (o.description) add(span, 'small', decision.kind === 'approve' ? window.DecisionText.phrase(o.description) : o.description);
        return input;
      });
    });
    let noteInp = null;
    if (decision.questions.some(q => q.allowCustom) || decision.kind === 'approve' || decision.questions.length === 1) {
      noteInp = add(form, 'input');
      noteInp.type = 'text';
      noteInp.className = 'rf-note';
      noteInp.maxLength = 500;
      noteInp.placeholder = decision.kind === 'approve' ? '選填：輸入補充指示或拒絕原因…' : (oneTap ? '選填：先輸入補充說明，再點選項' : '選填：自訂回覆或補充說明');
      noteInp.addEventListener('keydown', e => e.stopPropagation());
    }
    const msg = add(form, 'div'); msg.setAttribute('role', 'status'); msg.className = 'rf-msg';
    const acts = add(form, 'div'); acts.className = 'rf-acts';
    let busy = false;
    async function submit(skip, forcedPicks = null) {
      if (busy) return;
      const note = noteInp ? noteInp.value.trim() : '';
      const picks = skip ? null : (forcedPicks || rows.map(row => row.filter(x => x.checked).map(x => +x.value)));
      const singleCustomOk = !skip && picks && picks.length === 1 && !picks[0].length && !!note && !!decision.questions[0]?.allowCustom;
      if (picks && !singleCustomOk && picks.some(row => !row.length)) { msg.textContent = '請先選擇一個選項（或輸入自訂回覆）。'; return; }
      busy = true; msg.textContent = '傳送中…';
      const lock = on => form.querySelectorAll('input,button').forEach(el => el.disabled = on);
      lock(true);
      if (demo) {
        msg.textContent = '示範完成，未傳送到 AI（2 秒後可重新測試）。';
        setTimeout(() => { busy = false; lock(false); msg.textContent = ''; }, 2000);
        return;
      }
      try {
        const body = note ? { agent: agent.id, id: decision.id, picks, note } : { agent: agent.id, id: decision.id, picks };
        const r = await fetch('/api/agent-answer', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-widget-action': 'answer' },
          body: JSON.stringify(body)
        });
        if (r.status === 409) { msg.textContent = '題目已逾時或已回覆，請查看原終端機視窗。'; return; }
        if (!r.ok) throw Error();
        msg.textContent = skip ? '已交回原終端機視窗。' : '✓ 已送出，AI 繼續執行中…';
        setTimeout(() => window.dispatchEvent(new Event('robot-refresh')), 600);
      } catch { busy = false; lock(false); msg.textContent = '傳送失敗，請重試或切回終端機確認。'; }
    }
    if (!oneTap) add(acts, 'button', '送出決定').className = 'rf-send';
    else if (decision.kind !== 'approve' && decision.questions[0].allowCustom) add(acts, 'button', '只送出文字回覆').className = 'rf-send';
    const defer = add(acts, 'button', '交回終端機'); defer.type = 'button'; defer.className = 'rf-defer'; defer.hidden = !!demo;
    // 機器人頭上的按鈕也走這裡：同一個忙碌鎖，不會和表單重複送出；表單裡已輸入的補充說明會一併送出
    form.decide = async index => { await submit(false, [[index]]); return { text: msg.textContent, retry: !busy }; };
    form.defer = async () => { await submit(true); return { text: msg.textContent, retry: !busy }; };
    form.say = text => { if (!busy) msg.textContent = text; };
    form.onsubmit = e => { e.preventDefault(); submit(false); };
    defer.onclick = () => submit(true);
    return form;
  }
  function prune(list) {
    for (const id of forms.keys()) if (!list.some(a => a.decision?.id === id)) forms.delete(id);
  }
  return { forms, questionForm, prune };
};
