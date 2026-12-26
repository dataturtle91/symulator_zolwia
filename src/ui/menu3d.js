// Trzy dioramy ekranu wyboru. Te same modele co w grze, jeden renderer i trzy wycinki ekranu.
import * as THREE from 'three';
import { Turtle } from '../models/turtle.js';
import { PlantKit } from '../models/plants.js';
import * as P from '../models/plants.js';
import * as T from '../core/textures.js';
import { sceneUniforms } from '../core/materials.js';
import { disposeTree, lin, mixc, mulc } from '../core/geo.js';
import { noise2, fbm2, smooth, rng, damp, clamp } from '../core/noise.js';

const W = 3.5; // szerokość postumentu
const DZ = 2.5;

const DEFS = {
  galapagos: {
    top: (x, z) => 0.05 * noise2(x * 2, z * 2),
    colors: ['#6a4836', '#4c3a30', '#3a302b'],
    turtle: { p: [-0.05, 0, 0.12], ry: 0.98, s: 1.5 },
    sun: '#ffe2bd',
    sky: ['#8fb7d8', '#e9e2d2'],
    props(K, add, log) {
      void log;
      add(P.opuntia(K, 'krzak', 21), [-1.32, 0, -0.8, 0.4, 0.78]);
      add(P.opuntia(K, 'krzak', 22), [1.38, 0, -0.85, 2.1, 0.68]);
      add(P.opuntia(K, 'niska', 31), [1.55, 0, -0.15, 1, 0.7]);
      add(P.grass(K, { seed: 4, n: 24, h: 0.5, seeds: 2, c0: '#80693a', c1: '#dcc484' }), [-1.45, 0, 0.05, 0, 1], [1.45, 0, -0.1, 1, 0.9], [0.55, 0, -0.95, 2, 1], [-0.6, 0, -1, 3, 1.1]);
      add(P.rock(K, 1), [-1.25, 0, 0.75, 0, 0.27], [1.28, 0, 0.72, 2, 0.24], [-0.85, 0, 1.0, 3, 0.12], [0.75, 0, 1.05, 1, 0.1], [1.55, 0, 0.9, 1, 0.13]);
    },
    back(K, add) {
      add(P.candelabra(K, 3), [-5.6, 0, -13, 0, 1.15]);
      for (const [x, z, s] of [[-4, -11, 1], [3.4, -13, 1], [6, -19, 1.2], [-9, -21, 1.2]]) add(P.opuntia(K, 'drzewo', 11), [x, 0, z, x, s]);
      const r = rng(4);
      const g = [];
      const b = [];
      for (let i = 0; i < 150; i++) g.push([r.range(-16, 16), 0, r.range(-30, -7), r() * 6, r.range(1, 1.9)]);
      for (let i = 0; i < 26; i++) b.push([r.range(-15, 15), 0, r.range(-32, -10), r() * 6, r.range(0.8, 1.4)]);
      add(P.grass(K, { seed: 3, n: 20, h: 0.42, c0: '#7b6638', c1: '#d8c07a', far: 400 }), ...g);
      add(P.shrub(K, { seed: 5, r: 0.85, h: 0.8, far: 400 }), ...b);
      return { ground: '#8c7450', mountain: true, fog: ['#d3d3c8', 0.007], y: 2.1 };
    },
  },
  polska: {
    top: (x, z) => (x + z * 0.75 > 0.55 ? -0.3 * smooth(0.55, 1.1, x + z * 0.75) : 0) + 0.04 * noise2(x * 2, z * 2),
    colors: ['#5f6d33', '#5a4730', '#3c2f22'],
    water: { color: '#5e7a48', x0: -0.6, level: -0.07 },
    turtle: { p: [-0.05, 0.4, 0.2], ry: -1.12, s: 1.5 },
    sun: '#fff0c8',
    sky: ['#a8c8a4', '#e6efcf'],
    props(K, add, log) {
      log([-1.6, 0.05, 0.5], [1.55, 0.2, -0.2], 0.3);
      add(P.cattails(K, { seed: 1, h: 1.75, heads: 3 }), [-1.1, 0, -0.85, 0, 0.9], [-1.42, 0, -0.62, 2, 0.8]);
      add(P.fern(K, { seed: 3, n: 11 }), [1.25, 0, -0.85, 0, 1.1], [0.62, 0, -1.0, 2, 0.85]);
      add([{ geo: P.marigoldGeometry(1), mat: K.solid(400, 0) }], [-1.18, 0, 0.02, 0, 0.92], [-1.5, 0, -0.12, 2, 0.72]);
      add(P.grass(K, { seed: 5, n: 24, h: 0.55, seeds: 1, c0: '#3a5320', c1: '#93b04c' }), [1.42, -0.1, 0.35, 0, 1], [-0.6, 0, 0.95, 1, 0.7], [0.1, 0, -0.95, 1, 1.1], [-1.55, 0, 0.75, 1, 0.8]);
      add(P.lilies(K, { seed: 2, n: 6, R: 0.42, size: 0.15, depth: 0.2 }), [1.08, -0.062, 0.78, 0, 1]);
      add(P.duckweed(K, { seed: 1, R: 0.4 }), [0.45, -0.064, 1.0, 0, 1]);
    },
    back(K, add) {
      const r = rng(8);
      const t = [[], [], []];
      for (let i = 0; i < 46; i++) {
        const z = r.range(-42, -8);
        const x = r.range(-20, 20);
        if (Math.abs(x) < 2.4 + (-z - 8) * 0.05) continue;
        t[i % 3].push([x, 0, z, r() * 6, r.range(0.9, 1.2)]);
      }
      add(P.birch(K, 2), ...t[0]);
      add(P.spruce(K, 3), ...t[1]);
      add(P.pine(K, 1), ...t[2]);
      const g = [];
      const c = [];
      for (let i = 0; i < 110; i++) {
        const z = r.range(-30, -7);
        const x = (r() < 0.5 ? -1 : 1) * r.range(1.8, 9);
        g.push([x, 0, z, r() * 6, r.range(1, 2)]);
      }
      for (let i = 0; i < 14; i++) c.push([(i % 2 ? -1 : 1) * r.range(1.8, 3.6), 0, r.range(-22, -9), r() * 6, 1]);
      add(P.grass(K, { seed: 3, n: 20, h: 0.5, c0: '#3a5320', c1: '#a5c05a', far: 400 }), ...g);
      add(P.cattails(K, { seed: 1, far: 400 }), ...c);
      return { ground: '#66763a', river: '#a9bc8e', fog: ['#b9cf9c', 0.02], y: 1.7 };
    },
  },
  ameryka: {
    top: (x, z) => -0.13 * smooth(-0.1, -0.9, x - z * 0.55 + 0.2) + 0.05 * noise2(x * 2.4, z * 2.4),
    colors: ['#6a5236', '#57432c', '#3a2d1f'],
    water: { color: '#6e6236', x0: -1.75, level: -0.055 },
    turtle: { p: [0.02, 0.0, 0.12], ry: -1.02, s: 1.42 },
    sun: '#ffedd0',
    sky: ['#a9bdb4', '#dfe5d2'],
    props(K, add) {
      add(P.rock(K, 4, { color: { top: '#a39a86', bot: '#6b6252', rust: '#7d7058' } }), [1.35, 0, 0.72, 0, 0.27], [1.05, 0, -0.85, 1, 0.26], [-1.3, 0, -0.72, 2, 0.22], [0.8, 0, 1.0, 2, 0.1]);
      add(P.grass(K, { seed: 5, n: 24, h: 0.72, seeds: 0, c0: '#3c5320', c1: '#a2b85a' }), [-1.5, 0, -0.4, 0, 1], [1.5, 0, -0.35, 1, 1.1], [1.25, 0, -0.6, 2, 0.9]);
      add(P.pistia(K, 1), [-1.35, -0.05, 0.55, 0, 0.5], [-1.0, -0.05, 0.85, 2, 0.42]);
      add(P.duckweed(K, { seed: 1, R: 0.35 }), [-0.75, -0.05, 1.02, 0, 1]);
      add([{ geo: P.rootGeometry([[1.0, -0.1, -0.9], [0.5, 0.16, -0.8], [-0.1, 0.1, -0.95], [-0.6, -0.1, -0.85]], 0.1, 0.05, 3), mat: K.bark('cypress', T.barkCypress, 0.5) }], [0, 0, 0, 0, 1]);
    },
    back(K, add) {
      const r = rng(5);
      const t = [[-4.2, 0, -12, 1, 1], [4.4, 0, -13, 3, 1.05], [-8, 0, -19, 2, 1], [8.5, 0, -20, 5, 1.1], [3.8, 0, -25, 4, 1], [-4, 0, -28, 0, 1]];
      for (let i = 0; i < 26; i++) t.push([r.range(-26, 26), 0, r.range(-58, -31), r() * 6, r.range(0.9, 1.3)]);
      add(P.cypress(K, 5), ...t.filter((_, i) => i % 2));
      add(P.cypress(K, 9), ...t.filter((_, i) => i % 2 === 0));
      const g = [];
      for (let i = 0; i < 60; i++) g.push([(r() < 0.5 ? -1 : 1) * r.range(3, 14), 0, r.range(-34, -9), r() * 6, r.range(1, 2)]);
      add(P.grass(K, { seed: 5, n: 24, h: 0.6, c0: '#3c5320', c1: '#98ab50', far: 400 }), ...g);
      return { ground: '#8c9479', water: true, fog: ['#b9c8b4', 0.019], y: 1.9 };
    },
  },
};

const M4 = new THREE.Matrix4();
const adder = (parent, cast) => (parts, ...list) => {
  for (const pt of parts) {
    const im = new THREE.InstancedMesh(pt.geo, pt.mat, list.length);
    list.forEach(([x, y, z, ry, s], i) => im.setMatrixAt(i, M4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s))));
    im.castShadow = cast && !pt.noShadow;
    im.receiveShadow = true;
    im.frustumCulled = false;
    parent.add(im);
  }
};

function lights(scene, sun, k = 1) {
  const s = new THREE.DirectionalLight(sun, 3.3 * k);
  s.position.set(-3.2, 6, 4.8);
  s.castShadow = true;
  s.shadow.mapSize.set(1024, 1024);
  s.shadow.bias = -0.0008;
  s.shadow.normalBias = 0.02;
  Object.assign(s.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 16 });
  scene.add(s, new THREE.HemisphereLight('#dfeaf2', '#6f6350', 1.75 * k));
  return s;
}

class Diorama {
  constructor(renderer, id) {
    this.id = id;
    const D = DEFS[id];
    this.scene = new THREE.Scene();
    this.U = sceneUniforms();
    const K = (this.K = new PlantKit(this.U));
    this.U.uWind.value = 0.22;
    lights(this.scene, D.sun);
    const rim = new THREE.DirectionalLight('#cfe6d8', 1.3);
    rim.position.set(3, 3.5, -4);
    this.scene.add(rim);
    this.#slab(D);
    this.#backdrop(renderer, D);
    const add = adder(this.scene, true);
    const log = (a, b, r) => {
      const m = new THREE.Mesh(P.logGeometry({ a, b, r, seed: 3, stubs: 3 }), K.bark('log', T.barkLog, 0.95));
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    };
    // rośliny stoją na powierzchni postumentu
    D.props(K, (parts, ...l) => add(parts, ...l.map(([x, y, z, ry, s]) => [x, y === 0 ? D.top(x, z) : y, z, ry, s])), log);
    const t = (this.turtle = new Turtle(id));
    t.root.position.set(...D.turtle.p);
    t.root.rotation.y = D.turtle.ry;
    t.root.scale.setScalar(D.turtle.s);
    this.scene.add(t.root);
    this.cam = new THREE.PerspectiveCamera(24, 1, 1, 40);
    this.k = 0;
    this.t = Math.random() * 9;
    this.ground = (fx, fz) => {
      if (id === 'polska') return null;
      const c = Math.cos(D.turtle.ry);
      const s = Math.sin(D.turtle.ry);
      return D.top(D.turtle.p[0] + c * fx + s * fz, D.turtle.p[2] - s * fx + c * fz) - D.turtle.p[1];
    };
  }

  #slab(D) {
    const g = new THREE.BoxGeometry(W, 0.62, DZ, 60, 8, 44);
    g.translate(0, -0.31, 0);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const [a, b, c] = D.colors.map(lin);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = clamp(-v.y / 0.62);
      const edge = Math.max(Math.abs(v.x) / (W / 2), Math.abs(v.z) / (DZ / 2));
      if (k < 0.001) {
        v.y += D.top(v.x, v.z);
      } else v.y += D.top(v.x, v.z) * (1 - k);
      if (edge > 0.999) {
        const n = fbm2(v.x * 2.6 + v.z * 1.9, v.y * 4, 3);
        const f = 1 + (n * 0.055 - k * 0.055);
        v.x *= f;
        v.z *= f;
      }
      p.setXYZ(i, v.x, v.y, v.z);
      const n = fbm2(v.x * 1.7 + 3, v.z * 1.7 + v.y * 5, 4);
      let q = k < 0.001 ? mixc(a, b, clamp(0.35 + n * 1.6)) : mixc(b, c, clamp(k * 1.3 + n));
      q = mulc(q, 1 + n * 0.5);
      col.set(q, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const grain = T.toTexture(T.rockCanvas());
    grain.repeat.set(1.6, 1.2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, bumpMap: grain, bumpScale: 1.6, roughness: 0.95 }));
    m.material.color.setScalar(1.6);
    m.receiveShadow = m.castShadow = true;
    this.scene.add(m);
    if (D.water) {
      const nt = T.toTexture(T.waterNormalCanvas(), { srgb: false });
      nt.repeat.set(1, 0.8);
      this.wn = nt;
      const w = new THREE.Mesh(
        new THREE.BoxGeometry(W * 0.985, 0.3, DZ * 0.985),
        new THREE.MeshStandardMaterial({ color: D.water.color, transparent: true, opacity: 0.62, roughness: 0.08, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(0.18, 0.18), depthWrite: false }),
      );
      w.position.y = D.water.level - 0.15;
      w.renderOrder = 2;
      this.scene.add(w);
    }
  }

  /** Tło dioramy: jednorazowy render prawdziwej, małej sceny z modeli gry do tekstury. */
  #backdrop(renderer, D) {
    const s = new THREE.Scene();
    const U = sceneUniforms();
    const K = new PlantKit(U);
    const o = D.back(K, adder(s, false));
    s.fog = new THREE.FogExp2(o.fog[0], o.fog[1]);
    lights(s, D.sun, 1);
    s.traverse((l) => l.isLight && (l.castShadow = false));
    const gr = new THREE.PlaneGeometry(140, 90, 70, 45).rotateX(-Math.PI / 2).translate(0, 0, -42);
    const pos = gr.attributes.position;
    const cc = new Float32Array(pos.count * 3);
    const gc = lin(o.ground);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let q = mulc(gc, 1 + fbm2(x * 0.3, z * 0.3, 3) * 0.9);
      if (o.river) q = mixc(q, lin(o.river), smooth(1.9 + (-z - 8) * 0.02, 1.2, Math.abs(x + Math.sin(z * 0.2) * 0.8)));
      cc.set(q, i * 3);
    }
    gr.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    s.add(new THREE.Mesh(gr, new THREE.MeshLambertMaterial({ vertexColors: true })));
    if (o.mountain) {
      const sh = [];
      const N = 90;
      for (let i = 0; i <= N; i++) {
        const x = -60 + (120 * i) / N;
        const h = 3 + 11 * Math.exp(-(((x - 9) / 15) ** 2)) + 5 * Math.exp(-(((x + 21) / 13) ** 2)) - 1.6 * Math.exp(-(((x - 9) / 3.4) ** 2)) + fbm2(x * 0.16, 3, 4) * 1.8;
        sh.push(new THREE.Vector2(x, h));
      }
      const shape = new THREE.Shape([new THREE.Vector2(-60, -2), ...sh, new THREE.Vector2(60, -2)]);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: '#8b8a94', fog: false }));
      m.position.z = -95;
      s.add(m);
    }
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 200),
      new THREE.ShaderMaterial({
        uniforms: { a: { value: new THREE.Color(D.sky[0]) }, b: { value: new THREE.Color(D.sky[1]) }, t: { value: T.toTexture(T.cloudCanvas(), { srgb: false }) } },
        vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform vec3 a,b; uniform sampler2D t; varying vec2 vU; void main(){ float c=smoothstep(.5,.85,texture2D(t,vU*vec2(3.,2.4)).r); gl_FragColor=vec4(mix(mix(b,a,smoothstep(.5,.72,vU.y)),vec3(1.),c*.4),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      }),
    );
    sky.position.z = -150;
    s.add(sky);
    const c = new THREE.PerspectiveCamera(34, 0.94, 0.5, 400);
    c.position.set(0, o.y, 0);
    c.lookAt(0, o.y + 0.75, -10);
    const rt = (this.rt = new THREE.WebGLRenderTarget(560, 596, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
    rt.texture.colorSpace = THREE.NoColorSpace;
    U.uFocus.value.set(0, 0, -12);
    const sh = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(rt);
    renderer.setClearColor('#000', 1);
    renderer.clear();
    renderer.render(s, c);
    renderer.setRenderTarget(null);
    renderer.shadowMap.enabled = sh;
    disposeTree(s);

    // zaokrąglony panel
    const w = 2.86;
    const h = 3.04;
    const r = 0.13;
    const q = new THREE.Shape();
    q.moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(w / 2, h - r).quadraticCurveTo(w / 2, h, w / 2 - r, h).lineTo(-w / 2 + r, h).quadraticCurveTo(-w / 2, h, -w / 2, h - r);
    const g = new THREE.ShapeGeometry(q, 10);
    const uv = g.attributes.uv;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h);
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { t: { value: rt.texture } },
        vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        // render docelowy zapisany liniowo: mapowanie tonów i sRGB dopiero tutaj
        fragmentShader: `uniform sampler2D t; varying vec2 vU; void main(){ gl_FragColor=vec4(texture2D(t,vU).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      }),
    );
    m.position.set(0, -0.05, -DZ / 2 + 0.03);
    this.scene.add(m);
    // jasna obwódka aktywnej dioramy
    const o1 = new THREE.Shape(q.getPoints(10).map((v) => new THREE.Vector2(v.x * 1.018, v.y * 1.0 + (v.y > 0.1 ? 0.028 : 0))));
    this.ring = new THREE.Mesh(new THREE.ShapeGeometry(o1), new THREE.MeshBasicMaterial({ color: '#dff0b8', transparent: true, opacity: 0, toneMapped: false }));
    this.ring.position.set(0, -0.05, -DZ / 2 + 0.01);
    this.scene.add(this.ring);
    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.5, h * 1.42),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { k: { value: 0 }, s: { value: new THREE.Vector2(w * 0.75, h * 0.71) }, b: { value: new THREE.Vector2(w / 2, h / 2) } },
        vertexShader: 'uniform vec2 s; varying vec2 vP; void main(){ vP=(uv*2.-1.)*s; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float k; uniform vec2 b; varying vec2 vP; void main(){ vec2 d=abs(vP)-b+.1; float r=length(max(d,0.))-.1; float a=exp(-max(r,0.)*5.2)*smoothstep(.62,.2,r); gl_FragColor=vec4(.72,.86,.5,a*k*.62); }',
      }),
    );
    this.halo.position.set(0, h / 2 - 0.05, -DZ / 2 - 0.02);
    this.scene.add(this.halo);
  }

  update(dt, active) {
    this.t += dt;
    this.k = damp(this.k, active ? 1 : 0, 7, dt);
    this.U.uTime.value += dt;
    if (this.wn) this.wn.offset.set(this.t * 0.012, this.t * 0.008);
    this.turtle.update(dt, { speed: 0, turn: 0, bask: 0, ground: this.id === 'polska' ? null : this.ground });
    // ciało ułożone na kłodzie
    if (this.id === 'polska') this.turtle.root.rotation.set(0.0, DEFS.polska.turtle.ry, 0.05);
    this.ring.material.opacity = this.k;
    this.halo.material.uniforms.k.value = this.k;
  }

  render(renderer, rect, H) {
    const { x, y, w, h } = rect;
    if (w < 10 || h < 10) return;
    const a = w / h;
    const c = this.cam;
    c.aspect = a;
    c.fov = 23;
    const tan = Math.tan((c.fov * Math.PI) / 360);
    // zmieść postument w szerokości i panel w wysokości
    const d = Math.max((W * 1.04) / (2 * tan * a), 3.9 / (2 * tan)) / (1 + this.k * 0.035);
    c.position.set(0, 1.3 + d * 0.2, DZ / 2 + d);
    c.lookAt(0, 1.27, 0);
    c.updateProjectionMatrix();
    renderer.setViewport(x, H - y - h, w, h);
    renderer.setScissor(x, H - y - h, w, h);
    renderer.render(this.scene, c);
  }

  dispose() {
    this.rt.dispose();
    this.scene.traverse((o) => o.isLight && o.shadow?.map?.dispose());
    disposeTree(this.scene);
  }
}

export class MenuScene {
  constructor(renderer, ids) {
    this.r = renderer;
    this.list = ids.map((id) => new Diorama(renderer, id));
    this.bg = new THREE.Scene();
    this.bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const q = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: 'varying vec2 v; void main(){ float d=length((v-vec2(.5,.56))*vec2(1.,.85)); vec3 c=mix(vec3(.142,.235,.208),vec3(.043,.09,.082),smoothstep(.05,.75,d)); c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.)-.5)*.006; gl_FragColor=vec4(c,1.); }',
      }),
    );
    q.frustumCulled = false;
    this.bg.add(q);
  }

  update(dt, active) {
    this.list.forEach((d, i) => d.update(dt, i === active));
  }

  render(rects) {
    const r = this.r;
    const H = innerHeight;
    r.setScissorTest(false);
    r.setViewport(0, 0, innerWidth, H);
    r.autoClear = false;
    r.clear();
    r.render(this.bg, this.bgCam);
    r.setScissorTest(true);
    this.list.forEach((d, i) => {
      r.clearDepth();
      if (rects[i]) d.render(r, rects[i], H);
    });
    r.setScissorTest(false);
    r.setViewport(0, 0, innerWidth, H);
    r.autoClear = true;
  }

  dispose() {
    for (const d of this.list) d.dispose();
    disposeTree(this.bg);
  }
}
