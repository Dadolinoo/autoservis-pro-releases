/* Ogledni način (FLT-008): podaci se stvaraju i čuvaju SAMO u pregledniku. Nema prijave, nema veze ni s jednom bazom.
   Uključuje ga samo demo kopija za objavu (tools/make-demo.mjs doda js/demo-mode.js: window.FLOTA_DEMO_MODE = "ogledni").
   Izvorni (pravi) build tu datoteku nema, pa se ovaj kod u njemu nikad ne aktivira. */
import * as U from "./util.js";
import { DEMO_PAKET } from "./config.js";

/* FLT-012: ogledni način se uključuje i iz config.js (DEMO_PAKET), koji je obavezan modul: kad se js/demo-mode.js ne učita, prijava i dalje ostaje zaključana. */
export const IS_DEMO = DEMO_PAKET === "ogledni" || globalThis.FLOTA_DEMO_MODE === "ogledni";
const KEY = "dh-logix-flota.ogledni.v1", SES = "dh-logix-flota.ogledni.sesija", FOTO = "dh-logix-flota.ogledni.racuni";
export const DEMO_CID = "00000000-0000-4000-8000-00000000de00";
export const DEMO_USERS = { admin: "00000000-0000-4000-8000-00000000ad01", driver: "00000000-0000-4000-8000-00000000d001" };
const DRIVERS = ["Petar Kovačić", "Ivan Kovačević", "Josip Babić", "Luka Marić", "Tomislav Jurić", "Ante Novak", "Mario Knežević", "Davor Vuković"];
const VANS = [["Renault", "Kangoo Van"], ["Citroën", "Berlingo Van"], ["Fiat", "Doblò Cargo"], ["Volkswagen", "Caddy Cargo"], ["Peugeot", "Partner"], ["Opel", "Combo Cargo"], ["Ford", "Transit Connect"], ["Toyota", "Proace City"]];
const TRUCKS = [["Iveco", "Daily 35S16"], ["Renault", "Master L3H2"], ["Mercedes-Benz", "Sprinter 516"], ["Ford", "Transit 350 L4"], ["Volkswagen", "Crafter 50"]];
const PLATE = { Zagreb: "ZG", Split: "ST", Osijek: "OS", Rijeka: "RI", Zadar: "ZD", Varaždin: "VŽ", Karlovac: "KA", Pula: "PU", Šibenik: "ŠI", Dubrovnik: "DU", Sisak: "SK", Bjelovar: "BJ", Koprivnica: "KC", Čakovec: "ČK", Vinkovci: "VK", Vukovar: "VU", "Slavonski Brod": "SB", Požega: "PŽ", Virovitica: "VT", Gospić: "GS" };
const LETTERS = "ABCDEFGHIJKLMNOPRSTUVZ";
const GENERIC = [{ name: "Uprava", kind: "uprava", city: "Zagreb", address: "Slavonska avenija 26" }, { name: "Centralno skladište", kind: "skladiste", city: "Zagreb", address: "Jankomir 25" }, { name: "Poslovnica Zagreb", city: "Zagreb", address: "Ilica 100" }, { name: "Poslovnica Split", city: "Split", address: "Poljička 5" }, { name: "Poslovnica Osijek", city: "Osijek", address: "Vukovarska 20" }, { name: "Poslovnica Rijeka", city: "Rijeka", address: "Riječka 5" }];
const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

/** Ogledni podaci (isti oblik redova kao iz baze). Čista funkcija: koristi se u pregledniku i u testu. */
export async function generate({ branches = null, logo = null, companyName = null, today = U.todayISO() } = {}) {
  const { toRow } = await import("./store.js");
  const src = branches && branches.length ? [{ name: "Centralno skladište", kind: "skladiste", city: "Zagreb", address: "Ogledna adresa" }, ...branches.map((b) => ({ ...b, kind: "poslovnica" }))] : GENERIC;
  const brRows = src.map((b, i) => ({ company_id: DEMO_CID, id: "br-" + String(i).padStart(3, "0"), sort: b.kind === "skladiste" ? 0 : 10, name: b.name, kind: b.kind || "poslovnica", city: b.city || "", address: b.address || "", postal: b.postal || "", phone: b.phone || "", hours: b.hours || "", updated_at: today + "T08:00:00Z" }));
  const name = companyName || (branches && branches.length ? "Ciak Auto – demo" : "Primjer d.o.o. (demo)");
  const loginBr = brRows.find((b) => /Jankomir|Zagreb/.test(b.name) && b.kind === "poslovnica") || brRows[2] || brRows[1] || brRows[0];
  const members = [{ user_id: DEMO_USERS.admin, company_id: DEMO_CID, username: "demo.admin", name: "Administrator (demo)", role: "admin", active: true, branch_id: brRows[0].id },
    { user_id: DEMO_USERS.driver, company_id: DEMO_CID, username: "demo.vozac", name: "Marko Horvat", role: "vozac", active: true, branch_id: loginBr.id }];
  DRIVERS.forEach((n, i) => members.push({ user_id: uuid(5000 + i), company_id: DEMO_CID, username: "demo.vozac" + (i + 1), name: n + " (demo)", role: "vozac", active: true, branch_id: brRows[(i * 5 + 1) % brRows.length].id }));
  const users = members.map((m) => ({ id: m.user_id, name: m.name, role: m.role === "admin" ? "admin" : "driver", branchId: m.branch_id }));
  const tenant = { id: DEMO_CID, users, data: {} };
  const rnd = U.rng(4101); const vozila = []; let n = 0;
  const BIG = /Zagreb|Split|Osijek|Rijeka|Zadar|Varaždin/;
  for (const b of brRows) {
    const fleet = b.kind === "skladiste" ? [0, 1, 2, 3].map((i) => ["Teretno", TRUCKS[i % TRUCKS.length]]).concat([["Dostavno", VANS[1]]])
      : BIG.test(b.name) && brRows.length < 20 ? [["Dostavno", VANS[Math.floor(rnd() * VANS.length)]], ["Teretno", TRUCKS[Math.floor(rnd() * TRUCKS.length)]]]
      : [["Dostavno", VANS[Math.floor(rnd() * VANS.length)]]];
    for (const [type, [make, model]] of fleet) {
      n++; const year = 2016 + Math.floor(rnd() * 9); const heavy = type === "Teretno";
      vozila.push({ id: "v-" + String(n).padStart(3, "0"), plate: (PLATE[b.city] || "ZG") + " " + (1000 + Math.floor(rnd() * 8999)) + "-" + LETTERS[Math.floor(rnd() * 22)] + LETTERS[Math.floor(rnd() * 22)], type, make, model, year,
        vin: "DEMO" + String(100000000000 + Math.floor(rnd() * 899999999999)).slice(0, 13), fuel: "Dizel", km: Math.round((2026 - year + 1) * (heavy ? 42000 : 31000) * (0.7 + rnd() * 0.6)), driverId: null, branchId: b.id, demo: true });
    }
  }
  const whBr = brRows.find((b) => b.kind === "skladiste") || brRows[0];
  const dPlus = (days) => U.iso(U.addDays(U.fromISO(today), days));
  // Dodaj 2 viljuškara u najmu (jedan ističe za 12 dana) + 1 vozilo na leasingu
  vozila.push(
    { id: "v-vilj-04", plate: "VILJ-04", type: "Viljuškar", make: "Jungheinrich", model: "EFG 216k", year: 2022, vin: "JH9120048812", fuel: "Električno", km: 2480, meterUnit: "h", ownership: "najam", leaseUntil: dPlus(12), leaseProvider: "Jungheinrich Najam d.o.o.", driverId: null, branchId: whBr.id, demo: true },
    { id: "v-vilj-01", plate: "VILJ-01", type: "Viljuškar", make: "Linde", model: "E20 PH-02", year: 2023, vin: "LN8041193001", fuel: "Električno", km: 1620, meterUnit: "h", ownership: "najam", leaseUntil: dPlus(145), leaseProvider: "Linde Viličari d.o.o.", driverId: null, branchId: whBr.id, demo: true },
  );
  if (vozila[1]) { vozila[1].ownership = "leasing"; vozila[1].leaseUntil = dPlus(24); vozila[1].leaseProvider = "Porsche Leasing"; }
  for (const u of users.filter((x) => x.role === "driver")) { const v = vozila.find((x) => x.branchId === u.branchId && !x.driverId && x.type !== "Viljuškar") || vozila.find((x) => !x.driverId && x.type !== "Viljuškar"); if (v) { v.driverId = u.id; u.branchId = v.branchId; } }
  for (const m of members) m.branch_id = users.find((u) => u.id === m.user_id).branchId;
  tenant.data.vozila = vozila;
  const seedLoaders = [
    () => import("./modules/rokovi.js"),
    () => import("./modules/servisi.js"),
    () => import("./modules/kilometraza.js"),
    () => import("./modules/troskovi.js"),
    () => import("./modules/kvarovi.js"),
    () => import("./modules/dokumenti.js"),
    () => import("./modules/nalozi.js"),
    () => import("./modules/rezervacije.js"),
    () => import("./modules/primopredaja.js"),
    () => import("./modules/stete.js"),
    () => import("./modules/vozacirokovi.js"),
    () => import("./modules/gume.js"),
    () => import("./modules/potrosnja.js"),
    () => import("./modules/kazne.js"),
  ];
  let salt = 1;
  for (const load of seedLoaders) {
    const m = (await load()).default;
    const out = m.seed?.({ tenant, data: tenant.data, rnd: U.rng(4101 + salt++ * 97), size: vozila.length, today, iso: U.iso, addDays: U.addDays, fromISO: U.fromISO }) || {};
    for (const [k, v] of Object.entries(out)) if (Array.isArray(v) && (v.length === 0 || typeof v[0] === "object")) tenant.data[k] = v;
  }
  const at = new Date().toISOString();
  const vehicles = vozila.map((v) => ({ ...toRow("vozila", v, DEMO_CID), updated_at: at }));
  const ids = new Set(); const records = [];
  for (const [coll, list] of Object.entries(tenant.data)) if (coll !== "vozila") for (const r of list) { r.id ||= U.uid(coll.slice(0, 3)); if (!ids.has(r.id)) { ids.add(r.id); records.push({ ...toRow(coll, r, DEMO_CID), updated_at: at }); } }
  // Dodaj jedno neobično točenje za demonstraciju upozorenja u Pregledu i Kartonu vozila
  const sampleVan = vozila.find((x) => x.type === "Dostavno") || vozila[0];
  if (sampleVan) {
    records.push({ ...toRow("troskovi", { id: "tr-anom-1", vehicleId: sampleVan.id, driverId: sampleVan.driverId, date: dPlus(-2), cat: "gorivo", liters: 108.5, amount: 168.18, km: sampleVan.km, station: "INA Jankomir", note: "INA Jankomir" }, DEMO_CID), updated_at: at });
  }
  const drvVeh = vozila.find((x) => x.driverId === DEMO_USERS.driver) || vozila[0];
  const otherDrv = users.find((u) => u.role === "driver" && u.id !== DEMO_USERS.driver);
  const otherVeh = vozila.find((x) => x.driverId === otherDrv?.id) || vozila[1];
  records.push(
    { ...toRow("zahtjevi", { id: "zh-demo-1", driverId: DEMO_USERS.driver, vehicleId: drvVeh?.id || null, from: DEMO_USERS.admin, stanje: "poslano", at, text: "Poslikaj vozilo izvana i iznutra prije tehničkog pregleda (Jankomir 25).", items: [{ t: "Vanjština vozila (oštećenja)", ok: null }, { t: "Unutrašnjost (čistoća)", ok: null }, { t: "Gume i svjetla", ok: null }, { t: "Dokumenti i oprema u vozilu", ok: null }], photos: [], note: "" }, DEMO_CID), updated_at: at },
    { ...toRow("zahtjevi", { id: "zh-demo-2", driverId: otherDrv?.id || DEMO_USERS.driver, vehicleId: otherVeh?.id || null, from: DEMO_USERS.admin, stanje: "odgovoreno", at: dPlus(-1) + "T09:15:00Z", answeredAt: at, text: "Mjesečna provjera urednosti vozila i opreme.", items: [{ t: "Vanjština vozila (oštećenja)", ok: true }, { t: "Unutrašnjost (čistoća)", ok: true }, { t: "Gume i svjetla", ok: true }, { t: "Dokumenti i oprema u vozilu", ok: true }], photos: [U.demoPhoto("Provjera vozila · vanjština", 210)], note: "Sve uredno, gume provjerene." }, DEMO_CID), updated_at: at },
  );
  const company = { id: DEMO_CID, name, city: "Zagreb", licence_code: null, trial_start: today, settings: { warnDays: 30, vehicleTypes: ["Osobno", "Kombi", "Dostavno", "Kamion", "Teretno", "Viljuškar", "Radni stroj"], ...(logo ? { logo, accent: "#F59E0B" } : {}) }, disabled_modules: [], updated_at: at };
  return { company, members, branches: brRows, vehicles, records };
}

/* ---------- pohrana u pregledniku ---------- */
let rows = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* puna pohrana: demo radi iz memorije do osvježavanja */ } };
async function blobToDataUrl(b) { return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
async function load() {
  if (rows) return rows;
  try { rows = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { rows = null; }
  if (rows) return rows;
  let branches = null, logo = null;
  try { const r = await fetch("js/demo-poslovnice.json"); if (r.ok) branches = await r.json(); } catch { /* opće ogledne poslovnice */ }
  try { const r = await fetch("js/demo-logo.png"); if (r.ok) logo = await blobToDataUrl(await r.blob()); } catch { /* bez loga */ }
  rows = await generate({ branches, logo });
  save(); return rows;
}
/** Vrati ogledne podatke na početak (Postavke ili test). */
export function reset() { rows = null; try { localStorage.removeItem(KEY); localStorage.removeItem(FOTO); } catch { /* nije bitno */ } }

/* ---------- prijava gumbom (bez lozinke) ---------- */
export function session() { try { const s = JSON.parse(localStorage.getItem(SES) || "null"); return s && Object.values(DEMO_USERS).includes(s.user?.id) ? s : null; } catch { return null; } }
export function signInAs(role) {
  const id = DEMO_USERS[role === "admin" ? "admin" : "driver"];
  const s = { access_token: "ogledni", user: { id }, demo: true };
  try { localStorage.setItem(SES, JSON.stringify(s)); } catch { /* sesija samo u memoriji */ }
  return s;
}
export function signOut() { try { localStorage.removeItem(SES); } catch { /* nije bitno */ } }

/* ---------- isto što bi baza dopustila (RLS Flote, pojednostavljeno) ---------- */
const DRV_SEE = new Set(["km", "rokovi", "servisi", "nalozi", "primopredaje", "kvarovi", "stete"]);
export async function fetchAll(userId) {
  const d = await load();
  const me = d.members.find((m) => m.user_id === userId);
  if (!me) { const e = new Error("Korisnik nije povezan ni s jednom tvrtkom."); e.noMember = true; throw e; }
  const admin = me.role === "admin";
  const mine = new Set(d.vehicles.filter((v) => v.driver_id === userId).map((v) => v.id));
  const vehicles = admin ? d.vehicles : d.vehicles.filter((v) => v.driver_id === userId || v.driver_id === null);
  const records = (admin ? d.records : d.records.filter((r) => r.collection !== "obavijesti" && r.collection !== "premjestaji" && (r.collection === "rezervacije" || r.driver_id === userId || (DRV_SEE.has(r.collection) && mine.has(r.vehicle_id)))))
    .slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  return clone({ me, company: d.company, members: d.members.slice().sort((a, b) => a.name.localeCompare(b.name, "hr")), branches: d.branches, vehicles, records });
}

const LIST = { flota_vehicles: "vehicles", flota_records: "records", flota_branches: "branches" };
const KM_COLL = new Set(["km", "nalozi", "troskovi", "primopredaje"]);
/** Izmjene iz reda čekanja primijene se na ogledne podatke u pregledniku (ništa ne ide na mrežu). */
export async function flush(outbox) {
  const d = await load(); let sent = 0; const at = () => new Date().toISOString();
  for (const it of outbox.list) { // FLT-014: red se čita iz localStoragea; poslano se potvrđuje po verziji (outbox.ack)
    if (it.table === "flota_companies") { if (it.row) Object.assign(d.company, it.row, { updated_at: at() }); }
    else {
      const list = d[LIST[it.table]]; const i = list.findIndex((r) => r.id === it.id);
      if (it.op === "del") { if (i >= 0) list.splice(i, 1); }
      else { const row = { ...it.row, updated_at: at() }; if (i >= 0) list[i] = { ...list[i], ...row }; else list.unshift(row); }
      if (it.table === "flota_records" && it.op !== "del" && it.row?.vehicle_id && KM_COLL.has(it.row.collection)) {
        const raw = it.row.data?.endKm || it.row.data?.km; const km = Math.round(+raw);
        const v = d.vehicles.find((x) => x.id === it.row.vehicle_id);
        if (v && Number.isFinite(km) && km > v.km) { v.km = km; v.data = { ...v.data, km }; v.updated_at = at(); }
      }
    }
    outbox.ack(it); sent++;
  }
  if (sent) save();
  return sent;
}

/** Korisnici tvrtke (umjesto edge funkcije flota-users). Lozinke se u demou ne koriste ni ne spremaju. */
export async function usersFn(b) {
  const d = await load(); const me = d.members.find((m) => m.user_id === session()?.user?.id);
  if (b.action === "bootstrap") throw new Error("U oglednom načinu nova tvrtka se ne otvara.");
  if (!me || me.role !== "admin") throw new Error("Samo administrator tvrtke.");
  const t = () => { const x = d.members.find((m) => m.user_id === String(b.userId || "")); if (!x) throw new Error("Korisnik nije pronađen."); return x; };
  switch (b.action) {
    case "create": {
      const username = String(b.username || "").trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) throw new Error("Korisničko ime: 3–40 znakova, mala slova, brojke, točka, crtica.");
      if (d.members.some((m) => m.username === username)) throw new Error("Korisničko ime je zauzeto.");
      const m = { user_id: crypto.randomUUID(), company_id: DEMO_CID, username, name: String(b.name || "").trim().slice(0, 80) || username, role: b.role === "admin" ? "admin" : "vozac", active: true, branch_id: b.branchId || null };
      d.members.push(m); save(); return { ok: true, user: { id: m.user_id, username, name: m.name, role: m.role, active: true, branchId: m.branch_id } };
    }
    case "setPassword": t(); return { ok: true };
    case "setActive": { const x = t(); if (x.user_id === me.user_id && b.active !== true) throw new Error("Ne možeš isključiti sam sebe."); x.active = b.active === true; save(); return { ok: true }; }
    case "rename": { const x = t(); x.name = String(b.name || "").trim().slice(0, 80) || x.name; save(); return { ok: true }; }
    case "setBranch": { const x = t(); x.branch_id = b.branchId || null; save(); return { ok: true }; }
    default: return { ok: true };
  }
}

/* ---------- fotografije računa: u pregledniku ---------- */
const fotos = () => { try { return JSON.parse(localStorage.getItem(FOTO) || "{}"); } catch { return {}; } };
const mem = new Map();
export async function uploadReceipt(companyId, userId, blob) {
  const path = companyId + "/" + userId + "/" + Date.now().toString(36) + ".jpg";
  const url = await blobToDataUrl(blob); mem.set(path, url);
  try { const f = fotos(); f[path] = url; localStorage.setItem(FOTO, JSON.stringify(f)); } catch { /* ostaje u memoriji */ }
  return path;
}
export async function receiptUrl(path) { const u = mem.get(path) || fotos()[path]; if (!u) throw new Error("Fotografija nije dostupna."); return u; }
