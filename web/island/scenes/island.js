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
  
  // ---------- LLM 能量站：後牆額度螢幕與座位（座標都是 hub 中心；六角島比較窄，座位排得比較密） ----------
  const SEATS = 12;
  const seatAt = (k) => ({ x: -1.25 + (k % 6) * 0.5, z: k < 6 ? 1.0 : 1.6, yaw: Math.PI });
  const screenAt = (i, n) => ({ x: (i - (n - 1) / 2) * 0.7, y: 1.05, z: -1.6, w: 0.64, h: 0.6, yaw: 0 });
  const addon = (P, B) => {                                                                         // 接在內建能量站外觀後面畫；body 的原點在 z = -0.45，所以 hub 座標要加 0.45
    P(B, 'rbox', [0, 1.0, -1.2], [2.8, 1.5, 0.07], 0, '#26394a');
    P(B, 'box', [0, 1.05, -1.16], [2.7, 0.95, 0.01], 0, '', 'cyan');
    P(B, 'box', [0, 1.78, -1.2], [2.9, 0.07, 0.12], 0, '#7aa6b0');
    P(B, 'box', [-1.25, 1.62, -1.15], [0.2, 0.06, 0.01], 0, '', 'green');
    P(B, 'box', [1.25, 1.62, -1.15], [0.2, 0.06, 0.01], 0, '', 'orange');
    for (let k = 0; k < SEATS; k++) {
      const s = seatAt(k), z = s.z + 0.45;
      if (!(P.glb && P.glb(B, 'desk', [s.x, 0, z - 0.28], [0.65, 0.44 / 0.38440755, 0.7], 0))) {
      P(B, 'box', [s.x, 0.2, z - 0.28], [0.4, 0.4, 0.24], 0, '#dfe8ea');
      P(B, 'box', [s.x, 0.42, z - 0.28], [0.46, 0.04, 0.3], 0, '#7aa6b0');
    }
    if (!(P.glb && P.glb(B, 'chairDesk', [s.x, 0, z], [0.85, 0.74, 0.85], Math.PI, { carpet: '#4a6f8a' }))) {
      P(B, 'cyl', [s.x, 0.03, z], [0.22, 0.04, 0.22], 0, '#3a4358');
      P(B, 'rbox', [s.x, 0.22, z], [0.22, 0.05, 0.22], 0, '#4a6f8a');
      P(B, 'rbox', [s.x, 0.35, z + 0.09], [0.22, 0.2, 0.04], 0, '#4a6f8a');
      }
      P(B, 'rbox', [s.x, 0.54, z - 0.37], [0.3, 0.2, 0.03], 0, '#1d2432');
      P(B, 'box', [s.x, 0.54, z - 0.353], [0.26, 0.16, 0.01], 0, '', k % 3 === 0 ? 'cyan' : k % 3 === 1 ? 'blue' : 'green');
      P(B, 'rbox', [s.x, 0.447, z - 0.2], [0.24, 0.012, 0.08], 0, '#2f3541'); P(B, 'box', [s.x, 0.455, z - 0.2], [0.21, 0.004, 0.05], 0, '#566074');   // 鍵盤
      P(B, 'cyl', [s.x + 0.18, 0.47, z - 0.28], [0.05, 0.06, 0.05], 0, ['#e8503a', '#4a90e2', '#8064a2'][k % 3]);                                       // 馬克杯
    }
    P(B, 'box', [0, 1.64, -1.16], [2.7, 0.07, 0.01], 0, '', 'cyan');                                       // 牆頂跑馬燈帶
    for (let i = 0; i < 8; i++) P(B, 'box', [-1.05 + i * 0.3, 1.64, -1.152], [0.12, 0.03, 0.004], 0, '#ffffff', 'white');
    for (const s of [-1, 1]) { P(B, 'cyl', [s * 1.55, 0.2, -0.75], [0.04, 0.4, 0.04], 0, '#3a4358'); P(B, 'sphere', [s * 1.55, 0.46, -0.75], [0.16, 0.16, 0.16], 0, '#6fd0c0', 'cyan'); }   // 水晶燈柱
    for (const zz of [0.2, 0.95]) for (const s of [-1, 1]) P(B, 'box', [s * 0.55, 0.012, zz + 0.45], [0.9, 0.004, 0.025], 0, '', 'cyan');   // 地面導引燈條
  };
  return {
    id: 'island', name: '浮島', icon: '🏝️', minutes: 1250, world: { terrain: true },
    brand: { title: '🏝️ 浮島', blurb: '每座浮島是一個監控分類，最多放 6 支 API。中央是 LLM 能量站：後牆螢幕顯示訂閱額度，每個工作中的 AI Session 是一台機器人，坐在座位上做事。' },
    agentHome: 'hub',
    layout: { maxApis: 6, spacing: 1.0, links: false },
    hub: {
      name: '<i>⚡</i>LLM 能量站', noTanks: true,
      screens: { max: 4, at: screenAt },
      seats: { count: SEATS, at: seatAt },
      addon
    },
    bot
  };
})();
