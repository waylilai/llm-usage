// =============================================================
//  場景包：🏝️ 浮島（預設）
//  地形、建築、能量站全部沿用 island.js 內建的夜色浮島；這裡只換掉「AI 員工」的機器人外型：
//  圓滾滾的蛋形身體＋發光螢幕臉（表情隨狀態變）＋腳下的推進光環。介面格式見 cafe.js 開頭的說明。
// =============================================================
(window.IslandScenes ||= {}).island = (() => {
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, geo, SPH, SPH_LO, BOX, CYL } = h;
    const body = new THREE.Group();
    const white = mat('#f3f7fc', { roughness: 0.22, metalness: 0.18 });
    const dark = mat('#1a2333', { roughness: 0.22, metalness: 0.62 });
    const accent = mat(pl.color, { roughness: 0.26, metalness: 0.35 });
    const glow = mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.9, roughness: 0.14 });
    body.add(mesh(SPH, white, [0, 0.17, 0], [0.105, 0.12, 0.1]));                                // 珍珠白流線機身
    body.add(mesh(CYL, accent, [0, 0.135, 0], [0.108, 0.026, 0.103]));                           // 金屬烤漆平台色帶
    body.add(mesh(CYL, dark, [0, 0.055, 0], [0.072, 0.032, 0.072]));                             // 底部推進器外殼
    body.add(mesh(CYL, glow, [0, 0.038, 0], [0.048, 0.012, 0.048], [0, 0, 0], false));           // 推進器發光噴口
    const head = new THREE.Group(); head.position.set(0, 0.34, 0); body.add(head);
    head.add(mesh(SPH, white, [0, 0, 0], [0.115, 0.088, 0.098]));                                // 頭
    const faceMat = new THREE.MeshBasicMaterial({ map: h.faceTexture('#10151f', pl.eye, 'idle', 'round') });
    head.add(mesh(BOX, faceMat, [0, 0.0, 0.088], [0.13, 0.066, 0.008], [0, 0, 0], false));      // 螢幕臉
    head.add(mesh(CYL, dark, [0, 0.092, 0], [0.008, 0.05, 0.008], [0, 0, 0], false));          // 天線
    const tip = mesh(SPH_LO, glow, [0, 0.125, 0], [0.018, 0.018, 0.018], [0, 0, 0], false);
    head.add(tip);
    const arms = [-1, 1].map(s => {                                                              // 小手
      const arm = new THREE.Group(); arm.position.set(s * 0.115, 0.19, 0); body.add(arm);
      arm.add(mesh(SPH, white, [s * 0.012, -0.03, 0], [0.026, 0.05, 0.026]));
      return arm;
    });
    for (const s of [-1, 1]) head.add(mesh(SPH, accent, [s * 0.108, 0.0, 0], [0.02, 0.034, 0.034], [0, 0, 0], false));   // 耳機
    return {
      body, tip, raisesHand: true,                                                                // 自己的手臂會舉，不用另外加手
      setFace(state) { faceMat.map = h.faceTexture('#10151f', pl.eye, state, state === 'thinking' ? 'square' : 'round'); faceMat.needsUpdate = true; },
      update(time, st, busy) {                                                                    // 工作中：頭微微點、手擺動；等你批准：舉手揮動
        head.rotation.x = busy ? Math.sin(time * 6) * 0.07 : 0;
        head.rotation.z = st.state === 'idle' ? Math.sin(time * 1.2) * 0.05 : 0;
        const wave = st.state === 'waiting';
        arms[0].rotation.z = wave ? 2.3 + Math.sin(time * 9) * 0.35 : 0.25;
        arms[1].rotation.z = busy ? -0.25 - Math.sin(time * 8) * 0.3 : -0.25;
      }
    };
  };
  
  // ---------- LLM 能量站：清水模與雪松格柵指揮牆＋12 座現代懸挑控台 ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.25 + (k % 6) * 0.5, z: k < 6 ? 1.0 : 1.6, yaw: Math.PI });
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.7, y: 1.05, z: -1.6, w: 0.64, h: 0.6, yaw: 0 });
  const addon = (P, B) => {
    const DARK = '#1e2228', STEEL = '#7d8590', OAK = '#a87e54', OAK_D = '#7a593a', DESK = '#eceae4', SCR = '#101722', SCR_UI = '#2e4a64';
    // 後牆：深岩板＋雪松木格柵＋黑鋼外框（額度螢幕由 island.js 貼在牆前）
    P(B, 'box', [0, 1.0, -1.2], [2.86, 1.52, 0.07], 0, OAK_D);
    for (let i = 0; i < 38; i++) P(B, 'box', [-1.36 + i * 0.0735, 1.0, -1.16], [0.036, 1.48, 0.025], 0, i % 3 ? OAK : '#bc9368');
    P(B, 'box', [0, 1.78, -1.2], [2.94, 0.06, 0.12], 0, DARK);
    P(B, 'box', [0, 0.22, -1.2], [2.94, 0.05, 0.1], 0, DARK);
    P(B, 'box', [-1.26, 1.62, -1.15], [0.16, 0.04, 0.01], 0, '', 'green');
    P(B, 'box', [1.26, 1.62, -1.15], [0.16, 0.04, 0.01], 0, '', 'amber');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      // 現代白色桌板＋黑鋼腳＋霧黑顯示器＋黑色網椅
      P(B, 'box', [s.x, 0.41, z - 0.28], [0.46, 0.028, 0.28], 0, DESK);
      for (const sx of [-0.21, 0.21]) P(B, 'box', [s.x + sx, 0.2, z - 0.28], [0.022, 0.39, 0.24], 0, DARK);
      P(B, 'box', [s.x, 0.43, z - 0.35], [0.1, 0.01, 0.06], 0, DARK);
      P(B, 'box', [s.x, 0.49, z - 0.365], [0.022, 0.11, 0.014], 0, DARK);
      P(B, 'box', [s.x, 0.56, z - 0.36], [0.28, 0.17, 0.016], 0, DARK);
      P(B, 'box', [s.x, 0.56, z - 0.351], [0.26, 0.15, 0.002], 0, SCR);
      P(B, 'box', [s.x, 0.605, z - 0.349], [0.22, 0.02, 0.002], 0, k % 2 ? SCR_UI : '#2a5a4e');
      P(B, 'box', [s.x, 0.428, z - 0.2], [0.22, 0.01, 0.07], 0, '#d2d0ca');
      P(B, 'cyl', [s.x, 0.025, z], [0.2, 0.028, 0.2], 0, DARK);
      P(B, 'cyl', [s.x, 0.135, z], [0.03, 0.19, 0.03], 0, STEEL);
      P(B, 'rbox', [s.x, 0.25, z], [0.23, 0.04, 0.22], 0, '#2a2d34');
      P(B, 'rbox', [s.x, 0.41, z + 0.1], [0.21, 0.24, 0.026], 0, '#2a2d34');
    }
    // 兩側低矮庭園柱燈
    for (const s of [-1, 1]) {
      P(B, 'cyl', [s * 1.55, 0.18, -0.75], [0.075, 0.36, 0.075], 0, DARK);
      P(B, 'cyl', [s * 1.55, 0.34, -0.75], [0.068, 0.055, 0.068], 0, '', 'amber');
      P(B, 'cyl', [s * 1.55, 0.38, -0.75], [0.09, 0.02, 0.09], 0, STEEL);
    }
  };
  return {
    id: 'island', name: '浮島', icon: '🏝️', minutes: 1250,
    world: {
      terrain: true, hdri: 'island/assets/pbr/sky_1k.hdr', ao: true, envIntensity: 0.58,
      pbr: {
        room: {
          map: 'island/assets/pbr/concrete_color.jpg',
          normal: 'island/assets/pbr/concrete_normal.jpg',
          rough: 'island/assets/pbr/concrete_rough.jpg',
          repeat: 0.85, normalScale: 0.55, roughness: 0.82, tint: '#cbc6bc'
        },
        hub: {
          map: 'island/assets/pbr/wood_color.jpg',
          normal: 'island/assets/pbr/wood_normal.jpg',
          rough: 'island/assets/pbr/wood_rough.jpg',
          repeat: 0.9, normalScale: 0.52, roughness: 0.76, tint: '#e4cfb4'
        }
      }
    },
    brand: { title: '🏝️ 浮島', blurb: '每座浮島是一個監控分類，最多放 6 支 API。中央是 AI監控中心：後牆螢幕顯示訂閱額度，每個工作中的 AI Session 是一台機器人，坐在座位上做事。' },
    agentHome: 'hub',
    layout: { maxApis: 6, spacing: 1.0, links: false },
    hub: {
      name: '<i>⚡</i>AI監控中心', noTanks: true,
      screens: { max: 4, at: screenAt },
      seats: { count: SEATS, at: seatAt },
      addon
    },
    // 新聞看板：從水裡立起的石柱，撐起木框 LED 牌，面向鏡頭（+z）
    billboard: {
      at: (b, top) => ({ x: (b.min.x + b.max.x) / 2, y: top, z: b.min.z - 1.7, yaw: 0 }),
      screen: { w: 12, h: 6 },
      style: { bg: '#0e1a1c', fg: '#f3efe4', accent: '#3fd2b8', headerFg: '#062521', header: '即時熱門 · 浮島快報' },
      build(P, B) {
        const ROCK = '#8b8478', STONE = '#b9b2a6', WOOD = '#a57c52', WOOD_D = '#6f5136', SW = 12, SH = 6, CY = 0.7 + SH / 2;
        for (const s of [-1, 1]) {
          P(B, 'ico', [s * SW * 0.32, -0.9, -0.1], [1.3, 1.6, 1.0], 0.4 * s, ROCK);                       // 水中礁石
          P(B, 'ico', [s * SW * 0.39, -0.7, 0.3], [0.7, 0.9, 0.6], 0, ROCK);
          P(B, 'cyl', [s * SW * 0.32, (CY - SH / 2) / 2 - 0.1, -0.12], [0.3, CY - SH / 2 + 0.3, 0.3], 0, STONE);   // 石柱
          P(B, 'cyl', [s * SW * 0.32, CY - SH / 2 - 0.02, -0.12], [0.38, 0.08, 0.38], 0, WOOD_D);
        }
        P(B, 'box', [0, CY, -0.14], [SW, SH, 0.06], 0, '#15201f');                              // 背板
        P(B, 'box', [0, CY + SH / 2 + 0.12, -0.04], [SW + 0.5, 0.24, 0.2], 0, WOOD);               // 上木樑
        P(B, 'box', [0, CY - SH / 2 - 0.12, -0.04], [SW + 0.5, 0.24, 0.2], 0, WOOD);               // 下木樑
        for (const s of [-1, 1]) P(B, 'box', [s * (SW / 2 + 0.12), CY, -0.04], [0.24, SH + 0.48, 0.2], 0, WOOD);
        P(B, 'prism', [0, CY + SH / 2 + 0.45, -0.06], [SW + 0.8, 0.42, 0.5], 0, WOOD_D);            // 小屋頂
        for (let k = -3; k <= 3; k++) P(B, 'sphere', [k * SW / 7, CY + SH / 2 + 0.05, 0.12], [0.07, 0.07, 0.07], 0, '', 'amber');
        return { x: 0, y: CY, z: 0.05 };
      }
    },
    bot
  };
})();
