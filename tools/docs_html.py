#!/usr/bin/env python3
"""Renders docs/A1..A5 into web/docs.html (one page with a contents list) for the browser viewer.
Needs: pip install markdown"""
import os, glob, re, markdown
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files = sorted(glob.glob(os.path.join(ROOT, "docs", "A[1-5]_*.md")))
toc, body = [], []
for f in files:
    md = open(f, encoding="utf8").read()
    for i, part in enumerate(md.split("\n---\n")):
        m = re.search(r"^# (.+)$", part, re.M); title = m.group(1) if m else os.path.basename(f)
        aid = re.sub(r"[^A-Za-z0-9]+", "-", title.split(":")[0]).strip("-")
        if i == 0 or "Data Sheet" in title: toc.append(f'<li><a href="#{aid}">{title}</a></li>')
        body.append(f'<section id="{aid}">' + markdown.markdown(part, extensions=["tables"]) + "</section>")
DW = [("SBS-DWG-001_Plot_Plan.svg", "SBS-DWG-001 Plot plan"), ("SBS-DWG-002_Sphere_GA.svg", "SBS-DWG-002 Sphere general arrangement"), ("SBS-DWG-003_Consequence_Map.svg", "SBS-DWG-003 Consequence map, default case")]
toc.append('<li><a href="#drawings">Drawings SBS-DWG-001 to 003</a></li>')
body.append('<section id="drawings"><h1>Drawings</h1>' + ''.join(f'<h2>{t}</h2><p><a href="drawings/{f}">Open full size</a></p><img src="drawings/{f}" alt="{t}" style="width:100%;background:#fff;border-radius:4px">' for f, t in DW) + '</section>')
html = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Stage A documents: 8-sphere storage</title><style>
:root{{color-scheme:dark}}body{{margin:0;background:#15181b;color:#e9edf0;font:14px/1.5 "IBM Plex Sans",system-ui,sans-serif}}
main{{max-width:1180px;margin:0 auto;padding:24px 20px 60px}}a{{color:#ffb38a}}h1{{font-size:22px;border-top:2px solid #ff6a1f;padding-top:18px;margin-top:40px}}
h2{{font-size:17px;margin-top:26px}}h3{{font-size:15px}}table{{border-collapse:collapse;width:100%;font-size:12.5px;margin:8px 0 14px;display:block;overflow-x:auto}}
th,td{{border:1px solid #2e343a;padding:4px 7px;text-align:left;vertical-align:top}}th{{background:#1d2125;color:#cfd8dc}}tr:nth-child(even) td{{background:#191c20}}
strong{{color:#fff}}nav{{background:#1d2125;padding:12px 18px;border-radius:6px}}nav li{{margin:2px 0}}code{{background:#262b30;padding:1px 4px;border-radius:3px}}
@media print{{:root{{color-scheme:light}}body{{background:#fff;color:#000}}a{{color:#000}}strong{{color:#000}}th{{background:#eee;color:#000}}tr:nth-child(even) td{{background:#fff}}nav{{background:#fff}}th,td{{border-color:#999}}table{{display:table}}code{{background:#eee}}section{{break-before:page}}}}</style></head><body><main><p><a href="index.html">← Back to the 3D viewer</a></p>
<h1 style="border:0;margin-top:0">Stage A documents (A1–A5)</h1><p>Generated from the same data as the 3D model and simulator. Values marked UNVERIFIED must be confirmed against the standards.</p>
<nav><ol>{''.join(toc)}</ol></nav>{''.join(body)}</main></body></html>"""
open(os.path.join(ROOT, "web", "docs.html"), "w", encoding="utf8").write(html); print("web/docs.html", len(html))
