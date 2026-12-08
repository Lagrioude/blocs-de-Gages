/* Service worker : rend l'appli utilisable sans réseau.
   - coque de l'appli : mise en cache à l'installation
   - données des blocs : réseau d'abord, cache si hors ligne
   - tuiles IGN, photos, bibliothèques, polices : cache d'abord */
const VERSION = "v4";
const COQUE = `gages-coque-${VERSION}`;
const MEDIAS = "gages-medias-v1";
const FICHIERS = [
  "./", "index.html", "style.css", "app.js", "manifest.webmanifest", "data/blocs.json", "data/blocs.js",
  "photos/carte-des-blocs.jpg",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(COQUE).then((c) =>
      Promise.all(FICHIERS.map((f) => c.add(f).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) =>
      Promise.all(ks.filter((k) => k.startsWith("gages-coque-") && k !== COQUE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

const estMedia = (u) =>
  u.hostname === "data.geopf.fr" ||
  u.hostname.endsWith("zaclys.com") ||
  u.hostname === "unpkg.com" ||
  u.hostname.endsWith("gstatic.com") ||
  u.hostname === "fonts.googleapis.com";

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);

  if (estMedia(u)) {
    e.respondWith(
      caches.match(req.url).then((hit) =>
        hit ||
        fetch(req).then((r) => {
          if (r.ok || r.type === "opaque") {
            const copie = r.clone();
            caches.open(MEDIAS).then((c) => c.put(req.url, copie));
          }
          return r;
        })
      )
    );
    return;
  }

  if (u.origin === self.location.origin) {
    if (u.pathname.endsWith("/data/blocs.json")) {
      e.respondWith(
        fetch(req).then((r) => {
          const copie = r.clone();
          caches.open(COQUE).then((c) => c.put("data/blocs.json", copie));
          return r;
        }).catch(() => caches.match("data/blocs.json"))
      );
      return;
    }
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() =>
        req.mode === "navigate" ? caches.match("index.html") : Response.error()))
    );
  }
});
