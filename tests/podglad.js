// Narzędzie deweloperskie: podgląd modeli z gry na jasnym tle, ?co=zolw&id=polska itd.
import * as THREE from 'three';
import { Turtle } from '../src/models/turtle.js';
import * as A from '../src/models/animals.js';
import { fox } from '../src/models/fox.js';
import { stork } from '../src/models/stork.js';
import { setupGrade } from '../src/core/grade.js';
import * as P from '../src/models/plants.js';
import { sceneUniforms } from '../src/core/materials.js';

const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
r.setSize(innerWidth, innerHeight);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFSoftShadowMap;
setupGrade(r);
const s = new THREE.Scene();
s.background = new THREE.Color('#cdd5d9');
const U = sceneUniforms();
const cam = new THREE.PerspectiveCamera(26, innerWidth / innerHeight, 0.1, 300);
const sun = new THREE.DirectionalLight('#fff3e0', 3);
sun.position.set(-5, 9, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 60 });
s.add(sun, new THREE.HemisphereLight('#e8f0f5', '#8d8577', 1.7));
const fl = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#c3cacd' }));
fl.receiveShadow = true;
s.add(fl);
const what = q.get('co') ?? 'zolw';
const step = [];
if (what === 'zolw') {
  const id = q.get('id') ?? 'polska';
  [[-4.2, -Math.PI / 2, {}], [-1.35, 0.0, {}], [1.3, -0.75, { speed: 0.6 }], [4, -0.75, { defend: 1 }]].forEach(([x, a, st]) => {
    const t = new Turtle(id);
    t.root.position.x = x;
    t.root.rotation.y = a;
    s.add(t.root);
    step.push((dt) => t.update(dt, st));
  });
  cam.position.set(0, 1.6, 12.2);
  cam.lookAt(0, 0.35, 0);
} else if (what === 'zblizenie') {
  // ?co=zblizenie&id=lis|bocian|krab|legwan – trzy ujęcia jednego modelu
  const K = new A.AnimalKit();
  const id = q.get('id');
  const crab = () => {
    const root = new THREE.Mesh(A.crabGeometry(), K.gloss);
    root.castShadow = true;
    return { root, update() {} };
  };
  const make = { lis: () => fox(K), bocian: () => stork(K), krab: crab, legwan: () => A.reptile(K, 'ladowy') }[id];
  const [gap, y, z] = { lis: [2.3, 0.75, 7.5], bocian: [1.8, 1.25, 8], krab: [0.5, 0.05, 1.6], legwan: [1.3, 0.2, 4] }[id];
  [[-1.5, {}], [0.5, { speed: id === 'legwan' ? 0.2 : 0.7 }], [2.4, { crouch: 1, peck: 1 }]].forEach(([a, st], i) => {
    const m = make();
    m.root.position.x = (i - 1) * gap;
    m.root.rotation.y = a;
    s.add(m.root);
    let t = i * 3;
    step.push((dt) => m.update((t += dt), st, dt));
  });
  cam.position.set(0, y + z * 0.22, z);
  cam.lookAt(0, y, 0);
} else if (what === 'zwierzeta') {
  const K = new A.AnimalKit();
  const list = q.get('id') === '2'
    ? [[A.finch(K), -5.5, 2.4], [A.booby(K), -4, 1.4], [A.waterfowl(K, 'krzyzowka'), -2.2, 1.2], [A.waterfowl(K, 'labedz'), 0, 1], [A.dragonfly(K), 2, 2, 1], [A.reptile(K, 'morski'), 3.6, 1.6], [A.reptile(K, 'ladowy'), 5.4, 1.6]]
    : [[A.hawk(K), -5.8, 1.1, 1.8], [A.frigate(K), -5.8, 1, 3.6], [stork(K), -2.6, 1], [A.wader(K, 'czapla'), -0.8, 1], [fox(K), 1, 1], [A.quadruped(K, 'wydra'), 3, 1], [A.reptile(K, 'aligator'), 5.6, 1]];
  for (const [m, x, k, y = 0] of list) {
    m.root.position.set(x, y, 0);
    m.root.scale.setScalar(k);
    m.root.rotation.y = 0.9;
    s.add(m.root);
    let t = 0;
    step.push((dt) => m.update((t += dt), { speed: 0.6, jaw: 0.6 }, dt));
  }
  if (q.get('id') === '2') {
    [A.crabGeometry(), A.frogGeometry({}), A.crayfishGeometry(), A.fishGeometry({}), A.catfishGeometry(), A.fishGeometry({ back: '#4a5a2c', side: '#b09a48', belly: '#d9803a', fin: '#6d7a45', deep: 1.5, spots: '#3f6a6a', len: 0.42 }), A.tadpolesGeometry(), A.larvaeGeometry(), A.snailGeometry(), A.paintedTurtleGeometry()].forEach((g, i) => {
      const m = new THREE.Mesh(g, K.mat);
      m.position.set(-5.4 + i * 1.2, i > 2 && i < 6 ? 0.2 : 0.01, 2.6);
      m.rotation.y = 1;
      m.scale.setScalar(2);
      s.add(m);
    });
  }
  cam.position.set(0, 2.6, 15);
  cam.lookAt(0, 1.5, 0);
} else {
  const K = new P.PlantKit(U);
  const sets = {
    g: [[P.opuntia(K, 'drzewo', 1), -7], [P.opuntia(K, 'krzak', 2), -4.6], [P.opuntia(K, 'niska', 3), -3], [P.shrub(K, { seed: 1 }), -1.2], [P.dryShrub(K, 4), 0.8], [P.grass(K, { seed: 1, n: 26, seeds: 3 }), 2.2], [P.rock(K, 1), 4], [P.rock(K, 5), 6.4], [P.candelabra(K, 2), 8.4]],
    p: [[P.cattails(K, { seed: 1 }), -7], [P.lilies(K, { seed: 2, depth: 0.1 }), -4.6], [[{ geo: P.marigoldGeometry(1), mat: K.solid(60, 0) }], -2.4], [P.fern(K, { seed: 3 }), -0.6], [[{ geo: P.logGeometry({ a: [-1, 0.4, 0], b: [1.2, 0.5, 0.6], r: 0.35 }), mat: K.bark('log', () => P_bark(), 0.9) }], 1.8], [P.grass(K, { seed: 4, n: 30, h: 0.8, c0: '#35501f', c1: '#86a04a', seeds: 3 }), 4.2], [P.weed(K, { seed: 1 }), 5.8], [P.pondweed(K, { seed: 1 }), 7.2], [P.duckweed(K, { seed: 1 }), 9]],
    a: [[P.knees(K, 1, 6), -7], [P.pistia(K, 1), -4.8], [P.lilies(K, { seed: 5, flower: 'zolta', depth: 0.1, raised: 3 }), -2.8], [[{ geo: P.stumpGeometry(1), mat: K.bark('cypress', () => P_bark(), 0.6) }], 0.4], [P.arum(K, 1), 3], [P.shrub(K, { seed: 3, key: 'bagienny' }), 5], [P.litter(K, 1), 7]],
    d: [[P.pine(K, 1), -22], [P.birch(K, 2), -12], [P.spruce(K, 3), -3], [P.willow(K, 4), 8], [P.cypress(K, 5), 21]],
  };
  for (const [parts, x] of sets[q.get('id') ?? 'g'])
    for (const p of parts) {
      const m = new THREE.InstancedMesh(p.geo, p.mat, 1);
      m.setMatrixAt(0, new THREE.Matrix4());
      m.position.x = x;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      s.add(m);
    }
  if (q.get('id') === 'd') {
    cam.position.set(0, 9, 62);
    cam.lookAt(0, 9, 0);
    U.uVeg.value = 10;
  } else {
    cam.position.set(0, 3, 18.5);
    cam.lookAt(0.6, 1.3, 0);
  }
}
import { barkLog as P_bark } from '../src/core/textures.js';
let n = 0;
const loop = () => {
  U.uTime.value += 0.016;
  U.uFocus.value.copy(cam.position);
  for (const f of step) f(0.016);
  r.render(s, cam);
  if (++n === 50) document.title = 'gotowe';
  else requestAnimationFrame(loop);
};
loop();
