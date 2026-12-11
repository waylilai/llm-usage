// =============================================================
//  場景包：🏝️ 浮島（預設）
//  地形、建築、能量站全部沿用 island.js 內建的夜色浮島；這裡只換掉「AI 員工」的機器人外型：
//  圓滾滾的蛋形身體＋發光螢幕臉（表情隨狀態變）＋腳下的推進光環。介面格式見 cafe.js 開頭的說明。
// =============================================================
(window.IslandScenes ||= {}).island = (() => {
  const bot = (a, pl, h) => {
    const { THREE, mat, mesh, geo, SPH, SPH_LO, BOX, CYL } = h;
    const body = new THREE.Group();
    const white = mat('#eef2f7', { roughness: 0.35, metalness: 0.05 });
    const dark = mat('#1d2432', { roughness: 0.3, metalness: 0.3 });
    const accent = mat(pl.color, { roughness: 0.35, metalness: 0.15 });
    const glow = mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.6, roughness: 0.2 });
    body.add(mesh(SPH, white, [0, 0.17, 0], [0.105, 0.12, 0.1]));                                // 蛋形身體
    body.add(mesh(CYL, accent, [0, 0.135, 0], [0.108, 0.026, 0.103]));                           // 腰上的平台色帶
    body.add(mesh(CYL, dark, [0, 0.055, 0], [0.07, 0.03, 0.07]));                                // 底部推進器外殼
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
  return { id: 'island', name: '浮島', icon: '🏝️', minutes: 1250, world: { terrain: true }, bot };
})();
