/* Slikaj račun (PER-137 + Korak 4 OCR točenja): lokalno čitanje teksta računa za gorivo/trošak (tesseract.js, bez CDN-a).
   Vraća samo polja koja su stvarno pronađena u tekstu računa — nikad ne pogađa vrijednosti.
   Ništa se ne sprema automatski: rezultat ide na potvrdu i polja obrasca s oznakom „✦ s računa”. */

const POSTAJE = [
  ["INA", /\b[I1]NA\b/], ["PETROL", /PETR[O0]L/], ["TIFON", /T[I1]F[O0]N/], ["CRODUX", /CR[O0]DUX/], ["Adria Oil", /ADR[I1]A\s*[O0][I1]L/],
  ["Lukoil", /LUK[O0][I1]L/], ["Coral", /\bC[O0]RAL\b/],
];
const UKUPNO = /(UKUPNO|ZA\s*PLAT\w*|ZA\s*UPLAT\w*|TOTAL|SVEUKUPNO|IZNOS\s*ZA)/i;
const NIJE_UKUPNO = /(PDV|POREZ|GOTOV\w*|POVRAT|KUSUR|OSNOVICA|POPUST|BODOV|L\s*[xX*]|\/\s*L|EUR\s*\/)/i;

const GORIVA = [
  ["Eurodiesel Class Plus", /EUROD[I1]ESEL\s*(BS\s*)?(CLASS\s*PLUS|MAX|PREMIUM|Q\s*MAX)/i],
  ["Eurodiesel", /(EUROD[I1]ESEL|E\s*-?\s*D[I1]ESEL|D[I1]ZEL|D[I1]ESEL)/i],
  ["Eurosuper 100", /(EUROSUPER\s*(BS\s*)?100|ES\s*100|SUPER\s*100|Q\s*MAX\s*100)/i],
  ["Eurosuper 95", /(EUROSUPER\s*(BS\s*)?95|ES\s*95|SUPER\s*95|BENZ[I1]N\s*95|Q\s*MAX\s*95)/i],
  ["Autoplin (LPG)", /(AUTOPL[I1]N|\bLPG\b|\bUNP\b)/i],
  ["AdBlue", /AD\s*BLUE/i],
];

/** Broj s decimalnim zarezom ili točkom: "1.234,56", "65,71", "65.71", "65;71", "1,554". */
function broj(s) {
  let t = String(s).replace(/\s/g, "").replace(/;/g, ",");
  if (/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(t)) t = t.replace(/\./g, "");
  t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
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

export function nadjiCijenuPoLitri(lines) {
  for (const l of lines) {
    if (UKUPNO.test(l)) continue;
    // 1) "45,32 L x 1,45", "46,20 L * 1,554 EUR"
    let m = l.match(/[LlI|]\s*[xX*×]\s*(\d{1,2}[.,;]\d{2,3})(?![\d])/);
    if (m) {
      const n = broj(m[1]);
      if (n && n >= 0.3 && n <= 5) return { v: r3(n), sigurno: true };
    }
    // 2) "1,554 EUR/L", "1,49 €/l", "Cijena: 1,52 EUR/L"
    m = l.match(/(?<![\d.,])(\d{1,2}[.,;]\d{2,3})\s*(?:EUR|€)?\s*\/\s*[Ll]/i);
    if (m) {
      const n = broj(m[1]);
      if (n && n >= 0.3 && n <= 5) return { v: r3(n), sigurno: true };
    }
  }
  return null;
}

export function nadjiGorivo(lines) {
  const joined = lines.join("\n");
  for (const [label, re] of GORIVA) {
    if (re.test(joined)) return { v: label, sigurno: true };
  }
  return null;
}

export function nadjiDatum(lines, danas = new Date()) {
  for (const l of lines) {
    // Krug 3: i DD-MM-YYYY / DD/MM/YYYY s istim razdjelnikom (bez pogađanja miješanih razdjelnika)
    const dash = l.match(/(?<![\d\/-])(\d{1,2})([-\/])(\d{1,2})\2(20\d{2})(?![\d\/-])/);
    const m = l.match(/(?<!\d)(\d{1,2})\s*[.,]\s*(\d{1,2})\s*[.,]\s*(20\d{2})(?!\d)/) || (dash && [dash[0], dash[1], dash[3], dash[4]]);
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

export function nadjiVrijeme(lines) {
  for (const l of lines) {
    const m = l.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?!\d)/);
    if (m) return { v: String(+m[1]).padStart(2, "0") + ":" + m[2], sigurno: true };
  }
  return null;
}

/** Provjera izgleda li kandidat kao datum (DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, YYYY-MM-DD, DD-MM-YY). */
export function jeDatumBroj(s) {
  const t = String(s || "").trim();
  let m = t.match(/^(\d{1,2})([.\/-])(\d{1,2})\2((?:19|20)\d{2}|\d{2})$/);
  if (m) {
    const d = +m[1], mo = +m[3];
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return true;
  }
  m = t.match(/^((?:19|20)\d{2})([.\/-])(\d{1,2})\2(\d{1,2})$/);
  if (m) {
    const mo = +m[3], d = +m[4];
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return true;
  }
  return false;
}

export function nadjiBrojRacuna(lines) {
  for (const l of lines) {
    // Claude #3#7871454261: redak koji počinje s „Datum” (npr. „Datum računa: 21-12-2026”) nikad nije broj računa
    if (/^\s*DATUM\b/i.test(l) || /DATUM\s+(?:IZDAVANJA\s+|PROMETA\s+)?RA[ČC]UNA\b/i.test(l)) continue;
    // "Račun br. 4471-112-08", "Br. računa: 12345/1/1", "RN 4471/112/08", "Broj racuna 991-02-1"
    const m = l.match(/(?:RA[ČC]UN(?:A)?\s*(?:BR\.?|BROJ)?|BR\.?\s*RA[ČC]UNA|BROJ\s*RA[ČC]UNA|\bRN\b)\s*[:.#-]?\s*([A-Z0-9]{1,8}[\/\-][A-Z0-9]{1,8}(?:[\/\-][A-Z0-9]{1,8})?)/i);
    if (m) {
      const cand = m[1].trim();
      if (!jeDatumBroj(cand)) return { v: cand, sigurno: true };
    }
  }
  for (const l of lines) {
    // Fiskalni broj u obliku 12345/112/1 ili 4471-112-08 (isključuje datume)
    if (/^\s*DATUM\b/i.test(l)) continue;
    if (/\d{1,2}\.\d{1,2}\.20\d{2}/.test(l) || /(?<![\d\/-])\d{1,2}([-\/])\d{1,2}\1(20\d{2})(?![\d\/-])/.test(l)) continue;
    const m = l.match(/(?<![\d\/-])(\d{2,7}[\/\-]\d{1,5}[\/\-]\d{1,5})(?![\d\/-])/);
    if (m) {
      const cand = m[1].trim();
      if (!jeDatumBroj(cand)) return { v: cand, sigurno: false };
    }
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

/** Tekst OCR-a → { iznos, litre, cijena, gorivo, datum, vrijeme, postaja, brojRacuna, oib } s vrijednošću ili null (nikad ne pogađa). */
export function parsirajRacun(text, danas = new Date()) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const iz = nadjiIznos(lines), li = nadjiLitre(lines), ci = nadjiCijenuPoLitri(lines), go = nadjiGorivo(lines);
  const da = nadjiDatum(lines, danas), vr = nadjiVrijeme(lines), po = nadjiPostaju(lines), br = nadjiBrojRacuna(lines);
  return {
    iznos: iz ? iz.v : null,
    litre: li ? li.v : null,
    cijena: ci ? ci.v : null,
    gorivo: go ? go.v : null,
    datum: da ? da.v : null,
    vrijeme: vr ? vr.v : null,
    postaja: po ? po.v : null,
    brojRacuna: br ? br.v : null,
    oib: po ? po.oib : null,
    sigurno: {
      iznos: !!iz?.sigurno,
      litre: !!li?.sigurno,
      cijena: !!ci?.sigurno,
      gorivo: !!go?.sigurno,
      datum: !!da?.sigurno,
      vrijeme: !!vr?.sigurno,
      postaja: !!po?.sigurno,
      brojRacuna: !!br?.sigurno,
    },
  };
}

/** Spoji rezultate više prolaza: prvo sigurno nađena vrijednost. */
export function spojiRacune(list) {
  const keys = ["iznos", "litre", "cijena", "gorivo", "datum", "vrijeme", "postaja", "brojRacuna", "oib"];
  const out = { iznos: null, litre: null, cijena: null, gorivo: null, datum: null, vrijeme: null, postaja: null, brojRacuna: null, oib: null, sigurno: {} };
  for (const k of keys) {
    const sig = list.find((r) => r[k] !== null && r[k] !== undefined && (k === "oib" || r.sigurno?.[k]));
    const any = list.find((r) => r[k] !== null && r[k] !== undefined);
    const pick = sig || any;
    out[k] = pick ? pick[k] : null;
    out.sigurno[k] = !!sig;
  }
  return out;
}

/** Je li na vozilu izričito upisana stvarna zapremina spremnika (a ne procjena po tipu). */
export const hasExactTankCapacity = (v) => !!(v && Number(v.tankCapacity) > 0);

/** Procijenjena ili upisana zapremina spremnika goriva za vozilo (u litrama). */
export function tankCapacityFor(v) {
  if (v && Number(v.tankCapacity) > 0) return Number(v.tankCapacity);
  const t = String(v?.type || "");
  if (/kamion|teret|teglja|truck|freight/i.test(t)) return 400;
  if (/kombi|dostav|furgon|van|delivery/i.test(t)) return 95;
  if (/vilju[šs]kar|stroj|forklift|machine/i.test(t)) return 60;
  return 70;
}

/** Normalizacija broja računa za provjeru duplikata. */
export const normReceiptNo = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, "");

/** Provjera unosa točenja (Korak 4):
 *  - litre × cijena ≈ iznos (upozorenje ako odstupa)
 *  - litre <= zapremina spremnika vozila (upozorenje/blokada ako prelazi)
 *  - isti broj računa za isto vozilo se odbija (tvrda greška)
 *  - kilometri su obavezni i >= zadnjeg stanja
 */
export function provjeriTocenje({ litre, cijena, iznos, km, lastKm = 0, tankCapacity = 70, tankEstimated = false, receiptNo = "", existingReceipts = [], olderReceipt = false }) {
  const errors = [];
  const warnings = [];
  const l = Number(litre), a = Number(iznos), c = cijena !== null && cijena !== undefined && cijena !== "" ? Number(cijena) : null;
  const k = Number(km);

  if (!Number.isFinite(l) || l <= 0) errors.push({ code: "litersInvalid", text: "Upiši valjan broj litara (veći od 0)." });
  if (!Number.isFinite(a) || a <= 0) errors.push({ code: "amountInvalid", text: "Upiši valjan iznos u eurima (veći od 0)." });
  if (!Number.isFinite(k) || k <= 0) errors.push({ code: "kmRequired", text: "Kilometri na brojilu su obavezni za točenje." });
  // Krug 3: stariji račun u uredu s manje km -> samo upozorenje; stanje vozila se ne smanjuje (zaštita ispravka km ostaje)
  else if (lastKm > 0 && k < lastKm && olderReceipt) warnings.push({ code: "kmLowerOlder", text: `Stariji račun: ${k} km je manje od trenutnog stanja (${lastKm} km). Stanje vozila se ne mijenja.` });
  else if (lastKm > 0 && k < lastKm) errors.push({ code: "kmLower", text: `Stanje brojila (${k} km) je manje od zadnjeg poznatog (${lastKm} km).` });

  if (Number.isFinite(l) && l > 0 && Number.isFinite(tankCapacity) && tankCapacity > 0 && l > tankCapacity) {
    if (tankEstimated) {
      warnings.push({ code: "tankExceeded", text: `Uneseno ${l.toFixed(2)} l prelazi procijenjenu zapreminu spremnika (${tankCapacity} l). Provjeri broj litara.` });
    } else {
      errors.push({ code: "tankExceeded", text: `Uneseno ${l.toFixed(2)} l prelazi zapreminu spremnika vozila (${tankCapacity} l).` });
    }
  }

  const normNo = normReceiptNo(receiptNo);
  if (normNo) {
    const dup = existingReceipts.some((r) => normReceiptNo(r) === normNo);
    if (dup) errors.push({ code: "duplicateReceipt", text: `Račun broj ${receiptNo.trim()} već je upisan za ovo vozilo.` });
  }

  if (Number.isFinite(l) && l > 0 && Number.isFinite(a) && a > 0 && Number.isFinite(c) && c > 0) {
    const expected = l * c;
    const diff = Math.abs(expected - a);
    if (diff > Math.max(0.08, a * 0.015)) {
      warnings.push({ code: "mathMismatch", text: `Provjeri iznos: ${l.toFixed(2)} l × ${c.toFixed(3)} € = ${expected.toFixed(2)} €, a upisano je ${a.toFixed(2)} €.` });
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Dvije decimale za prikaz u polju. */
export const fmt2 = (n) => (n === null || n === undefined ? "" : Number(n).toFixed(2));
/** Tri decimale za cijenu po litri. */
export const fmt3 = (n) => (n === null || n === undefined ? "" : Number(n).toFixed(3));
