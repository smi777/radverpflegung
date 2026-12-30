// Bei jeder Änderung an der App die Versionsnummer erhöhen, sonst zeigt das iPhone den alten Stand.
const V = "radverpflegung-11";
const FILES = ["./", "index.html", "style.css", "plan.js", "food.js", "app.js", "zxing.js", "zxing_reader.wasm", "manifest.webmanifest", "icon-180.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("radverpflegung-") && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => { if (e.request.method === "GET") e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
