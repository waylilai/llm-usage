// =============================================================
//  3D 次世代都會景觀與六大場景造景引擎（GTA 6 / Vice City 9.5+ 旗艦版）
//  - PBR 濕潤積水粗糙度＋微凹凸法線貼圖：雨後反光水窪映照 Vice City IBL 與車燈光跡
//  - 真實三色動態電影點光源（暖金路燈／冷青水池／珊瑚霓虹）＋飄浮暮色微光粒子
//  - 中景精品都會街區＋遠景海濱斜張跨海大橋（帶微光車流）＋Brickell 深色玻璃摩天樓群
//  - 六大場景專屬電影級英雄特效：
//    · 辦公室：動態水柱噴泉錦鯉池＋建築光柱圖騰＋雙向 GT 超跑大道
//    · 咖啡廳：搖曳火爐戶外暖燈＋路邊敞篷超跑＋歐風石板精品街區
//    · 夜市　：雙面賽博台味直式霓虹拱門＋攤位嫋嫋上升熱煙特效
//    · 遊樂園：遠空動態煙火秀＋動態旋轉彩燈旋轉木馬亭＋彩虹水舞噴泉
//    · 機場　：閃爍引導車動態巡航＋雙旋轉塔台雷達＋帶凝結尾跡進場廣體客機
//    · 浮島　：海灣斜張跨海大橋＋躍水海豚＋閃爍航道浮標＋羽化燈塔光束＋V 形尾跡遊艇
// =============================================================
(() => {
  let sharedTowerTex = null, sharedTowerEmissive = null;
  let sharedWetRough = null, sharedWetBump = null;
  let sharedBeamTex = null, sharedTailTex = null, sharedWakeTex = null, sharedPalmGeo = null;

  // 邁阿密 Brickell 深邃玻璃帷幕雙圖層（70% 深色反光玻璃＋克制成排亮燈辦公／豪宅）
  function getTowerTextures(T) {
    if (sharedTowerTex && sharedTowerEmissive) return { map: sharedTowerTex, emissiveMap: sharedTowerEmissive };
    const cv = document.createElement('canvas');
    const em = document.createElement('canvas');
    cv.width = cv.height = em.width = em.height = 512;
    const g = cv.getContext('2d'), eg = em.getContext('2d');

    const bg = g.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, '#1e3452');
    bg.addColorStop(0.45, '#122138');
    bg.addColorStop(1, '#091220');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 512);
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, 512, 512);

    g.fillStyle = '#080f1a';
    for (let y = 0; y < 512; y += 16) g.fillRect(0, y, 512, 4);
    g.fillStyle = 'rgba(155, 205, 245, 0.11)';
    for (let x = 0; x < 512; x += 16) g.fillRect(x, 0, 1.5, 512);

    let s = 918273;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const PAL = ['#ffdfa4', '#ffd088', '#d6ecff', '#eef6ff'];
    for (let row = 1; row < 31; row++) {
      if (row % 11 === 0) { g.fillStyle = '#060b14'; g.fillRect(0, row * 16, 512, 16); continue; }
      const floorActive = r() < 0.64;
      let col = 0;
      while (col < 32) {
        const span = 1 + Math.floor(r() * 4);
        const lit = floorActive && r() < 0.35;
        if (lit) {
          const tint = r() < 0.91 ? PAL[Math.floor(r() * PAL.length)] : (r() < 0.5 ? '#5ef0ff' : '#ff86c4');
          const bright = 0.44 + r() * 0.48;
          for (let k = 0; k < span && col + k < 32; k++) {
            const x = (col + k) * 16 + 2.5, y = row * 16 + 5;
            for (const ctx of [g, eg]) {
              const wg = ctx.createLinearGradient(x, y, x, y + 9);
              wg.addColorStop(0, tint); wg.addColorStop(1, '#261f1a');
              ctx.globalAlpha = bright; ctx.fillStyle = wg; ctx.fillRect(x, y, 11.5, 9);
            }
          }
          g.globalAlpha = 1; eg.globalAlpha = 1;
        } else if (r() < 0.28) {
          g.fillStyle = 'rgba(84, 134, 190, 0.14)';
          g.fillRect(col * 16 + 2.5, row * 16 + 5, span * 16 - 4.5, 9);
        }
        col += span + 1;
      }
    }

    const map = new T.CanvasTexture(cv), emissiveMap = new T.CanvasTexture(em);
    for (const t of [map, emissiveMap]) {
      t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.userData.shared = true;
    }
    sharedTowerTex = map; sharedTowerEmissive = emissiveMap;
    return { map, emissiveMap };
  }

  // PBR 雨後濕地粗糙度貼圖（黑＝鏡面水窪、灰白＝霧面顆粒柏油）＋微凹凸法線貼圖
  function getWetAsphaltPBR(T) {
    if (sharedWetRough && sharedWetBump) return { roughnessMap: sharedWetRough, bumpMap: sharedWetBump };
    const rc = document.createElement('canvas'), bc = document.createElement('canvas');
    rc.width = rc.height = bc.width = bc.height = 512;
    const rg = rc.getContext('2d'), bg = bc.getContext('2d');
    rg.fillStyle = '#c8c8c8'; rg.fillRect(0, 0, 512, 512); // 預設乾柏油霧面
    bg.fillStyle = '#808080'; bg.fillRect(0, 0, 512, 512);
    let s = 314159;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // 26 處自然不規則雨後濕亮反光水窪（低粗糙度＝鏡面反射 IBL 與燈光）
    for (let i = 0; i < 26; i++) {
      const px = r() * 512, py = r() * 512, rx = 24 + r() * 68;
      const gr = rg.createRadialGradient(px, py, 2, px, py, rx);
      gr.addColorStop(0, 'rgba(24,24,24,0.88)');
      gr.addColorStop(0.55, 'rgba(68,68,68,0.55)');
      gr.addColorStop(1, 'rgba(200,200,200,0)');
      rg.fillStyle = gr; rg.beginPath(); rg.arc(px, py, rx, 0, Math.PI * 2); rg.fill();
    }
    // 微粒瀝青顆粒凹凸
    for (let i = 0; i < 4200; i++) {
      const v = 104 + Math.floor(r() * 48);
      bg.fillStyle = `rgb(${v},${v},${v})`;
      bg.fillRect(r() * 512, r() * 512, 2, 2);
    }
    const rTex = new T.CanvasTexture(rc), bTex = new T.CanvasTexture(bc);
    for (const t of [rTex, bTex]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.userData.shared = true; }
    sharedWetRough = rTex; sharedWetBump = bTex;
    return { roughnessMap: rTex, bumpMap: bTex };
  }

  function getBeamTexture(T) {
    if (sharedBeamTex) return sharedBeamTex;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    const g = cv.getContext('2d');
    for (const cx of [44, 84]) {
      const gr = g.createRadialGradient(cx, 12, 2, cx, 64, 62);
      gr.addColorStop(0, 'rgba(255,250,232,0.84)');
      gr.addColorStop(0.32, 'rgba(255,244,210,0.34)');
      gr.addColorStop(0.75, 'rgba(255,238,195,0.08)');
      gr.addColorStop(1, 'rgba(255,238,195,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx - 10, 4); g.lineTo(cx + 10, 4); g.lineTo(cx + 42, 126); g.lineTo(cx - 42, 126); g.closePath();
      g.fill();
    }
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.userData.shared = true;
    return (sharedBeamTex = t);
  }

  function getTailGlowTex(T) {
    if (sharedTailTex) return sharedTailTex;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(96, 32, 2, 74, 32, 56);
    gr.addColorStop(0, 'rgba(255,48,74,0.88)');
    gr.addColorStop(0.35, 'rgba(255,34,64,0.38)');
    gr.addColorStop(0.72, 'rgba(220,24,56,0.10)');
    gr.addColorStop(1, 'rgba(220,24,56,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.userData.shared = true;
    return (sharedTailTex = t);
  }

  function getWakeTex(T) {
    if (sharedWakeTex) return sharedWakeTex;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(128, 32, 0, 32);
    gr.addColorStop(0, 'rgba(225,255,252,0.74)');
    gr.addColorStop(0.45, 'rgba(170,245,242,0.28)');
    gr.addColorStop(1, 'rgba(140,235,235,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(126, 26); g.lineTo(126, 38); g.lineTo(4, 60); g.lineTo(4, 4); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.68)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(124, 27); g.lineTo(10, 8); g.moveTo(124, 37); g.lineTo(10, 56); g.stroke();
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.userData.shared = true;
    return (sharedWakeTex = t);
  }

  function getPalmFrondGeo(T) {
    if (sharedPalmGeo) return sharedPalmGeo;
    const segs = 9, pos = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, z = t * 1.18;
      const y = Math.sin(t * Math.PI * 0.82) * 0.24 - t * t * 0.44;
      const width = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.24 * (1 - 0.18 * (i % 2));
      const droop = width * 0.28;
      pos.push(-width, y - droop, z, 0, y + 0.02, z, width, y - droop, z);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 3, b = (i + 1) * 3;
      idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals(); geo.userData.shared = true;
    return (sharedPalmGeo = geo);
  }

  function sampleRoundedBox(minX, maxX, minZ, maxZ, cr, stepsPerCorner = 4) {
    const pts = [];
    const r = Math.min(cr, (maxX - minX) * 0.4, (maxZ - minZ) * 0.4);
    const corners = [
      [maxX - r, maxZ - r, 0, Math.PI / 2],
      [minX + r, maxZ - r, Math.PI / 2, Math.PI],
      [minX + r, minZ + r, Math.PI, Math.PI * 1.5],
      [maxX - r, minZ + r, Math.PI * 1.5, Math.PI * 2]
    ];
    for (const [cx, cz, a0, a1] of corners) {
      for (let i = 0; i <= stepsPerCorner; i++) {
        const a = a0 + (a1 - a0) * (i / stepsPerCorner);
        pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
      }
    }
    return pts;
  }

  // ---------- 真實三色電影級柔和動態點光源（大範圍柔散、不產生刺眼熱點） ----------
  function addAtmosphereLights(T, root, center, y, palette = ['#e8ba78', '#4ad4d0', '#dc74a6']) {
    const l1 = new T.PointLight(palette[0], 0.85, 38, 1.25); l1.position.set(center.x - 4, y + 6.5, center.z + 8.0);
    const l2 = new T.PointLight(palette[1], 0.72, 36, 1.25); l2.position.set(center.x + 7, y + 6.2, center.z - 6.0);
    const l3 = new T.PointLight(palette[2], 0.62, 38, 1.25); l3.position.set(center.x - 8, y + 6.8, center.z - 8.0);
    root.add(l1, l2, l3);
    return {
      tick(dt, time, night) {
        const k = 0.25 + night * 0.78;
        l1.intensity = (0.85 + Math.sin(time * 1.8) * 0.06) * k;
        l2.intensity = (0.72 + Math.cos(time * 1.5) * 0.05) * k;
        l3.intensity = (0.62 + Math.sin(time * 1.2 + 1.2) * 0.05) * k;
      }
    };
  }

  // ---------- 暮色飄浮微光粒子（電影大氣景深塵光） ----------
  function addAmbientMotes(T, root, center, y, count = 48, colA = '#ffd88a', colB = '#58f2e8') {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count * 3);
    let s = 202607;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = center.x + (r() - 0.5) * 38;
      pos[i * 3 + 1] = y + 0.8 + r() * 7.5;
      pos[i * 3 + 2] = center.z + (r() - 0.5) * 30;
      seed[i * 3] = r() * 6.28; seed[i * 3 + 1] = 0.4 + r() * 0.9; seed[i * 3 + 2] = i % 2;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new T.BufferAttribute(seed, 3));
    const u = { uTime: { value: 0 }, uNight: { value: 0 }, uColA: { value: new T.Color(colA) }, uColB: { value: new T.Color(colB) } };
    const m = new T.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `
        attribute vec3 aSeed; uniform float uTime; varying float vMix; varying float vPulse;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * .28 * aSeed.y + aSeed.x) * .55;
          p.y += sin(uTime * .42 * aSeed.y + aSeed.x * 1.7) * .28;
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(160. / max(1., -mv.z), 2., 10.);
          vMix = aSeed.z;
          vPulse = .45 + .55 * sin(uTime * 1.9 * aSeed.y + aSeed.x * 3.);
        }`,
      fragmentShader: `
        uniform float uNight; uniform vec3 uColA, uColB; varying float vMix; varying float vPulse;
        void main(){
          float d = length(gl_PointCoord - .5);
          float a = smoothstep(.5, .0, d);
          vec3 c = mix(uColA, uColB, vMix);
          gl_FragColor = vec4(c * 1.35, a * a * vPulse * (.18 + uNight * .52));
        }`
    });
    const pts = new T.Points(g, m);
    pts.renderOrder = 4;
    root.add(pts);
    return { tick(dt, time, night) { u.uTime.value = time; u.uNight.value = night; } };
  }

  // ---------- 中景精品都會街區＋遠景海濱斜張跨海大橋（徹底消除中景空洞感！） ----------
  // 白天的大樓外牆：淺色石材＋帶天光的玻璃窗（夜景貼圖幾乎全黑，正午用會變成一排黑盒子）
  let dayTowerTex = null;
  function getDayTowerTexture(T) {
    if (dayTowerTex) return dayTowerTex;
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = '#e4e1da'; g.fillRect(0, 0, 512, 512);
    let s = 4711; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let row = 0; row < 16; row++) {
      const y = row * 32;
      g.fillStyle = '#cfcbc2'; g.fillRect(0, y, 512, 4);                       // 樓板線
      for (let col = 0; col < 16; col++) {
        const x = col * 32 + 4, sky = g.createLinearGradient(x, y + 8, x + 10, y + 28), k = r();
        sky.addColorStop(0, k < 0.3 ? '#b9d3e4' : '#8fb2c9'); sky.addColorStop(1, k > 0.8 ? '#5b7a90' : '#6f93ab');
        g.fillStyle = sky; g.fillRect(x, y + 8, 24, 20);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 11, y + 8, 2, 20);   // 窗中梃
        if (k > 0.72) { g.fillStyle = 'rgba(246,242,232,.75)'; g.fillRect(x, y + 8, 24, 6 + k * 6); }   // 捲簾
      }
    }
    dayTowerTex = new T.CanvasTexture(cv);
    dayTowerTex.wrapS = dayTowerTex.wrapT = T.RepeatWrapping; dayTowerTex.colorSpace = T.SRGBColorSpace; dayTowerTex.anisotropy = 4;
    dayTowerTex.userData = { shared: true };
    return dayTowerTex;
  }
  // 大樓群的日夜切換：只在跨過門檻時換貼圖與顏色，不是每幀
  function facadeSwitch(T, { wall, trim, nightMap, groups }) {
    const nightWall = { color: wall.color.clone(), metalness: wall.metalness, roughness: wall.roughness }, nightTrim = trim.color.clone();
    // 夜晚的牆面保留一點月光與城市反光，看得出樓體輪廓，不是純黑剪影
    nightWall.color.multiplyScalar(2.6); nightWall.metalness = 0.22; nightWall.roughness = 0.5;
    const col = new T.Color(), stone = new T.Color('#c4c6c6'), warm = ['#f3eee4', '#e6e9ec', '#efe2d2', '#dfe6e6', '#e9dcd0'];
    let day = null;
    return night => {
      const next = night < 0.42; if (next === day) return; day = next;
      wall.map = day ? getDayTowerTexture(T) : nightMap;
      wall.color.copy(day ? col.set('#ffffff') : nightWall.color);
      wall.metalness = day ? 0.08 : nightWall.metalness; wall.roughness = day ? 0.62 : nightWall.roughness;
      trim.color.copy(day ? col.set('#ffffff') : col.copy(nightTrim).multiplyScalar(7));
      for (const { mesh, list, body } of groups) {
        if (!mesh) continue;
        list.forEach((it, i) => { col.set(day && body ? warm[i % warm.length] : it[7]); if (!body) col.lerp(stone, day ? 0.86 : 0.14); mesh.setColorAt(i, col); });
        mesh.instanceColor.needsUpdate = true;
      }
    };
  }

  function addMidgroundDistrict(T, root, center, y, d, rand, style = 'city') {
    const { map, emissiveMap } = getTowerTextures(T);
    const bMat = new T.MeshStandardMaterial({
      color: style === 'airport' ? '#a6bdd4' : '#b8cbe2',
      map, emissive: '#ffeed6', emissiveMap, emissiveIntensity: 0.65,
      roughness: 0.28, metalness: 0.55
    });
    const trimM = new T.MeshStandardMaterial({ color: '#1b2638', roughness: 0.42, metalness: 0.62 });
    const shopM = new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.78, roughness: 0.22 });
    const winWarmM = new T.MeshStandardMaterial({ color: '#f2c886', emissive: '#e8a852', emissiveIntensity: 0.58, roughness: 0.26 });

    const bodies = [], trims = [], shops = [], windows = [];
    const SIGN_COLS = style === 'market'
      ? ['#ff4498', '#30f6ea', '#ffd24c', '#ff6844', '#a855f7']
      : style === 'cafe'
      ? ['#ffbe6b', '#ffe2a6', '#ff8c66', '#4ce2ff']
      : style === 'park'
      ? ['#ff68b4', '#40f4e6', '#ffd84d', '#a78bfa']
      : style === 'airport'
      ? ['#4ce2ff', '#74edff', '#ffb84d', '#e2f4ff']
      : ['#3ef2e6', '#ffbc68', '#ff5ca8', '#74b2ff'];

    // 16 棟中景低層精品商辦／邁阿密 Art Deco 街屋／機場機庫群（柔光分格櫥窗＋深色窗框，不爆白）
    const count = style === 'airport' ? 10 : 16;
    for (let i = 0; i < count; i++) {
      const u = i / Math.max(1, count - 1);
      const bx = center.x + (u - 0.5) * 44 + (rand() - 0.5) * 1.4;
      // 正中央留給新聞看板：那一段的街屋往後退，不擋住螢幕
      const bz = center.z - d - 10.2 - (i % 2) * 4.4 - rand() * 1.8 - (Math.abs(bx - center.x) < 9.5 ? 6.5 : 0);
      const bw = style === 'airport' ? 3.2 + rand() * 1.6 : 1.9 + rand() * 1.5;
      const bd = style === 'airport' ? 2.6 + rand() * 1.2 : 1.7 + rand() * 1.2;
      const bh = style === 'airport' ? 1.8 + rand() * 1.1 : 2.1 + rand() * 2.8;
      const rot = (rand() - 0.5) * 0.12;
      bodies.push([bx, y + bh * 0.5, bz, bw, bh, bd, rot, '#b5cae0']);
      trims.push([bx, y + bh + 0.08, bz, bw * 1.04, 0.16, bd * 1.04, rot, '#1c283b']);
      // 1F 分格精品玻璃櫥窗（3 格暖金微光＋深色金屬窗櫺雨遮，柔和雅緻）
      const sc = SIGN_COLS[i % SIGN_COLS.length];
      trims.push([bx, y + 0.72, bz + bd * 0.53, bw * 0.88, 0.07, 0.16, rot, '#1c283b']);
      for (const ox of [-0.28, 0, 0.28]) {
        windows.push([bx + ox * bw, y + 0.36, bz + bd * 0.505, bw * 0.22, 0.38, 0.04, rot, '#f5cc88']);
      }
      shops.push([bx, y + bh + 0.18, bz + bd * 0.51, bw * 0.68, 0.065, 0.045, rot, sc]);
    }

    // 遠景海濱斜張跨海大橋（z = -31，帶雙座高塔、金色斜張索與動態微光車流）
    const bridgeZ = center.z - 31;
    const bridgeY = y + 3.2;
    trims.push([center.x, bridgeY, bridgeZ, 68, 0.36, 1.85, 0, '#202d42']);
    shops.push([center.x, bridgeY - 0.22, bridgeZ + 0.92, 68, 0.08, 0.06, 0, '#3cf4e8']);
    for (const px of [-14, 14]) {
      trims.push([center.x + px, y + 6.4, bridgeZ, 0.65, 12.8, 0.85, 0, '#2b3b52']);
      shops.push([center.x + px, y + 12.6, bridgeZ, 0.75, 0.32, 0.92, 0, '#ff68a8']);
      for (let k = 1; k <= 4; k++) {
        for (const s of [-1, 1]) {
          const span = k * 2.8;
          trims.push([center.x + px + s * span * 0.5, bridgeY + (11.5 - bridgeY) * 0.45, bridgeZ, 0.05, Math.hypot(span, 7.6), 0.05, 0, '#9db4cc']);
        }
      }
    }

    const tmp = new T.Object3D(), col = new T.Color();
    const build = (list, geo, mat) => {
      if (!list.length) return;
      const im = new T.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, py, z, sx, sy, sz, ry, hex], i) => {
        tmp.position.set(x, py, z); tmp.scale.set(sx, sy, sz); tmp.rotation.set(0, ry, 0); tmp.updateMatrix();
        im.setMatrixAt(i, tmp.matrix); im.setColorAt(i, col.set(hex));
      });
      im.computeBoundingSphere(); root.add(im); return im;
    };
    const applyDay = facadeSwitch(T, { wall: bMat, trim: trimM, nightMap: map, groups: [
      { mesh: build(bodies, new T.BoxGeometry(1, 1, 1), bMat), list: bodies, body: true },
      { mesh: build(trims, new T.BoxGeometry(1, 1, 1), trimM), list: trims }] });
    build(windows, new T.BoxGeometry(1, 1, 1), winWarmM);
    build(shops, new T.BoxGeometry(1, 1, 1), shopM);

    // 跨海大橋上的微光車流光點（12 顆來回移動的頭尾光點）
    const dots = [];
    const dGeo = new T.BoxGeometry(0.65, 0.14, 0.22);
    for (let i = 0; i < 12; i++) {
      const dir = i % 2 ? 1 : -1;
      const m = new T.Mesh(dGeo, new T.MeshBasicMaterial({ color: dir > 0 ? '#fff2be' : '#ff3850' }));
      root.add(m);
      dots.push({ m, u: i / 12, dir, spd: 0.042 + (i % 3) * 0.008 });
    }

    return {
      tick(dt, time, night) {
        applyDay(night);
        bMat.emissiveIntensity = night * 0.68;
        winWarmM.emissiveIntensity = 0.06 + night * 0.56;
        shopM.emissiveIntensity = 0.30 + night * 0.56;
        for (const it of dots) {
          it.u = (it.u + it.dir * it.spd * dt + 1) % 1;
          it.m.position.set(center.x + (it.u - 0.5) * 64, bridgeY + 0.28, bridgeZ + (it.dir > 0 ? 0.35 : -0.35));
        }
      }
    };
  }

  // ---------- 遠景 Vice City / Brickell 都會海濱天際線 ----------
  function addCitySkyline(T, root, center, y, rand, opts = {}) {
    const count = opts.count || 76;
    const minR = opts.minR || 27;
    const maxR = opts.maxR || 58;
    const arcStart = opts.arcStart ?? Math.PI * 0.94;
    const arcEnd = opts.arcEnd ?? Math.PI * 2.06;
    const heightScale = opts.heightScale || 1.0;

    const { map, emissiveMap } = getTowerTextures(T);
    const towerMat = new T.MeshStandardMaterial({
      color: '#b8cee8', map, emissive: '#fff4e0', emissiveMap, emissiveIntensity: 0.72,
      roughness: 0.20, metalness: 0.66
    });
    const trimMat = new T.MeshStandardMaterial({ color: '#141e30', roughness: 0.40, metalness: 0.68 });

    const bodies = [], crowns = [], neons = [], beacons = [];
    const NEON_PAL = ['#36f0e4', '#ff54a8', '#ffba52', '#7094ff', '#4ce2ff'];
    const TINT_PAL = ['#a8c4e0', '#b8cde6', '#9cb8d8', '#c0c8e2', '#a4ccd8'];

    for (let i = 0; i < count; i++) {
      const u = i / Math.max(1, count - 1);
      const ang = arcStart + (arcEnd - arcStart) * u + (rand() - 0.5) * 0.04;
      const tier = i % 3;
      const dist = minR + (maxR - minR) * (tier * 0.34 + rand() * 0.24);
      const bx = center.x + Math.cos(ang) * dist;
      const bz = center.z + Math.sin(ang) * dist;
      const bw = 1.45 + rand() * 1.95, bd = 1.45 + rand() * 1.85;
      const skylineCurve = 0.68 + 0.54 * Math.sin(u * Math.PI);
      const landmark = rand() < 0.26;
      const bh = (landmark ? 9.8 + rand() * 8.6 : 3.6 + rand() * 6.6) * skylineCurve * heightScale;
      const rot = (rand() - 0.5) * 0.25, tint = TINT_PAL[i % TINT_PAL.length];

      crowns.push([bx, y + 0.55, bz, bw * 1.12, 1.1, bd * 1.12, rot, '#152034']);
      bodies.push([bx, y + bh * 0.5, bz, bw, bh, bd, rot, tint]);
      crowns.push([bx, y + bh + 0.06, bz, bw * 1.03, 0.12, bd * 1.03, rot, '#182438']);
      let topY = y + bh + 0.12;
      if (bh > 6.8) {
        const sh = bh * (0.24 + rand() * 0.14);
        bodies.push([bx, topY + sh * 0.5, bz, bw * 0.62, sh, bd * 0.62, rot, tint]);
        topY += sh;
        crowns.push([bx, topY + 0.06, bz, bw * 0.66, 0.12, bd * 0.66, rot, '#1a2840']);
        topY += 0.12;
      }
      if (landmark || i % 4 === 0) {
        const nc = NEON_PAL[i % NEON_PAL.length];
        const nw = bh > 6.8 ? bw * 0.67 : bw * 1.04, nd = bh > 6.8 ? bd * 0.67 : bd * 1.04;
        neons.push([bx, topY + 0.04, bz, nw, 0.08, nd, rot, nc]);
      }
      if (landmark) {
        const spH = 1.6 + rand() * 1.9;
        crowns.push([bx, topY + spH * 0.5, bz, 0.065, spH, 0.065, 0, '#788ca8']);
        beacons.push([bx, topY + spH + 0.05, bz]);
      }
    }

    const tmp = new T.Object3D(), col = new T.Color();
    const buildInst = (list, geo, mat) => {
      if (!list.length) return;
      const im = new T.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, py, z, sx, sy, sz, ry, hex], i) => {
        tmp.position.set(x, py, z); tmp.scale.set(sx, sy, sz); tmp.rotation.set(0, ry, 0); tmp.updateMatrix();
        im.setMatrixAt(i, tmp.matrix); im.setColorAt(i, col.set(hex));
      });
      im.computeBoundingSphere(); root.add(im); return im;
    };

    const applyDay = facadeSwitch(T, { wall: towerMat, trim: trimMat, nightMap: map, groups: [
      { mesh: buildInst(bodies, new T.BoxGeometry(1, 1, 1), towerMat), list: bodies, body: true },
      { mesh: buildInst(crowns, new T.BoxGeometry(1, 1, 1), trimMat), list: crowns }] });
    const neonMat = new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.18 });
    buildInst(neons, new T.BoxGeometry(1, 1, 1), neonMat);

    const beaconMeshes = [];
    if (beacons.length) {
      const bMat = new T.MeshBasicMaterial({ color: '#ff384c' });
      const bIm = new T.InstancedMesh(new T.SphereGeometry(0.10, 8, 6), bMat, beacons.length);
      beacons.forEach(([x, py, z], i) => {
        tmp.position.set(x, py, z); tmp.scale.setScalar(1); tmp.rotation.set(0, 0, 0); tmp.updateMatrix();
        bIm.setMatrixAt(i, tmp.matrix);
      });
      bIm.computeBoundingSphere(); root.add(bIm);
      beaconMeshes.push(bMat);
    }

    return {
      tick(dt, time, night) {      // 參數順序和其他裝飾一致；以前少了 dt，night 會收到「經過秒數」
        applyDay(night);
        towerMat.emissiveIntensity = night * 0.83;
        neonMat.emissiveIntensity = 0.35 + night * 0.85;
        const pulse = 0.42 + 0.58 * Math.sin(time * 3.2);
        for (const m of beaconMeshes) m.color.setRGB(1.0, 0.12 + pulse * 0.16, 0.20 + pulse * 0.14);
      }
    };
  }

  // ---------- Vice City GT 流線跑車與電動 SUV ----------
  function makeCarMesh(T, bodyHex, style = 0) {
    const g = new T.Group();
    const paint = new T.MeshStandardMaterial({ color: bodyHex, roughness: 0.14, metalness: 0.84 });
    const glass = new T.MeshStandardMaterial({ color: '#0c1828', roughness: 0.05, metalness: 0.92 });
    const darkTrim = new T.MeshStandardMaterial({ color: '#141820', roughness: 0.62, metalness: 0.35 });
    const rim = new T.MeshStandardMaterial({ color: '#e2ecf6', roughness: 0.18, metalness: 0.90 });
    const headM = new T.MeshBasicMaterial({ color: '#fff9e6' });
    const tailM = new T.MeshBasicMaterial({ color: '#ff243d' });

    const len = style === 1 ? 1.04 : 1.00, wid = 0.45, h = style === 1 ? 0.21 : 0.15;
    const skirt = new T.Mesh(new T.BoxGeometry(len * 1.01, 0.045, wid * 1.02), darkTrim); skirt.position.y = 0.105; g.add(skirt);
    const chassis = new T.Mesh(new T.BoxGeometry(len, h, wid), paint); chassis.position.y = 0.125 + h * 0.5; chassis.castShadow = true; g.add(chassis);
    const hood = new T.Mesh(new T.BoxGeometry(len * 0.34, 0.045, wid * 0.90), paint); hood.position.set(len * 0.29, 0.125 + h + 0.005, 0); hood.rotation.z = -0.11; g.add(hood);
    const cab = new T.Mesh(new T.BoxGeometry(len * (style === 1 ? 0.56 : 0.44), style === 1 ? 0.17 : 0.13, wid * 0.80), glass);
    cab.position.set(style === 1 ? -0.04 : -0.06, 0.125 + h + (style === 1 ? 0.075 : 0.055), 0); g.add(cab);
    const roof = new T.Mesh(new T.BoxGeometry(len * (style === 1 ? 0.46 : 0.32), 0.022, wid * 0.74), paint);
    roof.position.set(cab.position.x - 0.02, cab.position.y + (style === 1 ? 0.09 : 0.068), 0); g.add(roof);
    if (style === 0) {
      const wing = new T.Mesh(new T.BoxGeometry(0.07, 0.018, wid * 0.94), darkTrim);
      wing.position.set(-len * 0.46, 0.125 + h + 0.052, 0); g.add(wing);
    }
    const wGeo = new T.CylinderGeometry(0.094, 0.094, 0.065, 14); wGeo.rotateX(Math.PI / 2);
    const rGeo = new T.CylinderGeometry(0.058, 0.058, 0.068, 10); rGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.31, 0.31]) for (const sz of [-0.215, 0.215]) {
      const w = new T.Mesh(wGeo, darkTrim); w.position.set(sx, 0.094, sz); g.add(w);
      const r = new T.Mesh(rGeo, rim); r.position.set(sx, 0.094, sz); g.add(r);
    }
    for (const sz of [-0.145, 0.145]) {
      const hl = new T.Mesh(new T.BoxGeometry(0.028, 0.036, 0.11), headM); hl.position.set(len * 0.5 + 0.004, 0.185, sz); g.add(hl);
    }
    const tl = new T.Mesh(new T.BoxGeometry(0.025, 0.034, wid * 0.88), tailM); tl.position.set(-len * 0.5 - 0.004, 0.20, 0); g.add(tl);

    const beamMat = new T.MeshBasicMaterial({ map: getBeamTexture(T), color: '#fff5d6', transparent: true, opacity: 0.45, depthWrite: false, blending: T.AdditiveBlending });
    const beam = new T.Mesh(new T.PlaneGeometry(0.95, 2.35), beamMat);
    beam.rotation.x = -Math.PI / 2; beam.rotation.z = Math.PI / 2; beam.position.set(len * 0.5 + 1.12, 0.036, 0); g.add(beam);

    const tailGlowMat = new T.MeshBasicMaterial({ map: getTailGlowTex(T), color: '#ff2c46', transparent: true, opacity: 0.42, depthWrite: false, blending: T.AdditiveBlending });
    const tailGlow = new T.Mesh(new T.PlaneGeometry(1.35, 0.72), tailGlowMat);
    tailGlow.rotation.x = -Math.PI / 2; tailGlow.position.set(-len * 0.5 - 0.42, 0.033, 0); g.add(tailGlow);

    g.userData.beamMat = beamMat; g.userData.tailGlowMat = tailGlowMat;
    return g;
  }

  function addRoadTraffic(T, root, center, y, tracks, rand) {
    const CAR_COLORS = ['#ff4275', '#28e0d0', '#facc15', '#f1f5f9', '#e11d48', '#6366f1', '#38bdf8', '#fb923c', '#a855f7'];
    const cars = [];
    for (const tr of tracks) {
      const curve = new T.CatmullRomCurve3(tr.pts.map(([x, z]) => new T.Vector3(center.x + x, y + 0.02, center.z + z)), !!tr.closed);
      const n = tr.count || 4;
      for (let i = 0; i < n; i++) {
        const col = CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)];
        const car = makeCarMesh(T, col, rand() < 0.34 ? 1 : 0);
        car.scale.setScalar(tr.scale || 0.86); root.add(car);
        cars.push({ mesh: car, curve, closed: !!tr.closed, u: (i / n + rand() * 0.06) % 1, speed: (tr.speed || 0.048) * (0.9 + rand() * 0.2), dir: tr.dir || 1 });
      }
    }
    const p = new T.Vector3(), p2 = new T.Vector3();
    const updatePos = (c) => {
      const u1 = ((c.u % 1) + 1) % 1, u2 = ((u1 + c.dir * 0.006) % 1 + 1) % 1;
      c.curve.getPointAt(u1, p);
      c.curve.getPointAt(c.closed ? u2 : Math.min(0.999, Math.max(0.001, u1 + c.dir * 0.006)), p2);
      c.mesh.position.copy(p);
      c.mesh.rotation.y = Math.atan2(-(p2.z - p.z), p2.x - p.x);
    };
    cars.forEach(updatePos);
    return {
      tick(dt, time, night) {
        const bm = 0.10 + night * 0.30, tm = 0.10 + night * 0.26;
        for (const c of cars) {
          c.u = (c.u + c.dir * c.speed * dt + 1) % 1; updatePos(c);
          c.mesh.userData.beamMat.opacity = bm; c.mesh.userData.tailGlowMat.opacity = tm;
        }
      }
    };
  }

  function makeVolumetricBeamMat(T, hexColor) {
    const u = { uColor: { value: new T.Color(hexColor) }, uAlpha: { value: 0.2 } };
    const mat = new T.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          vUv = uv; vec4 w = modelMatrix * vec4(position, 1.);
          vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          float along = smoothstep(0.0, 0.88, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.55);
          gl_FragColor = vec4(uColor * 1.25, along * edge * uAlpha);
        }`
    });
    return { mat, u };
  }

  function addPatrolHeli(T, root, center, y, radius = 25, alt = 11.5) {
    const g = new T.Group();
    const bodyM = new T.MeshStandardMaterial({ color: '#1b2638', roughness: 0.24, metalness: 0.72 });
    const accentM = new T.MeshStandardMaterial({ color: '#38f2e6', emissive: '#22d3ee', emissiveIntensity: 0.8, roughness: 0.28 });
    const glassM = new T.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.06, metalness: 0.88 });
    const fus = new T.Mesh(new T.SphereGeometry(0.45, 14, 10), bodyM); fus.scale.set(1.65, 0.72, 0.72); g.add(fus);
    const nose = new T.Mesh(new T.SphereGeometry(0.32, 12, 8), glassM); nose.position.set(0.38, 0.04, 0); nose.scale.set(1.1, 0.78, 0.85); g.add(nose);
    g.add(new T.Mesh(new T.BoxGeometry(0.95, 0.055, 0.66), accentM));
    const tail = new T.Mesh(new T.CylinderGeometry(0.06, 0.14, 1.35, 8), bodyM); tail.rotation.z = Math.PI / 2; tail.position.set(-0.98, 0.06, 0); g.add(tail);
    const fin = new T.Mesh(new T.BoxGeometry(0.28, 0.42, 0.05), bodyM); fin.position.set(-1.62, 0.22, 0); g.add(fin);
    const rotor = new T.Group(); rotor.position.set(0, 0.38, 0);
    const bladeM = new T.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4, metalness: 0.5, transparent: true, opacity: 0.76 });
    rotor.add(new T.Mesh(new T.BoxGeometry(2.3, 0.02, 0.09), bladeM), new T.Mesh(new T.BoxGeometry(0.09, 0.02, 2.3), bladeM)); g.add(rotor);
    const redStrobe = new T.Mesh(new T.SphereGeometry(0.08, 8, 6), new T.MeshBasicMaterial({ color: '#ff3b4f' })); redStrobe.position.set(-1.62, 0.46, 0);
    const grnStrobe = new T.Mesh(new T.SphereGeometry(0.07, 8, 6), new T.MeshBasicMaterial({ color: '#34d399' })); grnStrobe.position.set(0.12, -0.25, 0.36);
    g.add(redStrobe, grnStrobe);
    const { mat: coneMat, u: coneU } = makeVolumetricBeamMat(T, '#d8f6ff');
    const cone = new T.Mesh(new T.ConeGeometry(1.75, 9.5, 20, 1, true), coneMat); cone.position.set(1.6, -4.6, 0); cone.rotation.z = 0.34; g.add(cone);
    g.scale.setScalar(0.85); root.add(g);
    let ang = 0.7;
    return {
      tick(dt, time, night) {
        ang += dt * 0.11;
        g.position.set(center.x + Math.cos(ang) * radius, y + alt + Math.sin(time * 0.9) * 0.35, center.z + Math.sin(ang) * radius * 0.72 - 6);
        g.rotation.y = -ang - Math.PI / 2; g.rotation.z = -0.08; rotor.rotation.y += dt * 26;
        redStrobe.visible = Math.sin(time * 6.5) > 0.2; coneU.uAlpha.value = night * 0.17; cone.visible = night > 0.05;   // 白天不開探照燈
      }
    };
  }

  // ---------- 動態 GLSL 錦鯉荷花景觀水池＋閃耀水舞噴泉弧柱 ----------
  function addReflectingPool(T, root, cx, y, cz, rx = 2.05, rz = 1.15, withJets = true) {
    const group = new T.Group();
    group.position.set(cx, y, cz);

    const rim = new T.Mesh(new T.RingGeometry(0.96, 1.11, 44).rotateX(-Math.PI / 2),
      new T.MeshStandardMaterial({ color: '#a8b6c0', roughness: 0.62, metalness: 0.14 }));
    rim.scale.set(rx, 1, rz); rim.position.y = 0.036; rim.receiveShadow = true; group.add(rim);

    const ledMat = new T.MeshBasicMaterial({ color: '#38f6e8', transparent: true, opacity: 0.82 });
    const led = new T.Mesh(new T.RingGeometry(0.91, 0.96, 44).rotateX(-Math.PI / 2), ledMat);
    led.scale.set(rx, 1, rz); led.position.y = 0.032; group.add(led);

    const u = { uTime: { value: 0 }, uNight: { value: 0 } };
    const waterMat = new T.ShaderMaterial({
      uniforms: u, transparent: true,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        uniform float uTime, uNight; varying vec2 vUv;
        void main(){
          vec2 p = (vUv - .5) * 2.;
          float r = length(p);
          float w1 = sin(p.x * 10. + uTime * 2.1) * cos(p.y * 8.5 - uTime * 1.7);
          float caust = smoothstep(.38, .94, .5 + .5 * sin(p.x * 13. + p.y * 11. + uTime * 2.2) * cos(p.x * 8. - p.y * 14. - uTime * 1.8));
          vec3 deep = mix(vec3(.05, .30, .44), vec3(.03, .18, .32), uNight);
          vec3 shallow = mix(vec3(.18, .76, .78), vec3(.10, .58, .68), uNight);
          vec3 col = mix(shallow, deep, smoothstep(.12, .96, r));
          col += vec3(.48, .98, .94) * caust * (.22 + uNight * .28);
          col += vec3(.90, .98, 1.) * smoothstep(.84, .99, w1 * .5 + .5) * .25;
          col += vec3(.28, .94, .90) * smoothstep(.80, .98, r) * (.35 + uNight * .48);
          gl_FragColor = vec4(col, .94);
        }`
    });
    const surf = new T.Mesh(new T.CircleGeometry(1, 40).rotateX(-Math.PI / 2), waterMat);
    surf.scale.set(rx * 0.96, 1, rz * 0.96); surf.position.y = 0.03; group.add(surf);

    const koiGeo = new T.SphereGeometry(0.062, 10, 8); koiGeo.scale(2.15, 0.52, 0.7);
    const kois = ['#ff5533', '#ffd048', '#ffffff', '#ff7a3d'].map((hex, i) => {
      const m = new T.Mesh(koiGeo, new T.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.28, roughness: 0.24 }));
      group.add(m);
      return { mesh: m, phase: i * 1.65, radX: rx * (0.35 + (i % 2) * 0.2), radZ: rz * (0.35 + ((i + 1) % 2) * 0.2), spd: 0.62 + i * 0.14 };
    });

    // 閃耀水舞噴泉水珠柱（隨時間躍動）
    const jetDrops = [];
    if (withJets) {
      const jMat = new T.MeshBasicMaterial({ color: '#c8fffc', transparent: true, opacity: 0.78, blending: T.AdditiveBlending, depthWrite: false });
      const jGeo = new T.SphereGeometry(0.045, 8, 6);
      for (const side of [-1, 1]) {
        for (let k = 0; k < 7; k++) {
          const d = new T.Mesh(jGeo, jMat); group.add(d);
          jetDrops.push({ d, side, phase: k / 7 });
        }
      }
    }

    root.add(group);
    return {
      tick(dt, time, night) {
        u.uTime.value = time; u.uNight.value = night; ledMat.opacity = 0.45 + night * 0.55;
        for (const k of kois) {
          const a = time * k.spd + k.phase;
          k.mesh.position.set(Math.cos(a) * k.radX, 0.038, Math.sin(a * 1.5) * k.radZ * 0.72);
          k.mesh.rotation.y = Math.atan2(-(Math.cos(a * 1.5) * k.radZ * 0.72 * 1.5), -Math.sin(a) * k.radX);
        }
        for (const j of jetDrops) {
          const t = (time * 0.85 + j.phase) % 1;
          j.d.position.set(j.side * (rx * 0.74 - t * rx * 0.42), 0.05 + Math.sin(t * Math.PI) * 0.58, j.side * 0.25);
          j.d.scale.setScalar(0.75 + Math.sin(t * Math.PI) * 0.55);
        }
      }
    };
  }

  // ---------- 遊樂園專屬：高空暮色煙火秀（3 組輪流綻放的柔和金／粉／青星爆粒子） ----------
  function addFireworks(T, root, center, y) {
    const bursts = [];
    const FW_COLS = ['#ffd866', '#ff5ea8', '#46f6ec'];
    for (let b = 0; b < 3; b++) {
      const n = 36, dirs = new Float32Array(n * 3), pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2 + (i % 3) * 0.4, ph = ((i * 7) % 11) / 11 * Math.PI - Math.PI / 2;
        const spd = 2.6 + (i % 4) * 0.65;
        dirs[i * 3] = Math.cos(th) * Math.cos(ph) * spd;
        dirs[i * 3 + 1] = Math.sin(ph) * spd;
        dirs[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * spd;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute('aDir', new T.BufferAttribute(dirs, 3));
      const u = { uAge: { value: 0 }, uColor: { value: new T.Color(FW_COLS[b]) }, uNight: { value: 0 } };
      const m = new T.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        vertexShader: `
          attribute vec3 aDir; uniform float uAge;
          void main(){
            vec3 p = position + aDir * uAge + vec3(0., -1.4 * uAge * uAge, 0.);
            vec4 mv = modelViewMatrix * vec4(p, 1.);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((1. - uAge * .65) * 260. / max(1., -mv.z), 2., 14.);
          }`,
        fragmentShader: `
          uniform float uAge, uNight; uniform vec3 uColor;
          void main(){
            float d = length(gl_PointCoord - .5);
            float a = smoothstep(.5, .0, d) * smoothstep(1., .15, uAge);
            gl_FragColor = vec4(uColor * 1.65, a * (.32 + uNight * .68));
          }`
      });
      const pts = new T.Points(g, m);
      pts.position.set(center.x + (b - 1) * 14, y + 14.5 + (b % 2) * 2.4, center.z - 28 - b * 3);
      pts.renderOrder = 5; root.add(pts);
      bursts.push({ u, offset: b * 0.34 });
    }
    return {
      tick(dt, time, night) {
        for (const b of bursts) {
          b.u.uAge.value = (time * 0.38 + b.offset) % 1;
          b.u.uNight.value = night;
        }
      }
    };
  }

  // ---------- 夜市專屬：攤位上方嫋嫋上升熱煙特效 ----------
  function addMarketSteam(T, root, positions, y) {
    const n = positions.length * 10, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    let idx = 0;
    for (const [x, z] of positions) {
      for (let k = 0; k < 10; k++) {
        pos[idx * 3] = x; pos[idx * 3 + 1] = y + 1.05; pos[idx * 3 + 2] = z;
        seed[idx * 3] = k / 10; seed[idx * 3 + 1] = (k % 3 - 1) * 0.16; seed[idx * 3 + 2] = (k % 2 ? 1 : -1) * 0.14;
        idx++;
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new T.BufferAttribute(seed, 3));
    const u = { uTime: { value: 0 } };
    const m = new T.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: `
        attribute vec3 aSeed; uniform float uTime; varying float vLife;
        void main(){
          float t = fract(uTime * .32 + aSeed.x);
          vec3 p = position + vec3(aSeed.y * t * 2.2 + sin(uTime + aSeed.x * 6.) * .14, t * 2.1, aSeed.z * t * 2.2);
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((10. + t * 22.) * 12. / max(1., -mv.z), 4., 28.);
          vLife = t;
        }`,
      fragmentShader: `
        varying float vLife;
        void main(){
          float d = length(gl_PointCoord - .5);
          float a = smoothstep(.5, .0, d) * sin(vLife * 3.14159) * .22;
          gl_FragColor = vec4(vec3(1., .94, .86), a);
        }`
    });
    const pts = new T.Points(g, m); pts.renderOrder = 4; root.add(pts);
    return { tick(dt, time) { u.uTime.value = time; } };
  }

  // ---------- 共用：真實弧形羽狀棕櫚樹＋平滑柔和多層次有機喬木 ----------
  function makeFoliageCollector() {
    const trunks = [], palms = [], canopies = [], wood = [], metal = [], lights = [], flowers = [], neons = [];
    const addT = (x, h, z, a, b, c, col, rx = 0, ry = 0, rz = 0) => trunks.push([x, h, z, a, b, c, col, rx, ry, rz]);
    const addP = (x, h, z, a, b, c, col, rx = 0, ry = 0, rz = 0) => palms.push([x, h, z, a, b, c, col, rx, ry, rz]);
    const addC = (x, h, z, a, b, c, col, rx = 0, ry = 0, rz = 0) => canopies.push([x, h, z, a, b, c, col, rx, ry, rz]);
    const addW = (x, h, z, a, b, c, col, ry = 0) => wood.push([x, h, z, a, b, c, col, 0, ry, 0]);
    const addM = (x, h, z, a, b, c, col, rx = 0, ry = 0, rz = 0) => metal.push([x, h, z, a, b, c, col, rx, ry, rz]);
    const addL = (x, h, z, a, b, c, col) => lights.push([x, h, z, a, b, c, col, 0, 0, 0]);
    const addFl = (x, h, z, s, col) => flowers.push([x, h, z, s, s * .75, s, col, 0, 0, 0]);
    const addN = (x, h, z, a, b, c, col, ry = 0) => neons.push([x, h, z, a, b, c, col, 0, ry, 0]);

    function plantPalm(x, z, h, leanAng, rand, haloFn) {
      if (haloFn) { haloFn(x + .18, z + .15, h * .55, '#050d1c88'); haloFn(x, z, .72, '#e2be7c30'); }
      addM(x, .05, z, .24, .10, .24, '#5a6b7d');
      addL(x + .16, .075, z + .14, .044, .03, .044, '#ffda88');
      const segs = 5, segH = h / segs;
      let cx = x, cz = z, cy = 0.06;
      const dx = Math.cos(leanAng), dz = Math.sin(leanAng);
      for (let i = 0; i < segs; i++) {
        const t = i / (segs - 1), lean = 0.05 + Math.sin(t * Math.PI * 0.75) * 0.16;
        const nx = cx + dx * segH * lean, nz = cz + dz * segH * lean, r = 0.105 - t * 0.036;
        addT((cx + nx) * .5, cy + segH * .5, (cz + nz) * .5, r, segH * 1.08, r, i % 2 ? '#875c3e' : '#704931', dz * lean, 0, -dx * lean);
        cx = nx; cz = nz; cy += segH * 0.96;
      }
      addT(cx, cy + 0.08, cz, 0.072, 0.22, 0.072, '#3b7d4e');
      const frondCols = ['#2a8252', '#3d9e60', '#58b868', '#226f48', '#48ad62'];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + rand() * 0.22, upper = k % 2 === 0;
        const sc = (0.78 + rand() * 0.24) * (upper ? 0.92 : 1.08);
        addP(cx, cy + (upper ? 0.15 : 0.08), cz, sc, sc, sc, frondCols[k % 5], upper ? -0.18 : 0.16, a, (rand() - 0.5) * 0.15);
      }
      for (let k = 0; k < 3; k++) { const a = k * 2.1; addFl(cx + Math.cos(a) * 0.095, cy - 0.04, cz + Math.sin(a) * 0.095, 0.068, '#663d22'); }
    }

    const CANOPY_SETS = [
      ['#1a5248', '#2d7a66', '#4ca684', '#7ed4a2'],
      ['#246148', '#3e9268', '#68be7c', '#9ee092'],
      ['#a84666', '#d67090', '#f4a2be', '#ffd8e6'],
      ['#215262', '#357b8c', '#5bb0b8', '#90d8d8'],
      ['#915726', '#c28038', '#e6ad54', '#ffd688']
    ];
    function plantOrganicTree(x, z, r, idx, rand, haloFn) {
      if (haloFn) haloFn(x + .15, z + .14, r * 2.15, '#050d1dcc');
      const pal = CANOPY_SETS[idx % CANOPY_SETS.length], h = r * (1.85 + rand() * .55);
      addM(x, .055, z, r * .46, .11, r * .46, '#718294');
      addT(x, h * .38, z, .076 + r * .042, h * .76, .076 + r * .042, '#54392e');
      addT(x + r * .16, h * .58, z + r * .08, .038, r * .42, .038, '#54392e', 0.25, 0, -0.45);
      addT(x - r * .14, h * .62, z - r * .08, .038, r * .38, .038, '#54392e', -0.25, 0, 0.42);
      const clusters = [
        [0, h * .78, 0, r * .76, h * .36, r * .76, pal[0]],
        [r * .44, h * .66, r * .22, r * .52, h * .28, r * .50, pal[1]],
        [-r * .42, h * .70, -r * .18, r * .50, h * .28, r * .48, pal[1]],
        [-r * .16, h * .64, r * .40, r * .46, h * .25, r * .46, pal[1]],
        [r * .22, h * .70, -r * .38, r * .45, h * .25, r * .45, pal[1]],
        [r * .24, h * .88, -r * .24, r * .44, h * .25, r * .44, pal[2]],
        [-r * .20, h * .92, r * .18, r * .42, h * .24, r * .42, pal[2]],
        [r * .05, h * 1.06, -r * .02, r * .38, h * .22, r * .38, pal[3]],
        [-r * .08, h * 1.12, r * .06, r * .28, h * .18, r * .28, pal[3]]
      ];
      for (const [ox, oy, oz, sx, sy, sz, col] of clusters) addC(x + ox, oy, z + oz, sx, sy, sz, col, rand() * 0.4, rand() * 6.28, rand() * 0.4);
      const flCols = ['#ffd0e2', '#fff099', '#a5f3fc', '#f5d0fe'];
      for (let n = 0; n < 4; n++) {
        const a = n * Math.PI * .5 + rand() * .6, dist = r * (.85 + rand() * .55);
        const dx = x + Math.cos(a) * dist, dz = z + Math.sin(a) * dist, sr = .17 + rand() * .14;
        addC(dx, sr * .60, dz, sr * 1.18, sr * .74, sr * 1.08, n % 2 ? '#347d65' : '#225952', 0, rand() * 6.28, 0);
        if (n < 2) addFl(dx + (rand() - .5) * .12, sr * 1.08, dz + (rand() - .5) * .12, .058, flCols[(idx + n) % flCols.length]);
      }
    }

    function commit(T, root, center, y) {
      function plant(items, geometry, mat, cast = false) {
        if (!items.length) return;
        const instances = new T.InstancedMesh(geometry, mat, items.length);
        instances.castShadow = cast;
        instances.receiveShadow = !mat.emissiveIntensity || mat.emissiveIntensity < 0.5;
        const tmp = new T.Object3D(), col = new T.Color();
        items.forEach(([x, h, z, a, b, c, hex, rx = 0, ry = 0, rz = 0], i) => {
          tmp.position.set(center.x + x, y + h, center.z + z);
          tmp.scale.set(a, b, c); tmp.rotation.set(rx, ry, rz); tmp.updateMatrix();
          instances.setMatrixAt(i, tmp.matrix); instances.setColorAt(i, col.set(hex));
        });
        instances.computeBoundingSphere(); root.add(instances);
      }
      plant(canopies, new T.IcosahedronGeometry(1, 2), new T.MeshStandardMaterial({ roughness: 0.80, metalness: 0.02 }), true);
      plant(palms, getPalmFrondGeo(T), new T.MeshStandardMaterial({ roughness: 0.64, metalness: 0.05, side: T.DoubleSide }), true);
      plant(trunks, new T.CylinderGeometry(.74, 1, 1, 10), new T.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 }), true);
      plant(wood, new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ roughness: 0.64, metalness: 0.08 }), true);
      plant(metal, new T.CylinderGeometry(.9, 1, 1, 12), new T.MeshStandardMaterial({ roughness: 0.26, metalness: 0.66 }), true);
      plant(flowers, new T.SphereGeometry(1, 10, 8), new T.MeshStandardMaterial({ roughness: 0.56, emissive: '#ffffff', emissiveIntensity: 0.06 }), false);
      plant(lights, new T.SphereGeometry(1, 12, 8), new T.MeshStandardMaterial({ color: '#ffefc8', emissive: '#f4c672', emissiveIntensity: 0.95, roughness: 0.28 }), false);
      plant(neons, new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.90, roughness: 0.24 }), false);
    }

    return { addT, addP, addC, addW, addM, addL, addFl, addN, plantPalm, plantOrganicTree, commit };
  }

  // =============================================================
  //  辦公園區（Vice City 旗艦總部 9.5+ 版）
  // =============================================================
  window.addOfficeGarden = function (T, root, bounds, y, rand) {
    const center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
    const w = size.x / 2, d = size.z / 2;
    const span = Math.max(size.x + 28, size.z + 26, 44);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
    const g = canvas.getContext('2d'), scale = 1024 / span;
    g.translate(512, 512); g.scale(scale, scale);

    function halo(x, z, r, color) {
      const grad = g.createRadialGradient(x, z, 0, x, z, r);
      grad.addColorStop(0, color); grad.addColorStop(1, color.slice(0, 7) + '00');
      g.fillStyle = grad; g.fillRect(x - r, z - r, r * 2, r * 2);
    }
    function roadCurve(offset, color, width) {
      g.beginPath(); g.moveTo(-span * .58, d + offset + 3.2);
      g.bezierCurveTo(-w - 3, d + offset - 2.6, -w + 3, d + offset + 1.4, 0, d + offset);
      g.bezierCurveTo(w + 5, d + offset - 2.0, w + 6, d + offset + 4.4, span * .65, d + offset + 1.8);
      g.lineWidth = width; g.strokeStyle = color; g.stroke();
    }

    halo(0, 0, span * .54, '#245e5e88');
    for (let k = 0; k < 34; k++) {
      const x = (rand() - .5) * span * .92, z = (rand() - .5) * span * .92;
      halo(x, z, rand() * 3.5 + 1.4, k % 3 === 0 ? '#18374a55' : k % 3 === 1 ? '#2f6d5848' : '#264c5e44');
    }

    for (const side of [-1, 1]) {
      g.save(); g.scale(side, side);
      halo(-w * .68, d + 2.8, 7.2, side < 0 ? '#6876d855' : '#38c8cc55');
      roadCurve(4.2, '#0a162688', 3.4);
      roadCurve(4.2, '#8da0b0cc', 3.02);
      roadCurve(4.2, '#1c2638f4', 2.45);
      roadCurve(4.2, '#4a709838', 1.82);
      roadCurve(4.14, '#f8be3cee', .052);
      roadCurve(4.26, '#f8be3cee', .052);
      g.setLineDash([.45, .36]);
      roadCurve(3.62, '#e2eef8aa', .042);
      roadCurve(4.78, '#e2eef8aa', .042);
      g.setLineDash([]);
      g.restore();
    }

    for (let i = -3; i <= 3; i++) { g.fillStyle = 'rgba(241, 248, 255, 0.84)'; g.fillRect(i * 0.42 - 0.12, d + 3.15, 0.24, 2.05); }
    g.fillStyle = '#b4c3ced8';
    g.beginPath(); g.roundRect(-2.75, d - .15, 5.5, 2.65, .42); g.fill();
    g.strokeStyle = '#5c7488aa'; g.lineWidth = .06;
    for (let i = -2.4; i <= 2.4; i += .6) { g.beginPath(); g.moveTo(i, d); g.lineTo(i, d + 2.4); g.stroke(); }
    for (let j = d + .6; j <= d + 2.4; j += .6) { g.beginPath(); g.moveTo(-2.6, j); g.lineTo(2.6, j); g.stroke(); }
    for (let k = 0; k < 14; k++) {
      g.fillStyle = '#050d1c16';
      g.beginPath(); g.roundRect(-w - .08 * k + .12, -d - .08 * k + .22, w * 2 + .16 * k, d * 2 + .16 * k, .45); g.fill();
    }

    const F = makeFoliageCollector();
    F.addN(0, .06, d + .04, w * 1.98, .05, .04, '#44f2e4');
    F.addN(0, .06, -d - .04, w * 1.98, .05, .04, '#64b2ff');
    F.addN(-w - .04, .06, 0, .04, .05, d * 1.98, '#44f2e4');

    // 入口旗艦建築發光圖騰柱（柔光青金 LED 光條）
    for (const sx of [-2.85, 2.85]) {
      F.addW(sx, .68, d + 1.85, .22, 1.36, .16, '#1c2838', 0);
      F.addN(sx, .72, d + 1.94, .05, 1.05, .03, '#44d6d2');
      F.addN(sx + (sx > 0 ? -.07 : .07), .72, d + 1.94, .03, .72, .03, '#e6b86a');
      halo(sx, d + 1.85, 1.4, '#44d6d22a');
    }

    const pondX = -w * .56, pondZ = d + 1.88;
    halo(pondX, pondZ, 3.0, '#28c6bc34');
    const poolAnim = addReflectingPool(T, root, center.x + pondX, y, center.z + pondZ, 2.02, 1.08, true);
    for (let i = -3; i <= 3; i++) {
      const t = i / 3, bx = pondX + t * 1.15, arch = .12 + (1 - t * t) * .17;
      F.addW(bx, arch, pondZ, .28, .052, .68, '#b88252', 0);
    }
    for (const s of [-1, 1]) {
      F.addM(pondX - .95, .24, pondZ + s * .32, .036, .34, .036, '#34475e');
      F.addM(pondX + .95, .24, pondZ + s * .32, .036, .34, .036, '#34475e');
      F.addW(pondX, .41, pondZ + s * .32, 2.0, .04, .04, '#d8aa76', 0);
      F.addN(pondX, .16, pondZ + s * .34, 1.9, .024, .018, '#ffcf76');
    }
    for (const [lx, lz, fl] of [[pondX - 1.18, pondZ + .34, '#f9a8d4'], [pondX + 1.08, pondZ - .38, '#fde68a'], [pondX - .55, pondZ - .52, null], [pondX + .68, pondZ + .48, '#fbcfe8']]) {
      F.addC(lx, .048, lz, .19, .022, .19, '#2a8c6b');
      if (fl) F.addFl(lx + .03, .08, lz, .068, fl);
    }

    function plantStreetLamp(lx, lz, dir = 1) {
      halo(lx, lz + dir * .45, 2.2, '#e6b46c3a');
      F.addM(lx, .07, lz, .085, .14, .085, '#1f2b3a');
      F.addT(lx, .68, lz, .032, 1.24, .032, '#2d3f54');
      F.addW(lx, 1.28, lz + dir * .22, .042, .038, .48, '#2d3f54', 0);
      F.addL(lx, 1.24, lz + dir * .42, .10, .042, .14, '#f8dca2');
    }
    function plantBench(bx, bz, ry = 0) {
      halo(bx, bz, .75, '#07142666');
      F.addW(bx, .21, bz, .78, .055, .28, '#be8c5a', ry);
      F.addW(bx, .36, bz - Math.cos(ry) * .12, .78, .19, .05, '#a87646', ry);
      F.addM(bx - .3, .11, bz, .045, .22, .24, '#253244');
      F.addM(bx + .3, .11, bz, .045, .22, .24, '#253244');
    }
    function plantBollard(bx, bz) {
      halo(bx, bz, .82, '#e8c47a30');
      F.addM(bx, .16, bz, .052, .32, .052, '#253345');
      F.addL(bx, .30, bz, .050, .065, .050, '#f4d99b');
    }

    for (const side of [-1, 1]) {
      for (let j = 0; j < 9; j++) {
        const x = (-1.04 + j * .26) * w;
        if (Math.abs(x) < w * .28 && side > 0) continue;
        if (side > 0 && Math.abs(x - pondX) < 2.25) continue;
        const z = side * (d + 1.38 + rand() * .48);
        if (j % 2 === 0) F.plantPalm(x, z, 2.3 + rand() * 0.75, (side > 0 ? 1.1 : -1.1) + (rand() - .5) * .9, rand, halo);
        else F.plantOrganicTree(x, z, .42 + rand() * .30, j + (side > 0 ? 1 : 2), rand, halo);
      }
      for (let k = -3; k <= 3; k++) {
        const lx = k * (w * .38), lz = side * (d + 2.82);
        if (Math.abs(lx) < 1.6 && side > 0) continue;
        plantStreetLamp(lx, lz, side);
        if (Math.abs(k) >= 1) F.plantPalm(lx + .7, side * (d + 5.75), 2.5 + rand() * .7, (rand() - .5) * 3.1, rand, halo);
      }
      for (let k = -1; k <= 1; k += 2) {
        const sx = side * (w + 1.55), sz = k * d * .52;
        if (side > 0 && Math.abs(sz) < d * .9) continue;
        F.plantOrganicTree(sx, sz, .46, k > 0 ? 2 : 0, rand, halo);
        plantBollard(sx, sz + .92);
      }
    }

    const bsX = w * .72, bsZ = d + 2.62;
    halo(bsX, bsZ, 1.9, '#4cc8dc34');
    F.addM(bsX - .72, .52, bsZ, .05, 1.04, .05, '#2b3b4e');
    F.addM(bsX + .72, .52, bsZ, .05, 1.04, .05, '#2b3b4e');
    F.addW(bsX, 1.06, bsZ + .1, 1.75, .07, .78, '#2b3b4e', 0);
    F.addN(bsX - .72, .56, bsZ + .14, .08, .70, .46, '#ff5aa8');
    F.addN(bsX, 1.02, bsZ + .46, 1.68, .028, .028, '#44f6ea');
    F.addW(bsX + .12, .24, bsZ + .08, 1.05, .05, .28, '#c89664', 0);

    plantBench(-1.95, d + 1.32, 0); plantBench(1.95, d + 1.32, 0);
    for (const sx of [-2.4, -1.25, 1.25, 2.4]) plantBollard(sx, d + 2.28);

    for (const [px, pz, col, yaw] of [[w * .42, d + 1.82, '#ff4275', 0.08], [w * .56, d + 1.82, '#28e0d0', -0.05]]) {
      const parked = makeCarMesh(T, col, 0); parked.scale.setScalar(0.84);
      parked.position.set(center.x + px, y + 0.02, center.z + pz); parked.rotation.y = Math.PI / 2 + yaw;
      parked.userData.beamMat.opacity = 0.08; parked.userData.tailGlowMat.opacity = 0.16; root.add(parked);
    }

    g.globalCompositeOperation = 'destination-in';
    for (let k = 0; k < 2; k++) {
      const mask = g.createLinearGradient(-span / 2, 0, span / 2, 0);
      for (const n of [0, .12, .88, 1]) mask.addColorStop(n, n === 0 || n === 1 ? '#0000' : '#000');
      g.fillStyle = mask; g.fillRect(-span / 2, -span / 2, span, span); g.rotate(Math.PI / 2);
    }
    const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
    const { roughnessMap, bumpMap } = getWetAsphaltPBR(T);
    const base = new T.Mesh(new T.PlaneGeometry(span, span), new T.MeshStandardMaterial({
      map, roughnessMap, bumpMap, bumpScale: 0.035, transparent: true, depthWrite: false, roughness: 0.72, metalness: 0.22
    }));
    base.rotation.x = -Math.PI / 2; base.position.set(center.x, y + .014, center.z); base.receiveShadow = true;
    root.add(base);

    F.commit(T, root, center, y);

    const frontZ1 = d + 3.65, frontZ2 = d + 4.75, backZ1 = -(d + 3.65), backZ2 = -(d + 4.75);
    const traffic = addRoadTraffic(T, root, center, y, [
      { pts: [[-span * .56, frontZ1 + 3.0], [-w - 2, frontZ1 - .6], [0, frontZ1], [w + 4, frontZ1 + .2], [span * .62, frontZ1 + 1.8]], count: 4, dir: 1, speed: 0.056 },
      { pts: [[-span * .56, frontZ2 + 3.0], [-w - 2, frontZ2 - .6], [0, frontZ2], [w + 4, frontZ2 + .2], [span * .62, frontZ2 + 1.8]], count: 4, dir: -1, speed: 0.050 },
      { pts: [[-span * .56, backZ1 - 1.8], [-w - 3, backZ1 - .2], [0, backZ1], [w + 3, backZ1 + .5], [span * .60, backZ1 - 2.8]], count: 3, dir: -1, speed: 0.048 },
      { pts: [[-span * .56, backZ2 - 1.8], [-w - 3, backZ2 - .2], [0, backZ2], [w + 3, backZ2 + .5], [span * .60, backZ2 - 2.8]], count: 3, dir: 1, speed: 0.052 }
    ], rand);

    const mid = addMidgroundDistrict(T, root, center, y - 0.08, d, rand, 'office');
    const skyline = addCitySkyline(T, root, center, y - 0.1, rand, { count: 76, minR: 26, maxR: 56, heightScale: 1.14 });
    const heli = addPatrolHeli(T, root, center, y, 25, 11.4);
    const lights = addAtmosphereLights(T, root, center, y, ['#ffbe6c', '#3cf4e8', '#ff64a8']);
    const motes = addAmbientMotes(T, root, center, y, 48, '#ffd98a', '#4cf4e8');

    return {
      tick(dt, time, night) {
        poolAnim.tick(dt, time, night); traffic.tick(dt, time, night);
        mid.tick(dt, time, night); skyline.tick(dt, time, night);
        heli.tick(dt, time, night); lights.tick(dt, time, night); motes.tick(dt, time, night);
      }
    };
  };

  // =============================================================
  //  其他五大場景（咖啡廳／夜市／遊樂園／機場／浮島 — 全面 9.5+ 升級）
  // =============================================================
  // ---------- 客機：降落 → 跑道減速停等 → 加速 → 抬頭起飛 → 爬升 → 繞場一圈 ----------
  // 每架飛機合併成 2～3 次繪製；航線的時間表先算好，每幀只查表，不做物理模擬
  function addAirliners(T, root, center, y, w, d, runwayZ, makeKit, rand) {
    const S = 0.27, G = y + 0.03;
    const model = livery => {
      const kit = makeKit(rand), P = kit.put, WHITE = '#f3f6f9', WING = '#cfd6df';
      const lie = new T.Matrix4().compose(new T.Vector3(0, 2.3, 0), new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.PI / 2)), new T.Vector3(1, 1, 1));
      const swept = (x, h, z, len, s, a, c) => {                                   // 後掠機翼
        const m = new T.Matrix4().compose(new T.Vector3(x, h, z), new T.Quaternion().setFromEuler(new T.Euler(0, s * a, 0)), new T.Vector3(1, 1, 1));
        P(m, 'box', [0, 0, 0], [len > 4 ? 2.3 : 1.3, 0.16, len], 0, c);
      };
      P(lie, 'cyl', [0, 0.4, 0], [1.7, 12, 1.7], 0, WHITE);
      P(lie, 'sphere', [0, -5.6, 0], [1.7, 3.4, 1.7], 0, WHITE);                      // 機頭
      P(lie, 'cone', [0, 7.7, 0], [1.68, 2.8, 1.68], 0, WHITE);                       // 機尾
      P(null, 'box', [0.2, 2.02, 0], [11.4, 0.16, 1.74], 0, livery);                  // 腰線
      P(null, 'box', [6.35, 2.72, 0], [0.7, 0.3, 1.0], 0, '#10202c');                 // 駕駛艙窗
      for (const s of [-1, 1]) {
        swept(-0.2, 1.85, s * 3.9, 6.6, s, 0.38, WING);
        swept(-6.6, 2.7, s * 1.6, 2.8, s, 0.42, WING);
        P(null, 'box', [-1.45, 2.3, s * 7.0], [0.9, 0.95, 0.1], 0, livery);           // 翼尖小翼
        P(lie, 'cyl', [-1.05, -0.9, s * 2.9], [1.05, 2.3, 1.05], 0, '#8e96a3');       // 引擎
        P(lie, 'cyl', [-1.05, -2.1, s * 2.9], [0.8, 0.12, 0.8], 0, '#1b1e23');
        P(null, 'cyl', [-0.3, 0.8, s * 1.1], [0.2, 1.6, 0.2], 0, '#59636f');          // 起落架
        P(null, 'box', [-0.3, 0.3, s * 1.1], [0.9, 0.6, 0.34], 0, '#20242a');
        for (let i = 0; i < 12; i++) P(null, 'box', [-4.6 + i * 0.85, 2.62, s * 0.82], [0.34, 0.3, 0.08], 0, '', 'yellow');
        P(null, 'sphere', [-1.45, 2.85, s * 7.0], [0.34, 0.34, 0.34], 0, '', s > 0 ? 'green' : 'red');
      }
      const fin = new T.Matrix4().compose(new T.Vector3(-6.6, 4.1, 0), new T.Quaternion().setFromEuler(new T.Euler(0, 0, 0.42)), new T.Vector3(1, 1, 1));
      P(fin, 'box', [0, 0, 0], [1.9, 3.4, 0.2], 0, livery);                          // 垂直尾翼
      P(null, 'cyl', [5.2, 0.8, 0], [0.18, 1.6, 0.18], 0, '#59636f'); P(null, 'box', [5.2, 0.3, 0], [0.8, 0.6, 0.3], 0, '#20242a');
      const g = kit.build(); g.scale.setScalar(S);
      return g;
    };
    // 航線（相對場景中心；機頭朝 -x 起飛）。第一點＝跑道上的停等點
    const Z = runwayZ, stopX = w * 0.42, liftX = -w * 0.42, touchX = w + 1.2;
    const pts = [[stopX, 0, Z], [0, 0, Z], [liftX, 0, Z], [-w - 1.6, 1.7, Z], [-w - 7, 4.6, Z - 1.6], [-w - 10.5, 7, -d * 0.2], [-w - 6.5, 8.6, -d - 6.5],
      [0, 9.6, -d - 9], [w + 8, 9, -d - 7], [w + 15, 7.4, -d * 0.1], [w + 14, 5, Z - 1.4], [w + 8, 2.7, Z], [touchX + 2.4, 0.75, Z], [touchX - 1, 0, Z], [w * 0.7, 0, Z]];
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(center.x + p[0], G + p[1], center.z + p[2])), true, 'centripetal');
    const N = 900, path = curve.getSpacedPoints(N), len = curve.getLength(), step = len / N;
    const onGround = i => path[i].y < G + 0.05 && Math.abs(path[i].z - center.z - Z) < 0.3;
    const lift = path.findIndex((p, i) => !onGround(i)), touch = N - [...path].reverse().findIndex((p, i) => !onGround(N - i));
    const CRUISE = 6.2, WAIT = 3.2, table = [0];                                       // table[i]＝到達第 i 點的秒數
    for (let i = 1; i <= N; i++) {
      const v = i <= lift ? Math.max(0.5, CRUISE * Math.sqrt(i / lift)) : i >= touch ? Math.max(0.4, CRUISE * Math.sqrt((N - i) / Math.max(1, N - touch))) : CRUISE;
      table.push(table[i - 1] + step / Math.min(CRUISE, v));
    }
    const loop = table[N] + WAIT, trailTex = getWakeTex(T);
    const fleet = ['#1b6ca8', '#d9483b'].map((c, i) => {
      const g = model(c), trail = new T.Mesh(new T.PlaneGeometry(22, 2.2), new T.MeshBasicMaterial({ map: trailTex, transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide }));
      trail.rotation.x = -Math.PI / 2; trail.position.set(-19, 2.2, 0); g.add(trail);
      g.rotation.order = 'YZX'; root.add(g);
      return { g, trail, offset: i * loop / 2 };
    });
    const a = new T.Vector3(), b = new T.Vector3();
    const sample = (i, out) => { const k = ((i % N) + N) % N, n = Math.floor(k); return out.copy(path[n]).lerp(path[n + 1], k - n); };
    return { loop, tick(time) {
      for (const f of fleet) {
        const t = Math.max(0, ((time + f.offset) % loop) - WAIT);
        let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (table[m] <= t) lo = m; else hi = m; }
        const i = lo + Math.min(1, (t - table[lo]) / (table[hi] - table[lo]));
        sample(i, f.g.position); f.g.position.y = Math.max(G, f.g.position.y);
        sample(i - 5, a); sample(i + 5, b);
        const dx = b.x - a.x, dz = b.z - a.z, heading = Math.atan2(-dz, dx), flat = Math.hypot(dx, dz);
        sample(i + 16, a);
        let turn = Math.atan2(-(a.z - b.z), a.x - b.x) - heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const high = Math.min(1, Math.max(0, (f.g.position.y - G) / 1.2));
        const flare = i > touch - 40 && i < touch ? 0.12 : i > lift - 12 && i < lift + 20 ? 0.1 : 0;   // 離地與著陸前微微抬頭
        f.g.rotation.set(-Math.max(-0.55, Math.min(0.55, turn * 1.5)) * high, heading, Math.atan2(path[Math.min(N, lo + 5)].y - path[Math.max(0, lo - 5)].y, flat) * (high > 0 ? 1 : 0) + flare);
        f.trail.visible = f.g.position.y > G + 5;
      }
    } };
  }

  window.addSceneGarden = function (T, root, bounds, y, rand, id, makeKit) {
    if (id === 'office') return window.addOfficeGarden(T, root, bounds, y, rand);
    const center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
    const w = size.x / 2, d = size.z / 2, sea = id === 'island', airport = id === 'airport';
    const span = Math.max(50, 2 * w + 32, 2 * d + 28), scale = 1024 / span;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
    const g = canvas.getContext('2d');
    g.translate(512, 512); g.scale(scale, scale);

    const batches = {};
    function add(kind, x, z, h, a, b, c, color, rx = 0, ry = 0, rz = 0) { (batches[kind] ||= []).push([x, z, h, a, b, c, color, rx, ry, rz]); }
    const box = (...args) => add('box', ...args);
    const leaf = (...args) => add('leaf', ...args);
    const frond = (...args) => add('frond', ...args);
    const lamp = (x, z, h, r, col = '#ffe3a2', stretch = 1) => add('lamp', x, z, h, r, r * stretch, r, col);
    const neon = (x, z, h, a, b, c, col, ry = 0) => add('neon', x, z, h, a, b, c, col, 0, ry, 0);
    const post = (x, z, h, r, col) => add('pole', x, z, h / 2, r, h, r, col);
    const disk = (x, z, h, r, height, col) => add('pole', x, z, h, r, height, r, col);
    const pi = Math.PI;

    function pool(x, z, r, color) {
      const grad = g.createRadialGradient(x, z, 0, x, z, r);
      grad.addColorStop(0, color); grad.addColorStop(1, color.slice(0, 7) + '00');
      g.fillStyle = grad; g.fillRect(x - r, z - r, r * 2, r * 2);
    }
    function fill(x, z, a, b, r, color) { g.fillStyle = color; g.beginPath(); g.roundRect(x - a / 2, z - b / 2, a, b, r); g.fill(); }
    function outline(x, z, a, b, r, width, color, dash = []) {
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
      g.beginPath(); g.roundRect(x - a / 2, z - b / 2, a, b, r); g.stroke(); g.setLineDash([]);
    }

    function tree(x, z, s, shade, pot = false) {
      pool(x + .12, z + .16, 1.3 * s, '#0b0e1ecc');
      if (pot) { disk(x, z, .2, .34, .4, '#b66047'); disk(x, z, .4, .39, .07, '#d9886a'); }
      post(x, z, s * 1.45, .075 * s, '#5c3f35');
      leaf(x, z, s * 1.34, .50 * s, .52 * s, .50 * s, shade);
      leaf(x + .28 * s, z + .14 * s, 1.12 * s, .40 * s, .40 * s, .40 * s, '#489b79');
      leaf(x - .25 * s, z - .14 * s, 1.20 * s, .38 * s, .38 * s, .38 * s, '#66bc8f');
      leaf(x + .04 * s, z - .02 * s, s * 1.72, .32 * s, .30 * s, .32 * s, '#94dc9b');
      for (let k = 0; k < 4; k++) {
        const fx = x + (rand() - .5) * s * 1.05, fz = z + .28 * s + (rand() - .5) * .32;
        leaf(fx, fz, .17, .22, .16 + rand() * .14, .20, k % 2 ? '#70b470' : '#2a6465');
      }
    }
    function palm(x, z, h, leanAng) {
      pool(x + .15, z + .15, h * .52, '#070e1c88'); pool(x, z, .68, '#e2be7c2e');
      disk(x, z, .05, .22, .10, '#5a6b7d');
      const segs = 5, segH = h / segs;
      let cx = x, cz = z, cy = 0.06;
      const dx = Math.cos(leanAng), dz = Math.sin(leanAng);
      for (let i = 0; i < segs; i++) {
        const t = i / (segs - 1), lean = 0.05 + Math.sin(t * pi * 0.75) * 0.16;
        const nx = cx + dx * segH * lean, nz = cz + dz * segH * lean;
        add('pole', (cx + nx) * .5, (cz + nz) * .5, cy + segH * .5, 0.095 - t * 0.032, segH * 1.08, 0.095 - t * 0.032, i % 2 ? '#875c3e' : '#704931', dz * lean, 0, -dx * lean);
        cx = nx; cz = nz; cy += segH * 0.96;
      }
      add('pole', cx, cz, cy + 0.08, 0.07, 0.20, 0.07, '#3b7d4e');
      const cols = ['#2a8252', '#3d9e60', '#58b868', '#226f48', '#48ad62'];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * pi * 2 + rand() * 0.22, upper = k % 2 === 0;
        const sc = (0.76 + rand() * 0.22) * (upper ? 0.92 : 1.06);
        frond(cx, cz, cy + (upper ? 0.14 : 0.07), sc, sc, sc, cols[k % 5], upper ? -0.18 : 0.16, a, (rand() - 0.5) * 0.14);
      }
    }
    function lanterns(x1, x2, z, alt, palette, n) {
      for (const x of [x1, x2]) { post(x, z, alt, .055, '#4c3044'); disk(x, z, .06, .11, .12, '#2d1e2b'); }
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = x1 + (x2 - x1) * t, h = alt - .46 * Math.sin(t * pi);
        const r = id === 'market' ? .18 : .092, col = palette[i % palette.length];
        if (i < n) box(x + (x2 - x1) / n / 2, z, h - .23 * (Math.sin((t + 1 / n) * pi) - Math.sin(t * pi)), (x2 - x1) / n + .06, .03, .03, '#492c3b', 0, 0, Math.atan2(-.46 * (Math.sin((t + 1 / n) * pi) - Math.sin(t * pi)), (x2 - x1) / n));
        lamp(x, z, h - r, r, col, 1.22);
        if (id === 'market') disk(x, z, h - r * 2.28, .08, .08, '#ecb347');
        pool(x, z, .86, col + '38');
      }
    }

    const anims = [];

    if (!sea && !airport) {
      const cafe = id === 'cafe', park = id === 'park';
      const colors = cafe ? ['#4e312c', '#c89165', '#ffe7b8'] : park ? ['#265c59', '#dfaf6d', '#fff1d4'] : ['#1b1630', '#50345c', '#ffbc87'];
      const a = w * 2 + 4.4, b = d * 2 + 4.4;
      const zPad = cafe ? 3.85 : 4.45;
      const rMinX = -w - 3.85, rMaxX = w + 8.05, rMinZ = -d - zPad, rMaxZ = d + zPad;
      const rCX = (rMinX + rMaxX) / 2, rCZ = (rMinZ + rMaxZ) / 2;
      const roadW = rMaxX - rMinX, roadH = rMaxZ - rMinZ, roadR = 3.0;
      fill(rCX, rCZ, roadW + 2.5, roadH + 2.5, roadR + 0.9, '#192333cc');
      outline(rCX, rCZ, roadW, roadH, roadR, 2.3, '#1d2738');
      outline(rCX, rCZ, roadW, roadH, roadR, .055, '#f6bf42dd', [.45, .35]);
      fill(0, 0, a + 0.7, b + 0.7, 2.2, colors[0] + 'cc');
      outline(0, 0, a, b, 2.1, 1.85, colors[1]);
      outline(0, 0, a, b, 2.1, .07, colors[2], [.25, .17]);

      const stripCol = cafe ? '#d9a462' : park ? '#44ccc8' : '#d65694';
      neon(0, d + .06, .08, w * 1.96, .04, .035, stripCol);
      neon(0, -d - .06, .08, w * 1.96, .04, .035, cafe ? '#d48d5e' : '#4ab8d4');

      for (const side of [-1, 1]) {
        for (let k = 0; k < 6; k++) {
          const x = w * (k * .38 - .95), z = side * (d + 1.22);
          pool(x, z, 1.45, colors[2] + '38');
          disk(x, z, .05, .09, .1, '#261e30'); post(x, z, .58, .042, '#372c43');
          lamp(x, z, .68, .092); disk(x, z, .79, .13, .05, '#261e30');
        }
        palm(-w - 1.6, side * d * .92, 2.45, side * 1.1);
        palm(rMaxX - 1.5, side * (d + 1.6), 2.55, -side * 0.9);
      }

      const innerLoop = sampleRoundedBox(rMinX + 0.55, rMaxX - 0.55, rMinZ + 0.55, rMaxZ - 0.55, roadR - 0.55, 4);
      const outerLoop = sampleRoundedBox(rMinX - 0.55, rMaxX + 0.55, rMinZ - 0.55, rMaxZ + 0.55, roadR + 0.55, 4);
      anims.push(addRoadTraffic(T, root, center, y, [
        { pts: innerLoop, closed: true, count: 6, dir: 1, speed: 0.024, scale: 0.80 },
        { pts: outerLoop, closed: true, count: 6, dir: -1, speed: 0.020, scale: 0.80 }
      ], rand));
    }

    if (id === 'cafe') {
      for (const side of [-1, 1]) {
        const z = side * (d + 2.25);
        for (const k of [-1, 1]) {
          const x = w * .58 * k;
          fill(x, z, 3.6, 2.64, .38, '#7c3838'); outline(x, z, 3.36, 2.4, .24, .06, '#ffcda4');
          pool(x, z, 2.2, '#e2a45c3c');
          post(x, z, 1.72, .045, '#4e3026'); disk(x, z, .64, .66, .1, '#f8cca2');
          disk(x, z, .73, .12, .12, '#e27d60'); leaf(x, z, .84, .11, .11, .11, '#ffd6e0');
          for (const sign of [-1, 1]) {
            const px = x + sign * .96;
            post(px, z, .32, .085, '#73413a'); disk(px, z, .36, .31, .12, '#247779');
            box(px + sign * .23, z, .58, .1, .5, .53, '#397661'); disk(x + .35 * sign, z, .76, .085, .14, '#fff5dc');
          }
          for (let j = 0; j < 10; j++) add('canopy', x, z, 1.74, 1.12, .52, 1.12, j % 2 ? '#ffe5be' : (side * k > 0 ? '#cc5a43' : '#318c89'), 0, j * pi / 5);
          lamp(x, z, 2.04, .072);
          // 咖啡廳專屬：柔和暖橘玻璃柱戶外暖爐
          const hx = x + k * 1.48, hz = z - side * .75;
          disk(hx, hz, .18, .18, .36, '#2a2220'); post(hx, hz, 1.42, .05, '#3a302d');
          lamp(hx, hz, 1.12, .10, '#e8964c', 1.75); disk(hx, hz, 1.48, .28, .05, '#c89a56');
          pool(hx, hz, 1.3, '#e08a4236');
        }
        palm(0, z + side * .2, 2.35, side * 1.4);
        for (const k of [-1, 1]) tree(k * w * .91, z, .76, '#3b8064', true);
        if (side < 0) lanterns(-w * .89, w * .89, z - .93, 2.48, ['#ffbe74', '#fff3c9'], 20);
      }
      // 路邊臨停復古敞篷跑車
      for (const [px, pz, col] of [[-w * .18, d + 2.52, '#e11d48'], [w * .18, d + 2.52, '#facc15']]) {
        const parked = makeCarMesh(T, col, 0); parked.scale.setScalar(0.82);
        parked.position.set(center.x + px, y + 0.02, center.z + pz);
        parked.userData.beamMat.opacity = 0.08; parked.userData.tailGlowMat.opacity = 0.16; root.add(parked);
      }
    }

    if (id === 'market') {
      const steamSpots = [];
      for (const side of [-1, 1]) {
        const z = side * (d + 2.32);
        for (const sign of [-1, 1]) {
          const x = sign * w * .57;
          steamSpots.push([center.x + x, center.z + z]);
          pool(x, z, 3.4, sign === side ? '#d958723e' : '#3ab8c43e');
          box(x, z, .48, 2.67, .85, 1.14, '#8b4035'); box(x, z, .94, 2.85, .1, 1.24, '#ffcf84');
          for (const u of [-1, 1]) post(x + 1.23 * u, z, 1.79, .067, '#95372c');
          for (let j = 0; j < 9; j++) {
            const col = j % 2 ? '#fff0c3' : sign * side > 0 ? '#fa5154' : '#28b7b5';
            box(x + (j - 4) * .32, z, 1.74, .322, .15, 1.54, col, .17);
            box(x + (j - 4) * .32, z + .74, 1.51, .322, .29, .09, col);
          }
          for (let j = -2; j <= 2; j++) lamp(x + j * .44, z + .5, 1.09, .128, j % 2 ? '#ff9845' : '#ffdb73');
          neon(x, z + .62, 1.92, 1.65, .06, .05, sign === side ? '#ff4ea0' : '#3bf6ea');
          tree(sign * w * .92, z, .82, '#398075', true);
        }
        lanterns(-w * .9, w * .9, z + .97, side === 1 ? 1.85 : 2.72, ['#ff5164', '#ffae42', '#ff6557', '#ffed9e'], 18);
        for (const u of [-1, 1]) {
          post(u * 1.05, z, 2.07, .11, '#e54232');
          // 雙層賽博台味直式霓虹燈箱拱門
          post(u * 2.15, z, 2.65, .06, '#2b2438');
          box(u * 2.15, z, 1.78, .16, 1.32, .48, '#1b1628');
          neon(u * 2.15, z + .25, 1.78, .12, 1.18, .04, u * side > 0 ? '#ff4498' : '#30f6ea');
          neon(u * 2.15, z - .25, 1.78, .12, 1.18, .04, u * side > 0 ? '#ffd04c' : '#a855f7');
          pool(u * 2.15, z, 1.9, u * side > 0 ? '#d8509038' : '#38c8c438');
        }
        box(0, z, 2.1, 2.95, .22, .4, '#f05240'); box(0, z, 2.3, 3.3, .16, .6, '#2c7591');
        box(0, z, 1.93, .72, .6, .24, '#8b2439'); lamp(0, z + .15, 1.94, .19, '#ffd167');
        neon(0, z + .24, 2.12, 2.7, .055, .045, '#ffcf54');
      }
      anims.push(addMarketSteam(T, root, steamSpots, y));
    }

    if (id === 'park') {
      const z = d + 2.6;
      for (let i = -w; i < w; i += .43) box(i, z, .04, .16, .07, 1.27, '#835548');
      for (const s of [-1, 1]) box(0, z + s * .43, .1, w * 2, .08, .09, '#453e56');
      const colors = ['#ed514a', '#ffc440', '#36afae', '#c17ab5'];
      lanterns(-w, w, -d - 2, 2.5, colors, 22);
      anims.push(addReflectingPool(T, root, center.x, y, center.z - d - 2.4, 1.85, 1.0, true));
      anims.push(addFireworks(T, root, center, y)); // 遊樂園專屬高空動態煙火秀！

      // 遊樂園專屬：旋轉彩燈旋轉木馬亭（前右側廣場）
      const carG = new T.Group();
      carG.position.set(center.x + w * 0.68, y, center.z - d - 2.3);
      const carBase = new T.Mesh(new T.CylinderGeometry(1.1, 1.18, 0.22, 20), new T.MeshStandardMaterial({ color: '#f4e6c6', roughness: 0.4 }));
      carBase.position.y = 0.11; carG.add(carBase);
      const carPole = new T.Mesh(new T.CylinderGeometry(0.12, 0.14, 1.8, 12), new T.MeshStandardMaterial({ color: '#ffd04c', metalness: 0.65, roughness: 0.25 }));
      carPole.position.y = 1.0; carG.add(carPole);
      const carTop = new T.Mesh(new T.ConeGeometry(1.22, 0.68, 16), new T.MeshStandardMaterial({ color: '#ff5ea8', roughness: 0.45 }));
      carTop.position.y = 2.18; carG.add(carTop);
      const carRing = new T.Mesh(new T.TorusGeometry(1.12, 0.045, 8, 24), new T.MeshBasicMaterial({ color: '#ffe066' }));
      carRing.rotation.x = pi / 2; carRing.position.y = 1.85; carG.add(carRing);
      const horses = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * pi * 2;
        const h = new T.Mesh(new T.BoxGeometry(0.14, 0.24, 0.34), new T.MeshStandardMaterial({ color: k % 2 ? '#fff4e0' : '#4ce2ff', roughness: 0.35 }));
        h.position.set(Math.cos(a) * 0.76, 0.72, Math.sin(a) * 0.76); h.rotation.y = -a; carG.add(h); horses.push({ h, k });
      }
      root.add(carG);
      anims.push({
        tick(dt, time) {
          carG.rotation.y += dt * 0.75;
          for (const it of horses) it.h.position.y = 0.72 + Math.sin(time * 3.6 + it.k * 1.1) * 0.12;
        }
      });

      // 小火車：四節車廂合併成一個部件，沿軌道來回行駛，到站會停一下
      const tk = makeKit(rand), P = tk.put;
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 1.89;
        P(null, 'box', [x, .42, 0], [1.89, .19, .93], 0, '#344161'); P(null, 'box', [x, .74, 0], [1.65, .54, .98], 0, colors[i]);
        for (const s of [-1, 1]) {
          P(null, 'box', [x, .82, s * .5], [1.25, .14, .04], 0, '', 'yellow');      // 發光暖色車窗
          for (const t of [-1, 1]) P(new T.Matrix4().makeRotationX(pi / 2), 'cyl', [x + s * .55, t * .5, -.36], [.52, .15, .52], 0, '#393451');
          P(null, 'box', [x + s * .59 + (i ? 0 : .32), 1.26, 0], [.08, .65, .83], 0, '#ffcd77');
        }
        P(null, 'box', [x + (i ? 0 : .33), 1.63, 0], [i ? 1.78 : 1.3, .17, 1.23], 0, colors[(i + 2) % 4]);
        if (!i) { P(null, 'cyl', [x - .59, 1.23, 0], [.38, .47, .38], 0, '#453653'); P(null, 'sphere', [x - .85, .82, 0], [.3, .3, .3], 0, '', 'yellow'); }
      }
      const train = tk.build(), reach = Math.max(1, w - 4.1);
      train.position.set(center.x, y, center.z + z); root.add(train);
      anims.push({ tick(dt, time) {
        const u = (time * 0.05) % 1, k = u < .5 ? u * 2 : 2 - u * 2, e = Math.min(1, Math.max(0, (k - .08) / .84));   // 兩端各停約 3 秒
        train.position.x = center.x + (e * e * (3 - 2 * e) * 2 - 1) * reach;
      } });
      for (const s of [-1, 1]) {
        const x = s * w * .77;
        palm(x, -d - 2.2, 2.65, s * 0.8);
        for (let j = 0; j < 6; j++) {
          const xx = x + rand() * 1.6 - .8, zz = -d - 2 + rand();
          leaf(xx, zz, .27, .40, .34, .38, '#369779'); lamp(xx, zz, .64, .14, colors[j % 4]);
        }
        for (let j = -1; j <= 1; j++) {
          const xx = x + j * .48, h = 2.6 - Math.abs(j) * .47;
          post(xx, z, h, .019, '#ffe4c1'); leaf(xx, z, h, .35, .46, .35, colors[j + 1]);
        }
      }
    }

    if (airport) {
      const z = d + 2.63;
      fill(0, z, w * 2 + 4, 3.9, .27, '#1b2638');
      outline(0, z, w * 2 + 3.4, 3.45, .1, .069, '#d0ebf4');
      for (let x = -w; x < w; x += 1.46) fill(x, z, .88, .1, 0, '#fff4e1');
      const chaseLights = [];
      for (let j = -6; j <= 6; j++) {
        const lx = j * w / 6, sm = new T.MeshBasicMaterial({ color: '#74edff' });
        const sp = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), sm);
        sp.position.set(center.x + lx, y + 0.14, center.z + z + 1.72);
        root.add(sp); chaseLights.push({ mat: sm, idx: j + 6 });
      }
      const radars = [];
      for (const s of [-1, 1]) {
        for (let j = -3; j <= 3; j++) fill(w * s, z + j * .4, 1.23, .2, 0, '#faf4e3');
        for (let j = -6; j <= 6; j++) {
          const x = j * w / 6, zz = z + s * 1.68;
          lamp(x, zz, .12, .078, '#6ad8ea'); pool(x, zz, .64, '#44b4d440');
        }
        const x = s * w * .7, zz = -d - 2;
        pool(x, zz, 2.3, '#dca8623c');
        post(x, zz, 2.19, .47, '#9aa8ba'); disk(x, zz, 2.26, .93, .21, '#d98852');
        disk(x, zz, 2.65, .81, .62, '#1f4e6d'); disk(x, zz, 3, .94, .14, '#9eb2c6');
        neon(x, zz, 2.95, 1.66, .045, 1.66, '#3ab8cc');
        post(x, zz, 3.45, .04, '#9eb2c6'); lamp(x, zz, 3.48, .10, '#e85244');
        const rg = new T.Group(); rg.position.set(center.x + x, y + 3.24, center.z + zz);
        rg.add(new T.Mesh(new T.BoxGeometry(0.95, 0.24, 0.08), new T.MeshStandardMaterial({ color: '#e2ecf8', metalness: 0.65, roughness: 0.25 })));
        root.add(rg); radars.push(rg);
      }
      // 動態閃燈機場引導車（沿滑行道巡航）
      const followMe = makeCarMesh(T, '#facc15', 1); followMe.scale.setScalar(0.75);
      const fmBeacon = new T.Mesh(new T.SphereGeometry(0.08, 8, 6), new T.MeshBasicMaterial({ color: '#ff9e2c' }));
      fmBeacon.position.set(0, 0.56, 0); followMe.add(fmBeacon);
      root.add(followMe);
      const fmLoop = new T.CatmullRomCurve3(sampleRoundedBox(-w - 1.5, w + 1.5, -d - 2.6, d + .45, 1.2, 3).map(([px, pz]) => new T.Vector3(center.x + px, y + 0.02, center.z + pz)), true);

      const planes = addAirliners(T, root, center, y, w, d, z, makeKit, rand);
      let fmU = 0;
      const fp1 = new T.Vector3(), fp2 = new T.Vector3();
      anims.push({
        tick(dt, time, night) {
          const head = (time * 8) % chaseLights.length;
          for (const cl of chaseLights) {
            const bright = Math.abs(cl.idx - head) < 1.2 ? 1 : 0.3;
            cl.mat.color.setRGB(0.45 * bright, 0.93 * bright, 1.0 * bright);
          }
          for (const rg of radars) rg.rotation.y += dt * 1.9;
          fmU = (fmU + dt * 0.032) % 1;
          fmLoop.getPointAt(fmU, fp1); fmLoop.getPointAt((fmU + 0.008) % 1, fp2);
          followMe.position.copy(fp1); followMe.rotation.y = Math.atan2(-(fp2.z - fp1.z), fp2.x - fp1.x);
          followMe.userData.beamMat.opacity = 0.16 + night * 0.54;
          fmBeacon.visible = Math.sin(time * 12) > 0;
          planes.tick(time);
        }
      });

      outline(0, 0, 2 * w + 3, 2 * d + 5.26, 2, .11, '#ffb645');
    }

    if (sea) {
      let lhPos = null;
      for (const s of [-1, 1]) {
        const x = s * w * .79, z = s * (d + 1.96);
        pool(x, z, 4.3, '#2cc4be44');
        for (const r of [1.86, 2.34, 2.75]) outline(x, z, r * 2, r * 2, r, .055, '#affff762', [.52, .22]);
        disk(x, z, .13, 1.56, .42, '#f4c881'); disk(x, z, .36, 1.26, .18, '#6bb990');
        if (s === 1) {
          for (let j = 0; j < 5; j++) disk(x, z, .7 + j * .5, .57 - j * .058, .5, j % 2 ? '#de4b43' : '#fff0d7');
          disk(x, z, 2.95, .44, .08, '#324a62'); lamp(x, z, 3.22, .32, '#f5d482'); disk(x, z, 3.58, .5, .15, '#2b4056');
          lhPos = [center.x + x, y + 3.22, center.z + z];
        } else {
          palm(x, z, 2.65, 0.7); palm(x - .55, z + .35, 2.05, -1.8);
        }
      }
      // 右上開放海域：渡假水上木屋礁島＋暖光棧橋（平衡海灣全景構圖）
      const rx2 = w * .92, rz2 = -(d + 2.55);
      pool(rx2, rz2, 3.8, '#2cc4be40');
      for (const r of [1.65, 2.15]) outline(rx2, rz2, r * 2, r * 2, r, .05, '#b6fff75c', [.48, .22]);
      disk(rx2, rz2, .12, 1.38, .36, '#f2c885'); disk(rx2, rz2, .32, 1.08, .15, '#64b28a');
      box(rx2 - .15, rz2 + .1, .56, .88, .44, .72, '#e8dcc8'); // 水上渡假小屋
      box(rx2 - .15, rz2 + .82, .22, 1.35, .10, .42, '#a8784c'); // 延伸木棧橋
      for (const lx of [-.65, .35]) { post(rx2 + lx, rz2 + .95, .44, .035, '#4c382c'); lamp(rx2 + lx, rz2 + .95, .52, .078, '#f4d28a'); }
      neon(rx2 - .15, rz2 + .47, .56, .64, .18, .04, '#e8bd72'); // 小屋暖光玻璃窗
      palm(rx2 + .52, rz2 - .28, 2.35, 1.2);
      if (lhPos) {
        const beamGroup = new T.Group(); beamGroup.position.set(...lhPos);
        const { mat: bm, u: bu } = makeVolumetricBeamMat(T, '#fff2bc');
        for (const dir of [-1, 1]) {
          const cone = new T.Mesh(new T.ConeGeometry(1.25, 7.8, 22, 1, true), bm);
          cone.rotation.z = dir * pi / 2; cone.position.x = dir * 3.9; beamGroup.add(cone);
        }
        root.add(beamGroup);
        anims.push({ tick(dt, time, night) { beamGroup.rotation.y += dt * 0.72; bu.uAlpha.value = 0.05 + night * 0.16; } });
      }
      // 浮島專屬：4 座閃爍紅綠航道浮標＋2 隻躍水海豚
      const buoys = [];
      for (let i = 0; i < 4; i++) {
        const a = i * pi * 0.5 + 0.4, rad = Math.max(w, d) + 3.6;
        const bg = new T.Group();
        bg.add(new T.Mesh(new T.CylinderGeometry(0.18, 0.24, 0.32, 10), new T.MeshStandardMaterial({ color: i % 2 ? '#ef4444' : '#22c55e', roughness: 0.4 })));
        const bl = new T.Mesh(new T.SphereGeometry(0.08, 8, 6), new T.MeshBasicMaterial({ color: i % 2 ? '#ff4d5a' : '#4ade80' }));
        bl.position.y = 0.30; bg.add(bl);
        bg.position.set(center.x + Math.cos(a) * rad, y + 0.06, center.z + Math.sin(a) * rad * 0.85);
        root.add(bg); buoys.push({ bg, bl, phase: i * 1.4 });
      }
      const dolphins = [];
      const dMat = new T.MeshStandardMaterial({ color: '#5c8aa8', roughness: 0.22, metalness: 0.35 });
      for (let i = 0; i < 2; i++) {
        const dg = new T.Group();
        const db = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), dMat); db.scale.set(2.4, 0.72, 0.72); dg.add(db);
        const df = new T.Mesh(new T.ConeGeometry(0.09, 0.18, 4), dMat); df.position.set(0, 0.10, 0); df.rotation.z = 0.35; dg.add(df);
        root.add(dg); dolphins.push({ dg, ang: i * pi + 1.1, rad: Math.max(w, d) + 3.2 });
      }
      const yachts = [], wakeTex = getWakeTex(T);
      for (let i = 0; i < 3; i++) {
        const yg = new T.Group();
        const hullCol = i === 0 ? '#f8fafc' : i === 1 ? '#f43f5e' : '#38bdf8';
        const hullM = new T.MeshStandardMaterial({ color: hullCol, roughness: 0.16, metalness: 0.50 });
        const hull = new T.Mesh(new T.BoxGeometry(1.15, 0.24, 0.50), hullM); hull.position.set(-0.12, 0.14, 0);
        const bow = new T.Mesh(new T.ConeGeometry(0.28, 0.62, 4), hullM);
        bow.rotation.z = -pi / 2; bow.rotation.x = pi / 4; bow.scale.set(0.65, 1, 1.15); bow.position.set(0.75, 0.14, 0);
        const cabin = new T.Mesh(new T.BoxGeometry(0.68, 0.24, 0.38), new T.MeshStandardMaterial({ color: '#142034', roughness: 0.08, metalness: 0.85 })); cabin.position.set(-0.10, 0.36, 0);
        const stripe = new T.Mesh(new T.BoxGeometry(0.54, 0.05, 0.40), new T.MeshBasicMaterial({ color: '#ffe6a3' })); stripe.position.set(-0.10, 0.36, 0);
        const mast = new T.Mesh(new T.CylinderGeometry(0.022, 0.028, 1.45, 8), new T.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.65 })); mast.position.set(0.08, 0.96, 0);
        const sail = new T.Mesh(new T.ConeGeometry(0.50, 1.18, 3), new T.MeshStandardMaterial({ color: i % 2 ? '#fff4d6' : '#ff8c70', roughness: 0.65, side: T.DoubleSide }));
        sail.position.set(0.10, 1.0, 0); sail.scale.set(0.9, 1, 0.12);
        const navL = new T.Mesh(new T.SphereGeometry(0.055, 8, 6), new T.MeshBasicMaterial({ color: '#ffe699' })); navL.position.set(0.08, 1.72, 0);
        const wake = new T.Mesh(new T.PlaneGeometry(2.6, 0.92), new T.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.58, depthWrite: false, blending: T.AdditiveBlending }));
        wake.rotation.x = -pi / 2; wake.position.set(-1.85, 0.04, 0);
        yg.add(hull, bow, cabin, stripe, mast, sail, navL, wake); root.add(yg);
        yachts.push({ g: yg, rad: Math.max(w, d) + 5.0 + i * 2.7, ang: i * 2.1, spd: 0.12 + i * 0.03 });
      }
      anims.push({
        tick(dt, time) {
          for (const b of buoys) {
            b.bg.position.y = y + 0.06 + Math.sin(time * 2.2 + b.phase) * 0.05;
            b.bl.visible = Math.sin(time * 4.2 + b.phase) > -0.2;
          }
          for (const dl of dolphins) {
            dl.ang += dt * 0.24;
            const jump = Math.sin(time * 2.4 + dl.ang * 2);
            dl.dg.position.set(center.x + Math.cos(dl.ang) * dl.rad, y - 0.15 + Math.max(-0.2, jump) * 0.65, center.z + Math.sin(dl.ang) * dl.rad * 0.85);
            dl.dg.rotation.y = -dl.ang - pi / 2;
            dl.dg.rotation.z = Math.cos(time * 2.4 + dl.ang * 2) * 0.48;
          }
          for (const yt of yachts) {
            yt.ang += dt * yt.spd;
            yt.g.position.set(center.x + Math.cos(yt.ang) * yt.rad, y + 0.02 + Math.sin(time * 2.1 + yt.rad) * 0.04, center.z + Math.sin(yt.ang) * yt.rad * 0.85);
            yt.g.rotation.y = -yt.ang - pi / 2;
          }
        }
      });
    }

    const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
    const { roughnessMap, bumpMap } = getWetAsphaltPBR(T);
    const surface = new T.Mesh(new T.PlaneGeometry(span, span), new T.MeshStandardMaterial({
      map, roughnessMap: sea ? null : roughnessMap, bumpMap: sea ? null : bumpMap, bumpScale: 0.03,
      transparent: true, depthWrite: false, roughness: sea ? 0.65 : 0.72, metalness: sea ? 0.1 : 0.20
    }));
    surface.rotation.x = -pi / 2; surface.position.set(center.x, y + .012, center.z); surface.receiveShadow = true;
    root.add(surface);

    const shapes = {
      box: () => new T.BoxGeometry(), pole: () => new T.CylinderGeometry(1, 1, 1, 14),
      leaf: () => new T.IcosahedronGeometry(1, 2), frond: () => getPalmFrondGeo(T),
      lamp: () => new T.SphereGeometry(1, 12, 8), neon: () => new T.BoxGeometry(1, 1, 1),
      canopy: () => new T.CylinderGeometry(0, 1, 1, 4, 1, false, 0, pi / 5), sail: () => new T.ConeGeometry(1, 1, 3)
    };
    const mats = {
      box: () => new T.MeshStandardMaterial({ roughness: 0.62, metalness: 0.10 }),
      pole: () => new T.MeshStandardMaterial({ roughness: 0.40, metalness: 0.42 }),
      leaf: () => new T.MeshStandardMaterial({ roughness: 0.80, metalness: 0.02 }),
      frond: () => new T.MeshStandardMaterial({ roughness: 0.64, metalness: 0.05, side: T.DoubleSide }),
      lamp: () => new T.MeshStandardMaterial({ color: '#ffefc8', emissive: '#f4c672', emissiveIntensity: 0.92, roughness: 0.28 }),
      neon: () => new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.88, roughness: 0.24 }),
      canopy: () => new T.MeshStandardMaterial({ roughness: 0.72, metalness: 0.03 }),
      sail: () => new T.MeshStandardMaterial({ roughness: 0.7, metalness: 0.02 })
    };
    const tmp = new T.Object3D(), col = new T.Color();
    for (const [kind, items] of Object.entries(batches)) {
      const mesh = new T.InstancedMesh(shapes[kind](), mats[kind](), items.length);
      mesh.castShadow = kind !== 'lamp' && kind !== 'neon';
      mesh.receiveShadow = kind !== 'lamp' && kind !== 'neon';
      items.forEach(([x, z, h, a, b, c, hex, rx, ry, rz], i) => {
        tmp.position.set(center.x + x, y + h, center.z + z);
        tmp.scale.set(a, b, c); tmp.rotation.set(rx, ry, rz); tmp.updateMatrix();
        mesh.setMatrixAt(i, tmp.matrix); mesh.setColorAt(i, col.set(hex));
      });
      mesh.computeBoundingSphere(); root.add(mesh);
    }

    if (!sea) anims.push(addMidgroundDistrict(T, root, center, y - 0.08, d, rand, id));
    anims.push(addCitySkyline(T, root, center, y - 0.1, rand, sea
      ? { count: 52, minR: 38, maxR: 66, arcStart: pi * 1.02, arcEnd: pi * 1.98, heightScale: 0.98 }
      : { count: 72, minR: 27, maxR: 56, heightScale: 1.12 }));
    anims.push(addPatrolHeli(T, root, center, y, sea ? 30 : 25, 11.8));
    anims.push(addAtmosphereLights(T, root, center, y,
      id === 'market' ? ['#ff9848', '#30f6ea', '#ff4498']
      : id === 'cafe' ? ['#ffbe68', '#ffd898', '#4ce2ff']
      : id === 'park' ? ['#ffd84d', '#3ef4e8', '#ff68b4']
      : id === 'airport' ? ['#74edff', '#ffb84d', '#4ce2ff']
      : ['#ffe098', '#38f6e8', '#68a4ff']));
    anims.push(addAmbientMotes(T, root, center, y, 42,
      id === 'market' ? '#ff9848' : '#ffd88a',
      id === 'park' ? '#ff74b8' : '#4cf4e8'));

    return {
      tick(dt, time, night) {
        for (const a of anims) a.tick(dt, time, night);
      }
    };
  };
})();
