/* Demo pohrana: sve u localStorage, odvojeno po tvrtki (multi-tenant).
   Svaki modul ima vlastite zbirke (data[<ime>]); core ne zna ništa o njihovu sadržaju. */
import { uid } from "./util.js";

const KEY = "dh-logix-flota.demo.v1";
let state = null;
const listeners = new Set();

export const store = {
  get state() { return state; },
  load(seedAll) {
    try { state = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { state = null; }
    if (!state || state.v !== 1) { state = seedAll(); this.save(); }
    return state;
  },
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { console.warn("Spremanje nije uspjelo (puna pohrana?)", e); }
    listeners.forEach((f) => f());
  },
  reset(seedAll) { state = seedAll(); this.save(); },
  onChange(f) { listeners.add(f); },

  get session() { return state.session; },
  get tenant() { return state.tenants[state.session.tenantId]; },
  get user() { return this.tenant.users.find((u) => u.id === state.session.userId) || this.tenant.users[0]; },
  get role() { return this.user.role; },

  /** Zbirka modula za trenutnu tvrtku; stvara se prazna ako ne postoji. */
  col(name) { const d = this.tenant.data; return (d[name] ||= []); },
  add(name, rec) { rec.id ||= uid(name.slice(0, 3)); this.col(name).unshift(rec); this.save(); return rec; },
  remove(name, id) { const d = this.tenant.data; d[name] = (d[name] || []).filter((r) => r.id !== id); this.save(); },
  update(name, id, patch) { const r = this.col(name).find((x) => x.id === id); if (r) Object.assign(r, patch); this.save(); return r; },
  find(name, id) { return this.col(name).find((r) => r.id === id); },

  switchTo(tenantId, userId) { state.session = { tenantId, userId }; this.save(); },

  /** Obavijesti (u produkciji bi to bio push); u demou ih admin vidi kao skočni prozor. */
  notify(n) { (this.tenant.notices ||= []).unshift({ id: uid("n"), at: new Date().toISOString(), read: false, forRole: "admin", ...n }); this.save(); },
  unread() { return (this.tenant.notices || []).filter((n) => !n.read && n.forRole === this.role); },
};
