// v1.44：3D 島場景包（浮島、咖啡廳、辦公室、夜市、機場、遊樂園）——不開瀏覽器，直接在 Node 裡用真的 Three.js 建一遍，檢查資料是否合法
// 視覺好不好看要用截圖看（見 README 的「場景包」），這裡只擋「會丟例外、數字壞掉、缺欄位」這類問題。
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };

const KINDS = new Set(['box', 'rbox', 'cyl', 'cone', 'sphere', 'ico', 'dome', 'torus', 'hip', 'prism']);
const GLOWS = new Set([true, 'teal', 'amber', 'orange', 'pink', 'blue', 'red', 'green', 'white', 'violet', 'cyan', 'yellow', 'glass']);
const GEOS = new Set(['box', 'rbox', 'cyl', 'cone', 'sphere', 'ico', 'dome', 'torus', 'hip', 'prism']);
const ROLES = ['PM', 'SA', 'RD', 'UX', 'UI', 'WM', 'MKT'], MOODS = ['calm', 'warn', 'smoke', 'fire'];
const MIN_MOOD = { calm: 10, warn: 4, smoke: 3, fire: 3 };
// crew.js 的預設台詞（浮島用）：取出 LINES 物件原始碼直接執行
const DEFAULT_LINES = (() => {
  const src = fs.readFileSync(path.join(__dirname, 'web/island/crew.js'), 'utf8');
  const a = src.indexOf('const LINES = Object.assign(') + 'const LINES = Object.assign('.length, b = src.indexOf('}, C.lines || {});', a);
  return vm.runInNewContext('(' + src.slice(a, b + 1) + ')');
})();
const HEX = /^#[0-9a-f]{3,8}$/i;
const finite = v => typeof v === 'number' && Number.isFinite(v);

(async () => {
  let THREE;
  try { THREE = await import('three'); } catch { console.log('（沒有安裝 three，略過場景包建構測試；執行 npm install 後再測）'); }

  // ---------- 掛鉤與檔案是否都接上了 ----------
  await check('場景包：掛鉤都在（浮島預設不變）、頁面載入所有場景檔、有切換按鈕與標題', () => {
    const island = read('web/island/island.js'), crew = read('web/island/crew.js'), html = read('web/index.html');
    for (const need of ['applyScene', 'putApiBuilding', 'putCore', 'SCN.pad', 'SCN.hub', 'padTex', 'uFlat', 'noBob', "data-act === 'scene'".replace("data-act", 'act'), 'visibleApis', 'maxApis', 'HC.noTanks', 'HC.screens', 'o.tick', '後牆螢幕']) assert(island.includes(need), 'island.js 缺 ' + need);
    for (const need of ['SCN.server', 'SCN.bot', 'faceTexture', 'linesFor', 'titleOf', 'setScene', 'agentHome', 'hub.seats']) assert(crew.includes(need), 'crew.js 缺 ' + need);
    for (const id of ['island', 'cafe', 'office', 'market', 'airport', 'park']) assert(html.includes(`island/scenes/${id}.js`), '頁面沒載入 ' + id);
    assert(html.includes('data-act="scene"') && html.includes('islBrandTitle') && html.includes('islBrandBlurb'));
  });

  if (!THREE) { console.log(`v1.44 場景包：${count} 項檢查通過（略過建構測試）`); return; }

  // ---------- 假的零件庫（和 crew.js 的同名工具介面一致） ----------
  const geoCache = {}, matCache = {};
  const geo = (key, make) => geoCache[key] || (geoCache[key] = make());
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, ...extra });
  const mesh = (g, m, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.scale.set(...s); o.rotation.set(...r); return o; };
  const helpers = () => ({
    THREE, mat, mesh, geo, shared: o => o,
    SPH: geo('s', () => new THREE.SphereGeometry(1)), SPH_LO: geo('sl', () => new THREE.SphereGeometry(1, 8, 6)), BOX: geo('b', () => new THREE.BoxGeometry(1, 1, 1)), CYL: geo('c', () => new THREE.CylinderGeometry(1, 1, 1, 12)),
    capsule: (r, l) => geo(`cap${r}${l}`, () => new THREE.CapsuleGeometry(r, l)), torus: (r, t) => geo(`t${r}${t}`, () => new THREE.TorusGeometry(r, t)), cap: (r, p) => geo(`h${r}${p}`, () => new THREE.SphereGeometry(r, 8, 6, 0, 6.28, 0, 3.14 * p)),
    faceTexture: (bg, fg, state, eyes) => { assert(typeof bg === 'string' && typeof fg === 'string' && ['working', 'thinking', 'waiting', 'idle', 'gone'].includes(state), 'faceTexture 參數不對：' + [bg, fg, state]); return new THREE.Texture(); },
    mulberry32: a => () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646, hashStr: s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7),
    ledMat: new THREE.MeshStandardMaterial(), rnd: Math.random
  });
  const TOP = 1.55, ISLE = 1.3, rndOf = seed => { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; };
  const glows = [];
  const H = { ...helpers(), G: {}, TOP, ISLE, R: 2.02 * ISLE, RING: 1.72 * ISLE, WATER_Y: -0.18, PAL: {}, STATUS: {}, SQ3: Math.sqrt(3), haloTex: null, canvasTex: () => new THREE.Texture(),
    nightGlow: (color, size, opacity, pos, parent) => { assert(HEX.test(color) && finite(size) && finite(opacity) && pos.isVector3, 'nightGlow 參數不對'); glows.push(1); } };
  H.mulberry32 = a => rndOf(a);
  const RECT = { type: 'rect', hx: 1.8 * ISLE, hz: 1.8 * ISLE, rx: 1.8 * ISLE - 0.45, rz: 1.8 * ISLE - 0.45, sp: 1 };
  H.SHAPE = { type: 'hex' };
  const ringOf = shape => t => { const rx = shape.rx, rz = shape.rz, pts = [[0, -rz], [-rx, -rz], [-rx, rz], [rx, rz], [rx, -rz], [0, -rz]]; let d = (((t % 1) + 1) % 1) * 4 * (rx + rz); for (let i = 0; i < 5; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.abs(x1 - x0) + Math.abs(z1 - z0); if (d <= len || i === 4) { const f = Math.min(1, d / len); return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f]; } d -= len; } };
  H.ring = t => [0, 0];
  const Hr = { ...H, SHAPE: RECT, ring: ringOf(RECT) };         // 矩形場景用的工具（區域形狀是 SHAPE）
  const hFor = S => (S.layout && S.layout.shape === 'rect' ? Hr : H);
  const makePut = (stat = { n: 0 }) => (B, kind, p, s, rotY = 0, color = '', glow = false) => {
    stat.n++;
    assert(KINDS.has(kind), '未知零件 ' + kind);
    assert(Array.isArray(p) && p.length === 3 && p.every(finite), '位置不合法 ' + JSON.stringify(p));
    assert(Array.isArray(s) && s.length === 3 && s.every(finite) && s.every(v => v >= 0), '尺寸不合法 ' + JSON.stringify(s));
    assert(finite(rotY), 'rotY 不合法');
    if (B != null) assert(B.isMatrix4, 'B 要是 Matrix4 或 null');
    if (glow) assert(GLOWS.has(glow), '未知發光通道 ' + glow); else assert(HEX.test(color), '顏色不合法 ' + color);
    return stat;
  };
  const meshCount = o => { let n = 0; o.traverse(x => { if (x.isMesh) n++; }); return n; };
  const fakeCtx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => ({ addColorStop() {} }) : (...a) => {}), set: (t, k, v) => { t[k] = v; return true; } });

  // ---------- 逐一檢查每個場景檔 ----------
  const dir = path.join(__dirname, 'web/island/scenes');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort((a, b) => (a === 'office-real.js') - (b === 'office-real.js') || a.localeCompare(b));
  assert(files.length >= 1, '找不到場景檔');
  const scenes = {};
  for (const f of files) { const win = {}; vm.runInNewContext(fs.readFileSync(path.join(dir, f), 'utf8'), { window: win, console }); Object.assign(scenes, win.IslandScenes || {}); }

  const botCheck = S => {
    const pl = { color: '#db6a41', eye: '#ffe08a', name: 'Claude' }, a = { id: 'claude:x', project: 'proj', source: 'claude', state: 'working' };
    const b = S.bot(a, pl, helpers());
    assert(b && b.body && b.body.isObject3D, 'bot 要回傳 body');
    assert(meshCount(b.body) >= 6 && meshCount(b.body) <= 40, 'bot 零件數 ' + meshCount(b.body));
    if (b.tip) assert(b.tip.isObject3D);
    for (const st of ['working', 'thinking', 'waiting', 'idle', 'gone']) { if (b.setFace) b.setFace(st); if (b.update) for (let t = 0; t < 5; t++) b.update(t * 0.3, { ...a, state: st }, st === 'working' || st === 'thinking', 0.016); }
  };

  for (const [id, S] of Object.entries(scenes)) {
    if (id === 'island') {      // 預設浮島場景包：只換機器人，其餘沿用內建外觀
      await check('場景「浮島」：只換 AI 員工機器人（螢幕臉），每種狀態都能建出來；其餘沿用內建外觀', () => {
        assert(S.bot && S.name && S.icon && !S.apiArch && !S.pad && !S.core && !(S.hub && S.hub.body), '浮島場景包只該換機器人與監控室附加物');
        assert(S.world.terrain === true);
        botCheck(S);
      });
      await check('場景「浮島」：預設台詞 7 個角色各至少 20 句（平常 ≥10、黃燈 ≥4、冒煙 ≥3、著火 ≥3，不重複）', () => {
        for (const r of ROLES) {
          let total = 0;
          for (const m of MOODS) {
            const list = DEFAULT_LINES[r] && DEFAULT_LINES[r][m];
            assert(Array.isArray(list) && list.length >= MIN_MOOD[m] && list.every(s => typeof s === 'string' && s.length >= 4 && s.length <= 60), `預設台詞 ${r}.${m} 不合法`);
            assert.equal(new Set(list).size, list.length, `預設台詞 ${r}.${m} 有重複`);
            total += list.length;
          }
          assert(total >= 20, `${r} 只有 ${total} 句預設台詞`);
        }
      });
      continue;
    }
    await check(`場景「${S.name || id}」：基本欄位、建築樣式、核心、能量站、裝飾、遠景都能建出合法零件`, () => {
      assert.equal(S.id, id); assert(S.name && S.icon && S.brand && S.brand.title && S.brand.blurb && S.terms && S.terms.system, '缺基本欄位');
      assert(S.minutes == null || (finite(S.minutes) && S.minutes >= 0 && S.minutes < 1440));
      assert(Array.isArray(S.apiArch) && S.apiArch.length >= 4, 'apiArch 至少 4 種');
      S.apiArch.forEach((fn, i) => {
        const st = { n: 0 };
        const h = fn(makePut(st), new THREE.Matrix4(), rndOf(i + 1), H);
        assert(finite(h) && h > 0.3 && h <= 1.5, `建築 ${i} 的高度 ${h} 不合理（0.3～1.5）`);
        assert(st.n >= 6 && st.n <= 150, `建築 ${i} 零件數 ${st.n} 不合理`);
      });
      for (const [label, fn, max] of [['core', S.core, 120], ['hub.body', S.hub && S.hub.body, 520]]) {
        if (!fn) continue;
        const st = { n: 0 }; fn(makePut(st), new THREE.Matrix4(), hFor(S)); assert(st.n >= 5 && st.n <= max, `${label} 零件數 ${st.n}`);
      }
      if (S.assemble) {   // 整體組裝：用一組假的 3×2 區域（含 hub）驗證
        const hx = RECT.hx, hz = RECT.hz, sp = (S.layout && S.layout.spacing) || 1, cells = [], key = (q, r) => q + ',' + r;
        for (const [q, r] of [[0, 0], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]]) cells.push({ q, r, x: q * 2 * hx * sp, z: r * 2 * hz * sp, name: q + ':' + r, hub: !q && !r });
        const by = new Map(cells.map(c => [key(c.q, c.r), c])), xs = cells.map(c => c.x), zs = cells.map(c => c.z);
        const ctx = { cells, emptyCells: [{ q: 2, r: 0, x: 2 * 2 * hx * sp, z: 0 }], hx, hz, gap: [2 * hx * (sp - 1), 2 * hz * (sp - 1)], bbox: { minX: Math.min(...xs) - hx, maxX: Math.max(...xs) + hx, minZ: Math.min(...zs) - hz, maxZ: Math.max(...zs) + hz }, has: (q, r) => by.has(key(q, r)), cellAt: (q, r) => by.get(key(q, r)) || null };
        const st = { n: 0 }, base = makePut(st), spots = [];
        S.assemble((B, kind, p, ...rest) => { if (B == null) spots.push(p); return base(B, kind, p, ...rest); }, ctx, hFor(S));
        assert(st.n >= 10 && st.n <= 1500, `assemble 零件數 ${st.n}`);
        for (const [x, , z] of spots) assert(Math.abs(x) < 60 && Math.abs(z) < 60, `assemble 的零件離城市太遠 (${x.toFixed(1)}, ${z.toFixed(1)})`);
      }
      if (S.layout && S.layout.shape === 'rect') {
        const L = S.layout; assert(!L.plate || (finite(L.plate.w) && finite(L.plate.d) && L.plate.w >= 2.6 && L.plate.w <= 5 && L.plate.d >= 2.6 && L.plate.d <= 5), 'layout.plate 要在 2.6～5 之間');
        assert(!S.pad || !S.pad.underside || S.pad.underside.type !== 'rock', '矩形區域不能用岩石底座');
      }
      if (S.decorate) for (const isHub of [false, true]) {
        const st = { n: 0 }, HH = hFor(S), spots = [];
        const base = makePut(st);
        S.decorate((B, kind, p, ...rest) => { if (B == null) spots.push(p); return base(B, kind, p, ...rest); }, new THREE.Group(), rndOf(3), 1, isHub, HH);
        assert(st.n >= 4 && st.n <= 400, `decorate 零件數 ${st.n}`);
        if (HH.SHAPE.type === 'rect') for (const [x, , z] of spots) assert(Math.abs(x) <= HH.SHAPE.hx + 0.05 && Math.abs(z) <= HH.SHAPE.hz + 0.05, `矩形區域的裝飾超出邊界 (${x.toFixed(2)}, ${z.toFixed(2)})`);
      }
      if (S.world && S.world.backdrop) { const st = { n: 0 }; S.world.backdrop(makePut(st), rndOf(9), H); assert(st.n >= 20 && st.n <= 1200, `backdrop 零件數 ${st.n}（要 20～1200）`); }
      for (const k of ['flag', 'beacon']) if (S[k] && S[k].geo) assert(GEOS.has(S[k].geo), k + '.geo 不合法');
      if (S.flag) assert(S.flag.scale.every(finite) && finite(S.flag.y));
      if (S.packet) { assert(GEOS.has(S.packet.geo) && S.packet.scale.length === 3 && S.packet.scale.every(v => finite(v) && v > 0 && v < 0.5)); }
      if (S.hub) { for (const k of ['coreGeo']) if (S.hub[k]) assert(GEOS.has(S.hub[k])); }
      if (S.world && S.world.ground) for (const k of ['day', 'night']) assert(HEX.test(S.world.ground[k]), 'ground.' + k);
      if (S.world && S.world.groundTex) { assert(typeof S.world.groundTex.draw === 'function' && finite(S.world.groundTex.scale || 0.12)); S.world.groundTex.draw(fakeCtx(), 256); }
      const LY = S.layout;
      if (LY && LY.maxApis != null) assert(Number.isInteger(LY.maxApis) && LY.maxApis >= 1 && LY.maxApis <= 15, 'layout.maxApis 要是 1～15 的整數');
      assert(LY && LY.maxApis === 6, '每間房最多畫 6 支 API（layout.maxApis = 6）');
      if (id === 'office') {   // AI 辦公室：前 6 個工位排成 2 排，造型至少 8 種
        const r6 = LY.cells(6, hFor(S));
        assert(r6.cells.length >= 6);
        assert.equal(new Set(r6.cells.slice(0, 6).map(c => c[1])).size, 2, '前 6 個工位要排成 2 排');
        assert(S.apiArch.length >= 8, '辦公室要有至少 8 種 API 造型（電腦＋商品）');
      }
      if (LY) {   // 空間配置：間距、連線、攤位排列
        if (LY.spacing != null) assert(finite(LY.spacing) && LY.spacing >= 1 && LY.spacing <= 1.5, 'layout.spacing 要在 1.0～1.5');
        if (LY.links != null && LY.links !== false) { assert(HEX.test(LY.links.color) && finite(LY.links.lift) && finite(LY.links.radius) && LY.links.radius > 0 && LY.links.radius < 0.2, 'layout.links 不合法'); }
        if (LY.groundFlush) assert(!S.pad || !S.pad.underside || S.pad.underside.type === 'none', '地面齊平時不該再有基座（pad.underside.type 要是 none）');
        if (LY.cells) for (const n of [1, 3, 6, 10, 14]) {
          const r = LY.cells(n, hFor(S));
          assert(r && finite(r.size) && r.size > 0.2 && r.size < 0.8 && Array.isArray(r.cells) && r.cells.length >= n, `layout.cells(${n}) 回傳不夠`);
          r.cells.slice(0, n).forEach(([x, z, yaw]) => { assert(finite(x) && finite(z) && (yaw == null || finite(yaw)), 'cells 座標不合法'); assert(Math.hypot(x, z) < 2.4 * ISLE, `cells 落在區域外 (${x},${z})`); });
          const pts = r.cells.slice(0, n); for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) > r.size * 0.5, `攤位 ${i} 與 ${j} 重疊`);
        }
      }
    });

    await check(`場景「${S.name || id}」：LLM 監控室欄位（noTanks、screens、seats、agentHome）合法`, () => {
      assert.equal(S.agentHome, 'hub'); assert.equal(S.hub.noTanks, true);
      assert.equal(S.hub.screens.max, 4); assert.equal(S.hub.seats.count, 12);
      const sh = hFor(S).SHAPE, hh = sh.type === 'rect' ? sh : { hx: 2.02 * ISLE * 0.86, hz: 2.02 * ISLE * 0.86 };
      for (const n of [1, 2, 3, 4]) for (let i = 0; i < n; i++) { const s = S.hub.screens.at(i, n); assert([s.x, s.y, s.z, s.w, s.h, s.yaw].every(finite) && s.w > 0.2 && s.h > 0.2, `螢幕 ${i}/${n} 不合法`); assert(s.z <= -0.5, '額度螢幕要在後牆'); assert(Math.abs(s.x) + s.w / 2 <= hh.hx - 0.2, '額度螢幕超出地板'); }
      const pts = []; for (let k = 0; k < 12; k++) { const p = S.hub.seats.at(k); assert([p.x, p.z, p.yaw].every(finite), `座位 ${k} 不合法`); assert(Math.abs(p.x) <= hh.hx - 0.2 && Math.abs(p.z) <= hh.hz - 0.2, `座位 ${k} 超出地板`); assert(p.z >= 0.5, `座位 ${k} 不能壓到櫃檯或後牆`); pts.push(p); }
      for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) assert(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) >= 0.5, `座位 ${i} 與 ${j} 太近`);
    });

    await check(`場景「${S.name || id}」：地板貼圖、主機、AI 員工機器人（每種狀態）都能建出來`, () => {
      const T = S.pad && S.pad.tex;
      if (T) for (const spec of Object.values(T)) { assert(typeof spec.draw === 'function' && [].concat(spec.base).every(c => HEX.test(c))); spec.draw(fakeCtx(), rndOf(5), [].concat(spec.base)[0]); }
      if (S.pad && S.pad.underside) assert(['pedestal', 'rock', 'none'].includes(S.pad.underside.type));
      if (S.server) {
        const rack = new THREE.Group(), r = S.server(rack, helpers());
        assert(r && Array.isArray(r.leds || []) && meshCount(rack) >= 4 && meshCount(rack) <= 80, '主機零件數 ' + meshCount(rack));
        for (const k of ['smokeY', 'fireY']) if (r[k] != null) assert(finite(r[k]) && r[k] > 0 && r[k] < 3);
      }
      if (S.bot) botCheck(S);
    });

    await check(`場景「${S.name || id}」：每個角色都有自己的工作區域（位置合法、不擋住系統核心與主機、彼此不重疊）`, () => {
      const f = S.crew && S.crew.stations;
      if (S.layout && S.layout.shape === 'rect') assert(f, '矩形場景要宣告 crew.stations（每個角色的工作區域）');
      if (!f) return;
      const HH = hFor(S), all = typeof f === 'function' ? f(HH) : f, SH = HH.SHAPE, spots = [];
      for (const role of ROLES) {
        const list = all[role];
        assert(Array.isArray(list) && list.length >= 1, `${role} 沒有工作站`);
        for (const s of list) {
          assert(finite(s.x) && finite(s.z) && (s.yaw == null || finite(s.yaw)), `${role} 工作站座標不合法`);
          assert(typeof s.label === 'string' && s.label && typeof s.act === 'string' && s.act, `${role} 工作站要有 label 與 act`);
          assert(!s.sway || ['type', 'stir', 'wave', 'look', 'bob'].includes(s.sway), `${role} sway 不合法`);
          assert(!s.say || (Array.isArray(s.say) && s.say.length >= 2 && s.say.every(t => typeof t === 'string' && t.length >= 3 && t.length <= 40)), `${role} 工作站台詞不合法（至少 2 句、各 3～40 字）`);
          if (SH.type === 'rect') {
            assert(Math.abs(s.x) <= SH.hx - 0.1 && Math.abs(s.z) <= SH.hz - 0.1, `${role} 工作站超出區域 (${s.x}, ${s.z})`);
            assert(Math.hypot(s.x, s.z + 0.58) >= 0.7, `${role} 工作站太靠近系統核心`);
            assert(Math.hypot(s.x, s.z - (SH.rz - 0.62)) >= 0.5, `${role} 工作站太靠近主機`);
            assert(Math.abs(s.x) >= SH.rx - 0.7 || Math.abs(s.z) >= SH.rz - 0.7, `${role} 工作站要在區域外圈（貼近牆邊），中央留給工位`);
          }
          spots.push([role, s.x, s.z]);
        }
      }
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) assert(Math.hypot(spots[i][1] - spots[j][1], spots[i][2] - spots[j][2]) >= 0.45, `工作站重疊：${spots[i][0]} 與 ${spots[j][0]}`);
    });

    await check(`場景「${S.name || id}」：職稱與台詞齊全（7 個角色各至少 20 句：平常 ≥10、黃燈 ≥4、冒煙 ≥3、著火 ≥3，不重複）`, () => {
      assert(S.crew, '缺 crew');
      if (S.crew.titles) for (const r of ROLES) assert(typeof S.crew.titles[r] === 'string' && S.crew.titles[r], '缺職稱 ' + r);
      // 沒有自己台詞的場景（浮島）沿用 crew.js 的預設台詞，一樣要符合規定
      const lines = S.crew.lines || DEFAULT_LINES;
      for (const r of ROLES) {
        let total = 0;
        for (const m of MOODS) {
          const list = lines[r] && lines[r][m];
          assert(Array.isArray(list) && list.length >= MIN_MOOD[m] && list.every(s => typeof s === 'string' && s.length >= 4 && s.length <= 60), `台詞 ${r}.${m} 不合法（至少 ${MIN_MOOD[m]} 句、各 4～60 字）`);
          assert.equal(new Set(list).size, list.length, `台詞 ${r}.${m} 有重複`);
          total += list.length;
        }
        assert(total >= 20, `${r} 只有 ${total} 句台詞，至少要 20 句`);
      }
    });
  }

  console.log(`v1.44 場景包：${count} 項檢查通過（${Object.keys(scenes).length} 個場景）`);
})().catch(e => { console.error(e); process.exitCode = 1; });
