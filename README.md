# 8-Sphere Storage: Pool Fire → BLEVE → Domino Consequence Model

A dimensionally based 3D model of 8 storage spheres (4 semi-refrigerated ethylene at −30 °C, 4 ambient C4 LPG) with an engineering-correlation simulation of a pool fire under one sphere escalating to a BLEVE, fireball, blast and fragments, and the domino effect on the other 7 spheres, pipe racks and pumps. It is shown in a CSB-style browser viewer.

> Screening-level consequence model (engineering correlations, not CFD). Values marked **UNVERIFIED** in the documents were not available from the official standard texts during this work and must be confirmed before any design or QRA use.

## Online viewer

https://sdev4268.github.io/sphere-bleve-domino/ (GitHub Pages: Settings → Pages → Deploy from branch `main`, folder `/ (root)`).

## Run it (no build step)

**Option 1: double-click.** Open `dist/standalone.html` in Chrome, Edge or Firefox. It is a single file, works offline, and has everything embedded.

**Option 2: local server** (to edit the source):

```bash
cd web
```

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 . Add `#L2` (any sphere id) to the URL to start with a different ignition sphere.

**Controls:** Space = play/pause, ← → = ±60 s, click any object for its tag and source document.

## Regenerate everything

```bash
pip install CoolProp markdown
```

```bash
python3 tools/engineering.py   # properties, design calcs → web/layout.json, results/design_calcs.json
```

```bash
node tools/run_sim.mjs         # all 8 ignition cases + sensitivity → results/*.json
```

```bash
python3 tools/make_docs.py && python3 tools/make_drawings.py && python3 tools/docs_html.py   # Stage A documents → docs/*.md, web/docs.html
```

```bash
python3 tools/bundle.py        # single-file viewer → dist/standalone.html
```

Requires Python 3.10+ and Node 18+.

## Folder structure

```
docs/                 Stage A documents (Markdown)
  P0_Input_Register.md                         Phase 0: sources, scale, dimensions, conflicts
  A1_SBS-DB-001_Design_Basis.md                codes, properties, P/T derivation, assumptions register
  A2_SBS-DS-101-108_Sphere_Data_Sheets.md      one data sheet per sphere
  A3_SBS-PP-001_Plot_Plan_Compliance.md        coordinates + OISD-144 / API 2510 checklist
  A4_SBS-PES-001_Piping_Equipment_Schedule.md  line list, racks, ROVs, equipment
  A5_SBS-CCB-001_Consequence_Basis_Results.md  methods, equations, timelines, results, sensitivity
  drawings/           SBS-DWG-001 plot plan, SBS-DWG-002 sphere GA, SBS-DWG-003 consequence map (SVG)
web/                  viewer source (served as-is)
  index.html          UI
  layout.json         THE single layout file (all geometry, design data, scenario); every unit has doc/source/confidence
  model.js            parametric Three.js builder (Stage B)
  sim.js              simulation engine (Stage C), also runs in Node
  fx.js               GPU fire, fireball, shock, fragments, contours, rings
  viewer.js           timeline playback, director camera, tables (Stage D)
  docs.html           Stage A documents rendered for the browser
  vendor/three/       three.js r160 (MIT) vendored for offline use
results/              design_calcs.json, timeline_<sphere>.json, summary.json, sensitivity.json
tools/                engineering.py, run_sim.mjs, make_docs.py, make_drawings.py, docs_html.py, bundle.py
dist/                 standalone.html (+ docs.html)
```

## Headline results (ignition E4, API 521 heat input, spray failed, PSV working)

| Time | Event |
|---|---|
| 4.9 min | E4 PUF/aluminium jacket lost (not fire-rated) |
| 26.9 min | E4 PSV lifts at 22.0 barg |
| 52.1 min | E4 vapour-space wall at 616 °C ruptures → BLEVE 62.7 GJ (13.4 t TNT-eq), fireball 584 m / 26 s |
| 52.1 min | E1–E3 fail from blast and fragments (28–84 m, 62–248 kPa) |
| 52.6 min | L1–L4 bottom-piping leaks → pool fires |
| ≈ 80.5 min | L1–L4 fail thermally → second BLEVE series |

Full tables, the other 7 ignition cases and the sensitivity cases are in A5.

## Inputs not in this repository

The satellite capture and the photographs of the engineering drawings used in Phase 0 are third-party or client material. They are referenced by source ID (S1, D1–D5) and are not redistributed.
