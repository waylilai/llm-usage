// =============================================================
//  風格 2：運河船閘 🚢（全景多閘道港口圖）
//  一張運河大港同框對比所有帳號與額度：
//  水位越高＝剩餘額度越充足，水色隨五階餘量由青藍→翠綠→金黃→暖橘→警戒紅變化
// =============================================================
window.UsageThemes = window.UsageThemes || {};

window.UsageThemes.canal = {
  name: '運河船閘',
  icon: '🚢',
  legend: '<b>怎麼看：</b>整座運河大港並排顯示全部額度，每個船塢對應一個額度。' +
          '水位越高代表剩餘額度越充足，水色隨餘量由極光青 → 翠綠 → 琥珀 → 暖橘 → 警戒紅變化；' +
          '水位跌破底部紅線時拉響低水位警示，乾涸時小船會擱淺。',

  waveSVG: `
    <svg class="cn-wave" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 8 Q12.5 0 25 8 T50 8 T75 8 T100 8 T125 8 T150 8 T175 8 T200 8 V16 H0 Z"/>
    </svg>`,

  // 精巧小汽船：彩旗、駕駛艙、救生圈、煙囪冒煙
  boatSVG: `
    <svg class="cn-ship" viewBox="0 0 84 54" aria-hidden="true">
      <circle class="cn-smoke s1" cx="62" cy="6" r="3.4"/>
      <circle class="cn-smoke s2" cx="66" cy="3" r="2.6"/>
      <path d="M58 9 H65 L64.2 19 H58.8 Z" fill="#334155"/>
      <rect x="58.3" y="11.5" width="6.4" height="2.2" fill="#ef4444"/>
      <line x1="20" y1="6" x2="20" y2="32" stroke="#64748b" stroke-width="1.5"/>
      <path class="cn-flag" d="M20 6 Q26 4.5 32 8 Q26 11.2 20 10.6 Z"/>
      <rect x="28" y="16" width="31" height="3.2" rx="1.4" fill="#1e3a5f"/>
      <rect x="30" y="19" width="27" height="14" rx="2" fill="url(#gCabin)" stroke="#94a3b8" stroke-width=".8"/>
      <rect x="33" y="21.5" width="8.5" height="6.8" rx="1.4" fill="url(#gGlass)"/>
      <rect x="45.5" y="21.5" width="8.5" height="6.8" rx="1.4" fill="url(#gGlass)"/>
      <circle cx="43.5" cy="25" r="2.3" fill="none" stroke="#f97316" stroke-width="1.6"/>
      <rect x="8" y="32.5" width="68" height="3.2" rx="1" fill="#f1f5f9"/>
      <path d="M7 35.5 H77 Q75 43 68 49 H17 Q10 44 7 35.5 Z" fill="url(#gHull)"/>
      <path d="M9 38 H75" stroke="#fff" stroke-width="1.4" opacity=".9"/>
      <g fill="#bae6fd">
        <circle cx="26" cy="41.5" r="1.9"/><circle cx="38" cy="41.5" r="1.9"/>
        <circle cx="50" cy="41.5" r="1.9"/><circle cx="62" cy="41.5" r="1.9"/>
      </g>
    </svg>`,

  shortLabel(label) {
    const s = String(label || '');
    if (/5\s*小時|5h/i.test(s)) return '5 小時';
    if (/每週|weekly|7\s*天/i.test(s)) return '每週';
    return s.replace(/（.*?）|\(.*?\)/g, '').trim() || s;
  },

  create() {
    const el = document.createElement('div');
    el.className = 'cn-lock pano-col';
    el.innerHTML = `
      <div class="cn-well pano-well">
        <div class="cn-pier"></div>
        <div class="cn-mark"></div>
        <div class="cn-water">
          ${this.waveSVG}
          ${this.waveSVG.replace('cn-wave', 'cn-wave back')}
          <i class="cn-bubble b1"></i><i class="cn-bubble b2"></i>
        </div>
        <div class="cn-boat">${this.boatSVG}</div>
        <div class="cn-bed"></div>
      </div>
      <div class="pano-foot">
        <span class="pano-pct"></span>
        <span class="pano-lbl"></span>
        <span class="pano-cd" data-reset></span>
      </div>`;
    return el;
  },

  update(el, p, w, { left, level, kind, C }) {
    const pct = Math.round(left);
    const short = this.shortLabel(w.label);
    el.querySelector('.pano-pct').textContent = pct + '%';
    el.querySelector('.pano-lbl').textContent = kind === 'week' ? '📅 每週' : kind === 'short' ? '⏱ ' + short : short;
    el.title = level === 'empty'
      ? `${p.name} · ${w.label}\n🚢 水位見底，小船擱淺（額度用完）\n重置：${C.countdown(w.resetAt)}`
      : `${p.name} · ${w.label}\n水位剩餘 ${pct}%\n重置：${C.countdown(w.resetAt)}`;
  }
};
