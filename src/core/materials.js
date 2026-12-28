// Materiały z rozszerzeniami shaderów: wiatr, znikanie w oddali, teren, kaustyka.
import * as THREE from 'three';
import * as T from './textures.js';

/** Wspólne uniformy sceny (jeden obiekt na scenę – aktualizowany raz na klatkę). */
export function sceneUniforms() {
  return {
    uTime: { value: 0 },
    uWind: { value: 0.35 },
    uVeg: { value: 1 }, // mnożnik zasięgu roślinności (jakość)
    uWater: { value: -999 },
    uSunI: { value: 1 },
    uUnder: { value: 0 },
    uFocus: { value: new THREE.Vector3() }, // pozycja kamery głównej (dla LOD w odbiciach)
  };
}

/** Rzeźba powierzchni z wysokości (Mikkelsen): dH to różnice wysokości [m] między sąsiednimi pikselami. */
const bumpPars = /* glsl */ `
vec3 bumpNormal(vec3 vp, vec3 n, vec2 dH) {
  vec3 sx = dFdx(vp), sy = dFdy(vp);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 b = abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2);
  float l = dot(b, b);
  return l > 1e-20 ? b / sqrt(l) : n;
}
`;

/** Słońce prześwitujące przez liście oglądane pod światło (directLight zawiera już cień). */
const translucency = /* glsl */ `
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  float back = max(dot(-geometryViewDir, directLight.direction), 0.);
  float thru = max(-dot(normal, directLight.direction), 0.) * .3 + back * back * back * .55;
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.12, 1.08, .5) * directLight.color * RECIPROCAL_PI * thru;
}
#endif
`;

/** Naturalniejsza zieleń: mniej nasycona, lekko oliwkowa; inne barwy (kwiaty, owoce) bez zmian. */
const naturalGreen = /* glsl */ `
#include <color_fragment>
{
  // na krawędziach bardzo cienkich źdźbeł kolor bywa ekstrapolowany poza zakres
  diffuseColor.rgb = clamp(diffuseColor.rgb, 0., 2.);
  float gr = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) / max(diffuseColor.g, .001) * 3., 0., 1.);
  float gl = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(gl), diffuseColor.rgb, .86) * vec3(.95, .87, .84), gr);
}
`;

const foliageVertexPars = /* glsl */ `
#include <common>
uniform float uTime, uWind, uVeg, uFar, uSwayK, uWater;
uniform vec3 uFocus;
attribute float sway;
`;
const foliageVertex = /* glsl */ `
#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec3 ip = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz;
  #else
    vec3 ip = modelMatrix[3].xyz;
  #endif
  float fd = distance(ip.xz, uFocus.xz);
  float fk = 1.0 - smoothstep(uFar * uVeg * 0.78, uFar * uVeg, fd);
  float ph = ip.x * 0.21 + ip.z * 0.27;
  float g = sin(uTime * 1.1 + ph) * .6 + sin(uTime * 2.3 + ph * 2.1 + position.x) * .3 + sin(uTime * .37 + ph * .3) * .5;
  float k = sway * uWind * uSwayK;
  transformed.x += (g + .35) * k * .22;
  transformed.z += cos(uTime * 1.3 + ph * 1.4) * k * .12;
  transformed.y -= abs(g) * k * .04;
  transformed *= fk;
}
`;

/** Roślinność: Lambert + kolor wierzchołków + kołysanie. `map` z alfą (premultiplied) opcjonalnie. */
export function foliageMaterial(U, { map = null, far = 60, sway = 1, alphaTest = 0.42, side = THREE.DoubleSide, color = 0xffffff, soft = true } = {}) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side, color, alphaTest: map ? alphaTest : 0 });
  const own = { uFar: { value: far }, uSwayK: { value: sway } };
  m.userData.uniforms = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uTime: U.uTime, uWind: U.uWind, uVeg: U.uVeg, uFocus: U.uFocus, uWater: U.uWater });
    s.vertexShader = s.vertexShader.replace('#include <common>', foliageVertexPars).replace('#include <begin_vertex>', foliageVertex);
    // miękkie normalne (bez odwracania tylnych ścian) + prześwit z bliska przed kamerą
    if (soft)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;',
      );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
      {
        float nd = length(vViewPosition);
        if (nd < 1.5) {
          float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (dth > (nd - .55) / .95) discard;
        }
      }
      #include <map_fragment>
      #ifdef USE_MAP
        diffuseColor.rgb /= max(diffuseColor.a, .04);
      #endif`,
    )
      .replace('#include <color_fragment>', naturalGreen)
      .replace('#include <lights_fragment_end>', translucency);
  };
  m.customProgramCacheKey = () => `foliage${soft ? 1 : 0}`;
  return m;
}

export const leafTexture = (cnv) => T.toTexture(cnv, { repeat: false, premult: true, aniso: 2 });

/** Zwykły materiał z kolorem wierzchołków i drobną fakturą. */
export function solidMaterial({ map, gloss = 0, side = THREE.FrontSide, color = 0xffffff, repeat } = {}) {
  const tex = map === undefined ? T.toTexture(T.grainCanvas()) : map;
  if (tex && repeat) tex.repeat.set(repeat[0], repeat[1]);
  if (gloss > 0) return new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1 - gloss, metalness: 0, side, color });
  return new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, side, color });
}

/** Kora i kamienie – Lambert z teksturą i znikaniem w oddali (jak roślinność), bez kołysania. */
export function propMaterial(U, { map, far = 400, color = 0xffffff, mossy = 0, scale = 1 }) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, color });
  const own = { uFar: { value: far }, uMoss: { value: mossy } };
  m.userData.uniforms = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uVeg: U.uVeg, uFocus: U.uFocus, uWater: U.uWater });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFar, uVeg; uniform vec3 uFocus; varying vec3 vWP; varying float vUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          mat4 im = modelMatrix;
          #ifdef USE_INSTANCING
            im = modelMatrix * instanceMatrix;
          #endif
          float fd = distance(im[3].xz, uFocus.xz);
          transformed *= 1.0 - smoothstep(uFar * uVeg * .85, uFar * uVeg, fd);
          vWP = (im * vec4(transformed, 1.)).xyz;
          vUp = normalize(mat3(im) * objectNormal).y;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uMoss, uWater; varying vec3 vWP; varying float vUp;' + bumpPars)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef USE_MAP
        {
          float bk = .05 * (1. - smoothstep(10., 26., length(vViewPosition)));
          { // bez warunku: pochodne na jego granicy byłyby nieokreślone (NaN)
            vec3 w3 = vec3(.333);
            float h0 = dot(texture2D(map, vMapUv).rgb, w3);
            vec2 dH = vec2(dot(texture2D(map, vMapUv + dFdx(vMapUv)).rgb, w3), dot(texture2D(map, vMapUv + dFdy(vMapUv)).rgb, w3)) - h0;
            normal = bumpNormal(-vViewPosition, normal, dH * bk);
          }
        }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float l = dot(diffuseColor.rgb, vec3(.33));
          float ms = smoothstep(.25, .85, vUp + sin(vWP.x * 3.1 + vWP.z * 2.3) * .16 + sin(vWP.z * 7.7 - vWP.x * 5.) * .1) * uMoss;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.088, .108, .03) * (.45 + l * 3.4), ms);
          float wet = 1. - smoothstep(uWater + .03, uWater + .22, vWP.y);
          diffuseColor.rgb *= 1. - wet * .42;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'prop';
  void scale;
  return m;
}

/** Teren: kolor wierzchołków × faktura wg wag splat, wilgotny brzeg, kaustyka pod wodą. */
export function terrainMaterial(U, { water = -999, caustic = 0.6, wetColor = 0.55, dapple = 0 }) {
  const detail = T.toTexture(T.detailCanvas(), { srgb: false, aniso: 4 });
  const caus = T.toTexture(T.causticCanvas(), { srgb: false, aniso: 1 });
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const own = { uDetail: { value: detail }, uCaus: { value: caus }, uCausK: { value: caustic }, uWetK: { value: wetColor }, uDapple: { value: dapple } };
  m.userData.uniforms = own;
  U.uWater.value = water;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uTime: U.uTime, uWater: U.uWater, uSunI: U.uSunI, uFocus: U.uFocus });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat; varying vec3 vSplat; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uDetail, uCaus; uniform float uTime, uWater, uCausK, uWetK, uSunI, uDapple; uniform vec3 uFocus; varying vec3 vSplat; varying vec3 vWP;' + bumpPars,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec2 tp = vWP.xz + vWP.y * vec2(.71, .53);
        vec3 d1 = texture2D(uDetail, tp * .23).rgb;
        vec3 d2 = texture2D(uDetail, tp * .061 + .37).rgb;
        float lum = dot(d1 * .66 + d2 * .34, vSplat);
        lum = lum * 2.1;
        diffuseColor.rgb *= mix(lum, lum * lum, .55);
        float wet = 1. - smoothstep(uWater + .02, uWater + .34, vWP.y + (d2.r - .5) * .3);
        diffuseColor.rgb *= 1. - wet * uWetK;
        // plamy cienia koron tam, gdzie nie sięga już mapa cieni
        float shd = smoothstep(.42, .6, texture2D(uDetail, vWP.xz * .011).r * .5 + texture2D(uDetail, vWP.zx * .023 + .2).g * .5);
        diffuseColor.rgb *= 1. - uDapple * uSunI * shd * smoothstep(12., 24., distance(vWP.xz, uFocus.xz)) * step(uWater, vWP.y);
        float dep = uWater - vWP.y;
        if (dep > 0.) {
          float c1 = texture2D(uCaus, vWP.xz * .16 + vec2(uTime * .016, uTime * .011)).r;
          float c2 = texture2D(uCaus, vWP.xz * .21 + vec2(-uTime * .013, uTime * .017)).r;
          float ca = min(c1, c2) * 2.2 + c1 * c2 * .6;
          diffuseColor.rgb *= 1. + ca * uCausK * uSunI * smoothstep(0., .35, dep) * exp(-dep * .22) * 2.4;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          float bk = .085 * (1. - smoothstep(9., 24., length(vViewPosition))) * (1. - wet * .5);
          {
            vec2 b0 = tp * .23;
            float h0 = dot(d1, vSplat);
            vec2 dH = vec2(dot(texture2D(uDetail, b0 + dFdx(b0)).rgb, vSplat), dot(texture2D(uDetail, b0 + dFdy(b0)).rgb, vSplat)) - h0;
            normal = bumpNormal(-vViewPosition, normal, dH * bk);
          }
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if (wet > 0. && dep < 0.) { // mokry brzeg lśni
          vec3 hv = normalize(geometryViewDir + directLight.direction);
          reflectedLight.directDiffuse += directLight.color * pow(max(dot(normal, hv), 0.), 60.) * wet * .16;
        }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}
