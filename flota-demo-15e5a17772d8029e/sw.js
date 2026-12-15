/* Mrežno prvo, predmemorija kao rezerva (aplikacija radi i bez veze).
   FLT-013: predmemorija je vezana uz scope ove instalacije (npr. /autoservis-pro-releases/flota-demo-xyz/), pa više Flota i druge aplikacije
   na istom originu (Mobilna, servis-test...) nikad ne dijele ni brišu tuđe predmemorije. Čisti se samo vlastita zastarjela. */
const VERZIJA = "0.3.2-p1"; // feat/flt-demo-prijava: 0.3.2 + obavijest uživo + Slikaj račun
const SCOPE = self.registration.scope;
const PREFIKS = "dh-logix-flota:" + new URL(SCOPE).pathname + ":";
const CACHE = PREFIKS + VERZIJA;
const ZAJEDNICKA = /^dh-logix-flota-\d+(\.\d+)*$/; // naziv prije FLT-013: dijelile su ga sve Flote na originu

/* Briše samo: (1) stare verzije predmemorije ovog scopea, (2) unose ovog scopea iz stare zajedničke predmemorije
   (ona se briše tek kad ostane prazna). Sve ostalo na originu ostaje. */
async function ocisti() {
  for (const k of await caches.keys()) {
    if (k !== CACHE && k.startsWith(PREFIKS) && !k.slice(PREFIKS.length).includes(":")) { await caches.delete(k); continue; }
    if (ZAJEDNICKA.test(k)) {
      const c = await caches.open(k);
      for (const r of await c.keys()) if (r.url.startsWith(SCOPE)) await c.delete(r);
      if ((await c.keys()).length === 0) await caches.delete(k);
    }
  }
}
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(ocisti().then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(SCOPE)) return;
  const iz = (r) => caches.open(CACHE).then((c) => c.match(r));
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => iz(e.request).then((r) => r || iz("./"))));
});
