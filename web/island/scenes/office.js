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
  const FLOORS = ['#d8d5ce', '#b88a52', '#a97c46', '#c29a62', '#9c7040', '#b58a58', '#a47a4a'];   // 大廳（大理石）、木地板、米色地毯、薄荷、淡藍、粉紅、薰衣草
  const noise = (g, rnd, n, a) => {
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '20,30,50'},${a})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  };
  const wood = (g, rnd) => {                              // 木地板：橫向長板＋木紋＋色差＋節疤＋釘點
    for (let y = 0; y < 256; y += 32) {
      const off = (y / 32) % 2 ? 90 : 0;
      for (let x = -off; x < 256; x += 180) {
        const l = (rnd() - 0.5) * 30;
        g.fillStyle = `rgba(${l > 0 ? '255,235,200' : '60,30,10'},${Math.abs(l) / 100})`; g.fillRect(x + 1, y + 1, 178, 30);
        for (let k = 0; k < 7; k++) {                                                                    // 木紋：細長的淡線
          const gy = y + 3 + rnd() * 26; g.strokeStyle = `rgba(70,40,15,${0.07 + rnd() * 0.1})`; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x + 2, gy); g.bezierCurveTo(x + 50, gy + (rnd() - 0.5) * 4, x + 120, gy + (rnd() - 0.5) * 4, x + 178, gy + (rnd() - 0.5) * 3); g.stroke();
        }
        if (rnd() < 0.25) { const kx = x + 20 + rnd() * 140, ky = y + 8 + rnd() * 16; g.fillStyle = 'rgba(60,30,10,.28)'; g.beginPath(); g.ellipse(kx, ky, 4, 2.4, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(60,30,10,.15)'; g.beginPath(); g.ellipse(kx, ky, 8, 4.5, 0, 0, 7); g.stroke(); }   // 節疤
        g.fillStyle = 'rgba(40,25,10,.4)'; g.fillRect(x + 4, y + 4, 2, 2); g.fillRect(x + 4, y + 26, 2, 2);   // 釘點
        g.strokeStyle = 'rgba(40,20,5,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke();
        g.strokeStyle = 'rgba(255,230,190,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 1.5, y + 1); g.lineTo(x + 1.5, y + 31); g.stroke();   // 板邊高光
      }
      g.strokeStyle = 'rgba(40,20,5,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
      g.strokeStyle = 'rgba(255,230,190,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y + 1.5); g.lineTo(256, y + 1.5); g.stroke();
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
    if (i <= 0) marble(g, rnd); else wood(g, rnd);
  };
  const grassStripes = (g, s) => {                        // 草坪：割草條紋＋斑點（乘在草地綠上，128 灰＝不變）
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.012)' : 'rgba(0,0,0,.012)'; g.fillRect(0, i * s / 8, s, s / 8); }
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.09)'; g.fillRect(r() * s, r() * s, 3, 3); }
  };

  // 工位排成整齊的辦公桌（面向前方）。一間會議室最多畫 6 張（layout.maxApis）：前 6 張是 3 欄 × 2 排，讓出後方給系統核心；
  // 第 7 張以後只是備用位置（讓一般的排列測試與其他用途仍然有位置可用）
  const cells = (n) => {
    const first6 = [[-1, 0.35], [0, 0.35], [1, 0.35], [-1, 1.25], [0, 1.25], [1, 1.25]];
    const spare = [[0.85, -0.35], [-0.85, -0.35], [1.4, -0.35], [-1.4, -0.35], [0.9, -0.8], [-0.9, -0.8], [1.7, 0.8], [-1.7, 0.8], [1.7, 1.5], [-1.7, 1.5]];
    return { size: 0.5, cells: [...first6, ...spare].slice(0, Math.max(n, 1)) };
  };
  // 桌子與椅子（電腦類造型共用）
  const GLB = (P) => !!(P.glbSize && P.glbSize('desk'));                                                       // GLB 家具有載入嗎
  const desk = (P, B) => {
    if (P.glb && P.glb(B, 'desk', [0, 0, -0.05], [1.31, 0.425 / 0.38440755, 1.43], 0)) return;
    P(B, 'rbox', [0, 0.4, -0.05], [0.96, 0.05, 0.56], 0, DESK);
    P(B, 'box', [-0.42, 0.2, -0.05], [0.05, 0.4, 0.5], 0, WHITE);
    P(B, 'box', [0.42, 0.2, -0.05], [0.05, 0.4, 0.5], 0, WHITE);
  };
  const seat = (P, B) => {
    if (P.glb && P.glb(B, 'chairDesk', [0, 0, 0.42], 1.3, Math.PI, { carpet: CHAIR })) return;
    P(B, 'cyl', [0, 0.2, 0.38], [0.04, 0.3, 0.04], 0, GREY_D);
    P(B, 'rbox', [0, 0.36, 0.38], [0.3, 0.06, 0.3], 0, CHAIR);
    P(B, 'rbox', [0, 0.56, 0.52], [0.3, 0.3, 0.05], 0, CHAIR);
    P(B, 'cyl', [0, 0.03, 0.38], [0.3, 0.04, 0.3], 0, GREY_D);
  };
  // ---------- 細節層：讓每個工位更精細（座標是工位本地座標；桌面高 0.425） ----------
  const uiScreen = (P, B, cx, cy, cz, w, h, rot) => {                                                           // 螢幕上的畫面內容：標題列、文字行、小圖表（依螢幕旋轉）
    const c = Math.cos(rot), s = Math.sin(rot), Q = (ox, oy, sw, sh, col, g) => P(B, 'box', [cx + ox * c + 0.006 * s, cy + oy, cz - ox * s + 0.006 * c], [sw, sh, 0.004], rot, col, g);
    Q(0, h * 0.4, w * 0.92, h * 0.1, '#ffffff', 'white');
    for (let i = 0; i < 4; i++) Q(-w * 0.18 + (i % 2) * 0.02, h * 0.2 - i * h * 0.13, w * (0.42 - i * 0.05), h * 0.045, '#ffffff', 'white');
    for (let i = 0; i < 4; i++) Q(w * 0.27 + (i - 1.5) * w * 0.08, -h * 0.28 + i * h * 0.05, w * 0.055, h * (0.12 + i * 0.1), '#ffffff', i % 2 ? 'green' : 'yellow');
  };
  const keyboard = (P, B, x, z) => {
    if (P.glb && P.glb(B, 'computerKeyboard', [x, 0.425, z], 1, 0)) {
      if (!P.glb(B, 'computerMouse', [x + 0.26, 0.425, z + 0.04], 1, 0)) P(B, 'rbox', [x + 0.26, 0.433, z + 0.04], [0.045, 0.016, 0.07], 0, STEEL);
      return;
    }
    P(B, 'rbox', [x, 0.437, z], [0.36, 0.014, 0.12], 0, '#2f3541');
    for (let r = 0; r < 3; r++) P(B, 'box', [x, 0.446, z - 0.034 + r * 0.034], [0.33, 0.004, 0.022], 0, ['#566074', '#4a5262', '#566074'][r]);
    P(B, 'rbox', [x + 0.3, 0.432, z + 0.01], [0.17, 0.005, 0.15], 0, '#3a4358');                                   // 滑鼠墊
    P(B, 'rbox', [x + 0.3, 0.44, z + 0.01], [0.045, 0.016, 0.07], 0, STEEL);                                       // 滑鼠
  };
  const mug = (P, B, x, z, col) => {
    P(B, 'cyl', [x, 0.465, z], [0.075, 0.08, 0.075], 0, col); P(B, 'cyl', [x, 0.504, z], [0.062, 0.004, 0.062], 0, '#4a2f1d');
    P(B, 'box', [x + 0.043, 0.465, z], [0.016, 0.045, 0.01], 0, col);
  };
  const lamp = (P, B, x, z) => {
    if (P.glb && P.glb(B, 'lampRoundTable', [x, 0.425, z], 1.2, 0)) return;
    P(B, 'cyl', [x, 0.432, z], [0.1, 0.014, 0.1], 0, GREY_D); P(B, 'box', [x, 0.52, z], [0.012, 0.16, 0.012], 0.1, GREY_D);
    P(B, 'box', [x + 0.03, 0.6, z], [0.1, 0.012, 0.012], 0.3, GREY_D); P(B, 'cyl', [x + 0.07, 0.585, z], [0.07, 0.04, 0.07], 0, '#f6e3b4', 'amber');
  };
  const papers = (P, B, x, z) => {
    P(B, 'box', [x, 0.432, z], [0.17, 0.008, 0.23], 0.15, PAPER); P(B, 'box', [x + 0.01, 0.44, z], [0.17, 0.008, 0.23], -0.1, '#f1ede0');
    P(B, 'box', [x, 0.446, z + 0.02], [0.1, 0.002, 0.012], 0.1, '#4f81bd'); P(B, 'box', [x, 0.446, z - 0.02], [0.1, 0.002, 0.012], 0.1, '#c0504d');
  };
  const pedestal = (P, B) => {                                                                                    // 桌下抽屜櫃＋前擋板
    if (GLB(P)) return;
    P(B, 'box', [0.27, 0.2, -0.05], [0.22, 0.37, 0.46], 0, '#e7e9ee');
    for (let k = 0; k < 3; k++) { P(B, 'box', [0.27, 0.07 + k * 0.12, 0.185], [0.2, 0.1, 0.008], 0, '#d3d8e0'); P(B, 'box', [0.27, 0.085 + k * 0.12, 0.192], [0.07, 0.014, 0.008], 0, GREY_D); }
    P(B, 'box', [-0.1, 0.25, -0.31], [0.7, 0.28, 0.018], 0, '#dcdfe6');
  };
  const chairPlus = (P, B) => {                                                                                   // 辦公椅：扶手、頭枕、滾輪
    if (P.glbSize && P.glbSize('chairDesk')) return;
    for (const s of [-1, 1]) { P(B, 'box', [s * 0.17, 0.41, 0.4], [0.02, 0.07, 0.03], 0, GREY_D); P(B, 'rbox', [s * 0.17, 0.455, 0.42], [0.04, 0.02, 0.2], 0, INK); }
    P(B, 'rbox', [0, 0.74, 0.55], [0.18, 0.07, 0.035], 0, CHAIR);
    for (const [x, z] of [[-0.13, 0.27], [0.13, 0.27], [-0.13, 0.49], [0.13, 0.49]]) P(B, 'cyl', [x, 0.02, z], [0.04, 0.03, 0.04], 0, INK);
  };
  const DETAIL = {
    0: (P, B) => { pedestal(P, B); chairPlus(P, B); lamp(P, B, -0.38, 0.1); papers(P, B, 0.38, 0.05); uiScreen(P, B, -0.25, 0.64, -0.175, 0.4, 0.26, -0.2); uiScreen(P, B, 0.25, 0.64, -0.175, 0.4, 0.26, 0.2); },
    1: (P, B) => { pedestal(P, B); chairPlus(P, B); keyboard(P, B, -0.04, 0.13); mug(P, B, -0.38, 0.12, '#e8503a'); papers(P, B, 0.34, 0.0); uiScreen(P, B, 0, 0.65, -0.155, 0.45, 0.29, 0); },
    2: (P, B) => { pedestal(P, B); chairPlus(P, B); mug(P, B, -0.4, 0.08, '#4a90e2'); lamp(P, B, 0.42, -0.2); papers(P, B, -0.3, 0.1); uiScreen(P, B, 0, 0.68, -0.178, 0.47, 0.27, 0); },
    3: (P, B) => { for (let i = 0; i < 6; i++) P(B, 'box', [0, 0.86 + (i % 2) * 0.02, 0.256], [0.4 - i * 0.005, 0.01, 0.01], 0, '#566074'); P(B, 'box', [0.31, 0.5, 0.1], [0.02, 0.8, 0.04], 0, '#2c3340'); P(B, 'cyl', [-0.3, 1.04, 0], [0.04, 0.05, 0.04], 0, '', 'red'); },
    4: (P, B) => { P(B, 'box', [0.0, 0.26, 0.41], [0.2, 0.06, 0.01], 0, '#fff7c9'); P(B, 'box', [-0.34, 0.9, -0.2], [0.02, 0.9, 0.02], 0, GREY_D); P(B, 'cyl', [-0.3, 1.3, -0.2], [0.1, 0.06, 0.1], 0, '#f6e3b4', 'amber'); P(B, 'rbox', [0.3, 0.76, -0.05], [0.12, 0.1, 0.12], 0.5, '#f2c14e'); },
    5: (P, B) => { P(B, 'box', [0.0, 0.24, 0.41], [0.2, 0.06, 0.01], 0, '#ffe1ef'); P(B, 'rbox', [-0.28, 0.5, 0.15], [0.12, 0.17, 0.02], -0.3, INK); P(B, 'box', [-0.28, 0.5, 0.162], [0.1, 0.14, 0.006], -0.3, '', 'cyan'); },
    6: (P, B) => { for (let i = -3; i <= 3; i++) P(B, 'box', [i * 0.08, 0.5, 0.215], [0.01, 0.25, 0.008], 0, STEEL); P(B, 'box', [-0.34, 0.8, 0], [0.05, 0.03, 0.46], 0, GREY_D); },
    7: (P, B) => { pedestal(P, B); chairPlus(P, B); keyboard(P, B, -0.04, 0.13); mug(P, B, -0.4, 0.1, '#8064a2'); uiScreen(P, B, 0, 0.72, -0.158, 0.56, 0.32, 0); }
  };
  // ---------- 設備（每支 API 一個工位／設備：電腦或商品） ----------
  const ARCH = [
    // 0 雙螢幕開發工位
    (P, B) => {
      desk(P, B);
      P(B, 'rbox', [-0.25, 0.64, -0.2], [0.44, 0.3, 0.04], -0.2, INK);
      P(B, 'box', [-0.25, 0.64, -0.175], [0.4, 0.26, 0.01], -0.2, '', 'cyan');
      P(B, 'rbox', [0.25, 0.64, -0.2], [0.44, 0.3, 0.04], 0.2, INK);
      P(B, 'box', [0.25, 0.64, -0.175], [0.4, 0.26, 0.01], 0.2, '', 'blue');
      P(B, 'box', [0, 0.46, -0.2], [0.1, 0.12, 0.03], 0, GREY_D);
      P(B, 'box', [0, 0.43, 0.06], [0.4, 0.02, 0.12], 0, GREY_D);
      P(B, 'cyl', [0.38, 0.45, 0.5], [0.09, 0.09, 0.09], 0, '#fbfaf5');
      seat(P, B);
      return 0.8;
    },
    // 1 筆電工位
    (P, B) => {
      desk(P, B);
      P(B, 'rbox', [0, 0.45, 0.0], [0.5, 0.03, 0.34], 0, STEEL);
      P(B, 'box', [0, 0.47, 0.03], [0.4, 0.012, 0.2], 0, GREY_D);
      P(B, 'rbox', [0, 0.65, -0.17], [0.5, 0.34, 0.025], 0, INK);
      P(B, 'box', [0, 0.65, -0.155], [0.45, 0.29, 0.01], 0, '', 'cyan');
      P(B, 'cyl', [0.36, 0.45, 0.2], [0.09, 0.09, 0.09], 0, PAPER);
      seat(P, B);
      return 0.8;
    },
    // 2 桌機＋螢幕
    (P, B) => {
      desk(P, B);
      P(B, 'rbox', [0, 0.68, -0.2], [0.52, 0.32, 0.04], 0, INK);
      P(B, 'box', [0, 0.68, -0.178], [0.47, 0.27, 0.01], 0, '', 'blue');
      P(B, 'box', [0, 0.5, -0.2], [0.06, 0.1, 0.04], 0, GREY_D);
      P(B, 'rbox', [0.36, 0.59, -0.05], [0.16, 0.34, 0.3], 0, NAVY);
      P(B, 'box', [0.36, 0.66, 0.105], [0.08, 0.02, 0.01], 0, '', 'green');
      P(B, 'box', [-0.05, 0.43, 0.08], [0.4, 0.02, 0.12], 0, GREY_D);
      seat(P, B);
      return 0.85;
    },
    // 3 小機櫃（伺服器）
    (P, B) => {
      P(B, 'rbox', [0, 0.5, 0], [0.56, 0.96, 0.5], 0, GREY_D);
      for (let i = 0; i < 4; i++) {
        P(B, 'box', [0, 0.24 + i * 0.2, 0.255], [0.5, 0.15, 0.01], 0, '#2c3340');
        P(B, 'box', [0.17, 0.24 + i * 0.2, 0.263], [0.06, 0.03, 0.01], 0, '', i % 2 ? 'orange' : 'green');
        P(B, 'box', [-0.12, 0.24 + i * 0.2, 0.263], [0.22, 0.02, 0.01], 0, '#566074');
      }
      P(B, 'box', [0, 1.0, 0], [0.6, 0.04, 0.54], 0, STEEL);
      P(B, 'cyl', [0, 0.03, 0], [0.6, 0.06, 0.55], 0, GREY);
      return 1.05;
    },
    // 4 商品陳列台（盒裝商品）
    (P, B) => {
      P(B, 'cyl', [0, 0.2, 0], [0.8, 0.4, 0.8], 0, WHITE);
      P(B, 'cyl', [0, 0.42, 0], [0.84, 0.04, 0.84], 0, '', 'cyan');
      P(B, 'rbox', [-0.1, 0.62, 0], [0.36, 0.36, 0.3], 0.3, '#e8503a');
      P(B, 'box', [-0.1, 0.805, 0], [0.3, 0.01, 0.24], 0.3, PAPER);
      P(B, 'rbox', [0.22, 0.54, 0.12], [0.22, 0.2, 0.2], -0.3, '#4a90e2');
      P(B, 'box', [0, 0.47, 0.4], [0.32, 0.14, 0.02], 0, PAPER);
      P(B, 'box', [0, 0.47, 0.412], [0.22, 0.04, 0.005], 0, '', 'orange');
      return 0.9;
    },
    // 5 手機立架
    (P, B) => {
      P(B, 'cyl', [0, 0.2, 0], [0.8, 0.4, 0.8], 0, WHITE);
      P(B, 'cyl', [0, 0.42, 0], [0.84, 0.04, 0.84], 0, '', 'pink');
      P(B, 'box', [0, 0.58, -0.05], [0.05, 0.28, 0.05], 0, GREY_D);
      P(B, 'rbox', [0, 0.82, -0.05], [0.26, 0.46, 0.03], 0, INK);
      P(B, 'box', [0, 0.82, -0.032], [0.22, 0.4, 0.008], 0, '', 'pink');
      P(B, 'rbox', [0.3, 0.52, 0.12], [0.2, 0.34, 0.03], 0.4, INK);
      P(B, 'box', [0.3, 0.52, 0.136], [0.16, 0.28, 0.008], 0.4, '', 'blue');
      return 1.1;
    },
    // 6 購物推車
    (P, B) => {
      P(B, 'box', [0, 0.18, 0], [0.64, 0.04, 0.42], 0, STEEL);
      P(B, 'box', [0, 0.36, 0.21], [0.64, 0.3, 0.02], 0, GLASS);
      P(B, 'box', [0, 0.36, -0.21], [0.64, 0.3, 0.02], 0, GLASS);
      P(B, 'box', [-0.32, 0.36, 0], [0.02, 0.3, 0.42], 0, GLASS);
      P(B, 'box', [0.32, 0.36, 0], [0.02, 0.3, 0.42], 0, GLASS);
      P(B, 'box', [-0.34, 0.62, 0], [0.04, 0.34, 0.42], 0, GREY_D);
      for (const [x, z] of [[-0.26, -0.16], [0.26, -0.16], [-0.26, 0.16], [0.26, 0.16]]) P(B, 'cyl', [x, 0.06, z], [0.09, 0.12, 0.09], 0, INK);
      for (let i = 0; i < 3; i++) P(B, 'rbox', [-0.15 + i * 0.15, 0.34, 0], [0.13, 0.2, 0.18], 0.2 * i, STICKY[i]);
      return 0.8;
    },
    // 7 一體式電腦
    (P, B) => {
      desk(P, B);
      P(B, 'rbox', [0, 0.7, -0.18], [0.62, 0.4, 0.04], 0, WHITE);
      P(B, 'box', [0, 0.72, -0.158], [0.56, 0.32, 0.01], 0, '', 'violet');
      P(B, 'box', [0, 0.5, -0.18], [0.08, 0.12, 0.04], 0, STEEL);
      P(B, 'box', [0, 0.43, 0.08], [0.4, 0.02, 0.12], 0, STEEL);
      P(B, 'rbox', [0.3, 0.43, 0.1], [0.06, 0.02, 0.1], 0, STEEL);
      seat(P, B);
      return 0.92;
    }
  ];
  ARCH.forEach((fn, i) => { ARCH[i] = (P, B) => { const h = fn(P, B); if (DETAIL[i]) DETAIL[i](P, B); return h; }; });   // 每個造型都再疊上一層細節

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
    for (let i = 0; i < 4; i++) P(B, 'box', [-0.12, 1.1 - i * 0.07, 0.052], [0.3 - i * 0.04, 0.02, 0.004], 0, '#ffffff', 'white');          // 立牌上的文字行
    P(B, 'box', [0.14, 0.88, 0.052], [0.2, 0.012, 0.004], 0, '', 'green');
    P(B, 'rbox', [0, 0.585, 0.38], [0.36, 0.05, 0.12], 0, '#b08a52');                                                                      // 桌上名牌
    P(B, 'box', [0, 0.6, 0.442], [0.3, 0.02, 0.004], 0, '#fbfaf5');
    P(B, 'cyl', [-0.38, 0.6, 0.2], [0.14, 0.012, 0.14], 0, GREY_D); P(B, 'cyl', [-0.38, 0.62, 0.2], [0.06, 0.03, 0.06], 0, '#c9a24a');       // 服務鈴
    P(B, 'cyl', [0.36, 0.64, 0.26], [0.1, 0.12, 0.1], 0, '#f1f3f6');                                                                       // 小花瓶
    for (let i = 0; i < 4; i++) P(B, 'sphere', [0.36 + (i % 2 - 0.5) * 0.06, 0.74 + (i > 1 ? 0.05 : 0), 0.26 + ((i >> 1) - 0.5) * 0.05], [0.05, 0.05, 0.05], 0, ['#ff8fa8', '#ffd86b', '#ffffff', '#ff8fa8'][i]);
    for (let i = 0; i < 3; i++) P(B, 'box', [0.32 + i * 0.06, 0.2 + i * 0.01, -0.5], [0.05, 0.04, 0.003], 0, ['#4f81bd', '#c0504d', '#9bbb59'][i]);   // 手冊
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
      if (P.glb && P.glb(null, 'pottedPlant', [qx, TOP, qz], 1.5 * sc, rnd() * 6)) return;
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
    F(null, 'cyl', [hx - 0.28, TOP + 0.17, 1.55], [0.16, 0.34, 0.16], 0, '#cfe6f2'); F(null, 'cyl', [hx - 0.28, TOP + 0.4, 1.55], [0.13, 0.14, 0.13], 0, '#bfe4ff', 'blue');   // 飲水機
    plant(-hx + 0.3, hz - 0.2, 0.9); plant(-hx + 0.3, 1.5, 0.7);
    if (!(P.glb && P.glb(null, 'trashcan', [-hx + 0.7, TOP, hz - 0.3], 0.8, 0.4))) P(null, 'cyl', [-hx + 0.7, TOP + 0.12, hz - 0.3], [0.16, 0.24, 0.16], 0, GREY_D);
    // 前方右角：落地燈（暖光）
    if (!(P.glb && P.glb(null, 'lampRoundFloor', [hx - 0.32, TOP, hz - 0.3], 1.3, 0))) {
    P(null, 'cyl', [hx - 0.32, TOP + 0.3, hz - 0.3], [0.03, 0.6, 0.03], 0, GREY_D); P(null, 'cyl', [hx - 0.32, TOP + 0.02, hz - 0.3], [0.2, 0.03, 0.2], 0, GREY_D);
    P(null, 'cyl', [hx - 0.32, TOP + 0.68, hz - 0.3], [0.2, 0.18, 0.2], 0, '#f6e3b4', 'amber');
    }
    // 後方左角：檔案櫃（三層抽屜）
    P(null, 'box', [-hx + 0.3, TOP + 0.3, -hz + 0.3], [0.34, 0.6, 0.42], 0, '#9aa6b8');
    for (let k = 0; k < 3; k++) { P(null, 'box', [-hx + 0.3 + 0.176, TOP + 0.12 + k * 0.19, -hz + 0.3], [0.01, 0.15, 0.34], 0, '#b7c1cf'); P(null, 'box', [-hx + 0.3 + 0.182, TOP + 0.13 + k * 0.19, -hz + 0.3], [0.01, 0.025, 0.1], 0, GREY_D); }
    // 後方右角：矮書架（三層書本）
    if (!(P.glb && P.glb(null, 'bookcaseClosed', [hx - 0.3, TOP, -hz + 0.28], [1.2, 1.3, 1.2], 0))) {
    P(null, 'box', [hx - 0.3, TOP + 0.45, -hz + 0.2], [0.4, 0.9, 0.22], 0, '#8a5f36');
    for (let r = 0; r < 3; r++) for (let b = 0; b < 5; b++) P(null, 'box', [hx - 0.3 - 0.15 + b * 0.075, TOP + 0.16 + r * 0.28, -hz + 0.22], [0.05, 0.2, 0.16], 0, ['#c0504d', '#4f81bd', '#9bbb59', '#f2c14e', '#8064a2'][(r + b) % 5]);
    }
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
      fi++;
      const x = c.x, z = c.z;
      // 保留 pad.tex 原本繪製的暖木紋與節疤貼圖，只疊加細木板縫與地毯
      for (let k = -4; k <= 4; k++) P(null, 'box', [x, TOP + 0.0052, z + k * 0.45], [2 * hx, 0.001, 0.016], 0, '#7a5530');   // 木板縫
      const RUG = ['#7a3f3a', '#35566e', '#4f6f4f', '#7a5068', '#5a4f7a', '#8a6a34'][(fi - 1) % 6];                   // 每間會議室一塊地毯：毯邊＋毯面＋內框線
      P(null, 'box', [x, TOP + 0.0075, z + 0.8], [3.5, 0.003, 2.5], 0, '#e8d9b8');
      P(null, 'box', [x, TOP + 0.0095, z + 0.8], [3.36, 0.003, 2.36], 0, RUG);
      P(null, 'box', [x, TOP + 0.0112, z + 0.8], [3.1, 0.002, 2.1], 0, '#e8d9b8');
      P(null, 'box', [x, TOP + 0.0128, z + 0.8], [3.04, 0.002, 2.04], 0, RUG);
      for (let q = -8; q <= 8; q++) for (const e of [-1, 1]) P(null, 'box', [x + q * 0.205, TOP + 0.0085, z + 0.8 + e * 1.3], [0.012, 0.002, 0.07], 0, '#e8d9b8');   // 流蘇
    }    // ② 外牆：現代深色陽極鋁框玻璃帷幕＋暖木格柵牆腰＋香檳金簷口線條（告別平白塑膠牆！）
    const WALL = '#dcd6cc', TRIM_D = '#263244', GLASS = '#5fa9d6', t = 0.13, WH = 1.38, wy = TOP + WH / 2;
    const bz = minZ - 0.15, lx = minX - 0.15;
    P(null, 'box', [cx - 0.15, wy, bz], [W + 2 * BX, WH, t], 0, WALL);
    P(null, 'box', [lx, wy, cz - 0.15], [t, WH, D + 2 * BX], 0, WALL);
    P(null, 'box', [cx - 0.15, TOP + WH + 0.03, bz], [W + 2 * BX + 0.06, 0.06, t + 0.06], 0, TRIM_D);              // 深色金屬女兒牆壓頂
    P(null, 'box', [cx - 0.15, TOP + WH + 0.065, bz], [W + 2 * BX + 0.04, 0.018, t + 0.02], 0, '', 'cyan');       // 頂緣纖細建築燈線
    P(null, 'box', [cx - 0.15, TOP + 0.24, bz + 0.07], [W + 2 * BX, 0.48, 0.016], 0, '#6e4a2b');                  // 胡桃木護牆板
    P(null, 'box', [lx + 0.07, TOP + 0.24, cz - 0.15], [0.016, 0.48, D + 2 * BX], 0, '#6e4a2b');
    P(null, 'box', [cx - 0.15, TOP + 0.49, bz + 0.074], [W + 2 * BX, 0.022, 0.02], 0, '#c8a46e');                 // 香檳金腰線
    P(null, 'box', [lx + 0.074, TOP + 0.49, cz - 0.15], [0.02, 0.022, D + 2 * BX], 0, '#c8a46e');
    P(null, 'box', [lx, TOP + WH + 0.03, cz - 0.15], [t + 0.06, 0.06, D + 2 * BX + 0.06], 0, TRIM_D);
    P(null, 'box', [lx, TOP + WH + 0.065, cz - 0.15], [t + 0.02, 0.018, D + 2 * BX + 0.04], 0, '', 'cyan');
    P(null, 'box', [cx - 0.15, TOP + 0.05, bz + 0.068], [W + 2 * BX, 0.1, 0.014], 0, TRIM_D);                     // 現代深色踢腳板
    P(null, 'box', [lx + 0.068, TOP + 0.05, cz - 0.15], [0.014, 0.1, D + 2 * BX], 0, TRIM_D);
    // 外牆立面現代結構立柱（增強建築立體深度）
    for (let x = minX; x <= maxX + 0.05; x += 2.6) P(null, 'box', [x, wy, bz - 0.07], [0.16, WH + 0.06, 0.1], 0, TRIM_D);
    for (let z = minZ; z <= maxZ + 0.05; z += 2.6) P(null, 'box', [lx - 0.07, wy, z], [0.1, WH + 0.06, 0.16], 0, TRIM_D);
    const win = (x, z, alongX, k) => {                                                                            // 落地鋁框景觀玻璃窗＋暖光間接燈槽
      const ww = 0.96, wh = 0.56, fy = TOP + 0.88;
      P(null, 'box', [x, fy, z], alongX ? [ww + 0.09, wh + 0.09, 0.02] : [0.02, wh + 0.09, ww + 0.09], 0, TRIM_D);
      P(null, 'box', [x + (alongX ? 0 : 0.005), fy, z + (alongX ? 0.005 : 0)], alongX ? [ww, wh, 0.018] : [0.018, wh, ww], 0, GLASS);
      P(null, 'box', [x + (alongX ? 0 : 0.012), fy + 0.22, z + (alongX ? 0.012 : 0)], alongX ? [ww - 0.08, 0.04, 0.012] : [0.012, 0.04, ww - 0.08], 0, '', k % 3 ? 'cyan' : 'amber');
      P(null, 'box', [x + (alongX ? 0 : 0.008), fy, z + (alongX ? 0.008 : 0)], alongX ? [0.032, wh, 0.02] : [0.02, wh, 0.032], 0, TRIM_D);
    };
    const sconce = (x, z, alongX) => {                                                                            // 現代上下洗牆建築壁燈
      P(null, 'box', [x, TOP + 0.98, z], alongX ? [0.07, 0.18, 0.055] : [0.055, 0.18, 0.07], 0, '#c9a24a');
      P(null, 'box', [x + (alongX ? 0 : 0.03), TOP + 1.08, z + (alongX ? 0.03 : 0)], alongX ? [0.055, 0.05, 0.025] : [0.025, 0.05, 0.055], 0, '', 'amber');
      P(null, 'box', [x + (alongX ? 0 : 0.03), TOP + 0.88, z + (alongX ? 0.03 : 0)], alongX ? [0.055, 0.04, 0.025] : [0.025, 0.04, 0.055], 0, '', 'amber');
    };
    let k = 0;
    for (let x = minX + 0.55; x < maxX - 0.3; x += 1.4) { win(x, bz + t / 2 + 0.006, true, k++); sconce(x + 0.7, bz + t / 2 + 0.03, true); }
    for (let z = minZ + 0.55; z < maxZ - 0.3; z += 1.4) { win(lx + t / 2 + 0.006, z, false, k++); sconce(lx + t / 2 + 0.03, z + 0.7, false); }
    const rail = (x, z, sx, sz) => {                                                                              // 現代深色金屬框玻璃欄杆
      P(null, 'box', [x, TOP + 0.055, z], [sx, 0.11, sz], 0, TRIM_D);
      P(null, 'box', [x, TOP + 0.14, z], [sx > sz ? sx : 0.016, 0.07, sx > sz ? 0.016 : sz], 0, '#74b8dc');
    };
    const fz = maxZ + 0.15, rx = maxX + 0.15, gapD = 0.95;
    const lenL = (-gapD) - (minX - BX), lenR = (maxX + BX) - gapD;
    rail((minX - BX - gapD) / 2, fz, lenL, 0.075); rail((maxX + BX + gapD) / 2, fz, lenR, 0.075);
    rail(rx, cz + 0.15, 0.075, D + 2 * BX);
    // ④ 大廳入口：深色金屬門框＋懸挑玻璃雨遮＋香檳金洗牆燈條＋雙階花崗岩台階
    for (const s of [-1, 1]) {
      P(null, 'box', [s * gapD, TOP + 0.44, fz], [0.09, 0.88, 0.1], 0, TRIM_D);
      P(null, 'box', [s * 0.46, TOP + 0.41, fz], [0.84, 0.76, 0.022], 0, '#7cc0e6');
      P(null, 'box', [s * 0.46, TOP + 0.41, fz + 0.014], [0.032, 0.76, 0.022], 0, TRIM_D);
      P(null, 'box', [s * gapD, TOP + 0.52, fz + 0.64], [0.06, 1.04, 0.06], 0, TRIM_D);
    }
    P(null, 'box', [0, TOP + 0.88, fz], [2.04, 0.09, 0.11], 0, TRIM_D);
    P(null, 'box', [0, TOP + 0.85, fz + 0.012], [1.74, 0.055, 0.02], 0, '', 'cyan');
    P(null, 'box', [0, TOP + 1.04, fz + 0.34], [2.42, 0.07, 0.92], 0, '#1a2638');
    P(null, 'box', [0, TOP + 1.01, fz + 0.80], [2.42, 0.026, 0.04], 0, '', 'amber');
    P(null, 'box', [0, TOP - 0.3, maxZ + BX + 0.17], [2.15, 0.3, 0.36], 0, '#cbd2da');
    P(null, 'box', [0, TOP - 0.385, maxZ + BX + 0.52], [2.15, 0.14, 0.34], 0, '#b8c1cc');
    P(null, 'box', [0, TOP - 0.0085, fz + 0.2], [1.95, 0.004, 0.42], 0, '#364458');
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

  // ---------- 城市外圍：遠景都會公園林帶＋深藍玻璃帷幕遠樓 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H, M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    for (let i = 0; i < 28; i++) {                                                                              // 比例克制的遠處公園林帶（不遮擋摩天樓群）
      const a = i / 28 * Math.PI * 2 + rnd() * 0.15, r = 46 + rnd() * 14, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.72 + rnd() * 0.45;
      P(null, 'cyl', [x, 0.7 * s - 0.5, z], [0.24 * s, 1.4 * s, 0.24 * s], 0, '#5a4236');
      for (let l = 0; l < 3; l++) P(null, 'ico', [x + (rnd() - 0.5) * 0.75 * s, (1.45 + l * 0.36) * s - 0.5, z + (rnd() - 0.5) * 0.75 * s], [1.35 * s, 1.12 * s, 1.35 * s], rnd() * 3, ['#2d6658', '#3c7a62', '#23524a'][l % 3]);
    }
    const N = 30, GL = ['#273b56', '#21334d', '#2e4462', '#1d2d44', '#334b6b'], WIN = ['amber', 'cyan', 'white', 'amber', 'pink'];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + (rnd() - 0.5) * 0.08, r = 68 + rnd() * 22;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      const w = 6.5 + rnd() * 5.5, d = 6.5 + rnd() * 4, h = 14 + rnd() * rnd() * 34 + (i % 5 === 0 ? 12 : 0);
      const B = M(x, -0.5, z, face, [w, h, d]);
      P(B, 'box', [0, 0.5, 0], [1, 1, 1], 0, GL[i % GL.length]);
      P(B, 'box', [0, 1.012, 0], [0.84, 0.03, 0.84], 0, '#182436');
      P(B, 'box', [0, 1.028, 0], [0.86, 0.015, 0.86], 0, '', WIN[i % WIN.length]);
      const cols = 3, rows = Math.min(3, 1 + Math.floor(h / 14));
      for (let c = 0; c < cols; c++) for (let rr = 0; rr < rows; rr++) {
        if (rnd() < 0.45) continue;
        P(B, 'box', [(c + 0.5) / cols - 0.5, 0.14 + (rr + 0.5) / rows * 0.74, 0.502], [0.18, 0.45 / rows * 0.7, 0.01], 0, '', WIN[(i + c + rr) % WIN.length]);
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

  // ---------- LLM 監控室：控台座位與後牆額度螢幕（座標都是 hub 中心；螢幕的 y 是離地板的高度） ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 0.8 : 1.55, yaw: Math.PI });     // 前排 6 張、後排 6 張，面向後牆（-z）
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.74, y: 0.9, z: -1.0, w: 0.68, h: 0.62, yaw: 0 });

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  return {
    id: 'office', name: '辦公室', icon: '🏢',
    brand: { title: '🏢 AI 辦公室', blurb: '每個監控分類是一間會議室，最多放 6 支 API，每支是一台電腦或一件商品，頂上的燈號反映最近 1 小時的狀況。中央是 LLM 監控室：後牆螢幕顯示訂閱額度，每個工作中的 AI Session 是一台機器人，坐在控台前做事。' },
    terms: { system: '會議室', hub: 'LLM 監控室' },
    agentHome: 'hub',
    minutes: 1000,
    world: {
      terrain: false, noFireflies: true, noBob: true, clouds: false,
      ground: { day: '#557f94', night: '#253b56', deepDay: '#364a75', deepNight: '#151f3d' },
      groundTex: { scale: 0.12, draw: grassStripes },
      backdrop
    },
    pad: {
      tex: { top: { base: FLOORS, draw: floorDraw } },
      lip: '#d9d5cc', glow: '#7fd0ff', roughness: 0.85,
      seam: 0, noLip: true, noBand: true, noPath: true, noPlaza: true,
      underside: { type: 'none' }
    },
    layout: { shape: 'rect', plate: { w: 4.0, d: 3.2 }, spacing: 1.0, links: false, groundDrop: 0.45, maxApis: 6, cells },
    assemble,
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.18, 0.18, 0.18], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>🏢</i>LLM 監控室', noTanks: true,
      screens: { max: 4, at: screenAt },          // 後牆的動態額度螢幕：每個訂閱帳號一塊（island.js 畫）
      seats: { count: SEATS, at: seatAt },        // 控台座位：工作中的 Session 機器人就坐在這裡（crew.js 用）
      coreGeo: 'ico', coreScale: [0.26, 0.26, 0.26], coreY: 2.15, coreColor: '#bfe9ff', coreEmissive: '#4aa3ff', rings: false, glass: false, glow: '#7fd0ff',
      tank: { cap: '#c5cbd4', base: '#3a4358', metal: 0.5 },
      body(P, B) {
        P(B, 'cyl', [0, 0.08, 0], [1.7, 0.16, 1.7], 0, GREY_D);
        P(B, 'cyl', [0, 0.22, 0], [1.56, 0.12, 1.56], 0, '', 'cyan');                                           // 地台燈帶
        P(B, 'cyl', [0, 0.32, 0], [1.6, 0.1, 1.6], 0, WHITE);
        // 後方指揮牆：一整面寬牆。額度螢幕（動態）由 island.js 依 hub.screens 貼在牆前；沒有帳號時只看到發光的牆面
        P(B, 'rbox', [0, 0.85, -0.62], [3.1, 1.4, 0.07], 0, INK);
        P(B, 'box', [0, 0.9, -0.575], [3.0, 0.95, 0.01], 0, '', 'blue');
        P(B, 'box', [0, 1.5, -0.62], [3.2, 0.06, 0.12], 0, GREY_D);                                             // 牆頂橫樑
        P(B, 'box', [-1.4, 1.3, -0.56], [0.2, 0.06, 0.01], 0, '', 'green');                                     // 牆角的狀態燈
        P(B, 'box', [1.4, 1.3, -0.56], [0.2, 0.06, 0.01], 0, '', 'orange');
        // 接待櫃檯（弧形，由三段拼成），放在中前方
        P(B, 'rbox', [0, 0.55, 0.24], [0.9, 0.42, 0.26], 0, WHITE);
        P(B, 'box', [0, 0.78, 0.24], [0.96, 0.05, 0.32], 0, '#c9a77a');
        P(B, 'box', [0, 0.57, 0.375], [0.7, 0.05, 0.01], 0, '', 'cyan');
        P(B, 'rbox', [-0.15, 0.915, 0.2], [0.3, 0.22, 0.04], -0.2, INK);                                         // 櫃檯上的螢幕
        P(B, 'box', [-0.155, 0.915, 0.225], [0.26, 0.18, 0.01], -0.2, '', 'cyan');
        P(B, 'cyl', [0.25, 0.86, 0.22], [0.08, 0.1, 0.08], 0, '#fbfaf5');                                       // 咖啡杯
        // 12 張控台座位（2 排 × 6 張，面向後牆）：Session 機器人就坐在這裡。座標是 hub 中心；body 的原點在 z = -0.45，所以要加回 0.45
        for (let k = 0; k < SEATS; k++) {
          const s = seatAt(k), z = s.z + 0.45;
          if (!(P.glb && P.glb(B, 'desk', [s.x, 0, z - 0.3], [0.78, 0.44 / 0.38440755, 0.75], 0))) {
          P(B, 'box', [s.x, 0.2, z - 0.3], [0.44, 0.4, 0.26], 0, WHITE);                                       // 桌身
          P(B, 'box', [s.x, 0.42, z - 0.3], [0.5, 0.04, 0.32], 0, DESK);                                       // 桌面
        }
        if (!(P.glb && P.glb(B, 'chairDesk', [s.x, 0, z], [0.95, 0.74, 0.95], Math.PI, { carpet: CHAIR }))) {
          P(B, 'cyl', [s.x, 0.03, z], [0.24, 0.04, 0.24], 0, GREY_D);                                          // 椅子
          P(B, 'rbox', [s.x, 0.22, z], [0.24, 0.05, 0.24], 0, CHAIR);
          P(B, 'rbox', [s.x, 0.36, z + 0.1], [0.24, 0.22, 0.04], 0, CHAIR);
          }
          P(B, 'rbox', [s.x, 0.54, z - 0.4], [0.32, 0.2, 0.03], 0, INK);                                        // 小螢幕
          P(B, 'box', [s.x, 0.54, z - 0.383], [0.28, 0.16, 0.01], 0, '', k % 3 === 0 ? 'cyan' : k % 3 === 1 ? 'blue' : 'green');
        }
        if (!(P.glb && P.glb(B, 'loungeSofa', [1.13, 0, -0.18], 0.8, 0, { carpet: NAVY }))) P(B, 'rbox', [1.13, 0.14, -0.18], [0.78, 0.28, 0.32], 0, NAVY);
        if (!(P.glb && P.glb(B, 'loungeChair', [-1.04, 0, -0.18], 0.9, 0, { carpet: NAVY }))) P(B, 'rbox', [-1.04, 0.14, -0.18], [0.44, 0.28, 0.36], 0, NAVY);
        P(B, 'box', [0, 1.64, -0.58], [2.9, 0.07, 0.01], 0, '', 'cyan');                                       // 牆頂跑馬燈帶
        for (let i = 0; i < 9; i++) P(B, 'box', [-1.2 + i * 0.3, 1.64, -0.572], [0.12, 0.03, 0.004], 0, '#ffffff', 'white');
        P(B, 'rbox', [1.35, 1.25, -0.568], [0.22, 0.22, 0.02], 0, '#f1f3f6');                                    // 掛牆方圓時鐘（正對鏡頭）
        P(B, 'box', [1.35, 1.27, -0.554], [0.01, 0.07, 0.006], 0, INK); P(B, 'box', [1.37, 1.25, -0.554], [0.06, 0.01, 0.006], 0, INK);
        for (const s of [-1, 1]) { P(B, 'rbox', [s * 1.62, 0.95, -0.56], [0.14, 0.32, 0.1], 0, INK); P(B, 'cyl', [s * 1.62, 1.02, -0.5], [0.08, 0.01, 0.08], 0, GREY_D); P(B, 'cyl', [s * 1.62, 0.88, -0.5], [0.1, 0.01, 0.1], 0, GREY_D); }   // 牆邊喇叭
        for (const zz of [0.2, 0.95]) for (const s of [-1, 1]) P(B, 'box', [s * 0.6, 0.012, zz + 0.45 + 0.0], [1.0, 0.004, 0.025], 0, '', 'cyan');   // 地面導引燈條
        P(B, 'rbox', [-1.62, 0.5, -0.3], [0.34, 1.0, 0.4], 0, '#2c3340');                                       // 伺服器機櫃
        for (let k = 0; k < 5; k++) { P(B, 'box', [-1.62 + 0.176, 0.2 + k * 0.17, -0.3], [0.01, 0.1, 0.3], 0, k % 2 ? GREY_D : STEEL); P(B, 'box', [-1.62 + 0.184, 0.2 + k * 0.17, -0.2], [0.008, 0.025, 0.04], 0, '', k % 2 ? 'orange' : 'green'); }
        for (const s of [-1, 1]) { P(B, 'rbox', [s * 1.7, 0.14, 0.45], [0.24, 0.28, 0.24], 0, WHITE); for (let l = 0; l < 4; l++) P(B, 'ico', [s * 1.7 + (l % 2 - 0.5) * 0.12, 0.38 + (l > 1 ? 0.12 : 0), 0.45 + ((l >> 1) - 0.5) * 0.1], [0.22, 0.26, 0.22], l * 1.3, ['#3f7a52', '#4f9060', '#2f6a48'][l % 3]); }   // 盆栽
        for (let k = 0; k < SEATS; k++) {                                                                       // 每張控台桌：鍵盤＋馬克杯
          const s = seatAt(k), z = s.z + 0.45;
          P(B, 'rbox', [s.x, 0.447, z - 0.2], [0.26, 0.012, 0.08], 0, '#2f3541'); P(B, 'box', [s.x, 0.455, z - 0.2], [0.23, 0.004, 0.05], 0, '#566074');
          P(B, 'cyl', [s.x + 0.2, 0.47, z - 0.28], [0.05, 0.06, 0.05], 0, ['#e8503a', '#4a90e2', '#8064a2'][k % 3]);
        }
      }
    },
    // 新聞看板：立在辦公室後方的牆面寬螢幕（深灰細框＋底座支架），面向鏡頭（+z）
    billboard: {
      at: (b, top) => ({ x: (b.min.x + b.max.x) / 2, y: top, z: b.min.z - 1.4, yaw: 0 }),
      screen: { w: 12, h: 6 },
      style: { bg: '#101722', fg: '#f4efe6', accent: '#e0a458', headerFg: '#1b1510', header: '即時熱門 · OFFICE NEWS' },
      build(P, B) {
        const FR = '#2b3038', ST = '#4a515c', SW = 12, SH = 6, CY = 0.7 + SH / 2;
        for (const s of [-1, 1]) {
          P(B, 'rbox', [s * SW * 0.32, (CY - SH / 2) / 2 + 0.05, -0.12], [0.28, CY - SH / 2 + 0.1, 0.22], 0, ST);   // 立柱
          P(B, 'rbox', [s * SW * 0.32, 0.05, -0.12], [0.9, 0.1, 0.8], 0, FR);                                       // 底座
        }
        P(B, 'rbox', [0, CY, -0.04], [SW + 0.3, SH + 0.3, 0.16], 0, FR);                 // 外框
        P(B, 'box', [0, CY, -0.14], [SW, SH, 0.06], 0, '#1a1f27');                       // 背板
        P(B, 'box', [0, CY - SH / 2 - 0.22, 0.05], [1.8, 0.1, 0.05], 0, ST);             // 下緣銘牌
        P(B, 'box', [0, CY + SH / 2 + 0.17, 0.05], [SW, 0.04, 0.03], 0, '', 'amber');    // 上緣暖光燈條
        for (const s of [-1, 1]) P(B, 'cyl', [s * (SW / 2 - 0.2), CY + SH / 2 + 0.22, 0.08], [0.08, 0.08, 0.08], 0, '', 'amber');
        return { x: 0, y: CY, z: 0.05 };
      }
    },
    server, bot,
    packet: { geo:'box', scale:[.105,.071,.038], spin:false },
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





















