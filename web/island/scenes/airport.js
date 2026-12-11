// =============================================================
//  場景包：✈️ 機場
//  一個「區域」＝一座航廈；每支 API＝一個登機門／設施，頂上的燈：綠＝準點、黃＝延誤、紅＝取消。
//  介面說明請看 cafe.js 開頭的註解。
// =============================================================
(window.IslandScenes ||= {}).airport = (() => {
  const CONC = '#c6c9cd', CONC_D = '#9ea3aa', WHITE = '#f3f5f8', NAVY = '#27364d', DARKG = '#34393f', YEL = '#f2c230', GLASS = '#86bdd6',
    TEAL = '#2f8f9a', RED = '#d9534f', BLUE = '#3e7cb1', ORANGE = '#f08a24', STEEL = '#aeb6c2', DARK = '#23272d';

  // ---------- 地板貼圖 ----------
  const apron = (g, rnd) => {                            // 停機坪：水泥板接縫、黃色引導線、輪胎痕
    for (let y = 0; y < 256; y += 128) for (let x = 0; x < 256; x += 128) {
      const l = (rnd() - 0.5) * 30;
      g.fillStyle = `rgba(${l > 0 ? '255,255,255' : '60,66,76'},${Math.abs(l) / 140})`;
      g.fillRect(x, y, 128, 128);
    }
    g.strokeStyle = 'rgba(55,60,70,.55)'; g.lineWidth = 3;
    for (let i = 0; i <= 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.strokeStyle = 'rgba(240,190,30,.9)'; g.lineWidth = 6; g.setLineDash([26, 16]);          // 黃色引導線
    g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 256); g.moveTo(192, 0); g.lineTo(192, 256); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(30,34,40,.12)'; g.lineWidth = 5;                                    // 輪胎痕
    g.beginPath(); g.moveTo(20, 256); g.quadraticCurveTo(70, 140, 130, 0); g.stroke();
  };
  const terminalFloor = (g) => {                          // 航廈拼花：灰藍大理石菱形
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? 'rgba(120,140,165,.55)' : 'rgba(255,255,255,.6)';
      g.fillRect(x * 32, y * 32, 32, 32);
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.beginPath(); g.moveTo(x * 32 + 16, y * 32 + 4); g.lineTo(x * 32 + 28, y * 32 + 16); g.lineTo(x * 32 + 16, y * 32 + 28); g.lineTo(x * 32 + 4, y * 32 + 16); g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(70,85,105,.35)'; g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  };
  const hazard = (g) => {                                 // 步道：黃黑警示斜紋
    g.fillStyle = 'rgba(25,25,28,.85)';
    for (let k = -256; k < 512; k += 64) {
      g.beginPath(); g.moveTo(k, 256); g.lineTo(k + 32, 256); g.lineTo(k + 288, 0); g.lineTo(k + 256, 0); g.closePath(); g.fill();
    }
  };

  // 整片停機坪（乘在地面灰色上：128 灰＝不變）
  const groundTex = (g, size) => {
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, size, size);
    g.strokeStyle = '#5c5c5c'; g.lineWidth = 3;
    for (let i = 0; i <= size; i += size / 2) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.moveTo(0, i); g.lineTo(size, i); g.stroke(); }
    g.strokeStyle = '#b8a040'; g.lineWidth = 5; g.setLineDash([28, 18]);
    g.beginPath(); g.moveTo(size / 4, 0); g.lineTo(size / 4, size); g.stroke(); g.setLineDash([]);
    g.strokeStyle = 'rgba(40,40,40,.35)'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(size * 0.62, size); g.quadraticCurveTo(size * 0.7, size * 0.5, size * 0.9, 0); g.stroke();
  };

  // ---------- 設施（每支 API 一座） ----------
  const ARCH = [
    // 0 登機門：櫃台＋資訊螢幕＋空橋
    (P, B) => {
      P(B, 'rbox', [0, 0.5, -0.33], [0.5, 0.5, 0.34], 0, WHITE);                                           // 空橋
      P(B, 'box', [0, 0.52, -0.155], [0.34, 0.2, 0.01], 0, GLASS);
      P(B, 'rbox', [0, 0.1, -0.33], [0.2, 0.2, 0.2], 0, DARKG);                                            // 空橋支柱
      P(B, 'box', [0, 0.45, -0.15], [0.92, 0.7, 0.06], 0, NAVY);                                           // 後牆
      P(B, 'box', [0, 0.58, -0.11], [0.62, 0.3, 0.02], 0, '', 'cyan');                                     // 資訊螢幕
      P(B, 'box', [0, 0.62, -0.095], [0.5, 0.05, 0.01], 0, '#0e2a3a');
      P(B, 'box', [0, 0.52, -0.095], [0.5, 0.05, 0.01], 0, '#0e2a3a');
      P(B, 'rbox', [0, 0.15, 0.18], [0.9, 0.3, 0.36], 0, WHITE);                                           // 櫃台
      P(B, 'box', [0, 0.31, 0.18], [0.94, 0.04, 0.4], 0, NAVY);
      P(B, 'box', [0, 0.1, 0.362], [0.7, 0.05, 0.01], 0, '', 'blue');                                      // 櫃台下緣燈帶
      P(B, 'box', [0, 0.86, -0.09], [0.34, 0.14, 0.05], 0, YEL, 'yellow');                                 // 登機門號牌
      for (const x of [-0.4, 0.4]) {                                                                       // 排隊欄杆
        P(B, 'cyl', [x, 0.12, 0.44], [0.04, 0.24, 0.04], 0, STEEL);
      }
      P(B, 'box', [0, 0.2, 0.44], [0.78, 0.04, 0.02], 0, RED);
      return 0.9;
    },
    // 1 航班資訊看板
    (P, B) => {
      P(B, 'rbox', [0, 0.05, 0], [0.7, 0.1, 0.4], 0, DARKG);
      P(B, 'cyl', [0, 0.4, -0.04], [0.1, 0.7, 0.1], 0, STEEL);
      P(B, 'rbox', [0, 0.64, 0], [0.92, 0.7, 0.12], 0, DARK);
      P(B, 'box', [0, 0.64, 0.062], [0.82, 0.6, 0.01], 0, '', 'blue');
      for (let i = 0; i < 5; i++) {                                                                        // 航班列表
        const y = 0.84 - i * 0.12;
        P(B, 'box', [-0.27, y, 0.072], [0.2, 0.06, 0.01], 0, '', 'white');
        P(B, 'box', [0.05, y, 0.072], [0.3, 0.06, 0.01], 0, '', i === 2 ? 'amber' : 'white');
        P(B, 'box', [0.31, y, 0.072], [0.12, 0.06, 0.01], 0, '', i === 3 ? 'red' : 'green');
      }
      return 1.0;
    },
    // 2 安檢門＋輸送帶
    (P, B) => {
      P(B, 'box', [0, 0.1, 0], [0.96, 0.16, 0.36], 0, DARKG);
      P(B, 'box', [0, 0.2, 0], [0.9, 0.03, 0.3], 0, '#15181c');                                            // 輸送帶
      for (let i = 0; i < 6; i++) P(B, 'box', [-0.4 + i * 0.16, 0.22, 0], [0.03, 0.01, 0.3], 0, '#2c3138');
      P(B, 'box', [-0.34, 0.26, 0.04], [0.22, 0.07, 0.18], 0, '#8fa0b4');                                  // 置物籃
      P(B, 'rbox', [-0.34, 0.31, 0.04], [0.14, 0.07, 0.1], 0, RED);                                        // 行李
      for (const s of [-1, 1]) P(B, 'rbox', [s * 0.0 + (s * 0.17), 0.45, 0], [0.08, 0.72, 0.38], 0, WHITE); // 門框兩柱
      P(B, 'rbox', [0, 0.84, 0], [0.5, 0.16, 0.42], 0, WHITE);                                             // 門框橫樑
      P(B, 'box', [0, 0.84, 0.215], [0.34, 0.06, 0.01], 0, '', 'green');
      P(B, 'cyl', [0.4, 0.3, 0.3], [0.04, 0.4, 0.04], 0, STEEL);                                           // 螢幕
      P(B, 'box', [0.4, 0.52, 0.3], [0.18, 0.14, 0.03], 0, DARK);
      P(B, 'box', [0.4, 0.52, 0.318], [0.15, 0.1, 0.01], 0, '', 'green');
      return 0.92;
    },
    // 3 咖啡簡餐亭
    (P, B) => {
      P(B, 'rbox', [0, 0.2, 0.02], [0.9, 0.4, 0.6], 0, TEAL);
      P(B, 'box', [0, 0.42, 0.04], [0.96, 0.04, 0.66], 0, WHITE);
      P(B, 'box', [0, 0.62, -0.26], [0.9, 0.4, 0.04], 0, '#efe6d2');                                       // 後牆
      P(B, 'box', [0, 0.7, -0.235], [0.5, 0.1, 0.01], 0, '', 'amber');                                     // 招牌
      for (const x of [-0.44, 0.44]) P(B, 'cyl', [x, 0.5, 0.3], [0.05, 0.9, 0.05], 0, STEEL);
      P(B, 'hip', [0, 0.93, 0.02], [1.04, 0.2, 0.84], 0, RED);                                             // 遮雨棚
      P(B, 'box', [0, 0.84, 0.34], [0.9, 0.03, 0.02], 0, '', 'amber');
      for (const x of [-0.25, 0, 0.25]) P(B, 'cyl', [x, 0.5, 0.1], [0.1, 0.1, 0.1], 0, '#fbf8f2');          // 咖啡杯
      for (const x of [-0.25, 0, 0.25]) P(B, 'cyl', [x, 0.56, 0.1], [0.085, 0.015, 0.085], 0, '#5a3a22');
      P(B, 'rbox', [0.33, 0.55, -0.1], [0.2, 0.2, 0.2], 0, STEEL);                                         // 咖啡機
      return 1.0;
    },
    // 4 行李推車區
    (P, B) => {
      P(B, 'rbox', [0, 0.16, 0], [0.92, 0.07, 0.52], 0, YEL);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(B, 'box', [sx * 0.34, 0.07, sz * 0.2], [0.12, 0.12, 0.08], 0, DARK);
      P(B, 'box', [0.48, 0.28, 0], [0.04, 0.3, 0.5], 0, STEEL);                                            // 推把
      P(B, 'box', [0.48, 0.44, 0], [0.06, 0.04, 0.5], 0, DARKG);
      P(B, 'rbox', [-0.22, 0.34, 0.02], [0.4, 0.3, 0.3], 0, RED);                                          // 行李堆
      P(B, 'rbox', [0.1, 0.3, -0.05], [0.34, 0.22, 0.34], 0, BLUE);
      P(B, 'rbox', [-0.1, 0.58, 0.0], [0.3, 0.2, 0.26], 0, TEAL);
      P(B, 'rbox', [0.12, 0.47, -0.04], [0.2, 0.14, 0.2], 0, ORANGE);
      P(B, 'box', [-0.22, 0.54, 0.02], [0.14, 0.03, 0.03], 0, DARK);
      P(B, 'box', [0.1, 0.43, 0.14], [0.05, 0.1, 0.01], 0, '', 'white');                                    // 行李吊牌
      P(B, 'box', [-0.34, 0.5, 0.3], [0.16, 0.1, 0.02], 0, YEL, 'yellow');                                   // 提示牌
      return 0.7;
    }
  ];

  // 區域中央的「系統核心」：出發看板立牌
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.06, 0], [1.0, 0.12, 1.0], 0, DARKG);
    P(B, 'cyl', [0, 0.14, 0], [0.9, 0.04, 0.9], 0, '', 'yellow');
    P(B, 'cyl', [0, 0.55, 0], [0.16, 0.9, 0.16], 0, STEEL);
    P(B, 'rbox', [0, 0.98, 0], [1.1, 0.56, 0.14], 0, DARK);                                                // 雙面看板
    P(B, 'box', [0, 0.98, 0.075], [1.0, 0.46, 0.01], 0, '', 'blue');
    P(B, 'box', [0, 0.98, -0.075], [1.0, 0.46, 0.01], 0, '', 'blue');
    for (let i = 0; i < 3; i++) for (const z of [0.085, -0.085]) {
      P(B, 'box', [-0.25, 1.1 - i * 0.14, z], [0.4, 0.06, 0.01], 0, '', 'white');
      P(B, 'box', [0.25, 1.1 - i * 0.14, z], [0.3, 0.06, 0.01], 0, '', i === 1 ? 'amber' : 'green');
    }
    P(B, 'box', [0, 1.3, 0], [0.5, 0.07, 0.12], 0, YEL);
    P(B, 'box', [0, 0.3, 0.46], [0.24, 0.26, 0.02], 0, DARK);
  };

  // ---------- 島緣裝飾：泛光燈柱、錐形路標、行李拖車 ----------
  const decorate = (P, isl, rnd, idx, isHub, H) => {
    const { TOP } = H, S = H.SHAPE || { hx: 2.2, hz: 2.2 }, ex = S.hx - 0.22, ez = S.hz - 0.22;
    const lamp = (lx, lz) => {                                                                               // 泛光燈柱
      P(null, 'cyl', [lx, TOP + 0.03, lz], [0.1, 0.06, 0.1], 0, DARKG);
      P(null, 'cyl', [lx, TOP + 0.3, lz], [0.035, 0.56, 0.035], 0, STEEL);
      P(null, 'box', [lx, TOP + 0.6, lz], [0.2, 0.08, 0.1], 0.6, '', 'white');
      H.nightGlow('#e8f2ff', 0.55, 0.6, new H.THREE.Vector3(lx, TOP + 0.6, lz), isl);
      H.nightGlow('#cfe3ff', 1.0, 0.25, new H.THREE.Vector3(lx, TOP + 0.012, lz), isl, true);
    };
    const cart = (x, z, rot, col) => {                                                                       // 行李拖車
      const cx = Math.cos(rot), cz = -Math.sin(rot);
      P(null, 'rbox', [x, TOP + 0.09, z], [0.46, 0.06, 0.26], rot, YEL);
      P(null, 'box', [x + cx * 0.2, TOP + 0.03, z + cz * 0.12], [0.08, 0.06, 0.04], rot, DARK);
      P(null, 'box', [x - cx * 0.2, TOP + 0.03, z - cz * 0.12], [0.08, 0.06, 0.04], rot, DARK);
      P(null, 'rbox', [x - cx * 0.08, TOP + 0.18, z - cz * 0.08], [0.2, 0.14, 0.16], rot, col);
      P(null, 'rbox', [x + cx * 0.1, TOP + 0.16, z + cz * 0.1], [0.14, 0.1, 0.12], rot + 0.3, ORANGE);
    };
    const cones = (x, z, alongX) => {                                                                        // 三角錐
      for (let c = 0; c < 3; c++) {
        const cx2 = x + (alongX ? (c - 1) * 0.16 : (c % 2) * 0.1), cz2 = z + (alongX ? (c % 2) * 0.1 : (c - 1) * 0.16);
        P(null, 'box', [cx2, TOP + 0.01, cz2], [0.1, 0.02, 0.1], 0, DARKG);
        P(null, 'cone', [cx2, TOP + 0.1, cz2], [0.08, 0.16, 0.08], 0, ORANGE);
        P(null, 'cyl', [cx2, TOP + 0.1, cz2], [0.055, 0.025, 0.055], 0, WHITE);
      }
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lamp(sx * ex, sz * ez);                              // 四角
    for (const sx of [-1, 1]) lamp(sx * ex, 0);                                                              // 左右邊中點
    const cols = [RED, BLUE, TEAL];
    cones(-ex * 0.5, -ez, true); cones(ex * 0.5, -ez, true);                                                 // 後邊：錐形路標（工作站之間）
    for (const sx of [-1, 1]) { cart(sx * ex, -1.2, Math.PI / 2, cols[(idx + sx + 2) % 3]); cones(sx * ex, 1.2, false); }
    for (const sx of [-1, 1]) { cart(sx * ex * 0.6, ez, 0, cols[(idx + 1) % 3]); cones(sx * ex * 0.25, ez, true); }  // 前邊（中間留給主機）

    // ---- 各角色工作站旁的設備（站位見 crew.stations；設備放在工作站與區域邊緣之間，正面朝向工作站）----
    const { THREE } = H;
    const E = (x, z, rot, fn) => fn((p, s, r, col, glow) => P(new THREE.Matrix4().compose(new THREE.Vector3(x, TOP, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(1, 1, 1)), p, s, r, 0, col, glow));
    const Q = (B, x, z, rot, fn) => { fn(B(x, z, rot)); };
    const eq = {
      pm: Q => {                                                   // 塔台控制台
        Q('rbox', [0, 0.17, 0], [0.64, 0.34, 0.3], DARKG);
        Q('box', [0, 0.36, 0.05], [0.6, 0.03, 0.2], '#4a5260');
        for (const x of [-0.2, 0.2]) { Q('box', [x, 0.52, -0.06], [0.22, 0.2, 0.03], DARK); Q('box', [x, 0.52, -0.04], [0.19, 0.16, 0.01], null, x < 0 ? 'green' : 'cyan'); }
        Q('cyl', [0, 0.62, -0.1], [0.03, 0.5, 0.03], STEEL); Q('box', [0, 0.9, -0.1], [0.34, 0.04, 0.04], STEEL);
      },
      sa: Q => {                                                   // 航班規劃桌
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) Q('box', [sx * 0.26, 0.15, sz * 0.12], [0.04, 0.3, 0.04], STEEL);
        Q('rbox', [0, 0.32, 0], [0.68, 0.05, 0.36], WHITE);
        Q('box', [0, 0.35, 0], [0.52, 0.015, 0.26], null, 'blue');
        Q('box', [-0.2, 0.37, 0.08], [0.1, 0.03, 0.08], RED);
        Q('cyl', [0.26, 0.5, -0.1], [0.02, 0.36, 0.02], STEEL); Q('box', [0.26, 0.7, -0.04], [0.14, 0.05, 0.1], null, 'white');
      },
      rd: Q => {                                                   // 工具車＋工作燈
        Q('rbox', [0, 0.22, 0], [0.5, 0.3, 0.28], RED);
        for (const y of [0.16, 0.26]) Q('box', [0, y, 0.145], [0.4, 0.05, 0.01], DARK);
        Q('box', [0, 0.39, 0], [0.54, 0.04, 0.32], DARKG);
        for (const sx of [-1, 1]) Q('box', [sx * 0.2, 0.04, 0.1], [0.08, 0.08, 0.06], DARK);
        Q('cyl', [-0.3, 0.55, -0.1], [0.03, 0.9, 0.03], STEEL);
        Q('box', [-0.3, 1.0, -0.05], [0.2, 0.1, 0.12], DARKG); Q('box', [-0.3, 0.98, 0.02], [0.17, 0.07, 0.02], null, 'white');
        Q('cyl', [0.15, 0.43, 0], [0.04, 0.05, 0.04], ORANGE);
      },
      ux: Q => {                                                   // 詢問櫃台
        Q('rbox', [0, 0.17, 0], [0.7, 0.34, 0.28], WHITE);
        Q('box', [0, 0.35, 0.02], [0.74, 0.04, 0.32], NAVY);
        Q('box', [0, 0.1, 0.145], [0.5, 0.05, 0.01], null, 'blue');
        Q('cyl', [0, 0.6, -0.08], [0.03, 0.5, 0.03], STEEL);
        Q('rbox', [0, 0.9, -0.08], [0.3, 0.2, 0.05], YEL);
        Q('box', [0, 0.9, -0.05], [0.2, 0.08, 0.01], null, 'yellow');
      },
      ui: Q => {                                                   // 標誌製作架
        Q('box', [0, 0.35, -0.1], [0.74, 0.04, 0.05], STEEL);
        for (const sx of [-1, 1]) Q('box', [sx * 0.36, 0.2, -0.1], [0.04, 0.4, 0.05], STEEL);
        Q('box', [-0.2, 0.62, -0.06], [0.26, 0.3, 0.03], YEL); Q('box', [-0.2, 0.62, -0.04], [0.16, 0.06, 0.01], DARK);
        Q('box', [0.12, 0.6, -0.06], [0.22, 0.26, 0.03], '#2f8f4a'); Q('box', [0.12, 0.6, -0.04], [0.14, 0.05, 0.01], null, 'white');
        Q('box', [0.3, 0.55, 0.04], [0.14, 0.2, 0.03], BLUE);
        Q('rbox', [-0.1, 0.12, 0.05], [0.4, 0.08, 0.2], '#e8dcc6');                                       // 紙板
      },
      wm: Q => {                                                   // 行李推車停放區
        Q('rbox', [0, 0.1, 0], [0.64, 0.06, 0.32], YEL);
        for (const sx of [-1, 1]) Q('box', [sx * 0.26, 0.04, 0.1], [0.08, 0.08, 0.05], DARK);
        Q('rbox', [-0.16, 0.26, 0], [0.26, 0.24, 0.24], RED); Q('rbox', [0.14, 0.24, 0], [0.26, 0.2, 0.24], BLUE);
        Q('rbox', [-0.04, 0.45, 0], [0.22, 0.16, 0.2], TEAL); Q('rbox', [0.2, 0.4, 0.04], [0.14, 0.14, 0.14], ORANGE);
        Q('cyl', [0, 0.6, -0.12], [0.03, 0.4, 0.03], STEEL); Q('box', [0, 0.78, -0.1], [0.3, 0.1, 0.03], YEL);
      },
      mkt: Q => {                                                  // 廣告燈箱
        for (const sx of [-1, 1]) Q('box', [sx * 0.22, 0.05, 0], [0.06, 0.1, 0.22], DARKG);
        Q('rbox', [0, 0.45, 0], [0.56, 0.7, 0.1], DARK);
        Q('box', [0, 0.45, 0.056], [0.48, 0.62, 0.01], null, 'pink');
        Q('box', [0, 0.58, 0.064], [0.3, 0.1, 0.01], null, 'white');
        Q('box', [0, 0.36, 0.064], [0.38, 0.05, 0.01], null, 'yellow');
      }
    };
    const put = (x, z, rot, k) => E(x, z, rot, (p) => eq[k]((kind, pos, size, col, glow) => p(kind, pos, size, col || '', glow || false)));
    const bx = S.hx - 0.2;
    put(-1.45, -1.82, 0, 'sa'); put(0, -1.82, 0, 'pm'); put(1.45, -1.82, 0, 'rd');
    put(-2.52, -0.5, Math.PI / 2, 'ux'); put(-2.52, 0.5, Math.PI / 2, 'ui');
    put(2.52, -0.5, -Math.PI / 2, 'wm'); put(2.52, 0.5, -Math.PI / 2, 'mkt');
  };
  // ---------- 城市外圍：機庫、客機、跑道邊燈、航廈玻璃大樓 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H;
    const M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    const MQ = (x, y, z, e) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1));

    // 跑道邊燈：兩圈，外圈藍色滑行道燈、內圈白色跑道燈
    for (let i = 0; i < 84; i++) {
      const a = i / 84 * Math.PI * 2;
      P(null, 'box', [Math.cos(a) * 47, 0.15, Math.sin(a) * 47], [0.4, 0.3, 0.4], -a, '', 'blue');
      if (i % 2 === 0) P(null, 'box', [Math.cos(a + 0.02) * 49.4, 0.12, Math.sin(a + 0.02) * 49.4], [0.6, 0.24, 0.3], -a, '', 'white');
    }

    // 客機：機身（橫躺的圓柱）＋機頭機尾＋機翼＋垂直尾翼＋窗戶（發光）
    const plane = (x, z, yaw, livery) => {
      const B1 = M(x, 0, z, yaw, [1, 1, 1]);
      const B2 = MQ(x, 2.3, z, new THREE.Euler(0, yaw, Math.PI / 2));
      P(B2, 'cyl', [0, 0, 0], [1.6, 12, 1.6], 0, WHITE);
      P(B2, 'cyl', [0, -2.5, 0], [1.64, 0.7, 1.64], 0, livery);                                              // 塗裝色帶
      P(B2, 'sphere', [0, -6, 0], [1.6, 2.4, 1.6], 0, WHITE);                                                // 機頭
      P(B2, 'cone', [0, 7.4, 0], [1.6, 2.8, 1.6], 0, WHITE);                                                 // 機尾
      P(B1, 'box', [6.7, 2.55, 0], [0.5, 0.3, 1.0], 0, '#10202c');                                           // 駕駛艙窗
      P(B1, 'box', [0.8, 2.0, 0], [3.0, 0.2, 14], 0, '#d6dbe2');                                             // 主翼
      P(B1, 'box', [-6.8, 2.6, 0], [1.6, 0.14, 5], 0, '#d6dbe2');                                            // 水平尾翼
      P(B1, 'box', [-6.4, 4.0, 0], [2.4, 3.0, 0.2], 0, livery);                                              // 垂直尾翼
      for (const s of [-1, 1]) {
        P(B2, 'cyl', [-0.9, -0.6, s * 3.6], [1.0, 2.2, 1.0], 0, '#8e96a3');                                  // 引擎
        P(B2, 'cyl', [-0.9, -1.75, s * 3.6], [0.7, 0.1, 0.7], 0, '#1b1e23');
      }
      for (let i = 0; i < 12; i++) for (const s of [-1, 1]) P(B1, 'box', [-4.6 + i * 0.85, 2.55, s * 0.82], [0.32, 0.3, 0.06], 0, '', 'yellow');
      P(B1, 'cyl', [5.2, 0.8, 0], [0.18, 1.6, 0.18], 0, DARKG);                                              // 起落架
      for (const s of [-1, 1]) P(B1, 'cyl', [0.0, 0.8, s * 1.1], [0.2, 1.6, 0.2], 0, DARKG);
      P(B1, 'box', [5.2, 0.3, 0], [0.7, 0.6, 0.3], 0, DARK);
      for (const s of [-1, 1]) P(B1, 'box', [0.0, 0.3, s * 1.1], [0.8, 0.6, 0.3], 0, DARK);
    };
    const hangar = (x, z, face) => {
      const Bq = MQ(x, 0.6, z, new THREE.Euler(Math.PI / 2, face, 0, 'YXZ'));
      const B1 = M(x, 0, z, face, [1, 1, 1]);
      P(Bq, 'cyl', [0, 0, 0], [16, 14, 11], 0, STEEL);                                                       // 拱形機庫
      for (const d of [-4.5, 0, 4.5]) P(Bq, 'cyl', [0, d, 0], [16.4, 0.6, 11.4], 0, CONC_D);               // 肋條
      P(B1, 'box', [0, 3.0, 7.1], [10.5, 6.0, 0.3], 0, DARKG);                                               // 機庫大門
      P(B1, 'box', [0, 6.2, 7.3], [10.5, 0.4, 0.2], 0, '', 'orange');
      for (const dx of [-2.6, 2.6]) P(B1, 'box', [dx, 3.0, 7.28], [0.16, 6.0, 0.1], 0, YEL);
    };
    const terminal = (x, z, face, w) => {
      const h = 9, d = 10, B = M(x, 0, z, face, [w, h, d]);
      P(B, 'box', [0, 0.5, 0], [1, 1, 1], 0, '#d7dbe0');
      P(B, 'box', [0, 0.46, 0.502], [0.94, 0.7, 0.01], 0, '#5f93b0');                                        // 玻璃立面
      P(B, 'box', [0, 1.02, 0.1], [1.08, 0.06, 1.2], 0, DARKG);                                              // 屋簷
      const cols = Math.max(4, Math.round(w / 3));
      for (let c = 0; c <= cols; c++) P(B, 'box', [c / cols - 0.5, 0.46, 0.51], [0.012, 0.7, 0.01], 0, '#d7dbe0');   // 窗框
      for (let r = 0; r < 3; r++) P(B, 'box', [0, 0.2 + r * 0.22, 0.512], [0.92, 0.04, 0.01], 0, '', r === 1 ? 'cyan' : 'white');  // 夜間亮的樓層帶
      P(B, 'box', [0, 0.92, 0.51], [0.4, 0.06, 0.01], 0, '', 'blue');
    };

    // 外圈：航廈、客機、機庫輪流排
    const slots = [
      () => { const a = 0; terminal(Math.cos(a) * 56, Math.sin(a) * 56, Math.atan2(-Math.cos(a), -Math.sin(a)), 30); },
      () => { const a = Math.PI / 4, r = 44; plane(Math.cos(a) * r, Math.sin(a) * r, -a + Math.PI / 2 + 0.0, RED); },
      () => { const a = Math.PI / 2, r = 48; hangar(Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a))); },
      () => { const a = Math.PI * 3 / 4, r = 44; plane(Math.cos(a) * r, Math.sin(a) * r, -a + Math.PI / 2, BLUE); },
      () => { const a = Math.PI, r = 68; terminal(Math.cos(a) * 56, Math.sin(a) * 56, Math.atan2(-Math.cos(a), -Math.sin(a)), 34); },
      () => { const a = Math.PI * 5 / 4, r = 44; plane(Math.cos(a) * r, Math.sin(a) * r, -a + Math.PI / 2, TEAL); },
      () => { const a = Math.PI * 3 / 2, r = 48; hangar(Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a))); },
      () => { const a = Math.PI * 7 / 4, r = 44; plane(Math.cos(a) * r, Math.sin(a) * r, -a + Math.PI / 2, ORANGE); }
    ];
    slots.forEach(f => f());

    // 零星地勤：小型拖車與錐桶（遠處點綴）
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2, r = 51.5 + rnd() * 3;
      P(null, 'cone', [Math.cos(a) * r, 0.4, Math.sin(a) * r], [0.5, 0.8, 0.5], 0, ORANGE);
    }
  };

  // ---------- 主機：地勤電源車（黃燈冒煙、紅燈著火） ----------
  const server = (rack, h) => {
    const { THREE, mat, mesh, BOX, CYL, SPH_LO } = h;
    const yel = mat(YEL, { roughness: 0.5 }), dark = mat(DARK, { roughness: 0.7 }), steel = mat(STEEL, { metalness: 0.4, roughness: 0.4 });
    rack.add(mesh(BOX, dark, [0, 0.05, 0], [0.5, 0.05, 0.36]));                                              // 底盤
    for (const sx of [-1, 1]) rack.add(mesh(CYL, dark, [sx * 0.2, 0.05, 0.1], [0.055, 0.05, 0.055], [0, 0, Math.PI / 2]));   // 輪胎
    for (const sx of [-1, 1]) rack.add(mesh(CYL, dark, [sx * 0.2, 0.05, -0.1], [0.055, 0.05, 0.055], [0, 0, Math.PI / 2]));
    rack.add(mesh(BOX, yel, [0, 0.27, -0.02], [0.46, 0.36, 0.3]));                                           // 電源箱
    rack.add(mesh(BOX, dark, [0, 0.14, 0.14], [0.46, 0.1, 0.04]));                                           // 黑色護板
    rack.add(mesh(BOX, mat('#1a1d22'), [0, 0.3, 0.131], [0.3, 0.2, 0.012]));                                 // 儀表面板
    for (let k = 0; k < 3; k++) rack.add(mesh(BOX, dark, [-0.17 + k * 0.17, 0.2, 0.134], [0.07, 0.04, 0.012]));  // 插座
    const leds = [];
    for (let k = 0; k < 3; k++) { const led = mesh(BOX, h.ledMat, [-0.1 + k * 0.1, 0.37, 0.14], [0.05, 0.04, 0.01], [0, 0, 0], false); rack.add(led); leds.push(led); }
    rack.add(mesh(BOX, mat(RED), [0, 0.46, -0.02], [0.46, 0.03, 0.3]));                                      // 紅色頂蓋
    rack.add(mesh(CYL, steel, [0.17, 0.58, -0.08], [0.016, 0.24, 0.016]));                                   // 天線
    rack.add(mesh(CYL, steel, [-0.17, 0.52, -0.08], [0.05, 0.1, 0.05]));                                     // 排氣口
    rack.add(mesh(BOX, mat(DARKG), [-0.14, 0.2, -0.18], [0.12, 0.04, 0.05]));                                // 把手
    const tip = mesh(SPH_LO, h.ledMat, [0.17, 0.72, -0.08], [0.028, 0.028, 0.028], [0, 0, 0], false);
    rack.add(tip);
    return { leds, tip, fan: null, smokeY: 0.62, fireY: 0.4 };
  };

  // ---------- AI 員工：行李搬運機器人 ----------
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, BOX, CYL, SPH_LO, capsule } = h;
    const body = new THREE.Group();
    const yel = mat(YEL, { roughness: 0.4 }), dark = mat('#2a2f36', { roughness: 0.6 });
    const chassis = new THREE.Group(); body.add(chassis);
    chassis.add(mesh(capsule(0.07, 0.1), yel, [0, 0.092, 0], [1.25, 1, 0.8], [Math.PI / 2, 0, 0]));          // 圓角低車身
    chassis.add(mesh(BOX, dark, [0, 0.05, 0], [0.15, 0.03, 0.22]));                                          // 底裙
    chassis.add(mesh(BOX, mat(pl.color, { roughness: 0.4 }), [0, 0.1, 0], [0.178, 0.018, 0.2], [0, 0, 0], false)); // 平台色帶
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) chassis.add(mesh(CYL, dark, [sx * 0.095, 0.034, sz * 0.075], [0.034, 0.03, 0.034], [0, 0, Math.PI / 2]));
    // 臉：螢幕立在車頭
    chassis.add(mesh(BOX, dark, [0, 0.17, 0.075], [0.15, 0.1, 0.05]));
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#10202c', pl.eye, 'idle', 'round') });
    chassis.add(mesh(BOX, faceMat, [0, 0.17, 0.101], [0.128, 0.076, 0.004], [0, 0, 0], false));
    // 車頂行李
    chassis.add(mesh(BOX, mat(RED, { roughness: 0.5 }), [-0.025, 0.17, -0.05], [0.1, 0.08, 0.075]));
    chassis.add(mesh(BOX, dark, [-0.025, 0.218, -0.05], [0.04, 0.014, 0.014], [0, 0, 0], false));
    chassis.add(mesh(BOX, mat(BLUE, { roughness: 0.5 }), [-0.025, 0.235, -0.05], [0.07, 0.05, 0.055], [0, 0.3, 0]));
    // 旋轉警示燈（玻璃罩＋裡面一顆發光核心＋旋轉光條）
    const lamp = new THREE.Group(); lamp.position.set(0.065, 0.14, -0.07); chassis.add(lamp);
    lamp.add(mesh(CYL, dark, [0, 0.008, 0], [0.026, 0.016, 0.026], [0, 0, 0], false));
    const cover = mesh(h.geo('airport-dome', () => new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
      mat('#ff9a2e', { transparent: true, opacity: 0.55, roughness: 0.2 }), [0, 0.016, 0], [0.026, 0.034, 0.026], [0, 0, 0], false);
    lamp.add(cover);
    const bar = mesh(BOX, new THREE.MeshBasicMaterial({ color: '#ffe9b0' }), [0, 0.03, 0], [0.04, 0.012, 0.008], [0, 0, 0], false);
    lamp.add(bar);
    const tip = mesh(SPH_LO, mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.6 }), [0, 0.03, 0], [0.012, 0.012, 0.012], [0, 0, 0], false);
    lamp.add(tip);
    return {
      body, tip,
      setFace(state) { faceMat.map = h.faceTexture('#10202c', pl.eye, state, state === 'working' || state === 'thinking' ? 'round' : 'arc'); faceMat.needsUpdate = true; },
      update(time, st, busy) {
        const waiting = st.state === 'waiting';
        bar.rotation.y = time * (waiting ? 14 : busy ? 7 : 2.5);
        cover.material.opacity = waiting ? 0.45 + 0.4 * (Math.sin(time * 18) > 0 ? 1 : 0) : 0.55;
        chassis.rotation.z = busy ? Math.sin(time * 9) * 0.025 : 0;                                          // 工作中：車身微晃
        chassis.position.y = busy ? Math.abs(Math.sin(time * 9)) * 0.004 : 0;
      }
    };
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  return {
    id: 'airport', name: '機場', icon: '✈️',
    brand: { title: '✈️ 機場監控', blurb: '每個區域是一座航廈，每個登機門／設施是一支 API。設施頂上的燈：綠＝準點、黃＝延誤、紅＝取消。主機冒煙就是出事了。' },
    terms: { system: '航廈', hub: 'LLM 塔台' },
    minutes: 1100,
    world: {
      terrain: false, noFireflies: true, noBob: true, clouds: false,
      ground: { day: '#a9afb8', night: '#38445e', deepDay: '#9aa0a9', deepNight: '#252e44' },
      groundTex: { scale: 0.1, draw: groundTex },
      backdrop
    },
    layout: { shape: 'rect', plate: { w: 4.4, d: 3.2 }, spacing: 1.14, groundFlush: true, links: { color: '#aab8c8', lift: 0.28, radius: 0.07 } },
    pad: {
      tex: { top: { base: ['#c9ccd0', '#c3c6cb', '#cdd0d4', '#c0c4c9'], draw: apron }, pave: { base: '#e6eaf0', draw: terminalFloor }, path: { base: '#f2c230', draw: hazard } },
      lip: '#7b8088', plazaEdge: '#f2c230', glow: '#8fc4ff', roughness: 0.85,
      underside: { type: 'none' }
    },
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>✈️</i>LLM 塔台', coreGeo: 'sphere', coreScale: [0.24, 0.24, 0.24], coreY: 2.65, coreColor: '#ffd0c0', coreEmissive: '#ff4d3a', rings: false, glass: false, glow: '#8fc4ff',
      tank: { cap: '#e0b020', base: '#5b6068', metal: 0.5 },
      body(P, B) {
        P(B, 'cyl', [0, 0.08, 0], [1.4, 0.16, 1.4], 0, DARKG);                                                // 基座
        P(B, 'cyl', [0, 0.2, 0], [1.2, 0.1, 1.2], 0, YEL);
        P(B, 'cyl', [0, 0.27, 0], [1.1, 0.06, 1.1], 0, '', 'blue');
        P(B, 'cyl', [0, 0.52, 0], [0.9, 0.5, 0.9], 0, '#dfe3e8');                                             // 航廈小樓
        P(B, 'box', [0, 0.52, 0.452], [0.6, 0.18, 0.01], 0, '', 'cyan');
        P(B, 'cyl', [0, 1.1, 0], [0.34, 1.2, 0.34], 0, WHITE);                                                // 管制塔身
        for (const y of [0.9, 1.3]) P(B, 'cyl', [0, y, 0], [0.37, 0.05, 0.37], 0, YEL);                       // 黃色環帶
        P(B, 'cyl', [0, 1.78, 0], [0.62, 0.1, 0.62], 0, DARKG);                                               // 控制室底盤
        P(B, 'cyl', [0, 1.98, 0], [0.7, 0.32, 0.7], 0, '#7fc0dc');                                            // 玻璃控制室
        P(B, 'cyl', [0, 1.98, 0], [0.72, 0.05, 0.72], 0, '', 'cyan');                                         // 控制室內的燈
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.35, 1.98, Math.sin(a) * 0.35], [0.03, 0.34, 0.03], -a, NAVY); }  // 窗框
        P(B, 'cyl', [0, 2.2, 0], [0.8, 0.07, 0.8], 0, DARKG);                                                 // 屋頂
        P(B, 'cyl', [0, 2.38, 0], [0.04, 0.3, 0.04], 0, STEEL);                                               // 雷達桿
        P(B, 'box', [0, 2.5, 0], [0.64, 0.08, 0.05], 0.5, STEEL);                                             // 雷達天線
        P(B, 'box', [0.15, 2.5, 0.08], [0.1, 0.1, 0.1], 0.5, RED);
        P(B, 'rbox', [-0.52, 0.2, -0.1], [0.24, 0.2, 0.34], 0, STEEL);                                       // 兩側的空調機
        P(B, 'rbox', [0.52, 0.2, -0.1], [0.24, 0.2, 0.34], 0, STEEL);
      }
    },
    server, bot,
    packet: { geo: 'box', scale: [0.1, 0.075, 0.05], spin: false },
    crew: {
      stations: {
        PM: [{ x: 0, z: -1.45, yaw: Math.PI, act: '📡', label: '塔台控制台', sway: 'look', say: ['請各單位回報', '塔台呼叫，請按序降落', '跑道目前淨空'] }],
        SA: [{ x: -1.45, z: -1.45, yaw: Math.PI, act: '🗺️', label: '航班規劃桌', sway: 'type', say: ['航線排好了', '備降場先準備起來', '油量夠，可以放行'] }],
        RD: [{ x: 1.45, z: -1.45, yaw: Math.PI, act: '🔧', label: '機務工具車', sway: 'stir', say: ['這顆螺絲鎖緊了', '引擎檢查完畢', '把工作燈照過來'] }],
        UX: [{ x: -2.2, z: -0.5, yaw: -Math.PI / 2, act: '💁', label: '旅客詢問櫃台', sway: 'wave', say: ['需要幫忙嗎？', '洗手間在那邊喔', '登機門已更改，請留意'] }],
        UI: [{ x: -2.2, z: 0.5, yaw: -Math.PI / 2, act: '🪧', label: '標誌製作架', sway: 'type', say: ['這塊指標再大一點', '箭頭方向對嗎？', '新的登機門牌做好了'] }],
        WM: [{ x: 2.2, z: -0.5, yaw: Math.PI / 2, act: '🧳', label: '行李推車停放區', sway: 'bob', say: ['推車都排好了', '行李請往這邊送', '小心輪子！'] }],
        MKT: [{ x: 2.2, z: 0.5, yaw: Math.PI / 2, act: '📣', label: '廣告燈箱', sway: 'wave', say: ['新航線優惠中！', '歡迎體驗免稅店', '早鳥票只到週五'] }]
      },
      titles: { PM: '塔台指揮', SA: '簽派員', RD: '機務工程師', UX: '旅客服務', UI: '標示設計', WM: '地勤主管', MKT: '航線行銷' },
      lines: {
        PM: L(['塔台呼叫，各單位回報狀況', '今天的航班很準時，別說出來', '登機口又改了…通知大家', '咖啡喝完了，塔台不能沒有咖啡☕', '雷達上一片乾淨，乾淨到有點可疑', '等等開晨會，大家五分鐘講完好嗎', '這週排休表誰還沒填？', '跑道燈今天特別亮，心情也亮', '無線電又有人忘記說「完畢」', '老闆問能不能讓飛機飛快一點…', '今天風向穩定，降落都很漂亮'],
          ['{api} 有點延誤，先廣播安撫旅客', '{sys} 航廈的跑道有點塞', '{api} 回應變慢，後面班機先等一下', '{sys} 航廈請注意，{api} 偶爾漏接'],
          ['{api} 無法起飛，通知旅客改登機門', '塔台廣播：請耐心等候，謝謝', '{api} 失聯了，塔台改用備用頻道'],
          ['🔥 塔台呼叫：{sys} 航廈全面停飛！', '所有班機請在空中盤旋待命！', '{sys} 多個登機門停擺，啟動緊急應變！']),
        SA: L(['航線都排好了，油量也夠', '這班的組員簽到了嗎？', '氣象雲圖看起來不錯', '飛行計畫送出去了，等核准', '今天側風有點大，配重再算一次', '組員休時算好了，沒人超時', '這份載重表我改到第三版了', '午餐便當又是雞腿，跟航線一樣固定', '航圖更新了，記得換新版', '機長說想多帶點油，我說好喔', '下午可能有雷雨，先想好退路'],
          ['{api} 的班表要重排了', '備降機場先準備起來', '{api} 回得慢，放行單可能要晚點', '{sys} 的資料偶爾抓不到，我手動補'],
          ['{api} 取消了，我來改簽旅客', '備用機組在哪裡？', '{api} 掛了，飛行計畫全部卡住'],
          ['🔥 {sys} 航廈全部取消，改簽表在這', '我去通知所有航空公司', '{sys} 多支系統異常，所有放行先暫停']),
        RD: L(['引擎檢查完畢，一切正常', '這顆螺絲鎖得剛剛好', '起落架潤滑完成', '輪胎胎壓量好了，四顆都漂亮', '機油換好了，手也黑了', '今天的工單比航班還多', '扳手又被誰借走沒還？🔧', '這架飛機比我的機車還好修', '夜班修完回家剛好看日出', '雷達罩擦亮了，可以拿來照鏡子', '手冊又改版了，我昨天才背完'],
          ['{api} 的讀數有點飄', '再檢查一下液壓系統', '{api} 回應時間在抖，像引擎喘振', '{sys} 有幾次連線失敗，我查一下 log'],
          ['{api} 冒煙了！我去看引擎', '電源車的味道不太對', '{api} 掛了，先拔線再說'],
          ['🔥 電源車著火了！滅火器在哪！', '我只是接了一條線啊…', '{sys} 好幾支 API 一起燒，我需要支援！']),
        UX: L(['請問洗手間往哪走？', '旅客說免稅店的隊伍太長了', '行李轉盤又卡住了嗎？', '有位阿伯問飛機上能不能抽菸…', '小朋友在找爸爸，我去廣播一下', '今天被旅客稱讚笑容很甜😊', '充電座在哪？我已經指了第五次', '有人把護照忘在咖啡亭了', '「幾點登機」今天回答一百次了', '旅客意見卡寫：椅子太硬', '有人問貓咪可以坐靠窗嗎'],
          ['{api} 讓旅客等太久了', '登機口擠滿人了', '{api} 很慢，旅客一直刷新報到頁', '{sys} 的報到機偶爾當機，先人工處理'],
          ['{api} 停擺，旅客開始抱怨了', '我去發餐券安撫大家', '{api} 不能用，我手寫登機證好了'],
          ['🔥 旅客疏散中，請走安全門！', '至少先送毛毯和飲料給大家', '{sys} 全面癱瘓，詢問櫃台被包圍了']),
        UI: L(['這個指標箭頭再大一點', '登機門的字體要換成粗體', '導引地貼歪了…', '「出境」和「出口」又被搞混了', '這個圖示像杯子還是行李？', '指標顏色要照規範，不能亂配', '老闆說 logo 要大但又要小', '新的轉機指示牌掛上去了', '字太小，長輩旅客看不清楚', '地貼的箭頭終於不歪了', '幫咖啡亭做了新菜單，好看吧'],
          ['{api} 的看板閃了一下', '螢幕顏色怎麼變了', '{api} 的看板更新延遲，時間對不上', '{sys} 的螢幕偶爾跳回預設畫面'],
          ['{api} 的看板整個黑掉了', '先手寫一張臨時公告', '{api} 的螢幕顯示一堆亂碼'],
          ['🔥 看板被煙燻黑了…', '我來畫「暫停營運」的告示', '{sys} 所有看板都掛了，快印紙本指示']),
        WM: L(['跑道清掃完成', '拖車排好隊了', '今天的行李沒有不見，奇蹟', '輸送帶今天很乖，沒卡行李', '新來的同事已經會開拖車了', '那個超大行李是誰的？衝浪板？', '班表排好了，週末誰要加班？', '停機坪的錐子又少了一個', '下雨天搬行李，全身都濕了', '推車回收率今天破紀錄', '午休只有十分鐘，吃飯要用跑的'],
          ['{api} 附近有油漬', '電源車的溫度有點高', '{api} 反應慢，行李分揀開始堆了', '{sys} 偶爾斷線，大家先手動分類'],
          ['{api} 冒煙，我去切電源', '先把周圍的拖車移開', '{api} 掛了，行李轉盤先停'],
          ['🔥 滅火器來了！大家退後！', '{sys} 航廈全部斷電！', '所有地勤到集合點報到！']),
        MKT: L(['新航線「台北—東京」開賣', '早鳥優惠反應不錯', '免稅店的聯名活動上線了', '會員集點活動要不要再延長？', '新航線的海報設計好了，超美', '旅客最愛的還是靠窗座位', '社群貼文今天按讚數破新高', '下季的促銷預算要再爭取', '跟免稅店談聯名，條件還在喬', '機上餐點試吃，這次給八分', '廣告燈箱換新版了，快去看'],
          ['{api} 延誤會影響促銷嗎？', '旅客的評價有點下滑', '{api} 慢了，訂票轉換率在掉', '{sys} 的優惠頁偶爾打不開'],
          ['{api} 取消，優惠活動先暫停', '社群上已經有人在抱怨了', '{api} 出包，先撤掉今天的推播'],
          ['🔥 新聞！機場冒煙了！', '我來擬道歉聲明', '{sys} 大當機，所有廣告先下架'])
      }
    }
  };
})();







