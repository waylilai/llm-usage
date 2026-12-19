// =============================================================
//  風格 3：火箭升空 🚀（大氣層全景發射場圖）
//  一張從發射坪延伸到外太空的全景圖同時比較所有帳號與額度：
//  餘量越多飛得越高，身後拖曳垂直彩色能量光軌（紅→橘→黃→綠→青），
//  低額度低空搖晃，耗盡則熄火冒煙停在發射坪上
// =============================================================
window.UsageThemes = window.UsageThemes || {};

window.UsageThemes.rocket = {
  name: '火箭升空',
  icon: '🚀',
  legend: '<b>怎麼看：</b>整座星際發射場同框比較全部額度，每枚火箭對應一個額度。' +
          '剩餘額度越多飛得越高，身後彩色光軌對應不同高度層（紅 → 橘 → 黃 → 綠 → 外太空青）；' +
          '燃料耗盡時火箭熄火冒煙停在發射坪上。',

  // 精巧火箭 SVG（保留透明燃料艙與信號燈；每週額度會自動顯示雙側助推器）
  rocketSVG: `
    <svg class="rk-ship" viewBox="0 0 76 112" aria-hidden="true">
      <!-- 每週重型雙側助推器（只有 data-kind="week" 顯示） -->
      <g class="rk-boosters">
        <rect x="6" y="42" width="11" height="54" rx="5.5" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>
        <path d="M6 48 Q11.5 34 17 48 Z" fill="#818cf8"/>
        <rect x="7.5" y="94" width="8" height="6" rx="1.5" fill="#475569"/>
        <rect x="59" y="42" width="11" height="54" rx="5.5" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>
        <path d="M59 48 Q64.5 34 70 48 Z" fill="#818cf8"/>
        <rect x="60.5" y="94" width="8" height="6" rx="1.5" fill="#475569"/>
        <path d="M17 58 H22 M54 58 H59 M17 82 H21 M55 82 H59" stroke="#94a3b8" stroke-width="2"/>
      </g>
      <!-- 主火箭本體 -->
      <path class="rk-fin" d="M21 68 Q12 80 9 100 L21 94 Z" fill="url(#gRed)"/>
      <path class="rk-fin" d="M55 68 Q64 80 67 100 L55 94 Z" fill="url(#gRed)"/>
      <path d="M38 4 C54 20 57 44 55 95 H21 C19 44 22 20 38 4 Z" fill="url(#gRocket)"/>
      <path class="rk-nose" d="M38 4 C46 12 50 19 51.5 28 H24.5 C26 19 30 12 38 4 Z" fill="url(#gRed)"/>
      <circle class="rk-light" cx="38" cy="7" r="1.8" fill="#fde047"/>
      <!-- 圓窗 -->
      <circle cx="38" cy="40" r="8.2" fill="#cbd5e1"/>
      <circle cx="38" cy="40" r="6.5" fill="url(#gPort)"/>
      <circle cx="40.4" cy="37.6" r="1.5" fill="rgba(255,255,255,.75)"/>
      <!-- 燃料艙 -->
      <rect x="30.5" y="54" width="15" height="33" rx="4.5" fill="#0f172a" stroke="#94a3b8" stroke-width="1.2"/>
      <rect class="rk-fuel" x="30.5" y="54" width="15" height="33" rx="4.5"/>
      <rect x="32.3" y="56" width="2.2" height="28" rx="1.1" fill="rgba(255,255,255,.28)"/>
      <!-- 尾噴嘴 -->
      <path d="M26 95 H50 L47 104 H29 Z" fill="url(#gNozzle)"/>
    </svg>`,

  shortLabel(label) {
    const s = String(label || '');
    if (/5\s*小時|5h/i.test(s)) return '5 小時';
    if (/每週|weekly|7\s*天/i.test(s)) return '每週';
    return s.replace(/（.*?）|\(.*?\)/g, '').trim() || s;
  },

  create() {
    const el = document.createElement('div');
    el.className = 'rk-pad pano-col';
    el.innerHTML = `
      <div class="rk-well pano-well">
        <span class="rk-kind-tag" aria-hidden="true"></span>
        <div class="rk-trail"><i></i></div>
        <div class="rk-rocket">
          ${this.rocketSVG}
          <div class="rk-flame"><i></i></div>
        </div>
        <div class="rk-smoke"><i></i><i></i></div>
        <div class="rk-ground"><div class="rk-base"></div></div>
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
    const hr = /(\d+)\s*小時|(\d+)\s*h\b/i.exec(String(w.label || ''));
    el.querySelector('.rk-kind-tag').textContent = kind === 'week' ? '週' : kind === 'short' ? ((hr ? (hr[1] || hr[2]) + 'h' : '短')) : '';
    const status = {
      ok: '🚀 燃料充足，高空巡航中',
      warn: '🛰️ 燃料偏低，注意油量',
      danger: '⚠️ 燃料告急，低空警示',
      empty: '🧯 燃料耗盡，停在發射台'
    }[level];
    el.title = `${p.name} · ${w.label}\n燃料 ${pct}% · ${status}\n重置：${C.countdown(w.resetAt)}`;
  }
};
