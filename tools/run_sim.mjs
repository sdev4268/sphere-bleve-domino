// Runs the simulation in Node for every ignition sphere and writes results/*.json
// usage: node tools/run_sim.mjs [sphereId]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runSimulation } from '../web/sim.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const L = JSON.parse(fs.readFileSync(path.join(root, 'web/layout.json'), 'utf8'));
const ids = process.argv[2] ? [process.argv[2]] : L.units.filter(u => u.type === 'sphere').map(u => u.id);
const summary = {};
for (const id of ids) {
  const t0 = Date.now();
  const r = runSimulation(L, { ignition: id });
  const ms = Date.now() - t0;
  fs.writeFileSync(path.join(root, `results/timeline_${id}.json`), JSON.stringify({ ignition: id, events: r.events, results: r.results, equipment: r.equipment, bleves: r.bleves.map(b => ({ ...b, fireball: { ...b.fireball } })) }, null, 1));
  summary[id] = r.results.filter(x => x.t_fail_s != null).map(x => `${x.id}@${(x.t_fail_s / 60).toFixed(1)}min`);
  console.log(`\n=== ignition ${id}  (${ms} ms, end ${(r.t_end / 60).toFixed(1)} min)`);
  for (const e of r.events) console.log(`${(e.t / 60).toFixed(2).padStart(7)} min  ${e.type.padEnd(12)} ${e.text}`);
  console.table(r.results.map(x => ({ id: x.id, role: x.role, psv: x.t_psv_s && (x.t_psv_s / 60).toFixed(1), fail: x.t_fail_s && (x.t_fail_s / 60).toFixed(2), Tw: x.TwMax_C, kPa: x.kPa_received, Pb: x.P_blast, Pf: x.P_frag, q: x.qmax_kW, ttf: x.cozzani_ttf_s })));
}
fs.writeFileSync(path.join(root, 'results/summary.json'), JSON.stringify(summary, null, 1));
console.log(summary);

// sensitivity on the default case
if (!process.argv[2]) {
  const sens = {};
  for (const [k, o] of Object.entries({ base: {}, engulf: { heatModel: 'engulf' }, blast_conservative: { blastEff: 1.0 }, pool_30m: { poolD: 30 } })) {
    const r = runSimulation(L, { ignition: L.scenario.default_ignition, ...o });
    sens[k] = { opts: o, results: r.results.map(x => ({ id: x.id, t_psv_s: x.t_psv_s, t_fail_s: x.t_fail_s, cause: x.cause, TwMax_C: x.TwMax_C, Pmax_barg: x.Pmax_barg, kPa: x.kPa_received })),
      bleves: r.bleves.map(b => ({ sphere: b.sphere, t: b.t, E_GJ: b.E / 1e9, W_TNT: b.W_TNT })), events: r.events.filter(e => ['psv_cap', 'psv_overacc', 'liquid_full', 'model_limit'].includes(e.type)).map(e => ({ t: e.t, type: e.type, sphere: e.sphere })) };
  }
  fs.writeFileSync(path.join(root, 'results/sensitivity.json'), JSON.stringify(sens, null, 1));
  for (const [k, v] of Object.entries(sens)) console.log(k, v.results.filter(x => x.t_fail_s != null).map(x => `${x.id}@${(x.t_fail_s / 60).toFixed(1)}`).join(' '), v.events.map(e => e.type + '@' + (e.t / 60).toFixed(1)).join(' '));
}
