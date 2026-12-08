# Blocs de Gages — appli téléphone

Application web installable (PWA) pour trouver, identifier et rejoindre les blocs d'escalade de Gages. Elle fonctionne sur Android et iPhone, sans passer par les stores, et marche hors ligne une fois préparée.

## Ce que fait l'appli

- **Carte** sur fond photo aérienne IGN (ou plan IGN) avec ta position GPS. Les 22 blocs du topo y portent leur numéro (pastilles ocre) ; les autres points de la carte uMap sont en gris.
- **« Quel bloc devant moi ? »** : montre les 4 blocs les plus proches de toi avec leur photo, pour comparer avec ce que tu as sous les yeux.
- **Liste** des blocs triée par distance (depuis toi, ou depuis l'entrée du site), avec recherche et filtres Favoris / Faits / À faire.
- **Fiche de bloc** : tes photos (dont les tracés des voies sur l'enclume et la dalle à Garrigou), passages avec leur code couleur de difficulté, altitude, what3words, distance et flèche de direction en direct (boussole), bouton « Itinéraire » vers Google Maps, coordonnées à copier, favori ★ et « fait » ✓ (gardés sur le téléphone).
- **Le site** : carte des blocs, code couleur des difficultés, règles de sécurité, respect du site Natura 2000, numéros d'urgence et contacts, repris du livret.
- **Hors ligne** : le menu ☰ propose « Préparer la sortie hors ligne », qui télécharge les fonds de carte et toutes les photos.

## Mettre l'appli en ligne avec GitHub Pages (gratuit)

Le GPS et l'installation sur le téléphone exigent une adresse en **https** : GitHub Pages la fournit.

**Première mise en ligne**
1. Sur https://github.com, crée un dépôt (bouton **New**) : nom `blocs-gages`, visibilité **Public** (GitHub Pages gratuit exige un dépôt public), coche **Add a README file**.
2. Dans le dépôt : **Add file → Upload files**. Glisse **le contenu** du dossier `gages-app` (pas le dossier lui-même) : `index.html` doit se retrouver à la racine du dépôt. Clique **Commit changes**.
3. **Settings → Pages** : *Source* = **Deploy from a branch**, *Branch* = **main**, dossier **/ (root)**, puis **Save**.
4. Après une ou deux minutes, l'adresse s'affiche en haut de la page Pages : `https://TON-NOM.github.io/blocs-gages/`.

Le fichier `.nojekyll` (vide) indique à GitHub de servir les fichiers tels quels. S'il n'apparaît pas dans le dépôt après l'envoi, crée-le dans le dépôt avec **Add file → Create new file**, nom `.nojekyll`, contenu vide.

**Mettre à jour l'appli**
- Pour changer un fichier : ouvre-le dans le dépôt, clique sur le crayon, modifie, **Commit changes**.
- Pour remplacer des fichiers ou ajouter des photos : **Add file → Upload files**, glisse les nouveaux fichiers (même nom = remplacement), **Commit changes**.
- La nouvelle version est en ligne une à deux minutes après.

Ensuite, ouvre l'adresse sur ton téléphone puis :
- iPhone (Safari) : bouton Partager → « Sur l'écran d'accueil ».
- Android (Chrome) : menu ⋮ → « Installer l'application ».

## Sur PC

C'est la même appli : sur un grand écran (ordinateur, tablette à l'horizontale), elle se réorganise toute seule. La liste des blocs est à gauche, la carte au centre et la fiche du bloc à droite. Les boutons « Le site » et « Hors ligne & installation » sont en haut. Le guidage à la boussole et « Quel bloc devant moi ? » sont masqués, car ils ne servent que sur le terrain.

Trois façons de l'utiliser sur PC :
- **En ligne** : ouvre l'adresse GitHub Pages dans Edge, Chrome ou Firefox.
- **Comme un logiciel** : dans Edge ou Chrome, sur l'adresse GitHub Pages, clique sur l'icône « Installer » à droite de la barre d'adresse (ou menu ⋯ → Applications → Installer). L'appli s'ouvre alors dans sa propre fenêtre, avec une icône dans le menu Démarrer.
- **Sans rien mettre en ligne** : décompresse le zip et double-clique sur `index.html`. Il faut une connexion internet pour la carte ; la liste, les fiches et les photos s'affichent dans tous les cas.

## Données du livret topo

Les infos du livret « Topo Blocs de Gages » sont dans `tools/topo_gages.json` (numéro, coordonnées, altitude, what3words, passages).

## Photos

L'appli n'affiche que tes photos, rangées dans `photos/` (redimensionnées à 1280 px pour le téléphone, elles marchent sans réseau). La correspondance photo → bloc est dans `tools/photos_map.json` ; la première photo de chaque liste est la photo principale.

Pour ajouter ou changer des photos : mets-les dans ton dossier « photos app », complète `tools/photos_map.json`, puis lance :

```
python3 tools/importer_photos.py "E:/topo escalade blocs/photos/photos app"
```

Pour compléter les passages (noms, cotations exactes), modifie `tools/topo_gages.json`, puis lance :

```
python3 tools/integrer_topo.py
```

Un passage s'écrit ainsi (le niveau est l'un de : facile, peu difficile, assez difficile, difficile, très difficile) :

```json
{"nom": "La traversée", "niveau": "facile", "cotation": "3a", "description": "tracé jaune"}
```

## Compléter les fiches

Toutes les infos de l'appli sont dans `data/blocs.json`. Pour chaque bloc tu peux aussi remplir :

```json
"description": "Gros bloc en calcaire gris, réception plate.",
"acces": "À 20 m à gauche du sentier après le noyer.",
"passages": [
  { "nom": "Face nord", "cotation": "5c", "description": "Assis" },
  { "nom": "Arête", "cotation": "6a+" }
]
```

Après une modification, lance `python3 tools/donnees_js.py` (pour la version double-clic), puis envoie les fichiers modifiés sur GitHub (Add file → Upload files). Les téléphones récupèrent les nouvelles données au lancement suivant.

Si tu modifies le code (`app.js`, `style.css`, `index.html`), change aussi `const VERSION = "v1"` en `"v2"` dans `sw.js`, sinon les téléphones garderont l'ancienne version en cache.

## Resynchroniser depuis uMap

Si tu continues à placer les blocs dans uMap : exporte la carte (Partager → Télécharger → « Sauvegarde complète » .umap ou GeoJSON), puis :

```
python3 tools/umap_vers_blocs.py export.umap data/blocs.json
```

Le script ajoute les nouveaux points et met à jour les positions (hors blocs du topo). Il ne touche pas à tes photos. Il **conserve** tout ce qui vient du topo (noms, numéros, positions, passages) et ce que tu as saisi. Relance ensuite `python3 tools/integrer_topo.py`.

## Points à vérifier dans les données

Rapprochement topo ↔ carte uMap :
- **n° 8 La dalle pédagogique** : même position que le point uMap « love over gold ». J'ai considéré que c'est le même bloc.
- **n° 14 Le dolmen** : même position que le point uMap « Tank ». Même hypothèse.
- **n° 13 Le précepteur répétitif** : absent de la carte uMap, ajouté avec les coordonnées du topo (à 2 m du menhir).
- **n° 21 L'hélicon méridional** : pas de coordonnées dans le topo. Placé à côté du lapiaz incliné, d'après la carte. Position à relever sur place.
- **n° 15 Le petit violent** : pas de coordonnées dans le topo (sa page les partage avec le dynamomètre). La position uMap est conservée.

Passages : seuls l'enclume (7), le dolmen (5) et la dalle à Garrigou (6) ont des tracés dans le topo. Les listes numérotées du livret sont vides, donc les passages sont décrits par leur couleur et leur position. Les couleurs orangées de l'enclume ont été lues comme « facile » (jaune).

Carte uMap : 2 points sans nom et un point « photo 5 » (en gris, « nom à confirmer »). « entrée » est un repère d'accès. Lien photo tronqué corrigé sur « Le cordyle occidental ».

## Limites connues

- Toutes les photos sont dans l'appli : plus aucune dépendance à zaclys.com.
- 13 points n'ont pas encore de photo (voir la liste dans l'appli : vignette vide).
- Sous les arbres, le GPS d'un téléphone est précis à 5–15 m environ, alors que certains blocs sont à 10 m les uns des autres. D'où la comparaison par photo pour confirmer.
- La boussole demande une autorisation sur iPhone (au premier appui sur « Me guider »).
