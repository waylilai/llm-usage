// 辦公園區的庭園：依監控室實際範圍排樹，步道、草叢和接觸陰影共用一張貼圖。
window.addOfficeGarden = function(T,root,bounds,y,rand) {
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
  const w=size.x/2,d=size.z/2;
  const span=Math.max(size.x+22,size.z+20,36);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const g=canvas.getContext('2d'), scale=1024/span;
  g.translate(512,512);g.scale(scale,scale);
  function halo(x,z,r,color){
    const grad=g.createRadialGradient(x,z,0,x,z,r);
    grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
    g.fillStyle=grad;g.fillRect(x-r,z-r,r*2,r*2);
  }
  function path(offset,color,width) {
    g.beginPath();g.moveTo(-span*.56,d+offset+4);
    g.bezierCurveTo(-w-3,d+offset-4,-w+3,d+offset+2,0,d+offset);
    g.bezierCurveTo(w+5,d+offset-3,w+6,d+offset+6,span*.65,d+offset+2);
    g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  halo(0,0,span*.5,'#53b6a998');
  for(const side of [-1,1]){
    g.save();g.scale(side,side);
    halo(-w*.72,d+2,6,side<0?'#7384ce99':'#639b9f99');
    path(4,'#102f4950',1.85);path(4,'#a4c4c99e',1.57);
    path(4,'#7698a8d9',1.4);
    g.setLineDash([.25,.22]);path(4,'#fff6cfbd',.045);g.setLineDash([]);
    g.restore();
  }
  for(let k=0;k<18;k++){
    const x=(rand()-.5)*span,z=(rand()-.5)*span;
    halo(x,z,rand()*3+1,'#21426048');
  }
  for(let k=0;k<14;k++){
    g.fillStyle='#06193210';
    g.beginPath();g.roundRect(-w-.08*k+.14,-d-.08*k+.28,w*2+.16*k,d*2+.16*k,.42);g.fill();
  }
  const trees=[],trunks=[],lights=[];
  for(const side of [-1,1]){
    for (let j=0;j<8;j++){
      const x=(-.93+j*.26)*w;
      if(Math.abs(x)<w*.24 && side>0)continue;
      const z=side*(d+1.25+rand()*.77);
      const r=.33+rand()*.47;
      halo(x+.17,z+.1,r*1.95,'#0c1839ce');
      const height=r*(1.5+rand()*.8);
      trunks.push([x,height*.36,z,.1,height*.72,.1,'#694957']);
      const tone=['#397c81','#69b899','#29898b','#c98287','#94bf7d'][j%5];
      trees.push([x,height*.85,z,r,height*.54,r,tone]);
      trees.push([x+r*.51,height*.62,z+.23,r*.74,height*.4,r*.72,tone]);
      for(let n=0;n<5;n++){
        const dx=x+(rand()-.5)*1.86,dz=z+(rand()-.5)*1.1;
        trees.push([dx,.14,dz,.22+rand()*.28,.17+rand()*.28,.26,n%2?'#529a85':'#377872']);
      }
      const lx=x+.68,lz=z+side*.65;
      halo(lx,lz,1.1,'#ffc46d90');
      trunks.push([lx,.22,lz,.055,.44,.055,'#2a4759']);
      lights.push([lx,.52,lz,.11,.14,.11,'#ffdb8e']);
    }
  }
  // 柔化貼圖外緣，拉遠鏡頭時銜接草地。
  g.globalCompositeOperation='destination-in';
  for(let k=0;k<2;k++){
    const mask=g.createLinearGradient(-span/2,0,span/2,0);
    for(const n of [0,.16,.84,1])mask.addColorStop(n,n===0||n===1?'#0000':'#000');
    g.fillStyle=mask;g.fillRect(-span/2,-span/2,span,span);g.rotate(Math.PI/2);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const base=new T.Mesh(new T.PlaneGeometry(span,span),new T.MeshLambertMaterial({map,transparent:true,depthWrite:false}));
  base.rotation.x=-Math.PI/2;base.position.set(center.x,y+.012,center.z);
  base.receiveShadow=true;
  root.add(base);
  function plant(items,geometry,lit=false){
    const instances=new T.InstancedMesh(geometry,lit?new T.MeshBasicMaterial():new T.MeshLambertMaterial(),items.length);
    instances.receiveShadow=!lit;
    const m=new T.Matrix4();
    items.forEach(([x,h,z,a,b,c,col],i)=>{
      m.makeScale(a,b,c).setPosition(center.x+x,y+h,center.z+z);
      instances.setMatrixAt(i,m);instances.setColorAt(i,new T.Color(col));
    });
    root.add(instances);
  }
  plant(trees,new T.IcosahedronGeometry(1,1));
  plant(trunks,new T.CylinderGeometry(.8,1,1,6));
  plant(lights,new T.IcosahedronGeometry(1,1),true);
};

// 各場景共用一張地景貼圖。固定物件依形狀分批，切換場景時由 disposeCity 清理。
window.addSceneGarden = function(T,root,bounds,y,rand,id) {
  if (id==='office') return window.addOfficeGarden(T,root,bounds,y,rand);
  const center=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
  const w=size.x/2, d=size.z/2, sea=id==='island', airport=id==='airport';
  const span=Math.max(36,2*w+18,2*d+18), scale=1024/span;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const g=canvas.getContext('2d');
  g.translate(512,512);g.scale(scale,scale);
  const batches={};
  function add(kind,x,z,h,a,b,c,color,rx=0,ry=0,rz=0){
    (batches[kind] ||= []).push([x,z,h,a,b,c,color,rx,ry,rz]);
  }
  const box=(...args)=>add('box',...args);
  const leaf=(...args)=>add('leaf',...args);
  const lamp=(x,z,h,r,col='#ffe3a2',stretch=1)=>add('lamp',x,z,h,r,r*stretch,r,col);
  const post=(x,z,h,r,col)=>add('pole',x,z,h/2,r,h,r,col);
  const disk=(x,z,h,r,height,col)=>add('pole',x,z,h,r,height,r,col);
  const pi=Math.PI;
  function pool(x,z,r,color){
    const grad=g.createRadialGradient(x,z,0,x,z,r);
    grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
    g.fillStyle=grad;g.fillRect(x-r,z-r,r*2,r*2);
  }
  function fill(x,z,a,b,r,color){
    g.fillStyle=color;g.beginPath();g.roundRect(x-a/2,z-b/2,a,b,r);g.fill();
  }
  function outline(x,z,a,b,r,width,color,dash=[]){
    g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);
    g.beginPath();g.roundRect(x-a/2,z-b/2,a,b,r);g.stroke();g.setLineDash([]);
  }
  function tree(x,z,s,shade,pot=false){
    pool(x+.12,z+.16,1.1*s,'#151127bb');
    if(pot)disk(x,z,.2,.33,.4,'#b66047');
    post(x,z,s*1.35,.075*s,'#755249');
    leaf(x,z,s*1.42,.54*s,.87*s,.53*s,shade);
    leaf(x+.28*s,z+.12*s,1.08*s,.51*s,.55*s,.51*s,'#54a483');
    for(let k=0;k<4;k++)leaf(x+(rand()-.5)*s,z+.32*s,.18,.29,.17+rand()*.22,.26,k%2?'#84bb76':'#285e64');
  }
  function lanterns(x1,x2,z,alt,palette,n){
    for(const x of [x1,x2])post(x,z,alt,.052,'#583449');
    for(let i=0;i<=n;i++){
      const t=i/n,x=x1+(x2-x1)*t,h=alt-.46*Math.sin(t*pi);
      const r=id==='market'?.18:.087;
      const col=palette[i%palette.length];
      if(i<n)box(x+(x2-x1)/n/2,z,h-.23*(Math.sin((t+1/n)*pi)-Math.sin(t*pi)),(x2-x1)/n+.06,.032,.032,'#492c3b',0,0,Math.atan2(-.46*(Math.sin((t+1/n)*pi)-Math.sin(t*pi)),(x2-x1)/n));
      lamp(x,z,h-r,r,col,1.22);
      if(id==='market')disk(x,z,h-r*2.28,.08,.08,'#ecb347');
      pool(x,z,.73,col+'71');
    }
  }
  if(!sea&&!airport){
    const cafe=id==='cafe',park=id==='park';
    const colors=cafe?['#794439','#e7ae77','#ffe7b8']:park?['#408b81','#f9c881','#fff1d4']:['#211c38','#664469','#ffbc87'];
    const a=w*2+4.2,b=d*2+4.2;
    fill(0,0,a+3,b+3,3,colors[0]+'aa');
    outline(0,0,a,b,2.1,2.5,colors[0]);
    outline(0,0,a,b,2.1,2.26,colors[1]);
    outline(0,0,a,b,2.1,2.1,colors[0]+'61');
    outline(0,0,a,b,2.1,1.98,colors[2]+'66',[.05,.53]);
    outline(0,0,a,b,2.1,.07,colors[2],[.25,.17]);
    for(const side of [-1,1]){
      for(let k=0;k<6;k++){
        const x=w*(k*.38-.95),z=side*(d+1.22);
        pool(x,z,1.3,colors[2]+'91');
        post(x,z,.49,.046,'#372c43'); lamp(x,z,.58,.094);
      }
      tree(-w-1.32,side*d*.88,.9,park?'#dc7990':'#35756c',cafe);
    }
  }
  if(id==='cafe'){
    for(const side of [-1,1]){
      const z=side*(d+2.25);
      for(const k of [-1,1]){
        const x=w*.58*k;
        fill(x,z,3.54,2.58,.35,'#853c3d');
        outline(x,z,3.32,2.38,.22,.06,'#ffcda4');
        pool(x,z,2,'#f6ad5999');
        post(x,z,1.69,.045,'#4e3026');
        disk(x,z,.64,.65,.1,'#f8cca2');
        for(const sign of [-1,1]){
          const px=x+sign*.96;
          post(px,z,.32,.085,'#73413a');
          disk(px,z,.36,.31,.12,'#247779');
          box(px+sign*.23,z,.58,.1,.5,.53,'#397661');
          disk(x+.35*sign,z,.76,.085,.14,'#fff5dc');
        }
        // 扇形交替的帆布遮陽傘。
        for(let j=0;j<10;j++)add('canopy',x,z,1.74,1.09,.52,1.09,j%2?'#ffe5be':(side*k>0?'#cc5a43':'#318c89'),0,j*pi/5);
        lamp(x,z,2.04,.068);
      }
      tree(0,z,.95,'#4d8569',true);
      for(const k of [-1,1])tree(k*w*.91,z,.74,'#477354',true);
      if(side<0)lanterns(-w*.89,w*.89,z-.93,2.48,['#ffbe74','#fff3c9'],20);
    }
  }
  if(id==='market'){
    for(const side of [-1,1]){
      const z=side*(d+2.32);
      for(const sign of [-1,1]){
        const x=sign*w*.57;
        pool(x,z,3.5,sign===side?'#fa496894':'#34dbe099');
        box(x,z,.48,2.67,.85,1.14,'#8b4035');
        box(x,z,.94,2.85,.1,1.24,'#ffcf84');
        for(const u of [-1,1])post(x+1.23*u,z,1.79,.067,'#95372c');
        for(let j=0;j<9;j++){
          const col=j%2?'#fff0c3':sign*side>0?'#fa5154':'#28b7b5';
          box(x+(j-4)*.32,z,1.74,.322,.15,1.54,col,.17);
          box(x+(j-4)*.32,z+.74,1.51,.322,.29,.09,col);
        }
        for(let j=-2;j<=2;j++)lamp(x+j*.44,z+.5,1.09,.128,j%2?'#ff9845':'#ffdb73');
        tree(sign*w*.92,z,.82,'#398075',true);
      }
      lanterns(-w*.9,w*.9,z+.97,side===1?1.85:2.72,['#ff5164','#ffae42','#ff6557','#ffed9e'],18);
      for(const u of [-1,1])post(u*1.05,z,2.07,.11,'#e54232');
      box(0,z,2.1,2.95,.22,.4,'#f05240');box(0,z,2.3,3.23,.16,.57,'#2c7591');
      box(0,z,1.93,.72,.6,.24,'#8b2439');lamp(0,z+.15,1.94,.18,'#ffd167');
    }
  }

  if(id==='park'){
    const z=d+2.6;
    for(let i=-w;i<w;i+=.43)box(i,z,.04,.16,.07,1.27,'#835548');
    for(const s of [-1,1])box(0,z+s*.43,.1,w*2,.08,.09,'#453e56');
    const colors=['#ed514a','#ffc440','#36afae','#c17ab5'];
    lanterns(-w,w,-d-2,2.5,colors,22);
    for(let i=0;i<4;i++){
      const x=(i-1.5)*1.89;
      box(x,z,.42,1.89,.19,.93,'#344161');
      box(x,z,.74,1.65,.54,.98,colors[i]);
      for(const s of [-1,1]){
        for(const t of [-1,1])add('pole',x+s*.55,z+t*.5,.36,.26,.15,.26,'#393451',pi/2);
        box(x+s*.59+(i?0:.32),z,1.26,.08,.65,.83,'#ffcd77');
      }
      box(x+(i?0:.33),z,1.63,i?1.78:1.3,.17,1.23,colors[(i+2)%4]);
      if(!i){disk(x-.59,z,1.23,.19,.47,'#453653');lamp(x-.85,z,.82,.15)}
    }
    for(const s of [-1,1]){
      const x=s*w*.77;
      for(let j=0;j<8;j++){
        const xx=x+rand()*1.6-.8,zz=-d-2+rand();
        leaf(xx,zz,.27,.45,.37,.43,'#369779');
        lamp(xx,zz,.64,.14,colors[j%4]);
      }
      for(let j=-1;j<=1;j++){
        const xx=x+j*.48,h=2.6-Math.abs(j)*.47;
        post(xx,z,h,.019,'#ffe4c1');leaf(xx,z,h,.35,.46,.35,colors[j+1]);
      }
    }
  }
  if(airport){
    const z=d+2.63;
    fill(0,z,w*2+3,3.77,.27,'#25324a');
    outline(0,z,w*2+2.65,3.41,.1,.069,'#d0ebf4');
    for(let x=-w;x<w;x+=1.46)fill(x,z,.88,.1,0,'#fff4e1');
    for(const s of [-1,1]){
      for(let j=-3;j<=3;j++)fill(w*s,z+j*.4,1.23,.2,0,'#faf4e3');
      for(let j=-6;j<=6;j++){
        const x=j*w/6,zz=z+s*1.68;
        lamp(x,zz,.12,.086,'#74edff');pool(x,zz,.64,'#36cdffc9');
      }
      const x=s*w*.7,zz=-d-2;
      pool(x,zz,2.4,'#ffc570ab');
      post(x,zz,2.19,.47,'#b8c5d7');disk(x,zz,2.26,.93,.21,'#ed965b');
      disk(x,zz,2.65,.81,.62,'#215879');disk(x,zz,3,.94,.14,'#ecf5ff');
      lamp(x,zz,3.2,.12,'#ff5944');
    }
    outline(0,0,2*w+3,2*d+5.26,2,.11,'#ffb645');
    const x=-w*.26;
    pool(x,z,2.6,'#090e20cd');
    leaf(x,z,.75,2.64,.49,.45,'#fafafa');
    leaf(x-1.96,z,.86,.58,.26,.4,'#204669');
    box(x+1.92,z,1.23,.7,1.3,.16,'#148ea5',0,0,-.42);
    for(const s of [-1,1]){
      box(x+.31,z+s*.98,.73,.82,.11,2.19,'#e3ecff',0,s*.39);
      leaf(x-.17,z+s*.92,.49,.55,.24,.24,'#ef7649');
      box(x+1.94,z+s*.48,.9,.52,.1,1.1,'#27aab1',0,s*.32);
      lamp(x+.74,z+s*1.96,.76,.086,s>0?'#ff483a':'#58ffd7');
      for(let j=-4;j<=4;j++)leaf(x+j*.34,z+s*.377,.89,.09,.1,.07,'#27405c');
    }
  }
  if(sea){
    for(const s of [-1,1]){
      const x=s*w*.79,z=s*(d+1.96);
      pool(x,z,4.15,'#23e6d7cc');
      for(const r of [1.86,2.32])outline(x,z,r*2,r*2,r,.061,'#affff791',[.52,.19]);
      disk(x,z,.13,1.52,.42,'#f4c881');disk(x,z,.36,1.22,.18,'#6bb990');
      if(s===1){
        for(let j=0;j<5;j++)disk(x,z,.7+j*.5,.57-j*.058,.5,j%2?'#de4b43':'#fff0d7');
        lamp(x,z,3.14,.34,'#ffda75');disk(x,z,3.5,.5,.15,'#324a62');
      }else{
        post(x,z,2.56,.13,'#ad6941');
        for(let j=0;j<7;j++){
          const a=j*pi*2/7;
          leaf(x+.61*Math.sin(a),z+.61*Math.cos(a),2.49,.32,.14,.84,j%2?'#46b678':'#97cb5c',.34,a);
        }
      }
      const bx=-x*.66;
      pool(bx,z,2.14,'#43dfdf99');
      leaf(bx,z,.25,1.29,.36,.49,'#ce5742');
      box(bx,z,.48,1.83,.09,.64,'#ffe3a6');
      post(bx,z,2.39,.044,'#805041');
      add('sail',bx,z,1.46,.93,1.74,.11,s>0?'#ffe9b7':'#ff956c');
      for(let j=-3;j<=3;j++){
        const xx=j*.72,zz=z+.55*Math.cos(j*.66);
        disk(xx,zz,.12,.15,.25,'#e86142');lamp(xx,zz,.3,.088);
      }
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const surface=new T.Mesh(new T.PlaneGeometry(span,span),new T.MeshLambertMaterial({map,transparent:true,depthWrite:false}));
  surface.rotation.x=-pi/2;
  surface.position.set(center.x,y+.012,center.z);
  surface.receiveShadow=true;
  root.add(surface);
  const shapes={
    box:()=>new T.BoxGeometry(),
    pole:()=>new T.CylinderGeometry(1,1,1,12),
    leaf:()=>new T.SphereGeometry(1,9,6),
    lamp:()=>new T.SphereGeometry(1,8,5),
    canopy:()=>new T.CylinderGeometry(0,1,1,3,1,false,0,pi/5),
    sail:()=>new T.ConeGeometry(1,1,3)
  };
  const tmp=new T.Object3D();
  for(const [kind,items] of Object.entries(batches)){
    const mat=kind==='lamp'?new T.MeshBasicMaterial():new T.MeshLambertMaterial();
    const mesh=new T.InstancedMesh(shapes[kind](),mat,items.length);
    mesh.receiveShadow=kind!=='lamp';
    items.forEach(([x,z,h,a,b,c,col,rx,ry,rz],i)=>{
      tmp.position.set(center.x+x,y+h,center.z+z);
      tmp.scale.set(a,b,c);tmp.rotation.set(rx,ry,rz);tmp.updateMatrix();
      mesh.setMatrixAt(i,tmp.matrix);mesh.setColorAt(i,new T.Color(col));
    });
    mesh.computeBoundingSphere();root.add(mesh);
  }
};
