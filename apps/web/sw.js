/* Service Worker der eigenen Web-App (#662, #35): die App-Hülle (Seite, Laufzeit, Symbole) läuft auch ohne Netz.
   Alles von anderen Adressen (api.github.com mit dem Token!) geht unberührt ans Netz und wird nie zwischengespeichert.
   Die Fassung (f47290e5d066) ändert sich mit jedem Bau. Seiten werden zuerst frisch aus dem Netz geladen und offline aus dem Speicher ergänzt. */
const CACHE = "gw-web-f47290e5d066";
const SHELL = ["./", "index.html", "manifest.webmanifest", "faehigkeiten.json", "modelle.json", "probelauf-aufgaben.json", "probelauf-aufgaben-text.json", "vendor/gw-lite.js", "vendor/icons.css", "vendor/js-yaml.min.js", "vendor/easymde.min.js", "vendor/easymde.min.css", "vendor/purify.min.js", "vendor/milkdown.min.js", "vendor/milkdown.css", "personal/personal.css", "personal/personal.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon-180.png", "icons/icon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener("message", e => { if (e.data && e.data.type === "SKIP_WAITING") e.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("gw-web-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;       // fremde Adressen und Schreibzugriffe: nie anfassen
  if (url.pathname === new URL("version.json", self.registration.scope).pathname) return; // Baukennung immer direkt vom Server lesen
  e.respondWith(caches.open(CACHE).then(async c => {
    if (req.mode === "navigate" || url.pathname.endsWith("/index.html") || url.pathname.endsWith("/")) {
      let timer;
      const net = fetch(req, {cache:"no-cache", signal:(() => { const ctl = new AbortController(); timer = setTimeout(() => ctl.abort(), 3000); return ctl.signal; })()})
        .then(async res => { if (res && res.ok && res.type === "basic") { await c.put(req, res.clone()); return res; } return null; })
        .catch(() => null).finally(() => clearTimeout(timer));
      const fresh = await net;
      return fresh || await c.match("index.html") || Response.error();
    }
    const hit = await c.match(req, {ignoreSearch:true});
    const net = fetch(req).then(res => { if (res && res.ok && res.type === "basic") c.put(req, res.clone()); return res; }).catch(() => null);
    if (hit){ e.waitUntil(net); return hit; }                                    // aus dem Speicher, im Hintergrund auffrischen
    const res = await net;
    return res || (req.mode === "navigate" ? c.match("index.html") : Response.error());
  }));
});
