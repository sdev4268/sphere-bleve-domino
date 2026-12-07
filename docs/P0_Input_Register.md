# PHASE 0 — INPUT REGISTER
Project: 8-sphere storage area. Fire → BLEVE → domino consequence model and 3D viewer
Rev P0-A, 2026-12-07. Status: **for client confirmation. No Stage A work has started.**

Working method: the plant-3d-builder skill (one layout JSON is the single source of truth; confidence is tagged high/med/low; stop at review gates).

Note: this public copy uses generic equipment tags. Client document numbers, project names and tag numbers have been removed.

---

## 0.1 Source catalogue

| Src ID | File | What it shows | Used for |
|---|---|---|---|
| S1 | `bullet distance.png` (1920×1080 Google Earth Pro screen capture) | Near-vertical satellite view of 8 spheres in 2 rows of 4, with a Ruler line along the road between the rows | Master image for plan positions, scale and orientation |
| D1 | IMG_3812 / IMG_3813 | Client design-basis table "A. Operating condition for storages (tank, sphere, mounded bullets and vessels)" | Tags, capacity, diameter, operating P and T |
| D2 | IMG_3814 | Plot plan extract: two sphere dykes, labelled dimensions, "SPHERES 120.5×46 UNIT" | Dyke size, sphere pitch, setbacks |
| D3 | IMG_3815 | Section "A-A" (sphere elevation, stair, dyke edge) plus a road and drain section | Elevations, platform levels, dyke and curb levels |
| D4 | IMG_3816 / IMG_3817 | "View V1 (from tank to sleeper area)", "View V3" (blowdown KOD and vaporizer/superheater), Section A-A repeated | Bottom outlet line, ROV, sleeper, blowdown equipment |
| D5 | IMG_3819 | Section "B-B" (row of spheres to the pump area and road), marked "DO NOT SCALE" | Sphere pitch, pump-area and road-corridor widths, tags |

Skill references read: SKILL.md, reading_inputs.md, layout_schema.md, oil_gas_refinery.md (sphere/spacing sections), spacing_rules.json.

---

## 0.2 Scale and orientation of the satellite image (S1)

| Item | Value | How it was obtained |
|---|---|---|
| Ruler line, image pixels | (555, 613) → (1223.5, 605.5) = **668.5 px** | Picked on a 10-px grid (zoomed 2×) |
| Ruler length | 149.343 m map, 149.361 m ground (Google Earth Ruler panel) | Read off S1 |
| **Scale** | **0.2234 m/px** (4.476 px/m) | 149.343 / 668.5 |
| Ruler heading | 90.38° true (from the panel); the line runs 0.64° above image horizontal | |
| Screen-up heading | ≈ 1.0° east of true north, so **screen-up ≈ true north (±1°)** | 90.38 − (90 − 0.64) |
| Independent check 1 | Sphere centre pitch measured on S1 = 27.9 m (north row: 3 of 3 gaps; south row: 2 of 3 gaps) | Drawing D2/D5 says **28.0 m**. Agrees within 0.4%. |
| Independent check 2 | A 17.5 m circle (78.3 px) overlaid at each pick matches the visible sphere outline | See `P0_satellite_picks.png` |
| Limitation | S1 is a screen capture of the 3D mesh, not an orthophoto. Sphere tops lean, and the image date and time are not shown. | Plan positions are taken from the drawings; S1 is used for row separation and to confirm everything else |

---

## 0.3 Dimensions read from the images

z = 0 is set at **EL 100.000** (paved level / top of sleeper, D5). Confidence: H = read from a drawing or datasheet, or measured on S1 and confirmed; M = measured with a known error; L = typical value.

### Spheres
| # | Item | Value | Source | Conf. |
|---|---|---|---|---|
| 1 | Number of spheres | 8 (2 rows × 4) | S1 | H |
| 2 | Nominal capacity | 2800 m³ each | D1 | H |
| 3 | Diameter | 17.5 m (π/6·17.5³ = 2806 m³, consistent with 2800) | D1; S1 overlay agrees | H |
| 4 | Centre (equator) elevation | EL 114.850 → z = 14.85 m | D3 | H |
| 5 | Bottom of sphere | EL 106.100 (= 114.85 − 8.75, which checks) | D4 "from LD of vessel EL 106.100" | H |
| 6 | Top of sphere | EL 123.60 → z = 23.6 m | derived | H |
| 7 | Number of legs | 10 (6 columns show in each elevation, which fits 10 legs, not 12) | D3, D5 | M |
| 8 | Stair landings | PL EL 104.647 / 108.847 / 113.847 / 118.847, plus a top platform on the crown | D3 | H |
| 9 | Stair foot from sphere CL | 26.25 m horizontally (straight-flight stair rising to the crown) | D3 | H |
| 10 | Top platform | Rectangular platform with handrail on the crown (size not dimensioned) | D3, D5 | L |

### Layout (from plot plan D2, confirmed on S1)
| # | Item | Value | Source | Conf. |
|---|---|---|---|---|
| 11 | Each sphere unit (dyke/curb) | **120.5 m × 46 m** | D2 label "120.5×46" | H |
| 12 | Along the row | 18.25 + 28 + 28 + 28 + 18.25 = 120.5 m | D2 | H |
| 13 | Across the row | 10 + 18 + 18 = 46 m. Sphere CL is 28 m from one long edge and 18 m from the other | D2 | H |
| 14 | Sphere pitch (centre to centre) | **28.0 m**, so the shell-to-shell gap is 10.5 m | D2, D5; S1 gives 27.9 m | H |
| 15 | Row-to-row CL separation | **90.5 m** (405 px) | S1; lean is the same for both rows to first order | M |
| 16 | Strip outside the 18 m side | Hatched pipe/sleeper strip inside a 25 m zone | D2 | M |
| 17 | Roads | 7.5 m wide roads around the units; road CL E-4699.50, road EL 101.100 | D2, D3 | H |
| 18 | Central corridor between rows | E-W road plus a multi-tier pipe rack, about 9 m wide on S1 | S1, D2 (cross-hatched rack) | M |
| 19 | East-side N-S pipe rack | Running along the east edge of both units | S1 | M |
| 20 | End zone past the last sphere | 17.75 m to the sleeper edge, then a pump area 21.0 m wide (3.5/4.0/4.0/6.0/3.5), then a road corridor 25.0 m (6.0/8.0/2.9 storm-water drain/8.1) | D5 | H |

### Containment and drainage (D3)
| # | Item | Value | Conf. |
|---|---|---|---|
| 21 | RCC pavement inside the unit | EL 99.60, slope 1:100 to the edge | H |
| 22 | Curb wall top | EL 100.05 ("0.60 MAX" above the inside paving), so this is a **low curb plus a sloped floor, not a full-height dyke** | H |
| 23 | Shallow sump | EL 99.45 (high point), at the curb, 5.0 m strip | H |
| 24 | Outside grade | EL 99.75 / GR EL 99.60; road and berm EL 101.10 | H |

### Piping and equipment (D4, D5)
| # | Item | Value | Conf. |
|---|---|---|---|
| 25 | Bottom outlet line | 10" NB from the bottom (EL 106.10), drops at 15°, runs 2.545 + 2.155 m out, vertical legs 9.5 / 7.5 m, sloped run 9.835 m, onto the sleeper | H |
| 26 | Isolation | ROV-101 on the outlet line near the sleeper (dims 1.5 / 2.5 m), TI-101 next to it | H |
| 27 | Sleeper | Top EL 100.000, width 5.0 m (0.2 + 1.14 future + 2.595 + 1.065); 10" line 1.4 m from the edge; about 9 lines of 2"–10" shown | H |
| 28 | Pump | P-E01B (series P-E01) in the pump area; suction and discharge CLs marked | H (tag), L (size) |
| 29 | Blowdown | V-BD01 blowdown KO drum (platform EL 103.30 / 107.00), E-BD01A blowdown vaporizer (CL EL 101.26), E-BD01B blowdown superheater (CL EL 102.45). Dims 1.65 / 4.30 / 1.65 / 7.325 m | H |

### Operating data printed in D1
| Tag | Service | No. | Vol m³ | D m | Op. P | Op. T |
|---|---|---|---|---|---|---|
| TK-E3 | Off-spec ethylene sphere | 1 | 2800 | 17.5 | 16.4 kg/cm²g | printed "34.5" (see conflict C2) |
| TK-xx A/B | C4 mix spheres | 2 | 2800 | 17.5 | 1.2–4.0 kg/cm²g | 15–43 °C |
| TK-yy A/B/C/D | Hydrogenated C4 / butadiene spheres | 4 | 2800 | 17.5 | 1.2–4.0 kg/cm²g | 7–43 °C |

---

## 0.4 Which sphere is which (proposed)

The plot plan is rotated about 90° from true north. The evidence: the 18 m side carries the manifold/sleeper strip, and on S1 that strip is on the north side of the north row (21 m from the sphere CLs). The pump area sits at the east end on S1 and past the future sphere on D5. On that basis, **drawing-up = true west**:

| Row on S1 | Drawing | Tags, west → east | Proposed service (your brief: 4 ethylene + 4 LPG) |
|---|---|---|---|
| **South row** | Left dyke ("C4-MIX / OFF-SPEC ETHYLENE") | TK-E1, TK-E2, TK-E3, *Future* (built, as S1 shows) | **Ethylene E1–E4**, refrigerated at −30 °C |
| **North row** | Right dyke ("BUTADIENE") | TK-L1, B, C, D (order assumed) | **LPG L1–L4**, ambient temperature |

Default ignition sphere: **the east end of the south row** (TK-"Future"/E4). It is on the edge of the group, beside the pump area, and next to the rack. This can be changed in the viewer.

---

## 0.5 Conflicts: your data vs the images (your data governs, flagged)

| ID | Conflict | Resolution proposed |
|---|---|---|
| **C1** | D1 lists **1** ethylene sphere, 2 C4-mix and 4 butadiene, and one slot is shown as "future". Your brief says **4 ethylene + 4 LPG**. | Your brief governs: the south row becomes ethylene (×4) and the north row LPG (×4). Tags in this public copy are generic (TK-E1…E4, TK-L1…L4); client tag numbers are not reproduced. |
| **C2** | D1 prints the ethylene op. temp as "34.5" with no minus sign. Ethylene's critical temperature is +9.2 °C, so it cannot be stored as liquid at +34.5 °C. Its Tsat at 16.4 kg/cm²g is **−34.4 °C** (CoolProp), so the printed value must be −34.5 °C. | Read as −34.5 °C at 16.4 kg/cm²g, saturated. |
| **C3** | Your op. temperature of **−30 °C** gives Psat = **19.37 bar a = 18.35 barg = 18.71 kg/cm²g**. That is 2.3 kg/cm² **above** the 16.4 kg/cm²g in D1. | −30 °C / 18.35 barg is used. Design pressure is set from it in A1, and I flag that the existing PSV set point and design pressure (not supplied) may be below this. |
| **C4** | D1's LPG service is C4 (1.2–4.0 kg/cm²g at 43 °C). Commercial LPG with a lot of propane would be about 13.9 kg/cm²g at 43 °C. | Composition is needed from you (Q3). Default if no answer: the D1 C4 basis, modelled as n-butane/i-butane/butadiene. |
| C5 | Section A-A gives 5.0 + 26.25 m (curb to sphere CL) and 17.5 m on the other side. Plan D2 gives 28 m / 18 m. | Plan D2 is used (it is the layout drawing). A-A is probably the dyke cross-section including the sump strip. |
| C6 | End distance: D5 gives 17.75 m to the sleeper; D2 gives 18.25 m to the unit edge. | Both kept: the 0.5 m is the curb/sleeper offset. |
| C7 | S1 row separation is 90.5 m. Scaling the perspective photo D2 gives about 97 m ("do not scale"). | S1 value of 90.5 m used, confidence M. |

---

## 0.6 Open items: please answer or accept the default

| Q | Question | Default if not answered |
|---|---|---|
| Q1 | Is the service allocation in 0.4 right (south row = ethylene, north row = LPG)? | As in 0.4 |
| Q2 | Ethylene: operating pressure, design pressure, PSV set pressure, fill level | 18.35 barg op (Psat at −30 °C); design pressure is derived in A1 (Psat at the design-max temperature + margin); fill 85% |
| Q3 | LPG composition and operating P/T | D1 C4 basis: 1.2–4.0 kg/cm²g, 7–43 °C. Alternative: commercial LPG 40% propane / 60% butane |
| Q4 | Inventory per sphere (m³ or t) | 85% of 2800 m³ liquid. Ethylene ≈ 2380 m³ × 439 kg/m³ (sat. liquid at −30 °C) ≈ 1,045 t. C4 at ~567 kg/m³ (n-butane, 30 °C) ≈ 1,350 t. Exact values go in A1. |
| Q5 | Shell material and thickness, insulation type and thickness on the ethylene spheres | Shell: low-temperature carbon steel (e.g. SA-537 Cl.1 or SA-516-70 with impact testing), thickness calculated in A2. Insulation: PUF/PIR with a metal jacket (combustible core), so it is treated as lost under fire (A5). |
| Q6 | Leg fireproofing, water-spray design rate, ROV/EIV positions | Fireproofed legs; spray at the code rate (looked up in A1). Spray is FAILED in the scenario. |
| Q7 | Pump tags and count (only P-E01B is visible) and pipe-rack tiers | 2 pumps per row (A/B) on 1.5 × 3 m bases; 2-tier rack at 6 m / 8 m, about 9 m wide |
| Q8 | Plant north arrow / grid angle (D2 has none visible) | Work in true north from S1; plant grid rotation recorded as 90° |
| Q9 | Pool-fire source: spill size and fuel | Spill from the bottom outlet flange / ROV-101, liquid of the ignited sphere's own service, pool limited by the curbed, sloped unit floor and the sump |
| Q10 | Weather for transmissivity and blast | 30 °C, 50% RH, 2 m/s wind from the prevailing direction (to be confirmed) |
| Q11 | Default ignition sphere | East end of the south row |

---

## 0.7 Planned treatment of codes (applies from Stage A)

- Every clause value will be **looked up with web search and cited**. Anything not confirmed from a source will be marked **"UNVERIFIED, confirm against the standard"**. No clause values are entered in Phase 0.
- Ethylene is outside OISD-144 and API 2510 (LPG). The plan is to use **OISD-118** (layout), **API 620 Annex R / API 625** and **NFPA 59A / EN 1473** as references for refrigerated liquefied gas, and **API 521 §4.4.13** for the fire case. The final choice will be justified in A1.

## 0.8 Boundaries
The model covers process equipment, layout and consequence physics only. Security features (fences, gates, guard posts, access routes) are not mapped or annotated, and the results are a consequence study, not a vulnerability ranking.

## 0.9 Files from this phase
- `Phase0_Input_Register.md` (this file)
- `P0_satellite_picks.png`: S1 crop with the calibration line (cyan) and 17.5 m circles at the 8 picked centres (magenta)
