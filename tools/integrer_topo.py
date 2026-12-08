#!/usr/bin/env python3
"""Fusionne les données du livret topo (tools/topo_gages.json) dans data/blocs.json.

Usage : python3 tools/integrer_topo.py
À relancer après chaque resynchronisation depuis uMap.
"""
import json
import sys
import re
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
DATA = RACINE / "data" / "blocs.json"
TOPO = RACINE / "tools" / "topo_gages.json"

NIVEAUX = {
    "facile": {"couleur": "#f2d21b", "plage": "2a à 3a"},
    "peu difficile": {"couleur": "#6ab04c", "plage": "3a à 4a"},
    "assez difficile": {"couleur": "#1fa8e0", "plage": "4a à 5a"},
    "difficile": {"couleur": "#e8312a", "plage": "4c à 6a"},
    "très difficile": {"couleur": "#111111", "plage": "5c et plus"},
}

SITE = {
    "nom": "Blocs de Gages",
    "commune": "Gages-le-Bas · Montrozier — Causse Comtal, Aveyron",
    "presentation": [
        "Le site des blocs de Gages est un ensemble d'environ 6 hectares qui fait partie du noyau est du site Natura 2000 « Causse Comtal ».",
        "Il correspond à un relief géologique particulier issu de l'érosion des structures sédimentaires calcaires du Causse Comtal. Le calcaire dolomitique, soumis à une forte dissolution, forme cet ensemble de blocs aux aspects de ruines.",
        "La roche, carbonate de calcium et de magnésium, s'érode de manière irrégulière et laisse apparaître trous et fissures : un terrain de jeu idéal pour les grimpeurs.",
        "Clin d'œil : la magnésie, cette poudre blanche qui assèche les mains des grimpeurs, est issue de cette roche.",
    ],
    "respect": [
        "Ne prélevez ni minéraux, ni végétaux, ni animaux.",
        "Ne déposez, n'abandonnez, ne jetez aucun déchet.",
        "Ne faites pas de feu.",
        "Les véhicules à moteur ne sont pas autorisés.",
        "Ne faites pas de marque ni de trace sur les rochers.",
        "Soyez discrets.",
    ],
    "securite": [
        "Grimpeur et pareur vérifient que le bloc est adapté à leur niveau : hauteur, difficulté, exposition, descente.",
        "Savoir renoncer à un passage présentant un mouvement traumatisant ou une chute délicate.",
        "Vérifier que la surface de réception est dégagée.",
        "Situer la zone de réception d'une chute pour placer un ou plusieurs tapis et/ou solliciter une parade.",
        "Apprendre à parer seul et à plusieurs : mains proches du grimpeur, au-dessus de la taille, appuis stables, jambes décalées.",
        "Ne pas grimper au-dessus ou au-dessous d'autrui.",
        "Nettoyer ses chaussons au départ d'un bloc.",
    ],
    "avertissement": "L'escalade dans un site naturel ne s'effectue pas dans un espace aseptisé. Les usagers supportent les conséquences des dommages subis ou causés du fait de leur imprudence ou de l'inadaptation de leur comportement à l'état naturel des lieux.",
    "urgence": [{"num": "18", "nom": "Pompiers"}, {"num": "112", "nom": "Urgences (Europe)"}],
    "contacts": [
        {"nom": "Mairie de Montrozier", "tel": "05 65 42 29 32"},
        {"nom": "Association Comtal Vertical", "tel": ""},
        {"nom": "Rural Concept, animateur Natura 2000", "tel": ""},
    ],
    "natura2000": "Site Natura 2000 Causse Comtal (FR7300868), 380 ha.",
    "niveaux": NIVEAUX,
    "images": {
        "carte": "photos/carte-des-blocs.jpg",
    },
    "credits": "Topo et cartographie : Christian Arlès. Droits d'utilisation et de reproduction : Comtal Vertical.",
}


def cle(s):
    s = s.lower().strip()
    s = re.sub(r"^(le|la|l'|l’|les)\s*", "", s)
    return re.sub(r"\s+", " ", s)


def main():
    data = json.loads(DATA.read_text("utf-8"))
    topo = json.loads(TOPO.read_text("utf-8"))["blocs"]
    blocs = data["blocs"]
    par_nom = {cle(b.get("nom_umap") or b["nom"]): b for b in blocs}

    for t in topo:
        b = par_nom.get(cle(t["umap"])) if t.get("umap") else None
        if b is None:
            b = next((x for x in blocs if x.get("topo", {}).get("n") == t["n"]), None)
        if b is None:
            b = {"id": re.sub(r"[^a-z0-9]+", "-", cle(t["nom"]).translate(str.maketrans("àâéèêëîïôöùûüç", "aaeeeeiioouuuc"))).strip("-"),
                 "umap_id": None, "type": "bloc", "photos": [], "liens": [], "description": "", "acces": "", "passages": []}
            blocs.append(b)
        if b.get("nom") and b["nom"] != t["nom"] and not b.get("nom_umap"):
            b["nom_umap"] = b["nom"]
        b["nom"] = t["nom"]
        b["a_verifier"] = False
        if "lat" in t:
            b["lat"], b["lon"] = t["lat"], t["lon"]
        b["topo"] = {
            "n": t["n"],
            "page": t["page"],
            "altitude": t.get("alt"),
            "w3w": t.get("w3w"),
            "position_approx": bool(t.get("approx")),
            "note_passages": t.get("note_passages", ""),
        }
        if t.get("passages"):
            b["passages"] = [dict(p, **{"couleur": NIVEAUX[p["niveau"]]["couleur"]}) for p in t["passages"]]

    # ordre : blocs du topo par numéro, puis les autres par nom
    blocs.sort(key=lambda b: (0, b["topo"]["n"]) if b.get("topo") else (1, b["nom"].lower()))
    data["site"] = dict(data.get("site", {}), **SITE)
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
    sys.path.insert(0, str(Path(__file__).resolve().parent)); import donnees_js; donnees_js.ecrire(data)  # version double-clic
    print(f"{sum(1 for b in blocs if b.get('topo'))} blocs du topo intégrés, {len(blocs)} points au total")


if __name__ == "__main__":
    main()
