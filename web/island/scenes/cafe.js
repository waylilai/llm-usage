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
  const WOOD = '#8b5e3c', WOOD_D = '#6f4a2f', CREAM = '#f3e9d6', STEEL = '#c9ced6', STEEL_D = '#8a9099', COPPER = '#b7653a', DARK = '#2b2522', BRASS = '#c8a46a';
  const PASTEL = ['#f3d9c4', '#d9e8d2', '#f2cfd5', '#d6e3f0', '#f6e7b8', '#e5d6ee'];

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
      }
      g.strokeStyle = 'rgba(30,15,5,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
    }
  };
  const checker = (g) => {                               // 黑白格磁磚（咖啡館經典）
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? 'rgba(60,45,35,.55)' : 'rgba(255,250,240,.55)';
      g.fillRect(x * 32, y * 32, 32, 32);
    }
  };
  const terracotta = (g, rnd) => {                       // 步道：赤陶方磚
    for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) {
      g.fillStyle = `rgba(${150 + rnd() * 40},${70 + rnd() * 20},${40 + rnd() * 15},.35)`;
      g.fillRect(x + 1, y + 1, 30, 30);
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
      P(B, 'box', [0, 0.52, 0.326], [0.5, 0.06, 0.02], 0, '', 'amber');
      for (const x of [-0.28, 0, 0.28]) P(B, 'cyl', [x, 0.76, 0.1], [0.11, 0.07, 0.11], 0, '#f8f4ec');       // 預熱的杯子
      P(B, 'cyl', [0.38, 0.46, 0.32], [0.03, 0.34, 0.03], 0, STEEL_D);                                       // 蒸氣棒
      return 0.82;
    },
    // 1 磨豆機
    (P, B) => {
      P(B, 'rbox', [0, 0.06, 0], [0.7, 0.12, 0.6], 0, DARK);
      P(B, 'rbox', [0, 0.38, 0], [0.5, 0.52, 0.44], 0, '#3a312c');
      P(B, 'box', [0, 0.42, 0.226], [0.3, 0.08, 0.02], 0, '', 'amber');
      P(B, 'cyl', [0, 0.78, 0], [0.4, 0.34, 0.4], 0, '#d8b88a');                                              // 豆槽
      P(B, 'dome', [0, 0.94, 0], [0.42, 0.22, 0.42], 0, '#2b2522');
      P(B, 'box', [0, 0.22, 0.31], [0.16, 0.1, 0.14], 0, STEEL);                                              // 出粉口
      return 1.06;
    },
    // 2 收銀機
    (P, B) => {
      P(B, 'rbox', [0, 0.2, 0], [0.88, 0.4, 0.68], 0, CREAM);
      P(B, 'box', [0, 0.43, 0.1], [0.56, 0.06, 0.34], 0, '#4a4039');                                          // 鍵盤
      P(B, 'rbox', [0, 0.62, -0.12], [0.54, 0.38, 0.06], 0, DARK);
      P(B, 'box', [0, 0.62, -0.083], [0.46, 0.3, 0.01], 0, '', 'cyan');                                       // 螢幕
      P(B, 'box', [0, 0.28, 0.352], [0.5, 0.12, 0.02], 0, WOOD_D);                                            // 錢箱
      P(B, 'sphere', [0.34, 0.5, 0.2], [0.1, 0.1, 0.1], 0, '#d9534f');                                        // 服務鈴
      return 0.84;
    },
    // 3 甜點櫃
    (P, B) => {
      P(B, 'rbox', [0, 0.18, 0], [0.96, 0.36, 0.62], 0, WOOD);
      P(B, 'box', [0, 0.6, 0], [0.9, 0.48, 0.56], 0, '#dcecf6');                                              // 玻璃櫃
      P(B, 'box', [0, 0.46, 0], [0.8, 0.03, 0.5], 0, '', 'amber');
      P(B, 'box', [0, 0.72, 0], [0.8, 0.03, 0.5], 0, '', 'amber');
      for (let i = 0; i < 4; i++) P(B, 'sphere', [-0.3 + i * 0.2, 0.5, 0.05], [0.13, 0.1, 0.13], 0, ['#f2b5c6', '#d9a066', '#f6e7b8', '#8b5e3c'][i]);
      for (let i = 0; i < 3; i++) P(B, 'cyl', [-0.25 + i * 0.25, 0.77, -0.05], [0.14, 0.07, 0.14], 0, ['#e9c08a', '#f2b5c6', '#a8d5ba'][i]);
      P(B, 'box', [0, 0.87, 0], [0.98, 0.05, 0.62], 0, CREAM);
      return 0.9;
    }
  ];

  // 區域中央的「系統核心」：圓形吧台＋吊燈＋咖啡杯招牌
  const core = (P, B) => {
    P(B, 'cyl', [0, 0.06, 0], [1.15, 0.12, 1.15], 0, DARK);
    P(B, 'cyl', [0, 0.3, 0], [1.0, 0.36, 1.0], 0, WOOD);
    P(B, 'cyl', [0, 0.48, 0], [1.04, 0.05, 1.04], 0, '', 'amber');                                         // 吧台下緣的燈帶
    P(B, 'cyl', [0, 0.54, 0], [1.08, 0.06, 1.08], 0, CREAM);
    P(B, 'cyl', [0, 0.95, 0], [0.12, 0.76, 0.12], 0, BRASS);                                                 // 立柱
    for (let k = 0; k < 3; k++) {                                                                             // 三盞吊燈
      const a = k * Math.PI * 2 / 3 + 0.5;
      P(B, 'cyl', [Math.cos(a) * 0.26, 0.98, Math.sin(a) * 0.26], [0.02, 0.4, 0.02], 0, BRASS);
      P(B, 'sphere', [Math.cos(a) * 0.26, 0.76, Math.sin(a) * 0.26], [0.17, 0.17, 0.17], 0, '', 'amber');
    }
    P(B, 'cyl', [0, 1.3, 0], [0.5, 0.06, 0.5], 0, WOOD_D);                                                   // 招牌圓盤
    P(B, 'cyl', [0, 1.37, 0], [0.22, 0.14, 0.22], 0, '#f8f4ec');                                             // 咖啡杯
    P(B, 'cyl', [0, 1.44, 0], [0.18, 0.02, 0.18], 0, '#5a3a22');
    P(B, 'torus', [0.13, 1.37, 0], [0.18, 0.18, 0.14], 0, '#f8f4ec');                                       // 杯耳（直立的環，剛好）
    P(B, 'box', [0, 0.22, 0.5], [0.24, 0.26, 0.02], 0, DARK);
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
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {                                          // 四角吊燈柱
      const lx = sx * (hx - 0.14), lz = sz * (hz - 0.14);
      P(null, 'cyl', [lx, y + 0.03, lz], [0.1, 0.06, 0.1], 0, DARK);
      P(null, 'cyl', [lx, y + 0.27, lz], [0.03, 0.5, 0.03], 0, BRASS);
      P(null, 'sphere', [lx, y + 0.56, lz], [0.15, 0.15, 0.15], 0, '', 'amber');
      H.nightGlow('#ffb454', 0.5, 0.65, new H.THREE.Vector3(lx, y + 0.56, lz), isl);
      H.nightGlow('#ff9d3a', 1.0, 0.3, new H.THREE.Vector3(lx, y + 0.012, lz), isl, true);
    }
    // ---- 後牆邊：收銀台（PM）、烘豆準備區（RD）、拉花吧台（UI）----
    const bx = -rx * 0.6, bz = -hz + 0.2;                                                                  // 收銀台
    P(null, 'rbox', [bx, y + 0.17, bz], [0.84, 0.34, 0.3], 0, WOOD);
    P(null, 'box', [bx, y + 0.36, bz], [0.88, 0.04, 0.34], 0, CREAM);
    P(null, 'rbox', [bx + 0.2, y + 0.45, bz], [0.24, 0.14, 0.2], 0, DARK);
    P(null, 'box', [bx + 0.2, y + 0.46, bz + 0.105], [0.2, 0.1, 0.01], 0, '', 'cyan');
    P(null, 'sphere', [bx - 0.25, y + 0.42, bz], [0.09, 0.09, 0.09], 0, '#d9534f');                          // 服務鈴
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
    // ---- 前方兩個角落的咖啡桌椅（客人坐的位置）----
    for (const sx of [-1, 1]) {
      const x = sx * (rx - 0.45), z = rz - 0.42;
      P(null, 'cyl', [x, y + 0.17, z], [0.05, 0.34, 0.05], 0, DARK);
      P(null, 'cyl', [x, y + 0.35, z], [0.36, 0.04, 0.36], 0, CREAM);
      P(null, 'cyl', [x, y + 0.02, z], [0.18, 0.04, 0.18], 0, DARK);
      for (const s of [-1, 1]) { P(null, 'cyl', [x + 0.3 * s, y + 0.1, z], [0.04, 0.2, 0.04], 0, DARK); P(null, 'cyl', [x + 0.3 * s, y + 0.21, z], [0.16, 0.05, 0.16], 0, ['#c0553a', '#3e7c8c'][(idx + (s > 0 ? 1 : 0)) % 2]); }
      P(null, 'cyl', [x + 0.05, y + 0.4, z - 0.03], [0.07, 0.07, 0.07], 0, '#f8f4ec');
    }
    for (const sx of [-1, 1]) { const px = sx * (rx - 0.45), pz = -rz + 0.5, s = 0.8;                         // 後方角落盆栽
      P(null, 'cyl', [px * 1.0, y + 0.12 * s, pz + 0.1], [0.2 * s, 0.24 * s, 0.2 * s], 0, '#c0693f');
      for (let l = 0; l < 4; l++) P(null, 'ico', [px + (rnd() - 0.5) * 0.2, y + (0.3 + rnd() * 0.25) * s, pz + 0.1 + (rnd() - 0.5) * 0.2], [0.2 * s, 0.22 * s, 0.2 * s], rnd() * 3, ['#4f8a46', '#6aa257', '#3f7a45'][l % 3]); }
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
        P(null, 'cyl', [ex, TOP + 0.17, ez], [0.05, 0.34, 0.05], 0, DARK);
        P(null, 'cyl', [ex, TOP + 0.35, ez], [0.4, 0.04, 0.4], 0, CREAM);
        P(null, 'cyl', [ex, TOP + 0.02, ez], [0.2, 0.04, 0.2], 0, DARK);
        for (const s of [-1, 1]) {
          const sx = ex + Math.cos(rot) * 0.36 * s, sz = ez + Math.sin(rot) * 0.36 * s;
          P(null, 'cyl', [sx, TOP + 0.1, sz], [0.04, 0.2, 0.04], 0, DARK);
          P(null, 'cyl', [sx, TOP + 0.21, sz], [0.17, 0.05, 0.17], 0, ['#c0553a', '#3e7c8c', '#d19a2e'][(idx + k) % 3]);
        }
        P(null, 'cyl', [ex + 0.05, TOP + 0.4, ez - 0.03], [0.07, 0.07, 0.07], 0, '#f8f4ec');                // 桌上的杯子
      } else {
        const s = 0.7 + rnd() * 0.25;                                                                        // 盆栽
        P(null, 'cyl', [ex, TOP + 0.12 * s, ez], [0.2 * s, 0.24 * s, 0.2 * s], 0, '#c0693f');
        for (let l = 0; l < 5; l++) P(null, 'ico', [ex + (rnd() - 0.5) * 0.2, TOP + (0.3 + rnd() * 0.25) * s, ez + (rnd() - 0.5) * 0.2], [0.2 * s, 0.22 * s, 0.2 * s], rnd() * 3, ['#4f8a46', '#6aa257', '#3f7a45'][l % 3]);
      }
    }
  };

  const decorate = (P, isl, rnd, idx, isHub, H) => (H.SHAPE && H.SHAPE.type === 'rect' ? decorateRect : decorateHex)(P, isl, rnd, idx, isHub, H);

  // ---------- 城市外圍的街景：一圈店家、行道樹與路燈 ----------
  const backdrop = (P, rnd, H) => {
    const { THREE } = H, M = (x, y, z, rot, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(...s));
    const N = 30;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + rnd() * 0.08, r = 52 + rnd() * 14;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, face = Math.atan2(-x, -z);
      if (i % 3 === 2) {                                                                                     // 行道樹
        const s = 1 + rnd() * 0.7;
        P(null, 'cyl', [x, 1.2 * s, z], [0.5 * s, 2.4 * s, 0.5 * s], 0, '#6e5442');
        for (let l = 0; l < 5; l++) P(null, 'ico', [x + (rnd() - 0.5) * 2.2 * s, (3 + rnd() * 1.6) * s, z + (rnd() - 0.5) * 2.2 * s], [2.4 * s, 2 * s, 2.4 * s], rnd() * 3, ['#4f8a46', '#5f9a4f', '#6aa257'][l % 3]);
        continue;
      }
      const w = 6 + rnd() * 4, h = 5 + rnd() * 5, d = 6, B = M(x, 0, z, face, [w, h, d]);
      P(B, 'box', [0, 0.5, 0], [1, 1, 1], 0, PASTEL[i % PASTEL.length]);
      P(B, 'hip', [0, 1.08, 0], [1.08, 0.22, 1.08], 0, ['#b5603f', '#6f7fb5', '#7a5a46'][i % 3]);
      const cols = Math.max(2, Math.round(w / 2.2)), rows = Math.max(2, Math.round(h / 2.6));
      for (let c = 0; c < cols; c++) for (let rr = 0; rr < rows; rr++) {
        if (rnd() < 0.2) continue;
        P(B, 'box', [(c + 0.5) / cols - 0.5, 0.2 + (rr + 0.5) / rows * 0.7, 0.502], [0.5 / cols, 0.45 / rows, 0.01], 0, '', rnd() < 0.8 ? 'amber' : 'yellow');
      }
      P(B, 'box', [0, 0.08, 0.504], [0.9, 0.16, 0.01], 0, '#3a2c24');                                        // 店面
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

  const L = (calm, warn, smoke, fire) => ({ calm, warn, smoke, fire });
  return {
    id: 'cafe', name: '咖啡廳', icon: '☕',
    brand: { title: '☕ 咖啡廳監控', blurb: '每個區域是店裡的一角，每台設備是一支 API。設備頂上的燈號反映最近 1 小時的狀況，烘豆機冒煙就是出事了。' },
    terms: { system: '區', hub: 'LLM 吧台' },
    minutes: 1050,
    // 區域緊貼成一整片咖啡廳地板：每區是一塊不同鋪面的用餐區，沒有島、沒有縫、沒有連線
    layout: { shape: 'rect', plate: { w: 3.6, d: 3.6 }, spacing: 1.0, links: false, groundFlush: true },
    world: {
      terrain: false, noFireflies: false, noBob: true,
      ground: { day: '#a9784a', night: '#24180f', deepDay: '#8f6238', deepNight: '#170f09' },
      groundTex: { scale: 0.16, draw: (g) => {                                                            // 區域外面的整片木地板（灰階，乘在上面）
        g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 256; y += 32) { for (let x = (y / 32) % 2 ? 40 : -40; x < 256; x += 160) { const v = 112 + ((x * 7 + y * 13) % 40); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1, y + 1, 158, 30); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y, 256, 2); }
      } },
      backdrop
    },
    pad: {
      tex: { top: { base: ['#c49a6c', '#b98a5e', '#a9c2a0', '#d6c3a0', '#c4876a', '#9bb5c4'], draw: plank }, pave: { base: '#e9dcc3', draw: checker }, path: { base: '#a8603f', draw: terracotta } },
      lip: '#7a5436', plazaEdge: '#c8a46a', glow: '#ffb454', roughness: 0.8,
      underside: { type: 'none' }
    },
    apiArch: ARCH, core, decorate,
    flag: { geo: 'sphere', scale: [0.2, 0.2, 0.2], y: 1.62 },
    beacon: { geo: 'sphere', scale: [0.11, 0.11, 0.11], lift: 0.14 },
    hub: {
      name: '<i>☕</i>LLM 吧台', coreGeo: 'sphere', coreScale: [0.3, 0.3, 0.3], coreY: 1.85, coreColor: '#ffd9a0', coreEmissive: '#ffa43a', rings: false, glass: false, glow: '#ffb454',
      tank: { cap: BRASS, base: '#4b3626', metal: 0.5 },
      body(P, B) {
        P(B, 'cyl', [0, 0.08, 0], [1.7, 0.16, 1.7], 0, DARK);
        P(B, 'cyl', [0, 0.42, 0], [1.5, 0.56, 1.5], 0, WOOD);
        P(B, 'cyl', [0, 0.5, 0], [1.54, 0.06, 1.54], 0, '', 'amber');                                       // 吧台下緣的燈帶
        P(B, 'cyl', [0, 0.74, 0], [1.58, 0.08, 1.58], 0, CREAM);
        P(B, 'cyl', [0, 0.92, 0], [1.0, 0.3, 1.0], 0, WOOD_D);
        P(B, 'rbox', [0, 1.2, 0], [0.62, 0.36, 0.5], 0, STEEL);                                              // 中央的咖啡機
        for (const x of [-0.18, 0.18]) P(B, 'cyl', [x, 1.14, 0.26], [0.12, 0.08, 0.12], 0, DARK);
        P(B, 'box', [0, 1.28, 0.255], [0.4, 0.06, 0.02], 0, '', 'amber');
        P(B, 'dome', [0, 1.36, 0], [1.3, 0.55, 1.3], 0, '#7a4a30');                                          // 遮陽篷
        P(B, 'cyl', [0, 1.37, 0], [1.3, 0.04, 1.3], 0, '', 'amber');                                        // 篷下的燈帶
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; P(B, 'cyl', [Math.cos(a) * 0.66, 0.94, Math.sin(a) * 0.66], [0.05, 0.8, 0.05], 0, BRASS); }
        P(B, 'rbox', [0, 0.32, 0.74], [0.42, 0.42, 0.1], 0, DARK);
        P(B, 'box', [0, 0.32, 0.795], [0.32, 0.32, 0.01], 0, '', 'amber');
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
})();
