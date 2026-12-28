// =============================================================
//  戰情室互動體驗控制器（#41 十字準星 / #54 分級音效 / #55 報表快照匯出 / #56 快捷鍵 / #60 夜間護眼暗光）
// =============================================================
(() => {
  const STORAGE = {
    sound: 'warroom-sound-v1',
    night: 'warroom-night-v1',
    playlist: 'warroom-playlist-v1',
    ticker: 'warroom-ticker-v1'
  };
  const readBool = (k, fallback = false) => {
    try { const v = localStorage.getItem(k); return v === null ? fallback : v === '1'; }
    catch { return fallback; }
  };
  const writeBool = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* 忽略 */ } };

  // ---------- #41 SVG 折線圖十字準星（Crosshair）與浮動數據卡 ----------
  function bindCrosshair(root) {
    if (!root || root._xhairBound) return;
    root._xhairBound = true;
    const tip = document.createElement('div');
    tip.className = 'ck-tip';
    tip.hidden = true;
    document.body.append(tip);

    let activeSvg = null;
    function hide() {
      tip.hidden = true;
      if (activeSvg) {
        activeSvg.querySelector('.ck-xhair-g')?.remove();
        activeSvg = null;
      }
    }
    root.addEventListener('pointermove', e => {
      const svg = e.target.closest('svg[data-pts]');
      if (!svg) { hide(); return; }
      let pts;
      try { pts = JSON.parse(svg.dataset.pts || '[]'); } catch { hide(); return; }
      if (!pts.length) { hide(); return; }
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const vb = (svg.getAttribute('viewBox') || '0 0 350 114').split(/\s+/).map(Number);
      const [vx, vy, vw, vh] = vb.length === 4 ? vb : [0, 0, 350, 114];
      const sx = vx + ((e.clientX - rect.left) / rect.width) * vw;
      let nearest = pts[0], best = Infinity;
      for (const p of pts) {
        const d = Math.abs(p.x - sx);
        if (d < best) { best = d; nearest = p; }
      }
      if (activeSvg && activeSvg !== svg) activeSvg.querySelector('.ck-xhair-g')?.remove();
      activeSvg = svg;
      let g = svg.querySelector('.ck-xhair-g');
      if (!g) {
        g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'ck-xhair-g');
        g.setAttribute('pointer-events', 'none');
        svg.append(g);
      }
      const yTop = Number(svg.dataset.ytop) || 8;
      const yBot = Number(svg.dataset.ybot) || (vh - 14);
      const dotColor = nearest.ok === false ? '#f87171' : '#facc15';
      g.innerHTML = `<line class="ck-xhair" x1="${nearest.x}" x2="${nearest.x}" y1="${yTop}" y2="${yBot}"/>` +
        `<circle cx="${nearest.x}" cy="${nearest.y}" r="4.2" fill="${dotColor}" stroke="#0b1129" stroke-width="1.4"/>`;

      const lines = [];
      if (nearest.name) lines.push(`<b>${nearest.name}</b>`);
      if (nearest.t) lines.push(`<span>${nearest.t}</span>`);
      if (nearest.v) lines.push(`<strong class="${nearest.ok === false ? 'bad' : 'ok'}">${nearest.v}</strong>`);
      if (nearest.err) lines.push(`<em>${nearest.err}</em>`);
      tip.innerHTML = lines.join('');
      tip.hidden = false;
      const tx = Math.min(window.innerWidth - tip.offsetWidth - 12, Math.max(10, e.clientX + 14));
      const ty = Math.max(10, e.clientY - tip.offsetHeight - 12);
      tip.style.transform = `translate3d(${tx}px,${ty}px,0)`;
    });
    root.addEventListener('pointerleave', hide);
    window.addEventListener('scroll', hide, true);
  }

  // ---------- #54 Web Audio 分級提醒音與分頁標題閃動 ----------
  let soundOn = readBool(STORAGE.sound, false);
  let audioCtx = null, lastChimeAt = 0;
  function playTone(kind = 'info') {
    if (!soundOn || document.hidden) return;
    if (Date.now() - lastChimeAt < 1800) return;
    lastChimeAt = Date.now();
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const seq = ({
        crit: [[660, 0, 0.14], [440, 0.16, 0.22]],
        approval: [[523, 0, 0.11], [659, 0.12, 0.12], [784, 0.25, 0.18]],
        stuck: [[440, 0, 0.16], [440, 0.22, 0.16]],
        reset: [[523, 0, 0.1], [659, 0.1, 0.1], [1046, 0.21, 0.2]]
      })[kind] || [[587, 0, 0.12]];
      const t0 = audioCtx.currentTime;
      for (const [freq, off, dur] of seq) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = kind === 'crit' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t0 + off);
        gain.gain.setValueAtTime(0.0001, t0 + off);
        gain.gain.exponentialRampToValueAtTime(0.06, t0 + off + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + dur);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(t0 + off); osc.stop(t0 + off + dur + 0.02);
      }
    } catch { /* 瀏覽器未解鎖音效時安靜略過 */ }
  }
  const baseTitle = document.title;
  function syncTitleAlert(critCount, waitingCount) {
    if (!document.body.classList.contains('wall-mode')) return;
    const prefix = critCount > 0 ? `[! ${critCount}異常] ` : waitingCount > 0 ? `[? ${waitingCount}待回] ` : '';
    const next = prefix + baseTitle;
    if (document.title !== next) document.title = next;
  }

  // ---------- #55 戰情報表（Markdown / CSV）與高清 PNG 快照匯出 ----------
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function renderSnapshotPng(snapshot) {
    const c = document.createElement('canvas');
    c.width = 1600; c.height = 900;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 1600, 900);
    bg.addColorStop(0, '#0b1128'); bg.addColorStop(1, '#111a3b');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1600, 900);
    ctx.fillStyle = '#1e2948'; ctx.fillRect(28, 24, 1544, 62);
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 28px "Segoe UI",sans-serif';
    ctx.fillText('AI監控中心 · 系統資訊戰情室快照', 52, 65);
    ctx.fillStyle = '#94a3b8'; ctx.font = '18px Consolas,monospace';
    ctx.fillText(new Date().toLocaleString('zh-TW', { hour12: false }), 1320, 62);

    const kpis = [
      ['正常 API', `${snapshot?.counts?.green ?? 0} / ${snapshot?.active ?? 0}`, '#34d399'],
      ['異常 API', `${snapshot?.counts?.red ?? 0}`, (snapshot?.counts?.red || 0) ? '#f87171' : '#34d399'],
      ['最低剩餘額度', snapshot?.minimum ? `${Math.round(snapshot.minimum.left)}% (${snapshot.minimum.p.name})` : '—', '#fb923c'],
      ['AI 待回應', `${snapshot?.waiting?.length ?? 0}（工作中 ${snapshot?.busy ?? 0}）`, '#a78bfa']
    ];
    kpis.forEach(([lbl, val, col], i) => {
      const x = 28 + i * 392;
      ctx.fillStyle = '#162040'; ctx.fillRect(x, 108, 372, 112);
      ctx.fillStyle = col; ctx.fillRect(x, 217, 372, 3);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '16px "Segoe UI",sans-serif'; ctx.fillText(lbl, x + 22, 142);
      ctx.fillStyle = col; ctx.font = 'bold 34px Consolas,sans-serif'; ctx.fillText(val, x + 22, 192);
    });

    ctx.fillStyle = '#131d3b'; ctx.fillRect(28, 244, 920, 626);
    ctx.fillStyle = '#333d54'; ctx.fillRect(28, 244, 920, 42);
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px "Segoe UI",sans-serif';
    ctx.fillText('系統與 API 健康度矩陣', 48, 271);
    (snapshot?.systems || []).slice(0, 10).forEach((g, idx) => {
      const y = 326 + idx * 52;
      const col = ({ green: '#34d399', yellow: '#facc15', red: '#f87171', recovering: '#facc15' })[g.level] || '#94a3b8';
      ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(42, y - 28, 892, 42);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(62, y - 7, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f1f5f9'; ctx.font = 'bold 18px "Segoe UI",sans-serif'; ctx.fillText(g.name, 82, y - 1);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '16px Consolas,monospace';
      ctx.fillText(`${g.rows.length} API`, 340, y - 1);
      ctx.fillText(g.uptime == null ? '—' : `${g.uptime}%`, 540, y - 1);
      ctx.fillText(g.p95 == null ? '—' : `${g.p95} ms`, 760, y - 1);
    });

    ctx.fillStyle = '#131d3b'; ctx.fillRect(968, 244, 604, 626);
    ctx.fillStyle = '#333d54'; ctx.fillRect(968, 244, 604, 42);
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px "Segoe UI",sans-serif';
    ctx.fillText('訂閱額度四色容量與 AI 節點', 988, 271);
    (snapshot?.accounts || []).slice(0, 6).forEach((q, idx) => {
      const y = 326 + idx * 56;
      const left = q.left == null ? 0 : Math.round(q.left);
      const col = left >= 60 ? '#4ade80' : left >= 35 ? '#facc15' : left > 15 ? '#fb923c' : '#f87171';
      ctx.fillStyle = '#f1f5f9'; ctx.font = 'bold 17px "Segoe UI",sans-serif'; ctx.fillText(q.p?.name || '—', 990, y - 8);
      ctx.fillStyle = '#1e2948'; ctx.fillRect(990, y + 4, 440, 14);
      ctx.fillStyle = col; ctx.fillRect(990, y + 4, Math.max(4, Math.round(4.4 * left)), 14);
      ctx.fillStyle = col; ctx.font = 'bold 18px Consolas,monospace'; ctx.fillText(q.left == null ? '—' : `${left}%`, 1450, y + 15);
    });
    return new Promise(resolve => c.toBlob(resolve, 'image/png'));
  }

  async function exportReport(snapshot, format = 'md') {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    if (format === 'png') {
      const blob = await renderSnapshotPng(snapshot);
      if (blob) downloadBlob(blob, `warroom-snapshot-${stamp}.png`);
      return '已匯出戰情室 PNG 高清快照';
    }
    const text = window.WarRoomTools
      ? window.WarRoomTools.buildWarRoomReport(snapshot, { format })
      : '';
    const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8';
    downloadBlob(new Blob([text], { type: mime }), `warroom-report-${stamp}.${format}`);
    return format === 'csv' ? '已匯出戰情室 CSV 報表' : '已匯出戰情室 Markdown 週報';
  }

  // ---------- #56 戰情室鍵盤快捷鍵與說明面板 ----------
  const helpDlg = document.createElement('dialog');
  helpDlg.id = 'warShortcutDlg';
  helpDlg.setAttribute('aria-label', '戰情室快捷鍵');
  helpDlg.innerHTML = `
    <header><h2>戰情室鍵盤指揮快捷鍵</h2><button type="button" class="wl-close" aria-label="關閉">✕</button></header>
    <div class="ws-grid">
      <div><kbd>F</kbd><span>切換全螢幕</span></div>
      <div><kbd>E</kbd><span>切換「只看異常」</span></div>
      <div><kbd>G</kbd><span>輪換 Global 態勢分頁</span></div>
      <div><kbd>T</kbd><span>放大檢視關聯拓撲</span></div>
      <div><kbd>P</kbd><span>開關電視牆自動巡檢劇本</span></div>
      <div><kbd>N</kbd><span>切換深夜護眼暗光模式</span></div>
      <div><kbd>M</kbd><span>切換分級告警提示音</span></div>
      <div><kbd>R</kbd><span>立即刷新全站資料</span></div>
      <div><kbd>1</kbd>–<kbd>6</kbd><span>直接開啟第 N 個系統明細折線圖</span></div>
      <div><kbd>I</kbd><span>開啟待決策匣</span></div>
      <div><kbd>Ctrl+K</kbd><span>開啟全域快速指令面板</span></div>
    </div>`;
  document.body.append(helpDlg);
  helpDlg.addEventListener('click', e => { if (e.target === helpDlg || e.target.closest('.wl-close')) helpDlg.close(); });

  function bindShortcuts(actions) {
    window.addEventListener('keydown', e => {
      if (!document.body.classList.contains('wall-mode')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
      if (document.querySelector('dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (k === '?') { e.preventDefault(); helpDlg.showModal(); return; }
      if (k === 'f') { e.preventDefault(); actions.fullscreen?.(); }
      else if (k === 'e') { e.preventDefault(); actions.filter?.(); }
      else if (k === 't') { e.preventDefault(); actions.topology?.(); }
      else if (k === 'g') { e.preventDefault(); actions.cycleGlobal?.(); }
      else if (k === 'p') { e.preventDefault(); actions.togglePlaylist?.(); }
      else if (k === 'n') { e.preventDefault(); actions.toggleNight?.(); }
      else if (k === 'm') { e.preventDefault(); actions.toggleSound?.(); }
      else if (k === 'r') { e.preventDefault(); actions.refresh?.(); }
      else if (/^[1-6]$/.test(k)) { e.preventDefault(); actions.openSystemIndex?.(Number(k) - 1); }
    });
  }

  // ---------- #60 深夜低藍光護眼暗光與無人操作自動降亮 ----------
  let nightManual = readBool(STORAGE.night, false);
  let lastPointerAt = Date.now();
  for (const ev of ['pointermove', 'keydown', 'click']) {
    window.addEventListener(ev, () => {
      lastPointerAt = Date.now();
      if (document.body.dataset.idleDim === '1') delete document.body.dataset.idleDim;
    }, { passive: true });
  }
  function applyNight() {
    const hr = new Date().getHours();
    const isLate = hr >= 23 || hr < 6;
    const active = nightManual;
    document.body.dataset.night = active ? '1' : '';
    const idleLong = document.body.classList.contains('wall-mode') && Date.now() - lastPointerAt > 10 * 60000;
    if (idleLong && isLate) document.body.dataset.idleDim = '1';
    else delete document.body.dataset.idleDim;
    return active;
  }

  window.WarRoomUX = {
    STORAGE,
    readBool,
    writeBool,
    bindCrosshair,
    get soundOn() { return soundOn; },
    setSound(on) { soundOn = !!on; writeBool(STORAGE.sound, soundOn); if (soundOn) playTone('reset'); return soundOn; },
    playTone,
    syncTitleAlert,
    exportReport,
    bindShortcuts,
    openHelp: () => { if (!helpDlg.open) helpDlg.showModal(); },
    get nightOn() { return nightManual; },
    setNight(on) { nightManual = !!on; writeBool(STORAGE.night, nightManual); return applyNight(); },
    applyNight
  };
})();
