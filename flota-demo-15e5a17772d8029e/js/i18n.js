/* Višedržavna Flota (Korak 3 — Pravilo 6): višejezično sučelje za 5 država (HR, SI, BA, RS, ME) + EN.
   Samostalan modul bez vanjskih ovisnosti; zadani jezik je "hr" pa postojeći korisnici i testovi ostaju netaknuti.
   Jezik se pamti lokalno (dh-logix-flota.lang) i usklađuje s document.documentElement.lang za Pravilo 5 (author_lang). */

export const LANG_KEY = "dh-logix-flota.lang";
export const SUPPORTED_LANGS = ["hr", "sl", "bs", "sr", "me", "en"];
export const LANG_LABELS = Object.freeze({
  hr: "Hrvatski",
  sl: "Slovenščina",
  bs: "Bosanski",
  sr: "Srpski",
  me: "Crnogorski",
  en: "English",
});
export const LANG_LOCALES = Object.freeze({
  hr: "hr-HR",
  sl: "sl-SI",
  bs: "bs-BA",
  sr: "sr-Latn-RS",
  me: "sr-Latn-ME",
  en: "en-GB",
});
export const COUNTRY_DEFAULT_LANG = Object.freeze({
  HR: "hr",
  SI: "sl",
  BA: "bs",
  RS: "sr",
  ME: "me",
});

export function normalizeLang(lang, fallback = "hr") {
  const raw = String(lang || "").trim().toLowerCase().slice(0, 2);
  if (SUPPORTED_LANGS.includes(raw)) return raw;
  const fb = String(fallback || "hr").trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(fb) ? fb : "hr";
}

export function localeForLang(lang) {
  return LANG_LOCALES[normalizeLang(lang)] || "hr-HR";
}

export function getLang({ storage = globalThis.localStorage, fallback = "hr" } = {}) {
  try {
    const saved = storage?.getItem?.(LANG_KEY);
    if (saved) return normalizeLang(saved, fallback);
  } catch { /* bez pohrane */ }
  return normalizeLang(fallback, "hr");
}

export function setLang(lang, { storage = globalThis.localStorage, doc = globalThis.document } = {}) {
  const clean = normalizeLang(lang, "hr");
  try { storage?.setItem?.(LANG_KEY, clean); } catch { /* bez pohrane */ }
  if (doc?.documentElement) doc.documentElement.lang = clean;
  return clean;
}

export function initLangPref({ fallback = "hr", storage = globalThis.localStorage, doc = globalThis.document } = {}) {
  const cur = getLang({ storage, fallback });
  if (doc?.documentElement) doc.documentElement.lang = cur;
  return cur;
}

const HR = Object.freeze({
  "nav.danas": "Pregled",
  "nav.vozila": "Vozila",
  "nav.zadaci": "Zadaci",
  "nav.troskovi": "Troškovi",
  "nav.kalendar": "Kalendar",
  "nav.vozaci": "Vozači",
  "nav.poslovnice": "Poslovnice",
  "nav.postavke": "Postavke",
  "nav.vise": "Više",
  "nav.pocetna": "Početna",
  "nav.vozilo": "Vozilo",
  "nav.poruke": "Poruke",
  "country.all": "Sve države",
  "country.allBranches": "Sve poslovnice",
  "country.menuLabel": "Država i poslovnica",
  "settings.appearance": "Izgled i čitljivost",
  "settings.language": "Jezik sučelja",
  "settings.themeDark": "Prebaci na tamnu temu",
  "settings.themeLight": "Prebaci na svijetlu temu",
  "settings.largeText": "Veći tekst",
  "settings.animations": "Animacije",
  "settings.on": "Uključeno",
  "settings.off": "Isključeno",
  "action.save": "Spremi",
  "action.cancel": "Odustani",
  "action.close": "Zatvori",
  "action.import": "Uvezi",
  "action.accept": "Prihvaćam",
  "action.retry": "Pokušaj ponovo",
  "status.waitingNet": "Čeka mrežu (prihvat na čekanju)",
  "report.byCountry": "Po državi",
  "report.country": "Država",
  "report.vehicles": "Vozila",
  "report.total": "Ukupno",
  "report.rateNote": "Dio troškova preračunat je po ranijem ili procijenjenom tečaju ({count}).",
  "fuel.diesel": "Dizel",
  "fuel.petrol": "Benzin",
  "fuel.hybrid": "Hibrid",
  "fuel.electric": "Električno",
  "fuel.lpg": "Plin (LPG)",
  "fuel.cng": "CNG",
  "fuel.adblue": "AdBlue",
  "vtype.car": "Osobno",
  "vtype.van": "Kombi",
  "vtype.delivery": "Dostavno",
  "vtype.truck": "Kamion",
  "vtype.freight": "Teretno",
  "vtype.forklift": "Viljuškar",
  "vtype.machine": "Radni stroj",
  "tire.mounted": "Na vozilu",
  "tire.stored": "U skladištu",
  "tire.retired": "Rashodovano",
  "purpose.delivery": "Dostava robe",
  "purpose.supply": "Nabava",
  "purpose.field_service": "Servis na terenu",
  "purpose.client_visit": "Posjet klijentu",
  "purpose.transfer": "Prijevoz osoblja",
  "purpose.other": "Ostalo",
  "service.small_service": "Mali servis",
  "service.major_service": "Veliki servis",
  "service.tire_change": "Zamjena guma",
  "service.brakes": "Kočnice",
  "service.repair": "Popravak",
  "service.oil_change": "Zamjena ulja",
  "cat.gorivo": "Gorivo",
  "cat.servis": "Servis",
  "cat.gume": "Gume",
  "cat.osiguranje": "Osiguranje",
  "cat.registracija": "Registracija",
  "cat.kazne": "Kazne i cestarine",
  "cat.ostalo": "Ostalo",
});

const SL = Object.freeze({
  ...HR,
  "nav.danas": "Pregled",
  "nav.vozila": "Vozila",
  "nav.zadaci": "Naloge",
  "nav.troskovi": "Stroški",
  "nav.kalendar": "Koledar",
  "nav.vozaci": "Vozniki",
  "nav.poslovnice": "Poslovalnice",
  "nav.postavke": "Nastavitve",
  "nav.vise": "Več",
  "nav.pocetna": "Domov",
  "nav.vozilo": "Vozilo",
  "nav.poruke": "Sporočila",
  "country.all": "Vse države",
  "country.allBranches": "Vse poslovalnice",
  "country.menuLabel": "Država in poslovalnica",
  "settings.appearance": "Videz in berljivost",
  "settings.language": "Jezik vmesnika",
  "settings.themeDark": "Preklopi na temno temo",
  "settings.themeLight": "Preklopi na svetlo temo",
  "settings.largeText": "Večja pisava",
  "settings.animations": "Animacije",
  "settings.on": "Vklopljeno",
  "settings.off": "Izklopljeno",
  "action.save": "Shrani",
  "action.cancel": "Prekliči",
  "action.close": "Zapri",
  "action.import": "Uvozi",
  "action.accept": "Sprejmem",
  "action.retry": "Poskusi znova",
  "status.waitingNet": "Čaka na omrežje (sprejem v vrsti)",
  "report.byCountry": "Po državi",
  "report.country": "Država",
  "report.vehicles": "Vozila",
  "report.total": "Skupaj",
  "report.rateNote": "Del stroškov je preračunan po prejšnjem ali ocenjenem tečaju ({count}).",
  "fuel.diesel": "Dizel",
  "fuel.petrol": "Bencin",
  "fuel.hybrid": "Hibrid",
  "fuel.electric": "Električno",
  "fuel.lpg": "Avtoplin (LPG)",
  "vtype.car": "Osebno",
  "vtype.van": "Kombi",
  "vtype.delivery": "Dostavno",
  "vtype.truck": "Tovornjak",
  "vtype.freight": "Tovorno",
  "vtype.forklift": "Viličar",
  "vtype.machine": "Delovni stroj",
  "tire.mounted": "Na vozilu",
  "tire.stored": "V skladišču",
  "tire.retired": "Odpisano",
  "purpose.delivery": "Dostava blaga",
  "purpose.supply": "Nabava",
  "purpose.field_service": "Terenski servis",
  "purpose.client_visit": "Obisk stranke",
  "purpose.transfer": "Prevoz osebja",
  "purpose.other": "Ostalo",
  "service.small_service": "Mali servis",
  "service.major_service": "Veliki servis",
  "service.tire_change": "Menjava pnevmatik",
  "service.brakes": "Zavore",
  "service.repair": "Popravilo",
  "service.oil_change": "Menjava olja",
  "cat.gorivo": "Gorivo",
  "cat.servis": "Servis",
  "cat.gume": "Pnevmatike",
  "cat.osiguranje": "Zavarovanje",
  "cat.registracija": "Registracija",
  "cat.kazne": "Kazni in cestnine",
  "cat.ostalo": "Ostalo",
});

const BS = Object.freeze({
  ...HR,
  "nav.postavke": "Postavke",
  "nav.poslovnice": "Poslovnice",
  "settings.themeDark": "Prebaci na tamnu temu",
  "settings.themeLight": "Prebaci na svijetlu temu",
  "fuel.lpg": "Plin (LPG)",
  "vtype.car": "Putničko",
  "vtype.forklift": "Viljuškar",
  "service.tire_change": "Zamjena guma",
  "cat.kazne": "Kazne i putarine",
});

const SR = Object.freeze({
  ...HR,
  "nav.postavke": "Podešavanja",
  "settings.appearance": "Izgled i čitljivost",
  "settings.language": "Jezik interfejsa",
  "settings.themeDark": "Prebaci na tamnu temu",
  "settings.themeLight": "Prebaci na svetlu temu",
  "settings.largeText": "Veći tekst",
  "action.save": "Sačuvaj",
  "action.cancel": "Otkaži",
  "action.accept": "Prihvatam",
  "action.retry": "Pokušaj ponovo",
  "status.waitingNet": "Čeka mrežu (prihvat na čekanju)",
  "report.rateNote": "Deo troškova preračunat je po ranijem ili procenjenom kursu ({count}).",
  "fuel.lpg": "TNG (LPG)",
  "vtype.car": "Putničko",
  "vtype.machine": "Radna mašina",
  "tire.stored": "U magacinu",
  "purpose.client_visit": "Poseta klijentu",
  "purpose.transfer": "Prevoz osoblja",
  "service.tire_change": "Zamena guma",
  "service.oil_change": "Zamena ulja",
  "cat.kazne": "Kazne i putarine",
});

const ME = Object.freeze({
  ...HR,
  "nav.postavke": "Podešavanja",
  "action.save": "Sačuvaj",
  "action.cancel": "Otkaži",
  "vtype.car": "Putničko",
  "cat.kazne": "Kazne i putarine",
});

const EN = Object.freeze({
  ...HR,
  "nav.danas": "Overview",
  "nav.vozila": "Vehicles",
  "nav.zadaci": "Tasks",
  "nav.troskovi": "Expenses",
  "nav.kalendar": "Calendar",
  "nav.vozaci": "Drivers",
  "nav.poslovnice": "Branches",
  "nav.postavke": "Settings",
  "nav.vise": "More",
  "nav.pocetna": "Home",
  "nav.vozilo": "Vehicle",
  "nav.poruke": "Messages",
  "country.all": "All countries",
  "country.allBranches": "All branches",
  "country.menuLabel": "Country and branch",
  "settings.appearance": "Appearance & readability",
  "settings.language": "Interface language",
  "settings.themeDark": "Switch to dark theme",
  "settings.themeLight": "Switch to light theme",
  "settings.largeText": "Larger text",
  "settings.animations": "Animations",
  "settings.on": "On",
  "settings.off": "Off",
  "action.save": "Save",
  "action.cancel": "Cancel",
  "action.close": "Close",
  "action.import": "Import",
  "action.accept": "Accept",
  "action.retry": "Try again",
  "status.waitingNet": "Waiting for network (accept queued)",
  "report.byCountry": "By country",
  "report.country": "Country",
  "report.vehicles": "Vehicles",
  "report.total": "Total",
  "report.rateNote": "Some expenses use an earlier or estimated exchange rate ({count}).",
  "fuel.diesel": "Diesel",
  "fuel.petrol": "Petrol",
  "fuel.hybrid": "Hybrid",
  "fuel.electric": "Electric",
  "fuel.lpg": "LPG",
  "fuel.cng": "CNG",
  "fuel.adblue": "AdBlue",
  "vtype.car": "Passenger car",
  "vtype.van": "Van",
  "vtype.delivery": "Delivery van",
  "vtype.truck": "Truck",
  "vtype.freight": "Freight",
  "vtype.forklift": "Forklift",
  "vtype.machine": "Machinery",
  "tire.mounted": "Mounted",
  "tire.stored": "In storage",
  "tire.retired": "Retired",
  "purpose.delivery": "Goods delivery",
  "purpose.supply": "Supply",
  "purpose.field_service": "Field service",
  "purpose.client_visit": "Client visit",
  "purpose.transfer": "Staff transfer",
  "purpose.other": "Other",
  "service.small_service": "Minor service",
  "service.major_service": "Major service",
  "service.tire_change": "Tire change",
  "service.brakes": "Brakes",
  "service.repair": "Repair",
  "service.oil_change": "Oil change",
  "cat.gorivo": "Fuel",
  "cat.servis": "Service",
  "cat.gume": "Tires",
  "cat.osiguranje": "Insurance",
  "cat.registracija": "Registration",
  "cat.kazne": "Fines & tolls",
  "cat.ostalo": "Other",
});

export const DICTS = Object.freeze({ hr: HR, sl: SL, bs: BS, sr: SR, me: ME, en: EN });

export function t(key, vars = null, lang = null) {
  const active = lang ? normalizeLang(lang) : getLang();
  let str = DICTS[active]?.[key] ?? HR[key] ?? String(key);
  if (vars && typeof vars === "object") {
    for (const [k, v] of Object.entries(vars)) str = str.replaceAll("{" + k + "}", String(v ?? ""));
  }
  return str;
}
