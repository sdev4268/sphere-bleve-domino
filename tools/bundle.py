#!/usr/bin/env python3
"""Bundle web/ into dist/standalone.html: one file that opens by double-click (file://), offline.
All ES modules (app + vendored three.js) are mapped to data: URLs through an import map;
relative imports are rewritten to bare specifiers. layout.json is embedded."""
import base64, os, re, posixpath
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")
mods = {}  # key -> path (relative to web)
def key_for(rel):
    if rel == "vendor/three/build/three.module.js": return "three"
    if rel.startswith("vendor/three/addons/"): return "three/addons/" + rel[len("vendor/three/addons/"):]
    return "app/" + rel
def collect(rel):
    if rel in mods: return
    src = open(os.path.join(WEB, rel), encoding="utf8").read()
    mods[rel] = src
    for m in re.finditer(r"""(?:from|import)\s*['"](\.{1,2}/[^'"]+)['"]""", src):
        collect(posixpath.normpath(posixpath.join(posixpath.dirname(rel), m.group(1))))
    for m in re.finditer(r"""(?:from|import)\s*['"](three/addons/[^'"]+)['"]""", src):
        collect("vendor/three/addons/" + m.group(1)[len("three/addons/"):])
collect("viewer.js"); collect("vendor/three/build/three.module.js")
imap = {}
for rel, src in mods.items():
    def rw(m):
        tgt = posixpath.normpath(posixpath.join(posixpath.dirname(rel), m.group(2)))
        return f"{m.group(1)}'{key_for(tgt)}'"
    src = re.sub(r"""((?:from|import)\s*)['"](\.{1,2}/[^'"]+)['"]""", rw, src)
    imap[key_for(rel)] = "data:text/javascript;base64," + base64.b64encode(src.encode()).decode()
html = open(os.path.join(WEB, "index.html"), encoding="utf8").read()
layout = open(os.path.join(WEB, "layout.json"), encoding="utf8").read()
import json
html = re.sub(r'<script type="importmap">.*?</script>', '<script type="importmap">' + json.dumps({"imports": imap}) + "</script>", html, flags=re.S)
html = html.replace('<script type="module" src="viewer.js"></script>',
                    '<script id="layout-data" type="application/json">' + layout.replace("</", "<\\/") + '</script>\n<script type="module">import "app/viewer.js";</script>')
os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
html = html.replace('href="docs.html"', 'href="docs.html" title="docs.html sits next to this file in dist/"')
import shutil; shutil.copy(os.path.join(WEB, "docs.html"), os.path.join(ROOT, "dist", "docs.html")); shutil.copytree(os.path.join(WEB, "drawings"), os.path.join(ROOT, "dist", "drawings"), dirs_exist_ok=True)
out = os.path.join(ROOT, "dist", "standalone.html")
open(out, "w", encoding="utf8").write(html)
print(out, f"{os.path.getsize(out)/1e6:.2f} MB", len(imap), "modules")
