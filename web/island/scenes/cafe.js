// =============================================================
//  場景包：☕ 咖啡廳
//
//  【場景包介面】（其他場景照這份格式寫；所有欄位都可省略，省略的部分沿用原本的夜色浮島）
//  window.IslandScenes.<id> = {
//    id, name, icon,                    // 切換按鈕上顯示的名字與圖示
//    brand: { title, blurb },           // 左上角標題與說明文字
//    terms: { system, hub },            // 介面用詞：「島」要叫什麼（區域／部門…）、能量站要叫什麼
//    minutes,                           // 切換到這個場景時的預設時間（分鐘，0–1439；1260＝夜晚）
//    world: {
//      terrain: false,                  // true＝保留東亞地形與海；false＝改成平坦地面
//      ground: { day, night, deepDay, deepNight },   // 平坦地面的顏色（白天→夜晚）
//      clouds: false,                   // 不要雲（室內感）
//      noFireflies: true,               // 不要螢火蟲
//      backdrop(put, rnd, H)            // 城市外圍的遠景（建築、樹…），座標原點＝城市中心
//    },
//    layout: {                          // 空間配置（不寫＝原本的浮島：一座座分開的六角島，用光軌弧線相連）
//      shape: 'rect', plate: { w, d },  // 區域形狀：'rect'＝矩形／方形（w、d 單位是 ISLE，2.6～5，預設 3.6×3.6；w＝左右寬、d＝前後深）；不寫＝六角形
//                                       // 矩形時：H.SHAPE = { type:'rect', hx, hz（區域半寬／半深）, rx, rz（步道的半寬／半深，= hx-0.45, hz-0.45）}；
//                                       // 區域中心在 (0,0)，+z 是前方（面向鏡頭）；系統核心在 (0,-0.58)，主機在 (0, rz-0.62)；步道是矩形框，居民沿著它走；
//                                       // decorate／backdrop 的任何東西都不要超出 |x|≤hx、|z|≤hz（測試會檢查）；H.ring(t) 取得步道上第 t 圈的位置（t=0 後方中央，0.5＝前方中央）
//      spacing,                         // 六角形：區域中心距離（外接半徑 R 的倍數）；矩形：區域之間的距離倍數（1.0＝緊貼，1.1～1.3＝中間留一條街）
//      links,                           // false＝不畫區域之間的連線；或 { color, lift, radius }（串燈、空橋、彩旗…）
//      groundFlush,                     // true＝地面抬到和區域齊平（區域不再浮空，像整片地板／廣場上的一塊塊區域）；此時 pad.underside 請用 { type:'none' }
//      cells(n, H),                     // → { size, cells:[[x, z, yaw?]…] } 自訂 API 在區域裡的位置（例如夜市的兩列攤位）
//      groundDrop                       // 地面比區域地板低多少（例如整棟建築的地基厚度 0.4～0.6）；用了就不必 groundFlush
//    },
//    assemble(put, ctx, H)              // 整體組裝（只在矩形版面有效，所有區域蓋好後呼叫一次）：畫整棟建築的外牆、共用地基與走廊地板、空格子的擺設。
//                                       // ctx = { cells:[{q,r,x,z,name,hub}], emptyCells:[{q,r,x,z}], bbox:{minX,maxX,minZ,maxZ}（所有區域地板的外框）, hx, hz, gap:[x向間隔, z向間隔], has(q,r), cellAt(q,r) }
//                                       // 座標原點＝城市中心（和各區域相同）；每個區域的地板在 y=H.TOP；相鄰區域之間的 gap 就是走廊（要自己鋪地板）。
//    pad 另外可用：seam（區域地板之間的縫，0＝貼合）、noLip／noPath／noPlaza／noBand（不要緣石、步道環、中央鋪面、島緣狀態帶——讓區域融成一整棟）
//    world.groundTex: { draw(g, size), scale }   // 地面貼圖：256×256，乘在 ground 顏色上（128 灰＝不變），每 1/scale 世界單位重複一次
//    pad: {                             // 每個「區域」的地面
//      tex: { top:{base:[色…], draw(g, rnd, base)}, pave:{…}, path:{…} },   // 256×256 畫布貼圖：島面、中央廣場、步道環
//      lip, plazaEdge, glow, roughness,
//      underside: { type: 'pedestal'|'rock'|'none', color, band }            // 基座（pedestal＝落地的座台）
//    },
//    apiArch: [ (put, B, rnd, H) => 高度 ],   // 每支 API 的建築樣式（依名稱固定挑一種）；單位空間：底面 ±0.5、正面朝 +z
//    core(put, B, H),                   // 每個區域中央的「系統核心」（約 1.3 高，B 已縮放 0.9）
//    flag: { geo, scale, y },           // 核心上方顯示該區域最嚴重狀態的小燈
//    beacon: { geo, scale, lift, noPost },   // 每棟建築頂上的狀態燈（綠／黃／紅）
//    decorate(put, isl, rnd, idx, isHub, H), // 島緣裝飾（原本是路燈與樹）
//    hub: { body(put, B, H), name, coreGeo, coreScale, coreY, coreColor, coreEmissive, rings, glass, glow, tank:{cap, base, metal} },
//    server(rack, h) => { leds, tip, fan, smokeY, fireY },   // 每區的「主機」；著火／冒煙由程式處理，這裡只管外觀
//    packet: { geo, scale:[x,y,z], spin },   // 傳來傳去的小東西
//    crew: { titles:{PM:…}, lines:{PM:{calm:[…], warn:[…], smoke:[…], fire:[…]}} },   // 職稱與台詞（{api} {sys} 會被取代）
//    bot(a, pl, h) => { body, tip?, update?(time, a, busy, dt), setFace?(state) }   // AI 員工的外型
//  }
//  put(B, kind, [x,y,z], [sx,sy,sz], rotY, color, glow)：kind＝box rbox cyl cone sphere ico dome torus hip prism；
//    B＝基準矩陣或 null；glow＝false｜true(暖黃)｜'teal'｜'amber' 'orange' 'pink' 'blue' 'red' 'green' 'white' 'violet' 'cyan' 'yellow'（發光，夜晚更亮）
//  H：{ THREE, G, TOP, ISLE, R, RING, WATER_Y, mulberry32, hashStr, nightGlow(color,size,opacity,pos,parent,flat), canvasTex }
//  h（bot／server 的 helpers）：{ THREE, mat(color,extra), mesh(geo,mat,pos,scale,rot,shadow), geo(key,make), shared, SPH, SPH_LO, BOX, CYL, capsule, torus, cap, faceTexture(bg,fg,state,eyes) }
// =============================================================
(window.IslandScenes ||= {}).cafe = (() => {
  const WOOD = '#7a5438', WOOD_D = '#4e3524', WOOD_L = '#a67d56', CREAM = '#e8e1d3', STEEL = '#b8bec5', STEEL_D = '#686e76', COPPER = '#9f5d3b', DARK = '#23201e', BRASS = '#b49257', GLASS = '#dfeef3', SCR = '#111720', SCR_UI = '#2d4157', POT = '#9c5c42', SOIL = '#3a2d22';
  const LEAF = ['#3b6634', '#4d7a3d', '#2f5629', '#5a8745'];
  const FACADE = ['#d4cdc2', '#c8c0b3', '#bdb5a8', '#cfc5b6', '#c2bab0', '#d8d2c7'];

  // ---------- 地板貼圖 ----------
  const plank = (g, rnd, base) => {                      // 木地板
    for (let y = 0; y < 256; y += 32) {
      const off = (y / 32) % 2 ? 40 : 0;
      for (let x = -off; x < 256; x += 128) {
        const l = (rnd() - 0.5) * 22;
        g.fillStyle = `rgba(${l > 0 ? '255,235,200' : '40,20,5'},${Math.abs(l) / 120})`;
        g.fillRect(x + 1, y + 1, 126, 30);
        g.strokeStyle = 'rgba(40,20,5,.18)'; g.lineWidth = 1;
        for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + 4, y + 6 + k * 9 + rnd() * 3); g.lineTo(x + 122, y + 6 + k * 9 + rnd() * 3); g.stroke(); }
        g.strokeStyle = 'rgba(70,40,15,.12)';                                                                  // 細木紋
        for (let k = 0; k < 5; k++) { const yy = y + 3 + rnd() * 26; g.beginPath(); g.moveTo(x + 2 + rnd() * 20, yy); g.lineTo(x + 100 + rnd() * 26, yy + (rnd() - 0.5) * 2); g.stroke(); }
        if (rnd() < 0.25) {                                                                                    // 木節
          const kx = x + 16 + rnd() * 94, ky = y + 8 + rnd() * 16;
          g.fillStyle = 'rgba(50,25,8,.35)'; g.beginPath(); g.ellipse(kx, ky, 4, 2.5, 0, 0, 7); g.fill();
          g.strokeStyle = 'rgba(50,25,8,.25)'; g.beginPath(); g.ellipse(kx, ky, 7, 4.5, 0, 0, 7); g.stroke();
        }
        g.fillStyle = 'rgba(255,240,210,.22)'; g.fillRect(x + 1, y + 1, 126, 1);                               // 板面高光
        g.fillStyle = 'rgba(30,15,5,.45)'; g.fillRect(x + 5, y + 15, 2, 2); g.fillRect(x + 121, y + 15, 2, 2); // 釘頭
      }
      g.strokeStyle = 'rgba(30,15,5,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
    }
  };
  const checker = (g) => {                               // 精品咖啡館：暖白洞石×濃縮咖啡大理石方磚
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? 'rgba(68,52,42,.40)' : 'rgba(255,248,236,.58)';
      g.fillRect(x * 32, y * 32, 32, 32);
      g.strokeStyle = 'rgba(176,144,98,.32)'; g.lineWidth = 1; g.strokeRect(x * 32 + 0.5, y * 32 + 0.5, 31, 31);   // 黃銅細磚縫
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x * 32 + 2, y * 32 + 2, 14, 2);
    }
    g.fillStyle = 'rgba(90,68,48,.05)';
    for (let i = 0; i < 80; i++) g.fillRect((i * 53) % 256, (i * 97) % 256, 2, 1);
  };
  const terracotta = (g, rnd) => {                       // 步道：赤陶方磚
    for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) {
      g.fillStyle = `rgba(${150 + rnd() * 40},${70 + rnd() * 20},${40 + rnd() * 15},.35)`;
      g.fillRect(x + 1, y + 1, 30, 30);
      g.fillStyle = 'rgba(255,220,180,.12)'; g.fillRect(x + 2, y + 2, 28, 2);                                 // 磚面高光
      g.fillStyle = 'rgba(40,15,5,.12)';
      for (let k = 0; k < 4; k++) g.fillRect(x + 3 + rnd() * 24, y + 5 + rnd() * 22, 2, 1);                  // 赤陶斑點
    }
    g.strokeStyle = 'rgba(60,30,15,.3)'; g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  };

  // ---------- 設備（每支 API 一台） ----------
  const ARCH = [
    // 0 義式咖啡機
    (P, B) => {
      P(B, 'rbox', [0, 0.06, 0], [0.96, 0.12, 0.7], 0, DARK);
      P(B, 'rbox', [0, 0.4, 0], [0.9, 0.56, 0.64], 0, STEEL);
      P(B, 'box', [0, 0.7, 0], [0.94, 0.06, 0.68], 0, STEEL_D);
      for (const x of [-0.3, 0, 0.3]) P(B, 'cyl', [x, 0.3, 0.36], [0.15, 0.1, 0.15], 0, DARK);                // 沖煮頭
      for (const x of [-0.3, 0.3]) P(B, 'box', [x, 0.28, 0.5], [0.06, 0.04, 0.2], 0, '#1b1715');            // 把手
      P(B, 'box', [0, 0.14, 0.38], [0.82, 0.04, 0.2], 0, STEEL_D);                                           // 滴水盤
      P(B, 'box', [0, 0.52, 0.326], [0.5, 0.045, 0.014], 0, DARK);
      P(B, 'box', [0, 0.52, 0.335], [0.18, 0.018, 0.004], 0, '', 'amber');
      for (const x of [-0.28, 0, 0.28]) P(B, 'cyl', [x, 0.76, 0.1], [0.11, 0.07, 0.11], 0, '#efebe3');       // 預熱的杯子
      P(B, 'cyl', [0.38, 0.46, 0.32], [0.03, 0.34, 0.03], 0, STEEL_D);                                       // 蒸氣棒
      return 0.82;
    },
    // 1 磨豆機
    (P, B) => {
      P(B, 'rbox', [0, 0.06, 0], [0.7, 0.12, 0.6], 0, DARK);
      P(B, 'rbox', [0, 0.38, 0], [0.5, 0.52, 0.44], 0, '#302925');
      P(B, 'box', [0, 0.42, 0.224], [0.24, 0.07, 0.012], 0, SCR);
      P(B, 'cyl', [0, 0.78, 0], [0.4, 0.34, 0.4], 0, GLASS, 'glass');                                        // 透明豆槽
      P(B, 'cyl', [0, 0.71, 0], [0.32, 0.18, 0.32], 0, '#4d321e');                                           // 咖啡豆
      P(B, 'dome', [0, 0.94, 0], [0.42, 0.22, 0.42], 0, DARK);
      P(B, 'box', [0, 0.22, 0.31], [0.16, 0.1, 0.14], 0, STEEL);                                             // 出粉口
      return 1.06;
    },
    // 2 收銀機（霧面觸控螢幕，不再發青光）
    (P, B) => {
      P(B, 'rbox', [0, 0.2, 0], [0.88, 0.4, 0.68], 0, CREAM);
      P(B, 'box', [0, 0.43, 0.1], [0.56, 0.06, 0.34], 0, '#3a3430');
      P(B, 'rbox', [0, 0.62, -0.12], [0.54, 0.38, 0.05], 0, DARK);
      P(B, 'box', [0, 0.62, -0.09], [0.48, 0.32, 0.006], 0, SCR);
      P(B, 'box', [0, 0.69, -0.085], [0.4, 0.05, 0.004], 0, SCR_UI);
      P(B, 'box', [0, 0.28, 0.352], [0.5, 0.12, 0.02], 0, WOOD_D);                                           // 錢箱
      P(B, 'cyl', [0.34, 0.45, 0.2], [0.1, 0.05, 0.1], 0, BRASS);                                            // 黃銅服務鈴
      return 0.84;
    },
    // 3 甜點櫃（清玻璃展示櫃＋實木櫃身）
    (P, B) => {
      P(B, 'rbox', [0, 0.18, 0], [0.96, 0.36, 0.62], 0, WOOD);
      P(B, 'box', [0, 0.6, 0], [0.9, 0.48, 0.56], 0, GLASS, 'glass');                                        // 清玻璃櫃
      for (const sx of [-0.45, 0.45]) for (const sz of [-0.28, 0.28]) P(B, 'box', [sx, 0.6, sz], [0.022, 0.48, 0.022], 0, DARK);
      P(B, 'box', [0, 0.46, 0], [0.84, 0.024, 0.5], 0, STEEL);
      P(B, 'box', [0, 0.72, 0], [0.84, 0.024, 0.5], 0, STEEL);
      for (let i = 0; i < 4; i++) P(B, 'sphere', [-0.3 + i * 0.2, 0.5, 0.05], [0.13, 0.1, 0.13], 0, ['#c89872', '#b9834e', '#e5d4a8', '#6b472f'][i]);
      for (let i = 0; i < 3; i++) P(B, 'cyl', [-0.25 + i * 0.25, 0.77, -0.05], [0.14, 0.07, 0.14], 0, ['#d9b382', '#c88d8b', '#7b9a7a'][i]);
      P(B, 'box', [0, 0.86, 0], [0.98, 0.04, 0.62], 0, DARK);
      return 0.9;
    }
  ];

  // ---------- 細節層：每台設備再疊一層小物件（座標是設備本地座標） ----------
  const cup = (P, B, x, y, z, c) => { P(B, 'cyl', [x, y, z], [0.08, 0.07, 0.08], 0, c || '#f8f4ec'); P(B, 'cyl', [x, y + 0.037, z], [0.062, 0.006, 0.062], 0, '#5a3a22'); };   // 杯＋咖啡面
  const tag = (P, B, x, y, z, c) => { P(B, 'box', [x, y, z], [0.12, 0.07, 0.01], 0, '#f4ead8'); P(B, 'box', [x, y, z + 0.007], [0.08, 0.012, 0.004], 0, c || '#5a3a22'); };   // 價目牌
  const steam = (P, B, x, y, z) => { for (let k = 0; k < 3; k++) { const r = 0.035 - k * 0.006; P(B, 'sphere', [x + (k - 1) * 0.015, y + k * 0.05, z], [r, r, r], 0, '#ffffff'); } };   // 蒸氣
  const DETAIL = {
    0: (P, B) => {                                                                                              // 義式咖啡機
      P(B, 'rbox', [0, 0.06, 0.2], [0.98, 0.02, 0.5], 0, '#1b1715');                                           // 底部排水格柵
      for (let k = 0; k < 6; k++) P(B, 'box', [-0.3 + k * 0.12, 0.155, 0.4], [0.05, 0.012, 0.14], 0, '#6b7280');   // 滴水盤格柵
      for (const x of [-0.3, 0.3]) P(B, 'cyl', [x, 0.28, 0.64], [0.05, 0.05, 0.05], 0, '#5a3a22');             // 把手木柄端
      for (const [x, c] of [[-0.12, 'green'], [0.0, 'red'], [0.12, 'amber']]) P(B, 'sphere', [x, 0.6, 0.33], [0.035, 0.035, 0.035], 0, '', c);   // 指示燈
      P(B, 'cyl', [0.38, 0.56, 0.2], [0.05, 0.05, 0.05], 0, STEEL_D);                                         // 蒸氣閥
      P(B, 'sphere', [-0.4, 0.46, 0.34], [0.07, 0.07, 0.07], 0, '#9aa3ad');                                   // 壓力錶
      P(B, 'box', [-0.4, 0.46, 0.378], [0.05, 0.005, 0.004], 0, '#d9534f');
      cup(P, B, 0, 0.2, 0.5); steam(P, B, 0, 0.26, 0.5); tag(P, B, 0.3, 0.1, 0.56, '#c0553a');                // 接咖啡的杯、價牌
      P(B, 'cyl', [0.38, 0.28, 0.5], [0.022, 0.04, 0.022], 0, '#1b1715');                                     // 蒸氣棒噴嘴
    },
    1: (P, B) => {                                                                                              // 磨豆機
      for (let k = 0; k < 5; k++) P(B, 'ico', [Math.cos(k * 1.3) * 0.09, 1.02, Math.sin(k * 1.3) * 0.09], [0.05, 0.035, 0.05], k, '#5a3a22');   // 豆槽蓋上的豆
      P(B, 'sphere', [0.28, 0.5, 0.15], [0.06, 0.06, 0.06], 0, STEEL_D);                                      // 粗細調節旋鈕
      P(B, 'rbox', [0, 0.1, 0.34], [0.2, 0.06, 0.2], 0, '#2a201b');                                           // 接粉托盤
      for (let k = 0; k < 4; k++) P(B, 'ico', [-0.04 + k * 0.03, 0.14, 0.34 + (k % 2) * 0.03], [0.03, 0.02, 0.03], k, '#3a2418');   // 咖啡粉堆
      P(B, 'box', [-0.2, 0.52, 0.226], [0.08, 0.04, 0.01], 0, '', 'green');                                   // 計時器
      P(B, 'cyl', [-0.3, 0.1, 0.16], [0.1, 0.14, 0.1], 0, '#d9c3a0');                                         // 豆袋
      P(B, 'box', [-0.3, 0.18, 0.2], [0.07, 0.04, 0.01], 0, '#c0553a');
      tag(P, B, 0.24, 0.12, 0.34, '#3e7c8c');
    },
    2: (P, B) => {                                                                                              // 收銀機
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) P(B, 'box', [-0.18 + c * 0.12, 0.465, 0.04 + r * 0.08], [0.08, 0.016, 0.06], 0, (r + c) % 5 === 0 ? '#c0553a' : '#e9e2d6');   // 按鍵
      P(B, 'rbox', [0.34, 0.43, -0.1], [0.14, 0.04, 0.12], 0, '#4a4039');                                     // 刷卡機
      P(B, 'box', [0.34, 0.455, -0.1], [0.08, 0.01, 0.05], 0, '', 'green');
      P(B, 'box', [-0.36, 0.42, 0.18], [0.14, 0.004, 0.18], 0, '#fbf8f2');                                    // 收據紙
      P(B, 'cyl', [-0.36, 0.46, -0.1], [0.07, 0.08, 0.07], 0, '#e6dfd0');                                     // 紙捲
      P(B, 'rbox', [-0.3, 0.46, 0.0], [0.14, 0.06, 0.1], 0, WOOD_D);                                          // 小費罐
      P(B, 'cyl', [-0.3, 0.53, 0.0], [0.09, 0.02, 0.09], 0, '#e9c24a');
      tag(P, B, 0.0, 0.1, 0.36, '#3e7c8c');
    },
    3: (P, B) => {                                                                                              // 甜點櫃
      for (let i = 0; i < 4; i++) P(B, 'cyl', [-0.3 + i * 0.2, 0.465, 0.05], [0.16, 0.012, 0.16], 0, '#fbf8f2');   // 盤子
      for (let i = 0; i < 3; i++) P(B, 'sphere', [-0.25 + i * 0.25, 0.8, -0.05], [0.07, 0.04, 0.07], 0, ['#c0553a', '#f6e7b8', '#d9534f'][i]);   // 糖霜／櫻桃
      P(B, 'box', [0, 0.6, 0.285], [0.88, 0.46, 0.008], 0, GLASS, 'glass');                                   // 玻璃門
      P(B, 'box', [0, 0.6, 0.292], [0.012, 0.46, 0.008], 0, DARK);
      P(B, 'rbox', [0.38, 0.6, 0.3], [0.03, 0.12, 0.02], 0, STEEL);                                           // 把手
      for (let i = 0; i < 3; i++) tag(P, B, -0.3 + i * 0.3, 0.4, 0.33, ['#9c563f', '#4a6472', '#b49257'][i]); // 價格牌
      P(B, 'cyl', [0.34, 0.9, 0.0], [0.2, 0.035, 0.2], 0, '#efebe3'); P(B, 'dome', [0.34, 0.95, 0.0], [0.2, 0.12, 0.2], 0, GLASS, 'glass');   // 清玻璃蛋糕罩
      P(B, 'cyl', [0.34, 0.93, 0.0], [0.1, 0.05, 0.1], 0, '#c89872');
    }
  };
  ARCH.forEach((fn, i) => { ARCH[i] = (P, B) => { const h = fn(P, B); if (DETAIL[i]) DETAIL[i](P, B); return h; }; });   // 每個造型都再疊上一層細節

  // 區域中央的「系統核心」：圓形吧台＋吊燈＋咖啡杯招牌
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.06, 0], [1.15, 0.12, 1.15], 0, DARK);
    P(B, 'cyl', [0, 0.3, 0], [1.0, 0.36, 1.0], 0, WOOD);
    P(B, 'cyl', [0, 0.49, 0], [1.03, 0.025, 1.03], 0, BRASS);                                                // 黃銅飾條
    P(B, 'cyl', [0, 0.54, 0], [1.08, 0.06, 1.08], 0, CREAM);
    P(B, 'cyl', [0, 0.95, 0], [0.1, 0.76, 0.1], 0, DARK);                                                    // 黑鐵立柱
    for (let k = 0; k < 3; k++) {                                                                             // 三盞工業風吊燈
      const a = k * Math.PI * 2 / 3 + 0.5;
      P(B, 'cyl', [Math.cos(a) * 0.26, 1.0, Math.sin(a) * 0.26], [0.015, 0.36, 0.015], 0, DARK);
      P(B, 'dome', [Math.cos(a) * 0.26, 0.82, Math.sin(a) * 0.26], [0.18, 0.1, 0.18], 0, BRASS);
      P(B, 'sphere', [Math.cos(a) * 0.26, 0.78, Math.sin(a) * 0.26], [0.08, 0.08, 0.08], 0, '', 'amber');
    }
    P(B, 'cyl', [0, 1.3, 0], [0.5, 0.06, 0.5], 0, WOOD_D);                                                   // 招牌圓盤
    P(B, 'cyl', [0, 1.37, 0], [0.22, 0.14, 0.22], 0, '#f8f4ec');                                             // 咖啡杯
    P(B, 'cyl', [0, 1.44, 0], [0.18, 0.02, 0.18], 0, '#5a3a22');
    P(B, 'torus', [0.13, 1.37, 0], [0.18, 0.18, 0.14], 0, '#f8f4ec');                                       // 杯耳（直立的環，剛好）
    P(B, 'box', [0, 0.22, 0.5], [0.24, 0.26, 0.02], 0, DARK);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3, cx = Math.cos(a) * 0.4, cz = Math.sin(a) * 0.4; P(B, 'cyl', [cx, 0.6, cz], [0.07, 0.07, 0.07], 0, '#f8f4ec'); P(B, 'cyl', [cx, 0.636, cz], [0.055, 0.006, 0.055], 0, '#5a3a22'); }   // 吧台上的一圈杯子
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5], [0.03, 0.3, 0.03], -a, '#6f4a2f'); }   // 吧台板條
    P(B, 'box', [0, 1.3, 0.255], [0.3, 0.025, 0.01], 0, '', 'amber');                                        // 招牌下的燈
    P(B, 'cyl', [0.34, 0.62, 0.3], [0.07, 0.07, 0.07], 0, '#c0693f'); P(B, 'ico', [0.34, 0.7, 0.3], [0.1, 0.08, 0.1], 1, '#4f8a46');   // 小盆栽
    for (let k = 0; k < 3; k++) P(B, 'sphere', [Math.cos(k * 2.1) * 0.12, 1.5 + k * 0.08, Math.sin(k * 2.1) * 0.12], [0.03, 0.03, 0.03], 0, '#ffffff');   // 招牌杯的熱氣
  };

  // ---------- 島緣裝飾：吊燈柱、咖啡桌椅、盆栽 ----------
  // ---------- 每個角色的工作區域（矩形區域）：人站在 stations 的位置，面向旁邊對應的家具 ----------
  // 版面（相對區域中心）：後牆邊 3 個、左牆邊 2 個、右牆邊 2 個；家具放在步道外側（工作站與牆之間，深約 0.3）
  const stations = H => {
    const { rx, rz } = H.SHAPE, bz = -rz + 0.15, lx = -rx + 0.15, rxp = rx - 0.15;
    return {
      PM: [{ x: -rx * 0.6, z: bz, yaw: Math.PI, act: '🧾', label: '收銀台', sway: 'type', say: ['這桌結帳，謝謝', '今天的營業額不錯', '要集點卡嗎？'] }],
      RD: [{ x: 0, z: bz, yaw: Math.PI, act: '☕', label: '烘豆準備區', sway: 'stir', say: ['這批豆子香氣很棒', '冷卻盤再攪一下', '生豆袋要補貨了'] }],
      UI: [{ x: rx * 0.6, z: bz, yaw: Math.PI, act: '🎨', label: '拉花吧台', sway: 'stir', say: ['這杯畫天鵝', '奶泡打得剛剛好', '愛心拉花一杯！'] }],
      SA: [{ x: lx, z: -0.3, yaw: -Math.PI / 2, act: '📦', label: '備貨架', sway: 'look', say: ['牛奶只剩兩箱了', '糖罐要補', '這個月的豆子用量記一下'] }],
      WM: [{ x: lx, z: 0.7, yaw: -Math.PI / 2, act: '🧽', label: '洗滌區', sway: 'stir', say: ['杯子洗好了', '桌面擦乾淨囉', '咖啡渣桶要倒了'] }],
      UX: [{ x: rxp, z: -0.3, yaw: Math.PI / 2, act: '🍽️', label: '出餐口', sway: 'wave', say: ['三號桌的拿鐵好了', '請小心燙', '需要幫您加水嗎？'] }],
      MKT: [{ x: rxp, z: 0.7, yaw: Math.PI / 2, act: '✍️', label: '菜單黑板', sway: 'type', say: ['今日特調寫上去', '新品要拍照上傳', '黑板字再大一點'] }]
    };
  };

  // 矩形區域的裝飾：四角吊燈柱＋每個工作站旁的家具＋前方角落的咖啡桌椅（全部都在 |x|≤hx、|z|≤hz 內）
  const decorateRect = (P, isl, rnd, idx, isHub, H) => {
    const { TOP, SHAPE } = H, { hx, hz, rx, rz } = SHAPE, y = TOP;
    const hxs = hx - 0.03, hzs = hz - 0.03;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {                                          // 四角工業風鑄鐵吊燈柱
      const lx = sx * (hx - 0.14), lz = sz * (hz - 0.14);
      P(null, 'cyl', [lx, y + 0.03, lz], [0.11, 0.06, 0.11], 0, DARK);
      P(null, 'cyl', [lx, y + 0.28, lz], [0.03, 0.5, 0.03], 0, DARK);
      P(null, 'dome', [lx, y + 0.59, lz], [0.18, 0.1, 0.18], 0, DARK);
      P(null, 'sphere', [lx, y + 0.55, lz], [0.08, 0.08, 0.08], 0, '', 'amber');
      H.nightGlow('#ffbe70', 0.42, 0.48, new H.THREE.Vector3(lx, y + 0.55, lz), isl);
      H.nightGlow('#ffaa50', 0.85, 0.22, new H.THREE.Vector3(lx, y + 0.012, lz), isl, true);
    }
    // ---- 後牆邊：收銀台（PM）、烘豆準備區（RD）、拉花吧台（UI）----
    const bx = -rx * 0.6, bz = -hz + 0.2;                                                                  // 收銀台
    P(null, 'rbox', [bx, y + 0.17, bz], [0.84, 0.34, 0.3], 0, WOOD);
    P(null, 'box', [bx, y + 0.36, bz], [0.88, 0.04, 0.34], 0, CREAM);
    P(null, 'rbox', [bx + 0.2, y + 0.45, bz], [0.24, 0.14, 0.18], 0, DARK);
    P(null, 'box', [bx + 0.2, y + 0.46, bz + 0.095], [0.2, 0.1, 0.008], 0, SCR);
    P(null, 'box', [bx + 0.2, y + 0.49, bz + 0.1], [0.15, 0.02, 0.004], 0, SCR_UI);
    P(null, 'cyl', [bx - 0.25, y + 0.4, bz], [0.08, 0.04, 0.08], 0, BRASS);                                // 黃銅服務鈴
    P(null, 'box', [bx - 0.05, y + 0.42, bz + 0.02], [0.16, 0.01, 0.12], 0, '#f4ead8');                      // 帳單
    for (let k = 0; k < 3; k++) P(null, 'rbox', [-0.28 + k * 0.28, y + 0.14, -hz + 0.22 + (k % 2) * 0.05], [0.26, 0.28, 0.2], 0.3 * k, ['#d9c3a0', '#cdb48a', '#e0cdaa'][k]);   // 生豆麻袋
    P(null, 'cyl', [0.0, y + 0.3, -hz + 0.2], [0.04, 0.3, 0.04], 0, STEEL_D);                                // 冷卻盤
    P(null, 'cyl', [0.0, y + 0.46, -hz + 0.2], [0.5, 0.04, 0.5], 0, STEEL);
    for (let k = 0; k < 6; k++) P(null, 'ico', [Math.cos(k * 1.05) * 0.14, y + 0.5, -hz + 0.2 + Math.sin(k * 1.05) * 0.14], [0.07, 0.05, 0.07], k, '#5a3a22');   // 烘好的豆子
    const ex = rx * 0.6;                                                                                    // 拉花吧台＋義式咖啡機
    P(null, 'rbox', [ex, y + 0.17, bz], [0.9, 0.34, 0.3], 0, WOOD);
    P(null, 'box', [ex, y + 0.36, bz], [0.94, 0.04, 0.34], 0, CREAM);
    P(null, 'rbox', [ex + 0.05, y + 0.52, bz], [0.5, 0.26, 0.24], 0, STEEL);
    P(null, 'box', [ex + 0.05, y + 0.54, bz + 0.125], [0.36, 0.05, 0.01], 0, '', 'amber');
    for (const dx of [-0.2, 0.15]) P(null, 'cyl', [ex + dx, y + 0.42, bz + 0.05], [0.08, 0.08, 0.08], 0, '#f8f4ec');   // 杯子
    P(null, 'cyl', [ex - 0.33, y + 0.5, bz + 0.05], [0.07, 0.2, 0.07], 0, '#f2b5c6');                          // 拉花鋼杯
    // ---- 左牆邊：備貨架（SA）、洗滌區（WM）----
    const sx0 = -hx + 0.2;
    P(null, 'rbox', [sx0, y + 0.36, -0.3], [0.3, 0.72, 0.9], 0, WOOD);                                      // 備貨架
    for (let lv = 0; lv < 3; lv++) for (let k = 0; k < 3; k++) P(null, 'cyl', [sx0 + 0.04, y + 0.18 + lv * 0.22, -0.55 + k * 0.25], [0.12, 0.14, 0.12], 0, ['#c8a46a', '#e9dcc3', '#a8603f', '#a8c5a0'][(lv + k) % 4]);
    P(null, 'rbox', [sx0, y + 0.17, 0.7], [0.3, 0.34, 0.8], 0, STEEL);                                      // 洗滌槽
    P(null, 'box', [sx0, y + 0.36, 0.7], [0.32, 0.03, 0.82], 0, STEEL_D);
    P(null, 'box', [sx0 + 0.02, y + 0.33, 0.7], [0.2, 0.04, 0.5], 0, '#6b7a88');
    P(null, 'cyl', [sx0 + 0.1, y + 0.5, 0.45], [0.025, 0.28, 0.025], 0, STEEL_D);                           // 水龍頭
    P(null, 'cyl', [sx0 + 0.18, y + 0.1, 1.2], [0.16, 0.2, 0.16], 0, '#e9c24a');                            // 拖把桶
    P(null, 'cyl', [sx0 + 0.18, y + 0.3, 1.2], [0.02, 0.5, 0.02], 0, '#8b5e3c');
    // ---- 右牆邊：出餐口（UX）、菜單黑板（MKT）----
    const rx0 = hx - 0.2;
    P(null, 'rbox', [rx0, y + 0.19, -0.3], [0.3, 0.38, 0.9], 0, WOOD);                                      // 出餐口
    P(null, 'box', [rx0, y + 0.39, -0.3], [0.34, 0.04, 0.94], 0, CREAM);
    for (let k = 0; k < 3; k++) P(null, 'cyl', [rx0, y + 0.45 + k * 0.02, -0.5 + k * 0.2], [0.17, 0.02, 0.17], 0, '#fbf8f2');   // 盤子
    P(null, 'sphere', [rx0, y + 0.47, 0.08], [0.09, 0.09, 0.09], 0, '#d9534f');
    P(null, 'box', [rx0 + 0.08, y + 0.52, 0.7], [0.06, 0.7, 0.62], 0, DARK);                                // 菜單黑板
    P(null, 'box', [rx0 + 0.045, y + 0.52, 0.7], [0.012, 0.58, 0.5], 0, '#2f3a33');
    for (let k = 0; k < 4; k++) P(null, 'box', [rx0 + 0.04, y + 0.7 - k * 0.12, 0.7 + (k % 2) * 0.04], [0.012, 0.025, 0.3 - (k % 2) * 0.1], 0, '', 'white');   // 粉筆字
    P(null, 'cyl', [rx0 + 0.08, y + 0.14, 0.52], [0.03, 0.28, 0.03], 0, DARK);
    P(null, 'cyl', [rx0 + 0.08, y + 0.14, 0.88], [0.03, 0.28, 0.03], 0, DARK);
    // ---- 前方兩個角落的歐風小圓桌與曲木椅（寫實訂製，取代卡通 GLB）----
    for (const sx of [-1, 1]) {
      if (isHub) continue;
      const x = sx * (rx - 0.45), z = rz - 0.42;
      P(null, 'cyl', [x, y + 0.018, z], [0.22, 0.032, 0.22], 0, DARK);
      P(null, 'cyl', [x, y + 0.175, z], [0.036, 0.31, 0.036], 0, DARK);
      P(null, 'cyl', [x, y + 0.34, z], [0.38, 0.026, 0.38], 0, CREAM);                                       // 洞石圓桌面
      P(null, 'cyl', [x, y + 0.34, z], [0.39, 0.012, 0.39], 0, BRASS);                                       // 黃銅滾邊
      for (const s of [-1, 1]) {
        const cx2 = x + 0.32 * s;
        P(null, 'cyl', [cx2, y + 0.105, z], [0.028, 0.21, 0.028], 0, DARK);
        P(null, 'cyl', [cx2, y + 0.015, z], [0.16, 0.022, 0.16], 0, DARK);
        P(null, 'cyl', [cx2, y + 0.215, z], [0.17, 0.028, 0.17], 0, WOOD_D);                                 // 胡桃木座墊
        P(null, 'box', [cx2 + s * 0.075, y + 0.31, z], [0.02, 0.17, 0.15], 0, WOOD_D);                       // 椅背
      }
      P(null, 'cyl', [x + 0.06, y + 0.385, z - 0.03], [0.065, 0.065, 0.065], 0, '#efebe3');
    }
    // 後方角落：紅陶大型盆栽＋黑鐵罩落地燈
    for (const sx of [-1, 1]) {
      const px = sx * (rx - 0.45), pz = -rz + 0.56, s = 0.9;
      P(null, 'cyl', [px, y + 0.12 * s, pz], [0.22 * s, 0.24 * s, 0.22 * s], 0, POT);
      P(null, 'cyl', [px, y + 0.245 * s, pz], [0.18 * s, 0.01, 0.18 * s], 0, SOIL);
      P(null, 'cyl', [px, y + 0.38 * s, pz], [0.024 * s, 0.26 * s, 0.024 * s], 0, '#5a4634');
      for (let l = 0; l < 6; l++) P(null, 'ico', [px + (rnd() - 0.5) * 0.18, y + (0.38 + rnd() * 0.24) * s, pz + (rnd() - 0.5) * 0.18], [0.18 * s, 0.2 * s, 0.18 * s], rnd() * 3, LEAF[l % 4]);
      const lx2 = px + sx * 0.3;
      P(null, 'cyl', [lx2, y + 0.015, pz], [0.16, 0.03, 0.16], 0, DARK);
      P(null, 'cyl', [lx2, y + 0.36, pz], [0.024, 0.68, 0.024], 0, DARK);
      P(null, 'dome', [lx2, y + 0.72, pz], [0.18, 0.11, 0.18], 0, DARK);
      P(null, 'sphere', [lx2, y + 0.68, pz], [0.065, 0.065, 0.065], 0, '', 'amber');
    }
    try {                                                                                                  // ---- 精細層（包起來，出錯不影響原本的裝飾）----
      // 串燈：後牆上方一排小燈泡
      for (let k = 0; k < 9; k++) {
        const t = k / 8, lx2 = -hx + 0.3 + t * (2 * hx - 0.6), ly = y + 0.95 - Math.sin(t * Math.PI) * 0.12;
        P(null, 'sphere', [lx2, ly, -hz + 0.1], [0.05, 0.05, 0.05], 0, '', k % 3 === 0 ? 'orange' : 'yellow');
      }
      P(null, 'box', [0, y + 0.99, -hz + 0.08], [2 * hx - 0.5, 0.012, 0.012], 0, DARK);                    // 串燈的線
      // 遮陽條紋雨棚（後牆上緣）
      for (let k = 0; k < 8; k++) P(null, 'box', [-hx + 0.4 + k * ((2 * hx - 0.8) / 7), y + 1.06, -hz + 0.16], [(2 * hx - 0.8) / 8 - 0.01, 0.03, 0.22], 0, k % 2 ? CREAM : '#b5603f');
      // 收銀台：點心籃、價目卡、集點卡
      P(null, 'rbox', [bx - 0.3, y + 0.4, bz + 0.1], [0.12, 0.05, 0.08], 0, '#c8a46a');
      P(null, 'box', [bx + 0.0, y + 0.41, bz + 0.12], [0.08, 0.04, 0.01], 0, '#c0553a');
      P(null, 'box', [bx + 0.3, y + 0.4, bz + 0.1], [0.07, 0.02, 0.05], 0, '#a8d5ba');
      // 拉花吧台：雙層杯架、牛奶壺、奶泡拉花杯
      P(null, 'box', [ex + 0.05, y + 0.66, bz - 0.02], [0.46, 0.02, 0.2], 0, STEEL_D);
      for (let k = 0; k < 4; k++) P(null, 'cyl', [ex - 0.14 + k * 0.1, y + 0.7, bz - 0.02], [0.06, 0.05, 0.06], 0, '#f8f4ec');
      P(null, 'cyl', [ex + 0.3, y + 0.43, bz + 0.07], [0.06, 0.1, 0.06], 0, STEEL);
      P(null, 'cyl', [ex - 0.05, y + 0.385, bz + 0.1], [0.08, 0.02, 0.08], 0, '#fbf8f2');
      // 烘豆準備區：豆袋標籤、量匙
      for (let k = 0; k < 3; k++) P(null, 'box', [-0.28 + k * 0.28, y + 0.17, -hz + 0.22 + (k % 2) * 0.05 + 0.1], [0.12, 0.08, 0.01], 0, '#f4ead8');
      // 備貨架：層板
      for (let lv = 0; lv < 3; lv++) P(null, 'box', [sx0 + 0.04, y + 0.28 + lv * 0.22 - 0.1, -0.3], [0.28, 0.01, 0.86], 0, WOOD_D);
      // 洗滌區：杯子瀝水架
      for (let k = 0; k < 4; k++) P(null, 'cyl', [sx0 - 0.02, y + 0.4, 0.5 + k * 0.1], [0.06, 0.06, 0.06], 0, '#f8f4ec');
      // 出餐口：叫號鈴、杯墊
      P(null, 'cyl', [rx0 + 0.06, y + 0.42, -0.62], [0.06, 0.03, 0.06], 0, BRASS);
      // 菜單黑板：木框、小插花
      P(null, 'box', [rx0 + 0.07, y + 0.88, 0.7], [0.07, 0.02, 0.66], 0, WOOD);
      P(null, 'box', [rx0 + 0.07, y + 0.16, 0.7], [0.07, 0.02, 0.66], 0, WOOD);
      P(null, 'cyl', [rx0 - 0.02, y + 0.07, 1.05], [0.07, 0.14, 0.07], 0, '#c0693f');
      P(null, 'ico', [rx0 - 0.02, y + 0.2, 1.05], [0.1, 0.1, 0.1], 1, '#6aa257');
      // 咖啡桌：桌巾與小花瓶
      for (const sx of [-1, 1]) { const x = sx * (rx - 0.45), z = rz - 0.42;
        P(null, 'cyl', [x - 0.1, y + 0.375, z + 0.04], [0.03, 0.07, 0.03], 0, '#a8d5ba');
        P(null, 'cyl', [x - 0.1, y + 0.4, z + 0.04], [0.025, 0.015, 0.025], 0, '#f2b5c6'); }
    } catch (e) { /* 精細層失敗就略過 */ }
  };

  const decorateHex = (P, isl, rnd, idx, isHub, H) => {
    const { TOP, ISLE } = H;
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 2 + k * Math.PI / 3, vx = Math.cos(a), vz = -Math.sin(a);
      const lx = vx * 1.92 * ISLE, lz = vz * 1.92 * ISLE;
      P(null, 'cyl', [lx, TOP + 0.03, lz], [0.1, 0.06, 0.1], 0, DARK);                                     // 燈柱
      P(null, 'cyl', [lx, TOP + 0.27, lz], [0.03, 0.5, 0.03], 0, BRASS);
      P(null, 'sphere', [lx, TOP + 0.56, lz], [0.15, 0.15, 0.15], 0, '', 'amber');
      H.nightGlow('#ffb454', 0.5, 0.65, new H.THREE.Vector3(lx, TOP + 0.56, lz), isl);
      H.nightGlow('#ff9d3a', 1.0, 0.3, new H.THREE.Vector3(lx, TOP + 0.012, lz), isl, true);
      if (k === 3 && !isHub) continue;                                                                       // 前方留給主機
      const b = a + Math.PI / 6;
      const ex = Math.cos(b) * 1.68 * H.ISLE, ez = -Math.sin(b) * 1.68 * H.ISLE;
      if (k % 2 === 0 || isHub) {
        const rot = rnd() * 3;                                                                               // 咖啡桌＋兩張凳子
        if (G(P, null, 'tableRound', [ex, TOP, ez], [0.6, 0.95, 0.55], rot)) {                                // GLB 圓桌＋吧台凳
          for (const s of [-1, 1]) {
          const pos = [ex + Math.cos(rot) * 0.36 * s, TOP, ez + Math.sin(rot) * 0.36 * s];
          if (!G(P, null, 'stoolBar', pos, [0.8, 0.55, 0.8], Math.atan2(-Math.cos(rot) * s, -Math.sin(rot) * s), { carpet: ['#c0553a', '#3e7c8c', '#d19a2e'][(idx + k) % 3] })) P(null, 'cyl', [pos[0], pos[1] + 0.12, pos[2]], [0.18, 0.24, 0.18], 0, '#b4563c');
        }
        } else {
        P(null, 'cyl', [ex, TOP + 0.17, ez], [0.05, 0.34, 0.05], 0, DARK);
        P(null, 'cyl', [ex, TOP + 0.35, ez], [0.4, 0.04, 0.4], 0, CREAM);
        P(null, 'cyl', [ex, TOP + 0.02, ez], [0.2, 0.04, 0.2], 0, DARK);
        for (const s of [-1, 1]) {
          const sx = ex + Math.cos(rot) * 0.36 * s, sz = ez + Math.sin(rot) * 0.36 * s;
          P(null, 'cyl', [sx, TOP + 0.1, sz], [0.04, 0.2, 0.04], 0, DARK);
          P(null, 'cyl', [sx, TOP + 0.21, sz], [0.17, 0.05, 0.17], 0, ['#c0553a', '#3e7c8c', '#d19a2e'][(idx + k) % 3]);
        }
        }
        P(null, 'cyl', [ex + 0.05, TOP + 0.4, ez - 0.03], [0.07, 0.07, 0.07], 0, '#f8f4ec');                // 桌上的杯子
      } else {
        const s = 0.7 + rnd() * 0.25;                                                                        // 盆栽
        if (G(P, null, 'pottedPlant', [ex, TOP, ez], 1.1 + s * 0.3, rnd() * 6)) continue;
        P(null, 'cyl', [ex, TOP + 0.12 * s, ez], [0.2 * s, 0.24 * s, 0.2 * s], 0, '#c0693f');
        for (let l = 0; l < 5; l++) P(null, 'ico', [ex + (rnd() - 0.5) * 0.2, TOP + (0.3 + rnd() * 0.25) * s, ez + (rnd() - 0.5) * 0.2], [0.2 * s, 0.22 * s, 0.2 * s], rnd() * 3, ['#4f8a46', '#6aa257', '#3f7a45'][l % 3]);
      }
    }
  };

  const decorate = (P, isl, rnd, idx, isHub, H) => (H.SHAPE && H.SHAPE.type === 'rect' ? decorateRect : decorateHex)(P, isl, rnd, idx, isHub, H);

  // ---------- 空格子：還沒有系統的區域也鋪地板、放擺設，不留整塊空色塊 ----------
  const assemble = (P, ctx, H) => {
    const { TOP, mulberry32 } = H;
    for (const c of ctx.emptyCells) {
      const { x, z } = c, rnd = mulberry32(Math.round(x * 13 + z * 7) + 5);
      if (ctx.addFloor) ctx.addFloor(x, z, false);
      const at = (kind, px, py, pz, s, rot, col, glow) => P(null, kind, [x + px, TOP + py, z + pz], s, rot, col, glow);
      const plant = (px, pz, s) => {
        at('cyl', px, 0.11 * s, pz, [0.24 * s, 0.22 * s, 0.24 * s], 0, POT);
        for (let l = 0; l < 7; l++) at('ico', px + (rnd() - 0.5) * 0.24 * s, (0.32 + rnd() * 0.24) * s, pz + (rnd() - 0.5) * 0.24 * s, [0.2 * s, 0.24 * s, 0.2 * s], rnd() * 3, LEAF[l % LEAF.length]);
      };
      at('cyl', 0, 0.004, 0, [2.7, 0.006, 2.7], 0, '#c9a877'); at('cyl', 0, 0.007, 0, [2.5, 0.006, 2.5], 0, '#e3cfa8');   // 編織圓毯
      for (const [tx, tz, n] of [[-0.62, -0.5, 3], [0.68, -0.38, 3], [0.05, 0.72, 4]]) {
        at('cyl', tx, 0.015, tz, [0.3, 0.03, 0.3], 0, DARK); at('cyl', tx, 0.2, tz, [0.04, 0.38, 0.04], 0, DARK);
        at('cyl', tx, 0.4, tz, [0.58, 0.03, 0.58], 0, CREAM);
        at('cyl', tx + 0.08, 0.435, tz, [0.07, 0.05, 0.07], 0, '#ffffff'); at('cyl', tx - 0.1, 0.42, tz + 0.05, [0.13, 0.012, 0.13], 0, '#ffffff'); at('ico', tx - 0.1, 0.445, tz + 0.05, [0.07, 0.05, 0.07], 0, COPPER);
        for (let k = 0; k < n; k++) {
          const a = k / n * Math.PI * 2 + tx, sx = tx + Math.cos(a) * 0.46, sz = tz + Math.sin(a) * 0.46;
          at('cyl', sx, 0.12, sz, [0.05, 0.22, 0.05], 0, DARK); at('cyl', sx, 0.24, sz, [0.24, 0.035, 0.24], 0, WOOD_L);
          at('rbox', sx + Math.cos(a) * 0.11, 0.38, sz + Math.sin(a) * 0.11, [0.22, 0.2, 0.025], -a + Math.PI / 2, WOOD);
        }
      }
      for (const [px, pz] of [[-1.45, -1.4], [1.45, -1.4], [-1.45, 1.4], [1.45, 1.4]]) plant(px, pz, 1.15);
    }
  };

  // ---------- 城市外圍的街景：一圈店家、行道樹與路燈 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H, M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    const N = 30;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + rnd() * 0.08, r = 52 + rnd() * 14;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      if (i % 3 === 2) {                                                                                     // 寫實行道樹
        const s = 1 + rnd() * 0.7;
        P(null, 'cyl', [x, 1.2 * s, z], [0.42 * s, 2.4 * s, 0.42 * s], 0, '#5a4634');
        for (let l = 0; l < 5; l++) P(null, 'ico', [x + (rnd() - 0.5) * 2.0 * s, (3 + rnd() * 1.5) * s, z + (rnd() - 0.5) * 2.0 * s], [2.2 * s, 1.9 * s, 2.2 * s], rnd() * 3, LEAF[l % 4]);
        continue;
      }
      const w = 6 + rnd() * 4, h = 5 + rnd() * 5, d = 6, B = M(x, 0, z, face, [w, h, d]);
      P(B, 'box', [0, 0.5, 0], [1, 1, 1], 0, FACADE[i % FACADE.length]);
      P(B, 'hip', [0, 1.08, 0], [1.08, 0.22, 1.08], 0, ['#7c4b3c', '#4a5662', '#5b4b40'][i % 3]);
      const cols = Math.max(2, Math.round(w / 2.2)), rows = Math.max(2, Math.round(h / 2.6));
      for (let c = 0; c < cols; c++) for (let rr = 0; rr < rows; rr++) {
        if (rnd() < 0.3) continue;
        P(B, 'box', [(c + 0.5) / cols - 0.5, 0.2 + (rr + 0.5) / rows * 0.7, 0.502], [0.45 / cols, 0.42 / rows, 0.01], 0, '', 'amber');
      }
      P(B, 'box', [0, 0.08, 0.504], [0.9, 0.16, 0.01], 0, DARK);                                             // 店面門框
    }
  };

  // ---------- 主機：咖啡烘豆機（黃燈冒煙、紅燈著火） ----------
  const server = (rack, h) => {
    const { THREE, mat, mesh, geo, BOX, CYL, SPH_LO } = h;
    const cone = geo('cafe-cone', () => new THREE.ConeGeometry(1, 1, 16));
    rack.add(mesh(BOX, mat(DARK), [0, 0.03, 0], [0.52, 0.06, 0.4]));                                        // 底座
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) rack.add(mesh(CYL, mat(STEEL_D, { metalness: 0.4 }), [sx * 0.2, 0.15, sz * 0.14], [0.02, 0.2, 0.02]));
    rack.add(mesh(BOX, mat('#4a3228'), [0, 0.32, 0], [0.46, 0.26, 0.32]));                                  // 機身
    rack.add(mesh(CYL, mat(COPPER, { metalness: 0.6, roughness: 0.35 }), [0.0, 0.34, 0.2], [0.13, 0.04, 0.13], [Math.PI / 2, 0, 0])); // 前方的滾筒蓋
    rack.add(mesh(CYL, mat('#8a5a38', { metalness: 0.5 }), [0, 0.56, 0], [0.12, 0.12, 0.12]));              // 豆斗
    rack.add(mesh(cone, mat('#8a5a38', { metalness: 0.5 }), [0, 0.7, 0], [0.13, 0.12, 0.13]));
    rack.add(mesh(CYL, mat(STEEL_D, { metalness: 0.5 }), [0.13, 0.7, -0.08], [0.025, 0.36, 0.025]));         // 煙囪
    const leds = [];
    for (let k = 0; k < 3; k++) { const led = mesh(BOX, h.ledMat, [-0.12 + k * 0.06, 0.4, 0.162], [0.035, 0.03, 0.01], [0, 0, 0], false); rack.add(led); leds.push(led); }
    const tip = mesh(SPH_LO, h.ledMat, [0.13, 0.9, -0.08], [0.02, 0.02, 0.02], [0, 0, 0], false);
    rack.add(tip);
    return { leds, tip, fan: null, smokeY: 0.92, fireY: 0.45 };
  };

  // ---------- AI 員工：送餐機器人（托盤上有杯子，貓耳螢幕臉） ----------
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, geo, BOX, CYL, SPH, SPH_LO } = h;
    const body = new THREE.Group();
    const cone = geo('cafe-cone', () => new THREE.ConeGeometry(1, 1, 16));
    const white = mat('#f6f2ea', { roughness: 0.4 }), accent = mat(pl.color, { roughness: 0.4 });
    body.add(mesh(CYL, mat('#3a3330', { roughness: 0.6 }), [0, 0.035, 0], [0.12, 0.05, 0.12]));              // 底盤
    body.add(mesh(CYL, white, [0, 0.15, 0], [0.095, 0.2, 0.095]));                                          // 身體
    body.add(mesh(CYL, accent, [0, 0.19, 0], [0.099, 0.03, 0.099]));                                        // 身上的色帶（平台色）
    const tray = new THREE.Group(); tray.position.set(0, 0.27, 0.04); body.add(tray);
    tray.add(mesh(CYL, mat(STEEL, { metalness: 0.5, roughness: 0.35 }), [0, 0, 0], [0.12, 0.012, 0.12]));   // 托盤
    tray.add(mesh(CYL, mat('#fbf8f2'), [-0.04, 0.026, 0], [0.026, 0.04, 0.026]));                           // 咖啡杯
    tray.add(mesh(CYL, mat('#5a3a22'), [-0.04, 0.046, 0], [0.022, 0.004, 0.022], [0, 0, 0], false));
    tray.add(mesh(CYL, mat('#f2b5c6'), [0.05, 0.02, 0.01], [0.03, 0.03, 0.03]));                            // 小點心
    const head = new THREE.Group(); head.position.set(0, 0.4, 0); body.add(head);
    head.add(mesh(SPH, white, [0, 0, 0], [0.085, 0.07, 0.075]));
    const ears = [-1, 1].map(s => {                                                                          // 貓耳
      const ear = new THREE.Group(); ear.position.set(s * 0.055, 0.05, 0); ear.rotation.z = -s * 0.25; head.add(ear);
      ear.add(mesh(cone, white, [0, 0.02, 0], [0.035, 0.06, 0.035]));
      ear.add(mesh(cone, accent, [0, 0.015, 0.012], [0.02, 0.04, 0.02], [0, 0, 0], false));
      return ear;
    });
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#2a201b', pl.eye, 'idle', 'arc') });  // 螢幕臉
    head.add(mesh(BOX, faceMat, [0, -0.002, 0.067], [0.11, 0.055, 0.006], [0, 0, 0], false));
    const tip = mesh(SPH_LO, mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.5 }), [0, 0.085, 0], [0.012, 0.012, 0.012], [0, 0, 0], false);
    head.add(tip);
    return {
      body, tip,
      setFace(state) { faceMat.map = h.faceTexture('#2a201b', pl.eye, state, state === 'working' || state === 'thinking' ? 'round' : 'arc'); faceMat.needsUpdate = true; },
      update(time, st, busy) {                                                                               // 工作中：耳朵抖動、托盤輕輕晃
        ears[0].rotation.z = 0.25 + (busy ? Math.sin(time * 9) * 0.12 : 0);
        ears[1].rotation.z = -0.25 - (busy ? Math.sin(time * 9 + 1) * 0.12 : 0);
        tray.rotation.z = busy ? Math.sin(time * 5) * 0.03 : 0;
        head.rotation.z = st.state === 'waiting' ? Math.sin(time * 6) * 0.12 : 0;
      }
    };
  };


  // ---------- LLM 監控室：胡桃木格柵吧台牆＋12 座工業風橡木鐵件控台 ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.5 + (k % 6) * 0.6, z: k < 6 ? 1.0 : 1.75, yaw: Math.PI });     // 前排 6 張、後排 6 張，面向後牆（-z）
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.74, y: 1.05, z: -1.74, w: 0.68, h: 0.62, yaw: 0 });
  const monitorRoom = (P, B) => {
    P(B, 'box', [0, 1.0, -1.35], [3.16, 1.52, 0.06], 0, WOOD_D);                                // 胡桃木底牆
    for (let i = 0; i < 44; i++) P(B, 'box', [-1.52 + i * 0.0706, 1.0, -1.315], [0.036, 1.48, 0.025], 0, i % 3 ? WOOD : WOOD_L);
    P(B, 'box', [0, 1.78, -1.35], [3.24, 0.06, 0.11], 0, DARK);                                 // 黑鐵上樑
    P(B, 'box', [0, 0.22, -1.35], [3.24, 0.05, 0.1], 0, DARK);
    P(B, 'box', [-1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'green');
    P(B, 'box', [1.42, 1.62, -1.3], [0.16, 0.04, 0.01], 0, '', 'amber');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      // 橡木桌板＋黑鐵方管桌腳
      P(B, 'box', [s.x, 0.41, z - 0.3], [0.54, 0.03, 0.32], 0, WOOD_L);
      for (const sx of [-0.24, 0.24]) P(B, 'box', [s.x + sx, 0.2, z - 0.3], [0.024, 0.39, 0.28], 0, DARK);
      // 霧黑 POS 點單螢幕
      P(B, 'box', [s.x, 0.43, z - 0.38], [0.11, 0.01, 0.07], 0, DARK);
      P(B, 'box', [s.x, 0.49, z - 0.395], [0.024, 0.11, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.56, z - 0.39], [0.3, 0.18, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.56, z - 0.381], [0.28, 0.16, 0.002], 0, SCR);
      P(B, 'box', [s.x, 0.605, z - 0.379], [0.24, 0.022, 0.002], 0, k % 2 ? SCR_UI : '#4a6258');
      // 工業風皮革鐵腳高腳椅
      P(B, 'cyl', [s.x, 0.02, z], [0.22, 0.03, 0.22], 0, DARK);
      P(B, 'cyl', [s.x, 0.135, z], [0.032, 0.21, 0.032], 0, DARK);
      P(B, 'cyl', [s.x, 0.25, z], [0.24, 0.045, 0.24], 0, k % 2 ? '#6e4532' : '#4a382d');
      P(B, 'rbox', [s.x, 0.38, z + 0.11], [0.22, 0.18, 0.026], 0, '#4a382d');
    }
  };

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  const SCENE = {
    id: 'cafe', name: '咖啡廳', icon: '☕',
    brand: { title: '☕ 咖啡廳監控', blurb: '每個區域是店裡的一角，最多放 6 台設備，每台設備是一支 API。設備頂上的燈號反映最近 1 小時的狀況，烘豆機冒煙就是出事了。中央是 LLM 吧台：後牆黑板螢幕顯示訂閱額度，每個工作中的 AI Session 是一位店員機器人，坐在吧台前做事。' },
    terms: { system: '區', hub: 'LLM 吧台' },
    agentHome: 'hub',
    minutes: 1050,
    layout: { maxApis: 6, shape: 'rect', plate: { w: 3.6, d: 3.6 }, spacing: 1.0, links: false, groundFlush: true },
    world: {
      terrain: false, noFireflies: false, noBob: true, clouds: false,
      hdri: 'island/assets/pbr/sky_1k.hdr',
      ao: true,
      envIntensity: 0.54,
      ground: { day: '#b3aca0', night: '#1f2633', deepDay: '#969188', deepNight: '#121824' },
      groundTex: { scale: 0.14, draw: (g) => {
        g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 256; y += 32) {
          const off = (y / 32) % 2 ? 32 : 0;
          for (let x = -off; x < 256; x += 64) {
            const v = 114 + ((x * 11 + y * 17) % 28);
            g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1.5, y + 1.5, 61, 29);
            g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 2, y + 2, 59, 2);
          }
          g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y, 256, 2);
        }
      } },
      backdrop
    },
    pad: {
      tex: { top: { base: ['#b5936f', '#ab8967', '#bea07c', '#a88765'], draw: plank }, pave: { base: '#dfd5c3', draw: checker }, path: { base: '#8d5b44', draw: terracotta } },
      pbr: {
        room: {
          map: 'island/assets/pbr/wood_color.jpg',
          normal: 'island/assets/pbr/wood_normal.jpg',
          rough: 'island/assets/pbr/wood_rough.jpg',
          repeat: 0.9, normalScale: 0.55, roughness: 0.74, tint: '#ead7bc'
        },
        hub: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.8, normalScale: 0.5, roughness: 0.72, tint: '#d8d2c8'
        }
      },
      noPlaza: true, noPath: true,
      seam: 0.01, lip: WOOD_D, plazaEdge: BRASS, glow: '#f2c88b', roughness: 0.74,
      underside: { type: 'none' }
    },
    assemble,
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>☕</i>LLM 吧台', noTanks: true,
      screens: { max: 4, at: screenAt },          // 後牆的動態額度螢幕：每個訂閱帳號一塊（island.js 畫）
      seats: { count: SEATS, at: seatAt },        // 座位：工作中的 Session 機器人就坐在這裡（crew.js 用）
      coreGeo: 'sphere', coreScale: [0.26, 0.26, 0.26], coreY: 1.85, coreColor: '#f5e2c0', coreEmissive: '#e6a856', rings: false, glass: false, glow: '#f2c88b',
      tank: { cap: BRASS, base: WOOD_D, metal: 0.5 },
      body(P, B) {
        P(B, 'cyl', [0, 0.08, 0], [1.7, 0.16, 1.7], 0, DARK);
        P(B, 'cyl', [0, 0.42, 0], [1.5, 0.56, 1.5], 0, WOOD);
        P(B, 'cyl', [0, 0.52, 0], [1.53, 0.03, 1.53], 0, BRASS);                                             // 黃銅飾環
        P(B, 'cyl', [0, 0.74, 0], [1.58, 0.08, 1.58], 0, CREAM);
        P(B, 'cyl', [0, 0.92, 0], [1.0, 0.3, 1.0], 0, WOOD_D);
        P(B, 'rbox', [0, 1.2, 0], [0.62, 0.36, 0.5], 0, STEEL);                                              // 中央不鏽鋼義式咖啡機
        for (const x of [-0.18, 0.18]) P(B, 'cyl', [x, 1.14, 0.26], [0.12, 0.08, 0.12], 0, DARK);
        P(B, 'box', [0, 1.28, 0.255], [0.4, 0.04, 0.015], 0, DARK);
        P(B, 'dome', [0, 1.36, 0], [1.3, 0.55, 1.3], 0, '#5a3d2b');                                          // 深胡桃色金屬遮篷
        P(B, 'cyl', [0, 1.36, 0], [1.32, 0.03, 1.32], 0, BRASS);
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; P(B, 'cyl', [Math.cos(a) * 0.66, 0.94, Math.sin(a) * 0.66], [0.042, 0.8, 0.042], 0, DARK); }
        P(B, 'rbox', [0, 0.32, 0.74], [0.42, 0.42, 0.1], 0, DARK);
        P(B, 'box', [0, 0.32, 0.795], [0.32, 0.32, 0.01], 0, WOOD_D);
        try {                                                                                                // ---- 精細層 ----
          for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; P(B, 'box', [Math.cos(a) * 0.75, 0.42, Math.sin(a) * 0.75], [0.05, 0.5, 0.04], -a, WOOD_D); }
          P(B, 'cyl', [0, 0.78, 0], [1.6, 0.012, 1.6], 0, BRASS);
          for (const x of [-0.18, 0.18]) { P(B, 'box', [x, 1.12, 0.38], [0.04, 0.03, 0.14], 0, '#1b1715'); P(B, 'cyl', [x, 1.03, 0.34], [0.07, 0.04, 0.07], 0, '#efebe3'); }
          P(B, 'cyl', [0.34, 1.15, 0.2], [0.03, 0.26, 0.03], 0, STEEL_D);
          P(B, 'sphere', [-0.12, 1.34, 0.26], [0.028, 0.028, 0.028], 0, '', 'green');
          P(B, 'sphere', [0.12, 1.34, 0.26], [0.028, 0.028, 0.028], 0, '', 'amber');
          P(B, 'box', [0, 1.4, 0], [0.64, 0.03, 0.52], 0, STEEL_D);
          for (let k = 0; k < 4; k++) P(B, 'cyl', [-0.2 + k * 0.13, 1.45, 0], [0.07, 0.06, 0.07], 0, '#efebe3');
          for (const [x, z] of [[-0.62, 0.78], [0.62, 0.78], [0, -0.95]]) { P(B, 'cyl', [x, 1.55, z], [0.012, 0.5, 0.012], 0, DARK); P(B, 'dome', [x, 1.28, z], [0.2, 0.12, 0.2], 0, DARK); P(B, 'sphere', [x, 1.24, z], [0.075, 0.075, 0.075], 0, '', 'amber'); }
          for (let k = 0; k < 3; k++) P(B, 'cyl', [-0.62 + k * 0.1, 0.84, 0.5], [0.07, 0.1, 0.07], 0, ['#dcd2be', '#9c563f', '#7b9a7a'][k]);
          P(B, 'box', [0.6, 0.86, 0.45], [0.14, 0.14, 0.02], 0, '#2b322e');
          P(B, 'cyl', [0.62, 0.8, 0.4], [0.22, 0.03, 0.22], 0, '#efebe3'); P(B, 'dome', [0.62, 0.86, 0.4], [0.2, 0.14, 0.2], 0, GLASS, 'glass');
          P(B, 'cyl', [-0.6, 0.8, -0.3], [0.1, 0.1, 0.1], 0, POT); P(B, 'ico', [-0.6, 0.9, -0.3], [0.16, 0.14, 0.16], 1, LEAF[0]);
          P(B, 'box', [0, 1.52, -1.22], [2.2, 0.03, 0.2], 0, WOOD);
          for (let k = 0; k < 8; k++) P(B, 'cyl', [-0.95 + k * 0.27, 1.59, -1.22], [0.08, 0.1, 0.08], 0, ['#efebe3', '#dfd5c3', '#c8b496', '#f4f0e8'][k % 4]);
          for (let k = 0; k < 6; k++) P(B, 'cyl', [-0.8 + k * 0.32, 1.66, -1.14], [0.06, 0.16, 0.06], 0, ['#8c5438', '#52657a', '#4e6f4a', '#b49257', '#9c4c3a', '#446872'][k]);
          P(B, 'box', [1.15, 0.4, 0.62], [0.4, 0.5, 0.03], 0, WOOD_D);
          P(B, 'box', [1.15, 0.4, 0.64], [0.34, 0.44, 0.01], 0, '#2a302c');
          for (let k = 0; k < 3; k++) P(B, 'box', [1.15, 0.5 - k * 0.1, 0.65], [0.24 - k * 0.04, 0.018, 0.005], 0, CREAM);
          // 工業風落地燈＋紅陶大盆栽（取代 GLB）
          P(B, 'cyl', [1.3, 0.015, 0.3], [0.18, 0.03, 0.18], 0, DARK);
          P(B, 'cyl', [1.3, 0.4, 0.3], [0.025, 0.76, 0.025], 0, DARK);
          P(B, 'dome', [1.3, 0.79, 0.3], [0.2, 0.12, 0.2], 0, DARK);
          P(B, 'sphere', [1.3, 0.75, 0.3], [0.065, 0.065, 0.065], 0, '', 'amber');
          P(B, 'cyl', [-1.2, 0.12, 0.6], [0.2, 0.24, 0.2], 0, POT);
          P(B, 'cyl', [-1.2, 0.245, 0.6], [0.16, 0.01, 0.16], 0, SOIL);
          for (let l = 0; l < 5; l++) P(B, 'ico', [-1.2 + Math.cos(l * 1.25) * 0.08, 0.36 + (l % 2) * 0.08, 0.6 + Math.sin(l * 1.25) * 0.08], [0.18, 0.2, 0.18], l, LEAF[l % 4]);
        } catch (e) { /* 精細層失敗就略過 */ }
      }
    },
    // 新聞看板：咖啡廳的黑板菜單風格看板，木框＋小層架，面向鏡頭（+z）
    billboard: {
      at: (b, top) => ({ x: (b.min.x + b.max.x) / 2, y: top, z: b.min.z - 1.5, yaw: 0 }),
      screen: { w: 12, h: 6 },
      style: { bg: '#1f2b24', fg: '#f2efe4', accent: '#d9b37c', headerFg: '#2a1c10', header: '☕ 今日特調 · 即時熱門' },
      build(P, B) {
        const WOOD = '#6b4a2f', WOOD_L = '#9a7048', SW = 12, SH = 6, CY = 0.6 + SH / 2;
        for (const s of [-1, 1]) {
          P(B, 'rbox', [s * SW * 0.36, (CY - SH / 2) / 2, -0.15], [0.22, CY - SH / 2, 0.22], 0, WOOD);      // 木腳
          P(B, 'rbox', [s * SW * 0.36, 0.04, -0.15], [0.7, 0.08, 0.6], 0, '#3b2a1c');
        }
        P(B, 'rbox', [0, CY, -0.05], [SW + 0.45, SH + 0.45, 0.16], 0, WOOD);                    // 木框
        P(B, 'box', [0, CY, -0.14], [SW, SH, 0.06], 0, '#26332b');                              // 黑板背面
        P(B, 'box', [0, CY - SH / 2 - 0.32, 0.12], [SW * 0.7, 0.07, 0.3], 0, WOOD_L);            // 粉筆層架
        for (const x of [-0.26, -0.23, 0.19]) P(B, 'box', [x * SW, CY - SH / 2 - 0.27, 0.16], [0.2, 0.04, 0.04], 0, '#f2efe4');
        P(B, 'rbox', [0, CY + SH / 2 + 0.38, -0.05], [SW * 0.38, 0.5, 0.12], 0, WOOD_L);              // 店招
        for (const x of [-0.12, 0, 0.12]) P(B, 'cyl', [x * SW, CY + SH / 2 + 0.75, -0.05], [0.16, 0.26, 0.16], 0, '#f4efe6');   // 咖啡杯
        for (const s of [-1, 1]) P(B, 'sphere', [s * (SW / 2 + 0.1), CY + SH / 2 + 0.3, 0.12], [0.1, 0.1, 0.1], 0, '', 'amber');
        return { x: 0, y: CY, z: 0.05 };
      }
    },
    server, bot,
    packet: { geo: 'cyl', scale: [0.07, 0.1, 0.07], spin: false },
    crew: {
      stations,
      titles: { PM: '店長', SA: '採購', RD: '烘豆師', UX: '外場服務', UI: '拉花師', WM: '清潔維護', MKT: '行銷企劃' },
      lines: {
        PM: L(['今天的客流還不錯', '排班表又要重排了…', '誰把糖罐放到冷藏去了？', '下午茶時段要準備了', '月底對帳對到眼睛花了', '新人第一天就打破兩個杯子', '老客人又來坐一整個下午了', '今天誰負責關店？別又是我', '開會五分鐘，結論是再開一次會', '營業額目標又被總部調高了', '冷氣電費帳單嚇到我了 😱', '週末要不要加開早午餐？'], ['{api} 好像怪怪的，誰去看一下？', '客人開始排隊了，{sys} 區撐得住嗎', '{api} 回應變慢，先記在交班本上', '{sys} 區出單機卡卡的，盯一下'], ['{api} 壞了！先掛「暫停服務」的牌子', '客人在抱怨了，我去道歉', '{api} 罷工了，先改人工點單'], ['🔥 烘豆機著火了！大家先疏散！', '{sys} 區全部先暫停！', '🔥 打給總部！說 {sys} 區今天休息']),
        SA: L(['豆子庫存只剩三天份', '牛奶訂單忘了追加…', '這家供應商又漲價了', '發票還沒對完', '燕麥奶缺貨，要改訂別家', '紙杯尺寸訂錯了，太小一號', '倉庫的糖包堆到天花板了', '比價比了三家，還是最初那家便宜', '叫貨單又被店長退回來', '肉桂粉跟可可粉標籤貼反了', '月底預算只剩一杯美式的錢 ☕', '新的濾紙到貨了，終於'], ['{api} 的用量不太對', '備品好像不夠了', '{api} 一直重送，訂單會不會重複？', '{sys} 區的叫貨系統慢吞吞的'], ['{api} 停擺，要不要先叫備用機？', '我去翻一下維修紀錄', '{api} 掛了，我先打電話人工叫貨'], ['🔥 保險單在哪裡！', '{sys} 區整個要重新叫貨了…', '🔥 先別管庫存了，人先出來！']),
        RD: L(['這批豆子烘得剛剛好', '烘焙曲線再微調一下', '第一爆還沒到…', '聞到焦香了，完美', '今天的濕度對烘豆不太友善', '淺焙還是中焙？吵了一早上', '試喝第五杯，手開始抖了', '冷卻盤的風扇聲音好吵', '這支豆子有莓果味，讚', '生豆挑瑕疵挑到懷疑人生', '烘焙紀錄表又忘了寫…', '有人偷吃我烘好的豆子 😤'], ['{api} 溫度有點飄', '火力是不是太大了？', '{api} 回溫好慢，曲線要歪了', '{sys} 區的排煙扇轉速不穩'], ['{api} 冒煙了！我去關火', '烘豆機的排煙怪怪的', '{api} 的滾筒卡住了，先停機'], ['🔥 烘豆機著火！滅火器！', '我只是調了一下火力啊…', '🔥 這批豆子烘成炭了…快跑']),
        UX: L(['客人找不到洗手間在哪', '菜單的字太小了吧', '點餐動線要再順一點', '座位區太擠了', '五號桌說冷氣太冷', '客人問 Wi-Fi 密碼第十次了', '有人點了一杯「不要咖啡的咖啡」', '外帶杯蓋又不夠用了', '今天走了兩萬步，腿要斷了', '常客說今天的拿鐵比較好喝', '小朋友把糖包當積木玩', '排隊的客人一直看手錶 ⌚'], ['{api} 讓客人等太久了', '出餐速度變慢了', '{api} 叫號延遲，客人在問了', '{sys} 區的點單平板一直轉圈圈'], ['{api} 壞了，客人只能乾等', '先跟客人說明一下狀況', '{api} 掛了，先送客人一杯水壓壓驚'], ['🔥 客人全部撤離中！', '至少先發個道歉的飲料券', '🔥 請大家往門口走，不要慌！']),
        UI: L(['這杯拉花是天鵝！', '菜單的配色再調一下', '杯墊的圖案印歪了', '招牌燈的字體不對', '今天的天鵝長得像鴨子', '奶泡太粗，重打一次', '客人要求拉一隻柴犬…', '鋼杯的尖嘴有點凹了', '拍照的客人比喝的客人多', '鬱金香拉到第七層了 🌷', '新杯子的顏色跟菜單不搭', '拉花比賽下個月，要練習了'], ['{api} 出來的杯子形狀怪怪的', '顯示螢幕的字閃了一下', '{api} 蒸氣忽大忽小，奶泡很難打', '{sys} 區的價目螢幕跑版了'], ['{api} 壞了，螢幕整個黑掉', '先貼個手寫公告吧', '{api} 停了，今天只能畫手寫菜單'], ['🔥 招牌被煙燻黑了…', '我來畫「暫停營業」的海報', '🔥 拉花鋼杯拿去裝水滅火！']),
        WM: L(['地板擦好了', '咖啡渣桶該倒了', '冷氣濾網要清了', '排水孔有點慢', '誰又把奶泡噴到牆上了', '洗碗機的濾網卡滿咖啡渣', '廁所衛生紙又沒了', '下雨天地板超滑，小心', '垃圾分類貼紙被撕掉了', '擦了三次桌子，客人還說黏', '拖把頭要換新的了 🧹', '冰箱底下好像有東西在動…'], ['{api} 附近有水漬', '機器的溫度有點高', '{api} 的電線好像有點燙', '{sys} 區插座跳了一下電'], ['{api} 冒煙，我去切電源', '先把周圍的東西移開', '{api} 在冒煙，抹布先拿開'], ['🔥 滅火器在這裡！大家退後！', '{sys} 區全部斷電！', '🔥 總電源在哪？我來關！']),
        MKT: L(['新品「焦糖海鹽拿鐵」上架', '社群貼文排到下週了', '集點活動反應不錯', '照片要趁光線好的時候拍', '限動點閱率又掉了', '海報的錯字印了五百張…', '網美說要免費喝才肯拍', '第二杯半價要不要再延長？', '雨天優惠的文案想好了', '貼文 hashtag 又被說太多', '會員生日禮要送什麼好呢 🎁', '黑板上的特調名字被擦掉了'], ['{api} 壞了會影響新品活動嗎', '週末活動撐得住嗎？', '{api} 一慢，線上訂單就卡住', '{sys} 區的活動頁載入好慢'], ['{api} 停擺，活動先暫停', '社群上已經有人在問了', '{api} 掛了，優惠券先別發'], ['🔥 新聞！店裡冒煙了！', '我來擬道歉聲明', '🔥 社群小編先別發文！等通知'])
      }
    }
  };
  { const ob = SCENE.hub.body; SCENE.hub.body = (P, B, H) => { ob(P, B, H); monitorRoom(P, B); }; }   // 原本的中央建築照畫，再加上後牆螢幕和座位
  return SCENE;
})();
