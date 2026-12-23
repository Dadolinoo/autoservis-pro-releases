/* Slikaj račun (PER-137) + Višedržavni OCR (Korak 2): lokalno prepoznavanje računa (tesseract.js 7, sve iz vlastitih datoteka app:
   js/vendor/tesseract-7.0.0.esm.min.js, ocr/worker.min.js, ocr/core/*, ocr/*.traineddata). Bez CDN-a; slika ne napušta uređaj.
   Usporedba modela:
   - tessdata_fast (ODABRANO): ~1,5–4 MB po jeziku (eng.traineddata = 4,0 MB), 2–3× brže u mobilnom WASM-u, manja potrošnja RAM-a i prostora.
     Za račune goriva (iznosi, litre, datumi, kratki nazivi goriva) točnost je praktički identična tessdata_best modelu.
   - tessdata_best: ~15–20 MB po jeziku, osjetno sporije na mobitelu i neprikladno za PWA predmemoriju preko mobilnih podataka.
   Pri promjeni države tvrtke/poslovnice stari OCR jezični paketi automatski se brišu iz Service Worker cachea (pruneOcrCacheForCountries). */
import { parsirajRacun, spojiRacune } from "./racun.js";
import { normalizeCountryCode } from "./valute.js";

export const OCR_MODEL_COMPARISON = Object.freeze({
  selected: "tessdata_fast",
  models: Object.freeze({
    tessdata_fast: Object.freeze({ approxMbPerLang: 3.5, speed: "brzo (2-3x u WASM)", mobileRecommended: true, reason: "Optimalno za mobilne PWA račune goriva (brojevi, datumi, nazivi goriva) bez gomilanja prostora." }),
    tessdata_best: Object.freeze({ approxMbPerLang: 17, speed: "sporo u WASM", mobileRecommended: false, reason: "4-5x veći paketi i sporije prepoznavanje na mobitelu bez bitne koristi za termalne račune." }),
  }),
});

export const OCR_CONFIG = Object.freeze({
  model: "tessdata_fast",
  baseLang: "eng",
  langPath: "ocr",
  gzip: false,
});

/** Primarni OCR jezični paket za svaku podržanu državu (uz ugrađeni eng kao obaveznu rezervu). */
export const COUNTRY_OCR_LANG = Object.freeze({
  HR: "hrv",
  SI: "slv",
  BA: "hrv",
  RS: "srp_latn",
  ME: "srp_latn",
});

export function ocrLangForCountry(country) {
  return COUNTRY_OCR_LANG[normalizeCountryCode(country, "HR")] || "eng";
}

/** Aktivni OCR jezici koje treba zadržati u cacheu za popis država tvrtke (uvijek uključuje ugrađeni eng). */
export function ocrLangsForCountries(countries) {
  const list = Array.isArray(countries) ? countries : (countries ? [countries] : []);
  const set = new Set([OCR_CONFIG.baseLang]);
  for (const c of list) set.add(ocrLangForCountry(c));
  return [...set].sort();
}

export function ocrTraineddataFilename(lang) {
  const clean = String(lang || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  return clean ? clean + ".traineddata" : "";
}

/** Briše stare *.traineddata OCR pakete iz SW cachea koji više nisu potrebni aktivnim državama tvrtke.
 *  Uvijek čuva eng.traineddata i sve ostale datoteke aplikacije; nikad ne dira predmemorije drugih aplikacija. */
export async function pruneOcrCacheForCountries(countries, { cachesImpl = globalThis.caches, swController = globalThis.navigator?.serviceWorker?.controller, scopePrefix = "dh-logix-flota:" } = {}) {
  const keepLangs = ocrLangsForCountries(countries);
  const keepSet = new Set(keepLangs);
  const deleted = [];
  try { swController?.postMessage?.({ type: "OCR_PRUNE_LANGS", keepLangs }); } catch { /* SW nije aktivan */ }
  if (!cachesImpl || typeof cachesImpl.keys !== "function") return { deleted, kept: keepLangs };
  try {
    const keys = await cachesImpl.keys();
    for (const k of keys) {
      if (scopePrefix && !String(k).startsWith(scopePrefix)) continue;
      const cache = await cachesImpl.open(k);
      const reqs = await cache.keys();
      for (const req of reqs) {
        const url = typeof req === "string" ? req : String(req?.url || "");
        const m = url.match(/\/ocr\/([a-z0-9_]+)\.traineddata(?:\.gz)?(?:[?#].*)?$/i);
        if (!m) continue;
        const lang = m[1].toLowerCase();
        if (!keepSet.has(lang)) {
          await cache.delete(req);
          deleted.push(url);
        }
      }
    }
  } catch { /* cache nedostupan */ }
  return { deleted, kept: keepLangs };
}

export const PROLAZI = [
  { sirina: 1200, psm: "6", obrada: false },
  { sirina: 1200, psm: "6", obrada: true },
  { sirina: 1600, psm: "4", obrada: false },
];
const abs = (p) => new URL(p, document.baseURI).href;
export class OdustaoError extends Error { constructor() { super("Prekinuto"); this.name = "OdustaoError"; } }

async function ucitaj(file) {
  if (typeof createImageBitmap === "function") {
    try { const b = await createImageBitmap(file, { imageOrientation: "from-image" }); return { izvor: b, w: b.width, h: b.height }; } catch { /* rezerva */ }
  }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return { izvor: img, w: img.naturalWidth, h: img.naturalHeight }; }
  finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

/** Canvas širine ~sirina; po želji sivo + rastegnut kontrast (pomaže kod blijedog termalnog ispisa). */
function canvas(sl, sirina, obrada) {
  const s = Math.min(sirina / sl.w, 2400 / sl.h, 2.5);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sl.w * s)); c.height = Math.max(1, Math.round(sl.h * s));
  const x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = "high";
  x.drawImage(sl.izvor, 0, 0, c.width, c.height);
  if (obrada) {
    const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
    const g = new Uint8ClampedArray(c.width * c.height);
    let lo = 255, hi = 0;
    for (let i = 0, p = 0; i < g.length; i++, p += 4) { const v = (d[p] * 77 + d[p + 1] * 151 + d[p + 2] * 28) >> 8; g[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const raspon = Math.max(1, hi - lo);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) { const v = Math.max(0, Math.min(255, ((g[i] - lo) / raspon) * 255)); d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255; }
    x.putImageData(id, 0, 0);
  }
  return c;
}

/** Provjerava je li HTTP/Cache odgovor stvarni binarni OCR model (odbija HTML početne stranice i prazne/grešne odgovore). */
export async function isValidTraineddataResponse(res, { isHead = false } = {}) {
  if (!res || res.ok === false) return false;
  if (typeof res.status === "number" && (res.status < 200 || res.status >= 300)) return false;
  const ct = String(
    (typeof res.headers?.get === "function" ? res.headers.get("content-type") : res.headers?.["content-type"]) || ""
  ).toLowerCase();
  if (/text\/html|application\/xhtml/.test(ct)) return false;
  if (!isHead) {
    try {
      const reader = typeof res.clone === "function" ? res.clone() : res;
      if (typeof reader.arrayBuffer === "function") {
        const buf = await reader.arrayBuffer();
        if (!buf || buf.byteLength === 0) return false;
        const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(32, buf.byteLength)));
        if (/^\s*<(!doctype|html)/i.test(head)) return false;
      } else if (typeof reader.text === "function") {
        const txt = await reader.text();
        if (!txt || /^\s*<(!doctype|html)/i.test(txt.slice(0, 32))) return false;
      }
    } catch { /* ako lažni odgovor u testu nema body metode, oslanjamo se na status i content-type */ }
  }
  return true;
}

export async function resolveWorkerLang(country, { cachesImpl = globalThis.caches, fetchImpl = globalThis.fetch, baseUrl } = {}) {
  const lang = country ? ocrLangForCountry(country) : OCR_CONFIG.baseLang;
  if (!lang || lang === OCR_CONFIG.baseLang) return OCR_CONFIG.baseLang;
  const rel = OCR_CONFIG.langPath + "/" + ocrTraineddataFilename(lang);
  const url = baseUrl ? new URL(rel, baseUrl).href : abs(rel);
  try {
    if (cachesImpl && typeof cachesImpl.match === "function") {
      const hit = await cachesImpl.match(url);
      if (await isValidTraineddataResponse(hit)) return lang + "+" + OCR_CONFIG.baseLang;
    }
  } catch { /* cache nije dostupan – nastavi na fetch */ }
  if (typeof fetchImpl === "function") {
    try {
      const res = await fetchImpl(url, { method: "HEAD" });
      if (await isValidTraineddataResponse(res, { isHead: true })) return lang + "+" + OCR_CONFIG.baseLang;
    } catch { /* HEAD može zaobići SW koji kešira samo GET */ }
    try {
      const res = await fetchImpl(url, { method: "GET" });
      if (await isValidTraineddataResponse(res)) return lang + "+" + OCR_CONFIG.baseLang;
    } catch { /* paket nije lokalno dostupan – koristi ugrađeni eng */ }
  }
  return OCR_CONFIG.baseLang;
}

async function worker(onStatus, country) {
  /* N7-2 (#14): jedini literalni dinamički import izvan statičkog grafa (verzionirano ime).
     Pri nadogradnji tesseracta, ocr/worker.min.js ili ocr/core/*, ili dodavanju novog lazy modula izvan statičkog grafa:
     obavezno provjeriti kompatibilnost između verzija, zadržati kompatibilne resurse prethodnog paketa i testirati
     otvoren obrazac (ili prijeći na waiting aktivaciju SW-a). Traka „Nova verzija · Osvježi” sama nije ta zaštita. */
  const mod = await import("./vendor/tesseract-7.0.0.esm.min.js");
  const { createWorker } = mod.default || mod;
  const lang = await resolveWorkerLang(country);
  return createWorker(lang, 1, {
    workerPath: abs("ocr/worker.min.js"), corePath: abs("ocr/core"), langPath: abs(OCR_CONFIG.langPath),
    gzip: OCR_CONFIG.gzip, cacheMethod: "none", workerBlobURL: false,
    logger: (m) => onStatus?.({ faza: m.status, napredak: m.progress }),
  });
}

/** Prepoznaje račun. Vraća { rez, tekstovi, prolaza, ms }. */
export async function prepoznajRacun(file, { onStatus, signal, prolazi = PROLAZI, country } = {}) {
  const t0 = performance.now();
  let w = null, prekinut = false;
  const prekini = () => { prekinut = true; try { w?.terminate(); } catch { /* */ } };
  signal?.addEventListener("abort", prekini);
  const provjeri = () => { if (prekinut || signal?.aborted) throw new OdustaoError(); };
  try {
    onStatus?.({ faza: "ucitavam" });
    const sl = await ucitaj(file); provjeri();
    w = await worker(onStatus, country); provjeri();
    const rez = [], tekstovi = [];
    for (let i = 0; i < prolazi.length; i++) {
      const p = prolazi[i];
      onStatus?.({ faza: "citam", prolaz: i + 1, ukupno: prolazi.length });
      const c = canvas(sl, p.sirina, p.obrada);
      await w.setParameters({ tessedit_pageseg_mode: p.psm, user_defined_dpi: "300" });
      const { data } = await w.recognize(c);
      provjeri();
      c.width = c.height = 1;
      tekstovi.push(data.text || "");
      rez.push(parsirajRacun(data.text || ""));
      const s = spojiRacune(rez);
      if (s.iznos !== null && s.litre !== null && s.datum !== null) break;
    }
    sl.izvor.close?.();
    return { rez: spojiRacune(rez), tekstovi, prolaza: tekstovi.length, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    if (prekinut || signal?.aborted) throw new OdustaoError();
    throw e;
  } finally {
    signal?.removeEventListener("abort", prekini);
    try { await w?.terminate(); } catch { /* */ }
  }
}
