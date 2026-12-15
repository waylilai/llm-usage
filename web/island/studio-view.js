import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { styles, workstation } from './studio.js';

const $ = s => document.querySelector(s);
const canvas = $('canvas'), status = $('#status'), go = $('.go');
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, .01, 40);
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
scene.background = new T.Color('#e3e7df');
scene.add(new T.HemisphereLight(0xfff9ef, 0xd1d7ed, 1.85));
const sun = new T.DirectionalLight(0xffecd5, 2.15);
sun.position.set(-2, 4, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera, {left:-1.6,right:1.6,top:1.6,bottom:-1.6,near:.1,far:10});
sun.shadow.normalBias = .0015;
scene.add(sun);
const floor = new T.Mesh(new T.PlaneGeometry(50,50),new T.MeshStandardMaterial({ color:0xd8dcd3 }));
floor.rotation.x = -Math.PI/2;
floor.position.y = -.018;
floor.receiveShadow = true;
scene.add(floor);
function slab(x,y,z,w,h,d,color) {
  const item = new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
  item.position.set(x,y,z);
  item.receiveShadow = true;
  scene.add(item);
}
for(let i=0;i<14;i++) slab(0,-.009,(i-6.5)*.108+.1,1.82,.016,.107,['#c4946c','#ce9f77','#d3a47b','#ca9973'][i%4]);
slab(0,-.0005,.1,1.38,.001,1.18,'#48645f');
const controls = new OrbitControls(camera,canvas);
controls.enablePan = false;
controls.minDistance = .65;
controls.maxDistance = 6;
controls.maxPolarAngle = Math.PI*.49;
controls.target.set(0,.38,.08);
const render = () => renderer.render(scene,camera);
controls.addEventListener('change',render);
function reset(front=false) {
  const k = Math.max(1, 1.23/camera.aspect);
  camera.position.set(front?0:1.23, .38+(front?.55:1.07)*k, .08+(front?2.05:1.85)*k);
  controls.update();
}
$('#reset').onclick = () => reset();
$('#front').onclick = () => reset(true);
new ResizeObserver(() => {
  camera.aspect = canvas.clientWidth/canvas.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  reset();
  render();
}).observe(canvas);
const query = new URLSearchParams(location.search);
const back = new URL('index.html?scene=office', location.href);
if(query.get('demo')==='1') back.searchParams.set('demo','1');
$('#back').href = back;
const original = new URL(back);
original.searchParams.set('studio','original');
$('#original').href = original;
let current, ticket=0;
async function select(id) {
  const seq = ++ticket;
  const [label, author, detail] = styles[id];
  for(const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed',String(b.value===id));
  $('#title').textContent = label;
  $('#desc').textContent = detail+'　·　'+author+(id==='gaming'?' ＋ MrEliptik 桌款':'')+' ／ CC0';
  status.hidden=false;
  status.textContent='載入模型中…';
  go.removeAttribute('href');
  go.setAttribute('aria-disabled','true');
  if(current) scene.remove(current);
  render();
  try {
    const model=await workstation(id);
    if(seq!==ticket) return;
    current=model;
    scene.add(model);
    render();
    status.hidden=true;
    const link=new URL(back);
    link.searchParams.set('studio',id);
    go.href=link;
    go.setAttribute('aria-disabled','false');
    query.set('studio',id);
    history.replaceState(null,'','?'+query);
  } catch(e) {
    if(seq===ticket) status.textContent='載入失敗，請重試或返回原版辦公室。';
    console.error(e);
  }
}
for(const [id,[label]] of Object.entries(styles)){
  const b=document.createElement('button');
  b.value=id;
  b.textContent=label;
  b.onclick=()=>select(id);
  $('nav').append(b);
}
select(Object.hasOwn(styles,query.get('studio'))?query.get('studio'):'modern');
