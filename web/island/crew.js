// =============================================================
//  監控島上的生活：每座島預設 3 位居民（PM / SA / RD，可自行增減）＋ 一台主機
//    - 居民：頭身比 1:2 的 Q 版人物，會在步道上隨意走動，依角色和島上狀況冒出抱怨
//    - 主機：島上有黃燈 → 震動＋冒煙；出現紅燈 → 著火
//  名字、台詞、什麼算「異常」都可以在 web/config.js 的 island 區塊修改；
//  在 3D 島上點人物也能直接改名（記在這台電腦的瀏覽器裡）
// =============================================================
window.createIslandLife = function (THREE, { CSS2DObject, TOP, ISLE = 1, camera, cfg, models, BGU }) {
  const C = (cfg && cfg.island) || {};
  const ROLES = ['PM', 'SA', 'RD', 'UX', 'UI', 'WM', 'MKT'];
  const ROLE_TITLE = {
    PM: '專案經理', SA: '系統分析師', RD: '研發工程師',
    UX: '使用者經驗設計師', UI: '介面設計師', WM: '網站管理員', MKT: '行銷企劃'
  };
  const ROLE_COLOR = {
    PM: '#db6a41', SA: '#3e7c8c', RD: '#6f7fb5',
    UX: '#8a6cb8', UI: '#c2568f', WM: '#4f8f5c', MKT: '#d19a2e'
  };
  const ABNORMAL = C.abnormalLevels || ['red'];

  const NAME_POOL = {
    PM: ['阿珮', '小晴', '美玲', '佳穎', '若彤', '雅婷', '思妤', '庭瑄'],
    SA: ['小森', '志豪', '宛臻', '冠宇', '書瑜', '柏翰', '怡君', '彥廷'],
    RD: ['阿杰', '小鹿', '建宏', '品妤', '俊廷', '子軒', '家豪', '詠晴'],
    UX: ['小魚', '宥萱', '哲瑋', '沛璇', '昱安', '語彤', '承恩', '欣妍'],
    UI: ['小葵', '芷涵', '允辰', '可昕', '睿軒', '映彤', '品叡', '羽嫻'],
    WM: ['阿豐', '世文', '慧君', '銘宏', '雅琪', '長諺', '秀娟', '明達'],
    MKT: ['小柔', '于婷', '凱翔', '宜蓁', '泓宇', '婉如', '力豪', '采蓉']
  };

  const LINES = Object.assign({
    PM: {
      calm: ['今天進度很順，晚上可以準時下班嗎？', '客戶又想加需求了…', '這週會議能不能少開兩場', '時程表我又改第三版了', '有人看到我的便利貼嗎？', '甘特圖拉一拉，好像又延了兩天', '這個需求下個版本再說，好嗎？', '站會不是說好十五分鐘嗎…', '風險清單又多一條了 📋', '誰把會議室訂到晚上七點？', '驗收標準先對齊一下再動工', '我只是來問一下進度，不是催喔', '老闆說這功能「應該很簡單吧」'],
      warn: ['{api} 有點怪怪的，誰先看一下？', '老闆剛剛在問 {sys} 的狀況…', '先別上線，等 {api} 穩定再說', '{api} 慢成這樣，要不要先通知客戶？', '我先把 {sys} 的風險寫進週報'],
      smoke: ['{api} 掛了！公告要不要先發？', '客戶電話打來了，怎麼回 😰', '這次的事後檢討我來排', '{api} 多久能修好？我要回報時程'],
      fire: ['🔥 主機著火了！先止血！', '全部人先停手，處理 {sys}！', '我去跟老闆報告…手在抖', '戰情室開起來，大家先進會議！']
    },
    SA: {
      calm: ['規格書寫好了，但好像沒人看', '這個欄位到底是誰加的？', '架構圖又要重畫了', '需求跟規格對不起來啊', '我先把流程圖整理一下', '這個例外情境沒人想過吧', '資料表正規化到第幾層了？', '介面規格第五版，應該是最後一版', '名詞定義先統一，不然會吵架', '時序圖畫到一半，箭頭打結了', '這個需求其實是兩個需求', '邊界條件我再補三個案例 📝'],
      warn: ['{api} 的回應時間變長了', '{api} 的錯誤碼跟文件寫的不一樣', '我早就說要加重試機制了', '{api} 偶爾失敗，是不是要加逾時設定？', '{sys} 的相依服務好像有點喘'],
      smoke: ['{api} 一直在逾時，是上游的問題嗎？', '我去翻一下 Log…', '這個依賴關係圖要更新了', '{api} 掛了，下游會連鎖影響誰？'],
      fire: ['🔥 我早就說要擴容了！', '{sys} 整個雪崩了…', '先切到備援！備援在哪？', '單點故障就是這樣來的啦 😭']
    },
    RD: {
      calm: ['在我電腦上是好的啊…', '咖啡沒了，debug 不下去', '誰在星期五部署的？', '這個 bug 不是我寫的！', 'PR 誰幫我 review 一下', '這段程式碼的註解寫「不要動」', '測試全綠，有點不安心', '合併衝突解了半小時 😵', '變數命名想了比寫程式還久', '這個技術債先記著，下次一定還', '重構完跑起來竟然更慢了', '估三天？我覺得要一週', '誰把我的分支 rebase 了？'],
      warn: ['{api} 怎麼又噴錯了 😩', '先加個 Log 看看…', '是不是快取又爆了？', '{api} 偶爾逾時，我去看連線池', '{sys} 的錯誤率在爬，好像是我那個改動'],
      smoke: ['{api} 回 500！我先 rollback', '主機在冒煙欸，正常嗎？', 'Log 呢？Log 在哪裡？', '{api} 的熱修補我五分鐘內推上去'],
      fire: ['🔥 主機著火了啦！！', '誰拿滅火器來！', '我只是改了一行設定…', '{sys} 全掛，先把昨天的版本退回去！']
    },
    UX: {
      calm: ['使用者根本不會點那裡啦', '這個流程要多三次點擊，太久了', '訪談逐字稿還沒整理完', '可用性測試找得到受測者嗎？', '這個錯誤訊息看不懂吧', '人物誌又多一個「忙碌的阿姨」', '旅程地圖貼滿整面牆了', '熱點圖顯示大家都在亂點 🤔', '問卷回收率只有一成…', '使用者說好用，但行為不是這樣', '這個表單欄位可以砍一半吧', 'A/B 測試結果，兩邊差不多欸'],
      warn: ['{api} 變慢了，轉圈圈會讓人想關掉', '{api} 失敗的時候畫面是一片空白耶', '要不要先加個友善的錯誤提示？', '{api} 卡住時，按鈕要不要先鎖起來？', '{sys} 慢到使用者開始狂按重新整理'],
      smoke: ['{api} 掛了，使用者只看到白畫面 😣', '先放個離線提示吧，別讓人一直等', '客服那邊已經收到抱怨了', '{api} 失敗的話，至少保留使用者填的資料'],
      fire: ['🔥 現在整個 {sys} 都不能用了…', '使用者會以為是自己手機壞掉', '至少給個「維護中」的畫面！', '這段體驗分數大概歸零了…']
    },
    UI: {
      calm: ['這個間距差 2px，我看得出來', '設計稿跟實作又不一樣了', '色票到底是哪一版？', '這個按鈕圓角不對啊', '深色模式還沒切圖完', '圖示要描邊還是實心？吵三天了', '字級規範又被偷改了', '元件庫更新，大家記得同步', '這張插圖改到第八版了 🎨', '對比度不夠，會被說看不清楚', '陰影太重了，像浮在半空中', '響應式斷點又多一個尺寸'],
      warn: ['{api} 慢的時候骨架屏會閃一下', '載入狀態的動畫是不是該調整？', '錯誤紅色跟品牌色撞到了', '{api} 偶爾失敗，提示條要放哪裡？', '{sys} 的狀態燈黃黃的，跟背景好不搭'],
      smoke: ['{api} 回不來，版面整個跑掉了', '空狀態的圖我先補上去', '紅色警告框現在滿版了…', '{api} 的資料缺一塊，卡片都歪了'],
      fire: ['🔥 {sys} 全紅，儀表板好刺眼', '先把警示動畫關掉，太晃了', '我來做一張維護中的圖', '整頁都是錯誤圖示，設計稿白做了']
    },
    WM: {
      calm: ['憑證還有 60 天到期', '備份排程昨天跑完了', '流量比上週多一成', '防火牆規則該整理了', '又有人在掃我們的通訊埠', '硬碟用量八成，該清了', '機房冷氣好冷，我需要外套', '修補程式今晚維護時段更新', '監控告警又被誰靜音了？', '密碼到期提醒寄出去了 🔑', '這台老主機開機要十分鐘', '還原演練做完，資料都在', '網路線整理完，機櫃終於能看了'],
      warn: ['{api} 的回應時間拉高了，我在看', '{sys} 的連線數有點不尋常', '先把監控頻率調密一點', '{api} 的 CPU 衝到九成了', '{sys} 的記憶體一直往上爬'],
      smoke: ['{api} 逾時，我去看一下負載', '主機在冒煙，我先擴一台機器', '要不要先把流量導到備援？', '{api} 的服務我先重啟看看'],
      fire: ['🔥 {sys} 整組掛了，我在重開！', '備援也撐不住，先限流！', '我已經通知機房了', '值班手機一直響，停不下來 📟']
    },
    MKT: {
      calm: ['這波活動的轉換率還不錯', '文案再改一次就好…真的', '素材什麼時候能給我？', '社群貼文排程排到下週了', '廣告預算又被砍了', '這個標語念起來很順吧？', '粉絲留言問什麼時候有優惠', '電子報開信率又掉了一點', '主管要「有梗但不要太有梗」', 'KOL 合作報價嚇到我了 😳', '節日檔期又要開始想主題', '競品活動好像比我們早一步', '成效報表做完，數字很漂亮'],
      warn: ['{api} 怪怪的，活動頁撐得住嗎？', '等下要發推播，{sys} 沒問題吧？', '要不要先暫停投放？', '{api} 變慢，結帳頁的跳出率在升', '{sys} 不穩的話，直播要延後嗎？'],
      smoke: ['{api} 掛了，活動頁進不去 😱', '我先把廣告暫停，別再導流進來', '社群上已經有人在問了', '{api} 異常，優惠碼兌換不了'],
      fire: ['🔥 {sys} 全掛，檔期要賠多少…', '推播先全部停掉！', '我來擬道歉文，誰幫我看', '補償方案要給折扣還是點數？']
    }
  }, C.lines || {});

  // ---------- 場景包（咖啡廳、辦公室…）：換台詞、職稱、主機外觀、AI 員工外型 ----------
  let SCN = null, SCN_H = null;
  // 把群組裡不會單獨動的不透明零件併成一個網格（顏色寫進頂點），十幾次繪製變一次
  const bakedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.14 });
  bakedMat.userData.shared = true;
  function bakeStatic(root, keep) {
    if (!BGU) return;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), skip = new Set(keep.filter(Boolean)), parts = [], geos = [];
    root.traverse(o => {
      for (let x = o; x && x !== root; x = x.parent) if (skip.has(x)) return;
      const m = o.material;
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length || !o.visible || Array.isArray(m) || !m.isMeshStandardMaterial || m.map || m.transparent || m.vertexColors) return;
      if (m.emissiveIntensity > 0 && m.emissive.r + m.emissive.g + m.emissive.b > 0.03) return;
      parts.push(o);
    });
    if (parts.length < 2) return;
    for (const o of parts) {
      const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), g = new THREE.BufferGeometry();
      g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal);
      g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
      const n = g.attributes.position.count, c = new Float32Array(n * 3), { r, g: gr, b } = o.material.color;
      for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gr; c[i * 3 + 2] = b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); geos.push(g);
    }
    const merged = BGU.mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, bakedMat);
    mesh.castShadow = parts.some(o => o.castShadow); mesh.receiveShadow = true; mesh.userData.noInstance = true;
    parts.forEach(o => o.removeFromParent());
    root.add(mesh);
  }
  const linesFor = role => {
    const base = LINES[role], over = SCN && SCN.crew && SCN.crew.lines && SCN.crew.lines[role];
    return over ? { ...base, ...over } : base;
  };
  const titleOf = role => (SCN && SCN.crew && SCN.crew.titles && SCN.crew.titles[role]) || ROLE_TITLE[role];
  const islandWord = () => (SCN && SCN.terms && SCN.terms.system) || '島';
  const hubWord = () => (SCN && SCN.terms && SCN.terms.hub) || 'AI監控中心';

  // 固定種子亂數（和 island.js 同一套，這裡自己留一份）
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const hashStr = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

  // ---------- 共用幾何與材質（標記 shared，重建島時不會被釋放） ----------
  const shared = o => { o.userData.shared = true; return o; };
  const geoCache = {}, matCache = {};
  const geo = (key, make) => geoCache[key] || (geoCache[key] = shared(make()));
  const mat = (color, extra = {}) => {
    const key = color + JSON.stringify(extra);
    return matCache[key] || (matCache[key] = shared(new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...extra })));
  };
  // 柔和漸層接觸陰影貼圖：取代原本硬邊黑圓片，讓人物與機器人真實貼合地面
  const softShadowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(8, 12, 22, 0.56)');
    gr.addColorStop(0.5, 'rgba(8, 12, 22, 0.24)');
    gr.addColorStop(1, 'rgba(8, 12, 22, 0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return shared(t);
  })();
  const softShadowMat = shared(new THREE.MeshBasicMaterial({ map: softShadowTex, transparent: true, depthWrite: false }));

  const SPH = geo('sph', () => new THREE.SphereGeometry(1, 24, 16));
  const SPH_LO = geo('sphlo', () => new THREE.SphereGeometry(1, 12, 8));
  const BOX = geo('box', () => new THREE.BoxGeometry(1, 1, 1));

  // ---------- 天氣：雷雨時居民撐傘、出來走路（規則在 weather.js 的 IslandWeatherLogic，可獨立測試） ----------
  const WL = window.IslandWeatherLogic || { wantUmbrella: () => false, rainWalkMode: (w, m) => m, applyUmbrellas() {} };
  let weather = { storm: false, outdoor: true };
  // 傘：半球傘面（角色代表色）＋傘柄，舉在頭上。幾何共用，只有傘面材質是每把自己的
  function makeUmbrella(c) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: ROLE_COLOR[c.role] || '#db6a41', roughness: 0.7, side: THREE.DoubleSide });
    const canopy = new THREE.Mesh(geo('umbrella-canopy', () => new THREE.SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat);
    const pole = new THREE.Mesh(geo('umbrella-pole', () => new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6)),
      geo('umbrella-pole-mat', () => new THREE.MeshStandardMaterial({ color: '#3a3a44', roughness: 0.6 })));
    canopy.position.y = 0.165; pole.position.y = 0.085;
    g.add(canopy, pole);
    g.position.set(0.04, (c.gender && MODEL_H[c.gender]) || 0.45, 0);
    g.rotation.z = 0.1;
    c.root.add(g);
    return { removeFromParent: () => g.removeFromParent(), dispose: () => mat.dispose() };
  }
  const CYL = geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 18));
  const capsule = (r, len) => geo(`cap${r}_${len}`, () => new THREE.CapsuleGeometry(r, len, 6, 14));
  const torus = (r, t, arc = Math.PI * 2) => geo(`tor${r}_${t}_${arc}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc));
  const cap = (r, phi) => geo(`hc${r}_${phi}`, () => new THREE.SphereGeometry(r, 26, 16, 0, Math.PI * 2, 0, Math.PI * phi));

  function mesh(g, m, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], shadow = true) {
    const o = new THREE.Mesh(g, m);
    o.position.set(...p); o.scale.set(...s); o.rotation.set(...r);
    o.castShadow = shadow;
    return o;
  }

  // ---------- 給場景包用的零件（主機、AI 員工外型） ----------
  // 螢幕臉：依狀態畫不同表情，同樣的組合只畫一次（共用貼圖）。eyes：'round' 圓眼、'arc' 笑眼、'square' 方塊眼
  const faceCache = new Map();
  function faceTexture(bg, fg, state, eyes = 'round') {
    const key = [bg, fg, state, eyes].join('|');
    if (faceCache.has(key)) return faceCache.get(key);
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 128, 64);
    g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = 6; g.lineCap = 'round';
    const eye = (x, y, open = 1) => {
      if (eyes === 'arc') { g.beginPath(); g.arc(x, y + 5, 11, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      else if (eyes === 'square') g.fillRect(x - 9, y - 9 * open, 18, 18 * open);
      else { g.beginPath(); g.ellipse(x, y, 9, 9 * open, 0, 0, Math.PI * 2); g.fill(); }
    };
    if (state === 'waiting') {                                   // 等你批准：大問號
      g.font = 'bold 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 34);
    } else if (state === 'thinking') {                           // 思考：眼睛瞇一點＋三個點
      eye(40, 26, 0.55); eye(88, 26, 0.55);
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(46 + i * 18, 50, 4, 0, Math.PI * 2); g.fill(); }
    } else if (state === 'idle' || state === 'gone') {           // 休息：閉眼＋ z
      g.beginPath(); g.moveTo(30, 30); g.lineTo(50, 30); g.moveTo(78, 30); g.lineTo(98, 30); g.stroke();
      g.font = 'bold 22px sans-serif'; g.textAlign = 'left'; g.fillText('z z', 92, 18);
    } else {                                                     // 工作中：精神的眼睛＋小嘴
      eye(40, 26); eye(88, 26);
      g.beginPath(); g.arc(64, 44, 9, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    shared(t); faceCache.set(key, t);
    return t;
  }
  const scnHelpers = () => ({ THREE, mat, mesh, geo, shared, SPH, SPH_LO, BOX, CYL, capsule, torus, cap, faceTexture, mulberry32, hashStr, H: SCN_H });

  const SKINS = ['#ffd9b8', '#f6c9a4', '#eab48b', '#ffe3c8', '#d9a07a'];
  const HAIRS = ['#4a3226', '#2d2422', '#7a4b2f', '#a0623a', '#3b3550', '#c98a4b'];

  // ---------- 上傳的 3D 人物模型，載入失敗時改用下面的內建 Q 版人物 ----------
  //   男人、女人：各一個帶骨架的模型（都是單一網格＋單一貼圖），共用 walk / idle / run 動畫
  //   男孩、女孩：用同一個模型調整骨架比例做出來的（頭放大、手腳縮短、整體變矮），
  //              所以精細度和大人完全一樣，也不用多下載任何檔案
  const MODEL_H = { boy: 0.48, girl: 0.465, kid: 0.335, kidgirl: 0.325 };     // 在島上的身高
  const GENDERS = ['boy', 'girl', 'kid', 'kidgirl'];
  const GENDER_TEXT = { boy: '男人', girl: '女人', kid: '男孩', kidgirl: '女孩' };
  const GENDER_ICON = { boy: '👨', girl: '👩', kid: '👦', kidgirl: '👧' };
  const BASE_OF = { boy: 'boy', girl: 'girl', kid: 'boy', kidgirl: 'girl' };  // 用哪個模型當底
  const ADULTS = ['boy', 'girl'];

  // 骨架比例。每根骨頭等比縮放（不會歪斜），子骨頭會跟著一起縮放。
  //   女人：原模型是寫實的八頭身，和 Q 版的男人站在一起頭會小到看不清臉，所以把頭放大、腿收短，拉到同一種畫風
  //   小孩：頭更大、手腳更短
  const HEAD = /^(Head|headx)$/, NECK = /^(Neck|neckx)$/, THIGH = /^((Left|Right)UpLeg|thigh_stretch[lr])$/,
    ARM = /^((Left|Right)Arm|arm_stretch[lr])$/, HAND = /^((Left|Right)Hand|hand[lr])$/, FOOT = /^((Left|Right)Foot|foot[lr])$/;
  const SHAPES = {
    girl:    [[HEAD, 1.5], [THIGH, 0.8], [FOOT, 1.12]],
    kid:     [[HEAD, 1.42], [NECK, 0.9], [THIGH, 0.8], [ARM, 0.86], [HAND, 1.12]],
    kidgirl: [[HEAD, 1.95], [NECK, 0.9], [THIGH, 0.62], [ARM, 0.8], [HAND, 1.15], [FOOT, 1.25]]
  };
  const boneKey = name => name.replace(/^mixamorig:?/, '');
  function applyShape(root, gender) {
    const shape = SHAPES[gender];
    if (!shape) return;
    root.traverse(o => {
      if (!o.isBone) return;
      const hit = shape.find(([re]) => re.test(boneKey(o.name)));
      if (hit) o.scale.setScalar(hit[1]);
    });
  }

  // 原始動畫帶有往前走的位移，去掉它讓人物原地踏步，位置由程式控制
  function inPlace(clip) {
    const t = clip.tracks.find(tr => /Hips\.position$/.test(tr.name));
    if (t) {
      const v = t.values, n = t.times.length, T = t.times[n - 1] || 1;
      let axis = 0, best = 0;
      for (let a = 0; a < 3; a++) { const d = Math.abs(v[(n - 1) * 3 + a] - v[a]); if (d > best) { best = d; axis = a; } }
      const drift = v[(n - 1) * 3 + axis] - v[axis];
      for (let i = 0; i < n; i++) v[i * 3 + axis] -= drift * (t.times[i] / T);
    }
    return clip;
  }

  function prepModel(m, gender) {
    if (!m) return null;
    // 動畫裡的縮放軌道全是常數 1，拿掉才不會每一幀把小孩的骨架比例蓋回去
    for (const a of m.animations || []) a.tracks = a.tracks.filter(tr => !/\.scale$/.test(tr.name));
    const clips = Object.fromEntries((m.animations || []).map(a => [a.name, inPlace(a)]));
    const probe = m.clone(m.scene);
    applyShape(probe, gender);
    if (clips.idle) { const mx = new THREE.AnimationMixer(probe); mx.clipAction(clips.idle).play(); mx.update(0.01); }
    probe.updateMatrixWorld(true);
    const box = new THREE.Box3();
    let rigged = false;
    probe.traverse(o => {
      if (o.isSkinnedMesh) { rigged = true; o.computeBoundingBox(); box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
      else if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
    });
    const h = Math.max(0.01, box.max.y - box.min.y);
    const kid = BASE_OF[gender] !== gender;
    return { src: m, clips, rigged, scale: MODEL_H[gender] / h, footY: box.min.y, walkSpeed: kid ? 0.3 : 0.38 };   // 小孩腿短，步伐要快一點才不會滑步
  }

  const MODELS = Object.fromEntries(GENDERS.map(g => [g, prepModel(models && models[BASE_OF[g]], g)]));
  const availableGenders = GENDERS.filter(g => MODELS[g]);
  const hasModel = availableGenders.length > 0;

  // ---------- 依角色換衣服顏色 ----------
  // 每個角色一種色：PM 珊瑚橘、SA 鼠尾草綠、RD 靛紫
  const TINT = {
    PM: { hue: 0.03, sat: 1.55, val: 1.0, solid: [0.045, 0.62, 0.62] },   // 珊瑚橘
    SA: { hue: 0.42, sat: 0.90, val: 0.95, solid: [0.45, 0.45, 0.52] },   // 鼠尾草綠
    RD: { hue: 0.72, sat: 0.85, val: 0.80, solid: [0.70, 0.42, 0.55] },   // 靛紫
    UX: { hue: 0.78, sat: 1.00, val: 0.90, solid: [0.74, 0.40, 0.72] },   // 薰衣草紫
    UI: { hue: 0.92, sat: 1.20, val: 0.95, solid: [0.90, 0.55, 0.76] },   // 玫瑰粉
    WM: { hue: 0.36, sat: 0.80, val: 0.85, solid: [0.34, 0.45, 0.56] },   // 森林綠
    MKT: { hue: 0.12, sat: 1.30, val: 1.05, solid: [0.11, 0.70, 0.82] }   // 琥珀黃
  };
  const TINT_FALLBACK = TINT.RD;   // 自訂角色沒有配色時不要讓整座島建不起來
  const HAIR_VARIANTS = [[0, 1, 1], [0, 0.7, 0.55], [0.015, 0.9, 1.25], [-0.012, 0.95, 0.85], [0, 0.35, 0.35]]; // 原色、深棕、淺棕、紅棕、黑

  // 哪一塊要換成角色顏色（兩個模型的衣服不一樣，所以分開設定）
  //   mode 1 = 換色相：原本就是藍色的布料，換成角色色
  //   mode 2 = 上色  ：原本是灰色的布料，保留明暗、改成角色色
  //   mode 0 = 不動  ：皮膚、臉、褲子、鞋子
  const GIRL_RULES = {
    hat:  { mode: 1, range: [0.46, 0.68, 1.5], amt: 1.0 },   // 貝雷帽（藍）→ 換成角色色
    top:  { mode: 2, amt: 0.62 },                            // 灰毛衣 → 上色
    bag:  { mode: 2, amt: 0.30 },                            // 後背包 → 淡淡帶一點色
    hair: { mode: 0, hair: true }                            // 頭髮 → 隨機髮色
  };
  // 男生整個模型只有一張貼圖，牛仔外套的色相約 0.56，頭髮也在同一張上
  const BOY_RULE = { mode: 1, range: [0.525, 0.70, 1.5], amt: 1.0, hair: true };
  // 女性模型已合成單一圖集，部位改由頂點上的 _PART 編號判斷（見著色器裡的 CREW_ATLAS）
  const ATLAS_RULE = { mode: 0, hair: true, atlas: true };
  const texRule = (matName, gender) =>
    BASE_OF[gender] === 'boy' ? BOY_RULE : matName === 'crew_f_atlas' ? ATLAS_RULE : (GIRL_RULES[matName] || { mode: 0 });

  function tintMaterial(base, role, rnd, gender) {
    const m = base.clone();
    const t = TINT[role] || TINT_FALLBACK;
    const rule = texRule(base.name, gender);
    const uJacket = { value: new THREE.Vector3(t.hue, t.sat, t.val) };
    const uSolid = { value: new THREE.Vector3(...t.solid) };
    const uHair = { value: new THREE.Vector3(...(rule.hair ? HAIR_VARIANTS[Math.floor(rnd() * HAIR_VARIANTS.length)] : [0, 1, 1])) };
    const uRange = { value: new THREE.Vector3(...(rule.range || [9, 9, 0])) };
    const uMode = { value: new THREE.Vector2(rule.mode, rule.amt == null ? 1 : rule.amt) };
    if (rule.atlas) m.defines = { ...(m.defines || {}), CREW_ATLAS: '' };
    m.onBeforeCompile = sh => {
      sh.uniforms.uJacket = uJacket; sh.uniforms.uHair = uHair;
      sh.uniforms.uRange = uRange; sh.uniforms.uMode = uMode; sh.uniforms.uSolid = uSolid;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          #ifdef CREW_ATLAS
            attribute float _part; varying float vPart;
          #endif`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef CREW_ATLAS
            vPart = _part;
          #endif`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uJacket; uniform vec3 uHair; uniform vec3 uRange; uniform vec3 uSolid; uniform vec2 uMode;
          #ifdef CREW_ATLAS
            varying float vPart;
          #endif
          vec3 crewRgb2hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
            vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); float e=1.0e-10;
            return vec3(abs(q.z+(q.w-q.y)/(6.*d+e)), d/(q.x+e), q.x); }
          vec3 crewHsv2rgb(vec3 c){ vec4 K=vec4(1.,2./3.,1./3.,3.); vec3 p=abs(fract(c.xxx+K.xyz)*6.-K.www);
            return c.z*mix(K.xxx,clamp(p-K.xxx,0.,1.),c.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec3 hsv = crewRgb2hsv(diffuseColor.rgb);
            float cMode = uMode.x, cAmt = uMode.y, cHair = 1., cLift = 0., cAllHair = 0.; vec3 cRange = uRange;
            #ifdef CREW_ATLAS
              // 單一圖集：依部位編號決定怎麼換色（1 帽子換色相、2 上衣與 3 包包染色、4 頭髮）
              float part = floor(vPart + .5);
              cMode = 0.; cAmt = 1.; cHair = 0.; cRange = vec3(9., 9., 0.);
              if (part == 1.) { cMode = 1.; cRange = vec3(.46, .68, 1.5); }
              else if (part == 2.) { cMode = 2.; cAmt = .9; cLift = .75; }     // 上衣原本是深灰，直接染會很暗，先把明度拉起來
              else if (part == 3.) { cMode = 2.; cAmt = .30; }
              else if (part == 4.) { cHair = 1.; cAllHair = 1.; }
            #endif
            if (cMode > 1.5) {
              // 灰色布料上色：保留原本的明暗，換成角色色
              float grey = 1. - smoothstep(.10, .26, hsv.y);
              float tv = mix(hsv.z, sqrt(hsv.z), cLift) * (.65 + uSolid.z * .55 + cLift * .25);
              vec3 tinted = crewHsv2rgb(vec3(uSolid.x, uSolid.y, clamp(tv, 0., 1.)));
              diffuseColor.rgb = mix(diffuseColor.rgb, tinted, grey * cAmt);
            } else if (cMode > 0.5) {
              // 藍色布料換色相
              float blue = smoothstep(cRange.x, cRange.x + .035, hsv.x) * (1. - smoothstep(cRange.y - .05, cRange.y, hsv.x))
                         * smoothstep(.18, .32, hsv.y) * (1. - smoothstep(cRange.z, cRange.z + .1, hsv.z));
              vec3 jt = crewHsv2rgb(vec3(uJacket.x, clamp(hsv.y * uJacket.y, 0., 1.), clamp(hsv.z * uJacket.z, 0., 1.)));
              diffuseColor.rgb = mix(diffuseColor.rgb, jt, blue * cAmt);
            }
            // 頭髮換色（只有包含頭髮的貼圖才會啟用）
            if (cHair > .5 && (uHair.x != 0. || uHair.y != 1. || uHair.z != 1.)) {
              float hair = max(cAllHair, smoothstep(.45, .62, hsv.y) * (1. - smoothstep(.32, .5, hsv.z)) * (1. - smoothstep(.09, .13, hsv.x)));
              // 整塊都是頭髮的部位（女性模型）髮色本來就淺，飽和度降太多會變成灰白頭髮，所以降幅減半
              float hs = mix(uHair.y, mix(1., uHair.y, .45), cAllHair);
              vec3 ht = crewHsv2rgb(vec3(fract(hsv.x + uHair.x + 1.), clamp(hsv.y * hs, 0., 1.), clamp(hsv.z * uHair.z, 0., 1.)));
              diffuseColor.rgb = mix(diffuseColor.rgb, ht, hair);
            }
          }`)
        // 次世代電影雙色輪廓光（Vice City 冷青陰影邊緣＋暖金頂光補光）＋柔化肌膚暖感
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            vec3 viewDir = normalize(vViewPosition);
            float ndv = clamp(dot(viewDir, normal), 0., 1.);
            float crewRim = pow(1. - ndv, 2.35);
            float specLift = pow(clamp(dot(reflect(-viewDir, normal), normalize(vec3(.45, .85, .35))), 0., 1.), 14.) * .14;
            vec3 coolRim = vec3(.32, .88, 1.);
            vec3 warmRim = vec3(1., .84, .66);
            vec3 rimCol = mix(coolRim, warmRim, clamp(normal.x * .35 + normal.y * .45 + .5, 0., 1.));
            totalEmissiveRadiance += diffuseColor.rgb * .16 + rimCol * crewRim * .34 + vec3(1., .95, .9) * specLift;
          }`);
    };
    m.customProgramCacheKey = () => 'crew-tint-v7' + (rule.atlas ? '-atlas' : '');
    return m;
  }

  // 角色配件，掛在骨架上（大小以模型身高為準）
  function accessory(role) {
    const g = new THREE.Group();
    if (role === 'PM') {        // 平板
      g.add(mesh(BOX, mat('#2b2f3a', { roughness: 0.3 }), [0, 0, 0], [0.2, 0.28, 0.025]));
      g.add(mesh(BOX, mat('#9fd6e8', { emissive: '#4aa3c7', emissiveIntensity: 0.6, roughness: 0.15 }), [0, 0, 0.014], [0.17, 0.24, 0.004], [0, 0, 0], false));
    } else if (role === 'SA') { // 筆記本
      g.add(mesh(BOX, mat('#fff5e1'), [0, 0, 0], [0.2, 0.26, 0.04]));
      g.add(mesh(BOX, mat(ROLE_COLOR.SA), [0, 0, 0.022], [0.21, 0.27, 0.006]));
      g.add(mesh(BOX, mat('#fcea8b'), [0, 0.06, 0.026], [0.1, 0.04, 0.003]));
    } else {                    // 咖啡杯
      g.add(mesh(CYL, mat('#fff8f0', { roughness: 0.35 }), [0, 0, 0], [0.06, 0.12, 0.06]));
      g.add(mesh(CYL, mat('#6b3e26', { roughness: 0.2 }), [0, 0.058, 0], [0.052, 0.006, 0.052]));
      g.add(mesh(torus(0.035, 0.01), mat('#fff8f0'), [0.068, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]));
      g.add(mesh(BOX, mat('#db6a41'), [0, 0, 0.061], [0.045, 0.04, 0.004]));
    }
    return g;
  }

  // 依性別建立（或更換）人物的 3D 模型，掛在 c.body 底下
  function buildVisual(c) {
    const info = MODELS[c.gender] || MODELS[availableGenders[0]];
    if (c.inner) {                                   // 換性別時先清掉舊的
      c.body.remove(c.inner);
      c.inner.traverse(releaseCharacter); // 貼圖共用，不釋放
    }
    const inst = info.src.clone(info.src.scene);
    applyShape(inst, c.gender);                      // 小孩：調整骨架比例
    inst.scale.setScalar(info.scale);
    inst.position.y = -info.footY * info.scale;
    c.body.add(inst);
    const rnd = mulberry32(hashStr(c.sys + c.role + c.gender));
    const bones = {};
    inst.traverse(o => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.material = tintMaterial(o.material, c.role, rnd, c.gender);
        // 島民不投影：人很小，陰影幾乎看不見，但每個子網格都會讓陰影階段多一次繪製呼叫
        o.castShadow = false; o.receiveShadow = false;
        // 原本關掉視錐剔除（怕骨架動畫超出包圍盒），結果是不管在不在畫面內都照畫。
        // 正確做法是給一顆夠大的包圍球，讓剔除能正常運作。
        o.frustumCulled = true;
        if (o.geometry) {
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          if (o.geometry.boundingSphere) o.geometry.boundingSphere.radius =
            Math.max(o.geometry.boundingSphere.radius, 1.2);
        }
      }
      if (o.isBone) bones[boneKey(o.name)] = o;
    });
    // 配件掛在手骨上（女生是抱胸的靜態模型、沒有手骨，所以不給配件）
    const hand = bones[c.role === 'RD' ? 'RightHand' : 'LeftHand'];
    if (hand) {
      inst.updateMatrixWorld(true);
      const acc = accessory(c.role);
      const ws = new THREE.Vector3(); hand.getWorldScale(ws);
      const k = info.scale / ws.x;                 // 模型單位 → 手骨的區域單位
      acc.scale.setScalar(k);
      acc.position.set(0, 0.09 * k, (c.role === 'RD' ? 0.03 : 0.05) * k);
      acc.rotation.set(c.role === 'RD' ? 0 : -0.3, 0, 0);
      hand.add(acc);
    }
    c.inner = inst;
    c.info = info;
    c.rigged = info.rigged && !!info.clips.walk;
    c.mixer = null; c.actions = {}; c.cur = 'idle';
    if (c.rigged) {
      c.mixer = new THREE.AnimationMixer(inst);
      for (const [k, clip] of Object.entries(info.clips)) c.actions[k] = c.mixer.clipAction(clip);
      if (c.actions.idle) { c.actions.idle.play(); c.actions.idle.time = rnd() * 9; }
    }
    if (c.sayObj) c.sayObj.position.set(0, MODEL_H[c.gender] + 0.14, 0);
    if (c.emoteObj) c.emoteObj.position.set(0.09, MODEL_H[c.gender] + 0.04, 0);
  }

  function makeModelChar(role, gender, sys) {
    const root = new THREE.Group();
    const shadowDisc = new THREE.Mesh(geo('shadow-quad', () => new THREE.PlaneGeometry(0.24, 0.24).rotateX(-Math.PI / 2)), softShadowMat);
    shadowDisc.position.y = 0.004;
    root.add(shadowDisc);
    const roleRingMat = new THREE.MeshBasicMaterial({ color: ROLE_COLOR[role] || '#db6a41', transparent: true, opacity: 0.38, depthWrite: false });
    const roleRing = new THREE.Mesh(geo('crew-ring', () => new THREE.RingGeometry(0.085, 0.105, 24).rotateX(-Math.PI / 2)), roleRingMat);
    roleRing.position.y = 0.006;
    root.add(roleRing);
    const body = new THREE.Group();
    root.add(body);
    const hit = new THREE.Mesh(BOX, shared(new THREE.MeshBasicMaterial({ visible: false })));
    hit.scale.set(0.24, 0.55, 0.24); hit.position.y = 0.26;
    root.add(hit);
    const c = { root, body, model: true, gender, role, sys, hit, roleRingMat, cur: 'idle' };
    buildVisual(c);
    return c;
  }

  function makeChar(role, rnd, gender, sys) {
    return hasModel ? makeModelChar(role, gender, sys) : makeToyChar(role, rnd);
  }

  // 內建 Q 版人物（模型載入失敗時使用）
  function makeToyChar(role, rnd) {
    const skin = SKINS[Math.floor(rnd() * SKINS.length)];
    const hair = HAIRS[Math.floor(rnd() * HAIRS.length)];
    const outfit = { PM: '#e07a52', SA: '#4f97a3', RD: '#45507a' }[role];
    const pants = { PM: '#3d3a4a', SA: '#6b5a4a', RD: '#2f3445' }[role];
    const shoes = { PM: '#7a2e1f', SA: '#4a3a2c', RD: '#f2f2f2' }[role];
    const mSkin = mat(skin), mHair = mat(hair, { roughness: 0.5 }), mOut = mat(outfit), mPants = mat(pants), mShoe = mat(shoes, { roughness: 0.45 });
    const mInk = mat('#1d1a1f', { roughness: 0.3 }), mWhite = mat('#ffffff', { roughness: 0.3 });
    const mBlush = mat('#ff9aa8', { transparent: true, opacity: 0.7, roughness: 0.8 });

    const root = new THREE.Group();
    const shadowDisc = new THREE.Mesh(geo('shadow-quad', () => new THREE.PlaneGeometry(0.22, 0.22).rotateX(-Math.PI / 2)), softShadowMat);
    shadowDisc.position.y = 0.004;
    root.add(shadowDisc);
    const body = new THREE.Group();
    root.add(body);

    // 腿＋鞋（以髖部為軸擺動）
    const legs = [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.027, 0.125, 0);
      pivot.add(mesh(capsule(0.022, 0.062), mPants, [0, -0.055, 0]));
      pivot.add(mesh(SPH, mShoe, [0, -0.108, 0.01], [0.031, 0.021, 0.044]));
      body.add(pivot);
      return pivot;
    });

    // 身體
    body.add(mesh(capsule(0.058, 0.078), mOut, [0, 0.195, 0], [1, 1, 0.86]));
    body.add(mesh(SPH, mOut, [0, 0.118, 0], [0.06, 0.03, 0.052])); // 下擺圓潤一點
    const neck = mesh(CYL, mSkin, [0, 0.287, 0], [0.022, 0.03, 0.022]);
    body.add(neck);

    // 角色服裝細節
    if (role === 'PM') {
      body.add(mesh(BOX, mat('#fff8f0'), [0, 0.262, 0.044], [0.032, 0.032, 0.008], [0.1, 0, Math.PI / 4])); // V 領襯衫
      for (const s of [-1, 1]) body.add(mesh(CYL, mat('#3b4a6b'), [s * 0.011, 0.228, 0.052], [0.0025, 0.07, 0.0025], [0.12, 0, -s * 0.26])); // 識別證掛繩
      body.add(mesh(BOX, mWhite, [0, 0.17, 0.052], [0.026, 0.034, 0.006])); // 識別證
      body.add(mesh(BOX, mat(ROLE_COLOR.PM), [0, 0.18, 0.0555], [0.026, 0.008, 0.002]));
    } else if (role === 'SA') {
      body.add(mesh(torus(0.032, 0.008), mat('#ffffff'), [0, 0.272, 0.004], [1, 1, 0.6], [Math.PI / 2, 0, 0])); // 襯衫領
      for (let i = 0; i < 3; i++) body.add(mesh(SPH_LO, mat('#f6e7c8'), [0, 0.22 - i * 0.035, 0.05], [0.006, 0.006, 0.004])); // 鈕扣
    } else {
      body.add(mesh(torus(0.04, 0.017), mOut, [0, 0.27, -0.028], [1, 1, 0.8], [Math.PI / 2.4, 0, 0])); // 帽兜
      body.add(mesh(BOX, mat('#56628f'), [0, 0.15, 0.048], [0.07, 0.035, 0.008])); // 口袋
      for (const x of [-0.012, 0.012]) body.add(mesh(CYL, mWhite, [x, 0.23, 0.05], [0.0022, 0.035, 0.0022])); // 抽繩
    }

    // 手臂（以肩膀為軸）
    const arms = [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.067, 0.258, 0);
      pivot.rotation.z = side * 0.18;
      pivot.add(mesh(capsule(0.019, 0.062), mOut, [0, -0.045, 0]));
      pivot.add(mesh(SPH, mSkin, [0, -0.095, 0.004], [0.021, 0.021, 0.021]));
      body.add(pivot);
      return pivot;
    });
    // 手上的東西
    if (role === 'PM') {
      const tab = new THREE.Group();
      tab.add(mesh(geo('rb', () => new THREE.BoxGeometry(1, 1, 1)), mat('#2b2f3a', { roughness: 0.3 }), [0, 0, 0], [0.058, 0.078, 0.008]));
      tab.add(mesh(BOX, mat('#9fd6e8', { emissive: '#4aa3c7', emissiveIntensity: 0.35, roughness: 0.2 }), [0, 0, 0.0045], [0.05, 0.068, 0.001]));
      tab.position.set(0.012, -0.1, 0.03); tab.rotation.set(-0.5, 0.3, 0);
      arms[0].add(tab);
    } else if (role === 'SA') {
      const nb = new THREE.Group();
      nb.add(mesh(BOX, mat('#fff5e1'), [0, 0, 0], [0.06, 0.078, 0.013]));
      nb.add(mesh(BOX, mat(ROLE_COLOR.SA), [0, 0, 0.007], [0.062, 0.08, 0.002]));
      nb.add(mesh(BOX, mat('#fcea8b'), [0, 0.02, 0.0085], [0.03, 0.012, 0.001]));
      nb.position.set(0.01, -0.1, 0.028); nb.rotation.set(-0.3, 0.2, 0.15);
      arms[0].add(nb);
    } else {
      const mug = new THREE.Group();
      mug.add(mesh(CYL, mat('#fff8f0', { roughness: 0.35 }), [0, 0, 0], [0.019, 0.036, 0.019]));
      mug.add(mesh(CYL, mat('#6b3e26', { roughness: 0.2 }), [0, 0.0175, 0], [0.016, 0.002, 0.016]));
      mug.add(mesh(torus(0.011, 0.003), mat('#fff8f0'), [0.021, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]));
      mug.add(mesh(BOX, mat('#db6a41'), [0, 0, 0.0192], [0.014, 0.012, 0.001]));
      mug.position.set(-0.004, -0.112, 0.022);
      arms[1].add(mug);
    }

    // 頭
    const head = new THREE.Group();
    head.position.set(0, 0.36, 0.004);
    body.add(head);
    head.add(mesh(SPH, mSkin, [0, 0, 0], [0.081, 0.077, 0.075]));
    for (const s of [-1, 1]) head.add(mesh(SPH, mSkin, [s * 0.079, -0.006, -0.004], [0.016, 0.02, 0.012]));
    // 眼睛（黑色橢圓＋高光）、腮紅、鼻子
    const eyes = [-1, 1].map(s => {
      const e = new THREE.Group();
      e.position.set(s * 0.029, 0.002, 0.069);
      e.add(mesh(SPH, mInk, [0, 0, 0], [0.0115, 0.0145, 0.006], [0, 0, 0], false));
      e.add(mesh(SPH_LO, mWhite, [s * -0.003, 0.005, 0.005], [0.0042, 0.0042, 0.002], [0, 0, 0], false));
      head.add(e);
      return e;
    });
    for (const s of [-1, 1]) head.add(mesh(SPH_LO, mBlush, [s * 0.048, -0.022, 0.058], [0.014, 0.008, 0.005], [0, s * 0.5, 0], false));
    head.add(mesh(SPH_LO, mat(skin, { roughness: 0.5, emissive: '#000000' }), [0, -0.012, 0.075], [0.007, 0.006, 0.006], [0, 0, 0], false));
    // 嘴巴：開心／擔心兩種
    const mouthHappy = mesh(torus(0.011, 0.0028, Math.PI), mat('#7a2e2e'), [0, -0.034, 0.07], [1, 0.9, 1], [0, 0, Math.PI], false);
    const mouthSad = mesh(torus(0.009, 0.0026, Math.PI), mat('#7a2e2e'), [0, -0.042, 0.069], [1, 0.8, 1], [0, 0, 0], false);
    mouthSad.visible = false;
    head.add(mouthHappy, mouthSad);
    // 擔心時出現的眉毛
    const brows = [-1, 1].map(s => {
      const b = mesh(BOX, mat(hair), [s * 0.03, 0.026, 0.07], [0.018, 0.0035, 0.003], [0, 0, s * 0.35], false);
      b.visible = false; head.add(b); return b;
    });

    // 髮型
    if (role === 'PM') {
      head.add(mesh(cap(1, 0.55), mHair, [0, 0.004, -0.002], [0.086, 0.084, 0.082]));
      head.add(mesh(SPH, mHair, [0, -0.02, -0.03], [0.086, 0.078, 0.06])); // 後腦長髮
      for (const s of [-1, 1]) head.add(mesh(capsule(0.02, 0.05), mHair, [s * 0.07, -0.035, -0.005], [1, 1, 0.9], [0, 0, s * 0.12])); // 兩側
      head.add(mesh(SPH, mHair, [0.015, 0.05, 0.045], [0.07, 0.03, 0.04], [0, 0, -0.25])); // 斜瀏海
      head.add(mesh(torus(0.012, 0.004), mat('#fcea8b'), [-0.05, 0.045, 0.035], [1, 1, 1], [0, 0.9, 0], false)); // 髮夾
    } else if (role === 'SA') {
      head.add(mesh(cap(1, 0.52), mHair, [0, 0.006, -0.004], [0.085, 0.083, 0.081]));
      head.add(mesh(SPH, mHair, [-0.02, 0.055, 0.04], [0.062, 0.025, 0.04], [0, 0, 0.2])); // 旁分
      // 圓框眼鏡
      for (const s of [-1, 1]) head.add(mesh(torus(0.0185, 0.0028), mat('#2a2a2a', { roughness: 0.3 }), [s * 0.029, 0.002, 0.076], [1, 1, 1], [0, 0, 0], false));
      head.add(mesh(BOX, mat('#2a2a2a'), [0, 0.006, 0.079], [0.02, 0.003, 0.003], [0, 0, 0], false));
    } else {
      head.add(mesh(cap(1, 0.5), mHair, [0, 0.008, -0.004], [0.086, 0.083, 0.082]));
      for (let i = 0; i < 6; i++) { // 亂亂的頭髮
        const a = (i / 6) * Math.PI * 2;
        head.add(mesh(geo('ico', () => new THREE.IcosahedronGeometry(1, 0)), mHair,
          [Math.cos(a) * 0.045, 0.07 + (i % 2) * 0.008, Math.sin(a) * 0.04], [0.026, 0.02, 0.026], [i, i * 2, 0]));
      }
      // 耳機
      head.add(mesh(torus(0.088, 0.008, Math.PI), mat('#2b2f3a', { roughness: 0.35 }), [0, 0.0, -0.005], [1, 1.02, 1], [0, 0, 0]));
      for (const s of [-1, 1]) head.add(mesh(CYL, mat('#db6a41', { roughness: 0.35 }), [s * 0.088, -0.006, -0.004], [0.022, 0.016, 0.022], [0, 0, Math.PI / 2]));
    }

    // 點選用的隱形碰撞盒
    const hit = new THREE.Mesh(BOX, shared(new THREE.MeshBasicMaterial({ visible: false })));
    hit.scale.set(0.18, 0.5, 0.18); hit.position.y = 0.24;
    root.add(hit);

    return { root, body, legs, arms, head, eyes, mouthHappy, mouthSad, brows, hit };
  }

  // ---------- 主機（機櫃）＋ 煙與火 ----------
  const smokeTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return shared(t);
  })();
  const flameTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 96;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 64, 2, 32, 56, 34);
    gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.35, 'rgba(255,214,90,.95)');
    gr.addColorStop(0.7, 'rgba(255,110,40,.6)'); gr.addColorStop(1, 'rgba(255,60,20,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(52, 34, 62, 58, 32, 94); g.bezierCurveTo(2, 58, 12, 34, 32, 2); g.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return shared(t);
  })();

  function makeServer(rnd) {
    const g = new THREE.Group();
    const rack = new THREE.Group();
    g.add(rack);
    const rbox = geo('srb', () => new THREE.BoxGeometry(1, 1, 1, 1, 1, 1));
    const ledMat = shared(new THREE.MeshStandardMaterial({ color: '#d1fae5', emissive: '#22c55e', emissiveIntensity: 2.2 }));
    const buildDefaultRack = () => {
      rack.add(mesh(rbox, mat('#c9c2b8'), [0, 0.02, 0], [0.5, 0.04, 0.42]));               // 底座
      rack.add(mesh(rbox, mat('#363d4d', { roughness: 0.45, metalness: 0.2 }), [0, 0.3, 0], [0.38, 0.52, 0.34]));  // 機櫃
      rack.add(mesh(rbox, mat('#2a303d', { roughness: 0.4, metalness: 0.25 }), [0, 0.565, 0], [0.4, 0.03, 0.36])); // 頂蓋
      for (const s of [-1, 1]) rack.add(mesh(rbox, mat('#4a5266', { roughness: 0.4, metalness: 0.3 }), [s * 0.185, 0.3, 0.172], [0.012, 0.5, 0.012])); // 立柱
      const leds = [];
      for (let u = 0; u < 4; u++) {
        const y = 0.13 + u * 0.115;
        rack.add(mesh(rbox, mat(u % 2 ? '#4b5468' : '#566078', { roughness: 0.4, metalness: 0.2 }), [0, y, 0.171], [0.33, 0.085, 0.008]));
        for (let v = 0; v < 5; v++) rack.add(mesh(rbox, mat('#262b36'), [-0.03 + v * 0.035, y, 0.176], [0.022, 0.05, 0.003])); // 通風孔
        for (let k = 0; k < 2; k++) {
          const led = mesh(rbox, ledMat, [-0.13 + k * 0.025, y + 0.018, 0.177], [0.012, 0.012, 0.004], [0, 0, 0], false);
          rack.add(led); leds.push(led);
        }
      }
      // 頂上的風扇與天線
      rack.add(mesh(CYL, mat('#20242e'), [0.08, 0.585, 0], [0.07, 0.012, 0.07]));
      const fan = mesh(BOX, mat('#9aa3b5'), [0.08, 0.594, 0], [0.12, 0.004, 0.025]);
      rack.add(fan);
      rack.add(mesh(CYL, mat('#20242e'), [-0.12, 0.66, -0.08], [0.006, 0.17, 0.006]));
      const tip = mesh(SPH_LO, ledMat, [-0.12, 0.75, -0.08], [0.016, 0.016, 0.016], [0, 0, 0], false);
      rack.add(tip);
      // 「SERVER」小名牌
      rack.add(mesh(BOX, mat('#fff8f4'), [0.075, 0.52, 0.172], [0.15, 0.03, 0.004]));
      return { leds, tip, fan };
    };
    // 場景包可以換成自己的「主機」：咖啡廳的烘豆機、夜市的炸物攤…；用 ledMat 當狀態燈（綠／黃／紅）。
    // 回傳 { leds, tip, fan }（都可省略）。出錯就退回預設機櫃
    let parts = null;
    if (SCN && SCN.server) {
      try { parts = SCN.server(rack, { ...scnHelpers(), ledMat, rnd }); }
      catch (e) { console.warn('[場景] 主機外觀失敗，改用預設：', e); rack.clear(); parts = null; }
    }
    if (!parts) parts = buildDefaultRack();
    const leds = parts.leds || [], fan = parts.fan || null, tip = parts.tip || null;
    if (bakeStatic) bakeStatic(rack, [...leds, fan, tip]);            // 不會單獨動的零件併成一次繪製

    // 粒子
    const smoke = [], fire = [];
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: '#8d929c', transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; g.add(s); smoke.push({ s, life: rnd(), speed: 0.18 + rnd() * 0.1, dx: (rnd() - 0.5) * 0.12 });
    }
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: '#ffffff', transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0 }));
      s.visible = false; g.add(s); fire.push({ s, life: rnd(), speed: 0.35 + rnd() * 0.25, x: (rnd() - 0.5) * 0.3, z: (rnd() - 0.5) * 0.26 });
    }
    // 火光（用加法混合的光暈代替點光源，避免所有材質重新編譯）
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: '#ff7a2e', transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    glow.scale.set(1.6, 1.6, 1);
    glow.position.set(0, 0.55, 0.05);
    g.add(glow);

    const hit = new THREE.Mesh(BOX, shared(new THREE.MeshBasicMaterial({ visible: false })));
    hit.scale.set(0.5, 0.9, 0.45); hit.position.y = 0.42;
    g.add(hit);
    return { group: g, rack, leds, ledMat, tip, fan, smoke, fire, glow, hit, state: 'ok', bad: 0, ledT: 0, smokeY: parts.smokeY, fireY: parts.fireY };
  }

  // ---------- 島的資料 ----------
  const islands = new Map();   // sys -> { sys, idx, group, chars: [], server, apis: [], level }
  const pickables = [];
  const bubbleCount = { n: 0 };
  let selectedSys = null;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 忽略 */ } }
  };
  // 舊版每島固定 PM/SA/RD 三人，用「角色」當鍵。
  // 現在改成名冊（可增減人數），用 id 當鍵，並把舊的設定搬過來。
  const nameKey = (sys, role) => `island-crew:${sys}:${role}`;           // 僅供舊資料搬遷
  const genderKey = (sys, role) => `island-crew-gender:${sys}:${role}`;  // 僅供舊資料搬遷
  const rosterKey = sys => `island-crew-roster:${sys}`;

  const defaultName = (sys, idx, role) => {
    const per = C.crewNames && C.crewNames[sys] && C.crewNames[sys][role];
    if (per) return per;
    const pool = (C.namePool && C.namePool[role]) || NAME_POOL[role];
    return pool[idx % pool.length];
  };
  const defaultGender = (sys, role, salt) => {
    const per = C.crewGender && C.crewGender[sys] && C.crewGender[sys][role];
    if (per && MODELS[per]) return per;
    // 預設只派大人（男人／女人各半），小孩要自己在名單裡選
    const adults = ADULTS.filter(g => MODELS[g]);
    if (adults.length < 2) return adults[0] || availableGenders[0] || 'boy';
    return hashStr(sys + role + (salt || '')) % 2 ? 'girl' : 'boy';
  };
  const newId = () => 'c' + Math.random().toString(36).slice(2, 8);

  function loadRoster(sys, idx) {
    try {
      const raw = JSON.parse(store.get(rosterKey(sys)) || 'null');
      if (Array.isArray(raw) && raw.length) {
        return raw.slice(0, 12).map(m => ({
          id: m.id || newId(),
          name: String(m.name || '').slice(0, 12) || '無名',
          role: ROLES.includes(m.role) ? m.role : 'RD',
          gender: MODELS[m.gender] ? m.gender : defaultGender(sys, m.role || 'RD', m.id)
        }));
      }
    } catch { /* 壞掉就重建預設 */ }
    // 預設 3 人，沿用舊版存過的名字與性別
    return ROLES.map(role => ({
      id: newId(),
      name: store.get(nameKey(sys, role)) || defaultName(sys, idx, role),
      role,
      gender: (() => { const g = store.get(genderKey(sys, role)); return g && MODELS[g] ? g : defaultGender(sys, role); })()
    }));
  }
  const saveRoster = (sys, chars) => store.set(rosterKey(sys),
    JSON.stringify(chars.map(c => ({ id: c.id, name: c.name, role: c.role, gender: c.gender }))));

  // 步道上的位置：預設是六角形（半徑隨島放大）；場景包宣告 layout.shape = 'rect' 時是矩形（見 island.js 的 SHAPE）。
  // t 從區域後方中央出發繞一圈；t = 0.5 是前方中央（主機正前方）
  let SHAPE = { type: 'hex' };
  const RING = 1.72 * ISLE;
  function ringPoint(t) {
    if (SHAPE.type === 'rect') {
      const rx = SHAPE.rx, rz = SHAPE.rz;
      const pts = [[0, -rz], [-rx, -rz], [-rx, rz], [rx, rz], [rx, -rz], [0, -rz]];     // 後中 → 左後 → 左前 → 右前 → 右後 → 後中
      let d = (((t % 1) + 1) % 1) * 4 * (rx + rz);
      for (let i = 0; i < 5; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.abs(x1 - x0) + Math.abs(z1 - z0);
        if (d <= len || i === 4) { const f = Math.min(1, d / len); return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f]; }
        d -= len;
      }
    }
    const u = ((t % 1) + 1) % 1 * 6, k = Math.floor(u), f = u - k;
    const a1 = Math.PI / 2 + k * Math.PI / 3, a2 = a1 + Math.PI / 3;
    return [(Math.cos(a1) * (1 - f) + Math.cos(a2) * f) * RING, -(Math.sin(a1) * (1 - f) + Math.sin(a2) * f) * RING];
  }
  // ---------- 工作區域：每個角色有自己的工作站，平常待在那裡做事 ----------
  // 場景包 crew.stations（物件，或 (H) => 物件）：{ 角色: [{ x, z, yaw, act, label, sway, say }] }
  //   x、z：區域內的位置（原點＝區域中心）；yaw：面向（弧度，0＝面向 +z 前方）；act：頭上顯示的圖示；label：卡片上的名稱；
  //   sway：工作時的小動作 type（打字）｜stir（攪拌）｜wave（揮手招呼）｜look（左右張望）｜bob（吆喝）；say：在工作站時會說的話（可選）
  // 同一個角色有好幾個人時，依序用該角色清單裡的下一個位置（不夠就在旁邊錯開）。沒有宣告的場景，居民維持沿著步道走動。
  // 浮島（六角形、島面排滿 API 建物）沒有宣告工作站：每個角色在步道上有自己的固定位置，面向島中央工作。
  // 步道分成 24 格，跳過主機正前方的 3 格，剩下 21 格依角色輪流分配（每個角色 3 個位置，同角色的人依序使用）
  const HEX_DUTY = {
    PM: ['📋', '進度看板', 'look'], SA: ['📐', '規格白板', 'type'], RD: ['💻', '工作筆電', 'type'], UX: ['🗣️', '使用者訪談', 'wave'],
    UI: ['🎨', '設計稿', 'type'], WM: ['🛠️', '機房巡檢', 'look'], MKT: ['📣', '社群貼文', 'bob']
  };
  const HEX_ROLES = Object.keys(HEX_DUTY);
  const hexStations = role => {
    const r = HEX_ROLES.indexOf(role);
    if (r < 0) return null;
    const slots = [];
    for (let i = 0; i < 24; i++) if (Math.abs(i / 24 - SERVER_SPOT) > 1.5 / 24) slots.push(i / 24);   // 不擋主機
    const [act, label, sway] = HEX_DUTY[role];
    return [0, 1, 2].map(j => {
      const [x, z] = ringPoint(slots[(r + j * HEX_ROLES.length) % slots.length]);
      return { x, z, yaw: Math.atan2(-x, -z), act, label, sway };                                       // 面向島中央
    });
  };
  const stationList = role => {
    const f = SCN && SCN.crew && SCN.crew.stations;
    if (!f) return SHAPE.type === 'rect' ? null : hexStations(role);
    try { const all = typeof f === 'function' ? f(SCN_H) : f; const l = all && all[role]; return Array.isArray(l) && l.length ? l : null; }
    catch (e) { console.warn('[場景] 工作站設定失敗，略過：', e); return null; }
  };
  function nearestT(x, z) {                          // 離這個位置最近的步道參數
    let best = 0, bd = Infinity;
    for (let i = 0; i < 96; i++) { const [px, pz] = ringPoint(i / 96), d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; best = i / 96; } }
    return best;
  }
  // 固定工位：每約 10 秒（8～12 秒，避免整齊劃一）離開工位走動一小段（3～6 秒）就回來；黃燈、紅燈時另有規則（圍主機、到處跑）
  const workSpell = () => 30;
  const walkSpell = () => 3 + Math.random() * 3;
  // 每 15 秒換一個工作站：從所有角色的工作站（各個區域／房間）裡隨機挑一個沒人在用的
  function pickOtherStation(c, isl) {
    const all = [];
    for (const r of Object.keys(ROLE_COLOR)) { const l = stationList(r); if (l) for (const s of l) all.push(s); }
    const cur = c.station;
    const free = all.filter(s => (!cur || Math.hypot(s.x - cur.x, s.z - cur.z) > 0.3) &&
      !isl.chars.some(o => o !== c && [o.station, o.home].some(q => q && Math.hypot(q.x - s.x, q.z - s.z) < 0.3)));
    if (!free.length) return;
    const s = free[Math.floor(Math.random() * free.length)];
    c.station = { x: s.x, z: s.z, yaw: s.yaw, act: s.act, label: s.label, sway: s.sway, say: s.say };
  }
  function assignStation(c, isl) {
    c.workRole = c.role;
    const list = stationList(c.role);
    if (!list) { c.station = null; c.mode = 'roam'; c.roamLeft = 0; return; }
    const same = isl.chars.filter(o => o.role === c.role), k = Math.max(0, same.indexOf(c));
    const base = list[k % list.length], lap = Math.floor(k / list.length);
    const lim = SHAPE.type === 'rect' ? [SHAPE.hx - 0.12, SHAPE.hz - 0.12] : [2.4 * ISLE, 2.4 * ISLE];
    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    c.station = { ...base, x: clamp(base.x + (lap ? (lap % 2 ? 0.32 : -0.32) * Math.ceil(lap / 2) : 0), lim[0]), z: clamp(base.z, lim[1]) };
    c.home = c.station; c.moveCount = 0;                                  // 個人固定工位
    c.mode = 'work'; c.workLeft = workSpell(); c.roamLeft = 0;
    if (!c.placedAtStation) { c.placedAtStation = true; c.root.position.x = c.station.x; c.root.position.z = c.station.z; }   // 剛建好的人直接站在自己的工作站
  }
  // 工作時的小動作（只動身體，不影響骨架動畫）
  function workSway(c, st, time) {
    const p = c.phase, b = c.body;
    if (st.sway === 'type') { b.rotation.x = -0.1 + Math.sin(time * 11 + p) * 0.03; b.position.y += Math.abs(Math.sin(time * 11 + p)) * 0.004; }
    else if (st.sway === 'stir') { b.rotation.z = Math.sin(time * 3.2 + p) * 0.07; b.rotation.y = Math.sin(time * 1.6 + p) * 0.12; }
    else if (st.sway === 'wave') { b.rotation.y = Math.sin(time * 4 + p) * 0.2; b.rotation.z = Math.sin(time * 4 + p) * 0.04; }
    else if (st.sway === 'look') { b.rotation.y = Math.sin(time * 0.9 + p) * 0.55; }
    else if (st.sway === 'bob') { b.position.y += Math.abs(Math.sin(time * 5 + p)) * 0.022; b.rotation.x = -0.04; }
  }

  const perimeter = () => SHAPE.type === 'rect' ? 4 * (SHAPE.rx + SHAPE.rz) : 6 * RING;
  const serverPos = () => SHAPE.type === 'rect' ? [0, SHAPE.rz - 0.62] : [0, 1.3 * ISLE];   // 主機：區域前方
  const SERVER_SPOT = 0.5;          // 步道上正對主機的位置（前方中央／前方頂點）

  // 對話泡泡、名牌、表情符號（建島和後來新增島民都用這支）
  function attachLabels(c, sys) {
    const say = document.createElement('div');
    say.className = 'isl-say';
    say.style.setProperty('--rc', ROLE_COLOR[c.role]);
    say.innerHTML = `<b></b><span></span>`;
    c.sayEl = say;
    c.sayText = c.sayName = null;        // 換了元素，清掉舊的快取
    c.sayObj = new CSS2DObject(say);
    c.sayObj.position.set(0, c.model ? MODEL_H[c.gender] + 0.14 : 0.56, 0);
    c.root.add(c.sayObj);

    const tag = document.createElement('div');
    tag.className = 'isl-tag';
    tag.style.setProperty('--rc', ROLE_COLOR[c.role]);
    tag.addEventListener('click', ev => {
      ev.stopPropagation(); api.onPick && api.onPick({ type: 'crew', sys, id: c.id });
    });
    c.tagEl = tag;
    c.tagObj = new CSS2DObject(tag);
    c.tagObj.position.set(0, -0.03, 0);
    c.tagObj.visible = false;
    c.root.add(c.tagObj);

    const emote = document.createElement('div');
    emote.className = 'isl-emote';
    c.emoteEl = emote;
    c.emoteObj = new CSS2DObject(emote);
    c.emoteObj.position.set(0.09, c.model ? MODEL_H[c.gender] + 0.04 : 0.5, 0);
    c.emoteObj.visible = false;
    c.root.add(c.emoteObj);
    refreshName(c);
  }

  function addIsland({ sys, idx, group, rnd }) {
    const server = makeServer(rnd);
    const sp = serverPos();
    server.group.position.set(sp[0], TOP, sp[1]);
    group.add(server.group);
    server.hit.userData = { type: 'server', sys };
    pickables.push(server.hit);

    const roster = loadRoster(sys, idx);
    const chars = roster.map((m, k) => {
      const c = makeChar(m.role, rnd, m.gender, sys);
      c.id = m.id; c.role = m.role; c.sys = sys;
      c.name = m.name;
      c.t = (k / roster.length + rnd() * 0.2) % 1;
      c.target = c.t; c.wait = 1 + rnd() * 3; c.phase = rnd() * 10;
      c.speed = (0.42 + rnd() * 0.12) * 0.8;   // 比原本慢 20%（走路動畫會跟著放慢，腳不會滑）
      c.nextSay = 2 + rnd() * 12 + k * 3;
      c.sayUntil = 0;
      c.history = [];
      const [x, z] = ringPoint(c.t);
      c.root.position.set(x, TOP, z);
      group.add(c.root);
      c.hit.userData = { type: 'crew', sys, id: c.id };
      pickables.push(c.hit);

      attachLabels(c, sys);
      return c;
    });
    islands.set(sys, { sys, idx, group, chars, server, apis: [], level: 'unknown', rnd });
    if (WL.wantUmbrella(weather)) WL.applyUmbrellas(chars, true, makeUmbrella);   // 雷雨中新建的島，居民也要有傘
  }

  // island.js 每當天氣（或室內外）改變就呼叫；{ storm, outdoor }
  function setWeather(w) {
    weather = { storm: !!(w && w.storm), outdoor: !w || w.outdoor !== false };
    const all = [];
    for (const isl of islands.values()) all.push(...isl.chars);
    WL.applyUmbrellas(all, WL.wantUmbrella(weather), makeUmbrella);
  }

  function refreshName(c) {
    (c.sayName || (c.sayName = c.sayEl.querySelector('b'))).textContent = `${c.role} ${c.name}`;
    c.tagEl.innerHTML = `<i>${c.role}</i>${escapeHTML(c.name)}`;
  }
  const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  function clear() {
    clearAgents();
    for (const isl of islands.values()) WL.applyUmbrellas(isl.chars, false, makeUmbrella);   // 釋放傘的材質
    islands.clear();
    pickables.length = 0;
  }

  // 島上的 API 狀態 → 主機狀態
  function setIslandState(sys, apis, level) {
    const isl = islands.get(sys);
    if (!isl) return;
    isl.apis = apis;
    isl.level = level;
    // 主機狀態跟著燈號走：有紅燈就燃燒，有黃燈就冒煙，都沒有才正常。
    // （以前是看異常支數：1 支冒煙、2 支以上著火，和燈號對不起來）
    const red = apis.filter(m => m.level === 'red').length;
    const yellow = apis.filter(m => m.level === 'yellow').length;
    const s = isl.server;
    s.bad = red + yellow;
    s.state = red ? 'fire' : yellow ? 'smoke' : 'ok';
    s.ledMat.emissive.set(s.state === 'fire' ? '#ef4444' : s.state === 'smoke' ? '#f59e0b' : '#22c55e');
  }

  function mood(isl) {
    if (isl.server.state === 'fire') return 'fire';
    if (isl.server.state === 'smoke') return 'smoke';
    if (isl.level === 'yellow' || isl.level === 'red') return 'warn';
    return 'calm';
  }

  function pickLine(c, isl) {
    const m = mood(isl);
    const L = linesFor(c.role);
    // 在自己的工作站時，常常講和手上工作有關的話
    const own = c.station && c.mode === 'work' && Array.isArray(c.station.say) && c.station.say.length && m !== 'fire' && Math.random() < 0.55 ? c.station.say : null;
    const pool = own || (L && L[m]) || L.calm;
    const bad = isl.apis.filter(a => a.level === 'red' || a.level === 'yellow');
    const anyApi = (bad.length ? bad : isl.apis)[Math.floor(Math.random() * Math.max(1, (bad.length ? bad : isl.apis).length))];
    return pool[Math.floor(Math.random() * pool.length)]
      .replaceAll('{api}', anyApi ? anyApi.name : '這支 API')
      .replaceAll('{sys}', isl.sys)
      .replaceAll('{name}', c.name);
  }

  function say(c, isl, text, time) {
    // 泡泡的文字節點先存起來，不用每次 querySelector
    (c.sayText || (c.sayText = c.sayEl.querySelector('span'))).textContent = text;
    // 讀 offsetWidth 會逼瀏覽器當場重算整頁版面。只有「泡泡還開著、要重播一次」
    // 時才需要這個動作；泡泡已經收起來的話直接加 class 就會自己播。
    if (c.sayEl.classList.contains('show')) {
      c.sayEl.classList.remove('show');
      void c.sayEl.offsetWidth;
    }
    c.sayEl.classList.add('show');
    c.sayEl.classList.toggle('hot', mood(isl) === 'fire' || mood(isl) === 'smoke');
    c.sayUntil = time + 4.2;
    c.history.unshift({ text, at: new Date().toLocaleTimeString() });
    c.history.length = Math.min(c.history.length, 5);
  }

  // 說話：依距離和島上狀況冒出抱怨泡泡；回傳這一幀有沒有顯示
  function handleSpeech(c, isl, m, panic, dist, time, moving) {
    if (moving && time >= c.nextSay) {
      const near = dist < 75;
      // 拉遠時每座島一次只讓一個人說話，避免泡泡疊在一起
      const busy = dist > 11 && isl.chars.some(o => o !== c && time < o.sayUntil);
      if (near && !busy && bubbleCount.n < (dist > 11 ? 4 : 6)) {
        say(c, isl, pickLine(c, isl), time);
        // 紅燈講得最急，黃燈次之
        c.nextSay = time + (panic ? 2.5 + Math.random() * 3
          : m === 'smoke' ? 4 + Math.random() * 5
          : 9 + Math.random() * 9);
      } else {
        c.nextSay = time + 2 + Math.random() * 3;
      }
    }
    const showing = time < c.sayUntil && dist < 80;
    if (!showing && c.sayEl.classList.contains('show')) c.sayEl.classList.remove('show');
    c.sayObj.visible = showing;
    c.tagObj.visible = selectedSys === isl.sys && dist < 22;
    return showing;
  }

  // ---------- 每幀 ----------
  const camPos = new THREE.Vector3(), wp = new THREE.Vector3();
  let crewCull = 45;                       // 由畫質預設調整，見 setCrewCull
  function tick(dt, time, moving) {
    camera.getWorldPosition(camPos);
    const raining = WL.wantUmbrella(weather);
    let visibleBubbles = 0;
    for (const isl of islands.values()) {
      const s = isl.server, m = mood(isl);
      // panic＝紅燈（四處奔跑）、tense＝黃燈（緊張加速走動）
      const panic = m === 'fire', tense = m === 'smoke';
      const worried = m === 'smoke' || m === 'fire' || m === 'warn';

      if (moving) {
        // 主機：震動、LED、煙、火
        const shake = s.state === 'fire' ? 0.022 : s.state === 'smoke' ? 0.011 : 0;
        s.rack.position.set((Math.random() - 0.5) * shake, 0, (Math.random() - 0.5) * shake);
        s.rack.rotation.z = (Math.random() - 0.5) * shake * 1.4;
        if (s.fan) s.fan.rotation.y += dt * (s.state === 'fire' ? 4 : 18);
        s.ledT -= dt;
        if (s.ledT <= 0) {
          s.ledT = s.state === 'ok' ? 0.18 : 0.09;
          s.leds.forEach(l => { l.visible = Math.random() > (s.state === 'ok' ? 0.3 : 0.5); });
          if (s.tip) s.tip.visible = !s.tip.visible;
        }
        const smoking = s.state !== 'ok';
        s.smoke.forEach(p => {
          p.s.visible = smoking;
          if (!smoking) return;
          p.life += dt * p.speed * (s.state === 'fire' ? 1.6 : 1);
          if (p.life > 1) { p.life -= 1; p.dx = (Math.random() - 0.5) * 0.12; }
          const L = p.life;
          p.s.position.set(p.dx * (1 + L * 2), (s.smokeY ?? 0.62) + L * (s.state === 'fire' ? 1.5 : 1.1), (Math.random() - 0.5) * 0.01);
          const sc = 0.16 + L * (s.state === 'fire' ? 0.75 : 0.5);
          p.s.scale.set(sc, sc, 1);
          p.s.material.color.set(s.state === 'fire' ? '#3c3f46' : '#9ea3ad');
          p.s.material.opacity = Math.sin(L * Math.PI) * (s.state === 'fire' ? 0.75 : 0.55);
        });
        const burning = s.state === 'fire';
        s.fire.forEach(p => {
          p.s.visible = burning;
          if (!burning) return;
          p.life += dt * p.speed * 1.4;
          if (p.life > 1) { p.life -= 1; p.x = (Math.random() - 0.5) * 0.32; p.z = (Math.random() - 0.5) * 0.26; }
          const L = p.life;
          p.s.position.set(p.x * (1 - L * 0.6), (s.fireY ?? 0.55) + L * 0.42, p.z);
          const sc = (0.2 + Math.sin(L * Math.PI) * 0.22) * (0.9 + Math.random() * 0.2);
          p.s.scale.set(sc * 0.7, sc, 1);
          p.s.material.color.setHSL(0.12 - L * 0.1, 1, 0.6 - L * 0.15);
          p.s.material.opacity = (1 - L) * 0.95;
        });
        s.glow.material.opacity = burning ? 0.45 + Math.random() * 0.25 : 0;
        s.glow.visible = burning;
      }

      // 居民
      for (const c of isl.chars) {
        // ---- 距離分級：遠處的島民只有幾個像素，沒必要每幀跑完整骨架動畫 ----
        // 以前不分遠近，六座島十幾個人全都每幀更新 mixer，是幀率的主要負擔。
        c.root.getWorldPosition(wp);
        const camDist = wp.distanceTo(camPos);
        // 超過這個距離，島民在畫面上只剩幾個像素，整個藏起來省下繪製呼叫與骨架更新。
        // （每個角色被材質拆成約 12 個網格，藏一個人就少 12 次繪製呼叫）
        if (camDist > crewCull) {
          if (c.root.visible) { c.root.matrixWorldAutoUpdate = false;   // 藏起來的角色連骨架矩陣都不必算
            c.root.visible = false; c.sayObj.visible = false; c.tagObj.visible = false; }
          continue;
        }
        if (!c.root.visible) { c.root.visible = true; c.root.matrixWorldAutoUpdate = true; }
        // 近處每幀、中距離每 2 幀、遠處每 4 幀更新動畫（dt 會累加，速度不會變慢）
        const every = camDist < 18 ? 1 : camDist < 45 ? 2 : 4;
        c.animAcc = (c.animAcc || 0) + dt;
        const animate = (c.animTick = ((c.animTick || 0) + 1) % every) === 0;
        const animDt = c.animAcc;
        if (animate) c.animAcc = 0;

        // 黃燈走快一點，紅燈用跑的
        const speedMul = panic ? 2.4 : tense ? 1.55 : 1;
        if (moving) {
          let walking = false, x, z, atStation = false;
          if (c.workRole !== c.role) assignStation(c, isl);
          let st = c.station;
          // 模式：work＝待在（或走向）目前的工作站；leaving＝直線走回步道；roam＝沿步道走動。
          // 有工位的人一律待在自己的固定工位，不走動（紅燈、雷雨、AI 代表上場都不會離開）。沒有工位的場景才沿步道走動。
          if (st) {
            if (c.mode === 'roam' && !panic && !raining && c.roamLeft > 20) c.roamLeft = 3 + Math.random() * 5;    // 紅燈解除：很快回工作站
            if (c.mode === 'roam' && !panic && !raining && c.roamLeft <= 0 && c.wait <= 0) {
              c.mode = 'work';
              if (c.home) c.station = c.home;                    // 緊急狀況結束：回個人固定工位，重新計 30 秒與走動次數
              c.moveCount = 0; c.workLeft = workSpell();
            }
            st = c.station;
          } else c.mode = 'roam';
          if (c.mode === 'work' || c.mode === 'leaving') {
            const px = c.root.position.x, pz = c.root.position.z;
            let gx, gz;
            if (c.mode === 'work') { gx = st.x; gz = st.z; }
            else { c.leaveT = nearestT(px, pz); [gx, gz] = ringPoint(c.leaveT); }
            const dx = gx - px, dz = gz - pz, dd = Math.hypot(dx, dz), stepD = dt * c.speed * speedMul;
            if (dd <= Math.max(stepD, 0.02)) {
              x = gx; z = gz;
              if (c.mode === 'leaving') { c.t = c.target = c.leaveT; c.wait = 0.4; c.mode = 'roam'; c.roamLeft = panic ? 9999 : walkSpell(); }
              else {
                atStation = true; c.workLeft -= dt;
              }
            } else { x = px + dx / dd * stepD; z = pz + dz / dd * stepD; walking = true; }
          } else {
            c.roamLeft -= dt;
            if (c.wait > 0) {
              c.wait -= dt * (panic ? 3 : tense ? 1.8 : 1);
              if (c.wait <= 0 && c.duty) c.target = c.duty.t;   // 代表上場：回到 AI 機器人旁邊的工作位置
              else if (c.wait <= 0) {
                // 紅燈時到處亂跑（很少停在主機前），黃燈時多半圍著主機看
                const goServer = Math.random() < (tense ? 0.55 : panic ? 0.25 : 0.18);
                c.target = goServer ? SERVER_SPOT + (Math.random() - 0.5) * 0.06 : Math.random();
              }
            } else {
              let d = c.target - c.t;
              if (d > 0.5) d -= 1; if (d < -0.5) d += 1;
              const step = dt * c.speed * speedMul / perimeter();
              if (Math.abs(d) <= step) {
                c.t = c.target;
                c.wait = c.duty ? 0.8 : panic ? 0.2 + Math.random() * 0.5
                  : tense ? 0.6 + Math.random() * 1.6
                  : 1.2 + Math.random() * 3.5;
              }
              else { c.t += Math.sign(d) * step; walking = true; }
            }
            [x, z] = ringPoint(c.t);
          }
          const prevX = c.root.position.x, prevZ = c.root.position.z;
          c.root.position.x = x; c.root.position.z = z;
          if (walking && (Math.abs(x - prevX) + Math.abs(z - prevZ)) > 1e-5) {
            const yaw = Math.atan2(x - prevX, z - prevZ);
            c.root.rotation.y += Math.atan2(Math.sin(yaw - c.root.rotation.y), Math.cos(yaw - c.root.rotation.y)) * Math.min(1, dt * 10);
          } else if (atStation) {
            const yaw = st.yaw != null ? st.yaw : Math.atan2(-x, -z);        // 在工作站：面向工作的方向
            c.root.rotation.y += Math.atan2(Math.sin(yaw - c.root.rotation.y), Math.cos(yaw - c.root.rotation.y)) * Math.min(1, dt * 6);
          } else if (c.mode === 'roam' && c.duty && Math.abs(c.t - c.duty.t) < 0.01) {
            const yaw = Math.atan2(-x, -z);                                // 代表上場：面向島中央工作
            c.root.rotation.y += Math.atan2(Math.sin(yaw - c.root.rotation.y), Math.cos(yaw - c.root.rotation.y)) * Math.min(1, dt * 6);
          } else if (c.mode === 'roam' && Math.abs(c.t - SERVER_SPOT) < 0.04) {
            const sv = serverPos();
            const yaw = Math.atan2(sv[0] - x, sv[1] - z); // 站在主機前就面向主機
            c.root.rotation.y += Math.atan2(Math.sin(yaw - c.root.rotation.y), Math.cos(yaw - c.root.rotation.y)) * Math.min(1, dt * 6);
          }
          if (c.model) {
            if (c.rigged) {
              // 有骨架：切換 idle / walk / run 動畫
              const want = walking ? (panic ? 'run' : 'walk') : 'idle';
              const next = c.actions[want] || c.actions.walk || c.actions.idle;
              if (c.cur !== want && next) {
                const prev = c.actions[c.cur];
                next.reset().play();
                if (prev) prev.crossFadeTo(next, 0.25, false);
                c.cur = want;
              }
              // 乘上 speedMul，否則黃燈加速時腳會打滑
              if (want === 'walk' && next) next.timeScale = c.speed * speedMul / c.info.walkSpeed;
              if (want === 'run' && next) next.timeScale = 1.05;
              if (animate) c.mixer.update(animDt);
              c.body.position.y = panic && !walking ? Math.abs(Math.sin(time * 12 + c.phase)) * 0.03 : 0;
              c.body.rotation.set(0, 0, 0);
              c.body.scale.set(1, 1, 1);
              if (atStation && st.sway) workSway(c, st, time);
            } else {
              // 沒有骨架（抱胸的靜態模型）：用上下彈跳＋左右擺動做出走路感
              const ph = time * 7.4 * (panic ? 1.55 : 1) + c.phase * 20;
              const sw = walking ? 1 : 0;
              const hop = Math.abs(Math.sin(ph));
              c.body.position.y = walking ? hop * 0.042 : Math.sin(time * 1.6 + c.phase) * 0.005;
              if (panic && !walking) c.body.position.y = Math.abs(Math.sin(time * 12 + c.phase)) * 0.035;
              c.body.rotation.z = Math.sin(ph) * 0.085 * sw + (panic ? Math.sin(time * 26 + c.phase) * 0.05 : 0);
              c.body.rotation.x = walking ? -0.05 - hop * 0.03 : Math.sin(time * 1.1 + c.phase) * 0.012;
              c.body.rotation.y = Math.sin(ph * 0.5) * 0.06 * sw;
              const squash = walking ? 1 - hop * 0.035 : 1 + Math.sin(time * 1.8 + c.phase) * 0.012;  // 落地壓扁、待機呼吸
              c.body.scale.set(2 - squash, squash, 2 - squash);
              if (atStation && st.sway) workSway(c, st, time);
            }
            c.root.getWorldPosition(wp);
            const dist = wp.distanceTo(camPos);
            c.root.scale.setScalar(THREE.MathUtils.clamp(dist / 20, 1, 1.7));
            // 擔心時頭上冒汗
            const em = c.duty && JOB_INFO[c.duty.job] ? JOB_INFO[c.duty.job][0] : panic ? '🔥' : atStation && st.act ? st.act : worried ? '💦' : '';
            if (c.emoteEl.dataset.em !== em) { c.emoteEl.dataset.em = em; c.emoteEl.innerHTML = em ? `<span>${em}</span>` : ''; }
            c.emoteObj.visible = !!em && dist < 30;
            if (handleSpeech(c, isl, m, panic, dist, time, moving)) visibleBubbles++;
            continue;
          }
          // 走路動畫（ph = time·9 + phase·20）
          const ph = time * 9 * (panic ? 1.6 : 1) + c.phase * 20;
          const sw = walking ? 1 : 0;
          c.legs[0].rotation.x = Math.sin(ph) * 0.55 * sw;
          c.legs[1].rotation.x = -Math.sin(ph) * 0.55 * sw;
          if (panic) {
            c.arms[0].rotation.x = -2.6 + Math.sin(ph * 1.3) * 0.5;
            c.arms[1].rotation.x = -2.6 - Math.sin(ph * 1.3) * 0.5;
          } else if (worried && !walking && Math.abs(c.t - SERVER_SPOT) < 0.04) {
            c.arms[0].rotation.x = -0.4; c.arms[1].rotation.x = -2.3; // 抓頭
          } else {
            c.arms[0].rotation.x = -Math.sin(ph) * 0.45 * sw + (c.role === 'RD' ? 0 : -0.5);
            c.arms[1].rotation.x = Math.sin(ph) * 0.45 * sw + (c.role === 'RD' ? -0.6 : 0);
          }
          c.body.position.y = walking ? Math.abs(Math.sin(ph)) * 0.012 : Math.sin(time * 2 + c.phase) * 0.003;
          if (panic && !walking) c.body.position.y = Math.abs(Math.sin(time * 12 + c.phase)) * 0.03; // 原地跳腳
          c.head.rotation.z = walking ? Math.sin(ph * 0.5) * 0.05 : Math.sin(time * 0.8 + c.phase) * 0.08;
          // 眨眼
          const blink = ((time + c.phase) % 4.2) < 0.12;
          c.eyes.forEach(e => { e.scale.y = blink ? 0.15 : 1; });
        }
        if (c.model) { if (handleSpeech(c, isl, m, panic, camDist, time, false)) visibleBubbles++; continue; }
        c.mouthHappy.visible = !worried;
        c.mouthSad.visible = worried;
        c.brows.forEach(b => { b.visible = worried; });

        // 鏡頭拉遠時放大一點，維持可讀
        const dist = camDist;
        c.root.scale.setScalar(THREE.MathUtils.clamp(dist / 20, 1, 1.7));

        if (handleSpeech(c, isl, m, panic, dist, time, moving)) visibleBubbles++;
      }
    }
    bubbleCount.n = visibleBubbles;
    tickBots(dt, time, moving);
  }

  // ---------- 卡片 ----------
  // id 找人；舊的存檔或外部呼叫可能還傳角色名稱，一併接住
  function charOf(sys, id) {
    const isl = islands.get(sys);
    if (!isl) return null;
    return isl.chars.find(c => c.id === id) || isl.chars.find(c => c.role === id) || null;
  }
  function worldPos(obj) { return obj.getWorldPosition(new THREE.Vector3()); }

  function crewCard(sys, id) {
    const c = charOf(sys, id), isl = islands.get(sys);
    if (!c) return '';
    const m = mood(isl);
    const moodText = { calm: '心情不錯', warn: '有點擔心', smoke: '焦慮中', fire: '崩潰中' }[m];
    const k = `${escapeHTML(sys)}|${escapeHTML(c.id)}`;
    return `
      <button class="close" data-act="close" title="關閉（Esc）">✕</button>
      <button class="back" data-sys="${escapeHTML(sys)}">← ${escapeHTML(sys)}</button>
      <div class="eyebrow">居民 · ${c.role}</div>
      <h3><span class="crew-badge" style="background:${ROLE_COLOR[c.role]}">${c.role}</span>${escapeHTML(c.name)}</h3>
      <div style="font-size:12.5px;color:#7a6a61">${titleOf(c.role)} · ${escapeHTML(sys)} ${islandWord()} · ${moodText}
        · 島上共 ${isl.chars.length} 人</div>
      ${c.station ? `<div style="font-size:12.5px;color:#7a6a61;margin-top:4px">${escapeHTML(c.station.act || '')} 工作區域：<b>${escapeHTML(c.station.label || '工作站')}</b></div>` : ''}
      <div class="genderpick">
        <span>角色職務</span>
        <div class="seg">${ROLES.map(r =>
          `<button data-role="${k}|${r}" class="${c.role === r ? 'on' : ''}">${r}</button>`).join('')}</div>
      </div>
      ${availableGenders.length > 1 ? `<div class="genderpick">
        <span>角色外型</span>
        <div class="seg">${availableGenders.map(g => `<button data-gender="${k}|${g}" class="${c.gender === g ? 'on' : ''}">${GENDER_ICON[g]} ${GENDER_TEXT[g]}</button>`).join('')}</div>
      </div>` : ''}
      <label class="rename">
        <span>幫他取個名字</span>
        <span class="rename-row">
          <input data-rename="${k}" maxlength="12" value="${escapeHTML(c.name)}">
          <button data-act="rename">儲存</button>
        </span>
      </label>
      <div class="crewmanage">
        <button data-act="crew-add" data-sys="${escapeHTML(sys)}" ${isl.chars.length >= 12 ? 'disabled' : ''}>＋ 新增島民</button>
        <button data-act="crew-del" data-crew="${k}" ${isl.chars.length <= 1 ? 'disabled' : ''}>－ 移除這個人</button>
      </div>
      <div style="font-size:12px;color:#7a6a61;margin:12px 0 6px">最近說過的話</div>
      ${c.history.length ? c.history.map(h => `<div class="said"><small>${h.at}</small>${escapeHTML(h.text)}</div>`).join('')
        : '<div class="said">（還沒說話，等等就會開口）</div>'}`;
  }

  function serverCard(sys) {
    const isl = islands.get(sys);
    if (!isl) return '';
    const s = isl.server;
    const bad = isl.apis.filter(m => ABNORMAL.includes(m.level));
    const st = { ok: ['🟢', '運作正常'], smoke: ['💨', '震動冒煙中'], fire: ['🔥', '著火了！'] }[s.state];
    return `
      <button class="close" data-act="close" title="關閉（Esc）">✕</button>
      <button class="back" data-sys="${escapeHTML(sys)}">← ${escapeHTML(sys)}</button>
      <div class="eyebrow">伺服器 · ${escapeHTML(sys)}</div>
      <h3>${st[0]} 主機${st[1]}</h3>
      <div style="font-size:12.5px;line-height:1.6;color:#7a6a61">有黃燈 → 震動冒煙；出現紅燈 → 著火。目前異常 <b>${bad.length}</b> 支。</div>
      ${bad.map(m => `<button class="row" data-api="${escapeHTML(m.id)}" style="--lc:#ef4444">
          <span class="lt"></span><span><b>${escapeHTML(m.name)}</b><small>${escapeHTML(m.last && m.last.err || '')}</small></span>
          <span class="f">${m.fails ?? 0}</span></button>`).join('')}`;
  }

  const persist = sys => { const isl = islands.get(sys); if (isl) saveRoster(sys, isl.chars); };

  function setGender(sys, id, gender) {
    const c = charOf(sys, id);
    if (!c || !MODELS[gender] || c.gender === gender) return false;
    c.gender = gender;
    persist(sys);
    if (c.model) buildVisual(c);
    if (c.umbrella) { WL.applyUmbrellas([c], false, makeUmbrella); WL.applyUmbrellas([c], true, makeUmbrella); }   // 身高變了，傘重新放在頭上
    return true;
  }

  function rename(sys, id, name) {
    const c = charOf(sys, id);
    if (!c) return false;
    const v = String(name || '').trim().slice(0, 12);
    if (!v) return false;
    c.name = v;
    persist(sys);
    refreshName(c);
    return true;
  }

  function setRole(sys, id, role) {
    const c = charOf(sys, id);
    if (!c || !ROLES.includes(role) || c.role === role) return false;
    c.role = role;
    if (c.roleRingMat) c.roleRingMat.color.set(ROLE_COLOR[role] || '#db6a41');
    c.sayEl.style.setProperty('--rc', ROLE_COLOR[role]);
    c.tagEl.style.setProperty('--rc', ROLE_COLOR[role]);
    c.nextSay = 0;                 // 換了職務，讓他馬上講新身分的台詞
    persist(sys);
    if (c.model) buildVisual(c);
    if (c.umbrella) { WL.applyUmbrellas([c], false, makeUmbrella); WL.applyUmbrellas([c], true, makeUmbrella); }
    refreshName(c);
    return true;
  }

  // 新增島民：接在步道上空出來的位置，預設角色 RD
  function addCrew(sys) {
    const isl = islands.get(sys);
    if (!isl || isl.chars.length >= 12) return null;
    const rnd = isl.rnd || Math.random;
    const role = 'RD';
    const id = newId();
    const used = new Set(isl.chars.map(c => c.name));
    const pool = (C.namePool && C.namePool[role]) || NAME_POOL[role];
    const name = pool.find(n => !used.has(n)) || `島民 ${isl.chars.length + 1}`;
    const c = makeChar(role, rnd, defaultGender(sys, role, id), sys);
    c.id = id; c.role = role; c.sys = sys; c.name = name;
    c.t = Math.random();
    c.target = c.t; c.wait = 0.5 + Math.random() * 2; c.phase = Math.random() * 10;
    c.speed = (0.42 + Math.random() * 0.12) * 0.8;
    c.nextSay = 1 + Math.random() * 4;
    c.sayUntil = 0;
    c.history = [];
    const [x, z] = ringPoint(c.t);
    c.root.position.set(x, TOP, z);
    isl.group.add(c.root);
    c.hit.userData = { type: 'crew', sys, id };
    pickables.push(c.hit);
    attachLabels(c, sys);
    isl.chars.push(c);
    if (WL.wantUmbrella(weather)) WL.applyUmbrellas([c], true, makeUmbrella);     // 雷雨中新加入的居民也有傘
    persist(sys);
    return c;
  }

  function releaseCharacter(o) {
    if (o.isSkinnedMesh) o.skeleton?.dispose();
    if (o.material && !o.material.userData.shared) o.material.dispose();
  }
  function removeCrew(sys, id) {
    const isl = islands.get(sys);
    if (!isl || isl.chars.length <= 1) return false;
    const i = isl.chars.findIndex(c => c.id === id);
    if (i < 0) return false;
    const c = isl.chars[i];
    WL.applyUmbrellas([c], false, makeUmbrella);        // 釋放這位居民的傘材質
    for (const o of [c.sayObj, c.tagObj, c.emoteObj]) { if (o) { o.element.remove(); c.root.remove(o); } }
    c.root.traverse(releaseCharacter);
    isl.group.remove(c.root);
    const p = pickables.indexOf(c.hit);
    if (p >= 0) pickables.splice(p, 1);
    isl.chars.splice(i, 1);
    persist(sys);
    return true;
  }

  // =============================================================
  //  AI 員工：每個正在工作的 Claude Code／Codex 對話是一台會飛的小機器人。
  //  從能量站出發，依專案資料夾名稱飛到對應的系統島（找不到就留在能量站）。
  //  「代表上場」：真的在做事的是 AI；依它正在做的類別（寫程式、測試、分析…），
  //  由島上職務相符的居民走到機器人旁邊「代表」演出，頭上顯示工作圖示。不另外花 token。
  // =============================================================
  const PLAT = {
    claude: { name: 'Claude', color: '#d97757', eye: '#ffecc8' },
    codex: { name: 'Codex', color: '#464a5c', eye: '#8ce6ff' },
    agy: { name: 'AGY', color: '#4f86f7', eye: '#e6f3ff' },
    gemini: { name: 'Gemini', color: '#6090f0', eye: '#ffffff' },
    other: { name: 'AI', color: '#aab0c4', eye: '#c8ffc8' }
  };
  const TOOL_INFO = {
    edit: ['✏️', '正在修改檔案'], read: ['📖', '正在讀資料'], search: ['🔍', '正在搜尋'], bash: ['💻', '正在執行指令'],
    web: ['🌐', '正在上網查資料'], agent: ['🤝', '派小幫手去幫忙'], task: ['📋', '正在整理待辦'], mcp: ['🔌', '正在用外部工具'], other: ['⚙️', '正在使用工具']
  };
  // 工作中的機器人，腳下光環與標籤圖示依「正在用的工具類別」換色：寫檔藍、跑指令橘、讀檔青…
  const TOOL_COLOR = {
    edit: '#4aa3ff', bash: '#ff9f43', read: '#34d1d1', search: '#7bd88f', web: '#b48cff',
    agent: '#ff6ad5', task: '#ffd166', mcp: '#9aa5ff'
  };
  // 等你回應時頭上的圓形徽章：等你批准＝琥珀色「!」、等你回答＝粉紅色「?」（所有機器人共用兩張貼圖）
  function waitBadge(color, ch) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;           // 解析度加倍：放大後邊緣仍然清楚
    const g = cv.getContext('2d');
    g.shadowColor = color; g.shadowBlur = 14;                                           // 外圈發光
    g.fillStyle = color; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill();
    g.shadowBlur = 0; g.strokeStyle = '#fff'; g.lineWidth = 8; g.stroke();
    g.fillStyle = '#fff'; g.font = '900 78px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 70);
    return new THREE.CanvasTexture(cv);
  }
  const BADGE_APPROVE = waitBadge('#f59e0b', '!'), BADGE_ANSWER = waitBadge('#ec4899', '?');
  const BANG_SIZE = 0.56, BANG_Y = 1.2;      // 等你回應的徽章：大小與高度（以前 0.34、1.05）
  // 每個專案一個代表色（標籤上的小圓點）：預設由名稱算出來，可在 AI 員工卡片上自己改，存在這個瀏覽器
  const PROJ_KEY = 'llm-proj-colors';
  const projStore = () => { try { return JSON.parse(localStorage.getItem(PROJ_KEY) || '{}') || {}; } catch { return {}; } };
  function projColor(name) {
    const saved = projStore()[name];
    if (typeof saved === 'string' && /^#[0-9a-f]{6}$/i.test(saved)) return saved;
    let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `hsl(${h % 360} 65% 58%)`;
  }
  function setProjectColor(name, color) {
    const s = projStore();
    if (/^#[0-9a-f]{6}$/i.test(color)) s[name] = color; else delete s[name];
    const keys = Object.keys(s); if (keys.length > 200) delete s[keys[0]];
    try { localStorage.setItem(PROJ_KEY, JSON.stringify(s)); } catch { /* 沒辦法存就只有這次有效 */ }
    for (const b of bots.values()) if (b.agent.project === name) b.label.style.setProperty('--proj', projColor(name));
  }
  const JOB_INFO = {
    code: ['💻', '寫程式'], test: ['🔎', '檢查測試'], slides: ['📊', '簡報'], art: ['🎨', '插圖'], layout: ['📐', '版面設計'],
    teach: ['📚', '教材'], data: ['📈', '資料分析'], admin: ['🗂️', '整理紀錄'], voice: ['🎙️', '配音'], game: ['🎮', '遊戲設計']
  };
  const JOB_ROLES = Object.assign({
    code: ['RD'], test: ['RD', 'SA'], data: ['SA'], admin: ['PM'], slides: ['PM', 'MKT'],
    layout: ['UI', 'UX'], art: ['UI', 'UX'], teach: ['PM', 'MKT'], voice: ['MKT', 'UX'], game: ['RD', 'UX']
  }, C.jobRoles || {});
  const bots = new Map();          // agent id → 機器人
  const botPickables = [];
  let hubGroup = null, cityGroup = null, agentData = [];
  const BOT_SPEED = 1.6, HOVER = 0.2;
  const norm = s => String(s || '').toLowerCase().replace(/[\s_\-.()（）・]+/g, '');

  function stateInfo(a) {
    if (a.state === 'waiting') return a.wait === 'answer' ? ['🙋', '有問題要問你，在等你回答'] : ['🖐️', '在等你批准'];
    if (a.state === 'thinking') return ['💭', '正在想'];
    if (a.state === 'idle') return ['💤', '這一輪做完，休息中'];
    if (a.via === 'log') return ['⌨️', '工作中（從紀錄檔判斷）'];
    return TOOL_INFO[a.kind] || TOOL_INFO.other;
  }

  // 專案資料夾名稱 → 島：先看 config 的 agentRules，再看名稱互相包含，都沒有就回 null（留在能量站）
  function islandFor(a) {
    if (SCN && SCN.agentHome === 'hub') return null;     // 場景包要求 AI 員工一律留在監控室（不飛到各部門房間）
    const p = norm(a.project);
    if (!p) return null;
    for (const r of C.agentRules || []) if (r && r.match && islands.has(r.sys) && p.includes(norm(r.match))) return r.sys;
    for (const sys of islands.keys()) {
      const n = norm(sys);
      if (n.length >= 2 && (p.includes(n) || (p.length >= 3 && n.includes(p)))) return sys;
    }
    return null;
  }

  function makeBot(a) {
    const pl = PLAT[a.source] || PLAT.other;
    const root = new THREE.Group();
    let body = new THREE.Group(), tip = null, custom = null;
    // 場景包可以換成自己的 AI 員工外型：送餐機器人、紙燈籠無人機…（回傳 { body, tip?, update?(time, a, busy), setFace?(state) }）
    if (SCN && SCN.bot) {
      try { custom = SCN.bot(a, pl, scnHelpers()); if (!custom || !custom.body) throw new Error('沒有回傳 body'); body = custom.body; tip = custom.tip || null; }
      catch (e) { console.warn('[場景] AI 員工外型失敗，改用預設：', e); custom = null; body = new THREE.Group(); }
    }
    root.add(body);
    if (!custom) {
      const shell = mat(pl.color, { roughness: 0.24, metalness: 0.42 });
      const white = mat('#f5f8fd', { roughness: 0.22, metalness: 0.18 });
      const metalTrim = mat('#2a364a', { roughness: 0.22, metalness: 0.72 });
      const eye = mat(pl.eye, { emissive: pl.eye, emissiveIntensity: 1.9, roughness: 0.12 });
      body.add(mesh(CYL, metalTrim, [0, 0.055, 0], [0.064, 0.036, 0.064], [0, 0, 0], false)); // 推進器噴口底座
      body.add(mesh(CYL, eye, [0, 0.036, 0], [0.044, 0.012, 0.044], [0, 0, 0], false));        // 底部推進器微光
      body.add(mesh(capsule(0.084, 0.092), shell, [0, 0.155, 0]));                            // 流線金屬烤漆機身
      body.add(mesh(BOX, metalTrim, [0, 0.145, 0.072], [0.076, 0.062, 0.022], [0, 0, 0], false)); // 胸口裝甲框
      body.add(mesh(SPH_LO, eye, [0, 0.145, 0.088], [0.022, 0.022, 0.01], [0, 0, 0], false)); // 胸口發光反應爐核心
      body.add(mesh(CYL, metalTrim, [0, 0.238, 0], [0.068, 0.026, 0.068], [0, 0, 0], false)); // 頸環裝甲
      body.add(mesh(SPH, white, [0, 0.325, 0], [0.115, 0.098, 0.106]));                       // 珍珠白圓潤頭盔
      for (const s of [-1, 1]) {
        body.add(mesh(CYL, metalTrim, [s * 0.114, 0.325, 0], [0.03, 0.024, 0.03], [0, 0, Math.PI / 2], false)); // 側耳罩
        body.add(mesh(CYL, eye, [s * 0.126, 0.325, 0], [0.016, 0.008, 0.016], [0, 0, Math.PI / 2], false));     // 耳罩狀態光圈
      }
      body.add(mesh(BOX, mat('#0f1624', { roughness: 0.08, metalness: 0.65 }), [0, 0.325, 0.078], [0.156, 0.07, 0.034], [0, 0, 0], false)); // 曲面鏡面 OLED 面罩
      body.add(mesh(BOX, eye, [-0.036, 0.328, 0.096], [0.03, 0.032, 0.006], [0, 0, 0], false));
      body.add(mesh(BOX, eye, [0.036, 0.328, 0.096], [0.03, 0.032, 0.006], [0, 0, 0], false));
      body.add(mesh(CYL, metalTrim, [0, 0.435, 0], [0.009, 0.065, 0.009], [0, 0, 0], false)); // 天線
      tip = mesh(SPH_LO, eye, [0, 0.48, 0], [0.025, 0.025, 0.025], [0, 0, 0], false);
      body.add(tip);
      for (const s of [-1, 1]) {
        body.add(mesh(capsule(0.026, 0.065), shell, [s * 0.115, 0.15, 0], [1, 1, 1], [0, 0, s * 0.34]));
        body.add(mesh(SPH_LO, metalTrim, [s * 0.102, 0.195, 0], [0.028, 0.028, 0.028], [0, 0, 0], false)); // 肩關節裝甲
      }
    }
    if (!tip) tip = new THREE.Object3D();             // 沒有天線尖端的外型：給一個空物件，動畫不用特別判斷
    const ringMat = new THREE.MeshBasicMaterial({ color: pl.eye, transparent: true, opacity: 0.75, depthWrite: false });
    const ring = new THREE.Mesh(torus(0.09, 0.012), ringMat);                         // 腳下的推進光環
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; root.add(ring);
    const hit = new THREE.Mesh(BOX, shared(new THREE.MeshBasicMaterial({ visible: false })));
    hit.scale.set(0.26, 0.5, 0.26); hit.position.y = 0.24; root.add(hit);
    hit.userData = { type: 'agent', id: a.id };
    botPickables.push(hit);

    const label = document.createElement('div');
    label.className = 'isl-bot';
    label.style.setProperty('--pc', pl.color);
    label.style.setProperty('--proj', projColor(a.project));
    label.addEventListener('click', ev => {
      ev.stopPropagation();
      const pickBtn = ev.target && ev.target.closest && ev.target.closest('[data-bot-pick]');
      if (pickBtn) {
        const cur = bots.get(a.id), d = cur && cur.agent.decision;
        // 題目剛好換掉時不送出，避免把舊按鈕的選擇套到新題目
        if (!d || d.id !== pickBtn.dataset.decision || cur.picked === d.id || !api.onDecide) return;
        cur.picked = d.id; cur.pickMsg = '傳送中…';
        api.onDecide(cur.agent, Number(pickBtn.dataset.botPick)).then(r => {
          if (cur.picked !== d.id) return;
          cur.pickMsg = r.text;
          if (r.retry) setTimeout(() => { if (cur.picked === d.id) { cur.picked = null; cur.pickMsg = ''; } }, 2500);
        });
        return;
      }
      const quick = ev.target && ev.target.closest && ev.target.closest('[data-open-quick]');
      const isDemo = !!(window.__agentsData && window.__agentsData.demo);
      if (quick) {
        const cur = bots.get(a.id);
        if (!cur || isDemo) { api.onPick && api.onPick({ type: 'agent', id: a.id }); return; }
        const target = quick.dataset.openQuick || 'vscode';
        const key = target === 'terminal' ? 'termMsg' : 'vsMsg';
        cur[key] = '開啟中…';
        fetch('/api/agent-open?id=' + encodeURIComponent(a.id) + '&target=' + encodeURIComponent(target), { method: 'POST', headers: { 'x-widget-action': 'open-agent' } })
          .then(r => r.json())
          .then(r => {
            cur[key] = r && r.ok
              ? (r.mode === 'focused' ? '✓ 已切回視窗' : r.mode === 'resumed' ? '✓ 已續接對話' : r.editor && r.editor !== 'VS Code' ? `✓ 已開 ${r.editor}` : '✓ 已開啟')
              : '⚠ ' + (r?.error || '開不了');
          })
          .catch(() => { cur[key] = '⚠ 未連線'; })
          .finally(() => { setTimeout(() => { cur[key] = ''; }, 1800); });
        return;
      }
      api.onPick && api.onPick({ type: 'agent', id: a.id });
    });
    const labelObj = new CSS2DObject(label);
    labelObj.position.set(0, 0.6, 0);
    root.add(labelObj);
    const sayEl = document.createElement('div');
    sayEl.className = 'isl-say isl-bot-say';
    sayEl.style.setProperty('--rc', pl.color);
    sayEl.innerHTML = '<b></b><span></span>';
    const sayObj = new CSS2DObject(sayEl);
    sayObj.position.set(0, 1.62, 0);                 // 在徽章上方，不蓋住徽章
    sayObj.visible = false;
    root.add(sayObj);
    // 等你回應的信標：一道由下往上的琥珀色光柱＋懸浮驚嘆號，遠處也一眼看到哪台在等
    const beacon = new THREE.Group();
    // 一般混合（不是加亮混合）：加亮混合疊在白天的亮色地面上幾乎看不出來
    const beamMat = new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.4, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.24, 3.4, 16, 1, true), beamMat);   // 比以前更粗更高
    beam.position.y = 1.7; beacon.add(beam);
    const bangMat = new THREE.SpriteMaterial({ map: BADGE_APPROVE, transparent: true, depthTest: false });
    const bangSp = new THREE.Sprite(bangMat); bangSp.scale.set(BANG_SIZE, BANG_SIZE, 1); bangSp.position.y = BANG_Y; bangSp.renderOrder = 20; beacon.add(bangSp);
    beacon.visible = false; root.add(beacon);
    // 舉起來的手：等你回應時出現在機器人側邊，往上舉並左右揮動。場景機器人自己有手會舉（raisesHand）就不加
    let hand = null;
    if (!(custom && custom.raisesHand)) {
      const box = new THREE.Box3().setFromObject(body);
      const h = Number.isFinite(box.max.y) ? Math.max(0.2, box.max.y) : 0.4;
      const w = Number.isFinite(box.max.x) ? Math.max(0.06, Math.max(box.max.x, -box.min.x)) : 0.12;
      hand = new THREE.Group();
      hand.position.set(w * 0.95, h * 0.55, 0);                                            // 肩膀：身體側邊、一半多一點的高度
      hand.add(mesh(capsule(0.022, 0.12), mat(pl.color, { roughness: 0.4, metalness: 0.2 }), [0, 0.08, 0], [1, 1, 1], [0, 0, 0], false));   // 手臂往上
      hand.add(mesh(SPH_LO, mat('#f4f6fb', { roughness: 0.35 }), [0, 0.18, 0], [0.042, 0.048, 0.03], [0, 0, 0], false));                // 手掌
      hand.visible = false;
      body.add(hand);
    }
    return { id: a.id, root, body, tip, tipBase: tip.scale.x || 0.022, ring, ringMat, hit, label, labelObj, sayEl, sayObj, sayUntil: 0, pl, agent: a, custom, beacon, beamMat, bangSp, bangMat, hand,
      phase: Math.random() * 10, pos: new THREE.Vector3(), dest: new THREE.Vector3(), from: new THREE.Vector3(), travel: 1, travelLen: 0,
      sys: undefined, t: 0, leaving: false, scale: 0.01, worker: null, prevState: null, born: performance.now() };
  }

  // 機器人在島（或能量站）上停的位置：步道上，依抵達順序排開；回傳的是 city 座標
  // 間距用實際距離（BOT_GAP）算，島放大後一圈排得下更多台；一圈排滿就往內再排一圈（錯開半格）
  const BOT_GAP = 1.0;
  const perLap = () => Math.max(4, Math.floor(perimeter() / BOT_GAP));
  const dutyOff = () => 0.42 / perimeter();   // 代表上場的島民站在機器人旁邊約 0.42 的位置
  function slotPos(sys, k, out) {
    // 場景包有控台座位（hub.seats）：能量站的機器人依抵達順序坐進座位；座位坐滿才沿用下面的步道排隊
    if (!sys && SCN && SCN.hub && SCN.hub.seats && k < SCN.hub.seats.count) {
      try {
        const s = SCN.hub.seats.at(k);
        out.set(hubGroup.position.x + s.x, TOP + HOVER, hubGroup.position.z + s.z);
        return nearestT(s.x, s.z);
      } catch (e) { console.warn('[場景] 座位設定失敗，改用步道排隊：', e); }
    }
    const g = sys ? islands.get(sys).group : hubGroup;
    const PER_LAP = perLap();
    const lap = Math.floor(k / PER_LAP), i = k % PER_LAP;
    const t = ((sys ? 0.08 : 0.42) + (i + (lap % 2) * 0.5) / PER_LAP) % 1;
    const rr = Math.max(0.6, 1 - lap * 0.16);
    const [x, z] = ringPoint(t);
    out.set(g.position.x + x * rr, TOP + HOVER, g.position.z + z * rr);
    return t;
  }
  const hubDoor = out => out.set(hubGroup.position.x, TOP + HOVER, hubGroup.position.z + 0.95);

  // 機器人自己的提醒氣泡（只有「等你回應」會用）：進入等待時顯示 10 秒，還在等就每 30 秒再提醒一次（6 秒）
  const waitText = a => a.wait === 'answer' ? `「${a.project}」有問題要問你，請回答 🙋` : `「${a.project}」在等你批准 🖐️`;
  function botSay(b, text, time, answer = false, dur = 10) {
    b.sayEl.querySelector('b').textContent = b.pl.name;
    b.sayEl.querySelector('span').textContent = text;
    b.sayEl.classList.toggle('answer', !!answer);
    b.sayEl.classList.remove('show'); void b.sayEl.offsetWidth; b.sayEl.classList.add('show');
    b.sayUntil = time + dur;
  }

  function removeBot(b) {
    for (const o of [b.labelObj, b.sayObj]) { o.element.remove(); b.root.remove(o); }
    if (b.root.parent) b.root.parent.remove(b.root);
    const i = botPickables.indexOf(b.hit); if (i >= 0) botPickables.splice(i, 1);
    b.ringMat.dispose();
    try { b.beamMat.dispose(); b.bangMat.dispose(); b.beacon.children[0].geometry.dispose(); } catch (e) { /* 信標資源（驚嘆號貼圖是共用的，不釋放） */ }
    if (b.custom && b.custom.body) {
      b.custom.body.traverse(o => {
        if (o.material && o.material.userData?.owned) o.material.dispose();
      });
    }
    if (b.worker) releaseDuty(b.worker);
    bots.delete(b.id);
  }

  function releaseDuty(c) {
    if (!c || !c.duty) return;
    c.duty = null; c.wait = 0.4 + Math.random(); c.nextSay = Math.min(c.nextSay, 1);
  }

  // 島蓋好或重蓋後，island.js 會呼叫：能量站與整座城市的群組
  function setHub(hub, city) {
    hubGroup = hub; cityGroup = city;
    setAgents(agentData);
  }

  let lastTime = 0;
  function setAgents(list) {
    agentData = Array.isArray(list) ? list : [];
    if (!hubGroup || !cityGroup) return;
    const live = new Set();
    for (const a of agentData) {
      if (!a || !a.id) continue;
      live.add(a.id);
      let b = bots.get(a.id);
      if (!b) {
        b = makeBot(a);
        bots.set(a.id, b);
        cityGroup.add(b.root);
        hubDoor(b.pos); b.root.position.copy(b.pos);
        b.prevState = null;
      }
      b.agent = a;
      b.leaving = false;
    }
    for (const b of bots.values()) if (!live.has(b.id) && !b.leaving) {
      b.leaving = true;
      if (b.worker) { releaseDuty(b.worker); b.worker = null; }
      b.from.copy(b.pos); hubDoor(b.dest); b.travel = 0; b.travelLen = Math.max(0.01, b.from.distanceTo(b.dest));
      botSay(b, '下班囉，掰掰 👋', lastTime);
    }
    placeBots();
    assignDuties();
  }

  // 依島分組排座位；目的地變了就起飛
  function placeBots() {
    const count = new Map();
    for (const b of bots.values()) {
      if (b.leaving) continue;
      const sys = islandFor(b.agent);
      const k = count.get(sys) || 0; count.set(sys, k + 1);
      const want = new THREE.Vector3();
      b.t = slotPos(sys, k, want);
      if (b.sys !== sys || want.distanceToSquared(b.dest) > 1e-4) {
        b.sys = sys; b.from.copy(b.pos); b.dest.copy(want);
        b.travel = 0; b.travelLen = Math.max(0.01, b.from.distanceTo(b.dest));
      }
    }
  }

  // 代表上場：每個在工作（不是休息）的 AI，挑島上職務相符、還沒被派的居民
  function assignDuties() {
    const taken = new Set();
    for (const b of bots.values()) {
      const a = b.agent, isl = b.sys && islands.get(b.sys);
      const job = !b.leaving && isl && a.state !== 'idle' && JOB_INFO[a.job] ? a.job : '';
      let w = job && b.worker && b.worker.duty && b.worker.duty.bot === b.id && b.worker.duty.job === job && !taken.has(b.worker.id) ? b.worker : null;
      if (job && !w) {
        const free = isl.chars.filter(c => !taken.has(c.id) && (!c.duty || c.duty.bot === b.id));
        w = (JOB_ROLES[job] || []).map(r => free.find(c => c.role === r)).find(Boolean) || free[0] || null;
      }
      const old = b.worker;
      if (old && old !== w && old.duty && old.duty.bot === b.id) { releaseDuty(old); if (w && isl) say(old, isl, '換你囉！', lastTime); }
      b.worker = w;
      if (!w) continue;
      taken.add(w.id);
      if (!w.duty || w.duty.bot !== b.id || w.duty.job !== job) {
        w.duty = { bot: b.id, job, t: (b.t + dutyOff()) % 1 };
        w.wait = 0; w.target = w.duty.t;
        say(w, isl, old && old !== w ? '收到，接手！' : `${JOB_INFO[job][1]}交給我！`, lastTime);
      } else w.duty.t = (b.t + dutyOff()) % 1;
    }
    for (const isl of islands.values()) for (const c of isl.chars) if (c.duty) {
      const b = bots.get(c.duty.bot);
      if (!b || b.worker !== c) releaseDuty(c);
    }
  }

  // 狀態改變時的反應：新 AI 到島上有人歡迎、等你批准時 PM 提醒、做完一輪大家鼓掌
  function reactions(b, time) {
    const a = b.agent, st = b.leaving ? 'gone' : a.state, prev = b.prevState;
    if (st === prev) return;
    b.prevState = st;
    const isl = b.sys && islands.get(b.sys);
    const settled = performance.now() - b.born > 3000;
    const ask = a.wait === 'answer';
    if (st === 'waiting') { botSay(b, waitText(a), time, ask); b.nextRemind = time + 30; }
    if (!isl || !settled) return;
    const pick = role => isl.chars.find(c => c.role === role && !c.duty) || isl.chars.find(c => !c.duty) || isl.chars[0];
    if (prev == null) { const c = pick('PM'); if (c) say(c, isl, `歡迎 ${b.pl.name}！來幫「${a.project}」嗎？`, time); }
    else if (st === 'waiting') { const c = pick('PM'); if (c) say(c, isl, ask ? `📣 ${a.project} 在等你回答問題喔！` : `📣 ${a.project} 在等你批准喔！`, time); }
    else if (st === 'idle' && (prev === 'working' || prev === 'thinking')) { const c = b.worker || pick('SA'); if (c) say(c, isl, '這一輪完成了 🎉', time); }
  }

  const camP = new THREE.Vector3(), bp = new THREE.Vector3();
  function tickBots(dt, time, moving) {
    lastTime = time;
    if (!bots.size) return;
    camera.getWorldPosition(camP);
    for (const b of [...bots.values()]) {
      // 飛行：直線＋拋物線拱起（過海時飛高一點）
      if (b.travel < 1) {
        b.travel = moving ? Math.min(1, b.travel + dt * BOT_SPEED / b.travelLen) : 1;
        const k = b.travel, e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        b.pos.lerpVectors(b.from, b.dest, e);
        b.pos.y += Math.sin(k * Math.PI) * Math.min(1.2, b.travelLen * 0.12);
        const dx = b.dest.x - b.from.x, dz = b.dest.z - b.from.z;
        if (dx * dx + dz * dz > 1e-6) b.root.rotation.y = Math.atan2(dx, dz);
      } else if (moving) {
        // 停好之後面向島中央（或能量站）
        const g = b.sys ? islands.get(b.sys)?.group : hubGroup;
        if (g) { const yaw = Math.atan2(g.position.x - b.pos.x, g.position.z - b.pos.z); b.root.rotation.y += Math.atan2(Math.sin(yaw - b.root.rotation.y), Math.cos(yaw - b.root.rotation.y)) * Math.min(1, dt * 4); }
      }
      if (b.leaving && b.travel >= 1) {
        b.scale -= dt * 2.5;
        if (b.scale <= 0.02 || !moving) { removeBot(b); continue; }
      } else b.scale = Math.min(1, b.scale + dt * 3);
      const a = b.agent, busy = a.state === 'working' || a.state === 'thinking';
      b.root.position.copy(b.pos);
      if (moving) {
        b.body.position.y = Math.sin(time * 2.6 + b.phase) * 0.025 + (a.state === 'waiting' ? Math.abs(Math.sin(time * 7)) * 0.05 : 0);
        b.body.rotation.z = busy ? Math.sin(time * 9 + b.phase) * 0.06 : 0;
        // 等你回應：腳下光環放大、全亮、跳動（顏色在下面跟著「批准／回答」換）
        b.ring.scale.setScalar(a.state === 'waiting' ? 1.7 + Math.abs(Math.sin(time * 4 + b.phase)) * 0.5 : 1 + Math.sin(time * 6 + b.phase) * 0.12);
        b.ringMat.opacity = a.state === 'idle' ? 0.25 : a.state === 'waiting' ? 1 : 0.75;
        const tc = a.state === 'working' && !b.leaving ? (TOOL_COLOR[a.kind] || '') : '';
        if (tc !== (b.toolColor || '')) {          // 換工具類別才動材質，不是每幀
          b.toolColor = tc; b.ringMat.color.set(tc || b.pl.eye);
          b.label.style.setProperty('--tc', tc || b.pl.color);
        }
        b.tip.scale.setScalar(b.tipBase * (a.state === 'waiting' ? 1.4 + Math.sin(time * 10) * 0.5 : busy ? 1 + Math.sin(time * 5) * 0.25 : 0.7));
        if (b.custom) {                                 // 場景包機器人：臉會隨狀態換表情、各自的小動作（螺旋槳、耳朵…）
          if (b.faceState !== a.state && b.custom.setFace) { b.faceState = a.state; b.custom.setFace(a.state); }
          if (b.custom.update) b.custom.update(time, a, busy, dt);
        }
      }
      b.root.getWorldPosition(bp);
      const dist = bp.distanceTo(camP);
      b.root.scale.setScalar(b.scale * THREE.MathUtils.clamp(dist / 20, 1, 1.7));
      const isWait = a.state === 'waiting' && !b.leaving;
      b.root.visible = isWait || dist < crewCull * 1.6;        // 等你回應的永遠看得到
      const [icon, text] = stateInfo(a);
      const duty = b.worker && b.worker.duty && JOB_INFO[b.worker.duty.job];
      // 狀態徽章永遠顯示（等你回應／工作中／休息中），一眼分辨；細節在滑過或等你回應時才展開
      // 每種狀態一個顏色：工作中綠、思考中靛藍、等你批准琥珀、等你回答粉紅、休息灰
      const answer = a.state === 'waiting' && a.wait === 'answer';
      const stKey = b.leaving ? 'gone' : a.state === 'waiting' ? (answer ? 'answer' : 'waiting') : a.state === 'idle' ? 'idle' : a.state === 'thinking' ? 'thinking' : 'busy';
      const stMap = { waiting: '🖐️ 等你批准', answer: '🙋 等你回答', thinking: '💭 思考中', busy: '⚙️ 工作中', idle: '💤 休息中', gone: '👋 下班' };
      const stTxt = stKey === 'answer' && a.decision ? cardOpen(b) ? '🙋 請在圖卡選擇' : (a.decision.kind === 'approve' ? '🛡️ 等你核准' : '🙋 請選擇')
        : a.stuck && (stKey === 'busy' || stKey === 'thinking') ? '🌀 可能卡住' : stMap[stKey];
      const isDemo = !!(window.__agentsData && window.__agentsData.demo);
      const vsChip = !b.leaving
        ? `<span class="bot-acts${!isDemo ? '' : ' off'}"><button type="button" class="bot-vs" data-open-quick="terminal" title="${!isDemo ? '直接切回此對話視窗（已關閉則自動續接）' : '示範模式無法開啟'}">${escapeHTML(b.termMsg || '⌨️ 對話視窗')}</button><button type="button" class="bot-vs" data-open-quick="vscode" title="${!isDemo ? `一鍵以編輯器開啟「${escapeHTML(a.project)}」` : '示範模式無法開啟'}">${escapeHTML(b.vsMsg || '💻 VS Code')}</button></span>`
        : '';
      const choose = decisionHtml(b);
      const html = `<span class="st ${a.stuck && stKey !== 'gone' ? 'waiting' : stKey}">${stTxt}</span><span class="ic">${icon}</span><span class="pj">${escapeHTML(a.project)}</span>${choose || (dist < 26 || isWait ? `<small>${escapeHTML(text)}${duty ? ` · ${duty[0]} ${escapeHTML(b.worker.name)} 代表上場` : ''}</small>` : '')}${choose ? '' : vsChip}`;
      if (b.labelHtml !== html) { b.label.innerHTML = html; b.labelHtml = html; }
      const nextCls = 'isl-bot ' + (b.leaving ? 'gone' : (a.state || '') + (answer ? ' answer' : '') + (choose ? ' deciding' : ''));
      b.labelObj.center.set(0.5, choose ? 1 : 0.5);      // 決策泡泡往上長，不蓋住機器人
      if (b.label.className !== nextCls) b.label.className = nextCls;
      b.labelObj.visible = b.root.visible && (isWait || dist < 90);
      if (b.beacon.visible !== isWait) b.beacon.visible = isWait;
      if (b.hand) {                                    // 等你回應：舉手揮動（場景機器人自己會舉手的就不另外加）
        if (b.hand.visible !== isWait) b.hand.visible = isWait;
        if (isWait && moving) b.hand.rotation.z = -0.2 + Math.sin(time * 9 + b.phase) * 0.4;
      }
      if (isWait && b.waitKind !== stKey) {           // 光柱、驚嘆號、腳下光環換成這種等待的顏色
        b.waitKind = stKey;
        b.beamMat.color.set(answer ? '#f472b6' : '#fbbf24');
        b.ringMat.color.set(answer ? '#f472b6' : '#fbbf24');
        b.bangMat.map = answer ? BADGE_ANSWER : BADGE_APPROVE; b.bangMat.needsUpdate = true;
      } else if (!isWait && b.waitKind) {             // 不等了：光環顏色還原，提醒計時清掉
        b.waitKind = null; b.nextRemind = null;
        b.ringMat.color.set(b.toolColor || b.pl.eye);
      }
      if (isWait && moving && b.nextRemind != null && time > b.nextRemind) { botSay(b, waitText(a), time, answer, 6); b.nextRemind = time + 30; }
      if (isWait) {
        const s = 1 + Math.sin(time * 6) * 0.18;
        b.bangSp.position.y = BANG_Y + Math.abs(Math.sin(time * 4)) * 0.14;
        const near = THREE.MathUtils.clamp(dist / 14, 0.5, 1);
        b.bangSp.scale.set(BANG_SIZE * s * near, BANG_SIZE * s * near, 1);
        b.beamMat.opacity = (0.4 + Math.sin(time * 5) * 0.12) * THREE.MathUtils.clamp((dist - 3) / 12, 0.18, 1);   // 近看時變淡，不遮住場景
        b.beacon.scale.setScalar(THREE.MathUtils.clamp(dist / 20, 1, 1.7) > 1 ? 1 / Math.min(1.7, Math.max(1, dist / 20)) : 1);   // root 會依距離放大，信標抵銷以免過粗
      }
      const showing = time < b.sayUntil && (dist < 60 || isWait) && !choose;       // 等你回應的提醒，遠處也看得到
      if (!showing && b.sayEl.classList.contains('show')) b.sayEl.classList.remove('show');
      b.sayObj.visible = showing;
      reactions(b, time);
    }
  }

  // 左側卡片已經打開這位 AI 的選項時，頭上就不再重複顯示
  const cardOpen = b => !!(api.isCardOpen && api.isCardOpen(b.agent.id));

  // 機器人頭上的決策區：直接顯示題目與選項，點了就送出
  function decisionHtml(b) {
    const d = b.agent.decision, T = window.DecisionText;
    if (!d || !T || b.leaving || cardOpen(b)) return '';
    if (b.picked === d.id) return `<span class="bot-q">${escapeHTML(b.pickMsg)}</span>`;
    if (!T.quick(d)) return `<span class="bot-q">${escapeHTML(d.questions[0].question)}</span><span class="bot-picks"><button type="button">📋 打開完整題目${d.questions.length > 1 ? `（共 ${d.questions.length} 題）` : ''}</button></span>`;
    const q = d.questions[0];
    return `<span class="bot-q">${escapeHTML(T.question(d, q))}</span><span class="bot-picks">${q.options.map((o, i) =>
      `<button type="button" class="${d.kind === 'approve' ? (i ? 'deny' : 'allow') : ''}" data-bot-pick="${i}" data-decision="${escapeHTML(d.id)}" title="${escapeHTML(d.kind === 'approve' ? T.phrase(o.description) : o.description || o.label)}">${escapeHTML(o.label)}</button>`).join('')}</span>`;
  }

  // 決策泡泡現在是否真的看得到（避讓排不下時會被設成 hidden）
  function decisionShown(id) {
    const b = bots.get(id), el = b && b.label;
    return !!el && el.isConnected && el.classList.contains('deciding') && el.style.display !== 'none' && el.style.visibility !== 'hidden';
  }

  function agentCard(id) {
    const b = bots.get(id);
    if (!b) return '';
    const a = b.agent, [icon, text] = stateInfo(a);
    const mins = Math.max(0, Math.round((Date.now() - (a.since || Date.now())) / 60000));
    const t = a.tokens, tot = t ? t[0] + t[1] + t[2] + t[3] : 0;
    const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
    const duty = b.worker && b.worker.duty && JOB_INFO[b.worker.duty.job];
    const where = b.sys ? `${escapeHTML(b.sys)} ${islandWord()}` : `${hubWord()}（沒有對應的${islandWord()}）`;
    const isDemo = !!(window.__agentsData && window.__agentsData.demo);
    return `
      <button class="close" data-act="close" title="關閉（Esc）">✕</button>
      <div class="eyebrow">AI · ${escapeHTML(b.pl.name)}</div>
      <h3><span class="crew-badge" style="background:${b.pl.color}">AI</span>${escapeHTML(a.project)}</h3>
      ${a.stuck ? `<div class="said">🌀 可能卡住：${escapeHTML(a.stuck.why.map(w => w.text).join('；'))}</div>` : ''}
      ${a.decision ? '<details class="agent-more"><summary>工作詳情</summary>' : ''}
      <div style="font-size:12.5px;line-height:1.6;color:#7a6a61">${icon} ${escapeHTML(text)}${a.tool ? `（${escapeHTML(window.DecisionText ? window.DecisionText.tool(a.tool) : a.tool)}）` : ''}<br>在 ${where} · 上班 ${mins} 分鐘${a.sub ? ` · 小幫手 ${a.sub} 位` : ''}</div>
      <div class="tiles">
        <div class="tile"><b>${a.tools || '—'}</b><span>工具呼叫</span></div>
        <div class="tile"><b>${t ? fmtN(tot) : '—'}</b><span>詞元</span></div>
        <div class="tile"><b>${t ? fmtN(t[1]) : '—'}</b><span>輸出</span></div>
        <div class="tile" title="依公開單價換算的估算，不等於實際帳單"><b>${Number.isFinite(a.costUsd) ? (a.costUsd >= 1 ? '$' + a.costUsd.toFixed(2) : '$' + a.costUsd.toFixed(3)) : '—'}</b><span>估算花費</span></div>
      </div>
      <div class="agent-actions" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px;font-size:12px;color:#7a6a61">
        <button data-open-agent="${escapeHTML(a.id)}" data-open-target="vscode" ${!isDemo ? '' : 'disabled'} title="${!isDemo ? '以 VS Code（或 Cursor／Antigravity）開啟此專案' : '示範模式無法開啟本機專案'}">💻 一鍵開 VS Code</button>
        <button data-open-agent="${escapeHTML(a.id)}" data-open-target="terminal" ${!isDemo ? '' : 'disabled'} title="${!isDemo ? '直接切回此 Session 正在執行的終端機視窗；若視窗已關閉則自動開啟並續接（--resume）此對話' : '示範模式無法開啟本機終端機'}">⌨️ 開啟對話視窗</button>
        <button data-open-agent="${escapeHTML(a.id)}" ${!isDemo ? '' : 'disabled'} title="${!isDemo ? '在檔案總管開啟這個專案的新視窗' : '示範模式無法開啟本機資料夾'}">📂 資料夾</button>
        <label style="display:inline-flex;gap:4px;align-items:center" title="這個專案在島上標籤的代表色">專案色 <input type="color" data-proj-color="${escapeHTML(a.project)}" value="${/^#[0-9a-f]{6}$/i.test(projStore()[a.project] || '') ? projStore()[a.project] : '#6aa0ff'}"></label>
      </div>
      ${isDemo ? '<div style="font-size:11.5px;color:#b45309;margin-top:4px">💡 目前為示範模式（網址含 ?demo=1 或離線開啟），連線至桌面版即可直接開啟本機專案。</div>' : ''}
      ${duty ? `<div class="said">${duty[0]} ${escapeHTML(b.worker.role)} ${escapeHTML(b.worker.name)} 正在代表上場：${duty[1]}</div>` : ''}
      <div style="font-size:12px;color:#7a6a61;margin-top:10px;line-height:1.6">
        ${a.via === 'log' ? '這位是從本機紀錄檔看出來的（沒有裝 Claude Code 即時事件，或是 Codex），只知道忙不忙。' : (a.state==='waiting'&&!a.decision?'此請求沒有可回傳的選項，請回原視窗處理。':'選擇題只在本機暫存，未回答時會交回原視窗。')}
        「代表上場」是依檔案類型猜的演出，偶爾會派錯人；真正做事的只有這位 AI。
      </div>${a.decision ? '</details>' : ''}`;
  }
  let filterProject = '';
  function syncBotProjectFilter() {
    for (const b of bots.values()) {
      if (!b.el) continue;
      const match = !filterProject || b.agent.project === filterProject;
      b.el.classList.toggle('proj-dim', !!filterProject && !match);
      b.el.classList.toggle('proj-focus', !!filterProject && match);
    }
  }
  function setProjectFilter(proj) {
    filterProject = String(proj || '');
    syncBotProjectFilter();
  }
  function agentsByProject(proj) {
    return [...bots.values()].filter(b => !b.leaving && (!proj || b.agent.project === proj)).map(b => b.id);
  }
  function agentsListHtml(sys) {
    const rank = b => b.agent.state === 'waiting' ? 0 : b.agent.state === 'idle' ? 2 : 1;      // 等你回應的排最上面
    const allBots = [...bots.values()].filter(b => !b.leaving && (sys === undefined || b.sys === sys)).sort((x, y) => rank(x) - rank(y));
    if (!allBots.length) return '';
    const projCounts = new Map();
    for (const b of allBots) projCounts.set(b.agent.project, (projCounts.get(b.agent.project) || 0) + 1);
    const chips = sys === undefined && projCounts.size > 1
      ? `<div class="agent-proj-filter" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">
          <button type="button" class="pf-chip${!filterProject ? ' on' : ''}" data-filter-agent-proj="">全部 (${allBots.length})</button>
          ${[...projCounts.entries()].map(([p, n]) => `<button type="button" class="pf-chip${filterProject === p ? ' on' : ''}" data-filter-agent-proj="${escapeHTML(p)}">${escapeHTML(p)} (${n})</button>`).join('')}
        </div>`
      : '';
    const list = filterProject && sys === undefined ? allBots.filter(b => b.agent.project === filterProject) : allBots;
    syncBotProjectFilter();
    return chips + list.map(b => {
      const [icon, text] = stateInfo(b.agent);
      const w = b.agent.state === 'waiting';
      const isDemo = !!(window.__agentsData && window.__agentsData.demo);
      const vsBtn = !isDemo
        ? `<span class="row-vs" data-open-agent="${escapeHTML(b.id)}" data-open-target="terminal" title="直接切回「${escapeHTML(b.agent.project)}」的對話終端機視窗（已關閉則自動續接）">⌨️ 對話</span><span class="row-vs" data-open-agent="${escapeHTML(b.id)}" data-open-target="vscode" title="一鍵以編輯器開啟「${escapeHTML(b.agent.project)}」">💻 VS Code</span>`
        : `<span class="row-vs off" title="示範模式無法開啟本機專案">⌨️ 對話</span>`;
      return `<div class="row${w ? ' wait' : ''}" data-agent="${escapeHTML(b.id)}" style="--lc:${b.pl.color};cursor:pointer${w ? ';background:#fff4d6;outline:2px solid #f59e0b' : ''}"><span class="lt"></span><span><b>${escapeHTML(b.pl.name)}・${escapeHTML(b.agent.project)}</b><small>${icon} ${escapeHTML(text)}${b.sys && sys === undefined ? ` · ${escapeHTML(b.sys)} ${islandWord()}` : ''}</small></span><span class="row-tail">${vsBtn}<span class="f">${b.agent.tools || ''}</span></span></div>`;
    }).join('');
  }
  function clearAgents() {
    for (const b of [...bots.values()]) removeBot(b);
    hubGroup = cityGroup = null;
  }

  const api = {
    setHub, setAgents, tickBots, agentCard, agentsListHtml, botPickables, setProjectColor,
    setProjectFilter, getProjectFilter: () => filterProject, agentsByProject,
    setScene: (s, H) => { SCN = s || null; SCN_H = H || null; },
    setShape: shape => { SHAPE = shape || { type: 'hex' }; },     // 區域形狀（island.js 的 SHAPE）；要在建島之前設好
    ringPoint,                                                    // 步道上的位置（給資料封包繞行用）
    agentCount: () => [...bots.values()].filter(b => !b.leaving).length,
    agentSys: id => bots.get(id)?.sys ?? null,
    addIsland, clear, setIslandState, setWeather, tick, pickables, crewCard, serverCard,
    rename, setGender, setRole, addCrew, removeCrew,
    setCrewCull: d => { crewCull = Math.max(8, Number(d) || 45); },
    focusPos: u => {
      if (u.type === 'crew') { const c = charOf(u.sys, u.id || u.role); return c && worldPos(c.root).add(new THREE.Vector3(0, 0.25, 0)); }
      if (u.type === 'server') { const isl = islands.get(u.sys); return isl && worldPos(isl.server.group).add(new THREE.Vector3(0, 0.35, 0)); }
      if (u.type === 'agent') { const b = bots.get(u.id); return b && worldPos(b.root).add(new THREE.Vector3(0, 0.3, 0)); }
      return null;
    },
    setSelected: sys => { selectedSys = sys; },
    _char: charOf, // 除錯／截圖用
    serverState: sys => islands.get(sys) && islands.get(sys).server.state,
    decisionShown,
    onPick: null
  };
  return api;
};
