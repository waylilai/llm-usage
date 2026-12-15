import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VOXLoader, VOXMesh } from 'three/addons/loaders/VOXLoader.js';

export const styles = {
  voxel: ['像素工作室', 'Air Dinghy', '積木顆粒、復古主機與桌燈'],
  modern: ['設計工作室', 'MrEliptik', '長臂檯燈、辦公椅與簡潔桌面'],
  gaming: ['電競工作室', 'Vuena', '織物座椅、RGB 鍵盤與金屬罐']
};
const gltf = new GLTFLoader(), vox = new VOXLoader();
const cache = new Map();

async function build(id) {
  const voxel = id === 'voxel', pro = id === 'gaming';
  const group = new T.Group();
  const jobs = [];
  // Each slot has a fixed footprint. Pivot and unit conventions differ across packs.
  function place(file, x, y, z, w, h, d, yaw = 0) {
    jobs.push((async () => {
      const folder = file.startsWith('ic_') ? 'Vuena' : voxel ? 'AirDinghy' : 'MrEliptik';
      const url = 'island/assets/studio/' + folder + '/' + encodeURIComponent(file) + (voxel ? '.vox' : '.glb');
      let obj;
      if (voxel) {
        // VOXMesh requires a chunk in its constructor. Use a regular Mesh for cloning.
        const mesh = new VOXMesh((await vox.loadAsync(url))[0]);
        obj = new T.Mesh(mesh.geometry, mesh.material);
      } else {
        obj = (await gltf.loadAsync(url)).scene;
      }
      if (folder === 'MrEliptik') obj.traverse(o => {
        if (!o.isMesh || o.material.name !== 'Black') return;
        const tint = { desk_big: pro ? '#333c4d' : '#c38a58', office_chair: '#26595c', monitor: '#26323d' };
        if (tint[file]) o.material.color.set(tint[file]);
      });
      obj.rotation.y = yaw;
      const bounds = new T.Box3().setFromObject(obj, true);
      const size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
      if (!(Math.min(size.x, size.y, size.z) > 0)) throw Error(file);
      const slot = new T.Group();
      obj.position.sub(new T.Vector3(center.x, bounds.min.y, center.z));
      slot.add(obj);
      slot.scale.set(w / size.x, h / size.y, d / size.z);
      slot.position.set(x, y, z);
      slot.name = file;
      group.add(slot);
    })());
  }
  if (voxel) {
    place('desk1', 0, 0, -.06, .98, .43, .53);
    place('monitor', 0, .43, -.185, .47, .33, .16);
    place('keyboard-mouse', .015, .43, .09, .48, .035, .14);
    place('pc', -.385, .43, -.115, .15, .34, .32);
    place('lamp', .365, .43, -.16, .17, .33, .18);
    place('diary', .375, .43, .085, .15, .032, .18);
    place('chairBase', 0, 0, .385, .33, .26, .32);
    place('chairBack1', 0, .245, .505, .31, .32, .085);
  } else {
    place('desk_big', 0, 0, -.06, .98, .43, .53);
    place(pro ? 'ic_chair_lan' : 'office_chair', 0, 0, .385, .365, .62, .36, Math.PI);
    place(pro ? 'ic_monitor_22' : 'monitor', 0, .43, -.19, .51, .35, .165, pro ? 0 : -Math.PI / 2);
    if (pro) place('ic_keyboard_rgb', -.035, .43, .075, .36, .024, .125);
    else {
      // A single instanced key grid replaces the 8 MB source keyboard.
      const base = new T.Mesh(new T.BoxGeometry(.36,.014,.125), new T.MeshStandardMaterial({color:0x2d383f}));
      base.position.set(-.035,.437,.075);
      const keys = new T.InstancedMesh(new T.BoxGeometry(.02,.008,.019),new T.MeshStandardMaterial({color:0xece7dc}),70);
      for(let k=0;k<70;k++) keys.setMatrixAt(k,new T.Matrix4().makeTranslation(-.191+(k%14)*.024,.448,.03+Math.floor(k/14)*.022));
      group.add(base,keys);
    }
    place(pro ? 'ic_mouse_gaming' : 'wireless_mouse', .228, .43, .08, .058, .035, .095);
    if (pro) {
      place('ic_can_energy', .38, .43, .08, .065, .16, .065);
      place('ic_chips_red', -.373, .43, -.15, .145, .21, .105);
    } else {
      place('lamp_architect', -.368, .43, -.1, .21, .42, .27);
      place('mug', .375, .43, .065, .104, .108, .09);
      place('pencil_holder', .37, .43, -.17, .09, .15, .09);
    }
  }
  await Promise.all(jobs);
  group.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.geometry.userData.shared = o.material.userData.shared = true;
    o.userData.noInstance = true;
  });
  return group;
}

export function workstation(id) {
  if (!Object.hasOwn(styles, id)) throw Error('未知的辦公室素材');
  if (!cache.has(id)) cache.set(id, build(id).catch(e => { cache.delete(id); throw e; }));
  return cache.get(id);
}
