// model.js : parametric Three.js scene built only from layout.json (A1-A4 -> layout).
// World frame: x east, y north, z up (metres). Three.js frame: X = x, Y = z, Z = -y.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export const V = (x, y, z = 0) => new THREE.Vector3(x, z, -y);
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...o });
export const MAT = {
  ground: std(0x8e8a73, { roughness: 1 }), concrete: std(0xb9b6ad, { roughness: 0.95 }), concrete_dark: std(0x8f8c85),
  asphalt: std(0x3d3f42, { roughness: 1 }), steel: std(0x7d848c, { metalness: 0.45, roughness: 0.5 }),
  steel_dark: std(0x4d5359, { metalness: 0.5, roughness: 0.55 }), tank_white: std(0xf1f0ea, { roughness: 0.45 }),
  insulation: std(0xc9ced3, { metalness: 0.7, roughness: 0.35 }), yellow: std(0xe7b416), fire_red: std(0xc8241b),
  fireproof: std(0xa9a49a, { roughness: 1 }), water: std(0x37474f, { roughness: 0.3 }), drain: std(0x55524c),
};
const tagLabel = (text, cls = 'tag') => { const d = document.createElement('div'); d.className = cls; d.textContent = text; return new CSS2DObject(d); };

function info(u, extra = {}) {
  return { id: u.id, label: u.label, tag: u.tag || null, type: u.type, doc: u.doc, source: (u.source || []).join(', '),
           confidence: u.confidence, ...extra };
}
function tagTree(obj, inf) { obj.traverse(o => { if (o.isMesh) o.userData.info = inf; }); }

function cyl(a, b, r, mat, seg = 10) { // cylinder between two THREE.Vector3
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg, 1), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
function box(cx, cy, cz, lx, ly, lz, mat, rotDeg = 0) { // world dims: lx along x, ly along y, lz up
  const m = new THREE.Mesh(new THREE.BoxGeometry(lx, lz, ly), mat);
  m.position.copy(V(cx, cy, cz)); m.rotation.y = rotDeg * Math.PI / 180; return m;
}
function polyPipe(pts, r, mat) {
  const g = new THREE.Group(); const P = pts.map(p => V(p[0], p[1], p[2]));
  for (let i = 0; i < P.length - 1; i++) g.add(cyl(P[i], P[i + 1], r, mat, 12));
  for (let i = 1; i < P.length - 1; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 10, 8), mat); s.position.copy(P[i]); g.add(s); }
  return g;
}

// ------------------------------------------------------------------ sphere
function buildSphere(u) {
  const g = new THREE.Group(); g.position.copy(V(u.x, u.y, u.zc));
  const rOut = u.r + (u.insulated ? u.ins_t : 0) + u.t_mm / 1000;
  const shellMat = (u.insulated ? MAT.insulation : MAT.tank_white).clone();
  shellMat.emissive = new THREE.Color(0x000000);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(rOut, 64, 40), shellMat); shell.castShadow = true; shell.receiveShadow = true;
  shell.name = 'shell'; g.add(shell);
  // jacket seams / plate courses
  const seam = new THREE.LineBasicMaterial({ color: u.insulated ? 0x9aa3ab : 0xc9c6bd });
  for (const lat of [-0.75, -0.4, 0, 0.4, 0.75]) {
    const rr = rOut * Math.cos(Math.asin(lat)) + 0.01, pts = [];
    for (let k = 0; k <= 64; k++) { const a = k / 64 * Math.PI * 2; pts.push(new THREE.Vector3(rr * Math.cos(a), lat * rOut, rr * Math.sin(a))); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), seam); l.name = 'seam'; g.add(l);
  }
  // hot vapour-space cap (driven by simulation)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(rOut + 0.04, 48, 16, 0, Math.PI * 2, 0, 0.6),
    new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  cap.name = 'hotcap'; g.add(cap);
  // legs (fire-proofed concrete up to 1.5 m below equator), base plates, tie-rod bracing
  const zc = u.zc, legR = u.leg_od / 2, n = u.legs, Rl = u.r + u.t_mm / 1000 + legR * 0.6;
  const legs = new THREE.Group(); legs.name = 'legs';
  const legPos = [];
  for (let k = 0; k < n; k++) {
    const a = (k + 0.5) / n * Math.PI * 2, lx = Rl * Math.cos(a), ly = Rl * Math.sin(a);
    legPos.push([lx, ly]);
    legs.add(cyl(new THREE.Vector3(lx, -zc, ly), new THREE.Vector3(lx, -1.5, ly), legR + u.leg_fp, MAT.fireproof, 14));
    legs.add(cyl(new THREE.Vector3(lx, -1.5, ly), new THREE.Vector3(lx, 0.6, ly), legR, MAT.steel, 14));
    const bp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.6), MAT.concrete); bp.position.set(lx, -zc + 0.25, ly); legs.add(bp);
  }
  const rod = MAT.steel_dark;
  for (let k = 0; k < n; k++) {
    const [ax, ay] = legPos[k], [bx, by] = legPos[(k + 1) % n];
    legs.add(cyl(new THREE.Vector3(ax, -zc + 1.5, ay), new THREE.Vector3(bx, -3.2, by), 0.05, rod, 5));
    legs.add(cyl(new THREE.Vector3(bx, -zc + 1.5, by), new THREE.Vector3(ax, -3.2, ay), 0.05, rod, 5));
  }
  g.add(legs);
  // equator girder
  const eq = new THREE.Mesh(new THREE.TorusGeometry(rOut + 0.05, 0.18, 6, 64), MAT.steel_dark); eq.rotation.x = Math.PI / 2; g.add(eq);
  // stair: straight flights from foot (26.25 m) to landings, then along the shell to the crown
  const st = new THREE.Group(); st.name = 'stair';
  const s = u.stair, dir = s.dir, L = s.landings;
  const P = [[0, dir * s.foot, -zc], [0, dir * (s.foot - 6.5), L[0] - zc], [0, dir * (s.foot - 13), L[1] - zc], [0, dir * (rOut + 1.3), L[2] - zc]];
  for (let a = 0.08; a <= 1.38; a += 0.26) P.push([0, dir * (rOut + 1.2) * Math.cos(a), (rOut + 1.2) * Math.sin(a)]);
  P.push([0, dir * 2.4, rOut + 0.35]);
  const Q = P.map(p => new THREE.Vector3(p[0] + 1.6, p[2], -p[1]));
  for (let i = 0; i < Q.length - 1; i++) {
    const a = Q[i], b = Q[i + 1], d = new THREE.Vector3().subVectors(b, a), Ls = d.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, Ls), MAT.steel_dark);
    m.position.copy(a).addScaledVector(d, 0.5); m.lookAt(b); st.add(m);
    for (const sx of [-0.55, 0.55]) st.add(cyl(a.clone().add(new THREE.Vector3(sx, 1.1, 0)), b.clone().add(new THREE.Vector3(sx, 1.1, 0)), 0.03, MAT.yellow, 5));
  }
  for (const q of Q.slice(1, 4)) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.15, 2.2), MAT.steel_dark); m.position.copy(q); st.add(m); }
  g.add(st);
  // top platform with railing, PSVs, nozzles
  const pl = new THREE.Mesh(new THREE.BoxGeometry(u.platform.w, 0.15, u.platform.l), MAT.steel_dark); pl.position.set(0, rOut + 0.3, 0); g.add(pl);
  const hw = u.platform.w / 2, hl = u.platform.l / 2, ry = rOut + 1.4;
  const corners = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl], [-hw, -hl]];
  for (let i = 0; i < 4; i++) g.add(cyl(new THREE.Vector3(corners[i][0], ry, corners[i][1]), new THREE.Vector3(corners[i + 1][0], ry, corners[i + 1][1]), 0.03, MAT.yellow, 5));
  for (const c of corners.slice(0, 4)) g.add(cyl(new THREE.Vector3(c[0], rOut + 0.3, c[1]), new THREE.Vector3(c[0], ry, c[1]), 0.03, MAT.yellow, 5));
  const psvs = new THREE.Group(); psvs.name = 'psv';
  for (let k = 0; k < u.psv.n; k++) {
    const px = -1.2 + k * 1.2;
    psvs.add(cyl(new THREE.Vector3(px, rOut + 0.3, -1.2), new THREE.Vector3(px, rOut + 1.3, -1.2), 0.14, MAT.steel, 10));
    psvs.add(cyl(new THREE.Vector3(px, rOut + 1.3, -1.2), new THREE.Vector3(px, rOut + 1.6, -1.2), 0.22, MAT.fire_red, 10));
  }
  g.add(psvs);
  g.add(cyl(new THREE.Vector3(0, -rOut, 0), new THREE.Vector3(0, -rOut - 0.5, 0), 0.17, MAT.steel, 10));
  tagTree(g, info(u, { thickness_mm: u.t_mm, insulation: u.insulated ? `PUF ${u.ins_t * 1000} mm + Al jacket` : 'none' }));
  const lab = tagLabel(`${u.id} · ${u.tag.split(' ')[0]}`); lab.position.set(0, rOut + 3.5, 0); lab.userData.kind = 'tag'; g.add(lab);
  g.userData = { id: u.id, rOut, unit: u, shell, cap, legs };
  return g;
}

// ------------------------------------------------------------------ other units
function buildUnitCurb(u) {
  const g = new THREE.Group(), lx = u.x1 - u.x0, ly = u.y1 - u.y0, cx = (u.x0 + u.x1) / 2, cy = (u.y0 + u.y1) / 2;
  const floor = box(cx, cy, u.floor_z - 0.1, lx, ly, 0.2, MAT.concrete); floor.receiveShadow = true; g.add(floor);
  const sump = box(cx, u.sump.y, u.floor_z - 0.02, lx - 1, u.sump.width, 0.06, MAT.drain); g.add(sump);
  const h = u.curb_top_z - u.floor_z, t = u.curb_t, zc = u.floor_z + h / 2;
  g.add(box(cx, u.y0, zc, lx, t, h, MAT.concrete_dark), box(cx, u.y1, zc, lx, t, h, MAT.concrete_dark),
        box(u.x0, cy, zc, t, ly, h, MAT.concrete_dark), box(u.x1, cy, zc, t, ly, h, MAT.concrete_dark));
  tagTree(g, info(u, { size: `${lx.toFixed(1)} × ${ly.toFixed(1)} m, curb EL 100.05, floor EL 99.60 sloped 1:100 to sump` }));
  return g;
}
function buildSleeper(u) {
  const g = new THREE.Group();
  for (let x = u.x0; x <= u.x1; x += 6) g.add(box(x, (u.y0 + u.y1) / 2, -0.2, 0.5, u.y1 - u.y0, 0.4, MAT.concrete));
  tagTree(g, info(u)); return g;
}
function buildPaving(u) { const g = box((u.x0 + u.x1) / 2, (u.y0 + u.y1) / 2, -0.05, u.x1 - u.x0, u.y1 - u.y0, 0.1, MAT.concrete); tagTree(g, info(u)); return g; }
function buildStrip(u, mat, y = 0.02) {
  const [a, b] = u.pts, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  const m = box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, y, L, u.width, 0.06, mat, Math.atan2(dy, dx) * 180 / Math.PI);
  m.receiveShadow = true; tagTree(m, info(u)); return m;
}
function buildRack(u) {
  const g = new THREE.Group(), [a, b] = u.pts, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, w = u.width / 2, top = Math.max(...u.tiers);
  for (let s = 0; s <= L + 0.01; s += u.bent) {
    const cx = a[0] + ux * s, cy = a[1] + uy * s;
    const p1 = [cx + nx * w, cy + ny * w], p2 = [cx - nx * w, cy - ny * w];
    g.add(cyl(V(p1[0], p1[1], 0), V(p1[0], p1[1], top + 0.3), 0.18, MAT.steel, 6), cyl(V(p2[0], p2[1], 0), V(p2[0], p2[1], top + 0.3), 0.18, MAT.steel, 6));
    for (const z of u.tiers) g.add(cyl(V(p1[0], p1[1], z), V(p2[0], p2[1], z), 0.15, MAT.steel, 4));
  }
  u.tiers.forEach((z, ti) => {
    for (const sgn of [1, -1]) g.add(cyl(V(a[0] + nx * w * sgn, a[1] + ny * w * sgn, z), V(b[0] + nx * w * sgn, b[1] + ny * w * sgn, z), 0.12, MAT.steel, 4));
    const [cnt, dia] = u.pipes[ti] || [0, 0];
    for (let k = 0; k < cnt; k++) {
      const off = -w + 0.5 + (2 * w - 1) * (k + 0.5) / cnt;
      g.add(cyl(V(a[0] + nx * off, a[1] + ny * off, z + dia / 2 + 0.15), V(b[0] + nx * off, b[1] + ny * off, z + dia / 2 + 0.15), dia / 2,
        k === cnt - 1 && ti === 1 ? MAT.fire_red : k % 3 === 0 ? MAT.insulation : MAT.steel, 8));
    }
  });
  tagTree(g, info(u, { length: `${L.toFixed(0)} m` })); return g;
}
function buildPump(u) {
  const g = new THREE.Group();
  g.add(box(u.x, u.y, 0.15, 3.2, 1.2, 0.3, MAT.concrete));
  const c = cyl(V(u.x - 0.6, u.y, 0.85), V(u.x + 0.1, u.y, 0.85), 0.42, MAT.steel, 14); g.add(c);
  g.add(cyl(V(u.x + 0.2, u.y, 0.75), V(u.x + 1.5, u.y, 0.75), 0.35, new THREE.MeshStandardMaterial({ color: 0x2f6f9f }), 14));
  g.add(cyl(V(u.x - 0.6, u.y, 0.85), V(u.x - 0.6, u.y, 2.0), 0.12, MAT.steel, 8));
  tagTree(g, info(u)); const lab = tagLabel(u.tag.split(' ')[0]); lab.position.copy(V(u.x, u.y, 3)); g.add(lab); return g;
}
function buildShelter(u) {
  const g = new THREE.Group(), hx = u.l / 2, hy = u.w / 2;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.add(cyl(V(u.x + sx * hx, u.y + sy * hy, 0), V(u.x + sx * hx, u.y + sy * hy, u.h), 0.15, MAT.steel, 6));
  g.add(box(u.x, u.y, u.h, u.l + 1, u.w + 1, 0.2, MAT.steel_dark));
  g.add(box(u.x, u.y, 1.0, u.l * 0.6, u.w * 0.4, 2.0, MAT.steel));
  tagTree(g, info(u)); return g;
}
function buildDrum(u) {
  const g = new THREE.Group(), th = u.rot * Math.PI / 180, hx = Math.cos(th) * u.len / 2, hy = Math.sin(th) * u.len / 2;
  g.add(cyl(V(u.x - hx, u.y - hy, u.z), V(u.x + hx, u.y + hy, u.z), u.dia / 2, MAT.tank_white, 20));
  for (const s of [-0.3, 0.3]) g.add(box(u.x + 2 * hx * s, u.y + 2 * hy * s, (u.z - u.dia / 2) / 2, 0.4, u.dia * 0.8, Math.max(u.z - u.dia / 2, 0.2), MAT.concrete, u.rot));
  tagTree(g, info(u)); return g;
}
function buildSpray(u) {
  const g = new THREE.Group(), c = V(u.x, u.y, u.zc);
  for (const f of u.rings) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(u.r * Math.sqrt(1 - f * f) + 0.15, 0.07, 6, 72), MAT.fire_red);
    t.rotation.x = Math.PI / 2; t.position.copy(c).add(new THREE.Vector3(0, f * u.r, 0)); g.add(t);
  }
  g.add(cyl(V(u.dv[0], u.dv[1], 0), V(u.x - u.r * 0.7, u.y - u.r * 0.7, 0.3), 0.1, MAT.fire_red, 6));
  g.add(box(u.dv[0], u.dv[1], 0.8, 1.4, 1.0, 1.6, MAT.fire_red));
  tagTree(g, info(u, { status: 'FAILED (scenario)' })); return g;
}
function buildHydrants(u) {
  const g = new THREE.Group();
  for (const [x, y] of u.hydrants) g.add(cyl(V(x, y, 0), V(x, y, 0.9), 0.12, MAT.fire_red, 8));
  for (const [x, y] of u.monitors) { g.add(cyl(V(x, y, 0), V(x, y, 2.2), 0.15, MAT.fire_red, 8)); g.add(cyl(V(x, y, 2.2), V(x + 0.8, y + 0.4, 2.7), 0.08, MAT.fire_red, 6)); }
  tagTree(g, info(u)); return g;
}
function buildBoundary(u) {
  const pts = [...u.poly, u.poly[0]].map(p => V(p[0], p[1], 0.15));
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 4, gapSize: 3 }));
  l.computeLineDistances(); return l;
}

// ------------------------------------------------------------------ dimension overlay (checks against D2/D3)
function dimLine(a, b, text, color = 0xffd54a) {
  const g = new THREE.Group();
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color, depthTest: false })));
  for (const p of [a, b]) { const t = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 4), new THREE.MeshBasicMaterial({ color, depthTest: false })); t.position.copy(p); g.add(t); }
  const lab = tagLabel(text, 'dim'); lab.position.copy(a).add(b).multiplyScalar(0.5); g.add(lab); g.renderOrder = 10; return g;
}
function buildDims(L) {
  const g = new THREE.Group(); const S = L.units.filter(u => u.type === 'sphere');
  const z = 0.6;
  const south = S.filter(s => s.y < 0).sort((a, b) => a.x - b.x), north = S.filter(s => s.y > 0).sort((a, b) => a.x - b.x);
  for (let i = 0; i < 3; i++) g.add(dimLine(V(south[i].x, south[i].y, z), V(south[i + 1].x, south[i + 1].y, z), `${(south[i + 1].x - south[i].x).toFixed(1)} m  [D2]`));
  g.add(dimLine(V(-60.25, south[0].y - 3, z), V(south[0].x, south[0].y - 3, z), '18.25 m [D2]'));
  const uS = L.units.find(u => u.id === 'unit_S');
  g.add(dimLine(V(uS.x0, uS.y0 - 3, z), V(uS.x1, uS.y0 - 3, z), `${(uS.x1 - uS.x0).toFixed(1)} m unit [D2]`));
  g.add(dimLine(V(uS.x1 + 3, uS.y0, z), V(uS.x1 + 3, uS.y1, z), `${(uS.y1 - uS.y0).toFixed(1)} m unit [D2]`));
  g.add(dimLine(V(south[0].x - 12, south[0].y, z), V(south[0].x - 12, uS.y0, z), '28.0 m [D2]'));
  g.add(dimLine(V(south[0].x - 12, south[0].y, z), V(south[0].x - 12, uS.y1, z), '18.0 m [D2]'));
  g.add(dimLine(V(-70, south[0].y, z), V(-70, north[0].y, z), `${(north[0].y - south[0].y).toFixed(1)} m rows [S1]`));
  const s = south[0]; g.add(dimLine(V(s.x + 12, s.y, 0), V(s.x + 12, s.y, s.zc), 'EL 114.850 ⊕ [D3]'));
  g.add(dimLine(V(s.x + 12, s.y, s.zc - s.r), V(s.x + 12, s.y, s.zc + s.r), 'Ø 17.5 m [D1]'));
  g.add(dimLine(V(s.x, s.y, 0.3), V(s.x, s.y - 26.25, 0.3), '26.25 m stair [D3]'));
  g.visible = false; return g;
}

export function buildModel(L) {
  const root = new THREE.Group(), spheres = {}, pick = [];
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), MAT.ground); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; ground.receiveShadow = true;
  ground.userData.ground = true; root.add(ground);
  const B = { unit_curb: buildUnitCurb, sleeper: buildSleeper, paving: buildPaving, pipe_rack: buildRack, pump: buildPump,
    shelter: buildShelter, drum_h: buildDrum, spray: buildSpray, hydrants: buildHydrants, boundary: buildBoundary,
    road: u => buildStrip(u, MAT.asphalt, -0.05), drain: u => buildStrip(u, MAT.water, -0.25) };
  for (const u of L.units) {
    let o = null;
    if (u.type === 'sphere') { o = buildSphere(u); spheres[u.id] = o; }
    else if (u.type === 'pipe') {
      o = polyPipe(u.pts, u.dia / 2 + (u.mat === 'insulation' ? 0.05 : 0), MAT[u.mat] || MAT.steel);
      if (u.rov) { const r = box(u.rov[0], u.rov[1], u.rov[2], 0.9, 0.6, 0.6, MAT.yellow); o.add(r);
        o.add(cyl(V(u.rov[0], u.rov[1], u.rov[2] + 0.3), V(u.rov[0], u.rov[1], u.rov[2] + 1.2), 0.25, MAT.steel_dark, 8)); }
      tagTree(o, info(u, { dia_m: u.dia }));
    } else if (B[u.type]) o = B[u.type](u);
    if (o) { o.userData.unitId = u.id; root.add(o); o.traverse(m => { if (m.isMesh) { m.castShadow = u.type !== 'road'; pick.push(m); } }); }
  }
  const dims = buildDims(L); root.add(dims);
  return { root, spheres, pick, dims, ground };
}
