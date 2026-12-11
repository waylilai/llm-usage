// =============================================================
//  監控島外圍的東亞海陸地形：以台灣為基底（監控城市就蓋在台灣的位置）
//    西邊：中國大陸、海南　北邊：韓國　東北：日本、琉球群島　南邊：菲律賓
//    台灣本島由監控城市取代，只在水面下留一圈淡淡的台灣輪廓（淺灘）
//  海岸線是用經緯度手描的近似輪廓（不是精確地圖）；
//  離台灣越遠的地方會往內壓縮一些，讓鄰近陸地都能出現在畫面裡。
// =============================================================
window.createAsiaTerrain = function (THREE, { WATER_Y, CSS2DObject }) {
  const LON0 = 121.0, LAT0 = 23.7;          // 台灣中部 = 城市中心
  const K = 8;                               // 1 度緯度 = 8 個單位
  const COS = Math.cos(LAT0 * Math.PI / 180);
  const R0 = 22, SQUEEZE = 0.38;             // 22 單位以外往內壓縮
  const SIZE = 300, HALF = SIZE / 2;         // 地形範圍 300 × 300

  function proj(lon, lat) {
    let x = (lon - LON0) * K * COS, z = -(lat - LAT0) * K;
    const r = Math.hypot(x, z);
    if (r > R0) { const f = (R0 + (r - R0) * SQUEEZE) / r; x *= f; z *= f; }
    return [x, z];
  }

  // ---------- 海岸線（經度, 緯度） ----------
  const LAND = {
    taiwan: [[121.56, 25.3], [121.92, 25.13], [122.0, 24.95], [121.85, 24.6], [121.78, 24.3], [121.62, 23.9], [121.5, 23.4],
      [121.33, 22.9], [120.98, 22.55], [120.85, 22.2], [120.83, 21.9], [120.7, 21.95], [120.62, 22.3], [120.3, 22.55],
      [120.15, 22.95], [120.1, 23.3], [120.2, 23.65], [120.4, 24.15], [120.6, 24.45], [120.9, 24.85], [121.05, 25.05],
      [121.2, 25.1], [121.4, 25.2]],
    penghu: [[119.55, 23.68], [119.68, 23.62], [119.62, 23.52], [119.52, 23.55]],
    mainland: [[96, 50], [131.5, 48], [131.9, 43.1], [130.7, 42.3], [129.8, 41.8], [129.4, 40.8], [127.5, 39.8], [127.4, 39.2],
      [128.4, 38.6], [129.0, 37.6], [129.4, 36.5], [129.45, 35.5], [129.0, 35.1], [128.0, 34.8], [126.5, 34.3], [126.4, 35.0],
      [126.6, 36.0], [126.2, 36.8], [126.6, 37.5], [125.6, 37.7], [125.1, 38.6], [125.4, 39.5], [124.3, 39.9], [122.9, 39.6],
      [121.6, 38.9], [121.3, 39.4], [121.9, 40.2], [122.2, 40.7], [121.0, 40.8], [119.5, 39.9], [118.0, 39.1], [117.7, 38.7],
      [118.5, 38.0], [118.9, 37.4], [119.8, 37.1], [120.7, 37.8], [121.5, 37.5], [122.6, 37.4], [121.6, 36.8], [120.7, 36.4],
      [119.5, 35.4], [119.2, 34.7], [120.3, 34.0], [120.9, 32.6], [121.9, 31.7], [121.9, 30.9], [121.0, 30.6], [122.0, 30.0],
      [121.6, 29.2], [121.5, 28.6], [120.7, 27.9], [120.3, 27.1], [119.7, 26.2], [119.5, 25.4], [118.9, 24.9], [118.1, 24.4],
      [117.3, 23.6], [116.7, 23.3], [115.6, 22.8], [114.3, 22.3], [113.5, 22.2], [112.3, 21.8], [110.9, 21.4], [110.3, 20.3],
      [109.7, 21.4], [108.5, 21.7], [107.0, 21.0], [106.6, 20.3], [105.9, 19.3], [105.7, 18.6], [106.6, 17.4], [107.6, 16.4],
      [108.3, 15.8], [109.0, 14.5], [109.3, 12.8], [109.0, 11.4], [108.0, 10.8], [106.7, 10.4], [105.0, 8.6], [104.8, 10.0],
      [103.5, 10.6], [100, 13], [96, 13]],
    hainan: [[110.0, 20.1], [110.7, 20.1], [111.0, 19.6], [110.5, 18.8], [109.8, 18.4], [109.0, 18.4], [108.6, 19.2], [108.7, 19.8], [109.3, 20.0]],
    kyushu: [[130.9, 33.9], [131.6, 33.6], [131.9, 32.8], [131.5, 31.5], [131.1, 31.0], [130.7, 31.0], [130.2, 31.3], [130.2, 32.1],
      [129.8, 32.7], [129.6, 33.2], [130.3, 33.6]],
    shikoku: [[132.6, 33.0], [133.0, 32.7], [134.2, 33.4], [134.7, 34.0], [134.1, 34.4], [133.0, 34.3], [132.4, 33.6]],
    honshu: [[130.9, 34.0], [131.8, 34.6], [132.5, 35.3], [133.5, 35.6], [135.2, 35.7], [136.0, 36.0], [136.8, 37.3], [137.3, 37.5],
      [137.0, 36.8], [138.5, 37.4], [139.5, 38.4], [139.9, 39.9], [140.0, 40.6], [140.8, 41.4], [141.5, 41.3], [141.5, 40.5],
      [142.0, 39.5], [141.5, 38.3], [141.0, 37.7], [140.9, 36.9], [140.6, 35.7], [139.8, 35.0], [139.2, 35.2], [138.8, 34.6],
      [138.2, 34.6], [137.0, 34.6], [136.8, 34.3], [136.0, 33.5], [135.1, 33.9], [135.3, 34.6], [134.2, 34.7], [133.0, 34.5],
      [132.3, 34.2], [131.4, 34.0]],
    hokkaido: [[140.0, 41.5], [140.0, 42.6], [141.2, 43.2], [141.7, 44.4], [141.9, 45.4], [143.0, 44.6], [144.5, 44.0], [145.4, 43.3],
      [145.0, 42.9], [143.3, 42.0], [141.8, 42.6], [140.9, 41.8]],
    jeju: [[126.15, 33.4], [126.6, 33.55], [126.95, 33.45], [126.6, 33.2], [126.2, 33.25]],
    okinawa: [[127.65, 26.1], [127.95, 26.45], [128.3, 26.85], [128.15, 26.9], [127.75, 26.55], [127.65, 26.3]],
    amami: [[129.2, 28.15], [129.7, 28.5], [129.6, 28.25], [129.3, 28.05]],
    yaeyama: [[123.7, 24.25], [124.35, 24.35], [124.3, 24.5], [123.85, 24.42]],
    miyako: [[125.25, 24.72], [125.45, 24.8], [125.35, 24.9], [125.22, 24.82]],
    yonaguni: [[122.93, 24.45], [123.05, 24.47], [123.0, 24.42]],
    luzon: [[120.6, 18.5], [121.2, 18.6], [122.2, 18.5], [122.3, 17.3], [122.5, 16.2], [121.6, 15.8], [121.6, 14.6], [122.0, 14.0],
      [122.6, 14.3], [123.1, 13.8], [124.1, 13.0], [124.0, 12.6], [123.3, 13.0], [122.5, 13.3], [121.9, 13.6], [121.0, 13.7],
      [120.6, 14.2], [120.6, 14.6], [120.0, 14.8], [119.8, 15.9], [120.3, 16.2], [120.4, 17.0]],
    mindoro: [[120.4, 13.5], [121.5, 13.2], [121.4, 12.3], [121.0, 12.2], [120.4, 12.8]],
    panay: [[121.9, 11.9], [122.9, 11.6], [122.6, 10.5], [122.0, 10.5], [121.9, 11.3]],
    negros: [[122.9, 11.0], [123.5, 10.6], [123.3, 9.3], [122.5, 9.5], [122.9, 10.3]],
    cebu: [[123.9, 11.3], [124.1, 10.4], [123.4, 9.5], [123.4, 10.3], [123.7, 11.0]],
    samar: [[124.3, 12.6], [125.5, 12.2], [125.6, 11.1], [124.9, 11.3], [124.3, 12.0]],
    leyte: [[124.4, 11.6], [125.0, 11.3], [125.2, 10.1], [124.7, 10.0], [124.3, 10.9]],
    bohol: [[123.8, 10.1], [124.5, 10.0], [124.4, 9.6], [123.8, 9.6]],
    mindanao: [[122.0, 7.0], [122.2, 7.9], [123.4, 8.0], [124.0, 8.6], [125.0, 9.0], [125.5, 9.8], [126.1, 9.2], [126.6, 7.3],
      [126.2, 6.3], [125.4, 5.6], [125.0, 6.0], [124.1, 6.6], [123.7, 7.6], [122.8, 7.5]],
    palawan: [[117.2, 8.4], [117.8, 8.4], [119.3, 10.1], [119.8, 11.4], [119.4, 11.3], [118.6, 10.2], [117.6, 9.0]],
    batanes: [[121.9, 20.4], [122.05, 20.5], [121.95, 20.3]]
  };
  const NAMES = [
    ['台灣', 121.55, 24.95], ['中國大陸', 115.5, 27.5], ['韓國', 127.9, 36.2], ['日本', 134.8, 35.1],
    ['琉球群島', 127.9, 26.7], ['菲律賓', 121.6, 16.4], ['海南', 109.8, 19.2], ['台灣海峽', 119.8, 24.0], ['太平洋', 128.5, 21.0]
  ];

  // ---------- 陸地遮罩（畫在 canvas 上） ----------
  const N = 1024, PPU = N / SIZE;
  const toPx = ([x, z]) => [(x + HALF) * PPU, (z + HALF) * PPU];
  const base = document.createElement('canvas'); base.width = base.height = N;
  const g = base.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = 2.2;
  const UNDERWATER = ['taiwan', 'penghu'];   // 台灣由城市取代：只畫成水下淺灘
  const drawPoly = (ctx, pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => { const [px, py] = toPx(proj(p[0], p[1])); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  for (const [k, pts] of Object.entries(LAND)) if (!UNDERWATER.includes(k)) drawPoly(g, pts);
  function blurred(px) {
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const c = cv.getContext('2d');
    c.filter = `blur(${px}px)`;
    c.drawImage(base, 0, 0);
    return cv;
  }
  const hMask = blurred(2.5).getContext('2d').getImageData(0, 0, N, N).data;
  const shallowCanvas = blurred(9);
  { // 台灣輪廓：清楚一點的淺灘
    const c = shallowCanvas.getContext('2d');
    // 只畫在綠色通道，水面 shader 用它畫出台灣的淺灘輪廓
    c.filter = 'blur(2px)'; c.globalCompositeOperation = 'lighter';
    c.fillStyle = '#00ff00'; c.strokeStyle = '#00ff00'; c.lineWidth = 2;
    for (const k of UNDERWATER) drawPoly(c, LAND[k]);
  }

  function maskAt(x, z) { // 雙線性取樣
    const fx = (x + HALF) * PPU - 0.5, fz = (z + HALF) * PPU - 0.5;
    const x0 = Math.max(0, Math.min(N - 2, Math.floor(fx))), z0 = Math.max(0, Math.min(N - 2, Math.floor(fz)));
    const tx = Math.min(1, Math.max(0, fx - x0)), tz = Math.min(1, Math.max(0, fz - z0));
    const v = (xx, zz) => hMask[(zz * N + xx) * 4] / 255;
    return (v(x0, z0) * (1 - tx) + v(x0 + 1, z0) * tx) * (1 - tz) + (v(x0, z0 + 1) * (1 - tx) + v(x0 + 1, z0 + 1) * tx) * tz;
  }

  // ---------- 雜訊（固定種子） ----------
  let seed = 23032;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const perm = new Uint8Array(512), val = new Float32Array(256);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) val[i] = rnd() * 2 - 1;
  const fade = t => t * t * (3 - 2 * t);
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
    const h = (i, j) => val[perm[(perm[i & 255] + j) & 255]];
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
  }
  const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += noise(x * f, y * f) * a; f *= 2.03; a *= 0.5; } return s; };
  const ridge = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += (1 - Math.abs(noise(x * f, y * f))) * a; f *= 2.1; a *= 0.5; } return s; };

  // ---------- 地形網格 ----------
  const SEG = 300;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const COL = {
    sand: new THREE.Color('#e6d6ad'), low: new THREE.Color('#a9c48a'), mid: new THREE.Color('#8fae72'),
    forest: new THREE.Color('#6d8a5c'), rock: new THREE.Color('#a59782'), peak: new THREE.Color('#e7e3da'),
    floor: new THREE.Color('#7fb3bd')
  };
  const tmp = new THREE.Color();
  const heights = new Float32Array(pos.count), landT = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const m = maskAt(x, z);
    if (m < 0.5) { landT[i] = -1; continue; }
    const t = Math.min(1, (m - 0.5) / 0.5);
    const r = Math.hypot(x, z);
    const amp = 0.55 + 0.75 * THREE.MathUtils.smoothstep(r, 14, 60);           // 遠方的山高一點
    const mtn = Math.pow(Math.max(0, ridge(x * 0.05 + 3.1, z * 0.05 - 1.7) - 0.45), 1.6) * 9.5;
    const hills = (fbm(x * 0.11, z * 0.11) * 0.5 + 0.5) * 0.9;
    heights[i] = 0.06 + t * 0.35 + Math.pow(t, 1.3) * (hills + mtn) * amp;
    landT[i] = t;
  }

  // 城市（監控島）所在的地方挖空成海
  let hole = 9;
  function applyHeights() {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const k = THREE.MathUtils.smoothstep(r, hole, hole + 2.5);
      let y, c;
      if (landT[i] < 0) {
        y = WATER_Y - 0.5 - (1 - maskAt(x, z) * 2) * 1.5;
        c = COL.floor;
        tmp.copy(c);
      } else {
        const h = heights[i] * k;
        y = WATER_Y - 0.35 + (0.35 + h) * k;
        const e = h;
        if (e < 0.16 || landT[i] < 0.08) tmp.copy(COL.sand);
        else if (e < 0.7) tmp.copy(COL.low).lerp(COL.mid, (e - 0.16) / 0.54);
        else if (e < 1.8) tmp.copy(COL.mid).lerp(COL.forest, (e - 0.7) / 1.1);
        else if (e < 3.2) tmp.copy(COL.forest).lerp(COL.rock, (e - 1.8) / 1.4);
        else tmp.copy(COL.rock).lerp(COL.peak, Math.min(1, (e - 3.2) / 1.4));
        // 一點點顏色變化，避免太平
        const n = fbm(x * 0.3 + 9, z * 0.3) * 0.07;
        tmp.offsetHSL(0, 0, n);
      }
      pos.setY(i, y);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    pos.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }
  applyHeights();

  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
  mesh.receiveShadow = false;
  mesh.castShadow = false;

  // ---------- 淺灘貼圖（給水面用） ----------
  const shallowTex = new THREE.CanvasTexture(shallowCanvas);
  shallowTex.wrapS = shallowTex.wrapT = THREE.ClampToEdgeWrapping;

  // ---------- 地名 ----------
  const labels = new THREE.Group();
  for (const [name, lon, lat] of NAMES) {
    const [x, z] = proj(lon, lat);
    const el = document.createElement('div');
    el.className = 'isl-geo' + (name === '台灣海峽' || name === '太平洋' ? ' sea' : '');
    el.textContent = name;
    const o = new CSS2DObject(el);
    const m = maskAt(x, z);
    o.position.set(x, WATER_Y + (m > 0.5 ? 1.2 : 0.3), z);
    labels.add(o);
  }

  return {
    mesh, labels, shallowTex, size: SIZE, proj,
    setHole(r) { const nr = Math.max(6, r - 0.5); if (Math.abs(nr - hole) > 0.2) { hole = nr; applyHeights(); } }
  };
};
