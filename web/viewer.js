// viewer.js : CSB-style incident reproduction viewer.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildModel, V } from './model.js';
import { runSimulation, fluxField, fireballState } from './sim.js';
import { PoolFireFX, FireballFX, ShockFX, FragmentsFX, ContourFX, buildRings, FLUX_BANDS, RING_KPA } from './fx.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtT = t => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return `T+${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; };
const fmtMin = t => t == null ? '–' : `${(t / 60).toFixed(1)} min`;

// ------------------------------------------------------------------ load layout
$('busyMsg').textContent = 'Loading layout…';
const embedded = document.getElementById('layout-data');
const L = embedded ? JSON.parse(embedded.textContent) : await (await fetch('layout.json')).json();
const SPH = L.units.filter(u => u.type === 'sphere');

// ------------------------------------------------------------------ renderer / scene
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
stage.appendChild(renderer.domElement);
const labelR = new CSS2DRenderer(); labelR.domElement.className = 'labels'; stage.appendChild(labelR.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9c4cc); scene.fog = new THREE.Fog(0xb9c4cc, 900, 2600);
const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 6000);
camera.position.set(-260, 170, 260);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 5, 0); controls.maxPolarAngle = Math.PI * 0.495; controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xdde6ee, 0x5d5646, 1.1));
const sun = new THREE.DirectionalLight(0xfff3df, 2.2); sun.position.set(-150, 260, 120); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -180, right: 180, top: 180, bottom: -180, near: 10, far: 700 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
scene.add(sun);
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.4, 0.88); composer.addPass(bloom); composer.addPass(new OutputPass());

const M = buildModel(L); scene.add(M.root);
const contour = new ContourFX(scene, 220);

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h); labelR.setSize(w, h); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage); resize();

// ------------------------------------------------------------------ state
let R = null, t = 0, playing = false, fx = { pools: [], fbs: [], shocks: [], frags: [], rings: null }, director = true, manual = null;
let lastContour = { t: -1, wall: 0 }, captionKey = '', selBox = null;
const sel = $('ignition'); SPH.forEach(s => sel.insertAdjacentHTML('beforeend', `<option value="${s.id}">${s.id} · ${esc(s.tag.split(' ')[0])} · ${s.service === 'ethylene' ? 'ethylene' : 'C4 LPG'}</option>`));
const hashId = location.hash.slice(1); sel.value = SPH.some(s => s.id === hashId) ? hashId : L.scenario.default_ignition;

function clearFX() {
  for (const k of ['pools', 'fbs', 'shocks', 'frags']) { fx[k].forEach(f => f.dispose(scene)); fx[k] = []; }
  if (fx.rings) scene.remove(fx.rings);
  for (const id in M.spheres) { const g = M.spheres[id]; g.visible = true; g.traverse(o => o.visible = true); g.userData.legs.rotation.set(0, 0, 0); g.userData.legs.position.set(0, 0, 0); g.scale.setScalar(1);
    g.userData.shell.material.color.set(g.userData.unit.insulated ? 0xc9ced3 : 0xf1f0ea); }
}
function simulate() {
  $('busy').hidden = false; $('busyMsg').textContent = 'Running consequence model…';
  setTimeout(() => {
    clearFX();
    const t0 = performance.now();
    R = runSimulation(L, { ignition: sel.value, heatModel: $('heat').value, blastEff: +$('blast').value });
    R.runMs = performance.now() - t0;
    R.tB = R.bleves.length ? R.bleves[0].t : Infinity;
    R.failT = Object.fromEntries(R.results.map(r => [r.id, r.t_fail_s]));
    R.res = Object.fromEntries(R.results.map(r => [r.id, r]));
    for (const f of R.fires) { if (f.kind === 'pool') fx.pools.push(new PoolFireFX(f, scene)); else fx.fbs.push(new FireballFX(f, scene)); }
    for (const b of R.bleves) fx.shocks.push(new ShockFX(b, scene));
    for (const fr of R.frags) fx.frags.push(new FragmentsFX(fr, M.spheres[fr.sphere], scene));
    fx.rings = buildRings(R.bleves, scene);
    $('time').max = Math.ceil(R.t_end);
    buildMarkers(); buildTables(); buildLog();
    t = 0; lastContour.t = -1; captionKey = ''; $('busy').hidden = true;
    history.replaceState(null, '', '#' + sel.value);
    setPlaying(true);
  }, 40);
}

// ------------------------------------------------------------------ timeline: speed, markers
const MAJOR = new Set(['ignition', 'jacket', 'psv', 'psv_cap', 'psv_overacc', 'wall', 'rupture', 'bleve', 'fireball', 'fragments', 'leak_fire', 'pool', 'liquid_full', 'model_limit', 'end', 'note']);
const isMajor = e => MAJOR.has(e.type) || (e.type === 'blast' && (e.Pb >= 0.1 || e.Pf >= 0.25));
function speedAt(tt) {
  const mode = $('speed').value; if (mode !== 'auto') return +mode;
  for (const b of R.bleves) if (tt > b.t - 4 && tt < b.t + b.fireball.dur + 12) return 1;
  for (const e of R.events) if (isMajor(e) && Math.abs(e.t - tt) < 25) return 12;
  return 150;
}
function buildMarkers() {
  const box = $('markers'); box.innerHTML = '';
  const seen = new Set();
  for (const e of R.events) {
    if (!isMajor(e) || e.type === 'note' || e.type === 'end') continue;
    const k = e.type + Math.round(e.t / 30); if (seen.has(k)) continue; seen.add(k);
    const d = document.createElement('button'); d.className = `mk ${e.type}`; d.style.left = `${100 * e.t / R.t_end}%`;
    d.title = `${fmtT(e.t)} ${e.text}`; d.setAttribute('aria-label', d.title); d.onclick = () => seek(Math.max(0, e.t - 3));
    box.appendChild(d);
  }
}
function seek(tt) { t = Math.max(0, Math.min(R.t_end, tt)); lastContour.t = -1; }
function setPlaying(p) { playing = p; $('play').textContent = p ? '❚❚ Pause' : '▶ Play'; $('play').setAttribute('aria-pressed', p); }

// ------------------------------------------------------------------ tables / log
function sampleAt(tt) {
  const S = R.series; let lo = 0, hi = S.length - 1; if (tt <= S[0].t) return S[0];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m].t <= tt) lo = m; else hi = m; } return S[lo];
}
function buildTables() {
  $('eqBody').innerHTML = R.equipment.map(e => `<tr><td>${esc(e.id)}</td><td class="n">${e.kPa}</td><td class="n">${e.q_kW}</td><td>${esc(e.state)}</td></tr>`).join('');
  $('runInfo').textContent = `Ignition ${R.ignition} · pool Ø ${R.poolD} m · heat model ${R.heatModel === 'api521' ? 'API 521 (wetted) + flame (unwetted)' : 'full engulfment'} · blast efficiency ${R.blastEff} · computed in ${(R.runMs / 1000).toFixed(1)} s`;
}
function updateStatus() {
  const smp = sampleAt(t);
  $('sphBody').innerHTML = R.sphereIds.map((id, i) => {
    const r = R.res[id], v = smp.s[i], failed = r.t_fail_s != null && t >= r.t_fail_s;
    let st = 'Intact', cls = 'ok';
    if (failed) { st = `Failed ${fmtMin(r.t_fail_s)}`; cls = 'bad'; }
    else if (r.t_psv_s != null && t >= r.t_psv_s && v && v[0] > 0.9 * L.design[r.service].PSV_set_barg) { st = 'PSV relieving'; cls = 'warn'; }
    else if (v && v[3] > L.design[r.service].T_op_C + 40) { st = 'Heating'; cls = 'warn'; }
    const cells = v && !failed ? [v[0].toFixed(1), v[3], (v[2] * 100).toFixed(0), (v[4] * 100).toFixed(0)] : ['–', '–', '–', '–'];
    return `<tr data-id="${id}" class="${cls}"><td><b>${id}</b></td><td>${st}</td>${cells.map(c => `<td class="n">${c}</td>`).join('')}<td class="n">${r.kPa_received}</td><td class="n">${(r.P_blast * 100).toFixed(0)}/${(r.P_frag * 100).toFixed(0)}</td></tr>`;
  }).join('');
}
function buildLog() {
  $('log').innerHTML = R.events.filter(isMajor).map(e => `<li><button data-t="${e.t}"><time>${fmtT(e.t)}</time> ${esc(e.text)}</button></li>`).join('');
  const fin = R.results.filter(r => r.t_fail_s != null).sort((a, b) => a.t_fail_s - b.t_fail_s);
  $('summary').innerHTML = `<p><b>${fin.length} of 8 spheres fail.</b> Order: ${fin.map(r => `${r.id} at ${fmtMin(r.t_fail_s)}`).join(' → ') || 'none'}.</p>
    <p>Initiating sphere ${R.ignition}: PSV lift ${fmtMin(R.res[R.ignition].t_psv_s)}, rupture ${fmtMin(R.res[R.ignition].t_fail_s)}, peak wall ${R.res[R.ignition].TwMax_C} °C.</p>`;
}
$('log').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { seek(+b.dataset.t - 2); setPlaying(false); } });
$('sphBody').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) selectObject(M.spheres[tr.dataset.id].userData.shell, true); });

// ------------------------------------------------------------------ selection
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(mouse, camera); const hit = ray.intersectObjects(M.pick, false).find(h => h.object.visible && h.object.userData.info);
  if (hit) selectObject(hit.object, false); else { $('info').innerHTML = '<p class="muted">Click any object to see its tag and source document.</p>'; if (selBox) { scene.remove(selBox); selBox = null; } }
});
function selectObject(mesh, focus) {
  const inf = mesh.userData.info; if (!inf) return;
  let top = mesh; while (top.parent && top.parent !== M.root) top = top.parent;
  if (selBox) scene.remove(selBox); selBox = new THREE.BoxHelper(top, 0x00e5ff); scene.add(selBox);
  const rows = Object.entries(inf).filter(([k, v]) => v != null && v !== '' && k !== 'label').map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`);
  let extra = '';
  const sph = SPH.find(s => s.id === inf.id);
  if (sph && R) {
    const d = L.design[sph.service], r = R.res[sph.id];
    extra = `<table class="kv">${[['Service', d.label], ['Operating', `${d.P_op_barg.toFixed(2)} barg / ${d.T_op_C} °C`], ['Design P / PSV set', `${d.DP_barg} / ${d.PSV_set_barg} barg`],
      ['Shell', `${d.t_nom_mm} mm ${d.material}`], ['Inventory', `${(d.m_total_kg / 1000).toFixed(0)} t (85 % fill)`], ['PSV', d.fire.config],
      ['Result', r.t_fail_s != null ? `fails ${fmtMin(r.t_fail_s)}: ${r.cause}` : 'survives'], ['Cozzani ttf (screening)', r.cozzani_ttf_s ? `${(r.cozzani_ttf_s / 60).toFixed(0)} min @ ${r.qmax_kW} kW/m²` : '–']]
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  }
  $('info').innerHTML = `<h3>${esc(inf.label)}</h3><table class="kv">${rows.join('')}</table>${extra}`;
  if (focus) { director = false; $('director').checked = false; const p = top.getWorldPosition(new THREE.Vector3()); if (sph) p.copy(V(sph.x, sph.y, sph.zc)); manual = { pos: p.clone().add(new THREE.Vector3(-45, 25, 45)), tgt: p, until: performance.now() + 2500 }; }
}

// ------------------------------------------------------------------ camera director (CSB style)
const C0 = new THREE.Vector3(0, 5, 0);
function shot(type, tt) {
  const s = SPH.find(x => x.id === R.ignition), S = V(s.x, s.y, 10);
  if (type === 'overview') { const a = -2.3 + tt * 0.00035; return { pos: new THREE.Vector3(Math.cos(a) * 300, 165, Math.sin(a) * 300), tgt: C0.clone() }; }
  if (type === 'plan') return { pos: new THREE.Vector3(0, 980, 260), tgt: new THREE.Vector3(0, 0, 0) };
  if (type === 'fire') { const a = -2.1 + tt * 0.0009; return { pos: S.clone().add(new THREE.Vector3(Math.cos(a) * 62, 22, Math.sin(a) * 62)), tgt: S.clone() }; }
  if (type === 'top') return { pos: S.clone().add(new THREE.Vector3(-38, 30, 34)), tgt: S.clone().add(new THREE.Vector3(0, 10, 0)) };
  if (type.startsWith('bleve')) { const b = R.bleves[+type.slice(5)]; const c = V(b.fireball.x, b.fireball.y, 12);
    return { pos: c.clone().add(new THREE.Vector3(-95, 45, 110)), tgt: c }; }
  if (type.startsWith('fb')) {
    const b = R.bleves[+type.slice(2)] || R.bleves[0]; if (!b) return shot('overview', tt);
    const fb = b.fireball, st = fireballState(fb, Math.max(tt, fb.t0 + 0.01)) || { zc: fb.H, r: fb.Dmax / 2 };
    const c = V(fb.x, fb.y, Math.max(st.zc * 0.8, 30)), d = fb.Dmax * 2.5;
    return { pos: c.clone().add(new THREE.Vector3(-d * 0.68, d * 0.12, d * 0.73)), tgt: c };
  }
  return shot('overview', tt);
}
function directorShot(tt) {
  for (let i = 0; i < R.bleves.length; i++) { const b = R.bleves[i]; if (i > 0 && b.t - R.bleves[i - 1].t < 5) continue;
    if (tt > b.t - 12 && tt < b.t + 1.2) return shot('bleve' + i, tt);
    if (tt >= b.t + 1.2 && tt < b.t + b.fireball.dur + 15) return shot('fb' + i, tt); }
  const r0 = R.res[R.ignition];
  if (tt < 40) return shot('overview', tt);
  if (tt < R.tB) { if (r0.t_psv_s != null && Math.abs(tt - r0.t_psv_s) < 60) return shot('top', tt); return shot('fire', tt); }
  return shot(tt < R.tB + 200 ? 'plan' : 'overview', tt);
}
controls.addEventListener('start', () => { director = false; $('director').checked = false; manual = null; });
document.querySelectorAll('[data-shot]').forEach(b => b.onclick = () => {
  director = false; $('director').checked = false; const ty = b.dataset.shot === 'fb' ? 'fb0' : b.dataset.shot; const s = shot(ty, t); manual = { ...s, until: performance.now() + 2500 }; });
$('director').onchange = e => { director = e.target.checked; manual = null; };

// ------------------------------------------------------------------ controls
$('play').onclick = () => { if (t >= R.t_end) seek(0); setPlaying(!playing); };
$('time').oninput = e => { seek(+e.target.value); };
['ignition', 'heat', 'blast'].forEach(id => $(id).onchange = simulate);
$('tags').onchange = e => stage.classList.toggle('hideTags', !e.target.checked);
$('dims').onchange = e => { M.dims.visible = e.target.checked; stage.classList.toggle('hideDims', !e.target.checked); };
$('contours').onchange = e => { contour.mesh.visible = e.target.checked; $('legend').hidden = !e.target.checked; lastContour.t = -1; };
$('rings').onchange = () => {};
$('legend').innerHTML = '<b>Heat flux at 2 m, kW/m²</b>' + FLUX_BANDS.map(([v, c, txt]) => `<div><i style="background:${c}"></i><b>≥ ${v}</b><span>${esc(txt)}</span></div>`).join('') +
  '<b class="mt">Overpressure rings</b>' + RING_KPA.map(([k, txt]) => `<div><i class="ln"></i><b>${k} kPa</b><span>${esc(txt)}</span></div>`).join('');
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); $('play').click(); } if (e.key === 'ArrowRight') seek(t + 60); if (e.key === 'ArrowLeft') seek(t - 60); });
stage.classList.add('hideDims');

// ------------------------------------------------------------------ per-frame update
function phase(tt) {
  if (tt >= R.tB) { const lastB = R.bleves[R.bleves.length - 1]; return tt < lastB.t + 40 ? (R.bleves.filter(b => b.t <= tt).length > 1 ? 'Domino escalation' : 'BLEVE · fireball · blast') : 'Escalation / burn-out'; }
  const r0 = R.res[R.ignition];
  if (r0.t_psv_s != null && tt >= r0.t_psv_s) return 'Pool fire · PSV relieving';
  if (r0.t_jacket_s != null && tt >= r0.t_jacket_s) return 'Pool fire · insulation lost';
  return 'Pool fire · heat-up';
}
function updateSpheres(tt) {
  const smp = sampleAt(tt);
  R.sphereIds.forEach((id, i) => {
    const g = M.spheres[id], u = g.userData, r = R.res[id], failed = r.t_fail_s != null && tt >= r.t_fail_s, v = smp.s[i];
    for (const c of g.children) if (c !== u.legs) c.visible = !failed;
    if (failed) { const k = Math.min(1, (tt - r.t_fail_s) / 2); u.legs.rotation.z = 0.35 * k * (id.charCodeAt(1) % 2 ? 1 : -1); u.legs.position.y = -2 * k; return; }
    u.legs.rotation.z = 0; u.legs.position.y = 0;
    if (!v) return;
    const [P, Tl, lev, Tw, util] = v;
    const jacketGone = r.t_jacket_s != null && tt >= r.t_jacket_s;
    u.shell.material.color.set(u.unit.insulated && !jacketGone ? 0xc9ced3 : (Tw > 200 ? 0x6b5a4c : u.unit.insulated ? 0x7c7468 : 0xf1f0ea));
    const hv = 2 * u.unit.r * (1 - lev), th = Math.acos(Math.max(-1, Math.min(1, 1 - hv / u.unit.r)));
    if (Math.abs((u.capTh || 0) - th) > 0.02) { u.cap.geometry.dispose(); u.cap.geometry = new THREE.SphereGeometry(u.rOut + 0.05, 48, 12, 0, Math.PI * 2, 0, Math.max(th, 0.05)); u.capTh = th; }
    const glow = Math.max(0, Math.min(1, (Tw - 280) / 420));
    u.cap.material.opacity = 0.85 * glow; u.cap.material.color.setRGB(1, 0.25 + 0.5 * glow, 0.08 + 0.3 * glow * glow);
    g.scale.setScalar(1 + 0.02 * Math.max(0, util - 0.75) / 0.25);
  });
}
function updateCaption(tt) {
  const raw = R.events.filter(e => isMajor(e) && e.t <= tt && tt - e.t < Math.max(25, 6 * speedAt(tt)));
  const merged = []; for (const e of raw) { const m = merged.find(x => x.type === e.type && Math.abs(x.t - e.t) < 2 && e.type !== 'blast');
    if (m) { m.also.push(e.sphere); } else merged.push({ ...e, also: [] }); }
  const recent = merged.slice(-3).map(e => e.also.length ? { ...e, text: e.text + ` Same for ${e.also.join(', ')}.` } : e);
  const key = recent.map(e => e.t + e.type + e.sphere).join('|'); if (key === captionKey) return; captionKey = key;
  $('caption').innerHTML = recent.map(e => `<p><time>${fmtT(e.t)}</time>${esc(e.text)}</p>`).join('');
  $('caption').hidden = !$('captions').checked || !recent.length;
}
let prevWall = performance.now(), lastUi = 0;
function frame(now) {
  const dtw = Math.min(0.1, (now - prevWall) / 1000); prevWall = now;
  if (R) {
    if (playing) { t += dtw * speedAt(t); if (t >= R.t_end) { t = R.t_end; setPlaying(false); } }
    const clock = now / 1000;
    updateSpheres(t);
    const camH = renderer.domElement.clientHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
    fx.pools.forEach(f => f.update(t, clock, camH)); fx.fbs.forEach(f => f.update(t, clock)); fx.shocks.forEach(f => f.update(t));
    fx.frags.forEach(f => f.update(t, $('rings').checked || $('contours').checked));
    if (fx.rings) { const on = $('rings').checked; fx.rings.visible = on;
      fx.rings.children.forEach(c => { const v = on && t >= c.userData.t; c.visible = v; c.children.forEach(k => k.visible = v); }); }
    if (contour.mesh.visible && (Math.abs(t - lastContour.t) > (playing ? 2 * speedAt(t) : 0.5)) && now - lastContour.wall > 250) {
      contour.draw(fluxField(L, R.fires, t, { n: 96, half: 220 })); lastContour = { t, wall: now }; }
    const want = director ? directorShot(t) : (manual && now < manual.until ? manual : null);
    if (want) { const k = 1 - Math.exp(-dtw / (director ? 0.9 : 0.45)); camera.position.lerp(want.pos, k); controls.target.lerp(want.tgt, k); }
    if (now - lastUi > 150) {
      lastUi = now; $('clock').textContent = fmtT(t); $('phase').textContent = phase(t); $('time').value = Math.round(t);
      $('rate').textContent = `${speedAt(t)}×`; updateStatus(); updateCaption(t);
    }
    bloom.strength = fx.fbs.some(f => f.mesh.visible) ? 0.35 : 0.45;
    stage.classList.toggle('far', camera.position.distanceTo(controls.target) > 520);
  }
  controls.update(); composer.render(); labelR.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
simulate();
