// 🏀 投籃機（3D 房間）
// 規則（createHoopsRules）不碰 THREE，Node 測試可直接跑。
// 滑投或蓄力，三關累積得分。
(function () {
  'use strict';

  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  // 三關共用一座機台。球穿過籃框高度時才判定，壓哨球也算。
  function createRush(DF) {
    const targets = DF.id==='easy' ? [6,16,28] : DF.id==='hard' ? [16,38,64] : [10,24,42];
    const balls=[];
    let powerClock=0, level=0, time=25, t=0, score=0, hits=0, shots=0, combo=0, record=0;
    let done=false, aim=0, power=0, held=false, wait=0, hint='', flash=0;
    const hoop=()=>level===0?0:Math.sin(t*(level===1?1.45:2.2))*(level===1?.65:.95);
    function shoot(x,p) {
      if(done||time<=0||wait>0)return;
      wait=.22;
      balls.push({age:0,x:clamp(x,-1.6,1.6),power:p,points:time<=10?3:2});
      window.islandSound?.cue('action');
    }
    return {
      update(dt) {
        if(done)return;
        t+=dt; time=Math.max(0,time-dt); wait=Math.max(0,wait-dt);flash-=dt;
        if(held)power=1-Math.abs(1-((powerClock+=dt*1.55)%2));
        for(const b of balls) {
          b.age+=dt;
          if(!b.judged && b.age>=.64) {
            b.judged=true;shots++;
            const dx=b.x-hoop(), dz=(b.power-.7)*2.4;
            b.hit=Math.hypot(dx,dz)<(DF.id==='easy'?.49:DF.id==='hard'?.26:.35);
            flash=.48;
            if(b.hit) {
              hits++;combo++;record=Math.max(record,combo);
              score+=b.points; hint='命中 +'+b.points;
            } else {
              combo=0;
              hint=Math.abs(dx)>Math.abs(dz)?(dx>0?'偏右':'偏左'):(dz<0?'太短':'太遠');
            }
          }
        }
        while(balls[0]?.age>1.03)balls.shift();
        if(time<=0 && !balls.length) {
          held=false;
          if(score<targets[level] || level===2)done=true;
          else { level++;time=25;hint='晉級！';flash=1.4; }
        }
      },
      shoot, aim(x){aim=clamp(x,-1.6,1.6);},
      charge(on) {
        if(on&&!held){held=true;powerClock=power=0;}
        else if(!on&&held){held=false;shoot(aim,power);}
      },
      cancel(){held=false;power=0;},
      state:()=>({balls,aim,power,hoopX:hoop(),shots,hits,combo,record,time,goal:targets[level],level:level+1,hint:flash>0?hint:''}),
      done:()=>done,score:()=>score
    };
  }

  function create(DF, host) {
    const T = host.THREE, scene = host.scene, cam = host.camera;
    const rules = createRush(DF);
    const mat = (c) => new T.MeshLambertMaterial({ color: c });
    const add = (geo, color, x, y, z) => { const m = new T.Mesh(geo, mat(color)); m.position.set(x, y, z); scene.add(m); return m; };

    // 房間：地板、後牆、側牆
    scene.background = new T.Color(0x10162b);
    const floor = add(new T.PlaneGeometry(14, 14), 0xff9955, 0, 0, -3); floor.rotation.x = -Math.PI / 2;
    const line = add(new T.RingGeometry(1.7, 1.8, 40), 0xffffff, 0, 0.02, -4.2); line.rotation.x = -Math.PI / 2;     // 罰球圈
    const mural = add(new T.BoxGeometry(14, 7, 0.3), 0x2648b8, 0, 3.5, -7);
    add(new T.BoxGeometry(0.3, 7, 14), 0x17376b, -7, 3.5, -3);
    add(new T.BoxGeometry(0.3, 7, 14), 0x17376b, 7, 3.5, -3);
    add(new T.BoxGeometry(14, 0.3, 14), 0x172452, 0, 7, -3);                  // 天花板
    for (const x of [-4, 0, 4]) { const l = new T.Mesh(new T.BoxGeometry(0.6, 0.1, 8), new T.MeshBasicMaterial({ color: 0xfff3c4 })); l.position.set(x, 6.8, -3); scene.add(l); }
    if (window.arcadeArt) {
      for(const [mesh,kind] of [[mural,'wall'],[floor,'floor']]){
        mesh.material.color.set(0xffffff);
        mesh.material.map=window.arcadeArt(T,'hoops',kind);
      }
    }
    const lamp = new T.PointLight(0xffffff, 1.5, 0, 0); lamp.position.set(0, 6, -2); scene.add(lamp);
    // 籃板與籃框
    const board = add(new T.BoxGeometry(2.4, 1.5, 0.1), 0xffffff, 0, 3.4, -5.6);
    const hoop = add(new T.TorusGeometry(0.4, 0.04, 8, 24), 0xff6a1a, 0, 2.9, -5.0); hoop.rotation.x = Math.PI / 2;
    const net = new T.Group();
    scene.add(net);
    for (let i=0;i<5;i++) {
      const loop = new T.Mesh(new T.TorusGeometry(.39-i*.032,.012,6,24),mat(0xfff7dc));
      loop.rotation.x = Math.PI/2; loop.position.set(0,2.85-i*.095,-5); net.add(loop);
    }
    for (const side of [-1,1]) {
      for (let i=0;i<3;i++) add(new T.BoxGeometry(.08,4-i*.4,.1),i%2?0xffc948:0x84e6ff,side*(2.35+i*.18),2.6,-6.78);
      add(new T.BoxGeometry(.05,.025,7),0xfff5eb,side*1.8,.02,-2.8);
    }
    add(new T.BoxGeometry(2,.1,.04),0x21324e,0,1.42,-2);
    add(new T.BoxGeometry(.6,.1,.04),0x56efbc,.4,1.42,-1.94);
    const needle = add(new T.BoxGeometry(.055,.23,.05),0xffda62,-1,1.42,-1.88);
    const targetFrame = new T.Group();scene.add(targetFrame);
    for(const sign of [-1,1]){
      for(const [x,y,w,h] of [[sign*.51,3.28,.05,.76],[0,3.28+sign*.36,1.06,.05]]){
        const strip=new T.Mesh(new T.BoxGeometry(w,h,.03),mat(0xf04724));
        strip.position.set(x,y,-5.52);targetFrame.add(strip);
      }
    }
    // 球與球架
    const sight = add(new T.RingGeometry(.13,.16,24),0x14a8be,0,3.28,-5.28);
    const ball = add(new T.SphereGeometry(0.22, 18, 14), 0xe8742a, 0, 1.0, 1.8);
    add(new T.BoxGeometry(2.2, 0.15, 0.9), 0x444444, 0, 0.7, 1.8);

    cam.position.set(0, 2.4, 5.0); cam.lookAt(0, 2.8, -5);

    let tex = null, ctx = null, shown = '';
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      ctx = c.getContext('2d'); tex = new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
      const spr = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
      spr.material.depthTest=false;spr.material.depthWrite=false;spr.renderOrder=12;
      spr.position.set(0, 6.56, -6.8); spr.scale.set(6, 1.5, 1); scene.add(spr);
    }
    function label(text) {
      if (!ctx || text === shown) return;
      shown = text;
      window.IslandGames3D.scoreboard(ctx,text,'#ffbe59');
      tex.needsUpdate = true;
    }

    const rack=[ball];
    for(let i=1;i<6;i++)rack.push(add(new T.SphereGeometry(.22,18,14),0xf78435,0,1,1.8));
    for(const m of rack) {
      for(let i=0;i<2;i++){
        const seam=new T.Mesh(new T.TorusGeometry(.22,.009,6,24),mat(0x482539));
        seam.rotation.y=i*Math.PI/2;m.add(seam);
      }
    }
    let aim=0, start=null, left=false, right=false;
    const move=x=>{aim=clamp(x,-1.6,1.6);rules.aim(aim);};
    const effect=window.arcadeStage?.(host,'hoops',{board,net,rack});
    return {
      update(dt){
        move(aim+(Number(right)-Number(left))*dt*2.4);
        rules.update(dt);
      },
      render(){
        const s=rules.state();
        targetFrame.position.x=hoop.position.x=board.position.x=net.position.x=s.hoopX;
        sight.position.x=s.aim;
        needle.position.x=s.power*2-1;
        rack.forEach((m,i)=>{
          const b=s.balls[i];m.visible=!!b||i===s.balls.length;
          if(!b){m.position.set(s.aim*.38,1.28,1.65);return;}
          const u=b.age/.64, after=Math.max(0,u-1);
          const x=b.hit?b.x:b.x*(1+after*.5);
          const z=1.65-(6.65+(b.power-.7)*2.4)*Math.min(1,u)+after*(b.hit?0:3);
          const y=1.28+1.62*u+6.2*u*(1-u);
          m.position.set(x*Math.min(1,.38+.62*u),Math.max(.23,y),z);
          m.rotation.x=-u*7;
        });
        label('第 '+s.level+' 關   '+Math.ceil(s.time)+' 秒   '+rules.score()+' / '+s.goal);
        effect?.(rules.score());
        host.render();
      },
      report(){
        const s=rules.state();
        return {attempts:s.shots,live:'第 '+s.level+' 關 '+rules.score()+'/'+s.goal+' · '+Math.ceil(s.time)+' 秒 '+(s.time<=10?'三分球':'兩分球')+' · '+(s.hint||'連進 '+s.combo),
          summary:(rules.score()>=s.goal?'全破！':'第 '+s.level+' 關')+' 命中 '+s.hits+'/'+s.shots+' · 最長連進 '+s.record};
      },
      score:rules.score,done:rules.done,
      destroy(){this.cancel();},
      cancel(){left=right=false;start=null;rules.cancel();},
      key(e,down){
        if(e.key==='ArrowLeft')left=down;
        if(e.key==='ArrowRight')right=down;
        if([' ','Enter'].includes(e.key)){e.preventDefault?.();rules.charge(down);}
      },
      pointer(x,y,type){
        if(type==='down'){start={x,y};rules.charge(true);}
        if(type==='move'||type==='down')move((x-240)/39);
        if(type==='up'&&start){
          const dy=start.y-y;
          move((x-240)/39);
          if(dy>40){rules.cancel();rules.shoot(aim,clamp(dy/200,0,1));}
          else rules.charge(false);
          start=null;
        }
      }
    };
  }

  window.createHoopsRules = createRush;
  (window.IslandRooms = window.IslandRooms || []).push({
    id: 'hoops', name: '投籃機', emoji: '🏀', roomName: '星光籃球館', tag: '街機', mode: '3d',
    desc: '瞄準、蓄力、投籃，三關累積得分，最後十秒每球三分',
    how: '從球往上滑約三分之一畫面，對準籃框放開。也可左右鍵瞄準，按住空白鍵到綠區放開。每關 25 秒，達標後籃框移動。', medals: [12, 32, 58], create
  });
})();
