import { t } from "./i18n.js";
/* Višedržavna Flota (Korak 1 — Pravila 4 i 5):
   - Pravilo 4: normalizacija starih HR vrijednosti pri čitanju bez prod JSONB migracije
     (gorivo, vrsta vozila, status guma); filteri, CSV izvoz i izvještaji rade preko kanonskih kodova;
     kod uređivanja/spremanja upisuju se kanonski kodovi.
   - Pravilo 5: nalozi.purpose i servisi.kind ostaju slobodan tekst uz predloženu listu kodova + author_lang. */

const fold = (s) => String(s ?? "")
  .trim()
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/g, "d");

/* ---------- Gorivo / pogon ---------- */
export const FUEL_LABELS = Object.freeze({
  diesel: "Dizel",
  petrol: "Benzin",
  hybrid: "Hibrid",
  electric: "Električno",
  lpg: "Plin (LPG)",
  cng: "CNG",
  adblue: "AdBlue",
});
export const FUEL_OPTIONS = Object.entries(FUEL_LABELS);

export function normalizeFuel(v) {
  const raw = String(v ?? "").trim();
  if (!raw) return "";
  const f = fold(raw);
  if (FUEL_LABELS[f]) return f;
  if (/dizel|diesel|eurodiesel/.test(f)) return "diesel";
  if (/benzin|bencin|eurosuper|supers*95|supers*100|petrol|gasoline/.test(f)) return "petrol";
  if (/hibrid|hybrid/.test(f)) return "hybrid";
  if (/elektr|electric|\bev\b|struj/.test(f)) return "electric";
  if (/lpg|autoplin|\bplin\b|\bunp\b/.test(f)) return "lpg";
  if (/\bcng\b|metan/.test(f)) return "cng";
  if (/ad\s*blue/.test(f)) return "adblue";
  return raw;
}

export function fuelLabel(v, lang = null) {
  const c = normalizeFuel(v);
  return FUEL_LABELS[c] ? t("fuel." + c, null, lang) : String(v || "—");
}

/* ---------- Vrsta vozila ---------- */
export const VEHICLE_TYPE_LABELS = Object.freeze({
  car: "Osobno",
  van: "Kombi",
  delivery: "Dostavno",
  truck: "Kamion",
  freight: "Teretno",
  forklift: "Viljuškar",
  machine: "Radni stroj",
});
export const VEHICLE_TYPE_OPTIONS = Object.entries(VEHICLE_TYPE_LABELS);

export function normalizeVehicleType(v) {
  const raw = String(v ?? "").trim();
  if (!raw) return "";
  const f = fold(raw);
  if (VEHICLE_TYPE_LABELS[f]) return f;
  if (/osobn|putnick|automobil|\bcar\b/.test(f)) return "car";
  if (/kombi|\bvan\b/.test(f)) return "van";
  if (/dostavn|delivery|lako\s*gospod/.test(f)) return "delivery";
  if (/kamion|\btruck\b/.test(f)) return "truck";
  if (/teretn|freight|gospodarsk/.test(f)) return "freight";
  if (/viljusk|vilicar|forklift/.test(f)) return "forklift";
  if (/radni\s*stroj|stroj|machine/.test(f)) return "machine";
  return raw;
}

export function vehicleTypeLabel(v, lang = null) {
  const c = normalizeVehicleType(v);
  return VEHICLE_TYPE_LABELS[c] ? t("vtype." + c, null, lang) : String(v || "—");
}

export function isMachineVehicleType(v) {
  const c = normalizeVehicleType(v);
  return c === "forklift" || c === "machine";
}

/* ---------- Status guma ---------- */
export const TIRE_STATUS_LABELS = Object.freeze({
  mounted: "Na vozilu",
  stored: "U skladištu",
  worn: "Istrošene",
  disposed: "Otpisane",
});

export function normalizeTireStatus(status, mountedFlag) {
  const raw = String(status ?? "").trim();
  if (raw) {
    const f = fold(raw);
    if (TIRE_STATUS_LABELS[f]) return f;
    if (/na\s*vozil|montir|postavlj/.test(f)) return "mounted";
    if (/skladist|sprem|pohran/.test(f)) return "stored";
    if (/istros|zamjen|potros/.test(f)) return "worn";
    if (/otpis|rashod|bacen/.test(f)) return "disposed";
  }
  if (mountedFlag === true) return "mounted";
  if (mountedFlag === false) return "stored";
  return "stored";
}

export function tireStatusLabel(status, mounted, lang = null) {
  const c = normalizeTireStatus(status, mounted);
  return TIRE_STATUS_LABELS[c] ? t("tire." + c, null, lang) : t("tire.stored", null, lang);
}

/* ---------- Pomoćne funkcije za čitanje / pisanje zapisa ---------- */
export function normalizeVehicleRead(v) {
  if (!v) return v;
  return {
    ...v,
    fuel: normalizeFuel(v.fuel),
    type: normalizeVehicleType(v.type),
  };
}

export function prepareVehicleWrite(v) {
  if (!v) return v;
  const out = { ...v };
  if (out.fuel !== undefined && out.fuel !== null && String(out.fuel).trim() !== "") {
    out.fuel = normalizeFuel(out.fuel);
  }
  if (out.type !== undefined && out.type !== null && String(out.type).trim() !== "") {
    out.type = normalizeVehicleType(out.type);
  }
  return out;
}

export function normalizeTireRead(g) {
  if (!g) return g;
  const status = normalizeTireStatus(g.status, g.mounted);
  return { ...g, status, mounted: status === "mounted" };
}

export function prepareTireWrite(g) {
  if (!g) return g;
  const status = normalizeTireStatus(g.status, g.mounted);
  return { ...g, status, mounted: status === "mounted" };
}

/* ---------- Pravilo 5: slobodan tekst uz predloženu listu kodova + author_lang ---------- */
export const SUPPORTED_LANGS = ["hr", "sl", "bs", "sr", "me", "en"];

export const PURPOSE_LABELS = Object.freeze({
  delivery: "Dostava robe",
  supply: "Nabava",
  field_service: "Servis na terenu",
  client_visit: "Posjet klijentu",
  transfer: "Prijevoz osoblja",
  other: "Ostalo",
});
export const PURPOSE_SUGGESTIONS = Object.entries(PURPOSE_LABELS);

export const SERVICE_KIND_LABELS = Object.freeze({
  small_service: "Mali servis",
  major_service: "Veliki servis",
  tire_change: "Zamjena guma",
  brakes: "Kočnice",
  repair: "Popravak",
  oil_change: "Zamjena ulja",
});
export const SERVICE_KIND_SUGGESTIONS = Object.entries(SERVICE_KIND_LABELS);

export function purposeLabel(v, lang = null) {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return PURPOSE_LABELS[s] ? t("purpose." + s, null, lang) : s;
}

export function serviceKindLabel(v, lang = null) {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return SERVICE_KIND_LABELS[s] ? t("service." + s, null, lang) : s;
}

export function detectAuthorLang(overrideLang) {
  const raw = String(
    overrideLang
    || (typeof globalThis.document !== "undefined" ? globalThis.document?.documentElement?.lang : "")
    || "hr"
  ).trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(raw) ? raw : "hr";
}

export function prepareOrderWrite(rec, lang) {
  return {
    ...rec,
    purpose: String(rec?.purpose ?? "").trim(),
    author_lang: detectAuthorLang(rec?.author_lang || lang),
  };
}

export function prepareServiceWrite(rec, lang) {
  return {
    ...rec,
    kind: String(rec?.kind ?? "").trim(),
    author_lang: detectAuthorLang(rec?.author_lang || lang),
  };
}
