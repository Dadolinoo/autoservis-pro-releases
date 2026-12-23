/* Pohrana: podaci tvrtke iz oblaka (Supabase) u memoriji + lokalna kopija za rad bez veze.
   Moduli i dalje koriste isti sinkroni API (col/add/update/remove/find); svaka izmjena ide u red čekanja i šalje se u oblak. */
import { uid } from "./util.js";
import { isTaskRow } from "./task-notices.js";
import { isFaultNotice } from "./notice-audio.js";
import { outbox, LEGACY_BASE, viewMayAdvance } from "./db.js";
import { normalizeCountryCode } from "./valute.js";

export const STATE_V = 3;
let taskRows = [], faultNotices = [];
/** FLT-019: poruka kad se ispravak km traži dok vozilo ima neposlanu promjenu km. */
export const KM_PENDING_MSG = "Ovo vozilo ima neposlanu promjenu kilometraže (treba veza). Pošalji je (ili riješi odbijenu izmjenu) pa ispravi ponovno – inače bi ispravak imao pogrešno početno stanje i baza bi ga odbila.";
let state = null;            // { v, session:{tenantId,userId}, tenants:{[id]:tenant} }
let meta = null;             // { companyId, userId, role }
let preview = null;          // PER-142: Uprava gleda aplikaciju „kao” voditelj (id korisnika); samo izbornik i moduli
const listeners = new Set();
const CACHE = (u) => "dh-logix-flota.cache." + u;
const BF_KEY = "dh-logix-flota.poslovnica";
const CF_KEY = "dh-logix-flota.drzava";

const TABLE = { vozila: "flota_vehicles", poslovnice: "flota_branches" };
const tableOf = (name) => TABLE[name] || "flota_records";
// P1-3: voditelj poslovnice koristi uredsko sučelje ("admin"), a baza (RLS) mu daje samo njegove poslovnice; Uprava = 'admin' u bazi
const ROLE = { admin: "admin", odjel: "admin", voditelj: "admin", vozac: "driver" }; // PER-142: Odjel flote koristi uredsko sučelje

/* ---------- pretvorba red ↔ zapis ---------- */
const strip = (o, keys) => { const d = { ...o }; for (const k of keys) delete d[k]; delete d._ver; delete d._base; return d; };
export const fromRow = {
  vozila: (r) => ({ ...r.data, _ver: r.version, id: r.id, driverId: r.driver_id || null, km: r.km, branchId: r.branch_id || null }),
  poslovnice: (r) => ({ id: r.id, name: r.name, kind: r.kind, city: r.city, address: r.address, postal: r.postal || "", phone: r.phone || "", hours: r.hours || "", country: normalizeCountryCode(r.country || r.drzava || "HR"), sort: r.sort }),
  rec: (r) => ({ ...r.data, _ver: r.version, id: r.id, ...(r.driver_id && !r.data?.driverId && !r.data?.userId && !r.data?.by ? { driverId: r.driver_id } : {}) }), // PER-142: vozač vidi svoje vraćene unose i kad je vozač zapisan samo u stupcu
};
export function toRow(name, rec, companyId) {
  if (name === "vozila") return { company_id: companyId, id: rec.id, driver_id: rec.driverId || null, km: Math.max(0, Math.round(+rec.km || 0)), branch_id: rec.branchId || null, data: strip(rec, ["id", "driverId", "km", "branchId"]) };
  if (name === "poslovnice") return { company_id: companyId, id: rec.id, name: String(rec.name || "").slice(0, 80), kind: rec.kind === "skladiste" ? "skladiste" : "poslovnica", city: String(rec.city || "").slice(0, 60), address: String(rec.address || "").slice(0, 120), postal: String(rec.postal || "").slice(0, 10), phone: String(rec.phone || "").slice(0, 40), hours: String(rec.hours || "").slice(0, 120), country: normalizeCountryCode(rec.country || rec.drzava || "HR"), sort: +rec.sort || 0 };
  return { company_id: companyId, id: rec.id, collection: name, vehicle_id: rec.vehicleId || null, driver_id: rec.driverId || rec.userId || rec.by || null, data: strip(rec, ["id"]) };
}

/** Izgradi tvrtku iz redova iz oblaka. */
export function buildTenant(rows) {
  const { company, members, branches, vehicles, records } = rows;
  const mb = {}; for (const x of rows.memberBranches || []) (mb[x.user_id] ||= []).push(x.branch_id);
  const data = { vozila: vehicles.map(fromRow.vozila), poslovnice: branches.map(fromRow.poslovnice) };
  for (const r of records) (data[r.collection] ||= []).push(fromRow.rec(r));
  return {
    id: company.id, name: company.name, city: company.city || "", licenceCode: company.licence_code, trialStart: company.trial_start,
    settings: { warnDays: 30, ...(company.settings || {}) }, disabledModules: company.disabled_modules || [],
    users: members.map((m) => ({ id: m.user_id, name: m.name, username: m.username, role: ROLE[m.role] || "driver", dbRole: m.role, branches: mb[m.user_id] || [], active: m.active, branchId: m.branch_id || null, rights: m.rights ?? null })),
    data,
  };
}

/** Runda 8 (Monjo N1b): oznake radnji (it.v) iz reda koje je OVAJ prikaz stvarno primijenio – pri učitavanju (applyOutbox) ili vlastitom
    izmjenom ove kartice. Pokrivenost u viewMayAdvance priznaje se samo za takve stavke; jednakost vrijednosti nije dokaz (ABA). */
const appliedOps = new Set();
function applyOutbox(tenant) {
  appliedOps.clear();
  // Runda 9 (Monjo N2): kad prikaz zapisa nastaje iz više stavki reda (npr. odbijena vlastita + tuđa novija), verzija prikaza je NAJSTARIJA
  // početna verzija tih stavki – prikaz tada sadrži i vrijednosti nastale na staroj verziji (odbijena stavka prekriva noviju vrijednost),
  // pa obična izmjena/brisanje iz njega mora biti sukob dok se odbijena stavka ne razriješi („Zadrži moje” / „Uzmi njihovo”).
  const minBase = new Map();
  for (const it of outbox.list) {
    appliedOps.add(it.v);
    if (it.table === "flota_companies") { if (it.row) { if (it.row.name) tenant.name = it.row.name; if (it.row.city !== undefined) tenant.city = it.row.city; tenant.settings = { ...tenant.settings, ...(it.row.settings || {}) }; if (it.row.disabled_modules) tenant.disabledModules = it.row.disabled_modules; } continue; }
    const name = it.table === "flota_records" ? it.row?.collection || findColl(tenant, it.id) : it.table === "flota_vehicles" ? "vozila" : "poslovnice";
    if (!name) continue;
    const list = (tenant.data[name] ||= []);
    const i = list.findIndex((r) => r.id === it.id);
    if (it.op !== "ins") { const b0 = it.base ?? LEGACY_BASE; const k0 = it.table + "\u0000" + it.id; minBase.set(k0, Math.min(minBase.get(k0) ?? b0, b0)); }
    if (it.op === "del") { if (i >= 0) list.splice(i, 1); continue; }
    // Monjo runda 5 (Y4): izmjena s popisom promijenjenih polja primjenjuje se na zapis u prikazu (ne cijeli red posljednje stavke), pa se vide
    // i neovisne izmjene iz više kartica
    let row = it.row;
    if (it.op === "upd" && it.patch && i >= 0 && name !== "poslovnice") {
      const cur = toRow(name, list[i], tenant.id); const p = it.patch; const data = { ...(cur.data || {}) };
      for (const [f, v] of Object.entries(p.data || {})) { if (v === null) delete data[f]; else data[f] = v; }
      row = { ...cur, ...Object.fromEntries(Object.entries(p).filter(([k2]) => k2 !== "data")), data };
    }
    const rec = name === "vozila" ? fromRow.vozila(row) : name === "poslovnice" ? fromRow.poslovnice(row) : fromRow.rec(row);
    // Claude #1 2d: zapis iz reda nema stupac version – prikaz dobiva verziju od koje je izmjena pošla (inače bi iduća izmjena išla bez provjere)
    if (it.op === "upd") rec._ver = minBase.get(it.table + "\u0000" + it.id) ?? it.base ?? LEGACY_BASE;
    if (i >= 0) list[i] = rec; else list.unshift(rec);
  }
}
const findColl = (tenant, id) => Object.keys(tenant.data).find((k) => tenant.data[k].some?.((r) => r.id === id));

// sync P1: potvrđena vlastita izmjena → zapis u prikazu dobiva novu verziju (sljedeća izmjena polazi od nje)
// Monjo runda 5 (Y2): nova verzija ide u prikaz SAMO ako prikaz već pokazuje vrijednosti potvrđene izmjene. Kartica koja je poslala zajednički
// red s tuđom izmjenom (druga kartica), a prikazuje staru vrijednost, zadržava staru verziju – njena iduća izmjena tog polja je sukob, ne tiho prepisivanje.
/** Runda 8 (Monjo): potvrda iz zadnje.* vrijedi samo za istog korisnika i istu tvrtku; stare potvrde bez uid/cid se odbacuju. */
const confMine = (z) => !!(z && z.uid && z.uid === outbox.uid && z.cid && z.cid === meta?.companyId);
outbox.onVersion = (table, id, ver, it) => {
  const t = state && state.tenants?.[state.session?.tenantId]; const d = t?.data; if (!d) return;
  // Runda 8 (Monjo N1b): samo stavke koje je ovaj prikaz primijenio (vlastita kartica ili primijenjene pri učitavanju)
  const pending = outbox.list.filter((x) => x.table === table && x.id === id && (!it || x.v !== it.v) && (x.tab === outbox.TAB || appliedOps.has(x.v)));
  for (const k of Object.keys(d)) { if (tableOf(k) !== table || !Array.isArray(d[k])) continue; const r = d[k].find((x) => x.id === id); if (r && viewMayAdvance(r._ver, toRow(k, r, t.id), it, ver, pending)) r._ver = ver; }
};
// Monjo runda 6: izmjenu ove kartice može poslati druga kartica istog preglednika – njena potvrda stiže kao događaj storage (zadnje.*) i
// primjenjuje se po istom pravilu (prikaz prelazi na novu verziju samo ako je pokazuje)
try { globalThis.addEventListener?.("storage", (e) => { if (!e?.key || !e.key.startsWith("dh-logix-flota.zadnje.") || !e.newValue) return; try { const z = JSON.parse(e.newValue); if (z && z.ver != null && z.table && z.id != null && (!z.uid || z.uid === outbox.uid) && confMine(z)) outbox.onVersion(z.table, z.id, z.ver, z); } catch { /* nije bitno */ } }); } catch { /* bez preglednika */ }
export const store = {
  get state() { return state; },
  get taskRows() { return taskRows; },
  get faultNotices() { return faultNotices; },
  get ready() { return !!state; },
  /** Postavi stanje iz oblaka (rows) ili iz lokalne kopije (cached). */
  init(rows, me) {
    const tenant = buildTenant(rows);
    taskRows = rows.records.filter(isTaskRow);
    faultNotices = rows.records.filter((row) => row.company_id === tenant.id && row.collection === "obavijesti" && isFaultNotice(row.data));
    meta = { companyId: tenant.id, userId: me.user_id, role: ROLE[me.role] || "driver", dbRole: me.role };
    outbox.load(me.user_id);
    applyOutbox(tenant);
    state = { v: STATE_V, session: { tenantId: tenant.id, userId: me.user_id }, tenants: { [tenant.id]: tenant } };
    try { localStorage.setItem(CACHE(me.user_id), JSON.stringify({ at: Date.now(), rows, me })); } catch { /* puna pohrana: radi bez kopije */ }
    listeners.forEach((f) => f());
  },
  cached(userId) { try { return JSON.parse(localStorage.getItem(CACHE(userId)) || "null"); } catch { return null; } },
  clear() { state = null; meta = null; preview = null; taskRows = []; faultNotices = []; },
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
  countries() {
    const cs = new Set();
    for (const b of this.raw("poslovnice")) { cs.add(normalizeCountryCode(b.country || b.drzava || "HR")); }
    return [...cs].sort();
  },
  get countryFilter() {
    if (this.role !== "admin") return "";
    const cs = this.countries();
    if (cs.length <= 1) return "";
    try { const c = (localStorage.getItem(CF_KEY) || "").toUpperCase(); return cs.includes(c) ? c : ""; } catch { return ""; }
  },
  setCountryFilter(code) {
    const c = String(code || "").trim().toUpperCase();
    try { if (c) localStorage.setItem(CF_KEY, c); else localStorage.removeItem(CF_KEY); } catch { /* nije bitno */ }
    if (c && this.branchFilter) {
      const b = this.raw("poslovnice").find((x) => x.id === this.branchFilter);
      if (b && normalizeCountryCode(b.country || b.drzava || "HR") !== c) {
        try { localStorage.removeItem(BF_KEY); } catch { /* nije bitno */ }
      }
    }
    this.save();
  },

  raw(name) { const d = this.tenant.data; return (d[name] ||= []); },
  /** Zbirka modula (uz aktivni filtar poslovnice za administratora). */
  col(name) {
    const list = this.raw(name); const bf = this.branchFilter; const cf = this.countryFilter;
    if ((!bf && !cf) || name === "poslovnice" || name === "obavijesti") return list;
    const allowedBranches = bf
      ? new Set([bf])
      : new Set(this.raw("poslovnice").filter((b) => normalizeCountryCode(b.country || b.drzava || "HR") === cf).map((b) => b.id));
    const vs = this.raw("vozila");
    if (name === "vozila") return list.filter((v) => allowedBranches.has(v.branchId));
    const ok = new Set(vs.filter((v) => allowedBranches.has(v.branchId)).map((v) => v.id));
    const ub = new Map(this.tenant.users.map((u) => [u.id, u.branchId]));
    return list.filter((r) => r.vehicleId ? ok.has(r.vehicleId) : (r.userId || r.driverId) ? allowedBranches.has(ub.get(r.userId || r.driverId)) : true);
  },
  /* FLT-002 (iz fix/flt-019): izmjena se prvo trajno sprema u red čekanja; ako to ne uspije (puna pohrana), outbox.push baca LocalSaveError
     i prikaz ostaje nepromijenjen – obrazac se ne zatvara i unos se može ponoviti. */
  add(name, rec) {
    if (this.guard && !this.guard(name, "ins", rec)) return rec;
    rec.id ||= uid(name.slice(0, 3));
    outbox.push("ins", tableOf(name), rec.id, toRow(name, rec, meta.companyId));
    this.raw(name).unshift(rec);
    this.save(); return rec;
  },
  /** FLT-018: true dok vozilo ima neposlan ispravak kilometraže (km vozila se tada ne mijenja). */
  kmLocked(vehicleId) { return outbox.kmLocked(vehicleId); },
  /** FLT-019: true dok vozilo ima neposlanu ili odbijenu promjenu km – tada se km ne smije smanjiti (ispravak čeka potvrdu u oblaku). */
  kmPending(vehicleId) { return outbox.kmPending(vehicleId); },
  /** Monjo r6 / Claude Z8: prije izmjene ili brisanja kartica preuzme zadnju potvrdu istog zapisa iz zajedničkog localStorage (zadnje.*)
      – i kad događaj storage nije stigao; vrijedi isto pravilo (nova verzija samo ako je prikaz pokazuje). */
  catchUp(name, id) {
    try { const z = JSON.parse(localStorage.getItem("dh-logix-flota.zadnje." + tableOf(name) + ":" + id) || "null"); const r = this.find(name, id);
      if (r && z && z.ver != null && confMine(z) && z.ver > (r._ver ?? LEGACY_BASE)) outbox.onVersion(tableOf(name), id, z.ver, z); } catch { /* bez localStorage */ }
  },
  update(name, id, patch) {
    this.catchUp(name, id);
    const r = this.raw(name).find((x) => x.id === id); if (!r) return r;
    if (this.guard && !this.guard(name, "upd", r)) return r;
    if (name === "vozila" && "km" in patch && this.kmLocked(id)) throw Object.assign(new Error("Ispravak kilometraže ovog vozila još nije poslan u oblak. Pričekaj slanje pa ponovi."), { kmLocked: true });
    if (name === "vozila" && ("kmFix" in patch || ("km" in patch && patch.km < r.km)) && this.kmPending(id)) throw Object.assign(new Error(KM_PENDING_MSG), { kmLocked: true, formError: true });
    // vozač ne mijenja vozilo izravno: kilometre na vozilu podiže baza iz njegovih upisa
    if (!(name === "vozila" && this.role !== "admin")) {
      // sync P1: početno stanje i verzija prije izmjene – šalju se samo promijenjena polja, a server primjenjuje izmjenu samo ako je verzija ista
      const before = toRow(name, r, meta.companyId);
      const row = toRow(name, { ...r, ...patch }, meta.companyId);
      // FLT-005: km vozila šalje se samo kad se mijenja – inače bi zastarjela lokalna kilometraža na serveru izgledala kao smanjenje
      if (name === "vozila" && !("km" in patch)) { delete row.km; delete before.km; }
      outbox.push("upd", tableOf(name), id, row, { base: r._ver ?? null, before });
    }
    Object.assign(r, patch);
    this.save(); return r;
  },
  remove(name, id) {
    this.catchUp(name, id);
    const cur = this.find(name, id);
    if (this.guard && !this.guard(name, "del", cur)) return;
    outbox.push("del", tableOf(name), id, undefined, { base: cur?._ver ?? null, before: cur ? toRow(name, cur, meta.companyId) : null });
    const d = this.tenant.data; d[name] = (d[name] || []).filter((r) => r.id !== id); this.save();
  },
  find(name, id) { return this.raw(name).find((r) => r.id === id); },

  /** Postavke tvrtke (upozorenja, moduli, vrste vozila i rokova). */
  saveCompany(patch = {}) {
    const t = this.tenant;
    const n = { settings: patch.settings ? { ...t.settings, ...patch.settings } : t.settings, disabledModules: patch.disabledModules || t.disabledModules,
      name: patch.name ? String(patch.name).slice(0, 120) : t.name, city: patch.city !== undefined ? String(patch.city).slice(0, 60) : t.city };
    outbox.push("upd", "flota_companies", t.id, { name: n.name, city: n.city, settings: n.settings, disabled_modules: n.disabledModules });
    Object.assign(t, n);
    this.save();
  },

  /** Obavijest administratoru (npr. novi kvar ili šteta od vozača). */
  notify(n) { this.add("obavijesti", { at: new Date().toISOString(), read: false, forRole: "admin", by: this.user.id, ...n }); },
  unread() { if (!state) return []; return this.raw("obavijesti").filter((n) => !n.read && n.forRole === this.role); },
  markRead(id) { if (this.role === "admin") this.update("obavijesti", id, { read: true }); },
  /** Izmjene koje čekaju slanje (bez odbijenih). */
  get pending() { return outbox.pending; },
  get rejected() { return outbox.rejected; },
};
