#!/usr/bin/env python3
"""Recopie data/blocs.json dans data/blocs.js.

data/blocs.js permet d'ouvrir l'appli par simple double-clic sur index.html (sans serveur).
Les autres scripts l'appellent automatiquement ; tu peux aussi le lancer seul :
    python3 tools/donnees_js.py
"""
import json
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent


def ecrire(data=None):
    if data is None:
        data = json.loads((RACINE / "data/blocs.json").read_text("utf-8"))
    js = "/* Généré automatiquement depuis blocs.json : ne pas modifier à la main. */\nwindow.BLOCS_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n"
    (RACINE / "data/blocs.js").write_text(js, "utf-8")


if __name__ == "__main__":
    ecrire()
    print("data/blocs.js mis à jour")
