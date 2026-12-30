// =============================================================
//  3D 系統監控島（夜色浮島風格）
//    中央一座「AI監控中心」浮島：每個訂閱帳號一座能量槽，液面 = 剩餘額度
//    外圍每個「系統別」一座浮島；每支 API 一棟膠囊建物，屋頂上有狀態燈；浮島之間用光軌連起來
//    🟢 穩定發光　🟡 慢慢閃　🔴 快速閃 + 擴散警示圈；島緣色帶 = 該系統最嚴重的狀態
//  資料來源：api-side.js 發出的 'monitors-data' 事件（不需要另外連線）
// =============================================================

(() => {
// ---------- 世界尺寸（沿用政策島的數值） ----------
// ISLE：島面放大倍率。只放大地面（廣場、步道、島緣、島距），人物與建物維持原尺寸，
// 島上就多出空間給 AI 員工與居民。1.3 倍 ≈ 面積 1.7 倍、步道長 13.4（原 10.3）。
const ISLE = 1.3;
const R = 2.02 * ISLE;     // 六角島外接半徑
const SPACING_DEFAULT = 3.05 * ISLE;
let SPACING = SPACING_DEFAULT; // 格距（浮島之間留出空隙，與島同比例）。場景包可改：layout.spacing 是「相對於六角形外接半徑 R 的倍數」，1.0 ＝ 區域緊貼成一整片
const RING = 1.72 * ISLE;  // 步道半徑（居民、AI 員工、資料封包都走這圈）
const TOP = 1.55;          // 島面高度（浮在海面上）
const WATER_Y = -0.18;     // 水面高度
const SQ3 = Math.sqrt(3);

// 島的擺放順序（axial 座標）：依序取用，拼成不規則但彼此相連的城市輪廓
//（第 0 格是中央的能量站；正前方的格子排後面，才不會擋住能量站）
const SLOTS = [[0, 0], [1, 0], [-1, 0], [1, -1], [0, -1], [-1, 1], [2, -1], [-2, 1], [0, 1],
  [2, 0], [-2, 0], [1, -2], [-1, -1], [1, 1], [-1, 2], [2, -2], [-2, 2], [0, 2]];

// 區域形狀：預設是六角形（浮島）；場景包宣告 layout.shape = 'rect' 時是矩形／方形（layout.plate = { w, d }，單位是 ISLE）。
// 矩形的格子是直角網格（hub 在第 0 格，其餘依序往外擴），區域之間的距離是 layout.spacing 倍（1.0＝緊貼）。
const RECT_SLOTS = [[0, 0], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1], [2, 0], [-2, 0], [2, -1], [-2, -1],
  [0, 1], [1, 1], [-1, 1], [0, -2], [1, -2], [-1, -2], [2, 1], [-2, 1]];
let SHAPE = { type: 'hex' };
function makeShape(layout) {
  if (!layout || layout.shape !== 'rect') return { type: 'hex' };
  const pw = Math.min(5, Math.max(2.6, (layout.plate && layout.plate.w) || 3.6)), pd = Math.min(5, Math.max(2.6, (layout.plate && layout.plate.d) || 3.6));
  const hx = pw / 2 * ISLE, hz = pd / 2 * ISLE, inset = 0.45;       // inset：步道離區域邊緣的距離
  return { type: 'rect', hx, hz, rx: hx - inset, rz: hz - inset, sp: Math.min(1.5, Math.max(1, layout.spacing || 1)) };
}
const plateRadius = () => SHAPE.type === 'rect' ? Math.hypot(SHAPE.hx, SHAPE.hz) : R;

const PAL = {
  coral: '#db6a41', ink: '#211d1d', cream: '#fff8f4', yellow: '#fcea8b', stone: '#c5b5a7', green: '#71806a',
  glass: '#86a8a6', wood: '#b48560', teal: '#3e7c8c', plants: ['#9cc27a', '#8db86f', '#728f5f'],
  pastel: ['#f2b5c6', '#58a6a6', '#6f7fb5'], wall: '#f4ebdd', roof: '#db6a41', eave: '#a34e34', win: '#a8c4c2'
};
const STATUS = { green: '#22c55e', yellow: '#f59e0b', red: '#ef4444', unknown: '#a8a29e', paused: '#a8a29e' };
const ORDER = { red: 0, yellow: 1, green: 2, unknown: 3, paused: 4 };
const LEVEL_TEXT = { green: '正常', yellow: '注意', red: '異常', unknown: '等待檢查', paused: '已暫停' };

// 日夜 keyframes：分鐘、skyTop、horizon、sunColor、sunI、hemiSky、hemiGround、hemiI、night、water
// 平衡亮暗比與陰影細節：夜景保留深藍大氣層次，地面補光柔和自然，避免燈光與暗面反差刺眼
const KEYS = [
  [0, '101e40', '2c4274', 'c4d8ff', 1.38, 'a8c4f4', '586688', 2.24, 1, '204f7a'],
  [300, '132348', '34497e', 'cadcff', 1.38, 'acc6f6', '5c6a8c', 2.24, 1, '245580'],
  [360, '564e96', 'f8a48c', 'ffb482', 1.72, 'f6c4b8', '766472', 1.44, .48, '88aec8'],
  [450, '5ea9e6', 'fbe2ca', 'ffe6c4', 2.55, 'eaf4fc', '8e7e6c', 1.42, 0, '5ec6d8'],
  [720, '3c98e4', 'dff1fa', 'fff4e4', 2.95, 'eef8ff', '928574', 1.48, 0, '49bdd4'],
  [960, '4c9ee0', 'fae0c4', 'ffe0b6', 2.6, 'f5eee6', '8e7c68', 1.42, 0, '58bccf'],
  [1065, '5c4c90', 'f49684', 'ff9e66', 2.15, 'fcc6b4', '7e626c', 1.48, .28, '6e8ab8'],
  [1140, '2c2b68', 'ce7898', 'ff8e7a', 1.58, 'bea6e4', '62587a', 1.82, .70, '3a5890'],
  [1260, '112044', '30457a', 'c6daff', 1.4, 'acc6f6', '5a688c', 2.26, 1, '22527e'],
  [1440, '101e40', '2c4274', 'c4d8ff', 1.38, 'a8c4f4', '586688', 2.24, 1, '204f7a']
];

// 固定種子亂數：每次載入場景都一樣
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const hashStr = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const wrap = document.getElementById('islandWrap');
const stage = document.getElementById('islStage');
const loading = document.getElementById('islLoading');
const card = document.getElementById('islCard');

function showError(msg) {
  loading.classList.add('err');
  loading.classList.remove('hide');
  loading.innerHTML = `<div class="big">🌧️</div><div>3D 監控島載入失敗</div><small>${esc(msg)}</small>
    <small>（可切換精簡表格繼續監看。安裝依賴並打包後可離線使用 3D。）</small>`;
}

// 一般 script（不是 module），所以直接雙擊開啟 HTML 時也能載入；Three.js 用動態 import 取得
main().catch(e => {
  console.error(e);
  showError(e && e.message || String(e));
});

async function main() {
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const { CSS2DRenderer, CSS2DObject } = await import('three/addons/renderers/CSS2DRenderer.js');
  const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
  const BGU = await import('three/addons/utils/BufferGeometryUtils.js');

  const isMobile = matchMedia('(max-width: 800px)').matches;

  // ---------- 渲染器、相機、控制 ----------
  const renderer = new THREE.WebGLRenderer({
    antialias: devicePixelRatio < 1.75, alpha: true,   // 高 DPI 螢幕邊緣本來就細，不需要多重取樣抗鋸齒（省 GPU 與記憶體）
    powerPreference: 'high-performance',                // 有獨立顯示卡就用獨顯，避免落到內建顯示卡而卡頓
    stencil: false                      // 用不到，省一點頻寬給解析度
  });
  // 解析度：低起步，確認這台機器跑得動才往上加（見下方 autoQuality）。
  // v1.18 反過來做——先給高解析度再等它降——結果一開始就卡，而且降檔要連續
  // 十幾幀才會發生，使用者早就感覺到頓了。
  const PR_MAX = isMobile ? Math.min(1.5, Math.max(1, devicePixelRatio)) : Math.min(2, Math.max(1.5, devicePixelRatio));
  let PR_MIN = 1;
  let pixelRatio = Math.min(devicePixelRatio, 1.25);
  let prCap = 2;        // 由畫質預設決定的上限
  renderer.setPixelRatio(pixelRatio);
  renderer.debug.checkShaderErrors = !!new URLSearchParams(location.search).get('shaderdebug');   // 逐一等待編譯結果很慢，除錯時才開
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  // 8 和 16 在這些地面貼圖上肉眼幾乎看不出差別，但取樣次數差一倍
  const MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  stage.appendChild(renderer.domElement);

  // ---------- 畫質：Vice City 電影級 HDR-IBL 環境光反射 ＋ 柔和光暈（手機不開光暈） ----------
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  // 注入暖金日落天光＋冷青霓虹＋珊瑚暮紫反射燈箱，讓跑車烤漆、玻璃摩天樓與濕潤柏油呈現電影級 IBL 倒影
  const envPanels = [
    [[0, 12, -14], [28, 10, 1], '#ffd49e', 2.4],
    [[-16, 6, 4],  [1, 12, 24], '#3ef0e8', 2.0],
    [[16, 6, -4],  [1, 12, 24], '#ff6ea8', 1.8],
    [[0, 15, 10],  [26, 8, 1],  '#8ab8ff', 1.5]
  ];
  for (const [p, s, col, inten] of envPanels) {
    const pm = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(inten) }));
    pm.position.set(...p);
    roomEnv.add(pm);
  }
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  pmrem.dispose();

  // ---------- 方案 1：HDRI 環境光快取、PBR 貼圖快取、GTAO 環境光遮蔽 ----------
  const hdriCache = new Map();
  let rgbeLoader = null, hdriWant = '';
  async function applyHdri(url) {
    hdriWant = url || '';
    if (!url || location.protocol === 'file:') { scene.environment = envTex; dirty = true; return; }
    if (hdriCache.has(url)) { scene.environment = hdriCache.get(url); dirty = true; return; }
    try {
      if (!rgbeLoader) {
        const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
        rgbeLoader = new RGBELoader().setDataType(THREE.HalfFloatType);
      }
      const tex = await rgbeLoader.loadAsync(url);
      const pm = new THREE.PMREMGenerator(renderer);
      const env = pm.fromEquirectangular(tex).texture;
      tex.dispose(); pm.dispose();
      hdriCache.set(url, env);
      if (hdriWant === url) { scene.environment = env; dirty = true; scheduleScene(); }
    } catch (e) {
      console.warn('[HDRI] 載入失敗，改用內建環境光：', url, e?.message || e);
      if (hdriWant === url) { scene.environment = envTex; dirty = true; }
    }
  }
  const pbrTexCache = new Map();
  const pbrLoader = new THREE.TextureLoader();
  function loadPbrTex(url, isColor, repeat = 1) {
    const key = `${url}|${isColor ? 'c' : 'd'}|${repeat}`;
    if (pbrTexCache.has(key)) return pbrTexCache.get(key);
    const tex = pbrLoader.load(url, () => { dirty = true; scheduleScene(); }, undefined,
      err => console.warn('[PBR] 貼圖載入失敗：', url, err?.message || err));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = MAX_ANISO;
    tex.userData.shared = true;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    if (repeat && repeat !== 1) tex.repeat.set(repeat, repeat);
    pbrTexCache.set(key, tex);
    return tex;
  }

  let composer = null, bloomPass = null, gtaoPass = null;
  if (!isMobile) {
    try {
      const { EffectComposer } = await import('three/addons/postprocessing/EffectComposer.js');
      const { RenderPass } = await import('three/addons/postprocessing/RenderPass.js');
      const { UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js');
      const { OutputPass } = await import('three/addons/postprocessing/OutputPass.js');
      let GTAOPass = null;
      try { ({ GTAOPass } = await import('three/addons/postprocessing/GTAOPass.js')); } catch { GTAOPass = null; }
      // 深度存成貼圖，環境光遮蔽直接拿來用，不必為了深度與法線把整個場景再畫一次
      const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture });
      composer = new EffectComposer(renderer, rt);
      composer.__passes = { RenderPass, UnrealBloomPass, OutputPass, GTAOPass };
    } catch (e) { console.warn('後製效果無法啟用：', e); composer = null; }
  }

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'isl-labels';
  stage.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf4eee3, 42, 150);
  scene.environment = envTex;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.3, 520);
  if (composer) {
    const { RenderPass, UnrealBloomPass, OutputPass, GTAOPass } = composer.__passes;
    composer.addPass(new RenderPass(scene, camera));
    if (GTAOPass) {
      gtaoPass = new GTAOPass(scene, camera, 1, 1);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.updateGtaoMaterial({ radius: 0.46, distanceExponent: 1.65, thickness: 1.15, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: 12 });
      gtaoPass.blendIntensity = 0.68;
      gtaoPass.enabled = false;
      gtaoPass.setGBuffer(composer.renderTarget2.depthTexture, undefined);   // 法線由深度推算
      const aoRender = gtaoPass.render.bind(gtaoPass), aoSize = gtaoPass.setSize.bind(gtaoPass);
      gtaoPass.render = (r, writeBuffer, readBuffer, ...rest) => {           // 兩張渲染目標會輪流，每幀指到剛畫好的那張
        gtaoPass.gtaoMaterial.uniforms.tDepth.value = gtaoPass.pdMaterial.uniforms.tDepth.value = readBuffer.depthTexture;
        aoRender(r, writeBuffer, readBuffer, ...rest);
      };
      gtaoPass.setSize = (w, h) => aoSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2)));   // 陰影本來就柔和，半解析度就夠
      composer.insertPass(gtaoPass, 1);
    }
    // 光暈成本跟面積成正比：512² 是 256² 的四倍，而且和畫面解析度無關，
    // 等於每台機器都要多付這筆。畫質提升有限，改回 256²。
    bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.44, 1.18);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }
  let presetName = isMobile ? 'fast' : 'balance';
  const syncPostPasses = () => {
    const aoWant = !isMobile && (!stage.clientWidth || stage.clientWidth > 640) && presetName !== 'fast' && !!(SCN && SCN.world && SCN.world.ao);
    if (gtaoPass) gtaoPass.enabled = aoWant;
    return !!(composer && ((bloomPass && bloomPass.enabled) || (gtaoPass && gtaoPass.enabled)));
  };

  // 視角範圍：從幾乎正俯視（6°）到幾乎貼著海平面（86°），比原本的 25°～70° 寬得多
  const POLAR_MIN = THREE.MathUtils.degToRad(6);
  const POLAR_MAX = THREE.MathUtils.degToRad(86);
  const PAN_RADIUS = 110;        // 平移上限，避免把城市移出畫面找不回來

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.045;      // 越小越滑順（慣性拖得越久）
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.7;
  controls.zoomToCursor = true;        // 滾輪往游標所在位置縮放
  controls.enablePan = true;           // 右鍵／雙指可平移，看得到更多角度
  controls.screenSpacePanning = false; // 平移沿著地面走，不會往天上飄
  controls.minPolarAngle = POLAR_MIN;
  controls.maxPolarAngle = POLAR_MAX;
  controls.minDistance = 3;
  controls.maxDistance = 170;
  // 平移後把焦點拉回合理範圍，免得一路平移到看不見城市
  controls.addEventListener('change', () => {
    const t = controls.target;
    const r = Math.hypot(t.x, t.z);
    if (r > PAN_RADIUS) { const k = PAN_RADIUS / r; t.x *= k; t.z *= k; }
    t.y = THREE.MathUtils.clamp(t.y, -4, 18);
  });

  // ---------- 島上的居民與主機（見 crew.js） ----------
  // 上傳的人物模型（crew-model.js / crew-model-f.js 內嵌的 GLB）；失敗就用內建的 Q 版人物
  const crewModels = {};
  {
    const b64 = { boy: window.CREW_MODEL_B64, girl: window.CREW_MODEL_F_B64 };
    if (b64.boy || b64.girl) {
      try {
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
        const SkeletonUtils = await import('three/addons/utils/SkeletonUtils.js');
        const loader = new GLTFLoader();
        for (const [k, data] of Object.entries(b64)) {
          if (!data) continue;
          try {
            const raw = atob(data);
            const bin = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
            const gltf = await loader.parseAsync(bin.buffer, '');
            gltf.scene.traverse(o => {
              if (o.geometry) o.geometry.userData.shared = true;
              const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
              for (const m of ms) {
                if (m.map) m.map.userData.shared = true;
                if (m.normalMap) m.normalMap.userData.shared = true;
                if (m.roughnessMap) m.roughnessMap.userData.shared = true;
              }
            });
            crewModels[k] = { scene: gltf.scene, animations: gltf.animations, clone: SkeletonUtils.clone };
          } catch (e) { console.warn(`人物模型（${k}）載入失敗：`, e); }
        }
      } catch (e) {
        console.warn('人物模型載入失敗，改用內建人物：', e);
      }
    }
  }
  const life = window.createIslandLife(THREE, { CSS2DObject, TOP, ISLE, BGU, camera, cfg: window.WIDGET_CONFIG, models: crewModels });
  let SCN = null;      // 目前的場景包（null＝原本的夜色浮島），見下方「場景包」與 applyScene

  // ---------- 大氣天空（體積感雲帶＋遠景都會霓虹霞光＋雙層星夜） ----------
  const skyU = {
    uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color() },
    uNight: { value: 0 }, uTime: { value: 0 }
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 36, 20), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `
      uniform vec3 uTop, uHorizon, uSun, uSunDir; uniform float uNight, uTime; varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), f.x), mix(hash2(i + vec2(0., 1.)), hash2(i + vec2(1., 1.)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0., a = .52;
        for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.04 + vec2(13.1, 7.7); a *= .5; }
        return v;
      }
      void main(){
        vec3 d = normalize(vDir);
        vec3 sDir = normalize(uSunDir);
        float h = smoothstep(-.05, .56, d.y);
        vec3 c = mix(uHorizon, uTop, pow(h, .85));
        // 地平線大氣散射＋夜晚都會天際霓虹暈光（Vice City 暮紫青金）
        float horizBand = exp(-abs(d.y - .015) * 11.);
        vec3 cityGlow = mix(vec3(1., .64, .44), mix(vec3(.96, .34, .68), vec3(.22, .82, .94), .5 + .5 * sin(d.x * 2.4 + .6)), .55);
        c += cityGlow * horizBand * (.12 + uNight * .34);
        // 太陽 / 月亮 Mie 光暈與核心
        float sd = max(dot(d, sDir), 0.);
        c += uSun * (pow(sd, 12.) * .42 + pow(sd, 180.) * .75);
        // 高空程序化體積層雲（隨時間緩慢飄動，邊緣染上日落橘粉或夜色霓虹）
        if (d.y > .01) {
          vec2 cuv = d.xz / (d.y + .22) * 1.15 + vec2(uTime * .009, -uTime * .004);
          float cl = fbm(cuv);
          float cl2 = fbm(cuv * 2.1 + vec2(4.2, -uTime * .006));
          float mask = smoothstep(.46, .78, cl * .72 + cl2 * .36) * smoothstep(.01, .16, d.y) * (1. - smoothstep(.55, .92, d.y));
          vec3 dayCloud = mix(vec3(.94, .97, 1.), uSun * 1.08, pow(sd, 2.5) * .6 + (1. - d.y) * .25);
          vec3 nightCloud = mix(vec3(.14, .22, .42), vec3(.58, .32, .56), horizBand * .85);
          c = mix(c, mix(dayCloud, nightCloud, uNight), mask * mix(.58, .42, uNight));
        }
        // 雙層閃爍星空
        float s1 = hash(floor(d * 190.));
        float s2 = hash(floor(d * 310. + 17.3));
        float tw = .72 + .28 * sin(uTime * 2.4 + s1 * 120.);
        if (s1 > .9955 && d.y > .04) c += mix(vec3(.88, .94, 1.), vec3(1., .9, .72), fract(s1 * 97.)) * uNight * tw * (s1 - .9955) * 260.;
        if (s2 > .9972 && d.y > .08) c += vec3(.78, .92, 1.) * uNight * (s2 - .9972) * 180.;
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  // ---------- 光（電影三點光：主太陽/月光＋冷青霓虹邊緣光＋暖金都會補光） ----------
  const hemi = new THREE.HemisphereLight(0xeef6fa, 0x8f8270, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1de, 2.8);
  sun.castShadow = true;
  // 4096² 每幀要光柵化 1670 萬個深度像素，2048² 只要 420 萬。
  // 以目前的鏡頭距離和陰影範圍，2048 的邊緣銳利度已經夠。
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 22, bottom: -22, near: 1, far: 90 });
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x64dcff, 0.45); // 左後方霓虹冷青輪廓補光
  fill.position.set(-24, 13, -16);
  scene.add(fill);
  const warmFill = new THREE.DirectionalLight(0xff9b66, 0.36); // 右前方暖金/夕陽都會反射補光
  warmFill.position.set(22, 9, 18);
  scene.add(warmFill);

  // 天氣取自關渡，與監控燈號分開（只呈現視覺與圖示，不播放雨聲／雷聲）。
  // 六大場景皆包含露天大道／廣場／海灣，除非場景明確標記 world.indoor === true，否則下雨時一律呈現雨絲與撐傘
  // 白天亮度上限：閃電增亮不得超過它
  const DAY_MAX = Math.max(...KEYS.map(k => k[7] * (0.85 - k[8] * 0.3)));
  let nightNow = 0, weatherKey = '', weatherTarget = 'clear';
  const weather = window.createWeather
    ? window.createWeather({
        THREE, scene, hemi, sun, audio: null, dayMax: DAY_MAX, stableMs: 200,
        indoor: () => !!(SCN && SCN.world && SCN.world.indoor === true)
      })
    : null;

  // ---------- 水與次世代濕潤都會地面 ----------
  const waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uShallow: { value: new THREE.Color('#a4d4da') }, uDeep: { value: new THREE.Color('#6fa9b8') },
    uTime: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4) }, uSunCol: { value: new THREE.Color('#fff1de') },
    uLand: { value: null }, uLandSize: { value: 300 }, uFlat: { value: 0 },
    uGTex: { value: null }, uGScale: { value: 0.12 }, uGTexOn: { value: 0 }
  }]);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterU, fog: true,
    vertexShader: `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uShallow, uDeep, uSunDir, uSunCol; uniform float uTime, uNight, uLandSize, uFlat, uGScale, uGTexOn; uniform vec2 uCenter; uniform sampler2D uLand, uGTex; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        vec3 c;
        vec3 V = normalize(cameraPosition - vW);
        if (uFlat < .5) {
        float d = clamp(length(vW.xz - uCenter) / 34., 0., 1.);
        // 非軸向旋轉多頻海浪，徹底消除格狀重複點點感
        vec2 p1 = mat2(.82, -.57, .57, .82) * vW.xz;
        vec2 p2 = mat2(.38, .92, -.92, .38) * vW.xz;
        float w1 = sin(p1.x * .46 + uTime * .62) * cos(p1.y * .39 - uTime * .48);
        float w2 = sin(p2.x * 1.18 + uTime * 1.05 + sin(p1.y * .45)) * cos(p2.y * .94 - uTime * .82);
        float w3 = sin(p1.x * 2.1 - p2.y * 1.7 + uTime * 1.55);
        vec3 wn = normalize(vec3((w1 * .5 + w2 * .35 + w3 * .18) * .09, 1., (w2 * .5 - w1 * .32 + w3 * .16) * .09));
        vec2 luv = vec2((vW.x / uLandSize) + .5, .5 - (vW.z / uLandSize));
        vec4 lt = texture2D(uLand, luv);
        float land = lt.r;
        float tw = clamp(lt.g - lt.r, 0., 1.);
        float deep = clamp(d * .85 + w1 * .05 - smoothstep(.04, .45, land) * .8, 0., 1.);
        deep = max(deep, smoothstep(40., 120., length(vW.xz)) * .58);
        c = mix(uShallow, uDeep, deep);
        c = mix(c, uShallow * 1.10, smoothstep(.25, .6, land) * .62);
        vec3 shoal = mix(vec3(.76, .95, .89), vec3(.08, .40, .48), uNight);
        float caust = smoothstep(.52, .96, .5 + .5 * sin(p1.x * 2.2 + uTime * 1.4) * cos(p2.y * 2.4 - uTime * 1.1));
        shoal += vec3(.32, .98, .92) * caust * (.18 + uNight * .26); // 熱帶淺礁水下焦散與夜間微螢光
        c = mix(c, shoal, smoothstep(.2, .7, tw) * mix(.78, .58, uNight));
        float foam = smoothstep(.14, .32, tw) * (1. - smoothstep(.34, .56, tw)) * (.72 + .28 * sin(p1.x * 1.6 - uTime * 1.8));
        c = mix(c, mix(vec3(1., .98, .95), vec3(.36, .98, .94), uNight), foam * mix(.44, .34, uNight));
        // 物理感 Fresnel 天空倒影＋自然流暢的夕陽／月光波光路徑
        float fres = pow(1. - clamp(dot(wn, V), 0., 1.), 3.2);
        vec3 skyRef = mix(vec3(.72, .80, .96), vec3(.22, .26, .52), uNight);
        c = mix(c, skyRef, fres * .50);
        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(wn, H), 0.), 120.) * 1.2 + pow(max(dot(wn, H), 0.), 20.) * .26;
        float glint = smoothstep(.76, .99, (w2 * .6 + w3 * .4) * .5 + .5) * .08;
        c += uSunCol * (spec + glint) * (1. - uFlat);
        } else {
        float dist = length(vW.xz - uCenter);
        vec3 flatC = mix(uShallow, uDeep, clamp(dist / 92., 0., 1.) * .72);
        vec3 gt = texture2D(uGTex, vW.xz * uGScale).rgb;
        flatC *= mix(vec3(1.), gt * 2., uGTexOn * (1. - smoothstep(56., 128., dist)));
        // 非軸向雨後積水鏡面反光（模擬邁阿密熱帶陣雨後的濕潤街面）
        vec2 wp = mat2(.78, -.62, .62, .78) * vW.xz;
        float puddle = smoothstep(.32, .84, .5 + .5 * sin(wp.x * .26 + sin(wp.y * .19)) * cos(wp.y * .28));
        float fres = pow(1. - clamp(V.y, 0., 1.), 2.4);
        vec3 metroGlow = mix(vec3(.18, .44, .58), vec3(.52, .24, .52), smoothstep(14., 42., dist));
        flatC += metroGlow * (.09 + fres * .30 * puddle) * (.03 + uNight * .97) * (1. - smoothstep(52., 120., dist));   // 霓虹反光只在夜晚
        // 園區核心暖金都會光暈回彈＋積水高光
        flatC += vec3(.28, .22, .14) * exp(-dist * .062) * (.18 + uNight * .38 + puddle * .16);
        c = flatC;
        }
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(190, 96).rotateX(-Math.PI / 2), waterMat);
  water.position.y = WATER_Y;
  water.receiveShadow = false;
  const blankTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  blankTex.needsUpdate = true;
  waterU.uGTex.value = blankTex;
  scene.add(water);

  // ---------- 共用幾何與材質（零件庫） ----------
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    rbox: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    cone: new THREE.ConeGeometry(0.5, 1, 14),
    sphere: new THREE.SphereGeometry(0.5, 16, 12),
    ico: new THREE.IcosahedronGeometry(0.5, 1),
    dome: new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    torus: new THREE.TorusGeometry(0.4, 0.1, 8, 20),
    hip: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
    prism: new THREE.CylinderGeometry(0.5, 0.5, 1, 3).rotateZ(Math.PI / 2).rotateY(Math.PI / 2)
  };
  // 合併前統一格式：非索引、只留 position / normal，之後加上顏色
  const prepared = {};
  for (const [k, g] of Object.entries(G)) {
    const n = g.index ? g.toNonIndexed() : g.clone();
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name);
    prepared[k] = n;
  }

  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.04 });
  solidMat.userData.shared = true;
  const glowMat = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffc777', emissiveIntensity: 0, roughness: 0.6 });
  glowMat.userData.shared = true;
  // 青綠色玻璃燈帶（白天微亮、晚上很亮）
  const tealMat = new THREE.MeshStandardMaterial({ color: '#9ff5e6', emissive: '#3ff0d2', emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.1 });
  tealMat.userData.shared = true;

  // 場景包用的彩色發光材質（零件的 isGlow 參數：true＝暖黃、'teal'＝青綠，或下面這些名字）。亮度跟著夜色，見 applyTime
  const GLOW_COLORS = { amber: '#ffb454', orange: '#ff8a3d', pink: '#ff5fa8', blue: '#58a6ff', red: '#ff4d4d', green: '#4ade80', white: '#ffffff', violet: '#a78bfa', cyan: '#4fe3ff', yellow: '#ffe066' };
  const glowMats = {};
  const glowMatOf = name => glowMats[name] || (GLOW_COLORS[name]
    ? (() => { const m = new THREE.MeshStandardMaterial({ color: GLOW_COLORS[name], emissive: GLOW_COLORS[name], emissiveIntensity: 0.6, roughness: 0.5 }); m.userData.shared = true; return (glowMats[name] = m); })()
    : glowMat);

  // 透明玻璃（場景包用 isGlow = 'glass'）：隔間玻璃、窗戶，不擋光也不投影
  const glassMat = new THREE.MeshStandardMaterial({ color: '#dfeef3', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  glassMat.userData.shared = true;

  // 零件收集器：只記錄 {kind, matrix, color}，最後合併成少量 draw call
  // ---------- GLB 家具（Kenney Furniture Kit，CC0，見 island/assets/furniture/）：載入後每個材質變成一個「零件」，和內建零件一起合併 ----------
  // 載入失敗（例如直接雙擊 HTML、檔案不在）時 furn 是空的，P.glb 回傳 false，場景包就畫原本的方塊版本
  const furn = {};
  const FURN_FILES = ['desk', 'deskCorner', 'chairDesk', 'chair', 'computerScreen', 'laptop', 'computerKeyboard', 'computerMouse', 'lampRoundTable', 'lampRoundFloor', 'lampSquareFloor', 'lampSquareTable', 'lampWall', 'pottedPlant', 'plantSmall1', 'plantSmall2', 'plantSmall3', 'books', 'bookcaseClosed', 'bookcaseClosedWide', 'bookcaseOpen', 'bookcaseOpenLow', 'rugRectangle', 'rugRound', 'loungeSofa', 'loungeSofaLong', 'loungeChair', 'loungeDesignSofa', 'tableCoffee', 'table', 'tableRound', 'cabinetTelevision', 'speaker', 'speakerSmall', 'radio', 'trashcan', 'sideTable', 'sideTableDrawers', 'coatRackStanding', 'benchCushion', 'stoolBar', 'stoolBarSquare', 'televisionModern'];
  async function loadFurniture() {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const loader = new GLTFLoader();
      await Promise.all(FURN_FILES.map(async name => {
        try {
          const gltf = await loader.loadAsync('island/assets/furniture/' + name + '.glb');
          gltf.scene.updateMatrixWorld(true);
          const meshes = []; gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
          const box = new THREE.Box3().setFromObject(gltf.scene), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
          const parts = meshes.map((m, i) => {
            const g = m.geometry.clone().applyMatrix4(m.matrixWorld).translate(-cx, -box.min.y, -cz);   // 底面貼地、腳印置中
            const n = g.index ? g.toNonIndexed() : g;
            for (const an of Object.keys(n.attributes)) if (an !== 'position' && an !== 'normal') n.deleteAttribute(an);
            const kind = 'glb:' + name + ':' + i; prepared[kind] = n;
            const mat = Array.isArray(m.material) ? m.material[0] : m.material;
            return { kind, mat: mat.name || '', color: '#' + (mat.color ? mat.color.getHexString() : 'cccccc') };
          });
          furn[name] = { parts, size: [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z] };
        } catch (e) { /* 單一檔案失敗就略過，場景包會改畫方塊版本 */ }
      }));
      console.info('[家具] 載入 ' + Object.keys(furn).length + '/' + FURN_FILES.length + ' 個 GLB 模型');
    } catch (e) { console.warn('[家具] GLB 家具載入失敗，改用方塊版本：', e); }
  }
  await loadFurniture();

  // Load the selected workstation only when the office is first displayed.
  const previewParams = new URLSearchParams(location.search);
  const requestedDesk = previewParams.get('studio');
  const previewId = ['original', 'voxel', 'gaming'].includes(requestedDesk) ? requestedDesk : 'modern';
  let deskPending = false;
  let sampleDesk = null;
  const studioLink = document.createElement('a');
  const lab = new URL('office-lab.html', location.href);
  if (previewParams.get('demo') === '1') lab.searchParams.set('demo', '1');
  studioLink.textContent = '比較辦公室素材 ↗';
  studioLink.style.cssText = 'display:inline-block;pointer-events:auto;color:#9debd6;font-size:13px;text-decoration:underline';
  if (previewId !== 'original') lab.searchParams.set('studio', previewId);
  studioLink.href = lab;
  async function loadOfficeDesk() {
    if (deskPending || sampleDesk || previewId === 'original') return;
    deskPending = true;
    try {
      const studio = await import('./studio.js');
      sampleDesk = await studio.workstation(previewId);
      studioLink.textContent = studio.styles[previewId][0] + ' · 切換素材 ↗';
    } catch (e) {
      studioLink.textContent = '素材載入失敗，已回原版 · 切換素材 ↗';
      console.warn('[辦公室] 素材載入失敗', e);
      return;
    } finally {
      deskPending = false;
    }
    if (SCN?.id === 'office') {
      structureKey = '__desk__';
      update(data);
      dirty = true;
    }
  }
  wrap.querySelector('.isl-brand').append(studioLink);

  // 會動的部件（摩天輪、旋轉木馬、飛機…）：每個部件自己合併成 1～2 次繪製，動畫只改一個變換矩陣，幾乎不花效能
  let warmUntil = 0;
  let movers = [];
  const tickMovers = (time, dt) => { for (const m of movers) m.fn(m.o, time, dt); };
  const pruneMovers = () => { movers = movers.filter(m => { let r = m.o; while (r.parent) r = r.parent; return r === scene; }); };
  function makeKit(rnd) {
    const solid = [], buckets = {};      // buckets：發光通道名稱 → 零件
    const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    function put(base, kind, p, s, rotY = 0, color = PAL.wall, isGlow = false) {
      const j = 1 + (rnd() - 0.5) * 0.0144; // 1 ± 0.0072，防 z-fighting
      e.set(0, rotY, 0); q.setFromEuler(e);
      tmp.compose(new THREE.Vector3(...p), q, new THREE.Vector3(s[0] * j, s[1] * j, s[2] * j));
      const m = base ? base.clone().multiply(tmp) : tmp.clone();
      if (!prepared[kind]) throw new Error('未知的零件：' + kind);
      if (!isGlow) solid.push({ kind, m, color });
      else (buckets[isGlow === true ? 'glow' : isGlow] ||= []).push({ kind, m, color });
    }
    // P.glb(base, 名稱, [x, y, z], 縮放, 旋轉Y, 換色) → 有載入才畫並回傳 true。換色可以是 { 材質名: '#hex' }。模型正面朝 +z；原點在腳印中心、底面
    put.glb = (base, name, p, s = 1, rotY = 0, tint) => {
      const it = furn[name]; if (!it) return false;
      const sc = Array.isArray(s) ? s : [s, s, s];
      for (const pt of it.parts) put(base, pt.kind, p, sc, rotY, (tint && tint[pt.mat]) || pt.color);
      return true;
    };
    put.glbSize = (name) => (furn[name] ? furn[name].size : null);
    // P.moving(base, 轉軸位置, (物件, 時間, 間隔) => 改變換, (Q, I) => 用 Q 畫零件)：零件座標以轉軸位置為原點；可以巢狀
    const moving = [];
    put.moving = (base, pivot, fn, draw) => {
      const sub = makeKit(rnd), outer = new THREE.Group();
      draw(sub.put, new THREE.Matrix4());
      const inner = sub.build();
      inner.traverse(o => { if (o.isMesh) { o.userData.noInstance = true; o.userData.still = false; } });
      outer.applyMatrix4((base ? base.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeTranslation(...pivot)));
      outer.add(inner); moving.push(outer);
      movers.push({ o: inner, fn });
    };
    const desks = [];
    put.sampleDesk = base => {
      const instance = sampleDesk.clone();
      instance.userData.stationCopy = true;
      instance.applyMatrix4(base);
      desks.push(instance);
    };
    function build() {
      const toGeo = (items, colored) => {
        if (!items.length) return null;
        const c = new THREE.Color();
        const geos = items.map(it => {
          const g = prepared[it.kind].clone().applyMatrix4(it.m);
          if (colored) {
            c.set(it.color);
            const n = g.attributes.position.count, arr = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
            g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
          }
          return g;
        });
        const merged = BGU.mergeGeometries(geos, false);
        geos.forEach(g => g.dispose());
        return merged;
      };
      const out = new THREE.Group();
      for (const desk of desks) out.add(desk);
      for (const part of moving) out.add(part);
      const sg = toGeo(solid, true);
      if (sg) { const m = new THREE.Mesh(sg, solidMat); m.castShadow = m.receiveShadow = true; m.userData.still = true; out.add(m); }
      for (const [name, items] of Object.entries(buckets)) {
        const g = toGeo(items, false);
        if (g) { const m = new THREE.Mesh(g, name === 'glass' ? glassMat : name === 'teal' ? tealMat : name === 'glow' ? glowMat : glowMatOf(name)); m.userData.still = true; out.add(m); }
      }
      return out;
    }
    return { put, build };
  }

  // ---------- 浮島現代清水模建築：低彩度清水模＋雪松格柵＋清玻璃幕牆＋霧黑鋁框 ----------
  const SHELL = '#dfdcd5', SHELL2 = '#c5c1b8', TRIM = '#22262c', METAL = '#7e8690', WIN_GL = '#dfeef3', CEDAR = '#a57c52';
  const ARCH = [
    // 0 現代懸挑清水模展館
    (P, B) => {
      P(B, 'box', [0, 0.055, 0], [0.98, 0.11, 0.8], 0, TRIM);
      P(B, 'box', [0, 0.37, 0], [0.9, 0.54, 0.72], 0, SHELL);
      P(B, 'box', [0, 0.67, 0], [0.94, 0.07, 0.76], 0, SHELL2);
      P(B, 'box', [0, 0.38, 0.362], [0.74, 0.28, 0.012], 0, WIN_GL, 'glass');
      for (const x of [-0.36, -0.12, 0.12, 0.36]) P(B, 'box', [x, 0.38, 0.366], [0.02, 0.28, 0.02], 0, TRIM);
      for (const s of [-1, 1]) P(B, 'box', [s * 0.454, 0.38, 0], [0.016, 0.24, 0.52], 0, CEDAR);
      P(B, 'box', [0.28, 0.22, 0.366], [0.16, 0.28, 0.02], 0, TRIM);
      P(B, 'box', [0, 0.72, 0], [0.62, 0.025, 0.44], 0, '#2a394c');               // 屋頂太陽能光電板
      P(B, 'cyl', [-0.24, 0.76, -0.12], [0.14, 0.07, 0.14], 0, METAL);
      return 0.82;
    },
    // 1 濱海清玻璃天文穹頂館
    (P, B) => {
      P(B, 'cyl', [0, 0.055, 0], [0.94, 0.11, 0.94], 0, TRIM);
      P(B, 'cyl', [0, 0.28, 0], [0.85, 0.36, 0.85], 0, SHELL);
      P(B, 'cyl', [0, 0.46, 0], [0.88, 0.04, 0.88], 0, TRIM);
      P(B, 'dome', [0, 0.48, 0], [0.82, 0.62, 0.82], 0, WIN_GL, 'glass');
      P(B, 'cyl', [0, 0.56, 0], [0.4, 0.2, 0.4], 0, '#2e3844');                  // 內部結構核心
      P(B, 'torus', [0, 0.48, 0], [0.92, 0.92, 0.55], 0, METAL);
      P(B, 'cyl', [0, 0.82, 0], [0.13, 0.07, 0.13], 0, TRIM);
      P(B, 'box', [0, 0.2, 0.425], [0.18, 0.24, 0.02], 0, TRIM);
      return 0.88;
    },
    // 2 雙層懸挑露台建築
    (P, B) => {
      P(B, 'box', [0, 0.055, 0], [0.96, 0.11, 0.76], 0, TRIM);
      P(B, 'box', [0, 0.3, 0], [0.88, 0.4, 0.68], 0, SHELL);
      P(B, 'box', [-0.1, 0.66, -0.04], [0.64, 0.32, 0.56], 0, SHELL2);
      P(B, 'box', [0, 0.31, 0.343], [0.74, 0.2, 0.012], 0, WIN_GL, 'glass');
      P(B, 'box', [0, 0.42, 0.346], [0.78, 0.024, 0.03], 0, TRIM);
      P(B, 'box', [-0.1, 0.66, 0.244], [0.5, 0.18, 0.012], 0, WIN_GL, 'glass');
      P(B, 'box', [-0.1, 0.52, 0.246], [0.54, 0.04, 0.04], 0, CEDAR);            // 雪松木陽台飾帶
      P(B, 'box', [0.3, 0.54, 0.1], [0.22, 0.08, 0.22], 0, METAL);
      return 0.88;
    },
    // 3 現代清水模與玻璃帷幕塔
    (P, B) => {
      P(B, 'box', [0, 0.055, 0], [0.82, 0.11, 0.82], 0, TRIM);
      P(B, 'box', [0, 0.54, 0], [0.64, 0.96, 0.64], 0, SHELL);
      for (let i = 0; i < 3; i++) {
        P(B, 'box', [0, 0.26 + i * 0.26, 0.322], [0.52, 0.13, 0.012], 0, WIN_GL, 'glass');
        P(B, 'box', [0, 0.33 + i * 0.26, 0.326], [0.56, 0.02, 0.024], 0, TRIM);
      }
      P(B, 'box', [0, 1.04, 0], [0.56, 0.07, 0.56], 0, TRIM);
      P(B, 'cyl', [0.16, 1.18, 0.12], [0.022, 0.24, 0.022], 0, METAL);
      return 1.12;
    }
  ];

  // 島中央的「系統核心」：清水模基台＋黑鋼框清玻璃中庭＋柔和能量柱
  function buildHQ(P, B) {
    P(B, 'cyl', [0, 0.06, 0], [1.18, 0.12, 1.18], 0, TRIM);
    P(B, 'cyl', [0, 0.28, 0], [1.02, 0.34, 1.02], 0, SHELL);
    P(B, 'cyl', [0, 0.46, 0], [1.06, 0.04, 1.06], 0, TRIM);
    P(B, 'cyl', [0, 0.56, 0], [0.8, 0.18, 0.8], 0, SHELL2);
    P(B, 'cyl', [0, 0.94, 0], [0.38, 0.58, 0.38], 0, WIN_GL, 'glass');
    P(B, 'cyl', [0, 0.94, 0], [0.11, 0.54, 0.11], 0, '', 'teal');
    P(B, 'cyl', [0, 1.25, 0], [0.46, 0.06, 0.46], 0, TRIM);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; P(B, 'box', [Math.cos(a) * 0.21, 0.94, Math.sin(a) * 0.21], [0.032, 0.58, 0.032], a, TRIM); }
    P(B, 'box', [0, 0.22, 0.51], [0.24, 0.26, 0.02], 0, TRIM);
  }

  // ---------- 高解析地面貼圖（512×512 邏輯 256 座標，兼顧場景包相容性與近景銳利度） ----------
  function groundTexture(kind, base, rnd) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.scale(2, 2);
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    if (typeof kind === 'function') {       // 場景包自己畫（木地板、磁磚、柏油…），以 256×256 邏輯座標繪製在 512×512 畫布上
      kind(g, rnd, base);
    } else if (kind === 0) {
      g.strokeStyle = 'rgba(110,85,60,.16)'; g.lineWidth = 2.2;
      for (let y = 0; y < 256; y += 32) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
        for (let x = (y / 32) % 2 ? 32 : 0; x < 256; x += 64) {
          g.fillStyle = `rgba(255,250,242,${0.03 + rnd() * 0.06})`;
          g.fillRect(x + 2, y + 2, 60, 28);
          g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke();
        }
      }
    } else if (kind === 1) {
      for (let i = 0; i < 320; i++) {
        g.fillStyle = `rgba(${rnd() < .5 ? '110,145,84' : '155,124,94'},${0.08 + rnd() * 0.12})`;
        g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 1.5 + rnd() * 5.5, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === 3) { // 草地：多層次細草葉＋微光野花
      for (let i = 0; i < 1200; i++) {
        const l = 32 + rnd() * 26;
        g.fillStyle = `hsla(${96 + rnd() * 28},${38 + rnd() * 26}%,${l}%,${0.22 + rnd() * 0.34})`;
        g.fillRect(rnd() * 256, rnd() * 256, 1.5 + rnd() * 2.5, 3.5 + rnd() * 5.5);
      }
      for (let i = 0; i < 52; i++) {
        const fx = rnd() * 256, fy = rnd() * 256, fr = 1.2 + rnd() * 1.4;
        g.fillStyle = ['rgba(255,244,248,.86)', 'rgba(255,226,130,.78)', 'rgba(252,188,208,.82)', 'rgba(196,236,255,.78)'][i % 4];
        g.beginPath(); g.arc(fx, fy, fr, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === 4) { // 石板廣場：帶斜角高光與微色差
      g.strokeStyle = 'rgba(65,70,82,.24)'; g.lineWidth = 1.6;
      for (let y = 0; y < 256; y += 28) for (let x = (y / 28) % 2 ? -18 : 0; x < 256; x += 36) {
        g.fillStyle = `rgba(${198 + rnd() * 34},${194 + rnd() * 28},${186 + rnd() * 22},.38)`;
        g.fillRect(x + 1, y + 1, 34, 26); g.strokeRect(x + 1, y + 1, 34, 26);
        g.fillStyle = 'rgba(255,255,255,.12)';
        g.fillRect(x + 2, y + 2, 32, 2.5);
      }
    } else {
      g.fillStyle = 'rgba(255,255,255,.18)';
      for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 14, 256);
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = MAX_ANISO;          // 斜看地面時的貼圖清晰度
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }
  const GRASS = ['#5f8f4c', '#679653', '#5a8a4a', '#6c9a56', '#628f50', '#5c8c52'];
  const grassTex = GRASS.map((c, i) => { const t = groundTexture(3, c, mulberry32(77 + i)); t.userData.shared = true; return t; });
  const paveTex = groundTexture(4, '#c9c3b8', mulberry32(91)); paveTex.userData.shared = true;
  const pathTex = groundTexture(0, '#b9b1a4', mulberry32(93)); pathTex.userData.shared = true;
  // 目前使用的島面貼圖（場景包可換）：top 依島的順序輪流用
  let padTex = { top: grassTex, pave: paveTex, path: pathTex };
  function disposeCustomPadTex() {
    const list = [...(Array.isArray(padTex.top) ? padTex.top : [padTex.top]), padTex.pave, padTex.path];
    for (const t of list) if (t && !t.userData?.shared) t.dispose();
  }

  // 狀態燈用的光暈貼圖
  const haloTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  // ---------- 遠景：雲、遠山 ----------
  const rndScene = mulberry32(20261105);
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    const n = 3 + Math.floor(rndScene() * 4);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(G.sphere, cloudMat);
      const sc = 1.6 + rndScene() * 1.8;
      s.scale.set(sc * 1.4, sc * 0.8, sc);
      s.position.set(k * 1.5 - n * 0.7, rndScene() * 0.6, rndScene() * 1.2);
      c.add(s);
    }
    c.position.set(-80 + rndScene() * 160, 14 + rndScene() * 10, -70 + rndScene() * 60);
    c.userData.speed = 0.4 + rndScene() * 0.5;
    clouds.add(c);
  }
  scene.add(clouds);

  // 外圍的東亞海陸地形（見 geo.js）
  const terrain = window.createAsiaTerrain(THREE, { WATER_Y, CSS2DObject });
  scene.add(terrain.mesh, terrain.labels);
  terrain.mesh.material.envMapIntensity = 0.15;
  waterU.uLand.value = terrain.shallowTex;
  waterU.uLandSize.value = terrain.size;

  // ---------- 城市（依資料重建） ----------
  let city = null;               // { group, islands: Map(sys -> island), center, radius, beacons, packets }
  let structureKey = '';
  let data = [];
  const pickables = [];
  let selected = null;           // { type: 'island'|'api'|'crew'|'server'|'hub'|'agent', sys, id }
  let agentsMeta = {};           // 最近一次的 AI 員工資料（web/agents.js）
  const statusSummary = document.createElement('strong');
  statusSummary.className = 'status-summary';
  wrap.querySelector('.isl-legend').append(statusSummary);

  const axialToWorld = (q, r) => SHAPE.type === 'rect'
    ? new THREE.Vector3(q * 2 * SHAPE.hx * SHAPE.sp, 0, r * 2 * SHAPE.hz * SHAPE.sp)
    : new THREE.Vector3(SQ3 * SPACING * (q + r / 2), 0, 1.5 * SPACING * r);
  const slotList = () => SHAPE.type === 'rect' ? RECT_SLOTS : SLOTS;
  const sysOf = m => m.system || '未分類';
  const worstOf = list => list.reduce((w, m) => (ORDER[m.level] ?? 5) < (ORDER[w] ?? 5) ? m.level : w, 'paused');

  function groupData(list) {
    const systems = [...new Set(list.map(sysOf))];
    return systems.map(name => ({ name, apis: list.filter(m => sysOf(m) === name) }));
  }
  // 場景包可以限制一座島最多畫幾支 API（layout.maxApis）。照資料原順序取前 N 支（順序固定，不隨燈號跳動）；
  // 沒畫出來的仍然在背景監控，燈號與計數照樣算進去（applyStatus 用完整清單）。
  function visibleApis(apis, cap) {
    if (!Number.isInteger(cap) || cap < 1) return { shown: apis, hidden: 0 };
    return { shown: apis.slice(0, cap), hidden: Math.max(0, apis.length - cap) };
  }

  function disposeCity() {
    if (!city) return;
    city.billboard?.dispose();
    city.group.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      if (o.isSkinnedMesh) o.skeleton?.dispose();
      if (o.isCSS2DObject && o.element) o.element.remove();
      if (o.geometry && !Object.values(G).includes(o.geometry) && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material && !o.material.userData.shared && o.material !== solidMat && o.material !== glowMat && o.material !== waterMat) {
        if (o.material.map && o.material.map !== haloTex && !o.material.map.userData.shared) o.material.map.dispose();
        o.material.dispose();
      }
    });
    life.clear();
    scene.remove(city.group);
    lastShadow = -Infinity;
    pickables.length = 0;
    city = null;
  }

  // ---------- 把重複的小物件合併成 InstancedMesh ----------
  // 島上大量裝飾（同款方塊 120 個、樹幹 15 個…）幾何體與材質完全相同，只有位置不同。
  // 原本每個都是一次繪製呼叫；合併後同一款只要一次。
  // 只處理「不透明、不自體發光、沒有子物件、不是點選用的隱形盒」的靜態裝飾，
  // 會變色或淡入淡出的（狀態燈、信標、光環、雲）一律跳過，免得動畫失效。
  // 能不能合併成 instance，前提是「材質是同一個實例」。
  // 這個場景有 771 個靜態網格卻用了 347 個材質——外觀相同但各自 new 了一份。
  // 先把外觀相同的靜態材質收斂成同一個實例，instancing 才有東西可合併。
  // 幾何體同理：48 個一模一樣的方塊各自 new 了一份 BoxGeometry，
  // uuid 不同就併不起來。依「類型＋建構參數」收斂成同一份。
  const geoPool = new Map();
  function canonGeometry(g) {
    if (!g || !g.parameters) return g;           // 合併過的自訂幾何沒有 parameters，跳過
    // Shape 內含每次重建都不同的 UUID，不可保留在永久快取。
    if (g.parameters.shapes || g.parameters.path) return g;
    const key = g.type + '|' + JSON.stringify(g.parameters);
    const hit = geoPool.get(key);
    if (hit && hit !== g) { g.dispose(); return hit; }
    geoPool.set(key, g);
    g.userData.shared = true;
    return g;
  }

  const matPool = new Map();
  function canonMaterial(m) {
    // 場景專用貼圖由該場景管理，避免跨場景快取持續保留。
    if (m.map) return m;
    const key = [m.type, m.color && m.color.getHexString(), m.roughness, m.metalness,
      m.flatShading, m.side, m.vertexColors, m.map && m.map.uuid, m.envMapIntensity,
      m.polygonOffset, m.polygonOffsetFactor].join('|');
    const hit = matPool.get(key);
    if (hit) { if (hit !== m) m.dispose(); return hit; }
    matPool.set(key, m);
    m.userData.shared = true;
    return m;
  }

  const instanceable = o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible) return false;
    if (o.children.length) return false;
    const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || m.visible === false) return false;
    if (m.emissive && m.emissiveIntensity > 0 &&
        (m.emissive.r > 0.01 || m.emissive.g > 0.01 || m.emissive.b > 0.01)) return false;
    if (o.userData && o.userData.noInstance) return false;
    if (pickables.includes(o)) return false;
    return true;
  };

  // 辦公桌複本共用同一份網格和材質。僅處理固定桌組，保留原材質及陰影設定。
  function batchDesks(root) {
    const batches = new Map();
    root.updateMatrixWorld(true);
    root.traverse(desk => {
      if (!desk.userData.stationCopy) return;
      desk.traverseVisible(o => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length ||
            Array.isArray(o.material) || o.material.transparent || o.morphTargetInfluences ||
            o.matrixWorld.determinant() <= 0) return;
        const id = [o.geometry.uuid,o.material.uuid,o.castShadow,o.receiveShadow].join('/');
        if (!batches.has(id)) batches.set(id,[]);
        batches.get(id).push(o);
      });
    });
    const inv = root.matrixWorld.clone().invert();
    for (const parts of batches.values()) {
      if (parts.length < 2) continue;
      const sample = parts[0];
      const mesh = new THREE.InstancedMesh(sample.geometry,sample.material,parts.length);
      mesh.castShadow = sample.castShadow;
      mesh.receiveShadow = sample.receiveShadow;
      const mat = new THREE.Matrix4();
      parts.forEach((o,i) => {
        mesh.setMatrixAt(i,mat.multiplyMatrices(inv,o.matrixWorld));
        o.removeFromParent();
      });
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
  }

  // 先在背景把整個場景的著色器編譯好；否則物件第一次進入鏡頭時才編譯，畫面會凍結約 0.3 秒
  let warmTimer = 0;
  function warmShaders() {
    clearTimeout(warmTimer);
    warmTimer = setTimeout(() => {
      const before = renderer.getRenderTarget();
      try {
        if (syncPostPasses()) renderer.setRenderTarget(composer.renderTarget2);   // 編譯參數要和實際畫圖的目標一致
        renderer.compile(scene, camera);      // 只送出編譯、不輪詢結果：compileAsync 在場景重建時會讀到已釋放的材質
      } catch { /* 不支援就照舊：用到時才編譯 */ }
      renderer.setRenderTarget(before);
    }, 60);
  }

  // 固定不動的東西（合併後的建築、實例化裝飾、點選用的隱形盒）不必每幀重算位置矩陣；
  // 會上下漂浮的場景（浮島）整座島都在動，不能凍結。
  function freezeStatics(root) {
    if (!(SCN && SCN.world && SCN.world.noBob)) return 0;
    root.updateMatrixWorld(true);
    let n = 0;
    root.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || o.children.length || o.userData.still === false) return;
      const still = o.userData.still || (o.isInstancedMesh && o.userData.shared) || (o.material && o.material.visible === false);
      if (!still) return;
      o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; n++;
    });
    return n;
  }

  function instanceStatics(root) {
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (!instanceable(o)) return;
      o.material = canonMaterial(o.material);
      o.geometry = canonGeometry(o.geometry);
    });
    const buckets = new Map();
    root.traverse(o => {
      if (!instanceable(o)) return;
      const key = o.geometry.uuid + '|' + o.material.uuid;
      let b = buckets.get(key);
      if (!b) buckets.set(key, b = []);
      b.push(o);
    });
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const m4 = new THREE.Matrix4();
    let saved = 0;
    for (const list of buckets.values()) {
      if (list.length < 4) continue;              // 數量太少不值得
      const first = list[0];
      const im = new THREE.InstancedMesh(first.geometry, first.material, list.length);
      im.castShadow = first.castShadow;
      im.receiveShadow = first.receiveShadow;
      im.userData.shared = true;                  // disposeCity 不要釋放共用的幾何與材質
      list.forEach((o, i) => {
        m4.copy(inv).multiply(o.matrixWorld);
        im.setMatrixAt(i, m4);
        o.removeFromParent();
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      root.add(im);
      saved += list.length - 1;
    }
    return saved;
  }

  // 島上的格子：交錯排列、避開中央系統塔
  function layoutCells(n) {
    const rect = SHAPE.type === 'rect';
    for (const size of [0.62, 0.56, 0.5, 0.46, 0.42, 0.38]) {
      const cells = [];
      const rowH = size * 0.92;
      for (let row = -6; row <= 6; row++) {
        const z = row * rowH;
        const off = (row & 1) ? size / 2 : 0;
        for (let col = -7; col <= 7; col++) {
          const x = col * size + off;
          if (rect) {     // 矩形區域：只要落在步道內側、避開系統塔與主機
            if (Math.abs(x) > SHAPE.rx - 0.3 - size * 0.4 || Math.abs(z) > SHAPE.rz - 0.3 - size * 0.4) continue;
          } else if (Math.hypot(x, z) > 1.36 * ISLE - size * 0.45) continue;
          if (Math.hypot(x, z + 0.58) < 0.62 + size * 0.45) continue; // 系統塔
          if (Math.hypot(x, z - (rect ? SHAPE.rz - 0.62 : 1.3 * ISLE)) < 0.34 + size * 0.45) continue;  // 主機
          cells.push([x, z]);
        }
      }
      if (cells.length >= n) {
        // 越靠前（+z，面向鏡頭）越先放
        cells.sort((a, b) => (b[1] - a[1]) || (Math.abs(a[0]) - Math.abs(b[0])));
        return { size, cells: cells.slice(0, n) };
      }
    }
    return { size: 0.36, cells: Array.from({ length: n }, (_, i) => [Math.cos(i) * 1.0, Math.sin(i) * 1.0]) };
  }

  // ---------- 浮島的岩石底座：上面是六角形，往下收成不規則的岩錐 ----------
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
  rockMat.userData.shared = true;
  const hexDist = (x, z) => { // 六角形（頂點朝 ±z）在這個方向的邊界距離
    const th = Math.atan2(-z, x);
    const phi = ((th % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3);
    return (R * Math.cos(Math.PI / 6)) / Math.cos(Math.min(phi, Math.PI / 3 - phi));
  };
  function rockUnderside(rnd, depth) {
    const RAD = 30, H = 7;
    const geo = new THREE.CylinderGeometry(1, 1, 1, RAD, H, false);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color(), top = new THREE.Color('#5b4a3a'), mid = new THREE.Color('#5d6670'), low = new THREE.Color('#3a4352');
    const bumps = Array.from({ length: 9 }, () => [rnd() * Math.PI * 2, 0.6 + rnd() * 0.7, rnd() * 0.25]);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const t = 0.5 - y;                       // 0 = 頂、1 = 底
      const a = Math.atan2(z, x);
      let r = Math.hypot(x, z) < 1e-4 ? 0 : 1;
      const edge = hexDist(Math.cos(a), Math.sin(a)) * 0.995;
      let k = 1 - Math.pow(t, 0.9) * 0.82;      // 往下收
      for (const [ba, bf, bs] of bumps) k += Math.cos((a - ba) * 3 * bf) * bs * t * 0.35;
      k += (rnd() - 0.5) * 0.12 * t;
      const yy = -t * depth * (1 + (rnd() - 0.5) * 0.18 * t);
      const rr = r * edge * Math.max(0.05, k);
      pos.setXYZ(i, Math.cos(a) * rr, t < 0.02 ? 0 : yy, Math.sin(a) * rr);
      if (t < 0.12) c.copy(top); else c.copy(mid).lerp(low, Math.min(1, (t - 0.12) / 0.8));
      c.offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.castShadow = false; m.receiveShadow = true;
    return m;
  }

  // 夜晚路燈下的光池、浮島底下的青光（亮度跟著夜色）
  // ---------- 螢火蟲：入夜後在每座島上飄的小光點 ----------
  // 每座島一個 Points（一次繪製），位置的飄動全在著色器裡算，CPU 不用每幀更新
  const fireflyU = { uTime: { value: 0 }, uNight: { value: 0 }, uScale: { value: 300 } };
  const fireflyMat = new THREE.ShaderMaterial({
    uniforms: fireflyU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime, uScale; varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (.25 + aSeed.x * .35) + aSeed.y * 6.283;
        p.x += sin(t) * .22 + sin(t * 2.3 + aSeed.z * 5.) * .07;
        p.z += cos(t * .8 + aSeed.z * 6.283) * .22;
        p.y += sin(t * 1.7 + aSeed.w * 6.283) * .12;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        vA = .35 + .65 * pow(.5 + .5 * sin(uTime * (1.2 + aSeed.w * 2.) + aSeed.x * 40.), 2.);   // 一明一滅
        gl_PointSize = clamp(uScale * (.035 + aSeed.z * .03) / -mv.z, 1., 14.);
      }`,
    fragmentShader: `
      uniform float uNight; varying float vA;
      void main() {
        float d = length(gl_PointCoord - .5);
        float a = smoothstep(.5, .0, d);
        gl_FragColor = vec4(vec3(1., .93, .55) * (a * a * 1.6), a * vA * uNight);
      }`
  });
  fireflyMat.userData.shared = true;
  function addFireflies(parent, rnd, n = 22) {
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = (0.6 + Math.sqrt(rnd()) * 2.3) * ISLE;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = TOP + 0.18 + rnd() * 1.1; pos[i * 3 + 2] = Math.sin(a) * r;
      for (let k = 0; k < 4; k++) seed[i * 4 + k] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TOP + 0.7, 0), 3.6 * ISLE);   // 飄動範圍算進去，才不會被誤判成在畫面外
    const pts = new THREE.Points(g, fireflyMat);
    pts.renderOrder = 3;
    parent.add(pts);
    return pts;
  }

  const nightSprites = [];
  function nightGlow(color, size, opacity, pos, parent, flat = false) {
    let o;
    if (flat) {
      o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: haloTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    } else {
      const mat = new THREE.SpriteMaterial({ map: haloTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      o = new THREE.Sprite(mat);
    }
    o.scale.set(size, flat ? 1 : size, size);
    o.position.copy(pos);
    o.renderOrder = 2;
    parent.add(o);
    nightSprites.push({ o, base: opacity, day: flat ? 0.15 : 0.35 });
    return o;
  }

  // 光軌（浮島之間的連線）：流動的發光虛線
  const linkMats = [];
  function makeLink(from, to, lift, color, radius = 0.028) {
    const mid = from.clone().lerp(to, 0.5); mid.y += lift;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const len = curve.getLength();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uLen: { value: len }, uColor: { value: new THREE.Color(color) }, uNight: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform float uTime, uLen, uNight; uniform vec3 uColor; varying vec2 vUv;
        void main(){ float u = vUv.x * uLen * 2.2 - uTime * 1.6; float dash = smoothstep(.15,.3,fract(u)) * (1. - smoothstep(.55,.7,fract(u)));
          float a = (.28 + dash * .72) * smoothstep(0.,.04,vUv.x) * (1. - smoothstep(.96,1.,vUv.x));
          gl_FragColor = vec4(uColor * (1.3 + uNight * 1.5), a * (.55 + uNight * .45)); }`
    });
    linkMats.push(mat);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 6, false), mat);
    tube.renderOrder = 3;
    return { tube, curve, mat };
  }

  // ---------- 場景包（外觀換皮：咖啡廳、辦公室…；預設 SCN = null 就是原本的夜色浮島） ----------
  // 場景包放在 web/island/scenes/*.js，向 window.IslandScenes 註冊。每個掛鉤出錯都會退回預設外觀，不會讓整座島蓋不起來。
  // H：場景包建造時可以用的工具
  const canvasTex = (draw, size = 256) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    draw(cv.getContext('2d'), size);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  };
  // SHAPE：目前區域形狀（{ type:'hex' } 或 { type:'rect', hx, hz, rx, rz }：hx／hz＝半寬／半深，rx／rz＝步道的半寬／半深）；ring(t)：步道上第 t 圈位置（相對區域中心）
  const H = { THREE, G, TOP, ISLE, R, RING, WATER_Y, PAL, STATUS, mulberry32, hashStr, nightGlow, canvasTex, haloTex, SQ3, SHAPE, ring: t => life.ringPoint(t) };
  function decorate(kit, isl, rnd, idx, isHub) {
    if (SCN && SCN.decorate) {
      try { SCN.decorate(kit.put, isl, rnd, idx, isHub, H); return; } catch (e) { console.warn('[場景] 裝飾失敗，改用預設：', e); }
    }
    if (SHAPE.type === 'rect') decorateRimRect(kit, isl, rnd, idx, isHub); else decorateRim(kit, isl, rnd, idx, isHub);
  }
  // 矩形區域的預設島緣：四個角落各一根路燈，前方留給主機（場景包通常會自己做 decorate）
  function decorateRimRect(kit, isl, rnd, idx, isHub) {
    const { hx, hz } = SHAPE;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const lx = sx * (hx - 0.22), lz = sz * (hz - 0.22);
      kit.put(null, 'cyl', [lx, TOP + 0.03, lz], [0.09, 0.06, 0.09], 0, TRIM);
      kit.put(null, 'cyl', [lx, TOP + 0.26, lz], [0.03, 0.46, 0.03], 0, '#3a4250');
      kit.put(null, 'cyl', [lx, TOP + 0.53, lz], [0.09, 0.03, 0.09], 0, '#3a4250');
      kit.put(null, 'box', [lx, TOP + 0.46, lz], [0.08, 0.1, 0.08], 0, '', true);
      nightGlow('#ffc777', 0.36, 0.6, new THREE.Vector3(lx, TOP + 0.46, lz), isl);
    }
  }
  // 每支 API 的建築：場景包提供 apiArch（陣列，依名稱固定挑一種）；失敗就退回預設膠囊建物
  function putApiBuilding(put, base, m, rnd) {
    if (sampleDesk && SCN?.id === 'office' && SCN.studioDesk !== false) {
      put.sampleDesk(base);
      return 0.86;
    }
    const list = SCN && SCN.apiArch && SCN.apiArch.length ? SCN.apiArch : ARCH;
    const fn = list[hashStr(m.name) % list.length];
    try { return fn(put, base, mulberry32(hashStr(m.id || m.name)), H) || 1; }
    catch (e) { console.warn('[場景] API 建築失敗，改用預設：', e); return ARCH[hashStr(m.name) % ARCH.length](put, base) || 1; }
  }
  function putCore(put, base) {
    if (SCN && SCN.core) { try { SCN.core(put, base, H); return; } catch (e) { console.warn('[場景] 系統核心失敗，改用預設：', e); } }
    buildHQ(put, base);
  }

  // ---------- 中央的 AI監控中心 ----------
  const TANK_COLORS = [['claude', '#ffae3b'], ['codex', '#2fe3bf'], ['gpt', '#2fe3bf'], ['grok', '#b48cff'], ['gemini', '#6aa8ff'], ['ollama', '#f4f4f4'], ['copilot', '#7ee081']];
  const tankColor = (p, i) => {
    const k = `${p.type || ''} ${p.id || ''} ${p.name || ''}`.toLowerCase();
    const hit = TANK_COLORS.find(([n]) => k.includes(n));
    return hit ? hit[1] : ['#ffae3b', '#2fe3bf', '#b48cff', '#6aa8ff'][i % 4];
  };
  let usage = window.__usageData || [];
  function buildHub(group, pos) {
    const hub = new THREE.Group();
    hub.position.copy(pos);
    group.add(hub);
    const rnd = mulberry32(5150);
    const kit = makeKit(rnd);
    // 島面：石板廣場＋外圈草地
    addIslandTop(hub, pos, 0, rnd, true);
    // 能量站本體（場景包可整個換掉：SCN.hub.body(put, B, H)）
    const HC = (SCN && SCN.hub) || {};
    const B = new THREE.Matrix4().compose(new THREE.Vector3(0, TOP, -0.45), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    const defaultHubBody = () => {
      kit.put(B, 'cyl', [0, 0.08, 0], [1.7, 0.16, 1.7], 0, TRIM);
      kit.put(B, 'cyl', [0, 0.42, 0], [1.5, 0.56, 1.5], 0, SHELL);
      kit.put(B, 'cyl', [0, 0.72, 0], [1.54, 0.05, 1.54], 0, TRIM);
      kit.put(B, 'cyl', [0, 0.82, 0], [1.2, 0.18, 1.2], 0, SHELL2);
      kit.put(B, 'dome', [0, 0.9, 0], [1.1, 0.68, 1.1], 0, WIN_GL, 'glass');
      kit.put(B, 'cyl', [0, 1.34, 0], [0.5, 0.1, 0.5], 0, TRIM);
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; kit.put(B, 'box', [Math.cos(a) * 0.62, 0.42, Math.sin(a) * 0.62], [0.055, 0.5, 0.055], -a, TRIM); }
      kit.put(B, 'box', [0, 0.32, 0.74], [0.44, 0.42, 0.08], 0, TRIM);             // 大門外框
      kit.put(B, 'box', [0, 0.32, 0.785], [0.34, 0.34, 0.012], 0, WIN_GL, 'glass');
    };
    if (HC.body) { try { HC.body(kit.put, B, H); } catch (e) { console.warn('[場景] 能量站外觀失敗，改用預設：', e); defaultHubBody(); } } else defaultHubBody();
    if (HC.addon) { try { HC.addon(kit.put, B, H); } catch (e) { console.warn('[場景] 能量站附加物失敗，略過：', e); } }
    // 頂上的能量核心（玻璃柱＋旋轉光環）
    const coreMat = new THREE.MeshStandardMaterial({ color: HC.coreColor || '#7ff0dc', emissive: HC.coreEmissive || '#2fe3bf', emissiveIntensity: 1.0, transparent: true, opacity: 0.9, roughness: 0.1 });
    const coreY = HC.coreY ?? 1.68;
    const core = new THREE.Mesh(G[HC.coreGeo || 'cyl'], coreMat); core.scale.set(...(HC.coreScale || [0.34, 0.55, 0.34])); core.position.set(0, TOP + coreY, -0.45); hub.add(core);
    const glass = new THREE.Mesh(G.cyl, new THREE.MeshStandardMaterial({ color: '#dffcf6', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.4 }));
    glass.scale.set(0.48, 0.66, 0.48); glass.position.copy(core.position); glass.material.depthWrite = false; glass.visible = HC.glass !== false; hub.add(glass);
    const ringMat = new THREE.MeshBasicMaterial({ color: HC.ringColor || '#7ffbe6', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    const rings = HC.rings === false ? [] : [0.62, 0.82].map((r, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 64), ringMat);
      m.position.copy(core.position); m.rotation.x = Math.PI / 2 + (i ? 0.35 : -0.25); hub.add(m); return m;
    });
    nightGlow(HC.glow || '#3ff0d2', 1.6, 0.35, core.position.clone(), hub);
    if (!HC.body) kit.put(null, 'cyl', [0, TOP + 2.02, -0.45], [0.42, 0.06, 0.42], 0, METAL);
    // 能量站名牌
    const nameEl = document.createElement('div');
    nameEl.className = 'isl-hub-name';
    nameEl.innerHTML = HC.name || '<i>⚡</i>AI監控中心';
    const nameObj = new CSS2DObject(nameEl); nameObj.position.set(0, TOP + 0.62, 0.42); hub.add(nameObj);

    // 路燈、樹（場景包可換）
    decorate(kit, hub, rnd, 2, true);
    hub.add(kit.build());

    // 能量槽：依訂閱帳號（最多 4 座）
    const tanks = new THREE.Group(); hub.add(tanks);
    const tankObjs = [];
    // ---- 額度螢幕（場景包宣告 hub.noTanks + hub.screens 時，取代圓柱能量槽）：每個訂閱帳號一塊貼在後牆的動態螢幕 ----
    // tankObjs 裡放的是帶 tick／setInfo 的螢幕物件；動畫迴圈看到 o.tick 就交給它，沒有就走原本的液面程式
    const screenHits = [];
    function disposeScreens() {
      for (const h of screenHits) { const i = pickables.indexOf(h); if (i >= 0) pickables.splice(i, 1); h.geometry.dispose(); h.material.dispose(); }
      screenHits.length = 0;
      for (const o of tankObjs) if (o.dispose) o.dispose();
    }
    function rebuildScreens(list) {
      const SC = HC.screens, shown = list.slice(0, Math.min(4, SC.max || 4)), n = shown.length;
      shown.forEach((p, i) => {
        const g = SC.at(i, n), color = tankColor(p, i);
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * g.h / g.w);
        const ctx = cv.getContext('2d');
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
        const geo = new THREE.PlaneGeometry(g.w, g.h), mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
        const scr = new THREE.Mesh(geo, mat); scr.position.set(g.x, TOP + g.y, g.z); scr.rotation.y = g.yaw; tanks.add(scr);
        const hit = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, 0.12), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.copy(scr.position); hit.rotation.y = g.yaw; hit.userData = { type: 'hub' }; tanks.add(hit); pickables.push(hit); screenHits.push(hit);
        const o = {
          id: p.id, name: p.name, color, target: 0, cur: 0, info: { state: 'none', left: 0 }, dirty: true, phase: -1,
          draw(low, blink) {
            const W = cv.width, Hh = cv.height, bad = this.info.state !== 'ok';
            ctx.fillStyle = '#0b1222'; ctx.fillRect(0, 0, W, Hh);
            ctx.fillStyle = color; ctx.fillRect(0, 0, W, 8);
            ctx.fillStyle = '#e8f1ff'; ctx.font = '700 26px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            const nm = String(this.name || ''); ctx.fillText(nm.length > 12 ? nm.slice(0, 11) + '…' : nm, 14, 44);
            ctx.fillStyle = blink ? color : '#33405a'; ctx.beginPath(); ctx.arc(W - 22, 33, 7, 0, 7); ctx.fill();                  // 即時指示點
            const col = bad ? '#8b97ad' : low && blink ? '#ff4d4d' : low ? '#ff9c9c' : color;
            ctx.fillStyle = col; ctx.textAlign = 'center';
            ctx.font = `800 ${bad ? 44 : 78}px sans-serif`;
            ctx.fillText(bad ? (this.info.state === 'off' ? '未連線' : '—') : Math.round(this.cur * 100) + '%', W / 2, Hh * 0.62);
            const bx = 16, bw = W - 32, by = Hh - 46, bh = 24;                                                                       // 能量條
            ctx.fillStyle = '#1c2840'; ctx.fillRect(bx, by, bw, bh);
            ctx.fillStyle = col; ctx.fillRect(bx, by, Math.max(0, bw * (bad ? 0 : this.cur)), bh);
            ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
          },
          setInfo(info) { this.info = info; this.target = info.state === 'ok' ? Math.max(0, Math.min(1, info.left / 100)) : 0; this.dirty = true; },
          tick(dt, time) {
            const prev = this.cur;
            this.cur += (this.target - this.cur) * Math.min(1, dt * 2.5);
            if (Math.abs(this.cur - this.target) < 0.0005) this.cur = this.target;
            const low = this.info.state === 'ok' && this.target <= 0.15;
            const ph = low ? Math.floor(time * 2) % 2 : Math.floor(time * 0.5) % 2;                                                    // 低額度快閃，平常每 2 秒微閃降低 GPU 上傳
            if (this.cur !== prev || ph !== this.phase || this.dirty) { this.phase = ph; this.dirty = false; this.draw(low, ph === 1); tex.needsUpdate = true; }
          },
          dispose() { tex.dispose(); geo.dispose(); mat.dispose(); }
        };
        tankObjs.push(o);
      });
      applyUsageLevels(list);
    }
    function rebuildTanks(list) {
      disposeScreens();
      const oldGlows = new Set(tankObjs.map(o => o.glow).filter(Boolean));
      if (oldGlows.size) {
        for (let i = nightSprites.length - 1; i >= 0; i--) if (oldGlows.has(nightSprites[i].o)) nightSprites.splice(i, 1);
      }
      tanks.children.slice().forEach(o => {
        tanks.remove(o);
        o.traverse(x => {
          if (x.isCSS2DObject) x.element.remove();
          if (x.geometry && !Object.values(G).includes(x.geometry) && !x.geometry.userData?.shared) x.geometry.dispose();
          if (x.material && !x.material.userData?.shared && x.material !== solidMat && x.material !== glowMat) x.material.dispose();
        });
      });
      tankObjs.length = 0;
      if (HC.noTanks && HC.screens) {
        try { rebuildScreens(list); return; }
        catch (e) { console.warn('[場景] 額度螢幕失敗，改用能量槽：', e); disposeScreens(); tanks.children.slice().forEach(o => tanks.remove(o)); tankObjs.length = 0; }
      }
      const shown = list.slice(0, 4);
      const n = Math.max(1, shown.length);
      shown.forEach((p, i) => {
        const a = n === 1 ? 0 : (-0.62 + 1.24 * i / (n - 1)) * (n > 2 ? 1 : 0.85);
        const x = Math.sin(a) * 1.18, z = 0.32 + Math.cos(a) * 0.62;
        const t = new THREE.Group(); t.position.set(x, TOP, z); tanks.add(t);
        const color = tankColor(p, i);
        const TK = HC.tank || {};
        const gold = new THREE.MeshStandardMaterial({ color: TK.cap || '#c8a46a', metalness: TK.metal ?? 0.75, roughness: 0.3 });
        const dark = new THREE.MeshStandardMaterial({ color: TK.base || TRIM, metalness: 0.4, roughness: 0.45 });
        const base = new THREE.Mesh(G.cyl, dark); base.scale.set(0.5, 0.08, 0.5); base.position.y = 0.04; t.add(base);
        const capB = new THREE.Mesh(G.cyl, gold); capB.scale.set(0.44, 0.07, 0.44); capB.position.y = 0.11; t.add(capB);
        const capT = new THREE.Mesh(G.cyl, gold); capT.scale.set(0.44, 0.07, 0.44); capT.position.y = 0.87; t.add(capT);
        const lid = new THREE.Mesh(G.dome, dark); lid.scale.set(0.36, 0.14, 0.36); lid.position.y = 0.9; t.add(lid);
        const liqMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, transparent: true, opacity: 0.88, roughness: 0.2 });
        const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1, 24).translate(0, 0.5, 0), liqMat);
        liquid.position.y = 0.15; liquid.scale.y = 0.001; t.add(liquid);
        const glassT = new THREE.Mesh(G.cyl, new THREE.MeshStandardMaterial({ color: '#e8fbff', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5, depthWrite: false }));
        glassT.scale.set(0.4, 0.7, 0.4); glassT.position.y = 0.5; t.add(glassT);
        for (let k = 0; k < 3; k++) { const ang = k * 2.1 + 0.4; const rod = new THREE.Mesh(G.cyl, gold); rod.scale.set(0.02, 0.7, 0.02); rod.position.set(Math.cos(ang) * 0.205, 0.5, Math.sin(ang) * 0.205); t.add(rod); }
        // 往能量站的管線
        const pipe = new THREE.Mesh(G.cyl, gold);
        const toHub = new THREE.Vector3(0, 0, -0.45).sub(new THREE.Vector3(x, 0, z)); const plen = Math.max(0.1, toHub.length() - 0.95);
        pipe.scale.set(0.035, plen, 0.035); pipe.rotation.z = Math.PI / 2; pipe.rotation.y = -Math.atan2(toHub.z, toHub.x);
        pipe.position.set(toHub.x / toHub.length() * (0.2 + plen / 2), 0.55, toHub.z / toHub.length() * (0.2 + plen / 2)); t.add(pipe);
        const glow = nightGlow(color, 1.2, 0.5, new THREE.Vector3(0, 0.45, 0), t);
        [base, capB, capT, lid, liquid].forEach(m => { m.castShadow = true; });
        // 名牌
        const pct = document.createElement('div'); pct.className = 'isl-tank-pct'; pct.style.setProperty('--tc', color);
        pct.dataset.name = p.name;
        const pctObj = new CSS2DObject(pct); pctObj.position.set(0, i % 2 ? 1.18 : -0.04, i % 2 ? 0 : 0.3); t.add(pctObj); // 上下交錯，避免重疊
        tankObjs.push({ id: p.id, liquid, liqMat, pct, glow, target: 0, cur: 0, color });
      });
      applyUsageLevels(list);
      tuneEnv(tanks);
    }
    function applyUsageLevels(list) {
      tankObjs.forEach(o => {
        const p = list.find(x => x.id === o.id);
        if (o.setInfo) {          // 額度螢幕：自己決定怎麼畫
          if (!p || !p.ok || !p.windows || !p.windows.length) o.setInfo({ state: p && !p.ok ? 'off' : 'none', left: 0 });
          else o.setInfo({ state: 'ok', left: Math.min(...p.windows.map(w => Math.max(0, Math.min(100, 100 - w.used)))) });
          return;
        }
        const nm = `<span class="nm">${esc(o.pct.dataset.name || '')}</span>`;
        if (!p || !p.ok || !p.windows || !p.windows.length) { o.target = 0; o.pct.innerHTML = nm + (p && !p.ok ? '未連線' : '—'); o.pct.classList.add('off'); return; }
        const left = Math.min(...p.windows.map(w => Math.max(0, Math.min(100, 100 - w.used))));
        o.target = left / 100;
        o.pct.classList.toggle('off', false);
        o.pct.classList.toggle('low', left <= 15);
        o.pct.innerHTML = `${nm}<b>${Math.round(left)}%</b>`;
      });
    }
    const key = l => l.slice(0, 4).map(p => p.id + '|' + p.name).join(',');
    let tankKey = key(usage);
    rebuildTanks(usage);
    const hitHub = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.2, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hitHub.position.set(0, TOP + 1.1, -0.45); hitHub.userData = { type: 'hub' }; hub.add(hitHub); pickables.push(hitHub);
    return {
      group: hub, pos, core, coreMat, rings, tankObjs, phase: 0.7,
      setUsage(list) { const k = key(list); if (k !== tankKey) { tankKey = k; rebuildTanks(list); } else applyUsageLevels(list); }
    };
  }

  // 島面：草地＋中央石板廣場＋步道環＋發光邊緣
  function addIslandTop(isl, pos, idx, rnd, isHub = false) {
    const rect = SHAPE.type === 'rect';
    const PD = (SCN && SCN.pad) || {};
    // 場景包可以讓區域「融成一整棟」：pad.seam＝相鄰地板之間的縫（預設 0.06，0＝完全貼合）、pad.noLip／noPath／noPlaza／noBand＝不要緣石、步道環、中央鋪面、島緣狀態帶
    const seam = rect ? (PD.seam ?? 0.06) : 0.06;
    const topGeo = rect ? new THREE.PlaneGeometry(2 * SHAPE.hx - seam, 2 * SHAPE.hz - seam).rotateX(-Math.PI / 2)
      : new THREE.CircleGeometry(R - 0.03, 6).rotateZ(Math.PI / 6).rotateX(-Math.PI / 2);
    const p = topGeo.attributes.position, uv = topGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + pos.x) / 2.6, (p.getZ(i) + pos.z) / 2.6);
    const pbrCfg = PD.pbr || (SCN && SCN.world && SCN.world.pbr);
    const pbrSpec = pbrCfg && location.protocol !== 'file:'
      ? (isHub ? (pbrCfg.hub || pbrCfg.room) : (pbrCfg.room || pbrCfg.hub))
      : null;
    const topMat = pbrSpec && pbrSpec.map
      ? new THREE.MeshStandardMaterial({
          map: loadPbrTex(pbrSpec.map, true, pbrSpec.repeat || 1),
          normalMap: pbrSpec.normal ? loadPbrTex(pbrSpec.normal, false, pbrSpec.repeat || 1) : null,
          normalScale: new THREE.Vector2(pbrSpec.normalScale ?? 0.45, pbrSpec.normalScale ?? 0.45),
          roughnessMap: pbrSpec.rough ? loadPbrTex(pbrSpec.rough, false, pbrSpec.repeat || 1) : null,
          roughness: pbrSpec.roughness ?? (pbrSpec.rough ? 0.92 : (PD.roughness ?? 0.85)),
          metalness: pbrSpec.metalness ?? 0.04,
          color: pbrSpec.tint || '#ffffff'
        })
      : new THREE.MeshStandardMaterial({
          map: padTex.top[idx % padTex.top.length], roughness: PD.roughness ?? 0.95
        });
    const top = new THREE.Mesh(topGeo, topMat);
    top.position.y = TOP; top.receiveShadow = true;
    isl.add(top);
    const place = (g, tex, color, y) => {       // 把幾何體（已躺平）貼上貼圖放到島面上；貼圖座標用世界座標，相鄰區域的磚紋才接得起來
      const pp = g.attributes.position, uu = g.attributes.uv;
      for (let i = 0; i < pp.count; i++) uu.setXY(i, (pp.getX(i) + pos.x) / 1.4, (pp.getZ(i) + pos.z) / 1.4);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, color, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      m.position.y = y; m.receiveShadow = true; isl.add(m); return m;
    };
    const disc = (r1, r2, tex, color, y, seg = 48) => {
      const g = r1 > 0 ? new THREE.RingGeometry(r1, r2, seg, 1) : new THREE.CircleGeometry(r2, seg);
      if (seg === 6) g.rotateZ(Math.PI / 6);
      g.rotateX(-Math.PI / 2);
      return place(g, tex, color, y);
    };
    const rectRing = (ox, oz, ix, iz, tex, color, y) => {     // 矩形的環（外框 ox×oz、內框 ix×iz，皆為半邊長）
      const s = new THREE.Shape([new THREE.Vector2(-ox, -oz), new THREE.Vector2(ox, -oz), new THREE.Vector2(ox, oz), new THREE.Vector2(-ox, oz)]);
      s.holes.push(new THREE.Path([new THREE.Vector2(-ix, -iz), new THREE.Vector2(-ix, iz), new THREE.Vector2(ix, iz), new THREE.Vector2(ix, -iz)]));
      return place(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), tex, color, y);
    };
    if (rect) {
      const { rx, rz } = SHAPE;
      if (!PD.noPlaza) {
        place(new THREE.PlaneGeometry(2 * (rx - 0.22), 2 * (rz - 0.22)).rotateX(-Math.PI / 2), padTex.pave, '#ffffff', TOP + 0.003);     // 中央鋪面
        rectRing(rx - 0.16, rz - 0.16, rx - 0.22, rz - 0.22, null, PD.plazaEdge || '#8a8f96', TOP + 0.004);                                 // 鋪面收邊
      }
      if (!PD.noPath) rectRing(rx + 0.16, rz + 0.16, rx - 0.16, rz - 0.16, padTex.path, '#ffffff', TOP + 0.003);                            // 步道環
    } else {
      disc(0, (isHub ? 1.5 : 1.4) * ISLE, padTex.pave, '#ffffff', TOP + 0.003);
      disc((isHub ? 1.5 : 1.4) * ISLE, (isHub ? 1.5 : 1.4) * ISLE + 0.06, null, PD.plazaEdge || '#8a8f96', TOP + 0.004);   // 廣場收邊
      disc(RING - 0.12 * ISLE, RING + 0.12 * ISLE, padTex.path, '#ffffff', TOP + 0.003, 6).rotation.y = 0;   // 步道環
    }
    // 島面邊緣的土層／牆緣（看起來有厚度；pad.noLip 時完全不建，矩形頂面低於 TOP 0.025m 避免遠距穿透地板）
    if (!(rect && PD.noLip)) {
      const lipMat = new THREE.MeshStandardMaterial({ color: PD.lip || '#4f6b3d', roughness: 0.95 });
      const lip = rect ? new THREE.Mesh(new THREE.BoxGeometry(2 * SHAPE.hx, 0.12, 2 * SHAPE.hz), lipMat)
        : new THREE.Mesh(new THREE.CylinderGeometry(R, R - 0.02, 0.14, 6, 1, true), lipMat);
      lip.position.y = rect ? TOP - 0.085 : TOP - 0.07; isl.add(lip);
    }
    // 底座：預設是岩石底的浮島；場景包可改成落地的基座（pedestal）或不要底座（none）。矩形區域沒有岩石底，一律當成 none
    const depth = isHub ? 2.6 : 1.8 + rnd() * 0.5;
    const under = rect && (!PD.underside || PD.underside.type === 'rock') ? { type: 'none' } : (PD.underside || { type: 'rock' });
    if (under.type === 'pedestal') {
      const pedH = TOP - WATER_Y + 0.02;
      const ped = new THREE.Mesh(rect ? new THREE.BoxGeometry(2 * SHAPE.hx * 0.985, pedH, 2 * SHAPE.hz * 0.985)
        : new THREE.CylinderGeometry(R * 0.985, R * (under.taper ?? 0.97), pedH, 6, 1, false),
        new THREE.MeshStandardMaterial({ color: under.color || '#6b5a4a', roughness: 0.85, metalness: 0.05 }));
      ped.position.y = TOP - 0.14 - pedH / 2; ped.castShadow = false; ped.receiveShadow = true; isl.add(ped);
      if (under.band) {                            // 基座上的一圈飾帶
        const bandMesh = new THREE.Mesh(rect ? new THREE.BoxGeometry(2 * SHAPE.hx * 0.99, 0.1, 2 * SHAPE.hz * 0.99)
          : new THREE.CylinderGeometry(R * 0.99, R * 0.99, 0.1, 6, 1, true),
          new THREE.MeshStandardMaterial({ color: under.band, roughness: 0.6, metalness: 0.1 }));
        bandMesh.position.y = TOP - 0.42; isl.add(bandMesh);
      }
    } else if (under.type !== 'none') {
      const rock = rockUnderside(rnd, depth);
      rock.position.y = TOP - 0.13; isl.add(rock);
    }
    // 底下的光，以及地面（海面）上的倒影
    const glowCol = PD.glow || '#36e6cf';
    if (under.type !== 'pedestal') nightGlow(glowCol, 3.0 * ISLE, 0.24, new THREE.Vector3(0, TOP - depth * 0.55, 0), isl);
    nightGlow(glowCol, 6.0 * ISLE, under.type === 'pedestal' ? 0.28 : 0.17, new THREE.Vector3(0, WATER_Y - TOP + 0.02, 0).add(new THREE.Vector3(0, TOP, 0)).setY(WATER_Y + 0.02), isl, true);
    // 懸在底下的發光水晶（只有岩石底的浮島才有）
    const crystalMat = new THREE.MeshStandardMaterial({ color: '#b5fff2', emissive: '#2fe3bf', emissiveIntensity: 1.2, roughness: 0.2, flatShading: true });
    for (let k = 0; k < (under.type === 'rock' ? 4 : 0); k++) {
      const a = rnd() * Math.PI * 2, rr = (0.7 + rnd() * 0.6) * ISLE;
      const cr = new THREE.Mesh(G.cone, crystalMat);
      const s = 0.12 + rnd() * 0.1;
      cr.scale.set(s, s * 3, s); cr.rotation.x = Math.PI;
      cr.position.set(Math.cos(a) * rr, TOP - 0.25 - depth * (0.25 + rnd() * 0.2), Math.sin(a) * rr);
      isl.add(cr);
    }
    return top;
  }

  // 島緣：現代景觀燈柱、自然松柏與闊葉林木、灌木
  function decorateRim(kit, isl, rnd, idx, isHub = false) {
    const treeKinds = ['round', 'pine', 'round', 'pine', 'round', 'pine'];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 2 + k * Math.PI / 3;
      const vx = Math.cos(a), vz = -Math.sin(a);
      const lx = vx * 1.92 * ISLE, lz = vz * 1.92 * ISLE;
      // 現代黑鋼景觀燈柱
      kit.put(null, 'cyl', [lx, TOP + 0.03, lz], [0.09, 0.06, 0.09], 0, TRIM);
      kit.put(null, 'cyl', [lx, TOP + 0.26, lz], [0.03, 0.46, 0.03], 0, TRIM);
      kit.put(null, 'cyl', [lx, TOP + 0.53, lz], [0.09, 0.03, 0.09], 0, TRIM);
      kit.put(null, 'box', [lx, TOP + 0.46, lz], [0.075, 0.09, 0.075], 0, '', true);
      nightGlow('#ffcf86', 0.34, 0.5, new THREE.Vector3(lx, TOP + 0.46, lz), isl);
      nightGlow('#ffb45a', 0.82, 0.24, new THREE.Vector3(lx, TOP + 0.012, lz), isl, true);
      if (k === 3 && !isHub) continue; // 前方頂點留給主機
      // 每條邊上的植栽（低彩度自然綠植）
      const b = a + Math.PI / 6;
      const ex = Math.cos(b) * 1.68 * ISLE, ez = -Math.sin(b) * 1.68 * ISLE;
      if (k % 2 === 0 || isHub) {
        const tk = treeKinds[(idx + k) % treeKinds.length];
        const tx = ex, tz = ez, s = 0.62 + rnd() * 0.25;
        kit.put(null, 'cyl', [tx, TOP + 0.2 * s, tz], [0.065 * s, 0.4 * s, 0.065 * s], 0, '#5a4634');
        if (tk === 'pine') {
          for (let l = 0; l < 3; l++) kit.put(null, 'cone', [tx, TOP + (0.42 + l * 0.2) * s, tz], [(0.48 - l * 0.12) * s, 0.4 * s, (0.48 - l * 0.12) * s], 0, ['#345a36', '#3d663c', '#2c4f2e'][l]);
        } else {
          const cols = ['#3d6534', '#4c783d', '#2f5629'];
          for (let l = 0; l < 6; l++) {
            const ox = (rnd() - 0.5) * 0.34 * s, oz = (rnd() - 0.5) * 0.34 * s, oy = 0.5 + rnd() * 0.26;
            kit.put(null, 'ico', [tx + ox, TOP + oy * s, tz + oz], [0.3 * s, 0.26 * s, 0.3 * s], rnd() * 3, cols[l % 3]);
          }
        }
      } else {
        for (let l = 0; l < 3; l++) kit.put(null, 'ico', [ex + (rnd() - 0.5) * 0.3, TOP + 0.07, ez + (rnd() - 0.5) * 0.12], [0.18, 0.14, 0.18], rnd() * 3, ['#3d6534', '#4c783d', '#588446'][l]);
      }
    }
  }

  function buildCity(list) {
    disposeCity();
    nightSprites.length = 0; linkMats.length = 0;
    const groups = groupData(list);
    const group = new THREE.Group();
    const islands = new Map();
    const slotFor = new Map();

    // 第 0 格給能量站，系統島從第 1 格開始
    const SL = slotList(), PR = plateRadius();
    groups.slice(0, SL.length - 1).forEach((g, idx) => slotFor.set(g.name, SL[idx + 1]));
    const centers = [[0, 0], ...slotFor.values()].map(([q, r]) => axialToWorld(q, r));
    const center = centers.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, centers.length));
    const radius = Math.max(PR + 1, ...centers.map(c => c.distanceTo(center) + PR + 0.6));
    const hub = buildHub(group, axialToWorld(0, 0).sub(center));

    groups.slice(0, SL.length - 1).forEach((g, idx) => {
      const [q, r] = slotFor.get(g.name);
      const pos = axialToWorld(q, r).sub(center);
      const rnd = mulberry32(hashStr(g.name));
      const isl = new THREE.Group();
      isl.position.copy(pos);
      group.add(isl);
      const kit = makeKit(rnd);

      const top = addIslandTop(isl, pos, idx, rnd);
      top.userData = { type: 'island', sys: g.name };
      pickables.push(top);

      // 島緣狀態燈帶（貼著草地邊緣，顏色 = 該系統最嚴重的狀態）
      const band = new THREE.Mesh(SHAPE.type === 'rect' ? new THREE.BoxGeometry(2 * SHAPE.hx + 0.03, 0.05, 2 * SHAPE.hz + 0.03)
        : new THREE.CylinderGeometry(R + 0.015, R + 0.015, 0.05, 6, 1, true),
        new THREE.MeshStandardMaterial({ color: STATUS.unknown, emissive: STATUS.unknown, emissiveIntensity: 0.9, roughness: 0.4 }));
      band.position.y = TOP - 0.15;
      band.visible = !(SHAPE.type === 'rect' && SCN && SCN.pad && SCN.pad.noBand);
      isl.add(band);

      decorate(kit, isl, rnd, idx);

      // 系統核心＋狀態水晶
      const hqBase = new THREE.Matrix4().compose(new THREE.Vector3(0, TOP, -0.58), new THREE.Quaternion(), new THREE.Vector3(0.9, 0.9, 0.9));
      putCore(kit.put, hqBase);
      const FL = (SCN && SCN.flag) || {};
      const flagBaseY = TOP + (FL.y ?? 1.42);
      const flag = new THREE.Mesh(G[FL.geo || 'ico'], new THREE.MeshStandardMaterial({ color: STATUS.unknown, emissive: STATUS.unknown, emissiveIntensity: 1.1, roughness: 0.2, flatShading: true }));
      flag.scale.set(...(FL.scale || [0.22, 0.34, 0.22]));
      flag.position.set(0, flagBaseY, -0.58);
      flag.userData.baseY = flagBaseY;
      isl.add(flag);
      const hqHit = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
      hqHit.position.set(0, TOP + 0.9, -0.58);
      hqHit.userData = { type: 'island', sys: g.name };
      isl.add(hqHit);
      pickables.push(hqHit);

      // API 建物
      // API 的擺法：預設是島上交錯排列；場景包可自訂（例如夜市的攤位排成兩列面對走道）：layout.cells(n, H) → { size, cells: [[x, z, yaw?]…] }
      const { shown, hidden } = visibleApis(g.apis, SCN && SCN.layout && SCN.layout.maxApis);
      let lay = null;
      if (SCN && SCN.layout && SCN.layout.cells) { try { lay = SCN.layout.cells(shown.length, H); if (!lay || !lay.cells || lay.cells.length < shown.length) lay = null; } catch (e) { console.warn('[場景] 排列失敗，改用預設：', e); } }
      const { size, cells } = lay || layoutCells(shown.length);
      const apis = new Map();
      shown.forEach((m, k) => {
        const [x, z, cellYaw] = cells[k];
        const sc = size * 0.92;
        const yaw = cellYaw != null ? cellYaw : (rnd() - 0.5) * 0.4;
        const base = new THREE.Matrix4().compose(new THREE.Vector3(x, TOP, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(sc, sc, sc));
        const hArch = putApiBuilding(kit.put, base, m);

        const h = hArch * sc;
        const BC = (SCN && SCN.beacon) || {};
        if (!BC.noPost) kit.put(null, 'cyl', [x, TOP + h + 0.04, z], [0.03, 0.08, 0.03], 0, TRIM);
        const beaconMat = new THREE.MeshStandardMaterial({ color: STATUS.unknown, emissive: STATUS.unknown, emissiveIntensity: 1.2, roughness: 0.3 });
        const beacon = new THREE.Mesh(G[BC.geo || 'rbox'], beaconMat);
        beacon.scale.set(...(BC.scale || [0.12, 0.14, 0.12]));
        beacon.position.set(x, TOP + h + (BC.lift ?? 0.15), z);
        isl.add(beacon);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: STATUS.unknown, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
        halo.scale.setScalar(0.4);
        halo.position.copy(beacon.position);
        isl.add(halo);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 32).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: STATUS.red, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        ring.position.set(x, TOP + 0.03, z);
        ring.visible = false;
        isl.add(ring);
        const sel = new THREE.Mesh(new THREE.RingGeometry(size * 0.55, size * 0.62, 40).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: '#3ff0d2', transparent: true, opacity: 0.95, depthWrite: false }));
        sel.position.set(x, TOP + 0.025, z);
        sel.visible = false;
        isl.add(sel);

        const hit = new THREE.Mesh(new THREE.BoxGeometry(size * 0.9, h + 0.3, size * 0.9), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.set(x, TOP + (h + 0.3) / 2, z);
        hit.userData = { type: 'api', sys: g.name, id: m.id };
        isl.add(hit);
        pickables.push(hit);

        const pinEl = document.createElement('div');
        pinEl.className = 'isl-pin';
        pinEl.innerHTML = `<b>${k + 1}</b><span></span>`;
        pinEl.addEventListener('click', ev => { ev.stopPropagation(); select({ type: 'api', sys: g.name, id: m.id }); });
        const pin = new CSS2DObject(pinEl);
        pin.position.set(x, TOP + h + 0.5, z);
        pin.visible = false;
        isl.add(pin);

        apis.set(m.id, { beacon, halo, ring, sel, pin, pinEl, pos: new THREE.Vector3(x, TOP + h * 0.5, z).add(pos), level: 'unknown', phase: rnd() * 6 });
      });

      isl.add(kit.build());
      life.addIsland({ sys: g.name, idx, group: isl, rnd: mulberry32(hashStr(g.name) + 7) });
      addFireflies(isl, mulberry32(hashStr(g.name) + 31));

      // 島名標籤（浮在島的上方）
      const el = document.createElement('div');
      el.className = 'isl-pill';
      el.innerHTML = `<span class="no">${String(idx + 1).padStart(2, '0')}</span><span class="dot"></span><span class="name">${esc(g.name)}</span><span class="cnt"></span>`;
      el.addEventListener('click', ev => { ev.stopPropagation(); select({ type: 'island', sys: g.name }); });
      const label = new CSS2DObject(el);
      label.position.set(0, TOP + 2.05, -0.58);
      isl.add(label);

      islands.set(g.name, { group: isl, pos, band, flag, el, label, apis, hidden, idx, axial: [q, r], level: 'unknown', phase: rnd() * 6 });
    });

    // 場景包的「整體組裝」：所有區域都蓋好之後呼叫一次，可以畫整棟建築的外牆、共用的地基與走廊地板、空房間的擺設等。
    // ctx = { cells:[{ q, r, x, z, name, hub }], bbox:{ minX, maxX, minZ, maxZ }（所有區域地板的外框）, hx, hz, gap（區域之間的間隔：x 方向／z 方向）, has(q, r), cellAt(q, r), emptyCells:[{ q, r, x, z }]（外框內沒有區域的格子） }
    // 座標與各區域相同（原點是整座城市的中心）；用 put 畫，會合併成少量繪製呼叫。
    if (SCN && SCN.assemble && SHAPE.type === 'rect') {
      try {
        const cells = [{ q: 0, r: 0, x: hub.pos.x, z: hub.pos.z, name: '', hub: true }];
        for (const [name, isl] of islands) cells.push({ q: isl.axial[0], r: isl.axial[1], x: isl.pos.x, z: isl.pos.z, name });
        const { hx, hz, sp } = SHAPE;
        const qs = cells.map(c => c.q), rs = cells.map(c => c.r);
        const qa = Math.min(...qs), qb = Math.max(...qs), ra = Math.min(...rs), rb = Math.max(...rs);
        const key = (q, r) => q + ',' + r, byKey = new Map(cells.map(c => [key(c.q, c.r), c]));
        const emptyCells = [];
        for (let q = qa; q <= qb; q++) for (let r = ra; r <= rb; r++) if (!byKey.has(key(q, r))) { const w = axialToWorld(q, r).sub(center); emptyCells.push({ q, r, x: w.x, z: w.z }); }
        const xs = cells.map(c => c.x), zs = cells.map(c => c.z);
        const ctx = { cells, emptyCells, hx, hz, gap: [2 * hx * (sp - 1), 2 * hz * (sp - 1)], bbox: { minX: Math.min(...xs) - hx, maxX: Math.max(...xs) + hx, minZ: Math.min(...zs) - hz, maxZ: Math.max(...zs) + hz },
          has: (q, r) => byKey.has(key(q, r)), cellAt: (q, r) => byKey.get(key(q, r)) || null,
          addFloor: (fx, fz, useHub = false) => {
            const fg = new THREE.Group(); fg.position.set(fx, 0, fz);
            addIslandTop(fg, new THREE.Vector3(fx, 0, fz), 1, mulberry32(Math.round(fx * 31 + fz * 17) + 9), useHub);
            group.add(fg);
          } };
        const akit = makeKit(mulberry32(777));
        SCN.assemble(akit.put, ctx, H);
        const built = akit.build(); built.traverse(o => { if (o.isMesh) o.userData.noInstance = true; });
        group.add(built);
      } catch (e) { console.warn('[場景] 整體組裝失敗，略過：', e); }
    }

    // 所有島都蓋好之後，把重複的靜態裝飾合併成 InstancedMesh（整座城市一起做，
    // 同一款方塊不管在哪座島上都只畫一次）
    batchDesks(group);
    const instSaved = instanceStatics(group);
    if (instSaved) console.info(`[監控島] 合併重複裝飾，省下 ${instSaved} 次繪製呼叫`);

    // 光軌：能量站 → 每座系統島（場景包可關掉：區域緊貼成一整片時不需要；或改成串燈、空橋：layout.links = { color, lift, sag, radius }）
    const links = [];
    const LK = SCN && SCN.layout && SCN.layout.links;
    if (LK !== false) for (const isl of islands.values()) {
      const dir = isl.pos.clone().sub(hub.pos).setY(0).normalize();
      const from = hub.pos.clone().add(dir.clone().multiplyScalar(1.75 * ISLE)).setY(TOP + 0.08);
      const to = isl.pos.clone().sub(dir.clone().multiplyScalar(1.75 * ISLE)).setY(TOP + 0.08);
      const lift = LK && LK.lift != null ? LK.lift : 0.9 + from.distanceTo(to) * 0.08;
      const L = makeLink(from, to, lift, (LK && LK.color) || '#3ff0d2', (LK && LK.radius) || 0.028);
      group.add(L.tube);
      links.push({ ...L, isl });
    }
    pickables.push(...life.pickables);

    scene.add(group);
    const bounds = new THREE.Box3().setFromPoints(centers.map(c=>c.clone().sub(center)));
    bounds.expandByVector(new THREE.Vector3(SHAPE.hx || R,0,SHAPE.hz || R));
    bounds.min.y = TOP - .65; bounds.max.y = TOP + 2.2;
    const gardenAnim = window.addSceneGarden(THREE,group,bounds,water.position.y,mulberry32(137),sceneId,makeKit);
    const arcade = window.buildArcadeCenter({T:THREE,CSS2DObject,group,pickables,bounds,top:TOP,sceneId,enter:id=>games.enterRoom(id)});
    // 新聞看板（場景包宣告 billboard 才畫）：外型由場景零件畫，螢幕由 billboard.js 輪播 AI 與科技新聞
    let billboard = null;
    try {
      const bkit = makeKit(mulberry32(4242));
      billboard = window.buildBillboard ? window.buildBillboard({ T: THREE, group, pickables, kit: bkit, SCN, bounds, top: TOP, sceneId }) : null;
      if (billboard) { const bb = bkit.build(); bb.traverse(o => { if (o.isMesh) o.userData.noInstance = true; }); group.add(bb); }
    } catch (e) { console.warn('[看板] 建立失敗，略過：', e); billboard = null; }
    // 總覽鏡頭的取景範圍：城市＋整塊看板（bounds 本身不變，遊樂中心、陰影等仍用 bounds）
    const view = bounds.clone();
    if (billboard?.box) view.union(billboard.box);
    city = { group, islands, center, radius, links, hub, bounds, view, arcade, gardenAnim, billboard };
    pruneMovers();
    warmUntil = performance.now() + 4000;
    warmShaders();
    freezeStatics(group);
    life.setHub(hub.group, group);          // AI 員工從能量站出發，飛到對應的系統島
    terrain.setHole(radius + 0.8);
    tuneEnv(group);

    // 陰影範圍跟著完整場景（包含右側遊樂中心）
    const bCenter = bounds.getCenter(new THREE.Vector3());
    const bSize = bounds.getSize(new THREE.Vector3());
    const sr = Math.max(12, Math.max(bSize.x, bSize.z) * 0.62 + 3, radius + 2);
    sun.target.position.set(bCenter.x, 0, bCenter.z);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr });
    sun.shadow.camera.updateProjectionMatrix();
    waterU.uCenter.value.set(0, 0);
    applyTime(); // 新建的燈光依目前時間設定亮度
  }

  // 訂閱額度（來自網頁版的額度資料）→ 能量槽
  window.addEventListener('usage-data', e => {
    usage = Array.isArray(e.detail) ? e.detail : [];
    if (city && city.hub) { city.hub.setUsage(usage); tuneEnv(city.hub.group); dirty = true; }
  });

  // 環境反射：HDRI 寫實場景提高地板與物件質感反射，風格化場景保留霧面感
  const tunedMats = new WeakSet();
  function tuneEnv(root) {
    const hasHdri = !!(SCN && SCN.world && SCN.world.hdri);
    const baseEnv = SCN?.world?.envIntensity ?? (hasHdri ? 0.56 : 0.42);
    root.traverse(o => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (!m.isMeshStandardMaterial || tunedMats.has(m)) continue;
        tunedMats.add(m);
        if (m === glassMat) { m.envMapIntensity = hasHdri ? 1.1 : 0.8; continue; }
        m.envMapIntensity = m.map && o.isSkinnedMesh ? (hasHdri ? 0.78 : 0.68)
          : (m.normalMap || m.roughnessMap) ? (hasHdri ? 0.85 : 0.6)
          : baseEnv;
      }
    });
  }

  // ---------- 套用即時狀態 ----------
  const tmpColor = new THREE.Color(), tmpColor2 = new THREE.Color();
  function applyStatus(list) {
    if (!city) return;
    const counts={green:0,yellow:0,red:0,unknown:0};
    for(const api of list) counts[Object.hasOwn(counts,api.level)?api.level:'unknown']++;
    statusSummary.textContent = list.length + ' API · 正常 ' + counts.green + ' · 注意 ' + counts.yellow + ' · 異常 ' + counts.red + ' · 待查 ' + counts.unknown;
    const byId = new Map(list.map(m => [m.id, m]));
    for (const [sys, isl] of city.islands) {
      const apis = list.filter(m => sysOf(m) === sys);
      const lv = worstOf(apis);
      isl.level = lv;
      const col = STATUS[lv] || STATUS.unknown;
      isl.band.material.color.set(col);
      isl.band.material.emissive.set(col);
      isl.band.material.emissiveIntensity = lv === 'red' ? 0.6 : 0.25;
      isl.flag.material.color.set(col);
      life.setIslandState(sys, apis, lv);
      const n = l => apis.filter(m => m.level === l).length;
      isl.el.className = 'isl-pill ' + ({ red: 'r', yellow: 'y', green: 'g' }[lv] || '');
      isl.el.style.setProperty('--lc', col);
      isl.el.dataset.extra = isl.hidden > 0 ? '+' + isl.hidden : '';
      isl.el.querySelector('.cnt').textContent = `${apis.length} API · 🟢${n('green')} 🟡${n('yellow')} 🔴${n('red')}${isl.hidden > 0 ? ` · +${isl.hidden} 未畫出` : ''}`;
      for (const [id, a] of isl.apis) {
        const m = byId.get(id);
        a.level = m ? m.level : 'unknown';
        const c = STATUS[a.level] || STATUS.unknown;
        a.beacon.material.color.set(c);
        a.beacon.material.emissive.set(c);
        a.halo.material.color.set(c);
        a.halo.visible = a.level !== 'unknown' && a.level !== 'paused';
        a.ring.visible = a.level === 'red';
        a.pinEl.style.setProperty('--lc', c);
        a.pinEl.querySelector('span').textContent = m ? m.name : '';
      }
    }

    refreshSelectionUI();
    dirty = true;
  }

  // 3D 島用「恢復後」的燈號：API 一恢復，主機的煙火和居民的驚慌就回到正常（判斷在 common.js 的 settleLevels，api-side 的燈號也用它）。
  // 1 小時異常次數（fails）照舊顯示在卡片上。
  const withAnimLevel = list => (window.UsageCommon && window.UsageCommon.settleLevels ? window.UsageCommon.settleLevels(list) : list);

  function update(list) {
    list = withAnimLevel(list);
    data = list;
    const key = JSON.stringify(groupData(list).map(g => [g.name, g.apis.map(m => m.id)]));
    if (key !== structureKey) {
      structureKey = key;
      const keepSel = selected;
      const refit = !camInit || (!selected && !flight && Math.abs(camera.position.distanceTo(controls.target)-overviewDistance)<.05);
      buildCity(list);
      if (refit) { overview(true); camInit = true; }
      const keepValid = keepSel && (keepSel.type === 'hub' || keepSel.type === 'agent' || city.islands.has(keepSel.sys));
      selected = keepValid ? keepSel : null;
    }
    applyStatus(list);
    if (!list.length) showEmpty(); else hideEmpty();
  }

  function showEmpty() {
    card.hidden = false;
    card.innerHTML = `<div class="eyebrow">尚無系統</div><h3>還沒有任何島</h3>
      <p style="font-size:13px;line-height:1.7">在桌面小工具按 🩺 新增 API 監控，並填上「系統別」。每個系統別會長成一座島。</p>`;
  }
  function hideEmpty() { if (card.innerHTML.includes('尚無系統')) card.hidden = true; }

  // ---------- 選取、卡片 ----------
  const fmt = (v, unit = '') => v == null ? '—' : v + unit;
  function islandCard(sys) {
    const apis = data.filter(m => sysOf(m) === sys)
      .sort((a, b) => (ORDER[a.level] ?? 5) - (ORDER[b.level] ?? 5));
    const isl = city.islands.get(sys);
    const lv = isl ? isl.level : 'unknown';
    const n = l => apis.filter(m => m.level === l).length;
    const fails = apis.reduce((s, m) => s + (m.fails || 0), 0);
    const ups = apis.filter(m => m.uptime != null);
    const up = ups.length ? Math.round(ups.reduce((s, m) => s + m.uptime, 0) / ups.length * 10) / 10 : null;
    return `
      <button class="close" data-act="close" title="關閉（Esc）">✕</button>
      <div class="eyebrow">系統 · ${String((isl ? isl.idx : 0) + 1).padStart(2, '0')}</div>
      <h3><span style="width:14px;height:14px;border-radius:50%;background:${STATUS[lv]};box-shadow:0 0 8px ${STATUS[lv]}"></span>${esc(sys)}</h3>
      <div style="font-size:12.5px;color:#7a6a61">目前狀態：${LEVEL_TEXT[lv]} · ${apis.length} 支 API</div>
      <div class="tiles">
        <div class="tile"><b style="color:${STATUS.red}">${n('red')}</b><span>紅燈</span></div>
        <div class="tile"><b>${fails}</b><span>1 小時異常</span></div>
        <div class="tile"><b>${fmt(up, '%')}</b><span>平均可用率</span></div>
      </div>
      ${apis.map((m, i) => `
        <button class="row" data-api="${esc(m.id)}" style="--lc:${STATUS[m.level] || STATUS.unknown}">
          <span class="lt"></span>
          <span><b>${esc(m.name)}</b><small>${esc(m.method)} · ${esc(m.host)}</small></span>
          <span class="f">${m.fails ?? 0}</span>
        </button>`).join('')}
      ${agentsSection(sys)}`;
  }

  function hubCard() {
    const rows = (usage || []).map(p => {
      if (!p.ok) return `<div class="row" style="--lc:#94a3b8"><span class="lt"></span><span><b>${esc(p.name)}</b><small>${esc(p.error || '未連線')}</small></span><span class="f">—</span></div>`;
      const left = Math.min(...p.windows.map(w => Math.max(0, 100 - w.used)));
      const col = left <= 15 ? STATUS.red : left <= 40 ? STATUS.yellow : STATUS.green;
      return `<div class="row" style="--lc:${col}"><span class="lt"></span><span><b>${esc(p.name)}</b><small>${p.windows.map(w => `${esc(w.label)} 剩 ${Math.round(100 - w.used)}%`).join('　')}</small></span><span class="f">${Math.round(left)}%</span></div>`;
    }).join('');
    return `
      <button class="close" data-act="close" title="關閉（Esc）">✕</button>
      <div class="eyebrow">能量中樞</div>
      <h3>${SCN && SCN.hub && SCN.hub.noTanks ? esc(String(SCN.hub.name || 'LLM 監控室').replace(/<[^>]+>/g, '')) : '⚡ AI監控中心'}</h3>
      <div style="font-size:12.5px;line-height:1.6" class="muted">${SCN && SCN.hub && SCN.hub.noTanks ? '後牆螢幕：每一塊是一個訂閱帳號，橫條長度 = 最吃緊那個額度的剩餘百分比。每個工作中的 AI Session 是一台機器人，坐在控台前。' : '每座能量槽是一個訂閱帳號，液面高度 = 最吃緊那個額度的剩餘百分比。'}</div>
      <div style="margin-top:10px">${rows || '<div class="said">還沒有訂閱額度資料</div>'}</div>
      ${agentsSection()}`;
  }
  // AI 員工清單（能量站卡片列出全部；島的卡片只列在這座島上的）
  function agentsSection(sys) {
    const rows = life.agentsListHtml(sys);
    const hooks = agentsMeta.hooks;
    const tip = sys !== undefined ? '' : !rows
      ? `<div class="said">目前沒有 AI 在工作。開一個 Claude Code、Codex 或 AGY 對話，就會有 AI 員工從能量站出發。${hooks && !(hooks.installed && hooks.codex?.installed && hooks.agy?.installed) ? '<br>想即時看到改檔案與「等你批准」通知：系統匣右鍵 →「AI 員工即時事件（Hooks）」。' : ''}</div>`
      : '';
    if (!rows && sys !== undefined) return '';
    return `<div style="font-size:12px;color:#7a6a61;margin:12px 0 6px">🤖 AI 員工${rows ? `（${life.agentCount()} 位）` : ''}</div>${rows}${tip}`;
  }

  function apiCard(id) {
    const m = data.find(x => x.id === id);
    if (!m) return '';
    const bars = (m.recent || []).map(r => `<i class="${r.ok ? '' : 'bad'}" style="height:${r.ok ? Math.max(25, Math.min(100, 25 + r.ms / 12)) : 100}%"></i>`).join('');
    return `
      <button class="close" data-act="close" title="關閉（Esc）">✕</button>
      <button class="back" data-sys="${esc(sysOf(m))}">← ${esc(sysOf(m))}</button>
      <div class="eyebrow">API · ${esc(m.method)}</div>
      <h3><span style="width:14px;height:14px;border-radius:50%;background:${STATUS[m.level]};box-shadow:0 0 8px ${STATUS[m.level]}"></span>${esc(m.name)}</h3>
      <div style="font:12px ui-monospace,Consolas,monospace;color:#7a6a61;word-break:break-all">${esc(m.host)}</div>
      <div class="tiles">
        <div class="tile"><b style="color:${STATUS[m.level]}">${m.fails ?? 0}</b><span>1 小時異常</span></div>
        <div class="tile"><b>${fmt(m.uptime, '%')}</b><span>可用率</span></div>
        <div class="tile"><b>${fmt(m.avgMs)}</b><span>平均 ms</span></div>
      </div>
      <div style="font-size:12px;color:#7a6a61">最近 ${(m.recent || []).length} 次檢查</div>
      <div class="bars">${bars}</div>
      <div class="kv">
        <span>狀態</span><b>${LEVEL_TEXT[m.level] || m.level}</b>
        <span>燈號規則</span><b>🟡 ≥ ${m.yellowFrom} 次　🔴 &gt; ${m.redAbove} 次</b>
        <span>檢查間隔</span><b>${m.intervalSec || '—'} 秒</b>
        <span>上次檢查</span><b>${m.last ? new Date(m.last.t).toLocaleTimeString() : '—'}</b>
      </div>
      ${m.last && !m.last.ok ? `<div class="err">最近一次：${esc(m.last.err)}</div>` : ''}
      <button type="button" class="api-recheck" data-check-api="${esc(m.id)}" style="margin-top:10px;width:100%">🔄 立即重測此 API</button>`;
  }

  const { forms, questionForm, prune } = window.createDecisionForms(() => agentsMeta.demo);
  life.isCardOpen = id => !!selected && selected.type === 'agent' && selected.id === id && !card.hidden;
  life.onDecide = (agent, index) => questionForm(agent).decide(index);
  const dismissedDecisions = new Set();
  function refreshSelectionUI() {
    if (!city) return;
    life.setSelected(selected ? selected.sys : null);
    // 正在輸入名字時不要重畫卡片
    if (selected && selected.type === 'crew' && card.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    for (const [sys, isl] of city.islands) {
      const isSel = selected && selected.sys === sys;
      isl.el.classList.toggle('sel', !!isSel);
      isl.el.classList.toggle('dim', !!selected && !isSel);
      for (const [id, a] of isl.apis) {
        a.pin.visible = !!isSel;
        a.sel.visible = !!(selected && selected.type === 'api' && selected.id === id);
        a.pinEl.classList.toggle('sel', a.sel.visible);
      }
    }
    if (!selected) { if (!card.innerHTML.includes('尚無系統')) card.hidden = true; return; }
    const agent=selected.type==='agent' && agentsMeta.agents?.find(a=>a.id===selected.id);
    if(agent?.decision && !card.hidden && card.querySelector('.robot-form')===forms.get(agent.decision.id))return;
    const scrollTop = agent?.decision ? 0 : card.scrollTop;
    if (selected.type === 'agent' && !life.agentCard(selected.id)) { selected = null; card.hidden = true; return; }   // 這位 AI 已經下班
    card.innerHTML = selected.type === 'api' ? apiCard(selected.id)
      : selected.type === 'agent' ? life.agentCard(selected.id)
      : selected.type === 'crew' ? life.crewCard(selected.sys, selected.id)
      : selected.type === 'server' ? life.serverCard(selected.sys)
      : selected.type === 'hub' ? hubCard()
      : islandCard(selected.sys);
    if(agent?.decision)card.querySelector('h3').after(questionForm(agent));
    card.hidden = false;
    card.scrollTop = scrollTop;
    if (typeof renderDecisionDock === 'function') renderDecisionDock();
  }

  function doRename() {
    const inp = card.querySelector('input[data-rename]');
    if (!inp) return;
    const [sys, id] = inp.dataset.rename.split('|');
    life.rename(sys, id, inp.value);
    inp.blur();
    refreshSelectionUI();
  }
  card.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input[data-rename]')) doRename(); e.stopPropagation(); });
  card.addEventListener('change', e => { if (e.target.matches && e.target.matches('input[data-proj-color]')) life.setProjectColor(e.target.dataset.projColor, e.target.value); });
  card.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-gender],[data-role],[data-api],[data-sys],[data-agent],[data-open-agent],[data-filter-agent-proj],[data-check-api]');
    if (!t) return;
    if (t.dataset.act === 'close') return deselect();
    if (t.dataset.filterAgentProj !== undefined) {
      life.setProjectFilter && life.setProjectFilter(t.dataset.filterAgentProj);
      refreshSelectionUI();
      dirty = true;
      return;
    }
    if (t.dataset.checkApi) {
      if (t.disabled) return;
      t.disabled = true; t.textContent = '檢查中…';
      fetch('/api/monitor-check?id=' + encodeURIComponent(t.dataset.checkApi), { method: 'POST', headers: { 'x-widget-action': 'monitor-check' } })
        .then(r => r.json()).then(r => {
          if (r && r.ok && Array.isArray(r.list)) {
            window.dispatchEvent(new CustomEvent('sse-monitors', { detail: r.list }));
            t.textContent = r.result?.ok ? `✓ 正常（${r.result.ms} ms）` : `⚠ ${r.result?.err || '仍異常'}`;
          } else t.textContent = '⚠ 桌面版未連線';
        })
        .catch(() => { t.textContent = '⚠ 需要桌面版在執行'; })
        .finally(() => { setTimeout(() => { t.disabled = false; refreshSelectionUI(); }, 1500); });
      return;
    }
    if (t.dataset.openAgent) {          // 在檔案總管／VS Code／終端機開啟這位 AI 員工的專案資料夾（路徑只在桌面程式裡，這裡只送工作階段代號）
      if (t.disabled || t.hasAttribute('disabled') || t.dataset.opening === '1') return;
      const target = encodeURIComponent(t.dataset.openTarget || 'explorer');
      const orig = t.dataset.origLabel || t.textContent;
      t.dataset.origLabel = orig;
      t.dataset.opening = '1';
      t.textContent = '開啟中…';
      fetch('/api/agent-open?id=' + encodeURIComponent(t.dataset.openAgent) + '&target=' + target, { method: 'POST', headers: { 'x-widget-action': 'open-agent' } })
        .then(r => r.json())
        .then(r => {
          if (!r || !r.ok) t.textContent = '⚠ ' + (r?.error || '開不了');
          else if (r.mode === 'focused') t.textContent = '✓ 已切回視窗';
          else if (r.mode === 'resumed') t.textContent = '✓ 已續接對話';
          else t.textContent = r.editor && r.editor !== 'VS Code' ? `✓ 已開 ${r.editor}` : '✓ 已開啟';
        })
        .catch(() => { t.textContent = '⚠ 請重開桌面版 AI監控中心'; })
        .finally(() => {
          delete t.dataset.opening;
          setTimeout(() => { if (t.isConnected) t.textContent = orig; }, 2200);
        });
      return;
    }
    if (t.dataset.agent) return select({ type: 'agent', id: t.dataset.agent });
    if (t.dataset.act === 'rename') return doRename();
    if (t.dataset.act === 'crew-add') {
      const c = life.addCrew(t.dataset.sys);
      if (c) select({ type: 'crew', sys: t.dataset.sys, id: c.id });
      dirty = true;
      return;
    }
    if (t.dataset.act === 'crew-del') {
      const [sys, id] = t.dataset.crew.split('|');
      if (life.removeCrew(sys, id)) select({ type: 'island', sys });
      dirty = true;
      return;
    }
    if (t.dataset.gender) {
      const [sys, id, gender] = t.dataset.gender.split('|');
      life.setGender(sys, id, gender);
      refreshSelectionUI();
      dirty = true;
      return;
    }
    if (t.dataset.role) {
      const [sys, id, role] = t.dataset.role.split('|');
      life.setRole(sys, id, role);
      refreshSelectionUI();
      dirty = true;
      return;
    }
    if (t.dataset.api) return select({ type: 'api', sys: sysOf(data.find(m => m.id === t.dataset.api) || {}), id: t.dataset.api });
    if (t.dataset.sys) return select({ type: 'island', sys: t.dataset.sys });
  });

  function select(s) {
    if (s.type === 'hub' && city && city.hub) {
      selected = s; refreshSelectionUI();
      flyTo(city.hub.pos.clone().setY(TOP + 0.4), new THREE.Vector3(2.6, 3.8, 5.4).multiplyScalar(ISLE));
      return;
    }
    if (s.type === 'agent' && city) {
      const p = life.focusPos(s);
      if (!p) return;
      const sys = life.agentSys(s.id);
      selected = { type: 'agent', id: s.id, sys: sys ?? undefined };
      refreshSelectionUI();
      flyTo(p, new THREE.Vector3(1.6, 1.9, 2.6));
      return;
    }
    if (!city || !city.islands.has(s.sys)) return;
    selected = s;
    refreshSelectionUI();
    const isl = city.islands.get(s.sys);
    if (s.type === 'api') {
      const a = isl.apis.get(s.id);
      if (a) flyTo(a.pos, new THREE.Vector3(2.0, 3.1, 4.0));
      else flyTo(isl.pos.clone().setY(TOP), new THREE.Vector3(2.75, 5.3, 6.2).multiplyScalar(ISLE));   // 這支 API 沒畫出來（超過每間房上限）：改飛到房間
    } else if (s.type === 'crew' || s.type === 'server') {
      const p = life.focusPos(s);
      if (p) {
        // 從島外往內看，避免被島中央的建物擋住
        const out = p.clone().sub(isl.pos).setY(0);
        if (out.lengthSq() < 0.01) out.set(0, 0, 1);
        out.normalize();
        if (out.z < -0.3) out.z = -0.3; // 不要繞到太後面
        out.normalize();
        flyTo(p, out.multiplyScalar(2.4).add(new THREE.Vector3(0, 1.7, 0)));
      }
    } else {
      flyTo(isl.pos.clone().setY(TOP), new THREE.Vector3(2.75, 5.3, 6.2).multiplyScalar(ISLE));
    }
  }
  function deselect() { selected = null; refreshSelectionUI(); dirty = true; }

  // ---------- 相機飛行 ----------
  let flight = null;
  let camInit = false, overviewDistance = 0;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  // 卡片在左邊時把目標往左移（越近移越少），讓物件落在畫面右半邊
  const cardShift = offset => 1.5 * Math.min(1, offset.length() / 7.3);
  function flyTo(target, offset, instant = false) {
    const tgt = target.clone();
    // 桌面版左側有卡片時，目標往左移，讓物件出現在畫面右半邊
    if (!card.hidden && innerWidth > 800) tgt.x -= cardShift(offset);
    const pos = tgt.clone().add(offset);
    controls.minPolarAngle = POLAR_MIN;
    if (instant || reduceMotion.matches) {
      camera.position.copy(pos); controls.target.copy(tgt); controls.update(); dirty = true; return;
    }
    flight = { t0: performance.now(), p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos, t1: tgt };
  }
  function overview(instant = false, area = city?.view || city?.bounds) {
    if (!area) return;
    const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
    const tgt = area.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(.13,.85,1).normalize();
    const right = new THREE.Vector3(dir.z,0,-dir.x).normalize();
    const up = new THREE.Vector3().crossVectors(dir,right);
    let d = 12;
    for(const x of [area.min.x,area.max.x]) for(const z of [area.min.z,area.max.z])
      for(const y of [area.min.y,area.max.y]) {
        const v = new THREE.Vector3(x,y,z).sub(tgt);
        d = Math.max(d,v.dot(dir)+Math.max(Math.abs(v.dot(right))/(aspect*.88),Math.abs(v.dot(up))/.86)/tan);
      }
    d = Math.min(d,170);
    if (area === city.bounds || area === city.view) overviewDistance = d;
    selected = null; refreshSelectionUI();
    controls.minPolarAngle = POLAR_MIN;
    const pos = tgt.clone().add(dir.multiplyScalar(d));
    if (instant || reduceMotion.matches) { camera.position.copy(pos); controls.target.copy(tgt); controls.update(); dirty = true; return; }
    flight = { t0: performance.now(), p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos, t1: tgt };
  }
  function birdView() {
    controls.minPolarAngle = 0;
    const tgt = controls.target.clone();
    const pos = tgt.clone().add(new THREE.Vector3(0.01, Math.min(42, (city ? city.radius : 8) * 3.6), 6));
    if (reduceMotion.matches) { camera.position.copy(pos); controls.update(); dirty = true; return; }
    flight = { t0: performance.now(), p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos, t1: tgt };
  }

  // ---------- 100 段縮放 ----------
  const ZMIN = 3.5, ZMAX = 170, ZSTEPS = 100;
  const zoomDist = i => ZMIN * Math.pow(ZMAX / ZMIN, i / (ZSTEPS - 1));          // i = 0 最近 … 99 最遠
  const zoomIndex = d => THREE.MathUtils.clamp(Math.round(Math.log(d / ZMIN) / Math.log(ZMAX / ZMIN) * (ZSTEPS - 1)), 0, ZSTEPS - 1);
  const zoomLv = document.getElementById('islZoomLv');
  const zoomBar = document.getElementById('islZoomBar');
  let zoomTarget = null, lastLv = -1;
  const zoomBtnIn = wrap.querySelector('[data-z="1"]'), zoomBtnOut = wrap.querySelector('[data-z="-1"]');
  function updateZoomUI(d) {
    const lv = ZSTEPS - (zoomTarget ?? zoomIndex(d));    // 1 = 最遠、100 = 最近
    if (lv === lastLv) return;
    lastLv = lv;
    zoomLv.textContent = lv;
    zoomBar.style.setProperty('--z', (lv - 1) / (ZSTEPS - 1));
    if (zoomBtnIn) zoomBtnIn.disabled = lv >= ZSTEPS;
    if (zoomBtnOut) zoomBtnOut.disabled = lv <= 1;
  }
  function zoomBy(step, absolute) {
    const cur = zoomTarget ?? zoomIndex(camera.position.distanceTo(controls.target));
    const next = THREE.MathUtils.clamp(absolute === undefined ? cur - step : absolute, 0, ZSTEPS - 1);
    if (next === cur) return;
    zoomTarget = next;
    const tgt = controls.target.clone();
    const dir = camera.position.clone().sub(tgt).normalize();
    if (zoomDist(next) >= 60) { // 拉很遠時順便抬高視角（用距離判斷，不受段數影響）
      const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      const pol = THREE.MathUtils.degToRad(70 - 32 * THREE.MathUtils.smoothstep(zoomDist(next), 32, 170));
      if (Math.acos(dir.y) > pol) dir.copy(flat.multiplyScalar(Math.sin(pol))).setY(Math.cos(pol));
    }
    const pos = tgt.clone().add(dir.multiplyScalar(zoomDist(next)));
    if (reduceMotion.matches) { camera.position.copy(pos); controls.update(); zoomTarget = null; dirty = true; return; }
    flight = { t0: performance.now(), p0: camera.position.clone(), t0v: tgt.clone(), p1: pos, t1: tgt, dur: 420, onEnd: () => { zoomTarget = null; } };
  }
  // 100 段太細，按一下走一段太慢 —— 按著不放就連續縮放
  (function zoomButtons() {
    const box = wrap.querySelector('.isl-zoom');
    let hold = null, delay = null;
    const stop = () => { clearTimeout(delay); clearInterval(hold); hold = delay = null; };
    box.addEventListener('click', e => {
      const b = e.target.closest('button[data-z]'); if (b) zoomBy(Number(b.dataset.z));
    });
    box.addEventListener('pointerdown', e => {
      const b = e.target.closest('button[data-z]'); if (!b || b.disabled) return;
      const dir = Number(b.dataset.z);
      delay = setTimeout(() => { hold = setInterval(() => {
        if (b.disabled) return stop();
        zoomBy(dir);
      }, 80); }, 350);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) box.addEventListener(ev, stop);
    window.addEventListener('pointerup', stop);

    // 中間那條長條以前只是顯示用，現在可以直接拖
    const bar = wrap.querySelector('.isl-zoom-bar');
    if (bar) {
      const seek = e => {
        const r = bar.getBoundingClientRect();
        const f = 1 - THREE.MathUtils.clamp((e.clientY - r.top) / r.height, 0, 1);  // 底端=最遠、頂端=最近
        const lv = 1 + Math.round(f * (ZSTEPS - 1));
        zoomBy(0, ZSTEPS - lv);
      };
      bar.addEventListener('pointerdown', e => {
        e.preventDefault();
        bar.setPointerCapture(e.pointerId);
        bar.classList.add('dragging');
        seek(e);
        const move = ev => seek(ev);
        const up = () => {
          bar.classList.remove('dragging');
          bar.removeEventListener('pointermove', move);
          bar.removeEventListener('pointerup', up);
          bar.removeEventListener('pointercancel', up);
        };
        bar.addEventListener('pointermove', move);
        bar.addEventListener('pointerup', up);
        bar.addEventListener('pointercancel', up);
      });
      bar.addEventListener('keydown', e => {
        if (e.key === 'ArrowUp') { zoomBy(1); e.preventDefault(); }
        if (e.key === 'ArrowDown') { zoomBy(-1); e.preventDefault(); }
      });
      bar.tabIndex = 0;
      bar.setAttribute('role', 'slider');
      bar.setAttribute('aria-label', '畫面縮放');
    }
  })();

  // ---------- 時鐘與日夜 ----------
  const taipeiMinute=()=>Math.floor(Date.now()/60000+480)%1440;
  let minutes=taipeiMinute();

  const lerpHex = (a, b, t) => tmpColor.set('#' + a).lerp(new THREE.Color('#' + b), t);
  function applyTime() {
    const m = ((minutes % 1440) + 1440) % 1440;
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= m) i++;
    const A = KEYS[i], B = KEYS[i + 1];
    const t = (m - A[0]) / (B[0] - A[0]);
    const num = k => A[k] + (B[k] - A[k]) * t;
    skyU.uTop.value.copy(lerpHex(A[1], B[1], t));
    const hz = lerpHex(A[2], B[2], t).clone();
    skyU.uHorizon.value.copy(hz);
    scene.fog.color.copy(hz);
    sun.color.copy(lerpHex(A[3], B[3], t));
    skyU.uSun.value.copy(sun.color);
    sun.intensity = num(4);
    hemi.color.copy(lerpHex(A[5], B[5], t));
    hemi.groundColor.copy(lerpHex(A[6], B[6], t));
    const night = num(8);
    nightNow = night;
    hemi.intensity = num(7) * (0.85 - night * 0.3); // 有環境反射，半球光調低；夜晚再暗一點（天氣的調暗在 weather.tick 疊加）
    terrain.mesh.material.color.setRGB(1 - night * 0.55, 1 - night * 0.5, 1 - night * 0.38);
    skyU.uNight.value = night;
    waterU.uNight.value = night;
    fireflyU.uNight.value = night;
    fireflyMat.visible = night > 0.02 && !(SCN && SCN.world && SCN.world.noFireflies);          // 白天完全不畫
    const GR = SCN && SCN.world && SCN.world.ground;
    if (GR) {   // 場景包的地面顏色（白天→夜晚）
      waterU.uShallow.value.set(GR.day).lerp(tmpColor2.set(GR.night || GR.day), night);
      waterU.uDeep.value.set(GR.deepDay || GR.day).lerp(tmpColor2.set(GR.deepNight || GR.night || GR.day), night);
    } else {
      waterU.uShallow.value.copy(lerpHex(A[9], B[9], t));
      waterU.uDeep.value.copy(waterU.uShallow.value).multiplyScalar(0.72);
    }
    glowMat.emissiveIntensity = night * 1.85;
    tealMat.emissiveIntensity = 0.35 + night * 0.72;
    for (const gm of Object.values(glowMats)) gm.emissiveIntensity = 0.36 + night * 0.82;
    nightSprites.forEach(n => { n.o.material.opacity = n.base * 0.65 * (n.day + (1 - n.day) * night); });
    linkMats.forEach(m => { m.uniforms.uNight.value = night; });
    cloudMat.color.set('#ffffff').lerp(hz, 0.25 + night * 0.4);
    // 太陽方位（量化到 10 分鐘）
    const mq = Math.round(m / 10) * 10;
    const st = THREE.MathUtils.clamp((mq - 360) / 720, 0, 1);
    const az = Math.PI * (0.15 + 0.7 * st);
    const el = 0.35 + Math.sin(st * Math.PI) * 0.75;
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), 0.55 * Math.cos(el) + 0.35).normalize();
    sun.position.copy(dir).multiplyScalar(40);
    sun.target.position.set(0, 0, 0);
    skyU.uSunDir.value.copy(dir);
    waterU.uSunDir.value.copy(dir);
    waterU.uSunCol.value.copy(sun.color);
    fill.intensity = 0.34 + night * 0.38;
    warmFill.intensity = 0.28 + (1 - night) * 0.18 + night * 0.24;

    dirty = true;
  }

  // ---------- 場景切換（浮島、咖啡廳、辦公室、夜市、機場、遊樂園…） ----------
  const SCENES = window.IslandScenes || {};
  const SCENE_IDS = ['island', ...Object.keys(SCENES).filter(k => k !== 'island')];
  const DEFAULT_BRAND = { title: '🏝️ 系統監控島', blurb: '每座島是一個系統別，每棟建物是一支 API。燈號即時反映最近 1 小時的狀況。' };
  let sceneId = 'island', backdrop = null;
  function disposeBackdrop() {
    if (!backdrop) return;
    backdrop.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    scene.remove(backdrop); backdrop = null;
  }
  function applyScene(id, { rebuild = true } = {}) {
    SCN = SCENES[id] || SCENES.island || null;     // 'island' 場景包只換機器人，其餘沿用內建的夜色浮島；連它都沒載入就是 null（完全內建）
    sceneId = SCN ? SCN.id || id : 'island';
    try { localStorage.setItem('island-scene', sceneId); } catch { /* 忽略 */ }
    const W = (SCN && SCN.world) || {};
    // 島面貼圖（釋放舊場景自訂貼圖）
    disposeCustomPadTex();
    padTex = { top: grassTex, pave: paveTex, path: pathTex };
    const T = SCN && SCN.pad && SCN.pad.tex;
    if (T) {
      try {
        const mk = (spec, seed, fallback) => spec ? [].concat(spec.base).map((c, i) => groundTexture(spec.draw ?? 4, c, mulberry32(seed + i))) : fallback;
        padTex = { top: mk(T.top, 77, grassTex), pave: mk(T.pave, 91, [paveTex])[0], path: mk(T.path, 93, [pathTex])[0] };
      } catch (e) { console.warn('[場景] 貼圖失敗，改用預設：', e); padTex = { top: grassTex, pave: paveTex, path: pathTex }; }
    }
    // 世界：東亞地形與海（浮島）或平坦地面；雲
    const showSea = !SCN || !!W.terrain;
    terrain.mesh.visible = showSea; terrain.labels.visible = showSea;
    terrain.labels.traverse(o => { if (o.isCSS2DObject) o.visible = showSea; });   // CSS2D 標籤不會跟著父層一起隱藏，要逐個關
    waterU.uFlat.value = showSea ? 0 : 1;
    // 空間配置：區域之間的距離（layout.spacing，1.0＝緊貼成一整片）、地面高度（layout.groundFlush＝地面和區域齊平，像一整片地板／廣場上的一塊塊區域）
    const LY = (SCN && SCN.layout) || {};
    SHAPE = makeShape(LY); life.setShape(SHAPE); H.SHAPE = SHAPE;        // 區域形狀要在建島（buildCity）之前設好
    SPACING = SHAPE.type === 'hex' && LY.spacing ? R * LY.spacing : SPACING_DEFAULT;
    const drop = LY.groundDrop != null ? LY.groundDrop : LY.groundFlush ? 0.04 : null;     // groundDrop：地面比區域地板低多少（例如整棟建築的地基）
    water.position.y = drop != null ? TOP - drop : WATER_Y;
    if (waterU.uGTex.value && waterU.uGTex.value !== blankTex) waterU.uGTex.value.dispose();
    if (W.groundTex) {
      try { waterU.uGTex.value = canvasTex(W.groundTex.draw); waterU.uGScale.value = W.groundTex.scale || 0.12; waterU.uGTexOn.value = 1; }
      catch (e) { console.warn('[場景] 地面貼圖失敗，略過：', e); waterU.uGTex.value = blankTex; waterU.uGTexOn.value = 0; }
    } else { waterU.uGTex.value = blankTex; waterU.uGTexOn.value = 0; }
    clouds.visible = !SCN || W.clouds !== false;
    scene.fog.near = 42; scene.fog.far = 150;
    disposeBackdrop();
    if (SCN && W.backdrop) {
      try {
        const rnd = mulberry32(2026), kit = makeKit(rnd);
        W.backdrop(kit.put, rnd, H);
        backdrop = kit.build();
        backdrop.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
        scene.add(backdrop);
      } catch (e) { console.warn('[場景] 背景失敗，略過：', e); backdrop = null; }
    }
    life.setScene(SCN, H);
    minutes = taipeiMinute();

    // 介面文字
    const brand = SCN && SCN.brand || DEFAULT_BRAND;
    const bt = document.getElementById('islBrandTitle'), bb = document.getElementById('islBrandBlurb');
    if (bt) bt.textContent = brand.title || DEFAULT_BRAND.title;
    if (bb) bb.textContent = brand.blurb || DEFAULT_BRAND.blurb;
    const studioOn = id === 'office' && SCN?.studioDesk !== false;
    if (studioOn) void loadOfficeDesk();
    studioLink.style.display = studioOn ? 'inline-block' : 'none';
    const sb = wrap.querySelector('button[data-act="scene"]');
    if (sb) { sb.lastElementChild.textContent = (SCN && SCN.name || '浮島') + ' ▾'; sb.firstElementChild.textContent = SCN && SCN.icon || '🏝️'; }
    window.islandSound?.scene(sceneId);
    void applyHdri(W.hdri || '');
    syncPostPasses();
    resize();
    applyTime();
    if (rebuild) { structureKey = '__scene__'; update(data); overview(true); }
    dirty = true;
  }

  const directory = document.createElement('dialog');
  directory.className = 'room-directory';
  directory.innerHTML = '<button class="leave" aria-label="關閉">✕</button><h3>選擇場景</h3><div class="destinations"></div><h3>♫ 音樂與音效</h3><div class="radio"></div>';
  document.body.append(directory);
  directory.querySelector('.leave').onclick = () => directory.close();
  const lists = directory.querySelectorAll('.destinations');
  function destination(list,id,label,enter) {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.destination = id;
    button.onclick = () => { directory.close(); enter(); };
    list.append(button);
  }
  for (const id of SCENE_IDS) {
    const item = SCENES[id];
    destination(lists[0],id,(item?.icon || '🏝️') + ' ' + (item?.name || '浮島'),() => applyScene(id));
  }

  function openDirectory() {
    for (const b of lists[0].children) b.classList.toggle('active', b.dataset.destination === sceneId);
    window.islandSound?.controls(directory.querySelector('.radio'));
    directory.showModal();
  }

  // ---------- 介面按鈕 ----------
  wrap.querySelector('.isl-tools').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'scene') openDirectory();
    if (act === 'next') window.islandSound?.next();
    if (act === 'center' && city?.arcade.anchors.length) {
      const area = new THREE.Box3().setFromPoints(city.arcade.anchors);
      area.expandByVector(new THREE.Vector3(2.2,1.3,2.3));
      overview(false,area);
    }
    if (act === 'overview') overview();
    if (act === 'bird') birdView();
    if (act === 'games') { games && games.toggle(); }
    if (act === 'preset') {
      const order = ['fast', 'balance', 'pretty'];
      applyPreset(order[(order.indexOf(presetName) + 1) % order.length]);
    }
    if (act === 'perf') {
      perfOn = !perfOn;
      b.classList.toggle('on', perfOn);
      perfEl.hidden = !perfOn;
      if (perfOn) drawPerf();
      dirty = true;
    }
    if (act === 'sound') { openDirectory(); directory.querySelector('select').focus(); }
  });

  addEventListener('keydown', e => {
    if (!inView) return;
    if (gamesOpen || directory.open) return;
    if (e.key === 'Escape' && selected) deselect();
    if ((e.key === '+' || e.key === '=') && document.activeElement === renderer.domElement) zoomBy(1);
    if ((e.key === '-' || e.key === '_') && document.activeElement === renderer.domElement) zoomBy(-1);
    const rot = { ArrowLeft: 0.12, ArrowRight: -0.12 }[e.key];
    if (rot && document.activeElement === renderer.domElement) {
      const off = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      camera.position.copy(controls.target).add(off); dirty = true;
    }
  });
  renderer.domElement.tabIndex = 0;
  window.addEventListener('island-focus', e => select({ type: 'island', sys: e.detail }));

  // ---------- 點選 ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; flight = null; zoomTarget = null; });
  renderer.domElement.addEventListener('wheel', () => { flight = null; zoomTarget = null; }, { passive: true });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
    down = null;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([...life.botPickables, ...pickables], false).find(h => h.object.userData.type);
    if (!hit) return deselect();
    const u = hit.object.userData;
    if (u.type === 'billboard') { const l = city?.billboard?.link(); if (l) window.open(l, '_blank', 'noopener,noreferrer'); return; }
    if (u.type === 'arcade') return games.enterRoom(u.id);
    if (u.type === 'agent') select({ type: 'agent', id: u.id });
    else if (u.type === 'api') select({ type: 'api', sys: u.sys, id: u.id });
    else if (u.type === 'crew') select({ type: 'crew', sys: u.sys, id: u.id });
    else if (u.type === 'server') select({ type: 'server', sys: u.sys });
    else if (u.type === 'hub') select({ type: 'hub' });
    else select({ type: 'island', sys: u.sys });
  });
  // 新聞看板：滑鼠停在看板上時暫停輪播；有連結時游標變手指（每 0.1 秒最多判斷一次）
  let bbHoverAt = 0;
  renderer.domElement.addEventListener('pointermove', e => {
    const bb = city?.billboard; if (!bb || e.pointerType === 'touch') return;
    const t = performance.now(); if (t - bbHoverAt < 100) return; bbHoverAt = t;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const on = ray.intersectObject(bb.mesh, false).length > 0;
    bb.setHover(on); renderer.domElement.style.cursor = on && bb.link() ? 'pointer' : '';
  });
  renderer.domElement.addEventListener('pointerleave', () => { city?.billboard?.setHover(false); renderer.domElement.style.cursor = ''; });
  let lastActive = performance.now();
  let camDirty = true;
  controls.addEventListener('change', () => { dirty = true; camDirty = true; lastActive = performance.now(); });
  // 使用者最後一次操作的時間：閒置超過幾秒就把畫面更新降到一半（約 30fps），省下一半的繪製
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) wrap.addEventListener(ev, () => { lastActive = performance.now(); }, { passive: true });

  // ---------- 尺寸 ----------
  let dirty = true, labelsDirty = true;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px';
    renderer.domElement.style.height = h + 'px';
    labelRenderer.setSize(w, h);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      // 光暈與 AO 皆關閉時不走後製，渲染目標縮到最小，釋放顯示記憶體；任一開啟時再放大
      if (syncPostPasses()) composer.setSize(w, h); else composer.setSize(1, 1);
    }
    const refit = camInit && !selected && !flight && Math.abs(camera.aspect - w / h) > 0.001 &&
      Math.abs(camera.position.distanceTo(controls.target) - overviewDistance) < 0.05;
    camera.aspect = w / h;
    if (refit) overview(true);
    camera.updateProjectionMatrix();
    fireflyU.uScale.value = h * renderer.getPixelRatio() * 1.2;   // 光點大小跟著算圖解析度走
    labelsDirty = true;
    dirty = true;
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // ---------- 自動畫質：量實際幀時間，慢了就降解析度、順了就加回去 ----------
  // 這樣高解析度不會變成「畫面變漂亮但拖動變卡」。
  // ---------- 畫質預設 ----------
  // 這個場景每幀約 1300 次繪製呼叫（771 個靜態網格用了 347 個不同材質，無法合併，
  // 加上角色被材質拆成 9 個蒙皮網格）。要穩 60fps，最快的方式是關掉陰影與光暈。
  const PRESETS = {
    fast:    { label: '流暢優先', shadow: false, bloom: false, bloomStrength: 0,    crewCull: 28, prCap: isMobile ? 1.25 : 1 },
    balance: { label: '平衡',     shadow: true,  bloom: !isMobile, bloomStrength: 0.22, crewCull: 52, prCap: 1.5 },
    pretty:  { label: '畫質優先', shadow: true,  bloom: true,  bloomStrength: 0.30, crewCull: 72, prCap: 2 }
  };
  presetName = (() => {
    // Respect saved settings. New desktop sessions start with shadows and adaptive resolution.
    const initial = isMobile ? 'fast' : 'balance';
    try { const saved = localStorage.getItem('island-preset'); return Object.hasOwn(PRESETS, saved) ? saved : initial; }
    catch { return initial; }
  })();
  function applyPreset(name) {
    const p = PRESETS[name] || PRESETS.balance;
    presetName = name;
    try { localStorage.setItem('island-preset', name); } catch { /* 忽略 */ }
    renderer.shadowMap.enabled = p.shadow;
    scene.traverse(o => { if (o.isMesh && o.material) o.material.needsUpdate = true; });
    if (bloomPass) {
      bloomPass.enabled = p.bloom;
      if (p.bloomStrength) bloomPass.strength = p.bloomStrength;
    }
    syncPostPasses();
    life.setCrewCull && life.setCrewCull(p.crewCull);
    PR_MIN = name === "pretty" && !isMobile ? 1.25 : 1;
    const target = Math.min(PR_MAX, p.prCap, name === 'pretty' ? 2 : name === 'balance' ? 1.25 : 1);
    if (pixelRatio !== target) {
      pixelRatio = target;
      renderer.setPixelRatio(pixelRatio);
      if (composer) composer.setPixelRatio(pixelRatio);
    }
    resize();   // 依光暈開關調整後製渲染目標的大小
    prCap = p.prCap;
    const b = wrap.querySelector('button[data-act="preset"]');
    if (b) b.lastElementChild.textContent = p.label;
    dirty = true;
    if (city) warmShaders();
  }

  // 效能狀態（給畫面右下的顯示用，也方便回報真機數字）
  const perf = { ms: 0, pr: pixelRatio };
  const perfEl = wrap.querySelector('#islPerf');
  let perfOn = false;
  function drawPerf() {
    if (!perfEl) return;
    const line1 = perf.ms
      ? `${Math.round(1000 / perf.ms)} fps　${perf.ms.toFixed(1)} ms/幀`
      : '測量中…（轉動畫面幾秒）';
    perfEl.textContent = `${line1}\n算圖解析度 ${renderer.domElement.width} × ${renderer.domElement.height}（${pixelRatio}×，上限 ${Math.min(PR_MAX, prCap)}×）`;
  }

  const autoQuality = (() => {
    const ALL = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
    const steps = () => ALL.filter(v => v >= PR_MIN && v <= Math.min(PR_MAX, prCap));
    // 用「連續兩次實際畫圖的間隔」判斷：間隔遠超過目標才算卡。
    // 只取平均會被單次停頓（切視窗、載入貼圖）誤導，所以超過 250 毫秒的間隔不算。
    let acc = 0, n = 0, cooldown = 0, good = 0, holdUntil = 0, wasLong = false;
    const apply = k => {
      const v = steps()[k];
      if (v === undefined || v === pixelRatio) return;
      pixelRatio = v;
      renderer.setPixelRatio(v);
      if (composer) composer.setPixelRatio(v);
      resize();
      acc = 0; n = 0; good = 0;
      cooldown = 15;                    // 換檔後先穩定一陣子再評估
    };
    return (gap, cpu) => {
      if (cooldown > 0) { cooldown--; return; }
      const stall = gap > 250 && !wasLong; wasLong = gap > 250;       // 單次停頓不算；連續都這麼久就是真的慢
      if (stall || performance.now() < warmUntil) { acc = 0; n = 0; return; }   // 剛載入場景的頭幾秒在編譯，不算卡
      const idle = performance.now() - lastActive;
      acc += gap; n++;
      if (n < 12) return;
      const avg = acc / n;
      acc = 0; n = 0;
      perf.ms = avg; perf.pr = pixelRatio; perf.cpu = cpu;
      const slow = idle > 20000 || !document.hasFocus() ? 125 : idle > 8000 ? 50 : 24;   // 對應 frameWait 的降頻，刻意放慢不算卡
      const i = Math.max(0, steps().findIndex(v => v >= pixelRatio - 1e-6));
      // 降檔要敏感（卡了馬上救）；降過之後一分鐘內不升，避免來回換解析度造成新的停頓
      if (avg > slow) { good = 0; holdUntil = performance.now() + 60000; if (i > 0) apply(i - 1); }
      else if (avg < 19 && idle > 1500 && performance.now() > holdUntil) {   // 操作中不升檔，換解析度會頓一下
        if (++good >= 6 && i < steps().length - 1) apply(i + 1); }
      else good = 0;
    };
  })();

  // 不在畫面上時暫停，省電
  let inView = true, tickId = 0, lastShadow = -Infinity;
  new IntersectionObserver(es => { inView = es[es.length-1].isIntersecting; stage.classList.toggle("out-of-view",!inView); scheduleScene(); }, { threshold: 0.02 }).observe(wrap);

  // ---------- 標籤避讓：重疊時先只留號碼 ----------
  // 標籤避讓。原本在迴圈裡「改 class → 量尺寸 → 再改 class → 再量」，
  // 每量一次就逼瀏覽器重算一次版面（layout thrashing）。
  // 改成先一次把尺寸全部量完，再純用數字判斷，最後才一次寫回 class。
  // Keep urgent prompts readable without scaling up every overlapping badge.
  function arrangeBadges(pillRects) {
    const distant = stage.classList.contains('distant');
    const allNodes = [...stage.querySelectorAll('.isl-bot, .isl-bot-say')];
    for (const el of allNodes) {
      if (distant && !el.matches('.isl-bot.waiting:not(.gone)')) {
        if (el._shiftX || el._shiftY) { el._shiftX = 0; el._shiftY = 0; el.style.translate = ''; }
        if (el.style.visibility === 'hidden') el.style.visibility = '';
      }
    }
    const nodes = [...stage.querySelectorAll(distant ? '.isl-bot.waiting:not(.gone)' : '.isl-bot:not(.gone), .isl-bot-say.show')];
    if (!nodes.length) return;
    const area = stage.getBoundingClientRect();
    const toBox = r => ({ left: r.left - area.left, right: r.right - area.left, top: r.top - area.top, bottom: r.bottom - area.top });
    const pillBoxes = pillRects.filter(({ r }) => r.width > 0 && r.height > 0).map(({ r }) => toBox(r));
    const uiBoxes = [...wrap.querySelectorAll('.local-time, .isl-zoom, .isl-proj-bar:not([hidden]), .isl-decision-dock:not([hidden]), .isl-card:not([hidden])')]
      .map(el => el.getBoundingClientRect())
      .filter(r => r.width > 0 && r.height > 0)
      .map(toBox);
    const signBoxes = [...stage.querySelectorAll('.arcade-sign')].map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map(toBox);
    const boxes = [...pillBoxes, ...uiBoxes, ...signBoxes];
    const choiceBoxes = [...pillBoxes, ...uiBoxes];
    for (const el of stage.querySelectorAll('.isl-hub-name')) { const r = el.getBoundingClientRect(); if (r.width > 0) choiceBoxes.push(toBox(r)); }   // 中樞名牌也要讓開
    const board = city?.billboard?.mesh;
    if (board && nodes.some(el => el.matches('.deciding'))) {   // 新聞看板的螢幕也要讓開（投影成畫面上的方框）
      board.geometry.boundingBox || board.geometry.computeBoundingBox();
      const { min, max } = board.geometry.boundingBox, xs = [], ys = [];
      for (const cx of [min.x, max.x]) for (const cy of [min.y, max.y]) {
        const v = new THREE.Vector3(cx, cy, 0).applyMatrix4(board.matrixWorld).project(camera);
        if (v.z < 1) { xs.push((v.x + 1) / 2 * area.width); ys.push((1 - v.y) / 2 * area.height); }
      }
      if (xs.length === 4) choiceBoxes.push({ left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) });
    }   // 決策泡泡可以蓋過裝飾招牌，但不能碰到面板與系統標籤
    const hits = (list, l, t, w, h, pad = 4) => list.some(b => l < b.right + pad && l + w + pad > b.left && t < b.bottom + pad && t + h + pad > b.top);
    const badges = nodes.map(el => {
      const r = el.getBoundingClientRect();
      return {
        el, x: r.left - area.left - (el._shiftX || 0), y: r.top - area.top - (el._shiftY || 0),
        w: r.width, h: r.height, urgent: el.matches('.waiting'),
        deciding: el.matches('.deciding'),
        priority: el.matches('.deciding') ? -1 : el.matches('.waiting') ? 0 : el.matches('.isl-bot-say') ? 1 : 2
      };
    }).sort((a, b) => a.priority - b.priority || a.x - b.x || a.y - b.y);
    for (const { el, x, y, w, h, urgent, deciding } of badges) {
      let dx = 0, dy = 0, placed = false;
      if (w && h && area.width > w + 6 && area.height > h + 6) {
        const minL = 4, maxL = Math.max(4, area.width - w - 4);
        const minT = 4, maxT = Math.max(4, area.height - h - 4);
        const clampL = v => Math.max(minL, Math.min(v, maxL));
        const clampT = v => Math.max(minT, Math.min(v, maxT));
        const baseL = clampL(x), baseT = clampT(y);
        if (deciding) {
          // 有按鈕要點：找離機器人最近的空位；真的沒有空位就隱藏，由浮動卡接手
          let best = null, bestD = Infinity;
          const tryAt = (l, t) => {
            const d = (l - x) ** 2 + (t - y) ** 2;
            if (d < bestD && !hits(choiceBoxes, l, t, w, h, 4)) { best = [l, t]; bestD = d; }
          };
          // 目前位置還能用就留在原地，避免機器人輕微晃動時泡泡跳來跳去
          const keepL = clampL(x + (el._shiftX || 0)), keepT = clampT(y + (el._shiftY || 0));
          tryAt(baseL, baseT);
          if (!best && (el._shiftX || el._shiftY) && Math.hypot(keepL - x, keepT - y) < 170) tryAt(keepL, keepT);
          if (!best) for (let t = minT; t <= maxT; t += 16) { tryAt(baseL, t); for (let l = minL; l <= maxL; l += 16) tryAt(l, t); }
          if (best) {
            const box = { left: best[0], top: best[1], right: best[0] + w, bottom: best[1] + h };
            boxes.push(box); choiceBoxes.push(box);
            dx = Math.round(best[0] - x); dy = Math.round(best[1] - y); placed = true;
          }
          el._shiftX = dx; el._shiftY = dy;
          el.style.translate = dx + 'px ' + dy + 'px';
          el.style.visibility = placed ? '' : 'hidden';
          continue;
        }
        const stepX = Math.max(w + 6, 48), stepY = h + 6;
        const candX = [baseL, clampL(baseL - stepX), clampL(baseL + stepX), clampL(baseL - stepX * 0.5), clampL(baseL + stepX * 0.5), minL, maxL];
        const candY = [0, stepY, -stepY, 2 * stepY, -2 * stepY, 3 * stepY, -3 * stepY];
        outer: for (const oy of candY) {
          const top = clampT(baseT + oy);
          for (const left of candX) {
            if (!hits(boxes, left, top, w, h, 4)) {
              boxes.push({ left, top, right: left + w, bottom: top + h });
              dx = Math.round(left - x); dy = Math.round(top - y); placed = true;
              break outer;
            }
          }
        }
        // 若窄螢幕有多筆緊急等待提示，再掃描安全邊帶，絕不輕易隱藏等待回覆按鈕
        if (!placed && urgent) {
          const rows = [maxT, maxT - stepY, minT, minT + stepY, clampT(area.height * 0.72), clampT(area.height * 0.25)];
          scan: for (const top of rows) {
            for (let left = minL; left <= maxL; left += Math.max(24, Math.floor((maxL - minL) / 6) || 24)) {
              const l = clampL(left);
              if (!hits(boxes, l, top, w, h, 2)) {
                boxes.push({ left: l, top, right: l + w, bottom: top + h });
                dx = Math.round(l - x); dy = Math.round(top - y); placed = true;
                break scan;
              }
            }
          }
          // 最後退路：避開系統標籤（pillBoxes）優先顯示
          if (!placed) {
            for (const top of [maxT, minT, maxT - stepY]) {
              for (const left of [minL, clampL((minL + maxL) / 2), maxL]) {
                if (!hits(pillBoxes, left, top, w, h, 2)) {
                  boxes.push({ left, top, right: left + w, bottom: top + h });
                  dx = Math.round(left - x); dy = Math.round(top - y); placed = true;
                  break;
                }
              }
              if (placed) break;
            }
          }
        }
      }
      el._shiftX = dx; el._shiftY = dy;
      el.style.translate = dx + 'px ' + dy + 'px';
      el.style.visibility = placed ? '' : 'hidden';
    }
  }
  function declutter() {
    if (!city) return;
    const pills = [...city.islands.values()].map(i => i.el).filter(el => el.isConnected)
      .sort((a, b) => (b.classList.contains('sel') - a.classList.contains('sel')));
    // 讀取階段：各自快取展開與精簡寬度，避免長短名稱互相誤判
    const rects = pills.map(el => {
      const compact = el.classList.contains('compact');
      const r = el.getBoundingClientRect();
      if (r.width > 0) { if (compact) el._compactW = r.width; else el._fullW = r.width; }
      return { el, compact, r };
    });

    // 計算階段：完全不碰 DOM
    const boxes = [];
    const want = [];
    let changed = false;
    for (const { el, compact, r } of rects) {
      const w = compact ? (el._fullW ?? r.width * 2.15) : r.width;
      const mid = (r.left + r.right) / 2;                     // 標籤以中心點對齊建物，展開與收合都從中心往兩側長
      const box = { left: mid - w / 2, right: mid + w / 2, top: r.top, bottom: r.bottom };
      const hit = boxes.some(b => !(box.right + 8 < b.left || box.left - 8 > b.right
        || box.bottom + 4 < b.top || box.top - 4 > b.bottom));
      if (hit) {
        const cw = compact ? r.width : (el._compactW ?? r.width * 0.45);
        boxes.push({ left: mid - cw / 2, right: mid + cw / 2, top: r.top, bottom: r.bottom });
      } else {
        boxes.push(box);
      }
      want.push([el, hit]);
    }

    // 寫入階段：先更新系統標籤 compact 狀態，再依最新位置做等待提示避讓
    for (const [el, compact] of want) {
      if (el.classList.contains('compact') !== compact) { el.classList.toggle('compact', compact); changed = true; }
    }
    const finalRects = changed ? pills.map(el => ({ el, compact: el.classList.contains('compact'), r: el.getBoundingClientRect() })) : rects;
    arrangeBadges(finalRects);
  }

  // ---------- 動畫迴圈 ----------
  const clock = new THREE.Clock();
  let time = 0, frame = 0, lastPaint = -Infinity, frameGap = 0;

  function scheduleScene() {
    if (!tickId && inView && !document.hidden && !gamesOpen &&
        !document.body.matches('.dashboard-simple,.no-animation,.wall-mode')) {
      // 下一次該畫的時間還早就先睡，不要每次螢幕更新都叫醒主執行緒
      const rest = frameWait() - (performance.now() - lastPaint) - 6;
      tickId = rest > 3 ? setTimeout(() => { tickId = requestAnimationFrame(tick); }, rest) : requestAnimationFrame(tick);
    }
  }
  // 依「時間」控制更新頻率，不跟著螢幕更新率走（以前在 165／240Hz 螢幕上會全速重畫，把主執行緒吃滿）：
  // 操作或鏡頭移動中最高約 120fps；剛操作完 60fps；閒置 8 秒 30fps；閒置 20 秒或視窗沒有焦點 12fps
  function frameWait() {
    if (frame === 0) return 0;
    const idle = performance.now() - lastActive;
    return flight || idle < 1200 ? 8 : idle > 20000 || !document.hasFocus() ? 83 : idle > 8000 ? 33 : 16.6;
  }
  document.addEventListener('visibilitychange',scheduleScene);
  new MutationObserver(scheduleScene).observe(document.body,{attributes:true,attributeFilter:['class']});
  function tick() {
    tickId = 0;
    const nowT = performance.now(), want = frameWait();
    if (nowT - lastPaint < want - (want < 10 ? 3 : 4)) { scheduleScene(); return; }
    frameGap = nowT - lastPaint; lastPaint = nowT;
    scheduleScene();
    const dt = Math.min(clock.getDelta(), 0.12);
    if (!inView || document.hidden || gamesOpen || document.body.matches('.dashboard-simple,.no-animation,.wall-mode')) {
      return;
    }
    const moving = !reduceMotion.matches;
    if (moving) time += dt;

    if (flight) {
      const k = Math.min(1, (performance.now() - flight.t0) / (flight.dur || 800)), e = ease(k);
      camera.position.lerpVectors(flight.p0, flight.p1, e);
      controls.target.lerpVectors(flight.t0v, flight.t1, e);
      if (k >= 1) { const f = flight; flight = null; if (f.onEnd) f.onEnd(); }
      dirty = true;
    }
    // 選到居民時，鏡頭會跟著他走
    if (!flight && selected && (selected.type === 'crew' || selected.type === 'agent') && moving) {
      const p = life.focusPos(selected);
      if (p) {
        if (!card.hidden && innerWidth > 800) p.x -= cardShift(new THREE.Vector3(1.6, 1.9, 2.6));
        const d = p.sub(controls.target).multiplyScalar(Math.min(1, dt * 3));
        controls.target.add(d); camera.position.add(d);
      }
    }
    controls.update();
    // 拉遠時視角自動變俯視，才看得到周邊的陸地；霧也跟著距離調整
    const camDist = camera.position.distanceTo(controls.target);
    const distant = camDist > 16 && !selected;
    if (stage.classList.contains('distant') !== distant) stage.classList.toggle('distant', distant);
    // 拉遠時略為收斂成俯視才看得到周邊陸地，但保留比以前寬的範圍（遠處仍可到 60°）
    const wantMax = POLAR_MAX - THREE.MathUtils.degToRad(26) * THREE.MathUtils.smoothstep(camDist, 32, 170);
    if (Math.abs(controls.maxPolarAngle - wantMax) > 1e-4 && controls.minPolarAngle > 0.05) { controls.maxPolarAngle = wantMax; controls.update(); }
    scene.fog.near = camDist + 14 - (1 - nightNow) * 6;      // 白天多一點遠景薄霧，拉開前後層次
    scene.fog.far = camDist + 128 - (1 - nightNow) * 34;
    sky.position.copy(camera.position);
    updateZoomUI(camDist);

    const currentMinute=taipeiMinute();
    if(overrideMinute === null && minutes!==currentMinute){minutes=currentMinute;applyTime()}

    if (weather) {
      weatherTarget=window.guanduWeather || 'clear';
      weather.setLevel(weatherTarget,performance.now());
      weather.tick(dt, nightNow, controls.target);               // 減少動態時 dt 也要給，否則漸變永遠停在 0
      if (weather.active()) dirty = true;                       // 下雨、閃電、漸變中：每幀都要重畫
      const outdoor = !(SCN && SCN.world && SCN.world.indoor === true);
      const rainy = window.IslandWeatherLogic?.isRainLevel
        ? window.IslandWeatherLogic.isRainLevel(weather.level())
        : ['drizzle', 'light', 'rain', 'heavy', 'storm', 'typhoon'].includes(weather.level());
      const wk = weather.level() + '|' + outdoor;
      if (wk !== weatherKey) {                                  // 天氣或室內外改變 → 通知居民（撐傘、走路）
        weatherKey = wk;
        if (life.setWeather) life.setWeather({storm: rainy, outdoor});
      }
    }
    if (city) life.tick(dt, time, moving);
    if (city && moving) {
      const windMul = weather && weather.windFactor ? weather.windFactor() : 1;
      skyU.uTime.value = time;
      waterU.uTime.value = time;
      fireflyU.uTime.value = time;
      tickMovers(time, dt);
      if (city.gardenAnim && city.gardenAnim.tick) city.gardenAnim.tick(dt, time, nightNow);
      clouds.children.forEach(c => { c.position.x += c.userData.speed * windMul * dt; if (c.position.x > 90) c.position.x = -90; });
      // 狀態燈動畫
      // 浮島輕輕上下漂浮
      const bob = !(SCN && SCN.world && SCN.world.noBob);      // 落地的場景（有基座）不要上下漂浮
      city.hub.group.position.y = bob ? Math.sin(time * 0.55 + city.hub.phase) * 0.05 : 0;
      if (city.hub.rings[0]) { city.hub.rings[0].rotation.z = time * 0.8; city.hub.rings[1].rotation.z = -time * 0.55; }
      city.hub.coreMat.emissiveIntensity = 1.0 + Math.sin(time * 2.2) * 0.3;
      city.hub.tankObjs.forEach(o => {
        if (o.tick) { o.tick(dt, time); return; }          // 額度螢幕（場景包 hub.noTanks）
        o.cur += (o.target - o.cur) * Math.min(1, dt * 2.5);
        o.liquid.scale.y = Math.max(0.001, o.cur * 0.7);
        o.liqMat.emissiveIntensity = 0.7 + Math.sin(time * 3 + o.cur * 5) * 0.15;
      });
      linkMats.forEach(m => { m.uniforms.uTime.value = time; });
      for (const isl of city.islands.values()) {
        isl.group.position.y = bob ? Math.sin(time * 0.55 + isl.phase) * 0.06 : 0;
        isl.flag.rotation.y += (0.9 * Math.min(4.2, windMul)) * dt;
        isl.flag.position.y = (isl.flag.userData.baseY ?? (TOP + 1.42)) + Math.sin(time * 1.6 + isl.idx) * 0.04;
        for (const a of isl.apis.values()) {
          const ph = time + a.phase;
          let inten = 1.2, hs = 0.4;
          if (a.level === 'green') { inten = 1.3 + Math.sin(ph * 1.2) * 0.2; hs = 0.4 + Math.sin(ph * 1.2) * 0.03; }
          if (a.level === 'yellow') { const s = 0.5 + 0.5 * Math.sin(ph * 3); inten = 0.6 + s * 1.6; hs = 0.32 + s * 0.22; }
          if (a.level === 'red') {
            const on = Math.sin(ph * 9) > 0; inten = on ? 3.2 : 0.5; hs = on ? 0.7 : 0.36;
            const f = (time * 0.8 + a.phase) % 1;
            a.ring.scale.setScalar(1 + f * 1.5);
            a.ring.material.opacity = (1 - f) * 0.75;
          }
          a.beacon.material.emissiveIntensity = inten;
          a.halo.scale.setScalar(hs);
        }
      }
      dirty = true;
    }

    if (city?.billboard?.tick(performance.now())) dirty = true;
    if (!dirty) return;
    dirty = false;
    // 只有開光暈才走後製；光暈關閉時直接畫到畫面，省下 MSAA 渲染目標與全螢幕複製
    // （直接畫到畫面時，渲染器本身就會套用色調映射與 sRGB，結果和 OutputPass 一樣）
    // 靜置時重用陰影深度圖（約 6Hz），鏡頭移動或高畫質仍逐幀更新，大幅降低常駐 GPU 負擔。
    const nowMs = performance.now();
    const cacheShadow = presetName === 'balance' && !flight && nowMs - lastActive > 1200;
    renderer.shadowMap.autoUpdate = !cacheShadow;
    if (!cacheShadow || nowMs-lastShadow >= 160) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = nowMs;
    }
    if (!reduceMotion.matches) city?.arcade.tick(performance.now()*.00065);
    if (composer && ((bloomPass && bloomPass.enabled) || (gtaoPass && gtaoPass.enabled))) composer.render(); else renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    if (frame === 0) loading.classList.add('hide');
    autoQuality(frameGap, performance.now() - nowT);
    frame++;
    // 僅在標籤異動、鏡頭移動、待決策中或定期（每 45 幀）執行 declutter，大幅減少閒置時的同步版面重排
    if (labelsDirty || (camDirty && frame % 4 === 0) || (decisionSeen.size && frame % 8 === 0) || frame % 45 === 0) {
      declutter(); labelsDirty = false; camDirty = false; if (decisionSeen.size) renderDecisionDock();
    }
    if (perfOn && frame % 15 === 0) drawPerf();
  }

  // 小遊戲：開著的時候暫停島嶼渲染，遊戲自己用 canvas 畫，互不影響效能
  let gamesOpen = false;
  const games = window.createIslandGames
    ? window.createIslandGames({
      wrap, THREE,     // 3D 街機遊戲需要 THREE（見 games3d.js）
      onOpen: () => { gamesOpen = true; document.body.classList.add('playing-room'); wrap.querySelector('[data-act="games"]').classList.add('on'); },
      onClose: () => { window.islandSound?.scene(sceneId); gamesOpen = false; document.body.classList.remove('playing-room'); scheduleScene(); wrap.querySelector('[data-act="games"]').classList.remove('on'); dirty = true; }
    })
    : null;

  applyPreset(presetName);
  reduceMotion.addEventListener('change', () => { dirty = true; });
  life.onPick = u => select(u);
  let overrideMinute = null;
  window.__islandDebug = {
    camera, controls, life, THREE, renderer, scene,
    setDirty: () => { dirty = true; },
    skip: sec => { time += sec; dirty = true; },
    setTime: m => { overrideMinute = m; if (m != null) { minutes = m; applyTime(); } },
    setPreset: p => applyPreset(p)
  }; // 除錯用
  window.__islandActions = {
    applyScene: id => applyScene(id),
    getScene: () => sceneId,
    scenes: () => SCENE_IDS.map(id => ({ id, name: SCENES[id]?.name || '浮島', icon: SCENES[id]?.icon || '🏝️' })),
    select: s => select(s),
    overview: () => overview(),
    birdView: () => birdView(),
    applyPreset: p => applyPreset(p),
    filterProject: p => { if (life.setProjectFilter) { life.setProjectFilter(p); dirty = true; } }
  };

  // ---------- 開始 ----------
  { let saved = 'office'; try { saved = new URLSearchParams(location.search).get('scene') || localStorage.getItem('island-scene') || 'office'; } catch { /* 忽略 */ } applyScene(saved, { rebuild: false }); }
  applyTime();
  const first = window.__monitorsData;
  update(first ? first.list : []);
  window.addEventListener('monitors-data', e => update(e.detail.list || []));

  // ---------- AI 員工（web/agents.js 每 5 秒送一次） ----------
  const agentChip = document.createElement('button');
  agentChip.className = 'isl-agents';
  agentChip.title = '正在工作的 Claude Code／Codex／AGY 對話（點一下看清單）';
  agentChip.addEventListener('click', e => { e.stopPropagation(); select({ type: 'hub' }); });
  wrap.appendChild(agentChip);
  const projBar = document.createElement('div');
  projBar.className = 'isl-proj-bar';
  projBar.hidden = true;
  let projCycleIdx = 0;
  projBar.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button[data-proj]');
    if (!b || !life.setProjectFilter) return;
    const p = b.dataset.proj;
    const cur = life.getProjectFilter ? life.getProjectFilter() : '';
    if (!p) { life.setProjectFilter(''); }
    else if (cur !== p) { life.setProjectFilter(p); projCycleIdx = 0; }
    else { projCycleIdx++; }
    const nextCur = life.getProjectFilter ? life.getProjectFilter() : '';
    if (nextCur && life.agentsByProject) {
      const ids = life.agentsByProject(nextCur);
      if (ids.length) select({ type: 'agent', id: ids[projCycleIdx % ids.length] });
    } else if (selected && selected.type === 'agent') deselect();
    renderProjBar();
    dirty = true;
  });
  wrap.appendChild(projBar);
  function renderProjBar() {
    const list = Array.isArray(agentsMeta.agents) ? agentsMeta.agents : [];
    const counts = new Map();
    for (const a of list) if (a && a.project) counts.set(a.project, (counts.get(a.project) || 0) + 1);
    if (counts.size < 2) {
      projBar.hidden = true;
      if (life.getProjectFilter && life.getProjectFilter() && !counts.has(life.getProjectFilter())) life.setProjectFilter('');
      return;
    }
    const cur = life.getProjectFilter ? life.getProjectFilter() : '';
    projBar.hidden = false;
    projBar.innerHTML = `<button type="button" class="${!cur ? 'on' : ''}" data-proj="" title="顯示全部專案的 AI 員工">全部</button>`
      + [...counts.entries()].map(([p, n]) => `<button type="button" class="${cur === p ? 'on' : ''}" data-proj="${esc(p)}" title="點擊聚焦「${esc(p)}」的 AI 員工（再點切換下一位）">${esc(p)} <b>${n}</b></button>`).join('');
  }
  const decisionDock = document.createElement('div');
  decisionDock.className = 'isl-decision-dock';
  decisionDock.id = 'islDecisionDock';
  decisionDock.hidden = true;
  decisionDock.addEventListener('click', e => {
    e.stopPropagation();
    const loc = e.target.closest('button[data-dock-focus]');
    if (loc) { select({ type: 'agent', id: loc.dataset.dockFocus }); return; }
    const cls = e.target.closest('button[data-dock-dismiss]');
    if (cls) { dismissedDecisions.add(cls.dataset.dockDismiss); renderDecisionDock(); }
  });
  wrap.appendChild(decisionDock);
  const decisionSeen = new Map();   // 決策代號 → 第一次看到的時間
  function renderDecisionDock() {
    const list = Array.isArray(agentsMeta.agents) ? agentsMeta.agents : [];
    for (const id of decisionSeen.keys()) if (!list.some(a => a?.decision?.id === id)) decisionSeen.delete(id);
    for (const a of list) if (a?.decision && !decisionSeen.has(a.decision.id)) decisionSeen.set(a.decision.id, performance.now());
    if (decisionDock.contains(document.activeElement) && document.activeElement.matches('input')) return;   // 正在輸入時不收走
    // 平常直接在機器人頭上選；浮動卡是備援，機器人泡泡 1.5 秒後仍沒有位置顯示（鏡頭背後、空間不足）才出現
    const active = agentsMeta.demo ? [] : list.filter(a => a && a.decision && !dismissedDecisions.has(a.decision.id)
      && performance.now() - decisionSeen.get(a.decision.id) > 1500 && !(tickId && life.decisionShown(a.id))
      && !(selected && selected.type === 'agent' && selected.id === a.id && !card.hidden));
    if (!active.length) { decisionDock.hidden = true; decisionDock.innerHTML = ''; return; }
    const wantIds = active.map(a => a.decision.id).join(',');
    if (decisionDock.dataset.ids === wantIds && !decisionDock.hidden) {
      // 確認表單仍在浮動卡中（避免從詳情卡關閉後遺失掛載）
      for (const a of active) {
        const slot = decisionDock.querySelector(`[data-dock-slot="${CSS.escape(a.decision.id)}"]`);
        const f = questionForm(a);
        if (slot && f.parentElement !== slot) slot.appendChild(f);
      }
      return;
    }
    decisionDock.dataset.ids = wantIds;
    decisionDock.hidden = false;
    decisionDock.innerHTML = active.map(a => {
      const srcLabel = ({ claude: 'Claude', codex: 'Codex', agy: 'AGY' })[a.source] || String(a.source || 'AI').toUpperCase();
      return `<div class="dd-card">
        <div class="dd-top">
          <span class="dd-who"><b>${esc(srcLabel)}</b> · ${esc(a.project)}</span>
          <span class="dd-btns">
            <button type="button" data-dock-focus="${esc(a.id)}" title="將 3D 鏡頭對準這位 AI 機器人">📍 定位</button>
            <button type="button" data-dock-dismiss="${esc(a.decision.id)}" title="暫時收合浮動卡片（點機器人仍可回答）">✕</button>
          </span>
        </div>
        <div class="dd-slot" data-dock-slot="${esc(a.decision.id)}"></div>
      </div>`;
    }).join('');
    for (const a of active) {
      const slot = decisionDock.querySelector(`[data-dock-slot="${CSS.escape(a.decision.id)}"]`);
      if (slot) slot.appendChild(questionForm(a));
    }
  }
  function applyAgents(d) {
    agentsMeta = d || {};
    const list = Array.isArray(agentsMeta.agents) ? agentsMeta.agents : [];
    prune(list);
    for (const id of dismissedDecisions) if (!list.some(a => a.decision?.id === id)) dismissedDecisions.delete(id);
    life.setAgents(list);
    if (life.getProjectFilter && life.getProjectFilter()) life.setProjectFilter(life.getProjectFilter());
    renderProjBar();
    labelsDirty = true;
    const busy = list.filter(a => ['working', 'thinking'].includes(a.state)).length, waiting = list.filter(a => a.state === 'waiting').length;
    agentChip.innerHTML = list.length
      ? `AI 員工 <b>${list.length}</b>${busy ? ` · ${busy} 位工作中` : ''}${waiting ? ` · <em>${waiting} 位等你回應</em>` : ''}`
      : '目前沒有 AI 在工作';
    agentChip.classList.toggle('waiting', waiting > 0);
    if (selected && (selected.type === 'agent' || selected.type === 'hub' || selected.type === 'island')) refreshSelectionUI();
    renderDecisionDock();
    dirty = true;
  }
  if (window.__agentsData) applyAgents(window.__agentsData);
  window.addEventListener('agents-data', e => applyAgents(e.detail));
  overview(true);
  camInit = true;
  if (weather) {
    const syncWeatherNow = (lv, instant = false) => {
      if (!lv) return;
      const now = performance.now();
      weatherTarget = lv;
      weather.setLevel(lv, instant ? 0 : now);
      const rainy = window.IslandWeatherLogic?.isRainLevel
        ? window.IslandWeatherLogic.isRainLevel(lv)
        : ['drizzle', 'light', 'rain', 'heavy', 'storm', 'typhoon'].includes(lv);
      if (instant || rainy) {
        weather.setLevel(lv, (instant ? 0 : now) + 300);
        weather.tick(instant ? 2.2 : 0.8, nightNow, controls.target);
      }
      dirty = true;
      scheduleScene();
    };
    if (window.guanduWeather && window.guanduWeather !== 'clear') syncWeatherNow(window.guanduWeather, true);
    window.addEventListener('guandu-weather', e => syncWeatherNow(e.detail, frame < 3));
  }
  tick();
}

})();
