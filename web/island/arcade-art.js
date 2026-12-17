// 以固定亂數繪製牆面、地板與機台貼圖。每次進房只產生一次，離開由 host 統一釋放。
window.arcadeArt = function(T,id,kind,small=false) {
  const c=document.createElement('canvas'),g=c.getContext('2d');
  const wall=kind==='wall',roof=kind==='roof';
  c.width=small?512:1024;c.height=wall?c.width/2:c.width;
  g.scale(c.width/1024,c.height/(wall?512:1024));
  const h=wall?512:1024;
  let seed=817;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function ramp(...colors){
    const grad=g.createLinearGradient(0,0,0,h);
    colors.forEach((col,i)=>grad.addColorStop(i/(colors.length-1),col));return grad;
  }
  function rect(x,y,w,d,fill){g.fillStyle=fill;g.fillRect(x,y,w,d);}
  function dot(x,y,r,fill){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=fill;g.fill();}
  function glow(x,y,r,fill){
    const m=g.createRadialGradient(x,y,0,x,y,r);m.addColorStop(0,fill);m.addColorStop(1,fill.slice(0,7)+'00');
    rect(x-r,y-r,2*r,2*r,m);
  }
  function star(x,y,r,fill){
    g.beginPath();g.moveTo(x,y-r);g.quadraticCurveTo(x+r*.1,y-r*.1,x+r*.72,y);
    g.quadraticCurveTo(x+r*.1,y+r*.1,x,y+r);g.quadraticCurveTo(x-r*.1,y+r*.1,x-r*.72,y);
    g.quadraticCurveTo(x-r*.1,y-r*.1,x,y-r);g.fillStyle=fill;g.fill();
  }
  function arc(x,y,r,col,w,a=0,b=Math.PI*2){
    g.beginPath();g.arc(x,y,r,a,b);g.strokeStyle=col;g.lineWidth=w;g.stroke();
  }
  if(kind==='clay'){
    rect(0,0,1024,h,ramp('#b76848','#eea772','#cf7854'));
    for(let j=0;j<25000;j++){
      const x=random()*1024,y=random()*1024;
      rect(x,y,random()*5+1,2,random()>.5?'#ffe3b751':'#712e284a');
    }
    arc(512,512,484,'#ffe8c9',6);
    for(const x of [248,612]){
      g.strokeStyle='#fff5dcca';g.lineWidth=7;g.strokeRect(x,345,164,335);
    }
  }else if(kind==='net'){
    rect(0,0,1024,h,ramp('#0b2544','#257373','#388078','#103d58'));
    glow(450,490,368,'#7cf1e859');
    for(let j=-32;j<32;j++){
      g.lineWidth=2;g.strokeStyle='#071c39bb';
      g.beginPath();g.moveTo(j*44,0);g.lineTo(j*44+384,1024);
      g.moveTo(j*44,0);g.lineTo(j*44-384,1024);g.stroke();
    }
    for(const n of [156,850])rect(0,n,1024,8,'#a5ffe3');
  }else if(roof){
    rect(0,0,1024,h,ramp('#ffb4ae','#ed79ac','#a651a7'));
    for(let n=0;n<90;n++)star(1024*random(),1024*random(),6+random()*16,'#fff6e2ae');
    for(const [i,col] of ['#ff7187','#ffd784','#fff8ca','#85f6d5','#6ea3da'].entries())
      arc(512,660,362-i*52,col,54,Math.PI,Math.PI*2);
    for(const x of [184,840])for(const [d,r] of [[-87,62],[0,108],[96,76]])dot(x+d,673,r,'#fff3eb');
  }else if(wall){
    const sky=id==='batting'?['#335e8a','#f8a982','#ffe2a2','#53978c']:
      id==='hoops'?['#171848','#704088','#ff8769','#352650']:['#483470','#a563b3','#fab3b2','#736abc'];
    rect(0,0,1024,h,ramp(...sky));
    for(let j=0;j<130;j++)star(random()*1024,random()*310,1+random()**5*7,'#fff6dbdf');
    if(id==='batting'){
      glow(274,214,210,'#ffd78ee6');dot(274,214,78,'#fff5ba');
      for(const [n,col] of ['#907399','#586082','#215669','#123c4a'].entries()){
        g.beginPath();g.moveTo(0,512);
        for(let x=0;x<=1040;x+=16){
          const y=202+n*60+40*Math.sin(x*.013+n)+20*Math.cos(.025*x-n)+random()*21;
          g.lineTo(x,y);
          if(n===3){g.lineTo(x+6,y-16-random()*42);g.lineTo(x+12,y+4);}
        }
        g.lineTo(1040,512);g.fillStyle=col;g.fill();
      }
      for(let i=0;i<8;i++)rect(45+random()*850,75+random()*160,60+random()*120,3,'#fffbe386');
    }else if(id==='hoops'){
      glow(796,238,176,'#ff906be6');dot(796,238,89,'#ffcf85');
      for(let i=0;i<8;i++)rect(705,232+11*i,182,1+i*.87,'#ed7076');
      for(let j=0;j<3;j++)for(let x=0;x<1024;){
        const y=148+random()*167+j*68,w=26+random()*52;
        const col=['#554782','#302d63','#151c43'][j];
        rect(x,y,w,512-y,col);rect(x+w*.32,y-15,w*.32,16,col);
        if(random()>.55){rect(x+w/2,y-58,2,58,col);dot(x+w/2,y-58,2,'#fff7d7');}
        for(let dx=6;dx<w-5;dx+=10)for(let dy=y+8;dy<510;dy+=13)
          if(random()<.45)rect(x+dx,dy,5,6,random()<.5?'#88eef5aa':'#ffcf92bb');
        x+=w-1;
      }
      rect(0,485,1024,4,'#61efff');glow(144,480,146,'#38caff88');
    }else{
      for(const [k,col] of ['#ff9dab','#ffda8a','#ffefc1','#7cebdc','#a6bcff'].entries())
        arc(527,503,428-k*25,col,25,Math.PI,Math.PI*2);
      for(let j=0;j<3;j++){
        const col=['#fadee3','#ceb0e1','#9486c9'][j];
        for(let x=-45;x<1140;x+=48)dot(x,355+61*j+40*Math.sin(x*.017+j),52+random()*40,col);
      }
      for(let j=0;j<55;j++)star(random()*1024,random()*512,4+random()*11,'#fff6db');
    }
  }else if(id==='hoops'){
    rect(0,0,1024,h,ramp('#bd6841','#ffb366','#da814d'));
    for(let x=0;x<1024;x+=32){
      rect(x,0,1,1024,'#6a392e66');
      for(let y=-random()*200;y<1024;y+=245){
        rect(x,y,32,245,random()<.5?'#96492126':'#fff4b82e');
        rect(x,y,32,1,'#532f2c66');
        for(let j=0;j<28;j++)rect(x+random()*30,y+random()*200,1,random()*92,'#7f302216');
      }
    }
    rect(372,0,280,360,'#75375580');
    arc(512,360,140,'#fff5d7',5);arc(512,78,380,'#fffcdf',6);
    glow(512,540,360,'#fff9d943');
  }else if(id==='batting'){
    rect(0,0,1024,h,ramp('#125047','#3ba675','#2a7866'));
    for(let j=0;j<12;j+=2)rect(0,j*86,1024,86,'#adf1a226');
    for(let j=0;j<32000;j++)rect(random()*1024,random()*1024,1+random()*2,3,random()<.5?'#d0e49f48':'#16484144');
    glow(512,702,392,'#c8f47b3a');
  }else{
    rect(0,0,1024,h,ramp('#533479','#8e68b7','#524787'));
    for(let j=0;j<19;j++)for(let k=0;k<19;k++){
      const x=j*60,y=k*60;
      if((j+k)%2)rect(x,y,60,60,'#ffd8cc1c');
      star(x,y,8,'#f8c8ed96');
    }
    glow(512,565,260,'#ff80b998');glow(730,680,165,'#77fcfb77');
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  return tex;
};

// 遊戲內部美術。靜態插畫只在開局時繪製，貼圖由房間統一釋放。
window.arcadeStage = function(host,id,parts){
  const {THREE:T,scene}=host;
  const bat=id==='batting',basket=id==='hoops';
  const pi=Math.PI, white='#fff7da', navy='#101835', mint='#53ffe2', pink='#ff6799', gold='#ffcb51';
  function art(w,h,paint){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d');
    const rect=(x,y,a,b,color,r=0)=>{g.fillStyle=color;g.beginPath();g.roundRect(x,y,a,b,r);g.fill()};
    const dot=(x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,2*pi);g.fill()};
    const text=(s,x,y,size,color,width=w)=>{g.textAlign='center';g.fillStyle=color;g.font='1000 '+size+'px "Arial Black",sans-serif';g.fillText(s,x,y,width)};
    const grad=(a,b)=>{const l=g.createLinearGradient(0,0,0,h);l.addColorStop(0,a);l.addColorStop(1,b);return l};
    paint({g,rect,dot,text,grad,w,h});
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
  }
  function panel(parent,x,y,z,w,h,map){
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
    parent.add(m);m.position.set(x,y,z);return m;
  }
  const sphere=new T.SphereGeometry(1,16,12),cube=new T.BoxGeometry(),mats={};
  function part(parent,x,y,z,a,b,c,col,round=false,rz=0){
    const mat=mats[col] ||= new T.MeshStandardMaterial({color:col,roughness:.54,emissive:col,emissiveIntensity:.18});
    const m=new T.Mesh(round?sphere:cube,mat);m.position.set(x,y,z);m.scale.set(a,b,c);m.rotation.z=rz;parent.add(m);return m;
  }
  const shade=art(128,128,({g,rect})=>{
    const l=g.createRadialGradient(64,64,0,64,64,64);l.addColorStop(0,'#180d30aa');l.addColorStop(1,'#180d3000');rect(0,0,128,128,l);
  });
  const shadow=(x,y,z,w,d)=>{const m=panel(scene,x,y,z,w,d,shade);m.rotation.x=-pi/2;return m};
  scene.add(new T.HemisphereLight(0xfff5ff,0xffbed2,.8));
  if(bat||basket){
    // 看台、燈架和場邊廣告合為一張透明插畫。
    const crowd=art(1536,384,({g,rect,dot,text})=>{
      let seed=9;
      const rand=()=>((seed=seed*16807%2147483647)/2147483647);
      const colors=[pink,gold,white,mint,'#7a88ff','#ff7959'];
      g.save();g.scale(2,1.52);
      for(let j=0;j<3;j++){
        const y=56+j*47;
        rect(0,y,1536,52,j%2?'#202952':'#354477');
        for(let x=12;x<768;x+=28){
          const xx=x+rand()*9,yy=y+rand()*10;
          rect(xx-11,yy,23,25,colors[Math.floor(rand()*6)],9);
          dot(xx,yy-5,10,rand()>.4?'#ffc28e':'#ac614a');
          rect(xx-11,yy-16,22,9,navy,4);
          if(rand()<.25)rect(xx+12,yy-29,5,36,mint,3);
        }
      }
      g.restore();
      rect(0,287,1536,97,navy);
      for(let i=0;i<6;i++){
        const x=i*256,c=i%2?mint:gold;
        rect(x+3,294,250,76,c,6);
        text((bat?['★ SLUGGER','HOME RUN']:['★ ALL STAR','DUNK  23'])[i%2],x+128,348,40,navy,226);
      }
    });
    const lights=art(512,128,({rect,dot,g})=>{
      rect(0,0,512,128,navy,16);g.shadowBlur=18;g.shadowColor='#fff1a1';
      for(let i=0;i<10;i++)for(let j=0;j<2;j++)dot(26+i*51,35+j*56,19,white);
    });
    for(const side of [-1,1]){
      const x=side*(bat?4.7:4.9);
      panel(scene,x,bat?1.25:1.2,bat?-12:-6.48,bat?6.4:4.1,bat?2.5:2.4,crowd).rotation.y=-side*(bat?1.09:.1);
      const light=panel(scene,side*(bat?3.55:4.8),bat?4.3:5.62,bat?-7:-5.68,bat?2.4:2.82,.65,lights);
      light.rotation.z=side*.13;
    }
  }

  if(bat){
    const {bat:stick,ball}=parts;
    panel(scene,0,2.6,-18.65,3,2.2,art(384,256,({rect,dot,text})=>{
      rect(0,0,384,256,white);rect(9,9,366,238,'#c2294f');
      for(let j=0;j<3;j++)dot(192,128,108-32*j,j%2?white:'#ff603c');
      text('★',192,150,67,white);
    }));
    shadow(0,.253,-9,1.7,1.3);
    part(scene,0,1.54,-9,.29,.29,.264,'#ffbc89',true);
    part(scene,0,1.73,-9,.31,.205,.29,'#e22d54',true);
    part(scene,0,1.71,-8.79,.59,.055,.36,'#ae1643');
    part(scene,0,1.04,-9,.32,.35,.25,'#ef3658',true);
    part(scene,0,.73,-9,.51,.09,.48,navy);
    for(const s of [-1,1]){
      part(scene,s*.105,1.55,-8.748,.031,.048,.023,navy,true);
      part(scene,s*.14,.49,-9,.115,.23,.12,white,true);
      part(scene,s*.15,.31,-8.94,.14,.073,.19,navy,true);
    }
    part(scene,-.32,1.08,-8.94,.15,.25,.15,'#ae5029',true,-.6);
    panel(scene,0,1.05,-8.73,.36,.29,art(128,96,({text})=>text('17',64,80,88,white)));
    part(stick,0,.73,0,.096,.34,.096,'#e7a352',true);
    for(let j=0;j<11;j++)part(stick,0,.022+j*.029,0,.07,.018,.07,j%2?navy:'#427287',true);
    part(stick,0,0,0,.089,.035,.089,navy,true);
    ball.material.map=art(512,256,({g,rect})=>{
      rect(0,0,512,256,white);g.strokeStyle='#c92848';g.lineWidth=8;g.setLineDash([6,4]);
      for(let i=0;i<4;i++){g.beginPath();g.ellipse(128*i,128,58,115,0,0,pi*2);g.stroke()}
    });
    const stripe=art(512,92,({rect,text})=>{rect(0,0,512,92,navy,12);text('★★  POWER HITTER  ★★',256,64,49,mint,480)});
    for(const s of [-1,1])panel(scene,s*4.72,1.46,-6.4,5,.92,stripe).rotation.y=-s*pi/2;
  }
  if(basket){
    const {board,net,rack}=parts;
    panel(board,0,0,.054,2.41,1.51,art(512,320,({rect,text,grad})=>{
      rect(0,0,512,320,navy);rect(7,7,498,306,mint);rect(14,14,484,292,grad('#263265','#5183af'));
      rect(146,99,220,162,white,4);rect(154,107,204,146,'#aed5f0');
      text('★   SKYLINE   ★',256,71,39,white);
      for(let i=0;i<4;i++)for(const x of [23,401])rect(x,268-i*19,88,9,gold);
    }));
    const lace=art(256,128,({g})=>{
      g.strokeStyle=white;g.lineWidth=4;
      for(let i=-2;i<11;i++)for(const s of [-1,1]){
        g.beginPath();g.moveTo(i*32,0);g.lineTo(i*32+s*62,128);g.stroke();
      }
    });
    const mesh=new T.Mesh(new T.CylinderGeometry(.39,.225,.55,32,1,true),new T.MeshBasicMaterial({map:lace,transparent:true,side:T.DoubleSide,depthWrite:false}));
    mesh.position.set(0,2.61,-5);net.add(mesh);
    const leather=art(512,256,({g,rect,dot})=>{
      rect(0,0,512,256,'#ff7b21');
      for(let i=0;i<512;i+=6)for(let j=0;j<256;j+=6)dot(i,j,1.4,'#bd461d');
      g.strokeStyle='#301c2c';g.lineWidth=5;
      for(const s of [-1,1]){
        g.beginPath();for(let j=0;j<=512;j++)g.lineTo(j,128+s*(55+35*Math.sin(j*pi/128)));g.stroke();
      }
    });
    for(const b of rack){b.material.map=leather;b.material.color.set(0xffffff)}
    panel(scene,0,1.42,-2.09,2.42,.46,art(600,114,({rect,text})=>{
      rect(0,0,600,114,navy,22);rect(4,4,592,106,'#303e69',20);
      for(let i=0;i<=20;i++)rect(50+i*25,36,3,12,white);
      text('POWER',133,101,30,white);text('▲  放開',400,102,31,mint);
    }));
    const emblem=art(512,512,({dot,text})=>{
      dot(256,256,250,navy);dot(256,256,236,gold);dot(256,256,228,'#343e76');
      text('★',256,343,305,'#525da3');text('23',256,310,185,white);text('SKYLINE',256,395,53,gold);
    });
    for(const s of [-1,1]){
      const m=panel(scene,s*3.28,.025,-2.66,2,2,emblem);m.rotation.x=-pi/2;
    }
  }

  if(id==='claw'){
    const {head,meshes,clawL,clawR}=parts;
    const sign=art(1024,96,({rect,dot,text,grad})=>{
      rect(0,0,1024,96,white,30);rect(6,6,1012,84,grad('#ff88b8','#ba3974'),28);
      for(let i=0;i<7;i++)for(const s of [-1,1])dot(512+s*(286+32*i),48,10,i%2?gold:white);
      text('★  CANDY CLUB  ★',512,70,58,white,520);
    });
    panel(scene,0,6.82,4.06,8.16,.76,sign);
    const base=art(1024,96,({rect,text})=>{
      rect(0,0,1024,96,'#653269',22);
      for(let j=0;j<3;j++)text(['★ 20','★★ 40','★★★ 80'][j],118+j*215,65,46,[gold,mint,pink][j]);
      rect(756,8,250,80,navy,23);text('▼  出貨口',880,65,42,white);
    });
    panel(scene,0,.26,4.08,8.13,.79,base);
    const led=art(48,768,({rect,dot})=>{
      rect(0,0,48,768,'#248399',18);
      for(let j=0;j<16;j++)dot(24,23+j*48,13,j%2?white:mint);
    });
    for(const s of [-1,1]){
      panel(scene,s*3.8,3.6,3.97,.31,6,led);
      part(s===1?clawR:clawL,-s*.14,-.4,0,.36,.12,.15,gold,false,s*.28);
    }
    part(head,0,0,0,.61,.36,.52,pink,true);
    part(head,0,0,.5,.18,.18,.09,gold,true);
    const guide=art(512,104,({rect,text})=>{rect(0,0,512,104,navy,26);text('✦   俯 視 定 位   ✦',256,72,53,mint)});
    panel(scene,7.18,6.6,0,4.15,.89,guide);
    meshes.forEach(m=>{
      const r=m.geometry.parameters.radius;
      for(const s of [-1,1]){
        const piece=(x,y,z,a,b,c,col,angle=0)=>part(m,s*x*r,y*r,z*r,a*r,b*r,c*r,col,true,s*angle);
        piece(.54,-.06,.84,.18,.088,.055,'#ff9caa');
        piece(.33,.195,1,.039,.039,.034,white);
        piece(.62,.76,.29,.18,r===.7?.52:.19,.12,'#ffc6cb',-.24);
        piece(.38,-.71,.53,.28,.24,.28,r===1?'#ffd4db':white);
        piece(.107,-.21,.987,.14,.108,.069,white);
        if(r===1)piece(.17,.84,.54,.22,.13,.14,gold,.35);
      }
      part(m,0,-.113*r,1.083*r,.093*r,.074*r,.052*r,navy,true);
      if(r===.45)part(m,0,.96*r,0,.14,.19,.1,'#ff634a',true);
    });
    shadow(0,.612,0,6.8,6.8);
  }
  // 只有分數改變時才重畫跳分字樣。
  const popup=art(384,128,()=>{});
  const badge=new T.Sprite(new T.SpriteMaterial({map:popup,depthTest:false,transparent:true}));
  badge.visible=false;badge.renderOrder=15;scene.add(badge);
  const z=bat?-3:basket?-4:3;
  const width=bat?1.62:basket?2.35:3.4;
  badge.scale.set(width,width/3,1);
  let last=0,since=-Infinity;
  return score=>{
    const now=performance.now();
    if(score>last){
      const ctx=popup.image.getContext('2d');
      ctx.clearRect(0,0,384,128);ctx.textAlign='center';ctx.font='1000 82px sans-serif';
      const msg='★ +'+(score-last);
      ctx.strokeStyle=navy;ctx.lineWidth=16;ctx.strokeText(msg,192,93,348);
      ctx.fillStyle=gold;ctx.fillText(msg,192,93,348);popup.needsUpdate=true;since=now;
    }
    last=score;
    const u=(now-since)/880;
    badge.visible=u<1;
    if(badge.visible){
      badge.material.opacity=Math.min(1,(1-u)*3);
      badge.position.set(bat?1.7:basket?2.8:1, (bat?1.9:basket?3.3:3.6)+u*width*.37,z);
    }
  };
};
