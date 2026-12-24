// =============================================================
//  場景包：🎡 遊樂園（介面格式請見 cafe.js 開頭的說明）
//  每個區域＝一個園區；每支 API＝一項遊樂設施；中央的摩天輪＝LLM 摩天輪。
// =============================================================
(window.IslandScenes ||= {}).park = (() => {
  // 寫實主題樂園色票：日曬褪色的烤漆鋼構、鍍鋅鋼、水泥、柏油、木頭（低彩度）
  const PINK = '#a8625a', MINT = '#5e8478', YEL = '#c29b52', BLUE = '#3f5a72', RED = '#94413a', CREAM = '#e3ddcf', VIO = '#6c6878', ORG = '#a9673f';
  const CANDY = [RED, MINT, YEL, BLUE, CREAM, ORG];                       // 設施烤漆（褪色紅、銅綠、芥末黃、海軍藍、米白、鏽橙）
  const POLE = '#e6e4de', DARK = '#26282b', STEEL = '#a2a6a8';            // 白色烤漆鋼、黑鐵、鍍鋅鋼
  const STEEL_D = '#6a6e71', CONC = '#b4b0a8', CONC_D = '#8d8982', ASPH = '#4a4a4b';
  const WOOD = '#8c6a4a', WOOD_D = '#654a34', BARK = '#5a4634', SOIL = '#3b2e24';
  const LEAF = ['#3d6534', '#4d7a3d', '#2f5629', '#5b8746', '#46703a'];
  const GLASS = '#dfeaee';

  // ---------- 地板貼圖 ----------
  const rng = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };   // 固定種子的亂數，貼圖每次長一樣
  const blob = (g, x, y, r, rgb, a) => {                   // 可無縫的柔和斑塊（水漬、磨損）
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      const cx = x + ox, cy = y + oy;
      if (cx + r < 0 || cx - r > 256 || cy + r < 0 || cy - r > 256) continue;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    }
  };
  const grit = (g, r, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '30,28,25'},${a * (0.5 + r())})`; g.fillRect(r() * 256, r() * 256, 1, 1); } };
  const candy = (g, rnd) => {                              // 園區地面：水泥連鎖磚（人字鋪）＋每塊色差＋灌漿縫＋水漬
    const r = rnd || rng(11), U = 16;
    for (let y = -1; y < 17; y++) for (let x = -1; x < 17; x++) {
      const hz = (x + y) % 2 === 0, px = x * U, py = y * U;
      const l = (r() - 0.5) * 0.12;
      g.fillStyle = l > 0 ? `rgba(255,252,245,${l})` : `rgba(40,36,30,${-l})`;
      if (hz) g.fillRect(px + 1, py + 1, U * 2 - 2, U - 2); else g.fillRect(px + 1, py + 1, U - 2, U * 2 - 2);
    }
    g.strokeStyle = 'rgba(60,56,50,.30)'; g.lineWidth = 1.1;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const px = x * U, py = y * U;
      if ((x + y) % 2 === 0) g.strokeRect(px + 0.5, py + 0.5, U * 2 - 1, U - 1); else g.strokeRect(px + 0.5, py + 0.5, U - 1, U * 2 - 1);
    }
    for (let i = 0; i < 26; i++) blob(g, r() * 256, r() * 256, 20 + r() * 60, r() < 0.55 ? '45,42,36' : '255,255,250', 0.03 + r() * 0.05);
    grit(g, r, 1800, 0.05);
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(30,28,25,.10)'; g.beginPath(); g.arc(r() * 256, r() * 256, 1.5 + r() * 3, 0, 7); g.fill(); }   // 口香糖漬
  };
  const wheelTile = (g, rnd) => {                          // 中央廣場：花崗岩同心圓鋪石（灰階石材，有色差與縫）
    const r = rnd || rng(23);
    for (let ring = 0; ring < 9; ring++) {
      const r0 = 12 + ring * 16, r1 = r0 + 16, n = 8 + ring * 6;
      for (let k = 0; k < n; k++) {
        const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, l = (r() - 0.5) * 0.16;
        g.fillStyle = l > 0 ? `rgba(255,252,245,${l})` : `rgba(35,32,28,${-l})`;
        g.beginPath(); g.arc(128, 128, r1, a0, a1); g.arc(128, 128, r0, a1, a0, true); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(55,52,46,.28)'; g.lineWidth = 1; g.stroke();
      }
    }
    g.fillStyle = 'rgba(70,66,60,.25)'; g.beginPath(); g.arc(128, 128, 12, 0, 7); g.fill();
    for (let i = 0; i < 20; i++) blob(g, r() * 256, r() * 256, 20 + r() * 50, r() < 0.5 ? '40,38,34' : '255,255,250', 0.03 + r() * 0.04);
    grit(g, r, 2200, 0.06);
  };
  const stripes = (g, rnd) => {                            // 步道：柏油（粗骨材顆粒、補丁、褪色白邊線）
    const r = rnd || rng(37);
    grit(g, r, 5200, 0.08);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '200,196,188' : '20,20,20'},${0.08 + r() * 0.12})`; g.beginPath(); g.arc(r() * 256, r() * 256, 0.6 + r() * 1.3, 0, 7); g.fill(); }
    for (let i = 0; i < 10; i++) blob(g, r() * 256, r() * 256, 18 + r() * 40, r() < 0.6 ? '20,20,22' : '200,200,196', 0.05 + r() * 0.06);
    g.fillStyle = 'rgba(30,30,32,.18)'; g.fillRect(r() * 180, r() * 200, 50, 34);                                  // 補丁
    for (const x of [6, 246]) { g.fillStyle = 'rgba(232,228,216,.55)'; g.fillRect(x, 0, 4, 256); }                 // 邊線
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(74,74,75,.55)'; g.fillRect(r() < 0.5 ? 6 : 246, r() * 256, 4, 2 + r() * 6); }   // 邊線剝落
  };
  const lawn = (g, S) => {                                 // 外圍草地：細碎斑點（乘在地面色上，128 灰＝不變）
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, S, S);
    const r = rng(7);
    for (let i = 0; i < 1400; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,230,.07)' : 'rgba(0,0,0,.09)'; g.fillRect(r() * S, r() * S, 1.5, 3); }
    for (let i = 0; i < 14; i++) { const x = r() * S, y = r() * S, gr = g.createRadialGradient(x, y, 0, x, y, 30); gr.addColorStop(0, 'rgba(0,0,0,.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 30, y - 30, 60, 60); }
  };
  // 真實的樹：樹幹＋幾團不同深淺的葉簇
  const tree = (P, B, x, y, z, s, rnd) => {
    P(B, 'cyl', [x, y + 0.35 * s, z], [0.07 * s, 0.7 * s, 0.07 * s], 0, BARK);
    for (let l = 0; l < 5; l++) {
      const a = l * 1.3 + rnd() * 0.6, rr = l ? 0.16 * s : 0;
      P(B, 'ico', [x + Math.cos(a) * rr, y + (0.78 + (l ? rnd() * 0.25 : 0.32)) * s, z + Math.sin(a) * rr], [(0.36 + rnd() * 0.12) * s, (0.32 + rnd() * 0.1) * s, (0.36 + rnd() * 0.12) * s], rnd() * 3, LEAF[(l + Math.floor(rnd() * 5)) % 5]);
    }
  };
  const shrub = (P, B, x, y, z, s, rnd) => { for (let l = 0; l < 3; l++) P(B, 'ico', [x + (rnd() - 0.5) * 0.12 * s, y + (0.09 + rnd() * 0.05) * s, z + (rnd() - 0.5) * 0.12 * s], [0.2 * s, 0.17 * s, 0.2 * s], rnd() * 3, LEAF[(l * 2 + 1) % 5]); };

  // ---------- 設施（每支 API 一項）：單位空間 ±0.5、正面 +z、高度≤1.1 ----------
  const ARCH = [
    // 0 旋轉木馬：水泥基座、木地板轉盤、黃銅柱、米白馬匹、帆布頂篷
    (P, B) => {
      P(B, 'cyl', [0, 0.04, 0], [0.98, 0.08, 0.98], 0, CONC_D);
      P(B, 'cyl', [0, 0.1, 0], [0.88, 0.05, 0.88], 0, WOOD);
      P(B, 'cyl', [0, 0.45, 0], [0.16, 0.7, 0.16], 0, CREAM);                                    // 中央機箱
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, x = Math.cos(a) * 0.32, z = Math.sin(a) * 0.32;
        P(B, 'cyl', [x, 0.42, z], [0.022, 0.6, 0.022], 0, '#b89a5e');                              // 黃銅馬柱
        P(B, 'box', [x, 0.28, z], [0.15, 0.1, 0.07], -a + Math.PI / 2, k % 2 ? '#d9d2c2' : '#8a6a52');   // 馬身（白馬／棕馬）
        P(B, 'sphere', [x, 0.36, z], [0.06, 0.08, 0.06], 0, k % 2 ? '#d9d2c2' : '#8a6a52');
      }
      P(B, 'cone', [0, 0.84, 0], [0.98, 0.24, 0.98], 0, '#b9ab90');                              // 帆布頂篷
      P(B, 'cyl', [0, 0.71, 0], [0.96, 0.06, 0.96], 0, RED);                                    // 頂篷裙邊
      P(B, 'sphere', [0, 0.98, 0], [0.05, 0.05, 0.05], 0, '#b89a5e');
      return 1.0;
    },
    // 1 旋轉咖啡杯：鋼構轉盤、玻璃纖維杯（褪色烤漆）
    (P, B) => {
      P(B, 'cyl', [0, 0.04, 0], [1.0, 0.08, 1.0], 0, CONC_D);
      P(B, 'cyl', [0, 0.095, 0], [0.92, 0.03, 0.92], 0, '#7c7f80');                              // 鋼板轉盤
      P(B, 'cyl', [0, 0.3, 0], [0.12, 0.4, 0.12], 0, STEEL);
      P(B, 'cone', [0, 0.56, 0], [0.3, 0.12, 0.3], 0, POLE);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.6, x = Math.cos(a) * 0.3, z = Math.sin(a) * 0.3;
        P(B, 'cyl', [x, 0.2, z], [0.26, 0.2, 0.26], 0, [RED, MINT, YEL, BLUE][k]);
        P(B, 'cyl', [x, 0.305, z], [0.22, 0.02, 0.22], 0, '#2e2f31');                            // 杯內座椅
        P(B, 'cyl', [x, 0.12, z], [0.15, 0.05, 0.15], 0, STEEL_D);
      }
      return 0.66;
    },
    // 2 跳樓機：鍍鋅鋼塔、黑色座椅環
    (P, B) => {
      P(B, 'box', [0, 0.05, 0], [0.7, 0.1, 0.7], 0, CONC_D);
      P(B, 'box', [0, 0.55, -0.05], [0.14, 1.0, 0.14], 0, STEEL);
      const drop = t => { const u = (t * 0.11) % 1; return u < 0.55 ? 0.5 * (u / 0.55) : u < 0.72 ? 0.5 : u < 0.79 ? 0.5 * (1 - ((u - 0.72) / 0.07) ** 2) : 0; };   // 緩升、停頓、急墜
      moving(P, B, [0, -0.13, 0], (o, t) => { o.position.y = drop(t); }, (Q, I) => {
        Q(I, 'box', [0, 0.35, 0.14], [0.52, 0.06, 0.3], 0, DARK);                               // 座椅環
        Q(I, 'box', [0, 0.44, 0.27], [0.5, 0.1, 0.04], 0, YEL);
        for (const x of [-0.15, 0.15]) Q(I, 'box', [x, 0.5, 0.0], [0.04, 0.3, 0.04], 0, STEEL_D);
        for (const x of [-0.18, 0, 0.18]) {
          Q(I, 'box', [x, 0.6, 0.03], [0.11, 0.12, 0.04], 0, '#2e3033');                         // 頭靠
          Q(I, 'box', [x, 0.42, 0.2], [0.09, 0.03, 0.11], 0, YEL);                               // 安全壓桿
        }
      });
      P(B, 'box', [0, 1.05, -0.05], [0.36, 0.08, 0.28], 0, POLE);                                // 頂端機房
      return 1.1;
    },
    // 3 售票亭：白色木作亭＋深灰鐵皮屋頂
    (P, B) => {
      P(B, 'box', [0, 0.3, 0], [0.84, 0.6, 0.64], 0, '#e8e5dd');
      for (let k = 0; k < 9; k++) P(B, 'box', [-0.4 + k * 0.1, 0.3, 0.322], [0.012, 0.6, 0.006], 0, '#cfcac0');   // 木作直條
      P(B, 'box', [0, 0.38, 0.33], [0.4, 0.26, 0.02], 0, DARK);                                   // 窗框
      P(B, 'box', [0, 0.38, 0.342], [0.36, 0.22, 0.01], 0, GLASS, 'glass');                       // 售票窗
      P(B, 'hip', [0, 0.72, 0], [0.98, 0.26, 0.78], 0, '#4a4d50');
      P(B, 'box', [0, 0.04, 0], [0.88, 0.08, 0.68], 0, CONC_D);
      return 0.95;
    },
    // 4 雲霄飛車一小段軌道：白色鋼柱、紅色管軌
    (P, B, rnd, H) => {
      const T = H.THREE;
      P(B, 'box', [0, 0.04, 0], [1.0, 0.08, 0.5], 0, CONC_D);
      const pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([-0.46 + t * 0.92, 0.35 + Math.sin(t * Math.PI) * 0.5 + Math.sin(t * Math.PI * 3) * 0.06]); }
      pts.forEach(([x, y], i) => {
        P(B, 'cyl', [x, y / 2, 0], [0.04, y, 0.04], 0, POLE);
        if (i) {
          const [px, py] = pts[i - 1], dx = x - px, dy = y - py, len = Math.hypot(dx, dy);
          const m = B.clone().multiply(new T.Matrix4().compose(new T.Vector3((x + px) / 2, (y + py) / 2, 0),
            new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.atan2(dy, dx))), new T.Vector3(1, 1, 1)));
          P(m, 'box', [0, 0, 0], [len * 1.05, 0.05, 0.05], 0, RED);                                 // 中央脊管
        }
      });
      return 0.9;
    }
  ];

  // ---------- 細節層：讓每項設施更精細（座標與原設施相同的本地座標；燈泡用暖黃 glow，只用在真的燈） ----------
  const bulbs = (P, B, y, r, n, g1, g2, s) => {                                                   // 一圈白熾小燈泡
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; P(B, 'sphere', [Math.cos(a) * r, y, Math.sin(a) * r], [s, s, s], 0, '', k % 3 ? 'yellow' : 'amber'); }
  };
  const DETAIL = {
    0: (P, B) => {                                                                                  // 旋轉木馬：簷下燈泡、馬鞍馬頭、鏡面中柱、頂篷條紋、頂旗
      bulbs(P, B, 0.68, 0.47, 14, 0, 0, 0.025);
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), x = c * 0.32, z = s * 0.32;
        P(B, 'box', [x, 0.34, z], [0.07, 0.02, 0.06], -a + Math.PI / 2, '#5a3a2a');                 // 皮馬鞍
        P(B, 'box', [x - s * 0.08, 0.36, z + c * 0.08], [0.04, 0.09, 0.05], -a + Math.PI / 2, k % 2 ? '#d9d2c2' : '#8a6a52');   // 馬頸
        P(B, 'box', [c * 0.085, 0.45, s * 0.085], [0.012, 0.5, 0.07], -a, '#c9d3d6');               // 中柱鏡面
      }
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; P(B, 'box', [Math.cos(a) * 0.3, 0.84, Math.sin(a) * 0.3], [0.01, 0.2, 0.06], -a, k % 2 ? CREAM : '#a8957a'); }   // 頂篷條紋
      P(B, 'cyl', [0, 1.06, 0], [0.012, 0.14, 0.012], 0, STEEL);
      P(B, 'box', [0.05, 1.1, 0], [0.08, 0.05, 0.006], 0, RED);
    },
    1: (P, B) => {                                                                                  // 旋轉咖啡杯：杯緣白線、杯耳、方向盤、欄杆、招牌
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.6, c = Math.cos(a), s = Math.sin(a), x = c * 0.3, z = s * 0.3;
        P(B, 'cyl', [x, 0.3, z], [0.265, 0.015, 0.265], 0, '#e8e4da');                              // 杯緣
        P(B, 'box', [x + c * 0.14, 0.22, z + s * 0.14], [0.03, 0.08, 0.05], -a, '#e8e4da');          // 杯耳
        P(B, 'cyl', [x, 0.34, z], [0.012, 0.08, 0.012], 0, STEEL);
        P(B, 'cyl', [x, 0.38, z], [0.07, 0.012, 0.07], 0, DARK);                                     // 方向盤
      }
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; P(B, 'cyl', [Math.cos(a) * 0.49, 0.15, Math.sin(a) * 0.49], [0.012, 0.14, 0.012], 0, STEEL_D); }   // 外圍欄杆柱
      P(B, 'cyl', [0, 0.215, 0], [0.99, 0.012, 0.99], 0, STEEL);
    },
    2: (P, B) => {                                                                                  // 跳樓機：塔身桁架、頭靠與壓桿、排隊欄、航空警示燈
      for (let i = 0; i < 9; i++) P(B, 'box', [0, 0.12 + i * 0.1, -0.05], [0.16, 0.01, 0.16], 0, STEEL_D);   // 桁架橫撐
      for (const x of [-0.065, 0.065]) for (const z of [-0.115, 0.015]) P(B, 'box', [x, 0.55, z], [0.012, 1.0, 0.012], 0, '#8d9294');
      for (let i = 0; i < 5; i++) P(B, 'cyl', [-0.3 + i * 0.15, 0.08, 0.43], [0.02, 0.16, 0.02], 0, STEEL);   // 排隊欄杆（鍍鋅）
      for (const y of [0.1, 0.155]) P(B, 'box', [0, y, 0.43], [0.62, 0.014, 0.014], 0, STEEL);
      P(B, 'sphere', [0, 1.12, -0.05], [0.04, 0.04, 0.04], 0, '', 'red');                              // 航空警示燈
    },
    3: (P, B) => {                                                                                  // 售票亭：帆布遮陽篷、木招牌、櫃檯、屋簷投射燈
      for (let k = 0; k < 8; k++) P(B, 'box', [-0.4 + k * 0.114, 0.6, 0.41], [0.114, 0.035, 0.15], 0, k % 2 ? '#e2dccc' : '#6f8a7e');   // 綠白帆布篷
      P(B, 'box', [0, 0.578, 0.485], [0.92, 0.05, 0.006], 0, '#6f8a7e');
      P(B, 'box', [0, 0.9, 0.1], [0.5, 0.15, 0.03], 0, WOOD_D);                                       // 木招牌
      P(B, 'box', [0, 0.9, 0.117], [0.38, 0.04, 0.004], 0, CREAM);
      for (const x of [-0.2, 0.2]) P(B, 'cyl', [x, 0.82, 0.1], [0.012, 0.08, 0.012], 0, DARK);
      P(B, 'box', [0, 0.27, 0.38], [0.44, 0.03, 0.1], 0, WOOD);                                       // 木櫃檯
      P(B, 'box', [0, 0.287, 0.38], [0.06, 0.004, 0.04], 0.2, '#f1ede0');
      for (const x of [-0.3, 0.3]) P(B, 'sphere', [x, 0.66, 0.36], [0.03, 0.03, 0.03], 0, '', 'amber');   // 投射燈
    },
    4: (P, B, rnd, H) => {                                                                          // 雲霄飛車：雙鋼軌、枕木、車廂與乘客、入口鐵框
      const T = H.THREE, pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([-0.46 + t * 0.92, 0.35 + Math.sin(t * Math.PI) * 0.5 + Math.sin(t * Math.PI * 3) * 0.06]); }
      for (let i = 1; i < pts.length; i++) {
        const [px, py] = pts[i - 1], [x, y] = pts[i], dx = x - px, dy = y - py, len = Math.hypot(dx, dy);
        const m = B.clone().multiply(new T.Matrix4().compose(new T.Vector3((x + px) / 2, (y + py) / 2, 0),
          new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.atan2(dy, dx))), new T.Vector3(1, 1, 1)));
        for (const z of [-0.07, 0.07]) P(m, 'box', [0, 0.04, z], [len * 1.04, 0.022, 0.022], 0, RED);   // 鋼軌（紅色管軌）
        P(m, 'box', [0, 0.02, 0], [0.02, 0.012, 0.16], 0, '#5d5f61');                                // 枕木
      }
      const trackY = u => 0.35 + Math.sin(u * Math.PI) * 0.5 + Math.sin(u * Math.PI * 3) * 0.06;
      moving(P, B, [0, 0, 0], (o, t) => {                                                            // 車廂沿軌道來回跑，過坡頂慢、下坡快
        const s = (t * 0.16) % 1, u = 0.09 + 0.82 * (0.5 - 0.5 * Math.cos(s * Math.PI * 2));
        o.position.set(-0.46 + u * 0.92, trackY(u) + 0.09, 0);
        o.rotation.z = Math.atan2(trackY(u + 0.01) - trackY(u - 0.01), 0.0184);
      }, (Q, I) => {
        for (const [x, c] of [[-0.075, BLUE], [0.075, YEL]]) {
          Q(I, 'box', [x, 0, 0], [0.13, 0.065, 0.13], 0, c);
          Q(I, 'sphere', [x, 0.06, 0], [0.045, 0.05, 0.045], 0, '#c9a084');                          // 乘客
        }
      });
      for (const x of [-0.44, 0.44]) P(B, 'box', [x, 0.2, 0.2], [0.025, 0.32, 0.025], 0, DARK);       // 入口鐵框
      P(B, 'box', [0, 0.36, 0.2], [0.92, 0.04, 0.03], 0, DARK);
      P(B, 'box', [0, 0.36, 0.217], [0.42, 0.028, 0.004], 0, CREAM);
    }
  };
  // 會動的部件：場景工具支援時各自轉動；不支援（例如單元測試的假工具）就畫成靜態
  const moving = (P, B, pivot, fn, draw) => {
    if (P.moving) return P.moving(B, pivot, fn, draw);
    const M = B.clone(), e = M.elements, [x, y, z] = pivot;
    for (let k = 0; k < 3; k++) e[12 + k] += e[k] * x + e[4 + k] * y + e[8 + k] * z;
    draw(P, M);
  };
  ARCH.forEach((fn, i) => {                                 // 每個造型都再疊上一層細節（參數原樣轉傳，雲霄飛車要用到 H）
    const full = (...a) => { const h = fn(...a); if (DETAIL[i]) DETAIL[i](...a); return h; };
    ARCH[i] = i > 1 ? full : (P, B, ...rest) => {           // 旋轉木馬、咖啡杯：整個轉盤一起轉
      let h = 1; const speed = i ? -0.9 : 0.6;
      moving(P, B, [0, 0, 0], (o, t) => { o.rotation.y = t * speed; }, (Q, I) => { h = full(Q, I, ...rest); });
      if (i === 1) {                                        // 小招牌留在地上，不跟著轉
        P(B, 'cyl', [0.46, 0.14, 0.46], [0.015, 0.2, 0.015], 0, DARK);
        P(B, 'box', [0.46, 0.26, 0.46], [0.18, 0.09, 0.015], 0, '#2f4a42');
        P(B, 'box', [0.46, 0.26, 0.469], [0.13, 0.018, 0.004], 0, CREAM);
      }
      return h;
    };
  });

  // ---------- 核心：石砌噴水池（三層花崗岩水盤、水柱）＋周圍矮灌木 ----------
  const WATER = '#5f7f83';
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.08, 0], [1.12, 0.16, 1.12], 0, '#a8a49c');                              // 外池壁（花崗岩）
    P(B, 'cyl', [0, 0.165, 0], [1.16, 0.03, 1.16], 0, '#c3bfb7');                              // 池緣壓頂
    P(B, 'cyl', [0, 0.15, 0], [0.98, 0.03, 0.98], 0, WATER);                                    // 水面
    P(B, 'cyl', [0, 0.4, 0], [0.12, 0.5, 0.12], 0, '#b2aea6');                                 // 中柱
    P(B, 'cyl', [0, 0.62, 0], [0.46, 0.06, 0.46], 0, '#b9b5ad');                                // 第二層水盤
    P(B, 'cyl', [0, 0.655, 0], [0.4, 0.02, 0.4], 0, WATER);
    P(B, 'cyl', [0, 0.82, 0], [0.06, 0.3, 0.06], 0, '#b2aea6');
    P(B, 'cyl', [0, 0.96, 0], [0.22, 0.04, 0.22], 0, '#b9b5ad');                                // 頂層小水盤
    P(B, 'cyl', [0, 0.985, 0], [0.18, 0.01, 0.18], 0, WATER);
    P(B, 'cyl', [0, 1.1, 0], [0.025, 0.22, 0.025], 0, '#e4eef0', 'glass');                       // 中央水柱
    for (let k = 0; k < 8; k++) {                                                                  // 水盤邊落下的水簾
      const a = k / 8 * Math.PI * 2 + 0.2;
      P(B, 'box', [Math.cos(a) * 0.22, 0.42, Math.sin(a) * 0.22], [0.05, 0.42, 0.012], -a + Math.PI / 2, '#dfeaee', 'glass');
    }
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.5; P(B, 'sphere', [Math.cos(a) * 0.3, 0.165, Math.sin(a) * 0.3], [0.05, 0.012, 0.05], 0, '#dfe9ea'); }   // 水花
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.5, 0.08, Math.sin(a) * 0.5], [0.04, 0.03, 0.04], -a, '', 'amber'); }   // 水下投射燈
  };

  // ---------- 工作站：每個角色在區域外圈有自己的崗位，旁邊有對應設施 ----------
  const SAY = {
    PM: ['今天的入園人數創新高！', '公告板上的班表都確認過了', '園長巡視中，大家加油'],
    SA: ['這張圖紙的轉盤再加大一點', '動線規劃再改最後一版', '地基尺寸我再算一遍'],
    RD: ['馬達鎖緊，潤滑油補好了', '工作燈再亮一點我看看', '這顆螺絲有點鬆，我來處理'],
    UX: ['請依序排隊喔！', '請往前走，不要插隊', '小朋友請站在黃線後面'],
    UI: ['導覽圖更新好囉', '這個箭頭顏色再鮮豔一點', '廁所在左手邊，冰淇淋在右邊'],
    WM: ['安全帶，請再拉一次確認', '反光背心穿好才能進場', '每小時巡檢，一切正常'],
    MKT: ['來～跟吉祥物合照！', '笑一個，比個耶！', '照片等等傳到社群喔']
  };
  const stationMap = (H) => {
    const S = H.SHAPE || { rx: 2.9, rz: 2.9 }, rx = S.rx, rz = S.rz, out = {};
    const sz = Math.min(0.9, rz - 1.2);
    const defs = [                                  // [角色, x, z, 靠哪一邊, act, label, sway]
      ['SA', -rx * 0.6, -rz + 0.15, 'B', '📐', '設施規劃圖桌', 'type'],
      ['PM', 0, -rz + 0.15, 'B', '📋', '園長辦公亭', 'look'],
      ['RD', rx * 0.6, -rz + 0.15, 'B', '🔧', '機電維修站', 'stir'],
      ['UX', -(rx - 0.15), -0.2, 'L', '🧭', '排隊入口', 'wave'],
      ['UI', -(rx - 0.15), sz, 'L', '🗺️', '導覽地圖看板', 'type'],
      ['WM', rx - 0.15, -0.2, 'R', '🦺', '安全檢查亭', 'look'],
      ['MKT', rx - 0.15, sz, 'R', '📸', '吉祥物合照區', 'wave']
    ];
    for (const [role, x, z, side, act, label, sway] of defs) {
      const yaw = side === 'B' ? Math.PI : side === 'L' ? -Math.PI / 2 : Math.PI / 2;
      out[role] = [{ x, z, yaw, act, label, sway, say: SAY[role],
        px: side === 'B' ? x : x + (side === 'L' ? -0.4 : 0.4), pz: side === 'B' ? z - 0.4 : z,
        pr: side === 'B' ? 0 : side === 'L' ? Math.PI / 2 : -Math.PI / 2 }];   // 設施位置與朝向（+z 面向工作站）
    }
    return out;
  };
  const PROPS = {
    PM: (P, B) => {                                                                                     // 辦公亭（白色木作＋鐵皮屋頂）＋公告板
      P(B, 'box', [0, 0.17, 0], [0.5, 0.34, 0.26], 0, '#e8e5dd');
      P(B, 'hip', [0, 0.4, 0], [0.6, 0.12, 0.34], 0, '#4a4d50');
      P(B, 'box', [0, 0.21, 0.132], [0.3, 0.14, 0.006], 0, DARK);
      P(B, 'box', [0, 0.21, 0.137], [0.27, 0.11, 0.004], 0, GLASS, 'glass');
      P(B, 'box', [0.34, 0.26, 0.05], [0.025, 0.5, 0.025], 0, DARK);
      P(B, 'box', [0.34, 0.4, 0.07], [0.24, 0.18, 0.015], 0, WOOD_D);                                    // 軟木公告板
      for (let i = 0; i < 3; i++) P(B, 'box', [0.27 + i * 0.07, 0.41, 0.079], [0.05, 0.07, 0.003], 0.05 * (i - 1), '#f1ede0');
    },
    SA: (P, B) => {                                                                                     // 木製圖桌＋藍圖＋夾燈
      P(B, 'box', [0, 0.24, 0], [0.5, 0.03, 0.3], 0, WOOD);
      for (const x of [-0.2, 0.2]) for (const z of [-0.1, 0.1]) P(B, 'box', [x, 0.12, z], [0.025, 0.24, 0.025], 0, DARK);
      P(B, 'box', [0, 0.258, 0.02], [0.4, 0.004, 0.22], 0, '#3f5f80');                                  // 藍圖
      P(B, 'box', [0, 0.261, 0.02], [0.3, 0.002, 0.003], 0, '#c8d4e0');
      P(B, 'cyl', [-0.22, 0.4, -0.1], [0.015, 0.28, 0.015], 0, DARK);
      P(B, 'cone', [-0.22, 0.55, -0.06], [0.08, 0.06, 0.08], 0, DARK);
      P(B, 'sphere', [-0.22, 0.52, -0.06], [0.03, 0.03, 0.03], 0, '', 'yellow');
    },
    RD: (P, B) => {                                                                                     // 紅色工具櫃＋三腳工作燈
      P(B, 'box', [0, 0.12, 0], [0.4, 0.24, 0.22], 0, '#8e3a33');
      for (let k = 0; k < 3; k++) P(B, 'box', [0, 0.05 + k * 0.07, 0.111], [0.36, 0.004, 0.003], 0, '#5a2420');
      for (let k = 0; k < 3; k++) P(B, 'box', [0, 0.07 + k * 0.07, 0.114], [0.1, 0.01, 0.006], 0, STEEL);
      P(B, 'box', [0, 0.25, 0], [0.4, 0.02, 0.22], 0, STEEL_D);
      P(B, 'box', [-0.08, 0.275, 0], [0.12, 0.03, 0.04], 0.3, YEL);                                     // 電鑽
      P(B, 'cyl', [0.3, 0.3, -0.05], [0.02, 0.6, 0.02], 0, DARK);
      P(B, 'box', [0.3, 0.62, -0.02], [0.14, 0.1, 0.05], 0, DARK);
      P(B, 'box', [0.3, 0.62, 0.006], [0.12, 0.08, 0.004], 0, '', 'white');
    },
    UX: (P, B) => {                                                                                     // 排隊入口：黑色伸縮帶欄柱＋入口牌
      for (const x of [-0.26, 0, 0.26]) { P(B, 'cyl', [x, 0.2, 0.08], [0.03, 0.4, 0.03], 0, '#3a3c3f'); P(B, 'cyl', [x, 0.01, 0.08], [0.1, 0.02, 0.1], 0, '#3a3c3f'); }
      for (const x of [-0.13, 0.13]) P(B, 'box', [x, 0.36, 0.08], [0.26, 0.03, 0.006], 0, '#2d4a6a');   // 伸縮帶
      for (const x of [-0.3, 0.3]) P(B, 'box', [x, 0.3, -0.05], [0.03, 0.6, 0.03], 0, DARK);
      P(B, 'box', [0, 0.58, -0.05], [0.66, 0.12, 0.03], 0, WOOD_D);
      P(B, 'box', [0, 0.58, -0.033], [0.4, 0.035, 0.004], 0, CREAM);
    },
    UI: (P, B) => {                                                                                     // 導覽地圖看板（黑鐵框＋印刷園區圖）
      for (const x of [-0.24, 0.24]) P(B, 'box', [x, 0.3, -0.02], [0.03, 0.6, 0.03], 0, DARK);
      P(B, 'box', [0, 0.42, 0], [0.5, 0.34, 0.03], 0, DARK);
      P(B, 'box', [0, 0.42, 0.017], [0.46, 0.3, 0.004], 0, '#cfd5c3');                                  // 地圖底（草地色）
      P(B, 'box', [0, 0.42, 0.02], [0.4, 0.03, 0.003], 0, '#a8a49c');                                   // 步道
      P(B, 'box', [0, 0.42, 0.02], [0.03, 0.24, 0.003], 0, '#a8a49c');
      for (const [x, y, c] of [[-0.12, 0.5, RED], [0.12, 0.34, BLUE], [0.13, 0.5, YEL], [-0.12, 0.34, MINT]]) P(B, 'box', [x, y, 0.022], [0.06, 0.05, 0.003], 0, c);
      P(B, 'box', [0, 0.62, 0], [0.54, 0.05, 0.05], 0, DARK);
    },
    WM: (P, B) => {                                                                                     // 安全檢查亭＋反光背心架＋滅火器
      P(B, 'box', [-0.08, 0.17, 0], [0.34, 0.34, 0.26], 0, '#e8e5dd');
      P(B, 'hip', [-0.08, 0.4, 0], [0.42, 0.12, 0.34], 0, '#4a4d50');
      P(B, 'box', [-0.08, 0.21, 0.132], [0.2, 0.12, 0.006], 0, GLASS, 'glass');
      P(B, 'cyl', [0.24, 0.24, 0], [0.02, 0.48, 0.02], 0, STEEL);
      P(B, 'box', [0.24, 0.38, 0.03], [0.14, 0.16, 0.03], 0, '#c8b23a');                                // 反光背心
      P(B, 'box', [0.24, 0.36, 0.047], [0.14, 0.015, 0.003], 0, '#d8d8d2');
      P(B, 'cyl', [0.12, 0.08, 0.12], [0.05, 0.16, 0.05], 0, '#a8322b');                                // 滅火器
    },
    MKT: (P, B) => {                                                                                    // 合照背板（木框＋印刷布幕）＋相機三腳架
      for (const x of [-0.27, 0.27]) P(B, 'box', [x, 0.3, 0], [0.03, 0.6, 0.03], 0, WOOD_D);
      P(B, 'box', [0, 0.34, 0], [0.52, 0.46, 0.015], 0, '#5f7f8a');
      P(B, 'box', [0, 0.24, 0.009], [0.52, 0.26, 0.004], 0, '#7e9a6a');                                 // 布幕上的草地
      P(B, 'sphere', [0.12, 0.46, 0.01], [0.08, 0.08, 0.004], 0, '#e6d9b8');                            // 太陽
      for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; P(B, 'box', [Math.cos(a) * 0.05, 0.12, 0.28 + Math.sin(a) * 0.05], [0.01, 0.24, 0.01], a, DARK); }
      P(B, 'box', [0, 0.26, 0.28], [0.08, 0.05, 0.05], 0, '#1d1e20');
      P(B, 'box', [0, 0.04, 0.1], [0.5, 0.012, 0.18], 0, '#6f6a5e');                                    // 腳踏墊
    }
  };

  // ---------- 島緣裝飾：鑄鐵路燈、花崗岩花槽、木條鋼架長椅、爆米花車 ----------
  const decorate = (P, isl, rnd, idx, isHub, H) => {
    const { TOP } = H, S = H.SHAPE || { hx: 3.4, hz: 3.4 };
    const ix = S.hx - 0.2, iz = S.hz - 0.2;                                                              // 緣石內側一圈（不超出邊界）
    const corners = [[-ix, -iz], [ix, -iz], [-ix, iz], [ix, iz]];
    corners.forEach(([lx, lz], k) => {                                                                    // 四個角落：古典鑄鐵園燈
      P(null, 'cyl', [lx, TOP + 0.04, lz], [0.14, 0.08, 0.14], 0, DARK);
      P(null, 'cyl', [lx, TOP + 0.34, lz], [0.04, 0.58, 0.04], 0, DARK);
      P(null, 'cyl', [lx, TOP + 0.56, lz], [0.08, 0.03, 0.08], 0, STEEL_D);
      P(null, 'box', [lx, TOP + 0.66, lz], [0.14, 0.16, 0.14], 0, GLASS, 'glass');                        // 玻璃燈罩
      for (const sx2 of [-1, 1]) for (const sz2 of [-1, 1]) P(null, 'box', [lx + sx2 * 0.068, TOP + 0.66, lz + sz2 * 0.068], [0.012, 0.16, 0.012], 0, DARK);
      P(null, 'sphere', [lx, TOP + 0.66, lz], [0.065, 0.075, 0.065], 0, '', 'amber');                     // 暖白鎢絲燈泡
      P(null, 'cone', [lx, TOP + 0.78, lz], [0.2, 0.09, 0.2], 0, DARK);
      H.nightGlow('#ffcf86', 0.44, 0.52, new H.THREE.Vector3(lx, TOP + 0.66, lz), isl);
      const sx = lx > 0 ? -1 : 1, sz = lz > 0 ? -1 : 1;
      P(null, 'box', [lx + sx * 0.07, TOP + 0.5, lz], [0.1, 0.012, 0.012], 0, STEEL_D);                   // 橫掛園區旗桿
      P(null, 'box', [lx + sx * 0.1, TOP + 0.44, lz], [0.065, 0.1, 0.008], 0, [RED, BLUE, YEL, MINT][k]);
      const fx = lx + sx * 0.26, fz = lz + sz * 0.26;                                                     // 角落水泥花槽＋層疊灌木
      P(null, 'box', [fx, TOP + 0.08, fz], [0.34, 0.16, 0.34], 0, CONC);
      P(null, 'box', [fx, TOP + 0.165, fz], [0.36, 0.02, 0.36], 0, CONC_D);
      P(null, 'box', [fx, TOP + 0.168, fz], [0.28, 0.01, 0.28], 0, SOIL);
      for (let f = 0; f < 5; f++) {
        const fo = [[-0.07, -0.07], [0.07, -0.06], [0, 0.0], [-0.06, 0.07], [0.07, 0.07]][f];
        P(null, 'ico', [fx + fo[0], TOP + 0.24 + (f === 2 ? 0.05 : 0), fz + fo[1]], [0.13, 0.12, 0.13], f * 1.1, LEAF[(f + k) % 5]);
      }
    });
    // 園區布旗串（低彩度帆布三角旗，前後緣拉一條）
    for (const z of [-iz, iz]) {
      const n = 9, y = TOP + 0.62;
      P(null, 'box', [0, y - 0.015, z], [ix * 2, 0.008, 0.008], 0, DARK);
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1), x = -ix + t * ix * 2;
        P(null, 'box', [x, y - 0.06, z], [0.065, 0.07, 0.008], 0, CANDY[(i + idx) % 6]);
      }
    }
    // 前緣實木鋼架長椅＋旁側水泥盆栽＋矮柱燈
    for (const sx of [-1, 1]) {
      const bx = sx * ix * 0.43, bz = iz - 0.14;
      for (const sl of [-0.03, 0.0, 0.03]) P(null, 'box', [bx, TOP + 0.13, bz + sl], [0.46, 0.016, 0.024], 0, WOOD);
      for (const h of [0.19, 0.24]) P(null, 'box', [bx, TOP + h, bz + 0.055], [0.46, 0.032, 0.016], 0, WOOD);
      for (const dx of [-0.18, 0.18]) {
        P(null, 'box', [bx + dx, TOP + 0.065, bz], [0.024, 0.13, 0.11], 0, DARK);
        P(null, 'box', [bx + dx, TOP + 0.2, bz + 0.055], [0.02, 0.13, 0.02], 0, DARK);
      }
      // 旁側矮柱園燈
      const lx2 = bx + sx * 0.36, lz2 = bz - (isHub ? 0.08 : 0.2);
      P(null, 'cyl', [lx2, TOP + 0.16, lz2], [0.07, 0.32, 0.07], 0, DARK);
      P(null, 'cyl', [lx2, TOP + 0.29, lz2], [0.062, 0.05, 0.062], 0, '', 'amber');
      P(null, 'cyl', [lx2, TOP + 0.33, lz2], [0.08, 0.02, 0.08], 0, STEEL_D);
      // 另一側大型圓盆植栽
      const px2 = bx - sx * 0.36, pz2 = lz2;
      P(null, 'cyl', [px2, TOP + 0.09, pz2], [0.18, 0.18, 0.18], 0, CONC);
      P(null, 'cyl', [px2, TOP + 0.185, pz2], [0.15, 0.01, 0.15], 0, SOIL);
      for (let l = 0; l < 4; l++) P(null, 'ico', [px2 + (l % 2 - 0.5) * 0.08, TOP + 0.27 + (l > 1 ? 0.07 : 0), pz2 + ((l >> 1) - 0.5) * 0.08], [0.14, 0.15, 0.14], l, LEAF[l % 5]);
    }
    // 後緣休憩圓桌組（黑鐵腳＋雪松木面＋兩張戶外椅）
    const tx = -ix * 0.78, tz = -iz + 0.12;
    P(null, 'cyl', [tx, TOP + 0.015, tz], [0.22, 0.03, 0.22], 0, DARK);
    P(null, 'cyl', [tx, TOP + 0.14, tz], [0.035, 0.24, 0.035], 0, DARK);
    P(null, 'cyl', [tx, TOP + 0.265, tz], [0.36, 0.024, 0.36], 0, WOOD);
    for (const side of [-1, 1]) {
      const cx2 = tx + side * 0.28;
      P(null, 'cyl', [cx2, TOP + 0.08, tz], [0.03, 0.16, 0.03], 0, DARK);
      P(null, 'cyl', [cx2, TOP + 0.165, tz], [0.14, 0.022, 0.14], 0, WOOD_D);
      P(null, 'box', [cx2 + side * 0.06, TOP + 0.24, tz], [0.018, 0.14, 0.13], 0, DARK);
    }
    // 園區廣播喇叭柱＋木條分類垃圾桶
    P(null, 'cyl', [ix * 0.78 - 0.26, TOP + 0.14, -iz + 0.02], [0.03, 0.28, 0.03], 0, DARK);
    P(null, 'box', [ix * 0.78 - 0.26, TOP + 0.3, -iz + 0.02], [0.11, 0.14, 0.09], 0, STEEL_D);
    P(null, 'box', [ix * 0.78, TOP + 0.12, -iz + 0.02], [0.16, 0.24, 0.16], 0, DARK);
    for (let k = -2; k <= 2; k++) P(null, 'box', [ix * 0.78 + k * 0.032, TOP + 0.12, -iz + 0.102], [0.02, 0.2, 0.008], 0, WOOD);
    P(null, 'box', [ix * 0.78, TOP + 0.25, -iz + 0.02], [0.18, 0.02, 0.18], 0, STEEL_D);
    // 工作站道具（座標與 crew.stations 對齊）
    const THREE = H.THREE;
    for (const [role, s] of Object.entries(stationMap(H))) {
      const o = s[0], B = new THREE.Matrix4().compose(new THREE.Vector3(o.px, TOP, o.pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, o.pr, 0)), new THREE.Vector3(1, 1, 1));
      PROPS[role](P, B);
    }
    // 前緣點綴：復古爆米花車與花槽木樹交替（前緣中央留給主機）
    const spots = [[-ix * 0.65, iz], [ix * 0.65, iz], [-ix * 0.22, iz], [ix * 0.22, iz]];
    if (!isHub) spots.forEach(([ex, ez], k) => {
      if ((k + idx) % 2 === 0) {                                                                          // 水泥方花槽＋園區觀賞樹
        P(null, 'box', [ex, TOP + 0.1, ez], [0.24, 0.2, 0.24], 0, CONC);
        P(null, 'box', [ex, TOP + 0.205, ez], [0.2, 0.01, 0.2], 0, SOIL);
        P(null, 'cyl', [ex, TOP + 0.32, ez], [0.035, 0.24, 0.035], 0, BARK);
        for (let l = 0; l < 5; l++) {
          const a = l * 1.26;
          P(null, 'ico', [ex + Math.cos(a) * 0.06, TOP + 0.45 + (l % 2) * 0.06, ez + Math.sin(a) * 0.06], [0.15, 0.14, 0.15], l, LEAF[l % 5]);
        }
      } else {                                                                                            // 復古爆米花推車（紅漆鋼櫃＋清玻璃罩＋條紋頂棚）
        const rot = Math.abs(ex) > Math.abs(ez) * 0.9 && Math.abs(ex) > ix - 0.01 ? Math.PI / 2 : 0;
        P(null, 'box', [ex, TOP + 0.13, ez], [0.3, 0.2, 0.2], rot, RED);
        P(null, 'box', [ex, TOP + 0.235, ez], [0.32, 0.02, 0.22], rot, STEEL);
        P(null, 'box', [ex, TOP + 0.32, ez], [0.26, 0.15, 0.17], rot, GLASS, 'glass');
        for (const sx2 of [-0.125, 0.125]) for (const sz2 of [-0.08, 0.08]) P(null, 'box', [ex + sx2, TOP + 0.32, ez + sz2], [0.014, 0.15, 0.014], rot, DARK);
        for (let p = 0; p < 4; p++) P(null, 'sphere', [ex + (p - 1.5) * 0.045, TOP + 0.27 + (p % 2) * 0.02, ez], [0.05, 0.045, 0.05], 0, '#e8dcb4');
        P(null, 'box', [ex, TOP + 0.41, ez], [0.34, 0.03, 0.24], rot, CREAM);
        P(null, 'hip', [ex, TOP + 0.46, ez], [0.36, 0.08, 0.26], rot, RED);
        for (const s of [-1, 1]) P(null, 'cyl', [ex + s * 0.12, TOP + 0.045, ez + 0.1], [0.08, 0.02, 0.08], 0, DARK);
        P(null, 'sphere', [ex, TOP + 0.38, ez], [0.035, 0.035, 0.035], 0, '', 'amber');
      }
    });
  };

  // ---------- 空格子：還沒有系統的區域也鋪地板、放擺設，不留整塊空色塊 ----------
  const assemble = (P, ctx, H) => {
    const { TOP, mulberry32 } = H;
    // 地標大摩天輪：立在園區左後方，總覽就看得到它在轉
    {
      const S = 4.4, bx = ctx.bbox;
      const big = new H.THREE.Matrix4().compose(new H.THREE.Vector3(bx.minX - 6.6, TOP - 0.1, bx.minZ + 0.6),
        new H.THREE.Quaternion().setFromEuler(new H.THREE.Euler(0, 0.3, 0)), new H.THREE.Vector3(S, S, S));
      hubBody(P, big, H);
    }
    for (const c of ctx.emptyCells) {
      const { x, z } = c, rnd = mulberry32(Math.round(x * 13 + z * 7) + 5);
      if (ctx.addFloor) ctx.addFloor(x, z, false);
      const at = (kind, px, py, pz, s, rot, col, glow) => P(null, kind, [x + px, TOP + py, z + pz], s, rot, col, glow);
      const plant = (px, pz, s) => {
        at('cyl', px, 0.11 * s, pz, [0.24 * s, 0.22 * s, 0.24 * s], 0, '#8b8f92');
        for (let l = 0; l < 7; l++) at('ico', px + (rnd() - 0.5) * 0.24 * s, (0.32 + rnd() * 0.24) * s, pz + (rnd() - 0.5) * 0.24 * s, [0.2 * s, 0.24 * s, 0.2 * s], rnd() * 3, ['#4f7f3c', '#659a49', '#3e6b32', '#7aad55'][l % ['', '', '', ''].length]);
      };
      at('cyl', 0, 0.006, 0, [3.1, 0.01, 3.1], 0, '#79a355'); at('cyl', 0, 0.012, 0, [1.75, 0.012, 1.75], 0, '#cfc6b4');      // 圓形草坪＋石板圈
      at('cyl', 0, 0.09, 0, [1.25, 0.18, 1.25], 0, '#bdb7aa'); at('cyl', 0, 0.175, 0, [1.08, 0.02, 1.08], 0, '#6fb7cf');    // 噴水池
      at('cyl', 0, 0.3, 0, [0.16, 0.4, 0.16], 0, '#c9c3b6'); at('cyl', 0, 0.48, 0, [0.56, 0.05, 0.56], 0, '#c9c3b6'); at('cyl', 0, 0.51, 0, [0.46, 0.014, 0.46], 0, '#8accdf');
      at('cyl', 0, 0.62, 0, [0.07, 0.24, 0.07], 0, '#c9c3b6'); at('sphere', 0, 0.78, 0, [0.14, 0.14, 0.14], 0, '#e8f6fb');
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; at('sphere', Math.cos(a) * 0.36, 0.3, Math.sin(a) * 0.36, [0.035, 0.24, 0.035], 0, '#e8f8fd', 'glass'); }
      for (let k = 0; k < 4; k++) {                                                                           // 四張長椅面向水池
        const a = k * Math.PI / 2 + Math.PI / 4, bx = Math.cos(a) * 1.18, bz = Math.sin(a) * 1.18, ry = -a + Math.PI / 2;
        at('rbox', bx, 0.17, bz, [0.62, 0.035, 0.2], ry, '#a5764a'); at('rbox', bx + Math.cos(a) * 0.1, 0.3, bz + Math.sin(a) * 0.1, [0.62, 0.16, 0.03], ry, '#a5764a');
        at('box', bx, 0.08, bz, [0.5, 0.15, 0.04], ry, '#2d3135');
      }
      for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2, r = 0.98 + (k % 2) * 0.09; if (k % 7 < 5) at('ico', Math.cos(a) * r, 0.05, Math.sin(a) * r, [0.08, 0.08, 0.08], k, ['#e2607a', '#f2c14e', '#f5f0e6', '#b97ad0'][k % 4]); }
      for (const [px, pz] of [[-1.45, -1.45], [1.45, -1.45], [-1.45, 1.45], [1.45, 1.45]]) plant(px, pz, 1.7);
    }
  };

  // ---------- 遠景：鋼構雲霄飛車、歐式石灰岩城堡、帆布帳篷與林木 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H;
    const M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    // 雲霄飛車：白色／鍍鋅鋼支柱＋深鋼藍雙軌道
    const hillH = (t) => 5 + Math.abs(Math.sin(t * Math.PI * 5)) * 9 * (0.6 + 0.4 * Math.sin(t * Math.PI));
    const N = 56, a0 = 3.5, a1 = 5.9, R = 46, pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N, a = a0 + t * (a1 - a0); pts.push(new THREE.Vector3(Math.cos(a) * R, hillH(t), Math.sin(a) * R)); }
    for (let i = 0; i <= N; i++) {
      const p = pts[i];
      if (i % 2 === 0) {
        P(null, 'cyl', [p.x, p.y / 2, p.z], [0.55, p.y, 0.55], 0, i % 4 ? POLE : STEEL);
        P(null, 'box', [p.x, 0.35, p.z], [1.4, 0.7, 1.4], 0, CONC_D);
      }
      if (i) {
        const q = pts[i - 1], d = new THREE.Vector3().subVectors(p, q), len = d.length();
        const mid = new THREE.Vector3().addVectors(p, q).multiplyScalar(0.5);
        const B = new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()), new THREE.Vector3(len * 1.02, 1, 1));
        P(B, 'box', [0, 0, 0], [1, 0.48, 1.5], 0, BLUE);
        P(B, 'box', [0, 0.48, 0.68], [1, 0.22, 0.22], 0, STEEL);
        P(B, 'box', [0, 0.48, -0.68], [1, 0.22, 0.22], 0, STEEL);
      }
    }
    // 歐式石砌城堡（石灰岩牆＋石板藍尖頂，取代粉紅糖果城堡）
    {
      const STONE = '#d2cdc2', STONE_D = '#b8b2a6', SLATE = '#47596b', SLATE_D = '#374656';
      const B = M(-22, 0, -40, Math.atan2(22, 40), [1, 1, 1]);
      P(B, 'box', [0, 3, 0], [14, 6, 6], 0, STONE);
      P(B, 'box', [0, 6.3, 0], [14.4, 0.7, 6.4], 0, STONE_D);
      for (const [x, h, c] of [[-8, 11, SLATE], [8, 11, SLATE], [0, 14, SLATE_D], [-4, 8.5, SLATE], [4, 8.5, SLATE]]) {
        P(B, 'cyl', [x, h / 2, 0], [3, h, 3], 0, STONE);
        P(B, 'cyl', [x, h + 0.15, 0], [3.3, 0.35, 3.3], 0, STONE_D);
        P(B, 'cone', [x, h + 2.2, 0], [3.7, 4.2, 3.7], 0, c);
        P(B, 'cyl', [x, h + 4.6, 0], [0.16, 1.0, 0.16], 0, STEEL_D);
        P(B, 'box', [x, h - 2.2, 1.52], [0.6, 1.15, 0.08], 0, '', 'amber');
      }
      P(B, 'box', [0, 1.6, 3.04], [2.2, 3.2, 0.12], 0, WOOD_D);
      P(B, 'box', [0, 3.3, 3.05], [2.6, 0.3, 0.16], 0, STONE_D);
    }
    // 帆布帳篷與園區林木（移除懸浮發光巨型氣球）
    for (let i = 0; i < 26; i++) {
      const a = 2.7 + i / 26 * (Math.PI * 2 - 2.7 + 0.05) + rnd() * 0.1, r = 44 + rnd() * 16;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      if (i % 4 === 0) {                                                                                  // 米白帆布＋低彩度條紋帳篷
        const B = M(x, 0, z, face, [1, 1, 1]), c = [RED, BLUE, YEL, MINT][i % 4];
        P(B, 'cyl', [0, 1.6, 0], [6, 3.2, 6], 0, CREAM);
        P(B, 'cone', [0, 4.6, 0], [6.8, 3.2, 6.8], 0, c);
        P(B, 'cyl', [0, 3.25, 0], [6.2, 0.22, 6.2], 0, DARK);
        P(B, 'box', [0, 1.2, 3.02], [1.6, 2.4, 0.1], 0, DARK);
      } else {                                                                                            // 寫實闊葉／針葉喬木
        const s = 1 + rnd() * 0.65;
        P(null, 'cyl', [x, 1.15 * s, z], [0.42 * s, 2.3 * s, 0.42 * s], 0, BARK);
        if (i % 3 === 1) {
          for (let l = 0; l < 3; l++) P(null, 'cone', [x, (2.6 + l * 1.1) * s, z], [(2.5 - l * 0.55) * s, 1.8 * s, (2.5 - l * 0.55) * s], 0, LEAF[(l + 2) % 5]);
        } else {
          for (let l = 0; l < 4; l++) P(null, 'ico', [x + (rnd() - 0.5) * 1.7 * s, (2.9 + l * 0.65) * s, z + (rnd() - 0.5) * 1.7 * s], [2.4 * s, 2.0 * s, 2.4 * s], rnd() * 3, LEAF[(i + l) % 5]);
        }
      }
    }
  };

  // ---------- 摩天輪（hub：白色烤漆鋼架＋清玻璃座艙＋水泥基座） ----------
  const hubBody = (P, B, H) => {
    const { THREE } = H;
    const cz = -0.3, cy = 1.45, R = 0.95;
    const at = (x, y, z, rz, s) => B.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(...s)));
    // 混凝土基座與鋼板底座
    P(B, 'cyl', [0, 0.06, cz], [1.75, 0.12, 1.05], 0, CONC);
    P(B, 'cyl', [0, 0.135, cz], [1.52, 0.03, 0.88], 0, CONC_D);
    // A 字形鋼構支架（前後各一組）
    for (const z of [cz - 0.16, cz + 0.16]) for (const s of [-1, 1]) {
      const ang = Math.atan2(0.62, cy - 0.1), len = Math.hypot(0.62, cy - 0.1);
      const m = at(s * 0.31, (cy + 0.1) / 2, z, s * ang, [1, 1, 1]);
      P(m, 'box', [0, 0, 0], [0.08, len, 0.06], 0, POLE);
    }
    const speed = 0.16;                                       // 約 40 秒一圈
    moving(P, B, [0, cy, cz], (o, t) => { o.rotation.z = t * speed; }, (Q, I) => wheel(Q, I, H, R, speed));
    // 支架橫撐、錨定鋼腳座、入口台階與雪松售票台
    for (const z of [cz - 0.16, cz + 0.16]) P(B, 'box', [0, 0.5, z], [0.54, 0.035, 0.03], 0, STEEL_D);
    for (const s of [-1, 1]) P(B, 'box', [s * 0.62, 0.16, cz], [0.2, 0.08, 0.5], 0, DARK);
    P(B, 'box', [0, 0.04, 0.4], [0.56, 0.04, 0.18], 0, CONC_D);
    P(B, 'box', [0.0, 0.18, 0.72], [0.44, 0.3, 0.14], 0, WOOD);
    P(B, 'box', [0, 0.34, 0.72], [0.48, 0.03, 0.18], 0, CONC_D);
    P(B, 'box', [0, 0.2, 0.795], [0.3, 0.16, 0.01], 0, DARK);
  };
  // 會轉的輪體：座標以輪軸為原點。座艙另外掛成反向旋轉的部件，永遠保持水平
  const wheel = (P, B, H, R, speed) => {
    const { THREE } = H, cy = 0, cz = 0;
    const at = (x, y, z, rz, s) => B.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(...s)));
    // 雙層鋼構輪圈＋輻條
    for (const [rr, zz, w, col, n] of [[R, 0.1, 0.055, POLE, 20], [R, -0.1, 0.055, POLE, 20], [R * 0.55, 0, 0.04, STEEL, 12]]) {
      const seg = 2 * Math.PI * rr / n * 1.06;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2;
        P(at(Math.cos(a) * rr, cy + Math.sin(a) * rr, cz + zz, a + Math.PI / 2, [1, 1, 1]), 'box', [0, 0, 0], [seg, w, 0.045], 0, col);
      }
    }
    P(B, 'cyl', [0, cy, cz], [0.22, 0.38, 0.22], 0, STEEL_D);
    P(B, 'cyl', [0, cy, cz + 0.19], [0.16, 0.04, 0.16], 0, DARK);
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 8;
      P(at(0, cy, cz, a, [1, 1, 1]), 'box', [0, 0, 0], [R * 2, 0.028, 0.036], 0, STEEL);
    }
    // 8 節觀景座艙（低彩度烤漆下半身＋清玻璃上半身＋白色車頂）
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + 0.2, x = Math.cos(a) * R, y = cy + Math.sin(a) * R;
      moving(P, B, [x, y, cz], (o, t) => { o.rotation.z = -t * speed + Math.sin(t * 1.3 + k) * 0.05; }, (Q, I) => {
        Q(I, 'box', [0, -0.15, 0], [0.2, 0.08, 0.2], 0, CANDY[k % 6]);
        Q(I, 'box', [0, -0.07, 0], [0.19, 0.09, 0.19], 0, '#a9c9d4');
        Q(I, 'box', [0, -0.015, 0], [0.22, 0.025, 0.22], 0, POLE);
        Q(I, 'cone', [0, 0.03, 0], [0.24, 0.07, 0.24], 0, k % 2 ? RED : STEEL);
        Q(I, 'sphere', [0, 0.065, 0], [0.035, 0.035, 0.035], 0, STEEL_D);
      });
    }
    // 輪緣克制暖白點燈
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + Math.PI / 8;
      P(B, 'sphere', [Math.cos(a) * (R + 0.03), cy + Math.sin(a) * (R + 0.03), cz + 0.11], [0.038, 0.038, 0.038], 0, '', 'amber');
    }
  };

  // ---------- 主機：爆米花機 ----------
  const server = (rack, h) => {
    const { THREE, mat, mesh, geo, BOX, CYL, SPH_LO } = h;
    const cone = geo('park-cone', () => new THREE.ConeGeometry(1, 1, 16));
    rack.add(mesh(BOX, mat(DARK), [0, 0.03, 0], [0.5, 0.06, 0.4]));
    rack.add(mesh(BOX, mat(RED), [0, 0.2, 0], [0.44, 0.28, 0.34]));
    rack.add(mesh(BOX, mat('#e6eff2', { transparent: true, opacity: 0.32, roughness: 0.08 }), [0, 0.5, 0], [0.4, 0.34, 0.3]));   // 清玻璃櫃
    for (let k = 0; k < 7; k++) rack.add(mesh(SPH_LO, mat('#e8dcb4'), [-0.14 + (k % 4) * 0.09, 0.4 + Math.floor(k / 4) * 0.12, (k % 2 - 0.5) * 0.14], [0.08, 0.08, 0.08]));
    rack.add(mesh(CYL, mat(STEEL, { metalness: 0.4 }), [-0.2, 0.5, 0.16], [0.02, 0.36, 0.02]));
    rack.add(mesh(CYL, mat(STEEL, { metalness: 0.4 }), [0.2, 0.5, 0.16], [0.02, 0.36, 0.02]));
    rack.add(mesh(cone, mat(YEL), [0, 0.76, 0], [0.5, 0.14, 0.4]));
    rack.add(mesh(CYL, mat(STEEL_D, { metalness: 0.5 }), [0.14, 0.82, -0.08], [0.03, 0.14, 0.03]));
    const leds = [];
    for (let k = 0; k < 3; k++) { const led = mesh(BOX, h.ledMat, [-0.12 + k * 0.06, 0.2, 0.172], [0.035, 0.03, 0.01], [0, 0, 0], false); rack.add(led); leds.push(led); }
    const tip = mesh(SPH_LO, h.ledMat, [0, 0.86, 0], [0.025, 0.025, 0.025], [0, 0, 0], false);
    rack.add(tip);
    return { leds, tip, fan: null, smokeY: 0.9, fireY: 0.5 };
  };

  // ---------- AI 員工：吉祥物氣球機器人 ----------
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, geo, BOX, CYL, SPH, SPH_LO } = h;
    const body = new THREE.Group();
    const top = new THREE.Group(); top.position.set(0, 0.3, 0); body.add(top);
    const bc = new THREE.Color(pl.color), hsl = {}; bc.getHSL(hsl); bc.setHSL(hsl.h, 0.65, 0.48);     // 低彩度寫實塗裝
    top.add(mesh(SPH, mat('#' + bc.getHexString(), { roughness: 0.32 }), [0, 0, 0], [0.24, 0.27, 0.24]));   // 氣球身體
    top.add(mesh(SPH, mat('#f2f0eb', { roughness: 0.35 }), [-0.05, 0.07, 0.085], [0.05, 0.035, 0.03], [0, 0, 0], false)); // 高光
    const tie = geo('park-cone', () => new THREE.ConeGeometry(1, 1, 12));
    top.add(mesh(tie, mat(pl.color), [0, -0.14, 0], [0.04, 0.04, 0.04], [Math.PI, 0, 0], false));      // 氣球結
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#1b2029', pl.eye, 'idle', 'arc') });
    top.add(mesh(BOX, faceMat, [0, 0.01, 0.115], [0.15, 0.1, 0.02], [0, 0, 0], false));               // 螢幕臉
    const tip = mesh(SPH_LO, mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.5 }), [0, 0.15, 0], [0.02, 0.02, 0.02], [0, 0, 0], false);
    top.add(tip);
    for (const s of [-1, 1]) top.add(mesh(SPH_LO, mat('#eae7e0'), [s * 0.125, 0.0, 0.03], [0.05, 0.05, 0.05], [0, 0, 0], false));  // 小手套
    // 吊籃
    const basket = new THREE.Group(); basket.position.set(0, 0.06, 0); body.add(basket);
    basket.add(mesh(CYL, mat(WOOD), [0, 0, 0], [0.1, 0.07, 0.1]));
    basket.add(mesh(CYL, mat(CREAM), [0, 0.04, 0], [0.11, 0.015, 0.11], [0, 0, 0], false));
    for (const s of [-1, 1]) basket.add(mesh(CYL, mat(STEEL), [s * 0.035, 0.11, 0], [0.007, 0.13, 0.007], [0, 0, s * 0.35], false)); // 細繩
    // 緞帶尾巴
    const rib = new THREE.Group(); rib.position.set(0, 0.18, -0.1); body.add(rib);
    const segs = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.Group(); g.position.set(0, 0, -0.05 * (k ? 1 : 0)); (k ? segs[k - 1] : rib).add(g);
      g.add(mesh(BOX, mat(k % 2 ? YEL : pl.eye), [0, 0, -0.04], [0.025, 0.004, 0.08], [0, 0, 0], false));
      if (k) g.position.z = -0.08;
      segs.push(g);
    }
    return {
      body, tip,
      setFace(state) { faceMat.map = h.faceTexture('#1b2029', pl.eye, state, state === 'working' || state === 'thinking' ? 'round' : 'arc'); faceMat.needsUpdate = true; },
      update(time, st, busy) {
        const waiting = st.state === 'waiting';
        const amp = busy ? 0.02 : 0.008;
        body.position.y = Math.sin(time * (busy ? 4 : 1.6)) * amp + (waiting ? Math.abs(Math.sin(time * 6)) * 0.05 : 0);
        body.rotation.z = Math.sin(time * (busy ? 3.2 : 1.1)) * (busy ? 0.1 : 0.04);
        top.rotation.y = Math.sin(time * 0.9) * 0.1;
        segs.forEach((g, k) => { g.rotation.y = Math.sin(time * (busy ? 7 : 3) - k * 0.9) * (busy ? 0.5 : 0.28); g.rotation.x = Math.sin(time * 2 - k) * 0.15; });
      }
    };
  };


  // ---------- LLM 監控室：雪松木格柵指揮牆＋12 座鋼木控台與網椅 ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 1.0 : 1.75, yaw: Math.PI });     // 前排 6 張、後排 6 張，面向後牆（-z）
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.74, y: 1.05, z: -1.74, w: 0.68, h: 0.62, yaw: 0 });
  const monitorRoom = (P, B) => {                                                                   // 接在原本的能量站外觀後面畫；body 的原點在 z = -0.45，所以 hub 座標要加 0.45
    // 後牆：深胡桃底板＋雪松直格柵＋黑鋼框（額度螢幕由 island.js 貼在牆前）
    P(B, 'box', [0, 1.0, -1.35], [3.16, 1.52, 0.06], 0, WOOD_D);
    for (let i = 0; i < 42; i++) P(B, 'box', [-1.52 + i * 0.074, 1.0, -1.315], [0.036, 1.48, 0.025], 0, i % 3 ? WOOD : '#a6825c');
    P(B, 'box', [0, 1.78, -1.35], [3.24, 0.06, 0.11], 0, DARK);
    P(B, 'box', [0, 0.22, -1.35], [3.24, 0.05, 0.1], 0, DARK);
    P(B, 'box', [-1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'green');
    P(B, 'box', [1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'amber');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      // 鋼木控台桌
      P(B, 'box', [s.x, 0.41, z - 0.3], [0.54, 0.03, 0.32], 0, CREAM);
      for (const sx of [-0.24, 0.24]) P(B, 'box', [s.x + sx, 0.2, z - 0.3], [0.025, 0.39, 0.28], 0, DARK);
      P(B, 'box', [s.x, 0.47, z - 0.45], [0.54, 0.11, 0.015], 0, STEEL_D);
      // 霧黑螢幕（低反光螢幕面）
      P(B, 'box', [s.x, 0.43, z - 0.38], [0.11, 0.01, 0.07], 0, DARK);
      P(B, 'box', [s.x, 0.49, z - 0.395], [0.024, 0.11, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.57, z - 0.39], [0.3, 0.18, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.57, z - 0.381], [0.28, 0.16, 0.002], 0, '#121821');
      P(B, 'box', [s.x, 0.615, z - 0.379], [0.24, 0.022, 0.002], 0, k % 3 === 0 ? '#3e5a7a' : '#2e4a5e');
      P(B, 'box', [s.x, 0.428, z - 0.22], [0.24, 0.01, 0.075], 0, '#c8c6c0');
      // 寫實深灰辦公椅
      P(B, 'cyl', [s.x, 0.025, z], [0.22, 0.03, 0.22], 0, DARK);
      P(B, 'cyl', [s.x, 0.14, z], [0.032, 0.2, 0.032], 0, STEEL_D);
      P(B, 'rbox', [s.x, 0.26, z], [0.26, 0.045, 0.25], 0, '#32353b');
      P(B, 'rbox', [s.x, 0.43, z + 0.12], [0.24, 0.26, 0.028], 0, '#32353b');
    }
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  const SCENE = {
    id: 'park', name: '遊樂園', icon: '🎡',
    brand: { title: '🎡 遊樂園監控', blurb: '每個區域是一座園區，最多 6 項遊樂設施，每項是一支 API。設施頂上的燈號：綠＝正常運轉、黃＝排隊過久、紅＝停機維修。中央是 LLM 摩天輪：後方看板螢幕顯示訂閱額度，每個工作中的 AI Session 是一位園區機器人，坐在售票亭前做事。' },
    terms: { system: '園區', hub: 'LLM 摩天輪' },
    agentHome: 'hub',
    minutes: 1100,
    layout: { maxApis: 6, shape: 'rect', plate: { w: 3.8, d: 3.8 }, spacing: 1.0, links: false, groundFlush: true },
    world: {
      terrain: false, noFireflies: false, noBob: true,
      hdri: 'island/assets/pbr/sky_1k.hdr',
      ao: true,
      envIntensity: 0.55,
      ground: { day: '#8fae6a', night: '#1c2b22', deepDay: '#789a5c', deepNight: '#121d17' },
      groundTex: {                                                                                  // 寫實園區草坪與碎石小徑微紋
        scale: 0.12,
        draw(g, size) {
          const S = size || 256;
          g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, S, S);
          for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.035)'; g.fillRect(0, i * S / 16, S, S / 16); }
          let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
          for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.08)'; g.fillRect(r() * S, r() * S, 2, 2); }
        }
      },
      backdrop
    },
    pad: {
      tex: { top: { base: ['#c4bfb6', '#beb9b0', '#c8c3ba', '#bab5ac'], draw: candy }, pave: { base: '#cdc7bc', draw: wheelTile }, path: { base: '#55575b', draw: stripes } },
      pbr: {
        room: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.85, normalScale: 0.52, roughness: 0.82, tint: '#d4cfc6'
        },
        hub: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.75, normalScale: 0.5, roughness: 0.78, tint: '#ccc7be'
        }
      },
      seam: 0.01, lip: CONC_D, plazaEdge: CONC, glow: '#f5cfa0', roughness: 0.78,
      underside: { type: 'none' }
    },
    assemble,
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>🎡</i>LLM 摩天輪', noTanks: true,
      screens: { max: 4, at: screenAt },          // 後牆的動態額度螢幕：每個訂閱帳號一塊（island.js 畫）
      seats: { count: SEATS, at: seatAt },        // 座位：工作中的 Session 機器人就坐在這裡（crew.js 用）
      coreGeo: 'sphere', coreScale: [0.26, 0.26, 0.26], coreY: 1.75, coreColor: '#f5e8cc', coreEmissive: '#e5b869', rings: false, glass: false, glow: '#f5cfa0',
      tank: { cap: YEL, base: BLUE, metal: 0.35 },
      body: hubBody
    },
    // 新聞看板：遊樂園嘉年華跑馬燈招牌，邊框一圈燈泡，面向鏡頭（+z）
    billboard: {
      at: (b, top) => ({ x: (b.min.x + b.max.x) / 2, y: top, z: b.min.z - 1.5, yaw: 0 }),
      screen: { w: 12, h: 6 },
      style: { bg: '#1a0f2e', fg: '#fff8e6', accent: '#ffb52e', headerFg: '#3a0d12', header: '🎡 樂園快報 · 即時熱門' },
      build(P, B) {
        const RED = '#c8323c', WHITE = '#f4efe6', GOLD = '#f2b134', SW = 12, SH = 6, CY = 0.7 + SH / 2;
        for (const s of [-1, 1]) {
          const h = CY - SH / 2, n = 5;
          for (let k = 0; k < n; k++) P(B, 'cyl', [s * SW * 0.33, (k + 0.5) * h / n, -0.15], [0.2, h / n, 0.2], 0, k % 2 ? WHITE : RED);   // 紅白條紋柱
          P(B, 'sphere', [s * SW * 0.33, h + 0.02, -0.15], [0.22, 0.22, 0.22], 0, GOLD);
        }
        P(B, 'rbox', [0, CY, -0.06], [SW + 0.7, SH + 0.7, 0.2], 0, RED);                        // 紅色外框
        P(B, 'box', [0, CY, -0.17], [SW, SH, 0.06], 0, '#1a0f2e');
        P(B, 'dome', [0, CY + SH / 2 + 0.35, -0.06], [SW * 0.17, 0.7, 0.2], 0, GOLD);                 // 頂部皇冠
        P(B, 'sphere', [0, CY + SH / 2 + 0.95, -0.06], [0.16, 0.16, 0.16], 0, '', 'yellow');
        const bx = SW / 2 + 0.2, by = SH / 2 + 0.2;
        for (let k = 0; k <= 14; k++) { const x = -bx + (2 * bx) * k / 14; P(B, 'sphere', [x, CY + by, 0.08], [0.07, 0.07, 0.07], 0, '', 'yellow'); P(B, 'sphere', [x, CY - by, 0.08], [0.07, 0.07, 0.07], 0, '', 'yellow'); }
        for (let k = 1; k < 7; k++) { const y = CY - by + (2 * by) * k / 7; for (const s of [-1, 1]) P(B, 'sphere', [s * bx, y, 0.08], [0.07, 0.07, 0.07], 0, '', 'yellow'); }
        return { x: 0, y: CY, z: 0.05 };
      }
    },
    server, bot,
    packet: { geo: 'sphere', scale: [0.1, 0.12, 0.1], spin: false },
    crew: {
      stations: (H) => { const m = stationMap(H), o = {}; for (const k in m) o[k] = m[k].map(({ x, z, yaw, act, label, sway, say }) => ({ x, z, yaw, act, label, sway, say })); return o; },
      titles: { PM: '園長', SA: '設施規劃', RD: '機電工程師', UX: '遊客動線', UI: '導覽圖設計', WM: '設施安全', MKT: '吉祥物行銷' },
      lines: {
        PM: L(['今天入園人數創新高！', '排隊動線再順一點好嗎', '誰把棉花糖機開到最大了？', '週末要加開一班遊園車', '園長室冷氣又壞了，我流著汗開會', '今天的 KPI 是遊客笑聲分貝數嗎？', '旋轉木馬的音樂我已經會背了', '下午三點例會，記得帶咖啡杯（真的杯子）', '售票亭說零錢不夠，誰跑一趟銀行？', '季報要寫，我先去坐一圈雲霄飛車冷靜', '園長的工作就是走到哪被叫到哪 😅'], ['{api} 排隊太久了，遊客快抱怨了', '{sys} 園區要加派人手嗎？', '{api} 的排隊人龍已經排到停車場了', '{sys} 園區的等候時間看板數字一直跳'], ['{api} 停機了！先掛「維修中」的牌子', '我去廣播向遊客道歉', '{sys} 園區先暫停 {api}，退票窗口打開'], ['🔥 {api} 冒火了！園區先疏散！', '{sys} 園區全部暫停營運！', '全員到集合點，園長親自點名！']),
        SA: L(['新設施的預算還在審', '這個轉盤直徑再加大一點', '地基圖紙又改版了…', '備品倉庫要補貨了', '咖啡杯的旋轉半徑要重算', '雲霄飛車第二個迴圈角度太刺激了吧', '規格書改到第三版，業主又說要第一版', '售票亭要不要改成兩個窗口？', '這塊空地先留給明年的新設施', '旋轉木馬的馬匹數量要跟需求對齊', '開會繞來繞去，我比咖啡杯還暈 🌀'], ['{api} 的載客量快滿了', '要不要先規劃第二條動線？', '{api} 的尖峰流量超過設計值了', '{sys} 園區的容量評估得重做'], ['{api} 停擺，要調備用設施嗎？', '我去翻一下設計圖', '{api} 的備援方案當初到底有沒有寫…'], ['🔥 逃生路線在哪！', '{sys} 園區得整個重新規劃了…', '🔥 {api} 連帶拖垮旁邊的設施了！']),
        RD: L(['馬達的聲音很順', '軌道螺絲都鎖好了', '潤滑油再補一點點', '今天的電力很穩', '咖啡杯的齒輪剛換新的', '雲霄飛車鏈條的張力剛剛好', '旋轉木馬的燈泡又燒了兩顆', '工具箱的扳手是誰借走沒還？', '便當吃一半就被叫去修售票機', '控制面板的按鈕標籤快磨光了', '機油味就是我的香水 🔧'], ['{api} 的馬達有點燙', '轉速是不是飄了？', '{api} 回應變慢，我去查一下線路', '{api} 偶爾跳電，先盯著觀察'], ['{api} 冒煙了！我去關電源', '煞車系統怪怪的', '{api} 的保險絲燒了，我去換一顆'], ['🔥 設施著火！滅火器！', '我只是調了一下轉速啊…', '{sys} 園區的主電箱整個跳掉了！']),
        UX: L(['排隊的人龍繞了三圈', '洗手間的指標太小了', '親子動線要再寬一點', '遊客都在問哪裡有冰淇淋', '咖啡杯的排隊區需要遮陽棚', '雲霄飛車出口要不要直通紀念品店？', '推嬰兒車的家長卡在階梯那邊', '售票亭前面的排隊線畫歪了', '我蹲了一下午觀察遊客怎麼走', '問卷說大家最愛旋轉木馬的音樂', '長椅不夠，腳痠的人都坐在地上'], ['{api} 讓遊客等太久了', '排隊區開始有人在嘆氣了', '{api} 的排隊時間超過一小時了', '{sys} 園區的遊客開始往出口移動了'], ['{api} 壞了，大家只能乾等', '先發個免費飲料券安撫一下', '{api} 停了，我去引導遊客改排別的'], ['🔥 遊客全部撤離中！', '至少讓小朋友先拿到氣球', '🔥 {sys} 園區疏散動線全部打開！']),
        UI: L(['導覽圖的顏色再鮮豔一點', '這個箭頭指反了…', '吉祥物的簽名放哪裡好', '新版地圖印好了', '咖啡杯的圖示被說畫得像馬克杯', '雲霄飛車圖示要不要加速度線？', '主管說字再大一點，已經 72 級了', '售票亭的價目表排版好擠', '旋轉木馬的配色我調了一整天', '這個粉紅色要叫「棉花糖粉」才對', '地圖圖例又多了三個符號 🎨'], ['{api} 的指示牌閃了一下', '地圖上的設施位置怪怪的', '{api} 的等候時間顯示更新好慢', '{sys} 園區看板的資料延遲了'], ['{api} 壞了，導覽圖要改標「維修中」', '我去貼公告', '{api} 的圖示先改成灰色'], ['🔥 導覽圖被煙燻黑了…', '我來畫「暫停開放」的海報', '🔥 {sys} 園區的電子看板全黑了！']),
        WM: L(['安全帶都檢查過了', '每小時巡檢，一切正常', '請大家把手放在護欄內', '身高限制牌要擦亮', '咖啡杯轉太猛的遊客要提醒一下', '雲霄飛車的壓桿逐一確認完畢', '今日安全檢查表簽好了', '售票亭旁的滅火器該換新了', '有人想偷偷站在旋轉木馬上…', '安全帽借出去三頂，只回來兩頂', '巡了一整天，步數破兩萬 👟'], ['{api} 附近有點異音', '載客重量快到上限了', '{api} 回應不穩，先限制載客數', '{sys} 園區的警示燈亮黃燈了'], ['{api} 冒煙，我去切斷電源', '先把遊客請離設施', '{api} 先封鎖，警戒線拉起來'], ['🔥 滅火器在這裡！大家退後！', '{sys} 園區全部斷電！', '所有設施緊急停止！照 SOP 走！']),
        MKT: L(['吉祥物玩偶裝悶到快中暑', '棉花糖新口味上市啦', '社群上的合照又爆了', '週年慶活動海報送印了', '咖啡杯限定周邊賣到缺貨', '雲霄飛車的尖叫照可以拿來當廣告嗎', '售票亭要不要放吉祥物立牌？', '吉祥物今天跳舞跳到頭套歪掉', '行銷預算又被砍了一半…', '旋轉木馬的夜拍點閱率超高', '主管要我想一句會爆紅的口號 📣'], ['{api} 排太久會影響口碑嗎？', '遊客在網路上抱怨排隊了', '{api} 排太久，先辦排隊打卡活動', '{sys} 園區的評論星數掉了一點'], ['{api} 停機，活動先暫停', '社群上已經有人在尖叫（不是開心的）', '{api} 停機的貼文要怎麼寫比較好'], ['🔥 新聞！園區冒煙了！', '我來擬道歉聲明，吉祥物先躲起來', '🔥 {sys} 園區上熱搜了，不是好事'])
      }
    }
  };
  { const ob = SCENE.hub.body; SCENE.hub.body = (P, B, H) => { ob(P, B, H); monitorRoom(P, B); }; }   // 原本的中央建築照畫，再加上後牆螢幕和座位
  return SCENE;
})();


