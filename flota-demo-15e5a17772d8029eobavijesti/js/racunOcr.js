/* Slikaj račun (PER-137): lokalno prepoznavanje računa (tesseract.js 7, sve iz vlastitih datoteka app: js/vendor/tesseract-7.0.0.esm.min.js,
   ocr/worker.min.js, ocr/core/*, ocr/eng.traineddata). Bez CDN-a; slika ne napušta uređaj. Datoteke se učitavaju tek pri prvom korištenju,
   a service worker ih sprema tek tada (nema precachea). Uzor: DH-Logix Mobilna 0.3.38 „Slikaj prometnu”. */
import { parsirajRacun, spojiRacune } from "./racun.js";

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

async function worker(onStatus) {
  const mod = await import("./vendor/tesseract-7.0.0.esm.min.js");
  const { createWorker } = mod.default || mod;
  return createWorker("eng", 1, {
    workerPath: abs("ocr/worker.min.js"), corePath: abs("ocr/core"), langPath: abs("ocr"),
    gzip: false, cacheMethod: "none", workerBlobURL: false,
    logger: (m) => onStatus?.({ faza: m.status, napredak: m.progress }),
  });
}

/** Prepoznaje račun. Vraća { rez, tekstovi, prolaza, ms }. */
export async function prepoznajRacun(file, { onStatus, signal, prolazi = PROLAZI } = {}) {
  const t0 = performance.now();
  let w = null, prekinut = false;
  const prekini = () => { prekinut = true; try { w?.terminate(); } catch { /* */ } };
  signal?.addEventListener("abort", prekini);
  const provjeri = () => { if (prekinut || signal?.aborted) throw new OdustaoError(); };
  try {
    onStatus?.({ faza: "ucitavam" });
    const sl = await ucitaj(file); provjeri();
    w = await worker(onStatus); provjeri();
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
