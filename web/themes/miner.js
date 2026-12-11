// =============================================================
//  風格 1：礦工挖礦 ⛏️
//  用量越多，礦工挖得越深；挖到最右邊的鑽石 = 額度用完
//  （漸層顏色定義在 index.html 最上面的 <defs>）
// =============================================================
window.UsageThemes = window.UsageThemes || {};

window.UsageThemes.miner = {
  name: '礦工挖礦',
  icon: '⛏️',
  legend: '<b>怎麼看：</b>每條礦道代表一個額度。用得越多，礦工挖得越深；' +
          '挖到盡頭的 💎 鑽石就代表這個額度用完了。「離鑽石還有幾公尺」就是剩餘百分比。',

  // 礦工：安全帽 + 頭燈、反光背心、手套、工作靴、十字鎬
  minerSVG: `
    <svg class="mn-man" viewBox="0 0 80 80" aria-hidden="true">
      <polygon class="mn-beam" points="52,10.5 80,0 80,30 52,16.5" fill="url(#gBeam)"/>
      <ellipse cx="38" cy="77.5" rx="17" ry="2.3" fill="rgba(0,0,0,.35)"/>

      <!-- 腿與靴子 -->
      <path d="M34 51 L30.5 63 L30 71" fill="none" stroke="#2f3b57" stroke-width="7" stroke-linecap="round"/>
      <path d="M42 51 L46.5 62 L46 71" fill="none" stroke="#3b4a6b" stroke-width="7" stroke-linecap="round"/>
      <rect x="23.5" y="70" width="12.5" height="6.5" rx="2.5" fill="#5b3a22"/>
      <rect x="23" y="75.5" width="14" height="2.2" rx="1" fill="#2a1a10"/>
      <rect x="40" y="70" width="13.5" height="6.5" rx="2.5" fill="#6b4428"/>
      <rect x="40" y="75.5" width="14.5" height="2.2" rx="1" fill="#2a1a10"/>
      <circle cx="46.5" cy="62.5" r="2" fill="#56688f"/>

      <!-- 身體：長袖 + 反光背心 + 腰帶 -->
      <path d="M30 35 Q29.5 29.5 34 29 H44.5 Q49 29.5 48.5 35 L47.5 53 H30.8 Z" fill="#475569"/>
      <path d="M31.2 32.5 H47.3 L46.6 51.5 H31.7 Z" fill="url(#gVest)"/>
      <rect x="31.4" y="42.2" width="15.6" height="2.6" fill="#e5e7eb" opacity=".92"/>
      <rect x="34.2" y="32.5" width="2.2" height="9.7" fill="#e5e7eb" opacity=".92"/>
      <rect x="42" y="32.5" width="2.2" height="9.7" fill="#e5e7eb" opacity=".92"/>
      <circle cx="39.2" cy="37" r=".9" fill="#7c2d12"/>
      <rect x="31" y="49.8" width="16.4" height="3.6" rx="1" fill="#3b2a1a"/>
      <rect x="37.6" y="50.1" width="3.8" height="3" rx=".6" fill="#facc15"/>

      <!-- 頭 -->
      <rect x="36.3" y="26.5" width="6" height="4" fill="#e9ae7c"/>
      <circle cx="40.3" cy="21" r="8.6" fill="url(#gSkin)"/>
      <circle cx="35.4" cy="22.3" r="2.1" fill="#e5a370"/>
      <circle cx="48.6" cy="22.4" r="1.9" fill="#eeb185"/>
      <path d="M42.6 17.4 Q44.7 16.4 46.8 17.5" fill="none" stroke="#5b3a1e" stroke-width="1.1" stroke-linecap="round"/>
      <ellipse class="mn-eye" cx="44.6" cy="20.4" rx="1.25" ry="1.65" fill="#1f2937"/>
      <circle cx="45.1" cy="19.8" r=".45" fill="#fff"/>
      <circle cx="43.6" cy="24.3" r="1.8" fill="#f59e9e" opacity=".5"/>
      <path d="M43.8 25.4 Q46.4 24 49 25.7 Q46.4 26.8 43.8 25.4 Z" fill="#6b4423"/>
      <circle cx="37.6" cy="25.4" r="1" fill="rgba(80,50,30,.35)"/>

      <!-- 安全帽 + 頭燈 -->
      <path d="M31 18.2 Q31 8.6 40.6 8.6 Q50.2 8.6 50.2 18.2 Z" fill="url(#gHelmet)"/>
      <path d="M40.6 8.9 V18" stroke="rgba(255,255,255,.4)" stroke-width="1.5"/>
      <path d="M33.5 13 Q35 10.2 38 9.6" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M29 18 H52.6 Q53.8 19.6 51.8 20.5 H30 Q28.3 19.6 29 18 Z" fill="#d99a06"/>
      <rect x="47" y="11" width="5.2" height="5" rx="1.3" fill="#4b5563"/>
      <circle class="mn-lampglow" cx="52" cy="13.5" r="5" fill="url(#gGlow)"/>
      <circle cx="52" cy="13.5" r="2" fill="#fffbe0"/>

      <!-- 手臂與十字鎬（整組會揮動） -->
      <g class="mn-pick">
        <path d="M34 36 Q39 45 52.5 41.5" fill="none" stroke="#3d4a5f" stroke-width="5.5" stroke-linecap="round"/>
        <line x1="50" y1="48" x2="62.5" y2="18.5" stroke="url(#gWood)" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M49.5 13.6 Q63 9.6 76 23.5 Q63.5 15.8 51 17.6 Z" fill="url(#gMetal)" stroke="#64748b" stroke-width=".7"/>
        <rect x="59.4" y="15.2" width="5.2" height="5.2" rx="1" fill="#64748b" transform="rotate(22 62 17.8)"/>
        <path d="M44 35.5 Q51 40 56 36" fill="none" stroke="#475569" stroke-width="6" stroke-linecap="round"/>
        <circle cx="56.6" cy="35.4" r="3.4" fill="#a16207"/>
        <circle cx="53.4" cy="41.8" r="3.2" fill="#8a5306"/>
      </g>
    </svg>`,

  // 礦車：跟在礦工後面，載著挖出來的礦石
  cartSVG: `
    <svg class="mn-cart" viewBox="0 0 60 40" aria-hidden="true">
      <circle cx="17" cy="14" r="5" fill="#64748b"/><circle cx="26" cy="11" r="6" fill="#7c8aa0"/>
      <circle cx="36" cy="13" r="5.5" fill="#56657c"/><polygon points="30,9 34,4 38,9 34,13" fill="#67e8f9"/>
      <path d="M6 15 H54 L49 32 H11 Z" fill="url(#gCart)" stroke="#334155" stroke-width="1.2"/>
      <path d="M9 21 H51" stroke="#cbd5e1" stroke-width="1.2" opacity=".6"/>
      <circle cx="18" cy="34" r="4.5" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/>
      <circle cx="42" cy="34" r="4.5" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/>
    </svg>`,

  // 鑽石：多切面 + 高光
  diamondSVG: `
    <svg class="mn-gem" viewBox="0 0 48 44" aria-hidden="true">
      <polygon points="14,4 34,4 38,14 10,14" fill="#cffafe"/>
      <polygon points="4,14 10,14 14,4" fill="#a5f3fc"/>
      <polygon points="44,14 38,14 34,4" fill="#67e8f9"/>
      <polygon points="4,14 18,14 24,42" fill="#22d3ee"/>
      <polygon points="18,14 30,14 24,42" fill="#67e8f9"/>
      <polygon points="30,14 44,14 24,42" fill="#0891b2"/>
      <polyline points="4,14 44,14" fill="none" stroke="rgba(255,255,255,.75)" stroke-width=".9"/>
      <polyline points="10,14 14,4 18,14 24,4 30,14 34,4 38,14" fill="none" stroke="rgba(255,255,255,.6)" stroke-width=".8"/>
      <polygon points="15.5,6 20,6 17.5,11" fill="#fff" opacity=".9"/>
    </svg>`,

  create(p, w) {
    const el = document.createElement('div');
    el.className = 'mn-lane';
    el.innerHTML = `
      <div class="mn-info">
        <span class="mn-tag">${window.UsageCommon.esc(p.name)}</span>
        <b class="mn-label"></b>
        <span class="mn-dist"></span>
        <span class="pill">⏳ <span data-reset></span></span>
      </div>
      <div class="mn-ground">
        <div class="mn-tunnel"><div class="mn-timber"></div><div class="mn-lamps"></div><div class="mn-rails"></div></div>
        <div class="mn-miner">
          ${this.cartSVG}
          ${this.minerSVG}
          <i class="mn-dust d1"></i><i class="mn-dust d2"></i><i class="mn-dust d3"></i>
        </div>
        <div class="mn-diamond">${this.diamondSVG}<i class="mn-spark"></i></div>
        <div class="mn-ruler"><span>0 m</span><span>25</span><span>50</span><span>75</span><span>100 m</span></div>
      </div>`;
    return el;
  },

  update(el, p, w, { left, level }) {
    el.querySelector('.mn-label').textContent = w.label;
    el.querySelector('.mn-dist').innerHTML = level === 'empty'
      ? '💎 挖到鑽石了！這個額度已經用完'
      : `剩餘 <span class="pct">${Math.round(left)}%</span> · 離鑽石還有 ${Math.round(left)} 公尺`;
  }
};
