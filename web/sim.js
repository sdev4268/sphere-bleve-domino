// sim.js : consequence simulation engine (SBS-CCB-001, document A5)
// Engineering correlations only (no CFD). Runs in the browser and in Node (ES module).
// Every constant comes from layout.json -> scenario / design (built by tools/engineering.py).
//
// Chain modelled: pool fire -> (ethylene) jacket loss -> wall heating -> liquid heat-up ->
// PSV lift -> boil-off / level fall -> vapour-wall overheating -> strength loss ->
// rupture -> BLEVE (expansion energy) -> fireball (CCPS) -> blast (TNT-eq, shock-tube cap)
// -> fragments -> neighbour radiation / overpressure / impact -> domino escalation.

const SIGMA = 5.670374e-8, PATM = 101325, G = 9.80665;

// ------------------------------------------------------------------ helpers
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function lerpTable(tab, x) { // tab = [[x,y],...] ascending
  if (x <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) {
    const [x0, y0] = tab[i - 1], [x1, y1] = tab[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return tab[tab.length - 1][1];
}
export function steelCp(Tc) { // EN 1993-1-2 cl.3.4.1.2 (UNVERIFIED, confirm against the standard)
  if (Tc < 20) Tc = 20;
  if (Tc < 600) return 425 + 0.773 * Tc - 1.69e-3 * Tc * Tc + 2.22e-6 * Tc ** 3;
  if (Tc < 735) return 666 + 13002 / (738 - Tc);
  if (Tc < 900) return 545 + 17820 / (Tc - 731);
  return 650;
}
function normCdf(x) { // Abramowitz-Stegun
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
export const probit = Y => normCdf(Y - 5);
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ fluid properties
export function makeProps(tab) {
  const c = {}; tab.cols.forEach((k, i) => c[k] = i);
  const R = tab.rows, n = R.length, T0 = R[0][0], dT = R[1][0] - R[0][0];
  function at(T) {
    const f = clamp((T - T0) / dT, 0, n - 1.0001), i = Math.floor(f), w = f - i, a = R[i], b = R[i + 1];
    const o = {}; for (const k in c) o[k] = a[c[k]] + (b[c[k]] - a[c[k]]) * w; o.T_C = clamp(T, T0, R[n - 1][0]); return o;
  }
  function Tsat(P) {
    if (P <= R[0][1]) return T0; if (P >= R[n - 1][1]) return R[n - 1][0];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R[m][1] < P) lo = m; else hi = m; }
    return R[lo][0] + dT * (P - R[lo][1]) / (R[hi][1] - R[lo][1]);
  }
  return { at, Tsat, atm: tab.atm, Tmax: R[n - 1][0] };
}

// ------------------------------------------------------------------ correlations
export function thomasHeight(D, mb, rhoA = 1.16) { // Thomas (1963), no wind
  return D * 42 * Math.pow(mb / (rhoA * Math.sqrt(G * D)), 0.61);
}
export function mudanSEP(D, p) { return p.Emax * Math.exp(-p.s * D) + p.Es * (1 - Math.exp(-p.s * D)); }
export function transmissivity(Pw, x) { return clamp(2.02 * Math.pow(Pw * Math.max(x, 1), -0.09), 0, 1); }
export function millsOverpressure(R, Wtnt) { // Mills (1987) fit, kPa
  const Z = R / Math.cbrt(Wtnt);
  return Math.max(0, 1772 / Z ** 3 - 114 / Z ** 2 + 108 / Z);
}
export function shockTubePs0(p1, g1, a1, p0 = PATM, g0 = 1.4, a0 = 347) { // initial shock overpressure (Pa)
  const f = x => { // x = ps/p0
    const term = 1 - ((g1 - 1) * (a0 / a1) * (x - 1)) / Math.sqrt(2 * g0 * (2 * g0 + (g0 + 1) * (x - 1)));
    if (term <= 0) return 1e30; return x * Math.pow(term, -2 * g1 / (g1 - 1)) - p1 / p0;
  };
  let lo = 1.0000001, hi = p1 / p0; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo - 1) * p0;
}
export function cozzaniTTF(I_kW, V) { return Math.exp(-0.947 * Math.log(I_kW) + 8.835 * Math.pow(V, 0.032)); } // s, UNVERIFIED

// ------------------------------------------------------------------ fire sources
function cylPatches(cx, cy, z0, R, H, nz = 14, nphi = 28) {
  const P = []; const dA = (2 * Math.PI * R / nphi) * (H / nz);
  for (let i = 0; i < nz; i++) for (let j = 0; j < nphi; j++) {
    const ph = (j + 0.5) * 2 * Math.PI / nphi, z = z0 + (i + 0.5) * H / nz;
    P.push([cx + R * Math.cos(ph), cy + R * Math.sin(ph), z, Math.cos(ph), Math.sin(ph), 0, dA]);
  }
  const nr = 4, nt = 16; // top disc
  for (let i = 0; i < nr; i++) for (let j = 0; j < nt; j++) {
    const r0 = R * i / nr, r1 = R * (i + 1) / nr, rm = (r0 + r1) / 2, th = (j + 0.5) * 2 * Math.PI / nt;
    P.push([cx + rm * Math.cos(th), cy + rm * Math.sin(th), z0 + H, 0, 0, 1, Math.PI * (r1 * r1 - r0 * r0) / nt]);
  }
  return P;
}
function viewFactor(patches, p, n) {
  let F = 0;
  for (const q of patches) {
    const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
    const r2 = dx * dx + dy * dy + dz * dz; if (r2 < 1e-6) continue; const r = Math.sqrt(r2);
    const c1 = (q[3] * dx + q[4] * dy + q[5] * dz) / r; if (c1 <= 0) continue;
    const c2 = -(n[0] * dx + n[1] * dy + n[2] * dz) / r; if (c2 <= 0) continue;
    F += c1 * c2 * q[6] / (Math.PI * r2);
  }
  return Math.min(F, 1);
}
export function makePoolFire(id, x, y, z0, D, fl, scen, amb, t0, sphereId) {
  const H = thomasHeight(D, fl.m_burn), E = mudanSEP(D, scen.sep_pool);
  return { kind: 'pool', id, x, y, z0, D, H, SEP: E, t0, t1: Infinity, sphereId,
           patches: cylPatches(x, y, z0, D / 2, H) };
}
function poolFlux(f, p, n, amb) { // W/m2 incident, with transmissivity
  const F = viewFactor(f.patches, p, n);
  const dist = Math.max(1, Math.hypot(p[0] - f.x, p[1] - f.y) - f.D / 2);
  return f.SEP * F * transmissivity(amb.Pw_Pa, dist);
}
function poolEngulfs(f, p) { return Math.hypot(p[0] - f.x, p[1] - f.y) <= f.D / 2 + 0.5 && p[2] <= f.z0 + f.H; }
export function fireballState(fb, t) {
  const tau = t - fb.t0; if (tau < 0 || tau > fb.dur) return null;
  const grow = Math.min(1, Math.cbrt(tau / (0.25 * fb.dur)));
  const r = fb.Dmax / 2 * Math.max(0.05, grow);
  const lift = clamp((tau - 0.15 * fb.dur) / (0.85 * fb.dur), 0, 1);
  const zc = r + (fb.H - fb.Dmax / 2) * lift * Math.max(0, 1 - 0) ; // ground-hugging then rising to H
  const fade = tau > 0.8 * fb.dur ? 1 - (tau - 0.8 * fb.dur) / (0.2 * fb.dur) : 1;
  return { r, zc: Math.max(r, zc), SEP: fb.SEP * fade };
}
function fireballFlux(fb, t, p, n, amb) {
  const s = fireballState(fb, t); if (!s) return { q: 0, eng: false };
  const dx = fb.x - p[0], dy = fb.y - p[1], dz = s.zc - p[2], L = Math.hypot(dx, dy, dz);
  if (L <= s.r) return { q: s.SEP, eng: true };
  const c = (n[0] * dx + n[1] * dy + n[2] * dz) / L; if (c <= 0) return { q: 0, eng: false };
  return { q: s.SEP * (s.r / L) ** 2 * c * transmissivity(amb.Pw_Pa, L - s.r), eng: false };
}

// ------------------------------------------------------------------ sphere thermal model
function buildSphere(u, design, scen, props) {
  const d = design[u.service], W = scen.wall, N = W.bands, NA = 8, R = u.r;
  const st = { id: u.id, tag: u.tag, svc: u.service, x: u.x, y: u.y, zc: u.zc, R, d, pr: props[u.service],
    t: d.t_nom_mm / 1000, tc: d.t_corr_mm / 1000, failed: false, nodes: [], log: {}, cause: null, leak: false };
  const s0 = st.pr.at(d.T_op_C);
  st.Tl = d.T_op_C; st.ml = d.m_liquid_kg; st.mv = d.m_vapour_kg; st.P = s0.P_Pa;
  st.psvOpen = false; st.Pset = d.PSV_set_barg * 1e5 + PATM; st.Prel = d.fire.P_rel_barg * 1e5 + PATM;
  st.Thold = st.pr.Tsat(d.PSV_set_barg * scen.psv_hold_factor * 1e5 + PATM);
  st.Wcap = d.fire.W_capacity_kgs; st.vented = 0;
  for (let i = 0; i < N; i++) {
    const p0 = i * Math.PI / N, p1 = (i + 1) * Math.PI / N, pm = (p0 + p1) / 2;
    const hb0 = R * (1 - Math.cos(p0)), hb1 = R * (1 - Math.cos(p1));
    const A = 2 * Math.PI * R * R * (Math.cos(p0) - Math.cos(p1)) / NA;
    for (let j = 0; j < NA; j++) {
      const ps = (j + 0.5) * 2 * Math.PI / NA;
      const nrm = [Math.sin(pm) * Math.cos(ps), Math.sin(pm) * Math.sin(ps), -Math.cos(pm)];
      const pos = [u.x + R * nrm[0], u.y + R * nrm[1], u.zc + R * nrm[2]];
      st.nodes.push({ i, j, A, hb0, hb1, pos, nrm, Tw: d.T_op_C, dose: 0, ins: !!u.insulated, qPool: [], eng: [] });
    }
  }
  return st;
}
function levelOf(V, R) { // liquid height in sphere from volume
  const Vs = 4 / 3 * Math.PI * R ** 3; if (V >= Vs) return 2 * R; if (V <= 0) return 0;
  let lo = 0, hi = 2 * R; for (let k = 0; k < 40; k++) { const h = (lo + hi) / 2; if (Math.PI * h * h * (3 * R - h) / 3 < V) lo = h; else hi = h; }
  return (lo + hi) / 2;
}

// ------------------------------------------------------------------ BLEVE
export function bleve(st, scen, amb, t) {
  const p = st.pr.at(st.Tl), a = st.pr.atm, fb = scen.fireball;
  const x = (p.s_l - a.sl) / (a.sv - a.sl);
  const eL = Math.max(0, p.u_l - (a.ul + x * (a.uv - a.ul)));
  const g = st.d.gamma_v_rel, P1 = p.P_Pa;
  const eV = P1 / ((g - 1) * p.rho_v) * (1 - Math.pow(PATM / P1, (g - 1) / g));
  const mv = Math.max(st.mv, 0), ml = Math.max(st.ml, 0), M = ml + mv;
  const E = ml * eL + mv * eV;
  const flash = clamp((p.h_l - a.hl) / (a.hv - a.hl), 0, 1);
  const W = scen.blast.ground_refl * (st.blastEff ?? scen.blast.efficiency) * E / scen.blast.E_TNT;
  const Ps0 = shockTubePs0(P1, g, st.d.a_v_rel);
  const D = fb.Dk * Math.cbrt(M), dur = M < fb.m_split ? fb.tk_small * Math.cbrt(M) : fb.tk_large * Math.pow(M, 1 / 6);
  const frad = Math.min(0.4, fb.frad_a * Math.pow(P1 / 1e6, fb.frad_b));
  const SEP = Math.min(fb.SEP_cap, frad * M * st.d.LHV / (Math.PI * D * D * dur));
  const mShell = st.d.m_shell_kg, KE = scen.fragments.k_kin * E;
  const v0 = Math.sqrt(2 * KE / mShell), Rfrag = v0 * v0 / G;
  return { sphere: st.id, t, T_C: st.Tl, P_barg: (P1 - PATM) / 1e5, m_liquid: ml, m_vapour: mv, M, eL, eV, E,
           flash, rainout: Math.max(0, 1 - 2 * flash) * ml, W_TNT: W, Ps0_kPa: Ps0 / 1000,
           fireball: { kind: 'fireball', id: 'FB_' + st.id, x: st.x, y: st.y, Dmax: D, H: fb.Hk * D, dur, SEP, frad, t0: t, M },
           frag: { n: scen.fragments.n, v0, Rmax: Rfrag, KE } };
}
export function blastAt(b, R) {
  const P = Math.min(millsOverpressure(R, b.W_TNT), b.Ps0_kPa);
  const ta = R / (347 * Math.sqrt(1 + 6 / 7 * P * 1000 / PATM));
  return { kPa: P, ta };
}

// ------------------------------------------------------------------ main run
export function runSimulation(L, opt = {}) {
  const scen = L.scenario, amb = L.ambient, design = L.design;
  const ign = opt.ignition || scen.default_ignition;
  const poolD = opt.poolD || scen.pool.diameter_m;
  const tEnd = opt.tEnd || scen.t_end_s, dt = scen.dt_s;
  const heatModel = opt.heatModel || scen.heat_model;            // 'api521' (default) | 'engulf'
  const blastEff = opt.blastEff ?? scen.blast.efficiency;        // 0.5 best estimate, 1.0 conservative
  const props = {}; for (const k in design) props[k] = makeProps(design[k].props);
  const spheres = L.units.filter(u => u.type === 'sphere').map(u => buildSphere(u, design, scen, props));
  const byId = Object.fromEntries(spheres.map(s => [s.id, s]));
  const kyTab = scen.steel_ky, W = scen.wall, TfK = scen.flame.T_K;
  const events = [], series = [], fires = [], bleves = [], impacts = [], frags = [];
  const ev = (t, type, sphere, text, data = {}) => events.push({ t, type, sphere, text, ...data });
  const Ta = amb.T_C + 273.15;
  const equip = [];
  for (const u of L.units) {
    if (u.type === 'pipe_rack') { const [a, b] = u.pts; const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
      for (let k = 0; k <= n; k++) equip.push({ id: u.id, kind: 'rack', p: [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, 7] }); }
    if (u.type === 'pump') equip.push({ id: u.id, kind: 'pump', p: [u.x, u.y, 1] });
    if (u.type === 'drum_h') equip.push({ id: u.id, kind: 'vessel', p: [u.x, u.y, u.z] });
    if (u.type === 'shelter') equip.push({ id: u.id, kind: 'shelter', p: [u.x, u.y, 3] });
  }
  const eqMax = {}; for (const e of equip) eqMax[e.id] = eqMax[e.id] || { id: e.id, kind: e.kind, kPa: 0, q_kW: 0, by: null };

  function addFire(f) {
    fires.push(f);
    if (f.kind === 'pool') for (const s of spheres) for (const nd of s.nodes) {
      const e = poolEngulfs(f, nd.pos); nd.eng.push(e ? f : null); nd.qPool.push(e ? 0 : poolFlux(f, nd.pos, nd.nrm, amb));
    }
    if (f.kind === 'pool') for (const e of equip) { const q = poolFlux(f, e.p, unitToward(e.p, [f.x, f.y, f.z0 + f.H / 3]), amb);
      if (q / 1000 > eqMax[e.id].q_kW) eqMax[e.id].q_kW = q / 1000; }
  }
  const unitToward = (p, c) => { const v = [c[0] - p[0], c[1] - p[1], c[2] - p[2]], l = Math.hypot(...v) || 1; return v.map(x => x / l); };

  const s0 = byId[ign];
  const pf0 = makePoolFire('PF_' + ign, s0.x, s0.y, -0.4, poolD, design[s0.svc], scen, amb, 0, ign);
  addFire(pf0);
  ev(0, 'ignition', ign, `Liquid release at bottom outlet of ${ign} ignites. Pool fire ${poolD.toFixed(0)} m diameter under the sphere. Water-spray deluge does not operate.`,
     { poolD, flameH: pf0.H, SEP_kW: pf0.SEP / 1000 });
  ev(0, 'note', ign, `Flame height ${pf0.H.toFixed(0)} m (Thomas). The ${ign} shell (top at ${(s0.zc + s0.R).toFixed(1)} m) is fully engulfed.`);

  function failSphere(s, t, cause) {
    if (s.failed) return; s.failed = true; s.cause = cause; s.log.t_fail = t;
    const b = bleve(s, scen, amb, t); bleves.push(b);
    ev(t, 'rupture', s.id, `${s.id} shell fails (${cause}). Contents at ${b.P_barg.toFixed(1)} barg, ${b.T_C.toFixed(1)} °C, ${(b.M / 1000).toFixed(0)} t.`, { cause });
    ev(t, 'bleve', s.id, `BLEVE of ${s.id}: flash fraction ${(b.flash * 100).toFixed(0)} %, expansion energy ${(b.E / 1e9).toFixed(1)} GJ (${(b.W_TNT / 1000).toFixed(1)} t TNT-eq. incl. ground reflection).`,
       { E_GJ: b.E / 1e9, W_TNT: b.W_TNT });
    const fb = b.fireball; fires.push(fb);
    ev(t + 0.5, 'fireball', s.id, `Fireball: diameter ${fb.Dmax.toFixed(0)} m, duration ${fb.dur.toFixed(0)} s, rises to ${fb.H.toFixed(0)} m, surface emissive power ${(fb.SEP / 1000).toFixed(0)} kW/m².`, { fb });
    ev(t + fb.dur, 'fireball_end', s.id, `Fireball from ${s.id} burns out.`);
    // pool fire under a failed sphere is no longer fed: decays in 120 s (A-46)
    for (const f of fires) if (f.kind === 'pool' && f.sphereId === s.id && f.t1 === Infinity) f.t1 = t + 120;
    if (b.rainout > 1000) {
      const V = b.rainout / s.pr.at(s.Tl).rho_l, D = Math.min(Math.sqrt(4 * V / Math.PI / 0.02), 46); // curb width limit (A-47)
      const rp = makePoolFire('RP_' + s.id, s.x, s.y, -0.4, D, design[s.svc], scen, amb, t + 2, s.id);
      rp.t1 = t + 2 + b.rainout / (design[s.svc].m_burn * Math.PI * D * D / 4); addFire(rp);
      ev(t + 2, 'pool', s.id, `Rain-out ${(b.rainout / 1000).toFixed(0)} t forms a ${D.toFixed(0)} m pool fire.`);
    }
    // fragments (seeded, for visualisation) + hit probability
    const rnd = mulberry(1234 + s.id.charCodeAt(1) * 7 + s.id.charCodeAt(0));
    const fr = []; for (let k = 0; k < b.frag.n; k++) {
      const az = rnd() * 2 * Math.PI, el = (10 + 35 * rnd()) * Math.PI / 180, v = b.frag.v0 * (0.5 + 0.6 * rnd());
      fr.push({ az, el, v, range: v * v * Math.sin(2 * el) / G, tof: 2 * v * Math.sin(el) / G, size: 2 + 4 * rnd() });
    }
    frags.push({ sphere: s.id, t, x: s.x, y: s.y, z: s.zc, list: fr });
    ev(t + 0.2, 'fragments', s.id, `${b.frag.n} large shell fragments projected; initial velocity ≈ ${b.frag.v0.toFixed(0)} m/s, maximum range (no drag) ≈ ${b.frag.Rmax.toFixed(0)} m.`);
    // blast & fragment effects on every other intact sphere
    for (const o of spheres) {
      if (o === s) continue;
      const R = Math.hypot(o.x - s.x, o.y - s.y), bl = blastAt(b, R);
      const Yb = scen.thresholds.dmg_probit_overpressure[0] + scen.thresholds.dmg_probit_overpressure[1] * Math.log(Math.max(bl.kPa, 0.01) * 1000);
      const Pb = probit(Yb);
      const fracR = Math.max(0, 1 - R / b.frag.Rmax);
      const Pf = 1 - Math.exp(-b.frag.n * scen.fragments.low_angle_frac * (2 * o.R / (2 * Math.PI * R)) * fracR);
      const Pt = 1 - (1 - Pb) * (1 - Pf);
      o.log.kPa = Math.max(o.log.kPa || 0, bl.kPa);
      o.log.Pblast = Math.max(o.log.Pblast || 0, Pb); o.log.Pfrag = Math.max(o.log.Pfrag || 0, Pf);
      impacts.push({ from: s.id, to: o.id, t: t + bl.ta, kPa: bl.kPa, Pb, Pf, Pt });
      if (o.failed) continue;
      ev(t + bl.ta, 'blast', o.id, `Blast from ${s.id} reaches ${o.id} (${R.toFixed(0)} m): ${bl.kPa.toFixed(0)} kPa side-on. Damage probability: blast ${(Pb * 100).toFixed(0)} %, fragment hit ${(Pf * 100).toFixed(0)} %.`,
         { from: s.id, kPa: bl.kPa, Pb, Pf });
      pending.push({ t: t + bl.ta, o, Pt, from: s.id, kPa: bl.kPa });
    }
    for (const e of equip) { const R = Math.hypot(e.p[0] - s.x, e.p[1] - s.y); const bl = blastAt(b, R);
      if (bl.kPa > eqMax[e.id].kPa) { eqMax[e.id].kPa = bl.kPa; eqMax[e.id].by = s.id; } }
  }
  const pending = [];

  const kyAt = T => lerpTable(kyTab, T);
  let t = 0, lastSample = -1e9;
  const sampleEvery = 10;
  const marks = {};
  for (; t <= tEnd; t += dt) {
    // scheduled blast / fragment consequences
    for (let k = pending.length - 1; k >= 0; k--) if (pending[k].t <= t) {
      const p = pending[k]; pending.splice(k, 1); const o = p.o; if (o.failed) continue;
      if (p.Pt >= scen.thresholds.fail_prob) failSphere(o, t, `blast/fragment damage from ${p.from}, P=${(p.Pt * 100).toFixed(0)} %`);
      else if (p.Pt >= 0.10 && !o.leak) {
        o.leak = true; const pf = makePoolFire('PF_' + o.id, o.x, o.y, -0.4, poolD * 0.75, design[o.svc], scen, amb, t + 30, o.id);
        addFire(pf);
        ev(t + 30, 'leak_fire', o.id, `${o.id}: blast damage to bottom piping (P=${(p.Pt * 100).toFixed(0)} %) leads to a leak and a ${pf.D.toFixed(0)} m pool fire under the sphere.`);
      }
    }
    // active fireballs flux on equipment (peak)
    for (const f of fires) if (f.kind === 'fireball') for (const e of equip) {
      const r = fireballFlux(f, t, e.p, unitToward(e.p, [f.x, f.y, f.H]), amb); if (r.q / 1000 > eqMax[e.id].q_kW) eqMax[e.id].q_kW = r.q / 1000; }

    for (const s of spheres) {
      if (s.failed) continue;
      const pr = s.pr.at(s.Tl), Vl = s.ml / pr.rho_l, h = levelOf(Vl, s.R);
      let Qf = 0, TwMax = -999, TwVap = -999, qMax = 0, hot = null, Aew = 0;
      s.blastEff = blastEff;
      // API 521 cl.4.4.13.2.4.2 (UNVERIFIED clause no.): Q = 71.0 F A^0.82 kW, applied to the
      // engulfed wetted area found on the previous step; flame model for unwetted wall.
      const qApi = s.Aew > 1 ? 71.0e3 * Math.pow(s.Aew, 0.82) / s.Aew : 0;
      for (const nd of s.nodes) {
        // incident from pools
        let qInc = 0, eng = false;
        for (let fi = 0, pi = 0; fi < fires.length; fi++) {
          const f = fires[fi]; if (f.kind !== 'pool') continue; const idx = pi++;
          if (t < f.t0 || t > f.t1) continue;
          if (nd.eng[idx]) eng = true; else qInc += nd.qPool[idx];
        }
        let qFb = 0; // overlapping fireballs merge: take the largest, not the sum
        for (const f of fires) if (f.kind === 'fireball') { const r = fireballFlux(f, t, nd.pos, nd.nrm, amb); if (r.q > qFb) qFb = r.q; }
        qInc += qFb;
        const TwK = nd.Tw + 273.15;
        let qIn;
        const wf0 = clamp((h - nd.hb0) / (nd.hb1 - nd.hb0), 0, 1);
        if (eng) { const qFl = W.eps * (scen.flame.eps * SIGMA * TfK ** 4 - SIGMA * TwK ** 4) + scen.flame.h_conv * (TfK - TwK);
          qIn = heatModel === 'api521' && qApi > 0 ? wf0 * qApi + (1 - wf0) * qFl : qFl;
          Aew += wf0 * nd.A * (nd.ins ? 0 : 1) + (nd.ins ? 1e-9 : 0); nd.dose += Math.max(qFl, 0) * dt; }
        else { qIn = W.eps * qInc - W.eps * SIGMA * (TwK ** 4 - Ta ** 4) - W.h_out * (TwK - Ta); nd.dose += qInc * dt; }
        if (nd.ins) {
          const ins = s.d.insulation;
          if (nd.dose > ins.loss_dose_MJm2 * 1e6) { nd.ins = false; if (!s.log.t_jacket) { s.log.t_jacket = t;
            ev(t, 'jacket', s.id, `${s.id}: aluminium jacket melts and PUF insulation burns away (non-fire-rated system). Bare shell now exposed.`); } }
          else { const Text = eng ? TfK : Math.max(Ta, Math.pow(Math.max(qInc, 1) / SIGMA, 0.25)); qIn = ins.k_WmK / ins.thick_m * (Text - TwK); }
        }
        if (eng || qInc > 0) qMax = Math.max(qMax, eng ? 100e3 : qInc);
        const hb = h; const wf = clamp((hb - nd.hb0) / (nd.hb1 - nd.hb0), 0, 1);
        const hin = wf * W.h_in_liq + (1 - wf) * W.h_in_vap;
        const qOut = hin * (nd.Tw - s.Tl);
        const C = W.rho * steelCp(nd.Tw) * s.t;
        nd.Tw += (qIn - qOut) * dt / C;
        Qf += qOut * nd.A;
        if (nd.Tw > TwMax) { TwMax = nd.Tw; hot = nd; }
        if (wf < 0.5 && nd.Tw > TwVap) TwVap = nd.Tw;
      }
      s.Aew = Aew;
      // fluid
      const lam = pr.h_v - pr.h_l;
      if (!s.psvOpen && pr.P_Pa >= s.Pset) { s.psvOpen = true; if (!s.log.t_psv) { s.log.t_psv = t;
        ev(t, 'psv', s.id, `${s.id}: PSV lifts at ${((s.Pset - PATM) / 1e5).toFixed(1)} barg. Vapour relieved to the flare header.`); } }
      if (s.psvOpen) {
        if (s.Tl >= s.Thold) {
          const Pabs = pr.P_Pa, cap = s.Wcap * Pabs / s.Prel; let w = Qf / lam;
          if (w > cap) { if (!s.log.t_psvcap) { s.log.t_psvcap = t; ev(t, 'psv_cap', s.id, `${s.id}: relief demand ${(Qf / lam).toFixed(0)} kg/s (whole engulfed wetted area) exceeds the capacity sized on the API 521 equator-limited wetted area. Pressure climbs within the fire accumulation.`); }
            if (pr.P_Pa > s.Prel && !s.log.t_overacc) { s.log.t_overacc = t; ev(t, 'psv_overacc', s.id, `${s.id}: pressure exceeds 121 % of set (fire-case accumulation). The PSV is undersized for this exposure.`); }
            s.Tl += (Qf - cap * lam) * dt / (s.ml * pr.cp_l); w = cap; }
          w = Math.max(0, w); s.ml -= w * dt; s.vented += w * dt;
        } else s.Tl += Qf * dt / (s.ml * pr.cp_l);
        if (pr.P_Pa < 0.93 * s.Pset) s.psvOpen = false;
      } else s.Tl += Qf * dt / (s.ml * pr.cp_l);
      if (s.Tl >= s.pr.Tmax && !s.log.t_crit) { s.log.t_crit = t; ev(t, 'model_limit', s.id, `${s.id}: liquid approaches the critical point; the saturated-liquid model is at its limit.`); }
      s.Tl = Math.min(s.Tl, s.pr.Tmax);
      { // liquid-full guard: thermal expansion beyond 98 % fill is relieved as liquid through the PSV
        const pv = s.pr.at(s.Tl), Vmax = 0.98 * 4 / 3 * Math.PI * s.R ** 3;
        if (s.ml / pv.rho_l > Vmax) { const dm = s.ml - Vmax * pv.rho_l; s.ml -= dm; s.vented += dm;
          if (!s.log.t_full) { s.log.t_full = t; ev(t, 'liquid_full', s.id, `${s.id}: liquid swells to 98 % full. The PSV passes two-phase/liquid flow.`); } } }
      const p2 = s.pr.at(s.Tl); s.P = p2.P_Pa; s.mv = Math.max(0, (4 / 3 * Math.PI * s.R ** 3 - s.ml / p2.rho_l) * p2.rho_v);
      s.level = levelOf(s.ml / p2.rho_l, s.R) / (2 * s.R);
      // strength check (membrane stress vs. EN 1993-1-2 k_y at hottest node)
      const sig = (s.P - PATM) * s.R / (2 * s.tc), strength = kyAt(TwMax) * s.d.Sy_MPa * 1e6;
      s.util = sig / Math.max(strength, 1); s.TwMax = TwMax; s.TwVap = TwVap; s.qMax = Math.max(s.qMax || 0, qMax);
      s.log.TwMax = Math.max(s.log.TwMax || -999, TwMax); s.log.Pmax = Math.max(s.log.Pmax || 0, (s.P - PATM) / 1e5);
      for (const [thr, key] of [[300, 'w300'], [500, 'w500']]) if (TwVap >= thr && !marks[s.id + key]) { marks[s.id + key] = 1;
        ev(t, 'wall', s.id, `${s.id}: vapour-space wall reaches ${thr} °C; liquid level ${(s.level * 100).toFixed(0)} %, steel strength ${(kyAt(TwMax) * 100).toFixed(0)} % of ambient.`); }
      if (s.util >= 1) failSphere(s, t, `overheated vapour-space wall ${TwMax.toFixed(0)} °C, stress ${(sig / 1e6).toFixed(0)} MPa ≥ strength ${(strength / 1e6).toFixed(0)} MPa`);
    }
    if (t - lastSample >= sampleEvery || t === 0) {
      lastSample = t;
      series.push({ t, s: spheres.map(s => s.failed ? null : [+((s.P - PATM) / 1e5).toFixed(2), +s.Tl.toFixed(1), +(s.level || 0).toFixed(3), +(s.TwMax ?? s.d.T_op_C).toFixed(0), +(s.util || 0).toFixed(3)]) });
    }
    const activeHeat = fires.some(f => (f.kind === 'pool' && t <= f.t1) || (f.kind === 'fireball' && t <= f.t0 + f.dur));
    if (!activeHeat && pending.length === 0 && t > 60) { ev(t, 'end', null, 'All fires burnt out. No further escalation predicted.'); break; }
  }
  if (t > tEnd) ev(tEnd, 'end', null, `End of simulated period (${(tEnd / 3600).toFixed(1)} h).`);
  for (const f of fires) if (f.kind === 'pool' && f.t1 === Infinity) f.t1 = t;
  events.sort((a, b) => a.t - b.t);
  // results per sphere
  const results = spheres.map(s => {
    const I = (s.qMax || 0) / 1000;
    const ttf = I > 0 ? cozzaniTTF(Math.max(I, 1), s.d.V_sphere_m3) : null;
    return { id: s.id, tag: s.tag, service: s.svc, role: s.id === ign ? 'initiator' : (s.failed ? 'domino' : 'survives'),
      t_jacket_s: s.log.t_jacket ?? null, t_psv_s: s.log.t_psv ?? null, t_fail_s: s.log.t_fail ?? null, cause: s.cause,
      TwMax_C: +s.log.TwMax?.toFixed(0), Pmax_barg: +(s.log.Pmax || 0).toFixed(2), qmax_kW: +I.toFixed(1),
      kPa_received: +(s.log.kPa || 0).toFixed(1), P_blast: +(s.log.Pblast || 0).toFixed(3), P_frag: +(s.log.Pfrag || 0).toFixed(3),
      cozzani_ttf_s: ttf ? +ttf.toFixed(0) : null,
      P_rad_escalation: ttf ? +probit(scen.thresholds.rad_probit[0] + scen.thresholds.rad_probit[1] * Math.log(ttf / 60)).toFixed(3) : null,
      vented_t: +(s.vented / 1000).toFixed(1) };
  });
  const equipment = Object.values(eqMax).map(e => ({ ...e, kPa: +e.kPa.toFixed(1), q_kW: +e.q_kW.toFixed(1),
    state: e.kPa >= scen.thresholds.rack_kPa[2] ? 'collapse / displacement' : e.kPa >= scen.thresholds.rack_kPa[1] ? 'major structural damage' : e.kPa >= scen.thresholds.rack_kPa[0] ? 'minor damage (threshold 7 kPa)' : 'no blast damage' }));
  return { ignition: ign, poolD, heatModel, blastEff, t_end: t, events, series, fires: fires.map(f => { const { patches, ...r } = f; return r; }),
           bleves, impacts, frags, results, equipment, sphereIds: spheres.map(s => s.id) };
}

// ------------------------------------------------------------------ heat-flux field for contours
export function fluxField(L, fireList, t, opt = {}) {
  const amb = L.ambient, n = opt.n || 90, half = opt.half || 220, z = opt.z || 2.0;
  const out = new Float32Array(n * n);
  const pools = fireList.filter(f => f.kind === 'pool' && t >= f.t0 && t <= f.t1).map(f => ({ ...f, patches: cylPatches(f.x, f.y, f.z0, f.D / 2, f.H, 8, 20) }));
  const fbs = fireList.filter(f => f.kind === 'fireball');
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * 2 * half / n, y = -half + (j + 0.5) * 2 * half / n, p = [x, y, z];
    let q = 0;
    for (const f of pools) { if (Math.hypot(x - f.x, y - f.y) <= f.D / 2) { q += f.SEP; continue; }
      const c = [f.x - x, f.y - y, f.z0 + f.H / 3 - z], l = Math.hypot(...c); q += poolFlux(f, p, c.map(v => v / l), amb); }
    for (const f of fbs) { const s = fireballState(f, t); if (!s) continue; const c = [f.x - x, f.y - y, s.zc - z], l = Math.hypot(...c);
      q += fireballFlux(f, t, p, c.map(v => v / l), amb).q; }
    out[j * n + i] = q / 1000;
  }
  return { n, half, data: out };
}
