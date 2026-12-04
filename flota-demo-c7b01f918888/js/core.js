/* Jezgra DH-Logix Flote: registar modula, usmjeravanje, upozorenja, školjka (sidebar/topbar/donja navigacija).
   Modul se dodaje ili izbacuje samo u modules/index.js — jezgra ne poznaje pojedine module. */
import { store } from "./store.js";
import { esc, icon, fmtNum, rng, todayISO, daysUntil, fromISO, iso, addDays } from "./util.js";
import { MODULES } from "./modules/index.js";
import { popup, closeAllModals } from "./ui.js";

const handlers = {};
const ctx = {
  store, MODULES, esc, icon,
  on(name, fn) { handlers[name] = fn; },
  nav(route) { if (location.hash === "#/" + route) render(); else location.hash = "#/" + route; },
  rerender: () => render(),
  enabled: (id) => moduleOn(id),
  get warnDays() { return store.tenant.settings?.warnDays ?? 30; },
  vehicles: () => store.col("vozila"),
  vehicle: (id) => store.col("vozila").find((v) => v.id === id),
  vehicleLabel(id) { const v = this.vehicle(id); return v ? v.plate : "—"; },
  vehicleFull(id) { const v = this.vehicle(id); return v ? `${v.plate} · ${v.make} ${v.model}` : "—"; },
  userName(id) { return store.tenant.users.find((u) => u.id === id)?.name || "—"; },
  myVehicle() { return this.vehicles().find((v) => v.driverId === store.user.id); },
  vehicleOptions() { return this.vehicles().map((v) => [v.id, `${v.plate} · ${v.make} ${v.model}`]); },
  severity(days) { return days < 0 ? "danger" : days <= this.warnDays ? "warning" : "ok"; },
  badge(days) {
    const s = this.severity(days);
    const label = s === "danger" ? `Isteklo (${-days} d)` : s === "warning" ? (days === 0 ? "Ističe danas" : `Ističe za ${days} d`) : "Uredno";
    return `<span class="badge ${s === "danger" ? "expired" : s === "warning" ? "expiring" : "active"}">${label}</span>`;
  },
  alerts() {
    const out = [];
    for (const m of activeModules()) {
      try { out.push(...(m.alerts?.(ctx) || [])); } catch (e) { console.error("alerts", m.id, e); }
    }
    return out.sort((a, b) => (a.sortKey ?? 0) - (b.sortKey ?? 0));
  },
};
export { ctx };

export function moduleOn(id) {
  const m = MODULES.find((x) => x.id === id);
  if (!m) return false;
  if (m.core) return true;
  return !(store.tenant.disabledModules || []).includes(id);
}
export const activeModules = () => MODULES.filter((m) => moduleOn(m.id));

/* ---------- Demo podaci: svaki modul sam sije svoje zbirke ---------- */
export function seedAll() {
  const TENANTS = [
    { id: "t1", name: "Primjer prijevoz d.o.o.", city: "Zagreb", seed: 11, size: 14,
      users: [["u-admin", "Ivana Kovač", "admin"], ["u-d1", "Marko Horvat", "driver"], ["u-d2", "Petar Babić", "driver"], ["u-d3", "Luka Perić", "driver"], ["u-d4", "Ana Novak", "driver"], ["u-d5", "Josip Matić", "driver"], ["u-d6", "Tomislav Vuković", "driver"]] },
    { id: "t2", name: "Demo Dostava j.d.o.o.", city: "Rijeka", seed: 29, size: 6,
      users: [["u2-admin", "Mario Šarić", "admin"], ["u2-d1", "Karlo Jurić", "driver"], ["u2-d2", "Dino Knežević", "driver"]] },
  ];
  const state = { v: 1, session: { tenantId: "t1", userId: "u-admin" }, tenants: {} };
  for (const t of TENANTS) {
    const tenant = {
      id: t.id, name: t.name, city: t.city, settings: { warnDays: 30 }, disabledModules: [], notices: [], data: {},
      users: t.users.map(([id, name, role]) => ({ id, name, role })),
    };
    const sctx = { tenant, data: tenant.data, rnd: rng(t.seed), size: t.size, today: todayISO(), iso, addDays, fromISO };
    for (const m of MODULES) if (m.seed) Object.assign(tenant.data, m.seed(sctx) || {});
    state.tenants[t.id] = tenant;
  }
  return state;
}

/* ---------- Usmjeravanje ---------- */
function allPages() { return activeModules().flatMap((m) => (m.pages || []).map((p) => ({ ...p, module: m.id }))); }
function pagesFor(role) { return allPages().filter((p) => p.roles.includes(role)); }
function parseHash() {
  const [, route = "", param = ""] = location.hash.split("/");
  return { route: decodeURIComponent(route), param: decodeURIComponent(param) };
}
const DEFAULT_ROUTE = { admin: "pregled", driver: "pocetna" };

function render() {
  const root = document.getElementById("root");
  const role = store.role;
  const pages = pagesFor(role);
  let { route, param } = parseHash();
  let page = pages.find((p) => p.route === route);
  if (!page) { page = pages.find((p) => p.route === DEFAULT_ROUTE[role]) || pages[0]; route = page.route; }
  const nav = pages.filter((p) => p.nav).sort((a, b) => (a.navOrder ?? 50) - (b.navOrder ?? 50));
  const alertCount = role === "admin" ? ctx.alerts().length : 0;
  const unreadN = store.unread().length;
  const navItem = (p) => `<a class="nav-item ${p.route === route ? "active" : ""}" href="#/${p.route}" ${p.route === route ? 'aria-current="page"' : ""}>${icon(p.icon, "icon-md")}<span class="nav-label">${esc(p.title)}</span>${p.route === "upozorenja" && alertCount ? `<span class="badge-count">${alertCount}</span>` : ""}${p.route === "kvarovi" && openDefects() ? `<span class="badge-count">${openDefects()}</span>` : ""}</a>`;
  const bn = bottomItems(nav, route);

  root.innerHTML = `
  <div class="demo-banner">DEMO s lokalnim primjernim podacima · test samo za Damira · ništa se ne šalje</div>
  <div class="app"><div class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand"><div class="sidebar-brand-logo">${icon("truck", "icon-lg")}</div>
        <div class="sidebar-brand-text"><div class="sidebar-brand-title">DH-Logix Flota</div><div class="sidebar-brand-subtitle">${esc(store.tenant.name)}</div></div></div>
      <nav class="sidebar-nav">${nav.map(navItem).join("")}</nav>
      <div class="sidebar-footer">© 2026 DH-Logix, Damir Hranilović.<br>Sva prava pridržana.</div>
    </aside>
    <main class="main-content">
      <header class="topbar">
        <div class="topbar-left"><div><div class="topbar-title">${esc(page.title)}</div><div class="topbar-subtitle mobile-only">${esc(store.tenant.name)}</div></div></div>
        <div class="topbar-right">
          ${role === "admin" && moduleOn("upozorenja") ? `<a class="icon-button" href="#/upozorenja" aria-label="Upozorenja">${icon("bell", "icon-md")}${alertCount ? `<span class="dot">${alertCount}</span>` : ""}</a>` : ""}
          <button class="icon-button" data-act="switch" aria-label="Promijeni korisnika">${icon("repeat", "icon-md")}</button>
          <div class="who"><b>${esc(store.user.name)}</b><span class="role-tag">${role === "admin" ? "Administrator" : "Vozač"}</span></div>
        </div>
      </header>
      <div class="page page-enter" id="page">${safe(() => page.render(ctx, param), page)}</div>
      <footer class="app-footer">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</footer>
    </main>
  </div></div>
  <nav class="bottom-nav" aria-label="Glavna navigacija">${bn}</nav>`;
  window.scrollTo(0, 0);
  document.title = `${page.title} · DH-Logix Flota`;
  maybeShowNotice();
}

const openDefects = () => (moduleOn("kvarovi") && store.role === "admin" ? store.col("kvarovi").filter((k) => k.status === "novo").length : 0);

function bottomItems(nav, route) {
  const max = 4;
  const main = nav.slice(0, nav.length > max + 1 ? max : max + 1);
  const rest = nav.slice(main.length);
  const one = (p) => `<a class="bn-item ${p.route === route ? "on" : ""}" href="#/${p.route}">${icon(p.icon)}<span>${esc(p.short || p.title)}</span></a>`;
  return main.map(one).join("") + (rest.length ? `<button class="bn-item ${rest.some((p) => p.route === route) ? "on" : ""}" data-act="more">${icon("ellipsis")}<span>Više</span></button>` : "");
}

function safe(fn, page) {
  try { return fn(); } catch (e) { console.error(e); return `<div class="card"><b>Greška u modulu „${esc(page.module)}”.</b><div class="muted">${esc(e.message)}</div></div>`; }
}

/* ---------- Obavijest adminu kao skočni prozor u sredini ---------- */
let shownNotice = null;
function maybeShowNotice() {
  const n = store.unread()[0];
  if (!n || shownNotice === n.id) return;
  shownNotice = n.id;
  setTimeout(() => {
    popup({
      icon: n.icon || "triangle-alert", tone: n.tone || "warning", title: n.title, text: n.text,
      actions: [{ label: "Kasnije" }, { label: "Otvori", primary: true, run: () => { n.read = true; store.save(); if (n.href) ctx.nav(n.href); } }],
    });
    n.read = true; store.save();
  }, 350);
}

/* ---------- Događaji ---------- */
ctx.on("more", () => {
  const nav = pagesFor(store.role).filter((p) => p.nav).sort((a, b) => (a.navOrder ?? 50) - (b.navOrder ?? 50)).slice(4);
  import("./ui.js").then(({ modal }) => {
    const m = modal({ title: "Više", body: `<div class="list">${nav.map((p) => `<a class="list-item" href="#/${p.route}" data-close style="text-decoration:none;color:inherit"><span class="icon-tile">${icon(p.icon, "icon-md")}</span><div class="grow"><div class="t">${esc(p.title)}</div></div>${icon("chevron-right")}</a>`).join("")}</div>` });
  });
});
ctx.on("switch", () => {
  import("./ui.js").then(({ modal }) => {
    const ts = Object.values(store.state.tenants);
    const m = modal({
      title: "Demo prijava", body: `<p class="sec" style="margin-top:0">Prebaci se između tvrtki (multi-tenant) i uloga (administrator / vozač).</p>` +
        ts.map((t) => `<div class="muted" style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;margin:14px 0 4px">${esc(t.name)}</div><div class="list">${t.users.map((u) => `<button class="list-item nav-item" style="padding:10px 12px;border-radius:10px" data-act="login" data-t="${t.id}" data-u="${u.id}"><span class="icon-tile">${icon(u.role === "admin" ? "shield-check" : "user-round", "icon-md")}</span><div class="grow" style="text-align:left"><div class="t">${esc(u.name)}</div><div class="s">${u.role === "admin" ? "Administrator" : "Vozač"}</div></div>${store.session.userId === u.id ? icon("check", "icon-md") : ""}</button>`).join("")}</div>`).join(""),
    });
  });
});
ctx.on("login", (el) => {
  closeAllModals();
  store.switchTo(el.dataset.t, el.dataset.u);
  shownNotice = null;
  location.hash = "#/" + DEFAULT_ROUTE[store.role];
  setTimeout(render, 20);
});

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-act]");
  if (a && handlers[a.dataset.act]) { e.preventDefault(); handlers[a.dataset.act](a, e); }
  const g = e.target.closest("[data-go]");
  if (g) { e.preventDefault(); ctx.nav(g.dataset.go); }
});
document.addEventListener("input", (e) => { const a = e.target.closest("[data-input]"); if (a && handlers[a.dataset.input]) handlers[a.dataset.input](a, e); });
window.addEventListener("hashchange", render);

export function start() {
  store.load(seedAll);
  for (const m of MODULES) m.init?.(ctx);
  render();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
}
export { seedAll as _seedAll };
