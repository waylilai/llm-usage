// 摘要與看板直接開啟相同明細，無需啟動 3D。只有明確點選才會重測或回覆。
// 支援：#42 多時間窗＋P50/P95/P99＋SLA 線、#43 拓撲單點直達、#46 根因分型、#47 SSL 預警、#48 整組重測／維護靜音、#49 劣化偵測、#50 批次調速／匯出監控包
window.createWatchDetail = function createWatchDetail({ paint, state, agentName, agentState, agentActions, pct, ms, time, demo, apiLineSvg, nextCallInfo, onRender }) {
  const C = window.UsageCommon, esc = C.esc;
  const WT = window.WarRoomTools;
  const dialog = document.getElementById('watchDetail');
  const heading = document.getElementById('detailHeading');
  const body = dialog.querySelector('.watch-detail-body');
  const feedback = dialog.querySelector('.watch-feedback');
  const list = document.createElement('div');
  body.append(list);
  const { questionForm, prune } = window.createDecisionForms(() => demo || !!window.__agentsData?.demo);
  const checking = new Set();
  const winChoice = new Map();      // apiId -> '1h'|'6h'|'24h'|'7d'
  const winCache = new Map();       // `${apiId}:${win}` -> { points, stats, slowMs }
  const localMutes = {};            // demo 模式維護靜音暫存
  let data, kind, id, view = 0, sysBusy = false;
  const clock = t => t ? time.format(t) : '—';
  const title = {
    systems: '全部 API', issues: '異常與待確認', accounts: '訂閱額度', agents: 'AI 工作階段'
  };
  const source = key => data.offline.includes(key)
    ? '<p class="watch-warning">來源中斷，以下為上次資料。</p>' : '';
  const empty = s => `<p class="wall-empty">${esc(s)}</p>`;

  function systemToolbar(sysName, rows) {
    const serverMuted = rows.reduce((mx, r) => Math.max(mx, Number(r.m.mutedUntil) || 0), 0);
    const mutedUntil = Math.max(serverMuted, Number(localMutes[sysName]) || 0);
    const isMuted = mutedUntil > Date.now();
    const muteLeft = isMuted ? Math.max(1, Math.ceil((mutedUntil - Date.now()) / 60000)) : 0;
    const curIv = rows[0]?.m?.intervalSec || 60;
    return `<div class="detail-sys-bar">
      ${demo ? '' : `<button type="button" data-sys-recheck="${esc(sysName)}" ${sysBusy ? 'disabled' : ''}>${sysBusy ? '整組重測中…' : '整組重測'}</button>`}
      ${isMuted
        ? `<button type="button" class="is-muted" data-sys-mute="${esc(sysName)}" data-mins="0">解除靜音（剩 ${muteLeft} 分）</button>`
        : `<button type="button" data-sys-mute="${esc(sysName)}" data-mins="15" title="發版維護時暫停此系統告警 15 分鐘">靜音 15m</button>
           <button type="button" data-sys-mute="${esc(sysName)}" data-mins="60" title="發版維護時暫停此系統告警 1 小時">靜音 1h</button>`}
      ${demo ? '' : `<label class="detail-iv-pick"><span>批次調速</span>
        <select data-sys-interval="${esc(sysName)}" aria-label="批次調整檢查週期">
          ${[15, 30, 60, 180, 300].map(s => `<option value="${s}"${Number(curIv) === s ? ' selected' : ''}>${s} 秒</option>`).join('')}
        </select>
      </label>`}
      <button type="button" data-sys-export="${esc(sysName)}" title="匯出此系統脫敏 JSON 監控包">匯出監控包</button>
    </div>`;
  }

  function monitor({ m, level }) {
    const busy = checking.has(m.id);
    const last = m.last;
    const winKey = winChoice.get(m.id) || '1h';
    const cached = winCache.get(`${m.id}:${winKey}`);
    const points = winKey === '1h'
      ? (Array.isArray(m.recent) ? m.recent : [])
      : (cached ? cached.points : (WT ? WT.synthesizeWindowPoints(m, winKey) : (m.recent || [])));
    const wStats = cached?.stats || (WT ? WT.summarizePoints(points) : null);
    const failures = points.filter(r => !r.ok).length;
    const detail = !last ? '等待首次檢查' : level === 'unknown' ? '最近檢查 ' + clock(last.t)
      : level === 'recovering' ? `連續成功 ${m.streak || 0} / ${m.recoverStreak || 2} 次`
      : clock(last.t) + ' · ' + (last.ok ? ms(last.ms) : last.err || '檢查失敗');
    const cd = nextCallInfo ? nextCallInfo(m, level) : { nextAt: 0, ivSec: Number(m.intervalSec) || 60, paused: !m.enabled || level === 'paused' };

    // #46 根因分型徽章、#47 SSL 到期預警、#49 延遲基線劣化
    const errCls = last && !last.ok ? (last.errType || (WT ? WT.classifyError(last.err, last.status) : null)) : null;
    const sslInfo = WT ? WT.sslBadge(m.ssl) : null;
    const anom = WT ? WT.detectLatencyAnomaly(m) : null;
    const diagPills = [
      errCls ? `<span class="diag-pill" data-tone="${errCls.tone}" title="${esc(last.err || errCls.label)}">${esc(errCls.label)}</span>` : '',
      sslInfo && sslInfo.level !== 'green' ? `<span class="diag-pill" data-tone="${sslInfo.level}" title="HTTPS 憑證剩餘 ${sslInfo.daysLeft} 天">${esc(sslInfo.label)}</span>` : '',
      anom ? `<span class="diag-pill" data-tone="yellow" title="近 5 次平均 ${anom.current}ms，為 7 日基線 ${anom.baseline}ms 的 ${anom.ratio} 倍">效能劣化 ×${anom.ratio}</span>` : ''
    ].filter(Boolean).join('');

    const slowMs = Number(cached?.slowMs ?? m.slowMs) || 0;
    const slaLine = wStats
      ? `P50 ${ms(wStats.p50)} · P95 ${ms(wStats.p95 ?? m.p95Ms)} · P99 ${ms(wStats.p99)}`
      : `P95 ${ms(m.p95Ms)}`;
    const causeSummary = wStats?.breakdown?.length
      ? `<div class="detail-causes">${wStats.breakdown.slice(0, 4).map(b => `<span class="diag-pill" data-tone="${b.tone}">${esc(b.label)} ×${b.count}</span>`).join('')}</div>`
      : '';

    return `<article class="detail-api" data-api-id="${esc(m.id)}" data-level="${level}">
      <div class="detail-api-head">
        <b>${esc(m.system || '未分類')} / ${esc(m.name)}</b>
        <span class="detail-api-badges">
          ${diagPills}
          <span class="api-cd-pill" data-next-at="${cd.nextAt}" data-iv="${cd.ivSec}" data-paused="${cd.paused ? '1' : ''}" title="每 ${cd.ivSec} 秒檢查一次"></span>
          ${state(level)}
        </span>
      </div>
      <div class="detail-win-row">
        <span class="detail-sla-txt">${esc(slaLine)}${slowMs ? ` · SLA ≤${slowMs}ms` : ''}</span>
        <span class="detail-win-tabs" role="group" aria-label="時間窗切換">
          ${['1h', '6h', '24h', '7d'].map(w => `<button type="button" data-win-api="${esc(m.id)}" data-win="${w}" aria-pressed="${winKey === w}">${w}</button>`).join('')}
        </span>
      </div>
      ${apiLineSvg ? `<div class="detail-api-chart" role="img" aria-label="${esc(m.name)} ${winKey} 檢查折線圖，失敗 ${failures} 次">${apiLineSvg(points, { detailed: true, slowMs, label: m.name, level })}</div>` : ''}
      ${causeSummary}
      <div class="detail-api-meta">
        <div>
          <p>${esc(detail)}</p>
          <p>近 1 小時 · ${esc(m.checks ?? 0)} 次檢查 · ${esc(m.fails ?? 0)} 次失敗 · P95 ${esc(ms(m.p95Ms))} · 每 ${cd.ivSec} 秒</p>
        </div>
        ${demo || level === 'paused' ? '' : `<button data-check="${esc(m.id)}" ${busy ? 'disabled' : ''}>${busy ? '檢查中…' : '立即重測'}</button>`}
      </div>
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
    if (['systems', 'system', 'host', 'issues'].includes(kind)) {
      const rows = kind === 'system' ? data.systems.find(g => g.name === id)?.rows || []
        : kind === 'host' ? data.items.filter(x => window.Topology.hostOf(x.m.host) === id)
        : kind === 'issues' ? data.issues : data.items;
      const bar = kind === 'system' && rows.length ? systemToolbar(id, rows) : '';
      html = source('monitors') + bar + (rows.map(monitor).join('') || empty(kind === 'issues' ? '目前沒有待處理項目' : '沒有 API 資料'));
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
      html = source('agents') + (a ? `<article><div><b>${esc(agentName(a))} · ${esc(agentState(a))}</b>
        <small>開始於 ${clock(a.since)}</small></div><p>${esc(window.DecisionText.tool(a.tool) || '沒有執行中的工具')}</p>
        ${a.stuck ? `<p class="watch-warning">可能卡住：${esc(a.stuck.why.map(w => w.text).join('；'))}</p>` : ''}
        ${agentActions(a)}
        ${a.state === 'waiting' && !a.decision ? '<p>請回到原本的對話視窗處理。</p>' : ''}</article>` : empty('已不在工作清單中'));
      if (a?.decision && !data.offline.includes('agents')) form = questionForm(a);
    }
    paint(list, html);
    onRender?.();
    const old = body.querySelector('form');
    if (old !== form) {
      old?.remove();
      if (form) body.append(form);
    }
  }

  function open(next, target, opts = {}) {
    view++;
    kind = next;
    id = target;
    feedback.textContent = '';
    delete feedback.dataset.level;
    render();
    if (!dialog.open) dialog.showModal();
    body.scrollTop = 0;
    // #43 拓撲單顆小點點擊後直接定位並高亮對應 API 卡片
    if (opts && opts.focusApiId) {
      const card = [...dialog.querySelectorAll('article[data-api-id]')].find(el => el.dataset.apiId === opts.focusApiId);
      if (card) {
        card.scrollIntoView({ block: 'center', behavior: 'instant' });
        card.classList.remove('api-flash-ok', 'api-flash-fail');
        void card.offsetWidth;
        card.classList.add(card.dataset.level === 'red' ? 'api-flash-fail' : 'api-flash-ok');
      }
    }
    dialog.querySelector('header button').focus();
  }

  dialog.querySelector('header button').onclick = () => dialog.close();
  dialog.addEventListener('change', async e => {
    const sel = e.target.closest('select[data-sys-interval]');
    if (!sel || demo) return;
    const sysName = sel.dataset.sysInterval;
    const intervalSec = Number(sel.value) || 60;
    const current = view;
    try {
      const res = await C.fetchJSON('/api/monitor-system-interval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-widget-action': 'monitor-system-interval' },
        body: JSON.stringify({ system: sysName, intervalSec })
      });
      if (!res.ok) throw Error();
      if (Array.isArray(res.list)) window.dispatchEvent(new CustomEvent('sse-monitors', { detail: res.list }));
      if (view === current) feedback.textContent = `已將「${sysName}」${res.updated} 支 API 檢查週期調整為每 ${intervalSec} 秒`;
    } catch {
      if (view === current) feedback.textContent = '批次調整檢查週期失敗，請稍後再試。';
    }
  });

  dialog.addEventListener('click', async e => {
    if (e.target === dialog) { dialog.close(); return; }
    const agent = e.target.closest('[data-kind="agent"]');
    if (agent) return open('agent', agent.dataset.id);

    // #42 切換 API 明細時間窗（1h / 6h / 24h / 7d）
    const winBtn = e.target.closest('button[data-win-api]');
    if (winBtn) {
      const apiId = winBtn.dataset.winApi, w = winBtn.dataset.win;
      winChoice.set(apiId, w);
      render();
      if (!demo && w !== '1h') {
        const current = view;
        try {
          const res = await C.fetchJSON(`/api/monitor-history?id=${encodeURIComponent(apiId)}&window=${encodeURIComponent(w)}`);
          if (res && res.ok && Array.isArray(res.points)) {
            winCache.set(`${apiId}:${w}`, res);
            if (dialog.open && view === current) render();
          }
        } catch { /* 沿用預設視圖 */ }
      }
      return;
    }

    // #48 整組系統一次重測
    const sysRecheck = e.target.closest('button[data-sys-recheck]');
    if (sysRecheck && !demo && !sysBusy) {
      const sysName = sysRecheck.dataset.sysRecheck;
      const current = view;
      sysBusy = true;
      feedback.textContent = '';
      render();
      try {
        const res = await C.fetchJSON('/api/monitor-check-system?system=' + encodeURIComponent(sysName), {
          method: 'POST', headers: { 'x-widget-action': 'monitor-check-system' }
        });
        if (!res.ok) throw Error();
        if (Array.isArray(res.list)) window.dispatchEvent(new CustomEvent('sse-monitors', { detail: res.list }));
        if (view === current) feedback.textContent = `已完成「${sysName}」共 ${res.checked || 0} 支 API 重測`;
      } catch {
        if (view === current) feedback.textContent = '整組重測失敗，請確認桌面服務運作中。';
      } finally {
        sysBusy = false;
        if (dialog.open) render();
      }
      return;
    }

    // #48 維護時段靜音
    const muteBtn = e.target.closest('button[data-sys-mute]');
    if (muteBtn) {
      const sysName = muteBtn.dataset.sysMute;
      const mins = Number(muteBtn.dataset.mins) || 0;
      const current = view;
      if (demo) {
        if (mins <= 0) delete localMutes[sysName];
        else localMutes[sysName] = Date.now() + mins * 60000;
        feedback.textContent = mins > 0 ? `已於示範模式將「${sysName}」靜音 ${mins} 分鐘` : `已解除「${sysName}」維護靜音`;
        render();
        return;
      }
      try {
        const res = await C.fetchJSON('/api/monitor-maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-widget-action': 'monitor-maintenance' },
          body: JSON.stringify({ system: sysName, minutes: mins })
        });
        if (!res.ok) throw Error();
        if (Array.isArray(res.list)) window.dispatchEvent(new CustomEvent('sse-monitors', { detail: res.list }));
        if (view === current) feedback.textContent = mins > 0 ? `已將「${sysName}」維護靜音 ${mins} 分鐘` : `已解除「${sysName}」維護靜音`;
      } catch {
        if (view === current) feedback.textContent = '無法更新維護靜音設定。';
      }
      return;
    }

    // #50 匯出單一系統脫敏監控包 JSON
    const expBtn = e.target.closest('button[data-sys-export]');
    if (expBtn) {
      const sysName = expBtn.dataset.sysExport;
      const rows = data.systems.find(g => g.name === sysName)?.rows || [];
      let payload;
      if (!demo) {
        try { payload = await C.fetchJSON('/api/monitor-pack?system=' + encodeURIComponent(sysName)); }
        catch { payload = null; }
      }
      if (!payload) {
        payload = {
          system: sysName, exportedAt: new Date().toISOString(),
          monitors: rows.map(r => ({ name: r.m.name, system: sysName, host: r.m.host, method: r.m.method || 'GET', intervalSec: r.m.intervalSec || 60, enabled: false }))
        };
      }
      const json = JSON.stringify(payload, null, 2);
      try {
        await navigator.clipboard.writeText(json);
        feedback.textContent = `已複製「${sysName}」脫敏監控包 JSON 到剪貼簿`;
      } catch {
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `monitors-${sysName}.json`;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        feedback.textContent = `已下載「${sysName}」脫敏監控包 JSON`;
      }
      return;
    }

    // 單支 API 立即重測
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
