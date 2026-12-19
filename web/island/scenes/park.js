// =============================================================
//  場景包：🎡 遊樂園（介面格式請見 cafe.js 開頭的說明）
//  每個區域＝一個園區；每支 API＝一項遊樂設施；中央的摩天輪＝LLM 摩天輪。
// =============================================================
(window.IslandScenes ||= {}).park = (() => {
  const PINK = '#ff7eb6', MINT = '#7fe0c0', YEL = '#ffd84d', BLUE = '#5aa9ff', RED = '#f2545b', CREAM = '#fff6e6', VIO = '#a98bff', ORG = '#ff9a45';
  const CANDY = [PINK, MINT, YEL, BLUE, VIO, ORG];
  const POLE = '#f4f0ea', DARK = '#3b3350', STEEL = '#c9ced6';

  // ---------- 地板貼圖 ----------
  const rng = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };   // 固定種子的亂數，貼圖每次長一樣
  const candy = (g) => {                                   // 糖果拼花：粉／薄荷／黃 斜格＋斜角高光＋灌漿縫＋糖粒亮片
    const cs = ['rgba(255,150,190,.55)', 'rgba(130,230,200,.5)', 'rgba(255,225,110,.5)'], r = rng(11);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = cs[(x + y * 2) % 3]; g.fillRect(x * 32, y * 32, 32, 32);
      g.fillStyle = 'rgba(255,255,255,.32)'; g.fillRect(x * 32, y * 32, 32, 3); g.fillRect(x * 32, y * 32, 3, 32);          // 左上受光邊
      g.fillStyle = 'rgba(120,60,90,.12)'; g.fillRect(x * 32, y * 32 + 29, 32, 3); g.fillRect(x * 32 + 29, y * 32, 3, 32);  // 右下陰影邊
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(x * 32 + 16, y * 32 + 16, 6, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x * 32 + 16, y * 32 + 16, 9.5, 0, 7); g.stroke();   // 圓花紋外環
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(x * 32 + 14, y * 32 + 14, 1.8, 0, 7); g.fill();               // 圓心反光
    }
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.strokeStyle = 'rgba(150,90,120,.16)'; g.lineWidth = 1;                                                                    // 灌漿縫的暗線
    for (let i = 33; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    const sp = ['rgba(255,255,255,.85)', 'rgba(255,120,170,.7)', 'rgba(110,200,255,.7)'];
    for (let i = 0; i < 70; i++) { g.fillStyle = sp[i % 3]; g.fillRect(r() * 254, r() * 254, 2, 2); }                          // 糖粒
    for (let i = 0; i < 6; i++) {                                                                                               // 十字亮片
      const x = r() * 240 + 8, y = r() * 240 + 8; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x - 4, y - 0.8, 8, 1.6); g.fillRect(x - 0.8, y - 4, 1.6, 8);
    }
  };
  const wheelTile = (g) => {                               // 廣場：彩色放射狀＋同心環＋輻條接縫＋亮片
    const cs = ['rgba(255,110,160,.6)', 'rgba(255,230,120,.6)', 'rgba(110,220,190,.6)', 'rgba(110,170,255,.6)'], r = rng(23);
    const n = 16;
    for (let i = 0; i < n; i++) {
      g.fillStyle = cs[i % 4]; g.beginPath(); g.moveTo(128, 128);
      g.arc(128, 128, 200, i / n * Math.PI * 2, (i + 1) / n * Math.PI * 2); g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 22, 128 + Math.sin(a) * 22); g.lineTo(128 + Math.cos(a) * 200, 128 + Math.sin(a) * 200); g.stroke(); }   // 放射接縫
    for (const rr of [44, 74, 104]) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(128, 128, rr, 0, 7); g.stroke(); g.strokeStyle = 'rgba(120,70,100,.12)'; g.lineWidth = 1; g.beginPath(); g.arc(128, 128, rr + 2, 0, 7); g.stroke(); }   // 同心環
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(128 + Math.cos(a) * 58, 128 + Math.sin(a) * 58, 2.2, 0, 7); g.fill(); }   // 一圈小圓燈點
    g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(128, 128, 22, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,200,60,.85)'; g.beginPath(); g.arc(128, 128, 11, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(125, 125, 3, 0, 7); g.fill();
    for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(r() * 254, r() * 254, 1.6, 1.6); }          // 細亮粉
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(120,80,100,.08)'; g.fillRect(r() * 254, r() * 254, 3, 1.4); }              // 磨損痕
  };
  const stripes = (g) => {                                 // 步道：紅白相間＋條紋邊線＋光澤＋磨損斑點
    const r = rng(37);
    for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? 'rgba(235,70,85,.7)' : 'rgba(255,255,255,.75)'; g.fillRect(x, 0, 32, 256); }
    for (let x = 0; x < 256; x += 32) { g.fillStyle = 'rgba(120,40,60,.14)'; g.fillRect(x, 0, 1.5, 256); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + 1.5, 0, 1.5, 256); }   // 條紋接縫
    for (let x = 0; x < 256; x += 32) { g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 8, 0, 4, 256); }                                                            // 光澤
    for (let y = 0; y < 256; y += 64) { g.fillStyle = 'rgba(255,230,120,.55)'; g.fillRect(0, y, 256, 2.5); g.fillStyle = 'rgba(120,70,60,.12)'; g.fillRect(0, y + 2.5, 256, 1.2); }   // 橫向接縫
    for (let i = 0; i < 60; i++) { g.fillStyle = i % 2 ? 'rgba(90,50,70,.10)' : 'rgba(255,255,255,.4)'; g.fillRect(r() * 254, r() * 254, 2, 2); }      // 斑點與亮點
  };

  // ---------- 設施（每支 API 一項）：單位空間 ±0.5、正面 +z、高度≤1.1 ----------
  const ARCH = [
    // 0 旋轉木馬
    (P, B) => {
      P(B, 'cyl', [0, 0.04, 0], [0.96, 0.08, 0.96], 0, PINK);
      P(B, 'cyl', [0, 0.1, 0], [0.84, 0.05, 0.84], 0, CREAM);
      P(B, 'cyl', [0, 0.45, 0], [0.12, 0.7, 0.12], 0, YEL);
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, x = Math.cos(a) * 0.32, z = Math.sin(a) * 0.32;
        P(B, 'cyl', [x, 0.42, z], [0.035, 0.6, 0.035], 0, '#e8d9a8');
        P(B, 'box', [x, 0.28, z], [0.14, 0.12, 0.12], -a, CANDY[k]);                       // 小馬身體
        P(B, 'sphere', [x - Math.sin(a) * 0.0 + Math.cos(a) * 0.0, 0.38, z], [0.09, 0.1, 0.09], 0, CANDY[k]);
      }
      P(B, 'cone', [0, 0.84, 0], [0.98, 0.26, 0.98], 0, RED);
      P(B, 'cyl', [0, 0.7, 0], [0.9, 0.04, 0.9], 0, '', 'yellow');                           // 燈串
      P(B, 'sphere', [0, 1.0, 0], [0.08, 0.08, 0.08], 0, YEL);
      return 1.0;
    },
    // 1 旋轉咖啡杯
    (P, B) => {
      P(B, 'cyl', [0, 0.04, 0], [1.0, 0.08, 1.0], 0, VIO);
      P(B, 'cyl', [0, 0.1, 0], [0.9, 0.04, 0.9], 0, '', 'pink');
      P(B, 'cyl', [0, 0.3, 0], [0.16, 0.4, 0.16], 0, YEL);
      P(B, 'cone', [0, 0.58, 0], [0.34, 0.16, 0.34], 0, RED);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.6, x = Math.cos(a) * 0.3, z = Math.sin(a) * 0.3;
        P(B, 'cyl', [x, 0.2, z], [0.26, 0.2, 0.26], 0, CANDY[k + 1]);
        P(B, 'cyl', [x, 0.31, z], [0.2, 0.03, 0.2], 0, CREAM);
        P(B, 'cyl', [x, 0.13, z], [0.14, 0.06, 0.14], 0, '#ffffff');
      }
      return 0.66;
    },
    // 2 跳樓機
    (P, B) => {
      P(B, 'rbox', [0, 0.05, 0], [0.7, 0.1, 0.7], 0, DARK);
      P(B, 'box', [0, 0.55, -0.05], [0.14, 1.0, 0.14], 0, BLUE);
      P(B, 'box', [0, 0.55, -0.05], [0.16, 0.06, 0.16], 0, '', 'cyan');
      P(B, 'box', [0, 0.95, -0.05], [0.16, 0.06, 0.16], 0, '', 'cyan');
      P(B, 'box', [0, 0.35, 0.14], [0.52, 0.06, 0.3], 0, RED);                                  // 橫環座椅
      P(B, 'box', [0, 0.44, 0.27], [0.5, 0.1, 0.04], 0, YEL);
      for (const x of [-0.15, 0.15]) P(B, 'box', [x, 0.5, 0.0], [0.04, 0.3, 0.04], 0, STEEL);
      P(B, 'box', [0, 1.05, -0.05], [0.4, 0.08, 0.3], 0, PINK);                                 // 頂端橫樑
      return 1.1;
    },
    // 3 售票亭
    (P, B) => {
      P(B, 'rbox', [0, 0.3, 0], [0.84, 0.6, 0.64], 0, CREAM);
      for (let k = 0; k < 4; k++) P(B, 'box', [-0.3 + k * 0.2, 0.3, 0.325], [0.1, 0.6, 0.02], 0, k % 2 ? CREAM : RED);   // 紅白條紋
      P(B, 'box', [0, 0.38, 0.34], [0.36, 0.22, 0.02], 0, '#2b2540');
      P(B, 'box', [0, 0.38, 0.352], [0.3, 0.16, 0.01], 0, '', 'yellow');                       // 售票窗
      P(B, 'hip', [0, 0.72, 0], [0.98, 0.28, 0.78], 0, PINK);
      P(B, 'box', [0, 0.52, 0.4], [0.86, 0.05, 0.16], 0, '', 'orange');                        // 簷下燈
      P(B, 'sphere', [0.3, 0.9, 0], [0.07, 0.07, 0.07], 0, YEL);
      return 0.95;
    },
    // 4 雲霄飛車一小段軌道
    (P, B, rnd, H) => {
      const T = H.THREE;
      P(B, 'rbox', [0, 0.04, 0], [1.0, 0.08, 0.5], 0, '#b9b2c8');
      const pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([-0.46 + t * 0.92, 0.35 + Math.sin(t * Math.PI) * 0.5 + Math.sin(t * Math.PI * 3) * 0.06]); }
      pts.forEach(([x, y], i) => {
        P(B, 'box', [x, y / 2, 0], [0.045, y, 0.045], 0, i % 2 ? BLUE : '#f4f0ea');
        if (i) {
          const [px, py] = pts[i - 1], dx = x - px, dy = y - py, len = Math.hypot(dx, dy);
          const m = B.clone().multiply(new T.Matrix4().compose(new T.Vector3((x + px) / 2, (y + py) / 2, 0),
            new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.atan2(dy, dx))), new T.Vector3(1, 1, 1)));
          P(m, 'box', [0, 0, 0], [len * 1.05, 0.06, 0.2], 0, i % 2 ? RED : PINK);
          P(m, 'box', [0, 0.05, 0.1], [len * 1.05, 0.03, 0.025], 0, '', 'yellow');
        }
      });
      return 0.9;
    }
  ];

  // ---------- 細節層：讓每項設施更精細（座標與原設施相同的本地座標；燈泡用 glow 發光） ----------
  const bulbs = (P, B, y, r, n, g1, g2, s) => {                                                   // 一圈小燈泡，兩種發光色交錯
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; P(B, 'sphere', [Math.cos(a) * r, y, Math.sin(a) * r], [s, s, s], 0, '', k % 2 ? g2 : g1); }
  };
  const bunting = (P, B, x1, y1, z1, x2, y2, z2, n, sag) => {                                     // 彩旗串：一條細繩＋n 面小三角旗（用小方片代替）
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx);
    P(B, 'box', [(x1 + x2) / 2, (y1 + y2) / 2 - sag * 0.4, (z1 + z2) / 2], [len, 0.008, 0.008], rot, '#ffffff');
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1), y = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * sag;
      P(B, 'box', [x1 + dx * t, y - 0.035, z1 + dz * t], [0.05, 0.06, 0.012], rot, CANDY[i % 6]);
    }
  };
  const DETAIL = {
    0: (P, B) => {                                                                                  // 旋轉木馬：台面燈泡、馬鞍馬頭馬尾、鏡面中柱、傘緣花邊、頂旗
      bulbs(P, B, 0.1, 0.47, 12, 'pink', 'yellow', 0.035);
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), x = c * 0.32, z = s * 0.32;
        P(B, 'box', [x, 0.345, z], [0.1, 0.025, 0.09], -a, CREAM);                                    // 馬鞍
        P(B, 'sphere', [x + c * 0.09, 0.36, z + s * 0.09], [0.05, 0.06, 0.05], 0, '#ffffff');         // 馬頭
        P(B, 'sphere', [x - c * 0.08, 0.27, z - s * 0.08], [0.035, 0.05, 0.035], 0, CANDY[(k + 2) % 6]);   // 馬尾
        P(B, 'box', [c * 0.085, 0.45, s * 0.085], [0.012, 0.5, 0.07], -a, '#dff3ff');                 // 中柱鏡面
      }
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; P(B, 'sphere', [Math.cos(a) * 0.485, 0.72, Math.sin(a) * 0.485], [0.09, 0.07, 0.09], 0, k % 2 ? CREAM : PINK); }   // 傘緣花邊
      P(B, 'cyl', [0, 1.06, 0], [0.015, 0.14, 0.015], 0, STEEL);
      P(B, 'box', [0.06, 1.1, 0], [0.1, 0.06, 0.01], 0, RED);                                         // 頂端小旗
    },
    1: (P, B) => {                                                                                  // 旋轉咖啡杯：燈泡、轉盤、杯緣條紋、握把、方向盤、連桿、招牌
      bulbs(P, B, 0.1, 0.47, 12, 'cyan', 'pink', 0.035);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.6, c = Math.cos(a), s = Math.sin(a), x = c * 0.3, z = s * 0.3;
        P(B, 'cyl', [x, 0.095, z], [0.34, 0.02, 0.34], 0, CREAM);                                     // 小轉盤
        P(B, 'cyl', [x, 0.2, z], [0.275, 0.04, 0.275], 0, '#ffffff');                                 // 杯身白條紋
        P(B, 'sphere', [x + c * 0.14, 0.2, z + s * 0.14], [0.05, 0.07, 0.05], 0, CREAM);              // 杯耳
        P(B, 'cyl', [x, 0.35, z], [0.015, 0.1, 0.015], 0, STEEL);                                     // 方向盤軸
        P(B, 'sphere', [x, 0.4, z], [0.07, 0.015, 0.07], 0, RED);                                     // 方向盤
        P(B, 'box', [c * 0.15, 0.16, s * 0.15], [0.3, 0.025, 0.03], -a, STEEL);                       // 連桿
      }
      P(B, 'sphere', [0, 0.68, 0], [0.06, 0.06, 0.06], 0, '', 'yellow');
      P(B, 'cyl', [0.4, 0.14, 0.38], [0.02, 0.2, 0.02], 0, STEEL);                                    // 小招牌
      P(B, 'box', [0.4, 0.26, 0.38], [0.2, 0.1, 0.02], 0, DARK);
      P(B, 'box', [0.4, 0.26, 0.392], [0.16, 0.06, 0.01], 0, '', 'pink');
    },
    2: (P, B) => {                                                                                  // 跳樓機：塔身跑馬燈、橫撐、頭靠與壓桿、排隊欄、頂燈、身高牌
      for (let i = 0; i < 6; i++) P(B, 'box', [0, 0.18 + i * 0.1, 0.03], [0.1, 0.025, 0.015], 0, '', i % 2 ? 'cyan' : 'pink');
      for (const y of [0.3, 0.55, 0.8, 1.0]) P(B, 'box', [0, y, -0.12], [0.18, 0.02, 0.02], 0, STEEL);
      for (const x of [-0.18, 0, 0.18]) {
        P(B, 'rbox', [x, 0.64, 0.03], [0.12, 0.1, 0.04], 0, BLUE);                                    // 頭靠
        P(B, 'box', [x, 0.42, 0.2], [0.1, 0.03, 0.12], 0, ORG);                                       // 安全壓桿
      }
      for (let i = 0; i < 5; i++) P(B, 'cyl', [-0.3 + i * 0.15, 0.08, 0.43], [0.025, 0.16, 0.025], 0, i % 2 ? CREAM : RED);   // 排隊欄杆
      for (const y of [0.12, 0.18]) P(B, 'box', [0, y, 0.43], [0.62, 0.02, 0.02], 0, '#ffffff');
      P(B, 'sphere', [0, 1.14, -0.05], [0.06, 0.06, 0.06], 0, '', 'red');                              // 頂端警示燈
      P(B, 'cyl', [0, 1.12, -0.05], [0.012, 0.08, 0.012], 0, STEEL);
      P(B, 'box', [0, 0.86, 0.04], [0.2, 0.09, 0.01], 0, DARK);                                       // 身高限制牌
      P(B, 'box', [0, 0.86, 0.048], [0.16, 0.06, 0.01], 0, '', 'yellow');
    },
    3: (P, B) => {                                                                                  // 售票亭：條紋遮陽篷、花邊、招牌、票券櫃檯、屋簷燈泡
      for (let k = 0; k < 8; k++) {
        const x = -0.4 + k * 0.114;
        P(B, 'box', [x, 0.6, 0.41], [0.114, 0.04, 0.14], 0, k % 2 ? CREAM : RED);                      // 遮陽篷
        P(B, 'sphere', [x, 0.575, 0.48], [0.06, 0.05, 0.04], 0, k % 2 ? CREAM : RED);                  // 篷緣花邊
      }
      P(B, 'rbox', [0, 0.9, 0.1], [0.5, 0.16, 0.04], 0, DARK);                                        // 屋頂招牌
      P(B, 'box', [0, 0.9, 0.125], [0.44, 0.1, 0.01], 0, '', 'yellow');
      for (const x of [-0.2, 0.2]) P(B, 'cyl', [x, 0.82, 0.1], [0.015, 0.08, 0.015], 0, STEEL);
      P(B, 'box', [0, 0.3, 0.4], [0.4, 0.04, 0.12], 0, '#fff3d6');                                    // 櫃檯與票券
      for (let k = 0; k < 3; k++) P(B, 'box', [-0.1 + k * 0.1, 0.325, 0.4], [0.07, 0.012, 0.05], 0.2 * (k - 1), CANDY[k]);
      for (let k = 0; k < 7; k++) P(B, 'sphere', [-0.42 + k * 0.14, 0.74, 0.37], [0.03, 0.03, 0.03], 0, '', k % 2 ? 'orange' : 'yellow');   // 屋簷燈泡
    },
    4: (P, B, rnd, H) => {                                                                          // 雲霄飛車：雙鋼軌、枕木、三節車廂與乘客、入口拱門
      const T = H.THREE, pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([-0.46 + t * 0.92, 0.35 + Math.sin(t * Math.PI) * 0.5 + Math.sin(t * Math.PI * 3) * 0.06]); }
      for (let i = 1; i < pts.length; i++) {
        const [px, py] = pts[i - 1], [x, y] = pts[i], dx = x - px, dy = y - py, len = Math.hypot(dx, dy);
        const m = B.clone().multiply(new T.Matrix4().compose(new T.Vector3((x + px) / 2, (y + py) / 2, 0),
          new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.atan2(dy, dx))), new T.Vector3(1, 1, 1)));
        for (const z of [-0.07, 0.07]) P(m, 'box', [0, 0.045, z], [len * 1.04, 0.018, 0.018], 0, STEEL);   // 鋼軌
        P(m, 'box', [0, -0.04, 0], [0.03, 0.012, 0.24], 0, '#8a7f9e');                                // 枕木
        if (i >= 3 && i <= 5) {                                                                      // 車廂＋乘客
          P(m, 'rbox', [0, 0.09, 0], [len * 0.85, 0.07, 0.12], 0, CANDY[i]);
          P(m, 'sphere', [0, 0.16, 0], [0.05, 0.05, 0.05], 0, '#ffd9b8');
        }
      }
      for (const x of [-0.44, 0.44]) {                                                                // 入口拱門
        P(B, 'cyl', [x, 0.2, 0.2], [0.025, 0.3, 0.025], 0, '#ffffff');
        P(B, 'sphere', [x, 0.12, -0.2], [0.04, 0.04, 0.04], 0, '', 'yellow');
      }
      P(B, 'box', [0, 0.36, 0.2], [0.92, 0.05, 0.04], 0, RED);
      P(B, 'box', [0, 0.36, 0.222], [0.5, 0.03, 0.01], 0, '', 'yellow');
      P(B, 'sphere', [0, 0.41, 0.2], [0.05, 0.05, 0.05], 0, YEL);
    }
  };
  ARCH.forEach((fn, i) => { ARCH[i] = (...a) => { const h = fn(...a); if (DETAIL[i]) DETAIL[i](...a); return h; }; });   // 每個造型都再疊上一層細節（參數原樣轉傳，雲霄飛車要用到 H）

  // ---------- 核心：彩色噴水池＋氣球束 ----------
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.06, 0], [1.1, 0.12, 1.1], 0, PINK);
    P(B, 'cyl', [0, 0.14, 0], [0.96, 0.06, 0.96], 0, CREAM);
    P(B, 'cyl', [0, 0.17, 0], [0.84, 0.04, 0.84], 0, '', 'cyan');                              // 水面
    P(B, 'cyl', [0, 0.4, 0], [0.12, 0.5, 0.12], 0, YEL);
    P(B, 'cyl', [0, 0.66, 0], [0.4, 0.05, 0.4], 0, MINT);
    P(B, 'cyl', [0, 0.69, 0], [0.34, 0.03, 0.34], 0, '', 'cyan');
    for (let k = 0; k < 4; k++) {                                                                 // 氣球束
      const a = k * Math.PI / 2 + 0.4, x = Math.cos(a) * 0.12, z = Math.sin(a) * 0.12;
      P(B, 'cyl', [x * 0.4, 0.95, z * 0.4], [0.015, 0.5, 0.015], 0, '#ffffff');
      P(B, 'sphere', [x * 1.5, 1.12 + (k % 2) * 0.1, z * 1.5], [0.26, 0.3, 0.26], 0, CANDY[k], k % 2 ? 'pink' : false);
    }
    P(B, 'sphere', [0, 1.25, 0], [0.2, 0.24, 0.2], 0, YEL);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; P(B, 'sphere', [Math.cos(a) * 0.5, 0.2, Math.sin(a) * 0.5], [0.07, 0.07, 0.07], 0, '', 'yellow'); }
    // 細節：池緣糖果圓石、水面亮點、噴泉水柱、氣球彩帶與彩旗、花圈
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2 + 0.26; P(B, 'sphere', [Math.cos(a) * 0.53, 0.14, Math.sin(a) * 0.53], [0.1, 0.07, 0.1], 0, CANDY[k % 6]); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.5; P(B, 'sphere', [Math.cos(a) * 0.3, 0.19, Math.sin(a) * 0.3], [0.035, 0.015, 0.035], 0, '', 'white'); }
    P(B, 'cyl', [0, 0.8, 0], [0.05, 0.22, 0.05], 0, '', 'cyan');                                    // 中央水柱
    for (let k = 0; k < 4; k++) {                                                                      // 四道弧形水花
      const a = k * Math.PI / 2 + 0.8, c = Math.cos(a), s = Math.sin(a);
      P(B, 'sphere', [c * 0.1, 0.88, s * 0.1], [0.05, 0.05, 0.05], 0, '', 'cyan');
      P(B, 'sphere', [c * 0.2, 0.74, s * 0.2], [0.04, 0.04, 0.04], 0, '', 'cyan');
      P(B, 'sphere', [c * 0.3, 0.62, s * 0.3], [0.035, 0.035, 0.035], 0, '#dff3ff');
    }
    P(B, 'cyl', [0, 0.66, 0], [0.46, 0.025, 0.46], 0, CREAM);                                         // 噴水盤緣
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; P(B, 'sphere', [Math.cos(a) * 0.2, 0.67, Math.sin(a) * 0.2], [0.04, 0.04, 0.04], 0, '', k % 2 ? 'pink' : 'yellow'); }
    for (let k = 0; k < 4; k++) P(B, 'box', [Math.cos(k * Math.PI / 2 + 0.4) * 0.3, 1.0 - k % 2 * 0.1, Math.sin(k * Math.PI / 2 + 0.4) * 0.3], [0.03, 0.03, 0.03], 0, CANDY[(k + 2) % 6]);   // 氣球結
    P(B, 'cone', [0, 1.42, 0], [0.1, 0.12, 0.1], 0, YEL);                                            // 頂端氣球結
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
    PM: (P, B) => {                                                                                     // 辦公亭＋公告板
      P(B, 'rbox', [0, 0.17, 0], [0.5, 0.34, 0.26], 0, CREAM);
      P(B, 'hip', [0, 0.4, 0], [0.6, 0.14, 0.34], 0, RED);
      P(B, 'box', [0, 0.2, 0.14], [0.34, 0.16, 0.02], 0, '', 'yellow');
      P(B, 'box', [0.34, 0.26, 0.05], [0.04, 0.5, 0.04], 0, STEEL);
      P(B, 'box', [0.34, 0.4, 0.09], [0.24, 0.18, 0.02], 0, '#ffffff');
    },
    SA: (P, B) => {                                                                                     // 圖桌
      P(B, 'box', [0, 0.24, 0], [0.5, 0.04, 0.3], 0, CREAM);
      for (const x of [-0.2, 0.2]) for (const z of [-0.1, 0.1]) P(B, 'cyl', [x, 0.12, z], [0.03, 0.24, 0.03], 0, STEEL);
      P(B, 'box', [0, 0.27, 0.02], [0.4, 0.02, 0.22], 0, '', 'cyan');
      P(B, 'cyl', [-0.22, 0.4, -0.1], [0.025, 0.28, 0.025], 0, DARK);
      P(B, 'sphere', [-0.22, 0.56, -0.05], [0.09, 0.09, 0.09], 0, '', 'yellow');
    },
    RD: (P, B) => {                                                                                     // 工具箱＋工作燈
      P(B, 'rbox', [0, 0.1, 0], [0.4, 0.2, 0.22], 0, RED);
      P(B, 'box', [0, 0.22, 0], [0.2, 0.04, 0.05], 0, DARK);
      P(B, 'box', [0, 0.14, 0.115], [0.12, 0.04, 0.01], 0, '#ffd84d');
      P(B, 'cyl', [0.3, 0.3, -0.05], [0.03, 0.6, 0.03], 0, DARK);
      P(B, 'sphere', [0.3, 0.62, 0], [0.12, 0.12, 0.12], 0, '', 'white');
    },
    UX: (P, B) => {                                                                                     // 欄杆入口
      for (const x of [-0.26, 0.26]) P(B, 'cyl', [x, 0.25, 0], [0.05, 0.5, 0.05], 0, '#f4f0ea');
      P(B, 'box', [0, 0.52, 0], [0.62, 0.07, 0.07], 0, '', 'orange');
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.2 + i * 0.2, 0.2, 0.12], [0.16, 0.04, 0.04], 0, i % 2 ? CREAM : RED);
      P(B, 'sphere', [0, 0.6, 0], [0.08, 0.08, 0.08], 0, YEL);
    },
    UI: (P, B) => {                                                                                     // 導覽地圖看板
      for (const x of [-0.2, 0.2]) P(B, 'cyl', [x, 0.2, -0.02], [0.03, 0.4, 0.03], 0, STEEL);
      P(B, 'box', [0, 0.46, 0], [0.54, 0.34, 0.04], 0, MINT);
      P(B, 'box', [0, 0.46, 0.025], [0.46, 0.26, 0.01], 0, '', 'pink');
      P(B, 'sphere', [-0.1, 0.5, 0.04], [0.06, 0.06, 0.06], 0, RED);
      P(B, 'sphere', [0.12, 0.4, 0.04], [0.06, 0.06, 0.06], 0, BLUE);
    },
    WM: (P, B) => {                                                                                     // 安全檢查亭＋背心架
      P(B, 'rbox', [-0.08, 0.17, 0], [0.34, 0.34, 0.26], 0, '#ffffff');
      P(B, 'hip', [-0.08, 0.4, 0], [0.42, 0.14, 0.34], 0, ORG);
      P(B, 'box', [-0.08, 0.2, 0.14], [0.2, 0.12, 0.02], 0, '', 'green');
      P(B, 'cyl', [0.24, 0.24, 0], [0.03, 0.48, 0.03], 0, STEEL);
      P(B, 'box', [0.24, 0.4, 0.04], [0.18, 0.1, 0.04], 0, '', 'orange');
      P(B, 'box', [0.24, 0.3, 0.04], [0.18, 0.1, 0.04], 0, '', 'yellow');
    },
    MKT: (P, B) => {                                                                                    // 吉祥物合照背板
      P(B, 'box', [0, 0.32, 0], [0.56, 0.5, 0.04], 0, PINK);
      P(B, 'sphere', [0, 0.38, 0.03], [0.26, 0.26, 0.04], 0, YEL);
      for (const x of [-0.1, 0.1]) P(B, 'sphere', [x, 0.38, 0.06], [0.04, 0.04, 0.03], 0, DARK);
      P(B, 'box', [0, 0.31, 0.06], [0.08, 0.02, 0.02], 0, RED);
      for (const x of [-0.2, 0.2]) P(B, 'sphere', [x, 0.62, 0.02], [0.1, 0.1, 0.1], 0, '', 'pink');
      P(B, 'box', [0, 0.04, 0.12], [0.5, 0.04, 0.2], 0, VIO);
    }
  };

  // 安全呼叫 GLB 家具：沒載入或出錯都回傳 false，呼叫端改畫方塊版
  const glb = (P, ...a) => { try { return !!(P.glb && P.glb(...a)); } catch (e) { return false; } };

  // ---------- 島緣裝飾：彩燈柱、氣球、爆米花推車、長椅 ----------
  const decorate = (P, isl, rnd, idx, isHub, H) => {
    const { TOP } = H, S = H.SHAPE || { hx: 3.4, hz: 3.4 };
    const ix = S.hx - 0.2, iz = S.hz - 0.2;                                                              // 緣石內側一圈（不超出邊界）
    const corners = [[-ix, -iz], [ix, -iz], [-ix, iz], [ix, iz]];
    corners.forEach(([lx, lz], k) => {                                                                    // 四個角落：紅白彩燈柱
      P(null, 'cyl', [lx, TOP + 0.3, lz], [0.045, 0.6, 0.045], 0, k % 2 ? RED : '#f4f0ea');
      P(null, 'sphere', [lx, TOP + 0.64, lz], [0.15, 0.15, 0.15], 0, '', ['pink', 'yellow', 'cyan', 'orange'][k]);
      H.nightGlow('#ffcf6a', 0.5, 0.6, new H.THREE.Vector3(lx, TOP + 0.64, lz), isl);
      const sx = lx > 0 ? -1 : 1, sz = lz > 0 ? -1 : 1;                                                   // 往園區內側的方向
      P(null, 'cyl', [lx, TOP + 0.04, lz], [0.13, 0.08, 0.13], 0, '#7a6a8a');                              // 燈柱底座
      P(null, 'cone', [lx, TOP + 0.76, lz], [0.17, 0.1, 0.17], 0, k % 2 ? '#f4f0ea' : RED);                // 燈罩帽
      P(null, 'box', [lx + sx * 0.07, TOP + 0.5, lz], [0.1, 0.012, 0.012], 0, STEEL);                      // 橫掛旗桿
      P(null, 'box', [lx + sx * 0.1, TOP + 0.45, lz], [0.07, 0.08, 0.012], 0, CANDY[(k + 1) % 6]);
      const fx = lx + sx * 0.24, fz = lz + sz * 0.24;                                                      // 角落花圃：木框＋泥土＋小花
      P(null, 'box', [fx, TOP + 0.04, fz], [0.3, 0.08, 0.3], 0, '#8a6a4e');
      P(null, 'box', [fx, TOP + 0.085, fz], [0.26, 0.02, 0.26], 0, '#5a8a4a');
      for (let f = 0; f < 5; f++) {
        const fo = [[-0.08, -0.07], [0.08, -0.06], [0, 0.0], [-0.07, 0.08], [0.08, 0.07]][f];
        P(null, 'cyl', [fx + fo[0], TOP + 0.13, fz + fo[1]], [0.012, 0.08, 0.012], 0, '#4caf63');
        P(null, 'sphere', [fx + fo[0], TOP + 0.18, fz + fo[1]], [0.065, 0.055, 0.065], 0, CANDY[(f + k) % 6]);
      }
    });
    // 彩旗串：前後緣在燈柱之間拉一條（左右緣是工作站，不掛）
    for (const z of [-iz, iz]) {
      const n = 9, y = TOP + 0.6;
      P(null, 'box', [0, y - 0.02, z], [ix * 2, 0.008, 0.008], 0, '#ffffff');
      for (let i = 1; i <= n; i++) { const t = i / (n + 1), x = -ix + t * ix * 2; P(null, 'box', [x, y - 0.065 - Math.sin(t * Math.PI) * 0.0, z], [0.07, 0.075, 0.012], 0, CANDY[(i + idx) % 6]); }
    }
    for (const sx of [-1, 1]) {                                                                           // 前緣長椅：椅面、椅背、椅腳
      const bx = sx * ix * 0.43, bz = iz - 0.13;
      if (glb(P, null, 'benchCushion', [bx, TOP, bz], 1.3, Math.PI)) {                                   // GLB 長椅（背朝外緣、面向園內）
        if (!glb(P, null, 'lampRoundFloor', [bx + sx * 0.37, TOP, bz - (isHub ? 0.08 : 0.22)], 0.5, 0))
          P(null, 'cyl', [bx + sx * 0.37, TOP + 0.21, bz - (isHub ? 0.08 : 0.22)], [0.05, 0.42, 0.05], 0, CREAM);
        if (!glb(P, null, 'pottedPlant', [bx - sx * 0.37, TOP, bz - (isHub ? 0.08 : 0.22)], 0.5, 0))
          P(null, 'ico', [bx - sx * 0.37, TOP + 0.15, bz - (isHub ? 0.08 : 0.22)], [0.12, 0.3, 0.12], 0, MINT);
        continue;
      }
      P(null, 'box', [bx, TOP + 0.1, bz], [0.28, 0.025, 0.1], 0, '#c98c4e');
      P(null, 'box', [bx, TOP + 0.17, bz + 0.05], [0.28, 0.08, 0.02], 0, '#c98c4e');
      for (const dx of [-0.11, 0.11]) P(null, 'box', [bx + dx, TOP + 0.05, bz], [0.02, 0.1, 0.09], 0, DARK);
    }
    const tx = -ix * 0.8, tz = -iz + 0.08;
    if (!glb(P, null, 'tableRound', [tx, TOP, tz], 0.5, 0))
      P(null, 'cyl', [tx, TOP + 0.09, tz], [0.34, 0.18, 0.34], 0, CREAM);
    for (const side of [-1, 1]) {
      if (!glb(P, null, 'stoolBar', [tx + side * 0.26, TOP, tz], [0.4, 0.28, 0.4], 0))
        P(null, 'cyl', [tx + side * 0.26, TOP + 0.06, tz], [0.1, 0.12, 0.1], 0, MINT);
    }
    if (!glb(P, null, 'speakerSmall', [ix * 0.8 - 0.25, TOP, -iz], 0.5, 0))
      P(null, 'box', [ix * 0.8 - 0.25, TOP + 0.08, -iz], [0.1, 0.16, 0.1], 0, DARK);
    if (!glb(P, null, 'trashcan', [ix * 0.8, TOP, -iz], 0.2, 0)) {
    P(null, 'cyl', [ix * 0.8, TOP + 0.09, -iz], [0.1, 0.18, 0.1], 0, MINT);                              // 後緣垃圾桶（方塊版）
    P(null, 'cyl', [ix * 0.8, TOP + 0.19, -iz], [0.11, 0.02, 0.11], 0, CREAM);
    }
    // 四條邊上：氣球束與爆米花推車，交錯排列（前緣中央留給主機）
    const spots = [[-ix * 0.65, iz], [ix * 0.65, iz], [-ix * 0.22, iz], [ix * 0.22, iz]];                  // 後方與左右兩側留給工作站的設施
    const THREE = H.THREE;
    for (const [role, s] of Object.entries(stationMap(H))) {                                              // 每個工作站旁邊的設施
      const o = s[0], B = new THREE.Matrix4().compose(new THREE.Vector3(o.px, TOP, o.pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, o.pr, 0)), new THREE.Vector3(1, 1, 1));
      PROPS[role](P, B);
    }
    if (!isHub) spots.forEach(([ex, ez], k) => {
      if ((k + idx) % 2 === 0) {                                                                          // 氣球束
        for (let l = 0; l < 3; l++) {
          const ox = (l - 1) * 0.09;
          P(null, 'cyl', [ex + ox * 0.5, TOP + 0.12, ez], [0.01, 0.24, 0.01], 0, '#ffffff');
          P(null, 'sphere', [ex + ox, TOP + 0.3 + l % 2 * 0.04, ez], [0.14, 0.17, 0.14], 0, CANDY[(idx + k + l) % 6]);
          P(null, 'sphere', [ex + ox - 0.03, TOP + 0.34 + l % 2 * 0.04, ez + 0.05], [0.035, 0.045, 0.02], 0, '#ffffff');   // 氣球高光
        }
        P(null, 'cyl', [ex, TOP + 0.02, ez], [0.1, 0.04, 0.1], 0, VIO);                                    // 氣球配重座
      } else {                                                                                            // 爆米花推車
        const rot = Math.abs(ex) > Math.abs(ez) * 0.9 && Math.abs(ex) > ix - 0.01 ? Math.PI / 2 : 0;
        P(null, 'box', [ex, TOP + 0.12, ez], [0.3, 0.2, 0.2], rot, RED);
        P(null, 'box', [ex, TOP + 0.27, ez], [0.28, 0.12, 0.18], rot, '#fff3c4');
        P(null, 'cone', [ex, TOP + 0.4, ez], [0.34, 0.1, 0.24], rot, YEL);
        for (const s of [-1, 1]) P(null, 'sphere', [ex + (rot ? 0.0 : s * 0.12), TOP + 0.04, ez + (rot ? s * 0.12 : 0.0)], [0.07, 0.07, 0.02], rot, DARK);   // 推車輪
        for (let p = 0; p < 4; p++) P(null, 'sphere', [ex + (p - 1.5) * (rot ? 0.0 : 0.06), TOP + 0.35 + p % 2 * 0.02, ez + (p - 1.5) * (rot ? 0.06 : 0.0)], [0.06, 0.06, 0.06], 0, '#fff7d6');   // 爆米花
        P(null, 'box', [ex, TOP + 0.2, ez], [rot ? 0.205 : 0.3, 0.03, rot ? 0.3 : 0.205], 0, CREAM);          // 推車白色腰帶
        P(null, 'box', [ex, TOP + 0.5, ez], [0.02, 0.05, 0.02], 0, STEEL);
        P(null, 'sphere', [ex, TOP + 0.54, ez], [0.04, 0.04, 0.04], 0, '', 'yellow');                        // 頂燈
      }
    });
  };

  // ---------- 遠景：雲霄飛車、童話城堡、帳篷、氣球串與樹 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H;
    const M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    // 雲霄飛車：沿著弧線的起伏軌道
    const hillH = (t) => 5 + Math.abs(Math.sin(t * Math.PI * 5)) * 9 * (0.6 + 0.4 * Math.sin(t * Math.PI));
    const N = 56, a0 = 3.5, a1 = 5.9, R = 46, pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N, a = a0 + t * (a1 - a0); pts.push(new THREE.Vector3(Math.cos(a) * R, hillH(t), Math.sin(a) * R)); }
    for (let i = 0; i <= N; i++) {
      const p = pts[i];
      if (i % 2 === 0) P(null, 'cyl', [p.x, p.y / 2, p.z], [0.6, p.y, 0.6], 0, i % 4 ? '#f4f0ea' : RED);
      if (i) {
        const q = pts[i - 1], d = new THREE.Vector3().subVectors(p, q), len = d.length();
        const mid = new THREE.Vector3().addVectors(p, q).multiplyScalar(0.5);
        const B = new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()), new THREE.Vector3(len * 1.02, 1, 1));
        P(B, 'box', [0, 0, 0], [1, 0.6, 1.6], 0, i % 2 ? BLUE : '#4c7fd6');
        P(B, 'box', [0, 0.55, 0.7], [1, 0.25, 0.25], 0, '#f4f0ea');
        P(B, 'box', [0, 0.55, -0.7], [1, 0.25, 0.25], 0, '#f4f0ea');
      }
    }
    // 童話城堡
    {
      const B = M(-22, 0, -40, Math.atan2(22, 40), [1, 1, 1]);
      P(B, 'box', [0, 3, 0], [14, 6, 6], 0, '#f6dce8');
      P(B, 'box', [0, 6.3, 0], [14.4, 0.8, 6.4], 0, '#ffffff');
      for (const [x, h, c] of [[-8, 11, PINK], [8, 11, PINK], [0, 14, VIO], [-4, 8, BLUE], [4, 8, BLUE]]) {
        P(B, 'cyl', [x, h / 2, 0], [3, h, 3], 0, '#fbeaf2');
        P(B, 'cone', [x, h + 2, 0], [3.8, 4.4, 3.8], 0, c);
        P(B, 'sphere', [x, h + 4.4, 0], [0.5, 0.5, 0.5], 0, YEL);
        P(B, 'box', [x, h - 2, 1.51], [0.7, 1.2, 0.1], 0, '', 'yellow');
      }
      P(B, 'box', [0, 1.6, 3.02], [2.2, 3.2, 0.1], 0, '', 'orange');
    }
    // 帳篷、氣球串、樹
    for (let i = 0; i < 26; i++) {
      const a = 2.7 + i / 26 * (Math.PI * 2 - 2.7 + 0.05) + rnd() * 0.1, r = 44 + rnd() * 16;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      const m = i % 4;
      if (m === 0) {                                                                                      // 條紋帳篷
        const B = M(x, 0, z, face, [1, 1, 1]), c = CANDY[i % 6];
        P(B, 'cyl', [0, 1.6, 0], [6, 3.2, 6], 0, '#fff3dc');
        P(B, 'cone', [0, 4.6, 0], [6.8, 3.2, 6.8], 0, c);
        P(B, 'cyl', [0, 3.3, 0], [6.2, 0.3, 6.2], 0, '', 'yellow');
        P(B, 'box', [0, 1.2, 3.02], [1.6, 2.4, 0.1], 0, '#3b3350');
      } else if (m === 2) {                                                                               // 氣球串
        P(null, 'cyl', [x, 3, z], [0.06, 6, 0.06], 0, '#ffffff');
        for (let l = 0; l < 4; l++) P(null, 'sphere', [x + (l % 2 - 0.5) * 1.2, 6.5 + l * 0.6, z + (rnd() - 0.5)], [1.6, 1.9, 1.6], 0, CANDY[(i + l) % 6], l % 2 ? 'pink' : false);
      } else {                                                                                            // 樹
        const s = 1 + rnd() * 0.6;
        P(null, 'cyl', [x, 1.1 * s, z], [0.5 * s, 2.2 * s, 0.5 * s], 0, '#7a5a46');
        for (let l = 0; l < 3; l++) P(null, 'ico', [x + (rnd() - 0.5) * 1.6 * s, (3 + l * 0.8) * s, z + (rnd() - 0.5) * 1.6 * s], [2.6 * s, 2.2 * s, 2.6 * s], rnd() * 3, ['#4caf63', '#5cc06f', '#3f9f5a'][l]);
      }
    }
  };

  // ---------- 摩天輪（hub） ----------
  const hubBody = (P, B, H) => {
    const { THREE } = H;
    const cz = -0.3, cy = 1.45, R = 0.95;
    const at = (x, y, z, rz, s) => B.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(...s)));
    // 基座
    P(B, 'cyl', [0, 0.06, cz], [1.7, 0.12, 1.0], 0, PINK);
    P(B, 'cyl', [0, 0.14, cz], [1.4, 0.05, 0.8], 0, '', 'yellow');
    // A 字形支架（前後各一組）
    for (const z of [cz - 0.16, cz + 0.16]) for (const s of [-1, 1]) {
      const ang = Math.atan2(0.62, cy - 0.1), len = Math.hypot(0.62, cy - 0.1);
      const m = at(s * 0.31, (cy + 0.1) / 2, z, s * ang, [1, 1, 1]);
      P(m, 'box', [0, 0, 0], [0.09, len, 0.07], 0, s > 0 ? BLUE : '#4c7fd6');
    }
    // 輪圈（直立 torus）、輻條、車廂
    for (const [rr, zz, w, col, n] of [[R, 0.1, 0.07, '#ffffff', 20], [R, -0.1, 0.07, '#ffffff', 20], [R * 0.55, 0, 0.05, YEL, 12]]) {   // 用短橫條拼出細輪圈（前後外圈各 20 段、內圈 12 段，把零件數讓給細節）
      const seg = 2 * Math.PI * rr / n * 1.06;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2;
        P(at(Math.cos(a) * rr, cy + Math.sin(a) * rr, cz + zz, a + Math.PI / 2, [1, 1, 1]), 'box', [0, 0, 0], [seg, w, 0.06], 0, k % 2 && rr === R ? PINK : col, k % 3 === 0 && rr === R ? 'yellow' : false);
      }
    }
    P(B, 'cyl', [0, cy, cz], [0.2, 0.4, 0.2], 0, VIO);
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 8;
      P(at(0, cy, cz, a, [1, 1, 1]), 'box', [0, 0, 0], [R * 2, 0.04, 0.05], 0, k % 2 ? '#ffffff' : PINK);
    }
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + 0.2, x = Math.cos(a) * R, y = cy + Math.sin(a) * R;
      P(B, 'box', [x, y - 0.07, cz], [0.2, 0.15, 0.2], 0, CANDY[k % 6]);
      P(B, 'cyl', [x, y + 0.02, cz], [0.22, 0.04, 0.22], 0, '', k % 2 ? 'yellow' : 'pink');
      P(B, 'sphere', [Math.cos(a) * R, y, cz - 0.0], [0.04, 0.04, 0.04], 0, '#ffffff');
    }
    P(B, 'sphere', [0, cy, cz + 0.12], [0.24, 0.24, 0.24], 0, '', 'white');
    // 前方小售票台
    P(B, 'rbox', [0.0, 0.2, 0.72], [0.4, 0.3, 0.1], 0, RED);
    P(B, 'box', [0, 0.2, 0.775], [0.3, 0.2, 0.01], 0, '', 'yellow');
    // 細節：每節車廂加圓錐車頂、輪輻末端燈泡、支架橫撐與腳座、頂旗、台階
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + 0.2, x = Math.cos(a) * R, y = cy + Math.sin(a) * R;
      P(B, 'cone', [x, y + 0.1, cz], [0.26, 0.09, 0.26], 0, k % 2 ? RED : '#ffffff');                       // 車廂圓錐頂
    }
    for (let k = 0; k < 8; k++) {                                                                           // 輪緣燈泡（輻條末端）
      const a = k * Math.PI / 4 + Math.PI / 8;
      P(B, 'sphere', [Math.cos(a) * (R + 0.04), cy + Math.sin(a) * (R + 0.04), cz + 0.0], [0.05, 0.05, 0.05], 0, '', k % 2 ? 'cyan' : 'yellow');
    }
    for (const z of [cz - 0.16, cz + 0.16]) P(B, 'box', [0, 0.5, z], [0.5, 0.04, 0.03], 0, '#ffffff');       // 支架橫撐
    for (const s of [-1, 1]) P(B, 'box', [s * 0.62, 0.16, cz], [0.18, 0.08, 0.5], 0, DARK);                 // 腳座
    P(B, 'cyl', [0, cy + R + 0.2, cz], [0.012, 0.22, 0.012], 0, STEEL);                                     // 輪頂旗桿
    P(B, 'box', [0.06, cy + R + 0.28, cz], [0.12, 0.07, 0.012], 0, PINK);
    for (let k = 0; k < 4; k++) P(B, 'sphere', [-0.6 + k * 0.4, 0.17, cz + 0.48], [0.04, 0.04, 0.04], 0, '', k % 2 ? 'pink' : 'yellow');   // 基座前緣燈泡
    P(B, 'box', [0, 0.04, 0.4], [0.5, 0.04, 0.16], 0, CREAM);                                               // 入口台階
  };

  // ---------- 主機：爆米花機 ----------
  const server = (rack, h) => {
    const { THREE, mat, mesh, geo, BOX, CYL, SPH_LO } = h;
    const cone = geo('park-cone', () => new THREE.ConeGeometry(1, 1, 16));
    rack.add(mesh(BOX, mat(DARK), [0, 0.03, 0], [0.5, 0.06, 0.4]));
    rack.add(mesh(BOX, mat(RED), [0, 0.2, 0], [0.44, 0.28, 0.34]));
    rack.add(mesh(BOX, mat('#fff7d6', { transparent: true, opacity: 0.85 }), [0, 0.5, 0], [0.4, 0.34, 0.3]));   // 玻璃櫃
    for (let k = 0; k < 7; k++) rack.add(mesh(SPH_LO, mat('#fff3b0'), [-0.14 + (k % 4) * 0.09, 0.4 + Math.floor(k / 4) * 0.12, (k % 2 - 0.5) * 0.14], [0.08, 0.08, 0.08]));
    rack.add(mesh(CYL, mat('#f4f0ea'), [-0.2, 0.5, 0.16], [0.02, 0.36, 0.02]));
    rack.add(mesh(CYL, mat('#f4f0ea'), [0.2, 0.5, 0.16], [0.02, 0.36, 0.02]));
    rack.add(mesh(cone, mat(YEL), [0, 0.76, 0], [0.5, 0.14, 0.4]));
    rack.add(mesh(CYL, mat(STEEL, { metalness: 0.4 }), [0.14, 0.82, -0.08], [0.03, 0.14, 0.03]));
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
    const bc = new THREE.Color(pl.color), hsl = {}; bc.getHSL(hsl); bc.setHSL(hsl.h, 1, 0.5);        // 固定明亮色，避免深色平台變灰球
    top.add(mesh(SPH, mat('#' + bc.getHexString(), { roughness: 0.25 }), [0, 0, 0], [0.24, 0.27, 0.24]));   // 氣球身體
    top.add(mesh(SPH, mat('#ffffff', { roughness: 0.3 }), [-0.05, 0.07, 0.085], [0.05, 0.035, 0.03], [0, 0, 0], false)); // 高光
    const tie = geo('park-cone', () => new THREE.ConeGeometry(1, 1, 12));
    top.add(mesh(tie, mat(pl.color), [0, -0.14, 0], [0.04, 0.04, 0.04], [Math.PI, 0, 0], false));      // 氣球結
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#231d3b', pl.eye, 'idle', 'arc') });
    top.add(mesh(BOX, faceMat, [0, 0.01, 0.115], [0.15, 0.1, 0.02], [0, 0, 0], false));               // 螢幕臉
    const tip = mesh(SPH_LO, mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.5 }), [0, 0.15, 0], [0.02, 0.02, 0.02], [0, 0, 0], false);
    top.add(tip);
    for (const s of [-1, 1]) top.add(mesh(SPH_LO, mat('#ffffff'), [s * 0.125, 0.0, 0.03], [0.05, 0.05, 0.05], [0, 0, 0], false));  // 小手套
    // 吊籃
    const basket = new THREE.Group(); basket.position.set(0, 0.06, 0); body.add(basket);
    basket.add(mesh(CYL, mat('#c98c4e'), [0, 0, 0], [0.1, 0.07, 0.1]));
    basket.add(mesh(CYL, mat(CREAM), [0, 0.04, 0], [0.11, 0.015, 0.11], [0, 0, 0], false));
    for (const s of [-1, 1]) basket.add(mesh(CYL, mat('#f4f0ea'), [s * 0.035, 0.11, 0], [0.007, 0.13, 0.007], [0, 0, s * 0.35], false)); // 細繩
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
      setFace(state) { faceMat.map = h.faceTexture('#231d3b', pl.eye, state, state === 'working' || state === 'thinking' ? 'round' : 'arc'); faceMat.needsUpdate = true; },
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


  // ---------- LLM 監控室：控台座位與後牆額度螢幕（座標都是 hub 中心；螢幕的 y 是離地板的高度） ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 1.0 : 1.75, yaw: Math.PI });     // 前排 6 張、後排 6 張，面向後牆（-z）
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.74, y: 1.05, z: -1.74, w: 0.68, h: 0.62, yaw: 0 });
  const monitorRoom = (P, B) => {                                                                   // 接在原本的能量站外觀後面畫；body 的原點在 z = -0.45，所以 hub 座標要加 0.45
    P(B, 'rbox', [0, 1.0, -1.35], [3.1, 1.5, 0.07], 0, '#5a3a6a');                                // 後牆：額度螢幕（動態）由 island.js 貼在牆前
    P(B, 'box', [0, 1.05, -1.31], [3.0, 0.95, 0.01], 0, '', 'pink');
    P(B, 'box', [0, 1.78, -1.35], [3.2, 0.07, 0.12], 0, '#ffd84d');                              // 牆頂橫樑
    P(B, 'box', [-1.4, 1.62, -1.3], [0.2, 0.06, 0.01], 0, '', 'green');
    P(B, 'box', [1.4, 1.62, -1.3], [0.2, 0.06, 0.01], 0, '', 'orange');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      const ck = ['#ff7eb6', '#7fd6c2', '#ffd84d'][(k + 1) % 3];
      const gl = glb(P, B, 'desk', [s.x, 0, z - 0.32], [0.78, 0.44 / 0.38440755, 0.78], 0);                                           // GLB 小桌（正面朝 +z 對著座位）
      if (!gl) {
      P(B, 'box', [s.x, 0.2, z - 0.3], [0.44, 0.4, 0.26], 0, ['#ff7eb6', '#7fd6c2', '#ffd84d'][k % 3]);    // 小售票亭
      P(B, 'box', [s.x, 0.42, z - 0.3], [0.5, 0.04, 0.32], 0, '#fff3d6');
      }
      P(B, 'rbox', [s.x, 0.54, z - 0.4], [0.32, 0.2, 0.03], 0, '#3a2a4a');                                  // 看板
      P(B, 'box', [s.x, 0.54, z - 0.383], [0.28, 0.16, 0.01], 0, '', k % 3 === 0 ? 'pink' : k % 3 === 1 ? 'cyan' : 'yellow');
      if (gl && glb(P, B, 'chairDesk', [s.x, 0, z], 0.95, Math.PI, { carpet: ck })) continue;              // GLB 彩色椅（面向 -z）
      P(B, 'cyl', [s.x, 0.03, z], [0.24, 0.04, 0.24], 0, '#fff3d6');                                       // 彩色椅
      P(B, 'rbox', [s.x, 0.22, z], [0.24, 0.05, 0.24], 0, ck);
      P(B, 'rbox', [s.x, 0.36, z + 0.1], [0.24, 0.22, 0.04], 0, ck);
    }
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  const SCENE = {
    id: 'park', name: '遊樂園', icon: '🎡',
    brand: { title: '🎡 遊樂園監控', blurb: '每個區域是一座園區，最多 6 項遊樂設施，每項是一支 API。設施頂上的燈號：綠＝正常運轉、黃＝排隊過久、紅＝停機維修。中央是 LLM 摩天輪：後方看板螢幕顯示訂閱額度，每個工作中的 AI Session 是一位園區機器人，坐在售票亭前做事。' },
    terms: { system: '園區', hub: 'LLM 摩天輪' },
    agentHome: 'hub',
    minutes: 1100,
    layout: { maxApis: 6, shape: 'rect', plate: { w: 3.8, d: 3.8 }, spacing: 1.0, links: false, groundFlush: true },   // 草地上的園區，以彩旗串連
    world: {
      terrain: false, noFireflies: false, noBob: true,
      ground: { day: '#45805d', night: '#173638', deepDay: '#2c5a46', deepNight: '#0e2228' },
      groundTex: {                                                                                  // 精品海濱公園草坪＋花徑微紋
        scale: 0.12,
        draw(g, size) {
          const S = size || 256;
          g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, S, S);
          for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.04)'; g.fillRect(0, i * S / 16, S, S / 16); }
          let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
          for (let i = 0; i < 48; i++) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(r() * S, r() * S, 2, 5); }
          const fc = ['rgba(255,255,255,.82)', 'rgba(255,226,130,.85)', 'rgba(255,154,204,.8)'];
          for (let i = 0; i < 16; i++) { g.fillStyle = fc[i % 3]; g.beginPath(); g.arc(r() * S, r() * S, 1.5, 0, 7); g.fill(); }
          for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(200,190,170,.42)'; g.beginPath(); g.arc(r() * S, r() * S, 2, 0, 7); g.fill(); }
        }
      },
      backdrop
    },
    pad: {
      tex: { top: { base: ['#ecc4d6', '#bbe3d4', '#f2e0ad', '#ecc4d6'], draw: candy }, pave: { base: '#f4e6c6', draw: wheelTile }, path: { base: '#efe8de', draw: stripes } },
      seam: 0.01, lip: '#d85c94', plazaEdge: '#f8c848', glow: '#ffcf6a', roughness: 0.56,
      underside: { type: 'none' }
    },
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>🎡</i>LLM 摩天輪', noTanks: true,
      screens: { max: 4, at: screenAt },          // 後牆的動態額度螢幕：每個訂閱帳號一塊（island.js 畫）
      seats: { count: SEATS, at: seatAt },        // 座位：工作中的 Session 機器人就坐在這裡（crew.js 用）
      coreGeo: 'sphere', coreScale: [0.3, 0.3, 0.3], coreY: 1.75, coreColor: '#fff0b0', coreEmissive: '#ffd24a', rings: false, glass: false, glow: '#ffcf6a',
      tank: { cap: YEL, base: '#ff7eb6', metal: 0.2 },
      body: hubBody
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


