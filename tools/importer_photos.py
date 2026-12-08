#!/usr/bin/env python3
"""Importe tes photos dans l'appli (redimensionnées pour le téléphone).

Usage : python3 tools/importer_photos.py "dossier des photos"
La correspondance photo -> bloc est dans tools/photos_map.json (la 1re photo de la liste
est la photo principale). Les blocs absents de cette liste n'ont pas de photo.
"""
import json, re, sys, unicodedata
from pathlib import Path
from PIL import Image, ImageOps

RACINE = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
carte = json.loads((RACINE / "tools/photos_map.json").read_text("utf-8"))
dst = RACINE / "photos"
dst.mkdir(exist_ok=True)

def slug(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

data = json.loads((RACINE / "data/blocs.json").read_text("utf-8"))
utilisees = set()
for b in data["blocs"]:
    chemins = []
    for i, f in enumerate(carte.get(b["id"], []), 1):
        im = ImageOps.exif_transpose(Image.open(src / f)).convert("RGB")
        im.thumbnail((1280, 1280), Image.LANCZOS)
        nom = f"{slug(b['id'])}-{i}.jpg"
        im.save(dst / nom, quality=76, optimize=True, progressive=True)
        chemins.append(f"photos/{nom}")
        utilisees.add(f)
    b["photos"] = chemins
    b.get("topo", {}).pop("fiche", None)
    b.get("topo", {}).pop("panorama", None)
(RACINE / "data/blocs.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent)); import donnees_js; donnees_js.ecrire(data)  # version double-clic
reste = sorted(p.name for p in src.iterdir() if p.is_file() and p.name not in utilisees)
print(f"{len(utilisees)} photos importées. Non attribuées : {reste}")
print("Blocs sans photo :", [b["nom"] for b in data["blocs"] if not b["photos"]])
