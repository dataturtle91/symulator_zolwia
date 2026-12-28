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

/**
 * Faktura rzutowana z trzech stron i mieszana według normalnej. Rzuty o znikomej wadze są pomijane
 * (na płaskim zostaje jeden odczyt), dlatego pochodne dx, dy liczy się wcześniej, poza warunkami.
 */
const solidPars = /* glsl */ `
vec3 solidWeights(vec3 n) { vec3 w = max(pow(abs(normalize(n)), vec3(5.)) - .02, 0.); return w / (w.x + w.y + w.z); }
vec3 solidTex(sampler2D t, vec3 p, vec3 w, vec3 dx, vec3 dy) {
  vec3 c = vec3(0.);
  if (w.x > 0.) c += textureGrad(t, p.zy, dx.zy, dy.zy).rgb * w.x;
  if (w.y > 0.) c += textureGrad(t, p.xz, dx.xz, dy.xz).rgb * w.y;
  if (w.z > 0.) c += textureGrad(t, p.xy, dx.xy, dy.xy).rgb * w.z;
  return c;
}
`;

/** Faktura zbocza: na stromiźnie (cl) drobne spękania ustępują dużym, poziomo rozciągniętym blokom lawy. */
const steepPars = /* glsl */ `
vec3 steepTex(sampler2D t, vec3 p, vec3 w, float cl, vec3 dx, vec3 dy) {
  const vec3 k = vec3(.05, .105, .05);
  vec3 c = solidTex(t, p * .23, w, dx * .23, dy * .23);
  if (cl > 0.) c = mix(c, solidTex(t, p * k + .2, w, dx * k, dy * k), cl * .72);
  return c;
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

/**
 * Kora i kamienie – Lambert z teksturą i znikaniem w oddali (jak roślinność), bez kołysania.
 * solid: tekstura rzutowana z trzech stron zamiast po UV, więc nie rozciąga się na bokach kamieni.
 */
export function propMaterial(U, { map, far = 400, color = 0xffffff, mossy = 0, solid = false }) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, color });
  const own = { uFar: { value: far }, uMoss: { value: mossy } };
  m.userData.uniforms = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uVeg: U.uVeg, uFocus: U.uFocus, uWater: U.uWater });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFar, uVeg; uniform vec3 uFocus; varying vec3 vWP; varying float vUp; varying vec3 vOP, vON;')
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
          // przestrzeń kamienia w metrach; przesunięcie sprawia, że sąsiednie kamienie mają inny wycinek faktury
          vOP = position * vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz)) + fract(im[3].xzx * .37) * 7.;
          vON = objectNormal;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uMoss, uWater; varying vec3 vWP; varying float vUp; varying vec3 vOP, vON;' + bumpPars + solidPars)
      .replace(
        '#include <map_fragment>',
        `#ifdef SOLID_MAP
          vec3 sw = solidWeights(vON);
          vec3 qx = dFdx(vOP), qy = dFdy(vOP);
          vec3 rk1 = solidTex(map, vOP * .55, sw, qx * .55, qy * .55);
          diffuseColor.rgb *= rk1 * (.55 + .75 * solidTex(map, vOP * .13 + .4, sw, qx * .13, qy * .13));
        #else
          #include <map_fragment>
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef USE_MAP
        {
          float bk = .05 * (1. - smoothstep(10., 26., length(vViewPosition)));
          { // bez warunku: pochodne na jego granicy byłyby nieokreślone (NaN)
            vec3 w3 = vec3(.333);
            #ifdef SOLID_MAP
              vec2 dH = vec2(0.);
              if (bk > 0.) {
                vec3 q = vOP * .55, gx = qx * .55, gy = qy * .55;
                dH = (vec2(dot(solidTex(map, q + gx, sw, gx, gy), w3), dot(solidTex(map, q + gy, sw, gx, gy), w3)) - dot(rk1, w3)) * 1.6;
              }
            #else
              float h0 = dot(texture2D(map, vMapUv).rgb, w3);
              vec2 dH = vec2(dot(texture2D(map, vMapUv + dFdx(vMapUv)).rgb, w3), dot(texture2D(map, vMapUv + dFdy(vMapUv)).rgb, w3)) - h0;
            #endif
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
  if (solid) m.defines = { SOLID_MAP: '' };
  m.customProgramCacheKey = () => 'prop';
  return m;
}

/** Teren: kolor wierzchołków × faktura wg wag splat, wilgotny brzeg, kaustyka pod wodą. */
export function terrainMaterial(U, { water = -999, caustic = 0.6, wetColor = 0.55, dapple = 0, steep = false }) {
  const detail = T.toTexture(T.detailCanvas(), { srgb: false, aniso: 4 });
  const caus = T.toTexture(T.causticCanvas(), { srgb: false, aniso: 1 });
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const own = { uDetail: { value: detail }, uCaus: { value: caus }, uCausK: { value: caustic }, uWetK: { value: wetColor }, uDapple: { value: dapple } };
  m.userData.uniforms = own;
  U.uWater.value = water;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uTime: U.uTime, uWater: U.uWater, uSunI: U.uSunI, uFocus: U.uFocus });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat; varying vec3 vSplat; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWP = (modelMatrix * vec4(position, 1.)).xyz; vWN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uDetail, uCaus; uniform float uTime, uWater, uCausK, uWetK, uSunI, uDapple; uniform vec3 uFocus; varying vec3 vSplat; varying vec3 vWP; varying vec3 vWN;' + bumpPars + solidPars + steepPars,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec2 tp = vWP.xz + vWP.y * vec2(.71, .53);
        #ifdef STEEP // strome zbocza: rzut z trzech stron zamiast smug
          vec3 sw = solidWeights(vWN);
          float cl = 1. - smoothstep(.62, .88, normalize(vWN).y);
          vec3 qx = dFdx(vWP), qy = dFdy(vWP);
          vec3 d1 = steepTex(uDetail, vWP, sw, cl, qx, qy);
          vec3 d2 = solidTex(uDetail, vWP * .061 + .37, sw, qx * .061, qy * .061);
        #else
          vec3 d1 = texture2D(uDetail, tp * .23).rgb;
          vec3 d2 = texture2D(uDetail, tp * .061 + .37).rgb;
        #endif
        float lum = dot(d1 * .66 + d2 * .34, vSplat);
        lum = lum * 2.1;
        diffuseColor.rgb *= mix(lum, lum * lum, .55);
        #ifdef STEEP // warstwy kolejnych wylewów lawy
          float ly = vWP.y + d2.r * 1.6 + sin(vWP.x * .13 + vWP.z * .17) * .7;
          float band = sin(ly * 2.1) * .6 + sin(ly * 4.7 + 1.3) * .4;
          diffuseColor.rgb *= mix(vec3(1.), vec3(1.12, 1.03, .95) + band * vec3(.3, .25, .21), cl);
        #endif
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
            float h0 = dot(d1, vSplat);
            #ifdef STEEP
              bk = max(bk, .16 * cl * (1. - smoothstep(30., 70., length(vViewPosition)))) * (1. + vSplat.b);
              vec2 dH = vec2(0.);
              if (bk > 0.) dH = vec2(dot(steepTex(uDetail, vWP + qx, sw, cl, qx, qy), vSplat), dot(steepTex(uDetail, vWP + qy, sw, cl, qx, qy), vSplat)) - h0;
            #else
              vec2 b0 = tp * .23;
              vec2 dH = vec2(dot(texture2D(uDetail, b0 + dFdx(b0)).rgb, vSplat), dot(texture2D(uDetail, b0 + dFdy(b0)).rgb, vSplat)) - h0;
            #endif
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
  if (steep) m.defines = { STEEP: '' };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}
