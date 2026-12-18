// 🧸 夾娃娃機（3D 房間）
// 規則（createClawRules）不碰 THREE，Node 測試可直接跑。
// 玩法：用 ←↑↓→（或拖曳）移動夾爪，按空白鍵（或放開滑鼠）下爪。越靠近獎品，夾到的機率越高。
(function () {
  'use strict';

  const DROPS = { easy: 10, normal: 8, hard: 6 };

  const KINDS = [['small',20],['small',20],['medium',40],['medium',40],['large',80],['large',80]];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function createCrane(DF,rng=Math.random) {
    const prizes=KINDS.map(([kind,pts],i)=>({kind,pts,grabbed:false,
      x:(i%3-1)*.7+(rng()-.5)*.14,z:(i<3?-.6:.31)+(rng()-.5)*.13}));
    let x=-1,z=1,axis=0,moving=false,remaining=12,anim=0,dropsLeft=DROPS[DF.id]||8;
    let score=0,target=null,last=null,grip=false,streak=0;
    const done=()=>!anim && (!dropsLeft||prizes.every(p=>p.grabbed));
    const speed=DF.id==='hard'?1.24:DF.id==='easy'?.65:.9;
    const lock=()=>{
      if(anim||!moving||done())return;
      moving=false;
      if(!axis){axis=1;return;}
      anim=2.8;dropsLeft--;last=null;grip=false;
      target=prizes.filter(p=>!p.grabbed).sort((a,b)=>Math.hypot(x-a.x,z-a.z)-Math.hypot(x-b.x,z-b.z))[0];
    };
    return {
      hold(on){if(anim||done())return;if(on)moving=true;else lock();},
      cancel(){moving=false;},
      update(dt){
        if(done())return;
        if(!anim){
          remaining-=dt;
          if(moving){
            if(axis)z=Math.max(-1,z-speed*dt);else x=Math.min(1,x+speed*dt);
            if((axis?z===-1:x===1))lock();
          }
          if(remaining<=0){axis=1;moving=true;lock();}
          return;
        }
        anim=Math.max(0,anim-dt);
        if(anim<=2.05&&!last){
          const dist=Math.hypot(target.x-x,target.z-z);
          const radius=({small:.22,medium:.19,large:.16})[target.kind]/(DF.mul||1)**.45;
          grip=dist<=radius;
          last={dist,ok:grip,slip:!grip&&dist<radius*1.55};
          if(last.slip){
            target.x=clamp(target.x+(x-target.x)*.4,-.85,.85);
            target.z=clamp(target.z+(z-target.z)*.4,-.85,.85);
          }
          window.islandSound?.cue('action');
        }
        if(anim===0){
          if(grip){target.grabbed=true;score+=target.pts+5*streak++;}else streak=0;
          axis=0;x=-1;z=1;remaining=12;grip=false;
        }
      },
      score:()=>score,done,target:()=>target,
      state:()=>({x,z,axis,moving,remaining,anim,animating:anim>0,prizes,dropsLeft,lastResult:last,grip,streak})
    };
  }


  function create(DF, host) {
    const T = host.THREE, scene = host.scene, cam = host.camera;
    const rules = createCrane(DF);
    const mat = (c) => new T.MeshLambertMaterial({ color: c });
    const add = (geo, color, x, y, z) => { const m = new T.Mesh(geo, mat(color)); m.position.set(x, y, z); scene.add(m); return m; };

    // 遊樂場房間：地板、霓虹後牆、兩側牆、天花板燈
    scene.background = new T.Color(0x140a24);
    const room = add(new T.PlaneGeometry(40, 30), 0x7765ad, 0, 0, 0); room.rotation.x = -Math.PI / 2;
    const mural = add(new T.BoxGeometry(40, 16, 0.4), 0x682e58, 0, 8, -10);
    add(new T.BoxGeometry(0.4, 16, 30), 0x4a2759, -14, 8, 0);
    add(new T.BoxGeometry(0.4, 16, 30), 0x4a2759, 14, 8, 0);
    add(new T.BoxGeometry(40, 0.4, 30), 0x1a0d33, 0, 15, 0);
    for (const [nx, col] of [[-9, 0xff8ba7], [-3, 0x3ee8ff], [3, 0xffe03e], [9, 0x7dff3e]]) {
      const n = new T.Mesh(new T.BoxGeometry(3.2, 0.25, 0.1), new T.MeshBasicMaterial({ color: col })); n.position.set(nx, 11, -9.7); scene.add(n);
    }
    for (const lx of [-8, 0, 8]) { const l = new T.Mesh(new T.BoxGeometry(5, 0.1, 0.6), new T.MeshBasicMaterial({ color: 0xfff3c4 })); l.position.set(lx, 14.7, 2); scene.add(l); }
    if (window.arcadeArt) {
      for(const [mesh,kind] of [[mural,'wall'],[room,'floor']]){
        mesh.material.color.set(0xffffff);
        mesh.material.map=window.arcadeArt(T,'claw',kind);
      }
    }
    const lamp = new T.PointLight(0xffffff, 1.4, 0, 0); lamp.position.set(0, 12, 6); scene.add(lamp);
    // 機台：底座、四根柱子、頂板（玻璃用半透明）
    const SC = 3;                                           // 規則座標 -1..1 對應 3D 座標 -3..3
    add(new T.BoxGeometry(8, 0.6, 8), 0xff81b2, 0, 0.3, 0);
    for (const [px, pz] of [[-3.8, -3.8], [3.8, -3.8], [-3.8, 3.8], [3.8, 3.8]]) add(new T.BoxGeometry(0.3, 6, 0.3), 0x7df5d5, px, 3.6, pz);
    add(new T.BoxGeometry(8, 0.4, 8), 0xff81b2, 0, 6.8, 0);
    const glass = new T.Mesh(new T.BoxGeometry(7.6, 6, 7.6), new T.MeshLambertMaterial({ color: 0x9ad7ff, transparent: true, opacity: 0.12 }));
    glass.position.set(0, 3.6, 0); scene.add(glass);
    add(new T.BoxGeometry(1.6, 0.1, 1.6), 0x222222, 3.0, 0.62, 3.0);   // 出口

    // 獎品
    const COLORS = { small: 0xffd166, medium: 0x06d6a0, large: 0xef476f };
    const SIZE = { small: 0.45, medium: 0.7, large: 1.0 };
    const initial = rules.state().dropsLeft;
    const marker = add(new T.RingGeometry(.38,.46,40),0xfff49a,0,.64,0);
    marker.rotation.x = -Math.PI/2;
    const meshes = rules.state().prizes.map((p,i) => {
      const m = new T.Mesh(new T.SphereGeometry(SIZE[p.kind], 16, 12), mat(COLORS[p.kind]));
      const size = SIZE[p.kind];
      for (const side of [-1,1]) {
        const ear = new T.Mesh(new T.SphereGeometry(size*.36,12,8),mat(COLORS[p.kind]));
        ear.position.set(side*size*.62,size*.72,0); m.add(ear);
        const eye = new T.Mesh(new T.SphereGeometry(size*.1,10,8),mat(0x291b4f));
        eye.position.set(side*size*.36,size*.16,size*.92); m.add(eye);
      }
      const nose = new T.Mesh(new T.SphereGeometry(size*.18,12,8),mat(0xffedcd));
      nose.position.set(0,-.12*size,size); m.add(nose);
      m.position.set(p.x * SC, 0.6 + SIZE[p.kind], p.z * SC); scene.add(m); return m;
    });

    // 夾爪：滑軌、繩、爪頭
    const rail = add(new T.BoxGeometry(7.6, 0.2, 0.2), 0x888888, 0, 6.4, 0);
    const head = add(new T.BoxGeometry(0.8, 0.4, 0.8), 0xcccccc, 0, 6.0, 0);
    const rope = add(new T.CylinderGeometry(0.04, 0.04, 1, 6), 0xaaaaaa, 0, 5.5, 0);
    const clawL = add(new T.BoxGeometry(0.12, 0.9, 0.12), 0xeeeeee, -0.35, 5.5, 0);
    const clawR = add(new T.BoxGeometry(0.12, 0.9, 0.12), 0xeeeeee, 0.35, 5.5, 0);

    cam.position.set(1.6, 7.1, 15.4); cam.lookAt(1.6, 3.4, 0);

    let tex = null, ctx = null, shown = '';
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      ctx = c.getContext('2d'); tex = new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
      const spr = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
      spr.material.depthTest=false;spr.material.depthWrite=false;spr.renderOrder=12;
      spr.position.set(0, 8.2, 0); spr.scale.set(7, 1.75, 1); scene.add(spr);
    }
    function label(text) {
      if (!ctx || text === shown) return;
      shown = text;
      window.IslandGames3D.scoreboard(ctx,text,'#ff9ad1');
      tex.needsUpdate = true;
    }

    // 右側俯視雷達，使用和機台相同的座標，避免後排被遮擋。
    let radar, map;
    if(typeof document!=='undefined'){
      const c=document.createElement('canvas');c.width=c.height=256;
      radar=c.getContext('2d');map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
      const screen=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:false}));
      screen.scale.set(4.6,4.6,1);screen.position.set(7.04,3.85,0);screen.renderOrder=10;scene.add(screen);
    }
    let mapX, mapZ, mapTime, mapScore;
    function drawMap(s){
      if(!radar)return;
      const score=rules.score(), lifted=s.animating&&s.anim<=2.05;
      if(mapX===s.x && mapZ===s.z && mapTime===lifted && mapScore===score)return;
      mapX=s.x;mapZ=s.z;mapTime=lifted;mapScore=score;
      radar.fillStyle='#10132eee';radar.fillRect(0,0,256,256);
      radar.strokeStyle='#66e8da';radar.lineWidth=6;radar.strokeRect(3,3,250,250);
      radar.fillStyle='#78a6e444';
      for(let j=32;j<256;j+=32){radar.fillRect(j,4,1,248);radar.fillRect(4,j,248,1);}
      for(const p of s.prizes)if(!p.grabbed){
        radar.fillStyle='#'+COLORS[p.kind].toString(16).padStart(6,'0');
        radar.beginPath();radar.arc(128+108*p.x,128+108*p.z,17+SIZE[p.kind]*7,0,Math.PI*2);radar.fill();
        radar.fillStyle='#18152e';radar.font='bold 21px sans-serif';radar.textAlign='center';
        radar.fillText(p.pts,128+108*p.x,135+108*p.z);
      }
      radar.fillStyle='#ffffff';radar.fillRect(126+s.x*108,0,4,256);
      radar.fillRect(0,126+s.z*108,256,4);map.needsUpdate=true;
    }
    const effect=window.arcadeStage?.(host,'claw',{head,meshes,clawL,clawR});
    return {
      update:rules.update,
      render(){
        const s=rules.state(),a=s.anim, r=s.lastResult;
        const travel=s.animating?clamp((1.3-a)/.85,0,1):0;
        const px=s.x*SC+(3-s.x*SC)*travel,pz=s.z*SC+(3-s.z*SC)*travel;
        const y=5.5-4.1*(s.animating?clamp(Math.min(2.8-a,a-1.3)/.75,0,1):0);
        marker.position.set(px,.64,pz);
        rail.position.z=pz;head.position.set(px,6,pz);
        rope.position.set(px,(6+y)/2,pz);rope.scale.y=6-y;
        const gap=s.animating&&a<2.05&&a>.45?.31:.66;
        clawL.position.set(px-gap,y,pz);clawR.position.set(px+gap,y,pz);
        clawL.rotation.z=-gap;clawR.rotation.z=gap;
        s.prizes.forEach((p,i)=>{
          const carry=s.animating&&rules.target()===p&&(s.grip||(r?.slip&&a>1.65));
          meshes[i].visible=!p.grabbed;
          if(carry) meshes[i].position.set(px,Math.max(.6+SIZE[p.kind],Math.max(.6+SIZE[p.kind],y-.6)-5*Math.max(0,1-a/.45)**2),pz);
          else meshes[i].position.set(p.x*SC,.6+SIZE[p.kind],p.z*SC);
        });
        drawMap(s);
        label(rules.done()?'出貨完成':s.animating?(r?.ok?'送往出口':r?.slip?'滑落了':'下爪中'):
          Math.ceil(s.remaining)+' 秒  '+(s.axis?'② 往後 ↑':'① 往右 →'));
        effect?.(rules.score());
        host.render();
      },
      cancel:rules.cancel,
      report(){
        const s=rules.state(), r=s.lastResult;
        const tip=s.animating?(r?.ok?'運送中':r?.slip?'娃娃滑落':'夾取中'):
          (s.axis?'② 按住往後，放開下爪':'① 按住往右，放開定位');
        return {attempts:initial-s.dropsLeft-Number(s.animating),
          live:'剩 '+s.dropsLeft+' 次 · '+tip+' · 連夾 '+s.streak,
          summary:'帶回 '+s.prizes.filter(p=>p.grabbed).length+' / 6 隻娃娃'};
      },
      score:rules.score,done:rules.done,
      destroy(){this.cancel();},
      key(e,down){if([' ','Enter','ArrowRight','ArrowUp'].includes(e.key)){e.preventDefault?.();rules.hold(down);}},
      pointer(x,y,type){if(type!=='move')rules.hold(type==='down');}
    };
  }
  window.createClawRules = createCrane;
  (window.IslandRooms = window.IslandRooms || []).push({
    id: 'claw', name: '夾娃娃機', emoji: '🧸', roomName: '糖果娃娃房', tag: '街機', mode: '3d',
    desc: '兩段定位，每次 12 秒，連續出貨加分',
    how: '看右側雷達，按住畫面或空白鍵向右移，放開鎖定。再按住往後移，放開下爪。精準對中才能夾起，大娃娃較難。', medals: [60, 140, 240], create
  });
})();
