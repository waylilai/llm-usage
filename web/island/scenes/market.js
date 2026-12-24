// =============================================================
//  場景包：🏮 夜市（台灣夜市）
//  介面說明請見 cafe.js 開頭。每個「區」＝一個攤位區，每支 API＝一個攤位，
//  攤位招牌與燈籠就是氣氛；頂上的綠／黃／紅燈是程式自動加的狀態燈。
// =============================================================
(window.IslandScenes ||= {}).market = (() => {
  const RED = '#9c3128', RED_D = '#6d211c', CREAM = '#e4dbc8', DARK = '#242224', STEEL = '#aeb4bc', STEEL_D = '#686f78',
    GOLD = '#c69e4a', BAMBOO = '#c2a062', BLUE = '#395c84', BRICK = '#78483c', GLASS = '#dfeef3', SCR = '#121821', SCR_UI = '#344c66';

  // ---------- 地板貼圖 ----------
  const asphalt = (g, rnd) => {                          // 深色濕潤柏油＋白線
    for (let i = 0; i < 700; i++) {
      const l = rnd() > 0.5;
      g.fillStyle = l ? `rgba(255,190,140,${rnd() * 0.08})` : `rgba(0,0,0,${rnd() * 0.18})`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    for (let i = 0; i < 4; i++) {                        // 積水反光
      g.fillStyle = 'rgba(255,170,120,.07)';
      g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 18 + rnd() * 24, 6 + rnd() * 8, rnd() * 3, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(245,240,225,.55)'; g.lineWidth = 3; g.setLineDash([22, 14]);
    g.beginPath(); g.moveTo(0, 6); g.lineTo(256, 6); g.moveTo(0, 250); g.lineTo(256, 250); g.stroke();
    g.setLineDash([]);
  };
  const roadTex = (g) => {                               // 世界地面：深色柏油、接縫、停車格線、積水（128 灰＝不變）
    const R = Math.random;
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() > 0.5 ? '190,190,190' : '60,60,60'},${R() * 0.14})`; g.fillRect(R() * 256, R() * 256, 1 + R() * 3, 1 + R() * 3); }
    for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(230,200,170,.12)'; g.beginPath(); g.ellipse(R() * 256, R() * 256, 20 + R() * 30, 6 + R() * 9, R() * 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(40,40,40,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 128); g.lineTo(256, 128); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(16 + i * 24, 200); g.lineTo(16 + i * 24, 246); g.stroke(); }
    g.strokeStyle = 'rgba(255,205,60,.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 60); g.lineTo(256, 60); g.stroke();
  };
  const parquet = (g, rnd) => {                          // 廣場：拼花磚
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = x * 64 + 32, cy = y * 64 + 32;
      g.fillStyle = `rgba(${200 + rnd() * 20},${150 + rnd() * 20},${100 + rnd() * 15},.55)`;
      g.fillRect(x * 64, y * 64, 64, 64);
      g.fillStyle = 'rgba(160,40,30,.7)';
      g.beginPath(); g.moveTo(cx, cy - 26); g.lineTo(cx + 26, cy); g.lineTo(cx, cy + 26); g.lineTo(cx - 26, cy); g.fill();
      g.fillStyle = 'rgba(246,234,210,.8)';
      g.beginPath(); g.moveTo(cx, cy - 11); g.lineTo(cx + 11, cy); g.lineTo(cx, cy + 11); g.lineTo(cx - 11, cy); g.fill();
    }
    g.strokeStyle = 'rgba(50,25,20,.5)'; g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  };
  const smallTile = (g, rnd) => {                        // 步道：紅磚小方磚
    for (let y = 0; y < 256; y += 16) for (let x = 0; x < 256; x += 16) {
      g.fillStyle = `rgba(${140 + rnd() * 50},${70 + rnd() * 25},${50 + rnd() * 20},.5)`;
      g.fillRect(x + 1, y + 1, 14, 14);
    }
    g.strokeStyle = 'rgba(30,15,10,.4)'; g.lineWidth = 1;
    for (let i = 0; i <= 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  };

  // ---------- 地板細節層：在原本貼圖上再疊裂縫、積水、磨損、接縫髒污 ----------
  const crack = (g, rnd, x, y, len, col) => {              // 一條隨機走向的裂縫（含小分岔）
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y);
    let a = rnd() * 6.28;
    for (let i = 0; i < len; i++) {
      a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * (4 + rnd() * 6); y += Math.sin(a) * (4 + rnd() * 6); g.lineTo(x, y);
      if (rnd() < 0.22) { g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14); g.moveTo(x, y); }
    }
    g.stroke();
  };
  const asphaltF = (g, rnd) => {
    asphalt(g, rnd);
    for (let i = 0; i < 5; i++) crack(g, rnd, rnd() * 256, 14 + rnd() * 224, 5 + Math.floor(rnd() * 6), 'rgba(0,0,0,.5)');   // 柏油裂縫
    for (let i = 0; i < 3; i++) {                                                                   // 積水：深色水面＋亮緣＋霓虹倒影
      const x = rnd() * 256, y = 30 + rnd() * 190, rx = 14 + rnd() * 20, ry = 5 + rnd() * 6;
      g.fillStyle = 'rgba(12,8,16,.38)'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,190,140,.2)'; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, rx + 1.5, ry + 1, 0, 0, 7); g.stroke();
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,90,60,.22)' : 'rgba(80,200,255,.16)'; g.beginPath(); g.ellipse(x + rx * 0.2, y, rx * 0.35, ry * 0.4, 0, 0, 7); g.fill();
    }
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(rnd() * 256, 20 + rnd() * 216, 5 + rnd() * 7, 3 + rnd() * 4, rnd() * 3, 0, 7); g.fill(); }   // 油漬
    g.fillStyle = 'rgba(70,64,70,.35)'; g.fillRect(150 + rnd() * 60, 90 + rnd() * 70, 30, 22);                                   // 補過的柏油塊
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1; g.strokeRect(150.5, 120.5, 30, 22);
    for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(235,225,205,.28)'; g.fillRect(rnd() * 256, 14 + rnd() * 228, 2, 2); }       // 口香糖與碎屑
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 5;                                              // 輪胎痕
    g.beginPath(); g.moveTo(0, 90); g.bezierCurveTo(80, 80, 170, 110, 256, 98); g.stroke();
    g.strokeStyle = 'rgba(245,240,225,.28)'; g.lineWidth = 2; g.setLineDash([3, 9]);                  // 白線的磨損
    g.beginPath(); g.moveTo(0, 6); g.lineTo(256, 6); g.moveTo(0, 250); g.lineTo(256, 250); g.stroke(); g.setLineDash([]);
  };
  const roadTexF = (g) => {
    roadTex(g);
    const R = Math.random;
    for (let i = 0; i < 6; i++) crack(g, R, R() * 256, R() * 256, 6 + Math.floor(R() * 6), 'rgba(30,30,30,.45)');
    g.fillStyle = 'rgba(150,150,150,.2)'; g.fillRect(40 + R() * 120, 140 + R() * 40, 36, 26);          // 補丁
    g.strokeStyle = 'rgba(40,40,40,.4)'; g.lineWidth = 1; g.strokeRect(60.5, 160.5, 36, 26);
    g.fillStyle = 'rgba(70,70,70,.5)'; g.fillRect(200, 150, 26, 14);                                    // 排水溝蓋
    g.strokeStyle = 'rgba(190,190,190,.35)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(203 + i * 5, 151); g.lineTo(203 + i * 5, 163); g.stroke(); }
    g.strokeStyle = 'rgba(30,30,30,.2)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 170); g.bezierCurveTo(90, 160, 160, 185, 256, 175); g.stroke();   // 輪胎痕
    for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(128,128,128,.55)'; g.fillRect(16 + (i % 4) * 24 + R() * 3, 200 + R() * 46, 1 + R() * 3, 2 + R() * 4); }   // 停車格線磨損
  };
  const parquetF = (g, rnd) => {
    parquet(g, rnd);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = x * 64 + 32, cy = y * 64 + 32;
      g.strokeStyle = 'rgba(232,184,74,.6)'; g.lineWidth = 1.5;                                          // 金色內框菱形
      g.beginPath(); g.moveTo(cx, cy - 21); g.lineTo(cx + 21, cy); g.lineTo(cx, cy + 21); g.lineTo(cx - 21, cy); g.closePath(); g.stroke();
      g.strokeStyle = 'rgba(60,15,10,.2)'; g.lineWidth = 1;                                              // 菱形內的磚紋
      for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(cx - 14 + k * 6, cy - 14); g.lineTo(cx + 14 + k * 6, cy + 14); g.stroke(); }
      g.fillStyle = 'rgba(232,184,74,.55)';                                                              // 四角小圓點
      for (const [dx, dy] of [[6, 6], [58, 6], [6, 58], [58, 58]]) { g.beginPath(); g.arc(x * 64 + dx, y * 64 + dy, 2.2, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(160,40,30,.8)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, 4.5, 0, 7); g.stroke();   // 中心小花
    }
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(255,230,200,${0.06 + rnd() * 0.1})`; const x = rnd() * 256, y = rnd() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3 + rnd() * 7, y + (rnd() - 0.5) * 3); g.stroke(); }   // 磨損刮痕
    g.strokeStyle = 'rgba(40,20,15,.35)'; g.lineWidth = 1; crack(g, rnd, 20 + rnd() * 200, 40 + rnd() * 150, 5, 'rgba(40,20,15,.4)');
  };
  const smallTileF = (g, rnd) => {
    smallTile(g, rnd);
    for (let y = 0; y < 256; y += 16) for (let x = 0; x < 256; x += 16) {
      g.fillStyle = 'rgba(255,200,170,.13)'; g.fillRect(x + 1, y + 1, 14, 1); g.fillRect(x + 1, y + 1, 1, 14);   // 磚面上緣與左緣高光
      g.fillStyle = 'rgba(20,8,5,.2)'; g.fillRect(x + 1, y + 14, 14, 1); g.fillRect(x + 14, y + 1, 1, 14);       // 下緣與右緣陰影
      if (rnd() < 0.12) { g.fillStyle = 'rgba(25,10,6,.35)'; g.fillRect(x + 3 + rnd() * 8, y + 3 + rnd() * 8, 2 + rnd() * 3, 2); }   // 缺角
      if (rnd() < 0.06) { g.strokeStyle = 'rgba(25,10,6,.4)'; g.beginPath(); g.moveTo(x + 2, y + 3); g.lineTo(x + 12, y + 12); g.stroke(); }
    }
    for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(40,50,25,.25)'; g.fillRect(Math.floor(rnd() * 16) * 16 + (rnd() < 0.5 ? 0 : 15), rnd() * 256, 1, 2 + rnd() * 3); }   // 縫裡的青苔與髒污
    for (let i = 0; i < 2; i++) { g.fillStyle = 'rgba(15,8,12,.18)'; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 10, 5 + rnd() * 4, rnd() * 3, 0, 7); g.fill(); }   // 油漬
  };

  // ---------- 攤位共用：四根柱子、條紋雨遮、招牌、燈籠 ----------
  const stripes = (P, B, ca, cb, y, depth) => {
    for (let i = 0; i < 6; i++) {
      const c = i % 2 ? cb : ca, x = -0.4 + i * 0.16;
      P(B, 'box', [x, y, 0.02], [0.16, 0.05, depth], 0, c);
      P(B, 'box', [x, y - 0.06, depth / 2 + 0.01], [0.16, 0.09, 0.02], 0, c);          // 前緣垂下的布簾
    }
  };
  const frame = (P, B, counterC) => {
    P(B, 'rbox', [0, 0.14, 0.04], [0.94, 0.28, 0.62], 0, counterC);                    // 櫃台
    P(B, 'box', [0, 0.29, 0.04], [0.98, 0.03, 0.66], 0, CREAM);                         // 檯面
    for (const x of [-0.44, 0.44]) for (const z of [-0.27, 0.33]) P(B, 'cyl', [x, 0.55, z], [0.035, 0.54, 0.035], 0, STEEL_D);
    P(B, 'box', [0, 0.5, -0.29], [0.9, 0.42, 0.03], 0, '#3a2a2c');                      // 後牆
  };
  const lanterns = (P, B, glow) => {
    for (const x of [-0.44, 0.44]) {
      P(B, 'sphere', [x, 0.7, 0.36], [0.1, 0.12, 0.1], 0, '', glow);
      P(B, 'cyl', [x, 0.78, 0.36], [0.05, 0.02, 0.05], 0, GOLD);
    }
  };

  const ARCH = [
    // 0 小吃攤：紅白條紋雨遮、蒸籠、粉紅招牌
    (P, B) => {
      frame(P, B, RED_D);
      stripes(P, B, RED, '#e5dfd2', 0.84, 0.74);
      P(B, 'box', [0, 0.96, 0.33], [0.72, 0.15, 0.04], 0, '', 'amber');                   // 暖光壓克力招牌
      P(B, 'box', [0, 0.96, 0.31], [0.78, 0.19, 0.02], 0, DARK);
      P(B, 'box', [0, 0.42, 0.34], [0.84, 0.22, 0.014], 0, GLASS, 'glass');               // 透明防塵玻璃罩
      for (let i = 0; i < 3; i++) P(B, 'cyl', [0.26, 0.34 + i * 0.1, 0.0], [0.24, 0.09, 0.24], 0, i % 2 ? '#b48b48' : BAMBOO); // 蒸籠
      P(B, 'dome', [0.26, 0.62, 0.0], [0.26, 0.1, 0.26], 0, '#9e783c');
      for (const x of [-0.3, -0.12]) P(B, 'cyl', [x, 0.34, 0.18], [0.12, 0.06, 0.12], 0, '#ebe6dc');  // 碗
      P(B, 'box', [-0.2, 0.48, -0.1], [0.5, 0.14, 0.02], 0, '#3a231c');                   // 後牆價目板
      lanterns(P, B, 'red');
      return 1.04;
    },
    // 1 飲料攤：帆布藍白雨遮、手搖杯、不鏽鋼茶桶
    (P, B) => {
      frame(P, B, '#2e4664');
      stripes(P, B, BLUE, '#e5dfd2', 0.84, 0.74);
      P(B, 'box', [0, 0.96, 0.33], [0.72, 0.15, 0.04], 0, '', 'white');
      P(B, 'box', [0, 0.96, 0.31], [0.78, 0.19, 0.02], 0, DARK);
      P(B, 'box', [0, 0.42, 0.34], [0.84, 0.2, 0.014], 0, GLASS, 'glass');
      for (let i = 0; i < 4; i++) {                                                         // 一排手搖杯
        const c = ['#c89b8e', '#7fa187', '#d2b87c', '#988ca6'][i];
        P(B, 'cyl', [-0.36 + i * 0.12, 0.38, 0.22], [0.09, 0.14, 0.09], 0, c);
        P(B, 'cyl', [-0.36 + i * 0.12, 0.49, 0.22], [0.012, 0.1, 0.012], 0, RED);
      }
      P(B, 'cyl', [0.28, 0.4, -0.08], [0.3, 0.24, 0.3], 0, STEEL);                          // 不鏽鋼茶桶
      P(B, 'cyl', [0.28, 0.5, -0.08], [0.31, 0.04, 0.31], 0, STEEL_D);
      P(B, 'cyl', [0.28, 0.54, -0.08], [0.2, 0.04, 0.2], 0, DARK);
      P(B, 'box', [-0.2, 0.52, -0.26], [0.4, 0.12, 0.02], 0, '#283648');
      lanterns(P, B, 'amber');
      return 1.04;
    },
    // 2 烤物／鹽酥雞攤：不鏽鋼油炸槽、防油玻璃罩、白鐵煙囪
    (P, B) => {
      frame(P, B, '#44302c');
      stripes(P, B, RED_D, '#d9ceb8', 0.84, 0.74);
      P(B, 'box', [0, 0.96, 0.33], [0.72, 0.15, 0.04], 0, '', 'red');
      P(B, 'box', [0, 0.96, 0.31], [0.78, 0.19, 0.02], 0, '#1a1416');
      P(B, 'box', [0, 0.42, 0.34], [0.84, 0.22, 0.014], 0, GLASS, 'glass');
      P(B, 'box', [-0.12, 0.34, 0.1], [0.6, 0.06, 0.32], 0, '#1c181a');                     // 炭烤爐
      P(B, 'box', [-0.12, 0.375, 0.1], [0.54, 0.02, 0.26], 0, '', 'orange');
      for (let i = 0; i < 5; i++) P(B, 'box', [-0.34 + i * 0.1, 0.4, 0.1], [0.025, 0.03, 0.26], 0, '#965c34');
      P(B, 'box', [0.33, 0.4, 0.05], [0.2, 0.2, 0.3], 0, STEEL);                            // 炸鍋
      P(B, 'box', [0.33, 0.51, 0.05], [0.16, 0.02, 0.26], 0, '#b88232');
      P(B, 'cyl', [0.3, 0.78, -0.24], [0.1, 0.46, 0.1], 0, STEEL_D);                        // 白鐵煙囪
      P(B, 'cyl', [0.3, 1.03, -0.24], [0.14, 0.05, 0.14], 0, DARK);
      lanterns(P, B, 'orange');
      return 1.08;
    },
    // 3 射氣球遊戲攤：帆布條紋遮棚、復古木背板、獎品架
    (P, B) => {
      frame(P, B, '#4e3b52');
      stripes(P, B, '#b89444', '#8f3f52', 0.84, 0.74);
      P(B, 'box', [0, 0.96, 0.33], [0.72, 0.15, 0.04], 0, '', 'yellow');
      P(B, 'box', [0, 0.96, 0.31], [0.78, 0.19, 0.02], 0, DARK);
      const cols = ['#a83e38', '#c69e4a', '#48769c', '#508a5e', '#9c4c68'];
      for (let i = 0; i < 6; i++) P(B, 'sphere', [-0.34 + i * 0.136, 0.5 + (i % 2) * 0.13, -0.24], [0.13, 0.15, 0.13], 0, cols[i % 5]);
      P(B, 'box', [0.3, 0.4, 0.12], [0.3, 0.04, 0.26], 0, '#d8cab0');                       // 獎品架
      for (let i = 0; i < 3; i++) P(B, 'sphere', [0.2 + i * 0.1, 0.46, 0.12], [0.09, 0.09, 0.09], 0, ['#c4929a', '#8aa88e', '#cfb87a'][i]);
      for (let i = 0; i < 5; i++) P(B, 'sphere', [-0.36 + i * 0.18, 0.79, 0.37], [0.04, 0.04, 0.04], 0, '', 'amber');   // 鎢絲燈泡串
      lanterns(P, B, 'amber');
      return 1.04;
    }
  ];

  // ---------- 細節層：讓每個攤位更精細（座標是攤位本地座標；檯面高 0.30、前緣 z≈0.36、雨遮 y≈0.84） ----------
  const scallop = (P, B, ca, cb) => {                      // 雨遮前緣的波浪邊、頂脊與兩側滾邊
    for (let i = 0; i < 6; i++) P(B, 'sphere', [-0.4 + i * 0.16, 0.77, 0.4], [0.15, 0.07, 0.03], 0, i % 2 ? cb : ca);
    P(B, 'box', [0, 0.875, 0.02], [0.92, 0.025, 0.05], 0, DARK);
    for (const s of [-1, 1]) P(B, 'box', [s * 0.49, 0.82, 0.02], [0.02, 0.04, 0.76], 0, DARK);
  };
  const bulbs = (P, B) => {                                // 吊燈泡串：電線＋六顆琥珀燈泡
    P(B, 'box', [0, 0.71, 0.43], [0.62, 0.008, 0.008], 0, DARK);
    for (let i = 0; i < 6; i++) P(B, 'sphere', [-0.3 + i * 0.12, 0.68, 0.43], [0.045, 0.055, 0.045], 0, '', 'amber');
  };
  const trimBase = (P, B) => {                             // 底座踢腳、檯面金邊、後牆置物板
    P(B, 'box', [0, 0.02, 0.04], [0.98, 0.04, 0.66], 0, DARK);
    P(B, 'box', [0, 0.29, 0.378], [0.98, 0.02, 0.02], 0, GOLD);
    P(B, 'box', [0, 0.64, -0.25], [0.86, 0.02, 0.07], 0, '#6a4a2e');
  };
  const DETAIL = {
    0: (P, B) => {                                         // 小吃攤：蒸氣、包子、筷筒、醬油、菜單
      scallop(P, B, RED, '#f6f0e4'); bulbs(P, B); trimBase(P, B);
      for (let i = 0; i < 3; i++) P(B, 'sphere', [0.26 + (i - 1) * 0.05, 0.7 + i * 0.045, (i - 1) * 0.04], [0.09 - i * 0.012, 0.07, 0.09 - i * 0.012], 0, '#e9e6df');   // 蒸氣
      for (let i = 0; i < 3; i++) P(B, 'cyl', [0.26, 0.34 + i * 0.1, 0.0], [0.255, 0.012, 0.255], 0, '#8a6a2e');           // 蒸籠竹箍
      P(B, 'cyl', [0.0, 0.31, 0.2], [0.2, 0.012, 0.2], 0, '#f8f4ec');                                                      // 盤子
      for (let i = 0; i < 3; i++) P(B, 'sphere', [-0.05 + i * 0.05, 0.345, 0.2 + (i % 2) * 0.03], [0.06, 0.045, 0.06], 0, '#f3e6c8');   // 包子
      P(B, 'cyl', [0.42, 0.36, 0.22], [0.065, 0.1, 0.065], 0, STEEL_D);                                                   // 筷筒
      for (const d of [-0.012, 0.012]) P(B, 'box', [0.42 + d, 0.43, 0.22], [0.008, 0.1, 0.008], d * 12, '#c9a15a');
      for (const z of [-0.12, -0.02]) { P(B, 'cyl', [-0.43, 0.38, z], [0.06, 0.16, 0.06], 0, '#3a1f14'); P(B, 'cyl', [-0.43, 0.47, z], [0.04, 0.025, 0.04], 0, RED); }   // 醬油瓶
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.2, 0.52 + (1 - i) * 0.04, -0.082], [0.4 - i * 0.06, 0.018, 0.004], 0, '#3a1500');       // 價目表的字
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.35 + i * 0.15, 0.68, -0.27], [0.07, 0.2, 0.01], 0, i % 2 ? GOLD : RED);               // 垂掛紅紙菜單
    },
    1: (P, B) => {                                         // 飲料攤：杯蓋、珍珠、封口機、冰塊、水果
      scallop(P, B, BLUE, '#f6f0e4'); bulbs(P, B); trimBase(P, B);
      for (let i = 0; i < 4; i++) P(B, 'cyl', [-0.36 + i * 0.12, 0.457, 0.22], [0.095, 0.014, 0.095], 0, '#f8f4ec');          // 杯蓋
      P(B, 'cyl', [-0.4, 0.38, -0.12], [0.12, 0.14, 0.12], 0, '#d7c9a8'); P(B, 'cyl', [-0.4, 0.46, -0.12], [0.13, 0.025, 0.13], 0, STEEL_D);   // 珍珠罐
      for (let i = 0; i < 4; i++) P(B, 'sphere', [-0.28 + (i % 2) * 0.04, 0.325, -0.05 + (i >> 1) * 0.04], [0.025, 0.025, 0.025], 0, '#2a1a14');   // 掉出來的珍珠
      for (let i = 0; i < 3; i++) P(B, 'cyl', [0.0, 0.34 + i * 0.05, -0.05], [0.08, 0.06, 0.08], 0, '#f6efe0');              // 疊杯
      P(B, 'box', [0.0, 0.37, -0.22], [0.2, 0.12, 0.14], 0, '#cfd3da'); P(B, 'box', [0.0, 0.37, -0.147], [0.04, 0.02, 0.006], 0, '', 'red');   // 封口機
      for (let i = 0; i < 4; i++) P(B, 'box', [0.2 + (i % 2) * 0.1, 0.585, -0.14 + (i >> 1) * 0.1], [0.04, 0.04, 0.04], 0.4 * i, '#e8f6ff');   // 冰塊
      for (let i = 0; i < 3; i++) P(B, 'sphere', [-0.12 + i * 0.07, 0.325, 0.02], [0.05, 0.03, 0.05], 0, ['#f08a2a', '#7ac04a', '#e5463f'][i]);   // 水果片
      for (const s of [-1, 1]) P(B, 'cyl', [0.28 + s * 0.08, 0.34, 0.07], [0.025, 0.05, 0.025], 0, STEEL);                   // 飲料桶水龍頭
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.2, 0.55 - i * 0.035, -0.246], [0.32 - i * 0.05, 0.012, 0.004], 0, '#5a3a00');          // 菜單的字
    },
    2: (P, B) => {                                         // 烤物攤：串燒頭、辣椒罐、夾子、煙、炸雞、香腸
      scallop(P, B, RED_D, '#e9d6b0'); bulbs(P, B); trimBase(P, B);
      for (let i = 0; i < 5; i++) P(B, 'sphere', [-0.34 + i * 0.1, 0.405, 0.24], [0.045, 0.04, 0.045], 0, i % 2 ? '#c47a3a' : '#a5622f');   // 串燒肉塊
      for (let i = 0; i < 3; i++) { P(B, 'cyl', [-0.38 + i * 0.1, 0.37, -0.2], [0.075, 0.12, 0.075], 0, ['#c2301f', '#d98a1f', '#8a4a20'][i]); P(B, 'cyl', [-0.38 + i * 0.1, 0.44, -0.2], [0.06, 0.02, 0.06], 0, DARK); }   // 調味罐
      for (const s of [-1, 1]) P(B, 'box', [-0.2 + s * 0.02, 0.425, 0.3], [0.015, 0.01, 0.2], s * 0.2, STEEL);                // 夾子
      for (let i = 0; i < 3; i++) P(B, 'sphere', [-0.12 + i * 0.05, 0.52 + i * 0.09, 0.1 - i * 0.03], [0.09 + i * 0.03, 0.07, 0.09 + i * 0.03], 0, '#8a8590');   // 煙
      P(B, 'box', [0.3, 0.32, 0.26], [0.22, 0.04, 0.14], 0, STEEL_D);                                                       // 炸物盤
      for (let i = 0; i < 4; i++) P(B, 'sphere', [0.23 + i * 0.05, 0.36 + (i % 2) * 0.015, 0.26], [0.06, 0.045, 0.06], 0, '#d89a3a');   // 鹽酥雞
      P(B, 'box', [-0.1, 0.7, -0.2], [0.5, 0.012, 0.012], 0, DARK);                                                         // 香腸吊桿
      for (let i = 0; i < 4; i++) P(B, 'cyl', [-0.26 + i * 0.1, 0.62, -0.2], [0.035, 0.14, 0.035], 0, '#9a4034');
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.3 + i * 0.18, 0.385, 0.06], [0.04, 0.01, 0.04], 0, '', 'red');            // 炭火星
    },
    3: (P, B) => {                                         // 遊戲攤：氣球線、飛鏢、玩偶、彩旗、獎號
      scallop(P, B, '#f2c230', '#e0489a'); bulbs(P, B); trimBase(P, B);
      for (let i = 0; i < 6; i++) P(B, 'cyl', [-0.34 + i * 0.136, 0.4 + (i % 2) * 0.13, -0.24], [0.006, 0.1, 0.006], 0, '#f6f0e4');   // 氣球線
      P(B, 'box', [0.0, 0.31, 0.28], [0.22, 0.012, 0.12], 0, '#6a4a2e');                                                    // 飛鏢盤
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.06 + i * 0.06, 0.322, 0.28], [0.012, 0.012, 0.09], 0, ['#e5463f', '#3aa0e8', '#f2c230'][i]);
      for (const [x, c, c2] of [[0.22, '#a8683a', '#c58a56'], [0.38, '#f2b5c6', '#f8d4de']]) {                              // 兩隻玩偶熊
        P(B, 'sphere', [x, 0.5, 0.14], [0.09, 0.09, 0.08], 0, c); P(B, 'sphere', [x, 0.58, 0.14], [0.075, 0.07, 0.07], 0, c2);
        for (const s of [-1, 1]) P(B, 'sphere', [x + s * 0.035, 0.625, 0.14], [0.03, 0.03, 0.025], 0, c);
      }
      P(B, 'box', [-0.38, 0.37, 0.2], [0.12, 0.1, 0.1], 0, '#a02a24'); P(B, 'box', [-0.38, 0.4, 0.253], [0.07, 0.012, 0.006], 0, DARK);   // 票箱
      P(B, 'box', [0, 0.6, 0.43], [0.62, 0.006, 0.006], 0, DARK);                                                           // 彩旗線
      for (let i = 0; i < 5; i++) P(B, 'box', [-0.3 + i * 0.15, 0.55, 0.43], [0.08, 0.09, 0.008], 0, ['#e5463f', '#f2c230', '#3aa0e8', '#4cc16f', '#e0489a'][i]);
      P(B, 'ico', [0, 0.93, 0.02], [0.08, 0.08, 0.08], 0, '', 'yellow');                                                   // 屋頂小星星燈
      for (let i = 0; i < 3; i++) P(B, 'box', [0.2 + i * 0.1, 0.4, 0.258], [0.03, 0.025, 0.004], 0, '', 'white');            // 獎號
    }
  };
  ARCH.forEach((fn, i) => { ARCH[i] = (P, B) => { const h = fn(P, B); if (DETAIL[i]) DETAIL[i](P, B); return h; }; });   // 每個造型都再疊上一層細節


  // ---------- 主牌樓細節：屋瓦列、斗拱、對聯、石獅、台階、燈籠流蘇（約 86 個零件，接在原本牌樓之後） ----------
  const hubFine = (P, B) => {
    const TILE = '#1f5d44';
    for (let i = 0; i < 3; i++) {                                                                  // 台階與兩側石欄
      P(B, 'box', [0, 0.02 + i * 0.02, 0.9 - i * 0.08], [0.56, 0.04 + i * 0.04, 0.12], 0, i % 2 ? '#a89e90' : '#9a5a48');
    }
    for (const s of [-1, 1]) P(B, 'box', [s * 0.32, 0.07, 0.82], [0.06, 0.12, 0.3], 0, '#9a9488');
    for (const s of [-1, 1]) {                                                                     // 前方石獅（底座＋身＋頭＋鬃毛＋繡球）
      const x = s * 0.62;
      P(B, 'box', [x, 0.07, 0.66], [0.2, 0.14, 0.22], 0, '#8c867a');
      P(B, 'sphere', [x, 0.2, 0.66], [0.14, 0.13, 0.18], 0, '#b4aea0');
      P(B, 'sphere', [x, 0.3, 0.72], [0.1, 0.1, 0.1], 0, '#a8a294');
      P(B, 'sphere', [x, 0.3, 0.68], [0.14, 0.13, 0.1], 0, '#8c8678');
      P(B, 'sphere', [x - s * 0.06, 0.15, 0.78], [0.05, 0.05, 0.05], 0, '#9a9488');
    }
    for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) {
      P(B, 'box', [x, 0.945, z], [0.2, 0.04, 0.2], 0, GOLD);                                       // 斗拱
      P(B, 'box', [x, 0.91, z], [0.14, 0.03, 0.14], 0, RED_D);
      P(B, 'cyl', [x, 0.34, z], [0.115, 0.025, 0.115], 0, GOLD);                                   // 柱身金箍
    }
    for (const x of [-0.4, 0.4]) { P(B, 'box', [x, 0.52, 0.465], [0.08, 0.46, 0.012], 0, '#a01e18'); P(B, 'box', [x, 0.52, 0.472], [0.03, 0.38, 0.006], 0, GOLD); }   // 對聯
    for (let i = 0; i < 5; i++) P(B, 'sphere', [-0.4 + i * 0.2, 0.98, 0.505], [0.05, 0.05, 0.03], 0, GOLD);   // 橫樑金釘
    for (const x of [-0.3, 0, 0.3]) P(B, 'box', [x, 0.88, 0.45], [0.2, 0.05, 0.015], 0, GOLD);                // 楣板雕花
    P(B, 'box', [0, 0.87, 0.445], [0.68, 0.02, 0.02], 0, GOLD); P(B, 'box', [0, 0.69, 0.445], [0.68, 0.02, 0.02], 0, GOLD);   // 牌匾金框
    for (const s of [-1, 1]) P(B, 'box', [s * 0.33, 0.78, 0.445], [0.02, 0.18, 0.02], 0, GOLD);
    for (let i = 0; i < 3; i++) P(B, 'box', [-0.18 + i * 0.18, 0.78, 0.447], [0.1, 0.08, 0.004], 0, DARK);      // 匾上的字
    P(B, 'box', [0, 1.03, 0.575], [1.16, 0.04, 0.035], 0, TILE); P(B, 'box', [0, 1.03, -0.575], [1.16, 0.04, 0.035], 0, TILE);   // 簷口瓦條
    for (const s of [-1, 1]) P(B, 'box', [s * 0.575, 1.03, 0], [0.035, 0.04, 1.16], 0, TILE);
    for (let i = 0; i < 7; i++) P(B, 'sphere', [-0.45 + i * 0.15, 1.03, 0.6], [0.05, 0.05, 0.025], 0, GOLD);   // 瓦當
    for (const [t, z0] of [[0.2, 1], [0.45, 1], [0.7, 1]]) {                                                    // 前後坡瓦列
      for (const s of [-1, 1]) P(B, 'box', [0, 1.02 + t * 0.3, s * (0.56 * (1 - t) + 0.02)], [1.12 * (1 - t), 0.014, 0.025], 0, TILE);
    }
    for (const s of [-1, 1]) P(B, 'sphere', [s * 0.2, 1.37, 0], [0.06, 0.1, 0.06], 0, GOLD);                   // 屋脊翹角
    P(B, 'sphere', [0, 1.4, 0], [0.08, 0.08, 0.08], 0, GOLD);                                                  // 寶頂
    for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) {                                                 // 轉角燈籠的流蘇
      P(B, 'cyl', [x * 1.05, 0.92, z * 1.05], [0.07, 0.02, 0.07], 0, GOLD);
      P(B, 'cyl', [x * 1.05, 0.72, z * 1.05], [0.015, 0.1, 0.015], 0, GOLD);
      P(B, 'sphere', [x * 1.05, 0.65, z * 1.05], [0.04, 0.05, 0.04], 0, RED);
    }
    for (let i = 0; i < 3; i++) {                                                                               // 燈籠塔的骨架環與下緣
      const s = 0.4 - i * 0.07, y = 1.55 + i * 0.26;
      P(B, 'cyl', [0, y, 0], [s * 1.02, 0.012, s * 1.02], 0, DARK);
      P(B, 'cyl', [0, y - s * 0.42, 0], [s * 0.5, 0.02, s * 0.5], 0, GOLD);
    }
    P(B, 'cyl', [0, 0.123, 0], [1.3, 0.006, 1.3], 0, GOLD); P(B, 'cyl', [0, 0.126, 0], [1.0, 0.006, 1.0], 0, '#6e3a2e');   // 地面圓形紋樣
  };

  // ---------- 區域中央：牌樓小亭＋燈籠串 ----------
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.05, 0], [1.15, 0.1, 1.15], 0, BRICK);
    P(B, 'cyl', [0, 0.03, 0], [1.2, 0.05, 1.2], 0, '', 'amber');
    for (const x of [-0.42, 0.42]) {
      P(B, 'cyl', [x, 0.52, 0.1], [0.11, 0.84, 0.11], 0, RED);                              // 紅柱
      P(B, 'cyl', [x, 0.12, 0.1], [0.17, 0.08, 0.17], 0, GOLD);
    }
    P(B, 'box', [0, 0.92, 0.1], [1.04, 0.1, 0.16], 0, RED_D);                               // 橫樑
    P(B, 'box', [0, 0.82, 0.1], [0.9, 0.05, 0.12], 0, GOLD);
    P(B, 'hip', [0, 1.08, 0.1], [1.2, 0.2, 0.5], 0, '#2f7d5b');                             // 琉璃瓦屋頂
    P(B, 'box', [0, 1.19, 0.1], [0.5, 0.04, 0.08], 0, GOLD);
    P(B, 'box', [0, 0.7, 0.17], [0.54, 0.16, 0.03], 0, '', 'yellow');                       // 牌匾
    P(B, 'box', [0, 0.7, 0.155], [0.6, 0.2, 0.02], 0, DARK);
    for (let i = 0; i < 4; i++) P(B, 'sphere', [-0.36 + i * 0.24, 0.6, 0.2], [0.11, 0.13, 0.11], 0, '', i % 2 ? 'orange' : 'red');   // 燈籠串
    P(B, 'cyl', [0, 0.36, -0.15], [0.07, 0.5, 0.07], 0, DARK);                              // 後方的大燈籠柱
    P(B, 'sphere', [0, 0.72, -0.15], [0.3, 0.34, 0.3], 0, '', 'red');
    P(B, 'cyl', [0, 0.9, -0.15], [0.14, 0.04, 0.14], 0, GOLD);
    // ---- 細節：屋瓦列、瓦當、斗拱、對聯、石獅、燈籠流蘇 ----
    P(B, 'box', [0, 0.995, 0.36], [1.22, 0.025, 0.025], 0, '#1f5d44');                      // 簷口瓦條
    for (const [t, k] of [[0.3, 0], [0.6, 1]]) P(B, 'box', [0, 0.98 + t * 0.2, 0.1 + 0.25 * (1 - t) + 0.012], [1.2 * (1 - t), 0.012, 0.02], 0, '#1f5d44');   // 前坡瓦列
    for (let i = 0; i < 5; i++) P(B, 'sphere', [-0.4 + i * 0.2, 0.995, 0.375], [0.045, 0.045, 0.02], 0, GOLD);   // 瓦當
    for (const s of [-1, 1]) P(B, 'sphere', [s * 0.24, 1.22, 0.1], [0.05, 0.08, 0.05], 0, GOLD);              // 屋脊兩端翹角
    for (const x of [-0.42, 0.42]) {
      P(B, 'box', [x, 0.865, 0.1], [0.18, 0.035, 0.18], 0, GOLD); P(B, 'box', [x, 0.835, 0.1], [0.13, 0.03, 0.13], 0, RED_D);   // 斗拱
      P(B, 'box', [x, 0.5, 0.17], [0.06, 0.4, 0.01], 0, '#a01e18'); P(B, 'box', [x, 0.5, 0.176], [0.02, 0.34, 0.006], 0, GOLD);   // 對聯
    }
    for (let i = 0; i < 5; i++) P(B, 'sphere', [-0.4 + i * 0.2, 0.92, 0.185], [0.035, 0.035, 0.02], 0, GOLD);    // 橫樑金釘
    P(B, 'box', [0, 0.79, 0.178], [0.6, 0.015, 0.012], 0, GOLD); P(B, 'box', [0, 0.61, 0.178], [0.6, 0.015, 0.012], 0, GOLD);   // 牌匾金框
    for (const s of [-1, 1]) P(B, 'box', [s * 0.3, 0.7, 0.178], [0.015, 0.18, 0.012], 0, GOLD);
    for (let i = 0; i < 3; i++) P(B, 'box', [-0.15 + i * 0.15, 0.7, 0.18], [0.09, 0.08, 0.004], 0, DARK);          // 匾上的字
    P(B, 'box', [0, 0.66, 0.2], [0.86, 0.01, 0.01], 0, DARK);                                                    // 燈籠串吊線
    for (let i = 0; i < 4; i++) P(B, 'cyl', [-0.36 + i * 0.24, 0.5, 0.2], [0.012, 0.08, 0.012], 0, GOLD);        // 流蘇
    for (const s of [-1, 1]) {                                                                                   // 前方石獅
      P(B, 'box', [s * 0.5, 0.05, 0.36], [0.13, 0.1, 0.14], 0, '#9a9488');
      P(B, 'sphere', [s * 0.5, 0.15, 0.36], [0.09, 0.08, 0.11], 0, '#b4aea0');
      P(B, 'sphere', [s * 0.5, 0.21, 0.41], [0.07, 0.07, 0.07], 0, '#8c8678');
    }
    P(B, 'box', [0, 0.03, 0.62], [0.5, 0.05, 0.14], 0, '#9a5a48');                                               // 門前台階
    P(B, 'cyl', [0, 0.72, -0.15], [0.31, 0.012, 0.31], 0, DARK);                                                 // 後燈籠的骨架環與流蘇
    P(B, 'cyl', [0, 0.5, -0.15], [0.014, 0.1, 0.014], 0, GOLD); P(B, 'sphere', [0, 0.44, -0.15], [0.045, 0.05, 0.045], 0, RED);
  };

  // ---------- GLB 家具輔助：依目標尺寸 [w,h,d]（模型原生軸向）縮放後放置；沒載入或出錯回傳 false，呼叫端改畫方塊 ----------
  const gfit = (P, base, name, p, want, rot, tint) => {
    try {
      const sz = P.glb && P.glbSize && P.glbSize(name); if (!sz) return false;
      return !!P.glb(base, name, p, [want[0] / sz[0], want[1] / sz[1], want[2] / sz[2]], rot || 0, tint);
    } catch (e) { return false; }
  };

  // ---------- 島緣裝飾：燈籠柱、塑膠桌椅、冰桶 ----------
  const decorate = (P, isl, rnd, idx, isHub, H) => {
    const { TOP } = H, S = H.SHAPE, hx = S.hx, hz = S.hz, rx = S.rx;
    const lamp = (lx, lz, c, glowSmall) => {                                                       // 紅燈籠柱
      P(null, 'cyl', [lx, TOP + 0.03, lz], [0.1, 0.06, 0.1], 0, DARK);
      P(null, 'cyl', [lx, TOP + 0.3, lz], [0.035, 0.56, 0.035], 0, DARK);
      P(null, 'sphere', [lx, TOP + 0.62, lz], [0.17, 0.2, 0.17], 0, '', c);
      P(null, 'cyl', [lx, TOP + 0.74, lz], [0.07, 0.03, 0.07], 0, GOLD);
      H.nightGlow('#ff5a30', 0.4, 0.3, new H.THREE.Vector3(lx, TOP + 0.62, lz), isl);
      if (glowSmall) H.nightGlow('#ff7a3a', 0.7, 0.14, new H.THREE.Vector3(lx, TOP + 0.012, lz), isl, true);
    };
    let n = 0;
    for (const sx of [-1, 1]) for (let z = -hz + 0.35; z <= hz - 0.3; z += 0.95, n++) lamp(sx * (hx - 0.2), z, n % 2 ? 'orange' : 'red', n % 2 === 0);   // 沿兩側邊
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {                                          // 前後兩端的牌樓小柱
      const px = sx * 0.95, pz = sz * (hz - 0.22);
      P(null, 'cyl', [px, TOP + 0.4, pz], [0.1, 0.8, 0.1], 0, RED);
      P(null, 'cyl', [px, TOP + 0.04, pz], [0.16, 0.08, 0.16], 0, GOLD);
      P(null, 'sphere', [px, TOP + 0.9, pz], [0.14, 0.16, 0.14], 0, '', 'red');
    }
    for (const sz of [-1]) {                                                                       // 只有後方有橫樑，前方不擋視線
      const pz = sz * (hz - 0.22);
      P(null, 'box', [0, TOP + 0.82, pz], [2.0, 0.08, 0.12], 0, RED_D);
      P(null, 'box', [0, TOP + 0.9, pz + sz * 0.01], [0.9, 0.12, 0.04], 0, '', 'yellow');
    }
    for (let k = 0; k < 4; k++) {                                                                  // 步道外側：台灣折疊圓桌＋紅藍塑膠板凳與保冷冰桶
      const ex = [1.4, -1.1, -1.45, -1.0][k], ez = Math.max(-hz + 0.55, Math.min(hz - 0.55, [-2.15, 1.95, -0.35, -2.3][k]));
      if (k % 2 === 0 || isHub) {
        if (isHub && k === 1) continue;
        const stoolCol = ['#395c84', '#9c3128', '#c29944'];
        P(null, 'cyl', [ex, TOP + 0.34, ez], [0.42, 0.025, 0.42], 0, '#c8c4bc');                   // 不鏽鋼折疊圓桌
        for (const [dx, dz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) P(null, 'cyl', [ex + dx, TOP + 0.165, ez + dz], [0.018, 0.33, 0.018], 0, STEEL_D);
        for (const s of [-1, 1]) {
          const sc = stoolCol[(idx + k + (s > 0 ? 1 : 0)) % 3];
          P(null, 'box', [ex, TOP + 0.18, ez + s * 0.34], [0.18, 0.025, 0.18], 0, sc);
          for (const [ox, oz] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]]) P(null, 'box', [ex + ox, TOP + 0.09, ez + s * 0.34 + oz], [0.02, 0.18, 0.02], 0, sc);
        }
        P(null, 'cyl', [ex + 0.05, TOP + 0.385, ez - 0.03], [0.075, 0.07, 0.075], 0, '#ece8de');
      } else {
        P(null, 'box', [ex, TOP + 0.14, ez], [0.34, 0.28, 0.24], 0, '#365880');                    // 保冷箱冰桶
        P(null, 'box', [ex, TOP + 0.295, ez], [0.36, 0.035, 0.26], 0, '#e8e4dc');
      }
    }
    // ---- 各角色工作站的家具（位置要和 crew.stations 對得上）----
    const sx = rx - 0.18, fx = rx + 0.15, zf = S.rz - 0.36, zb = -(S.rz - 0.21);
    // PM 公告板（左側，面向 -x）
    for (const dz of [-0.24, 0.24]) P(null, 'cyl', [-fx - 0.02, TOP + 0.3, 0.95 + dz], [0.04, 0.6, 0.04], 0, DARK);
    P(null, 'box', [-fx - 0.02, TOP + 0.5, 0.95], [0.05, 0.42, 0.6], 0, '#f0e2c0');
    P(null, 'box', [-fx + 0.01, TOP + 0.55, 0.95], [0.02, 0.1, 0.46], 0, '', 'yellow');
    P(null, 'cone', [-fx - 0.05, TOP + 0.14, 0.62], [0.12, 0.28, 0.12], 0, '#ff7a1a');                   // 三角錐
    // SA 記帳小桌＋算盤＋錢箱（右側，面向 +x）
    P(null, 'rbox', [fx, TOP + 0.16, -1.1], [0.4, 0.32, 0.6], 0, '#7a4a2a');
    P(null, 'box', [fx, TOP + 0.34, -1.1], [0.46, 0.04, 0.66], 0, CREAM);
    P(null, 'box', [fx - 0.06, TOP + 0.39, -1.0], [0.14, 0.04, 0.26], 0, '#5a3a22');                    // 算盤
    for (let i = 0; i < 3; i++) P(null, 'sphere', [fx - 0.06, TOP + 0.43, -1.08 + i * 0.08], [0.04, 0.04, 0.04], 0, '#e5463f');
    P(null, 'box', [fx + 0.06, TOP + 0.4, -1.28], [0.16, 0.1, 0.18], 0, '#2f7a4a');                     // 錢箱
    P(null, 'box', [fx + 0.06, TOP + 0.46, -1.28], [0.1, 0.02, 0.12], 0, '', 'green');
    // 收音機朝向記帳員，避開算盤，底面完整落在桌上。
    P(null, 'box', [fx + 0.13, TOP + 0.42, -0.94], [0.08, 0.13, 0.2], 0, DARK);
    P(null, 'cyl', [fx + 0.13, TOP + 0.56, -0.88], [0.008, 0.16, 0.008], 0, STEEL);
    if (isHub) for (const px of [-1.12, 1.12]) {
      P(null, 'cyl', [px, TOP + 0.1, hz - 0.4], [0.18, 0.2, 0.18], 0, '#78483c');
      for (let l = 0; l < 4; l++) P(null, 'ico', [px + (l % 2 - 0.5) * 0.08, TOP + 0.28 + (l > 1 ? 0.08 : 0), hz - 0.4 + ((l >> 1) - 0.5) * 0.08], [0.15, 0.17, 0.15], l, ['#3b6634', '#4d7a3d', '#2f5629'][l % 3]);
    }
    // RD 炸鍋（前端）
    P(null, 'box', [-0.55, TOP + 0.17, zf + 0.35], [0.56, 0.34, 0.34], 0, STEEL);
    for (const dx of [-0.13, 0.13]) {
      P(null, 'cyl', [-0.55 + dx, TOP + 0.37, zf + 0.35], [0.2, 0.08, 0.2], 0, DARK);
      P(null, 'cyl', [-0.55 + dx, TOP + 0.415, zf + 0.35], [0.16, 0.01, 0.16], 0, '#b87f2c');
    }
    P(null, 'box', [-0.55, TOP + 0.5, zf + 0.5], [0.5, 0.2, 0.04], 0, RED_D);
    // UX 街口看板（後端招牌下）
    P(null, 'box', [0, TOP + 0.3, zb - 0.28], [0.56, 0.6, 0.05], 0, DARK);
    P(null, 'box', [0, TOP + 0.32, zb - 0.25], [0.46, 0.46, 0.016], 0, '', 'amber');
    P(null, 'box', [0.4, TOP + 0.22, zb - 0.15], [0.18, 0.44, 0.18], 0, '#2e2d31');
    P(null, 'cyl', [0.4, TOP + 0.28, zb - 0.05], [0.1, 0.02, 0.1], 0, STEEL_D);
    // UI 畫架＋顏料桶（左側）
    for (const dz of [-0.17, 0.17]) P(null, 'cyl', [-fx - 0.02, TOP + 0.3, -1.85 + dz], [0.03, 0.6, 0.03], 0, '#8b5e3c');
    P(null, 'box', [-fx - 0.03, TOP + 0.45, -1.85], [0.04, 0.42, 0.42], 0, '#f6ead2');
    P(null, 'box', [-fx, TOP + 0.45, -1.85], [0.02, 0.2, 0.26], 0, '', 'cyan');
    for (const [c, dz] of [['#e5463f', 0.3], ['#f2c230', 0.5]]) P(null, 'cyl', [-fx + 0.02, TOP + 0.08, -1.85 + dz], [0.13, 0.16, 0.13], 0, c);
    // WM 配電箱＋延長線（右側）
    P(null, 'box', [fx, TOP + 0.28, 0.9], [0.2, 0.56, 0.36], 0, '#7d858f');
    P(null, 'box', [fx - 0.11, TOP + 0.4, 0.9], [0.02, 0.08, 0.08], 0, '', 'red');
    P(null, 'box', [fx - 0.35, TOP + 0.01, 0.9], [0.5, 0.015, 0.04], 0, '#e8a020');
    P(null, 'box', [fx - 0.2, TOP + 0.03, 0.7], [0.18, 0.04, 0.06], 0, '#f6ead2');
    // MKT 直播腳架＋手機＋補光環（前端右側，面向 -z 的人）
    P(null, 'cyl', [sx, TOP + 0.3, zf + 0.35], [0.03, 0.6, 0.03], 0, DARK);
    P(null, 'cyl', [sx, TOP + 0.03, zf + 0.35], [0.26, 0.04, 0.26], 0, DARK);
    P(null, 'box', [sx, TOP + 0.66, zf + 0.35], [0.1, 0.18, 0.02], 0, '', 'white');
    P(null, 'torus', [sx, TOP + 0.66, zf + 0.33], [0.26, 0.26, 0.08], Math.PI, '', 'pink');
    // ---- 細節：燈泡串、垃圾桶、立牌、腳踏車與機車、木箱、彩旗、地面積水與人孔蓋 ----
    for (const s of [-1, 1]) for (let z = -hz + 0.35; z + 0.95 <= hz - 0.3 + 1e-6; z += 0.95) {          // 兩根燈籠柱之間的燈泡串
      const lx = s * (hx - 0.2), zm = z + 0.475;
      P(null, 'box', [lx, TOP + 0.7, zm], [0.012, 0.012, 0.95], 0, DARK);
      for (const d of [-0.2, 0.2]) P(null, 'sphere', [lx, TOP + 0.66, zm + d], [0.05, 0.06, 0.05], 0, '', 'amber');
    }
    const bin = (bx, bz, c) => {                                                                          // 不鏽鋼與烤漆分類垃圾桶
      P(null, 'cyl', [bx, TOP + 0.14, bz], [0.2, 0.28, 0.2], 0, c);
      P(null, 'cyl', [bx, TOP + 0.295, bz], [0.22, 0.03, 0.22], 0, DARK);
      P(null, 'box', [bx, TOP + 0.2, bz + 0.1], [0.1, 0.12, 0.012], 0, '#e8e4dc');
    };
    bin(-(hx - 0.22), -hz + 2.25, '#3a6a52'); bin(hx - 0.22, -hz + 1.3, '#4a5a6a');
    const board = (bx, bz, rot, g) => {                                                                   // 站立式菜單立牌
      for (const d of [-0.14, 0.14]) P(null, 'cyl', [bx + d * Math.cos(rot), TOP + 0.2, bz - d * Math.sin(rot)], [0.025, 0.4, 0.025], 0, DARK);
      P(null, 'box', [bx, TOP + 0.5, bz], [0.36, 0.34, 0.03], rot, DARK);
      P(null, 'box', [bx + 0.017 * Math.sin(rot), TOP + 0.56, bz + 0.017 * Math.cos(rot)], [0.28, 0.07, 0.01], rot, '', g);
      P(null, 'box', [bx + 0.017 * Math.sin(rot), TOP + 0.45, bz + 0.017 * Math.cos(rot)], [0.22, 0.03, 0.01], rot, '#f6ead2');
    };
    board(0.55, hz - 0.45, 0, 'yellow'); board(-1.15, hz - 0.45, 0.25, 'pink');
    { const bx = -(hx - 0.3), bz = -hz + 1.2;                                                             // 腳踏車
      for (const d of [-0.2, 0.2]) P(null, 'torus', [bx, TOP + 0.13, bz + d], [0.26, 0.26, 0.04], Math.PI / 2, '#2a2a2e');
      P(null, 'box', [bx, TOP + 0.2, bz], [0.025, 0.025, 0.4], 0, '#e5463f');
      P(null, 'box', [bx, TOP + 0.32, bz - 0.12], [0.05, 0.02, 0.1], 0, DARK);
      P(null, 'cyl', [bx, TOP + 0.26, bz + 0.2], [0.015, 0.14, 0.015], 0, STEEL_D);
      P(null, 'box', [bx, TOP + 0.33, bz + 0.2], [0.18, 0.015, 0.015], 0, STEEL_D);
      P(null, 'box', [bx, TOP + 0.28, bz + 0.28], [0.14, 0.08, 0.1], 0, STEEL);
    }
    { const bx = hx - 0.3, bz = -0.25;                                                                    // 小綿羊機車
      for (const d of [-0.2, 0.2]) P(null, 'torus', [bx, TOP + 0.09, bz + d], [0.18, 0.18, 0.05], Math.PI / 2, '#222226');
      P(null, 'box', [bx, TOP + 0.13, bz], [0.12, 0.04, 0.3], 0, '#2f7a4a');
      P(null, 'box', [bx, TOP + 0.2, bz + 0.18], [0.12, 0.2, 0.04], 0, '#2f7a4a');
      P(null, 'box', [bx, TOP + 0.22, bz - 0.1], [0.11, 0.06, 0.2], 0, '#1a1a1e');
      P(null, 'cyl', [bx, TOP + 0.27, bz + 0.2], [0.02, 0.2, 0.02], 0, DARK);
      P(null, 'box', [bx, TOP + 0.37, bz + 0.2], [0.26, 0.02, 0.02], 0, DARK);
      P(null, 'sphere', [bx, TOP + 0.33, bz + 0.24], [0.06, 0.05, 0.05], 0, '', 'amber');
    }
    { const bx = hx - 0.28, bz = hz - 0.5;                                                                // 疊起來的木箱
      P(null, 'box', [bx, TOP + 0.1, bz], [0.3, 0.2, 0.24], 0, '#a4753f');
      P(null, 'box', [bx - 0.04, TOP + 0.3, bz], [0.26, 0.2, 0.22], 0.3, '#946a38');
      for (const y of [0.06, 0.14]) P(null, 'box', [bx, TOP + y, bz + 0.121], [0.28, 0.02, 0.004], 0, '#6a4a22');
      for (const d of [-0.1, 0.1]) P(null, 'sphere', [bx + d, TOP + 0.22, bz], [0.07, 0.05, 0.07], 0, '#e5463f');
    }
    { const bz = -(hz - 0.22) + 0.07;                                                                     // 後方橫樑下的彩旗
      P(null, 'box', [0, TOP + 0.76, bz], [1.8, 0.008, 0.008], 0, DARK);
      for (let i = 0; i < 7; i++) P(null, 'box', [-0.85 + i * 0.283, TOP + 0.71, bz], [0.12, 0.1, 0.008], 0, ['#e5463f', '#f2c230', '#3aa0e8', '#4cc16f', '#e0489a'][i % 5]);
    }
    for (const [px, pz] of [[0.35, 0.3], [-0.4, -0.7]]) {                                                 // 濕潤路面暗色水漬
      P(null, 'cyl', [px, TOP + 0.004, pz], [0.46, 0.003, 0.32], 0, '#2a282c');
    }
    P(null, 'cyl', [0.1, TOP + 0.007, -0.1], [0.34, 0.012, 0.34], 0, '#4a4a50');                          // 人孔蓋
    P(null, 'cyl', [0.1, TOP + 0.014, -0.1], [0.26, 0.004, 0.26], 0, '#5a5a62');
  };

  // ---------- 空格子：還沒有系統的區域也鋪地板、放擺設，不留整塊空色塊 ----------
  const assemble = (P, ctx, H) => {
    const { TOP, mulberry32 } = H;
    for (const c of ctx.emptyCells) {
      const { x, z } = c, rnd = mulberry32(Math.round(x * 13 + z * 7) + 5);
      if (ctx.addFloor) ctx.addFloor(x, z, false);
      const at = (kind, px, py, pz, s, rot, col, glow) => P(null, kind, [x + px, TOP + py, z + pz], s, rot, col, glow);
      for (const [tx, tz] of [[-0.85, -0.75], [0.85, -0.75], [-0.85, 0.75], [0.85, 0.75]]) {
        at('cyl', tx, 0.18, tz, [0.05, 0.36, 0.05], 0, '#8d9299'); at('cyl', tx, 0.37, tz, [0.7, 0.025, 0.7], 0, '#d3d7db');   // 不鏽鋼圓桌
        at('cyl', tx - 0.12, 0.405, tz, [0.17, 0.05, 0.17], 0, '#f3efe6'); at('cyl', tx - 0.12, 0.432, tz, [0.13, 0.008, 0.13], 0, '#c0642c');
        at('cyl', tx + 0.14, 0.42, tz + 0.08, [0.06, 0.08, 0.06], 0, '#e9b23c'); at('box', tx + 0.05, 0.387, tz - 0.16, [0.2, 0.01, 0.015], 0.4, '#7a4b2a');
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + 0.6, sx = tx + Math.cos(a) * 0.52, sz = tz + Math.sin(a) * 0.52;
          at('cyl', sx, 0.1, sz, [0.16, 0.2, 0.16], 0, k % 2 ? '#a83a30' : '#33608f'); at('cyl', sx, 0.21, sz, [0.22, 0.03, 0.22], 0, k % 2 ? '#c9483c' : '#4176ab');
        }
      }
      for (const s of [-1, 1]) for (const t of [-1, 1]) at('cyl', s * 1.55, 0.7, t * 1.55, [0.05, 1.4, 0.05], 0, '#4b3627');
      for (const t of [-1, 0, 1]) {                                                                           // 三排燈籠
        at('box', 0, 1.38, t * 1.5, [3.1, 0.012, 0.012], 0, '#2a2422');
        for (let k = 0; k < 6; k++) at('sphere', -1.25 + k * 0.5, 1.27, t * 1.5, [0.16, 0.19, 0.16], 0, '', k % 2 ? 'orange' : 'red');
      }
      for (const s of [-1, 1]) at('box', s * 1.55, 1.38, 0, [0.012, 0.012, 3.1], 0, '#2a2422');
      at('box', 0, 0.01, 0, [0.5, 0.012, 2.6], 0, '#7d4a3a');
    }
  };

  // ---------- 城市外圍：台灣街屋、霓虹招牌、燈籠串與電線桿 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H, M = (x, y, z, rot) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(1, 1, 1));
    const WALL = ['#b9b3a4', '#9fa8a0', '#c7b79a', '#8f9aa3', '#a8a090', '#b8a08c'];
    const NEON = ['pink', 'cyan', 'yellow', 'pink', 'orange'];
    const N = 20;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + (rnd() - 0.5) * 0.05, r = 56 + rnd() * 9;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      const w = 9 + rnd() * 3, d = 8, F = 3 + Math.floor(rnd() * 3), h = 3.4 + F * 3, B = M(x, 0, z, face), zf = d / 2;
      P(B, 'box', [0, h / 2, 0], [w, h, d], 0, WALL[i % WALL.length]);
      P(B, 'box', [0, h + 0.25, 0], [w + 0.3, 0.5, d + 0.3], 0, '#7a7570');                  // 女兒牆
      P(B, 'box', [0, 1.7, zf + 0.06], [w * 0.92, 3.1, 0.12], 0, '#231c20');                 // 一樓店面
      P(B, 'box', [0, 3.1, zf + 0.14], [w * 0.8, 0.35, 0.1], 0, '', rnd() < 0.5 ? 'amber' : 'yellow');
      const cols = w > 10.5 ? 3 : 2;
      for (let f = 0; f < F; f++) {
        const y = 3.4 + (f + 0.5) * 3;
        P(B, 'box', [0, y, zf + 0.05], [w * 0.92, 1.5, 0.1], 0, '#2b2d33');                  // 鐵窗帶
        P(B, 'box', [0, y - 0.8, zf + 0.2], [w * 0.95, 0.12, 0.4], 0, '#9a9690');            // 陽台邊
        for (let c = 0; c < cols; c++) {
          if (rnd() < 0.3) continue;
          P(B, 'box', [(c + 0.5) / cols * w * 0.8 - w * 0.4, y, zf + 0.12], [w * 0.8 / cols * 0.6, 1.0, 0.08], 0, '', rnd() < 0.7 ? 'amber' : 'yellow');
        }
      }
      for (let k = 0; k < 2; k++) P(B, 'box', [(rnd() - 0.5) * w * 0.7, 3.4 + (1 + Math.floor(rnd() * Math.max(1, F - 1))) * 3 - 0.9, zf + 0.5], [1.2, 0.75, 0.7], 0, '#d8d8d4');   // 冷氣機箱
      P(B, 'box', [w / 2 - 0.5, 6 + rnd() * 2, zf + 0.9], [0.5, 3.4, 0.3], 0, '', NEON[i % NEON.length]);  // 直立霓虹招牌
      P(B, 'box', [0, 3.9, zf + 0.5], [w * 0.5, 0.8, 0.2], 0, '', NEON[(i + 2) % NEON.length]);          // 橫式招牌
      P(B, 'cyl', [w * 0.22, h + 1.5, 0], [1.8, 2.0, 1.8], 0, '#7d8790');                    // 頂樓水塔
      P(B, 'box', [w * 0.22, h + 0.7, 0], [1.4, 0.8, 1.4], 0, '#3a3a40');
    }
    for (let i = 0; i < 8; i++) {                                                            // 燈籠串與電線桿
      const a = i / 8 * Math.PI * 2 + 0.2, r = 48, a2 = (i + 1) / 8 * Math.PI * 2 + 0.2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      P(null, 'cyl', [x, 3.6, z], [0.28, 7.2, 0.28], 0, '#5a5a5e');
      P(null, 'box', [x, 6.6, z], [0.2, 0.2, 1.8], 0, '#4a4a4e', false);
      P(null, 'cyl', [x + 0.5, 5.5, z], [0.7, 0.9, 0.7], 0, '#7d858f');
      for (let k = 1; k <= 5; k++) {
        const t = k / 6, aa = a + (a2 - a) * t, sag = Math.sin(t * Math.PI) * 1.4;
        P(null, 'sphere', [Math.cos(aa) * r, 6.2 - sag, Math.sin(aa) * r], [0.7, 0.9, 0.7], 0, '', k % 2 ? 'red' : 'orange');
      }
    }
  };

  // ---------- 主機：炸物油炸鍋（黃燈冒煙、紅燈著火） ----------
  const server = (rack, h) => {
    const { THREE, mat, mesh, BOX, CYL, SPH_LO } = h;
    rack.add(mesh(BOX, mat(DARK), [0, 0.03, 0], [0.5, 0.06, 0.38]));
    rack.add(mesh(BOX, mat(STEEL, { metalness: 0.5, roughness: 0.4 }), [0, 0.22, 0], [0.44, 0.3, 0.32]));        // 不鏽鋼櫃身
    rack.add(mesh(BOX, mat(STEEL_D, { metalness: 0.5 }), [0, 0.38, 0], [0.46, 0.04, 0.34]));
    for (const x of [-0.1, 0.1]) {
      rack.add(mesh(CYL, mat('#2a2022'), [x, 0.43, 0.02], [0.17, 0.07, 0.17]));                                   // 油鍋
      rack.add(mesh(CYL, new THREE.MeshBasicMaterial({ color: '#ffb23a' }), [x, 0.468, 0.02], [0.14, 0.008, 0.14], [0, 0, 0], false));   // 熱油面
      rack.add(mesh(BOX, mat('#1a1416'), [x, 0.5, 0.15], [0.02, 0.02, 0.1], [0, 0, 0], false));                     // 油炸籃握把
    }
    rack.add(mesh(BOX, mat(RED_D), [0, 0.6, -0.12], [0.44, 0.1, 0.08]));                                           // 抽油煙機罩
    rack.add(mesh(CYL, mat(STEEL, { metalness: 0.3 }), [0, 0.75, -0.12], [0.07, 0.24, 0.07]));
    const leds = [];
    for (let k = 0; k < 3; k++) { const led = mesh(BOX, h.ledMat, [-0.12 + k * 0.12, 0.2, 0.162], [0.05, 0.035, 0.01], [0, 0, 0], false); rack.add(led); leds.push(led); }
    const tip = mesh(SPH_LO, h.ledMat, [0, 0.89, -0.12], [0.025, 0.025, 0.025], [0, 0, 0], false);
    rack.add(tip);
    return { leds, tip, fan: null, smokeY: 0.9, fireY: 0.5 };
  };

  // ---------- AI 員工：紙燈籠無人機 ----------
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, geo, BOX, CYL, SPH, SPH_LO } = h;
    const body = new THREE.Group(), rig = new THREE.Group(); body.add(rig);
    const cone = geo('market-cone', () => new THREE.ConeGeometry(1, 1, 12));
    const paper = new THREE.MeshStandardMaterial({ color: '#d92b1f', roughness: 0.5, emissive: '#ff2a10', emissiveIntensity: 0.35 });
    paper.userData.owned = true;
    const gold = mat(GOLD, { metalness: 0.5, roughness: 0.35 }), dark = mat('#2a1f22', { roughness: 0.6 });
    rig.position.y = 0.02;
    rig.add(mesh(SPH, paper, [0, 0.25, 0], [0.17, 0.14, 0.17]));                                              // 燈籠肚子
    rig.add(mesh(CYL, gold, [0, 0.325, 0], [0.085, 0.03, 0.085]));                                            // 上蓋
    rig.add(mesh(CYL, gold, [0, 0.175, 0], [0.085, 0.03, 0.085]));                                            // 下蓋
    rig.add(mesh(CYL, mat(pl.color, { roughness: 0.4 }), [0, 0.215, 0], [0.13, 0.012, 0.13], [0, 0, 0], false));   // 平台色帶
    rig.add(mesh(CYL, mat(GOLD), [0, 0.14, 0], [0.008, 0.05, 0.008], [0, 0, 0], false));                      // 流蘇
    rig.add(mesh(cone, mat('#f2c230'), [0, 0.09, 0], [0.04, 0.07, 0.04], [Math.PI, 0, 0], false));
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#220b0a', pl.eye, 'idle', 'arc') });   // 螢幕臉
    rig.add(mesh(BOX, faceMat, [0, 0.255, 0.076], [0.09, 0.055, 0.006], [0, 0, 0], false));
    for (const r of [Math.PI / 4, -Math.PI / 4]) rig.add(mesh(BOX, dark, [0, 0.352, 0], [0.34, 0.012, 0.02], [0, r, 0], false));   // 兩支十字臂
    const props = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      rig.add(mesh(CYL, gold, [sx * 0.12, 0.36, sz * 0.12], [0.03, 0.025, 0.03], [0, 0, 0], false));
      const p = mesh(BOX, mat('#f6ead2', { roughness: 0.5 }), [sx * 0.12, 0.385, sz * 0.12], [0.14, 0.004, 0.02], [0, sx * sz, 0], false);
      rig.add(p); props.push(p);
    }
    const tip = mesh(SPH_LO, mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.5 }), [0, 0.375, 0], [0.016, 0.016, 0.016], [0, 0, 0], false);
    rig.add(tip);
    return {
      body, tip,
      setFace(state) { faceMat.map = h.faceTexture('#220b0a', pl.eye, state, state === 'working' || state === 'thinking' ? 'round' : 'arc'); faceMat.needsUpdate = true; },
      update(time, st, busy) {
        const waiting = st.state === 'waiting';
        props.forEach((p, i) => { p.rotation.y = time * (busy ? 40 : 22) * (i % 3 ? 1 : -1); });          // 螺旋槳
        rig.position.y = 0.02 + (busy ? Math.sin(time * 5) * 0.012 : Math.sin(time * 2) * 0.005);          // 工作中輕輕上下晃
        rig.rotation.z = waiting ? Math.sin(time * 6) * 0.16 : 0;                                          // 等批准時搖擺
        paper.emissiveIntensity = waiting ? 0.9 + Math.sin(time * 6) * 0.4 : busy ? 0.55 : 0.3;            // 並且燈籠變亮
      }
    };
  };


  // ---------- LLM 監控室：紅磚木樑指揮牆＋12 座不鏽鋼攤車控台 ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 1.0 : 1.75, yaw: Math.PI });
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.74, y: 1.05, z: -1.74, w: 0.68, h: 0.62, yaw: 0 });
  const monitorRoom = (P, B) => {
    P(B, 'box', [0, 1.0, -1.35], [3.16, 1.52, 0.08], 0, '#5a362c');                                // 復古紅磚牆背
    for (let i = 0; i < 36; i++) P(B, 'box', [-1.52 + i * 0.086, 1.0, -1.305], [0.04, 1.48, 0.02], 0, i % 3 ? '#6d4034' : '#4a2b23');
    P(B, 'box', [0, 1.78, -1.35], [3.26, 0.07, 0.12], 0, DARK);                                    // 黑色鋼樑
    P(B, 'box', [0, 0.22, -1.35], [3.26, 0.06, 0.11], 0, DARK);
    P(B, 'box', [-1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'green');
    P(B, 'box', [1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'amber');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      // 不鏽鋼檯面＋深紅／深灰攤車櫃
      P(B, 'box', [s.x, 0.2, z - 0.3], [0.46, 0.38, 0.28], 0, k % 2 ? RED_D : '#353438');
      P(B, 'box', [s.x, 0.405, z - 0.3], [0.52, 0.03, 0.34], 0, STEEL);
      P(B, 'box', [s.x, 0.43, z - 0.38], [0.11, 0.01, 0.07], 0, DARK);
      P(B, 'box', [s.x, 0.49, z - 0.395], [0.024, 0.11, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.56, z - 0.39], [0.3, 0.18, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.56, z - 0.381], [0.28, 0.16, 0.002], 0, SCR);
      P(B, 'box', [s.x, 0.605, z - 0.379], [0.24, 0.022, 0.002], 0, k % 2 ? SCR_UI : '#5e4a38');
      // 台灣夜市折疊板凳
      const sc = k % 2 ? RED : BLUE;
      P(B, 'cyl', [s.x, 0.24, z], [0.24, 0.035, 0.24], 0, sc);
      for (const [ox, oz] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]]) P(B, 'cyl', [s.x + ox, 0.115, z + oz], [0.018, 0.23, 0.018], 0, STEEL_D);
    }
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  const SCENE = {
    id: 'market', name: '夜市', icon: '🏮',
    brand: { title: '🏮 夜市監控', blurb: '每個區域是一整排攤位，最多 6 個攤位，每個攤位是一支 API。攤位頂上的燈號反映最近 1 小時的狀況，油炸鍋冒煙就是出事了。中央是 LLM 夜市廣場：後方燈箱螢幕顯示訂閱額度，每個工作中的 AI Session 是一位攤販機器人，守在小攤前做事。' },
    terms: { system: '區', hub: 'LLM 夜市廣場' },
    agentHome: 'hub',
    minutes: 1260,
    world: {
      terrain: false, noFireflies: false, noBob: true,
      hdri: 'island/assets/pbr/sky_1k.hdr',
      ao: true,
      envIntensity: 0.44,
      ground: { day: '#8f8f92', night: '#1f222c', deepDay: '#77797f', deepNight: '#12151e' },
      groundTex: { scale: 0.12, draw: roadTexF },
      backdrop
    },
    pad: {
      tex: { top: { base: ['#3a393e', '#36353a', '#3e3d42', '#333237'], draw: asphaltF }, pave: { base: '#745848', draw: parquetF }, path: { base: '#7a5d48', draw: smallTileF } },
      pbr: {
        room: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.9, normalScale: 0.65, roughness: 0.72, tint: '#636166'
        },
        hub: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.85, normalScale: 0.55, roughness: 0.78, tint: '#8d8074'
        }
      },
      noPlaza: true, noPath: true,
      seam: 0.01, lip: '#282528', plazaEdge: GOLD, glow: '#f29f64', roughness: 0.72,
      underside: { type: 'none' }
    },
    layout: { maxApis: 6,
      spacing: 1.0, links: false, groundFlush: true,
      shape: 'rect', plate: { w: 3.2, d: 4.4 },
      cells(n, H) {                                                                                // 攤位沿矩形兩側排成兩列，面向中間走道
        const S = (H && H.SHAPE && H.SHAPE.type === 'rect') ? H.SHAPE : { rx: 1.63, rz: 2.41 };
        const x = S.rx - 0.75, zs = [];
        for (let z = -S.rz + 0.4; z <= S.rz - 1.0 + 1e-6; z += 0.55) zs.push(z);
        zs.reverse();                                                                              // 由前（+z）往後排
        const cells = [];
        for (const z of zs) { cells.push([-x, z, Math.PI / 2]); cells.push([x, z, -Math.PI / 2]); }
        for (const z of zs) { if (cells.length >= n) break; cells.push([-(x + 0.55), z + 0.27, Math.PI / 2]); cells.push([x + 0.55, z + 0.27, -Math.PI / 2]); }
        return { size: 0.48, cells };
      }
    },
    assemble,
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>🏮</i>LLM 夜市廣場', noTanks: true,
      screens: { max: 4, at: screenAt },          // 後牆的動態額度螢幕：每個訂閱帳號一塊（island.js 畫）
      seats: { count: SEATS, at: seatAt },        // 座位：工作中的 Session 機器人就坐在這裡（crew.js 用）
      coreGeo: 'sphere', coreScale: [0.3, 0.34, 0.3], coreY: 2.2, coreColor: '#ff7a5a', coreEmissive: '#ff3a1a', rings: false, glass: false, glow: '#ff6a3a',
      tank: { cap: GOLD, base: '#6a1a18', metal: 0.4 },
      body(P, B) {                                                                                 // 廟口式牌樓＋燈籠塔
        P(B, 'cyl', [0, 0.06, 0], [1.5, 0.12, 1.5], 0, BRICK);
        P(B, 'cyl', [0, 0.03, 0], [1.58, 0.05, 1.58], 0, '', 'amber');
        for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) {
          P(B, 'cyl', [x, 0.56, z], [0.1, 0.84, 0.1], 0, RED);
          P(B, 'cyl', [x, 0.17, z], [0.16, 0.08, 0.16], 0, GOLD);
        }
        P(B, 'box', [0, 0.98, 0], [1.0, 0.08, 1.0], 0, RED_D);
        P(B, 'box', [0, 0.92, 0.42], [0.86, 0.05, 0.1], 0, GOLD);
        P(B, 'hip', [0, 1.17, 0], [1.12, 0.3, 1.12], 0, '#2f7d5b');                                  // 琉璃瓦屋頂
        P(B, 'box', [0, 1.34, 0], [0.4, 0.05, 0.1], 0, GOLD);
        P(B, 'box', [0, 0.78, 0.43], [0.6, 0.15, 0.03], 0, '', 'yellow');                            // 牌匾
        P(B, 'box', [0, 0.78, 0.415], [0.66, 0.19, 0.02], 0, DARK);
        P(B, 'sphere', [0, 0.5, 0], [0.26, 0.3, 0.26], 0, '', 'orange');                             // 亭內大燈籠
        for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) P(B, 'sphere', [x * 1.05, 0.84, z * 1.05], [0.13, 0.15, 0.13], 0, '', 'red');
        P(B, 'cyl', [0, 1.65, 0], [0.06, 0.6, 0.06], 0, DARK);                                        // 燈籠塔
        for (let i = 0; i < 3; i++) {
          const s = 0.4 - i * 0.07, y = 1.55 + i * 0.26;
          P(B, 'sphere', [0, y, 0], [s, s * 0.9, s], 0, '', 'red');
          P(B, 'cyl', [0, y + s * 0.45, 0], [s * 0.45, 0.03, s * 0.45], 0, GOLD);
        }
        hubFine(P, B);                                                                               // 細節層：屋瓦、斗拱、石獅、台階、流蘇
      }
    },
    // 新聞看板：夜市霓虹燈箱，彩色燈管邊框，面向鏡頭（+z）
    billboard: {
      at: (b, top) => ({ x: (b.min.x + b.max.x) / 2, y: top, z: b.min.z - 1.5, yaw: 0 }),
      screen: { w: 12, h: 6 },
      style: { bg: '#120a1a', fg: '#fff3fb', accent: '#ff4fa3', headerFg: '#1a0410', header: '夜市快報 · 即時熱門' },
      build(P, B) {
        const BOX = '#141018', POST = '#2a2430', SW = 12, SH = 6, CY = 0.8 + SH / 2;
        for (const s of [-1, 1]) {
          P(B, 'rbox', [s * SW * 0.3, (CY - SH / 2) / 2, -0.2], [0.26, CY - SH / 2, 0.26], 0, POST);       // 鐵柱
          P(B, 'rbox', [s * SW * 0.3, 0.05, -0.2], [0.8, 0.1, 0.7], 0, BOX);
        }
        P(B, 'rbox', [0, CY, -0.12], [SW + 0.5, SH + 0.5, 0.36], 0, BOX);                       // 燈箱
        P(B, 'box', [0, CY + SH / 2 + 0.16, 0.08], [SW + 0.3, 0.06, 0.05], 0, '', 'pink');      // 霓虹燈管
        P(B, 'box', [0, CY - SH / 2 - 0.16, 0.08], [SW + 0.3, 0.06, 0.05], 0, '', 'cyan');
        for (const s of [-1, 1]) P(B, 'box', [s * (SW / 2 + 0.16), CY, 0.08], [0.06, SH + 0.3, 0.05], 0, '', 'violet');
        for (let k = -5; k <= 5; k++) P(B, 'sphere', [k * SW * 0.093, CY + SH / 2 + 0.42, 0.02], [0.08, 0.08, 0.08], 0, '', k % 2 ? 'yellow' : 'orange');
        P(B, 'box', [0, CY + SH / 2 + 0.42, -0.05], [SW + 0.2, 0.03, 0.03], 0, '#3a3340');       // 燈泡電線
        return { x: 0, y: CY, z: 0.08 };
      }
    },
    server, bot,
    packet: { geo: 'box', scale: [0.1, 0.02, 0.07], spin: true },
    crew: {
      stations: (H) => {
        const S = H.SHAPE, sx = S.rx - 0.18, zf = S.rz - 0.36, zb = -(S.rz - 0.21);
        return {
          PM: [{ x: -sx, z: 0.95, yaw: -Math.PI / 2, act: '📢', label: '公告板', sway: 'look', say: ['今晚的攤位費都收齊了喔', '大家不要把椅子擺出紅線', '公告貼好了，沒看到不要怪我', '人潮來了，維持秩序！'] }],
          SA: [{ x: sx, z: -1.1, yaw: Math.PI / 2, act: '🧮', label: '記帳小桌', sway: 'type', say: ['這筆算你一百二，不囉嗦', '零錢先找你，慢走喔', '算盤一撥，帳目清清楚楚', '客人，發票要不要？'] }],
          RD: [{ x: -0.55, z: zf, yaw: 0, act: '🍗', label: '炸雞鍋', sway: 'stir', say: ['油溫一百八，剛剛好', '要加辣嗎？不辣小辣中辣', '九層塔下鍋，香啊！', '炸好囉，趁熱吃'] }],
          UX: [{ x: 0, z: zb, yaw: Math.PI, act: '🗣️', label: '街口招牌', sway: 'bob', say: ['來喔來喔，看一下免費試吃', '老闆娘人美，買三送一', '最後十份，賣完就沒有囉', '帥哥美女，這邊請'] }],
          UI: [{ x: -sx, z: -1.85, yaw: -Math.PI / 2, act: '🎨', label: '招牌畫架', sway: 'type', say: ['這個紅色再亮一點', '霓虹字要閃才有氣氛', '招牌的字歪了，重畫', '顏料桶別踢翻啊'] }],
          WM: [{ x: sx, z: 0.9, yaw: Math.PI / 2, act: '⚡', label: '配電箱', sway: 'look', say: ['延長線不要再串了啦', '電表轉很快，大家省著點', '跳電了？我去看看', '冷凍庫的電別拔'] }],
          MKT: [{ x: sx, z: zf, yaw: 0, act: '📱', label: '直播腳架', sway: 'wave', say: ['家人們看這邊，蚵仔煎超大份', '幫我點個愛心，謝謝', '今天觀看人數破千囉', '鏡頭來，老闆笑一個'] }]
        };
      },
      titles: { PM: '夜市主委', SA: '記帳老闆娘', RD: '炸雞師傅', UX: '吆喝店員', UI: '招牌設計', WM: '電線與冷凍庫管理', MKT: '直播網紅' },
      lines: {
        PM: L(['今天人潮破表，大家加油', '攤位費收齊了沒？', '誰又把椅子擺到馬路上了', '排隊的人龍繞三圈了',
          '明天要開攤商大會，誰要來？', '垃圾分類做好，不然又被檢舉', '新攤位申請表貼在公告板了', '里長又來關心噪音問題了',
          '今晚會下雨，雨棚記得拉好', '排班表貼了，週末不准請假', '誰的機車停在消防通道上？', '這週目標：人潮再多一成',
          '說好開會十分鐘，講了一小時…', '群組別再貼長輩圖了啦'],
          ['{api} 攤位好像怪怪的，誰去看看？', '{sys} 區開始大排長龍，撐得住嗎', '{api} 那攤排隊排到隔壁去了', '{sys} 區有客人在抱怨等太久', '先別慌，我去 {api} 那邊巡一下'],
          ['{api} 冒煙了！先請客人往後退', '我去跟客人道歉，送他們一人一杯', '{sys} 區先拉封鎖線，別讓人靠近', '{api} 那攤誰負責？出來說明一下'],
          ['🔥 攤位著火！全部收攤！', '{sys} 區先暫停營業！', '消防通道清出來！{sys} 區撤離！', '明天的攤商大會我要怎麼報告啊…']),
        SA: L(['今天的營業額還不錯', '這個找零我數了三次…', '發票還沒開完', '老客人又要賒帳了',
          '這個月攤位費又漲了', '收到一張假鈔，氣死我了', '帳對不起來，差了五塊錢', '計算機沒電了，只好用心算',
          '進貨單又被油漬弄髒了', '預算表我已經做到第三版了', '說要省成本，那我的加班費呢？', '收銅板收到手痠',
          '明天要去銀行換零錢', '客人問能不能刷卡，不行喔'],
          ['{api} 的點單量怪怪的', '零錢快不夠找了', '{api} 的單子進來好慢', '{sys} 區今晚的帳有點對不上', '{api} 偶爾漏單，我先手動補記'],
          ['{api} 停擺了，今天的帳要怎麼算？', '我去翻一下點單紀錄', '{api} 的訂單全卡住，我先手寫', '{sys} 區今天的營收要打折了'],
          ['🔥 帳本！先救帳本！', '{sys} 區這個月的帳全泡湯了…', '收銀機都燒焦了，錢箱還在嗎', '🔥 {sys} 區全倒，損失我算不下去']),
        RD: L(['這鍋油溫剛剛好', '鹽酥雞要加辣嗎？不辣、小辣、中辣？', '九層塔下鍋，香！', '炸得金黃酥脆，完美',
          '油該換了，已經炸到第三鍋', '手被油噴到，小傷沒事', '今天雞排切大塊一點', '新配方試做，誰要試吃？',
          '粉漿調太稀了，重來', '客人說不要辣但要有味道…', '炸物不能疊，疊了會軟掉', '老闆又加需求，說要炸湯圓',
          '我只負責炸，醬料去找別人', '這鍋油是昨天留下的技術債'],
          ['{api} 油溫有點飄', '火是不是開太大了？', '{api} 出餐慢了，鍋子快撐不住', '{sys} 區單太多，油溫降下來了', '{api} 偶爾炸焦，我在調火力'],
          ['{api} 冒煙了！我去關火', '油炸鍋排煙怪怪的', '{api} 的油鍋整個冒黑煙，先停炸', '我去查是哪條瓦斯管在漏'],
          ['🔥 油鍋起火！快拿滅火毯！', '我只是多加了一把辣粉啊…', '🔥 {api} 跟隔壁鍋一起燒起來了', '誰把水倒進油鍋的啦！']),
        UX: L(['來喔來喔，大家看一下', '客人找不到廁所在哪', '隊伍動線要再順一點', '老闆，這個可以算便宜一點嗎？',
          '喉嚨好乾，給我一杯冬瓜茶', '客人說菜單看不懂，要改', '排隊動線畫在地上比較清楚', '試吃盤又被掃光了',
          '有阿伯問路問了十分鐘', '小朋友在撈金魚攤哭不停', '客人想要的跟他說的不一樣', '做了問卷，大家都說好吃',
          '吆喝到聲音都啞了', '叫號牌又少了一張'],
          ['{api} 讓客人等太久了', '出餐速度變慢了', '{api} 前面的客人開始不耐煩了', '{sys} 區排隊排到看不到尾', '我先發號碼牌，請客人稍等'],
          ['{api} 壞了，客人只能乾等', '先跟客人說抱歉，送點小菜', '{api} 掛了，我請客人先去別攤', '客人問什麼時候好，我也不知道'],
          ['🔥 客人全部疏散！', '至少先發個優惠券安撫一下', '大家往廣場那邊走，慢慢來', '🔥 {sys} 區的客人全跑光了']),
        UI: L(['這塊霓虹招牌超好看', '招牌的字再放大一點！', '燈管閃一下才有氣氛', '菜單的字體怎麼這麼醜…',
          '菜單照片要拍得比實物大一點', '價目表字太小，阿嬤看不到', '燈籠顏色要統一啦', '老闆說招牌要大氣又低調…',
          '這個圖示是雞排還是拖鞋？', '新招牌配色我調了十版', '霓虹燈管訂到錯的顏色了', '射氣球攤的獎品擺得好亂',
          '設計稿第七版，真的最終版', '這個字型太像別攤了，換掉'],
          ['{api} 的招牌閃得怪怪的', '字有一邊不亮了', '{api} 的燈號一閃一閃的', '{sys} 區的看板有一半不亮', '{api} 價目表顯示錯價了'],
          ['{api} 招牌整個黑掉', '先貼張手寫紙條撐著', '{api} 的霓虹燈管冒煙了', '先換備用燈箱撐場面'],
          ['🔥 招牌被煙燻黑了…', '我來畫一張「暫停營業」的牌子', '🔥 {sys} 區招牌燒成一片焦黑', '設計稿全白做了，重來吧']),
        WM: L(['電線整理好了，不會亂拉', '冷凍庫溫度正常', '發電機油加滿了', '延長線不要再串太多台啦',
          '冷凍庫門要關緊，別一直開', '冰塊叫貨了，十點送到', '這個月電費單我不敢看', '有人偷接我的電，抓到了',
          '冰桶的冰又融光了', '電線用膠帶貼好，別絆倒', '發電機太吵，隔壁在抱怨', '保險絲備品還剩三顆',
          '冷凍雞排庫存剩兩箱', '下雨天插座要包好'],
          ['{api} 附近的插座有點燙', '冷凍庫的聲音怪怪的', '{api} 那攤電壓不太穩', '{sys} 區冷凍庫溫度在往上爬', '{api} 偶爾跳電，我盯著'],
          ['{api} 冒煙，我去拉電閘', '先把周圍的瓦斯桶搬走', '{api} 那條延長線燒焦了', '冷凍庫快撐不住，先搬冰塊'],
          ['🔥 停電！全部跳電了！', '{sys} 區全部斷電，大家退後！', '總開關拉下來了，誰都別碰！', '🔥 {api} 跟發電機都著火了']),
        MKT: L(['直播開始囉，家人們看這邊', '這份蚵仔煎超上相', '來幫攤位打卡', '今天觀看人數破千了',
          '今天的濾鏡要偏暖色', '家人們，這攤排隊值得嗎？', '業配文案寫好了，等老闆審', '有人留言說我擋到鏡頭',
          '手機快沒電，誰有行動電源？', '幫套圈圈攤拍個短影音', '這週目標：追蹤數多五百', '滷味要拍到冒煙才好吃',
          '老闆說要爆紅，但不給預算', '抽獎活動明天開跑'],
          ['{api} 要是壞了會影響直播嗎', '週末的活動撐得住嗎？', '{api} 那攤好慢，我先拍別的', '{sys} 區留言開始有人抱怨了', '先別開直播，{api} 還不穩'],
          ['{api} 停擺，先轉去直播別區', '留言已經有人在問了', '{api} 冒煙的畫面被網友截圖了', '我先發公告：系統維修中'],
          ['🔥 快拍！這是今晚頭條！', '我來擬一份道歉聲明', '🔥 直播被灌爆，全在問 {sys} 區', '危機公關啟動，大家別亂發文']),
      }
    }
  };
  { const ob = SCENE.hub.body; SCENE.hub.body = (P, B, H) => { ob(P, B, H); monitorRoom(P, B); }; }   // 原本的中央建築照畫，再加上後牆螢幕和座位
  return SCENE;
})();






