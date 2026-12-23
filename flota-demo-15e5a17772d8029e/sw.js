/* Mrežno prvo, predmemorija kao rezerva (aplikacija radi i bez veze).
   FLT-013: predmemorija je vezana uz scope ove instalacije (npr. /autoservis-pro-releases/flota-demo-xyz/), pa više Flota i druge aplikacije
   na istom originu (Mobilna, servis-test...) nikad ne dijele ni brišu tuđe predmemorije. Čisti se samo vlastita zastarjela.
   Korak 2 (višejezični OCR): poruka OCR_PRUNE_LANGS briše stare *.traineddata pakete samo iz predmemorije ovog scopea. */
const VERZIJA = "0.3.9";
const SCOPE = self.registration.scope;
const PREFIKS = "dh-logix-flota:" + new URL(SCOPE).pathname + ":";
/* LJUSKA:POCETAK (generira tools/sw-ljuska.mjs, ne uređivati ručno) */
const PAKET = "0e08755bb2";
const LJUSKA = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "js/animacije.js",
  "js/config.js",
  "js/core.js",
  "js/db.js",
  "js/demo-uloge.js",
  "js/demo.js",
  "js/i18n.js",
  "js/icons.js",
  "js/izvjestaji-calc.js",
  "js/karta-modal.js",
  "js/karta-regije.js",
  "js/licence.js",
  "js/main.js",
  "js/modules/danas.js",
  "js/modules/dokumenti.js",
  "js/modules/gume.js",
  "js/modules/index.js",
  "js/modules/izvjestaj-mjesecni.js",
  "js/modules/kazne.js",
  "js/modules/kilometraza.js",
  "js/modules/kvarovi.js",
  "js/modules/nalozi.js",
  "js/modules/pin.js",
  "js/modules/poruke.js",
  "js/modules/poslovnice.js",
  "js/modules/postavke.js",
  "js/modules/potrosnja-vozila.js",
  "js/modules/potrosnja.js",
  "js/modules/potvrde.js",
  "js/modules/prava.js",
  "js/modules/pregled.js",
  "js/modules/primopredaja.js",
  "js/modules/rezervacije.js",
  "js/modules/rokovi.js",
  "js/modules/servisi.js",
  "js/modules/servisveza.js",
  "js/modules/stete.js",
  "js/modules/troskovi.js",
  "js/modules/upozorenja.js",
  "js/modules/uvoz.js",
  "js/modules/vozacirokovi.js",
  "js/modules/vozila.js",
  "js/modules/zadaci.js",
  "js/modules/zahtjevi.js",
  "js/normalizacija.js",
  "js/notice-audio.js",
  "js/prepaint.js",
  "js/racun.js",
  "js/racunOcr.js",
  "js/store.js",
  "js/task-notices.js",
  "js/ui-components.js",
  "js/ui.js",
  "js/util.js",
  "js/valute.js",
  "js/vendor/supabase-2.49.1.js",
  "js/vendor/tesseract-7.0.0.esm.min.js",
  "js/vendor/xlsx-0.18.5.mini.min.js",
  "css/animacije.css",
  "css/aurora-premium-v1.css",
  "css/faza2-staklo.css",
  "css/flota.css",
  "css/fonts.css",
  "css/redizajn.css",
  "fonts/inter-latin-400-normal.woff2",
  "fonts/inter-latin-500-normal.woff2",
  "fonts/inter-latin-600-normal.woff2",
  "fonts/inter-latin-700-normal.woff2",
  "fonts/inter-latin-ext-400-normal.woff2",
  "fonts/inter-latin-ext-500-normal.woff2",
  "fonts/inter-latin-ext-600-normal.woff2",
  "fonts/inter-latin-ext-700-normal.woff2",
  "fonts/LUCIDE-LICENSE.txt",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512-maskable.png",
  "icons/icon-512.png"
];
/* LJUSKA:KRAJ */
const CACHE = PREFIKS + VERZIJA + "-" + PAKET;
const LJUSKA_SET = new Set(LJUSKA.map((u) => new URL(u, SCOPE).href));
const ZAJEDNICKA = /^dh-logix-flota-\d+(\.\d+)*$/; // naziv prije FLT-013: dijelile su ga sve Flote na originu

/* #7 F7-1b/c/f: provjera statusa i Content-Type (nikad HTML fallback za JS/CSS/resurse) + provjera tijela za JS/CSS. */
function valjanOdgovor(url, r, strogo) {
  if (!r) return false;
  if (!strogo && !("ok" in r) && typeof r.status !== "number") return true;
  if (!r.ok) return false;
  const ct = String((r.headers && typeof r.headers.get === "function" && r.headers.get("content-type")) || "").toLowerCase();
  const put = new URL(url, SCOPE).pathname.toLowerCase();
  if (put.endsWith("/") || put.endsWith(".html") || put.endsWith(".htm")) return ct.includes("text/html");
  if (ct.includes("text/html")) return false;
  if (put.endsWith(".js") || put.endsWith(".mjs")) return ct.includes("javascript") || ct.includes("ecmascript");
  if (put.endsWith(".css")) return ct.includes("text/css");
  if (put.endsWith(".webmanifest") || put.endsWith(".json")) return ct.includes("json") || ct.includes("manifest");
  if (put.endsWith(".png")) return ct.includes("image/png");
  if (put.endsWith(".svg")) return ct.includes("image/svg");
  if (put.endsWith(".jpg") || put.endsWith(".jpeg")) return ct.includes("image/jpeg");
  if (put.endsWith(".webp")) return ct.includes("image/webp");
  if (put.endsWith(".ico")) return ct.includes("image/");
  if (put.endsWith(".woff2") || put.endsWith(".woff")) return ct.includes("font") || ct.includes("octet-stream");
  return true;
}

const JE_JS_ILI_CSS = (url) => {
  const put = new URL(url, SCOPE).pathname.toLowerCase();
  return put.endsWith(".js") || put.endsWith(".mjs") || put.endsWith(".css");
};
const JE_HTML_TIJELO = (txt) => /^\s*<(?:!doctype\s+html|html\b)/i.test(txt);

async function provjeriOdgovorZaCache(url, r, strogo) {
  if (!valjanOdgovor(url, r, strogo)) return { ok: false, response: r };
  if (!strogo && !("ok" in r) && typeof r.status !== "number") return { ok: true, response: r, stub: true };
  if (JE_JS_ILI_CSS(url)) {
    const txt = await r.text();
    const svjezi = new Response(txt, { status: r.status, statusText: r.statusText, headers: r.headers });
    return { ok: !JE_HTML_TIJELO(txt), response: svjezi };
  }
  if (strogo) {
    const buf = await r.arrayBuffer();
    return { ok: true, response: new Response(buf, { status: r.status, statusText: r.statusText, headers: r.headers }) };
  }
  return { ok: true, response: r };
}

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

/* Briše samo zastarjele OCR jezične pakete (*.traineddata) iz predmemorije OVOG scopea kad se promijeni država tvrtke/poslovnice.
   Uvijek zadržava eng.traineddata i sve jezike iz keepLangs. */
async function ocistiOcrPakete(keepLangs) {
  const keep = new Set(["eng", ...(Array.isArray(keepLangs) ? keepLangs : []).map((l) => String(l || "").toLowerCase())]);
  for (const k of await caches.keys()) {
    if (!k.startsWith(PREFIKS) || k.slice(PREFIKS.length).includes(":")) continue;
    const c = await caches.open(k);
    for (const r of await c.keys()) {
      if (!r.url.startsWith(SCOPE)) continue;
      const m = r.url.match(/\/ocr\/([a-z0-9_]+)\.traineddata(?:\.gz)?(?:[?#].*)?$/i);
      if (m && !keep.has(m[1].toLowerCase())) await c.delete(r);
    }
  }
}

/* #7 F7-1 / F7-1b / F7-1d: install prvo dohvaća i provjerava cijelu ljusku (svježe s mreže) PRIJE otvaranja/pisanja CACHE.
   Ako bilo koji resurs padne (404/5xx/mreža ili HTML fallback umjesto JS/CSS/resursa), install pada bez ikakvog diranja ili brisanja
   postojeće aktivne predmemorije (čak i kad bi naziv CACHE bio isti). Stara predmemorija briše se tek u activate. */
async function napuni() {
  const vecPostoji = await caches.has(CACHE);
  const spremno = [];
  await Promise.all(LJUSKA.map(async (u) => {
    const url = new URL(u, SCOPE).href;
    const r = await fetch(new Request(url, { cache: "reload" }));
    const prov = await provjeriOdgovorZaCache(url, r, true);
    if (!prov.ok) throw new Error("ljuska: " + url + " " + (r && r.status));
    spremno.push([url, prov.response]);
  }));
  const c = await caches.open(CACHE);
  try {
    await Promise.all(spremno.map(([url, r]) => c.put(url, r)));
  } catch (err) {
    if (!vecPostoji) await caches.delete(CACHE);
    throw err;
  }
}
self.addEventListener("install", (e) => {
  const p = napuni().then(() => self.skipWaiting());
  if (typeof e.waitUntil === "function") e.waitUntil(p);
});
self.addEventListener("activate", (e) => {
  e.waitUntil(ocisti().then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "OCR_PRUNE_LANGS") {
    const p = ocistiOcrPakete(e.data.keepLangs);
    if (typeof e.waitUntil === "function") e.waitUntil(p);
  }
});
/* #7 F7-1e / F7-1f:
   - Obaveznu verzioniranu ljusku (LJUSKA + navigacija, uključujući URL-ove s query stringom) aktivni SW poslužuje iz svog cjelovitog
     verzioniranog CACHE-a i NIKAD je ne prepisuje pojedinačnim mrežnim odgovorima tijekom rada (nema miješanja starog i novog paketa).
     Novi paket preuzima kontrolu atomično tek nakon što mu prođe cijeli install (napuni).
   - Dinamički resursi izvan LJUSKA (npr. OCR *.traineddata) ostaju mrežno-prvo uz punu provjeru statusa, MIME-a i HTML tijela za JS/CSS. */
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(SCOPE)) return;
  const iz = (r) => caches.open(CACHE).then((c) => c.match(r));
  const nav = e.request.mode === "navigate";
  const bezUpita = new URL(e.request.url); bezUpita.search = ""; bezUpita.hash = "";
  const jeLjuska = LJUSKA_SET.has(bezUpita.href);
  const izLjuske = () => iz(e.request).then((x) => x || (jeLjuska ? iz(bezUpita.href) : undefined));
  const izNav = () => izLjuske().then((x) => x || (nav ? iz(new URL("./", SCOPE).href).then((h) => h || iz(new URL("index.html", SCOPE).href)) : undefined));

  if (jeLjuska || nav) {
    e.respondWith((async () => {
      const cached = await izNav();
      if (cached) return cached;
      try {
        const r = await fetch(e.request);
        const prov = await provjeriOdgovorZaCache(e.request.url, r, false);
        if (prov.ok) {
          const zaCache = prov.stub ? prov.response.clone() : prov.response.clone();
          caches.open(CACHE).then((x) => x.put(e.request, zaCache));
        }
        return prov.response;
      } catch {
        return Response.error();
      }
    })());
    return;
  }

  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      const prov = await provjeriOdgovorZaCache(e.request.url, r, false);
      if (prov.ok) {
        const zaCache = prov.stub ? prov.response.clone() : prov.response.clone();
        caches.open(CACHE).then((x) => x.put(e.request, zaCache));
        return prov.response;
      }
      const staro = await iz(e.request);
      return staro || prov.response;
    } catch {
      const staro = await iz(e.request);
      return staro || Response.error();
    }
  })());
});
