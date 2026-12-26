// Pule cząstek, kręgi na wodzie, promienie światła, drobinki pod wodą, mgły i świetliki.
import * as THREE from 'three';
import * as T from './textures.js';
import { rng } from './noise.js';

const COLORS = (hex) => new THREE.Color(hex);

export class Effects {
  constructor(scene, U, opts) {
    this.scene = scene;
    this.U = U;
    this.level = opts.level;
    this.group = new THREE.Group();
    this.group.name = 'efekty';
    scene.add(this.group);
    this.#particles();
    this.#rings();
    if (opts.under) this.#underwater(opts);
    if (opts.mist) this.#mist(opts.mist);
    if (opts.fireflies) this.#fireflies(opts.fireflies);
  }

  #particles() {
    const N = (this.pN = 220);
    const g = new THREE.BufferGeometry();
    this.pp = new Float32Array(N * 3);
    this.pc = new Float32Array(N * 4);
    this.ps = new Float32Array(N);
    g.setAttribute('position', new THREE.BufferAttribute(this.pp, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.pc, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.ps, 1).setUsage(THREE.DynamicDrawUsage));
    this.pmat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: T.toTexture(T.softDot(), { srgb: false, repeat: false }) }, h: { value: 700 } },
      vertexShader: `attribute vec4 col; attribute float size; uniform float h; varying vec4 vC;
        void main(){ vC=col; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(size*h/max(-p.z,.2), 220.); }`,
      fragmentShader: `uniform sampler2D t; varying vec4 vC;
        void main(){ float a=texture2D(t,gl_PointCoord).a; a=smoothstep(.08,.6,a)*vC.a; if(a<.01) discard; gl_FragColor=vec4(vC.rgb,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.pmat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.parts = [];
    this.group.add(this.points);
  }

  /** Wyrzut cząstek. kind: { color, n, speed, up, size, life, grav, spread, drag, grow } */
  burst(pos, k) {
    const c = COLORS(k.color);
    for (let i = 0; i < k.n; i++) {
      if (this.parts.length >= this.pN) this.parts.shift();
      const a = Math.random() * 6.283;
      const s = (k.speed ?? 1) * (0.4 + Math.random() * 0.8);
      const sp = k.spread ?? 0.1;
      const v = 0.75 + Math.random() * 0.5;
      this.parts.push({
        x: pos.x + (Math.random() - 0.5) * sp * 2,
        y: pos.y + (Math.random() - 0.5) * sp,
        z: pos.z + (Math.random() - 0.5) * sp * 2,
        vx: Math.cos(a) * s,
        vy: (k.up ?? 1) * (0.5 + Math.random()),
        vz: Math.sin(a) * s,
        r: c.r * v,
        g: c.g * v,
        b: c.b * v,
        a: k.alpha ?? 1,
        size: (k.size ?? 0.05) * (0.6 + Math.random() * 0.8),
        life: (k.life ?? 0.8) * (0.7 + Math.random() * 0.6),
        t: 0,
        grav: k.grav ?? 4,
        drag: k.drag ?? 0.5,
        grow: k.grow ?? 0,
      });
    }
  }

  splash(x, z, power = 1) {
    this.burst({ x, y: this.level + 0.05, z }, { color: '#dfeef0', n: Math.round(14 * power), speed: 1.3 * power, up: 2.1 * power, size: 0.05, life: 0.65, grav: 7, spread: 0.3, alpha: 0.85 });
    this.ring(x, z, 1.7 * power, 1.6);
    this.ring(x, z, 1.0 * power, 1.1);
  }

  mud(p, n = 16) {
    this.burst(p, { color: '#5d4c33', n, speed: 0.55, up: 0.28, size: 0.36, life: 1.9, grav: -0.02, spread: 0.45, alpha: 0.42, drag: 1.6, grow: 0.5 });
  }

  bubbles(p, n = 6) {
    this.burst(p, { color: '#d8efe6', n, speed: 0.12, up: 0.7, size: 0.035, life: 1.5, grav: -0.6, spread: 0.08, alpha: 0.7, drag: 0.8 });
  }

  #rings() {
    const g = new THREE.PlaneGeometry(2, 2);
    g.rotateX(-Math.PI / 2);
    const N = 26;
    this.ringA = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    g.setAttribute('ka', this.ringA);
    this.rmat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { col: { value: COLORS('#dcebea') } },
      vertexShader: `attribute float ka; varying vec2 vU; varying float vK; void main(){ vU=uv*2.-1.; vK=ka; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 col; varying vec2 vU; varying float vK; void main(){ float r=length(vU); float a=smoothstep(.72,.9,r)*smoothstep(1.,.92,r)+.45*smoothstep(.42,.55,r)*smoothstep(.68,.58,r); a*=vK; if(a<.01) discard; gl_FragColor=vec4(col,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.rings = new THREE.InstancedMesh(g, this.rmat, N);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 6;
    this.ringList = [];
    this.group.add(this.rings);
    this._m = new THREE.Matrix4();
  }

  ring(x, z, size = 1, life = 1.4) {
    if (this.ringList.length >= 26) this.ringList.shift();
    this.ringList.push({ x, z, size, life, t: 0 });
  }

  #underwater({ rayColor = '#cfe8b8', dust = '#d8d8b0', rayK = 0.16 }) {
    // promienie
    const r = rng(77);
    const quads = 11;
    const g = new THREE.PlaneGeometry(1, 1, 1, 1);
    const off = new Float32Array(quads * 4);
    for (let i = 0; i < quads; i++) {
      off[i * 4] = r.range(-6.5, 6.5);
      off[i * 4 + 1] = r.range(3, 13);
      off[i * 4 + 2] = r.range(0.5, 1.7);
      off[i * 4 + 3] = r() * 10;
    }
    const ig = new THREE.InstancedBufferGeometry().copy(g);
    g.dispose();
    ig.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4));
    ig.instanceCount = quads;
    this.rayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        time: this.U.uTime,
        k: { value: 0 },
        base: { value: rayK },
        col: { value: COLORS(rayColor) },
        level: { value: this.level },
        yaw: { value: 0 },
        cp: { value: new THREE.Vector3() },
      },
      vertexShader: `attribute vec4 off; uniform float time, level, yaw; uniform vec3 cp; varying vec2 vU; varying float vS; varying float vZ;
        void main(){ vU=uv; vS=off.w; float c=cos(yaw), s=sin(yaw);
          vec3 fwd=vec3(s,0.,c), rt=vec3(-c,0.,s);
          vec3 b=cp+fwd*off.y+rt*(off.x+sin(time*.12+off.w)*.6);
          float w=off.z*(.45+uv.y*-.2+.35*(1.-uv.y)*2.2);
          vec3 P=b+rt*((position.x)*w*1.6+(uv.y-.5)*1.7);
          P.y=level-.02-(1.-uv.y)*6.5;
          vec4 v=viewMatrix*vec4(P,1.); vZ=-v.z; gl_Position=projectionMatrix*v; }`,
      fragmentShader: `uniform float time,k,base; uniform vec3 col; varying vec2 vU; varying float vS; varying float vZ;
        void main(){ float e=smoothstep(0.,.45,vU.x)*smoothstep(1.,.55,vU.x);
          float st=.55+.45*sin(vU.x*16.+vS*5.+time*.35)*sin(vU.x*7.-time*.22+vS);
          float a=e*st*pow(vU.y,1.35)*(.55+.45*sin(time*.4+vS*3.))*k*base*smoothstep(.8,3.,vZ);
          gl_FragColor=vec4(col*a,1.); }`,
    });
    this.rays = new THREE.Mesh(ig, this.rayMat);
    this.rays.frustumCulled = false;
    this.rays.renderOrder = 7;
    this.rays.visible = false;
    this.group.add(this.rays);
    // drobinki zawiesiny
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = r() * 14;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: this.U.uTime, cp: { value: new THREE.Vector3() }, k: { value: 0 }, col: { value: COLORS(dust) }, level: { value: this.level }, h: this.pmat.uniforms.h },
      vertexShader: `uniform float time,h,level; uniform vec3 cp; varying float vA;
        void main(){ vec3 q=position+vec3(sin(time*.1+position.y)*.5,time*.03,cos(time*.08+position.x)*.5);
          vec3 P=cp+mod(q-cp,14.)-7.; vec4 v=viewMatrix*vec4(P,1.); gl_Position=projectionMatrix*v;
          vA=smoothstep(6.5,2.,-v.z)*step(P.y,level-.05); gl_PointSize=(.012+.02*fract(position.x*7.))*h/max(-v.z,.3); }`,
      fragmentShader: `uniform float k; uniform vec3 col; varying float vA; void main(){ float r=length(gl_PointCoord-.5); float a=smoothstep(.5,.1,r)*vA*k*.55; if(a<.01) discard; gl_FragColor=vec4(col,a);
        #include <colorspace_fragment>
      }`,
    });
    this.dust = new THREE.Points(dg, this.dustMat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 7;
    this.dust.visible = false;
    this.group.add(this.dust);
  }

  /** Niskie mgły nad wodą: [{x,z,s}]. */
  #mist(list) {
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
    const off = new Float32Array(list.length * 4);
    list.forEach((m, i) => off.set([m.x, m.y ?? this.level + 0.7, m.z, m.s], i * 4));
    g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4));
    g.instanceCount = list.length;
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: this.U.uTime, k: { value: 0 }, col: { value: COLORS('#aabccc') }, t: { value: T.toTexture(T.cloudCanvas(), { srgb: false }) } },
      vertexShader: `attribute vec4 off; uniform float time; varying vec2 vU; varying float vS; varying float vD;
        void main(){ vU=uv; vS=off.x*.37+off.z*.11; vec3 c=off.xyz; c.x+=sin(time*.05+vS)*2.5; c.z+=cos(time*.04+vS)*2.;
          vec4 v=viewMatrix*vec4(c,1.); v.xy+=position.xy*vec2(off.w*2.2,off.w*.42); vD=-v.z; gl_Position=projectionMatrix*v; }`,
      fragmentShader: `uniform sampler2D t; uniform float k,time; uniform vec3 col; varying vec2 vU; varying float vS; varying float vD;
        void main(){ vec2 p=vU*2.-1.; float r=1.-smoothstep(.25,1.,length(p)); float n=texture2D(t,vU*vec2(.55,.2)+vec2(vS+time*.006,vS)).r;
          float a=r*smoothstep(.28,.72,n)*k*smoothstep(3.,12.,vD); if(a<.005) discard; gl_FragColor=vec4(col,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mist = new THREE.Mesh(g, this.mistMat);
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 7;
    this.group.add(this.mist);
  }

  #fireflies({ n = 60, area = 30, y = [0.4, 2.6], center = [0, 0] }) {
    const r = rng(5);
    const pos = new Float32Array(n * 3);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([center[0] + r.range(-area, area), r.range(...y), center[1] + r.range(-area, area)], i * 3);
      s[i] = r() * 40;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('s', new THREE.BufferAttribute(s, 1));
    this.flyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { time: this.U.uTime, k: { value: 0 }, h: this.pmat.uniforms.h },
      vertexShader: `attribute float s; uniform float time,h; varying float vA; void main(){ vec3 p=position+vec3(sin(time*.5+s)*1.4,sin(time*.7+s*2.)*.5,cos(time*.4+s*1.3)*1.4);
        vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; vA=pow(max(0.,sin(time*1.1+s*3.)),3.); gl_PointSize=clamp(.2*h/max(-v.z,.5),2.,46.); }`,
      fragmentShader: `uniform float k; varying float vA; void main(){ float r=length(gl_PointCoord-.5); float a=(pow(max(0.,1.-r*2.),3.)*.8+smoothstep(.12,.04,r))*vA*k; gl_FragColor=vec4(vec3(1.,.86,.35)*a*1.3,1.); }`,
    });
    this.fly = new THREE.Points(g, this.flyMat);
    this.fly.frustumCulled = false;
    this.fly.renderOrder = 8;
    this.fly.visible = false;
    this.group.add(this.fly);
  }

  update(dt, { camPos, yaw, under, night, fog, light, sun, mistCol, viewH, rays }) {
    this.pmat.uniforms.h.value = viewH;
    // cząstki
    const L = this.parts;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      if (p.t >= p.life) {
        L.splice(i, 1);
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.vy = p.vy * d - p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      const t = p.t / p.life;
      this.pp.set([p.x, p.y, p.z], i * 3);
      this.pc.set([p.r * light, p.g * light, p.b * light, p.a * (1 - t * t)], i * 4);
      this.ps[i] = p.size * (1 + p.grow * p.t * 2);
    }
    const g = this.points.geometry;
    g.setDrawRange(0, L.length);
    this.points.visible = L.length > 0;
    for (const k of ['position', 'col', 'size']) g.attributes[k].needsUpdate = true;
    // kręgi
    const R = this.ringList;
    for (let i = R.length - 1; i >= 0; i--) {
      R[i].t += dt;
      if (R[i].t > R[i].life) R.splice(i, 1);
    }
    R.forEach((r, i) => {
      const t = r.t / r.life;
      const s = r.size * (0.15 + 0.85 * Math.sqrt(t));
      this._m.makeScale(s, 1, s).setPosition(r.x, this.level + 0.022, r.z);
      this.rings.setMatrixAt(i, this._m);
      this.ringA.array[i] = (1 - t) * 0.5 * light;
    });
    this.rings.count = R.length;
    this.rings.visible = R.length > 0;
    if (R.length) {
      this.rings.instanceMatrix.needsUpdate = true;
      this.ringA.needsUpdate = true;
    }
    if (this.rays) {
      this.rays.visible = rays && under > 0.05 && sun > 0.05;
      this.rayMat.uniforms.k.value = under * sun;
      this.rayMat.uniforms.yaw.value = yaw;
      this.rayMat.uniforms.cp.value.copy(camPos);
      this.dust.visible = under > 0.05;
      this.dustMat.uniforms.k.value = under * (0.25 + 0.75 * light);
      this.dustMat.uniforms.cp.value.copy(camPos);
    }
    if (this.mist) {
      const k = Math.min(0.5, 0.05 + fog * 0.3 + night * 0.3) * (1 - under);
      this.mist.visible = k > 0.02;
      this.mistMat.uniforms.k.value = k;
      this.mistMat.uniforms.col.value.copy(mistCol);
    }
    if (this.fly) {
      this.flyMat.uniforms.k.value = night * (1 - under);
      this.fly.visible = night > 0.03 && under < 0.95;
    }
  }
}
