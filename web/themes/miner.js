// =============================================================
//  風格 1：礦工挖礦 ⛏️（地層剖面多礦井全景圖）
//  一張礦山剖面同時對比所有帳號與額度：
//  剩餘越少，礦工沿著礦井往下挖得越深，越靠近底部的 💎 鑽石與警戒紅線
// =============================================================
window.UsageThemes = window.UsageThemes || {};

window.UsageThemes.miner = {
  name: '礦工挖礦',
  icon: '⛏️',
  legend: '<b>怎麼看：</b>整座礦山同框比較全部額度，每條垂直礦井對應一個額度。' +
          '淺層青綠代表額度充足，用得越多礦工越往下深挖（綠 → 黃 → 橘 → 紅），' +
          '挖到底部 💎 鑽石代表這個額度用完；滑鼠移到任一礦井可看完整重置時間。',

  // 迷你礦工（俯衝開挖感，揮十字鎬）
  minerSVG: `
    <svg class="mn-man" viewBox="0 0 64 64" aria-hidden="true">
      <polygon class="mn-beam" points="32,20 12,56 52,56" fill="url(#gBeam)" opacity=".55"/>
      <!-- 身體與反光背心 -->
      <rect x="23" y="29" width="18" height="17" rx="5" fill="#475569"/>
      <rect x="24.5" y="31" width="15" height="14" rx="3" fill="url(#gVest)"/>
      <rect x="24.5" y="37" width="15" height="2.4" fill="#f1f5f9" opacity=".92"/>
      <!-- 腿與靴子 -->
      <rect x="24.5" y="45" width="5.5" height="9" rx="2.5" fill="#334155"/>
      <rect x="34" y="45" width="5.5" height="9" rx="2.5" fill="#334155"/>
      <rect x="23.5" y="52" width="7.5" height="4.5" rx="2" fill="#5b3a22"/>
      <rect x="33" y="52" width="7.5" height="4.5" rx="2" fill="#6b4428"/>
      <!-- 頭與安全帽 -->
      <circle cx="32" cy="22" r="7.8" fill="url(#gSkin)"/>
      <circle class="mn-eye" cx="29.3" cy="22.4" r="1.15" fill="#1f2937"/>
      <circle class="mn-eye" cx="34.7" cy="22.4" r="1.15" fill="#1f2937"/>
      <path d="M29.6 25.6 Q32 27.2 34.4 25.6" fill="none" stroke="#7c2d12" stroke-width="1.1" stroke-linecap="round"/>
      <path class="mn-helmet" d="M23.5 20 Q23.5 11.5 32 11.5 Q40.5 11.5 40.5 20 Z" fill="url(#gHelmet)"/>
      <rect class="mn-brim" x="21.5" y="19.2" width="21" height="2.8" rx="1.4" fill="#d99a06"/>
      <circle class="mn-lampglow" cx="32" cy="16.2" r="5" fill="url(#gGlow)"/>
      <circle cx="32" cy="16.2" r="2.2" fill="#fffbe0"/>
      <!-- 右手十字鎬（向下揮動） -->
      <g class="mn-pick">
        <line x1="40" y1="36" x2="55" y2="51" stroke="url(#gWood)" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M46 53 Q56 54 58 43 Q54 48 48 49 Z" fill="url(#gMetal)" stroke="#64748b" stroke-width=".7"/>
        <circle cx="40.5" cy="36.5" r="3" fill="#a16207"/>
      </g>
    </svg>`,

  // 底部鑽石
  diamondSVG: `
    <svg class="mn-gem" viewBox="0 0 48 44" aria-hidden="true">
      <polygon points="14,4 34,4 38,14 10,14" fill="#cffafe"/>
      <polygon points="4,14 10,14 14,4" fill="#a5f3fc"/>
      <polygon points="44,14 38,14 34,4" fill="#67e8f9"/>
      <polygon points="4,14 18,14 24,42" fill="#22d3ee"/>
      <polygon points="18,14 30,14 24,42" fill="#67e8f9"/>
      <polygon points="30,14 44,14 24,42" fill="#0891b2"/>
      <polygon points="15.5,6 20,6 17.5,11" fill="#fff" opacity=".9"/>
    </svg>`,

  shortLabel(label) {
    const s = String(label || '');
    if (/5\s*小時|5h/i.test(s)) return '5 小時';
    if (/每週|weekly|7\s*天/i.test(s)) return '每週';
    return s.replace(/（.*?）|\(.*?\)/g, '').trim() || s;
  },

  create() {
    const el = document.createElement('div');
    el.className = 'mn-lane pano-col';
    el.innerHTML = `
      <div class="mn-well pano-well">
        <div class="mn-surface"></div>
        <span class="mn-sign" aria-hidden="true"></span>
        <div class="mn-headframe"><i class="mn-wheel"></i></div>
        <div class="mn-shaft">
          <div class="mn-cable"></div>
          <div class="mn-glow"></div>
        </div>
        <div class="mn-miner">
          ${this.minerSVG}
          <i class="mn-dust d1"></i><i class="mn-dust d2"></i>
        </div>
        <div class="mn-diamond">${this.diamondSVG}<i class="mn-spark"></i></div>
      </div>
      <div class="pano-foot">
        <span class="pano-pct"></span>
        <span class="pano-lbl"></span>
        <span class="pano-cd" data-reset></span>
      </div>`;
    return el;
  },

  update(el, p, w, { left, used, level, kind, C }) {
    const pct = Math.round(left);
    const short = this.shortLabel(w.label);
    el.querySelector('.pano-pct').textContent = pct + '%';
    el.querySelector('.pano-lbl').textContent = kind === 'week' ? '📅 每週' : kind === 'short' ? '⏱ ' + short : short;
    const hr = /(\d+)\s*小時|(\d+)\s*h\b/i.exec(String(w.label || ''));
    el.querySelector('.mn-sign').textContent = kind === 'week' ? '週' : kind === 'short' ? ((hr ? (hr[1] || hr[2]) + 'h' : '短')) : '';
    const tip = level === 'empty'
      ? `${p.name} · ${w.label}\n💎 已挖到鑽石（額度用完）\n重置：${C.countdown(w.resetAt)}`
      : `${p.name} · ${w.label}\n剩餘 ${pct}%（已深入 ${Math.round(used)} 公尺）\n重置：${C.countdown(w.resetAt)}`;
    el.title = tip;
  }
};
