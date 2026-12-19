// 獨立於監控清單與光軌，每三間房新增一列。
window.buildArcadeCenter = function({T, CSS2DObject, group, pickables, bounds, top, sceneId = 'office', enter}) {
  const rooms = window.IslandRooms || [];
  const pitch = 6.05, x0 = bounds.max.x + 4.15, z0 = (bounds.min.z+bounds.max.z)/2;
  const anchors = [], moving = [];
  const cube = new T.BoxGeometry(), sphere = new T.SphereGeometry(1,12,8);
  const mats = new Map();
  const calmScene = sceneId === 'office' || sceneId === 'cafe' || sceneId === 'airport';
  rooms.forEach((def,i) => {
    const room = new T.Group();
    room.name = 'arcade-'+def.id;
    room.position.set(x0 + Math.floor(i/3)*pitch, top, z0+(i%3-(Math.min(3,rooms.length)-1)/2)*pitch);
    group.add(room);
    anchors.push(room.position.clone());
    // 依場景氛圍調和外殼主色：辦公室／咖啡廳／機場採較沉穩低飽和色系，避免霓虹撞色突兀
    const themes = calmScene ? {
      batting:['#1d313d','#3b8d79','#7fd4b0','#c47958','#eae2d2'],
      hoops:['#1f2c48','#b56949','#7fb7d4','#d4a85a','#ece6d8'],
      claw:['#2f273c','#b47692','#6fbdb5','#9c8ec8','#ece3cc']
    } : {
      batting:['#153c46','#44cb9b','#daf554','#ff7858','#ffefc6'],
      hoops:['#17266a','#ff743c','#93ddff','#ffcc44','#fff4d9'],
      claw:['#462244','#fa82b4','#7cead4','#bca5ff','#fff0bc']
    };
    const [navy,floor,color,trim,white]=themes[def.id]||Object.values(themes)[i%3];
    const skins = new Map();
    function skin(kind,x,y,z,w,h) {
      let mat = skins.get(kind);
      if (!mat) {
        const tex=window.arcadeArt(T,def.id,kind,true);
        mat=new T.MeshStandardMaterial({map:tex,roughness:.58,metalness:.06});
        skins.set(kind,mat);
      }
      const mesh=new T.Mesh(new T.PlaneGeometry(w,h),mat);
      mesh.position.set(x,y,z);
      mesh.receiveShadow=true;
      if(kind!=='wall')mesh.rotation.x=-Math.PI/2;
      room.add(mesh);
    }
    function part(x,y,z,w,h,d,c,geo=cube,lit=false) {
      const key=c+lit;
      if (!mats.has(key)) mats.set(key,lit
        ? new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:calmScene?.52:.76,roughness:.28,metalness:.08})
        : new T.MeshStandardMaterial({color:c,roughness:.46,metalness:.24}));
      const m=new T.Mesh(geo,mats.get(key));
      m.position.set(x,y,z);m.scale.set(w,h,d);
      m.castShadow=!lit;
      m.receiveShadow=true;
      room.add(m);
      return m;
    }
    const lamp=(x,y,z,w,h,d,c=color)=>part(x,y,z,w,h,d,c,cube,true);
    if (sceneId === 'island') {
      // 浮島專屬：海上漂浮碼頭基座＋四根入海支柱＋水面青光燈帶
      part(0,-.62,0,4.55,.22,4.45,'#2a394a');
      lamp(0,-.74,0,4.58,.055,4.48,'#3ff4e6');
      for (const sx of [-1.85,1.85]) for (const sz of [-1.8,1.8]) part(sx,-1.25,sz,.24,1.35,.24,'#3c4b5c');
    }
    part(0,-.32,0,4.25,.55,4.12,navy);
    lamp(0,-.19,0,4.28,.07,4.15);
    part(0,-.04,0,4.2,.1,4,floor);
    part(0,.94,-1.91,4.2,1.9,.14,navy);
    lamp(0,1.9,-1.91,4.24,.08,.2);
    lamp(0,1.69,-1.825,4.02,.11,.04,trim);
    skin('wall',0,.96,-1.835,4.06,1.75);
    skin('floor',0,.016,0,4,3.95);
    part(0,-.025,2,4.15,.16,.13,trim);
    for (const s of [-1,1]) {
      part(s*2,.28,0,.14,.6,4,trim);
      lamp(s*2,.59,0,.16,.05,4);
      part(s*1.96,1,-1.8,.2,2,.2,color);
      for(let j=0;j<3;j++) lamp(s*(1.25+j*.22),1,-1.82,.09,1.2-.22*j,.05,[color,trim,white][j]);
    }
    if(def.id==='hoops'){
      for(const x of [-.94,.94]){
        part(x,1.3,-1.42,1.48,.93,.12,white);
        part(x,1.28,-1.33,.67,.49,.08,'#ff6933');
        part(x,1.3,-1.27,.54,.36,.06,white);
        const ring=part(x,1,-.93,1,1,1,'#ff632b',new T.TorusGeometry(.34,.055,8,20));
        ring.rotation.x=Math.PI/2;
        part(x,.12,0,1.65,.14,2.7,navy);
        skin('floor',x,.196,0,1.64,2.69);
        for(let k=-1;k<=1;k++)part(x+k*.46,.4,1,.22,.22,.22,'#ff7225',sphere);
        part(x,.27,1.38,1.72,.5,.15,navy);
      }
      moving.push([part(0,1,0,.2,.2,.2,'#ff8035',sphere),'shot']);
    } else if(def.id==='batting'){
      for(const s of [-1,1]){
        lamp(s*.88,.025,0,.055,.025,3.65,white);
        for(let k=0;k<7;k++)part(s*1.88,1,-1.5+k*.5,.04,1.65,.04,'#b9e8df');
        part(s*1.88,1.83,0,.08,.08,3.65,navy);
      }
      part(0,.05,1.3,.48,.06,.48,white).rotation.y=.785;
      part(0,.7,-1.36,.62,1.35,.55,'#e74945');
      part(0,1.1,-1.02,.19,.19,.19,navy,sphere);
      for(const s of [-1,1]) lamp(s*1.87,1.84,0,.12,.07,3.65,trim);
      part(-.65,.65,1.28,.14,1.4,.14,'#ffbc61').rotation.z=.6;
      moving.push([part(0,1,0,.14,.14,.14,white,sphere),'pitch']);
    } else {
      for(const x of [-.95,.95]){
        part(x,.25,0,1.74,.5,2.55,color);
        part(x,1.82,0,1.74,.24,2.55,x<0?trim:floor);
        skin('roof',x,1.949,0,1.74,2.55);
        lamp(x,1.83,1.3,1.65,.12,.06,white);
        for(const s of [-1,1])part(x+s*.8,1,1.18,.09,1.55,.09,white);
        for(let k=0;k<6;k++)part(x+(k%3-1)*.48,.71,.65-Math.floor(k/3),.26,.26,.26,['#fcdd55','#73ecea','#ffacd9'][k%3],sphere);
        part(x,1.46,0,.1,.55,.1,white);
        for(const s of [-1,1])part(x+.11*s,1.18,0,.07,.36,.07,white).rotation.z=s*.55;
      }
    }
    const hit = part(0,.87,0,4.2,2.1,4,navy);
    hit.visible=false; hit.userData={type:'arcade',id:def.id};pickables.push(hit);
    // 每間房只按幾何與照明方式分批，用 instanceColor 保留個別顏色。
    const batches = new Map();
    room.updateMatrixWorld(true);
    for (const mesh of room.children) {
      if (!mesh.isMesh || mesh.material.map || mesh === hit || moving.some(([o])=>o===mesh)) continue;
      const key = mesh.geometry.uuid + mesh.material.type;
      if (!batches.has(key)) batches.set(key,[]);
      batches.get(key).push(mesh);
    }
    for (const parts of batches.values()) {
      if (parts.length<2) continue;
      const material = parts[0].material.clone();
      material.color.set(0xffffff);
      const batch = new T.InstancedMesh(parts[0].geometry,material,parts.length);
      batch.receiveShadow=true;
      parts.forEach((o,index)=>{
        batch.setMatrixAt(index,o.matrix);
        batch.setColorAt(index,o.material.color);
        room.remove(o);
      });
      batch.computeBoundingSphere();
      room.add(batch);
    }
    const btn=document.createElement('button');
    btn.className='arcade-sign';btn.dataset.room=def.id;
    btn.style.setProperty('--neon',color);
    btn.textContent=def.emoji+' '+def.roomName;
    btn.title=def.roomName;
    btn.dataset.symbol=def.emoji;
    btn.onclick=()=>enter(def.id);
    const sign=new CSS2DObject(btn);sign.position.set(0,.18,1.94);room.add(sign);
    bounds.expandByPoint(room.position.clone().add(new T.Vector3(2.15,2,2.12)));
    bounds.expandByPoint(room.position.clone().add(new T.Vector3(-2.15,-.55,-2.12)));
  });
  const liveMats = new Set();
  group.traverse(o => { if (o.material) for (const m of [].concat(o.material)) liveMats.add(m); });
  for (const m of mats.values()) if (!liveMats.has(m)) m.dispose();
  mats.clear();
  return { anchors, tick(t) {
    for (const [ball,type] of moving) {
      const f=t%1;
      if(type==='shot') ball.position.set(.94,.5+.5*f+1.15*Math.sin(Math.PI*f),1-1.94*f);
      else ball.position.set(0,1.1-.6*f,-.86+2.2*f);
    }
  }};
};
