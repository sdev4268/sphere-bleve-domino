// fx.js : GPU particle fire & smoke, shader fireball, shockwave, shell fragments, contours, rings.
// Every effect is a pure function of simulation time t, so the timeline can be scrubbed both ways.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { V } from './model.js';
import { fireballState, blastAt } from './sim.js';

const G = 9.80665;
const NOISE = `
vec3 hash3(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return -1.0+2.0*fract(sin(p)*43758.5453123);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);
return mix(mix(mix(dot(hash3(i),f),dot(hash3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(hash3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
mix(mix(dot(hash3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(hash3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);}
float fbm(vec3 p){float a=0.5,s=0.0;for(int i=0;i<5;i++){s+=a*noise(p);p*=2.03;a*=0.5;}return s;}`;

// ------------------------------------------------------------------ pool fire (flame + smoke particles)
export class PoolFireFX {
  constructor(f, scene, wind = [1, 0.3]) {
    this.f = f; this.group = new THREE.Group(); this.group.position.copy(V(f.x, f.y, f.z0 + 0.1)); scene.add(this.group);
    const mk = (N, smoke) => {
      const geo = new THREE.BufferGeometry(), seed = new Float32Array(N * 4);
      for (let i = 0; i < N * 4; i++) seed[i] = Math.random();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uR: { value: f.D / 2 }, uH: { value: f.H }, uI: { value: 1 }, uWind: { value: new THREE.Vector2(wind[0], -wind[1]) }, uScale: { value: 400 } },
        vertexShader: `attribute vec4 aSeed; uniform float uTime,uR,uH,uI,uScale; uniform vec2 uWind; varying float vLife; varying float vSeed;
          void main(){ float sp = ${smoke ? '0.035' : '0.22'}*(0.6+0.8*aSeed.w);
            float life = fract(uTime*sp + aSeed.x); vLife = life; vSeed = aSeed.y;
            float ang = aSeed.z*6.2831 + uTime*0.4*(aSeed.w-0.5);
            ${smoke
              ? `float h = uH*(0.55 + life*2.6); float r = uR*(0.5+0.9*life)*sqrt(aSeed.y); vec3 p = vec3(cos(ang)*r, h, sin(ang)*r); p.xz += uWind*life*uH*1.2;`
              : `float h = uH*life*(0.75+0.35*aSeed.w); float r = uR*sqrt(aSeed.y)*(1.0-0.75*life*life);
                 vec3 p = vec3(cos(ang)*r, h, sin(ang)*r); p.x += sin(uTime*3.0+aSeed.x*20.0+h*0.15)*uR*0.12*life; p.z += cos(uTime*2.3+aSeed.y*17.0+h*0.12)*uR*0.12*life; p.xz += uWind*life*life*uH*0.25;`}
            vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
            float s = ${smoke ? 'uR*(0.8+2.2*life)' : 'uR*(0.22+0.30*(1.0-life))'}*uI;
            gl_PointSize = clamp(s*uScale/-mv.z, 1.0, 420.0); }`,
        fragmentShader: `varying float vLife; varying float vSeed; uniform float uI;
          void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard; float soft = smoothstep(0.5,0.0,d);
            ${smoke
              ? `float a = soft*0.30*smoothstep(0.0,0.15,vLife)*(1.0-vLife)*uI; gl_FragColor = vec4(vec3(0.10+0.08*vSeed),a);`
              : `vec3 hot = vec3(1.0,0.82,0.45), mid = vec3(1.0,0.42,0.06), cool = vec3(0.55,0.08,0.02);
                 vec3 col = vLife<0.35 ? mix(hot,mid,vLife/0.35) : mix(mid,cool,(vLife-0.35)/0.65);
                 float a = soft*soft*(1.0-vLife)*0.42*uI; gl_FragColor = vec4(col*a,a);`} }`,
      });
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; return pts;
    };
    this.flame = mk(Math.round(2500 + 120 * f.D), false); this.smoke = mk(Math.round(500 + 25 * f.D), true);
    this.group.add(this.flame, this.smoke);
    this.light = new THREE.PointLight(0xff7a2a, 0, 260, 1.4); this.light.position.set(0, f.H * 0.3, 0); this.group.add(this.light);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(f.D / 2, 48), new THREE.MeshBasicMaterial({ color: 0xc2410c, transparent: true, opacity: 0.85 }));
    pool.rotation.x = -Math.PI / 2; this.group.add(pool); this.pool = pool;
  }
  update(t, clock, camH) {
    const f = this.f, on = t >= f.t0 && t <= f.t1;
    const ramp = on ? Math.min(1, (t - f.t0) / 20) * (f.t1 - t < 90 ? Math.max(0, (f.t1 - t) / 90) : 1) : 0;
    this.group.visible = ramp > 0.01;
    for (const m of [this.flame, this.smoke]) { m.material.uniforms.uTime.value = clock; m.material.uniforms.uI.value = Math.max(ramp, 0.05); m.material.uniforms.uScale.value = camH; }
    this.light.intensity = ramp * (900 + 250 * Math.sin(clock * 13) + 180 * Math.sin(clock * 7.3));
    this.pool.material.opacity = 0.85 * ramp;
  }
  dispose(scene) { scene.remove(this.group); this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
}

// ------------------------------------------------------------------ fireball
export class FireballFX {
  constructor(fb, scene) {
    this.fb = fb;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uAge: { value: 0 } },
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vN = normalize(normalMatrix*normal);
        vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: NOISE + `varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uTime,uFade,uAge;
        void main(){ float n = fbm(vP*2.2 + vec3(0.0,-uTime*0.6,0.0)); float rim = pow(1.0-max(dot(vN,vV),0.0),1.6);
          vec3 core = vec3(1.0,0.78,0.32), orange = vec3(0.95,0.33,0.04), soot = vec3(0.10,0.045,0.03);
          float heat = clamp(0.62 - rim*1.1 + n*1.6 - uAge*0.6, 0.0, 1.0);
          vec3 col = mix(soot, mix(orange, core, smoothstep(0.55,1.0,heat)), smoothstep(0.08,0.6,heat));
          gl_FragColor = vec4(col*(0.55+0.45*heat), (0.95 - rim*0.2)*uFade); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), this.mat); this.mesh.frustumCulled = false;
    this.light = new THREE.PointLight(0xffa040, 0, 4000, 1.2);
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.5, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x2a1a12, transparent: true, opacity: 0.0, depthWrite: false }));
    scene.add(this.mesh, this.light, this.stem);
  }
  update(t, clock) {
    const s = fireballState(this.fb, t), fb = this.fb;
    const tau = t - fb.t0;
    this.stem.visible = tau > 0.4 * fb.dur && tau < fb.dur + 90;
    if (this.stem.visible && s) { const h = s.zc - s.r * 0.6; this.stem.scale.set(s.r * 0.35, Math.max(h, 1), s.r * 0.35); this.stem.position.copy(V(fb.x, fb.y, h / 2)); this.stem.material.opacity = 0.35 * Math.min(1, (tau - 0.4 * fb.dur) / 5); }
    if (!s) { this.mesh.visible = false; this.light.intensity = 0; if (this.stem.visible && tau > fb.dur) this.stem.material.opacity = Math.max(0, 0.35 * (1 - (tau - fb.dur) / 90)); return; }
    this.mesh.visible = true; this.mesh.scale.setScalar(s.r); this.mesh.position.copy(V(fb.x, fb.y, s.zc));
    this.mat.uniforms.uTime.value = clock; this.mat.uniforms.uAge.value = tau / fb.dur; this.mat.uniforms.uFade.value = Math.min(1, s.SEP / fb.SEP + 0.15);
    this.light.position.copy(this.mesh.position); this.light.intensity = 1.2e5 * (s.SEP / fb.SEP);
  }
  dispose(scene) { scene.remove(this.mesh, this.light, this.stem); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ------------------------------------------------------------------ shockwave
export class ShockFX {
  constructor(b, scene) {
    this.b = b; this.t0 = b.t; const c = V(b.fireball.x, b.fireball.y, 0.5);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.copy(c);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0, wireframe: false, depthWrite: false, side: THREE.DoubleSide }));
    this.dome.position.copy(c); scene.add(this.ring, this.dome);
  }
  radiusAt(dt) { // invert arrival time numerically
    let lo = 0.5, hi = 4000; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (blastAt(this.b, m).ta < dt) lo = m; else hi = m; } return lo;
  }
  update(t) {
    const dt = t - this.t0, on = dt > 0 && dt < 3.2;
    this.ring.visible = this.dome.visible = on; if (!on) return;
    const r = this.radiusAt(dt), P = blastAt(this.b, r).kPa;
    this.ring.scale.setScalar(r); this.dome.scale.setScalar(r);
    this.ring.material.opacity = Math.min(0.9, P / 40); this.dome.material.opacity = Math.min(0.22, P / 300);
  }
  dispose(scene) { scene.remove(this.ring, this.dome); }
}

// ------------------------------------------------------------------ shell fragments (sphere petals)
export class FragmentsFX {
  constructor(fr, sphereGroup, scene) {
    this.fr = fr; this.parts = []; const R = sphereGroup.userData.rOut, n = fr.list.length;
    const nAz = Math.ceil(n / 2), mat = sphereGroup.userData.shell.material.clone(); mat.emissive = new THREE.Color(0x401000);
    fr.list.forEach((f, k) => {
      const hemi = k % 2, az = Math.floor(k / 2);
      const geo = new THREE.SphereGeometry(R, 12, 8, az * 2 * Math.PI / nAz, 2 * Math.PI / nAz, hemi * Math.PI / 2, Math.PI / 2);
      geo.computeBoundingSphere(); const c = geo.boundingSphere.center.clone(); geo.translate(-c.x, -c.y, -c.z);
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.userData.c0 = c; scene.add(m); this.parts.push(m);
      const tr = new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.path(f, c)), new THREE.LineDashedMaterial({ color: 0xffc04a, dashSize: 6, gapSize: 4, transparent: true, opacity: 0.8 }));
      tr.computeLineDistances(); scene.add(tr); m.userData.trail = tr;
    });
  }
  path(f, c0) { const pts = []; for (let i = 0; i <= 40; i++) pts.push(this.pos(f, c0, f.tof * i / 40)); return pts; }
  pos(f, c0, tau) {
    const fr = this.fr; tau = Math.min(tau, f.tof);
    const vh = f.v * Math.cos(f.el), vz = f.v * Math.sin(f.el);
    const x = fr.x + vh * Math.cos(f.az) * tau, y = fr.y + vh * Math.sin(f.az) * tau, z = Math.max(0.5, fr.z + c0.y + vz * tau - 0.5 * G * tau * tau);
    return V(x, y, z).add(new THREE.Vector3(c0.x, 0, c0.z));
  }
  update(t, showTrails) {
    const dt = t - this.fr.t;
    this.parts.forEach((m, k) => {
      const f = this.fr.list[k]; m.visible = dt >= 0; m.userData.trail.visible = dt >= 0 && showTrails; if (dt < 0) return;
      m.position.copy(this.pos(f, m.userData.c0, dt));
      const tt = Math.min(dt, f.tof); m.rotation.set(tt * 1.7 * (k % 3 + 1) * 0.4, tt * 1.1, tt * 0.8 * ((k % 2) ? 1 : -1));
    });
  }
  dispose(scene) { for (const m of this.parts) { scene.remove(m, m.userData.trail); m.geometry.dispose(); } }
}

// ------------------------------------------------------------------ heat-flux contour texture
export const FLUX_BANDS = [[1.6, '#ffe082', 'no harm to people (long exposure)'], [4.0, '#ffb300', 'pain in ~20 s'], [12.5, '#f4511e', 'piloted ignition of wood, plastic tubing melts'],
  [37.5, '#b71c1c', 'process equipment damage'], [100, '#4a0000', 'steel weakens quickly']];
export class ContourFX {
  constructor(scene, half = 220) {
    this.half = half; this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 256;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2 * half), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0.8 }));
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.y = 0.35; this.mesh.renderOrder = 2; this.mesh.visible = false; scene.add(this.mesh);
  }
  draw(field) {
    const { n, data } = field, c = this.canvas.getContext('2d'), img = c.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = data[j * n + i]; let col = null;
      for (const [thr, hex] of FLUX_BANDS) if (q >= thr) col = hex;
      const k = ((n - 1 - j) * n + i) * 4; // north up
      if (col) { const v = parseInt(col.slice(1), 16); img.data[k] = v >> 16; img.data[k + 1] = (v >> 8) & 255; img.data[k + 2] = v & 255; img.data[k + 3] = 170; }
    }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = n; tmp.getContext('2d').putImageData(img, 0, 0);
    c.clearRect(0, 0, 256, 256); c.imageSmoothingEnabled = true; c.drawImage(tmp, 0, 0, 256, 256); this.tex.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ overpressure rings
export const RING_KPA = [[7, 'structural damage threshold for equipment'], [14, 'house-type structures collapse'], [21, 'pipe racks deform'], [35, 'equipment displaced'], [70, 'heavy damage to steel plant']];
export function buildRings(bleves, scene) {
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  const labelled = new Set();
  for (const b of bleves) {
    const sub = new THREE.Group(); sub.userData.t = b.t; g.add(sub);
    const row = b.fireball.y < 0 ? 'S' : 'N', lab0 = !labelled.has(row); labelled.add(row);
    for (const [kPa] of RING_KPA) {
      let lo = 1, hi = 5000; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (blastAt(b, m).kPa > kPa) lo = m; else hi = m; }
      const r = lo, pts = []; for (let k = 0; k <= 128; k++) { const a = k / 128 * Math.PI * 2; pts.push(V(b.fireball.x + r * Math.cos(a), b.fireball.y + r * Math.sin(a), 0.6)); }
      const col = kPa >= 35 ? 0xd32f2f : kPa >= 14 ? 0xff9800 : 0x4fc3f7;
      sub.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col })));
      if (!lab0 || ![7, 21, 70].includes(kPa)) continue;
      const d = document.createElement('div'); d.className = 'ring'; d.textContent = `${kPa} kPa · ${r.toFixed(0)} m`;
      const lab = new CSS2DObject(d); lab.position.copy(V(b.fireball.x + r * 0.707, b.fireball.y - r * 0.707, 1)); sub.add(lab);
    }
  }
  return g;
}
