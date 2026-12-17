// ⚾ 打棒球（3D 房間）
// 規則（createBattingRules）不碰 THREE，Node 測試可直接跑；房間（create）負責畫面。
// 玩法：投手共投 10 球。球到達本壘板的瞬間按下揮棒（空白鍵／點畫面）。時機越準分數越高。
(function () {
  'use strict';

  const PITCHES = 10, FIRST = 1.0, GAP = 2.2, FLIGHT = 1.1, LATE = 0.3;
  // [容許誤差秒, 結果, 分數]
  const TIERS = [[0.06, 'home', 150], [0.12, 'hit', 80], [0.2, 'foul', 20], [0.3, 'miss', 0]];

  function createBattingRules(DF, rng, arcade=false) {
    rng = rng || Math.random;
    const mul = DF.mul || 1;
    const pitches = [];
    for (let i = 0; i < PITCHES; i++) {
      const breaking = arcade ? i>=3 && rng()<.48 : DF.id === 'hard' && rng() < 0.3;
      const flight = (FLIGHT / mul) * (breaking ? 1.25 : 1) * (arcade && i>=6 ? .78 : 1);
      const release = FIRST + GAP * i;
      const lane=arcade && i ? Math.floor(rng()*3)-1 : 0;
      pitches.push({ lane, release, flight, arrival: release + flight, breaking, result: null });
    }
    let t = 0, score = 0, last = null;

    const open = () => pitches.find(p => !p.result);
    const done = () => pitches.every(p => p.result);

    let streak=0, best=0, bases=0, runs=0;
    function resolve(p, result, pts) {
      p.result=result;
      if(result==='home'||result==='hit'){
        streak++;best=Math.max(best,streak);
        if(result==='home'){runs+=bases+1;bases=0;}
        else if(bases===3)runs++;
        else bases++;
      }else streak=0;
      p.points=pts+(arcade&&streak?Math.min(streak-1,4)*20+(result==='home'?50:0):0);
      score+=p.points;last=result;
    }

    return {
      update(dt) {
        if (done()) return;
        t += dt;
        // 沒揮棒的球：過了到達時間 + 寬限就算好球
        for (const p of pitches) if (!p.result && t > p.arrival + LATE) resolve(p, 'strike', 0);
      },
      swing(lane=0) {
        if (done()) return;
        const p = open();
        if (!p || t < p.release) return;            // 球還沒投出：忽略，不浪費球
        p.error=t-p.arrival;
        if(arcade && lane!==p.lane){p.wrong=true;resolve(p,'miss',0);return;}
        const err = Math.abs(p.error);
        const tier = TIERS.find(x => err <= x[0]);
        if (tier) resolve(p, tier[1], tier[2]); else resolve(p, 'miss', 0);
      },
      score: () => score,
      done,
      lastResult: () => last,
      state: () => ({ t, pitches, streak, best, bases, runs, index: pitches.findIndex(p => !p.result) }),
      // 目前在飛的球：progress 0（投手手上）→ 1（本壘板）
      ball() {
        const p = open();
        if (!p || t < p.release) return { active: false };
        return { active: true, progress: Math.min(1.15, (t - p.release) / p.flight), breaking: p.breaking };
      }
    };
  }

  const LABEL = { home: '全壘打！', hit: '安打', foul: '界外', miss: '揮空', strike: '好球', null: '' };

  function create(DF, host) {
    const T = host.THREE, scene = host.scene, cam = host.camera;
    const rules = createBattingRules(DF, Math.random, true);

    const mat = (c) => new T.MeshLambertMaterial({ color: c });
    const add = (geo, color, x, y, z) => { const m = new T.Mesh(geo, mat(color)); m.position.set(x, y, z); scene.add(m); return m; };

    // 場地
    // 室內打擊練習場：人工草皮地板、兩側球網牆、後牆、天花板與燈條
    scene.background = new T.Color(0x0e1420);
    const ground = add(new T.PlaneGeometry(10, 24), 0x279e81, 0, 0, -7); ground.rotation.x = -Math.PI / 2;
    const dirt = add(new T.CircleGeometry(3.2, 32), 0xe8955f, 0, 0.01, 0); dirt.rotation.x = -Math.PI / 2;
    const plate = add(new T.CylinderGeometry(0.35, 0.35, 0.04, 5), 0xffffff, 0, 0.04, 0);
    const mound = add(new T.CylinderGeometry(0.8, 1.0, 0.25, 20), 0xe8955f, 0, 0.12, -9);
    const net = new T.MeshLambertMaterial({ color: 0x197566, transparent: true, opacity: 0.55 });
    for (const sx of [-5, 5]) { const w = new T.Mesh(new T.BoxGeometry(0.15, 6, 24), net); w.position.set(sx, 3, -7); scene.add(w); }
    const mural = add(new T.BoxGeometry(10.3, 6, 0.3), 0x154559, 0, 3, -19);                 // 後牆
    add(new T.BoxGeometry(3, 2.2, 0.1), 0xf1f1f1, 0, 2.6, -18.8);              // 好球帶看板
    add(new T.BoxGeometry(2.6, 1.8, 0.12), 0xff5849, 0, 2.6, -18.75);
    add(new T.BoxGeometry(10.3, 0.3, 24), 0x183d48, 0, 6, -7);                 // 天花板
    for (const z of [-1, -7, -13]) { const l = new T.Mesh(new T.BoxGeometry(6, 0.1, 0.6), new T.MeshBasicMaterial({ color: 0xfff3c4 })); l.position.set(0, 5.8, z); scene.add(l); }
    if (window.arcadeArt) {
      net.map=window.arcadeArt(T,'batting','net',true);
      net.transparent=false;net.opacity=1;net.color.set(0xffffff);
      dirt.material.color.set(0xffffff);
      dirt.material.map=window.arcadeArt(T,'batting','clay',true);
      for(const [mesh,kind] of [[mural,'wall'],[ground,'floor']]){
        mesh.material.color.set(0xffffff);
        mesh.material.map=window.arcadeArt(T,'batting',kind);
      }
    }
    const lamp = new T.PointLight(0xffffff, 1.6, 0, 0); lamp.position.set(0, 5, -6); scene.add(lamp);
    for (const side of [-1,1]) {
      add(new T.BoxGeometry(.055,.02,14),0xfff2cb,side*1.3,.026,-5);
      for (let i=0;i<6;i++) add(new T.BoxGeometry(.08,5.9,.06),0x68b6ba,side*4.85,2.95,2-i*3.2);
      add(new T.CylinderGeometry(.09,.105,.48,10),0xeef4ff,side*.13,.43,-9);
    }
    const arm = add(new T.CylinderGeometry(.075,.09,.6,10),0xffbf93,.32,1.13,-9);
    add(new T.SphereGeometry(.23,16,10),0xef476f,0,1.59,-9);
    add(new T.BoxGeometry(.38,.04,.3),0x94304f,0,1.57,-8.84);
    const zone=new T.Mesh(new T.RingGeometry(.235,.28,40),new T.MeshBasicMaterial({color:0xffe24b}));
    zone.position.set(0,.9,.02);scene.add(zone);
    // 投手（簡單人形）
    add(new T.CylinderGeometry(0.22, 0.26, 0.9, 12), 0xd24b4b, 0, 0.8, -9);
    add(new T.SphereGeometry(0.2, 12, 10), 0xf0c8a0, 0, 1.45, -9);

    // 球、球棒
    const ball = new T.Mesh(new T.SphereGeometry(0.11, 14, 12), mat(0xffffff)); ball.visible = false; scene.add(ball);
    const bat = new T.Group();
    const barrel = new T.Mesh(new T.CylinderGeometry(0.05, 0.08, 1.0, 12), mat(0xc88a3c)); barrel.position.y = 0.5; bat.add(barrel);
    bat.position.set(-0.7, 1.0, 0.2); bat.rotation.z = 0.6; scene.add(bat);

    cam.position.set(0, 1.7, 3.4); cam.lookAt(0, 1.0, -6);

    // 文字（計分板）：只有在有 document 時才建（Node 測試沒有）
    let tex = null, ctx = null, shownText = '';
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      ctx = c.getContext('2d'); tex = new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
      const spr = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
      spr.material.depthTest=false;spr.material.depthWrite=false;spr.renderOrder=12;
      spr.position.set(0, 5.15, -8); spr.scale.set(5.4, 1.35, 1); scene.add(spr);
    }
    function label(text) {
      if (!ctx || text === shownText) return;
      shownText = text;
      window.IslandGames3D.scoreboard(ctx,text,'#7cfac5');
      tex.needsUpdate = true;
    }

    let swingT=99,flyT=99,flyKind=null,lane=0,hitLane=0;
    const guides=[-1,0,1].map(side=>{
      const frame=new T.Mesh(new T.RingGeometry(.24,.258,40),new T.MeshBasicMaterial({color:0xc8fff4,transparent:true,opacity:.83}));
      frame.position.set(side*.75,.9,0);scene.add(frame);
      return frame;
    });
    const runners=[-1,0,1].map(side=>{
      const base=add(new T.BoxGeometry(.32,.32,.06),0xffcb4d,side*.57,2.1-Math.abs(side)*.25,-6);
      base.rotation.z=.785;return base;
    });
    function choose(x){lane=x<190?-1:x>290?1:0;}
    function doSwing() {
      if (rules.done()) return;
      const p = rules.state().pitches[rules.state().index];
      if(!p || rules.state().t<p.release)return;
      hitLane=lane;
      rules.swing(lane);
      swingT = 0;
      window.islandSound?.cue('action');
      if (p && p.result && p.result !== 'miss') { flyT = 0; flyKind = p.result; }   // 打到了才有飛行
    }

    const effect=window.arcadeStage?.(host,'batting',{bat,ball});
    return {
      update(dt) {
        rules.update(dt);
        swingT += dt; flyT += dt;

      },
      render() {
        const b = rules.ball();
        const pitch = rules.state().pitches[rules.state().index];
        const wind = pitch ? Math.max(0,1-Math.abs(pitch.release-rules.state().t)*2.5) : 0;
        arm.rotation.z = .35 + wind*2.45;
        arm.position.set(.25+.28*Math.sin(arm.rotation.z),1.18-.28*Math.cos(arm.rotation.z),-8.9);
        guides.forEach((m,i)=>{m.visible=lane!==i-1;});
        runners.forEach((m,i)=>{m.visible=rules.state().bases>i;});
        zone.position.x=lane*.75;
        zone.visible = true;
        const size=b.active ? 2-b.progress : 1;
        zone.scale.set(size,size,1);
        if (flyT < .82 && flyKind && !b.active) {            // 打擊後的飛行
          const far = flyKind === 'home' ? 15 : flyKind === 'hit' ? 10 : 5;   // 後牆在 z=-19 前
          const k = flyT / .82;
          ball.visible = true;
          ball.position.set(hitLane*.75+(flyKind === 'foul' ? -k * 8 : k * 2), 1 + Math.sin(k * Math.PI) * far * 0.3, -k * far);
        } else if (b.active) {
          ball.visible = true;
          const k = b.progress;
          const curve = b.breaking ? Math.sin(k * Math.PI) * 0.9 : 0;
          ball.position.set(curve+pitch.lane*.75*Math.min(1,k*1.6), 1.5 - 0.6 * k, -9 + 9 * k);
        } else ball.visible = false;
        bat.position.x = lane*.75-1.05;
        bat.rotation.z = swingT < 0.25 ? 0.6 - (swingT / 0.25) * 2.2 : 0.6;
        const s = rules.state();
        const n = Math.min(PITCHES, s.index < 0 ? PITCHES : s.index + 1);
        label(rules.done() ? `結束 ${rules.score()} 分` : `第 ${n}/${PITCHES} 球  ${rules.score()} 分  ${LABEL[rules.lastResult()] || ''}`);
        effect?.(rules.score());
        host.render();
      },
      report() {
        const {pitches,index,t,streak,runs,best} = rules.state(), p = pitches[index];
        const prev=pitches[index===-1?9:index-1];
        const feedback=!prev?'準備':prev.wrong?'球道錯誤':prev.result==='strike'?'未揮棒':prev.result==='home'?'全壘打！':(prev.error<0?'偏早':'偏晚')+Math.round(Math.abs(prev.error)*1000)+'ms';
        const count = kind => pitches.filter(x => x.result === kind).length;
        const tips = !p ? '收棒' : t < p.release ? feedback : Math.abs(t-p.arrival)<.12 ? '揮棒！' : t > p.arrival ? '太慢了' : p.breaking ? '變化球' : '直球';
        return { attempts:index < 0 ? PITCHES : index,
          live: '第 '+Math.min(10,index < 0 ? 10 : index+1)+' 球 · '+(p&&t>=p.release?['左','中','右'][p.lane+1]+'道 ':'')+tips+' · '+streak+' 連擊 · '+runs+' 跑分',
          summary:'全壘打 '+count('home')+' · 安打 '+count('hit')+' · 最長連擊 '+best+' · 跑分 '+runs };
      },
      score: () => rules.score(),
      done: () => rules.done(),
      key(e, down) {
        if(down&&e.key==='ArrowLeft')lane=Math.max(-1,lane-1);
        if(down&&e.key==='ArrowRight')lane=Math.min(1,lane+1);
        if (down && (e.key === ' ' || e.key === 'Enter')) { if (e.preventDefault) e.preventDefault(); doSwing(); } },
      pointer(x,y,type){if(type!=='up')choose(x);if(type==='down')doSwing();},
      destroy() { /* 資源由 host.dispose 統一釋放 */ }
    };
  }

  window.createBattingRules = createBattingRules;
  (window.IslandRooms = window.IslandRooms || []).push({
    id: 'batting', name: '打棒球', emoji: '⚾', roomName: '王牌打擊室', tag: '街機', mode: '3d',
    desc: '十球打擊賽 · 選球道、挑戰變化球與滿壘全壘打',
    how: '左右鍵選球道，球到光圈時按空白鍵，或直接點左、中、右光圈。第 4 球起有變化球，最後 4 球加速。連續安打加分。', medals: [300, 700, 1200], create
  });
})();
