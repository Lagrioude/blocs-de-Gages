/* Blocs de Gages — appli web installable (PWA) */
(() => {
  "use strict";

  // ---------- Réglages ----------
  const IGN = (layer, fmt) =>
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0" +
    `&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=${fmt}`;
  const FONDS = {
    photo: { nom: "Photo aérienne", url: IGN("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg") },
    plan: { nom: "Plan IGN", url: IGN("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png") },
  };
  const ZOOM_NATIF = 19;
  const ZOOM_ETIQUETTES = 19;
  const RAYON_ARRIVEE = 8; // mètres

  // ---------- État ----------
  let site = null;
  let blocs = [];
  let moi = null;            // {lat, lon, acc, t}
  let cap = null;            // orientation du téléphone (degrés, 0 = nord)
  let watchId = null;
  let blocOuvert = null;
  let cible = null;          // bloc vers lequel on guide
  let filtre = "tous";
  let fondActif = "photo";
  const marqueurs = new Map();

  const $ = (s) => document.querySelector(s);
  const grandEcran = window.matchMedia("(min-width: 980px)");
  const estPC = () => grandEcran.matches;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  let favoris = new Set(store.get("gages.favoris", []));
  let faits = new Set(store.get("gages.faits", []));

  // ---------- Géométrie ----------
  const rad = (d) => (d * Math.PI) / 180;
  function distance(a, b) {
    const R = 6371000;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function azimut(a, b) {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }
  const DIRS = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];
  const direction = (deg) => DIRS[Math.round(deg / 45) % 8];
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  // ---------- Utilitaires UI ----------
  let toastT;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2800);
  }
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v != null) n.setAttribute(k, v);
    }
    for (const c of kids) if (c != null) n.append(c);
    return n;
  }
  function img(src, cls, alt) {
    const i = el("img", { class: cls, src, alt: alt || "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
    i.addEventListener("error", () => { i.style.visibility = "hidden"; }, { once: true });
    return i;
  }
  const libelleType = (b) => b.type === "acces" ? "Repère d'accès"
    : b.topo ? `Bloc n° ${b.topo.n} du topo`
    : b.a_verifier ? "Bloc hors topo · nom à confirmer" : "Bloc hors topo";
  const NIV = () => (site && site.niveaux) || {};
  function pastille(niveau) {
    const n = NIV()[niveau];
    return el("span", { class: "niv", style: `--c:${n ? n.couleur : "#999"}`, title: niveau }, "");
  }

  // ---------- Carte ----------
  const map = L.map("map", { zoomControl: false, maxZoom: 21, attributionControl: true });
  const couches = {};
  for (const [k, f] of Object.entries(FONDS)) {
    couches[k] = L.tileLayer(f.url, {
      maxZoom: 21, maxNativeZoom: ZOOM_NATIF,
      attribution: '&copy; <a href="https://www.ign.fr" target="_blank" rel="noopener">IGN</a>',
    });
  }
  couches[fondActif].addTo(map);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.control.scale({ imperial: false, position: "topleft" }).addTo(map);

  let meMarker = null, meCercle = null, ligneGuide = null;

  function majEtiquettes() {
    document.getElementById("map").classList.toggle("labels-off", map.getZoom() < ZOOM_ETIQUETTES);
  }
  map.on("zoomend", majEtiquettes);

  function classePin(b) {
    let c = "pin";
    if (b.type === "acces") c += " acces";
    else if (b.topo) c += " topo";
    else if (b.a_verifier) c += " verif";
    if (faits.has(b.id)) c += " fait";
    return c;
  }
  function iconePin(b, sel) {
    const n = b.topo ? b.topo.n : "";
    const t = b.topo ? 26 : 16;
    return L.divIcon({ className: "", html: `<div class="${classePin(b)}${sel ? " sel" : ""}">${n}</div>`, iconSize: [t, t], iconAnchor: [t / 2, t / 2] });
  }
  function dessinerMarqueurs() {
    for (const b of blocs) {
      const m = L.marker([b.lat, b.lon], {
        icon: iconePin(b, false),
        title: b.nom, keyboard: true, zIndexOffset: b.topo ? 500 : 0,
      }).addTo(map);
      m.bindTooltip(b.nom, { permanent: true, direction: "top", offset: [0, b.topo ? -14 : -9], className: "lbl" + (b.topo ? "" : " lbl-mini") });
      m.on("click", () => ouvrirFiche(b));
      marqueurs.set(b.id, m);
    }
  }
  function majPin(b) {
    const m = marqueurs.get(b.id);
    if (!m) return;
    const sel = blocOuvert && blocOuvert.id === b.id ? " sel" : "";
    m.setIcon(iconePin(b, !!sel));
  }

  $("#btn-couche").addEventListener("click", () => {
    map.removeLayer(couches[fondActif]);
    fondActif = fondActif === "photo" ? "plan" : "photo";
    couches[fondActif].addTo(map);
    toast(FONDS[fondActif].nom);
  });

  // ---------- Localisation ----------
  function demarrerGPS(silencieux) {
    if (!("geolocation" in navigator)) { if (!silencieux) toast("Ce téléphone ne donne pas sa position."); return false; }
    if (watchId != null) return true;
    watchId = navigator.geolocation.watchPosition(
      (p) => {
        moi = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
        store.set("gages.gps", true);
        majMoi();
      },
      (e) => {
        if (e.code === 1) {
          toast("Localisation refusée. Autorise-la dans les réglages du navigateur.");
          store.set("gages.gps", false);
          navigator.geolocation.clearWatch(watchId); watchId = null;
          $("#btn-locate").classList.remove("on");
        } else if (!silencieux) toast("Position introuvable pour l'instant. Réessaie à découvert.");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    $("#btn-locate").classList.add("on");
    return true;
  }

  let premierCentrage = true;
  function majMoi() {
    const ll = [moi.lat, moi.lon];
    if (!meMarker) {
      meCercle = L.circle(ll, { radius: moi.acc, color: "#2b7de9", weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
      meMarker = L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
    } else {
      meMarker.setLatLng(ll); meCercle.setLatLng(ll).setRadius(moi.acc);
    }
    if (premierCentrage && voulaitCentrer) { map.setView(ll, Math.max(map.getZoom(), 18)); premierCentrage = false; }
    majGuidage();
    if ($("#vue-liste").classList.contains("active")) rendreListe();
  }

  let voulaitCentrer = false;
  $("#btn-locate").addEventListener("click", () => {
    voulaitCentrer = true;
    if (moi && Date.now() - moi.t < 30000) map.setView([moi.lat, moi.lon], Math.max(map.getZoom(), 18));
    else { premierCentrage = true; demarrerGPS(false); toast("Recherche de ta position…"); }
  });

  // Orientation (boussole)
  let orientationOk = false;
  function surOrientation(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;
    else if (e.absolute && typeof e.alpha === "number") h = 360 - e.alpha;
    if (h == null) return;
    const ecran = (screen.orientation && screen.orientation.angle) || 0;
    cap = (h + ecran + 360) % 360;
    majGuidage();
  }
  async function demarrerBoussole() {
    if (orientationOk) return;
    try {
      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== "granted") return;
      }
      if ("ondeviceorientationabsolute" in window) window.addEventListener("deviceorientationabsolute", surOrientation);
      else window.addEventListener("deviceorientation", surOrientation);
      orientationOk = true;
    } catch { /* pas de boussole : la flèche reste orientée par rapport au nord */ }
  }

  let wakeLock = null;
  async function garderEcranAllume() {
    try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
  }

  // ---------- Guidage ----------
  function majGuidage() {
    if (cible && moi) {
      const pts = [[moi.lat, moi.lon], [cible.lat, cible.lon]];
      if (!ligneGuide) ligneGuide = L.polyline(pts, { color: "#c98e1c", weight: 4, dashArray: "6 8", interactive: false }).addTo(map);
      else ligneGuide.setLatLngs(pts);
    }
    const b = blocOuvert;
    if (!b) return;
    const guide = $("#fiche-guide");
    if (!moi) {
      $("#fiche-dist").textContent = "—";
      $("#fiche-cap").textContent = watchId != null ? "Recherche de ta position…" : "Active la localisation pour être guidé";
      $("#fleche").style.transform = "";
      return;
    }
    const d = distance(moi, b), az = azimut(moi, b);
    const precision = `précision ±${Math.round(moi.acc)} m`;
    if (d <= Math.max(RAYON_ARRIVEE, Math.min(moi.acc, 15))) {
      guide.classList.add("proche");
      $("#fiche-dist").textContent = "Tu y es";
      $("#fiche-cap").textContent = `À moins de ${Math.round(Math.max(d, 1))} m · ${precision}. Compare avec la photo.`;
    } else {
      guide.classList.remove("proche");
      $("#fiche-dist").textContent = fmtDist(d);
      $("#fiche-cap").textContent = `Direction ${direction(az)} · ${precision}`;
    }
    const rot = cap == null ? az : az - cap;
    $("#fleche").style.transform = `rotate(${rot}deg)`;
    document.querySelector("#boussole .nord").style.transform = cap == null ? "" : `rotate(${-cap}deg)`;

  }

  // ---------- Tiroirs (fiche, menu, identification) ----------
  function recalerCarte() { setTimeout(() => map.invalidateSize({ pan: false }), 220); }
  function ouvrirTiroir(id) {
    for (const s of document.querySelectorAll(".sheet")) s.hidden = s.id !== id;
    const app = $("#app");
    if (!app.classList.contains("panneau-ouvert")) { app.classList.add("panneau-ouvert"); recalerCarte(); }
    $("#btn-site-pc").classList.toggle("on", id === "site");
    $("#btn-menu-pc").classList.toggle("on", id === "menu");
  }
  function fermerTiroirs() {
    for (const s of document.querySelectorAll(".sheet")) s.hidden = true;
    $("#app").classList.remove("panneau-ouvert");
    $("#btn-site-pc").classList.remove("on");
    $("#btn-menu-pc").classList.remove("on");
    recalerCarte();
    if (blocOuvert) { const b = blocOuvert; blocOuvert = null; majPin(b); marquerListe(); }
  }
  function marquerListe() {
    for (const li of document.querySelectorAll("#liste li[data-id]"))
      li.classList.toggle("actif", !!blocOuvert && li.dataset.id === blocOuvert.id);
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) {
      if (location.hash && history.state && history.state.gages) history.back();
      else { fermerTiroirs(); if (location.hash) history.replaceState(null, "", location.pathname + location.search); }
    }
  });
  window.addEventListener("popstate", () => {
    const id = decodeURIComponent(location.hash.slice(1));
    const b = blocs.find((x) => x.id === id);
    if (b) ouvrirFiche(b, false); else fermerTiroirs();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermerTiroirs(); });

  // ---------- Fiche ----------
  function ouvrirFiche(b, pousser = true) {
    const ancien = blocOuvert;
    blocOuvert = b;
    if (ancien) majPin(ancien);
    majPin(b);

    $("#fiche-type").textContent = libelleType(b);
    $("#fiche-nom").textContent = b.nom;

    const ph = $("#fiche-photos");
    ph.replaceChildren();
    const toutes = b.photos;
    ph.classList.toggle("multi", toutes.length > 1);
    for (const [i, u] of toutes.entries()) {
      const a = el("a", { href: u, target: "_blank", rel: "noopener", "aria-label": `Photo ${i + 1} de ${b.nom}, en grand` });
      const im = img(u, "", `Photo de ${b.nom}`);
      im.loading = "eager";
      im.addEventListener("error", () => a.replaceWith(el("div", { class: "photo-ko" }, "Photo indisponible. Prépare la sortie hors ligne depuis le menu quand tu as du réseau.")), { once: true });
      a.append(im); ph.append(a);
    }
    if (!toutes.length) ph.append(el("div", { class: "photo-ko" }, "Pas encore de photo pour ce bloc."));
    if (b.topo && b.topo.position_approx) ph.append(el("p", { class: "muted small approx" }, "Position GPS approximative : ce bloc est juste à côté du lapiaz incliné."));

    const pano = $("#fiche-pano");
    pano.replaceChildren();
    pano.hidden = !(b.topo && b.topo.panorama);
    if (b.topo && b.topo.panorama) {
      pano.append(el("h3", {}, "Où est-il sur la falaise ?"),
        el("a", { href: b.topo.panorama, target: "_blank", rel: "noopener" }, img(b.topo.panorama, "pano-img", `Vue d'ensemble du site, bloc ${b.topo.n} entouré en rouge`)),
        el("p", { class: "muted small" }, `Le bloc ${b.topo.n} est entouré en rouge sur la vue d'ensemble.` + (b.topo.position_approx ? " Sa position GPS n'est pas relevée dans le topo : le point sur la carte est approximatif, à côté du lapiaz incliné." : "")));
    }

    majToggles();

    const pass = $("#fiche-passages");
    pass.replaceChildren();
    if (b.passages && b.passages.length) {
      const ul = el("ul", { class: "passages" });
      for (const p of b.passages) {
        const plage = p.cotation || (NIV()[p.niveau] ? NIV()[p.niveau].plage : "");
        ul.append(el("li", {},
          el("span", { class: "pass-g" }, p.niveau ? pastille(p.niveau) : null,
            el("span", {}, el("strong", {}, p.nom || "Passage"), p.description ? el("span", { class: "muted small" }, ` · ${p.description}`) : null)),
          el("span", { class: "cot" }, p.cotation || (p.niveau ? p.niveau[0].toUpperCase() + p.niveau.slice(1) : "?"), plage && !p.cotation ? el("small", {}, plage) : null)));
      }
      pass.append(ul);
      if (b.topo && b.topo.note_passages) pass.append(el("p", { class: "muted small" }, b.topo.note_passages));
    } else {
      pass.append(el("p", { class: "vide-info" }, b.topo ? "Le topo ne trace pas encore de passages sur ce bloc." : "Ce bloc n'est pas décrit dans le topo papier."));
    }
    const desc = $("#fiche-desc");
    desc.replaceChildren();
    if (b.description) desc.append(el("p", {}, b.description));
    if (b.acces) desc.append(el("p", { class: "small" }, el("strong", {}, "Accès : "), b.acces));

    $("#fiche-coords").textContent = `${b.lat.toFixed(6)}, ${b.lon.toFixed(6)}`;
    const extra = $("#fiche-extra");
    extra.replaceChildren();
    if (b.topo && b.topo.altitude) extra.append(el("dt", {}, "Altitude"), el("dd", {}, `${String(b.topo.altitude).replace(".", ",")} m`));
    if (b.topo && b.topo.w3w) extra.append(el("dt", {}, "what3words"), el("dd", {}, el("a", { class: "lien", href: `https://w3w.co/${b.topo.w3w}`, target: "_blank", rel: "noopener" }, `///${b.topo.w3w}`)));
    const sansArt = (x) => norm(x).replace(/^(le |la |l'|les )/, "").trim();
    if (b.nom_umap && sansArt(b.nom_umap) !== sansArt(b.nom)) extra.append(el("dt", {}, "Nom sur la carte uMap"), el("dd", {}, b.nom_umap));
    const liens = $("#fiche-liens");
    liens.replaceChildren();
    for (const l of (b.liens || []).filter((l) => !(b.topo && b.topo.w3w && l.includes("w3w")))) liens.append(el("p", { class: "small" }, el("a", { href: l, target: "_blank", rel: "noopener", class: "lien" }, l.includes("w3w") ? "Voir sur what3words" : l)));

    $("#btn-itineraire").href = `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lon}&travelmode=walking`;
    $("#btn-guider").textContent = cible && cible.id === b.id ? "Guidage en cours" : "Me guider";

    ouvrirTiroir("fiche");
    $("#fiche .sheet-body").scrollTop = 0;
    marquerListe();
    if (estPC()) {
      setTimeout(() => map.flyTo([b.lat, b.lon], Math.max(map.getZoom(), 19), { duration: 0.6 }), 230);
      const li = document.querySelector(`#liste li[data-id="${CSS.escape(b.id)}"]`);
      if (li) li.scrollIntoView({ block: "nearest" });
    }
    if (pousser) history.pushState({ gages: 1 }, "", "#" + encodeURIComponent(b.id));
    if (store.get("gages.gps", false)) demarrerGPS(true);
    majGuidage();
  }

  function majToggles() {
    const b = blocOuvert;
    $("#btn-fav").setAttribute("aria-pressed", String(favoris.has(b.id)));
    $("#btn-fait").setAttribute("aria-pressed", String(faits.has(b.id)));
  }
  $("#btn-fav").addEventListener("click", () => {
    const id = blocOuvert.id;
    favoris.has(id) ? favoris.delete(id) : favoris.add(id);
    store.set("gages.favoris", [...favoris]); majToggles();
    toast(favoris.has(id) ? "Ajouté aux favoris" : "Retiré des favoris");
  });
  $("#btn-fait").addEventListener("click", () => {
    const id = blocOuvert.id;
    faits.has(id) ? faits.delete(id) : faits.add(id);
    store.set("gages.faits", [...faits]); majToggles(); majPin(blocOuvert);
    toast(faits.has(id) ? "Marqué comme fait" : "Retiré des blocs faits");
  });
  $("#btn-guider").addEventListener("click", async () => {
    cible = blocOuvert;
    $("#btn-guider").textContent = "Guidage en cours";
    await demarrerBoussole();
    demarrerGPS(false);
    garderEcranAllume();
    majGuidage();
  });
  $("#btn-voir").addEventListener("click", () => {
    const b = blocOuvert;
    afficherVue("vue-carte");
    history.back();
    setTimeout(() => { map.setView([b.lat, b.lon], 20); blocOuvert = b; majPin(b); setTimeout(() => { blocOuvert = null; majPin(b); }, 2500); }, 50);
  });
  $("#btn-copier").addEventListener("click", async () => {
    const t = $("#fiche-coords").textContent;
    try { await navigator.clipboard.writeText(t); toast("Coordonnées copiées"); }
    catch { const r = document.createRange(); r.selectNodeContents($("#fiche-coords")); getSelection().removeAllRanges(); getSelection().addRange(r); }
  });

  // ---------- Identification ----------
  $("#btn-identifier").addEventListener("click", () => {
    ouvrirTiroir("identif");
    history.pushState({ gages: 1 }, "", "#identifier");
    const info = $("#identif-info");
    const liste = $("#candidats");
    liste.replaceChildren();
    const montrer = () => {
      const proches = blocs.filter((b) => b.type === "bloc")
        .map((b) => ({ b, d: distance(moi, b) }))
        .sort((x, y) => x.d - y.d).slice(0, 4);
      info.textContent = `Les blocs les plus proches de toi (précision du GPS ±${Math.round(moi.acc)} m). Compare avec les photos.`;
      liste.replaceChildren(...proches.map(({ b, d }) =>
        el("li", {}, el("button", { class: "cand", onclick: () => ouvrirFiche(b) },
          b.photos[0] ? img(b.photos[0], "", "") : el("span", { class: "thumb" }),
          el("span", {}, el("strong", {}, (b.topo ? b.topo.n + ". " : "") + b.nom), el("span", { class: "muted small" }, `${fmtDist(d)} · ${direction(azimut(moi, b))}`))))));
    };
    if (moi && Date.now() - moi.t < 20000) return montrer();
    info.textContent = "Recherche de ta position… Reste quelques secondes à découvert si possible.";
    if (!demarrerGPS(false)) { info.textContent = "Impossible d'obtenir ta position sur ce téléphone. Utilise la liste des blocs."; return; }
    const attendre = setInterval(() => {
      if ($("#identif").hidden) return clearInterval(attendre);
      if (moi && Date.now() - moi.t < 20000) { clearInterval(attendre); montrer(); }
    }, 500);
  });

  // ---------- Liste ----------
  function rendreListe() {
    const q = norm($("#recherche").value.trim());
    const ref = moi || site.entree;
    $("#tri-info").textContent = moi ? "Triés par distance depuis toi" : "Dans l'ordre du topo, puis les autres blocs";
    const items = blocs
      .filter((b) => !q || norm(b.nom).includes(q) || norm(b.nom_umap || "").includes(q) || (b.topo && String(b.topo.n) === q))
      .filter((b) => filtre === "tous" || (filtre === "topo" && b.topo) || (filtre === "favoris" && favoris.has(b.id)) || (filtre === "faits" && faits.has(b.id)) || (filtre === "afaire" && b.type === "bloc" && !faits.has(b.id)))
      .map((b) => ({ b, d: ref ? distance(ref, b) : 0 }))
      .sort((x, y) => (moi ? x.d - y.d : (x.b.topo ? x.b.topo.n : 999) - (y.b.topo ? y.b.topo.n : 999) || x.d - y.d));
    const ul = $("#liste");
    if (!items.length) {
      ul.replaceChildren(el("li", { class: "vide" }, filtre === "favoris" ? "Aucun favori. Touche ★ sur la fiche d'un bloc." : filtre === "faits" ? "Aucun bloc marqué comme fait." : "Aucun bloc ne correspond."));
      return;
    }
    ul.replaceChildren(...items.map(({ b, d }) => {
      const meta = el("div", { class: "item-meta" }, libelleType(b));
      if (b.passages?.length) {
        meta.append(` · ${b.passages.length} passage${b.passages.length > 1 ? "s" : ""} `);
        const vus = [...new Set(b.passages.map((p) => p.niveau).filter(Boolean))];
        meta.append(el("span", { class: "nowrap" }, ...vus.map(pastille)));
      }
      const nom = el("div", { class: "item-nom" }, b.topo ? el("span", { class: "num" }, String(b.topo.n)) : null, b.nom);
      if (favoris.has(b.id)) nom.append(el("span", { class: "badge" }, "★"));
      if (faits.has(b.id)) nom.append(el("span", { class: "badge ok" }, "fait"));
      return el("li", { "data-id": b.id, class: blocOuvert && blocOuvert.id === b.id ? "actif" : null,
        onmouseenter: () => { const m = marqueurs.get(b.id); if (m) { m.setIcon(iconePin(b, true)); m.setZIndexOffset(2000); } },
        onmouseleave: () => { const m = marqueurs.get(b.id); if (m) { majPin(b); m.setZIndexOffset(b.topo ? 500 : 0); } } },
        el("button", { class: "item", onclick: () => ouvrirFiche(b) },
        b.photos[0] ? img(b.photos[0], "thumb", "") : el("span", { class: "thumb" }),
        el("div", { style: "min-width:0" }, nom, meta),
        el("div", { class: "item-dist" }, ref ? fmtDist(d) : "")));
    }));
  }
  $("#recherche").addEventListener("input", rendreListe);
  for (const c of document.querySelectorAll(".chip")) {
    c.addEventListener("click", () => {
      filtre = c.dataset.f;
      document.querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c));
      rendreListe();
    });
  }

  // ---------- Onglets ----------
  function afficherVue(id) {
    if (estPC()) return;
    document.querySelectorAll(".vue").forEach((v) => v.classList.toggle("active", v.id === id));
    document.querySelectorAll(".tab[data-vue]").forEach((t) => t.classList.toggle("active", t.dataset.vue === id));
    if (id === "vue-carte") setTimeout(() => map.invalidateSize(), 0);
    if (id === "vue-liste") rendreListe();
  }
  document.querySelectorAll(".tab[data-vue]").forEach((t) => t.addEventListener("click", () => afficherVue(t.dataset.vue)));

  // ---------- Le site (infos du topo) ----------
  function rendreSite() {
    const s = site, box = $("#site-contenu");
    if (!s || !s.presentation) return;
    const liste = (arr) => el("ul", { class: "puces" }, ...arr.map((t) => el("li", {}, t)));
    const niveaux = el("ul", { class: "niveaux" }, ...Object.entries(s.niveaux).map(([nom, n]) =>
      el("li", {}, el("span", { class: "niv", style: `--c:${n.couleur}` }, ""), el("span", {}, el("strong", {}, nom[0].toUpperCase() + nom.slice(1))), el("span", { class: "muted" }, n.plage))));
    box.replaceChildren(
      el("p", { class: "eyebrow" }, s.commune || ""),
      el("div", { class: "urgence" }, el("strong", {}, "Urgence"), ...s.urgence.map((u) => el("span", {}, el("b", { class: "mono" }, u.num), " ", u.nom))),
      el("h3", {}, "Carte des blocs"),
      el("a", { href: s.images.carte, target: "_blank", rel: "noopener" }, img(s.images.carte, "site-img", "Carte des 22 blocs numérotés du topo")),
      el("h3", {}, "Code couleur des difficultés"),
      niveaux,
      el("p", { class: "muted small" }, "Les couleurs des tracés sur les photos indiquent la difficulté du passage. Les plages se chevauchent : un passage « difficile » va du 4c au 6a."),
      el("h3", {}, "Règles de sécurité"),
      liste(s.securite),
      el("p", { class: "small muted" }, s.avertissement),
      el("h3", {}, "Respecter le site"),
      el("p", { class: "small" }, s.natura2000),
      liste(s.respect),
      el("h3", {}, "Présentation"),
      ...s.presentation.map((t) => el("p", { class: "small" }, t)),
      el("h3", {}, "Contacts"),
      el("ul", { class: "puces" }, ...s.contacts.map((c) => el("li", {}, c.nom, c.tel ? el("span", { class: "mono" }, " · " + c.tel) : null))),
      el("p", { class: "muted small credits" }, s.credits || "")
    );
  }
  const ouvrirSite = () => { rendreSite(); ouvrirTiroir("site"); history.pushState({ gages: 1 }, "", "#site"); };
  $("#btn-site").addEventListener("click", ouvrirSite);
  $("#btn-site-pc").addEventListener("click", () => ($("#site").hidden ? ouvrirSite() : fermerTiroirs()));

  // ---------- Menu, hors ligne, installation ----------
  const ouvrirMenu = () => { ouvrirTiroir("menu"); history.pushState({ gages: 1 }, "", "#menu"); };
  $("#btn-menu").addEventListener("click", ouvrirMenu);
  $("#btn-menu-pc").addEventListener("click", () => ($("#menu").hidden ? ouvrirMenu() : fermerTiroirs()));
  grandEcran.addEventListener("change", () => {
    if (!estPC()) afficherVue("vue-carte");
    rendreListe(); recalerCarte();
  });

  function tuilesBbox(bbox, zmin, zmax) {
    const out = [];
    const tx = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
    const ty = (lat, z) => Math.floor(((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) * 2 ** z);
    for (let z = zmin; z <= zmax; z++) {
      for (let x = tx(bbox[0], z); x <= tx(bbox[2], z); x++)
        for (let y = ty(bbox[3], z); y <= ty(bbox[1], z); y++) out.push({ z, x, y });
    }
    return out;
  }
  $("#btn-offline").addEventListener("click", async () => {
    if (!("caches" in window)) return toast("Ce navigateur ne permet pas le hors ligne.");
    const btn = $("#btn-offline");
    btn.disabled = true;
    const lats = blocs.map((b) => b.lat), lons = blocs.map((b) => b.lon);
    const pad = 0.0025;
    const bbox = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
    const urls = [];
    for (const f of Object.values(FONDS))
      for (const t of tuilesBbox(bbox, 13, ZOOM_NATIF)) urls.push(f.url.replace("{z}", t.z).replace("{x}", t.x).replace("{y}", t.y));
    for (const b of blocs) urls.push(...b.photos.map((u) => new URL(u, location.href).href));
    if (site.images) urls.push(...Object.values(site.images).map((u) => new URL(u, location.href).href));
    const cache = await caches.open("gages-medias-v1");
    let fait = 0, ko = 0;
    $("#offline-prog").hidden = false;
    const maj = () => {
      $("#offline-bar").style.width = `${(100 * fait) / urls.length}%`;
      $("#offline-txt").textContent = `${fait} / ${urls.length} éléments`;
    };
    const unique = async (u) => {
      try {
        if (!(await cache.match(u))) {
          let r;
          try { r = await fetch(u, { mode: "cors" }); if (!r.ok) throw 0; }
          catch { r = await fetch(u, { mode: "no-cors" }); }
          await cache.put(u, r);
        }
      } catch { ko++; }
      fait++; maj();
    };
    const file = [...urls];
    await Promise.all(Array.from({ length: 6 }, async () => { while (file.length) await unique(file.shift()); }));
    btn.disabled = false;
    $("#offline-txt").textContent = ko ? `Terminé, ${ko} élément(s) n'ont pas pu être téléchargés. Réessaie avec un meilleur réseau.` : "Prêt ! La carte et les photos sont disponibles sans réseau.";
    store.set("gages.offline", Date.now());
  });

  let promptInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); promptInstall = e; $("#btn-install").hidden = false; });
  $("#btn-install").addEventListener("click", async () => {
    if (!promptInstall) return;
    promptInstall.prompt(); await promptInstall.userChoice; promptInstall = null; $("#btn-install").hidden = true;
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // ---------- Démarrage ----------
  async function demarrer() {
    let data = null;
    if (location.protocol.startsWith("http")) {
      try { const r = await fetch("data/blocs.json", { cache: "no-cache" }); if (r.ok) data = await r.json(); } catch {}
    }
    data = data || window.BLOCS_DATA;
    if (!data) throw new Error("données absentes");
    site = data.site;
    blocs = data.blocs;
    const entree = blocs.find((b) => b.type === "acces");
    site.entree = entree || null;
    const nbTopo = blocs.filter((b) => b.topo).length;
    const nb = blocs.filter((b) => b.type === "bloc").length;
    $("#sous-titre").textContent = `${nbTopo} blocs du topo · ${nb} sur la carte`;
    if (entree) $("#btn-acces").href = `https://www.google.com/maps/dir/?api=1&destination=${entree.lat},${entree.lon}&travelmode=driving`;

    dessinerMarqueurs();
    map.fitBounds(L.latLngBounds(blocs.map((b) => [b.lat, b.lon])), { padding: [24, 24] });
    majEtiquettes();
    if (estPC()) rendreListe();
    if (store.get("gages.gps", false) && !estPC()) demarrerGPS(true);

    const id = decodeURIComponent(location.hash.slice(1));
    const b = blocs.find((x) => x.id === id);
    if (b) ouvrirFiche(b, false);
    else if (location.hash) history.replaceState(null, "", location.pathname);
  }
  demarrer().catch(() => toast("Impossible de charger les blocs. Vérifie ta connexion."));
})();
