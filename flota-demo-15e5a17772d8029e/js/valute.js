/* Višedržavna Flota (Pravila 1, 2 i 3): valute, tečajevi i preračun u EUR.
   Samostalan modul bez CDN-ova i bez ovisnosti o pregledniku.
   - HR / SI / ME -> EUR (1.0)
   - BA -> BAM zakonski fiksno 1 EUR = 1,95583 BAM (nikad procjena)
   - RS -> RSD po službenom NBS srednjem tečaju (exchange_middle) za datum računa.
     V2 (Claude #3#7872455874) + Korak 2 rezervni izvor: u kodu NEMA ugrađenih „NBS” brojeva.
     Primarni izvor: kurs.resenje.org (prenosi NBS tečajnu listu za datum).
     Rezervni javni izvor (ako primarni zakaže): currency-api.pages.dev (podržava povijesne datume EUR->RSD;
     napomena: Frankfurter/ECB ne objavljuje RSD).
     Ako su oba nedostupna (offline / greška), iznos se računa po zadnjem poznatom spremljenom stvarnom tečaju
     i označava kao „procjena” (rate_estimated, needs_rate_refresh); refreshEstimatedRecord ga preračuna kad stigne tečaj. */

export const SUPPORTED_COUNTRIES = ["HR", "SI", "BA", "RS", "ME"];
export const SUPPORTED_CURRENCIES = ["EUR", "BAM", "RSD"];
export const COUNTRY_CURRENCY = Object.freeze({ HR: "EUR", SI: "EUR", ME: "EUR", BA: "BAM", RS: "RSD" });
export const BAM_PER_EUR = 1.95583;
export const NBS_API = "https://kurs.resenje.org/api/v1/currencies/eur/rates/";
export const FALLBACK_RATE_API = (dateISO) => "https://" + dateISO + ".currency-api.pages.dev/v1/currencies/eur.json";
const NBS_CACHE_KEY = "dh-logix-flota.nbs-rates.v2";

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const isoDay = (s) => { const m = String(s || "").trim().match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ""; };
const todayISO = () => new Date().toISOString().slice(0, 10);
const validRate = (n) => Number.isFinite(n) && n > 50 && n < 500;

export function normalizeCountryCode(c, fallback = "HR") { const u = String(c || "").trim().toUpperCase(); return SUPPORTED_COUNTRIES.includes(u) ? u : fallback; }
export function normalizeCurrencyCode(c) { const u = String(c || "").trim().toUpperCase(); if (u === "KM") return "BAM"; return SUPPORTED_CURRENCIES.includes(u) ? u : ""; }

/** Pravilo 2: zadana valuta prema državi poslovnice. */
export function defaultCurrencyForCountry(country) { return COUNTRY_CURRENCY[normalizeCountryCode(country, "HR")] || "EUR"; }
export function defaultCurrencyForBranch(branch) { return branch ? defaultCurrencyForCountry(branch.country || branch.drzava || "HR") : "EUR"; }
/** Postojeći zapis: zadrži spremljenu valutu; stari zapis BEZ valute = EUR (legacy), bez obzira na današnju državu poslovnice.
 *  Novi zapis (rec bez id-a / null): valuta države poslovnice. */
export function defaultCurrencyForRecord(rec, branch = null) {
  const existing = normalizeCurrencyCode(rec?.currency);
  if (existing) return existing;
  if (rec && rec.id) return "EUR";
  return branch ? defaultCurrencyForBranch(branch) : "EUR";
}

/** V1: valuta koju obrazac prikazuje nakon promjene vozila. Ručno odabrana valuta se ne dira;
 *  kod uređivanja postojećeg zapisa valuta ostaje valuta zapisa (ili EUR za stari zapis bez valute). */
export function currencyForVehicleChange({ existing = null, manual = false, current = "EUR", vehicleCurrency = "EUR" } = {}) {
  if (manual) return normalizeCurrencyCode(current) || "EUR";
  if (existing) return defaultCurrencyForRecord(existing);
  return normalizeCurrencyCode(vehicleCurrency) || "EUR";
}
/** V1: valuta koja se sprema. Bez izričitog (ručnog) odabira nikad ne vjeruje polju obrasca:
 *  novi zapis = valuta države vozila, uređivanje = valuta zapisa / EUR za stari zapis. */
export function currencyForSave({ existing = null, manual = false, chosen = "", vehicleCurrency = "EUR" } = {}) {
  const ch = normalizeCurrencyCode(chosen);
  if (manual && ch) return ch;
  if (existing) return defaultCurrencyForRecord(existing);
  return normalizeCurrencyCode(vehicleCurrency) || "EUR";
}

/* ---------- lokalni cache STVARNO dohvaćenih tečajeva: { "YYYY-MM-DD": { rate, rateDate, source } } ---------- */
export function getCachedNbsRates() {
  try {
    const p = JSON.parse(globalThis.localStorage?.getItem(NBS_CACHE_KEY) || "{}"); const out = {};
    for (const [k, v] of Object.entries(p || {})) {
      const d = isoDay(k);
      const rate = Number(typeof v === "object" ? v?.rate : v);
      const rd = isoDay(typeof v === "object" ? v?.rateDate : k) || d;
      const src = typeof v === "object" && v?.source === "fallback" ? "fallback" : "nbs";
      if (d && validRate(rate)) out[d] = { rate, rateDate: rd, source: src };
    }
    return out;
  } catch { return {}; }
}
export function saveNbsRate(dateISO, rate, rateDate = dateISO, source = "nbs") {
  const d = isoDay(dateISO), n = Number(rate); if (!d || !validRate(n)) return false;
  const src = source === "fallback" ? "fallback" : "nbs";
  try {
    const cur = getCachedNbsRates();
    if (src === "fallback" && cur[d]?.source === "nbs") return false;
    cur[d] = { rate: n, rateDate: isoDay(rateDate) || d, source: src };
    globalThis.localStorage?.setItem(NBS_CACHE_KEY, JSON.stringify(cur));
    return true;
  } catch { return false; }
}
export function clearCachedNbsRates() { try { globalThis.localStorage?.removeItem(NBS_CACHE_KEY); } catch { /* bez localStorage */ } }

/** Parser odgovora kurs.resenje.org (prenosi NBS tečajnu listu): { date, date_from, exchange_middle }.
 *  date_from < date znači da je za taj dan (vikend/praznik) važeća zadnja objavljena lista. */
export function parseNbsResponse(json, requestedDate) {
  const rate = Number(json?.exchange_middle);
  if (String(json?.code || "").toUpperCase() !== "EUR" || !validRate(rate)) return null;
  return { rate, rateDate: isoDay(json?.date_from) || isoDay(json?.date) || isoDay(requestedDate), requestedDate: isoDay(requestedDate), source: "nbs" };
}

/** Parser rezervnog javnog izvora (currency-api.pages.dev): { date, eur: { rsd: number } }. */
export function parseFallbackRateResponse(json, requestedDate) {
  const rate = Number(json?.eur?.rsd ?? json?.rates?.RSD);
  if (!validRate(rate)) return null;
  return { rate, rateDate: isoDay(json?.date) || isoDay(requestedDate), requestedDate: isoDay(requestedDate), source: "fallback" };
}

/** Stvarni dohvat tečaja EUR/RSD za datum (samo prošli/današnji datumi).
 *  1) Primarni: kurs.resenje.org (NBS srednji tečaj).
 *  2) Rezervni: currency-api.pages.dev (ako primarni zakaže).
 *  Sprema u cache. Vraća null ako su oba nedostupna (bez izmišljenih tvrdokodiranih tečajeva). */
export async function fetchNbsRate(dateISO, { fetchImpl = globalThis.fetch, today = todayISO(), fallbackUrl = FALLBACK_RATE_API } = {}) {
  const d = isoDay(dateISO); if (!d || d > today || typeof fetchImpl !== "function") return null;
  try {
    const res = await fetchImpl(NBS_API + d);
    if (res && res.ok) {
      const p = parseNbsResponse(await res.json(), d);
      if (p) { saveNbsRate(d, p.rate, p.rateDate, "nbs"); return p; }
    }
  } catch { /* primarni izvor nedostupan – nastavi na rezervni */ }
  const cached = getCachedNbsRates()[d];
  if (cached && cached.source === "nbs") {
    return { rate: cached.rate, rateDate: cached.rateDate, requestedDate: d, source: "nbs" };
  }
  try {
    const url = typeof fallbackUrl === "function" ? fallbackUrl(d) : String(fallbackUrl || "");
    if (!url) return null;
    const res = await fetchImpl(url);
    if (res && res.ok) {
      const p = parseFallbackRateResponse(await res.json(), d);
      if (p) { saveNbsRate(d, p.rate, p.rateDate, "fallback"); return p; }
    }
  } catch { /* i rezervni izvor nedostupan */ }
  return null;
}

/** Pravilo 1: tečaj (jedinica lokalne valute za 1 EUR) na datum računa.
 *  opts.rates = potvrđeni tečajevi { datum: broj | {rate, rateDate, source} } (npr. iz baze ili testa); cache = stvarno dohvaćeni. */
export function resolveExchangeRate(currency, dateISO, opts = {}) {
  const cur = normalizeCurrencyCode(currency) || "EUR";
  const reqDate = isoDay(dateISO) || todayISO();
  const base = { currency: cur, requestedDate: reqDate, isFallbackDate: false, rate_estimated: false, rate_status: "potvrđen", needs_rate_refresh: false, note: "" };
  if (cur === "EUR") return { ...base, rate: 1, rateDate: reqDate, source: "fixed" };
  if (cur === "BAM") return { ...base, rate: BAM_PER_EUR, rateDate: reqDate, source: "fixed" };
  const known = { ...(opts.useCache === false ? {} : getCachedNbsRates()) };
  for (const [k, v] of Object.entries(opts.rates || {})) {
    const d = isoDay(k);
    const rate = Number(typeof v === "object" ? v?.rate : v);
    const src = typeof v === "object" && v?.source === "fallback" ? "fallback" : "nbs";
    if (d && validRate(rate)) known[d] = { rate, rateDate: isoDay(v?.rateDate) || d, source: src };
  }
  const exact = known[reqDate];
  if (exact) {
    const earlier = exact.rateDate < reqDate;
    if (exact.source === "fallback") {
      return {
        ...base, rate: exact.rate, rateDate: exact.rateDate, source: "fallback", isFallbackDate: earlier,
        rate_estimated: true, rate_status: "procjena", needs_rate_refresh: true,
        note: "Procjena (rezervni tržišni tečaj EUR/RSD za " + exact.rateDate + "): zamijenit će se kad stigne službeni NBS tečaj.",
      };
    }
    return { ...base, rate: exact.rate, rateDate: exact.rateDate, source: "nbs", isFallbackDate: earlier,
      note: earlier ? "Službeni NBS srednji tečaj s liste od " + exact.rateDate + " (važeći za " + reqDate + ")." : "" };
  }
  const prev = Object.entries(known).filter(([d]) => d < reqDate).sort((a, b) => a[0].localeCompare(b[0])).pop();
  if (prev) {
    return { ...base, rate: prev[1].rate, rateDate: prev[1].rateDate, source: "procjena", isFallbackDate: true, rate_estimated: true, rate_status: "procjena", needs_rate_refresh: true,
      note: "Procjena: zadnji poznati tečaj od " + prev[1].rateDate + "; preračunat će se kad stigne tečaj za " + reqDate + "." };
  }
  return { ...base, rate: null, rateDate: "", source: "procjena", isFallbackDate: true, rate_estimated: true, rate_status: "procjena", needs_rate_refresh: true,
    note: "Nema poznatog tečaja; iznos u EUR izračunat će se kad stigne tečaj za " + reqDate + "." };
}

export function convertToEur(amount, currency, dateISO, opts = {}) {
  const amt = Number(amount); const info = resolveExchangeRate(currency, dateISO, opts);
  if (!Number.isFinite(amt) || !(info.rate > 0)) return { amountEur: null, ...info };
  return { amountEur: info.currency === "EUR" ? r2(amt) : r2(amt / info.rate), ...info };
}

/** Pravilo 3: kod spremanja/uređivanja troška ili točenja uvijek preračunaj amount_eur po tečaju na datum računa. */
export function applyExpenseCurrency(rec, { branch = null, rates = null, useCache = true } = {}) {
  const cur = defaultCurrencyForRecord(rec, branch);
  const dateISO = isoDay(rec?.date) || todayISO();
  const c = convertToEur(rec?.amount ?? 0, cur, dateISO, { rates: rates || undefined, useCache });
  const out = { ...rec, currency: c.currency, amount_eur: c.amountEur, exchange_rate: c.rate, exchange_rate_date: c.rateDate, exchange_rate_source: c.source,
    exchange_rate_fallback: !!c.isFallbackDate, rate_estimated: !!c.rate_estimated, rate_status: c.rate_status, needs_rate_refresh: !!c.needs_rate_refresh };
  if (c.note) out.exchange_rate_note = c.note; else delete out.exchange_rate_note;
  return out;
}

/** Zapis s oznakom „procjena”: ako za datum računa sada postoji potvrđen tečaj, vrati preračunat zapis bez oznake; inače null. */
export function refreshEstimatedRecord(rec, opts = {}) {
  if (!rec?.needs_rate_refresh) return null;
  const next = applyExpenseCurrency(rec, opts);
  return next.rate_estimated ? null : next;
}
/** Dohvati stvarne tečajeve za sve zapise s oznakom „procjena” (primarni NBS + rezervni) i vrati popis preračunatih zapisa. */
export async function refreshEstimatedRecords(records, { fetchImpl = globalThis.fetch, today = todayISO(), fallbackUrl = FALLBACK_RATE_API } = {}) {
  const out = [];
  for (const rec of records || []) {
    if (!rec?.needs_rate_refresh) continue;
    await fetchNbsRate(rec.date, { fetchImpl, today, fallbackUrl });
    const next = refreshEstimatedRecord(rec); if (next) out.push(next);
  }
  return out;
}

/** EUR iznos zapisa (novi s amount_eur; stari bez valute = EUR). Procjena bez tečaja = 0 u zbrojevima. */
export function amountEurOf(rec, opts = {}) {
  if (!rec) return 0;
  if (rec.amount_eur !== null && rec.amount_eur !== undefined && rec.amount_eur !== "") { const n = Number(rec.amount_eur); if (Number.isFinite(n)) return n; }
  const amt = Number(rec.amount); if (!Number.isFinite(amt)) return 0;
  const cur = normalizeCurrencyCode(rec.currency); if (!cur || cur === "EUR") return r2(amt);
  return convertToEur(amt, cur, rec.date, opts).amountEur ?? 0;
}

export function fmtMoney(amount, currency = "EUR") {
  const cur = normalizeCurrencyCode(currency) || "EUR";
  const f = Number(amount || 0).toLocaleString("hr-HR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return cur === "EUR" ? f + " €" : cur === "BAM" ? f + " KM" : f + " RSD";
}
