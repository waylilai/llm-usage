// =============================================================
//  3D 街機房間底座
//    createRoomHost  建立一間房間要用的東西：renderer、場景、相機、燈光，以及一次釋放全部資源的 dispose
//    startGame3D     啟動一款 3D 遊戲（def.mode === '3d'）：建畫布 → 建房間 → 呼叫 def.create(DF, host)
//                    stop() 會依序釋放遊戲、房間、畫布；重複呼叫是安全的
//  每款遊戲用「全新的畫布」：WebGL context 釋放後，同一塊畫布不能再建立新的 context。
//  遊戲的規則（計分、判定）寫在各自的 rooms/*.js，且不依賴 THREE，方便在 Node 測試。
// =============================================================
(function () {
  const W = 480, H = 360;     // 與 2D 遊戲相同的邏輯大小，pointer 座標也用這個範圍

  function createRoomHost({ canvas, THREE }) {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); }
    catch (e) { return { ok: false, error: e, scene: null, camera: null, renderer: null, setSize() {}, render() {}, dispose() {} }; }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const warm = new THREE.PointLight(0xffd9a0, 1.1, 40, 0);   // decay 0：r160 預設平方衰減會讓房間幾乎沒有點光
    warm.position.set(0, 4, 2);
    scene.add(warm);

    let disposed = false;
    function setSize(w = W, h = H, dpr = 1) {
      renderer.setPixelRatio(Math.min(dpr || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    setSize(W, H, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);

    // 釋放房間裡所有幾何、材質與貼圖；每個東西只釋放一次（材質可能被多個網格共用）
    function dispose() {
      if (disposed) return; disposed = true;
      const seen = new Set();
      const free = o => { if (o && !seen.has(o) && typeof o.dispose === 'function') { seen.add(o); o.dispose(); } };
      scene.traverse(o => {
        free(o.geometry);
        for (const m of [].concat(o.material || [])) {
          if (!m) continue;
          for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) free(m[k]);
          free(m);
        }
      });
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    }
    return { ok: true, THREE, scene, camera, renderer, setSize, render: () => renderer.render(scene, camera), dispose };
  }

  function scoreboard(ctx,text,accent){
    const title=accent==='#7cfac5'?'POWER  HITTER':accent==='#ffbe59'?'SKYLINE  23':'CANDY  CLUB';
    ctx.clearRect(0,0,512,128);
    const glass=ctx.createLinearGradient(0,0,0,128);
    glass.addColorStop(0,'#334265');glass.addColorStop(1,'#080e26');
    ctx.fillStyle=glass;ctx.beginPath();ctx.roundRect(4,4,504,120,22);ctx.fill();
    ctx.strokeStyle=accent;ctx.lineWidth=5;ctx.stroke();
    ctx.fillStyle=accent;ctx.textAlign='center';ctx.font='900 23px sans-serif';
    ctx.fillText(title,256,36);
    for(let i=0;i<6;i++)for(const s of [-1,1])ctx.fillRect(251+s*(128+i*17),21,10,14);
    ctx.fillStyle='#fff9e8';ctx.font='900 49px sans-serif';ctx.fillText(text,256,98,460);
  }
  function startGame3D({ def, DF, THREE, makeCanvas }) {
    const canvas = makeCanvas();
    const drop = () => { if (canvas && canvas.remove) canvas.remove(); };
    const host = createRoomHost({ canvas, THREE });
    if (!host.ok) { drop(); return { ok: false, error: host.error }; }
    let game;
    try {
      host.setSize(W, H, Math.min(2, window.devicePixelRatio || 1));
      game = def.create(DF, host);
    }
    catch (e) { host.dispose(); drop(); return { ok: false, error: e }; }
    let stopped = false;
    return {
      ok: true, game, host, canvas,
      stop() {
        if (stopped) return; stopped = true;
        try { if (game.destroy) game.destroy(); } catch { /* 遊戲自己的清理失敗，仍要釋放房間 */ }
        host.dispose();
        drop();
      }
    };
  }

  window.IslandGames3D = { createRoomHost, startGame3D, scoreboard, W, H };
})();
