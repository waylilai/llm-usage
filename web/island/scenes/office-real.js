// =============================================================
//  場景包：🏢 辦公室（寫實風格）——直接取代 office.js 註冊的辦公室外觀
//  參考：工業風開放式辦公室——磨石水泥地、黑框格子落地窗、清玻璃會議室、
//  橡木格柵牆、白色長桌＋黑色網椅、懶骨頭休息區、咖啡吧、大型盆栽。
//  人員工位、燈號、監控室座位都和「辦公室」一樣，只換外觀。
//  主機、AI 機器人、台詞、工位位置沿用 office.js；這個檔案必須在 office.js 之後載入。
// =============================================================
(() => {
  const BASE = (window.IslandScenes || {}).office;
  if (!BASE) return;

  // ---------- 色票（低彩度、接近真實材質） ----------
  const CONC = '#bebbb5', CONC_D = '#9f9b94', CONC_COL = '#a9a59e';     // 水泥地、深水泥、水泥柱
  const DESK_W = '#f2f2ef', DESK_W2 = '#e4e4e0', SCREEN_P = '#d6d7d4';  // 白色桌面、桌腳／抽屜、桌上隔板
  const BLACK = '#1b1c1f', MESH = '#2a2c31', FRAME = '#17181b';         // 黑色金屬、網椅、窗框
  const OAK = '#b78a5c', OAK_D = '#8f6a44', OAK_L = '#cfa877';          // 橡木
  const SCR = '#0f141c', SCR_UI = '#2c3a4f', SCR_UI2 = '#3e5a7a';       // 螢幕（白天看起來偏暗）
  const POT = '#e8e6e1', POT_D = '#5b5b58', SOIL = '#3b2e24';
  const LEAF = ['#3b6a33', '#4c7e3b', '#2e5a2b', '#5a8c45'];
  const BEAN = ['#3f9a4c', '#e0653f', '#2f5fae', '#e8c23a', '#c8463f', '#2f8d79'];
  const JUTE = '#cdb57f', PAPER = '#fbfaf5';
  const STICKY = ['#ffe27a', '#ff9fb5', '#8fd9a8', '#8ec5ff'];

  // ---------- 地板貼圖：磨光水泥（雲紋、細砂、切割縫）；監控室是橡木地板 ----------
  const FLOORS = ['#a07a52', '#a9a6a0', '#a5a29c', '#aba8a2', '#a7a49e', '#aaa7a1', '#a6a39d'];
  const wrapBlob = (g, x, y, r, rgb, a) => {
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      const cx = x + ox, cy = y + oy;
      if (cx + r < 0 || cx - r > 256 || cy + r < 0 || cy - r > 256) continue;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    }
  };
  const concrete = (g, rnd) => {
    for (let i = 0; i < 46; i++) wrapBlob(g, rnd() * 256, rnd() * 256, 18 + rnd() * 70, rnd() < 0.5 ? '255,255,255' : '45,42,38', 0.025 + rnd() * 0.05);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '30,28,25'},${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * 256, rnd() * 256, 1, 1); }
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${rnd() < 0.6 ? '90,86,80' : '235,232,226'},${0.12 + rnd() * 0.12})`; g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 0.6 + rnd() * 1.2, 0, 7); g.fill(); }   // 骨材點
    g.strokeStyle = 'rgba(70,66,60,.28)'; g.lineWidth = 1;                                                   // 切割縫
    g.beginPath(); g.moveTo(0, 0.5); g.lineTo(256, 0.5); g.moveTo(0.5, 0); g.lineTo(0.5, 256); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(0, 1.5); g.lineTo(256, 1.5); g.moveTo(1.5, 0); g.lineTo(1.5, 256); g.stroke();
  };
  const wood = (g, rnd) => {
    for (let y = 0; y < 256; y += 28) {
      const off = (y / 28) % 2 ? 110 : 0;
      for (let x = -off; x < 256; x += 220) {
        const l = (rnd() - 0.5) * 26;
        g.fillStyle = `rgba(${l > 0 ? '255,235,200' : '60,30,10'},${Math.abs(l) / 110})`; g.fillRect(x + 1, y + 1, 218, 26);
        for (let k = 0; k < 6; k++) {
          const gy = y + 3 + rnd() * 22; g.strokeStyle = `rgba(70,40,15,${0.05 + rnd() * 0.08})`; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x + 2, gy); g.bezierCurveTo(x + 70, gy + (rnd() - 0.5) * 3, x + 150, gy + (rnd() - 0.5) * 3, x + 218, gy + (rnd() - 0.5) * 2); g.stroke();
        }
        g.strokeStyle = 'rgba(40,20,5,.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 28); g.stroke();
      }
      g.strokeStyle = 'rgba(40,20,5,.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
    }
  };
  const floorDraw = (g, rnd, base) => (FLOORS.indexOf(base) <= 0 ? wood(g, rnd) : concrete(g, rnd));
  const lawn = (g, s) => {                                     // 外圍草地：細碎斑點（乘在地面色上，128 灰＝不變）
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.08)'; g.fillRect(r() * s, r() * s, 2, 2); }
  };

  // ---------- 共用家具零件（座標是工位本地座標；桌面高約 0.42，正面朝 +z） ----------
  const benchDesk = (P, B, w = 0.96, d = 0.56) => {
    P(B, 'box', [0, 0.405, -0.05], [w, 0.03, d], 0, DESK_W);                                                  // 桌面
    for (const s of [-1, 1]) P(B, 'box', [s * (w / 2 - 0.03), 0.195, -0.05], [0.03, 0.39, d - 0.06], 0, DESK_W2);   // 板狀桌腳
    P(B, 'box', [w / 2 - 0.16, 0.19, -0.07], [0.2, 0.34, d - 0.14], 0, DESK_W2);                              // 白色抽屜櫃
    for (let k = 0; k < 3; k++) P(B, 'box', [w / 2 - 0.16, 0.08 + k * 0.11, -0.07 + (d - 0.14) / 2 + 0.003], [0.18, 0.004, 0.004], 0, '#bdbdb8');   // 抽屜縫
    P(B, 'box', [0, 0.5, -0.05 - d / 2 + 0.012], [w, 0.17, 0.018], 0, SCREEN_P);                              // 桌上隔板（布面）
    P(B, 'box', [0, 0.587, -0.05 - d / 2 + 0.012], [w, 0.006, 0.022], 0, '#b9bab6');
  };
  const meshChair = (P, B, x = 0, z = 0.42, rot = 0) => {
    const c = Math.cos(rot), s = Math.sin(rot), at = (ox, oz) => [x + ox * c + oz * s, z - ox * s + oz * c];
    for (let i = 0; i < 5; i++) {                                                                               // 五爪椅腳＋滾輪
      const a = i / 5 * Math.PI * 2 + rot, [px, pz] = [x + Math.sin(a) * 0.1, z + Math.cos(a) * 0.1];
      P(B, 'box', [px, 0.03, pz], [0.022, 0.02, 0.2], a, BLACK);
      P(B, 'sphere', [x + Math.sin(a) * 0.19, 0.016, z + Math.cos(a) * 0.19], [0.03, 0.03, 0.03], 0, BLACK);
    }
    P(B, 'cyl', [x, 0.15, z], [0.035, 0.22, 0.035], 0, '#8c8e92');                                              // 氣壓棒
    P(B, 'rbox', [x, 0.27, z], [0.3, 0.05, 0.29], rot, MESH);                                                  // 座墊
    const [bx, bz] = at(0, 0.14);
    P(B, 'rbox', [bx, 0.47, bz], [0.28, 0.32, 0.03], rot, MESH);                                                // 網背
    P(B, 'box', [bx, 0.47, bz], [0.02, 0.3, 0.04], rot, BLACK);
    for (const sx of [-1, 1]) {                                                                                 // 扶手
      const [ax, az] = at(sx * 0.16, 0.0);
      P(B, 'box', [ax, 0.33, az], [0.02, 0.1, 0.02], rot, BLACK);
      P(B, 'rbox', [ax, 0.385, az], [0.04, 0.018, 0.16], rot, BLACK);
    }
  };
  const monitor = (P, B, x, z, rot = 0, w = 0.42, h = 0.25, y = 0.62) => {
    const c = Math.cos(rot), s = Math.sin(rot), F = (oz) => [x + oz * s, z + oz * c];
    P(B, 'box', [x, 0.425, z], [0.16, 0.012, 0.11], rot, BLACK);                                               // 底座
    const [nx, nz] = F(-0.02);
    P(B, 'box', [nx, (0.43 + y) / 2, nz], [0.035, y - 0.43, 0.02], rot, BLACK);                                // 支架
    const [mx, mz] = F(0.0);
    P(B, 'box', [mx, y, mz], [w, h, 0.018], rot, BLACK);                                                       // 邊框
    const [sx2, sz2] = F(0.0095);
    P(B, 'box', [sx2, y, sz2], [w - 0.018, h - 0.018, 0.002], rot, SCR);                                        // 螢幕
    const line = (ox, oy, lw, lh, col) => { const [qx, qz] = F(0.011); P(B, 'box', [qx + ox * c, y + oy, qz - ox * s], [lw, lh, 0.002], rot, col); };
    line(0, h * 0.36, w * 0.9, h * 0.07, SCR_UI2);
    for (let i = 0; i < 4; i++) line(-w * 0.16, h * 0.18 - i * h * 0.12, w * (0.46 - i * 0.05), h * 0.04, SCR_UI);
    line(w * 0.26, -h * 0.12, w * 0.3, h * 0.4, SCR_UI);
  };
  const keyboard = (P, B, x, z) => {
    P(B, 'box', [x, 0.425, z], [0.32, 0.012, 0.1], 0, '#dcdcd8');
    P(B, 'box', [x, 0.432, z], [0.3, 0.003, 0.085], 0, '#c4c4c0');
    P(B, 'rbox', [x + 0.24, 0.428, z + 0.01], [0.045, 0.016, 0.07], 0, '#dcdcd8');
  };
  const mug = (P, B, x, z, col = '#f4f3ef') => { P(B, 'cyl', [x, 0.455, z], [0.06, 0.07, 0.06], 0, col); P(B, 'cyl', [x, 0.489, z], [0.05, 0.004, 0.05], 0, '#4a2f1d'); };
  const deskPlant = (P, B, x, z) => {
    P(B, 'cyl', [x, 0.455, z], [0.07, 0.07, 0.07], 0, POT);
    for (let l = 0; l < 3; l++) P(B, 'ico', [x + (l - 1) * 0.02, 0.52 + l * 0.015, z + (l % 2) * 0.02], [0.08, 0.09, 0.08], l, LEAF[l]);
  };
  const papers = (P, B, x, z) => { P(B, 'box', [x, 0.424, z], [0.16, 0.006, 0.22], 0.12, PAPER); P(B, 'box', [x + 0.01, 0.43, z], [0.16, 0.006, 0.22], -0.08, '#f1ede0'); };
  // 大型落地盆栽（白色圓盆或深灰方盆＋層疊葉片）
  const bigPlant = (P, B, x, y, z, sc = 1, rnd = Math.random, square = false) => {
    if (square) P(B, 'box', [x, y + 0.16 * sc, z], [0.28 * sc, 0.32 * sc, 0.28 * sc], 0, POT_D);
    else P(B, 'cyl', [x, y + 0.15 * sc, z], [0.26 * sc, 0.3 * sc, 0.26 * sc], 0, POT);
    P(B, 'cyl', [x, y + 0.305 * sc, z], [0.22 * sc, 0.01, 0.22 * sc], 0, SOIL);
    P(B, 'cyl', [x, y + 0.45 * sc, z], [0.02 * sc, 0.3 * sc, 0.02 * sc], 0, '#5a4a32');
    for (let l = 0; l < 9; l++) {
      const a = l / 9 * Math.PI * 2 + rnd(), r = (0.06 + rnd() * 0.1) * sc, hy = (0.42 + rnd() * 0.42) * sc;
      P(B, 'ico', [x + Math.cos(a) * r, y + hy, z + Math.sin(a) * r], [(0.16 + rnd() * 0.1) * sc, (0.2 + rnd() * 0.12) * sc, (0.16 + rnd() * 0.1) * sc], rnd() * 3, LEAF[l % 4]);
    }
  };
  const beanbag = (P, B, x, y, z, col, rot = 0) => {
    P(B, 'sphere', [x, y + 0.1, z], [0.34, 0.22, 0.34], rot, col);
    P(B, 'sphere', [x + Math.sin(rot) * -0.06, y + 0.2, z + Math.cos(rot) * -0.08], [0.26, 0.2, 0.2], rot, col);
  };

  // ---------- 設備（每支 API 一個工位／設備） ----------
  const ARCH = [
    // 0 雙螢幕工位
    (P, B) => { benchDesk(P, B); monitor(P, B, -0.22, -0.2, 0.18); monitor(P, B, 0.22, -0.2, -0.18); keyboard(P, B, -0.04, 0.08); mug(P, B, 0.38, 0.1); deskPlant(P, B, -0.4, -0.12); meshChair(P, B); return 0.8; },
    // 1 筆電工位
    (P, B) => {
      benchDesk(P, B);
      P(B, 'box', [0, 0.427, 0.02], [0.34, 0.014, 0.23], 0, '#b9bcc1');                                       // 筆電底座
      P(B, 'box', [0, 0.436, 0.03], [0.3, 0.003, 0.12], 0, '#9a9da3');
      P(B, 'box', [0, 0.53, -0.1], [0.34, 0.21, 0.01], 0, '#b9bcc1');                                          // 螢幕背蓋
      P(B, 'box', [0, 0.53, -0.093], [0.31, 0.18, 0.002], 0, SCR);
      P(B, 'box', [0, 0.57, -0.091], [0.26, 0.02, 0.002], 0, SCR_UI2);
      papers(P, B, 0.33, 0.05); mug(P, B, -0.36, 0.08, '#e8503a'); meshChair(P, B); return 0.8;
    },
    // 2 大螢幕＋主機
    (P, B) => {
      benchDesk(P, B); monitor(P, B, -0.05, -0.2, 0, 0.6, 0.32, 0.66); keyboard(P, B, -0.06, 0.08);
      P(B, 'box', [0.37, 0.58, -0.12], [0.14, 0.32, 0.3], 0, '#2a2b2f'); P(B, 'box', [0.37, 0.7, 0.031], [0.08, 0.008, 0.003], 0, '#7fb6ff');
      deskPlant(P, B, -0.4, 0.05); meshChair(P, B); return 0.85;
    },
    // 3 小機櫃（黑色伺服器櫃）
    (P, B) => {
      P(B, 'box', [0, 0.48, 0], [0.54, 0.96, 0.5], 0, BLACK);
      P(B, 'box', [0, 0.48, 0.252], [0.48, 0.88, 0.006], 0, '#26282c');                                         // 網孔門
      for (let r = 0; r < 14; r++) P(B, 'box', [0, 0.08 + r * 0.06, 0.256], [0.44, 0.012, 0.002], 0, '#3a3c41');
      for (let i = 0; i < 4; i++) P(B, 'box', [0.16, 0.24 + i * 0.2, 0.258], [0.04, 0.012, 0.002], 0, '', i % 2 ? 'orange' : 'green');
      P(B, 'box', [0.2, 0.5, 0.262], [0.015, 0.16, 0.01], 0, '#8c8e92');                                       // 門把
      return 1.0;
    },
    // 4 商品展示台（橡木＋水泥台面）
    (P, B) => {
      P(B, 'box', [0, 0.2, 0], [0.7, 0.4, 0.5], 0, OAK);
      for (let i = -6; i <= 6; i++) P(B, 'box', [i * 0.052, 0.2, 0.252], [0.03, 0.38, 0.006], 0, OAK_D);      // 格柵
      P(B, 'box', [0, 0.415, 0], [0.74, 0.03, 0.54], 0, CONC_D);
      P(B, 'box', [-0.12, 0.53, 0], [0.24, 0.2, 0.18], 0.3, '#f1efe9'); P(B, 'box', [-0.12, 0.632, 0], [0.24, 0.004, 0.18], 0.3, '#c8463f');
      P(B, 'box', [0.18, 0.5, 0.06], [0.16, 0.14, 0.14], -0.25, '#2f3542');
      return 0.75;
    },
    // 5 手機展示桌
    (P, B) => {
      P(B, 'box', [0, 0.2, 0], [0.7, 0.4, 0.5], 0, DESK_W); P(B, 'box', [0, 0.405, 0], [0.72, 0.012, 0.52], 0, OAK_L);
      for (const [x, z, r] of [[-0.18, -0.05, 0.1], [0.05, 0.05, -0.05], [0.24, -0.06, -0.2]]) {
        P(B, 'box', [x, 0.43, z], [0.06, 0.04, 0.05], r, '#d0d0cc');
        P(B, 'box', [x, 0.5, z - 0.02], [0.09, 0.17, 0.008], r, BLACK); P(B, 'box', [x, 0.5, z - 0.015], [0.08, 0.15, 0.002], r, '#3e5a7a');
      }
      return 0.7;
    },
    // 6 推車（黑色金屬收納車）
    (P, B) => {
      for (const y of [0.08, 0.28, 0.48]) P(B, 'box', [0, y, 0], [0.6, 0.02, 0.38], 0, BLACK);
      for (const [x, z] of [[-0.29, -0.18], [0.29, -0.18], [-0.29, 0.18], [0.29, 0.18]]) { P(B, 'box', [x, 0.27, z], [0.02, 0.44, 0.02], 0, BLACK); P(B, 'sphere', [x, 0.03, z], [0.05, 0.05, 0.05], 0, '#3a3c41'); }
      for (let i = 0; i < 3; i++) P(B, 'box', [-0.18 + i * 0.18, 0.36, 0], [0.14, 0.14, 0.2], 0.15 * i, ['#cfa877', '#f1efe9', '#8fa3b8'][i]);
      P(B, 'box', [0.05, 0.14, 0], [0.4, 0.1, 0.26], 0, '#8b8e94');
      return 0.6;
    },
    // 7 一體式電腦（白色）
    (P, B) => {
      benchDesk(P, B);
      P(B, 'box', [0, 0.42, -0.2], [0.2, 0.012, 0.14], 0, '#d4d5d8'); P(B, 'box', [0, 0.5, -0.24], [0.08, 0.16, 0.012], 0, '#d4d5d8');
      P(B, 'box', [0, 0.7, -0.22], [0.6, 0.36, 0.022], 0, '#ececea'); P(B, 'box', [0, 0.72, -0.208], [0.56, 0.3, 0.002], 0, SCR);
      P(B, 'box', [-0.08, 0.8, -0.206], [0.34, 0.04, 0.002], 0, SCR_UI2); P(B, 'box', [0.14, 0.68, -0.206], [0.18, 0.14, 0.002], 0, SCR_UI);
      keyboard(P, B, -0.04, 0.08); mug(P, B, -0.38, 0.1, '#2f5fae'); meshChair(P, B); return 0.92;
    }
  ];

  // ---------- 系統核心：橡木格柵接待櫃台＋黑色資訊立牌 ----------
  const core = (P, B) => {
    P(B, 'box', [0, 0.25, 0], [1.1, 0.5, 0.5], 0, OAK);
    for (let i = -10; i <= 10; i++) P(B, 'box', [i * 0.05, 0.24, 0.252], [0.026, 0.46, 0.008], 0, OAK_D);
    P(B, 'box', [0, 0.515, 0], [1.16, 0.03, 0.56], 0, CONC_D);                                               // 水泥台面
    P(B, 'box', [0, 0.02, 0], [1.08, 0.04, 0.48], 0, BLACK);                                                 // 踢腳
    P(B, 'box', [0, 0.82, -0.12], [0.06, 0.56, 0.06], 0, BLACK);
    P(B, 'box', [0, 1.06, -0.12], [0.62, 0.4, 0.03], 0, BLACK);
    P(B, 'box', [0, 1.06, -0.104], [0.58, 0.36, 0.002], 0, SCR);
    P(B, 'box', [-0.1, 1.17, -0.102], [0.32, 0.05, 0.002], 0, SCR_UI2);
    for (let i = 0; i < 3; i++) P(B, 'box', [-0.12, 1.08 - i * 0.06, -0.102], [0.28 - i * 0.04, 0.02, 0.002], 0, SCR_UI);
    P(B, 'box', [0.17, 0.98, -0.102], [0.16, 0.14, 0.002], 0, '', 'green');
    P(B, 'cyl', [0.36, 0.565, 0.1], [0.06, 0.07, 0.06], 0, '#f4f3ef');
    deskPlant(P, B, -0.42, 0.08);
    P(B, 'box', [0.1, 0.536, 0.12], [0.2, 0.01, 0.14], 0.2, PAPER);
  };

  // ---------- 會議室內部：清玻璃隔間（細黑框）、橡木格柵牆＋電視、各職務工作站 ----------
  const decorate = (P, isl, rnd, idx, isHub, H) => {
    const { TOP } = H, { hx, hz } = H.SHAPE, wx = hx - 0.05, wz = hz - 0.05;
    // 高隔間：細黑框＋整片清玻璃（每約 1 公尺一根細黑直框），中間留 0.9 寬門洞；低隔間：黑色矮框＋短玻璃
    const wall = (cx, cz, len, alongX, high) => {
      const seg = (len - 0.9) / 2, off = 0.45 + seg / 2, top = high ? 0.92 : 0.3;
      for (const s of [-1, 1]) {
        const x = alongX ? cx + off * s : cx, z = alongX ? cz : cz + off * s;
        const S = (a, b) => (alongX ? [seg, a, b] : [b, a, seg]);
        P(null, 'box', [x, TOP + 0.015, z], S(0.03, 0.035), 0, FRAME);                                        // 地框
        P(null, 'box', [x, TOP + top / 2, z], S(top - 0.03, 0.012), 0, '#dfeef3', 'glass');                   // 玻璃
        P(null, 'box', [x, TOP + top, z], S(0.025, 0.035), 0, FRAME);                                         // 上框
        const nP = Math.max(0, Math.round(seg / 1.0) - 1);
        for (let k = 0; k <= nP + 1; k++) {
          const t = -seg / 2 + seg * k / (nP + 1);
          P(null, 'box', [alongX ? x + t : cx, TOP + top / 2, alongX ? cz : z + t], [0.025, top, 0.025], 0, FRAME);
        }
      }
    };
    wall(0, -wz, 2 * wx, true, true);
    wall(-wx, 0, 2 * wz, false, true);
    const dx = hx - 2.6, dz = hz - 2.08;
    const F = (B, k, p, ...r) => P(B, k, [p[0] + (Math.abs(p[0]) > 2.1 ? Math.sign(p[0]) * dx : 0), p[1], p[2] + (p[2] < -1.6 ? -dz : 0)], ...r);
    const mon = (x, z, rot) => {                                                                              // 牆邊工作台的螢幕（正面朝 +z）
      F(null, 'box', [x, TOP + 0.36, z], [0.1, 0.01, 0.07], rot, BLACK);
      F(null, 'box', [x, TOP + 0.44, z - 0.01], [0.025, 0.16, 0.015], rot, BLACK);
      F(null, 'box', [x, TOP + 0.53, z], [0.3, 0.19, 0.016], rot, BLACK);
      F(null, 'box', [x + Math.sin(rot) * 0.009, TOP + 0.53, z + Math.cos(rot) * 0.009], [0.28, 0.17, 0.002], rot, SCR);
      F(null, 'box', [x + Math.sin(rot) * 0.011, TOP + 0.58, z + Math.cos(rot) * 0.011], [0.24, 0.025, 0.002], rot, SCR_UI2);
    };
    const wallDesk = (x, z, w, d, alongX = true) => {                                                         // 靠牆白色工作台
      F(null, 'box', [x, TOP + 0.34, z], alongX ? [w, 0.03, d] : [d, 0.03, w], 0, DESK_W);
      for (const s of [-1, 1]) F(null, 'box', alongX ? [x + s * (w / 2 - 0.03), TOP + 0.165, z] : [x, TOP + 0.165, z + s * (w / 2 - 0.03)], alongX ? [0.03, 0.33, d - 0.04] : [d - 0.04, 0.33, 0.03], 0, DESK_W2);
    };
    // PM：橡木格柵牆＋壁掛電視（看板畫面）
    F(null, 'box', [-1.55, TOP + 0.5, -1.92], [1.0, 1.0, 0.03], 0, OAK_D);
    for (let i = 0; i < 16; i++) F(null, 'box', [-2.02 + i * 0.063, TOP + 0.5, -1.895], [0.036, 1.0, 0.03], 0, i % 3 ? OAK : OAK_L);
    F(null, 'box', [-1.55, TOP + 0.62, -1.87], [0.66, 0.38, 0.025], 0, BLACK); F(null, 'box', [-1.55, TOP + 0.62, -1.856], [0.63, 0.35, 0.002], 0, '#141a22');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) F(null, 'box', [-1.78 + i * 0.15, TOP + 0.72 - j * 0.09, -1.854], [0.11, 0.06, 0.002], 0, STICKY[(i + j) % 4]);
    // SA、RD：靠牆白色工作台＋雙螢幕
    wallDesk(1.75, -1.8, 0.72, 0.36); mon(1.62, -1.88, 0.15); mon(1.9, -1.88, -0.15); F(null, 'box', [1.75, TOP + 0.36, -1.7], [0.2, 0.006, 0.14], 0, PAPER);
    wallDesk(0.95, -1.8, 0.64, 0.36); mon(0.83, -1.88, 0.15); mon(1.07, -1.88, -0.15); F(null, 'box', [0.95, TOP + 0.36, -1.68], [0.28, 0.01, 0.09], 0, '#dcdcd8');
    // UX：白板牆（左牆邊，正面朝 +x）＋便利貼
    F(null, 'box', [-2.43, TOP + 0.52, -0.95], [0.03, 0.62, 0.92], 0, FRAME); F(null, 'box', [-2.412, TOP + 0.52, -0.95], [0.005, 0.58, 0.88], 0, '#f7f7f5');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) F(null, 'box', [-2.408, TOP + 0.66 - j * 0.15, -1.25 + i * 0.2], [0.004, 0.1, 0.12], 0, STICKY[(i * 2 + j) % 4]);
    // UI：設計工位（白色工作台＋繪圖螢幕）
    wallDesk(-2.28, 0.95, 0.8, 0.36, false);
    F(null, 'box', [-2.36, TOP + 0.52, 0.95], [0.02, 0.26, 0.46], 0, BLACK); F(null, 'box', [-2.348, TOP + 0.52, 0.95], [0.002, 0.24, 0.44], 0, SCR);
    for (let i = 0; i < 4; i++) F(null, 'box', [-2.18, TOP + 0.36, 0.72 + i * 0.09], [0.06, 0.006, 0.06], 0, ['#c8463f', '#e8c23a', '#3f9a4c', '#2f5fae'][i]);
    // WM：黑色網路機櫃（右牆邊）
    F(null, 'box', [2.33, TOP + 0.42, -0.95], [0.38, 0.84, 0.6], 0, BLACK);
    for (let k = 0; k < 10; k++) F(null, 'box', [2.138, TOP + 0.1 + k * 0.07, -0.95], [0.004, 0.014, 0.5], 0, '#3a3c41');
    for (let k = 0; k < 3; k++) F(null, 'box', [2.136, TOP + 0.2 + k * 0.2, -1.15], [0.004, 0.02, 0.04], 0, '', k % 2 ? 'orange' : 'green');
    // MKT：壁掛大螢幕＋高腳桌
    F(null, 'box', [2.43, TOP + 0.6, 0.95], [0.03, 0.46, 0.8], 0, BLACK); F(null, 'box', [2.414, TOP + 0.6, 0.95], [0.002, 0.43, 0.77], 0, '#141a22');
    F(null, 'box', [2.412, TOP + 0.68, 0.95], [0.002, 0.08, 0.5], 0, '#e0653f');
    F(null, 'cyl', [2.2, TOP + 0.5, 0.95], [0.4, 0.025, 0.4], 0, OAK_L); F(null, 'cyl', [2.2, TOP + 0.25, 0.95], [0.035, 0.5, 0.035], 0, BLACK); F(null, 'cyl', [2.2, TOP + 0.01, 0.95], [0.26, 0.02, 0.26], 0, BLACK);
    // 角落：大型盆栽、黑色垃圾桶、白色檔案櫃、開放書架
    bigPlant(P, null, -hx + 0.3, TOP, hz - 0.25, 1.0, rnd);
    bigPlant(P, null, hx - 0.3, TOP, hz - 0.28, 0.85, rnd, true);
    P(null, 'cyl', [-hx + 0.72, TOP + 0.11, hz - 0.28], [0.15, 0.22, 0.15], 0, BLACK);
    P(null, 'box', [-hx + 0.3, TOP + 0.3, -hz + 0.3], [0.34, 0.6, 0.42], 0, DESK_W2);
    for (let k = 0; k < 3; k++) P(null, 'box', [-hx + 0.3 + 0.172, TOP + 0.12 + k * 0.19, -hz + 0.3], [0.004, 0.003, 0.36], 0, '#b9b9b4');
    P(null, 'box', [hx - 0.3, TOP + 0.45, -hz + 0.2], [0.42, 0.9, 0.24], 0, OAK);
    for (let r = 0; r < 3; r++) {
      P(null, 'box', [hx - 0.3, TOP + 0.2 + r * 0.28, -hz + 0.21], [0.38, 0.22, 0.2], 0, OAK_D);
      for (let b = 0; b < 5; b++) if ((r + b) % 4) P(null, 'box', [hx - 0.45 + b * 0.07, TOP + 0.18 + r * 0.28, -hz + 0.23], [0.045, 0.17, 0.15], 0, ['#e9e6df', '#2f3542', '#c9b48a', '#8fa3b8', '#6b4a36'][(r + b) % 5]);
    }
  };

  // ---------- 整棟建築：水泥地基、黑框格子落地窗＋水泥柱、玻璃欄杆、休息區（懶骨頭）、咖啡吧 ----------
  const assemble = (P, ctx, H) => {
    const { TOP } = H, { bbox } = ctx, BX = 0.3;
    const minX = bbox.minX, maxX = bbox.maxX, minZ = bbox.minZ, maxZ = bbox.maxZ, W = maxX - minX, D = maxZ - minZ, cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    P(null, 'box', [cx, TOP - 0.15 - 0.26, cz], [W + 2 * BX, 0.52, D + 2 * BX], 0, CONC_D);                  // 地基（水泥）
    // 外牆：後側與左側是整面黑框格子落地窗，每 2.6 一根水泥柱
    const WH = 1.5, bz = minZ - 0.15, lx = minX - 0.15;
    const facade = (alongX) => {
      const from = alongX ? minX - BX : minZ - BX, to = alongX ? maxX + BX : maxZ + BX, len = to - from, mid = (from + to) / 2;
      const at = (u, y, sz) => alongX ? [[u, y, bz], [sz[0], sz[1], sz[2]]] : [[lx, y, u], [sz[2], sz[1], sz[0]]];
      const put = (u, y, sz, col, glow) => { const [p, s] = at(u, y, sz); P(null, 'box', p, s, 0, col, glow); };
      put(mid, TOP + 0.04, [len, 0.08, 0.14], FRAME);                                                          // 窗台
      put(mid, TOP + WH, [len, 0.06, 0.14], FRAME);                                                            // 上樑
      put(mid, TOP + WH / 2, [len, WH, 0.01], '#dfeef3', 'glass');                                             // 玻璃
      for (const y of [0.55, 1.05]) put(mid, TOP + y, [len, 0.022, 0.03], FRAME);                              // 橫向窗框
      for (let u = from; u <= to + 1e-6; u += 0.32) put(u, TOP + WH / 2, [0.02, WH, 0.03], FRAME);             // 直向窗框
      for (let u = alongX ? minX : minZ; u <= (alongX ? maxX : maxZ) + 0.05; u += 2.6) put(u, TOP + WH / 2, [0.2, WH + 0.04, 0.2], CONC_COL);   // 水泥柱
    };
    facade(true); facade(false);
    P(null, 'box', [lx, TOP + WH / 2, bz], [0.22, WH + 0.04, 0.22], 0, CONC_COL);                               // 轉角柱
    // 前側與右側：黑框玻璃欄杆（讓鏡頭看得進來），前方中央是入口
    const rail = (x, z, sx, sz) => {
      P(null, 'box', [x, TOP + 0.02, z], [sx, 0.04, sz], 0, FRAME);
      P(null, 'box', [x, TOP + 0.14, z], [sx > sz ? sx : 0.01, 0.2, sx > sz ? 0.01 : sz], 0, '#dfeef3', 'glass');
      P(null, 'box', [x, TOP + 0.25, z], [sx > sz ? sx : 0.03, 0.02, sx > sz ? 0.03 : sz], 0, FRAME);
    };
    const fz = maxZ + 0.15, rx = maxX + 0.15, gapD = 0.95;
    rail((minX - BX - gapD) / 2, fz, (-gapD) - (minX - BX), 0.04); rail((maxX + BX + gapD) / 2, fz, (maxX + BX) - gapD, 0.04);
    rail(rx, cz + 0.15, 0.04, D + 2 * BX);
    // 入口：黑框玻璃門＋水泥台階＋門墊
    for (const s of [-1, 1]) {
      P(null, 'box', [s * gapD, TOP + 0.45, fz], [0.05, 0.9, 0.06], 0, FRAME);
      P(null, 'box', [s * 0.46, TOP + 0.44, fz], [0.86, 0.86, 0.01], 0, '#dfeef3', 'glass');
      P(null, 'box', [s * 0.46, TOP + 0.44, fz], [0.86, 0.025, 0.02], 0, FRAME);
      P(null, 'box', [s * 0.06, TOP + 0.44, fz + 0.03], [0.015, 0.3, 0.015], 0, '#8c8e92');
    }
    P(null, 'box', [0, TOP + 0.9, fz], [2.0, 0.05, 0.08], 0, FRAME);
    P(null, 'box', [0, TOP - 0.3, maxZ + BX + 0.17], [2.15, 0.3, 0.36], 0, CONC_D);
    P(null, 'box', [0, TOP - 0.385, maxZ + BX + 0.52], [2.15, 0.14, 0.34], 0, '#918d86');
    P(null, 'box', [0, TOP + 0.003, fz - 0.3], [1.4, 0.006, 0.5], 0, '#3a3836');
    // 空格子：休息區——黃麻地毯、懶骨頭、矮木桌、橡木花槽，再加一座咖啡吧
    let n = 0;
    for (const c of ctx.emptyCells) {
      const x = c.x, z = c.z, rnd = H.mulberry32(Math.round(x * 13 + z * 7) + 5);
      if (ctx.addFloor) ctx.addFloor(x, z, false);
      P(null, 'box', [x + 0.4, TOP + 0.004, z - 0.2], [2.6, 0.006, 2.2], 0, JUTE);
      P(null, 'box', [x + 0.4, TOP + 0.006, z - 0.2], [2.48, 0.006, 2.08], 0, '#d6bf8c');
      const spots = [[-0.5, -0.9], [0.3, -1.0], [1.2, -0.7], [-0.6, 0.1], [1.4, 0.2], [0.5, 0.5]];
      spots.forEach(([bx, bzz], i) => beanbag(P, null, x + bx, TOP, z + bzz, BEAN[(i + n) % BEAN.length], Math.atan2(-(bx - 0.4), -(bzz + 0.2))));
      P(null, 'box', [x + 0.4, TOP + 0.16, z - 0.25], [0.6, 0.03, 0.4], 0, OAK_L);                            // 矮木桌
      for (const [ox, oz] of [[-0.26, -0.16], [0.26, -0.16], [-0.26, 0.16], [0.26, 0.16]]) P(null, 'box', [x + 0.4 + ox, TOP + 0.075, z - 0.25 + oz], [0.03, 0.15, 0.03], 0, OAK_D);
      P(null, 'cyl', [x + 0.3, TOP + 0.2, z - 0.25], [0.06, 0.06, 0.06], 0, POT); P(null, 'ico', [x + 0.3, TOP + 0.25, z - 0.25], [0.07, 0.07, 0.07], 0, LEAF[1]);
      P(null, 'box', [x + 0.42, TOP + 0.18, z - 0.2], [0.16, 0.01, 0.2], 0.3, PAPER);
      // 橡木長花槽（前緣）
      P(null, 'box', [x + 0.4, TOP + 0.14, z + 1.25], [2.2, 0.28, 0.4], 0, OAK);
      P(null, 'box', [x + 0.4, TOP + 0.285, z + 1.25], [2.1, 0.01, 0.32], 0, SOIL);
      for (let l = 0; l < 16; l++) P(null, 'ico', [x - 0.6 + l * 0.135 + (rnd() - 0.5) * 0.06, TOP + 0.36 + rnd() * 0.16, z + 1.25 + (rnd() - 0.5) * 0.2], [0.2 + rnd() * 0.08, 0.22 + rnd() * 0.14, 0.2], rnd() * 3, LEAF[l % 4]);
      // 咖啡吧（L 型：橡木格柵櫃身＋水泥台面＋黑色下櫃、咖啡機、高腳椅）
      const kx = x - 1.55, kz = z - 0.2;
      P(null, 'box', [kx, TOP + 0.25, kz], [0.5, 0.5, 1.9], 0, '#232326');
      for (let i = 0; i < 22; i++) P(null, 'box', [kx + 0.252, TOP + 0.25, kz - 0.9 + i * 0.086], [0.006, 0.46, 0.05], 0, OAK);
      P(null, 'box', [kx, TOP + 0.515, kz], [0.56, 0.03, 1.96], 0, CONC_D);
      P(null, 'box', [kx - 0.05, TOP + 0.62, kz - 0.6], [0.26, 0.18, 0.22], 0, '#c5c7ca');                    // 咖啡機
      P(null, 'box', [kx + 0.07, TOP + 0.6, kz - 0.6], [0.02, 0.04, 0.16], 0, BLACK);
      P(null, 'cyl', [kx - 0.05, TOP + 0.74, kz - 0.66], [0.08, 0.06, 0.08], 0, '#2a2b2f');
      for (let i = 0; i < 3; i++) P(null, 'cyl', [kx + 0.08, TOP + 0.565, kz - 0.25 + i * 0.09], [0.06, 0.07, 0.06], 0, '#f4f3ef');
      for (let i = 0; i < 4; i++) P(null, 'cyl', [kx - 0.1, TOP + 0.58 + 0, kz + 0.1 + i * 0.07], [0.04, 0.1, 0.04], 0, ['#6b4a36', '#c9b48a', '#2f3542', '#8a5a3a'][i]);   // 咖啡豆罐
      for (let i = 0; i < 4; i++) {                                                                            // 高腳椅
        const sz = kz - 0.6 + i * 0.4;
        P(null, 'cyl', [kx + 0.46, TOP + 0.36, sz], [0.17, 0.03, 0.17], 0, OAK_L);
        for (const [ox, oz] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) P(null, 'box', [kx + 0.46 + ox, TOP + 0.175, sz + oz], [0.014, 0.35, 0.014], 0, OAK_D);
        P(null, 'box', [kx + 0.46, TOP + 0.12, sz], [0.12, 0.012, 0.012], 0, OAK_D);
      }
      bigPlant(P, null, x + 1.95, TOP, z - 1.5, 1.05, rnd);
      bigPlant(P, null, x - 1.95, TOP, z + 1.5, 0.9, rnd, true);
      n++;
    }
    // 外面的灌木（沿前緣兩側與右側）
    for (let i = 0; i < 6; i++) for (const [x, z] of [[minX + 0.6 + i * (W / 5.5) * 0.9, maxZ + BX + 0.35], [maxX + BX + 0.35, minZ + 1 + i * (D / 5.5)]]) {
      if (Math.abs(x) < 1.6 && z > maxZ) continue;
      P(null, 'ico', [x, TOP - 0.45 + 0.17, z], [0.5, 0.36, 0.5], i, ['#4a6f3f', '#55794a'][i % 2]);
    }
  };

  // ---------- LLM 監控室：橡木格柵指揮牆、白色長桌＋黑色網椅、咖啡吧檯、懶骨頭 ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 0.8 : 1.55, yaw: Math.PI });
  const hubBody = (P, B) => {
    // 指揮牆：橡木格柵＋黑色邊框（額度螢幕由 island.js 依 hub.screens 貼在牆前）
    P(B, 'box', [0, 0.82, -0.64], [3.3, 1.5, 0.05], 0, OAK_D);
    for (let i = 0; i < 52; i++) P(B, 'box', [-1.62 + i * 0.0635, 0.82, -0.605], [0.038, 1.5, 0.03], 0, i % 3 ? OAK : OAK_L);
    P(B, 'box', [0, 1.6, -0.62], [3.4, 0.06, 0.1], 0, FRAME);
    P(B, 'box', [0, 0.03, -0.62], [3.4, 0.06, 0.1], 0, FRAME);
    // 吧檯（取代接待櫃台）：黑色下櫃＋橡木格柵＋水泥台面、咖啡機
    P(B, 'box', [0, 0.25, 0.22], [1.0, 0.5, 0.3], 0, '#232326');
    for (let i = 0; i < 18; i++) P(B, 'box', [-0.46 + i * 0.054, 0.25, 0.372], [0.03, 0.46, 0.006], 0, OAK);
    P(B, 'box', [0, 0.515, 0.22], [1.06, 0.03, 0.36], 0, CONC_D);
    P(B, 'box', [-0.3, 0.62, 0.2], [0.24, 0.18, 0.2], 0, '#c5c7ca'); P(B, 'cyl', [-0.3, 0.74, 0.15], [0.07, 0.06, 0.07], 0, '#2a2b2f');
    P(B, 'box', [0.15, 0.6, 0.18], [0.3, 0.14, 0.02], -0.2, BLACK); P(B, 'box', [0.152, 0.6, 0.192], [0.28, 0.12, 0.002], -0.2, SCR);
    mug(P, B, 0.38, 0.26, '#f4f3ef');
    // 12 張控台：白色長桌＋黑色網椅＋黑色螢幕（Session 機器人坐這裡；body 原點在 z = -0.45，所以要加回 0.45）
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      P(B, 'box', [s.x, 0.405, z - 0.3], [0.56, 0.03, 0.34], 0, DESK_W);
      for (const sx of [-1, 1]) P(B, 'box', [s.x + sx * 0.26, 0.195, z - 0.3], [0.025, 0.39, 0.3], 0, DESK_W2);
      P(B, 'box', [s.x, 0.48, z - 0.47], [0.56, 0.13, 0.015], 0, SCREEN_P);
      meshChair(P, B, s.x, z, 0);                       // rot 0 = 椅面朝 -z（面向控台），椅背在 +z 遠離桌子
      P(B, 'box', [s.x, 0.42, z - 0.38], [0.12, 0.01, 0.08], 0, BLACK);
      P(B, 'box', [s.x, 0.48, z - 0.4], [0.025, 0.12, 0.015], 0, BLACK);
      P(B, 'box', [s.x, 0.57, z - 0.39], [0.32, 0.19, 0.016], 0, BLACK);
      P(B, 'box', [s.x, 0.57, z - 0.381], [0.3, 0.17, 0.002], 0, SCR);
      P(B, 'box', [s.x, 0.62, z - 0.379], [0.26, 0.025, 0.002], 0, k % 3 ? SCR_UI2 : SCR_UI);
      P(B, 'box', [s.x - 0.02, 0.425, z - 0.22], [0.26, 0.01, 0.08], 0, '#dcdcd8');
      if (k % 3 === 0) mug(P, B, s.x + 0.2, z - 0.26);
    }
    // 兩側：懶骨頭、大型盆栽、黑色機櫃
    beanbag(P, B, 1.15, 0, -0.2, BEAN[0], 0); beanbag(P, B, 1.6, 0, 0.05, BEAN[1], -0.5);
    P(B, 'box', [-1.62, 0.5, -0.3], [0.34, 1.0, 0.4], 0, BLACK);
    for (let k = 0; k < 12; k++) P(B, 'box', [-1.448, 0.1 + k * 0.07, -0.3], [0.004, 0.014, 0.32], 0, '#3a3c41');
    for (let k = 0; k < 3; k++) P(B, 'box', [-1.446, 0.3 + k * 0.2, -0.17], [0.004, 0.02, 0.04], 0, '', k % 2 ? 'orange' : 'green');
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const sx of [-1, 1]) bigPlant(P, B, sx * 1.72, 0, 0.5, 0.95, rnd, sx > 0);
  };

  window.IslandScenes.office = {
    ...BASE,
    studioDesk: false,                                     // 不用 studio.js 的風格化工位模型，改畫寫實工位
    world: {
      ...BASE.world,
      hdri: 'island/assets/pbr/sky_1k.hdr',
      ao: true,
      envIntensity: 0.56,
      ground: { day: '#93ad72', night: '#2b3a2e', deepDay: '#7f9a68', deepNight: '#1a241c' },
      groundTex: { scale: 0.12, draw: lawn }
    },
    pad: {
      ...BASE.pad,
      tex: { top: { base: FLOORS, draw: floorDraw } },
      pbr: {
        room: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.75, normalScale: 0.55, roughness: 0.78, tint: '#d8d4cd'
        },
        hub: {
          map: 'island/assets/pbr/wood_color.jpg',
          normal: 'island/assets/pbr/wood_normal.jpg',
          rough: 'island/assets/pbr/wood_rough.jpg',
          repeat: 0.9, normalScale: 0.55, roughness: 0.74, tint: '#f3e5cf'
        }
      },
      lip: CONC_D, glow: '#ffe2b0', roughness: 0.6
    },
    assemble,
    apiArch: ARCH, core, decorate,
    hub: {
      ...BASE.hub,
      body: hubBody,
      seats: { count: SEATS, at: seatAt },
      coreColor: '#f2efe8', coreEmissive: '#ffd79a', glow: '#ffe2b0'
    }
  };
})();
