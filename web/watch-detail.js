// 摘要與看板直接開啟相同明細，無需啟動 3D。只有明確點選才會重測或回覆。
window.createWatchDetail = function createWatchDetail({ paint, state, agentName, agentState, agentActions, pct, ms, time, demo }) {
  const C = window.UsageCommon, esc = C.esc;
  const dialog = document.getElementById('watchDetail');
  const heading = document.getElementById('detailHeading');
  const body = dialog.querySelector('.watch-detail-body');
  const feedback = dialog.querySelector('.watch-feedback');
  const list = document.createElement('div');
  body.append(list);
  const { questionForm, prune } = window.createDecisionForms(() => demo || !!window.__agentsData?.demo);
  const checking = new Set();
  let data, kind, id, view = 0;
  const clock = t => t ? time.format(t) : '—';
  const title = {
    systems: '全部 API', issues: '異常與待確認', accounts: '訂閱額度', agents: 'AI 工作階段'
  };
  const source = key => data.offline.includes(key)
    ? '<p class="watch-warning">來源中斷，以下為上次資料。</p>' : '';
  const empty = s => `<p class="wall-empty">${esc(s)}</p>`;
  function monitor({ m, level }) {
    const busy = checking.has(m.id);
    const last = m.last;
    const detail = !last ? '等待首次檢查' : level === 'unknown' ? '最近檢查 ' + clock(last.t)
      : level === 'recovering' ? `連續成功 ${m.streak || 0} / ${m.recoverStreak || 2} 次`
      : clock(last.t) + ' · ' + (last.ok ? ms(last.ms) : last.err || '檢查失敗');
    return `<article>
      <div><b>${esc(m.system || '未分類')} / ${esc(m.name)}</b>${state(level)}</div>
      <p>${esc(detail)}</p>
      <p>近 1 小時 · ${esc(m.checks ?? 0)} 次檢查 · ${esc(m.fails ?? 0)} 次失敗 · P95 ${esc(ms(m.p95Ms))}</p>
      ${demo || level === 'paused' ? '' : `<button data-check="${esc(m.id)}" ${busy ? 'disabled' : ''}>${busy ? '檢查中…' : '立即重測'}</button>`}
    </article>`;
  }
  function quota({ p, reason, risk }) {
    const rows = reason ? `<p class="watch-warning">${esc(reason)}</p>`
      : p.windows.map(w => {
        const left = C.leftOf(w);
        const level = left <= C.cfg.dangerAt ? 'red' : left <= C.cfg.warnAt ? 'yellow' : 'green';
        return `<div class="detail-quota" data-level="${level}"><span>${esc(w.label)}</span>
          <strong>${esc(pct(left))}</strong><small data-reset="${esc(w.resetAt || '')}">${esc(C.countdown(w.resetAt))}</small></div>`;
      }).join('');
    return `<article><div><b>${esc(p.name)}</b><small>${p.lastSuccess ? '最後成功 ' + clock(p.lastSuccess) : ''}</small></div>${rows}
      ${risk ? `<p class="watch-warning">${esc(risk.label)} 預估 ${clock(risk.etaAt)} 用完，早於重置。依 ${esc(risk.samples)} 筆紀錄推估。</p>` : ''}
    </article>`;
  }
  function render() {
    let html, form;
    heading.textContent = title[kind] || id;
    if (['systems', 'system', 'issues'].includes(kind)) {
      const rows = kind === 'system' ? data.systems.find(g => g.name === id)?.rows || []
        : kind === 'issues' ? data.issues : data.items;
      html = source('monitors') + (rows.map(monitor).join('') || empty(kind === 'issues' ? '目前沒有待處理項目' : '沒有 API 資料'));
    } else if (kind === 'account' || kind === 'accounts') {
      const rows = data.accounts.filter(q => kind === 'accounts' || q.p.id === id);
      if (kind === 'account') heading.textContent = '額度明細';
      html = source('usage') + (rows.map(quota).join('') || empty('沒有額度資料'));
    } else if (kind === 'agents') {
      html = source('agents') + (data.sessions.map(a => `<div class="session-row"><button class="detail-agent" data-kind="agent" data-id="${esc(a.id)}">
        <b>${esc(agentName(a))} · ${esc(a.project)}</b><span>${agentState(a)} ›</span>
      </button>${agentActions(a)}</div>`).join('') || empty('目前沒有 AI 工作階段'));
    } else {
      const a = data.sessions.find(x => x.id === id);
      heading.textContent = a?.project || '工作階段已結束';
      html = source('agents') + (a ? `<article><div><b>${esc(agentName(a))} · ${agentState(a)}</b>
        <small>開始於 ${clock(a.since)}</small></div><p>${esc(window.DecisionText.tool(a.tool) || '沒有執行中的工具')}</p>
        ${a.stuck ? `<p class="watch-warning">可能卡住：${esc(a.stuck.why.map(w => w.text).join('；'))}</p>` : ''}
        ${agentActions(a)}
        ${a.state === 'waiting' && !a.decision ? '<p>請回到原本的對話視窗處理。</p>' : ''}</article>` : empty('已不在工作清單中'));
      if (a?.decision && !data.offline.includes('agents')) form = questionForm(a);
    }
    paint(list, html);
    const old = body.querySelector('form');
    if (old !== form) {
      old?.remove();
      if (form) body.append(form);
    }
  }
  function open(next, target) {
    view++;
    kind = next;
    id = target;
    feedback.textContent = '';
    delete feedback.dataset.level;
    render();
    if (!dialog.open) dialog.showModal();
    body.scrollTop = 0;
    dialog.querySelector('header button').focus();
  }
  dialog.querySelector('header button').onclick = () => dialog.close();
  dialog.addEventListener('click', async e => {
    if (e.target === dialog) { dialog.close(); return; }
    const agent = e.target.closest('[data-kind="agent"]');
    if (agent) return open('agent', agent.dataset.id);
    const button = e.target.closest('button[data-check]');
    if (!button || demo) return;
    const key = button.dataset.check;
    if (checking.has(key)) return;
    const current = view;
    checking.add(key);
    feedback.textContent = '';
    render();
    try {
      const result = await C.fetchJSON('/api/monitor-check?id=' + encodeURIComponent(key), {
        method: 'POST', headers: { 'x-widget-action': 'monitor-check' }
      });
      if (!result.ok || !Array.isArray(result.list)) throw Error();
      window.dispatchEvent(new CustomEvent('sse-monitors', { detail: result.list }));
      if (view === current) feedback.textContent = result.result?.ok ? '重測成功' : '重測完成，API 未通過檢查';
    } catch {
      if (view === current) feedback.textContent = '無法取得重測結果，請稍後確認。';
    } finally {
      checking.delete(key);
      if (dialog.open) render();
    }
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    view++;
    paint(list, '');
    body.querySelector('form')?.remove();
  });
  return {
    open,
    get view() { return view; },
    update(next) {
      data = next;
      prune(data.sessions);
      if (dialog.open) render();
    }
  };
};
