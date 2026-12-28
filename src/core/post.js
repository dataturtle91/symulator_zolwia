// Postprocessing najwyższej jakości: cieniowanie zakamarków (AO) i delikatna poświata najjaśniejszych miejsc.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (uniforms, fragmentShader, toneMapped = false) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped });
const MIPS = 4;

export class Post {
  constructor(level) {
    this.w = this.h = 0;
    this.size = new THREE.Vector2();
    this.quad = new FullScreenQuad();
    this.ao = pass(
      { tD: { value: null }, P: { value: new THREE.Matrix4() }, Pi: { value: new THREE.Matrix4() }, camW: { value: new THREE.Matrix4() }, level: { value: level } },
      /* glsl */ `
      uniform sampler2D tD; uniform mat4 P, Pi, camW; uniform float level; varying vec2 vUv;
      vec3 at(vec2 uv) { vec4 p = Pi * vec4(vec3(uv, textureLod(tD, uv, 0.).r) * 2. - 1., 1.); return p.xyz / p.w; }
      void main() {
        vec3 p = at(vUv);
        vec3 n = normalize(cross(dFdx(p), dFdy(p)));
        float dist = -p.z;
        float fade = 1. - smoothstep(16., 32., dist);
        // pod taflą AO dna prześwitywałoby na powierzchnię wody
        float y = (camW * vec4(p, 1.)).y;
        if (camW[3].y > level) fade *= smoothstep(level - .12, level + .02, y);
        if (fade <= 0.) { gl_FragColor = vec4(1., dist, 0., 1.); return; }
        float R = .42;
        float a0 = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        float occ = 0.;
        const int N = 12;
        for (int i = 0; i < N; i++) {
          float k = (float(i) + .5) / float(N);
          float a = a0 + float(i) * 2.39996;
          vec2 o = vec2(cos(a), sin(a)) * sqrt(k) * R * .5 * vec2(P[0][0], P[1][1]) / max(dist, .4);
          vec3 v = at(vUv + o) - p;
          float d2 = dot(v, v);
          occ += max(dot(v, n) - .012 - dist * .0025, 0.) / (d2 + .012) * smoothstep(R * R, 0., d2);
        }
        gl_FragColor = vec4(1. - clamp(occ * R * 1.5 / float(N), 0., .75) * fade, dist, 0., 1.);
      }`,
    );
    this.blur = pass(
      { tA: { value: null }, px: { value: new THREE.Vector2() } },
      /* glsl */ `
      uniform sampler2D tA; uniform vec2 px; varying vec2 vUv;
      void main() {
        vec2 c = texture2D(tA, vUv).rg;
        float s = 0., w = 0.;
        for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) {
          vec2 q = texture2D(tA, vUv + (vec2(x, y) + .5) * px).rg;
          float k = exp(-abs(q.g - c.g) * 8. / (1. + c.g * .2)) + .001;
          s += q.r * k; w += k;
        }
        gl_FragColor = vec4(s / w, c.g, 0., 1.);
      }`,
    );
    this.down = pass(
      { tA: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } },
      /* glsl */ `
      uniform sampler2D tA; uniform vec2 px; uniform float cut; varying vec2 vUv;
      vec3 f(vec2 o) {
        vec3 c = min(texture2D(tA, vUv + o * px).rgb, vec3(6.));
        if (cut <= 0.) return c;
        float l = max(c.r, max(c.g, c.b));
        return c * smoothstep(cut, cut * 1.8, l) / (1. + l * .3); // tłumi migotanie pojedynczych pikseli
      }
      void main() { gl_FragColor = vec4((f(vec2(-1.)) + f(vec2(1., -1.)) + f(vec2(-1., 1.)) + f(vec2(1.))) * .25, 1.); }`,
    );
    this.up = pass(
      { tA: { value: null }, px: { value: new THREE.Vector2() } },
      /* glsl */ `
      uniform sampler2D tA; uniform vec2 px; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tA, vUv).rgb * 4.;
        for (int i = 0; i < 4; i++) {
          vec2 d = i < 2 ? vec2(float(i) * 2. - 1., 0.) : vec2(0., float(i) * 2. - 5.);
          c += texture2D(tA, vUv + d * px).rgb * 2.;
          c += texture2D(tA, vUv + (d + vec2(d.y, -d.x)) * px).rgb;
        }
        gl_FragColor = vec4(c / 16., 1.);
      }`,
    );
    this.up.blending = THREE.AdditiveBlending;
    this.up.transparent = true;
    this.out = pass(
      { tC: { value: null }, tA: { value: null }, tB: { value: null } },
      /* glsl */ `
      uniform sampler2D tC, tA, tB; varying vec2 vUv;
      void main() {
        vec3 c = max(texture2D(tC, vUv).rgb, 0.) * texture2D(tA, vUv).r + texture2D(tB, vUv).rgb * .16;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
      true,
    );
  }

  #resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.#free();
    this.w = w;
    this.h = h;
    const type = THREE.HalfFloatType;
    this.rt = new THREE.WebGLRenderTarget(w, h, { type, samples: 4, depthTexture: new THREE.DepthTexture(w, h) });
    const small = (k) => new THREE.WebGLRenderTarget(Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k)), { type, depthBuffer: false });
    this.a = small(2);
    this.b = small(2);
    this.mips = Array.from({ length: MIPS }, (_, i) => small(4 << i));
  }

  #draw(r, mat, target) {
    this.quad.material = mat;
    r.setRenderTarget(target);
    this.quad.render(r);
  }

  render(r, scene, cam) {
    r.getDrawingBufferSize(this.size);
    this.#resize(this.size.x, this.size.y);
    r.setRenderTarget(this.rt);
    r.render(scene, cam);
    const auto = r.autoClear;
    r.autoClear = false;
    const A = this.ao.uniforms;
    A.tD.value = this.rt.depthTexture;
    A.P.value.copy(cam.projectionMatrix);
    A.Pi.value.copy(cam.projectionMatrixInverse);
    A.camW.value.copy(cam.matrixWorld);
    this.#draw(r, this.ao, this.a);
    this.blur.uniforms.tA.value = this.a.texture;
    this.blur.uniforms.px.value.set(1 / this.a.width, 1 / this.a.height);
    this.#draw(r, this.blur, this.b);
    let src = this.rt;
    this.mips.forEach((m, i) => {
      const u = this.down.uniforms;
      u.tA.value = src.texture;
      u.px.value.set(1 / src.width, 1 / src.height);
      u.cut.value = i ? 0 : 0.95;
      this.#draw(r, this.down, m);
      src = m;
    });
    for (let i = MIPS - 1; i > 0; i--) {
      const m = this.mips[i];
      this.up.uniforms.tA.value = m.texture;
      this.up.uniforms.px.value.set(1 / m.width, 1 / m.height);
      this.#draw(r, this.up, this.mips[i - 1]);
    }
    const o = this.out.uniforms;
    o.tC.value = this.rt.texture;
    o.tA.value = this.b.texture;
    o.tB.value = this.mips[0].texture;
    this.#draw(r, this.out, null);
    r.autoClear = auto;
  }

  #free() {
    this.rt?.depthTexture.dispose();
    for (const t of [this.rt, this.a, this.b, ...(this.mips ?? [])]) t?.dispose();
  }

  dispose() {
    this.#free();
    for (const m of [this.ao, this.blur, this.down, this.up, this.out]) m.dispose();
    this.quad.dispose();
  }
}
