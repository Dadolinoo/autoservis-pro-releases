/* Pohrana: podaci tvrtke iz oblaka (Supabase) u memoriji + lokalna kopija za rad bez veze.
   Moduli i dalje koriste isti sinkroni API (col/add/update/remove/find); svaka izmjena ide u red čekanja i šalje se u oblak. */
import { uid } from "./util.js";
import { outbox } from "./db.js";

export const STATE_V = 3;
let state = null;            // { v, session:{tenantId,userId}, tenants:{[id]:tenant} }
let meta = null;             // { companyId, userId, role }
let preview = null;          // PER-142: Uprava gleda aplikaciju „kao” voditelj (id korisnika); samo izbornik i moduli
const listeners = new Set();
const CACHE = (u) => "dh-logix-flota.cache." + u;
const BF_KEY = "dh-logix-flota.poslovnica";

const TABLE = { vozila: "flota_vehicles", poslovnice: "flota_branches" };
const tableOf = (name) => TABLE[name] || "flota_records";
// P1-3: voditelj poslovnice koristi uredsko sučelje ("admin"), a baza (RLS) mu daje samo njegove poslovnice; Uprava = 'admin' u bazi
const ROLE = { admin: "admin", odjel: "admin", voditelj: "admin", vozac: "driver" }; // PER-142: Odjel flote koristi uredsko sučelje

/* ---------- pretvorba red ↔ zapis ---------- */
const strip = (o, keys) => { const d = { ...o }; for (const k of keys) delete d[k]; return d; };
export const fromRow = {
  vozila: (r) => ({ ...r.data, id: r.id, driverId: r.driver_id || null, km: r.km, branchId: r.branch_id || null }),
  poslovnice: (r) => ({ id: r.id, name: r.name, kind: r.kind, city: r.city, address: r.address, postal: r.postal || "", phone: r.phone || "", hours: r.hours || "", sort: r.sort }),
  rec: (r) => ({ ...r.data, id: r.id, ...(r.driver_id && !r.data?.driverId && !r.data?.userId && !r.data?.by ? { driverId: r.driver_id } : {}) }), // PER-142: vozač vidi svoje vraćene unose i kad je vozač zapisan samo u stupcu
};
export function toRow(name, rec, companyId) {
  if (name === "vozila") return { company_id: companyId, id: rec.id, driver_id: rec.driverId || null, km: Math.max(0, Math.round(+rec.km || 0)), branch_id: rec.branchId || null, data: strip(rec, ["id", "driverId", "km", "branchId"]) };
  if (name === "poslovnice") return { company_id: companyId, id: rec.id, name: String(rec.name || "").slice(0, 80), kind: rec.kind === "skladiste" ? "skladiste" : "poslovnica", city: String(rec.city || "").slice(0, 60), address: String(rec.address || "").slice(0, 120), postal: String(rec.postal || "").slice(0, 10), phone: String(rec.phone || "").slice(0, 40), hours: String(rec.hours || "").slice(0, 120), sort: +rec.sort || 0 };
  // DEMO 17.12.2026 (Zadaci bez migracije): produkcija nema zbirke 'zahtjevi'/'poruke' ni RPC funkcije (migracije 20261216170000/180000 nisu na produkciji).
  // Zahtjev uprave sprema se kao zbirka 'dokumenti' (uprava smije upis i izmjenu, vozač ga čita jer je driver_id = vozač),
  // odgovor vozača kao NOVI zapis zbirke 'stete' (vozač smije unositi; vozač ne smije mijenjati dokumenti). Oznaka data.dzDemo ih izdvaja.
  if (name === "zahtjevi") return { company_id: companyId, id: rec.id, collection: "dokumenti", vehicle_id: rec.vehicleId || null, driver_id: rec.driverId || null, data: { ...strip(rec, ["id"]), dzDemo: "zahtjev" } };
  if (name === "zahtjevOdgovori") return { company_id: companyId, id: rec.id, collection: "stete", vehicle_id: null, driver_id: rec.driverId || null, data: { ...strip(rec, ["id"]), dzDemo: "odgovor" } };
  return { company_id: companyId, id: rec.id, collection: name, vehicle_id: rec.vehicleId || null, driver_id: rec.driverId || rec.userId || rec.by || null, data: strip(rec, ["id"]) };
}

/** DEMO 17.12.2026: zapis-nositelj zahtjeva/odgovora vraća se u virtualnu zbirku (vidi toRow). */
export function demoColl(collection, data) {
  if (collection === "dokumenti" && data?.dzDemo === "zahtjev") return "zahtjevi";
  if (collection === "stete" && data?.dzDemo === "odgovor") return "zahtjevOdgovori";
  return collection;
}

/** Izgradi tvrtku iz redova iz oblaka. */
export function buildTenant(rows) {
  const { company, members, branches, vehicles, records } = rows;
  const mb = {}; for (const x of rows.memberBranches || []) (mb[x.user_id] ||= []).push(x.branch_id);
  const data = { vozila: vehicles.map(fromRow.vozila), poslovnice: branches.map(fromRow.poslovnice) };
  for (const r of records) (data[demoColl(r.collection, r.data)] ||= []).push(fromRow.rec(r));
  return {
    id: company.id, name: company.name, city: company.city || "", licenceCode: company.licence_code, trialStart: company.trial_start,
    settings: { warnDays: 30, ...(company.settings || {}) }, disabledModules: company.disabled_modules || [],
    users: members.map((m) => ({ id: m.user_id, name: m.name, username: m.username, role: ROLE[m.role] || "driver", dbRole: m.role, branches: mb[m.user_id] || [], active: m.active, branchId: m.branch_id || null, rights: m.rights ?? null })),
    data,
  };
}

function applyOutbox(tenant) {
  for (const it of outbox.list) {
    if (it.table === "flota_companies") { if (it.row) { if (it.row.name) tenant.name = it.row.name; if (it.row.city !== undefined) tenant.city = it.row.city; tenant.settings = { ...tenant.settings, ...(it.row.settings || {}) }; if (it.row.disabled_modules) tenant.disabledModules = it.row.disabled_modules; } continue; }
    const name = it.table === "flota_records" ? (it.row?.collection ? demoColl(it.row.collection, it.row.data) : findColl(tenant, it.id)) : it.table === "flota_vehicles" ? "vozila" : "poslovnice";
    if (!name) continue;
    const list = (tenant.data[name] ||= []);
    const i = list.findIndex((r) => r.id === it.id);
    if (it.op === "del") { if (i >= 0) list.splice(i, 1); continue; }
    const rec = name === "vozila" ? fromRow.vozila(it.row) : name === "poslovnice" ? fromRow.poslovnice(it.row) : fromRow.rec(it.row);
    if (i >= 0) list[i] = rec; else list.unshift(rec);
  }
}
const findColl = (tenant, id) => Object.keys(tenant.data).find((k) => tenant.data[k].some?.((r) => r.id === id));

export const store = {
  get state() { return state; },
  get ready() { return !!state; },
  /** Postavi stanje iz oblaka (rows) ili iz lokalne kopije (cached). */
  init(rows, me) {
    const tenant = buildTenant(rows);
    meta = { companyId: tenant.id, userId: me.user_id, role: ROLE[me.role] || "driver", dbRole: me.role };
    outbox.load(me.user_id);
    applyOutbox(tenant);
    state = { v: STATE_V, session: { tenantId: tenant.id, userId: me.user_id }, tenants: { [tenant.id]: tenant } };
    try { localStorage.setItem(CACHE(me.user_id), JSON.stringify({ at: Date.now(), rows, me })); } catch { /* puna pohrana: radi bez kopije */ }
    listeners.forEach((f) => f());
  },
  cached(userId) { try { return JSON.parse(localStorage.getItem(CACHE(userId)) || "null"); } catch { return null; } },
  clear() { state = null; meta = null; preview = null; },
  forget(userId) { try { localStorage.removeItem(CACHE(userId)); } catch { /* nije bitno */ } },
  get meta() { return meta; },
  save() { listeners.forEach((f) => f()); },
  onChange(f) { listeners.add(f); },

  get session() { return state.session; },
  get tenant() { return state.tenants[state.session.tenantId]; },
  get user() { return this.tenant.users.find((u) => u.id === state.session.userId) || { id: state.session.userId, name: "—", role: meta?.role || "driver" }; },
  get role() { return meta?.role || this.user.role; },
  /** P1-3: uloga u bazi: admin (Uprava), voditelj, vozac */
  get dbRole() { return meta?.dbRole || (this.role === "admin" ? "admin" : "vozac"); },
  get isUprava() { return this.dbRole === "admin"; },
  get isVoditelj() { return this.dbRole === "voditelj"; },
  get isOdjel() { return this.dbRole === "odjel"; },
  /** PER-142: voditelj ili Odjel flote – korisnici s pravima koje dodjeljuje Uprava */
  get isStaff() { return this.dbRole === "voditelj" || this.dbRole === "odjel"; },
  /** P1-3: poslovnice voditelja (iz flota_member_branches); za ostale prazno */
  /** PER-142: „Spremi i pogledaj kao korisnik” – Uprava vidi izbornik i module kao odabrani voditelj (podaci ostaju njezini). */
  get preview() { return preview && this.isUprava ? this.tenant.users.find((u) => u.id === preview && ["voditelj", "odjel"].includes(u.dbRole)) || null : null; },
  setPreview(id) { preview = id || null; this.save(); },
  /** PER-142: provjera prava prije upisa (postavlja core.js); vraća false = upis odbijen (baza bi ga ionako odbila). */
  guard: null,
  get myBranches() { return this.isVoditelj ? (this.user.branches || []) : []; },

  /* ---------- filtar po poslovnici (samo administrator) ---------- */
  get branchFilter() { if (this.role !== "admin") return ""; try { const b = localStorage.getItem(BF_KEY) || ""; return this.raw("poslovnice").some((x) => x.id === b) ? b : ""; } catch { return ""; } },
  setBranchFilter(id) { try { if (id) localStorage.setItem(BF_KEY, id); else localStorage.removeItem(BF_KEY); } catch { /* nije bitno */ } this.save(); },

  raw(name) { const d = this.tenant.data; return (d[name] ||= []); },
  /** Zbirka modula (uz aktivni filtar poslovnice za administratora). */
  col(name) {
    const list = this.raw(name); const bf = this.branchFilter;
    if (!bf || name === "poslovnice" || name === "obavijesti") return list;
    const vs = this.raw("vozila");
    if (name === "vozila") return list.filter((v) => v.branchId === bf);
    const ok = new Set(vs.filter((v) => v.branchId === bf).map((v) => v.id));
    const ub = new Map(this.tenant.users.map((u) => [u.id, u.branchId]));
    return list.filter((r) => r.vehicleId ? ok.has(r.vehicleId) : (r.userId || r.driverId) ? ub.get(r.userId || r.driverId) === bf : true);
  },
  add(name, rec) {
    if (this.guard && !this.guard(name, "ins", rec)) return rec;
    rec.id ||= uid(name.slice(0, 3));
    this.raw(name).unshift(rec);
    outbox.push("ins", tableOf(name), rec.id, toRow(name, rec, meta.companyId));
    this.save(); return rec;
  },
  update(name, id, patch) {
    const r = this.raw(name).find((x) => x.id === id); if (!r) return r;
    if (this.guard && !this.guard(name, "upd", r)) return r;
    Object.assign(r, patch);
    // vozač ne mijenja vozilo izravno: kilometre na vozilu podiže baza iz njegovih upisa
    if (!(name === "vozila" && this.role !== "admin")) outbox.push("upd", tableOf(name), id, toRow(name, r, meta.companyId));
    this.save(); return r;
  },
  remove(name, id) { if (this.guard && !this.guard(name, "del", this.find(name, id))) return; const d = this.tenant.data; d[name] = (d[name] || []).filter((r) => r.id !== id); outbox.push("del", tableOf(name), id); this.save(); },
  find(name, id) { return this.raw(name).find((r) => r.id === id); },

  /** Postavke tvrtke (upozorenja, moduli, vrste vozila i rokova). */
  saveCompany(patch = {}) {
    const t = this.tenant;
    if (patch.settings) t.settings = { ...t.settings, ...patch.settings };
    if (patch.disabledModules) t.disabledModules = patch.disabledModules;
    if (patch.name) t.name = String(patch.name).slice(0, 120);
    if (patch.city !== undefined) t.city = String(patch.city).slice(0, 60);
    outbox.push("upd", "flota_companies", t.id, { name: t.name, city: t.city, settings: t.settings, disabled_modules: t.disabledModules });
    this.save();
  },

  /** Obavijest administratoru (npr. novi kvar ili šteta od vozača). */
  notify(n) { this.add("obavijesti", { at: new Date().toISOString(), read: false, forRole: "admin", by: this.user.id, ...n }); },
  unread() { if (!state) return []; return this.raw("obavijesti").filter((n) => !n.read && n.forRole === this.role); },
  markRead(id) { if (this.role === "admin") this.update("obavijesti", id, { read: true }); },
  get pending() { return outbox.size; },
};
