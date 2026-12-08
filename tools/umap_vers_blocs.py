#!/usr/bin/env python3
"""Convertit un export uMap (.umap ou .geojson) en data/blocs.json pour l'appli.

Usage :
    python3 tools/umap_vers_blocs.py export.umap [data/blocs.json]

Les infos déjà saisies dans data/blocs.json (passages, notes, accès...) sont
conservées : seuls le nom, la position et les photos sont mis à jour depuis uMap.
"""
import json
import re
import sys
from pathlib import Path

IMG = re.compile(r"\{\{\s*(https?://[^}|\s]+)")
LIEN = re.compile(r"\[\[\s*(https?://[^\]|\s]+)")

# Points qui ne sont pas des blocs (repères d'accès)
REPERES = {"entrée": "acces"}


def features(doc):
    if doc.get("type") == "umap":
        for layer in doc.get("layers", []):
            yield from layer.get("features", [])
    else:
        yield from doc.get("features", [])


def photos_de(props):
    urls = []
    if props.get("url"):
        urls.append(props["url"].strip())
    urls += IMG.findall(props.get("description", ""))
    uniques = []
    for u in urls:
        if u not in uniques:
            uniques.append(u)
    # supprime une URL tronquée (préfixe strict d'une autre)
    return [u for u in uniques if not any(o != u and o.startswith(u) for o in uniques)]


def slug(nom, deja):
    base = re.sub(r"[^a-z0-9]+", "-", nom.lower()
                  .translate(str.maketrans("àâäéèêëîïôöùûüç", "aaaeeeeiioouuuc"))).strip("-") or "bloc"
    s, i = base, 2
    while s in deja:
        s, i = f"{base}-{i}", i + 1
    deja.add(s)
    return s


def main():
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2] if len(sys.argv) > 2 else "data/blocs.json")
    ancien, site_prec = {}, {}
    if dst.exists():
        prec = json.loads(dst.read_text("utf-8"))
        site_prec = prec.get("site", {})
        for b in prec["blocs"]:
            ancien[b.get("umap_id") or "sans-umap:" + b["id"]] = b

    doc = json.loads(src.read_text("utf-8"))
    blocs, ids = [], set()
    for i, f in enumerate(features(doc)):
        if f.get("geometry", {}).get("type") != "Point":
            continue
        p = f.get("properties", {})
        lon, lat = f["geometry"]["coordinates"][:2]
        brut = (p.get("name") or "").strip()
        nom = brut if brut and brut != "?" else "Bloc sans nom"
        uid = f.get("id") or f"pt{i}"
        prev = ancien.pop(uid, {})
        b = dict(prev)  # garde tout ce qui a été saisi (topo, passages, notes...)
        b.update({
            "id": prev.get("id") or slug(nom, ids),
            "umap_id": uid,
            # l'appli n'affiche que tes photos (dossier photos/, voir importer_photos.py) ;
            # les liens photo de uMap sont seulement gardés pour mémoire
            "photos": [u for u in prev.get("photos", []) if u.startswith("photos/")],
            "photos_umap": photos_de(p),
            "liens": LIEN.findall(p.get("description", "")),
        })
        if prev.get("topo"):
            # nom et position du livret topo prioritaires
            if nom != b.get("nom"):
                b["nom_umap"] = nom
        else:
            b.update({
                "nom": nom,
                "type": REPERES.get(nom.lower(), "bloc"),
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "a_verifier": (not brut or brut == "?" or brut.lower().startswith("photo")),
            })
        for k, v in (("description", ""), ("acces", ""), ("passages", [])):
            b.setdefault(k, v)
        ids.add(b["id"])
        blocs.append(b)
    # points absents de uMap mais présents dans le topo : on les garde
    blocs += [b for uid, b in ancien.items() if uid.startswith("sans-umap:") or b.get("topo")]

    out = {
        "site": {
            **site_prec,
            "nom": "Blocs de Gages",
            "source": doc.get("uri") or "https://umap.openstreetmap.fr/fr/map/blocs-de-gages_680419",
        },
        "blocs": blocs,
    }
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    sys.path.insert(0, str(Path(__file__).resolve().parent)); import donnees_js; donnees_js.ecrire(out)  # version double-clic
    print(f"{len(blocs)} points écrits dans {dst}")


if __name__ == "__main__":
    main()
