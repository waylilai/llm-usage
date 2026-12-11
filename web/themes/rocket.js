// =============================================================
//  風格 3：火箭升空 🚀
//  剩餘額度 = 火箭燃料；燃料越多飛得越高，用完就只能停在發射台
// =============================================================
window.UsageThemes = window.UsageThemes || {};

window.UsageThemes.rocket = {
  name: '火箭升空',
  icon: '🚀',
  legend: '<b>怎麼看：</b>每座發射台代表一個額度。剩餘額度就是火箭的燃料：燃料越多飛得越高、火焰越大；' +
          '燃料用完，火箭就只能冒著煙停在發射台上，等重置後再加滿起飛。',

  // 火箭：太空人從圓窗探頭、透明燃料艙、鉚釘與信號燈
  rocketSVG: `
    <svg class="rk-ship" viewBox="0 0 60 120" aria-hidden="true">
      <path d="M13 72 Q4 84 1 106 L13 99 Z" fill="url(#gRed)"/>
      <path d="M47 72 Q56 84 59 106 L47 99 Z" fill="url(#gRed)"/>
      <path d="M30 3 C47 20 50 46 48 100 H12 C10 46 13 20 30 3 Z" fill="url(#gRocket)"/>
      <path d="M30 3 C38 11 42 19 44 29 H16 C18 19 22 11 30 3 Z" fill="url(#gRed)"/>
      <path d="M15.6 29 H44.4" stroke="#991b1b" stroke-width="1.2"/>
      <path d="M13 55 H47 M12.3 97 H47.7" stroke="#cbd5e1" stroke-width="1"/>
      <g fill="#94a3b8"><circle cx="17" cy="33" r=".8"/><circle cx="43" cy="33" r=".8"/>
        <circle cx="16" cy="58" r=".8"/><circle cx="44" cy="58" r=".8"/></g>
      <circle class="rk-light" cx="30" cy="6.5" r="1.4" fill="#fde047"/>

      <!-- 圓窗與太空人 -->
      <circle cx="30" cy="43" r="9" fill="#cbd5e1"/>
      <circle cx="30" cy="43" r="7.4" fill="url(#gPort)"/>
      <circle cx="30" cy="44" r="5.4" fill="#f8fafc"/>
      <rect x="25.6" y="41" width="8.8" height="5.6" rx="2.8" fill="url(#gSkin)"/>
      <ellipse class="rk-astro-eye" cx="28.2" cy="43.5" rx=".7" ry=".9" fill="#1f2937"/>
      <ellipse class="rk-astro-eye" cx="31.8" cy="43.5" rx=".7" ry=".9" fill="#1f2937"/>
      <path d="M28.6 45.3 Q30 46.3 31.4 45.3" fill="none" stroke="#9a3412" stroke-width=".6" stroke-linecap="round"/>
      <path d="M24.6 39.4 Q30 35.8 35.4 39.4" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1"/>
      <circle cx="33.2" cy="39.6" r="1.3" fill="rgba(255,255,255,.7)"/>

      <!-- 燃料艙 -->
      <rect x="22.5" y="60" width="15" height="33" rx="4.5" fill="#0f172a" stroke="#94a3b8" stroke-width="1.2"/>
      <rect class="rk-fuel" x="22.5" y="60" width="15" height="33" rx="4.5"/>
      <path d="M38.5 68 H40 M38.5 76.5 H40 M38.5 85 H40" stroke="#94a3b8" stroke-width="1"/>
      <rect x="24.3" y="62" width="2.2" height="28" rx="1.1" fill="rgba(255,255,255,.28)"/>

      <rect x="27.5" y="96" width="5" height="13" rx="2.5" fill="#b91c1c"/>
      <path d="M18 100 H42 L39 108 H21 Z" fill="url(#gNozzle)"/>
    </svg>`,

  create(p, w) {
    const el = document.createElement('div');
    el.className = 'rk-pad';
    el.innerHTML = `
      <div class="rk-head"><span class="rk-tag">${window.UsageCommon.esc(p.name)}</span><b class="rk-label"></b></div>
      <div class="rk-sky">
        <div class="rk-alt"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>
        <div class="rk-tower"></div><div class="rk-arm"></div>
        <div class="rk-rocket">
          ${this.rocketSVG}
          <div class="rk-flame"><i></i></div>
        </div>
        <div class="rk-smoke"><i></i><i></i><i></i></div>
        <div class="rk-ground"><div class="rk-base"></div></div>
      </div>
      <div class="rk-gauge"><div class="rk-gauge-fill"></div></div>
      <div class="rk-foot">
        <span class="rk-status"></span>
        <span class="pill">⏳ <span data-reset></span></span>
      </div>`;
    return el;
  },

  update(el, p, w, { left, level }) {
    el.querySelector('.rk-label').textContent = w.label;
    const status = {
      ok: '🚀 燃料充足，高空巡航中',
      warn: '🛰️ 燃料偏低，注意油量',
      danger: '⚠️ 燃料告急，準備降落',
      empty: '🧯 燃料耗盡，停在發射台'
    }[level];
    el.querySelector('.rk-status').innerHTML =
      `燃料 <span class="pct">${Math.round(left)}%</span> · ${status}`;
  }
};
