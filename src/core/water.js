// Woda: głębokość z mapy wysokości, odbicia płaskie (stawy) lub nieba (ocean), piana, widok od spodu.
import * as THREE from 'three';
import * as T from './textures.js';

export const REFLECT_LAYER = 2;

export function createWater({ level, size, heightTex, heightSize, shallow, deep, clarity, foam = 0, waves = 0, planar = true, center = [0, 0], segs = 1, underTint }) {
  const uniforms = {
    time: { value: 0 },
    tN: { value: T.toTexture(T.waterNormalCanvas(), { srgb: false, aniso: 4 }) },
    tNoise: { value: T.toTexture(T.cloudCanvas(), { srgb: false }) },
    tH: { value: heightTex },
    hSize: { value: heightSize },
    level: { value: level },
    shallow: { value: new THREE.Color(shallow) },
    deep: { value: new THREE.Color(deep) },
    clarity: { value: clarity },
    foam: { value: foam },
    waves: { value: waves },
    skyTop: { value: new THREE.Color() },
    skyHor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunCol: { value: new THREE.Color() },
    light: { value: new THREE.Color() },
    ripple: { value: 1 },
    body4: { value: new THREE.Vector4(0, 1, 0, 1.15) },
    tR: { value: null },
    rM: { value: new THREE.Matrix4() },
    rK: { value: 0 },
    fogCol: { value: new THREE.Color() },
    fogD: { value: 0.01 },
    underCol: { value: new THREE.Color(underTint ?? deep) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float time, waves, hSize, level;
      uniform sampler2D tH;
      uniform mat4 rM;
      varying vec3 vW; varying vec4 vR; varying float vCrest;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        vCrest = 0.;
        if (waves > 0.) {
          float dep = clamp((level - texture2D(tH, w.xz / hSize + .5).r) / 5., 0., 1.);
          float far = 1. - smoothstep(60., 150., length(w.xz));
          float a = waves * (0.25 + .75 * dep) * far * smoothstep(0., .12, dep);
          float p1 = w.x * .23 + w.z * .05 + time * .9 + sin(w.z * .06) * 1.6;
          float p2 = w.x * .41 - w.z * .16 + time * 1.35;
          float s1 = sin(p1);
          vCrest = s1;
          w.y += (s1 * .8 + .2 * sin(p1 * 2.) + sin(p2) * .35 + sin(w.z * .5 + time) * .12) * a;
        }
        vW = w.xyz;
        vR = rM * vec4(w.x, level, w.z, 1.);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 body4;
      uniform float time, hSize, level, clarity, foam, waves, ripple, rK, fogD;
      uniform vec3 shallow, deep, skyTop, skyHor, sunDir, sunCol, light, fogCol, underCol;
      uniform sampler2D tN, tNoise, tH, tR;
      varying vec3 vW; varying vec4 vR; varying float vCrest;
      void main() {
        vec3 toC = cameraPosition - vW;
        float dist = length(toC);
        vec3 V = toC / dist;
        vec2 p = vW.xz;
        vec3 n1 = texture2D(tN, p * .085 + vec2(time * .012, time * .017)).xyz * 2. - 1.;
        vec3 n2 = texture2D(tN, p * .21 + vec2(-time * .021, time * .012)).xyz * 2. - 1.;
        float nk = ripple / (1. + dist * .018);
        vec3 N = normalize(vec3((n1.x * .6 + n2.x * .4) * nk, 1., (n1.y * .6 + n2.y * .4) * nk));
        vec2 huv = vW.xz / hSize + .5;
        float inside = step(0., huv.x) * step(huv.x, 1.) * step(0., huv.y) * step(huv.y, 1.);
        float depth = mix(7., level - texture2D(tH, huv).r, inside);
        float fogF = 1. - exp(-fogD * fogD * dist * dist);

        if (!gl_FrontFacing) {
          // spod wody: jasne okno Snella i falujące refleksy
          float up = clamp(-V.y + (N.x + N.z) * .35, 0., 1.);
          float win = smoothstep(.32, .8, up);
          vec3 c = mix(underCol * .85, (skyHor * .6 + skyTop * .4) * vec3(.75, .95, .8), win * .75);
          float g = pow(clamp(n1.x * n2.y * 2.2 + .32 + (n1.y + n2.x) * .4, 0., 1.), 3.);
          c += (light * .55) * g * (.35 + win);
          c = mix(c, fogCol, fogF);
          gl_FragColor = vec4(c, mix(.9, .72, win));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        float cosT = max(dot(V, N), 0.);
        float fres = .03 + .97 * pow(1. - cosT, 4.2);
        if (foam > 0.) fres *= .5; // wzburzony ocean odbija mniej nieba przy horyzoncie
        vec3 R = reflect(-V, N);
        vec3 refl = mix(skyHor, skyTop, pow(clamp(R.y, 0., 1.), .6));
        if (rK > 0.) {
          vec2 ruv = vR.xy / vR.w + N.xz * .055;
          vec3 pr = texture2D(tR, clamp(ruv, .002, .998)).rgb;
          refl = mix(refl, min(pr, vec3(1.15)), rK);
        }
        float dk = 1. - exp(-max(depth, 0.) * clarity);
        // patrząc pod kątem widzimy grubszą warstwę wody
        // nad żółwiem liczy się głębokość jego grzbietu, a nie dna – pozostaje widoczny tuż pod taflą
        float bd = max(level - body4.y, 0.);
        vec2 pb = p - V.xz / max(V.y, .22) * bd;
        float seen = smoothstep(body4.w, body4.w * .62, length(pb - body4.xz)) * step(.01, bd);
        float dv = 1. - exp(-max(mix(depth, min(depth, bd), seen), 0.) * clarity / max(cosT, .3));
        vec3 body = mix(shallow, deep, dk) * light;
        float a = mix(.12, .97, dv);
        vec3 c = body;
        float gl = max(dot(R, sunDir), 0.);
        float spec = (pow(gl, foam > 0. ? 180. : 700.) * 4. + pow(gl, 24.) * .2) * (foam > 0. ? 1. : mix(1., .16, cosT));
        spec = min(spec, .85);
        c = mix(c, refl, fres);
        c += sunCol * spec;
        a = clamp(a + fres * .75 * (1. - .4 * seen) * (1. - .45 * smoothstep(7., 2.5, dist)) + spec, 0., 1.);
        // piana przyboju
        if (foam > 0.) {
          float n = texture2D(tNoise, p * .11 + vec2(time * .01, 0.)).r;
          float nn = texture2D(tNoise, p * .42 - vec2(0., time * .02)).g;
          float swash = .5 + .5 * sin(time * .55 + p.y * .07 + n * 3.);
          float band = smoothstep(.55 + swash * .5, .02, depth + (n - .5) * .5);
          float rows = smoothstep(.82, 1., sin(depth * 2.6 + time * .8 + n * 4.2)) * smoothstep(3.4, .6, depth);
          float crest = smoothstep(.62, 1., vCrest) * smoothstep(5.2, 2., depth) * .8;
          float f = clamp(band + rows * .9 + crest, 0., 1.) * smoothstep(.34, .62, nn + band * .25 + crest * .1) * foam * inside;
          float caps = smoothstep(.8, .92, nn * .6 + n * .5) * waves * .35;
          f = clamp(f + caps, 0., 1.);
          c = mix(c, vec3(.92, .96, .97) * (light * .55 + .1), f);
          a = max(a, f * .94);
        }
        a *= smoothstep(-.02, .05, depth + .012);
        c = mix(c, fogCol, fogF);
        a = max(a, fogF * step(0.05, depth));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(center[0], level, center[1]);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  mesh.name = 'woda';
  return { mesh, u: uniforms, planar, level };
}

/** Niskorozdzielcze odbicie płaskie z ukośną płaszczyzną przycinania. Rysuje tylko warstwę REFLECT_LAYER. */
export class PlanarReflection {
  constructor(level) {
    this.level = level;
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(REFLECT_LAYER);
    this.rt = null;
    this.frame = 0;
    this.width = 0;
    this._plane = new THREE.Plane();
    this._v4 = new THREE.Vector4();
    this._q = new THREE.Vector4();
    this._t = new THREE.Vector3();
  }

  setSize(w) {
    if (w === this.width) return;
    this.width = w;
    this.rt?.dispose();
    this.rt = w ? new THREE.WebGLRenderTarget(w, Math.round(w * 0.6), { type: THREE.HalfFloatType, samples: 0 }) : null;
  }

  render(renderer, scene, camera, water) {
    const u = water.u;
    if (!this.rt || camera.position.y < this.level + 0.05) {
      u.rK.value = 0;
      return;
    }
    u.rK.value = 1;
    u.tR.value = this.rt.texture;
    if (this.frame++ % 3) return; // co trzecia klatka – macierz rzutu jest zapamiętana, więc obraz się nie ślizga
    const c = this.cam;
    c.fov = camera.fov;
    c.aspect = camera.aspect;
    c.near = 0.2;
    c.far = 130;
    c.updateProjectionMatrix();
    c.position.copy(camera.position);
    c.position.y = 2 * this.level - camera.position.y;
    camera.getWorldDirection(this._t);
    this._t.y *= -1;
    this._t.add(c.position);
    c.up.set(0, 1, 0);
    c.lookAt(this._t);
    c.updateMatrixWorld();
    u.rM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    u.rM.value.multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // ukośna płaszczyzna bliska (Lengyel)
    this._plane.setComponents(0, 1, 0, -(this.level - 0.02)).applyMatrix4(c.matrixWorldInverse);
    const cp = this._v4.set(this._plane.normal.x, this._plane.normal.y, this._plane.normal.z, this._plane.constant);
    const pe = c.projectionMatrix.elements;
    const q = this._q;
    q.x = (Math.sign(cp.x) + pe[8]) / pe[0];
    q.y = (Math.sign(cp.y) + pe[9]) / pe[5];
    q.z = -1;
    q.w = (1 + pe[10]) / pe[14];
    cp.multiplyScalar(2 / cp.dot(q));
    pe[2] = cp.x;
    pe[6] = cp.y;
    pe[10] = cp.z + 1;
    pe[14] = cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
  }

  dispose() {
    this.rt?.dispose();
    this.rt = null;
  }
}
