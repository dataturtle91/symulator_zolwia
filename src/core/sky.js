// Kopuła nieba: gradient, słońce, księżyc, gwiazdy i chmury z kafelkowanego szumu.
import * as THREE from 'three';
import * as T from './textures.js';

export function createSky() {
  const uniforms = {
    top: { value: new THREE.Color('#5b93c7') },
    horizon: { value: new THREE.Color('#cfe0ea') },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunCol: { value: new THREE.Color('#fff2cf') },
    glow: { value: 0.3 },
    moonDir: { value: new THREE.Vector3(-0.45, 0.42, 0.78).normalize() },
    night: { value: 0 },
    cover: { value: 0.3 },
    cloudCol: { value: new THREE.Color('#ffffff') },
    time: { value: 0 },
    under: { value: 0 },
    underCol: { value: new THREE.Color('#335544') },
    tNoise: { value: T.toTexture(T.cloudCanvas(), { srgb: false }) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main() {
        vD = position;
        vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, sunDir, sunCol, moonDir, cloudCol, underCol;
      uniform float glow, night, cover, time, under;
      uniform sampler2D tNoise;
      varying vec3 vD;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vD);
        float h = max(d.y, 0.);
        vec3 c = mix(horizon, top, pow(smoothstep(0., .62, h), .62));
        float s = max(dot(d, sunDir), 0.);
        c += sunCol * (pow(s, 5.) * .22 + pow(s, 40.) * .35) * glow;
        float disc = smoothstep(.99955, .99985, s);
        float m = max(dot(d, moonDir), 0.);
        c += vec3(.20, .30, .48) * (pow(m, 60.) * .35 + pow(m, 700.) * .5) * night;
        // gwiazdy
        if (night > .02 && d.y > 0.) {
          vec2 q = d.xz / (d.y + .55) * 95.;
          vec2 i = floor(q);
          float r = h2(i);
          vec2 f = fract(q) - .5 - (vec2(h2(i + 3.), h2(i + 7.)) - .5) * .6;
          float st = step(.955, r) * smoothstep(.13, .0, length(f)) * (.6 + .4 * sin(time * 2. + r * 90.));
          c += st * night * smoothstep(.02, .25, d.y) * (.5 + 25. * (r - .955));
        }
        // chmury
        vec2 p = d.xz / (h + .16);
        float n = texture2D(tNoise, p * .055 + vec2(time * .0011, time * .0004)).r * .62
                + texture2D(tNoise, p * .15 - vec2(time * .0006, 0.)).g * .38;
        float n2 = texture2D(tNoise, p * .09 + .31).r;
        float cl = smoothstep(.72 - cover * .5, .95 - cover * .42, n) * smoothstep(.015, .16, d.y);
        vec3 cc = cloudCol * (.62 + .55 * n2) + sunCol * pow(s, 8.) * .35 * glow;
        c += sunCol * disc * 9. * (1. - cl * .92) * (1. - night);
        c = mix(c, cc, cl * (.55 + cover * .4));
        // tarcza księżyca
        float md = smoothstep(.99895, .99915, m);
        if (md > 0.) {
          vec3 u = normalize(cross(moonDir, vec3(0., 1., 0.)));
          vec2 mp = vec2(dot(d, u), dot(d, cross(u, moonDir))) * 22.;
          float cr = texture2D(tNoise, mp * .32 + .2).r;
          c = mix(c, vec3(1.05, 1.06, 1.0) * (.62 + .75 * smoothstep(.3, .7, cr)), md * night * (1. - cl * .6));
        }
        c = mix(c, underCol, under);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'niebo';
  mesh.onBeforeRender = () => {};
  return { mesh, u: uniforms };
}
