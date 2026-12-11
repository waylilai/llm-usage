// =============================================================
//  場景包：🏢 辦公室
//  一個「區域」＝一個部門辦公區；每支 API＝一個工位／設備；主機＝機房機櫃；AI 員工＝實習機器人。
//  介面說明請看 cafe.js 開頭的註解。
// =============================================================
(window.IslandScenes ||= {}).office = (() => {
  const WHITE = '#f1f3f6', DESK = '#d8c3a0', GREY = '#8d96a3', GREY_D = '#4a5160', INK = '#242a35', NAVY = '#2f4066',
    GLASS = '#a9cde0', CHAIR = '#3b4a6b', STEEL = '#c5cbd4', PAPER = '#fbfaf5';
  const STICKY = ['#ffe27a', '#ff9fb5', '#8fd9a8', '#8ec5ff'];

  // ---------- 地板貼圖（每個房間不同材質；底色由程式先填好，這裡只畫紋路。貼圖座標是世界座標，相鄰房間接得起來） ----------
  const FLOORS = ['#d8d5ce', '#b88a52', '#cdbd9c', '#8fc4ab', '#8fa9cf', '#d9a0ac', '#ab9bd0'];   // 大廳（大理石）、木地板、米色地毯、薄荷、淡藍、粉紅、薰衣草
  const noise = (g, rnd, n, a) => {
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '20,30,50'},${a})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  };
  const wood = (g, rnd) => {                              // 木地板：橫向長板
    for (let y = 0; y < 256; y += 32) {
      const off = (y / 32) % 2 ? 90 : 0;
      for (let x = -off; x < 256; x += 180) {
        const l = (rnd() - 0.5) * 24;
        g.fillStyle = `rgba(${l > 0 ? '255,235,200' : '60,30,10'},${Math.abs(l) / 110})`; g.fillRect(x + 1, y + 1, 178, 30);
        g.strokeStyle = 'rgba(60,30,10,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke();
      }
      g.strokeStyle = 'rgba(60,30,10,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
    }
  };
  const carpet = (g, rnd) => {                            // 地毯：纖維雜點＋淡淡的方塊
    for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) {
      const l = (rnd() - 0.5) * 20;
      g.fillStyle = `rgba(${l > 0 ? '255,255,255' : '20,30,50'},${Math.abs(l) / 140})`; g.fillRect(x, y, 64, 64);
    }
    noise(g, rnd, 1000, 0.06);
    g.strokeStyle = 'rgba(40,50,70,.12)'; g.lineWidth = 1;
    for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  };
  const marble = (g, rnd) => {                            // 大廳：大理石方磚＋細紋
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      g.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,.4)' : 'rgba(120,130,150,.14)'; g.fillRect(x * 128, y * 128, 128, 128);
    }
    g.strokeStyle = 'rgba(110,120,140,.3)'; g.lineWidth = 1.5;
    for (let i = 0; i < 12; i++) {
      g.beginPath(); let px = rnd() * 256, py = rnd() * 256; g.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += (rnd() - 0.4) * 50; py += (rnd() - 0.5) * 40; g.lineTo(px, py); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(90,100,120,.45)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  };
  const floorDraw = (g, rnd, base) => {
    const i = FLOORS.indexOf(base);
    if (i === 0) marble(g, rnd); else if (i === 1) wood(g, rnd); else carpet(g, rnd);
  };
  const grassStripes = (g, s) => {                        // 草坪：割草條紋＋斑點（乘在草地綠上，128 灰＝不變）
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.035)'; g.fillRect(0, i * s / 8, s, s / 8); }
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.09)'; g.fillRect(r() * s, r() * s, 3, 3); }
  };

  // 工位排成整齊的辦公桌（面向前方）：後排 7 張、前排 6 張、核心兩側 4 張；先填後排、再填前排、最後是核心兩側
  const cells = (n) => {
    const r2 = [[0, 0.45], [0.6, 0.45], [-0.6, 0.45], [1.15, 0.45], [-1.15, 0.45]];
    const r1 = [0.85, -0.85, 1.4, -1.4].map(x => [x, -0.35]);
    const r3 = [0.75, -0.75, 1.3, -1.3].map(x => [x, 1.2]);
    const r0 = [[0.9, -0.8], [-0.9, -0.8]];
    return { size: 0.5, cells: [...r2, ...r1, ...r3, ...r0].slice(0, Math.max(n, 1)) };
  };
  // ---------- 設備（每支 API 一個工位／設備） ----------
  const ARCH = [
    // 0 雙螢幕開發工位
    (P, B) => {
      P(B, 'rbox', [0, 0.4, -0.05], [0.96, 0.05, 0.56], 0, DESK);
      P(B, 'box', [-0.42, 0.2, -0.05], [0.05, 0.4, 0.5], 0, WHITE);
      P(B, 'box', [0.42, 0.2, -0.05], [0.05, 0.4, 0.5], 0, WHITE);
      P(B, 'rbox', [-0.25, 0.64, -0.2], [0.44, 0.3, 0.04], -0.2, INK);
      P(B, 'box', [-0.25, 0.64, -0.175], [0.4, 0.26, 0.01], -0.2, '', 'cyan');
      P(B, 'rbox', [0.25, 0.64, -0.2], [0.44, 0.3, 0.04], 0.2, INK);
      P(B, 'box', [0.25, 0.64, -0.175], [0.4, 0.26, 0.01], 0.2, '', 'blue');
      P(B, 'box', [0, 0.46, -0.2], [0.1, 0.12, 0.03], 0, GREY_D);
      P(B, 'box', [0, 0.43, 0.06], [0.4, 0.02, 0.12], 0, GREY_D);
      P(B, 'cyl', [0.38, 0.45, 0.5], [0.09, 0.09, 0.09], 0, '#fbfaf5');
      P(B, 'cyl', [0, 0.2, 0.38], [0.04, 0.3, 0.04], 0, GREY_D);
      P(B, 'rbox', [0, 0.36, 0.38], [0.3, 0.06, 0.3], 0, CHAIR);
      P(B, 'rbox', [0, 0.56, 0.52], [0.3, 0.3, 0.05], 0, CHAIR);
      P(B, 'cyl', [0, 0.03, 0.38], [0.3, 0.04, 0.3], 0, GREY_D);
      return 0.8;
    },
    // 1 會議桌＋大螢幕
    (P, B) => {
      P(B, 'cyl', [0, 0.06, 0.08], [0.2, 0.12, 0.2], 0, GREY_D);
      P(B, 'cyl', [0, 0.2, 0.08], [0.06, 0.3, 0.06], 0, GREY_D);
      P(B, 'rbox', [0, 0.38, 0.1], [0.9, 0.05, 0.48], 0, '#c9a77a');
      for (const [x, z, r] of [[-0.3, 0.46, 0], [0.3, 0.46, 0], [-0.46, 0.1, 1.57], [0.46, 0.1, 1.57]]) P(B, 'rbox', [x, 0.22, z], [0.2, 0.2, 0.2], r, CHAIR);
      P(B, 'box', [0, 0.62, -0.38], [0.96, 0.52, 0.05], 0, INK);
      P(B, 'box', [0, 0.62, -0.35], [0.9, 0.46, 0.01], 0, '', 'blue');
      P(B, 'box', [-0.22, 0.58, -0.343], [0.3, 0.18, 0.01], 0, '#ffffff', 'white');
      P(B, 'box', [0.24, 0.5, -0.343], [0.32, 0.1, 0.01], 0, '', 'orange');
      P(B, 'box', [0, 0.18, -0.38], [0.1, 0.36, 0.05], 0, GREY_D);
      P(B, 'box', [0, 0.41, 0.1], [0.18, 0.02, 0.14], 0, PAPER);
      return 0.9;
    },
    // 2 影印機
    (P, B) => {
      P(B, 'rbox', [0, 0.24, 0], [0.8, 0.48, 0.6], 0, WHITE);
      P(B, 'box', [0, 0.51, 0.02], [0.82, 0.06, 0.62], 0, GREY_D);
      P(B, 'box', [0, 0.545, 0.02], [0.7, 0.02, 0.5], 0, PAPER);
      P(B, 'box', [0.22, 0.46, 0.31], [0.26, 0.05, 0.1], 0, INK);
      P(B, 'box', [0.22, 0.46, 0.362], [0.18, 0.03, 0.01], 0, '', 'green');
      P(B, 'box', [-0.12, 0.3, 0.302], [0.4, 0.05, 0.01], 0, GREY_D);
      P(B, 'box', [-0.12, 0.34, 0.4], [0.34, 0.02, 0.22], 0.12, PAPER);
      P(B, 'box', [-0.12, 0.16, 0.302], [0.4, 0.14, 0.01], 0, '#d5dae2');
      P(B, 'box', [0.3, 0.66, -0.12], [0.16, 0.1, 0.1], 0.3, PAPER);
      return 0.7;
    },
    // 3 白板＋便利貼牆
    (P, B) => {
      P(B, 'rbox', [0, 0.62, -0.05], [0.96, 0.62, 0.06], 0, STEEL);
      P(B, 'box', [0, 0.62, -0.015], [0.88, 0.54, 0.01], 0, PAPER);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) P(B, 'box', [-0.3 + i * 0.2, 0.78 - j * 0.17, -0.005], [0.14, 0.12, 0.01], (i * 3 + j) % 2 ? 0.08 : -0.06, STICKY[(i + j * 2) % 4]);
      P(B, 'box', [0.28, 0.4, -0.005], [0.3, 0.02, 0.01], 0, '#d9534f');
      for (const x of [-0.38, 0.38]) P(B, 'box', [x, 0.16, -0.05], [0.04, 0.32, 0.06], 0, GREY_D);
      P(B, 'box', [0, 0.28, 0.0], [0.5, 0.025, 0.07], 0, STEEL);
      P(B, 'cyl', [0.4, 0.12, 0.35], [0.2, 0.24, 0.2], 0, '#cfe6f2');
      P(B, 'cyl', [0.4, 0.3, 0.35], [0.16, 0.14, 0.16], 0, '#bfe4ff', 'blue');
      return 1.0;
    },
    // 4 咖啡角
    (P, B) => {
      P(B, 'rbox', [0, 0.2, 0], [0.96, 0.4, 0.5], 0, '#e9e3d8');
      P(B, 'box', [0, 0.42, 0], [1.0, 0.04, 0.54], 0, WHITE);
      P(B, 'rbox', [-0.2, 0.62, -0.05], [0.4, 0.36, 0.3], 0, INK);
      P(B, 'box', [-0.2, 0.7, 0.115], [0.22, 0.06, 0.01], 0, '', 'orange');
      P(B, 'box', [-0.2, 0.52, 0.12], [0.2, 0.04, 0.12], 0, GREY_D);
      P(B, 'cyl', [-0.2, 0.48, 0.12], [0.07, 0.06, 0.07], 0, PAPER);
      P(B, 'rbox', [0.28, 0.54, -0.05], [0.28, 0.22, 0.3], 0, '#d9534f');
      P(B, 'box', [0.28, 0.54, 0.105], [0.18, 0.14, 0.01], 0, '#1a1f28');
      for (let i = 0; i < 3; i++) P(B, 'cyl', [0.23 + i * 0.07, 0.47, 0.2], [0.08, 0.1, 0.08], 0, ['#f6c7d2', '#bfe4ff', '#f6e7b8'][i]);
      return 0.82;
    }
  ];

  // 區域中央的「系統核心」：部門接待台＋資訊立牌
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.06, 0], [1.15, 0.12, 1.15], 0, GREY_D);
    P(B, 'cyl', [0, 0.3, 0], [1.0, 0.36, 1.0], 0, WHITE);
    P(B, 'cyl', [0, 0.48, 0], [1.04, 0.05, 1.04], 0, '', 'cyan');
    P(B, 'cyl', [0, 0.54, 0], [1.08, 0.06, 1.08], 0, '#c9a77a');
    P(B, 'cyl', [0, 0.82, 0], [0.1, 0.5, 0.1], 0, GREY_D);
    P(B, 'rbox', [0, 1.02, 0], [0.62, 0.62, 0.07], 0, INK);
    P(B, 'box', [0, 1.02, 0.04], [0.54, 0.54, 0.01], 0, '', 'cyan');
    P(B, 'box', [0, 1.02, -0.04], [0.54, 0.54, 0.01], 0, '', 'cyan');
    P(B, 'box', [-0.12, 1.1, 0.05], [0.22, 0.16, 0.01], 0, '#ffffff', 'white');
    P(B, 'box', [0.14, 0.94, 0.05], [0.2, 0.06, 0.01], 0, '', 'orange');
    P(B, 'box', [0, 0.22, 0.5], [0.4, 0.2, 0.02], 0, NAVY);
    P(B, 'box', [0, 1.38, 0], [0.5, 0.05, 0.1], 0, GREY_D);
  };
  // ---------- 房間內部的隔間牆：後牆、左牆是高隔間（白底座＋玻璃），前牆、右牆只是低矮底座，每面中間留 0.9 寬門洞 ----------
  const decorate = (P, isl, rnd, idx, isHub, H) => {
    const { TOP } = H, { hx, hz } = H.SHAPE, wx = hx - 0.05, wz = hz - 0.05;
    const GL = '#9fd0ea';
    // len：牆長；高牆＝底座 0.2＋玻璃到 0.75，每約 1.3 一根白柱；低牆＝0.16 高的白底座
    const wall = (cx, cz, len, alongX, high) => {
      const seg = (len - 0.9) / 2, off = 0.45 + seg / 2;
      for (const s of [-1, 1]) {
        const x = alongX ? cx + off * s : cx, z = alongX ? cz : cz + off * s, sx = alongX ? seg : 0.07, sz = alongX ? 0.07 : seg;
        if (!high) { P(null, 'box', [x, TOP + 0.08, z], [sx, 0.16, sz], 0, WHITE); continue; }
        P(null, 'box', [x, TOP + 0.1, z], [sx, 0.2, sz], 0, WHITE);                                           // 白色底座
        P(null, 'box', [alongX ? x : cx, TOP + 0.48, alongX ? cz : z], [alongX ? seg : 0.025, 0.56, alongX ? 0.025 : seg], 0, GL);   // 玻璃
        P(null, 'box', [x, TOP + 0.76, z], [alongX ? seg : 0.05, 0.03, alongX ? 0.05 : seg], 0, WHITE);        // 上框
        const nP = Math.max(0, Math.round(seg / 1.3) - 1);                                                     // 中間的柱子
        for (let k = 1; k <= nP; k++) {
          const t = -seg / 2 + seg * k / (nP + 1);
          P(null, 'box', [alongX ? x + t : cx, TOP + 0.39, alongX ? cz : z + t], [0.06, 0.78, 0.06], 0, WHITE);
        }
        P(null, 'box', [alongX ? cx + (off + seg / 2) * s : cx, TOP + 0.39, alongX ? cz : cz + (off + seg / 2) * s], [0.07, 0.78, 0.07], 0, WHITE);   // 外端柱
        P(null, 'box', [alongX ? cx + 0.45 * s : cx, TOP + 0.39, alongX ? cz : cz + 0.45 * s], [0.07, 0.78, 0.07], 0, WHITE);                       // 門框柱
      }
    };
    wall(0, -wz, 2 * wx, true, true);                                                                           // 後牆（高）
    wall(-wx, 0, 2 * wz, false, true);                                                                          // 左牆（高）
    const plant = (qx, qz, sc) => {
      P(null, 'rbox', [qx, TOP + 0.12 * sc, qz], [0.22 * sc, 0.24 * sc, 0.22 * sc], 0, WHITE);
      for (let l = 0; l < 4; l++) P(null, 'ico', [qx + (rnd() - 0.5) * 0.18, TOP + (0.3 + rnd() * 0.22) * sc, qz + (rnd() - 0.5) * 0.18], [0.2 * sc, 0.24 * sc, 0.2 * sc], rnd() * 3, ['#3f7a52', '#4f9060', '#2f6a48'][l % 3]);
    };
    const dx = hx - 2.6, dz = hz - 2.08;                                                                         // 家具位置以標準房間（5.2×4.16）設計，房間大小不同時跟著牆移動
    const F = (B, k, p, ...r) => P(B, k, [p[0] + (Math.abs(p[0]) > 2.1 ? Math.sign(p[0]) * dx : 0), p[1], p[2] + (p[2] < -1.6 ? -dz : 0)], ...r);
    const mon = (x, z, rot, c) => {                                                                              // 發光螢幕（正面朝 +z，rot 繞 Y）
      F(null, 'box', [x, TOP + 0.5, z], [0.3, 0.2, 0.03], rot, INK); F(null, 'box', [x + Math.sin(rot) * 0.0, TOP + 0.5, z + 0.017], [0.27, 0.17, 0.01], rot, '', c);
    };
    // PM：專案看板（白板＋便利貼），後牆邊
    F(null, 'box', [-1.55, TOP + 0.5, -1.86], [0.85, 0.55, 0.05], 0, '#cfd6e0'); F(null, 'box', [-1.55, TOP + 0.5, -1.83], [0.78, 0.48, 0.02], 0, PAPER);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) F(null, 'box', [-1.85 + i * 0.2, TOP + 0.62 - j * 0.14, -1.815], [0.13, 0.1, 0.01], 0, STICKY[(i + j) % 4]);
    for (const s of [-1, 1]) F(null, 'box', [-1.55 + s * 0.38, TOP + 0.12, -1.86], [0.04, 0.24, 0.05], 0, GREY_D);
    // SA：分析工作台（雙螢幕＋文件）
    F(null, 'box', [1.75, TOP + 0.34, -1.82], [0.72, 0.04, 0.36], 0, DESK); for (const s of [-1, 1]) F(null, 'box', [1.75 + s * 0.32, TOP + 0.17, -1.82], [0.04, 0.34, 0.32], 0, WHITE);
    mon(1.62, -1.88, 0.15, 'cyan'); mon(1.9, -1.88, -0.15, 'blue'); F(null, 'box', [1.75, TOP + 0.37, -1.7], [0.2, 0.01, 0.14], 0, PAPER);
    // RD：開發工位（雙螢幕＋機械鍵盤）
    F(null, 'box', [0.95, TOP + 0.34, -1.82], [0.64, 0.04, 0.36], 0, DESK); for (const s of [-1, 1]) F(null, 'box', [0.95 + s * 0.28, TOP + 0.17, -1.82], [0.04, 0.34, 0.32], 0, WHITE);
    mon(0.83, -1.88, 0.15, 'green'); mon(1.07, -1.88, -0.15, 'cyan'); F(null, 'box', [0.95, TOP + 0.37, -1.68], [0.3, 0.02, 0.1], 0, GREY_D); F(null, 'box', [0.95, TOP + 0.385, -1.68], [0.26, 0.005, 0.07], 0, '', 'violet');
    // UX：訪談便利貼牆（左牆邊，正面朝 +x）
    F(null, 'box', [-2.42, TOP + 0.5, -0.95], [0.05, 0.6, 0.9], 0, '#cfd6e0'); F(null, 'box', [-2.395, TOP + 0.5, -0.95], [0.02, 0.54, 0.84], 0, PAPER);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) F(null, 'box', [-2.38, TOP + 0.65 - j * 0.15, -1.25 + i * 0.2], [0.01, 0.1, 0.13], 0, STICKY[(i * 2 + j) % 4]);
    // UI：設計工位（繪圖板螢幕＋色票）
    F(null, 'box', [-2.28, TOP + 0.34, 0.95], [0.36, 0.04, 0.8], 0, DESK); for (const s of [-1, 1]) F(null, 'box', [-2.28, TOP + 0.17, 0.95 + s * 0.35], [0.32, 0.34, 0.04], 0, WHITE);
    F(null, 'box', [-2.3, TOP + 0.45, 0.95], [0.04, 0.3, 0.5], 0, INK); F(null, 'box', [-2.275, TOP + 0.45, 0.95], [0.01, 0.26, 0.46], 0, '', 'pink');
    for (let i = 0; i < 4; i++) F(null, 'box', [-2.18, TOP + 0.37, 0.7 + i * 0.1], [0.06, 0.01, 0.07], 0, ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff'][i]);
    // WM：網路機櫃與設備角（右牆邊）
    F(null, 'box', [2.33, TOP + 0.4, -0.95], [0.36, 0.8, 0.6], 0, '#2c3340');
    for (let k = 0; k < 4; k++) { F(null, 'box', [2.147, TOP + 0.15 + k * 0.18, -0.95], [0.01, 0.1, 0.5], 0, k % 2 ? GREY_D : STEEL); F(null, 'box', [2.14, TOP + 0.15 + k * 0.18, -1.12], [0.01, 0.03, 0.05], 0, '', k % 2 ? 'orange' : 'green'); }
    // MKT：電話與簡報區（發表螢幕＋電話）
    F(null, 'box', [2.42, TOP + 0.55, 0.95], [0.04, 0.5, 0.8], 0, INK); F(null, 'box', [2.395, TOP + 0.55, 0.95], [0.01, 0.44, 0.74], 0, '', 'pink');
    F(null, 'box', [2.28, TOP + 0.34, 0.95], [0.3, 0.04, 0.5], 0, DESK); for (const s of [-1, 1]) F(null, 'box', [2.28, TOP + 0.17, 0.95 + s * 0.22], [0.26, 0.34, 0.04], 0, WHITE);
    F(null, 'box', [2.25, TOP + 0.38, 0.9], [0.1, 0.04, 0.14], 0, INK); F(null, 'cyl', [2.33, TOP + 0.4, 1.05], [0.08, 0.08, 0.08], 0, '#fbfaf5');
    F(null, 'cyl', [hx - 0.28, TOP + 0.17, 1.55], [0.16, 0.34, 0.16], 0, '#cfe6f2'); F(null, 'cyl', [hx - 0.28, TOP + 0.4, 1.55], [0.13, 0.14, 0.13], 0, '#bfe4ff', 'blue');   // 飲水機    plant(-hx + 0.3, hz - 0.2, 0.9); plant(-hx + 0.3, 1.5, 0.7);
  };

  // ---------- 整棟建築：共用地基、走廊地板、後牆與左牆（窗戶）、前緣與右緣的低欄杆、空格子的休息區、大廳入口 ----------
  const assemble = (P, ctx, H) => {
    const { TOP } = H, { bbox, hx, hz } = ctx, BX = 0.3;
    const minX = bbox.minX, maxX = bbox.maxX, minZ = bbox.minZ, maxZ = bbox.maxZ, W = maxX - minX, D = maxZ - minZ, cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    P(null, 'box', [cx, TOP - 0.15 - 0.26, cz], [W + 2 * BX, 0.52, D + 2 * BX], 0, '#f4f1ea');                  // ① 共用地基（白色厚底板，一路下到地面）
    P(null, 'box', [cx, TOP - 0.2, cz], [W + 2 * BX + 0.02, 0.05, D + 2 * BX + 0.02], 0, '#b9c2cf');            // 地基腰線
    // 各房間的地板顏色（木地板、地毯…）：直接鋪在每個房間上，不同房間不同色（大廳是大理石，用 pad.tex）
    let fi = 0;
    for (const c of ctx.cells) {
      if (c.hub) continue;
      const col = FLOORS[1 + (fi++) % (FLOORS.length - 1)], x = c.x, z = c.z;
      P(null, 'box', [x, TOP + 0.0035, z], [2 * hx, 0.002, 2 * hz], 0, col);
      if (col === FLOORS[1]) for (let k = -4; k <= 4; k++) P(null, 'box', [x, TOP + 0.0052, z + k * 0.45], [2 * hx, 0.001, 0.02], 0, '#8f6a3c');   // 木板縫
      else if (col === FLOORS[2] || col === FLOORS[4]) for (let k = -2; k <= 2; k++) P(null, 'box', [x + k * 1.0, TOP + 0.0052, z], [0.015, 0.001, 2 * hz], 0, '#9aa6b8');
    }    // ② 外牆：後牆、左牆（高 0.9、有窗）；前緣、右緣只有低欄杆
    const WALL = '#f6ecdc', GLASS = '#8ec9ec', t = 0.12, wy = TOP + 0.45;
    const bz = minZ - 0.15, lx = minX - 0.15;
    P(null, 'box', [cx - 0.15, wy, bz], [W + 2 * BX, 0.9, t], 0, WALL);
    P(null, 'box', [lx, wy, cz - 0.15], [t, 0.9, D + 2 * BX], 0, WALL);
    P(null, 'box', [cx - 0.15, TOP + 0.92, bz], [W + 2 * BX + 0.04, 0.04, t + 0.04], 0, WHITE);                  // 牆頂
    P(null, 'box', [lx, TOP + 0.92, cz - 0.15], [t + 0.04, 0.04, D + 2 * BX + 0.04], 0, WHITE);
    P(null, 'box', [cx - 0.15, TOP + 0.05, bz + 0.065], [W + 2 * BX, 0.1, 0.012], 0, '#d9cdb8');                 // 踢腳板
    P(null, 'box', [lx + 0.065, TOP + 0.05, cz - 0.15], [0.012, 0.1, D + 2 * BX], 0, '#d9cdb8');
    const win = (x, z, alongX, k) => {                                                                          // 一扇窗：白框＋藍玻璃＋夜晚亮燈
      const sx = alongX ? 1 : 0, ww = 0.9, wh = 0.5, fy = TOP + 0.58;
      P(null, 'box', [x, fy, z], alongX ? [ww + 0.08, wh + 0.08, 0.014] : [0.014, wh + 0.08, ww + 0.08], 0, WHITE);
      P(null, 'box', [x + (alongX ? 0 : 0.004), fy, z + (alongX ? 0.004 : 0)], alongX ? [ww, wh, 0.016] : [0.016, wh, ww], 0, GLASS);
      P(null, 'box', [x + (alongX ? 0 : 0.012), fy + 0.2, z + (alongX ? 0.012 : 0)], alongX ? [ww - 0.1, 0.04, 0.01] : [0.01, 0.04, ww - 0.1], 0, '', k % 3 ? 'cyan' : 'yellow');
      P(null, 'box', [x + (alongX ? 0 : 0.006), fy, z + (alongX ? 0.006 : 0)], alongX ? [0.03, wh, 0.016] : [0.016, wh, 0.03], 0, WHITE);   // 窗櫺
    };
    let k = 0;
    for (let x = minX + 0.55; x < maxX - 0.3; x += 1.4) win(x, bz + t / 2 + 0.006, true, k++);
    for (let z = minZ + 0.55; z < maxZ - 0.3; z += 1.4) win(lx + t / 2 + 0.006, z, false, k++);
    const rail = (x, z, sx, sz) => {                                                                            // 低欄杆：白矮牆＋細玻璃
      P(null, 'box', [x, TOP + 0.05, z], [sx, 0.1, sz], 0, WHITE);
      P(null, 'box', [x, TOP + 0.13, z], [sx > sz ? sx : 0.012, 0.06, sx > sz ? 0.012 : sz], 0, '#9fd0ea');
    };
    const fz = maxZ + 0.15, rx = maxX + 0.15, gapD = 0.95;                                                      // 前欄杆（中間留大門）
    const lenL = (-gapD) - (minX - BX), lenR = (maxX + BX) - gapD;
    rail((minX - BX - gapD) / 2, fz, lenL, 0.07); rail((maxX + BX + gapD) / 2, fz, lenR, 0.07);
    rail(rx, cz + 0.15, 0.07, D + 2 * BX);                                                                      // 右欄杆
    // ④ 大廳入口：玻璃大門＋雨遮＋台階
    for (const s of [-1, 1]) {
      P(null, 'box', [s * gapD, TOP + 0.42, fz], [0.08, 0.84, 0.09], 0, WHITE);                                 // 門框
      P(null, 'box', [s * 0.46, TOP + 0.4, fz], [0.84, 0.74, 0.02], 0, '#a8d8f0');                              // 玻璃門
      P(null, 'box', [s * 0.46, TOP + 0.4, fz + 0.012], [0.03, 0.74, 0.02], 0, WHITE);
      P(null, 'box', [s * gapD, TOP + 0.5, fz + 0.62], [0.05, 1.0, 0.05], 0, WHITE);                            // 雨遮立柱
    }
    P(null, 'box', [0, TOP + 0.86, fz], [2.0, 0.08, 0.1], 0, WHITE);
    P(null, 'box', [0, TOP + 0.84, fz + 0.01], [1.7, 0.06, 0.02], 0, '', 'cyan');                               // 門楣發光條
    P(null, 'box', [0, TOP + 1.02, fz + 0.32], [2.3, 0.06, 0.86], 0, NAVY);                                     // 雨遮
    P(null, 'box', [0, TOP + 0.995, fz + 0.75], [2.3, 0.02, 0.04], 0, '', 'cyan');
    P(null, 'box', [0, TOP - 0.3, maxZ + BX + 0.17], [2.0, 0.3, 0.34], 0, '#e4dfd4');                            // 台階（兩階）
    P(null, 'box', [0, TOP - 0.385, maxZ + BX + 0.5], [2.0, 0.14, 0.32], 0, '#d6d0c4');
    P(null, 'box', [0, TOP - 0.0085, fz + 0.2], [1.9, 0.003, 0.4], 0, '#c9a77a');                               // 門口踏墊
    // ③ 空格子：休息區（圓毯、沙發、圓桌、盆栽、飲水機）
    for (const c of ctx.emptyCells) {
      const x = c.x, z = c.z;
      P(null, 'box', [x, TOP - 0.003, z], [2 * hx - 0.04, 0.004, 2 * hz - 0.04], 0, '#e7d9c5');
      P(null, 'cyl', [x, TOP - 0.0, z + 0.1], [1.7, 0.006, 1.7], 0, '#7fa6c9');                                   // 圓毯
      P(null, 'rbox', [x - 0.5, TOP + 0.14, z - 1.15], [1.3, 0.28, 0.5], 0, NAVY);                                // 沙發
      P(null, 'rbox', [x - 0.5, TOP + 0.38, z - 1.35], [1.3, 0.28, 0.12], 0, NAVY);
      P(null, 'rbox', [x - 0.5, TOP + 0.24, z - 0.5], [0.2, 0.14, 0.14], 0, '#e8a0a8');
      P(null, 'cyl', [x, TOP + 0.15, z + 0.1], [0.5, 0.04, 0.5], 0, '#c9a77a');                                   // 圓桌
      P(null, 'cyl', [x, TOP + 0.07, z + 0.1], [0.06, 0.14, 0.06], 0, GREY_D);
      P(null, 'cyl', [x + 0.1, TOP + 0.22, z + 0.05], [0.08, 0.1, 0.08], 0, '#fbfaf5');
      P(null, 'cyl', [x + 1.7, TOP + 0.17, z - 1.4], [0.16, 0.34, 0.16], 0, '#cfe6f2');                           // 飲水機
      P(null, 'cyl', [x + 1.7, TOP + 0.4, z - 1.4], [0.13, 0.14, 0.13], 0, '#bfe4ff', 'blue');
      for (const [px, pz] of [[-1.9, 1.5], [1.9, 1.5]]) {
        P(null, 'rbox', [x + px, TOP + 0.13, z + pz], [0.26, 0.26, 0.26], 0, WHITE);
        for (let l = 0; l < 4; l++) P(null, 'ico', [x + px + (l % 2 - 0.5) * 0.12, TOP + 0.36 + (l > 1 ? 0.12 : 0), z + pz + ((l >> 1) - 0.5) * 0.1], [0.24, 0.28, 0.24], l * 1.3, ['#3f7a52', '#4f9060', '#2f6a48'][l % 3]);
      }
    }
    // 外面的灌木叢（沿前緣兩側與右側）
    for (let i = 0; i < 6; i++) for (const [x, z] of [[minX + 0.6 + i * (W / 5.5) * 0.9, maxZ + BX + 0.35], [maxX + BX + 0.35, minZ + 1 + i * (D / 5.5)]]) {
      if (Math.abs(x) < 1.6 && z > maxZ) continue;
      P(null, 'ico', [x, TOP - 0.45 + 0.17, z], [0.5, 0.36, 0.5], i, ['#4f9a5a', '#5aa862'][i % 2]);
    }
  };

  // ---------- 城市外圍：樹林＋遠處玻璃帷幕大樓（離建築遠一點） ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H, M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    for (let i = 0; i < 36; i++) {                                                                              // 樹林
      const a = i / 36 * Math.PI * 2 + rnd() * 0.15, r = 30 + rnd() * 16, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 1.4 + rnd() * 0.9;
      P(null, 'cyl', [x, 0.9 * s - 0.5, z], [0.45 * s, 1.8 * s, 0.45 * s], 0, '#6e5442');
      for (let l = 0; l < 3; l++) P(null, 'ico', [x + (rnd() - 0.5) * 1.2 * s, (2.0 + l * 0.5) * s - 0.5, z + (rnd() - 0.5) * 1.2 * s], [2.4 * s, 2 * s, 2.4 * s], rnd() * 3, ['#4f8a46', '#5f9a4f', '#3f7a45'][l % 3]);
    }
    const N = 30, GL = ['#6f93b5', '#5a7fa6', '#86a6c4', '#4c6a8f', '#9db8cc'], WIN = ['amber', 'amber', 'white', 'cyan', 'yellow'];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + (rnd() - 0.5) * 0.08, r = 66 + rnd() * 22;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      const w = 7 + rnd() * 6, d = 7 + rnd() * 4, h = 12 + rnd() * rnd() * 36 + (i % 5 === 0 ? 10 : 0);
      const B = M(x, -0.5, z, face, [w, h, d]);
      P(B, 'box', [0, 0.5, 0], [1, 1, 1], 0, GL[i % GL.length]);
      P(B, 'box', [0, 1.012, 0], [0.82, 0.03, 0.82], 0, '#3c4658');
      const cols = 3, rows = Math.min(3, 1 + Math.floor(h / 14));
      for (let c = 0; c < cols; c++) for (let rr = 0; rr < rows; rr++) {
        if (rnd() < 0.3) continue;
        P(B, 'box', [(c + 0.5) / cols - 0.5, 0.14 + (rr + 0.5) / rows * 0.74, 0.502], [0.2, 0.55 / rows * 0.7, 0.01], 0, '', WIN[(i + c + rr) % WIN.length]);
      }
    }
  };

  // ---------- 主機：機房機櫃（黃燈冒煙、紅燈著火） ----------
  const server = (rack, h) => {
    const { THREE, mat, mesh, BOX, CYL, SPH_LO } = h;
    const dark = mat('#1d222c', { roughness: 0.5 }), steel = mat(STEEL, { metalness: 0.4, roughness: 0.4 });
    rack.add(mesh(BOX, mat(GREY_D), [0, 0.03, 0], [0.5, 0.06, 0.42]));                                          // 底座
    rack.add(mesh(BOX, mat('#2c3340', { roughness: 0.45 }), [0, 0.37, 0], [0.44, 0.62, 0.36]));                // 機櫃本體
    for (let k = 0; k < 5; k++) {                                                                               // 一台一台的伺服器面板
      rack.add(mesh(BOX, k % 2 ? dark : steel, [0, 0.14 + k * 0.1, 0.182], [0.38, 0.08, 0.012], [0, 0, 0], false));
      rack.add(mesh(BOX, mat(['#43b581', '#4aa3ff', '#43b581', '#ffb454', '#4aa3ff'][k], { emissive: ['#43b581', '#4aa3ff', '#43b581', '#ffb454', '#4aa3ff'][k], emissiveIntensity: 0.8 }), [-0.14, 0.14 + k * 0.1, 0.19], [0.03, 0.02, 0.006], [0, 0, 0], false));
    }
    rack.add(mesh(BOX, mat(GREY_D), [0, 0.7, 0], [0.48, 0.04, 0.4]));                                           // 頂板
    for (const x of [-0.15, 0.15]) rack.add(mesh(CYL, dark, [x, 0.73, 0], [0.09, 0.02, 0.09], [0, 0, 0], false)); // 風扇口
    const leds = [];
    for (let k = 0; k < 3; k++) { const led = mesh(BOX, h.ledMat, [0.1 + k * 0.0, 0.14 + (k + 0) * 0.0 + 0.5 - k * 0.0, 0.19], [0.04, 0.025, 0.008], [0, 0, 0], false); led.position.set(0.12, 0.58 - k * 0.07 + 0.04 * 0, 0.19); rack.add(led); leds.push(led); }
    const tip = mesh(SPH_LO, h.ledMat, [0, 0.79, 0], [0.025, 0.025, 0.025], [0, 0, 0], false);
    rack.add(tip);
    return { leds, tip, fan: null, smokeY: 0.78, fireY: 0.5 };
  };

  // ---------- AI 員工：實習機器人（圓潤身體、螢幕臉、抱文件夾） ----------
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, SPH, SPH_LO, BOX, CYL } = h;
    const body = new THREE.Group();
    const white = mat('#f6f7fa', { roughness: 0.35 }), accent = mat(pl.color, { roughness: 0.4 }), dark = mat('#2a3040', { roughness: 0.5 });
    // 腳
    for (const s of [-1, 1]) body.add(mesh(SPH, dark, [s * 0.04, 0.03, 0.01], [0.04, 0.03, 0.055]));
    // 身體
    const torso = new THREE.Group(); torso.position.set(0, 0.15, 0); body.add(torso);
    torso.add(mesh(SPH, white, [0, 0, 0], [0.085, 0.095, 0.075]));
    torso.add(mesh(CYL, accent, [0, 0.03, 0], [0.083, 0.025, 0.074]));                                         // 領帶色帶（平台色）
    torso.add(mesh(BOX, accent, [0, 0.0, 0.07], [0.02, 0.07, 0.01], [0, 0, 0], false));                         // 領帶
    // 頭
    const head = new THREE.Group(); head.position.set(0, 0.31, 0); body.add(head);
    head.add(mesh(SPH, white, [0, 0, 0], [0.1, 0.085, 0.085]));
    head.add(mesh(BOX, dark, [0, -0.002, 0.07], [0.135, 0.075, 0.02], [0, 0, 0], false));                       // 螢幕外框
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#102033', pl.eye, 'idle', 'round') });
    head.add(mesh(BOX, faceMat, [0, -0.002, 0.082], [0.12, 0.06, 0.004], [0, 0, 0], false));                    // 螢幕臉
    for (const s of [-1, 1]) head.add(mesh(CYL, accent, [s * 0.098, 0, 0], [0.03, 0.025, 0.03], [0, 0, Math.PI / 2])); // 耳機
    head.add(mesh(CYL, dark, [0, 0.09, 0], [0.01, 0.05, 0.01], [0, 0, 0], false));                              // 天線
    const tip = mesh(SPH_LO, mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.5 }), [0, 0.12, 0], [0.016, 0.016, 0.016], [0, 0, 0], false);
    head.add(tip);
    // 左手：抱著文件夾
    const armL = new THREE.Group(); armL.position.set(-0.085, 0.19, 0.01); body.add(armL);
    armL.add(mesh(SPH, white, [-0.012, -0.03, 0.02], [0.025, 0.05, 0.025]));
    const folder = mesh(BOX, mat('#f0a73a', { roughness: 0.6 }), [0.02, -0.06, 0.07], [0.1, 0.12, 0.018], [0, 0, 0.08]); armL.add(folder);
    armL.add(mesh(BOX, mat(PAPER), [0.02, -0.055, 0.082], [0.08, 0.1, 0.004], [0, 0, 0.08], false));            // 露出的紙
    // 右手：會舉手
    const armR = new THREE.Group(); armR.position.set(0.085, 0.19, 0.0); body.add(armR);
    armR.add(mesh(SPH, white, [0.012, -0.035, 0], [0.025, 0.05, 0.025]));
    armR.add(mesh(SPH, accent, [0.016, -0.075, 0], [0.026, 0.026, 0.026]));
    return {
      body, tip, raisesHand: true,                                                                               // 自己的右手會舉，不用另外加手
      setFace(state) { faceMat.map = h.faceTexture('#102033', pl.eye, state, state === 'idle' || state === 'gone' ? 'arc' : 'round'); faceMat.needsUpdate = true; },
      update(time, st, busy) {                                                                                   // 工作中：點頭、晃身；等批准：舉手
        const waiting = st.state === 'waiting';
        head.rotation.x = busy ? 0.12 + Math.sin(time * 7) * 0.1 : (waiting ? 0 : Math.sin(time * 1.3) * 0.03);
        torso.rotation.z = busy ? Math.sin(time * 4) * 0.04 : 0;
        armL.rotation.x = busy ? Math.sin(time * 7 + 1) * 0.08 : 0;
        armR.rotation.z = waiting ? -2.6 + Math.sin(time * 8) * 0.25 : (busy ? Math.sin(time * 7) * 0.2 : 0.1);
        body.position.y = busy ? Math.abs(Math.sin(time * 4)) * 0.008 : 0;
      }
    };
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  return {
    id: 'office', name: '辦公室', icon: '🏢',
    brand: { title: '🏢 辦公室監控', blurb: '每個區域是一個部門辦公區，每個工位／設備是一支 API。設備頂上的燈號反映最近 1 小時的狀況，機櫃冒煙就是出事了。' },
    terms: { system: '部門', hub: 'LLM 大廳' },
    minutes: 1000,
    world: {
      terrain: false, noFireflies: true, noBob: true, clouds: false,
      ground: { day: '#86b45e', night: '#243a2c', deepDay: '#6f9a4e', deepNight: '#1a2a20' },
      groundTex: { scale: 0.12, draw: grassStripes },
      backdrop
    },
    pad: {
      tex: { top: { base: FLOORS, draw: floorDraw } },
      lip: '#d9d5cc', glow: '#7fd0ff', roughness: 0.85,
      seam: 0, noLip: true, noBand: true, noPath: true, noPlaza: true,
      underside: { type: 'none' }
    },
    layout: { shape: 'rect', plate: { w: 4.0, d: 3.2 }, spacing: 1.0, links: false, groundDrop: 0.45, cells },
    assemble,
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.18, 0.18, 0.18], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>🏢</i>LLM 大廳', coreGeo: 'ico', coreScale: [0.26, 0.26, 0.26], coreY: 2.15, coreColor: '#bfe9ff', coreEmissive: '#4aa3ff', rings: false, glass: false, glow: '#7fd0ff',
      tank: { cap: '#c5cbd4', base: '#3a4358', metal: 0.5 },
      body(P, B) {
        P(B, 'cyl', [0, 0.08, 0], [1.7, 0.16, 1.7], 0, GREY_D);
        P(B, 'cyl', [0, 0.22, 0], [1.56, 0.12, 1.56], 0, '', 'cyan');                                           // 地台燈帶
        P(B, 'cyl', [0, 0.32, 0], [1.6, 0.1, 1.6], 0, WHITE);
        // 後方指揮牆：三塊大螢幕呈弧形
        for (const [ang, w] of [[-0.62, 0.62], [0, 0.78], [0.62, 0.62]]) {
          const x = Math.sin(ang) * 0.62, z = -Math.cos(ang) * 0.62;
          P(B, 'rbox', [x, 1.0, z], [w, 1.1, 0.07], ang, INK);
          P(B, 'box', [x + Math.sin(ang) * 0.0 + Math.sin(ang) * -0.0, 1.0, z + 0.04], [w - 0.08, 1.0, 0.01], ang, '', 'blue');
        }
        P(B, 'box', [0, 1.1, -0.57], [0.3, 0.2, 0.01], 0, '#ffffff', 'white');
        P(B, 'box', [-0.4, 0.95, -0.52], [0.2, 0.3, 0.01], -0.62, '', 'green');
        P(B, 'box', [0.4, 1.2, -0.52], [0.2, 0.18, 0.01], 0.62, '', 'orange');
        P(B, 'box', [0, 1.66, -0.62], [1.7, 0.06, 0.12], 0, GREY_D);                                            // 牆頂橫樑
        // 接待櫃檯（弧形，由三段拼成），放在中前方
        P(B, 'rbox', [0, 0.55, 0.24], [0.9, 0.42, 0.26], 0, WHITE);
        P(B, 'box', [0, 0.78, 0.24], [0.96, 0.05, 0.32], 0, '#c9a77a');
        P(B, 'box', [0, 0.57, 0.375], [0.7, 0.05, 0.01], 0, '', 'cyan');
        P(B, 'rbox', [-0.15, 0.95, 0.2], [0.3, 0.22, 0.04], -0.2, INK);                                         // 櫃檯上的螢幕
        P(B, 'box', [-0.15, 0.95, 0.225], [0.26, 0.18, 0.01], -0.2, '', 'cyan');
        P(B, 'cyl', [0.25, 0.86, 0.22], [0.08, 0.1, 0.08], 0, '#fbfaf5');                                       // 咖啡杯
        P(B, 'rbox', [0.28, 0.5, -0.1], [0.3, 0.1, 0.3], 0.4, NAVY);                                            // 沙發
      }
    },
    server, bot,
    packet: false,
    crew: {
      stations: (H) => { const { hx, hz } = H.SHAPE, sx = hx - 0.6, bz = -(hz - 0.6); return {
        PM: [{ x: -1.55, z: bz, yaw: Math.PI, act: '📋', label: '專案看板', sway: 'look', say: ['這張卡片要往右移一格', '進度條還差一點點', '誰認領這張便利貼？'] }],
        SA: [{ x: 1.75, z: bz, yaw: Math.PI, act: '📊', label: '分析工作台', sway: 'type', say: ['這個欄位的定義要再確認', '我來畫一下流程圖', '需求文件又更新了'] }],
        RD: [{ x: 0.95, z: bz, yaw: Math.PI, act: '💻', label: '開發工位', sway: 'type', say: ['這個 bug 好奇怪', '先跑一下測試', '再一個 commit 就好'] }],
        UX: [{ x: -sx, z: -0.95, yaw: -Math.PI / 2, act: '✏️', label: '訪談牆', sway: 'look', say: ['這張訪談紀錄貼這裡', '使用者說找不到按鈕', '把痛點分類一下'] }],
        UI: [{ x: -sx, z: 0.95, yaw: -Math.PI / 2, act: '🎨', label: '設計工位', sway: 'type', say: ['這個藍色再調一點', '圓角改成 12px', '色票要重新對齊'] }],
        WM: [{ x: sx, z: -0.95, yaw: Math.PI / 2, act: '🔧', label: '網路機櫃', sway: 'look', say: ['這條線怎麼會鬆掉', '燈號都正常，先看看', '備品箱裡還有線材'] }],
        MKT: [{ x: sx, z: 0.95, yaw: Math.PI / 2, act: '📣', label: '簡報區', sway: 'wave', say: ['喂～客戶您好', '簡報我再排練一次', '下週活動檔期確定了'] }]
      }; },
      titles: { PM: '專案經理', SA: '系統分析師', RD: '後端工程師', UX: '使用者研究', UI: '視覺設計師', WM: '行政總務', MKT: '行銷企劃' },
      lines: {
        PM: L(['這個會議本來可以是一封 email', '下午三點同步會，大家別遲到', '誰把 deadline 往前挪了？', '進度表又要更新了…', '會議室被搶走了，我們去咖啡角開', '白板上的時程表是誰擦掉的？', '這個需求先放進 backlog', '大家今天的站立會議講短一點', '老闆說這個功能「很簡單」', '甘特圖畫到我眼睛都花了 📅', '我只是來確認一下進度，沒有催喔'], ['{api} 好像怪怪的，誰去看一下？', '{sys} 的進度有點落後欸', '{api} 慢慢的，風險表先記一筆', '{sys} 黃燈了，下午的會先保留時間', '{api} 偶爾失敗，要不要先通知窗口？'], ['{api} 出事了！先開個緊急會議', '我去跟客戶解釋一下狀況', '{api} 停了，時程表先標紅', '{sys} 誰負責？我要一個 ETA'], ['🔥 機櫃著火了！先疏散，會議等一下再開', '{sys} 全部暫停，專案先延期！', '🔥 戰情室現在成立，所有人過來！', '多支 API 掛了，今天的里程碑先放棄']),
        SA: L(['需求文件改到第十二版了', '這個流程圖我再畫清楚一點', '規格書誰有最新版？', '先把需求釐清再開工', '白板上的 ER 圖不要擦喔', '這個欄位到底是必填還是選填？', '業務說的「即時」是幾秒？', '循序圖畫到第三頁了 📊', '影印機印出來的規格書少一頁', '會議紀錄我來寫，大家講慢一點', '需求說「跟上次一樣」，哪次？'], ['{api} 的用量不太對', '流量曲線有點奇怪', '{api} 回應時間超出規格了', '{sys} 的錯誤率在爬升，先記下來', '{api} 偶爾逾時，要查一下呼叫端'], ['{api} 停擺，我去翻一下規格書', '要不要先切到備援？', '{api} 掛了，影響範圍我來盤點', '{sys} 的介接流程卡住了'], ['🔥 這個情境規格書裡沒寫啊！', '{sys} 的災難復原計畫在哪裡！', '🔥 好幾支 API 一起倒，連鎖反應了', '先畫出哪些系統被波及，快！']),
        RD: L(['這個 bug 在我的電腦上是好的', '再喝一杯咖啡就能 merge 了', '程式碼 review 一下好嗎', '只是改一行而已啊', '耳機戴上代表我在專心，拜託', '誰把測試環境的資料庫清掉了？', '這段程式碼是三年前的我寫的…', '咖啡角的咖啡是我的燃料 ☕', '白板上那個架構圖已經過時了', '今天終於把技術債還了一點', 'PM 說要加功能，我說要加人'], ['{api} 的延遲有點高', '是不是有人偷偷上線了？', '{api} 偶爾 timeout，先加個重試', '{sys} 的連線池好像快滿了', '{api} 的錯誤率在跳，我看一下監控'], ['{api} 冒煙了！我去看 log', '剛剛是不是有人動了設定？', '{api} 掛了，先 rollback 再說', '{sys} 的 log 噴滿整個螢幕了'], ['🔥 機櫃著火！有人快拿滅火器！', '我發誓我只改了一行…', '🔥 好幾支 API 一起倒，今晚別回家了', '{sys} 全掛，hotfix 分支先開起來']),
        UX: L(['使用者根本找不到這個按鈕', '訪談結果很有意思', '流程少一步會更順', '先做個原型給大家看', '訪談牆的便利貼快貼不下了', '受訪者說「我都直接打電話」', '同理心地圖畫好了，來看看', '這個流程要點七次才完成…', '可用性測試約在下午的小會議室', '大家的直覺不等於使用者的直覺', '便利貼用完了，我去總務那拿 📝'], ['{api} 讓使用者等太久了', '回應變慢，體驗不太好', '{api} 一慢，使用者就狂按重新整理', '{sys} 讀取圈圈轉太久了', '{api} 偶爾失敗，客訴可能會來'], ['{api} 壞了，使用者只能乾等', '先放個友善的錯誤畫面', '{api} 掛了，使用者流程斷在一半', '{sys} 出狀況，客服電話開始響了'], ['🔥 使用者全部離線了…', '先發個道歉公告吧', '🔥 {sys} 全掛，使用者旅程直接中斷', '這次的事件要做成檢討訪談']),
        UI: L(['這個藍色再藍一點點', '字體可以再大一號嗎', '設計稿又被改了…', '間距差 1px 我會失眠', '影印機印出來的顏色都不準', 'icon 再大一點，不對，小一點', '老闆說要「有質感但不要太貴」', '設計系統的元件又多了一個', '這個陰影要再柔一點 🎨', '白板上的線框圖誰畫的？好醜', '暗色模式也要做？那我加班'], ['{api} 回傳的畫面怪怪的', '螢幕閃了一下', '{api} 慢到骨架畫面一直在閃', '{sys} 圖片載不出來，版面空一塊', '{api} 偶爾失敗，錯誤提示要好看點'], ['{api} 壞了，介面整個破版', '先貼張「維護中」的圖吧', '{api} 掛了，空狀態插圖派上用場', '{sys} 的畫面全變成錯誤訊息了'], ['🔥 我的設計稿還沒存檔啊！', '來做一張「系統維修中」的海報', '🔥 好幾支 API 倒了，畫面全是紅字', '錯誤頁的插圖這次真的用到了']),
        WM: L(['影印機又卡紙了', '咖啡機的豆子要補了', '會議室被重複預約了', '飲水機的水快沒了', '冰箱裡那個便當放三天了，誰的？', '白板筆又全部沒水了', '下週要消防演練，大家記得', '辦公用品申請單請填清楚 📦', '冷氣溫度不要再調低了啦', '影印機的碳粉我剛換好', '誰把會議室的椅子搬走了？'], ['{api} 附近的溫度有點高', '機房的冷氣好像不太冷', '{api} 那台燈號一直閃，我去看看', '{sys} 機櫃的風扇聲音怪怪的', '{api} 慢慢的，網路線是不是鬆了？'], ['{api} 冒煙，我去切電源', '大家先離開機櫃遠一點', '{api} 冒煙了，滅火器先拿過來', '{sys} 機房的窗戶先打開通風'], ['🔥 滅火器在這裡！大家退後！', '{sys} 全部斷電！', '🔥 快打給大樓管理室！', '大家走樓梯，不要搭電梯！']),
        MKT: L(['新活動文案寫好了', '社群貼文排到下週了', '客戶說 logo 要放大一點', '這週的數據報告我來整理', '簡報區的投影機又連不上了', '客戶要「讓人眼睛一亮」的感覺', '這個標語我想了一整個早上', '活動贈品堆滿整個走廊了 🎁', '下午要跟客戶開視訊，咖啡先來', '影印機排隊中，傳單等一下', '點擊率上升了，今天心情很好'], ['{api} 壞了會影響活動上線嗎？', '週五的發表會撐得住嗎', '{api} 變慢，活動頁會不會卡？', '{sys} 有狀況，社群貼文先延後', '{api} 偶爾失敗，客戶問我要說什麼'], ['{api} 停擺，活動先暫停', '客戶已經在問了…', '{api} 掛了，廣告預算先停投', '{sys} 異常，官方帳號先發公告'], ['🔥 新聞！辦公室冒煙了！', '我來擬公關聲明', '🔥 活動當天全掛，這要怎麼解釋…', '所有排程貼文先全部撤下！'])
      }
    }
  };
})();





















