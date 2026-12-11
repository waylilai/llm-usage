// =============================================================
//  風格 2：運河船閘 🚢
//  用量越多，閘室水位越高；水位漲到開閘線 = 額度用完，閘門開啟
// =============================================================
window.UsageThemes = window.UsageThemes || {};

window.UsageThemes.canal = {
  name: '運河船閘',
  icon: '🚢',
  legend: '<b>怎麼看：</b>每個閘室代表一個額度。用量越多，水位越高，小船也跟著升高；' +
          '水位漲到紅色的「開閘線」時，閘門開啟、船開走，代表這個額度用完了。重置後水會放回去。',

  waveSVG: `
    <svg class="cn-wave" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 8 Q12.5 0 25 8 T50 8 T75 8 T100 8 T125 8 T150 8 T175 8 T200 8 V16 H0 Z"/>
    </svg>`,

  // 小汽船：船長在駕駛艙裡揮手、救生圈、圓窗、會飄的旗子
  boatSVG: `
    <svg class="cn-ship" viewBox="0 0 100 64" aria-hidden="true">
      <circle class="cn-smoke s1" cx="74" cy="6" r="4"/>
      <circle class="cn-smoke s2" cx="78" cy="3" r="3"/>
      <path d="M70 8 H78.5 L77.5 21 H71 Z" fill="#334155"/>
      <rect x="70.4" y="11" width="7.6" height="2.6" fill="#ef4444"/>
      <line x1="22" y1="5" x2="22" y2="37" stroke="#475569" stroke-width="1.5"/>
      <path class="cn-flag" d="M22 5 Q28 3.6 35 7 Q28 10.4 22 10 Z" fill="#fbbf24"/>

      <rect x="32" y="17.5" width="37" height="3.6" rx="1.6" fill="#1e3a5f"/>
      <rect x="34" y="20.5" width="33" height="17" rx="2" fill="url(#gCabin)" stroke="#94a3b8" stroke-width=".8"/>
      <rect x="37" y="23.5" width="10" height="8" rx="1.6" fill="url(#gGlass)"/>
      <rect x="54" y="23.5" width="10" height="8" rx="1.6" fill="url(#gGlass)"/>
      <!-- 船長 -->
      <circle cx="42" cy="29" r="2.8" fill="url(#gSkin)"/>
      <path d="M38.9 27.3 H45.1 L44.3 25.2 H39.7 Z" fill="#1e3a5f"/>
      <rect x="38.4" y="27" width="7.2" height="1" rx=".5" fill="#0f2440"/>
      <circle cx="42" cy="26.1" r=".55" fill="#fbbf24"/>
      <circle cx="43" cy="29" r=".45" fill="#1f2937"/>
      <path class="cn-wave-arm" d="M44.6 31 Q47 29 46.5 25.8" fill="none" stroke="#f1c27d" stroke-width="1.5" stroke-linecap="round"/>
      <rect x="37" y="23.5" width="10" height="8" rx="1.6" fill="none" stroke="#1e3a5f" stroke-width="1"/>
      <rect x="54" y="23.5" width="10" height="8" rx="1.6" fill="none" stroke="#1e3a5f" stroke-width="1"/>
      <circle cx="51" cy="28" r="2.6" fill="none" stroke="#f97316" stroke-width="1.8"/>
      <circle cx="51" cy="28" r="2.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-dasharray="2 2.08"/>

      <path d="M10 37 V32.5 M16 37 V32.5 M22 37 V32.5 M28 37 V32.5" stroke="#94a3b8" stroke-width="1"/>
      <path d="M9.5 32.8 H29" stroke="#94a3b8" stroke-width="1"/>
      <rect x="7" y="37" width="86" height="3.6" rx="1" fill="#f1f5f9"/>
      <path d="M6 40 H94 Q92 48 84 56 H18 Q10 50 6 40 Z" fill="url(#gHull)"/>
      <path d="M12 50.5 H89 Q87 53.5 84 56 H18 Q14.5 53.5 12 50.5 Z" fill="#7f1d1d"/>
      <path d="M7.5 42.6 H92.6" stroke="#fff" stroke-width="1.8"/>
      <g fill="#bae6fd" stroke="#e2e8f0" stroke-width=".8">
        <circle cx="30" cy="46.5" r="2.2"/><circle cx="44" cy="46.5" r="2.2"/>
        <circle cx="58" cy="46.5" r="2.2"/><circle cx="72" cy="46.5" r="2.2"/>
      </g>
      <path d="M86 44 Q89 41 92 41" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1"/>
    </svg>`,

  create(p, w) {
    const el = document.createElement('div');
    el.className = 'cn-lock';
    el.innerHTML = `
      <div class="cn-head"><span class="cn-tag">${window.UsageCommon.esc(p.name)}</span><b class="cn-label"></b></div>
      <div class="cn-chamber">
        <div class="cn-scale"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>
        <div class="cn-mark"><span>開閘線</span></div>
        <div class="cn-water">${this.waveSVG}${this.waveSVG.replace('cn-wave', 'cn-wave back')}<i class="cn-bubble b1"></i><i class="cn-bubble b2"></i></div>
        <div class="cn-boat">${this.boatSVG}</div>
        <div class="cn-gate"><div class="cn-door"></div></div>
        <div class="cn-level"><span class="num">0</span><small>%</small><em>水位</em></div>
      </div>
      <div class="cn-foot">
        <span class="cn-status"></span>
        <span class="pill">⏳ <span data-reset></span></span>
      </div>`;
    return el;
  },

  update(el, p, w, { left, used, level, C }) {
    el.querySelector('.cn-label').textContent = w.label;
    C.animateNumber(el.querySelector('.num'), Math.round(used), 1800);
    el.querySelector('.cn-status').innerHTML = level === 'empty'
      ? '🚢 閘門已開，額度用完'
      : `剩餘 <span class="pct">${Math.round(left)}%</span> · 還差 ${Math.round(left)}% 開閘`;
  }
};
