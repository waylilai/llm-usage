// =============================================================
//  場景包：✈️ 機場
//  一個「區域」＝一座航廈；每支 API＝一個登機門／設施，頂上的燈：綠＝準點、黃＝延誤、紅＝取消。
//  介面說明請看 cafe.js 開頭的註解。
// =============================================================
(window.IslandScenes ||= {}).airport = (() => {
  const CONC = '#c2c6cc', CONC_D = '#969ca4', WHITE = '#eceef1', NAVY = '#283344', DARKG = '#343940', YEL = '#cca63e', GLASS = '#dfeef3',
    TEAL = '#3a6e78', RED = '#a44340', BLUE = '#3a6288', ORANGE = '#c47832', STEEL = '#a8b0ba', DARK = '#1e2228', SCR = '#101722', SCR_UI = '#2e4664';

  // ---------- 地板貼圖 ----------
  const lcg = (seed) => { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = s * 16807 % 2147483647) / 2147483647; };   // 固定種子的亂數：貼圖每次畫出來都一樣
  const speckle = (g, size, n, seed, a) => {                                                                // 顆粒雜點：讓水泥／石材不再是一整片平色
    const r = lcg(seed);
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a * r()})` : `rgba(40,44,52,${a * r()})`;
      g.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
    }
  };
  const apron = (g, rnd) => {                            // 停機坪：水泥板接縫、黃色引導線、輪胎痕、機位標線與編號
    for (let y = 0; y < 256; y += 128) for (let x = 0; x < 256; x += 128) {
      const l = (rnd() - 0.5) * 30;
      g.fillStyle = `rgba(${l > 0 ? '255,255,255' : '60,66,76'},${Math.abs(l) / 140})`;
      g.fillRect(x, y, 128, 128);
    }
    speckle(g, 256, 420, 11, 0.16);
    g.strokeStyle = 'rgba(55,60,70,.55)'; g.lineWidth = 3;
    for (let i = 0; i <= 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1;                                              // 接縫旁的亮邊
    for (let i = 4; i < 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.fillStyle = 'rgba(40,44,52,.55)';                                                                    // 接縫交叉處的傳力鋼栓
    for (const x of [0, 128, 256]) for (const y of [0, 128, 256]) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(40,44,52,.35)'; g.lineWidth = 1;                                                 // 裂紋
    g.beginPath(); g.moveTo(150, 140); g.lineTo(166, 156); g.lineTo(160, 176); g.lineTo(178, 196); g.moveTo(166, 156); g.lineTo(188, 160); g.stroke();
    g.strokeStyle = 'rgba(240,190,30,.9)'; g.lineWidth = 6; g.setLineDash([26, 16]);          // 黃色引導線
    g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 256); g.moveTo(192, 0); g.lineTo(192, 256); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(30,34,40,.35)'; g.lineWidth = 1;                                                 // 引導線旁的黑色勾邊
    for (const x of [58, 70, 186, 198]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    g.strokeStyle = 'rgba(30,34,40,.12)'; g.lineWidth = 5;                                                    // 輪胎痕
    g.beginPath(); g.moveTo(20, 256); g.quadraticCurveTo(70, 140, 130, 0); g.stroke();
    g.beginPath(); g.moveTo(30, 256); g.quadraticCurveTo(80, 140, 140, 0); g.stroke();
    g.fillStyle = 'rgba(30,34,40,.14)';                                                                    // 油漬
    for (const [x, y, r] of [[96, 200, 14], [100, 204, 9], [214, 60, 12], [210, 64, 7]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(100, 236, 56, 5);                                    // 停止線
    g.fillRect(100, 224, 5, 12); g.fillRect(151, 224, 5, 12);
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';   // 機位編號
    g.fillText('A', 128, 40); g.fillText('12', 128, 76);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 4;                                              // 機位轉彎箭頭
    g.beginPath(); g.moveTo(128, 170); g.lineTo(128, 130); g.moveTo(116, 142); g.lineTo(128, 128); g.lineTo(140, 142); g.stroke();
    speckle(g, 256, 90, 12, 0.3);
  };
  const terminalFloor = (g) => {                          // 航廈拼花：灰藍大理石菱形、細紋、拋光反光、踩痕
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? 'rgba(120,140,165,.55)' : 'rgba(255,255,255,.6)';
      g.fillRect(x * 32, y * 32, 32, 32);
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.beginPath(); g.moveTo(x * 32 + 16, y * 32 + 4); g.lineTo(x * 32 + 28, y * 32 + 16); g.lineTo(x * 32 + 16, y * 32 + 28); g.lineTo(x * 32 + 4, y * 32 + 16); g.closePath(); g.fill();
      g.fillStyle = 'rgba(70,85,105,.22)';                                                                  // 菱形中心的小方塊鑲嵌
      g.fillRect(x * 32 + 13, y * 32 + 13, 6, 6);
    }
    const r = lcg(21);
    g.strokeStyle = 'rgba(90,105,130,.2)'; g.lineWidth = 1;                                                // 石材紋理
    for (let i = 0; i < 26; i++) {
      const x0 = r() * 256, y0 = r() * 256;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + (r() - 0.5) * 40, y0 + (r() - 0.5) * 40, x0 + (r() - 0.5) * 60, y0 + (r() - 0.5) * 60); g.stroke();
    }
    g.strokeStyle = 'rgba(70,85,105,.35)'; g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1;                                               // 磚縫亮邊
    for (let i = 2; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.14)';                                                                 // 拋光地面的斜向反光帶
    g.beginPath(); g.moveTo(40, 0); g.lineTo(92, 0); g.lineTo(0, 92); g.lineTo(0, 40); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(200, 256); g.lineTo(256, 256); g.lineTo(256, 200); g.lineTo(220, 236); g.closePath(); g.fill();
    g.fillStyle = 'rgba(60,70,90,.12)';                                                                    // 行李輪與鞋底的刮痕
    for (let i = 0; i < 18; i++) g.fillRect(r() * 250, r() * 250, 6 + r() * 14, 1 + r() * 1.5);
    g.fillStyle = 'rgba(60,70,90,.55)'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';   // 地貼標示
    g.fillText('登機門', 192, 224);
    speckle(g, 256, 220, 22, 0.1);
  };
  const hazard = (g) => {                                 // 步道：黃黑警示斜紋、邊框、鉚釘、磨損
    g.fillStyle = 'rgba(25,25,28,.85)';
    for (let k = -256; k < 512; k += 64) {
      g.beginPath(); g.moveTo(k, 256); g.lineTo(k + 32, 256); g.lineTo(k + 288, 0); g.lineTo(k + 256, 0); g.closePath(); g.fill();
    }
    const r = lcg(31);
    g.fillStyle = 'rgba(255,255,255,.1)';                                                                  // 黃色漆面反光
    for (let k = -256; k < 512; k += 64) {
      g.beginPath(); g.moveTo(k + 36, 256); g.lineTo(k + 40, 256); g.lineTo(k + 296, 0); g.lineTo(k + 292, 0); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(25,25,28,.9)'; g.fillRect(0, 0, 256, 8); g.fillRect(0, 248, 256, 8);              // 上下滾邊
    g.fillStyle = 'rgba(190,190,195,.8)';                                                                  // 防滑鉚釘
    for (let x = 16; x < 256; x += 32) for (const y of [4, 252]) { g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(60,60,64,.2)';                                                                     // 磨損與髒污
    for (let i = 0; i < 40; i++) g.fillRect(r() * 256, r() * 256, 2 + r() * 8, 1 + r() * 3);
    g.fillStyle = 'rgba(255,255,255,.1)';
    for (let i = 0; i < 24; i++) g.fillRect(r() * 256, r() * 256, 1 + r() * 4, 1 + r() * 2);
  };

  // 整片停機坪（乘在地面灰色上：128 灰＝不變）
  const groundTex = (g, size) => {
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, size, size);
    const r = lcg(41);
    for (let i = 0; i < size * 1.2; i++) {                                                                  // 水泥顆粒
      g.fillStyle = r() > 0.5 ? 'rgba(160,160,160,.35)' : 'rgba(110,110,110,.35)';
      g.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3);
    }
    g.strokeStyle = '#5c5c5c'; g.lineWidth = 3;
    for (let i = 0; i <= size; i += size / 2) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.moveTo(0, i); g.lineTo(size, i); g.stroke(); }
    g.strokeStyle = '#9a9a9a'; g.lineWidth = 1;                                                             // 接縫亮邊
    for (let i = 3; i < size; i += size / 2) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.moveTo(0, i); g.lineTo(size, i); g.stroke(); }
    g.strokeStyle = '#b8a040'; g.lineWidth = 5; g.setLineDash([28, 18]);
    g.beginPath(); g.moveTo(size / 4, 0); g.lineTo(size / 4, size); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#6e6e6e'; g.lineWidth = 1;                                                             // 黃線勾邊
    for (const d of [-4, 4]) { g.beginPath(); g.moveTo(size / 4 + d, 0); g.lineTo(size / 4 + d, size); g.stroke(); }
    g.strokeStyle = 'rgba(40,40,40,.35)'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(size * 0.62, size); g.quadraticCurveTo(size * 0.7, size * 0.5, size * 0.9, 0); g.stroke();
    g.fillStyle = 'rgba(60,60,60,.3)';                                                                      // 油漬
    for (const [x, y, rr] of [[0.4, 0.7, 0.025], [0.42, 0.72, 0.014], [0.8, 0.25, 0.02]]) { g.beginPath(); g.arc(size * x, size * y, size * rr, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(50,50,50,.4)'; g.lineWidth = 1;                                                   // 裂紋
    g.beginPath(); g.moveTo(size * 0.1, size * 0.3); g.lineTo(size * 0.14, size * 0.36); g.lineTo(size * 0.13, size * 0.44); g.lineTo(size * 0.18, size * 0.5); g.stroke();
    g.fillStyle = '#aaa'; g.font = `bold ${Math.round(size / 12)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';   // 機位編號
    g.fillText('P7', size * 0.75, size * 0.8);
  };

  // ---------- 設施（每支 API 一座） ----------
  const ARCH = [
    // 0 登機門：櫃台＋資訊螢幕＋空橋
    (P, B) => {
      P(B, 'rbox', [0, 0.5, -0.33], [0.5, 0.5, 0.34], 0, WHITE);                                           // 空橋
      P(B, 'box', [0, 0.52, -0.155], [0.34, 0.2, 0.012], 0, GLASS, 'glass');                                // 清玻璃空橋窗
      P(B, 'rbox', [0, 0.1, -0.33], [0.2, 0.2, 0.2], 0, DARKG);                                            // 空橋支柱
      P(B, 'box', [0, 0.45, -0.15], [0.92, 0.7, 0.06], 0, NAVY);                                           // 後牆
      P(B, 'box', [0, 0.58, -0.11], [0.62, 0.3, 0.018], 0, SCR);                                           // 資訊螢幕（霧黑面板）
      P(B, 'box', [0, 0.67, -0.098], [0.54, 0.04, 0.006], 0, SCR_UI);
      P(B, 'box', [0, 0.56, -0.098], [0.5, 0.03, 0.006], 0, '#22364a');
      P(B, 'rbox', [0, 0.15, 0.18], [0.9, 0.3, 0.36], 0, WHITE);                                           // 櫃台
      P(B, 'box', [0, 0.31, 0.18], [0.94, 0.04, 0.4], 0, NAVY);
      P(B, 'box', [0, 0.1, 0.362], [0.7, 0.035, 0.01], 0, STEEL);                                          // 不鏽鋼防踢條
      P(B, 'box', [0, 0.86, -0.09], [0.34, 0.14, 0.05], 0, YEL);                                           // 登機門號牌
      for (const x of [-0.4, 0.4]) P(B, 'cyl', [x, 0.12, 0.44], [0.04, 0.24, 0.04], 0, STEEL);
      P(B, 'box', [0, 0.2, 0.44], [0.78, 0.04, 0.02], 0, RED);
      return 0.9;
    },
    // 1 航班資訊看板
    (P, B) => {
      P(B, 'rbox', [0, 0.05, 0], [0.7, 0.1, 0.4], 0, DARKG);
      P(B, 'cyl', [0, 0.4, -0.04], [0.1, 0.7, 0.1], 0, STEEL);
      P(B, 'rbox', [0, 0.64, 0], [0.92, 0.7, 0.12], 0, DARK);
      P(B, 'box', [0, 0.64, 0.062], [0.82, 0.6, 0.01], 0, SCR);
      for (let i = 0; i < 5; i++) {                                                                        // 航班列表
        const y = 0.84 - i * 0.12;
        P(B, 'box', [-0.27, y, 0.072], [0.2, 0.045, 0.008], 0, '#d8dee6');
        P(B, 'box', [0.05, y, 0.072], [0.3, 0.045, 0.008], 0, i === 2 ? '#e0b848' : '#b8c4d4');
        P(B, 'box', [0.31, y, 0.072], [0.12, 0.045, 0.008], 0, '', i === 3 ? 'red' : 'green');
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


  // ---------- 細節層：每個設施再疊一層小零件（不改原本的造型與高度；座標是設施本地座標） ----------
  const bag = (P, B, x, y, z, col, w, h, d, rot) => {                                                        // 行李箱：箱身、拉桿、腰帶、側邊輪
    P(B, 'rbox', [x, y, z], [w, h, d], rot, col);
    P(B, 'box', [x, y + h * 0.5 + 0.012, z], [w * 0.4, 0.024, 0.018], rot, DARK);
    P(B, 'box', [x, y, z + d * 0.5 + 0.004], [w * 0.9, 0.018, 0.006], rot, STEEL);
    P(B, 'box', [x, y - h * 0.5 - 0.008, z], [w * 0.7, 0.016, d * 0.7], rot, DARK);
  };
  const stanchion = (P, B, x, z) => {                                                                        // 排隊欄杆：底座與頂帽
    P(B, 'cyl', [x, 0.012, z], [0.09, 0.024, 0.09], 0, DARKG);
    P(B, 'cyl', [x, 0.255, z], [0.06, 0.03, 0.06], 0, STEEL);
  };
  const lines = (P, B, x, y, z, w, n, gap, glow) => {                                                        // 螢幕上的文字行（發光）
    for (let i = 0; i < n; i++) P(B, 'box', [x - (i % 2) * 0.03, y - i * gap, z], [w * (1 - i * 0.12), gap * 0.4, 0.004], 0, '', glow);
  };
  const DETAIL = {
    0: (P, B) => {                                                                                           // 登機門：空橋肋條、櫃台設備、燈光
      for (let i = 0; i < 5; i++) P(B, 'box', [0, 0.5, -0.46 + i * 0.075], [0.52, 0.52, 0.012], 0, '#dde1e8');   // 空橋伸縮肋條
      for (const s of [-1, 1]) P(B, 'cyl', [s * 0.12, 0.03, -0.33], [0.1, 0.06, 0.1], 0, DARK);               // 空橋輪子
      P(B, 'box', [0, 0.27, -0.16], [0.5, 0.03, 0.01], 0, YEL);                                              // 空橋底部黃色警示帶
      P(B, 'box', [0, 0.34, -0.5], [0.3, 0.12, 0.01], 0, GLASS);                                             // 空橋尾窗
      for (const s of [-1, 1]) P(B, 'box', [s * 0.25, 0.5, -0.33], [0.012, 0.5, 0.34], 0, STEEL);           // 空橋側框
      for (const s of [-1, 1]) P(B, 'box', [s * 0.46, 0.45, -0.1], [0.04, 0.72, 0.1], 0, STEEL);            // 牆端立柱
      P(B, 'box', [0, 0.1, -0.11], [0.92, 0.06, 0.03], 0, DARK);                                             // 踢腳板
      P(B, 'box', [0, 0.8, -0.12], [0.92, 0.03, 0.04], 0, STEEL);                                            // 牆頂飾條
      lines(P, B, -0.08, 0.64, -0.094, 0.3, 3, 0.07, 'white');                                               // 螢幕文字行：航班資訊
      P(B, 'box', [0.2, 0.62, -0.094], [0.1, 0.05, 0.004], 0, '', 'green');                                  // 準點標示
      P(B, 'box', [0.2, 0.55, -0.094], [0.1, 0.05, 0.004], 0, '', 'amber');
      P(B, 'box', [-0.08, 0.5, -0.094], [0.3, 0.03, 0.004], 0, '', 'cyan');
      P(B, 'box', [-0.05, 0.86, -0.062], [0.1, 0.07, 0.01], 0, DARK);                                        // 號牌上的數字塊
      P(B, 'box', [0.06, 0.86, -0.062], [0.1, 0.07, 0.01], 0, DARK);
      P(B, 'box', [-0.15, 0.95, -0.09], [0.04, 0.04, 0.02], 0, '', 'white');                                 // 號牌上方小燈
      P(B, 'box', [0.15, 0.95, -0.09], [0.04, 0.04, 0.02], 0, '', 'white');
      for (const x of [-0.25, 0.25]) {                                                                       // 櫃台霧黑螢幕與鍵盤（取代卡通 GLB）
        P(B, 'box', [x, 0.37, 0.12], [0.22, 0.12, 0.016], 0, DARK);
        P(B, 'box', [x, 0.37, 0.13], [0.19, 0.095, 0.004], 0, SCR);
        P(B, 'box', [x, 0.39, 0.133], [0.15, 0.02, 0.002], 0, SCR_UI);
        P(B, 'box', [x, 0.335, 0.24], [0.16, 0.012, 0.06], 0, '#4a5260');
        P(B, 'cyl', [x, 0.34, 0.12], [0.036, 0.02, 0.036], 0, STEEL);
      }
      P(B, 'rbox', [0.04, 0.345, 0.2], [0.1, 0.04, 0.08], 0, STEEL);                                         // 登機證印表機
      P(B, 'box', [0.04, 0.37, 0.2], [0.07, 0.006, 0.05], 0, WHITE);
      P(B, 'box', [-0.35, 0.34, 0.3], [0.1, 0.03, 0.08], 0, TEAL);                                           // 登機證托盤
      P(B, 'box', [0.34, 0.34, 0.28], [0.12, 0.03, 0.12], 0, STEEL);                                         // 秤重台
      P(B, 'box', [0.34, 0.358, 0.28], [0.08, 0.006, 0.08], 0, '', 'green');
      for (const s of [-1, 1]) P(B, 'box', [s * 0.3, 0.1, 0.364], [0.18, 0.1, 0.004], 0, NAVY);              // 櫃台前板飾面
      P(B, 'box', [0, 0.2, 0.363], [0.3, 0.05, 0.004], 0, '', 'white');                                     // 櫃台正面航空標示
      for (const x of [-0.4, 0.4]) { P(B, 'cyl', [x, 0.012, 0.44], [0.09, 0.024, 0.09], 0, DARKG); P(B, 'cyl', [x, 0.255, 0.44], [0.06, 0.03, 0.06], 0, STEEL); }   // 欄杆底座與頂帽
      P(B, 'box', [0, 0.005, 0.56], [0.7, 0.01, 0.1], 0, YEL);                                               // 地面排隊線
      bag(P, B, -0.3, 0.07, 0.5, TEAL, 0.14, 0.14, 0.1, 0.2);                                                // 旅客行李
      bag(P, B, 0.34, 0.06, 0.52, ORANGE, 0.12, 0.12, 0.09, -0.3);
    },
    1: (P, B) => {                                                                                           // 航班看板：框、欄位、時鐘、背面
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(B, 'cyl', [sx * 0.3, 0.11, sz * 0.14], [0.04, 0.02, 0.04], 0, STEEL);   // 底板螺絲
      P(B, 'box', [0, 0.995, 0], [0.96, 0.03, 0.14], 0, STEEL);                                              // 上下框條
      P(B, 'box', [0, 0.295, 0], [0.96, 0.03, 0.14], 0, STEEL);
      for (const s of [-1, 1]) P(B, 'box', [s * 0.47, 0.64, 0], [0.03, 0.7, 0.14], 0, STEEL);               // 側框
      P(B, 'box', [-0.2, 0.96, 0.073], [0.34, 0.045, 0.006], 0, '', 'yellow');                               // 標題列：到站／離站
      P(B, 'box', [0.28, 0.96, 0.073], [0.16, 0.045, 0.006], 0, '', 'yellow');
      for (const x of [-0.14, 0.2]) P(B, 'box', [x, 0.64, 0.068], [0.008, 0.52, 0.004], 0, DARK);           // 欄位分隔線
      for (let i = 0; i < 5; i++) P(B, 'box', [-0.4, 0.84 - i * 0.12, 0.074], [0.04, 0.04, 0.004], 0, '', i === 3 ? 'red' : 'cyan');   // 航空公司圖示
      P(B, 'box', [0, 0.33, 0.066], [0.56, 0.05, 0.004], 0, '', 'cyan');                                     // 底部跑馬燈
      P(B, 'rbox', [0.33, 0.33, 0.07], [0.2, 0.06, 0.02], 0, DARK);                                          // 電子時鐘
      P(B, 'box', [0.33, 0.33, 0.082], [0.16, 0.04, 0.004], 0, '', 'green');
      for (const s of [-1, 1]) P(B, 'box', [s * 0.3, 1.03, 0], [0.05, 0.05, 0.05], 0, DARK);                // 頂部監視器與喇叭
      P(B, 'box', [0, 1.03, 0], [0.12, 0.05, 0.06], 0, DARKG);
      P(B, 'box', [0, 0.64, -0.062], [0.82, 0.6, 0.01], 0, '', 'blue');                                      // 背面看板
      for (let i = 0; i < 4; i++) { P(B, 'box', [-0.2, 0.84 - i * 0.14, -0.072], [0.3, 0.06, 0.004], 0, '', 'white'); P(B, 'box', [0.24, 0.84 - i * 0.14, -0.072], [0.2, 0.06, 0.004], 0, '', i === 1 ? 'amber' : 'green'); }
      P(B, 'box', [0, 0.1, 0.205], [0.5, 0.02, 0.01], 0, YEL);                                               // 底座警示條
      P(B, 'box', [0.26, 0.4, -0.06], [0.02, 0.2, 0.02], 0, DARK);                                          // 電纜
    },
    2: (P, B) => {                                                                                           // 安檢：輸送帶滾輪、托盤、門框指示燈
      for (const s of [-1, 1]) P(B, 'cyl', [s * 0.46, 0.2, 0], [0.05, 0.3, 0.05], 0, STEEL);                // 輸送帶端滾輪
      for (const s of [-1, 1]) P(B, 'box', [0, 0.215, s * 0.155], [0.94, 0.03, 0.012], 0, STEEL);           // 輸送帶側護欄
      for (const x of [-0.25, 0, 0.25]) P(B, 'box', [x, 0.222, 0], [0.06, 0.004, 0.02], 0, '', 'green');    // 行進方向箭頭
      for (const x of [0.1, 0.3]) { P(B, 'box', [x, 0.25, 0.04], [0.18, 0.04, 0.16], 0, '#8fa0b4'); P(B, 'box', [x, 0.275, 0.04], [0.16, 0.012, 0.14], 0, '#a8b6c8'); }   // 疊放托盤
      P(B, 'rbox', [0.3, 0.31, 0.04], [0.1, 0.05, 0.08], 0, BLUE);                                           // 托盤內的外套
      P(B, 'box', [0, 0.1, 0.182], [0.9, 0.04, 0.006], 0, YEL);                                              // 輸送帶前緣警示帶
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) P(B, 'box', [-0.455 + (s > 0 ? 0.91 : 0), 0.28 + i * 0.03, 0], [0.01, 0.025, 0.28], 0, DARK);   // 橡膠簾條
      for (const s of [-1, 1]) {                                                                             // 門框柱上的燈號
        P(B, 'box', [s * 0.17, 0.62, 0.196], [0.03, 0.03, 0.01], 0, '', 'green');
        P(B, 'box', [s * 0.17, 0.54, 0.196], [0.03, 0.03, 0.01], 0, '', 'amber');
        P(B, 'box', [s * 0.17, 0.46, 0.196], [0.03, 0.03, 0.01], 0, '', 'red');
        P(B, 'box', [s * 0.17, 0.05, 0], [0.12, 0.02, 0.4], 0, DARKG);                                      // 門框底座
      }
      P(B, 'box', [0, 0.84, 0.222], [0.44, 0.1, 0.006], 0, NAVY);                                            // 門框橫樑牌
      P(B, 'box', [0, 0.9, 0.218], [0.1, 0.03, 0.006], 0, '', 'white');
      P(B, 'cyl', [0, 0.935, 0], [0.04, 0.05, 0.04], 0, RED, 'red');                                         // 警示燈
      P(B, 'rbox', [-0.4, 0.5, 0.3], [0.1, 0.16, 0.06], 0, DARKG);                                           // 手持探測器架
      P(B, 'box', [-0.4, 0.5, 0.332], [0.05, 0.1, 0.004], 0, '', 'blue');
      P(B, 'cyl', [0.4, 0.05, 0.3], [0.1, 0.02, 0.1], 0, DARKG);                                             // 螢幕底座與緊急按鈕
      P(B, 'cyl', [0.3, 0.2, 0.19], [0.03, 0.02, 0.03], 0, RED);
      P(B, 'box', [0.4, 0.6, 0.316], [0.15, 0.02, 0.004], 0, '', 'white');                                   // 螢幕上的掃描影像
      P(B, 'box', [0.4, 0.53, 0.322], [0.06, 0.06, 0.004], 0, '', 'amber');
      P(B, 'box', [0, 0.005, 0.38], [0.5, 0.01, 0.12], 0, YEL);                                              // 站位黃框
      P(B, 'box', [-0.15, 0.011, 0.38], [0.06, 0.004, 0.1], 0, DARK);                                        // 腳印
      P(B, 'box', [0.15, 0.011, 0.38], [0.06, 0.004, 0.1], 0, DARK);
      stanchion(P, B, -0.46, 0.34); stanchion(P, B, -0.46, -0.3);
      P(B, 'box', [-0.46, 0.2, 0.02], [0.02, 0.04, 0.62], 0, RED);                                            // 側邊紅帶
    },
    3: (P, B) => {                                                                                           // 咖啡亭：菜單、甜點櫃、吊燈、雨棚條紋
      for (let i = -2; i <= 2; i++) P(B, 'box', [i * 0.2, 0.85, 0.35], [0.1, 0.1, 0.03], 0, i % 2 ? WHITE : RED);   // 雨棚條紋
      for (const x of [-0.3, 0, 0.3]) P(B, 'sphere', [x, 0.78, 0.14], [0.07, 0.07, 0.07], 0, '', 'amber');   // 吊燈
      for (const x of [-0.3, 0, 0.3]) P(B, 'cyl', [x, 0.84, 0.14], [0.01, 0.1, 0.01], 0, DARK);
      P(B, 'box', [-0.2, 0.62, -0.24], [0.44, 0.3, 0.012], 0, DARK);                                         // 菜單黑板
      for (let i = 0; i < 4; i++) P(B, 'box', [-0.26 + (i % 2) * 0.04, 0.7 - i * 0.065, -0.232], [0.28 - i * 0.03, 0.02, 0.004], 0, '', 'white');   // 菜單文字
      P(B, 'box', [0.12, 0.7, -0.232], [0.06, 0.02, 0.004], 0, '', 'amber');
      P(B, 'box', [0.12, 0.64, -0.232], [0.06, 0.02, 0.004], 0, '', 'amber');
      P(B, 'box', [0.25, 0.62, -0.24], [0.24, 0.3, 0.012], 0, '#c9a46a');                                    // 木牌
      P(B, 'cyl', [0.25, 0.65, -0.232], [0.1, 0.01, 0.1], 0, '#6b4a2b');                                     // 招牌杯子圖案
      P(B, 'box', [0.25, 0.58, -0.232], [0.1, 0.03, 0.004], 0, WHITE);
      P(B, 'box', [-0.27, 0.5, 0.2], [0.26, 0.1, 0.18], 0, GLASS, 'glass');                                  // 甜點清玻璃展示櫃
      P(B, 'box', [-0.27, 0.45, 0.2], [0.26, 0.012, 0.18], 0, STEEL);
      for (const x of [-0.34, -0.27, -0.2]) P(B, 'sphere', [x, 0.485, 0.2], [0.05, 0.035, 0.05], 0, x < -0.3 ? '#c8925a' : x < -0.25 ? '#b97882' : '#d6bc7e');
      P(B, 'cyl', [-0.27, 0.58, 0.2], [0.14, 0.02, 0.14], 0, STEEL);
      P(B, 'cyl', [-0.27, 0.6, 0.2], [0.1, 0.03, 0.1], 0, '#dcc4b0');
      for (const x of [-0.25, 0, 0.25]) P(B, 'cyl', [x, 0.51, 0.1], [0.09, 0.012, 0.09], 0, WHITE);
      P(B, 'rbox', [0.3, 0.5, 0.18], [0.14, 0.1, 0.1], 0, DARKG);
      P(B, 'box', [0.3, 0.57, 0.17], [0.1, 0.05, 0.02], 0, DARK);
      P(B, 'box', [0.3, 0.57, 0.182], [0.08, 0.035, 0.004], 0, SCR);
      P(B, 'box', [0.33, 0.62, -0.1], [0.14, 0.03, 0.12], 0, STEEL);
      P(B, 'cyl', [0.33, 0.52, -0.04], [0.025, 0.04, 0.025], 0, DARK);
      P(B, 'box', [0.33, 0.58, -0.04], [0.02, 0.02, 0.004], 0, '', 'red');
      for (const x of [-0.18, 0.18]) {                                                                       // 不鏽鋼皮革吧台凳
        P(B, 'cyl', [x, 0.12, 0.5], [0.024, 0.24, 0.024], 0, STEEL);
        P(B, 'cyl', [x, 0.25, 0.5], [0.13, 0.032, 0.13], 0, DARKG);
        P(B, 'cyl', [x, 0.01, 0.5], [0.11, 0.02, 0.11], 0, DARK);
      }
      P(B, 'box', [0, 0.1, 0.33], [0.7, 0.03, 0.01], 0, '', 'amber');                                        // 櫃台下緣燈
      P(B, 'box', [0.4, 0.48, 0.34], [0.07, 0.07, 0.07], 0, WHITE);                                          // 糖罐與餐巾盒
      P(B, 'cyl', [0.4, 0.52, 0.34], [0.03, 0.02, 0.03], 0, STEEL);
      P(B, 'box', [-0.12, 0.465, 0.34], [0.06, 0.05, 0.05], 0, STEEL);
      for (const s of [-1, 1]) P(B, 'box', [s * 0.46, 0.2, 0.02], [0.012, 0.36, 0.6], 0, '#2a7480');         // 側面飾板
    },
    4: (P, B) => {                                                                                           // 行李推車：欄架、行李細節、停放線
      for (const sz of [-1, 1]) P(B, 'box', [0, 0.36, sz * 0.25], [0.92, 0.018, 0.018], 0, STEEL);          // 側欄上緣
      for (const sx of [-0.4, 0, 0.4]) for (const sz of [-1, 1]) P(B, 'box', [sx, 0.26, sz * 0.25], [0.016, 0.2, 0.016], 0, STEEL);   // 欄桿立柱
      P(B, 'box', [-0.46, 0.3, 0], [0.016, 0.26, 0.5], 0, STEEL);                                            // 前擋架
      for (const sz of [-1, 1]) P(B, 'box', [0.48, 0.16, sz * 0.2], [0.04, 0.06, 0.04], 0, DARK);            // 推把支腳
      P(B, 'rbox', [0.48, 0.5, 0], [0.08, 0.05, 0.16], 0, RED);                                              // 握把護套
      P(B, 'box', [0.48, 0.5, 0.2], [0.05, 0.05, 0.05], 0, STEEL);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(B, 'cyl', [sx * 0.34, 0.035, sz * 0.2], [0.07, 0.07, 0.07], 0, '#444b55');   // 輪子
      P(B, 'box', [0, 0.131, 0], [0.9, 0.012, 0.5], 0, '#d9a91f');                                           // 底板邊緣暗色
      for (const x of [-0.32, -0.12, 0.08, 0.28]) P(B, 'box', [x, 0.2, 0.0], [0.02, 0.012, 0.5], 0, '#c99a14');   // 防滑條
      P(B, 'box', [-0.22, 0.34, 0.176], [0.38, 0.016, 0.006], 0, ORANGE);                                    // 行李綁帶
      P(B, 'box', [-0.22, 0.34, -0.136], [0.38, 0.016, 0.006], 0, ORANGE);
      for (const [x, y, z] of [[-0.22, 0.5, 0.02], [0.1, 0.42, -0.05]]) P(B, 'box', [x, y, z], [0.12, 0.022, 0.02], 0, DARK);   // 行李提把
      P(B, 'box', [-0.1, 0.69, 0.0], [0.1, 0.02, 0.02], 0, DARK);
      for (const s of [-1, 1]) P(B, 'box', [-0.38 + 0.0, 0.3, s * 0.1], [0.012, 0.15, 0.012], 0, STEEL);   // 紅箱拉桿
      P(B, 'box', [0.28, 0.3, 0.02], [0.02, 0.1, 0.012], 0, ORANGE);                                         // 行李吊牌繩
      P(B, 'box', [0.28, 0.24, 0.026], [0.04, 0.04, 0.004], 0, WHITE);
      bag(P, B, 0.24, 0.07, 0.3, DARKG, 0.1, 0.1, 0.08, 0.3);                                                 // 地上的小包
      P(B, 'rbox', [-0.38, 0.2, 0.44], [0.14, 0.16, 0.06], 0, BLUE);                                         // 背包
      P(B, 'box', [-0.38, 0.22, 0.475], [0.1, 0.06, 0.004], 0, DARK);
      P(B, 'box', [0.0, 0.005, 0.38], [0.9, 0.01, 0.04], 0, YEL);                                            // 停放區地面黃線
      P(B, 'box', [0.0, 0.005, -0.38], [0.9, 0.01, 0.04], 0, YEL);
      for (const s of [-1, 1]) { P(B, 'cyl', [s * 0.48, 0.14, 0.4], [0.07, 0.28, 0.07], 0, YEL); P(B, 'cyl', [s * 0.48, 0.2, 0.4], [0.075, 0.04, 0.075], 0, DARK); }   // 防撞柱
      P(B, 'box', [-0.34, 0.5, 0.31], [0.12, 0.012, 0.004], 0, '', 'white');                                // 提示牌文字
      for (const s of [-1, 1]) P(B, 'box', [0.0, 0.15, s * 0.27], [0.5, 0.02, 0.006], 0, RED);              // 反光條
    }
  };
  ARCH.forEach((fn, i) => { ARCH[i] = (P, B) => { const h = fn(P, B); if (DETAIL[i]) DETAIL[i](P, B); return h; }; });   // 每個造型都再疊上一層細節

  // 區域中央的「系統核心」：出發看板立牌
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.06, 0], [1.0, 0.12, 1.0], 0, DARKG);
    P(B, 'cyl', [0, 0.14, 0], [0.9, 0.04, 0.9], 0, '', 'yellow');
    P(B, 'cyl', [0, 0.55, 0], [0.16, 0.9, 0.16], 0, STEEL);
    P(B, 'rbox', [0, 0.98, 0], [1.1, 0.56, 0.14], 0, DARK);                                                // 雙面航班看板（霧黑顯示器）
    P(B, 'box', [0, 0.98, 0.075], [1.0, 0.46, 0.01], 0, SCR);
    P(B, 'box', [0, 0.98, -0.075], [1.0, 0.46, 0.01], 0, SCR);
    for (let i = 0; i < 3; i++) for (const z of [0.085, -0.085]) {
      P(B, 'box', [-0.25, 1.1 - i * 0.14, z], [0.4, 0.048, 0.008], 0, '#d8dfe8');
      P(B, 'box', [0.25, 1.1 - i * 0.14, z], [0.3, 0.048, 0.008], 0, '', i === 1 ? 'amber' : 'green');
    }
    P(B, 'box', [0, 1.3, 0], [0.5, 0.07, 0.12], 0, YEL);
    P(B, 'box', [0, 0.3, 0.46], [0.24, 0.26, 0.02], 0, DARK);
    // 細節：基座螺栓、看板框與標題列、頂燈、喇叭、時鐘
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; P(B, 'cyl', [Math.cos(a) * 0.42, 0.13, Math.sin(a) * 0.42], [0.05, 0.03, 0.05], 0, STEEL); }
    P(B, 'cyl', [0, 0.2, 0], [0.26, 0.1, 0.26], 0, DARK);                                                    // 立柱底座
    P(B, 'cyl', [0, 0.9, 0], [0.2, 0.05, 0.2], 0, STEEL);                                                    // 立柱接合環
    for (const s of [-1, 1]) {
      P(B, 'box', [0, 1.265, s * 0.074], [1.08, 0.03, 0.02], 0, STEEL);                                      // 看板上下框條
      P(B, 'box', [0, 0.695, s * 0.074], [1.08, 0.03, 0.02], 0, STEEL);
      P(B, 'box', [0, 1.2, s * 0.082], [0.84, 0.045, 0.004], 0, '', 'yellow');                               // 標題列
      P(B, 'box', [-0.04, 0.78, s * 0.082], [0.6, 0.03, 0.004], 0, '', 'cyan');                              // 底部跑馬燈
      P(B, 'box', [-0.04, 0.9, s * 0.082], [0.008, 0.34, 0.004], 0, DARK);                                   // 欄位分隔線
    }
    for (const x of [-0.42, 0.42]) { P(B, 'box', [x, 1.345, 0], [0.1, 0.07, 0.1], 0, DARKG); P(B, 'box', [x, 1.345, 0.052], [0.07, 0.04, 0.004], 0, '', 'white'); }   // 頂部燈與喇叭
    P(B, 'box', [0, 1.37, 0.0], [0.3, 0.05, 0.1], 0, DARK);                                                  // 時鐘
    P(B, 'box', [0, 1.37, 0.054], [0.24, 0.03, 0.004], 0, '', 'green');
    P(B, 'box', [0, 0.3, 0.472], [0.2, 0.2, 0.004], 0, '', 'blue');                                          // 控制箱螢幕與按鈕
    P(B, 'cyl', [0.07, 0.19, 0.48], [0.03, 0.02, 0.03], 0, RED);
    P(B, 'box', [0, 0.005, 0.7], [0.9, 0.01, 0.06], 0, YEL);                                                 // 前方站位黃線
    // 兩側現代機場不鏽鋼皮革候機排椅（取代卡通 GLB）
    for (const side of [-1, 1]) {
      const bx = side * 0.7;
      P(B, 'box', [bx, 0.08, 0.1], [0.05, 0.16, 0.44], 0, STEEL);
      P(B, 'rbox', [bx, 0.17, 0.1], [0.22, 0.04, 0.46], 0, DARKG);
      P(B, 'rbox', [bx + side * 0.095, 0.29, 0.1], [0.032, 0.2, 0.46], 0, DARKG);
      for (const dz of [-0.22, 0.22]) P(B, 'box', [bx, 0.22, 0.1 + dz], [0.22, 0.02, 0.02], 0, STEEL);
    }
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
      P(null, 'box', [lx, TOP + 0.6, lz], [0.2, 0.08, 0.1], 0.6 + Math.PI / 2, '', 'white');                  // 第二個燈頭
      P(null, 'box', [lx, TOP + 0.56, lz], [0.06, 0.04, 0.06], 0, DARK);                                      // 燈頭接座
      P(null, 'cyl', [lx, TOP + 0.12, lz], [0.045, 0.06, 0.045], 0, YEL);                                     // 黃色警示環
    };
    const cart = (x, z, rot, col) => {                                                                       // 行李拖車
      const cx = Math.cos(rot), cz = -Math.sin(rot);
      P(null, 'rbox', [x, TOP + 0.09, z], [0.46, 0.06, 0.26], rot, YEL);
      P(null, 'box', [x + cx * 0.2, TOP + 0.03, z + cz * 0.12], [0.08, 0.06, 0.04], rot, DARK);
      P(null, 'box', [x - cx * 0.2, TOP + 0.03, z - cz * 0.12], [0.08, 0.06, 0.04], rot, DARK);
      P(null, 'rbox', [x - cx * 0.08, TOP + 0.18, z - cz * 0.08], [0.2, 0.14, 0.16], rot, col);
      P(null, 'rbox', [x + cx * 0.1, TOP + 0.16, z + cz * 0.1], [0.14, 0.1, 0.12], rot + 0.3, ORANGE);
      P(null, 'box', [x - cx * 0.08, TOP + 0.27, z - cz * 0.08], [0.1, 0.012, 0.02], rot, DARK);              // 行李提把
      P(null, 'box', [x + cx * 0.3, TOP + 0.07, z + cz * 0.18], [0.14, 0.016, 0.016], rot, STEEL);            // 拖車連桿
      P(null, 'box', [x - cx * 0.23, TOP + 0.11, z - cz * 0.12], [0.02, 0.06, 0.02], rot, RED);               // 尾部反光片
    };
    const cones = (x, z, alongX) => {                                                                        // 三角錐
      for (let c = 0; c < 3; c++) {
        const cx2 = x + (alongX ? (c - 1) * 0.16 : (c % 2) * 0.1), cz2 = z + (alongX ? (c % 2) * 0.1 : (c - 1) * 0.16);
        P(null, 'box', [cx2, TOP + 0.01, cz2], [0.1, 0.02, 0.1], 0, DARKG);
        P(null, 'cone', [cx2, TOP + 0.1, cz2], [0.08, 0.16, 0.08], 0, ORANGE);
        P(null, 'cyl', [cx2, TOP + 0.1, cz2], [0.055, 0.025, 0.055], 0, WHITE);
        P(null, 'cyl', [cx2, TOP + 0.05, cz2], [0.075, 0.02, 0.075], 0, WHITE);                                 // 下方反光環
      }
    };
    const planter = (x, z) => {                                                                              // 清水模花台＋多層植栽（取代 GLB）
      P(null, 'box', [x, TOP + 0.09, z], [0.32, 0.18, 0.22], 0, CONC_D);
      P(null, 'box', [x, TOP + 0.185, z], [0.28, 0.012, 0.18], 0, '#3b2e24');
      for (let l = 0; l < 4; l++) P(null, 'ico', [x + (l - 1.5) * 0.06, TOP + 0.26 + (l % 2) * 0.04, z + (l % 2 - 0.5) * 0.04], [0.12, 0.13, 0.12], l, ['#3b6634', '#4d7a3d', '#2f5629', '#5a8745'][l]);
    };
    const signPost = (x, z, rot) => {                                                                        // 航廈指標牌：立柱、牌面、箭頭
      P(null, 'cyl', [x, TOP + 0.02, z], [0.1, 0.04, 0.1], 0, DARKG);
      P(null, 'cyl', [x, TOP + 0.25, z], [0.03, 0.46, 0.03], 0, STEEL);
      P(null, 'rbox', [x, TOP + 0.5, z], [0.3, 0.14, 0.04], rot, NAVY);
      P(null, 'box', [x + Math.sin(rot) * 0.022, TOP + 0.5, z + Math.cos(rot) * 0.022], [0.24, 0.07, 0.006], rot, '', 'yellow');
      P(null, 'box', [x, TOP + 0.35, z], [0.12, 0.05, 0.03], rot, RED);
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lamp(sx * ex, sz * ez);                              // 四角
    for (const sx of [-1, 1]) lamp(sx * ex, 0);                                                              // 左右邊中點
    const cols = [RED, BLUE, TEAL];
    cones(-ex * 0.5, -ez, true); cones(ex * 0.5, -ez, true);                                                 // 後邊：錐形路標（工作站之間）
    for (const sx of [-1, 1]) { cart(sx * ex, -1.2, Math.PI / 2, cols[(idx + sx + 2) % 3]); cones(sx * ex, 1.2, false); }
    if (!isHub) for (const sx of [-1, 1]) { cart(sx * ex * 0.6, ez, 0, cols[(idx + 1) % 3]); cones(sx * ex * 0.25, ez, true); }  // 前邊（中間留給主機）

    for (const sx of [-1, 1]) planter(sx * 0.65, -ez + 0.02);                                                // 後邊花台（在塔台控制台與錐形路標之間）
    for (const sx of [-1, 1]) signPost(sx * ex * 0.83, ez, 0);                                               // 前邊指標牌
    for (const sx of [-1, 1]) {
      const x = sx * (ex * 0.83 + 0.2);
      P(null, 'cyl', [x, TOP + 0.13, ez], [0.16, 0.26, 0.16], 0, STEEL);
      P(null, 'cyl', [x, TOP + 0.27, ez], [0.17, 0.025, 0.17], 0, DARK);
    }
    const hx2 = S.hx - 0.08, hz2 = S.hz - 0.08;                                                              // 區域邊緣的滑行道邊燈（藍）與接縫標記
    for (let x = -hx2 + 0.5, i = 0; x <= hx2 - 0.4; x += 0.42, i++) for (const sz of [-1, 1]) {
      P(null, 'box', [x, TOP + 0.012, sz * hz2], [0.07, 0.024, 0.07], 0, '', i % 4 === 0 ? 'white' : 'blue');
    }
    for (let z = -hz2 + 0.5, i = 0; z <= hz2 - 0.4; z += 0.42, i++) for (const sx of [-1, 1]) {
      if (Math.abs(z) < 1.0) continue;                                                                        // 兩側中間有工作站設備
      P(null, 'box', [sx * hx2, TOP + 0.012, z], [0.07, 0.024, 0.07], 0, '', i % 4 === 0 ? 'white' : 'blue');
    }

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
  // ---------- 空格子：還沒有系統的區域也鋪地板、放擺設，不留整塊空色塊 ----------
  const assemble = (P, ctx, H) => {
    const { TOP, mulberry32 } = H;
    for (const c of ctx.emptyCells) {
      const { x, z } = c, rnd = mulberry32(Math.round(x * 13 + z * 7) + 5);
      if (ctx.addFloor) ctx.addFloor(x, z, false);
      const at = (kind, px, py, pz, s, rot, col, glow) => P(null, kind, [x + px, TOP + py, z + pz], s, rot, col, glow);
      for (const [i, tz] of [[0, -0.95], [1, 0.05], [2, 1.05]]) {                                             // 三列行李拖車
        at('rbox', -1.1, 0.17, tz, [0.52, 0.2, 0.36], 0, YEL); at('rbox', -1.2, 0.33, tz, [0.24, 0.16, 0.32], 0, GLASS, 'glass'); at('box', -1.2, 0.42, tz, [0.28, 0.02, 0.36], 0, WHITE);
        for (const wx of [-1.26, -0.94]) for (const s of [-1, 1]) at('cyl', wx, 0.05, tz + s * 0.15, [0.1, 0.1, 0.05], 0, DARK);
        for (let k = 0; k < 3; k++) {
          const cx = -0.45 + k * 0.72;
          at('box', cx - 0.33, 0.08, tz, [0.14, 0.02, 0.03], 0, DARK); at('rbox', cx, 0.1, tz, [0.56, 0.04, 0.4], 0, STEEL);
          for (const s of [-1, 1]) for (const wx of [-0.18, 0.18]) at('cyl', cx + wx, 0.04, tz + s * 0.16, [0.08, 0.08, 0.04], 0, DARK);
          for (let b = 0; b < 5; b++) at('rbox', cx - 0.17 + (b % 3) * 0.17, 0.19 + (b > 2 ? 0.13 : 0), tz + (rnd() - 0.5) * 0.12, [0.14, 0.13, 0.26], (rnd() - 0.5) * 0.2, ['#2f5d8c', '#a8443a', '#3b3f46', '#c98b3a', '#4d7a5c'][(b + k + i) % 5]);
        }
      }
      for (const lz of [-1.45, -0.45, 0.55, 1.5]) at('box', 0.05, 0.006, lz, [3.1, 0.006, 0.035], 0, YEL);    // 停放格線
      for (const lz of [-1.45, 1.5]) for (let k = 0; k < 4; k++) { at('cone', -1.35 + k * 0.95, 0.11, lz, [0.13, 0.22, 0.13], 0, '#e0662b'); at('cyl', -1.35 + k * 0.95, 0.12, lz, [0.085, 0.035, 0.085], 0, WHITE); }
    }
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
      P(B, 'box', [0, 0.46, 0.502], [0.94, 0.7, 0.012], 0, GLASS, 'glass');                                  // 現代航廈清玻璃帷幕
      P(B, 'box', [0, 0.46, 0.49], [0.92, 0.68, 0.01], 0, '#2a394a');                                        // 內部深色樓層背牆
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
    const coverMat = new THREE.MeshStandardMaterial({ color: '#ff9a2e', transparent: true, opacity: 0.55, roughness: 0.2 });
    coverMat.userData.owned = true;
    const cover = mesh(h.geo('airport-dome', () => new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
      coverMat, [0, 0.016, 0], [0.026, 0.034, 0.026], [0, 0, 0], false);
    lamp.add(cover);
    const barMat = new THREE.MeshBasicMaterial({ color: '#ffe9b0' });
    barMat.userData.owned = true;
    const bar = mesh(BOX, barMat, [0, 0.03, 0], [0.04, 0.012, 0.008], [0, 0, 0], false);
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


  // ---------- LLM 監控室：鋁格柵航管指揮牆＋12 座霧黑航管席 ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 1.0 : 1.75, yaw: Math.PI });
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.74, y: 1.05, z: -1.74, w: 0.68, h: 0.62, yaw: 0 });
  const monitorRoom = (P, B) => {
    P(B, 'box', [0, 1.0, -1.35], [3.16, 1.52, 0.07], 0, '#222832');                                // 深灰鋁板航管主牆
    for (let i = 0; i < 40; i++) P(B, 'box', [-1.52 + i * 0.078, 1.0, -1.31], [0.03, 1.48, 0.022], 0, i % 4 ? '#363f4c' : '#4a5564');
    P(B, 'box', [0, 1.78, -1.35], [3.24, 0.06, 0.12], 0, DARK);
    P(B, 'box', [0, 0.22, -1.35], [3.24, 0.05, 0.1], 0, DARK);
    P(B, 'box', [-1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'green');
    P(B, 'box', [1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'amber');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      // 霧白航管控台桌＋黑鋼桌腳
      P(B, 'box', [s.x, 0.41, z - 0.3], [0.54, 0.03, 0.32], 0, WHITE);
      for (const sx of [-0.24, 0.24]) P(B, 'box', [s.x + sx, 0.2, z - 0.3], [0.024, 0.39, 0.28], 0, DARKG);
      P(B, 'box', [s.x, 0.47, z - 0.45], [0.54, 0.11, 0.014], 0, STEEL);
      // 霧黑雷達螢幕
      P(B, 'box', [s.x, 0.43, z - 0.38], [0.11, 0.01, 0.07], 0, DARK);
      P(B, 'box', [s.x, 0.49, z - 0.395], [0.024, 0.11, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.57, z - 0.39], [0.32, 0.19, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.57, z - 0.381], [0.3, 0.17, 0.002], 0, SCR);
      P(B, 'box', [s.x, 0.62, z - 0.379], [0.26, 0.022, 0.002], 0, k % 2 ? SCR_UI : '#2a5a4e');
      P(B, 'box', [s.x, 0.428, z - 0.22], [0.24, 0.01, 0.075], 0, '#cfd4da');
      // 黑色網布航管椅
      P(B, 'cyl', [s.x, 0.025, z], [0.22, 0.03, 0.22], 0, DARK);
      P(B, 'cyl', [s.x, 0.14, z], [0.032, 0.2, 0.032], 0, DARKG);
      P(B, 'rbox', [s.x, 0.26, z], [0.26, 0.045, 0.25], 0, '#2a2e35');
      P(B, 'rbox', [s.x, 0.43, z + 0.12], [0.24, 0.26, 0.028], 0, '#2a2e35');
    }
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  const SCENE = {
    id: 'airport', name: '機場', icon: '✈️',
    brand: { title: '✈️ 機場監控', blurb: '每個區域是一座航廈，最多 6 個登機門／設施，每個是一支 API。設施頂上的燈：綠＝準點、黃＝延誤、紅＝取消。主機冒煙就是出事了。中央是 LLM 塔台：後方資料板顯示訂閱額度，每個工作中的 AI Session 是一位管制員機器人，坐在管制席前做事。' },
    terms: { system: '航廈', hub: 'LLM 塔台' },
    agentHome: 'hub',
    minutes: 1100,
    world: {
      terrain: false, noFireflies: true, noBob: true, clouds: true,
      hdri: 'island/assets/pbr/sky_1k.hdr',
      ao: true,
      envIntensity: 0.58,
      ground: { day: '#a3abb2', night: '#1c2432', deepDay: '#8b949d', deepNight: '#121924' },
      groundTex: { scale: 0.1, draw: groundTex },
      backdrop
    },
    layout: { maxApis: 6, shape: 'rect', plate: { w: 4.4, d: 3.2 }, spacing: 1.0, groundFlush: true, links: false },
    pad: {
      tex: { top: { base: ['#bcc2ca', '#b4bac2', '#c1c6ce', '#b0b6be'], draw: apron }, pave: { base: '#d6dce4', draw: terminalFloor }, path: { base: '#8c949e', draw: hazard } },
      pbr: {
        room: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.75, normalScale: 0.46, roughness: 0.64, tint: '#dfe3e8'
        },
        hub: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.75, normalScale: 0.5, roughness: 0.72, tint: '#cfd5dc'
        }
      },
      noPlaza: true, noPath: true,
      seam: 0.01, lip: '#444c58', plazaEdge: '#b8bec6', glow: '#b8d8f5', roughness: 0.64,
      underside: { type: 'none' }
    },
    assemble,
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>✈️</i>LLM 塔台', noTanks: true,
      screens: { max: 4, at: screenAt },          // 後牆的動態額度螢幕：每個訂閱帳號一塊（island.js 畫）
      seats: { count: SEATS, at: seatAt },        // 座位：工作中的 Session 機器人就坐在這裡（crew.js 用）
      coreGeo: 'sphere', coreScale: [0.22, 0.22, 0.22], coreY: 2.65, coreColor: '#ffd0c0', coreEmissive: '#e85040', rings: false, glass: false, glow: '#b8d8f5',
      tank: { cap: YEL, base: '#5b6068', metal: 0.5 },
      body(P, B) {
        P(B, 'cyl', [0, 0.08, 0], [1.4, 0.16, 1.4], 0, DARKG);                                                // 基座
        P(B, 'cyl', [0, 0.2, 0], [1.2, 0.1, 1.2], 0, CONC_D);
        P(B, 'cyl', [0, 0.27, 0], [1.1, 0.05, 1.1], 0, NAVY);
        P(B, 'cyl', [0, 0.52, 0], [0.9, 0.5, 0.9], 0, '#dfe3e8');                                             // 航廈基樓
        P(B, 'box', [0, 0.52, 0.452], [0.6, 0.18, 0.01], 0, GLASS, 'glass');
        P(B, 'cyl', [0, 1.1, 0], [0.34, 1.2, 0.34], 0, WHITE);                                                // 混凝土管制塔身
        for (const y of [0.9, 1.3]) P(B, 'cyl', [0, y, 0], [0.37, 0.045, 0.37], 0, DARKG);
        P(B, 'cyl', [0, 1.78, 0], [0.64, 0.1, 0.64], 0, DARKG);                                               // 控制室底盤
        P(B, 'cyl', [0, 1.98, 0], [0.7, 0.32, 0.7], 0, GLASS, 'glass');                                       // 360° 清玻璃控制室
        P(B, 'cyl', [0, 1.94, 0], [0.46, 0.14, 0.46], 0, DARK);                                               // 內部航管桌核心
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.35, 1.98, Math.sin(a) * 0.35], [0.028, 0.34, 0.028], -a, DARK); }  // 細黑窗框
        P(B, 'cyl', [0, 2.2, 0], [0.82, 0.07, 0.82], 0, DARKG);                                               // 屋頂
        P(B, 'cyl', [0, 2.38, 0], [0.04, 0.3, 0.04], 0, STEEL);                                               // 雷達桿
        P(B, 'box', [0, 2.5, 0], [0.64, 0.08, 0.05], 0.5, STEEL);                                             // 雷達天線
        P(B, 'box', [0.15, 2.5, 0.08], [0.1, 0.1, 0.1], 0.5, RED);
        P(B, 'rbox', [-0.52, 0.2, -0.1], [0.24, 0.2, 0.34], 0, STEEL);                                        // 兩側的空調機
        P(B, 'rbox', [0.52, 0.2, -0.1], [0.24, 0.2, 0.34], 0, STEEL);
        // ---- 細節層 ----
        for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; P(B, 'box', [Math.cos(a) * 0.64, 0.165, Math.sin(a) * 0.64], [0.14, 0.02, 0.05], -a + Math.PI / 2, k % 2 ? DARK : YEL); }
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; P(B, 'cyl', [Math.cos(a) * 0.56, 0.3, Math.sin(a) * 0.56], [0.03, 0.02, 0.03], 0, '', 'blue'); }
        for (let k = 0; k < 4; k++) P(B, 'box', [0, 0.04 + k * 0.04, 0.78 - k * 0.07], [0.46, 0.04, 0.12], 0, k % 2 ? '#c7ccd3' : '#b6bcc5');
        for (const s of [-1, 1]) { P(B, 'box', [s * 0.25, 0.2, 0.7], [0.015, 0.2, 0.015], 0, STEEL); P(B, 'box', [s * 0.25, 0.3, 0.62], [0.015, 0.015, 0.3], 0, STEEL); }
        P(B, 'box', [0, 0.38, 0.5], [0.3, 0.2, 0.015], 0, GLASS, 'glass');                                    // 入口清玻璃門
        P(B, 'box', [0, 0.38, 0.5], [0.016, 0.2, 0.026], 0, DARK);
        P(B, 'box', [0, 0.52, 0.56], [0.46, 0.03, 0.14], 0, DARKG);                                           // 入口雨遮
        for (let k = 0; k < 8; k++) { if (k === 2) continue; const a = k * Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.45, 0.62, Math.sin(a) * 0.45], [0.2, 0.12, 0.012], -a + Math.PI / 2, GLASS, 'glass'); }
        for (const s of [-1, 1]) { P(B, 'cyl', [s * 0.52, 0.3, 0.07], [0.14, 0.02, 0.14], 0, DARK); P(B, 'box', [s * 0.52, 0.3, 0.075], [0.18, 0.012, 0.012], 0, STEEL); P(B, 'box', [s * 0.4, 0.14, 0.08], [0.012, 0.1, 0.012], 0, STEEL); }
        for (const [a, y] of [[0, 0.78], [Math.PI, 0.78], [0, 1.2], [Math.PI, 1.2], [Math.PI / 2, 1.0], [-Math.PI / 2, 1.0]]) P(B, 'box', [Math.cos(a) * 0.17, y, Math.sin(a) * 0.17], [0.012, 0.1, 0.07], -a + Math.PI / 2, SCR);
        for (let k = 0; k < 4; k++) P(B, 'box', [0.0, 0.9 + k * 0.1, 0.18], [0.1, 0.012, 0.012], 0, STEEL);
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; P(B, 'box', [Math.cos(a) * 0.35, 1.98, Math.sin(a) * 0.35], [0.025, 0.03, 0.025], -a, DARK); }
        P(B, 'cyl', [0, 1.98, 0], [0.72, 0.012, 0.72], 0, DARK);
        P(B, 'cyl', [0, 1.74, 0], [0.9, 0.04, 0.9], 0, STEEL);
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.43, 1.82, Math.sin(a) * 0.43], [0.014, 0.1, 0.014], 0, STEEL); P(B, 'box', [Math.cos(a + 0.39) * 0.43, 1.86, Math.sin(a + 0.39) * 0.43], [0.02, 0.014, 0.33], -a - 0.39 + Math.PI, STEEL); }
        for (const a of [0.8, 2.4, 4.0, 5.5]) P(B, 'box', [Math.cos(a) * 0.24, 2.0, Math.sin(a) * 0.24], [0.09, 0.05, 0.05], -a, '', 'green');
        P(B, 'cyl', [0, 2.3, 0], [0.86, 0.04, 0.86], 0, NAVY);
        P(B, 'cyl', [0.18, 2.34, -0.18], [0.06, 0.1, 0.06], 0, STEEL);
        P(B, 'cyl', [0.18, 2.47, -0.18], [0.02, 0.16, 0.02], 0, STEEL);
        P(B, 'box', [0.18, 2.58, -0.18], [0.3, 0.05, 0.03], -0.6, STEEL);
        P(B, 'sphere', [0.0, 2.62, 0], [0.04, 0.04, 0.04], 0, '', 'red');
        for (const [x, z] of [[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) P(B, 'sphere', [x, 2.27, z], [0.035, 0.035, 0.035], 0, '', 'red');
        P(B, 'cyl', [-0.22, 2.5, 0.12], [0.012, 0.36, 0.012], 0, STEEL);
        for (let k = 0; k < 3; k++) P(B, 'box', [-0.2 - k * 0.05, 2.62 - k * 0.012, 0.12], [0.06, 0.05 - k * 0.012, 0.05 - k * 0.012], 0, k % 2 ? WHITE : ORANGE);
      }
    },
    // 新聞看板：機場航班資訊板風格，頂部黃色標題列，面向鏡頭（+z）
    billboard: {
      at: (b, top) => ({ x: (b.min.x + b.max.x) / 2, y: top, z: b.min.z - 1.5, yaw: 0 }),
      screen: { w: 12, h: 6 },
      style: { bg: '#05080d', fg: '#ffd34d', accent: '#f2c230', headerFg: '#111111', header: '出境資訊 · 即時熱門' },
      build(P, B) {
        const FR = '#1c2733', STEEL = '#9aa6b2', SW = 12, SH = 6, CY = 0.9 + SH / 2;
        for (const s of [-1, 1]) {
          P(B, 'cyl', [s * SW * 0.34, (CY - SH / 2) / 2, -0.15], [0.18, CY - SH / 2, 0.18], 0, STEEL);     // 不鏽鋼柱
          P(B, 'cyl', [s * SW * 0.34, 0.04, -0.15], [0.5, 0.08, 0.5], 0, FR);
          P(B, 'box', [s * SW * 0.34, CY - SH / 2 - 0.2, -0.15], [0.12, 0.4, 0.12], 0, STEEL);
        }
        P(B, 'rbox', [0, CY, -0.05], [SW + 0.3, SH + 0.3, 0.18], 0, FR);                        // 外框
        P(B, 'box', [0, CY, -0.15], [SW, SH, 0.06], 0, '#0a0f16');
        P(B, 'rbox', [0, CY + SH / 2 + 0.36, -0.05], [SW + 0.3, 0.5, 0.18], 0, '#f2c230');       // 黃色標題列
        P(B, 'box', [-SW / 2 + 0.5, CY + SH / 2 + 0.36, 0.06], [0.3, 0.3, 0.02], 0, '#111111');  // 飛機圖示底
        P(B, 'box', [0, CY - SH / 2 - 0.2, 0.05], [SW, 0.05, 0.03], 0, '', 'white');            // 下緣燈條
        return { x: 0, y: CY, z: 0.05 };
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
  { const ob = SCENE.hub.body; SCENE.hub.body = (P, B, H) => { ob(P, B, H); monitorRoom(P, B); }; }   // 原本的中央建築照畫，再加上後牆螢幕和座位
  return SCENE;
})();







