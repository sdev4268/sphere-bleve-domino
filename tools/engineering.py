#!/usr/bin/env python3
"""
Stage A/B engineering calculations for the 8-sphere storage area.

Reads nothing but the constants below (each traced to Phase 0 sources D1-D5, S1
or to a numbered assumption A-xx), uses CoolProp for fluid properties, and writes:
  web/layout.json          single source of truth for the 3D model and simulator
  results/design_calcs.json numbers used by the A1-A5 documents
Run:  python3 tools/engineering.py
"""
import json, math, os
import CoolProp.CoolProp as CP

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
G, PATM = 9.80665, 101325.0
KGCM2 = 98066.5

# ---------------------------------------------------------------- site / ambient
AMB = dict(T_C=30.0, RH=0.50, wind_ms=2.0, P_Pa=PATM)                 # A-20, A-21
AMB["Pw_Pa"] = AMB["RH"] * CP.PropsSI("P", "T", AMB["T_C"] + 273.15, "Q", 0, "Water")

# ---------------------------------------------------------------- fluids
FLUIDS = {
    "ethylene": dict(cp="Ethylene", label="Ethylene, semi-refrigerated", M=28.054,
                     T_op_C=-30.0,            # client data
                     LHV=47.2e6,              # A-07
                     m_burn=0.10,             # A-08 pool burning rate kg/m2s
                     DP_barg=22.0, PSV_set_barg=22.0,                  # derived (A1 s.4)
                     DT_min_C=-46.0, DT_max_C=50.0,
                     material="SA-537 Cl.1 (normalised), impact tested at -46 C",
                     Sy=345e6, Su=485e6, S_allow=138e6, CA_mm=1.5,
                     T_grid=(-60.0, 8.0)),
    "lpg": dict(cp="1-Butene", label="C4 LPG (1-butene surrogate)", M=56.106,
                T_op_C=30.0,                  # ambient, A-02
                LHV=45.3e6,                   # A-07
                m_burn=0.078,                 # A-08
                DP_barg=7.0, PSV_set_barg=7.0,
                DT_min_C=-10.0, DT_max_C=65.0,
                material="SA-516 Gr.70 (normalised)",
                Sy=260e6, Su=485e6, S_allow=138e6, CA_mm=3.0,
                T_grid=(-10.0, 140.0)),
}

R_IN = 8.75          # m, D1 17.5 m
FILL = 0.85          # A-05
D_SPH = 2 * R_IN
V_SPH = math.pi / 6 * D_SPH ** 3


def psat(f, T_C):
    return CP.PropsSI("P", "T", T_C + 273.15, "Q", 0, f)


def tsat(f, P):
    return CP.PropsSI("T", "P", P, "Q", 0, f) - 273.15


def prop_table(fl):
    f = fl["cp"]
    lo, hi = fl["T_grid"]
    rows = []
    T = lo
    while T <= hi + 1e-9:
        TK = T + 273.15
        r = [T, CP.PropsSI("P", "T", TK, "Q", 0, f)]
        for q in (0, 1):
            r += [CP.PropsSI("D", "T", TK, "Q", q, f)]
        for q in (0, 1):
            r += [CP.PropsSI("H", "T", TK, "Q", q, f)]
        for q in (0, 1):
            r += [CP.PropsSI("S", "T", TK, "Q", q, f)]
        for q in (0, 1):
            r += [CP.PropsSI("U", "T", TK, "Q", q, f)]
        r += [CP.PropsSI("C", "T", TK, "Q", 0, f)]
        rows.append([round(x, 6) if abs(x) < 1e3 else round(x, 2) for x in r])
        T += 1.0
    Tb = tsat(f, PATM)
    TbK = Tb + 273.15
    atm = dict(Tb_C=Tb,
               hl=CP.PropsSI("H", "T", TbK, "Q", 0, f), hv=CP.PropsSI("H", "T", TbK, "Q", 1, f),
               sl=CP.PropsSI("S", "T", TbK, "Q", 0, f), sv=CP.PropsSI("S", "T", TbK, "Q", 1, f),
               ul=CP.PropsSI("U", "T", TbK, "Q", 0, f), uv=CP.PropsSI("U", "T", TbK, "Q", 1, f),
               rhov=CP.PropsSI("D", "T", TbK, "Q", 1, f))
    return dict(cols=["T_C", "P_Pa", "rho_l", "rho_v", "h_l", "h_v", "s_l", "s_v", "u_l", "u_v", "cp_l"],
                rows=rows, atm=atm, Tc_C=CP.PropsSI("Tcrit", f) - 273.15)


# API 526 effective orifice areas, mm2 (UNVERIFIED: confirm against API 526)
ORIFICES = [("D", 71), ("E", 126), ("F", 198), ("G", 325), ("H", 506), ("J", 830), ("K", 1186),
            ("L", 1841), ("M", 2323), ("N", 2800), ("P", 4116), ("Q", 7129), ("R", 10323), ("T", 16774)]


def design(key):
    fl = FLUIDS[key]
    f = fl["cp"]
    out = dict(service=key, label=fl["label"])
    Top = fl["T_op_C"]
    P_op = psat(f, Top)
    out["T_op_C"] = Top
    out["P_op_barg"] = (P_op - PATM) / 1e5
    out["P_op_kgcm2g"] = (P_op - PATM) / KGCM2
    rho_l = CP.PropsSI("D", "T", Top + 273.15, "Q", 0, f)
    rho_v = CP.PropsSI("D", "T", Top + 273.15, "Q", 1, f)
    out.update(rho_l=rho_l, rho_v=rho_v)
    Vl = FILL * V_SPH
    out["V_sphere_m3"] = V_SPH
    out["V_liquid_m3"] = Vl
    out["m_liquid_kg"] = Vl * rho_l
    out["m_vapour_kg"] = (V_SPH - Vl) * rho_v
    out["m_total_kg"] = out["m_liquid_kg"] + out["m_vapour_kg"]
    # design pressure & temperature
    out["DP_barg"] = fl["DP_barg"]
    out["PSV_set_barg"] = fl["PSV_set_barg"]
    out["DP_over_op"] = fl["DP_barg"] / out["P_op_barg"]
    out["Tsat_at_DP_C"] = tsat(f, fl["DP_barg"] * 1e5 + PATM)
    out["Psat_55C_barg"] = (psat(f, 55.0) - PATM) / 1e5 if key == "lpg" else None
    out["DT_min_C"], out["DT_max_C"] = fl["DT_min_C"], fl["DT_max_C"]
    out["T_atm_boil_C"] = tsat(f, PATM)
    # shell thickness, ASME VIII-1 UG-27(d) sphere: t = PR/(2SE-0.2P)
    rho_des = CP.PropsSI("D", "T", max(fl["DT_min_C"], fl["T_grid"][0]) + 273.15, "Q", 0, f)
    P_stat = rho_des * G * D_SPH
    P_calc = fl["DP_barg"] * 1e5 + P_stat
    E = 1.0
    t_req = P_calc * R_IN * 1000 / (2 * fl["S_allow"] * E - 0.2 * P_calc)
    t_nom = 2 * math.ceil((t_req + fl["CA_mm"]) / 2.0)
    out.update(material=fl["material"], S_allow_MPa=fl["S_allow"] / 1e6, Sy_MPa=fl["Sy"] / 1e6,
               Su_MPa=fl["Su"] / 1e6, E_joint=E, CA_mm=fl["CA_mm"], P_static_bar=P_stat / 1e5,
               P_calc_barg=P_calc / 1e5, t_req_mm=t_req, t_nom_mm=t_nom,
               t_corr_mm=t_nom - fl["CA_mm"])
    A_shell = 4 * math.pi * (R_IN + t_nom / 2000) ** 2
    out["A_shell_m2"] = A_shell
    out["m_shell_kg"] = A_shell * t_nom / 1000 * 7850
    out["hydrotest_bar"] = 1.3 * fl["DP_barg"]     # UG-99(b), UNVERIFIED factor (1.3 x MAWP x stress ratio)
    # ---------------- fire case: API 521 sec 4.4.13, no adequate drainage / fire fighting
    A_wet = 2 * math.pi * R_IN ** 2     # lower hemisphere: equator (15.25 m above paving) governs over 7.6 m
    F_env = 1.0                          # PUF / Al jacket is not a fire-rated insulation -> no credit
    Q_kW = 71.0 * F_env * A_wet ** 0.82
    Q_kW_drain = 43.2 * F_env * A_wet ** 0.82
    P_rel = fl["PSV_set_barg"] * 1.21 * 1e5 + PATM   # 21 % fire accumulation
    T_rel = tsat(f, P_rel)
    TK = T_rel + 273.15
    lam = CP.PropsSI("H", "P", P_rel, "Q", 1, f) - CP.PropsSI("H", "P", P_rel, "Q", 0, f)
    Z = CP.PropsSI("Z", "P", P_rel, "Q", 1, f)
    cp0 = CP.PropsSI("Cp0mass", "T", TK, "P", PATM, f)          # ideal-gas k (API 520 practice)
    k = cp0 / (cp0 - 8314.462 / fl["M"])
    W_kgs = Q_kW * 1000 / lam
    C = 0.03948 * math.sqrt(k * (2 / (k + 1)) ** ((k + 1) / (k - 1)))
    Kd, Kb = 0.975, 1.0
    A_req = (W_kgs * 3600) / (C * Kd * (P_rel / 1000) * Kb) * math.sqrt(TK * Z / fl["M"])
    n_work = 1
    while True:
        per = A_req / n_work
        sel = next((o for o in ORIFICES if o[1] >= per), None)
        if sel and sel[0] <= "Q":
            break
        n_work += 1
    A_inst = sel[1] * n_work
    W_cap = A_inst / A_req * W_kgs
    out["fire"] = dict(A_wet_m2=A_wet, F=F_env, Q_kW=Q_kW, Q_kW_adequate_drainage=Q_kW_drain,
                       P_rel_barg=(P_rel - PATM) / 1e5, T_rel_C=T_rel, latent_kJkg=lam / 1000, Z=Z, k=k,
                       W_req_kgs=W_kgs, C=C, Kd=Kd, A_req_mm2=A_req, n_working=n_work,
                       orifice=sel[0], A_orifice_mm2=sel[1], A_installed_mm2=A_inst,
                       W_capacity_kgs=W_cap, margin=A_inst / A_req,
                       config=f"{n_work} working + 1 installed spare, {sel[0]} orifice each")
    # membrane stress at relief, for the rupture criterion
    sig = (P_rel - PATM) * R_IN / (2 * (t_nom - fl["CA_mm"]) / 1000)
    out["sigma_relief_MPa"] = sig / 1e6
    out["ky_needed"] = sig / fl["Sy"]
    # insulation (ethylene only)
    if key == "ethylene":
        k_ins, d_ins = 0.025, 0.150         # PUF/PIR, A-11
        q_leak = k_ins / d_ins * (AMB["T_C"] - Top)
        out["insulation"] = dict(type="PUF/PIR 150 mm + vapour barrier + 0.8 mm Al jacket (stainless bands)",
                                 k_WmK=k_ins, thick_m=d_ins, heat_leak_Wm2=q_leak,
                                 heat_leak_kW=q_leak * A_shell / 1000,
                                 boiloff_kgh=q_leak * A_shell / lam * 3600,
                                 fire_rated=False, credit_F=1.0,
                                 loss_dose_MJm2=30.0)
    # gas properties at relief (for blast near-field cap)
    out["gamma_v_rel"] = k
    out["a_v_rel"] = CP.PropsSI("A", "P", P_rel, "Q", 1, f)
    out["props"] = prop_table(fl)
    out["LHV"] = fl["LHV"]
    out["m_burn"] = fl["m_burn"]
    out["M"] = fl["M"]
    return out


# ---------------------------------------------------------------- layout geometry
ROW_SEP = 90.5                   # S1, M
Y_S, Y_N = -ROW_SEP / 2, ROW_SEP / 2
XS = [-42.0, -14.0, 14.0, 42.0]  # D2 28 m pitch, 18.25 m end distance in 120.5 m unit
Z_C = 14.85                      # EL 114.850 (D3); z=0 at EL 100.000
SPHERES = [
    ("E1", "TK-E1", "ethylene", XS[0], Y_S, "SBS-DS-101"),
    ("E2", "TK-E2", "ethylene", XS[1], Y_S, "SBS-DS-102"),
    ("E3", "TK-E3", "ethylene", XS[2], Y_S, "SBS-DS-103"),
    ("E4", "TK-E4 (future slot, tag assumed)", "ethylene", XS[3], Y_S, "SBS-DS-104"),
    ("L1", "TK-L1", "lpg", XS[0], Y_N, "SBS-DS-105"),
    ("L2", "TK-L2", "lpg", XS[1], Y_N, "SBS-DS-106"),
    ("L3", "TK-L3", "lpg", XS[2], Y_N, "SBS-DS-107"),
    ("L4", "TK-L4", "lpg", XS[3], Y_N, "SBS-DS-108"),
]


def layout(des):
    U = []
    add = U.append
    # units (curb + sloped RCC floor). 18 m side faces north for both rows (P0 s.0.4)
    for row, yc, doc in (("S", Y_S, "SBS-PP-001"), ("N", Y_N, "SBS-PP-001")):
        y0, y1 = yc - 28.0, yc + 18.0
        add(dict(id=f"unit_{row}", type="unit_curb", label=f"{'Ethylene' if row=='S' else 'LPG'} sphere unit, 120.5 x 46 m",
                 x0=-60.25, x1=60.25, y0=y0, y1=y1, floor_z=-0.40, curb_top_z=0.05, curb_t=0.25,
                 slope=0.01, slope_dir="-y", sump=dict(y=y0 + 2.5, width=5.0, z=-0.55),
                 doc=doc, source=["D2", "D3", "S1"], confidence="high"))
        # sleeper strip on 18 m side
        add(dict(id=f"sleeper_{row}", type="sleeper", label=f"Pipe sleeper, row {row}, 5.0 m wide, TOS EL 100.000",
                 x0=-60.25, x1=60.25, y0=y1 + 0.5, y1=y1 + 5.5, z=0.0, doc="SBS-PES-001",
                 source=["D4"], confidence="med"))
        # pump area east of unit (D5: 21 m)
        add(dict(id=f"pumparea_{row}", type="paving", label=f"Pump area row {row} (21.0 m)",
                 x0=60.25, x1=81.25, y0=y0, y1=y1 + 5.5, z=0.0, doc="SBS-PP-001", source=["D5"], confidence="med"))
    # spheres
    for sid, tag, svc, x, y, doc in SPHERES:
        d = des[svc]
        add(dict(id=sid, type="sphere", tag=tag, service=svc, label=f"{sid} {tag} - {d['label']}",
                 x=x, y=y, zc=Z_C, r=R_IN, t_mm=d["t_nom_mm"], legs=10, leg_od=0.9, leg_fp=0.05,
                 insulated=(svc == "ethylene"), ins_t=0.15 if svc == "ethylene" else 0.0,
                 stair=dict(dir=-1, foot=26.25, landings=[4.647, 8.847, 13.847, 18.847]),
                 platform=dict(w=4.5, l=6.0, z=Z_C + R_IN + 0.3),
                 psv=dict(n=d["fire"]["n_working"] + 1, orifice=d["fire"]["orifice"]),
                 doc=doc, source=["D1", "D2", "D3", "D5", "S1"], confidence="high"))
        # bottom outlet 10" line to sleeper (D4 View V1) + ROV
        sl = Y_S + 18.0 + 3.0 if y < 0 else Y_N + 18.0 + 3.0
        add(dict(id=f"{sid}_outlet", type="pipe", label=f"{sid} bottom outlet 10\" NB with ROV-{sid}",
                 pts=[[x, y, Z_C - R_IN - 0.3], [x, y, 4.6], [x, y + 4.7, 4.6], [x, y + 12.0, 0.6],
                      [x, sl, 0.6]], dia=0.273, mat="insulation" if svc == "ethylene" else "steel",
                 rov=[x, y + 13.5, 0.6], doc="SBS-PES-001", source=["D4"], confidence="high"))
        # top vapour / PSV line to rack
        add(dict(id=f"{sid}_psvline", type="pipe", label=f"{sid} PSV discharge to flare header",
                 pts=[[x + 1.5, y, Z_C + R_IN + 1.6], [x + 1.5, y + 6, Z_C + R_IN + 1.6],
                      [x + 1.5, y + 12.5, 8.0], [x + 1.5, sl, 8.0]],
                 dia=0.219, mat="steel", doc="SBS-PES-001", source=["A-31"], confidence="low"))
        # spray ring riser (failed system, shown)
        add(dict(id=f"{sid}_spray", type="spray", label=f"{sid} water-spray rings + deluge valve DV-{sid} (FAILED)",
                 x=x, y=y, zc=Z_C, r=R_IN + (0.15 if svc == "ethylene" else 0) + 0.4,
                 rings=[-0.6, 0.0, 0.6, 0.92], dv=[x - 6.0, y - 24.0], doc="SBS-PES-001",
                 source=["A-33"], confidence="low"))
    # headers on sleepers -> pump area
    for row, yc, svc in (("S", Y_S, "ethylene"), ("N", Y_N, "lpg")):
        ys = yc + 18.0 + 3.0
        add(dict(id=f"hdr_liq_{row}", type="pipe", label=f"{svc} liquid header 12\" (row {row}) to pumps",
                 pts=[[-42, ys, 0.6], [70.0, ys, 0.6], [70.0, yc + 6, 0.6]], dia=0.324,
                 mat="insulation" if svc == "ethylene" else "steel", doc="SBS-PES-001", source=["D4", "D5"],
                 confidence="med"))
        add(dict(id=f"hdr_flare_{row}", type="pipe", label=f"Flare / PSV header 16\" (row {row})",
                 pts=[[-43.5, ys, 8.0], [88.0, ys, 8.0]], dia=0.406, mat="steel", doc="SBS-PES-001",
                 source=["A-31"], confidence="low"))
        for i, dy in enumerate((2.0, 6.0)):
            add(dict(id=f"P_{row}{'AB'[i]}", type="pump",
                     tag=(f"P-E01{'AB'[i]}" if row == "S" else f"P-L01{'AB'[i]} (tag assumed)"),
                     label=f"{svc} transfer pump {'AB'[i]}", x=70.0 + 4 * i, y=yc + dy, rot=0.0,
                     doc="SBS-PES-001", source=["D5"] if row == "S" else ["A-34"], confidence="med" if row == "S" else "low"))
        add(dict(id=f"comp_{row}", type="shelter", label=f"BOG / vapour compressor shelter row {row}",
                 x=72.0, y=yc - 12.0, l=12.0, w=7.0, h=6.0, doc="SBS-PES-001", source=["D2"], confidence="low"))
    # blowdown package (D4 View V3), placed in south pump area
    add(dict(id="V007", type="drum_h", tag="V-BD01", label="V-BD01 Blowdown knock-out drum", x=74.0,
             y=Y_S - 22.0, z=2.6, dia=2.4, len=6.0, rot=90, doc="SBS-PES-001", source=["D4"], confidence="low"))
    add(dict(id="E007A", type="drum_h", tag="E-BD01A", label="E-BD01A Blowdown vaporizer", x=66.0,
             y=Y_S - 22.0, z=1.26, dia=1.1, len=7.6, rot=90, doc="SBS-PES-001", source=["D4"], confidence="low"))
    add(dict(id="E007B", type="drum_h", tag="E-BD01B", label="E-BD01B Blowdown superheater", x=68.5,
             y=Y_S - 22.0, z=2.45, dia=0.9, len=7.6, rot=90, doc="SBS-PES-001", source=["D4"], confidence="low"))
    # pipe racks
    add(dict(id="rack_main", type="pipe_rack", label="Main E-W pipe rack, 8 m wide, tiers EL 106.0 / 108.0",
             pts=[[-85.0, -6.0], [91.0, -6.0]], width=8.0, tiers=[6.0, 8.0], bent=6.0,
             pipes=[[8, 0.30], [6, 0.40]], doc="SBS-PES-001", source=["S1", "D2"], confidence="med"))
    add(dict(id="rack_east", type="pipe_rack", label="East N-S pipe rack, 6 m wide, tiers EL 106.0 / 108.0",
             pts=[[91.0, -85.0], [91.0, 85.0]], width=6.0, tiers=[6.0, 8.0], bent=6.0,
             pipes=[[6, 0.30], [4, 0.45]], doc="SBS-PES-001", source=["S1", "D5"], confidence="med"))
    for row, yc in (("S", Y_S), ("N", Y_N)):
        add(dict(id=f"rack_link_{row}", type="pipe_rack", label=f"Link rack, pump area row {row} to east rack",
                 pts=[[81.25, yc + 21.0], [88.0, yc + 21.0]], width=4.0, tiers=[6.0, 8.0], bent=6.0,
                 pipes=[[4, 0.3], [2, 0.4]], doc="SBS-PES-001", source=["A-32"], confidence="low"))
    # roads (7.5 m, D2/D3)
    for rid, pts, src, conf in (("road_c", [[-100, 5.0], [120, 5.0]], ["S1"], "med"),
                                ("road_w", [[-86.0, -100], [-86.0, 100]], ["S1"], "med"),
                                ("road_e", [[106.0, -100], [106.0, 100]], ["S1", "D5"], "med"),
                                ("road_n", [[-100, 86.5], [120, 86.5]], ["S1"], "med"),
                                ("road_s", [[-100, -86.0], [120, -86.0]], ["A-35"], "low")):
        add(dict(id=rid, type="road", label="7.5 m road", pts=pts, width=7.5, doc="SBS-PP-001",
                 source=src, confidence=conf))
    add(dict(id="swd_e", type="drain", label="Storm-water drain (D5)", pts=[[98.0, -95], [98.0, 95]],
             width=2.9, doc="SBS-PP-001", source=["D5"], confidence="med"))
    # fire water ring mains + hydrants/monitors
    for row, yc in (("S", Y_S), ("N", Y_N)):
        y0, y1 = yc - 28.0 - 4.0, yc + 18.0 + 9.0
        ring = [[-64.25, y0, 0.3], [64.25, y0, 0.3], [64.25, y1, 0.3], [-64.25, y1, 0.3], [-64.25, y0, 0.3]]
        add(dict(id=f"fw_ring_{row}", type="pipe", label=f"Fire-water ring main 12\" row {row}",
                 pts=ring, dia=0.324, mat="fire_red", doc="SBS-PES-001", source=["A-33"], confidence="low"))
        hyd = [[x, y0] for x in (-56, -28, 0, 28, 56)] + [[x, y1] for x in (-56, -28, 0, 28, 56)]
        mon = [[-64.25, y0], [64.25, y0], [-64.25, y1], [64.25, y1]]
        add(dict(id=f"fw_hyd_{row}", type="hydrants", label=f"Hydrants (30 m) and monitors row {row}",
                 hydrants=hyd, monitors=mon, doc="SBS-PES-001", source=["A-33"], confidence="low"))
    add(dict(id="bl", type="boundary", label="Storage-area battery limit (process boundary, not a fence)",
             poly=[[-95, -95], [114, -95], [114, 95], [-95, 95]], doc="SBS-PP-001", source=["S1"],
             confidence="low"))
    return U


def main():
    des = {k: design(k) for k in FLUIDS}
    U = layout(des)
    scen = dict(
        default_ignition="E4",
        pool=dict(diameter_m=20.0, note="A-40: spill at bottom outlet flange/ROV, curb-confined, sloped floor"),
        flame=dict(T_K=1150.0, eps=0.90, h_conv=30.0, note="A-41 engulfing flame model"),
        sep_pool=dict(Emax=140e3, Es=20e3, s=0.12, note="Mudan & Croce; A-42"),
        wall=dict(eps=0.85, h_out=10.0, h_in_liq=1500.0, h_in_vap=10.0, rho=7850.0, bands=24),
        spray="FAILED", psv="WORKING", psv_hold_factor=1.10,
        fireball=dict(Dk=5.8, Hk=0.75, tk_small=0.45, tk_large=2.6, m_split=30000.0, SEP_cap=400e3,
                      frad_a=0.27, frad_b=0.32),
        heat_model="api521",
        blast=dict(ground_refl=2.0, efficiency=0.5, E_TNT=4.68e6, method="isentropic expansion energy -> TNT eq. (Mills fit), near-field capped by shock-tube Ps0"),
        fragments=dict(n=10, k_kin=0.04, low_angle_frac=0.5),
        thresholds=dict(dmg_probit_overpressure=[-42.44, 4.33], rad_probit=[9.25, -1.85],
                        rack_kPa=[7.0, 20.0, 35.0], pump_kPa=[7.0, 20.0, 35.0], fail_prob=0.5),
        steel_ky=[[20, 1.0], [100, 1.0], [200, 1.0], [300, 1.0], [400, 1.0], [500, 0.78], [600, 0.47],
                  [700, 0.23], [800, 0.11], [900, 0.06], [1000, 0.04], [1100, 0.02], [1200, 0.0]],
        t_end_s=4 * 3600, dt_s=1.0,
    )
    meta = dict(name="8-sphere storage area: 4 ethylene (semi-refrigerated) + 4 C4 LPG",
                frame="origin = midpoint between sphere rows; +x east, +y north, z up; z=0 at EL 100.000",
                calibration=dict(image="S1 Google Earth capture", m_per_px=0.22339, ruler_m=149.343,
                                 ruler_px=668.54, screen_up_deg=1.0, check="sphere pitch 27.9 m vs 28.0 m drawing"),
                docs={"SBS-DB-001": "A1 Design basis", "SBS-DS-101..108": "A2 Sphere data sheets",
                      "SBS-PP-001": "A3 Plot plan & compliance", "SBS-PES-001": "A4 Piping & equipment schedule",
                      "SBS-CCB-001": "A5 Consequence calculation basis"},
                rev="A", date="2026-12-07")
    lay = dict(meta=meta, ambient=AMB, sphere_geom=dict(R=R_IN, zc=Z_C, fill=FILL, V=V_SPH),
               design={k: {kk: vv for kk, vv in v.items()} for k, v in des.items()},
               scenario=scen, units=U)
    with open(os.path.join(ROOT, "web", "layout.json"), "w") as fh:
        json.dump(lay, fh, separators=(",", ":"))
    slim = {k: {kk: vv for kk, vv in v.items() if kk != "props"} for k, v in des.items()}
    for k in slim:
        slim[k]["Tc_C"] = des[k]["props"]["Tc_C"]
        slim[k]["atm"] = des[k]["props"]["atm"]
    with open(os.path.join(ROOT, "results", "design_calcs.json"), "w") as fh:
        json.dump(dict(ambient=AMB, design=slim, n_units=len(U)), fh, indent=1)
    for k, v in slim.items():
        print(k, json.dumps({kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v.items()
                             if not isinstance(vv, dict)}, indent=None))
        print("  fire", {kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v["fire"].items()})
    print("units", len(U))


if __name__ == "__main__":
    main()
