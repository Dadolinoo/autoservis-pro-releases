/* Slikaj račun (PER-137): čitanje teksta računa za gorivo/trošak koji je prepoznao OCR (tesseract.js, lokalno).
   Vraća iznos (€, 2 decimale, najmanje 0,01), litre (2 decimale), datum (ISO) i benzinsku/OIB – samo ono što je nađeno.
   Ništa se ne sprema: rezultat ide na ekran za potvrdu, a vozač ga može ispraviti prije upisa u obrazac. */

const POSTAJE = [
  ["INA", /\b[I1]NA\b/], ["PETROL", /PETR[O0]L/], ["TIFON", /T[I1]F[O0]N/], ["CRODUX", /CR[O0]DUX/], ["Adria Oil", /ADR[I1]A\s*[O0][I1]L/],
  ["Lukoil", /LUK[O0][I1]L/], ["Coral", /\bC[O0]RAL\b/],
];
const UKUPNO = /(UKUPNO|ZA\s*PLAT\w*|ZA\s*UPLAT\w*|TOTAL|SVEUKUPNO|IZNOS\s*ZA)/i;
const NIJE_UKUPNO = /(PDV|POREZ|GOTOV\w*|POVRAT|KUSUR|OSNOVICA|POPUST|BODOV|L\s*[xX*]|\/\s*L|EUR\s*\/)/i;

/** Broj s decimalnim zarezom ili točkom: "1.234,56", "65,71", "65.71", "65;71". */
function broj(s) {
  let t = String(s).replace(/\s/g, "").replace(/;/g, ",");
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, "");
  t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const r2 = (n) => Math.round(n * 100) / 100;
const iznosiU = (line) => [...line.matchAll(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+,\d{2}|\d+[.,;]\d{2})(?![\d])/g)].map((m) => broj(m[1])).filter((n) => n !== null);

export function nadjiIznos(lines) {
  // 1) redak s UKUPNO / ZA PLATITI koji nije PDV, gotovina ili povrat
  for (const l of lines) {
    if (!UKUPNO.test(l) || NIJE_UKUPNO.test(l)) continue;
    const xs = iznosiU(l).filter((n) => n >= 0.01);
    if (xs.length) return { v: r2(xs[xs.length - 1]), sigurno: true };
  }
  // 2) redak s valutom (EUR / €) bez PDV-a i plaćanja
  for (const l of lines) {
    if (!/(EUR|€)/i.test(l) || NIJE_UKUPNO.test(l)) continue;
    const xs = iznosiU(l).filter((n) => n >= 0.01);
    if (xs.length) return { v: r2(xs[xs.length - 1]), sigurno: false };
  }
  return null;
}

export function nadjiLitre(lines) {
  for (const l of lines) {
    if (UKUPNO.test(l)) continue;
    // "45,32 L", "38,10 -L", "120,55 l" – litre iza broja s decimalama
    const m = l.match(/(?<![\d.,])(\d{1,4}[.,;]\d{1,3})\s*[-–]?\s*[LlI|](?:\b|[.\s])/);
    if (m) { const n = broj(m[1]); if (n && n >= 0.01 && n < 2000) return { v: r2(n), sigurno: true }; }
  }
  return null;
}

export function nadjiDatum(lines, danas = new Date()) {
  for (const l of lines) {
    const m = l.match(/(?<!\d)(\d{1,2})\s*[.,]\s*(\d{1,2})\s*[.,]\s*(20\d{2})(?!\d)/);
    if (!m) continue;
    const d = +m[1], mo = +m[2], y = +m[3];
    if (d < 1 || d > 31 || mo < 1 || mo > 12) continue;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1) continue;
    if (dt.getTime() > danas.getTime() + 2 * 86400e3) continue; // datum u budućnosti nije datum računa
    const iso = y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    return { v: iso, sigurno: true };
  }
  return null;
}

export function nadjiPostaju(lines) {
  const head = lines.slice(0, 8).join("\n");
  let ime = null;
  for (const [n, re] of POSTAJE) if (re.test(head)) { ime = n; break; }
  const bp = lines.slice(0, 10).map((l) => l.match(/^\s*(BP|PM|BS)\s+(.{3,40})$/i)).find(Boolean);
  const oibM = lines.join("\n").match(/[O0][I1l]B\s*[:.]?\s*((?:\d\s*){11})(?!\d)/i);
  const oib = oibM ? oibM[1].replace(/\s/g, "") : null;
  if (!ime && !bp && !oib) return null;
  const v = [ime, bp ? bp[2].trim() : ""].filter(Boolean).join(" ");
  return { v: v || null, oib, sigurno: !!ime };
}

/** Tekst OCR-a → { iznos, litre, datum, postaja, oib } s vrijednošću ili null. */
export function parsirajRacun(text, danas = new Date()) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const iz = nadjiIznos(lines), li = nadjiLitre(lines), da = nadjiDatum(lines, danas), po = nadjiPostaju(lines);
  return {
    iznos: iz ? iz.v : null, litre: li ? li.v : null, datum: da ? da.v : null, postaja: po ? po.v : null, oib: po ? po.oib : null,
    sigurno: { iznos: !!iz?.sigurno, litre: !!li?.sigurno, datum: !!da?.sigurno, postaja: !!po?.sigurno },
  };
}

/** Spoji rezultate više prolaza: prvo sigurno nađena vrijednost. */
export function spojiRacune(list) {
  const out = { iznos: null, litre: null, datum: null, postaja: null, oib: null, sigurno: {} };
  for (const k of ["iznos", "litre", "datum", "postaja", "oib"]) {
    const sig = list.find((r) => r[k] !== null && r[k] !== undefined && (k === "oib" || r.sigurno?.[k]));
    const any = list.find((r) => r[k] !== null && r[k] !== undefined);
    const pick = sig || any;
    out[k] = pick ? pick[k] : null; out.sigurno[k] = !!sig;
  }
  return out;
}

/** Dvije decimale za prikaz u polju (hr zarez). */
export const fmt2 = (n) => (n === null || n === undefined ? "" : Number(n).toFixed(2));
