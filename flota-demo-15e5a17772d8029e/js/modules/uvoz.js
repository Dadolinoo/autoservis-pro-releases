/* Uvoz poslovnica, vozila i izvoda kartica za gorivo iz CSV ili Excel (.xlsx) datoteke. */
import { esc, icon, downloadCSV } from "../util.js";
import { store } from "../store.js";
import { toast, confirmBox } from "../ui.js";
import { evaluateKm } from "./kilometraza.js";
import { normalizeCountryCode, normalizeCurrencyCode, defaultCurrencyForRecord, applyExpenseCurrency, fmtMoney, amountEurOf, refreshEstimatedRecords, SUPPORTED_CURRENCIES } from "../valute.js";

const DATE_COLS = { registracija: ["registracija do", "reg do", "registracija vrijedi do", "istek registracije"], ao: ["ao do", "ao osiguranje do", "osiguranje do", "polica ao do"], kasko: ["kasko do", "kasko osiguranje do"], tehnicki: ["tehnički do", "tehnicki do", "tehnički pregled do", "tehnicki pregled do"] };
export const CARD_VEHICLE_MAP_KEY = "dh-logix-flota.card-vehicle-map.v1";

export const SPEC = {
  poslovnice: { title: "Poslovnice", cols: [["name", "Naziv", ["naziv", "poslovnica", "ime", "naziv poslovnice"], true], ["kind", "Vrsta", ["vrsta", "tip"]], ["address", "Adresa", ["adresa", "ulica"]], ["postal", "Poštanski broj", ["poštanski broj", "postanski broj", "pbr", "pošta"]], ["city", "Grad", ["grad", "mjesto"]], ["phone", "Telefon", ["telefon", "tel", "mobitel"]], ["hours", "Radno vrijeme", ["radno vrijeme"]], ["country", "Država", ["država", "drzava", "country", "zemlja"]]],
    sample: [["Centralno skladište", "skladište", "Industrijska 1", "10000", "Zagreb", "01 2345 678", "Pon - Pet: 07:00-15:00"], ["Poslovnica Split", "poslovnica", "Splitska 5", "21000", "Split", "021 123 456", "Pon - Pet: 08:00-18:00 · Sub: 08:00-13:00"]] },
  vozila: { title: "Vozila", cols: [["plate", "Registracija", ["registracija", "reg. oznaka", "registarska oznaka", "tablice", "reg"], true], ["type", "Vrsta", ["vrsta", "tip", "vrsta vozila"]], ["make", "Marka", ["marka", "proizvođač"]], ["model", "Model", ["model"]], ["year", "Godište", ["godište", "godiste", "godina"]], ["fuel", "Gorivo", ["gorivo"]], ["vin", "Broj šasije", ["broj šasije", "broj sasije", "vin", "šasija"]], ["km", "Kilometraža", ["kilometraža", "kilometraza", "km", "stanje km"]], ["branch", "Poslovnica", ["poslovnica", "lokacija", "skladište"]], ["driver", "Vozač", ["vozač", "vozac", "korisničko ime vozača"]],
      ["registracija", "Registracija do", DATE_COLS.registracija], ["ao", "AO do", DATE_COLS.ao], ["kasko", "Kasko do", DATE_COLS.kasko], ["tehnicki", "Tehnički do", DATE_COLS.tehnicki]],
    sample: [["ZG 1234-AB", "Dostavno", "Renault", "Master", "2021", "Dizel", "VF1MA000000000001", "84500", "Centralno skladište", "", "2027-03-15", "2027-03-15", "", "2027-03-10"]] },
  gorivo: { title: "Gorivo (INA / DKV / OMV)", cols: [
      ["plate", "Registracija", ["registracija", "reg. oznaka", "reg oznaka", "registarska oznaka", "registarski broj", "tablice", "reg", "vozilo", "vehicle", "license plate", "licence plate", "plate number", "plate", "registration", "vehicle registration", "reg broj", "reg no", "registrska številka"], false],
      ["date", "Datum", ["datum", "datum točenja", "datum tocenja", "datum računa", "datum racuna", "datum transakcije", "datum i vrijeme", "datum i vreme", "date", "transaction date", "trans date", "date drawn", "delivery date", "datum isporuke", "posting date"], true],
      ["liters", "Litre", ["litre", "litara", "litri", "količina", "kolicina", "količina (l)", "kolicina (l)", "quantity", "qty", "liters", "litres", "gorivo (l)", "gorivo l", "l", "volume"], true],
      ["amount", "Iznos", ["iznos", "ukupno", "total amount", "ukupni iznos", "iznos ukupno", "iznos s pdv", "iznos s pdv-om", "bruto", "bruto iznos", "iznos bruto", "gross", "gross amount", "total gross", "amount", "amount incl vat", "amount with vat", "total", "cijena", "vrednost", "znesek"], true],
      ["netAmount", "Neto iznos", ["net amount", "amount without vat", "amount excl vat", "neto", "neto iznos", "iznos bez pdv", "iznos bez pdv-a", "osnovica"]],
      ["vatAmount", "PDV", ["vat amount", "pdv", "iznos pdv", "iznos pdv-a", "tax amount"]],
      ["currency", "Valuta", ["valuta", "currency", "cur", "curr"]],
      ["product", "Proizvod", ["proizvod", "artikl", "artikal", "product", "product name", "item", "item purchased", "vrsta goriva", "vrsta artikla", "naziv proizvoda", "naziv artikla", "opis", "description", "usluga"]],
      ["lob", "Kategorija", ["lob", "kategorija", "category", "grupa"]],
      ["txType", "Vrsta transakcije", ["transaction type", "vrsta transakcije", "tip transakcije", "tx type"]],
      ["unit", "Jedinica", ["unit", "jedinica", "jm", "jedinica mjere", "uom"]],
      ["station", "Postaja", ["postaja", "benzinska postaja", "prodajno mjesto", "prodajno mesto", "station", "lokacija", "mjesto", "site", "crpka"]],
      ["km", "Kilometraža", ["kilometraža", "kilometraza", "km", "stanje km", "odometer", "prevoženi km"]],
      ["txNo", "Broj transakcije", ["transaction number", "broj transakcije", "transakcija", "tx no", "transaction id", "trans no"]],
      ["receiptNo", "Broj računa", ["broj računa", "broj racuna", "br računa", "br racuna", "račun", "racun", "receipt", "reference", "ref"]],
      ["invoiceNo", "Zbirni račun", ["invoice", "invoice no", "zbirni račun", "zbirni racun", "document no", "doc no"]],
      ["cardNo", "Kartica", ["kartica", "broj kartice", "card", "card no", "card number", "vip/card number", "fuel card", "ina kartica", "dkv kartica", "omv kartica"]],
    ],
    sample: [["ZG 1234-AB", "2026-12-15", "54,20", "82,93", "", "", "EUR", "Eurodiesel", "", "Purchase", "L", "INA Jankomir", "85120", "TX-00412", "INA-2026-00412", "700112233"]] },
};

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.*:]/g, "").trim();
const escRe = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const headerMatches = (h, target) => {
  if (!h || !target) return false;
  if (h === target) return true;
  if (h.includes("\ufffd")) {
    const rx = new RegExp("^" + h.split("\ufffd").map(escRe).join("[čćžšđ]") + "$");
    return rx.test(target);
  }
  return false;
};

/** Dekodira bajtove CSV/TXT datoteke: UTF-8, a ako sadrži nevaljane bajtove (U+FFFD) prelazi na Windows-1250. */
export function decodeCSVBuffer(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("\ufffd")) return utf8;
  try { return new TextDecoder("windows-1250").decode(bytes); } catch { return utf8; }
}

/** CSV: odvajač ; , ili tab (prepoznaje se iz prvih redaka), navodnici po RFC 4180. */
export function parseCSV(text) {
  text = String(text).replace(/^\ufeff/, "");
  const sampleLines = text.split(/\r?\n/).filter((l) => l.trim() !== "").slice(0, 20);
  const sep = [";", "\t", ","].map((c) => [c, sampleLines.reduce((m, l) => Math.max(m, l.split(c).length), 1)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = "", qd = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (qd) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else qd = false; } else cell += c; continue; }
    if (c === '"') qd = true; else if (c === sep) { row.push(cell); cell = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ""));
}

/** Datum: 2027-03-15, 15.3.2027., 15/03/2027, 15-12-2026, 15.12.26 ili Excel serijski broj. */
const okDate = (y, m, d) => { const dt = new Date(Date.UTC(+y, +m - 1, +d)); return dt.getUTCFullYear() === +y && dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d ? String(+y).padStart(4, "0") + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0") : null; };
const okTime = (h, min, sec) => +h >= 0 && +h <= 23 && +min >= 0 && +min <= 59 && (sec == null || (+sec >= 0 && +sec <= 59));
export function parseDate(v) {
  if (v == null || v === "") return "";
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10); }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/))) {
    if (m[4] != null && !okTime(m[4], m[5], m[6])) return null;
    return okDate(m[1], m[2], m[3]);
  }
  if ((m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})\.?(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?$/))) {
    if (m[4] != null && !okTime(m[4], m[5], m[6])) return null;
    const y = m[3].length === 2 ? (+m[3] < 70 ? 2000 + +m[3] : 1900 + +m[3]) : +m[3];
    return okDate(y, m[2], m[1]);
  }
  return null;
}

const num = (v) => { if (v === "" || v == null) return null; const n = Number(String(v).replace(/\s|\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
/** Pametno parsiranje decimalnog broja iz HR/EU (1.234,56) ili EN (1,234.56 / 54.20) zapisa. */
export function isAmbiguousThousandsDot(v) {
  if (typeof v !== "string") return false;
  const s = v.trim().replace(/[\s€$£]/g, "").replace(/(EUR|BAM|KM|RSD|AED|GBP|USD)$/i, "").trim();
  return /^-?\d{1,3}\.\d{3}$/.test(s);
}
/** Prepoznaje decimalni stil izvoda: "comma" (HR/EU: 54,20 ili 1.234,56), "dot" (EN/DKV: 18.50 ili 1,234.56) ili "auto". */
export function detectDecimalStyle(values = []) {
  let hasCommaDec = false, hasDotDec = false;
  for (const v of values) {
    if (typeof v !== "string") continue;
    const s = v.trim().replace(/[\s€$£]/g, "").replace(/(EUR|BAM|KM|RSD|AED|GBP|USD)$/i, "").trim();
    if (!s) continue;
    const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
    if (lc > ld && /,\d{1,3}$/.test(s)) hasCommaDec = true;
    else if (ld > lc && (lc >= 0 || /\.\d{1,2}$/.test(s))) hasDotDec = true;
  }
  if (hasCommaDec && !hasDotDec) return "comma";
  if (hasDotDec && !hasCommaDec) return "dot";
  return "auto";
}
export function parseDecimal(v, { decimalStyle = "auto" } = {}) {
  if (v === "" || v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/[\s€$£]/g, "").replace(/(EUR|BAM|KM|RSD|AED|GBP|USD)$/i, "").trim();
  if (!s) return null;
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else if (lastDot > lastComma) {
    if (lastComma === -1 && decimalStyle !== "dot" && /^-?\d{1,3}(?:\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    else s = s.replace(/,/g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
export function detectFuelCardProvider(headers = [], fname = "", station = "") {
  const hay = " " + [fname, station, ...(headers || [])].join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  if (/\bina\b|ina\s*kartic/.test(hay)) return "INA";
  if (/\bdkv\b/.test(hay)) return "DKV";
  if (/\bomv\b/.test(hay)) return "OMV";
  if (/\bpetrol\b/.test(hay)) return "Petrol";
  if (/\benoc\b/.test(hay)) return "ENOC";
  if (/\bmotia\b/.test(hay)) return "MOTIA";
  return "Kartica";
}

const plateKey = (p) => String(p || "").toUpperCase().replace(/[^0-9A-ZČĆŠĐŽ\ufffd]/g, "");
const normCard = (c) => String(c || "").trim().toUpperCase().replace(/\s+/g, "");
const r2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const defaultTenantId = () => { try { return String(store?.tenant?.id || "default").trim().toLowerCase() || "default"; } catch { return "default"; } };

/** Ključ potvrđene veze kartica → vozilo ograničen na tvrtku i dobavljača (M25). */
export function cardLinkKey(cardNo, provider = "kartica", tenantId = "") {
  const c = normCard(cardNo);
  if (!c) return "";
  const t = String(tenantId || defaultTenantId()).trim().toLowerCase() || "default";
  const p = String(provider || "kartica").trim().toLowerCase() || "kartica";
  return t + "|" + p + "|" + c;
}

/** Pronalazi vozilo po registraciji (podržava i U+FFFD znakove iz Windows-1250 samo ako je pogodak jednoznačan). */
function findVehicleByPlate(plate, vehicles) {
  const pk = plateKey(plate);
  if (!pk) return null;
  const exact = vehicles.find((v) => plateKey(v.plate) === pk);
  if (exact) return exact;
  if (pk.includes("\ufffd")) {
    const rx = new RegExp("^" + pk.split("\ufffd").map(escRe).join("[ČĆŽŠĐ]") + "$");
    const hits = vehicles.filter((v) => rx.test(plateKey(v.plate)));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

/** Potvrđene veze kartica → vozilo po tvrtki i dobavljaču (M25 / R1 / R2). */
export function getCardVehicleMap() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(CARD_VEHICLE_MAP_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch { return {}; }
}
export function saveCardVehicleLink(cardNo, vehicleId, { provider = "kartica", tenantId = "" } = {}) {
  const k = cardLinkKey(cardNo, provider, tenantId);
  if (!k || !vehicleId) return false;
  try {
    const cur = getCardVehicleMap();
    cur[k] = vehicleId;
    globalThis.localStorage?.setItem(CARD_VEHICLE_MAP_KEY, JSON.stringify(cur));
    return true;
  } catch { return false; }
}
export function removeCardVehicleLink(cardNo, { provider = "kartica", tenantId = "" } = {}) {
  const k = cardLinkKey(cardNo, provider, tenantId);
  if (!k) return false;
  try {
    const cur = getCardVehicleMap();
    delete cur[k];
    globalThis.localStorage?.setItem(CARD_VEHICLE_MAP_KEY, JSON.stringify(cur));
    return true;
  } catch { return false; }
}

const RE_TOPUP = /\b(top[\s-]?up|nadoplata|recharge|uplata\s+na\s+karticu|deposit|prepayment|avans|credit\s+load|card\s+load|punjenje\s+kartice)\b/i;
const RE_SUMMARY_ROW = /^(ukupno|sveukupno|zbroj|total|subtotal|grand\s*total|sum|summary|skupaj)\b/i;
const RE_LITRE_UNIT = /^(L|LIT|LITER|LITRE|LITERS|LITRES|LITARA)$/i;
const RE_EV_UNIT = /^(KWH|KW\s*H|MWH|WH)$/i;
const NON_FUEL_RULES = [
  ["adblue", /\b(ad[\s-]*blue|urea|def|aus[\s-]*32)\b/i, "AdBlue (nije gorivo)"],
  ["maziva", /\b(lubric\w*|maziv\w*|motor\w*\s+ulj\w*|ulje|oil|antifriz|antifreeze|tekućin\w*\s+za\s+stakl\w*|tekucin\w*\s+za\s+stakl\w*|windscreen|washer\s+fluid|coolant|brake\s+fluid|grease)\b/i, "maziva / ulja (nije gorivo)"],
  ["pranje", /\b(pranj\w*|autopraon\w*|car\s*wash|wash|cleaning|čišćenj\w*|ciscenj\w*)\b/i, "pranje vozila (nije gorivo)"],
  ["cestarina", /\b(cestarin\w*|enc|hac|toll\w*|vignett\w*|vinjet\w*|putarin\w*|parking|parkiranj\w*|tunnel|tunel|bridge|mostarin\w*|ferry|trajekt)\b/i, "cestarina / parking (nije gorivo)"],
  ["ostalo", /\b(shop|trgovin\w*|kava|coffee|food|hrana|piće|pice|snack|tobacco|cigarett\w*|fee|naknad\w*|service\s+charge|card\s+fee|membership|accessor\w*|oprema|gume|tyre|tire|servis|repair|popravak)\b/i, "nefuel stavka (nije gorivo)"],
];
const RE_FUEL_PRODUCT = /\b(diesel|dizel|eurodiesel|eurodizel|benzin|eurosuper|super|petrol|gasoline|unleaded|high\s*octane|octane|special|e-?plus|e5|e10|b7|b10|lpg|autoplin|plin|cng|lng|fuel|gorivo|class\s*plus|maxxmotion|q\s*max|v-?power|ecto|ultima|evo|premium|regular|95|98|100)\b/i;

export function isCardTopup(txType = "", product = "", lob = "") {
  return RE_TOPUP.test(String(txType || "")) || RE_TOPUP.test(String(product || "")) || RE_TOPUP.test(String(lob || ""));
}
export function classifyFuelProduct(product = "", lob = "", unit = "") {
  const p = String(product || "").trim();
  const l = String(lob || "").trim();
  const u = String(unit || "").trim();
  // R9: punjenje električnog vozila (kWh) nikad se ne preskače tiho kao nefuel → ide „za provjeru”
  if (RE_EV_UNIT.test(u) || /\b(ev\s*punjenj\w*|električn\w*\s+punjenj\w*|elektricn\w*\s+punjenj\w*|kwh|charging)\b/i.test(p)) {
    return { isFuel: true, kind: "ev-kwh", needsReview: true, reason: "punjenje električnog vozila (" + (u || "kWh") + ") — za provjeru" };
  }
  if (!p && !l) {
    if (u && !RE_LITRE_UNIT.test(u)) return { isFuel: true, kind: "non-litre-unit", needsReview: true, reason: "jedinica nije u litrama (" + u + ") — za provjeru" };
    return { isFuel: true, kind: "unknown-empty", needsReview: false, reason: "" };
  }
  for (const [cat, re, reason] of NON_FUEL_RULES) {
    if (re.test(p) || (l && re.test(l))) return { isFuel: false, kind: cat, needsReview: false, reason };
  }
  if (RE_FUEL_PRODUCT.test(p) || /^(FUEL|GORIVO)$/i.test(l)) {
    // M23: i poznato gorivo s nelitarskom jedinicom (GAL, US gal, kg...) ide „za provjeru”
    if (u && !RE_LITRE_UNIT.test(u)) return { isFuel: true, kind: "non-litre-unit", needsReview: true, reason: "jedinica nije u litrama (" + u + ") — za provjeru" };
    return { isFuel: true, kind: "fuel", needsReview: false, reason: "" };
  }
  if (u && !RE_LITRE_UNIT.test(u)) return { isFuel: false, kind: "ostalo", needsReview: false, reason: "nefuel stavka: " + (p || l) };
  return { isFuel: true, kind: "unrecognized", needsReview: true, reason: p ? "nepoznat proizvod („" + p + "”) — za provjeru" : "" };
}

function matchHeaderRow(spec, rows) {
  const limit = Math.min(rows.length, 25);
  let best = { rowIdx: 0, idx: {}, score: -1, reqScore: -1 };
  for (let r = 0; r < limit; r++) {
    const head = (rows[r] || []).map(norm);
    const idx = {};
    let score = 0, reqScore = 0;
    for (const [key, label, aliases, req] of spec.cols) {
      const nl = norm(label);
      const i = head.findIndex((h) => headerMatches(h, nl) || aliases.some((a) => headerMatches(h, norm(a))));
      if (i >= 0) {
        idx[key] = i;
        score++;
        if (req) reqScore++;
      }
    }
    if (reqScore > best.reqScore || (reqScore === best.reqScore && score > best.score)) {
      best = { rowIdx: r, idx, score, reqScore };
    }
  }
  return best;
}

function makeBucket() { return { rows: 0, liters: 0, amount: 0, byCurrency: {} }; }
function addToBucket(b, liters, amount, currency) {
  b.rows++;
  if (Number.isFinite(liters)) b.liters = r2(b.liters + liters);
  if (Number.isFinite(amount)) {
    b.amount = r2(b.amount + amount);
    const ck = currency || "NEPOZNATA";
    b.byCurrency[ck] = r2((b.byCurrency[ck] || 0) + amount);
  }
}

function dayDiff(d1, d2) {
  if (!d1 || !d2) return 9999;
  return Math.abs(Math.round((Date.parse(d1 + "T00:00:00Z") - Date.parse(d2 + "T00:00:00Z")) / 86400000));
}

function fmtImportAmount(amount, currency) {
  if (amount == null || Number.isNaN(Number(amount))) return "";
  const sup = normalizeCurrencyCode(currency);
  if (sup) return fmtMoney(amount, sup);
  const f = Number(amount).toLocaleString("hr-HR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? f + " " + currency : f + " (bez valute)";
}

function matchesExistingExpense(p, expenses, branches) {
  if (!p.veh || !p.date || !(p.liters > 0) || !(p.amount > 0)) return false;
  const normProv = p.provider.toLowerCase();
  const normRec = p.effectiveReceiptNo.toLowerCase();
  return (expenses || []).some((t) => {
    if (t.cat !== "gorivo") return false;
    const tRec = String(t.receiptNo || "").trim().toLowerCase();
    const tCur = t.currency ? String(t.currency).trim().toUpperCase() : (p.cur ? defaultCurrencyForRecord(t, branches.find((b) => b.id === t.branchId) || null) : "");
    const sameEvent = String(t.date || "").slice(0, 10) === p.date && Math.abs((+t.liters || 0) - p.liters) < 0.05 && Math.abs((+t.amount || 0) - p.amount) < 0.05;
    if (normRec && tRec) {
      const sameProv = t.importSource ? String(t.importSource).trim().toLowerCase() === normProv : t.vehicleId === p.veh.id;
      // M26b: zbirni broj računa (Invoice no) bez broja transakcije sam nije duplikat ako se razlikuju datum/litre/iznos/valuta
      if (p.isCollectiveInvoice) return tRec === normRec && sameProv && sameEvent && tCur === p.cur && t.vehicleId === p.veh.id; // M26c: i isto vozilo
      return tRec === normRec && sameProv;
    }
    if (tCur !== p.cur) return false;
    return t.vehicleId === p.veh.id && sameEvent;
  });
}

/** Redovi → zapisi + greške / upozorenja / status „za provjeru” po retku (ništa se još ne sprema). */
export function mapRows(kind, rows, { branches = [], users = [], vehicles = [], expenses = [], fileName: fname = "", currency: explicitCurrency = "", defaultVehicleId = "", cardMap = null, allowNetAmount = false, tenantId = "" } = {}) {
  const spec = SPEC[kind];
  if (!rows || !rows.length) return { error: "Datoteka je prazna.", items: [] };
  const hdr = matchHeaderRow(spec, rows);
  const idx = hdr.idx;
  const head = (rows[hdr.rowIdx] || []).map(norm);
  const dataRows = rows.slice(hdr.rowIdx + 1);

  const missing = spec.cols.filter((c) => {
    if (!c[3]) return false;
    if (kind === "gorivo" && c[0] === "amount" && idx.netAmount != null) return false;
    return idx[c[0]] == null;
  }).map((c) => c[1]);
  if (missing.length) return { error: "Nedostaje stupac: " + missing.join(", ") + ". Preuzmi predložak.", items: [] };

  const items = [];
  const seen = new Set();

  if (kind === "gorivo") {
    const amtCol = idx.amount != null ? idx.amount : idx.netAmount;
    const hasGrossCol = idx.amount != null;
    const hasNetCol = idx.netAmount != null;
    const hasVatCol = idx.vatAmount != null;
    const hasCurrencyCol = idx.currency != null;
    const hasPlateCol = idx.plate != null;
    const chosenCur = normalizeCurrencyCode(explicitCurrency) || (String(explicitCurrency || "").trim().toUpperCase().match(/^[A-Z]{3}$/) ? String(explicitCurrency).trim().toUpperCase() : "");
    const defaultVeh = defaultVehicleId ? vehicles.find((v) => v.id === defaultVehicleId) || null : null;
    const effectiveCardMap = cardMap || getCardVehicleMap();
    const tid = String(tenantId || defaultTenantId()).trim().toLowerCase() || "default";

    const decimalStyle = detectDecimalStyle(dataRows.flatMap((r) => [
      idx.liters != null ? r[idx.liters] : "",
      amtCol != null ? r[amtCol] : "",
      hasNetCol ? r[idx.netAmount] : "",
      hasVatCol ? r[idx.vatAmount] : "",
    ]));

    // Pass 0 (N1 / N3 / M25b): skeniraj eksplicitne registracije u ovoj datoteci i povijesne troškove u bazi
    // PRIJE rješavanja redaka bez registracije preko zapamćene veze kartica → vozilo
    const fileCardVehicles = new Map();
    const histCardVehicles = new Map();
    for (const t of (expenses || [])) {
      if (!t || t.cat !== "gorivo" || !t.cardNo || !t.vehicleId) continue;
      // N4: povijest kartice po broju kartice unutar tvrtke, bez obzira na dobavljača
      const hk = cardLinkKey(t.cardNo, "*", tid);
      if (!histCardVehicles.has(hk)) histCardVehicles.set(hk, new Set());
      histCardVehicles.get(hk).add(t.vehicleId);
    }
    dataRows.forEach((r) => {
      const g = (k) => (idx[k] == null ? "" : r[idx[k]] ?? "");
      const rp = String(g("plate")).trim().toUpperCase();
      const cn = String(g("cardNo")).trim();
      if (!rp || !cn) return;
      const v = findVehicleByPlate(rp, vehicles);
      if (!v) return;
      const prov = detectFuelCardProvider(head, fname, String(g("station")).trim());
      const fk = cardLinkKey(cn, prov, tid);
      if (!fileCardVehicles.has(fk)) fileCardVehicles.set(fk, new Set());
      fileCardVehicles.get(fk).add(v.id);
    });

    // Pass 1: parsiraj sve podatkovne retke (preskoči prazne i redove „Ukupno”)
    const parsed = [];
    let skippedSummary = 0;
    dataRows.forEach((r, i) => {
      const g = (k) => (idx[k] == null ? "" : r[idx[k]] ?? "");
      const line = hdr.rowIdx + i + 2;
      const nonEmpty = r.filter((x) => String(x ?? "").trim() !== "");
      if (!nonEmpty.length) return;
      const firstText = String(g("plate") || nonEmpty[0] || "").trim();
      const rawDate = g("date");
      const date = parseDate(rawDate);
      if (RE_SUMMARY_ROW.test(firstText) && !date) { skippedSummary++; return; }

      const rawPlate = String(g("plate")).trim().toUpperCase();
      const cardNo = String(g("cardNo")).trim();
      const txType = String(g("txType")).trim();
      const product = String(g("product")).trim();
      const lob = String(g("lob")).trim();
      const unit = String(g("unit")).trim();
      const station = String(g("station")).trim();
      const txNo = String(g("txNo")).trim();
      const receiptCol = String(g("receiptNo")).trim();
      const invoiceNo = String(g("invoiceNo")).trim();
      const hasTxNo = !!txNo;
      const isCollectiveInvoice = !txNo && !receiptCol && !!invoiceNo;
      const effectiveReceiptNo = txNo || receiptCol || invoiceNo;
      const provider = detectFuelCardProvider(head, fname, station);

      const rawLiters = g("liters");
      const liters = parseDecimal(rawLiters, { decimalStyle });
      const rawGross = hasGrossCol ? g("amount") : "";
      const rawNet = hasNetCol ? g("netAmount") : "";
      const rawVat = hasVatCol ? g("vatAmount") : "";
      const grossVal = hasGrossCol ? parseDecimal(rawGross, { decimalStyle }) : null;
      const netVal = hasNetCol ? parseDecimal(rawNet, { decimalStyle }) : null;
      const vatVal = hasVatCol ? parseDecimal(rawVat, { decimalStyle }) : null;

      let amount = null, rawAmount = rawGross, amountIsNet = false, amountMismatch = false;
      if (hasGrossCol && grossVal != null) {
        amount = grossVal; rawAmount = rawGross;
        // M27: kad postoje sva 3 iznosa (bruto, neto, PDV), provjeri bruto = neto + PDV (u cent)
        if (hasNetCol && netVal != null && !Number.isNaN(netVal) && hasVatCol && vatVal != null && !Number.isNaN(vatVal)) {
          if (Math.abs(grossVal - r2(netVal + vatVal)) > 0.015) amountMismatch = true;
        }
      } else if (hasNetCol && netVal != null && hasVatCol && vatVal != null && !Number.isNaN(vatVal)) {
        amount = r2(netVal + vatVal); rawAmount = rawNet;
      } else if (hasNetCol && netVal != null) {
        amount = netVal; rawAmount = rawNet; amountIsNet = true;
      }

      // Valuta (E7 + M22: bez pogađanja EUR ni za nedostajući stupac ni za praznu ćeliju; fallback samo za prazne)
      const rawCur = String(g("currency")).trim();
      const rawCurUp = rawCur.toUpperCase();
      let cur = "", currencySupported = false, currencyMissing = false;
      if (hasCurrencyCol && rawCurUp) {
        const sup = normalizeCurrencyCode(rawCurUp);
        if (sup) { cur = sup; currencySupported = true; }
        else { cur = rawCurUp; currencySupported = false; }
      } else if (chosenCur) {
        cur = chosenCur;
        currencySupported = !!normalizeCurrencyCode(chosenCur);
      } else {
        cur = "";
        currencyMissing = true;
      }

      // Vozilo: 1) registracija u retku, 2) potvrđena veza kartica → vozilo (samo bez sukoba u datoteci i bazi!), 3) izričito vozilo za cijelu datoteku
      let veh = null, resolvedVia = "", cardLinkConflict = false, cardHistConflict = false;
      const scopedKey = cardNo ? cardLinkKey(cardNo, provider, tid) : "";
      const histSet = scopedKey ? (histCardVehicles.get(cardLinkKey(cardNo, "*", tid)) || null) : null;
      const fileSet = scopedKey ? (fileCardVehicles.get(scopedKey) || null) : null;
      if (rawPlate) {
        veh = findVehicleByPlate(rawPlate, vehicles);
        if (veh) {
          resolvedVia = "plate";
          if (histSet && [...histSet].some((id) => id !== veh.id)) cardHistConflict = true;
        }
      } else {
        const mappedId = scopedKey ? (effectiveCardMap[scopedKey] || "") : "";
        if (mappedId) {
          const conflictInFile = !!(fileSet && [...fileSet].some((id) => id !== mappedId));
          const conflictInHist = !!(histSet && [...histSet].some((id) => id !== mappedId));
          if (conflictInFile || conflictInHist) {
            cardLinkConflict = true;
            cardHistConflict = conflictInHist;
          } else {
            veh = vehicles.find((v) => v.id === mappedId) || null;
            if (veh) resolvedVia = "card-map";
          }
        }
        if (!veh && defaultVeh) {
          veh = defaultVeh;
          resolvedVia = "default-vehicle";
        }
      }
      const plate = veh ? veh.plate : rawPlate;
      const pk = plateKey(plate);

      // Klasifikacija nadoplate i proizvoda (uklj. M23 nelitarske jedinice, R8 AD-BLUE, R9 kWh)
      const topup = isCardTopup(txType, product, lob);
      const prodClass = topup ? { isFuel: false, kind: "topup", needsReview: false, reason: "nadoplata kartice" } : classifyFuelProduct(product, lob, unit);
      const isNegative = (liters != null && !Number.isNaN(liters) && liters < 0) || (amount != null && !Number.isNaN(amount) && amount < 0);

      parsed.push({
        line, rawPlate, plate, pk, veh, resolvedVia, cardLinkConflict, cardHistConflict, date, rawLiters, liters, rawAmount, amount, amountIsNet, amountMismatch,
        grossVal, netVal, vatVal, rawCur, rawCurUp, cur, currencySupported, currencyMissing, kmRaw: g("km"),
        station, txNo, invoiceNo, hasTxNo, isCollectiveInvoice, effectiveReceiptNo, cardNo, provider, txType, product, lob, unit,
        topup, prodClass, isNegative,
        stornoPairedWith: null, stornoUnpaired: false, stornoAlreadyInDb: false,
      });
    });

    // Pass 2: uparivanje storna (M24d/e/f: storno prolazi iste zaštite kao običan redak — valuta, jedinica, identitet, oblik iznosa — PRIJE uparivanja)
    const canPairStornoRow = (row) => {
      if (!row.cur || row.currencyMissing) return false;
      if (row.prodClass.needsReview) return false;
      if (row.unit && !RE_LITRE_UNIT.test(row.unit)) return false;
      if (row.amountMismatch) return false;
      if (!row.veh && !row.pk && !row.cardNo) return false;
      return true;
    };
    const usedForStorno = new Set();
    for (let i = 0; i < parsed.length; i++) {
      const neg = parsed[i];
      if (!neg.isNegative || neg.topup || !neg.prodClass.isFuel) continue;
      if (!(neg.liters < 0 || neg.amount < 0)) continue;
      if (!canPairStornoRow(neg)) {
        neg.stornoUnpaired = true;
        continue;
      }
      let bestIdx = -1, bestScore = Infinity;
      for (let j = 0; j < parsed.length; j++) {
        if (i === j || usedForStorno.has(j)) continue;
        const pos = parsed[j];
        if (pos.isNegative || pos.topup || !pos.prodClass.isFuel) continue;
        if (!(pos.liters > 0 && pos.amount > 0)) continue;
        if (!canPairStornoRow(pos)) continue;
        // M24a: ista valuta, isti oblik iznosa i isti dobavljač
        if (neg.cur !== pos.cur) continue;
        if (neg.amountIsNet !== pos.amountIsNet) continue;
        if (neg.provider.toLowerCase() !== pos.provider.toLowerCase()) continue;
        // M24b/d: pouzdan identitet (isto vozilo, ili ista registracija, ili ista kartica — nikad bez identiteta!)
        let sameEntity = false;
        if (neg.veh || pos.veh) {
          sameEntity = !!(neg.veh && pos.veh && neg.veh.id === pos.veh.id);
        } else if (neg.pk || pos.pk) {
          sameEntity = !!(neg.pk && pos.pk && neg.pk === pos.pk);
        } else if (neg.cardNo || pos.cardNo) {
          sameEntity = !!(neg.cardNo && pos.cardNo && normCard(neg.cardNo) === normCard(pos.cardNo));
        }
        if (!sameEntity) continue;
        const litMatch = neg.liters != null && Math.abs(pos.liters + neg.liters) < 0.02;
        const amtMatch = neg.amount != null && Math.abs(pos.amount + neg.amount) < 0.02;
        if (!litMatch || !amtMatch) continue;
        const dd = dayDiff(neg.date, pos.date);
        if (dd > 14) continue;
        const score = dd * 10000 + Math.abs(i - j);
        if (score < bestScore) { bestScore = score; bestIdx = j; }
      }
      if (bestIdx >= 0) {
        const pos = parsed[bestIdx];
        // M24c: ako je izvorni račun već knjižen u bazi, ne poništavaj tiho — storno ide „za provjeru”!
        if (matchesExistingExpense(pos, expenses, branches)) {
          neg.stornoUnpaired = true;
          neg.stornoAlreadyInDb = true;
        } else {
          usedForStorno.add(i);
          usedForStorno.add(bestIdx);
          neg.stornoPairedWith = pos.line;
          pos.stornoPairedWith = neg.line;
        }
      } else {
        neg.stornoUnpaired = true;
      }
    }

    // Pass 3: validacija, valuta, za provjeru, duplikati i kontrolni zbrojevi
    const summary = {
      statement: makeBucket(),
      importing: makeBucket(),
      review: makeBucket(),
      skipped: { ...makeBucket(), breakdown: { topup: 0, nonFuel: 0, storno: 0, dup: 0, error: 0 } },
      skippedSummary,
    };
    let needsCurrency = false, needsVehicle = false, hasNetOnly = false;
    const seenInFileNoRef = new Set();

    for (const p of parsed) {
      const errs = [];
      const warns = [];
      const review = [];
      let action = "new";
      let kmWarn = "";
      const br = p.veh ? branches.find((b) => b.id === p.veh.branchId) : null;

      if (p.currencyMissing) {
        needsCurrency = true;
        review.push("valuta nije navedena");
        warns.push("valuta nije navedena — odaberi valutu prije uvoza (za provjeru)");
      } else if (!p.currencySupported) {
        review.push("nepodržana valuta (" + p.cur + ")");
        warns.push("nepodržana valuta (" + p.cur + ") — za provjeru");
      }

      addToBucket(summary.statement, Number.isFinite(p.liters) ? p.liters : 0, Number.isFinite(p.amount) ? p.amount : 0, p.cur);

      // 1) Nadoplata kartice
      if (p.topup) {
        action = "skip";
        errs.push("nadoplata kartice");
        summary.skipped.breakdown.topup++;
        addToBucket(summary.skipped, Number.isFinite(p.liters) ? p.liters : 0, Number.isFinite(p.amount) ? p.amount : 0, p.cur);
        items.push({ line: p.line, errs, warn: "", review: [], needsReview: false, kmWarn: "", action, skipKind: "topup", provider: p.provider, rec: { vehicleId: p.veh?.id || null, plate: p.plate, date: p.date || "", cat: "topup", liters: p.liters > 0 ? r2(p.liters) : null, amount: Number.isFinite(p.amount) ? r2(p.amount) : null, currency: p.cur, station: p.station || p.provider, receiptNo: p.effectiveReceiptNo || undefined, cardNo: p.cardNo || undefined, product: p.product || p.txType } });
        continue;
      }

      // 2) Nefuel stavka (AdBlue, maziva, pranje, cestarina...)
      if (!p.prodClass.isFuel) {
        action = "skip";
        errs.push(p.prodClass.reason);
        summary.skipped.breakdown.nonFuel++;
        addToBucket(summary.skipped, Number.isFinite(p.liters) ? p.liters : 0, Number.isFinite(p.amount) ? p.amount : 0, p.cur);
        items.push({ line: p.line, errs, warn: "", review: [], needsReview: false, kmWarn: "", action, skipKind: p.prodClass.kind, provider: p.provider, rec: { vehicleId: p.veh?.id || null, plate: p.plate, date: p.date || "", cat: p.prodClass.kind, liters: Number.isFinite(p.liters) ? r2(p.liters) : null, amount: Number.isFinite(p.amount) ? r2(p.amount) : null, currency: p.cur, station: p.station || p.provider, receiptNo: p.effectiveReceiptNo || undefined, cardNo: p.cardNo || undefined, product: p.product || p.lob } });
        continue;
      }

      // 3) Storno (uparen ili neuparen / za već knjiženi račun)
      if (p.stornoPairedWith != null || p.stornoUnpaired) {
        action = "storno";
        const msg = p.stornoPairedWith != null
          ? "storno (poništeno s redom " + p.stornoPairedWith + ")"
          : p.stornoAlreadyInDb
            ? "storno za već knjiženi račun — za provjeru"
            : "storno bez izvornog računa — za provjeru";
        errs.push(msg);
        summary.skipped.breakdown.storno++;
        addToBucket(summary.skipped, Number.isFinite(p.liters) ? p.liters : 0, Number.isFinite(p.amount) ? p.amount : 0, p.cur);
        items.push({ line: p.line, errs, warn: p.stornoUnpaired ? msg : "", review: p.stornoUnpaired ? [msg] : [], needsReview: p.stornoUnpaired, kmWarn: "", action, skipKind: "storno", stornoPairLine: p.stornoPairedWith, provider: p.provider, rec: { vehicleId: p.veh?.id || null, plate: p.plate, date: p.date || "", cat: "gorivo", liters: Number.isFinite(p.liters) ? r2(p.liters) : null, amount: Number.isFinite(p.amount) ? r2(p.amount) : null, currency: p.cur, station: p.station || p.provider, receiptNo: p.effectiveReceiptNo || undefined, cardNo: p.cardNo || undefined, product: p.product || undefined } });
        continue;
      }

      // 4) Validacija gorivnog retka
      if (p.rawPlate && !p.veh) {
        errs.push("nepoznata registracija");
      } else if (!p.veh) {
        needsVehicle = true;
        const msg = p.cardLinkConflict ? "sukob veze kartica–vozilo (kartica na više vozila)" : "nema registracije ni potvrđene veze kartica–vozilo";
        review.push(msg);
        warns.push("za provjeru: " + msg);
      } else if (p.resolvedVia === "card-map") {
        warns.push("vozilo iz veze kartice (" + p.provider + ")");
      }
      if (!p.date) errs.push("neispravan datum");
      if (!(p.liters > 0)) errs.push("litre nisu broj > 0");
      if (!(p.amount > 0)) errs.push("iznos nije broj > 0");
      if (p.liters > 0 && p.amount > 0 && p.amount < 0.10) {
        review.push("sumnjivo mali iznos (< 0,10)");
        warns.push("sumnjivo mali iznos (" + p.amount.toFixed(2) + " < 0,10) — za provjeru");
      }
      if (p.amountMismatch) {
        const exp = r2(p.netVal + p.vatVal);
        review.push("nesklad iznosa: bruto " + p.grossVal.toFixed(2) + " ≠ neto + PDV (" + exp.toFixed(2) + ")");
        warns.push("nesklad iznosa: bruto " + p.grossVal.toFixed(2) + " ≠ neto + PDV (" + exp.toFixed(2) + ") — za provjeru");
      }
      if (p.amountIsNet) {
        hasNetOnly = true;
        if (!allowNetAmount) {
          review.push("neto iznos bez PDV-a / bruta");
          warns.push("neto iznos bez PDV-a / bruta — za provjeru");
        } else {
          warns.push("neto iznos (potvrđeno)");
        }
      }
      if (p.prodClass.needsReview && p.prodClass.reason) {
        review.push(p.prodClass.reason);
        warns.push(p.prodClass.reason);
      }

      const km = parseDecimal(p.kmRaw);
      if (km != null && (Number.isNaN(km) || km < 0)) errs.push("kilometraža nije broj");
      let safeKm = (km > 0 && !/^9{6,}$/.test(String(Math.round(km)))) ? Math.round(km) : null;
      if (p.veh && safeKm != null) {
        const kmEval = evaluateKm(safeKm, p.veh.km);
        if (kmEval.code === "jump") {
          kmWarn = kmEval.text;
          warns.push("km nije upisan: " + kmEval.text);
          safeKm = null;
        } else if (kmEval.code === "lower") {
          safeKm = null;
        }
      }
      if (decimalStyle !== "dot") {
        if (isAmbiguousThousandsDot(p.rawAmount)) {
          if (decimalStyle === "auto") errs.push("nejasan format iznosa (" + String(p.rawAmount).trim() + " — decimalna točka ili tisućice?)");
          else warns.push("provjeri tisućice (iznos " + String(p.rawAmount).trim() + " → " + p.amount + ")");
        }
        if (isAmbiguousThousandsDot(p.rawLiters)) {
          if (decimalStyle === "auto") errs.push("nejasan format litara (" + String(p.rawLiters).trim() + " — decimalna točka ili tisućice?)");
          else warns.push("provjeri tisućice (litre " + String(p.rawLiters).trim() + " → " + p.liters + ")");
        }
      }

      // 5) Detekcija duplikata (M26: broj transakcije ima prednost; R3: jednaki retci u istoj datoteci bez broja → za provjeru)
      const normProv = p.provider.toLowerCase();
      const normRec = p.effectiveReceiptNo.toLowerCase();
      const vehKey = p.veh ? p.veh.id : (p.pk || "_no_veh");
      const existsInDb = matchesExistingExpense(p, expenses, branches);

      let isFileDupWithRef = false;
      let isFileRepeatNoRef = false;
      if (normRec) {
        const refKey = p.isCollectiveInvoice
          ? "inv:" + normProv + "|" + vehKey + "|" + normRec + "|" + (p.date || "") + "|" + (p.liters > 0 ? p.liters.toFixed(2) : "") + "|" + (p.amount > 0 ? p.amount.toFixed(2) : "") + "|" + p.cur
          : "tx:" + normProv + "|" + normRec;
        if (seen.has(refKey)) isFileDupWithRef = true;
        seen.add(refKey);
      } else if (p.date && p.liters > 0 && p.amount > 0) {
        const noRefKey = [vehKey, p.date, p.liters.toFixed(2), p.amount.toFixed(2), p.cur].join("|");
        if (seenInFileNoRef.has(noRefKey)) isFileRepeatNoRef = true;
        seenInFileNoRef.add(noRefKey);
      }

      const isDup = existsInDb || isFileDupWithRef;
      if (isDup) {
        errs.push("duplikat (već postoji)");
        action = "dup";
      } else if (isFileRepeatNoRef) {
        review.push("mogući duplikat u istoj datoteci (bez broja računa)");
        warns.push("mogući duplikat u istoj datoteci (bez broja računa) — za provjeru");
      }

      const needsReview = !errs.length && review.length > 0;
      if (needsReview) action = "review";

      const baseRec = {
        vehicleId: p.veh?.id || null, plate: p.plate, date: p.date || "", cat: "gorivo",
        liters: p.liters > 0 ? r2(p.liters) : null,
        amount: p.amount > 0 ? r2(p.amount) : null,
        currency: p.cur, station: p.station || p.provider, km: safeKm,
        payment: "Kartica firme",
        receiptNo: p.effectiveReceiptNo || undefined,
        invoiceNo: p.invoiceNo || undefined,
        cardNo: p.cardNo || undefined,
        product: p.product || undefined,
        unit: p.unit || undefined,
        amountKind: p.amountIsNet ? "net" : "gross",
        netAmount: p.netVal != null && !Number.isNaN(p.netVal) ? r2(p.netVal) : undefined,
        vatAmount: p.vatVal != null && !Number.isNaN(p.vatVal) ? r2(p.vatVal) : undefined,
        importSource: p.provider,
        note: [p.provider, p.product, p.amountIsNet ? "neto" : "", p.cardNo ? "kartica " + p.cardNo : "", p.effectiveReceiptNo ? "račun " + p.effectiveReceiptNo : ""].filter(Boolean).join(" · "),
      };
      const rec = (baseRec.amount > 0 && baseRec.date && p.currencySupported) ? applyExpenseCurrency(baseRec, { branch: br }) : baseRec;

      if (errs.length) {
        if (isDup) summary.skipped.breakdown.dup++; else summary.skipped.breakdown.error++;
        addToBucket(summary.skipped, Number.isFinite(p.liters) ? p.liters : 0, Number.isFinite(p.amount) ? p.amount : 0, p.cur);
      } else if (needsReview) {
        addToBucket(summary.review, rec.liters || 0, rec.amount || 0, p.cur);
      } else {
        addToBucket(summary.importing, rec.liters || 0, rec.amount || 0, p.cur);
      }

      items.push({ line: p.line, errs, warn: warns.join("; "), review, needsReview, kmWarn, action, resolvedVia: p.resolvedVia, cardHistConflict: p.cardHistConflict, provider: p.provider, rec });
    }

    return { items, summary, headerRow: hdr.rowIdx + 1, needsCurrency, needsVehicle: needsVehicle || (!hasPlateCol && !defaultVeh), hasNetOnly, hasPlateCol, hasCurrencyCol };
  }

  dataRows.forEach((r, i) => {
    const g = (k) => (idx[k] == null ? "" : r[idx[k]] ?? ""); const errs = []; const line = hdr.rowIdx + i + 2;
    if (kind === "poslovnice") {
      const name = String(g("name")).trim(); if (!name) return;
      if (seen.has(name.toLowerCase())) errs.push("dvaput u datoteci"); seen.add(name.toLowerCase());
      const ex = branches.find((b) => b.name.toLowerCase() === name.toLowerCase());
      items.push({ line, errs, action: ex ? "upd" : "new", id: ex?.id, rec: { name, kind: /sklad/i.test(String(g("kind"))) ? "skladiste" : "poslovnica", address: String(g("address")).trim(), postal: String(g("postal")).trim(), city: String(g("city")).trim(), phone: String(g("phone")).trim(), hours: String(g("hours")).trim(), country: normalizeCountryCode(g("country") || ex?.country || "HR") } });
    } else {
      const plate = String(g("plate")).trim().toUpperCase(); if (!plate) return;
      const pk = plateKey(plate); if (seen.has(pk)) errs.push("dvaput u datoteci"); seen.add(pk);
      const km = num(g("km")), year = num(g("year"));
      if (Number.isNaN(km) || (km != null && km < 0)) errs.push("kilometraža nije broj");
      if (Number.isNaN(year)) errs.push("godište nije broj");
      const bname = String(g("branch")).trim(); const br = bname ? branches.find((b) => b.name.toLowerCase() === bname.toLowerCase()) : null;
      const dname = String(g("driver")).trim().toLowerCase(); const drv = dname ? users.find((u) => u.role === "driver" && (u.username === dname || u.name.toLowerCase() === dname)) : null;
      if (dname && !drv) errs.push("vozač „" + g("driver") + "” nije pronađen");
      const dates = {}; for (const k of Object.keys(DATE_COLS)) { const d = parseDate(g(k)); if (d === null) errs.push(k + ": neispravan datum"); else if (d) dates[k] = d; }
      const ex = findVehicleByPlate(plate, vehicles);
      const rec = { plate, type: String(g("type")).trim(), make: String(g("make")).trim(), model: String(g("model")).trim(), fuel: String(g("fuel")).trim(), vin: String(g("vin")).trim() };
      // FLT-005 (Damirova odluka A): uvoz ne smije smanjiti kilometražu postojećeg vozila
      if (ex && km != null && !Number.isNaN(km) && Math.round(km) < (+ex.km || 0)) errs.push("kilometraža " + Math.round(km) + " manja je od trenutne (" + ex.km + ") – smanjenje je moguće samo ručno kroz „Ispravi kilometre” ili „Uredi vozilo” uz razlog");
      // FLT-018: dok vozilo ima neposlan ispravak kilometraže, uvoz ne mijenja njegovu kilometražu
      if (ex && km != null && !Number.isNaN(km) && Math.round(km) !== +ex.km && store.kmLocked(ex.id)) errs.push("vozilo ima neposlan ispravak kilometraže – pričekaj slanje pa uvezi ponovno");
      if (km != null && !Number.isNaN(km) && !(ex && Math.round(km) === +ex.km)) rec.km = Math.round(km); if (year != null && !Number.isNaN(year)) rec.year = Math.round(year);
      items.push({ line, errs, action: ex ? "upd" : "new", id: ex?.id, rec, branchName: bname, branchId: br?.id || null, newBranch: !!bname && !br, driverId: drv?.id || null, dates });
    }
  });
  return { items };
}

/** Spremi provjerene zapise (prazna polja ne brišu postojeće podatke; retci „za provjeru” se ne knjiže automatski). */
export function applyImport(kind, items, st = store, { rememberCardLinks = false, tenantId = "" } = {}) {
  let n = 0; const ok = items.filter((x) => !x.errs.length && !x.needsReview);
  if (kind === "poslovnice") {
    for (const it of ok) { const rec = Object.fromEntries(Object.entries(it.rec).filter(([k, v]) => v !== "" || k === "name")); if (it.action === "upd") st.update("poslovnice", it.id, rec); else st.add("poslovnice", { ...rec, sort: rec.kind === "skladiste" ? 0 : 10 }); n++; }
    return n;
  }
  if (kind === "gorivo") {
    const tid = String(tenantId || defaultTenantId()).trim().toLowerCase() || "default";
    // M25 / R1 / R2 / N1 / M25c: analiziraj sve kartice u datoteci i postojeće troškove u bazi
    const dbExpenses = (typeof st?.raw === "function" ? (st.raw("troskovi") || []) : []);
    const dbCardVehicles = new Map();
    for (const t of dbExpenses) {
      if (!t || t.cat !== "gorivo" || !t.cardNo || !t.vehicleId) continue;
      const dk = cardLinkKey(t.cardNo, "*", tid); // N4: bez obzira na dobavljača
      if (!dbCardVehicles.has(dk)) dbCardVehicles.set(dk, new Set());
      dbCardVehicles.get(dk).add(t.vehicleId);
    }

    const cardUsage = new Map();
    for (const it of items) {
      const cNo = it?.rec?.cardNo;
      const vid = it?.rec?.vehicleId;
      if (!cNo || !vid) continue;
      const prov = it.provider || it.rec.importSource || "kartica";
      const k = cardLinkKey(cNo, prov, tid);
      if (!cardUsage.has(k)) cardUsage.set(k, { cardNo: cNo, provider: prov, vehicles: new Set(), plateOnly: true, histConflict: false });
      const u = cardUsage.get(k);
      u.vehicles.add(vid);
      if (it.resolvedVia !== "plate") u.plateOnly = false;
      if (it.cardHistConflict) u.histConflict = true;
    }

    const added = [];
    for (const it of ok) {
      if (!it.rec.vehicleId || !it.rec.currency) continue;
      const rec = { ...it.rec };
      delete rec.plate;
      const saved = st.add("troskovi", rec);
      if (saved) added.push(saved);
      n++;
    }

    // M25c / N1: neispravna ili sukobljena stara veza UVIJEK se briše (neovisno o kvačici „Zapamti”);
    // nova veza pamti se SAMO uz rememberCardLinks=true, točno 1 vozilo u datoteci preko registracije i bez sukoba u bazi.
    const existingMap = getCardVehicleMap();
    for (const [k, u] of cardUsage) {
      const prev = existingMap[k];
      const [onlyVid] = [...u.vehicles];
      const dbSet = dbCardVehicles.get(cardLinkKey(u.cardNo, "*", tid));
      const dbConflict = !!(dbSet && [...dbSet].some((id) => id !== onlyVid));
      if (u.vehicles.size > 1 || u.histConflict || dbConflict || (prev && prev !== onlyVid)) {
        removeCardVehicleLink(u.cardNo, { provider: u.provider, tenantId: tid });
        continue;
      }
      if (!rememberCardLinks || !u.plateOnly) continue;
      saveCardVehicleLink(u.cardNo, onlyVid, { provider: u.provider, tenantId: tid });
    }

    if (added.some((r) => r.needs_rate_refresh)) {
      refreshEstimatedRecords(added, { update: (id, patch) => st.update("troskovi", id, patch) }).catch(() => {});
    }
    return n;
  }
  const bmap = new Map(st.raw("poslovnice").map((b) => [b.name.toLowerCase(), b.id]));
  for (const it of ok) {
    let bid = it.branchId;
    if (it.newBranch) { const k = it.branchName.toLowerCase(); bid = bmap.get(k); if (!bid) { bid = st.add("poslovnice", { name: it.branchName, kind: /sklad/i.test(it.branchName) ? "skladiste" : "poslovnica", sort: 10 }).id; bmap.set(k, bid); } }
    const rec = Object.fromEntries(Object.entries(it.rec).filter(([, v]) => v !== "" && v != null));
    if (bid) rec.branchId = bid; if (it.driverId) rec.driverId = it.driverId;
    let vid = it.id;
    if (it.action === "upd") st.update("vozila", vid, rec);
    else vid = st.add("vozila", { type: "Dostavno", make: "", model: "", year: null, fuel: "Dizel", vin: "", km: 0, driverId: null, branchId: null, ...rec }).id;
    for (const [type, date] of Object.entries(it.dates)) {
      const ex = st.raw("rokovi").find((r) => r.vehicleId === vid && r.type === type);
      if (ex) st.update("rokovi", ex.id, { date }); else st.add("rokovi", { vehicleId: vid, type, date });
    }
    n++;
  }
  return n;
}

let kind = "vozila", preview = null, fileName = "", lastRows = null;
let optCurrency = "", optVehicleId = "", optAllowNet = false, optRememberCards = false;

function remapPreview() {
  if (!lastRows) return;
  preview = mapRows(kind, lastRows, {
    branches: store.raw("poslovnice"), users: store.tenant.users, vehicles: store.raw("vozila"), expenses: store.raw("troskovi"),
    fileName, currency: optCurrency, defaultVehicleId: optVehicleId, allowNetAmount: optAllowNet,
  });
}

async function readFile(file) {
  if (/\.(xlsx|xls|ods)$/i.test(file.name)) {
    if (!globalThis.XLSX) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/vendor/xlsx-0.18.5.mini.min.js"; s.onload = res; s.onerror = () => rej(new Error("Excel čitač se nije učitao (treba veza).")); document.head.appendChild(s); });
    const wb = globalThis.XLSX.read(await file.arrayBuffer(), { type: "array" });
    return globalThis.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
  }
  return parseCSV(decodeCSVBuffer(await file.arrayBuffer()));
}

export default {
  id: "uvoz", title: "Uvoz podataka", icon: "file-up", core: true, group: "sustav",
  pages: [{ route: "uvoz", title: "Uvoz podataka", icon: "file-up", roles: ["admin"], nav: true, navOrder: 90, render }],
  init(ctx) {
    ctx.on("im-kind", (el) => { kind = el.dataset.v; preview = null; lastRows = null; optCurrency = ""; optVehicleId = ""; optAllowNet = false; optRememberCards = false; ctx.rerender(); });
    ctx.on("im-tpl", () => { const s = SPEC[kind]; downloadCSV("predlozak-" + kind + ".csv", [s.cols.map((c) => c[1]), ...s.sample]); });
    ctx.on("im-file", async (el) => {
      const f = el.files[0]; if (!f) return; fileName = f.name;
      optCurrency = ""; optVehicleId = ""; optAllowNet = false; optRememberCards = false;
      try { lastRows = await readFile(f); remapPreview(); }
      catch (e) { lastRows = null; preview = { error: e.message || "Datoteku nije moguće pročitati.", items: [] }; }
      ctx.rerender();
    });
    ctx.on("im-cur", (el) => { optCurrency = el.value || ""; remapPreview(); ctx.rerender(); });
    ctx.on("im-veh", (el) => { optVehicleId = el.value || ""; remapPreview(); ctx.rerender(); });
    ctx.on("im-net", (el) => { optAllowNet = !!el.checked; remapPreview(); ctx.rerender(); });
    ctx.on("im-rem-card", (el) => { optRememberCards = !!el.checked; });
    ctx.on("im-go", () => {
      const ok = preview.items.filter((x) => !x.errs.length && !x.needsReview);
      if (!ok.length) return;
      confirmBox({
        title: "Uvesti " + ok.length + " redaka?",
        text: kind === "gorivo"
          ? "Uvoze se samo potpuno provjereni redci goriva (" + ok.length + "). Redci „za provjeru” i preskočeni redci se ne knjiže."
          : "Novi zapisi se dodaju, postojeći (isti naziv / registracija) se ažuriraju. Prazna polja ne brišu postojeće podatke.",
        okLabel: "Uvezi",
        onOk: () => {
          const n = applyImport(kind, preview.items, store, { rememberCardLinks: optRememberCards });
          preview = null; lastRows = null; optRememberCards = false; ctx.rerender(); toast("Uvezeno: " + n);
        },
      });
    });
    ctx.on("im-clear", () => { preview = null; lastRows = null; optCurrency = ""; optVehicleId = ""; optAllowNet = false; optRememberCards = false; ctx.rerender(); });
  },
};

function fmtBucketAmounts(b) {
  const entries = Object.entries(b.byCurrency || {});
  if (!entries.length) return "0,00";
  return entries.map(([c, v]) => fmtImportAmount(v, c === "NEPOZNATA" ? "" : c)).join(" + ");
}

function renderSummary(pv) {
  const s = pv?.summary;
  if (!s) return "";
  const brk = s.skipped.breakdown;
  const skipParts = [
    brk.topup ? brk.topup + " nadoplata" : "",
    brk.nonFuel ? brk.nonFuel + " nefuel" : "",
    brk.storno ? brk.storno + " storno" : "",
    brk.dup ? brk.dup + " duplikat" : "",
    brk.error ? brk.error + " greška" : "",
  ].filter(Boolean).join(", ");
  return '<div class="row" style="gap:12px;flex-wrap:wrap;padding:12px var(--card-pad);border-top:1px solid var(--border);border-bottom:1px solid var(--border);background:var(--surface-2,transparent);font-size:13px">' +
    '<div><strong>Izvod:</strong> ' + s.statement.rows + ' red. · ' + s.statement.liters.toFixed(2) + ' l · ' + esc(fmtBucketAmounts(s.statement)) + '</div>' +
    '<div><strong>Uvozi se:</strong> ' + s.importing.rows + ' red. · ' + s.importing.liters.toFixed(2) + ' l · ' + esc(fmtBucketAmounts(s.importing)) + '</div>' +
    (s.review.rows ? '<div><strong>Za provjeru:</strong> ' + s.review.rows + ' red. · ' + s.review.liters.toFixed(2) + ' l · ' + esc(fmtBucketAmounts(s.review)) + '</div>' : "") +
    '<div><strong>Preskočeno:</strong> ' + s.skipped.rows + ' red.' + (skipParts ? ' (' + esc(skipParts) + ')' : "") + '</div></div>';
}

function renderFuelOptions(pv) {
  if (kind !== "gorivo" || !pv || pv.error) return "";
  const parts = [];
  if (!pv.hasCurrencyCol || pv.needsCurrency || optCurrency) {
    const label = pv.hasCurrencyCol ? "Zamjenska valuta (prazne ćelije) *:" : "Valuta izvoda *:";
    parts.push('<label style="display:inline-flex;align-items:center;gap:6px;font-size:13px"><span>' + label + '</span><select data-input="im-cur"><option value="">— odaberi valutu —</option>' +
      SUPPORTED_CURRENCIES.map((c) => '<option value="' + c + '"' + (optCurrency === c ? " selected" : "") + '>' + c + '</option>').join("") + '</select></label>');
  }
  if (!pv.hasPlateCol || pv.needsVehicle || optVehicleId) {
    const vehs = store.raw("vozila");
    parts.push('<label style="display:inline-flex;align-items:center;gap:6px;font-size:13px"><span>Vozilo za cijelu datoteku:</span><select data-input="im-veh"><option value="">— odaberi vozilo —</option>' +
      vehs.map((v) => '<option value="' + esc(v.id) + '"' + (optVehicleId === v.id ? " selected" : "") + '>' + esc(v.plate + (v.make ? " · " + v.make : "")) + '</option>').join("") + '</select></label>');
  }
  if (pv.hasPlateCol && pv.items.some((x) => x.rec?.cardNo && x.resolvedVia === "plate")) {
    parts.push('<label style="display:inline-flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" data-input="im-rem-card"' + (optRememberCards ? " checked" : "") + '> Zapamti jednoznačne veze kartica → vozilo</label>');
  }
  if (pv.hasNetOnly) {
    parts.push('<label style="display:inline-flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" data-input="im-net"' + (optAllowNet ? " checked" : "") + '> Potvrđujem uvoz neto iznosa (bez PDV-a / bruta)</label>');
  }
  if (!parts.length) return "";
  return '<div class="row" style="gap:14px;flex-wrap:wrap;padding:10px var(--card-pad);border-top:1px solid var(--border)">' + parts.join("") + '</div>';
}

function render() {
  const s = SPEC[kind];
  const pv = preview;
  const ok = pv ? pv.items.filter((x) => !x.errs.length && !x.needsReview) : [];
  const revCount = pv ? pv.items.filter((x) => !x.errs.length && x.needsReview).length : 0;
  const badgeForAction = (it) => {
    if (it.action === "dup") return '<span class="badge expiring">duplikat</span>';
    if (it.action === "skip") return '<span class="badge">preskočeno</span>';
    if (it.action === "storno") return '<span class="badge">storno</span>';
    if (it.action === "review") return '<span class="badge expiring">za provjeru</span>';
    if (it.action === "upd") return '<span class="badge expiring">ažurira</span>';
    return '<span class="badge active">novo</span>';
  };
  const tbl = pv && pv.items.length ? '<div class="card card-flush" style="margin-top:var(--card-gap)"><div class="card-head" style="padding:var(--card-pad) var(--card-pad) 0"><h3>' + esc(fileName) + ' <span class="muted" style="font-weight:400">· ' + pv.items.length + ' redaka, ' + ok.length + ' spremno' + (revCount ? ", " + revCount + " za provjeru" : "") + '</span></h3><div class="row" style="gap:8px"><button class="btn btn-secondary btn-small" data-act="im-clear">Odustani</button><button class="btn btn-primary btn-small" data-act="im-go" ' + (ok.length ? "" : "disabled") + '>' + icon("check") + ' Uvezi ' + ok.length + '</button></div></div>' +
    renderFuelOptions(pv) + renderSummary(pv) +
    '<div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Red</th><th>' + (kind === "poslovnice" ? "Naziv" : "Registracija") + '</th><th>Radnja</th><th>Detalji</th><th>Provjera</th></tr></thead><tbody>' +
    pv.items.slice(0, 300).map((it) => '<tr><td>' + it.line + '</td><td class="main">' + esc(it.rec.plate || it.rec.name || "—") + '</td><td data-l="Radnja">' + badgeForAction(it) + '</td><td data-l="Detalji">' +
      esc(kind === "gorivo" ? [it.rec.date, it.rec.product, it.rec.liters != null ? it.rec.liters + (it.rec.unit && !RE_LITRE_UNIT.test(it.rec.unit) ? " " + it.rec.unit : " l") : "", it.rec.amount != null ? fmtImportAmount(it.rec.amount, it.rec.currency) + (normalizeCurrencyCode(it.rec.currency) && it.rec.currency !== "EUR" ? " (" + fmtMoney(amountEurOf(it.rec), "EUR") + ")" : "") : "", it.rec.station, it.provider].filter(Boolean).join(" · ") : kind === "vozila" ? [it.rec.type, it.rec.make, it.rec.model, it.branchName && (it.branchName + (it.newBranch ? " (nova poslovnica)" : "")), Object.keys(it.dates).length ? Object.keys(it.dates).length + " rokova" : ""].filter(Boolean).join(" · ") : [it.rec.city, it.rec.address, it.rec.kind === "skladiste" ? "skladište" : ""].filter(Boolean).join(" · ")) +
      '</td><td>' + (it.errs.length ? '<span class="badge ' + (it.action === "skip" || it.action === "storno" ? "" : "expired") + '">' + esc(it.errs.join("; ")) + '</span>' : it.needsReview ? '<span class="badge expiring">' + esc(it.warn || it.review.join("; ")) + '</span>' : it.warn ? '<span class="badge expiring">' + esc(it.warn) + '</span>' : '<span class="badge active">OK</span>') + '</td></tr>').join("") + '</tbody></table></div></div>' : "";
  return '<div class="page-head"><div><h1 class="page-title">Uvoz podataka</h1><p class="page-description">Poslovnice, vozila i mjesečni izvodi kartica za gorivo (INA / DKV / OMV) iz CSV ili Excel datoteke (.xlsx).</p></div></div>' +
    '<div class="card"><div class="chips" style="margin-bottom:14px">' + Object.entries(SPEC).map(([k, v]) => '<button class="chip ' + (k === kind ? "on" : "") + '" data-act="im-kind" data-v="' + k + '">' + v.title + '</button>').join("") + '</div>' +
    '<p class="sec" style="margin-top:0">Stupci: ' + s.cols.map((c) => esc(c[1]) + (c[3] ? " *" : "")).join(", ") + '.' + (kind === "vozila" ? " Poslovnica koja ne postoji bit će dodana. Datumi: 15.3.2027. ili 2027-03-15." : "") + '</p>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-secondary" data-act="im-tpl">' + icon("download") + ' Preuzmi predložak (CSV)</button><label class="btn btn-primary">' + icon("upload") + ' Odaberi datoteku<input type="file" accept=".csv,.txt,.xlsx,.xls,.ods,text/csv" data-input="im-file" hidden></label></div>' +
    (pv && pv.error ? '<div class="login-err" style="margin-top:12px">' + esc(pv.error) + '</div>' : "") + '</div>' + tbl;
}
