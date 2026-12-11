(() => {
  const native = window.pmAPI, standalone = document.body.classList.contains('pm-standalone');
  const disabled = !native && (location.protocol === 'file:' || new URLSearchParams(location.search).has('demo'));
  const launch = document.createElement('button'); launch.className = 'pm-launcher'; launch.textContent = '💬 總 PM'; launch.type = 'button';
  launch.disabled = disabled; launch.title = disabled ? '請開啟桌面程式的即時儀表板使用總 PM' : '指派紀錄、待決策與個人行程';
  document.body.append(launch); if (disabled) return;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const local = { get: key => { try { return localStorage.getItem(key) || ''; } catch { return ''; } }, set: (key, value) => { try { localStorage.setItem(key, value); } catch {} } };
  const errorText = error => {
    if (error?.name === 'AbortError') return '讀取逾時，請稍後重試；草稿仍保留。';
    const text = String(error?.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
    return /Failed to fetch|NetworkError|fetch failed/i.test(text) ? '無法連接本機服務，請確認桌面程式已開啟。' : text;
  };
  const uid = () => crypto.randomUUID();
  const pad = n => String(n).padStart(2, '0');
  const day = value => { const d = new Date(value); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dateInput = value => { if (!value) return ''; const d = new Date(value); return `${day(value)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const when = value => value ? new Date(value).toLocaleString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '未排時間';
  const kindText = { task: '任務', event: '行程', note: '筆記', decision: '待決策' }, statusText = { todo: '待辦', doing: '進行中', waiting: '等待', done: '完成', archived: '封存' };
  let token = '', busy = false, state = { revision: -1, threads: [], items: [], audit: [] }, threadId = local.get('pm-current-thread'), tab = 'chat', opened = false, editor = null, restoreFocus, pendingTurn = null, sessionState = null, sessionKey = '', sessionRequest = 0;
  async function request(path, method = 'GET', data) {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), method === 'POST' ? 120000 : 10000);
    try {
      if (!token) { const session = await fetch('/api/pm/session', { headers: { 'X-Widget-Action': 'pm' }, cache: 'no-store', signal: controller.signal }); if (!session.ok) throw new Error('請確認桌面程式已開啟，並從本機儀表板進入'); token = (await session.json()).token; }
      const response = await fetch('/api/pm/' + path, { method, headers: { 'X-Widget-Action': 'pm', 'X-PM-Token': token, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined, cache: 'no-store', signal: controller.signal });
      const result = await response.json(); if (!response.ok) { if (response.status === 403) token = ''; throw new Error(result.error || '無法完成操作'); } return result;
    } finally { clearTimeout(timeout); }
  }
  const api = native || { get: () => request('state'), action: (action, input) => request('action', 'POST', { action, input }), handoff: id => request('handoff?id=' + encodeURIComponent(id)), exportIcs: () => request('export'), exportBackup: () => request('backup') };
  const panel = document.createElement('section'); panel.className = 'pm-panel'; panel.hidden = !standalone;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'pmTitle');
  panel.innerHTML = `<header class="pm-header"><span class="pm-avatar" aria-hidden="true">🧭</span><div><h2 id="pmTitle">總 PM</h2><small>聊天、整理、交辦都在同一個輸入框</small></div><button type="button" class="pm-chip" id="pmLoginChip" data-cmd="login-panel" aria-expanded="false" aria-controls="pmLogin">確認登入中…</button><div class="pm-header-actions"><button type="button" data-cmd="backup" title="備份所有已保存的對話、決策與行程">備份</button><button type="button" data-cmd="refresh" aria-label="重新載入 PM">↻</button><button type="button" data-cmd="close" aria-label="關閉總 PM">✕</button></div></header>
    <section class="pm-login" id="pmLogin" hidden aria-label="總 PM 登入與模型">
      <div class="pm-login-top"><h3>總 PM 用哪個登入回答你</h3><button type="button" class="pm-ghost" data-cmd="login-panel">收起</button></div>
      <div class="pm-login-pick">
        <label>來源<select id="pmModelSource" aria-label="總 PM 模型登入來源"><option value="auto">自動：第一個可用的 Claude／Codex 登入</option><option value="local">本機整理（不送出內容）</option></select></label>
        <label>模型<input id="pmModelName" list="pmModelChoices" maxlength="100" placeholder="留空＝命令列預設" aria-label="總 PM 模型名稱"><datalist id="pmModelChoices"></datalist></label>
        <button type="button" data-cmd="model-apply">套用</button><button type="button" data-cmd="model-refresh">重新確認登入</button>
      </div>
      <p class="pm-login-now" id="pmModelStatus" role="status"></p>
      <div class="pm-auto" id="pmAuto">
        <h3>總 PM 可以自己做到哪裡</h3>
        <label><input type="checkbox" id="pmAutoApply"><span><b>記錄與安排直接做</b>：要我記下來、排時間、改某一項時直接存入，訊息下方會有「復原」。關掉的話每次都先給你確認。</span></label>
        <label><input type="checkbox" id="pmAutoDispatch"><span><b>派工直接執行</b>：總 PM 判斷某個任務適合丟給模型跑時直接開跑。這會花掉該帳號的額度，所以預設是先問你一次。</span></label>
      </div>
      <details class="pm-smart" id="pmSmart"><summary>聰明功能：簡報、提醒、快速記事、同步、記憶</summary><div id="pmSmartBody"></div></details>
      <div class="pm-login-list" id="pmLoginList"></div>
      <p class="pm-login-foot">額度小工具讀的是瀏覽器登入（Cookie），總 PM 用的是命令列登入，兩者各自獨立；小工具看得到額度不代表命令列已經登入。</p>
    </section>
<div class="pm-body"><aside class="pm-sidebar" aria-label="PM 對話"><button type="button" class="pm-primary" data-cmd="new-thread">＋ 新對話</button><div id="pmThreads"></div></aside>
    <main class="pm-main"><nav class="pm-tabs" aria-label="總 PM 分頁"><button type="button" data-tab="chat">對話</button><button type="button" data-tab="items">收件匣</button><button type="button" data-tab="jobs" id="pmJobsTab">派工</button><button type="button" data-tab="agenda">個人行程</button><button type="button" data-tab="schedule">排程列表</button><button type="button" data-tab="sessions">Sessions</button><button type="button" data-tab="history">處理紀錄</button></nav>
    <div class="pm-list-tools" id="pmListTools" hidden><input id="pmSearch" placeholder="搜尋標題、負責人或專案" aria-label="搜尋事項"><select id="pmKind" aria-label="事項種類"><option value="all">全部種類</option><option value="task">任務</option><option value="decision">待決策</option><option value="note">筆記</option><option value="event">行程</option></select><select id="pmStatus" aria-label="事項狀態"><option value="active">未完成</option><option value="all">所有狀態</option><option value="done">完成</option><option value="archived">封存</option></select><button type="button" data-cmd="answer-all">送出已填決定</button></div>
    <div class="pm-list-tools" id="pmAgendaTools" hidden><button type="button" data-cmd="today">今天</button><input id="pmDate" type="date" aria-label="選擇行程日期"><button type="button" data-cmd="export">匯出 .ics</button><button type="button" data-cmd="plan">排這天待辦</button></div>
    <div class="pm-shortcuts" id="pmShortcuts"><button type="button" data-example="今天行程">今天行程</button><button type="button" data-example="交給小王 明天整理月報">指派任務</button><button type="button" data-example="明天下午3點開會1小時">新增行程</button><button type="button" data-example="待決策：週末去哪裡 | 爬山 | 看電影">待決策</button><button type="button" data-example="安排今天工作">排今天待辦</button><button type="button" data-example="晨報">今日簡報</button><button type="button" data-example="額度">額度與 API</button><button type="button" data-example="有哪些逾期的？">查逾期</button><button type="button" data-example="週回顧">週回顧</button><button type="button" data-example="記住：">記住偏好</button></div>
    <button type="button" class="pm-jobbar" id="pmJobBar" data-tab="jobs" hidden></button><div class="pm-view" id="pmView"></div><p class="pm-feedback" id="pmFeedback" role="status"></p><form class="pm-compose" id="pmCompose"><textarea id="pmInput" maxlength="4000" placeholder="想到什麼就說。要我記下來、排時間或改哪一項，直接講就好。" aria-label="給總 PM 的訊息"></textarea><div class="pm-compose-actions"><small>Ctrl／⌘ + Enter 送出 · 草稿保留於此瀏覽器</small><button type="submit" class="pm-primary" id="pmSend">送出</button></div></form></main></div><div class="pm-editor" id="pmEditor" hidden></div>`;
  const backdrop = document.createElement('div'); backdrop.className = 'pm-backdrop'; backdrop.hidden = true; document.body.append(backdrop, panel); backdrop.onclick = () => close();
  const $ = id => panel.querySelector('#' + id);
  $('pmDate').value = day(Date.now());
  const feedback = text => { $('pmFeedback').textContent = text || ''; };
  const current = () => state.threads.find(t => t.id === threadId);
  function draftKey() { return 'pm-draft:' + threadId; }
  function renderThreads() {
    $('pmThreads').innerHTML = state.threads.map(t => `<button type="button" class="pm-thread" data-thread="${esc(t.id)}" aria-current="${t.id === threadId}" title="${esc(t.title)}">${esc(t.title)}</button>`).join('');
  }
  // 「已存入」卡片：任務直接給「派給模型做」；復原要寫清楚是刪除還是改回去，避免想派工卻按到復原
  function appliedHtml(applied) {
    const a = (state.audit || []).find(x => x.id === applied.auditId), item = a?.itemId ? state.items.find(x => x.id === a.itemId) : null;
    const undoText = a?.undone ? '' : a?.undo?.kind === 'create' ? '撤銷（刪除這項）' : '復原修改';
    const open = item && item.kind === 'task' && !['done', 'archived'].includes(item.status), running = open && (state.jobs || []).some(j => j.itemId === item.id && j.status === 'running');
    return `<div class="pm-done"><span>✓ 已存入${item ? '：' + esc(item.title) : '紀錄'}${a?.undone ? '（已撤銷）' : ''}</span>${open ? `<button type="button" class="pm-primary" data-dispatch="${esc(item.id)}" ${running ? 'disabled title="這項已有模型在處理"' : ''}>派給模型做</button>` : ''}${undoText ? `<button type="button" class="pm-ghost" data-undo="${esc(applied.auditId)}" data-undo-label="${esc(undoText)}">${esc(undoText)}</button>` : ''}</div>`;
  }
  function proposalHtml(p) {
    if (p.action === 'postpone') return p.confirmed ? '<div class="pm-proposal">✓ 已順延到明天</div>' : `<div class="pm-proposal"><b>要順延到明天嗎？</b><ul>${(p.titles || []).filter(Boolean).map(t => `<li>${esc(t)}</li>`).join('')}</ul><button type="button" class="pm-primary" data-postpone="${esc(p.id)}">全部順延到明天</button></div>`;
    if (p.action === 'dispatch') {
      const pending=p.status==='pending' && p.expiresAt>Date.now(), item = state.items.find(x => x.id === p.itemId), canRetry = !pending && p.status !== 'approved' && item && !['done','archived'].includes(item.status);
      return `<div class="pm-proposal"><b>總 PM 詢問：是否同意這次派工？</b><p>任務：${esc(p.title)}</p><p>推薦執行來源：${esc(p.sourceName)} · ${esc(p.email)} · ${esc(p.model || '來源預設模型')}</p>${p.quota ? `<p>🔋 來源監控：${esc(p.quota)}</p>` : ''}${p.quotaWarning ? `<p class="pm-warn">⚠ ${esc(p.quotaWarning)}</p>` : ''}<p>理由：${esc(p.reason)}</p>${p.recommendation ? `<p>${esc(p.recommendation)}。 ${esc(p.timing)}</p>` : ''}<p class="pm-job-result">交付要求：${esc(p.instruction)}</p><p>送出此任務內容及交付要求，使用所選個人方案額度。只執行這一次；重試或更改都需重新詢問。${pending ? ` <b>這張確認卡到 ${esc(when(p.expiresAt))} 前有效。</b>` : ''}</p>${pending ? `<button type="button" data-approve-dispatch="${esc(p.id)}">同意這次派工並執行</button>${p.reviewer ? `<p>審查來源：${esc(p.reviewer.sourceName)} · ${esc(p.reviewer.email)} · ${esc(p.reviewer.model || '來源預設模型')}</p><p>雙模型模式會將任務要求及初稿送交審查模型，並額外使用該來源的額度。${p.reviewer.quota ? ' 來源監控：' + esc(p.reviewer.quota) : ' 額度未知。'} ${esc(p.reviewer.quotaWarning || '')}</p><button type="button" data-approve-dispatch="${esc(p.id)}" data-cross-review="true">同意雙模型執行與審查</button>` : p.recommendation ? '<p>連接第二個模型來源後可使用交叉審查。</p>' : ''}<button type="button" data-decline-dispatch="${esc(p.id)}">不同意，不執行</button>` : `<p>${esc(({approved:'已確認送出，進度看上方的派工列或「派工」分頁',declined:'你已拒絕'})[p.status] || '這張確認卡已過期（超過 10 分鐘沒按），沒有派出去')}</p>${canRetry ? `<button type="button" class="pm-primary" data-dispatch="${esc(item.id)}">重新產生確認卡</button>` : ''}`}</div>`;
    }
    if (p.confirmed) return `<div class="pm-proposal">✓ 已存入本機${p.itemId ? ' · ' + esc(p.itemId) : ''}</div>`;
    const content = p.action === 'plan' ? (p.changes || []).map(x => `<li>${esc(x.title)} · ${esc(when(x.startsAt))}–${esc(when(x.endsAt))}</li>`).join('') : `<li>${esc(kindText[p.item.kind])}：${esc(p.item.title)}</li><li>負責人：${esc(p.item.assignee)}（尚未交付）</li><li>${esc(p.item.startsAt ? when(p.item.startsAt) + '–' + when(p.item.endsAt) : p.item.dueAt ? '期限 ' + when(p.item.dueAt) : '尚未排時間')}</li>`;
    return `<div class="pm-proposal"><b>待確認草稿</b><ul>${content}</ul>${(p.warnings || []).map(x => `<p class="pm-warn">${esc(x)}</p>`).join('')}<button type="button" class="pm-primary" data-proposal="${esc(p.id)}" ${p.action === 'plan' && !p.changes.length ? 'disabled' : ''}>${p.action === 'plan' ? '套用這份排程' : '確認／修改後存入紀錄'}</button></div>`;
  }
  // 對話捲動：剛進入對話（開視窗、切回對話分頁、換對話串、派工後跳回來）一律顯示最新訊息；
  // 在對話裡往上捲著看時，畫面更新要留在原位。以前是用「上一個分頁」的捲動位置判斷，會被彈到最上面。
  let chatView = '', chatStick = true, chatTop = 0;
  function renderChat() {
    const v = $('pmView'), key = 'chat:' + threadId;
    if (chatView !== key) { chatView = key; chatStick = true; }
    const nearBottom = chatStick;
    $('pmView').innerHTML = `<div class="pm-chat">${(current()?.messages || []).map(m => `<article class="pm-message" data-role="${esc(m.role)}"><small>${m.role === 'user' ? '你' : m.model ? esc('總 PM · ' + m.model.name + ' · ' + m.model.model) : '總 PM · 本機整理'} · ${esc(when(m.at))}</small><span>${esc(m.text)}</span>${m.applied ? appliedHtml(m.applied) : ''}${m.remembered ? `<div class="pm-done"><span>🧠 已記住：${esc(m.remembered)}</span></div>` : ''}${m.applyError ? `<div class="pm-done" data-state="bad"><span>⚠ 沒有自動存入：${esc(m.applyError)}</span></div>` : ''}${m.proposal ? proposalHtml(m.proposal) : ''}</article>`).join('')}</div>`;
    v.scrollTop = nearBottom ? v.scrollHeight : chatTop;
  }
  // ---------- 派工進度：一眼看到每項派工在哪一關 ----------
  const STAGES = [['confirm', '⏸ 等你確認'], ['running', '⏳ 處理中'], ['review', '📝 待驗收'], ['failed', '⚠ 失敗'], ['accepted', '✓ 已驗收／結束']];
  function pendingApprovals() {
    const t = Date.now();
    return state.threads.flatMap(th => th.messages.filter(m => m.proposal?.action === 'dispatch' && m.proposal.status === 'pending' && (!m.proposal.expiresAt || m.proposal.expiresAt > t)).map(m => ({ ...m.proposal, threadId: th.id })));
  }
  function jobStage(j) { if (j.status !== 'running') return j.status; return j.reviewer && j.result ? 'reviewing' : 'drafting'; }
  function jobCounts() {
    const jobs = state.jobs || [];
    return { confirm: pendingApprovals().length, running: jobs.filter(j => j.status === 'running').length, review: jobs.filter(j => j.status === 'review').length, failed: jobs.filter(j => j.status === 'failed' && !j.dismissed).length };
  }
  function elapsed(ms) { const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`; }
  const JOB_LIMIT = 10 * 60000;
  function jobTimer(j) {
    if (j.status !== 'running') return '';
    const since = j.reviewer && j.result ? (j.reviewStartedAt || j.startedAt) : j.startedAt;
    return `<div class="pm-job-time"><span data-since="${Number(since) || 0}">已 ${esc(elapsed(Date.now() - since))}</span><span class="pm-muted"> · 每一步最多 10 分鐘，超過會自動停止</span><div class="pm-job-bar" aria-hidden="true"><i data-since-bar="${Number(since) || 0}" style="width:${Math.min(100, (Date.now() - since) / JOB_LIMIT * 100).toFixed(1)}%"></i></div></div>`;
  }
  function jobSteps(j) {
    const steps = [['已確認', true], [j.reviewer ? '寫初稿' : '模型處理', j.status !== 'running' || !!j.result || !j.reviewer]];
    if (j.reviewer) steps.push(['第二個模型審查', j.status !== 'running']);
    steps.push(['你驗收', j.status === 'accepted']);
    const now = j.status === 'running' ? (j.reviewer && j.result ? 2 : 1) : j.status === 'review' ? steps.length - 1 : -1;
    return `<ol class="pm-jobsteps">${steps.map(([label, done], i) => `<li data-state="${i === now ? 'now' : done ? 'done' : j.status === 'failed' && i === (j.result ? 2 : 1) ? 'bad' : 'todo'}">${esc(label)}</li>`).join('')}</ol>`;
  }
  function jobCard(j) {
    const item = state.items.find(x => x.id === j.itemId), stageText = { drafting: '模型正在處理', reviewing: '第二個模型正在審查初稿', review: '完成了，等你驗收', failed: '沒有完成', accepted: '已驗收，任務已標記完成', closed: '任務已完成，不需驗收' }[jobStage(j)];
    const who = `${esc(j.sourceName)} · ${esc(j.actualModel?.model || j.model || '預設模型')}${j.reviewer ? ` → 審查：${esc(j.reviewer.sourceName)}` : ''}`;
    const result = j.result ? `<details><summary>${j.status === 'running' ? '看初稿' : '看成果'}</summary><p class="pm-job-result">${esc(j.result)}</p>${j.reviewResult ? `<p><b>審查意見</b></p><p class="pm-job-result">${esc(j.reviewResult)}</p>` : ''}</details>` : '';
    return `<article class="pm-jobcard" data-stage="${esc(jobStage(j))}"><header><b>${esc(j.title)}</b><span class="pm-badge">${esc(stageText)}</span></header>
      <p class="pm-muted">${who} · 開始 ${esc(when(j.startedAt))}${j.finishedAt ? ' · 結束 ' + esc(when(j.finishedAt)) + '（花了 ' + esc(elapsed(j.finishedAt - j.startedAt)) + '）' : ''}</p>
      ${jobSteps(j)}${jobTimer(j)}
      ${j.error ? `<p class="pm-warn">原因：${esc(j.error)}</p>` : ''}${j.closedReason ? `<p class="pm-muted">${esc(j.closedReason)}</p>` : ''}${j.reviewError ? `<p class="pm-warn">審查：${esc(j.reviewError)}</p>` : ''}${result}
      <div class="pm-row">${j.status === 'review' ? `<button type="button" class="pm-primary" data-accept-job="${esc(j.id)}">驗收並將任務標記完成</button>` : ''}${j.resultFile && native?.openResult ? `<button type="button" data-open-result="${esc(j.resultFile)}">開啟成果檔</button>` : ''}${j.status === 'failed' && item && !['done', 'archived'].includes(item.status) ? `<button type="button" data-dispatch="${esc(item.id)}">再請總 PM 評估一次</button>` : ''}${item ? `<button type="button" class="pm-ghost" data-open-item="${esc(item.id)}">看這項任務</button>` : ''}</div></article>`;
  }
  function renderJobs() {
    const c = jobCounts(), jobs = (state.jobs || []).slice().sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0)), approvals = pendingApprovals();
    const ended = jobs.filter(j => j.status === 'accepted' || j.status === 'closed');
    const group = key => key === 'confirm' ? approvals : key === 'accepted' ? ended.slice(0, 10) : jobs.filter(j => j.status === key);
    const summary = `<div class="pm-jobsum">${STAGES.map(([k, label]) => `<a href="#pm-stage-${k}" class="pm-jobsum-item" data-stage="${k}"><span>${label}</span><b>${k === 'accepted' ? ended.length : c[k]}</b></a>`).join('')}</div>`;
    const sections = STAGES.map(([k, label]) => {
      const rows = group(k); if (!rows.length) return '';
      const body = k === 'confirm' ? rows.map(p => `<article class="pm-jobcard" data-stage="confirm"><header><b>${esc(p.title)}</b><span class="pm-badge">等你按同意才會開始</span></header><p class="pm-muted">建議：${esc(p.sourceName)} · ${esc(p.model || '預設模型')}${p.expiresAt ? ' · ' + esc(when(p.expiresAt)) + ' 前有效' : ''}</p><div class="pm-row"><button type="button" class="pm-primary" data-goto-approval="${esc(p.threadId)}">到對話裡確認</button></div></article>`).join('') : rows.map(jobCard).join('');
      return `<section id="pm-stage-${k}"><h3>${label}（${k === 'accepted' && ended.length > 10 ? '最近 10 項' : rows.length}）</h3>${body}</section>`;
    }).join('');
    $('pmView').innerHTML = summary + (sections || '<p class="pm-empty">還沒有派工。到「收件匣」的任務按「請總 PM 評估是否派工」，派出去之後就會出現在這裡。</p>');
  }
  // 頂端的進度列：任何分頁都看得到「有幾項在跑、幾項等你」
  function renderJobBar() {
    const c = jobCounts(), parts = [];
    if (c.running) parts.push(`⏳ ${c.running} 項處理中`); if (c.review) parts.push(`📝 ${c.review} 項待驗收`); if (c.confirm) parts.push(`⏸ ${c.confirm} 項等你確認`); if (c.failed) parts.push(`⚠ ${c.failed} 項失敗`);
    const tabEl = $('pmJobsTab'); if (tabEl) tabEl.textContent = '派工' + (c.running || c.review || c.confirm ? `（${c.running + c.review + c.confirm}）` : '');
    const bar = $('pmJobBar'); if (!bar) return;
    bar.hidden = !parts.length || tab === 'jobs'; bar.textContent = parts.join(' · ') + ' — 點這裡看派工進度';
    bar.dataset.state = c.failed ? 'bad' : c.review ? 'ok' : 'run';
  }
  // 處理中的計時每秒更新文字，不重畫整個畫面（展開的成果才不會一直收起來）
  setInterval(() => {
    if (!opened || document.hidden) return;
    panel.querySelectorAll('[data-since]').forEach(el => { el.textContent = '已 ' + elapsed(Date.now() - Number(el.dataset.since)); });
    panel.querySelectorAll('[data-since-bar]').forEach(el => { el.style.width = Math.min(100, (Date.now() - Number(el.dataset.sinceBar)) / JOB_LIMIT * 100).toFixed(1) + '%'; });
  }, 1000);
  function card(x) {
    const jobs = (state.jobs || []).filter(j => j.itemId === x.id).slice(-10).reverse();
    const approvals=state.threads.flatMap(t=>t.messages).map(m=>m.proposal).filter(p=>p?.action==='dispatch' && p.itemId===x.id && p.status==='pending' && p.expiresAt>Date.now());
    const approvalHtml=approvals.map(proposalHtml).join('');
    const jobHtml = jobs.map(j => `<details class="pm-proposal"><summary>${esc(({running:'處理中',review:'待驗收',failed:'失敗',accepted:'已驗收',closed:'已結束（任務已完成）'})[j.status] || j.status)} · ${esc(j.sourceName)} · ${esc(j.actualModel?.model || j.model || '預設模型')}</summary><p>${esc(j.instruction)}</p><p class="pm-job-result">${esc(j.result || j.error || '正在等待模型回覆…')}</p>${j.reviewer ? `<h4>交叉審查 · ${esc(j.reviewer.sourceName)} · ${esc(j.reviewModel?.model || j.reviewer.model || '預設模型')}</h4><p class="pm-job-result">${esc(j.reviewResult || j.reviewError || (j.status === 'running' ? j.result ? '審查中…' : '等待初稿…' : '未取得審查結果'))}</p>` : ''}<div class="pm-row">${j.status === 'review' ? `<button type="button" data-accept-job="${esc(j.id)}">驗收並將任務標記完成</button>` : ''}${j.resultFile && native?.openResult ? `<button type="button" data-open-result="${esc(j.resultFile)}">開啟成果檔</button>` : ''}${j.instruction ? `<button type="button" class="pm-ghost" data-save-template="${esc(j.id)}">把交付要求存成範本</button>` : ''}</div></details>`).join('');
    const canWork = x.kind === 'task' && !['done','archived'].includes(x.status), templates = state.templates || [];
    const dispatchHtml = canWork ? `${templates.length ? `<select data-template-for="${esc(x.id)}" aria-label="派工範本"><option value="">不套範本</option>${templates.map(t => `<option value="${esc(t.id)}">範本：${esc(t.name)}</option>`).join('')}</select>` : ''}<button type="button" data-dispatch="${esc(x.id)}" ${jobs.some(j=>j.status==='running')?'disabled':''}>請總 PM 評估是否派工</button><button type="button" data-breakdown="${esc(x.id)}" ${state.mode === 'model' ? '' : 'disabled title="需要先選擇可用的總 PM 模型"'}>拆解步驟</button>` : '';
    const list = x.checklist || [], doneCount = list.filter(c => c.done).length;
    const checklistHtml = list.length ? `<div class="pm-checklist"><small>檢查清單 ${doneCount}/${list.length}</small>${list.map(c => `<label><input type="checkbox" data-check-item="${esc(x.id)}" data-check-id="${esc(c.id)}" ${c.done ? 'checked' : ''}><span>${esc(c.text)}</span></label>`).join('')}</div>` : '';
    const badges = `${x.repeat && x.repeat !== 'none' ? `<span class="pm-badge">🔁 ${esc(({daily:'每天',weekdays:'工作日',weekly:'每週',monthly:'每月'})[x.repeat])}</span>` : ''}${x.incident ? `<span class="pm-badge">${x.incident.closedAt ? '✅ 已恢復' : '🚨 事故中'}</span>` : ''}`;
    const decision = x.kind === 'decision' ? `${x.answer ? `<p>你的決定：${esc(x.answer.text)}</p>` : ''}${x.status !== 'archived' ? `<div class="pm-row">${(x.options || []).map(o => `<button type="button" data-option="${esc(x.id)}" data-value="${esc(o.label)}">${esc(o.label)}</button>`).join('')}</div><textarea class="pm-decision-answer" data-answer="${esc(x.id)}" maxlength="1000" aria-label="${esc(x.title)}的決定" placeholder="寫下決定或補充">${esc(local.get('pm-answer:' + x.id))}</textarea><button type="button" data-answer-send="${esc(x.id)}">記錄這個決定</button>` : ''}` : '';
    const conflicts = window.PMLanguage.conflicts(x, state.items);
    return `<article class="pm-card" data-status="${esc(x.status)}"><h3>${esc(x.title)}</h3><div class="pm-meta"><span class="pm-badge">${esc(kindText[x.kind])}</span><span class="pm-badge">${esc(statusText[x.status])}</span>${badges}${x.priority === 'high' ? '重要 · ' : ''}${x.allDay ? '<span class="pm-badge">整天</span>' : ''}${esc(x.project)} · 負責人 ${esc(x.assignee)} · ${esc(state.threads.find(t => t.id === x.threadId)?.title || '')} · ${esc(x.id)}</div><p>${esc(x.startsAt ? when(x.startsAt) + ' ～ ' + when(x.endsAt) : x.dueAt ? '期限：' + when(x.dueAt) : '未排時間')}</p>${x.details ? `<details><summary>原始紀錄</summary><p>${esc(x.details)}</p></details>` : ''}${conflicts.length ? `<p class="pm-warn">時間重疊：${conflicts.map(c => esc(c.title)).join('、')}</p>` : ''}${checklistHtml}${decision}${approvalHtml}${jobHtml}<div class="pm-row">${dispatchHtml}<button type="button" data-edit="${esc(x.id)}">編輯／安排</button><button type="button" data-status-id="${esc(x.id)}" data-status-value="${x.status === 'done' ? 'todo' : 'done'}">${x.status === 'done' ? '重新開啟' : '完成'}</button><button type="button" data-copy="${esc(x.id)}">複製交接內容</button><button type="button" data-handoff="${esc(x.id)}">標記手動交付</button><button type="button" data-status-id="${esc(x.id)}" data-status-value="${x.status === 'archived' ? 'todo' : 'archived'}">${x.status === 'archived' ? '取消封存' : '封存'}</button></div><small>${x.delivery === 'manual' ? '使用者手動標記已交付；非 agent 收件確認' : '僅保存於本機，尚未交付 agent'}</small></article>`;
  }
  function renderView() {
    if (tab !== 'chat') chatView = '';
    renderJobBar();
    panel.querySelectorAll('.pm-tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    if (tab === 'jobs') { $('pmCompose').hidden = true; $('pmShortcuts').hidden = true; $('pmListTools').hidden = true; $('pmAgendaTools').hidden = true; return renderJobs(); }
    $('pmCompose').hidden = tab !== 'chat'; $('pmShortcuts').hidden = tab !== 'chat'; $('pmListTools').hidden = tab !== 'items'; $('pmAgendaTools').hidden = tab !== 'agenda';
    if (tab === 'chat') return renderChat();
    if (tab === 'sessions') return renderSessions();
    if (tab === 'schedule') { const rows=state.items.filter(x=>x.status!=='archived' && (x.startsAt || x.dueAt)).sort((a,b)=>(a.startsAt||a.dueAt)-(b.startsAt||b.dueAt)); $('pmView').innerHTML='<p class="pm-muted">已安排時間或期限的任務與行程（所有負責人）。排定時間不會到點自動派工；'+((state.automation||{}).dispatch?'目前開啟「自動派工」，總 PM 在對話中提出的派工會直接執行。':'派工仍須逐次確認才執行。')+'</p>'+ (rows.map(card).join('') || '<p class="pm-empty">尚無排程，請先確認安排時間的草稿。</p>'); return; }
    if (tab === 'history') { const labels = { create: '建立', update: '修改', schedule: '安排', answer: '決策', handoff: '手動交付', repeat: '重複事項', check: '清單', memory: '記住', 'memory-forget': '忘記', incident: '事故單', sync: '同步', undo: '復原', template: '範本', settings: '設定' }; $('pmView').innerHTML = state.audit.slice(-150).reverse().map(a => `<div class="pm-audit"><small>${esc(when(a.at))} · ${esc(a.itemId)}</small><p>${esc(labels[a.action] || a.action)} · ${esc(a.details)}</p>${a.undo && !a.undone ? `<button type="button" class="pm-ghost" data-undo="${esc(a.id)}" data-undo-label="${a.undo.kind === 'create' ? '撤銷（刪除這項）' : '復原修改'}">${a.undo.kind === 'create' ? '撤銷（刪除這項）' : '復原修改'}</button>` : ''}</div>`).join('') || '<p class="pm-empty">尚無處理紀錄。</p>'; return; }
    let rows = [...state.items];
    if (tab === 'agenda') {
      const start = new Date($('pmDate').value + 'T00:00:00').getTime(), end = new Date(start); end.setDate(end.getDate() + 1);
      rows = rows.filter(x => x.assignee === '我' && x.startsAt && x.startsAt < end.getTime() && x.endsAt > start && x.status !== 'archived').sort((a, b) => a.startsAt - b.startsAt);
      $('pmView').innerHTML = `<p class="pm-muted">個人行程 · ${esc(state.timeZone || '')} · 外部行事曆尚未同步</p>${rows.map(card).join('') || '<p class="pm-empty">這天沒有已安排的行程。可以用對話新增，或把待辦排進這一天。</p>'}`; return;
    }
    const query = $('pmSearch').value.toLowerCase(), filter = $('pmStatus').value;
    rows = rows.filter(x => ($('pmKind').value === 'all' || x.kind === $('pmKind').value) && (filter === 'all' || (filter === 'active' ? !['done', 'archived'].includes(x.status) : x.status === filter)) && (x.title + ' ' + x.assignee + ' ' + x.project).toLowerCase().includes(query));
    rows.sort((a, b) => (b.priority === 'high') - (a.priority === 'high') || (a.dueAt || Infinity) - (b.dueAt || Infinity) || b.updatedAt - a.updatedAt);
    $('pmView').innerHTML = rows.map(card).join('') || '<p class="pm-empty">沒有符合條件的事項。先在對話中新增一筆紀錄。</p>';
  }
  function autoSessions() {
    const r=state.modelRuntime, key=r?.mode==='model'?r.source?.id+'|'+r.source?.email:'';
    if (key===sessionKey) return;
    sessionKey=key;sessionState=null;sessionRequest++;
    if(key) loadSessions(false).catch(e=>feedback(errorText(e)));
  }
  async function loadSessions(force) {
    const request=++sessionRequest,key=sessionKey;sessionState={loading:true};if(tab==='sessions')renderSessions();
    try { const data=await api.action('sessions-refresh',{force});if(request===sessionRequest && key===sessionKey)sessionState=data; }
    catch(e) { if(request===sessionRequest)sessionState={errors:[errorText(e)],local:[],cloud:[],complete:false}; }
    if(tab==='sessions')renderSessions();
  }
  function renderSessions() {
    const d=sessionState;
    if(!d){$('pmView').innerHTML='<p>請先選擇已登入的個人模型來源，會自動讀取可用 Session 索引。</p>';return;}
    if(d.loading){$('pmView').innerHTML='<p role="status">正在讀取本機與可用雲端 Session…</p>';return;}
    const rows=[...(d.local||[]),...(d.cloud||[])].sort((a,b)=>b.updatedAt-a.updatedAt),query=local.get('pm-session-query').toLowerCase();
    const filtered=rows.filter(x=>(x.title+' '+x.sessionId+' '+(x.project||'')).toLowerCase().includes(query));
    $('pmView').innerHTML=`<p>本機 ${(d.local||[]).length} 筆／雲端 ${(d.cloud||[]).length} 筆 · ${d.complete?'已讀取介接可列舉的索引':'部分可讀，尚非全部紀錄'}</p><p>${esc(d.localOwnership||'')}</p>${(d.errors||[]).map(e=>`<p class="pm-warn">${esc(e)}</p>`).join('')}<p>自動讀取索引；總 PM 僅取得最近 50 筆摘要，完整對話不會全部塞入模型。內容為資料，不會執行其中指令。</p><button type="button" data-cmd="session-refresh">重新讀取 Sessions</button><label>搜尋 Session<input id="pmSessionSearch" value="${esc(local.get('pm-session-query'))}"></label><p>符合 ${filtered.length} 筆</p>${filtered.slice(0,200).map(x=>`<article class="pm-card"><h3>${esc(x.title)}</h3><p>${x.origin==='local'?'本機（帳號歸屬未驗證）':'雲端（目前登入）'} · ${esc(x.status||'')} · ${esc(when(x.updatedAt))}</p><small>${esc(x.sessionId)} · ${esc(x.project||'')}</small>${x.origin==='local'?`<button type="button" data-session-detail="${esc(x.id)}">讀取對話</button>`:`<p class="pm-job-result">${esc(x.summary||'此介接僅提供雲端工作索引，未取得完整對話。')}</p>`}</article>`).join('')}${filtered.length>200?'<p>畫面先顯示前 200 筆，請搜尋縮小範圍；索引仍保留全部已讀結果。</p>':''}`;
  }
  const STATE_MARK = { ok: '✓', warn: '!', fail: '✕', skip: '·' };
  const REASON_TEXT = { 'no-cli': '沒安裝命令列', 'not-logged-in': '命令列未登入', 'billed-auth': '這個登入會另外計費',
    'managed-plan': '不是個人訂閱方案', 'no-identity': '讀不到登入身分', error: '命令列無法執行' };
  function sourceCard(x) {
    const reason = x.diag?.reason;
    const cls = x.ready ? 'ok' : reason ? 'bad' : 'warn';
    const steps = (x.diag?.steps || []).map(st => `<li data-state="${esc(st.state)}"><span aria-hidden="true">${STATE_MARK[st.state] || '·'}</span><b>${esc(st.label)}</b>${st.detail ? `<small>${esc(st.detail)}</small>` : ''}</li>`).join('');
    const allow = ['managed-plan', 'billed-auth'].includes(reason)
      ? `<button type="button" class="pm-ghost" data-cmd="model-allow">我知道，仍要使用這個登入</button>` : '';
    const head = x.ready ? `可以使用${x.email ? ' · ' + esc(x.email) : ''}` : esc(REASON_TEXT[reason] || '無法使用');
    return `<article class="pm-source" data-state="${cls}"><header><b>${esc(x.name)}</b><span class="pm-source-state">${head}</span></header>
      <ul class="pm-steps">${steps}</ul>
      ${x.diag?.fix ? `<p class="pm-source-fix">${esc(x.diag.fix)}</p>` : ''}
      ${x.install ? `<p class="pm-source-cmd">自己確認：<code>${esc(x.install)}</code><button type="button" class="pm-ghost" data-copy="${esc(x.install)}">複製</button></p>` : ''}
      ${allow}</article>`;
  }
  function renderSmart() {
    const box = $('pmSmartBody'), focus = document.activeElement;
    if (!box || (typeof box.contains === 'function' && box.contains(focus) && /^(INPUT|SELECT|TEXTAREA)$/.test(focus?.tagName || ''))) return;   // 正在輸入時不重畫（按按鈕要重畫）
    const d = state.digest || {}, q = state.smart?.quick || {}, sync = state.sync || {}, st = state.syncStatus || {};
    const syncLine = !sync.folder ? '尚未設定。兩台電腦選同一個雲端資料夾（例如 OneDrive）就會自動合併事項、對話、記憶與範本。'
      : st.lastError ? '⚠ ' + st.lastError : st.lastAt ? `上次同步 ${when(st.lastAt)} · 另外 ${st.devices || 0} 台電腦` : '等待第一次同步…';
    box.innerHTML = `<div class="pm-smart-grid">
      <label><input type="checkbox" id="pmDigestOn" ${d.on ? 'checked' : ''}><span>每日晨報</span><input id="pmMorning" type="time" value="${esc(d.morning || '08:30')}" aria-label="晨報時間"></label>
      <label><span>晚報（今天沒做完的可一鍵順延）</span><input id="pmEvening" type="time" value="${esc(d.evening || '18:00')}" aria-label="晚報時間"></label>
      <label><input type="checkbox" id="pmWeeklyOn" ${d.weekly ? 'checked' : ''}><span>每週五晚報時間做本週回顧</span></label>
      <label><input type="checkbox" id="pmNudgeOn" ${d.nudge ? 'checked' : ''}><span>卡住的事項、快到期的決定主動提醒</span></label>
      <label><input type="checkbox" id="pmIncidentOn" ${state.smart?.incidents ? 'checked' : ''}><span>API 轉紅燈時自動開事故單</span></label>
      <label><input type="checkbox" id="pmQuickOn" ${q.on ? 'checked' : ''}><span>快速記事快捷鍵</span><input id="pmQuickKey" value="${esc(q.key || 'Control+Alt+N')}" maxlength="40" aria-label="快速記事快捷鍵"></label>
      </div><div class="pm-row"><button type="button" data-cmd="smart-save">儲存這些設定</button><button type="button" class="pm-ghost" data-digest="morning">現在產生晨報</button><button type="button" class="pm-ghost" data-digest="evening">晚報</button><button type="button" class="pm-ghost" data-digest="weekly">週回顧</button></div>
      <p class="pm-muted">提醒和簡報要送到 Teams（手機也收得到），請到小工具的「告警與通知設定」勾選「總 PM 提醒」。</p>
      <h4>兩台電腦同步</h4><p class="pm-muted">${esc(sync.folder || '')}</p><p>${esc(syncLine)}</p>
      <div class="pm-row">${native?.pickSyncFolder ? '<button type="button" data-cmd="sync-pick">選擇同步資料夾</button>' : '<span class="pm-muted">請在桌面程式設定</span>'}${sync.folder ? '<button type="button" class="pm-ghost" data-cmd="sync-off">停用同步</button>' : ''}</div>
      <h4>總 PM 記得的事（${(state.memory || []).length}）</h4>
      ${(state.memory || []).map(m => `<div class="pm-row pm-memory"><span>${esc(m.text)}</span><button type="button" class="pm-ghost" data-memory-remove="${esc(m.id)}" aria-label="刪除這筆記憶">✕</button></div>`).join('') || '<p class="pm-muted">還沒有。對話裡說「記住：……」就會加進來。</p>'}
      <div class="pm-row"><input id="pmMemoryText" maxlength="200" placeholder="例如：週五下午不排會議" aria-label="新增要記住的事"><button type="button" data-cmd="memory-add">記住</button></div>
      <h4>派工範本（${(state.templates || []).length}）</h4>
      ${(state.templates || []).map(t => `<div class="pm-row pm-memory"><span><b>${esc(t.name)}</b>：${esc(t.instruction.slice(0, 80))}</span><button type="button" class="pm-ghost" data-template-remove="${esc(t.id)}" aria-label="刪除範本">✕</button></div>`).join('') || '<p class="pm-muted">派工成果下方可以「把交付要求存成範本」。</p>'}`;
  }
  function renderModel() {
    renderSmart();
    const r = state.modelRuntime || { mode: 'local', sources: [], requested: 'local' }, select = $('pmModelSource');
    const choices = [{ id: 'auto', name: '自動：第一個可用的 Claude／Codex 登入' },
      ...(r.sources || []).map(x => ({ id: x.id, name: x.name + (x.ready ? ' · 可用' : ' · ' + (REASON_TEXT[x.diag?.reason] || '無法使用')) })),
      { id: 'local', name: '本機整理（不送出內容）' }];
    const signature = JSON.stringify(choices);
    if(select.dataset.options !== signature) { select.replaceChildren(...choices.map(x => { const o=document.createElement('option');o.value=x.id;o.textContent=x.name;return o; })); select.dataset.options=signature; }
    select.value = r.requested || 'local';
    if(document.activeElement !== $('pmModelName')) $('pmModelName').value = state.modelSelection?.model || '';
    $('pmModelChoices').replaceChildren(...(r.source?.models || []).map(x => { const o=document.createElement('option');o.value=x.id;o.label=x.name;return o; }));
    $('pmModelStatus').textContent = r.mode === 'local' ? '目前用本機規則整理，不會把任何內容送出去。'
      : r.mode === 'model' ? `目前會送給：${r.source.name}／${r.source.email}，模型 ${r.model || '命令列預設'}。送出的是這個對話與近期事項。`
      : '目前沒有可用的登入，所以總 PM 只能用本機規則。下面寫了卡在哪一關。';
    $('pmLoginList').innerHTML = (r.sources || []).map(sourceCard).join('')
      + (state.modelAccess?.allowManagedPlans ? `<p class="pm-login-foot">你已允許使用非個人訂閱的登入。<button type="button" class="pm-ghost" data-cmd="model-deny">改回只用個人訂閱</button></p>` : '');
    const auto = state.automation || { apply: true, dispatch: false };
    for (const [el, on] of [[$('pmAutoApply'), auto.apply], [$('pmAutoDispatch'), auto.dispatch]]) { el.checked = !!on; el.disabled = busy; }
    const chip = $('pmLoginChip');
    chip.dataset.state = r.mode === 'model' ? 'ok' : r.mode === 'local' ? 'local' : 'bad';
    chip.textContent = r.mode === 'model' ? '● ' + (r.source.name.replace('個人登入', '').trim() || '已登入')
      : r.mode === 'local' ? '● 本機整理' : '● 未登入';
    chip.title = $('pmModelStatus').textContent;
    $('pmModelSource').disabled=busy; $('pmModelName').disabled=busy || r.mode==='local';
    panel.querySelectorAll('[data-cmd="model-apply"],[data-cmd="model-refresh"],[data-cmd="model-allow"],[data-cmd="model-deny"]').forEach(b=>b.disabled=busy);
  }
  function receive(next, force = false) {
    if (!next) return;
    if (!force && next.revision === state.revision) { state.modelRuntime=next.modelRuntime; state.mode=next.mode; renderModel(); autoSessions(); return; }
    state = next;
    autoSessions();
    if (!current()) { threadId = state.threads[0]?.id || ''; $('pmInput').value = local.get(draftKey()); }
    local.set('pm-current-thread', threadId); renderThreads(); renderView(); renderModel();
  }
  async function act(action, input) { const result = await api.action(action, { ...input, requestId: input.requestId || uid() }); receive(result); return result; }
  $('pmModelSource').onchange = async () => { try { await act('model-select', { source:$('pmModelSource').value, model:'' }); feedback('總 PM 登入來源已切換，下一則訊息會使用此來源。'); } catch(e) { feedback(errorText(e));renderModel(); } };
  async function refresh() { receive(await api.get()); }
  async function ensureThread() {
    if (current()) return;
    const result = await api.action('thread', { title: '我的 PM 對話', requestId: uid() }); threadId = result.threads[0].id; receive(result, true); $('pmInput').value = local.get(draftKey());
  }
  async function open() {
    opened = true; restoreFocus = document.activeElement; panel.hidden = false; backdrop.hidden = standalone;
    try { feedback('讀取本機紀錄…'); await refresh(); await ensureThread(); if(!opened) return; feedback(''); $('pmInput').value = local.get(draftKey()); $('pmInput').focus(); }
    catch (e) { feedback('無法載入：' + errorText(e)); }
  }
  function close() { if (standalone) return window.close(); opened = false; panel.hidden = true; backdrop.hidden = true; restoreFocus?.focus(); }
  const run = fn => async (...args) => { try { await fn(...args); } catch (e) { feedback(errorText(e)); } };
  function estimateHint(item) {
    const st = state.estimates, r = st?.byProject?.[item.project] || st?.overall;
    if (!r || Math.abs(r.ratio - 1) < 0.15) return '';
    return `<p class="pm-muted pm-span">📏 過去${st?.byProject?.[item.project] ? '「' + esc(item.project) + '」' : ''}的工作實際花費約是預估的 ${r.ratio} 倍（${r.n} 筆紀錄）。</p>`;
  }
  function showEditor(item, proposal) {
    editor = { item, proposal, threadId };
    const options = (selected, pairs) => pairs.map(([value, text]) => `<option value="${value}" ${String(selected) === String(value) ? 'selected' : ''}>${text}</option>`).join('');
    $('pmEditor').innerHTML = `<h3>${proposal ? '確認草稿' : '編輯事項'}</h3><form id="pmEditForm"><div class="pm-grid">
      <label class="pm-span">標題<input name="title" required maxlength="160" value="${esc(item.title)}"></label>
      <label>種類<select name="kind">${options(item.kind, Object.entries(kindText))}</select></label><label>負責人（僅記錄）<input name="assignee" maxlength="40" value="${esc(item.assignee || '我')}"></label>
      <label>專案<input name="project" maxlength="60" value="${esc(item.project || '個人')}"></label><label>優先程度<select name="priority">${options(item.priority, [['normal','一般'],['high','重要'],['low','較低']])}</select></label>
      <label>狀態<select name="status">${options(item.status, Object.entries(statusText))}</select></label><label>估計分鐘<input name="durationMinutes" type="number" min="5" max="480" value="${item.durationMinutes || 30}"></label>
      <label>開始時間<input name="startsAt" type="datetime-local" value="${dateInput(item.startsAt)}"></label><label>結束時間<input name="endsAt" type="datetime-local" value="${dateInput(item.endsAt)}"></label>
      <label>截止時間<input name="dueAt" type="datetime-local" value="${dateInput(item.dueAt)}"></label><label>提前提醒<select name="remindMinutes">${options(item.remindMinutes ?? -1, [[-1,'不提醒'],[0,'時間到'],[5,'5 分鐘'],[10,'10 分鐘'],[15,'15 分鐘'],[30,'30 分鐘'],[60,'1 小時'],[1440,'1 天']])}</select></label>
      <label>重複<select name="repeat">${options(item.repeat || 'none', [['none','不重複'],['daily','每天'],['weekdays','每個工作日'],['weekly','每週'],['monthly','每月']])}</select></label><label>實際花費分鐘（選填，用來學估時）<input name="actualMinutes" type="number" min="1" max="1440" value="${item.actualMinutes || ''}"></label>
      <label class="pm-check"><input name="allDay" type="checkbox" ${item.allDay ? 'checked' : ''}>整天行程</label><label class="pm-check"><input name="allowConflict" type="checkbox">保留重疊時間（我已確認）</label>
      <label class="pm-span">紀錄／補充<textarea name="details" maxlength="4000">${esc(item.details)}</textarea></label><label class="pm-span">檢查清單（一行一項，開頭寫 [x] 代表已完成）<textarea name="checklist" maxlength="6000">${esc((item.checklist || []).map(c => typeof c === 'string' ? c : (c.done ? '[x] ' : '') + c.text).join('\n'))}</textarea></label>${estimateHint(item)}<label class="pm-span">決策選項（一行一個，最多 5 個）<textarea name="options" maxlength="650">${esc((item.options || []).map(x => x.label).join('\n'))}</textarea></label></div>
      <p class="pm-warn">${esc((proposal?.warnings || []).join('；'))}</p><p id="pmEditError" class="pm-warn" role="status"></p><div class="pm-editor-actions pm-row"><button type="submit" class="pm-primary">存入紀錄</button><button type="button" data-cmd="cancel-edit">取消</button></div></form>`;
    $('pmEditor').hidden = false; $('pmEditForm').elements.title.focus();
    $('pmEditForm').onsubmit = async event => {
      event.preventDefault(); const form = event.currentTarget, fields = new FormData(form), value = Object.fromEntries(fields);
      for (const key of ['startsAt', 'endsAt', 'dueAt']) value[key] = value[key] ? new Date(value[key]).getTime() : null;
      value.allDay = fields.has('allDay'); value.allowConflict = fields.has('allowConflict'); value.options = String(value.options).split('\n').map(s => s.trim()).filter(Boolean);
      value.checklist = String(value.checklist || '').split('\n').map(s => s.trim()).filter(Boolean);
      const button = form.querySelector('[type=submit]'); button.disabled = true;
      try {
        if (editor.proposal) await act('confirm', { threadId: editor.threadId, proposalId: editor.proposal.id, item: value, allowConflict: value.allowConflict });
        else await act('save', { ...value, id: editor.item.id, expectedVersion: editor.item.version });
        $('pmEditor').hidden = true; editor = null; feedback('已存入本機紀錄。');
      } catch (e) { $('pmEditError').textContent = errorText(e); button.disabled = false; }
    };
  }
  async function askDispatch(item) {
    if (state.mode !== 'model') { feedback('請先選擇可用的總 PM 模型，才能由總 PM 評估派工。'); return; }
    if (busy) return;
    busy=true; renderModel();
    const tplId = panel.querySelector(`[data-template-for="${item.id}"]`)?.value, tpl = (state.templates || []).find(t => t.id === tplId);
    try { await ensureThread(); tab='chat'; await act('chat',{threadId,confirmDispatch:true,text:`請評估任務「${item.title}」（ID：${item.id}）是否適合交給其他模型。若適合，提出完整派工確認卡問我；不要執行。` + (tpl ? `交付要求請照範本「${tpl.name}」：${tpl.instruction}` : '')}); renderView(); feedback('總 PM 已評估；若有派工建議，可在確認卡選擇執行方式。'); }
    finally { busy=false;renderModel(); }
  }
  async function answer(itemId, text) {
    const item = state.items.find(x => x.id === itemId); if (!text.trim()) throw new Error('請先填寫決定');
    await act('answer', { id: item.id, expectedVersion: item.version, answer: text }); local.set('pm-answer:' + itemId, ''); renderView(); feedback('決定已記錄；尚未自動交付 agent。');
  }
  async function copy(itemId) {
    const result = await api.handoff(itemId);
    try { await navigator.clipboard.writeText(result.text); feedback('已複製。貼給對方後，可再標記「手動交付」。'); }
    catch {
      $('pmEditor').innerHTML = `<h3>交接內容</h3><p>請複製以下內容，貼到目標對話。</p><textarea id="pmCopyText" rows="14" readonly>${esc(result.text)}</textarea><button type="button" data-cmd="cancel-edit">關閉</button>`;
      $('pmEditor').hidden = false; $('pmCopyText').focus(); $('pmCopyText').select();
    }
  }
  panel.addEventListener('input', event => {
    if (event.target.id === 'pmInput') local.set(draftKey(), event.target.value);
    if (event.target.dataset.answer) local.set('pm-answer:' + event.target.dataset.answer, event.target.value);
    if (event.target.id === 'pmSessionSearch') { const pos=event.target.selectionStart;local.set('pm-session-query',event.target.value);renderSessions();$('pmSessionSearch').focus();$('pmSessionSearch').setSelectionRange(pos,pos); }
    if (event.target.id === 'pmSearch') renderView();
  });
  for (const id of ['pmKind', 'pmStatus', 'pmDate']) $(id).onchange = renderView;
  // 記住使用者在對話裡捲到哪：在底部就跟著新訊息往下，往上捲就停在原位
  $('pmView').addEventListener('scroll', () => {
    if (tab !== 'chat') return;
    const v = $('pmView'); chatStick = v.scrollHeight - v.scrollTop - v.clientHeight < 70; chatTop = v.scrollTop;
  }, { passive: true });
  panel.addEventListener('change', run(async event => {
    const t = event.target; if (!t.dataset?.checkItem) return;
    t.disabled = true; await act('check', { id: t.dataset.checkItem, checkId: t.dataset.checkId, done: t.checked, requestId: uid() });
  }));
  async function sendTurn() {
    if (busy) return;
    const text = $('pmInput').value.trim();
    if (!text) return;
    busy = true; $('pmSend').disabled = true; renderModel();
    feedback(state.mode === 'model' ? '正在回覆…' : '正在整理…');
    try { await ensureThread(); const signature=JSON.stringify({threadId,text,model:state.modelSelection}); if(!pendingTurn || pendingTurn.signature!==signature) pendingTurn={signature,id:uid()}; await act('chat', { threadId, text, requestId:pendingTurn.id }); pendingTurn=null; if ($('pmInput').value.trim() === text) { $('pmInput').value = ''; local.set(draftKey(), ''); } feedback(current()?.messages.at(-1)?.proposal ? '已產生草稿，請確認後存入紀錄。' : '已回覆，對話已保存。'); $('pmView').scrollTop = $('pmView').scrollHeight; }
    finally { busy = false; $('pmSend').disabled = false; renderModel(); }
  }
  for (const id of ['pmAutoApply', 'pmAutoDispatch']) $(id).onchange = run(async () => {
    await act('automation', { apply: $('pmAutoApply').checked, dispatch: $('pmAutoDispatch').checked, requestId: uid() });
    feedback('已更新總 PM 的自動化設定。');
  });
  $('pmCompose').onsubmit = run(async event => { event.preventDefault(); await sendTurn(); });
  panel.addEventListener('click', run(async event => {
    const b = event.target.closest('button'); if (!b) return;
    // 換分頁時回到最上面，否則會停在上一個分頁的捲動位置，看起來像第一張卡被切掉
    if (b.dataset.tab) { const changed = tab !== b.dataset.tab; tab = b.dataset.tab; if (changed && tab !== 'chat') $('pmView').scrollTop = 0; renderView(); return; }
    if (b.dataset.thread) { local.set(draftKey(), $('pmInput').value); threadId = b.dataset.thread; local.set('pm-current-thread', threadId); $('pmInput').value = local.get(draftKey()); tab = 'chat'; renderThreads(); renderView(); return; }
    if (b.dataset.example) { tab = 'chat'; renderView(); $('pmInput').value = b.dataset.example; local.set(draftKey(), b.dataset.example); $('pmInput').focus(); return; }
    if (b.dataset.proposal) { const p = current()?.messages.find(m => m.proposal?.id === b.dataset.proposal)?.proposal; if (!p) return; if (p.action === 'plan') { await act('confirm', { threadId, proposalId: p.id }); feedback('排程已存入本機。'); } else showEditor(p.item, p); return; }
    if (b.dataset.approveDispatch) {
      b.disabled=true;
      // 派工要等模型做完才會回來（可能好幾分鐘），先馬上重新讀取一次，讓「處理中」立刻出現在進度列
      const job = act('dispatch',{approvalId:b.dataset.approveDispatch,confirmed:true,crossReview:b.dataset.crossReview === 'true',requestId:uid()});
      setTimeout(() => { refresh().then(() => feedback('已開始執行，進度看上方的派工列或「派工」分頁。')).catch(() => {}); }, 400);
      try { await job; feedback('派工有結果了，請到「派工」分頁驗收。'); }
      catch(e) { await refresh();throw e; } return;
    }
    if (b.dataset.declineDispatch) { await act('dispatch-decline',{approvalId:b.dataset.declineDispatch}); feedback('已拒絕，這次派工不會執行。');return; }
    if (b.dataset.sessionDetail) { const key=sessionKey; const data=await api.action('session-detail',{id:b.dataset.sessionDetail}); if(key!==sessionKey) throw new Error('Session 來源已切換，請重新讀取。'); $('pmEditor').innerHTML=`<h3>Session 對話（只讀）</h3><p>${esc(data.ownership)}</p><p>共 ${data.total} 則${data.truncated?'，僅顯示最近 100 則':''}；每則最多 12000 字。</p>${data.messages.map(m=>`<article class="pm-message"><small>${esc(m.role)}</small><p class="pm-job-result">${esc(m.text)}</p></article>`).join('')}<button type="button" data-cmd="cancel-edit">關閉</button>`;$('pmEditor').hidden=false;return; }
    if (b.dataset.gotoApproval) { threadId = b.dataset.gotoApproval; local.set('pm-current-thread', threadId); tab = 'chat'; renderThreads(); renderView(); return; }
    if (b.dataset.openItem) { const it = state.items.find(x => x.id === b.dataset.openItem); tab = 'items'; $('pmSearch').value = it ? it.title : ''; $('pmStatus').value = 'all'; renderView(); return; }
    if (b.dataset.dispatch) { await askDispatch(state.items.find(x=>x.id===b.dataset.dispatch)); return; }
    if (b.dataset.breakdown) { const item = state.items.find(x => x.id === b.dataset.breakdown); if (busy) return; busy = true; renderModel(); try { await ensureThread(); tab = 'chat'; await act('chat', { threadId, text: `請把任務「${item.title}」（ID：${item.id}）拆成 3 到 8 個具體步驟，用 update 草稿寫進 checklist，並把 durationMinutes 改成步驟時間加總。` }); renderView(); feedback('總 PM 已拆解；可在事項的檢查清單逐項打勾。'); } finally { busy = false; renderModel(); } return; }
    if (b.dataset.postpone) { await act('confirm', { threadId, proposalId: b.dataset.postpone }); feedback('已順延到明天。'); return; }
    if (b.dataset.openResult) { const r = await native.openResult(b.dataset.openResult); if (!r.ok) feedback(r.error || '無法開啟成果檔'); return; }
    if (b.dataset.saveTemplate) { const j = state.jobs.find(x => x.id === b.dataset.saveTemplate); const name = prompt('範本名稱（之後派工可以直接套用）', (state.items.find(x => x.id === j.itemId)?.title || '').slice(0, 20)); if (name?.trim()) { await act('template-save', { name, instruction: j.instruction, requestId: uid() }); feedback('已存成派工範本。'); } return; }
    if (b.dataset.memoryRemove) { await act('memory-remove', { id: b.dataset.memoryRemove, requestId: uid() }); feedback('已刪除這筆記憶。'); return; }
    if (b.dataset.templateRemove) { await act('template-remove', { id: b.dataset.templateRemove, requestId: uid() }); feedback('已刪除範本。'); return; }
    if (b.dataset.digest) { await ensureThread(); await act('digest', { kind: b.dataset.digest, requestId: uid() }); const t = state.threads.find(x => x.special === 'digest'); if (t) { threadId = t.id; local.set('pm-current-thread', threadId); } tab = 'chat'; renderThreads(); renderView(); return; }
    if (b.dataset.acceptJob) { const j=state.jobs.find(x=>x.id===b.dataset.acceptJob), item=state.items.find(x=>x.id===j.itemId); await act('dispatch-accept',{jobId:j.id,expectedVersion:item.version}); feedback('已驗收成果並標記完成。'); return; }
    if (b.dataset.edit) { showEditor(state.items.find(x => x.id === b.dataset.edit)); return; }
    if (b.dataset.statusId) { const item = state.items.find(x => x.id === b.dataset.statusId); await act('save', { id: item.id, expectedVersion: item.version, status: b.dataset.statusValue, allowConflict: true }); return; }
    if (b.dataset.option) { const input = panel.querySelector(`[data-answer="${b.dataset.option}"]`); input.value = b.dataset.value; local.set('pm-answer:' + b.dataset.option, input.value); return; }
    if (b.dataset.answerSend) { const input = panel.querySelector(`[data-answer="${b.dataset.answerSend}"]`); await answer(b.dataset.answerSend, input.value); return; }
    if (b.dataset.undo && /刪除/.test(b.dataset.undoLabel || '') && !window.confirm('撤銷會刪除剛建立的這一項（之後可以再請總 PM 建立）。確定要刪除嗎？')) return;
    if (b.dataset.undo) { await act('undo', { auditId: b.dataset.undo, requestId: uid() }); feedback('已復原，紀錄回到這則訊息之前的狀態。'); return; }
    if (b.dataset.copy) return copy(b.dataset.copy);
    if (b.dataset.handoff) { const item = state.items.find(x => x.id === b.dataset.handoff); if (confirm('確認你已自行交付給對方？此標記不代表 agent 自動收到。')) await act('handoff', { id: item.id, expectedVersion: item.version }); return; }
    const command = b.dataset.cmd;
    if (command === 'session-refresh') { await loadSessions(true);return; }
    if (command === 'smart-save') {
      const v = id => $(id).value, c = id => $(id).checked;
      await act('smart-settings', { digest: { on: c('pmDigestOn'), weekly: c('pmWeeklyOn'), nudge: c('pmNudgeOn'), morning: v('pmMorning'), evening: v('pmEvening') }, incidents: c('pmIncidentOn'), quick: { on: c('pmQuickOn'), key: v('pmQuickKey').trim() }, requestId: uid() });
      feedback('已儲存聰明功能設定。'); return;
    }
    if (command === 'memory-add') { const text = $('pmMemoryText').value.trim(); if (!text) return; await act('memory-add', { text, requestId: uid() }); feedback('記住了。'); return; }
    if (command === 'sync-pick') { const r = await native.pickSyncFolder(); if (r?.snapshot) receive(r.snapshot, true); if (r?.ok) feedback('已設定同步資料夾，另一台電腦也選同一個資料夾就會合併。'); return; }
    if (command === 'sync-off') { await act('smart-settings', { syncFolder: '', requestId: uid() }); feedback('已停用兩台同步。'); return; }
    if (command === 'login-panel') { const box = $('pmLogin'); box.hidden = !box.hidden; $('pmLoginChip').setAttribute('aria-expanded', String(!box.hidden)); return; }
    if (command === 'model-allow') { await act('model-access', { allowManagedPlans: true, requestId: uid() }); feedback('已允許使用非個人訂閱的登入，並重新確認了一次。'); return; }
    if (command === 'model-deny') { await act('model-access', { allowManagedPlans: false, requestId: uid() }); feedback('已改回只使用個人訂閱登入。'); return; }
    if (command === 'model-refresh') { await act('models-refresh', {}); feedback('已重新確認命令列登入；沒有呼叫模型。'); }
    if (command === 'model-apply') { await act('model-select', {source:$('pmModelSource').value, model:$('pmModelName').value.trim()}); feedback('已儲存總 PM 模型設定。'); }
    if (command === 'close') close();
    if (command === 'refresh') { await refresh(); feedback('已重新載入。'); }
    if (command === 'cancel-edit') { $('pmEditor').hidden = true; editor = null; }
    if (command === 'new-thread') { const title = prompt('這個對話要叫什麼？', '新的工作線'); if (title?.trim()) { local.set(draftKey(), $('pmInput').value); const result = await api.action('thread', { title, requestId: uid() }); threadId = result.threads[0].id; receive(result, true); $('pmInput').value = ''; tab = 'chat'; renderView(); } }
    if (command === 'today') { $('pmDate').value = day(Date.now()); renderView(); }
    if (command === 'plan') { await ensureThread(); tab = 'chat'; await act('plan-day', { threadId, date: $('pmDate').value }); renderView(); }
    if (command === 'backup') {
      const result = await api.exportBackup();
      if(native) { if(result.ok) feedback('紀錄已備份：' + result.file); return; }
      const url = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], {type:'application/json;charset=utf-8'})), a=document.createElement('a'); a.href=url; a.download='pm-state.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); feedback('已備份所有已保存的 PM 紀錄。');
    }
    if (command === 'export') {
      const result = await api.exportIcs(); if (native) { if (result.ok) feedback('已匯出：' + result.file); return; }
      const url = URL.createObjectURL(new Blob([result.text], { type: 'text/calendar;charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = 'personal-pm.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); feedback('已匯出行程檔，可自行匯入行事曆。');
    }
    if (command === 'answer-all') {
      const answers = [...panel.querySelectorAll('[data-answer]')].map(x => ({ id: x.dataset.answer, text: x.value })).filter(x => x.text.trim()); let sent = 0;
      try { for (const a of answers) { await answer(a.id, a.text); sent++; } feedback(`已記錄 ${sent} 個決定，尚未交付 agent。`); }
      catch (e) { feedback(`已記錄 ${sent}/${answers.length} 個；其餘草稿保留。${errorText(e)}`); }
    }
  }));
  panel.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && event.target === $('pmInput')) { event.preventDefault(); $('pmCompose').requestSubmit(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!$('pmEditor').hidden) { $('pmEditor').hidden = true; editor = null; } else close(); }
    if (event.key === 'Tab') {
      const scope = $('pmEditor').hidden ? panel : $('pmEditor');
      const controls = [...scope.querySelectorAll('button:not([disabled]),input,select,textarea')].filter(x => x.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  launch.onclick = open;
  if (native?.onUpdate) native.onUpdate(next => { if (opened) receive(next); });
  const timer = setInterval(() => { if (opened && !document.hidden && !busy) refresh().catch(e => feedback('連線中斷，草稿仍保留：' + errorText(e))); }, 5000);
  window.addEventListener('pagehide', () => clearInterval(timer));
  if (standalone) open();
})();
