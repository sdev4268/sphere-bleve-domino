#!/usr/bin/env python3
"""Generates engineering drawings (SVG) from web/layout.json and results/, the same data as the 3D model:
DWG-001 plot plan, DWG-002 sphere general arrangement (elevation), DWG-003 consequence map for the default case.
Output: docs/drawings/*.svg (also copied to web/drawings/)."""
import json, os, math, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L = json.load(open(os.path.join(ROOT, "web/layout.json")))
DC = json.load(open(os.path.join(ROOT, "results/design_calcs.json")))
TAG = lambda u: u.get('tag', '').split(' (')[0]
U = L["units"]; SPH = [u for u in U if u["type"] == "sphere"]
OUT = os.path.join(ROOT, "docs", "drawings"); os.makedirs(OUT, exist_ok=True)
INK, MUTE, RED, BLU = "#111", "#666", "#c62828", "#1565c0"
FONT = "font-family='Arial,Helvetica,sans-serif'"


def title_block(W, H, no, title, scale, notes=()):
    x0, y0 = W - 560, H - 150
    s = f"<rect x='10' y='10' width='{W-20}' height='{H-20}' fill='none' stroke='{INK}' stroke-width='2'/>"
    s += f"<rect x='{x0}' y='{y0}' width='550' height='140' fill='#fff' stroke='{INK}' stroke-width='1.5'/>"
    rows = [("TITLE", title), ("DRAWING No.", f"{no}   REV A"), ("SCALE", scale), ("DATE", "2026-12-07   STATUS: FOR REVIEW"),
            ("BASIS", "web/layout.json (same data as 3D model)")]
    for i, (k, v) in enumerate(rows):
        y = y0 + 22 + i * 26
        s += f"<text x='{x0+8}' y='{y}' font-size='10' fill='{MUTE}' {FONT}>{k}</text><text x='{x0+95}' y='{y}' font-size='{12 if i==0 else 13}' font-weight='{700 if i==0 else 400}' {FONT}>{v}</text>"
        if i: s += f"<line x1='{x0}' x2='{x0+550}' y1='{y-18}' y2='{y-18}' stroke='#999' stroke-width='.5'/>"
    for i, n in enumerate(notes):
        s += f"<text x='24' y='{H-24-14*(len(notes)-1-i)}' font-size='11' fill='{MUTE}' {FONT}>{n}</text>"
    return s


def svg(W, H, body):
    return f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}'><rect width='{W}' height='{H}' fill='#fff'/>{body}</svg>"


def dim(x1, y1, x2, y2, text, off=0, vertical=False):
    """Dimension line with end ticks and centred text (drawing coords)."""
    s = f"<line x1='{x1}' y1='{y1}' x2='{x2}' y2='{y2}' stroke='{BLU}' stroke-width='1'/>"
    for (a, b) in ((x1, y1), (x2, y2)):
        s += f"<line x1='{a-4}' y1='{b+4}' x2='{a+4}' y2='{b-4}' stroke='{BLU}' stroke-width='1.4'/>"
    mx, my = (x1 + x2) / 2, (y1 + y2) / 2
    if vertical:
        s += f"<text x='{mx-6}' y='{my}' font-size='11' fill='{BLU}' text-anchor='middle' transform='rotate(-90 {mx-6} {my})' {FONT}>{text}</text>"
    else:
        s += f"<text x='{mx}' y='{my-5+off}' font-size='11' fill='{BLU}' text-anchor='middle' {FONT}>{text}</text>"
    return s


# ---------------------------------------------------------------- DWG-001 plot plan
def plot_plan():
    W, H, k = 1600, 1150, 5.0          # 5 px per metre
    cx, cy = 680, 540
    X = lambda x: cx + x * k
    Y = lambda y: cy - y * k
    b = ""
    for u in U:
        t = u["type"]
        if t == "road":
            (x1, y1), (x2, y2) = u["pts"]; w = u["width"] * k
            b += f"<line x1='{X(x1)}' y1='{Y(y1)}' x2='{X(x2)}' y2='{Y(y2)}' stroke='#e3e3e3' stroke-width='{w}'/>"
        elif t == "drain":
            (x1, y1), (x2, y2) = u["pts"]
            b += f"<line x1='{X(x1)}' y1='{Y(y1)}' x2='{X(x2)}' y2='{Y(y2)}' stroke='#90caf9' stroke-width='{u['width']*k}' opacity='.6'/>"
        elif t == "boundary":
            pts = " ".join(f"{X(x)},{Y(y)}" for x, y in u["poly"])
            b += f"<polygon points='{pts}' fill='none' stroke='{MUTE}' stroke-width='1.2' stroke-dasharray='14 5 3 5'/>"
            b += f"<text x='{X(u['poly'][0][0])+6}' y='{Y(u['poly'][0][1])-6}' font-size='11' fill='{MUTE}' {FONT}>BATTERY LIMIT (process boundary)</text>"
    for u in U:
        t = u["type"]
        if t in ("unit_curb", "sleeper", "paving"):
            fill = {"unit_curb": "#f4f1ea", "sleeper": "#d7ccc8", "paving": "#eeeeee"}[t]
            b += f"<rect x='{X(u['x0'])}' y='{Y(u['y1'])}' width='{(u['x1']-u['x0'])*k}' height='{(u['y1']-u['y0'])*k}' fill='{fill}' stroke='{INK}' stroke-width='{2 if t=='unit_curb' else .8}'/>"
            if t == "unit_curb":
                sm = u["sump"]; b += f"<rect x='{X(u['x0'])}' y='{Y(sm['y']+sm['width']/2)}' width='{(u['x1']-u['x0'])*k}' height='{sm['width']*k}' fill='none' stroke='{BLU}' stroke-dasharray='4 3'/>"
                b += f"<text x='{X(u['x0'])+6}' y='{Y(sm['y'])+4}' font-size='10' fill='{BLU}' {FONT}>SUMP / DRAIN CHANNEL  ← floor 1:100</text>"
            if t == "paving": b += f"<text x='{X((u['x0']+u['x1'])/2)}' y='{Y(u['y1'])+14}' font-size='11' text-anchor='middle' {FONT}>PUMP AREA</text>"
        elif t == "pipe_rack":
            (x1, y1), (x2, y2) = u["pts"]; w = u["width"]
            if y1 == y2: b += f"<rect x='{X(min(x1,x2))}' y='{Y(y1+w/2)}' width='{abs(x2-x1)*k}' height='{w*k}' fill='none' stroke='#6d4c41' stroke-width='1.2'/>"
            else: b += f"<rect x='{X(x1-w/2)}' y='{Y(max(y1,y2))}' width='{w*k}' height='{abs(y2-y1)*k}' fill='none' stroke='#6d4c41' stroke-width='1.2'/>"
            n = int(math.hypot(x2 - x1, y2 - y1) // u["bent"])
            for i in range(n + 1):
                f = i / max(n, 1); px, py = x1 + (x2 - x1) * f, y1 + (y2 - y1) * f
                if y1 == y2: b += f"<line x1='{X(px)}' x2='{X(px)}' y1='{Y(py+w/2)}' y2='{Y(py-w/2)}' stroke='#6d4c41' stroke-width='.7'/>"
                else: b += f"<line x1='{X(px-w/2)}' x2='{X(px+w/2)}' y1='{Y(py)}' y2='{Y(py)}' stroke='#6d4c41' stroke-width='.7'/>"
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            if 'Link' in u['label'] or 'link' in u['label']: continue
            rot = "" if y1 == y2 else f" transform='rotate(-90 {X(mx)} {Y(my)})'"
            b += f"<text x='{X(mx)}' y='{Y(my)+4}' font-size='10' fill='#6d4c41' text-anchor='middle'{rot} {FONT}>{u['label'].upper()}</text>"
        elif t == "pipe" and u["id"].endswith("_outlet"):
            pts = " ".join(f"{X(p[0])},{Y(p[1])}" for p in u["pts"])
            b += f"<polyline points='{pts}' fill='none' stroke='{INK}' stroke-width='1.6'/>"
            rx, ry, _ = u["rov"]; b += f"<rect x='{X(rx)-3}' y='{Y(ry)-3}' width='6' height='6' fill='{RED}'/>"
        elif t == "pipe" and u["id"].startswith("fw_ring"):
            pts = " ".join(f"{X(p[0])},{Y(p[1])}" for p in u["pts"])
            b += f"<polyline points='{pts}' fill='none' stroke='{RED}' stroke-width='1' stroke-dasharray='8 4'/>"
        elif t == "hydrants":
            for x, y in u["hydrants"]: b += f"<circle cx='{X(x)}' cy='{Y(y)}' r='3' fill='{RED}'/>"
            for x, y in u["monitors"]: b += f"<path d='M{X(x)-5},{Y(y)+4} L{X(x)},{Y(y)-5} L{X(x)+5},{Y(y)+4}Z' fill='{RED}'/>"
        elif t == "pump":
            b += f"<rect x='{X(u['x'])-8}' y='{Y(u['y'])-3}' width='16' height='6' fill='#455a64'/><text x='{X(u['x'])+10}' y='{Y(u['y'])+4}' font-size='10' {FONT}>{TAG(u)}</text>"
        elif t == "shelter":
            b += f"<rect x='{X(u['x']-u['l']/2)}' y='{Y(u['y']+u['w']/2)}' width='{u['l']*k}' height='{u['w']*k}' fill='#cfd8dc' stroke='{INK}' stroke-width='.8'/><text x='{X(u['x'])}' y='{Y(u['y'])+4}' font-size='10' text-anchor='middle' {FONT}>COMP</text>"
        elif t == "drum_h" and False:
            b += f"<rect x='{X(u['x'])-u['dia']*k/2}' y='{Y(u['y'])-u['len']*k/2}' width='{u['dia']*k}' height='{u['len']*k}' rx='5' fill='#b0bec5' stroke='{INK}' stroke-width='.8'/><text x='{X(u['x'])+12}' y='{Y(u['y'])+4+(0 if u['type']=='drum_h' else 0)}' font-size='10' {FONT}>{TAG(u)}</text>" if u.get('tag','').startswith('V') else f"<rect x='{X(u['x'])-u['dia']*k/2}' y='{Y(u['y'])-u['len']*k/2}' width='{u['dia']*k}' height='{u['len']*k}' rx='5' fill='#b0bec5' stroke='{INK}' stroke-width='.8'/>"
    for u in U:
        if u['type'] == 'drum_h':
            b += f"<rect x='{X(u['x'])-u['dia']*k/2}' y='{Y(u['y'])-u['len']*k/2}' width='{u['dia']*k}' height='{u['len']*k}' rx='5' fill='#b0bec5' stroke='{INK}' stroke-width='.8'/>"
    b += f"<text x='{X(66)}' y='{Y(-67.25)+30}' font-size='10' text-anchor='middle' {FONT}>V-BD01, E-BD01A/B</text>"
    for s in SPH:
        x, y, r = X(s["x"]), Y(s["y"]), s["r"] * k
        col = "#e3f2fd" if s["service"] == "ethylene" else "#fff3e0"
        b += f"<circle cx='{x}' cy='{y}' r='{r}' fill='{col}' stroke='{INK}' stroke-width='1.6'/>"
        b += f"<line x1='{x-r-8}' x2='{x+r+8}' y1='{y}' y2='{y}' stroke='{INK}' stroke-width='.5' stroke-dasharray='10 3 2 3'/><line y1='{y-r-8}' y2='{y+r+8}' x1='{x}' x2='{x}' stroke='{INK}' stroke-width='.5' stroke-dasharray='10 3 2 3'/>"
        for i in range(s["legs"]):
            a = 2 * math.pi * i / s["legs"]; b += f"<circle cx='{x+math.cos(a)*r}' cy='{y+math.sin(a)*r}' r='2.6' fill='{INK}'/>"
        sd = s["stair"]["dir"]; b += f"<rect x='{x-6}' y='{y - sd*r*-1 if sd<0 else y-r-s['stair']['foot']*k+r}' width='12' height='{(s['stair']['foot']-s['r'])*k}' fill='none' stroke='{MUTE}'/>" if False else ""
        b += f"<text x='{x}' y='{y-4}' font-size='13' font-weight='700' text-anchor='middle' {FONT}>{TAG(s)}</text><text x='{x}' y='{y+12}' font-size='10' text-anchor='middle' {FONT}>{s['service'].upper()}</text>"
        b += f"<text x='{x}' y='{y+r+22}' font-size='9' fill='{MUTE}' text-anchor='middle' {FONT}>E {s['x']:.2f}  N {s['y']:.2f}</text>"
    # dimensions (south row)
    sS = sorted([s for s in SPH if s["y"] < 0], key=lambda s: s["x"]); uS = [u for u in U if u["id"] == "unit_S"][0]
    yd = Y(uS["y0"]) + 30
    xs = [uS["x0"]] + [s["x"] for s in sS] + [uS["x1"]]
    for a, c in zip(xs, xs[1:]): b += dim(X(a), yd, X(c), yd, f"{c-a:.2f}")
    b += dim(X(uS["x0"]), yd + 26, X(uS["x1"]), yd + 26, f"{uS['x1']-uS['x0']:.1f} UNIT (CURB)")
    xd = X(uS["x0"]) - 30
    b += dim(xd, Y(uS["y1"]), xd, Y(sS[0]["y"]), f"{uS['y1']-sS[0]['y']:.1f}", vertical=True)
    b += dim(xd, Y(sS[0]["y"]), xd, Y(uS["y0"]), f"{sS[0]['y']-uS['y0']:.1f}", vertical=True)
    sN = [s for s in SPH if s["y"] > 0][0]
    b += dim(X(-80), Y(sS[0]["y"]), X(-80), Y(sN["y"]), f"{sN['y']-sS[0]['y']:.1f} ROW C/L (S1)", vertical=True)
    gap = 28 - 2 * sS[0]["r"]
    b += dim(X(sS[1]["x"] - 14 + gap / 2 - gap / 2) , Y(sS[1]["y"]) - 0, X(sS[1]["x"] - sS[1]["r"]), Y(sS[1]["y"]), "") if False else ""
    b += dim(X(sS[0]["x"] + sS[0]["r"]), Y(sS[0]["y"]) - 52, X(sS[1]["x"] - sS[1]["r"]), Y(sS[0]["y"]) - 52, f"{gap:.1f} CLEAR")
    # north arrow and legend
    b += f"<g transform='translate(1480,90)'><path d='M0,-40 L12,10 L0,0 L-12,10Z' fill='{INK}'/><text y='26' font-size='16' font-weight='700' text-anchor='middle' {FONT}>N</text><text y='42' font-size='9' text-anchor='middle' fill='{MUTE}' {FONT}>TRUE (±1°)</text></g>"
    lg = [("#e3f2fd", "Ethylene sphere Ø17.5 m, −30 °C, 18.4 barg"), ("#fff3e0", "C4 LPG sphere Ø17.5 m, ambient"), ("#f4f1ea", "Curbed unit, RCC floor EL 99.60"),
          ("#d7ccc8", "Pipe sleeper TOS EL 100.000"), ("#e3e3e3", "Road 7.5 m")]
    for i, (c, t) in enumerate(lg):
        b += f"<rect x='1290' y='{180+i*20}' width='16' height='12' fill='{c}' stroke='{INK}' stroke-width='.6'/><text x='1314' y='{190+i*20}' font-size='11' {FONT}>{t}</text>"
    b += f"<rect x='1293' y='{186+5*20}' width='6' height='6' fill='{RED}'/><text x='1314' y='{193+5*20}' font-size='11' {FONT}>ROV on 10\" bottom outlet</text>"
    b += f"<circle cx='1298' cy='{189+6*20}' r='3' fill='{RED}'/><text x='1314' y='{193+6*20}' font-size='11' {FONT}>Hydrant (30 m spacing)</text><text x='1314' y='{213+6*20}' font-size='11' {FONT}>▲ monitor; red dashes = FW ring main</text>"
    b += f"<circle cx='1298' cy='{209+7*20}' r='2.6' fill='{INK}'/><text x='1314' y='{213+7*20}' font-size='11' {FONT}>Support column (10 per sphere)</text>"
    # scale bar
    b += f"<g transform='translate(1300,440)'>" + "".join(f"<rect x='{i*10*k}' y='0' width='{10*k}' height='6' fill='{INK if i%2==0 else '#fff'}' stroke='{INK}' stroke-width='.6'/>" for i in range(5)) + \
         "".join(f"<text x='{i*10*k}' y='20' font-size='10' text-anchor='middle' {FONT}>{i*10}</text>" for i in range(6)) + f"<text x='{25*k}' y='34' font-size='10' text-anchor='middle' {FONT}>metres</text></g>"
    b += title_block(W, H, "SBS-DWG-001", "PLOT PLAN: 8-SPHERE STORAGE AREA", "1:1000 at A1 (graphic scale governs)",
                     ["Dimensions in metres. Origin midway between rows; +x east, +y north; EL 100.000 = top of paving.",
                      "Sources: plot plan (D2), sections (D3, D5), satellite (S1). Racks, fire water, pump tags: assumptions A-30…A-35 (A1).",
                      "Generic tags. Indicative layout for consequence modelling; not for construction."])
    open(os.path.join(OUT, "SBS-DWG-001_Plot_Plan.svg"), "w").write(svg(W, H, b))


# ---------------------------------------------------------------- DWG-002 sphere GA
def sphere_ga():
    W, H, k = 1600, 1000, 20.0
    s = SPH[0]; e = DC["design"]["ethylene"]; p = DC["design"]["lpg"]
    gx, gy = 620, 800             # ground EL 100.000
    X = lambda x: gx + x * k
    Z = lambda z: gy - z * k
    r, zc = s["r"], s["zc"]
    b = f"<line x1='60' x2='{X(17)}' y1='{Z(0)}' y2='{Z(0)}' stroke='{INK}' stroke-width='1.5'/>"
    b += f"<rect x='{X(-12)}' y='{Z(0.05)}' width='{24*k}' height='{0.45*k}' fill='#eee' stroke='{INK}' stroke-width='.6'/>"
    # insulation and shell
    b += f"<circle cx='{X(0)}' cy='{Z(zc)}' r='{(r+0.15)*k}' fill='#e3f2fd' stroke='{MUTE}' stroke-dasharray='4 3'/>"
    b += f"<circle cx='{X(0)}' cy='{Z(zc)}' r='{r*k}' fill='#fff' stroke='{INK}' stroke-width='2'/>"
    lv = zc - r + 2 * r * 0.78
    hh = math.sqrt(max(r * r - (lv - zc) ** 2, 0))
    b += f"<line x1='{X(-hh)}' x2='{X(hh)}' y1='{Z(lv)}' y2='{Z(lv)}' stroke='{BLU}' stroke-width='1.2' stroke-dasharray='6 3'/><text x='{X(hh)-4}' y='{Z(lv)-4}' font-size='11' fill='{BLU}' text-anchor='end' {FONT}>NLL (85 % vol)</text>"
    b += f"<line x1='{X(-r-1)}' x2='{X(r+1)}' y1='{Z(zc)}' y2='{Z(zc)}' stroke='{INK}' stroke-width='.6' stroke-dasharray='12 3 2 3'/>"
    # legs (6 visible)
    for a in range(10):
        ang = 2 * math.pi * a / 10; lx = r * math.cos(ang)
        if math.sin(ang) < -0.01: continue
        b += f"<rect x='{X(lx)-0.45*k}' y='{Z(zc)}' width='{0.9*k}' height='{zc*k}' fill='#bdbdbd' stroke='{INK}' stroke-width='.8'/>"
        b += f"<rect x='{X(lx)-0.55*k}' y='{Z(zc-1.5)}' width='{1.1*k}' height='{(zc-1.5)*k}' fill='none' stroke='{MUTE}' stroke-width='.6' stroke-dasharray='3 2'/>"
    # bracing between outer legs
    for a, c in ((-r, -r * math.cos(math.pi / 5)), (r * math.cos(math.pi / 5), r)):
        pass
    xs = sorted({round(r * math.cos(2 * math.pi * a / 10), 3) for a in range(10) if math.sin(2 * math.pi * a / 10) >= -0.01})
    for a, c in zip(xs, xs[1:]):
        b += f"<line x1='{X(a)}' y1='{Z(1.2)}' x2='{X(c)}' y2='{Z(zc-2)}' stroke='{MUTE}' stroke-width='.8'/><line x1='{X(c)}' y1='{Z(1.2)}' x2='{X(a)}' y2='{Z(zc-2)}' stroke='{MUTE}' stroke-width='.8'/>"
    # stair: from foot 26.25 m to top; drawn as a straight flight with landings (projected)
    foot = s["stair"]["foot"]; lands = s["stair"]["landings"]; top = zc + r
    sx0 = -foot
    b += f"<polyline points='{X(sx0)},{Z(0)} {X(-r-1.0)},{Z(lands[-1])}' fill='none' stroke='#6d4c41' stroke-width='2'/>"
    for zl in lands:
        f = zl / lands[-1]; xl = sx0 + (-(r + 1.0) - sx0) * f
        b += f"<line x1='{X(xl)-0.8*k}' x2='{X(xl)+0.8*k}' y1='{Z(zl)}' y2='{Z(zl)}' stroke='#6d4c41' stroke-width='3'/>"
        b += f"<text x='{X(xl)-0.9*k}' y='{Z(zl)+4}' font-size='11' text-anchor='end' {FONT}>LANDING EL {100+zl:.3f}</text>"
    b += f"<polyline points='{X(-r-1.0)},{Z(lands[-1])} {X(-3)},{Z(top+0.3)}' fill='none' stroke='#6d4c41' stroke-width='2' stroke-dasharray='5 3'/>"
    b += f"<rect x='{X(-3)}' y='{Z(top+0.3)}' width='{6*k}' height='4' fill='#6d4c41'/><text x='{X(3.2)}' y='{Z(top+0.3)+4}' font-size='11' {FONT}>TOP PLATFORM EL {100+top+0.3:.3f}</text>"
    # PSVs
    for dx in (-1.2, 0, 1.2):
        b += f"<rect x='{X(dx)-5}' y='{Z(top+1.6)}' width='10' height='{1.3*k}' fill='#ffb74d' stroke='{INK}' stroke-width='.6'/>"
    b += f"<text x='{X(0)}' y='{Z(top+1.9)}' font-size='11' text-anchor='middle' {FONT}>PSVs (see data sheet), to flare</text>"
    # bottom outlet with ROV
    b += f"<polyline points='{X(0)},{Z(zc-r)} {X(0)},{Z(4.6)} {X(4.7)},{Z(4.6)} {X(12.0)},{Z(0.6)} {X(16)},{Z(0.6)}' fill='none' stroke='{INK}' stroke-width='3'/>"
    b += f"<path d='M{X(13.5)-7},{Z(0.6)-6} L{X(13.5)+7},{Z(0.6)+6} L{X(13.5)+7},{Z(0.6)-6} L{X(13.5)-7},{Z(0.6)+6}Z' fill='{RED}'/>"
    b += f"<text x='{X(13.5)}' y='{Z(0.6)-12}' font-size='11' text-anchor='middle' {FONT}>ROV (fail-closed, fire-safe)</text><text x='{X(6)}' y='{Z(4.6)-8}' font-size='11' {FONT}>10\" BOTTOM OUTLET</text>"
    b += f"<rect x='{X(14.5)}' y='{Z(0)}' width='{5*k*0.35}' height='{0.3*k}' fill='#d7ccc8' stroke='{INK}' stroke-width='.6'/><text x='{X(15)}' y='{Z(0)+18}' font-size='11' {FONT}>SLEEPER TOS EL 100.000</text>"
    # spray rings
    for zr in s.get("rings", [-0.6, 0.0, 0.6, 0.92]) if False else (-0.6, 0.0, 0.6, 0.92):
        zz = zc + zr * r; hw = math.sqrt(max(r * r - (zz - zc) ** 2, 0)) + 0.5
        b += f"<circle cx='{X(hw)}' cy='{Z(zz)}' r='3' fill='{RED}'/><circle cx='{X(-hw)}' cy='{Z(zz)}' r='3' fill='{RED}'/>"
    # elevations (right)
    ex = X(r + 4.5)
    for zz, lab in ((top, "TOP OF SHELL"), (zc, "C/L SPHERE"), (zc - r, "BOTTOM OF SHELL"), (0, "PAVING / FGL (curb top EL 100.050)")):
        b += f"<line x1='{ex-10}' x2='{ex+8}' y1='{Z(zz)}' y2='{Z(zz)}' stroke='{INK}'/><path d='M{ex},{Z(zz)} l-5,-8 h10z' fill='{INK}'/>"
        b += f"<text x='{ex+12}' y='{Z(zz)+4}' font-size='11' {FONT}>EL {100+zz:.3f}  {lab}</text>"
    b += dim(X(-r), Z(zc - r) + 0, X(r), Z(zc - r), "") if False else ""
    b += dim(X(-r), Z(top) - 70, X(r), Z(top) - 70, f"Ø {2*r:.1f} ID")
    b += dim(X(sx0), Z(0) + 40, X(0), Z(0) + 40, f"{foot:.2f} STAIR FOOT TO C/L")
    # data table
    tx, ty = 1120, 60
    rows = [("", "ETHYLENE", "C4 LPG"), ("Operating", f"{e['P_op_barg']:.2f} barg / {e['T_op_C']} °C", f"{p['P_op_barg']:.2f} barg / {p['T_op_C']} °C"),
            ("Design P", f"{e['DP_barg']} barg", f"{p['DP_barg']} barg"), ("Design T", f"{e['DT_min_C']} / +{e['DT_max_C']} °C", f"{p['DT_min_C']} / +{p['DT_max_C']} °C"),
            ("Material", e["material"].split(',')[0].split(' (')[0], p["material"].split(',')[0].split(' (')[0]), ("Shell (nom.)", f"{e['t_nom_mm']} mm", f"{p['t_nom_mm']} mm"),
            ("PSV set", f"{e['PSV_set_barg']} barg", f"{p['PSV_set_barg']} barg"), ("PSVs", e["fire"]["config"][:26], p["fire"]["config"][:26]),
            ("Insulation", "PUF 150 mm + Al jacket", "none"), ("Inventory", f"{e['m_total_kg']/1000:,.0f} t", f"{p['m_total_kg']/1000:,.0f} t")]
    for i, rw in enumerate(rows):
        y = ty + i * 22
        b += f"<rect x='{tx}' y='{y}' width='440' height='22' fill='{'#f5f5f5' if i==0 else '#fff'}' stroke='#999' stroke-width='.5'/>"
        for j, c in enumerate(rw): b += f"<text x='{tx+6+[0,110,275][j]}' y='{y+15}' font-size='11' font-weight='{700 if i==0 or j==0 else 400}' {FONT}>{c}</text>"
    b += title_block(W, H, "SBS-DWG-002", "SPHERE GENERAL ARRANGEMENT (TYPICAL, 8 OFF)", "1:200 at A1 (graphic)",
                     ["Elevation looking north. Levels from Section A-A (D3); outlet arrangement from View V1 (D4).",
                      "Legs: 10 × Ø0.9 m with 50 mm concrete fire-proofing (A-13). Red dots = water-spray rings (4 levels).",
                      "Stair shown projected into the plane of the drawing. Not for construction."])
    open(os.path.join(OUT, "SBS-DWG-002_Sphere_GA.svg"), "w").write(svg(W, H, b))


# ---------------------------------------------------------------- DWG-003 consequence map
def mills(Z):  # kPa
    return 1772 / Z ** 3 - 114 / Z ** 2 + 108 / Z


def radius_for(kpa, W, ps0):
    if kpa >= ps0: return None
    lo, hi = 0.5, 5000
    for _ in range(80):
        m = (lo + hi) / 2
        if min(mills(m / W ** (1 / 3)), ps0) > kpa: lo = m
        else: hi = m
    return lo


def consequence_map():
    ign = L["scenario"]["default_ignition"]
    tl = json.load(open(os.path.join(ROOT, f"results/timeline_{ign}.json")))
    bl = [b for b in tl["bleves"] if b["sphere"] == ign][0]
    W, H, k = 1600, 1150, 1.42
    cx, cy = 590, 560
    src = [s for s in SPH if s["id"] == ign][0]
    X = lambda x: cx + (x - src["x"]) * k
    Y = lambda y: cy - (y - src["y"]) * k
    b = ""
    bands = [(7, "#fff59d"), (14, "#ffcc80"), (21, "#ffab91"), (35, "#ef9a9a"), (70, "#e57373")]
    for kp, c in bands:
        R = radius_for(kp, bl["W_TNT"], bl["Ps0_kPa"])
        if R: b += f"<circle cx='{X(src['x'])}' cy='{Y(src['y'])}' r='{R*k}' fill='{c}' fill-opacity='.55' stroke='#bf360c' stroke-width='.8'/><text x='{X(src['x'])+R*k*0.71+4}' y='{Y(src['y'])-R*k*0.71}' font-size='12' {FONT}>{kp} kPa (R {R:.0f} m)</text>"
    fb = bl["fireball"]
    b += f"<circle cx='{X(src['x'])}' cy='{Y(src['y'])}' r='{fb['Dmax']/2*k}' fill='none' stroke='{RED}' stroke-width='2' stroke-dasharray='10 5'/><text x='{X(src['x'])}' y='{Y(src['y'])-fb['Dmax']/2*k-6}' font-size='12' fill='{RED}' text-anchor='middle' {FONT}>FIREBALL Ø {fb['Dmax']:.0f} m (plan footprint), {fb['dur']:.0f} s</text>"
    R = bl["frag"]["Rmax"]
    b += f"<circle cx='{X(src['x'])}' cy='{Y(src['y'])}' r='{min(R,385)*k}' fill='none' stroke='{INK}' stroke-width='1' stroke-dasharray='3 4'/><text x='{X(src['x'])-min(R,385)*k*0.7}' y='{Y(src['y'])+min(R,385)*k*0.72+14}' font-size='12' {FONT}>{'Fragment max range ' + format(R,'.0f') + ' m (no drag)' + (' – beyond frame' if R>385 else '')}</text>"
    for u in U:
        if u["type"] == "unit_curb":
            b += f"<rect x='{X(u['x0'])}' y='{Y(u['y1'])}' width='{(u['x1']-u['x0'])*k}' height='{(u['y1']-u['y0'])*k}' fill='none' stroke='{INK}' stroke-width='1'/>"
        elif u["type"] == "pipe_rack":
            (x1, y1), (x2, y2) = u["pts"]; b += f"<line x1='{X(x1)}' y1='{Y(y1)}' x2='{X(x2)}' y2='{Y(y2)}' stroke='#6d4c41' stroke-width='{u['width']*k}' stroke-opacity='.6'/>"
    res = {r["id"]: r for r in tl["results"]}
    for s in SPH:
        r = res[s["id"]]; fail = r["t_fail_s"]
        col = RED if fail is not None else "#2e7d32"
        b += f"<circle cx='{X(s['x'])}' cy='{Y(s['y'])}' r='{s['r']*k}' fill='#fff' stroke='{col}' stroke-width='2'/>"
        b += f"<text x='{X(s['x'])}' y='{Y(s['y'])+4}' font-size='10' font-weight='700' text-anchor='middle' {FONT}>{s['id']}</text>"
    tx, ty = 1180, 90
    rows = [("Initiating sphere", f"{TAG(src)} ({ign})"), ("Rupture", f"T+{bl['t']/60:.1f} min, {bl['P_barg']:.1f} barg, {bl['T_C']:.1f} °C"),
            ("Mass released", f"{bl['M']/1000:,.0f} t, flash {bl['flash']*100:.0f} %"), ("Expansion energy", f"{bl['E']/1e9:.1f} GJ"),
            ("TNT equivalent", f"{bl['W_TNT']/1000:.1f} t (η 0.5, ground ×2)"), ("Near-field cap Ps0", f"{bl['Ps0_kPa']:.0f} kPa"),
            ("Fireball", f"Ø {fb['Dmax']:.0f} m, {fb['dur']:.0f} s, H {fb['H']:.0f} m"), ("SEP", f"{fb['SEP']/1000:.0f} kW/m²"),
            ("Fragments", f"10, v0 {bl['frag']['v0']:.0f} m/s")]
    for i, (a, c) in enumerate(rows):
        y = ty + i * 22
        b += f"<rect x='{tx}' y='{y}' width='390' height='22' fill='#fff' stroke='#999' stroke-width='.5'/><text x='{tx+6}' y='{y+15}' font-size='11' font-weight='700' {FONT}>{a}</text><text x='{tx+150}' y='{y+15}' font-size='11' {FONT}>{c}</text>"
    t2 = ty + 9 * 22 + 20
    hdr = ("Sphere", "Tag", "kPa recv.", "Fails at", "Cause")
    for i, rw in enumerate([hdr] + [(s['id'], TAG(s), str(res[s['id']]['kPa_received']), (f"{res[s['id']]['t_fail_s']/60:.1f} min" if res[s['id']]['t_fail_s'] is not None else "survives"), {'blast': 'blast / fragments', 'overheat': 'wall overheating'}.get(next((k for k in ('blast','overheat') if k in (res[s['id']]['cause'] or '')), ''), res[s['id']]['cause'] or '–')) for s in SPH]):
        y = t2 + i * 20
        b += f"<rect x='{tx}' y='{y}' width='390' height='20' fill='{'#f5f5f5' if i==0 else '#fff'}' stroke='#999' stroke-width='.5'/>"
        for j, c in enumerate(rw): b += f"<text x='{tx+6+[0,50,115,185,260][j]}' y='{y+14}' font-size='10.5' font-weight='{700 if i==0 else 400}' {FONT}>{c}</text>"
    ty = t2 + 9 * 20 - 9 * 22 + 4
    b += f"<text x='{tx}' y='{ty+9*22+24}' font-size='11' fill='{MUTE}' {FONT}>Red outline = sphere fails in this case; green = survives.</text>"
    b += f"<g transform='translate(1500,{ty+9*22+80})'><path d='M0,-30 L10,8 L0,0 L-10,8Z' fill='{INK}'/><text y='24' font-size='14' font-weight='700' text-anchor='middle' {FONT}>N</text></g>"
    b += title_block(W, H, "SBS-DWG-003", f"CONSEQUENCE MAP: BLEVE OF {TAG(src)} (DEFAULT CASE)", "Graphic (≈1:2500 at A1)",
                     ["Side-on overpressure contours: Mills (1987) fit, capped at shock-tube Ps0. Method and limits: SBS-CCB-001 (A5).",
                      "Scenario: pool fire under the initiator, water spray failed, PSV working, API 521 heat input.",
                      "Screening-level correlations, not CFD. Values marked UNVERIFIED in A1/A5 must be confirmed."])
    open(os.path.join(OUT, "SBS-DWG-003_Consequence_Map.svg"), "w").write(svg(W, H, b))


plot_plan(); sphere_ga(); consequence_map()
wd = os.path.join(ROOT, "web", "drawings"); os.makedirs(wd, exist_ok=True)
for f in os.listdir(OUT): shutil.copy(os.path.join(OUT, f), wd); print(f)
