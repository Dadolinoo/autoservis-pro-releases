/* Jezgra DH-Logix Flote: registar modula, usmjeravanje, upozorenja, školjka (sidebar/topbar/donja navigacija).
   Modul se dodaje ili izbacuje samo u modules/index.js — jezgra ne poznaje pojedine module. */
import { store } from "./store.js";
import * as db from "./db.js";
import { refreshLicence, statusFor, statusText } from "./licence.js";
import { APP_VERSION } from "./config.js";
import { esc, icon, fmtNum, rng, todayISO, daysUntil, fromISO, iso, addDays } from "./util.js";
import { MODULES } from "./modules/index.js";
import { taskNotices, taskNoticeSignature, taskReadKey, readTaskNotices, markTaskNoticeRead } from "./task-notices.js";
import { createNoticeAudio, createNoticeTracker, isFaultNotice } from "./notice-audio.js";
import { popup, closeAllModals, initGalleries, toast, confirmBox, showPhoto } from "./ui.js";

const handlers = {};
let alertCache = null;
const ctx = {
  store, MODULES, esc, icon,
  on(name, fn) { handlers[name] = fn; },
  nav(route) { if (location.hash === "#/" + route) render(); else location.hash = "#/" + route; },
  rerender: () => render(),
  enabled: (id) => moduleOn(id),
  get warnDays() { return store.tenant.settings?.warnDays ?? 30; },
  /** Km prije sljedećeg servisa kad se javlja upozorenje (Postavke › Vozni park); zadano 1500 km. */
  get serviceWarnKm() { const n = +store.tenant.settings?.serviceWarnKm; return Number.isFinite(n) && n >= 0 && store.tenant.settings?.serviceWarnKm !== null && store.tenant.settings?.serviceWarnKm !== "" ? n : 1500; },
  /** Vozila koja vozi prijavljeni vozač (stalno zadužena njemu). */
  myVehicles() { return this.vehicles().filter((v) => v.driverId === store.user.id); },
  vehicles: () => store.col("vozila"),
  allVehicles: () => store.raw("vozila"),
  /** Vrste vozila po tvrtki (Postavke › Vozni park); zadano Dostavno, Teretno, Osobno. */
  vehicleTypes() { const t = store.tenant.settings?.vehicleTypes; return Array.isArray(t) && t.length ? t : ["Dostavno", "Teretno", "Osobno"]; },
  branches: () => store.raw("poslovnice").slice().sort((a, b) => (a.kind === "skladiste" ? -1 : 0) - (b.kind === "skladiste" ? -1 : 0) || (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name, "hr")),
  branchName(id) { return store.raw("poslovnice").find((b) => b.id === id)?.name || "—"; },
  branchOptions(empty = "— bez poslovnice —") { return [["", empty], ...this.branches().map((b) => [b.id, b.name])]; },
  // P1-3: voditelj bira samo svoje poslovnice (bez „bez poslovnice” i bez tuđih)
  branchChoices() { return store.isVoditelj ? this.branches().filter((b) => store.myBranches.includes(b.id)).map((b) => [b.id, b.name]) : this.branchOptions(); },
  vehicle: (id) => store.col("vozila").find((v) => v.id === id),
  vehicleLabel(id) { const v = this.vehicle(id); return v ? v.plate : "—"; },
  vehicleFull(id) { const v = this.vehicle(id); return v ? `${v.plate} · ${v.make} ${v.model}` : "—"; },
  userName(id) { return store.tenant.users.find((u) => u.id === id)?.name || "—"; },
  myVehicle() { return this.vehicles().find((v) => v.driverId === store.user.id); },
  drivers: () => store.tenant.users.filter((u) => u.role === "driver" && u.active !== false && (!store.branchFilter || u.branchId === store.branchFilter)),
  driverOptions() { return this.drivers().map((u) => [u.id, u.name]); },
  vehicleOfDriver(id) { return this.vehicles().find((v) => v.driverId === id); },
  /** Vozila bez stalno zaduženog vozača = zajednička (mogu se rezervirati). */
  poolVehicles() { return this.vehicles().filter((v) => !v.driverId); },
  vehicleOptions() { return this.vehicles().map((v) => [v.id, `${v.plate} · ${v.make} ${v.model}`]); },
  severity(days) { return days < 0 ? "danger" : days <= this.warnDays ? "warning" : "ok"; },
  badge(days) {
    const s = this.severity(days);
    const label = s === "danger" ? `Isteklo (${-days} d)` : s === "warning" ? (days === 0 ? "Ističe danas" : `Ističe za ${days} d`) : "Uredno";
    return `<span class="badge ${s === "danger" ? "expired" : s === "warning" ? "expiring" : "active"}">${label}</span>`;
  },
  alerts() {
    if (alertCache) return alertCache;
    const out = [];
    for (const m of activeModules()) {
      try { out.push(...(m.alerts?.(ctx) || []).map((a) => ({ module: m.id, ...a }))); } catch (e) { console.error("alerts", m.id, e); }
    }
    return (alertCache = out.sort((a, b) => (a.sortKey ?? 0) - (b.sortKey ?? 0)));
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

/* ---------- Usmjeravanje i navigacija ---------- */
/** Skupine u izborniku administratora (stranica bez skupine ide na vrh). */
export const GROUPS = [["", ""], ["vozni-park", "Vozni park"], ["voznje", "Vožnje"], ["troskovi", "Troškovi"], ["dogadjaji", "Događaji"], ["sustav", "Sustav"]];
const groupIdx = (g) => Math.max(0, GROUPS.findIndex(([id]) => id === (g || "")));
function allPages() { return activeModules().flatMap((m) => (m.pages || []).map((p) => ({ ...p, module: m.id, group: p.group ?? m.group ?? "" }))); }
// P1-3: voditelj poslovnice nema upravljanje poslovnicama ni uvoz podataka (to radi samo Uprava)
const VODITELJ_HIDDEN = new Set(["poslovnice", "poslovnica", "uvoz", "pin-vozac", "zahtjevi"]);
function pagesFor(role) { return allPages().filter((p) => p.roles.includes(role) && !(store.isVoditelj && VODITELJ_HIDDEN.has(p.route)) && (p.route !== "pin-vozac" || (store.isUprava && onDemoUlogePath()))); }
function parseHash() {
  const [, route = "", param = ""] = location.hash.split("/");
  return { route: decodeURIComponent(route), param: decodeURIComponent(param) };
}
const DEFAULT_ROUTE = { admin: "pregled", driver: "pocetna" };

const NAV_KEY = "dh-logix-flota.nav";
const navOpen = () => { try { return JSON.parse(localStorage.getItem(NAV_KEY) || "{}"); } catch { return {}; } };

/** Izbornik za ulogu: popis stranica, 4 gumba donje navigacije (mobitel) i ostatak u „Više”. */
function navModel(role) {
  let nav = pagesFor(role).filter((p) => p.nav);
  nav = role === "admin"
    ? nav.sort((a, b) => groupIdx(a.group) - groupIdx(b.group) || (a.navOrder ?? 50) - (b.navOrder ?? 50))
    : nav.sort((a, b) => (a.navOrder ?? 50) - (b.navOrder ?? 50));
  let main = nav, rest = [];
  if (nav.length > 5) {
    const pinned = nav.filter((p) => p.bottom);
    main = [...pinned, ...nav.filter((p) => !p.bottom)].slice(0, 4);
    main = nav.filter((p) => main.includes(p));
    rest = nav.filter((p) => !main.includes(p));
  }
  return { nav, main, rest };
}
const pageBadge = (p) => { try { return p.badge?.(ctx) || 0; } catch { return 0; } };

function taskReadStorage() { try { return globalThis.localStorage; } catch { return undefined; } }
function currentTaskNotices() {
  if (!store.ready) return [];
  const { companyId, userId } = store.meta;
  const role = store.role;
  const pages = pagesFor(role);
  const route = role === "driver" ? "moji-zadaci" : "zahtjevi";
  if (!pages.some((p) => p.route === route)) return []; // demo/flt-ciak: nema canDo (PER-142 prava); voditelju je „zahtjevi” skriven u pagesFor
  const read = readTaskNotices(taskReadStorage(), companyId, userId);
  return taskNotices(store.taskRows, { companyId, userId, role }).filter((n) => !read.has(n.key));
}
let taskFocusHash = "";
function render() {
  alertCache = null;
  if (!store.ready) { const bs = document.getElementById("brand-style"); if (bs) bs.textContent = ""; return renderLogin(); }
  applyBrand();
  const root = document.getElementById("root");
  const role = store.role;
  const pages = pagesFor(role);
  let { route, param } = parseHash();
  let page = pages.find((p) => p.route === route);
  if (!page) { page = pages.find((p) => p.route === DEFAULT_ROUTE[role]) || pages[0]; route = page.route; }
  const { nav, main, rest } = navModel(role);
  const alertCount = role === "admin" ? ctx.alerts().length : 0;
  const unreadN = store.unread().length;
  const taskPending = currentTaskNotices();
  const taskNewest = taskPending[0];
  const soundReady = soundOn() && noticeAudio.ready();
  const soundAction = soundReady ? "Isključi zvuk obavijesti" : "Uključi i isprobaj zvuk obavijesti";
  const badgeFor = (p) => pageBadge(p) + (["zadaci", "zahtjevi", "moji-zadaci"].includes(p.route) ? taskPending.length : 0);
  const countBadge = (p) => { const n = p.route === "upozorenja" ? alertCount : badgeFor(p); return n ? `<span class="badge-count">${n}</span>` : ""; };
  const navItem = (p) => `<a class="nav-item ${p.route === route ? "active" : ""}" href="#/${p.route}" ${p.route === route ? 'aria-current="page"' : ""}>${icon(p.icon, "icon-md")}<span class="nav-label">${esc(p.title)}</span>${countBadge(p)}</a>`;
  const navHtml = role !== "admin" ? nav.map(navItem).join("") : GROUPS.map(([id, label]) => {
    const items = nav.filter((p) => (p.group || "") === id); if (!items.length) return "";
    if (!id) return items.map(navItem).join("");
    const isOpen = items.some((p) => p.route === route) || navOpen()[id] !== false;
    const n = items.reduce((s, p) => s + (p.route === "upozorenja" ? alertCount : pageBadge(p)), 0);
    return `<div class="nav-group ${isOpen ? "open" : ""}"><button class="nav-group-head" data-act="nav-group" data-g="${id}" aria-expanded="${isOpen}">${esc(label)}${!isOpen && n ? `<span class="badge-count">${n}</span>` : ""}<span class="ng-chev">${icon("chevron-down")}</span></button>${isOpen ? `<div class="nav-group-items">${items.map(navItem).join("")}</div>` : ""}</div>`;
  }).join("");
  const one = (p) => `<a class="bn-item ${p.route === route ? "on" : ""}" href="#/${p.route}">${icon(p.icon)}<span>${esc(p.short || p.title)}</span>${badgeFor(p) ? `<span class="badge-count">${badgeFor(p)}</span>` : ""}</a>`;
  const bn = main.map(one).join("") + (rest.length ? `<button class="bn-item ${rest.some((p) => p.route === route) ? "on" : ""}" data-act="more">${icon("ellipsis")}<span>Više</span></button>` : "");

  root.innerHTML = `
  ${topBanner()}
  <div class="app"><div class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand">${brandLogo()}
        <div class="sidebar-brand-text"><div class="sidebar-brand-title">DH-Logix Flota</div><div class="sidebar-brand-subtitle">${esc(store.tenant.name)}</div></div></div>
      <nav class="sidebar-nav" aria-label="Izbornik">${navHtml}</nav>
      <div class="sidebar-footer">© 2026 DH-Logix, Damir Hranilović.<br>Sva prava pridržana.</div>
    </aside>
    <main class="main-content">
      <header class="topbar">
        <div class="topbar-left"><div><div class="topbar-title">${esc(page.title)}</div><div class="topbar-subtitle mobile-only">${esc(store.tenant.name)}</div></div></div>
        <div class="topbar-right">
          ${role === "admin" && moduleOn("upozorenja") ? `<a class="icon-button" href="#/upozorenja" aria-label="Upozorenja">${icon("bell", "icon-md")}${alertCount ? `<span class="dot">${alertCount}</span>` : ""}</a>` : ""}
          ${branchSelect(role)}${syncChip()}
          <button type="button" class="icon-button" data-act="zvuk" aria-pressed="${soundReady}" aria-label="${soundAction}" title="${soundAction}">${icon(soundReady ? "volume-2" : "volume-x", "icon-md")}</button>
          <button class="icon-button" data-act="logout" aria-label="${demoAccounts() ? "Odjava / promijeni ulogu" : "Odjava"}" title="${demoAccounts() ? "Odjava / promijeni ulogu" : "Odjava"}">${icon("log-out", "icon-md")}</button>
          <div class="who"><b>${esc(store.user.name)}</b><span class="role-tag">${role !== "admin" ? "Vozač" : store.isUprava ? "Uprava" : "Voditelj poslovnice"}</span></div>
        </div>
      </header>
      ${taskNewest ? `<aside class="task-notice" aria-label="Obavijesti o zadacima">
        <div class="task-notice-copy" role="status"><strong>${esc(taskNewest.title)}${taskPending.length > 1 ? ` <span>· +${taskPending.length - 1}</span>` : ""}</strong><span>${esc(taskNewest.text)}</span></div>
        <button type="button" class="btn btn-primary btn-small" data-act="task-notice-open" data-id="${esc(taskNewest.id)}">Otvori zadatak</button>
      </aside>` : ""}
      <div class="page page-enter" id="page">${safe(() => page.render(ctx, param), page)}</div>
      <footer class="app-footer">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</footer>
    </main>
  </div></div>
  <nav class="bottom-nav" aria-label="Glavna navigacija">${bn}</nav>`;
  const taskPage = route === "zahtjevi" || route === "moji-zadaci";
  if (taskPage && param && taskFocusHash !== location.hash) {
    taskFocusHash = location.hash;
    const target = root.querySelector("[data-task-target]");
    if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: "start" }); }
    else window.scrollTo(0, 0);
  } else if (!taskPage || !param) { taskFocusHash = ""; window.scrollTo(0, 0); }
  document.title = `${page.title} · DH-Logix Flota`;
  maybeShowNotice();
  syncNoticeAudio(taskPending);
  hydratePhotos();
}

function safe(fn, page) {
  try { return fn(); } catch (e) { console.error(e); return `<div class="card"><b>Greška u modulu „${esc(page.module)}”.</b><div class="muted">${esc(e.message)}</div></div>`; }
}

/* ---------- Obavijest adminu kao skočni prozor u sredini ----------
   P1-1: prikaz prozora, „Kasnije” i zatvaranje (X / izvan prozora) NE označavaju obavijest kao pregledanu. Pregledana je tek na
   „Pregledano” ili „Otvori” (otvara stranicu prijave). FLT-020: samo otvaranje stranice prijave više ne označava obavijesti pregledanima.
   Nepregledana ostaje i ponovno se prikaže nakon promjene stranice, povratka u karticu ili ponovnog učitavanja. */
let shownNotice = null;
let noticeSession = 0; // FLT-021: broj prijave; zatvaranje prozora iz prethodne prijave ne smije staviti obavijest u „Kasnije” nove prijave
let noticePending = false; // FLT-021: skočni prozor je zakazan (čeka 350 ms) ili otvoren – drugi se ne zakazuje
const laterNotices = new Set(); // „Kasnije” u ovom prikazu stranice
function markReviewed(n) { laterNotices.delete(n.id); store.markRead(n.id); }
function maybeShowNotice() {
  // FLT-020: otvaranje, učitavanje ili osvježavanje stranice (npr. popisa Kvarovi) NE označava obavijesti kao pregledane.
  // Pregledana je samo na „Pregledano” ili „Otvori” u skočnom prozoru. Nova prijava stigla uživo zato uvijek dobije skočni prozor,
  // i kad je admin već na stranici te prijave.
  if (noticePending) return; // FLT-021: već je zakazan ili otvoren jedan prozor; sljedeća obavijest dolazi nakon njegova zatvaranja
  const n = store.unread().find((x) => !laterNotices.has(x.id));
  if (!n || shownNotice === n.id) return;
  if ([...document.querySelectorAll(".modal-overlay .popup")].some((x) => !x._closing)) return;
  shownNotice = n.id; noticePending = true;
  setTimeout(() => {
    if (!store.ready) { noticePending = false; shownNotice = null; return; } // odjava prije prikaza
    const sess = noticeSession;
    let reviewed = false;
    popup({
      icon: n.icon || "triangle-alert", tone: n.tone || "warning", title: n.title, text: n.text,
      actions: [
        { label: "Kasnije", run: () => { laterNotices.add(n.id); } },
        { label: "Pregledano", run: () => { reviewed = true; markReviewed(n); } },
        { label: "Otvori", primary: true, run: () => { reviewed = true; markReviewed(n); if (n.href) ctx.nav(n.href); } },
      ],
      // zatvoreno bez odluke (X, klik izvan) = kao „Kasnije”; zatim prikaži sljedeću nepregledanu
      onClose: () => setTimeout(() => { shownNotice = null; noticePending = false; if (sess === noticeSession && store.ready && !reviewed && !laterNotices.has(n.id)) laterNotices.add(n.id); if (store.ready) { render(); maybeShowNotice(); } }, 300),
    });
  }, 350);
}
window.addEventListener("hashchange", () => laterNotices.clear());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && store.ready && laterNotices.size) { laterNotices.clear(); render(); } });

/* ---------- Događaji ---------- */
ctx.on("more", () => {
  const role = store.role; const { rest } = navModel(role);
  const item = (p) => `<a class="list-item" href="#/${p.route}" data-close style="text-decoration:none;color:inherit"><span class="icon-tile">${icon(p.icon, "icon-md")}</span><div class="grow"><div class="t">${esc(p.title)}</div></div>${pageBadge(p) ? `<span class="badge-count">${pageBadge(p)}</span>` : ""}${icon("chevron-right")}</a>`;
  const body = role !== "admin" ? `<div class="list">${rest.map(item).join("")}</div>`
    : GROUPS.map(([id, label]) => { const it = rest.filter((p) => (p.group || "") === id); return it.length ? `${label ? `<div class="more-group">${esc(label)}</div>` : ""}<div class="list">${it.map(item).join("")}</div>` : ""; }).join("");
  import("./ui.js").then(({ modal }) => modal({ title: "Više", body }));
});
ctx.on("nav-group", (el) => {
  const o = navOpen(); const g = el.dataset.g; o[g] = o[g] === false;
  try { localStorage.setItem(NAV_KEY, JSON.stringify(o)); } catch { /* nije bitno */ }
  render();
});
/* Odabir uloge bez lozinke: SAMO demo build na putanji flota-demo-15e5a17772d8029e (Damirov izričit zahtjev 16. 12. 2026. 17:24).
   deploy-prijava.sh uz FLOTA_DEMO_ULOGE=da doda js/demo-uloge.js koji postavi window.FLOTA_DEMO_ULOGE s tri postojeća demo računa
   (dhl.demo.admin = Uprava, dhl.demo.voditelj = Voditelj, dhl.demo.vozac = Vozač). Klik radi pravu prijavu (Supabase sesija) tog korisnika.
   U izvornom (pravom) buildu te datoteke nema, a i izvan te putanje se gumbi ne prikazuju, pa prijava i dalje traži lozinku. */
// 17.12.2026. (Damir 18:34/18:39): i zasebna probna kopija istog demoa s obavijestima/zvukom za Zadatke
const DEMO_ULOGE_PATHS = ["flota-demo-15e5a17772d8029e", "flota-demo-15e5a17772d8029eobavijesti"];
const onDemoUlogePath = () => location.pathname.split("/").some((x) => DEMO_ULOGE_PATHS.includes(x));
const DEMO_ULOGE = { uprava: "dhl.demo.admin", voditelj: "dhl.demo.voditelj", vozac: "dhl.demo.vozac" };
function demoAccounts() {
  const d = globalThis.FLOTA_DEMO_ULOGE;
  if (!d || typeof d !== "object") return null;
  if (!onDemoUlogePath()) return null;
  const ok = (x, u) => x && x.username === u && typeof x.password === "string" && x.password.length > 0;
  return Object.keys(DEMO_ULOGE).every((k) => ok(d[k], DEMO_ULOGE[k])) ? d : null;
}
function demoButtons() {
  const b = (k, cls, ic, t, sub) => '<button type="button" class="btn ' + cls + ' btn-block demo-btn" data-demo="' + k + '">' + icon(ic, "icon-md") + '<span><b>' + t + '</b><small>' + sub + '</small></span></button>';
  return '<div class="demo-login" id="demo-login"><p class="demo-login-note">Demo za prezentaciju · odaberite ulogu</p>' +
    b("uprava", "btn-primary", "shield-check", "Uprava", "Vidi sve poslovnice, vozila i rokove") +
    b("voditelj", "", "building-2", "Voditelj", "Voditelj poslovnice Zagreb Jankomir") +
    b("vozac", "demo-btn-driver", "user-round", "Vozač", "Prikaz vozača na mobitelu") +
    '<div class="login-err demo-err" role="alert"></div>' +
    '<div class="demo-pin"><p class="demo-login-note">Vozač s PIN-om</p><div class="demo-pin-row"><input class="input" id="demo-pin" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="PIN vozača" aria-label="PIN vozača"></div>' +
    '<button type="button" class="btn btn-block demo-pin-btn" id="demo-pin-go">' + icon("user-round") + ' Uđi s PIN-om</button><div class="login-err demo-pin-err" role="alert"></div></div>' +
    '<button type="button" class="btn btn-secondary btn-block demo-reset" id="demo-reset">' + icon("log-out") + ' Odjava / promijeni ulogu</button></div>';
}
/* ---------- Prijava, poslovnice, sinkronizacija ---------- */
function renderLogin(err = "") {
  closeAllModals(); // FLT-021: odjava zatvara skočnu obavijest
  noticePending = false; shownNotice = null; // FLT-021: odjava oslobađa stanje skočnog prozora za sljedeću prijavu
  laterNotices.clear(); // FLT-021: „Kasnije” vrijedi samo za tu prijavu; nakon nove prijave nepregledane se opet prikažu
  const root = document.getElementById("root");
  const act = location.hash.startsWith("#/aktivacija");
  const demo = !act && demoAccounts() !== null;
  document.title = (act ? "Nova tvrtka" : "Prijava") + " · DH-Logix Flota";
  const f = (id, label, type = "text", extra = "") => '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label><input class="input" id="' + id + '" type="' + type + '" ' + extra + '></div>';
  root.innerHTML = '<div class="login-wrap"><div class="card login-card">' +
    '<div class="login-brand"><div class="sidebar-brand-logo">' + icon("truck", "icon-lg") + '</div><div><div class="sidebar-brand-title">DH-Logix Flota</div><div class="sidebar-brand-subtitle">' + (act ? "Prva prijava nove tvrtke" : "Prijava u vozni park") + '</div></div></div>' +
    (act ? '<form id="act-form" autocomplete="off">' + f("ac-code", "Pozivni kod (dobivate od DH-Logixa)") + f("ac-company", "Naziv tvrtke") + f("ac-city", "Grad") + f("ac-name", "Vaše ime i prezime") + f("ac-user", "Korisničko ime", "text", 'autocapitalize="none" autocomplete="username"') + f("ac-pass", "Lozinka (najmanje 8 znakova)", "password", 'autocomplete="new-password"') +
      '<div class="login-err" role="alert">' + esc(err) + '</div><button class="btn btn-primary btn-large btn-block" type="submit">' + icon("check") + ' Otvori tvrtku</button><p class="muted login-alt"><a href="#/">Natrag na prijavu</a></p></form>'
    : demo ? demoButtons()
    : '<form id="login-form">' + f("li-user", "Korisničko ime", "text", 'autocapitalize="none" autocomplete="username" spellcheck="false"') + f("li-pass", "Lozinka", "password", 'autocomplete="current-password"') +
      '<div class="login-err" role="alert">' + esc(err) + '</div><button class="btn ' + (demo ? "btn-secondary" : "btn-primary") + ' btn-large btn-block" type="submit">' + icon("log-out") + ' Prijava</button><p class="muted login-alt">Prijavu otvara administrator vaše tvrtke. Nova tvrtka? <a href="#/aktivacija">Upišite pozivni kod</a></p></form>' +
      "") +
    '</div><div class="app-footer" style="text-align:center">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana. · ' + esc(APP_VERSION) + '</div></div>';
  const lf = document.getElementById("login-form");
  if (lf) lf.addEventListener("submit", async (e) => {
    e.preventDefault(); const btn = lf.querySelector("button"); btn.disabled = true;
    try { const ses = await db.signIn(document.getElementById("li-user").value, document.getElementById("li-pass").value); await boot(ses); }
    catch (er) { renderLogin(er.message); }
  });
  document.getElementById("demo-reset")?.addEventListener("click", async () => {
    try { await db.signOut(); } catch { /* već odjavljen */ }
    location.hash = "#/"; renderLogin();
  });
  const pinGo = async () => {
    const inp = document.getElementById("demo-pin"); const errEl = document.querySelector(".demo-pin-err"); const btn = document.getElementById("demo-pin-go");
    const pin = String(inp?.value || "").replace(/\s+/g, "");
    if (errEl) errEl.textContent = "";
    if (!/^\d{6}$/.test(pin)) { if (errEl) errEl.textContent = "Upiši 6 znamenki PIN-a."; return; }
    const acc = demoAccounts()?.vozac; if (!acc) return;
    btn.disabled = true;
    try {
      const ses = await db.signIn(acc.username, acc.password);
      const c = db.client();
      const { data: me } = await c.from("flota_members").select("company_id, role").eq("user_id", ses.user.id).maybeSingle();
      const { data: comp } = me ? await c.from("flota_companies").select("settings").eq("id", me.company_id).maybeSingle() : { data: null };
      const dp = comp?.settings?.demoPin;
      if (!me || me.role !== "vozac" || me.company_id !== "cc47f937-5609-4764-8c8b-ff61f02deda5" || !dp || String(dp.pin) !== pin) {
        await db.signOut();
        btn.disabled = false; if (errEl) errEl.textContent = "PIN nije ispravan ili više ne vrijedi.";
        if (inp) inp.value = "";
        return;
      }
      await boot(ses);
    } catch (er) { btn.disabled = false; if (errEl) errEl.textContent = er.message || "Prijava nije uspjela."; }
  };
  document.getElementById("demo-pin-go")?.addEventListener("click", pinGo);
  document.getElementById("demo-pin")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); pinGo(); } });
  root.querySelectorAll(".demo-btn").forEach((b) => b.addEventListener("click", async () => {
    const acc = demoAccounts()?.[b.dataset.demo]; if (!acc) return;
    root.querySelectorAll(".demo-btn").forEach((x) => { x.disabled = true; });
    try { const ses = await db.signIn(acc.username, acc.password); await boot(ses); }
    catch (er) { root.querySelectorAll(".demo-btn").forEach((x) => { x.disabled = false; }); const e2 = root.querySelector(".demo-err"); if (e2) e2.textContent = er.message || "Prijava nije uspjela."; }
  }));
  const af = document.getElementById("act-form");
  if (af) af.addEventListener("submit", async (e) => {
    e.preventDefault(); const v = (id) => document.getElementById(id).value; const btn = af.querySelector("button"); btn.disabled = true;
    try {
      await db.usersFn({ action: "bootstrap", token: v("ac-code").trim(), companyName: v("ac-company"), city: v("ac-city"), name: v("ac-name"), username: v("ac-user"), password: v("ac-pass") });
      const ses = await db.signIn(v("ac-user"), v("ac-pass")); location.hash = "#/postavke"; await boot(ses);
    } catch (er) { renderLogin(er.message); }
  });
}

function applyBrand() {
  const st = store.tenant.settings || {};
  const acc = /^#[0-9a-f]{6}$/i.test(st.accent || "") ? st.accent : "";
  let el = document.getElementById("brand-style");
  if (!el) { el = document.createElement("style"); el.id = "brand-style"; document.head.appendChild(el); }
  if (!acc) { el.textContent = ""; return; }
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(acc.slice(i, i + 2), 16));
  const mix = (k) => "#" + [r, g, b].map((c) => Math.round(c + (255 - c) * k).toString(16).padStart(2, "0")).join("");
  el.textContent = ":root{--primary:" + acc + ";--primary-hover:" + mix(.18) + ";--primary-pressed:" + acc + ";--btn-primary-bg:" + acc + ";--btn-primary-hover:" + mix(.18) + ";--btn-primary-pressed:" + acc +
    ";--primary-soft:rgba(" + r + "," + g + "," + b + ",.14);--primary-border:rgba(" + r + "," + g + "," + b + ",.42);--sidebar-active-indicator:" + acc + ";--sidebar-hover-bg:rgba(" + r + "," + g + "," + b + ",.08);--text-accent:" + mix(.45) + "}";
}
function brandLogo() {
  const logo = store.tenant.settings?.logo;
  return logo && /^data:image\/(png|jpeg|webp);base64,/.test(logo) ? '<div class="sidebar-brand-logo brand-img"><img src="' + logo + '" alt=""></div>' : '<div class="sidebar-brand-logo">' + icon("truck", "icon-lg") + '</div>';
}
function topBanner() {
  const s = statusFor(store.tenant); const t = statusText(s);
  const show = s.state === "grace" || s.state === "expired" || (store.role === "admin" && (s.state === "trial" || s.state === "expiring"));
  return show ? '<div class="demo-banner lic-' + t.tone + '"><a href="#/postavke">' + esc(t.text) + '</a></div>' : "";
}
function branchSelect(role) {
  if (role !== "admin") return "";
  const bs = ctx.branches(); if (!bs.length) return "";
  const cur = store.branchFilter;
  return '<select class="select branch-pick" data-input="branch-filter" aria-label="Poslovnica">' + '<option value="">Sve poslovnice</option>' + bs.map((b) => '<option value="' + esc(b.id) + '"' + (b.id === cur ? " selected" : "") + ">" + esc(b.name) + "</option>").join("") + "</select>";
}
function syncChip() { return '<span id="sync-slot">' + syncChipInner() + "</span>"; }
function refreshChip() { const el = document.getElementById("sync-slot"); if (el) el.innerHTML = syncChipInner(); }
function syncChipInner() {
  const n = store.pending; const off = !navigator.onLine;
  if (!n && !off) return "";
  return '<span class="sync-chip ' + (off ? "off" : "") + '" title="' + (off ? "Nema veze — izmjene se spremaju na uređaju" : "Šaljem izmjene") + '">' + icon(off ? "wifi-off" : "cloud") + (n ? " " + n : "") + "</span>";
}
const photoCache = new Map();
function hydratePhotos() {
  document.querySelectorAll("img[data-receipt]").forEach(async (img) => {
    const p = img.dataset.receipt; if (!p || img.dataset.done) return; img.dataset.done = "1";
    try { const u = photoCache.get(p) || await db.receiptUrl(p); photoCache.set(p, u); img.src = u; img.style.cursor = "zoom-in"; img.addEventListener("click", (e) => { e.stopPropagation(); showPhoto(u, "Račun"); }); }
    catch { img.alt = "Fotografija nije dostupna bez veze"; }
  });
}

let syncTimer = null, lastSig = "";
/* Otvoren obrazac ili skočni prozor koji nije obavijest (popup): tada se prikaz ne osvježava ispod korisnika.
   Skočna obavijest (.popup) ne blokira: novi kvar mora biti vidljiv (oznaka, popis) i dok je prethodna obavijest otvorena. */
function formBusy() {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return true;
  return [...document.querySelectorAll(".modal-overlay.show")].some((o) => !o.querySelector(".modal.popup"));
}
let loadCtl = null;
ctx.on("task-notice-open", (el) => {
  const item = currentTaskNotices().find((n) => n.id === el.dataset.id);
  if (!item) return;
  const { companyId, userId } = store.meta;
  markTaskNoticeRead(taskReadStorage(), companyId, userId, item.key);
  taskFocusHash = "";
  ctx.nav(item.route + "/" + encodeURIComponent(item.id));
});
window.addEventListener("storage", (e) => {
  if (!store.ready || formBusy()) return;
  const { companyId, userId } = store.meta;
  if (e.key === taskReadKey(companyId, userId)) render();
});
ctx.on("branch-filter", (el) => { store.setBranchFilter(el.value); render(); });
ctx.on("logout", () => confirmBox({ title: "Odjaviti se?", text: store.pending ? "Na ovom uređaju čeka " + store.pending + " neposlanih izmjena. Pošalji ih prije odjave (treba veza)." : (demoAccounts() ? "Vratit ćete se na odabir uloge." : "Za ponovnu prijavu trebat će korisničko ime i lozinka."), okLabel: demoAccounts() ? "Odjava / promijeni ulogu" : "Odjava", danger: true, onOk: async () => {
  if (store.pending) { await db.flush(store.meta.companyId); if (store.pending) { toast("Izmjene još nisu poslane. Spoji se na internet pa probaj ponovno."); return; } }
  stopLive();
  noticeTracker.reset();
  const uid = store.meta?.userId; loadCtl?.abort(); loadCtl = null; await db.signOut(); if (uid) store.forget(uid); store.clear(); lastSig = ""; clearInterval(syncTimer); syncTimer = null; location.hash = "#/"; render();
} }));

/* ---------- Učitavanje i sinkronizacija ---------- */
const sigOf = (rows) => taskNoticeSignature(rows.records) + "|" + JSON.stringify(rows.records.filter((r) => r.collection === "obavijesti" && isFaultNotice(r.data)).map((r) => [r.id, r.data.read, r.updated_at]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))) + "|" + rows.records.length + "|" + rows.vehicles.length + "|" + rows.members.length + "|" + rows.branches.length + "|" + [rows.company.updated_at, ...rows.records.slice(0, 1).map((r) => r.updated_at), ...rows.vehicles.map((v) => v.updated_at).sort().slice(-1)].join("|");
async function pull(userId) {
  const ctl = loadCtl;
  const rows = await db.fetchAll(userId, ctl?.signal);
  if (!rows || ctl !== loadCtl) return false; // odjava usred učitavanja: ne vraćaj podatke
  const sig = sigOf(rows);
  if (sig !== lastSig) { lastSig = sig; store.init(rows, rows.me); return true; }
  return false;
}
async function sync({ quiet = true } = {}) {
  if (!store.ready || !navigator.onLine) { refreshChip(); return; }
  const m = store.meta;
  const ctl = loadCtl;
  const sent = await db.flush(m.companyId, () => toast("Izmjena nije spremljena u oblak: nemate ovlasti."));
  if (ctl !== loadCtl || !store.ready) { refreshChip(); return; }
  refreshChip();
  if (formBusy()) return;
  try { if ((await pull(m.userId)) || sent) render(); } catch (e) { console.warn("Osvježavanje nije uspjelo", e?.message || e); }
}
async function boot(ses) {
  noticeSession++;
  laterNotices.clear(); // FLT-021: nova prijava = novi prikaz; nepregledane obavijesti se opet pokažu
  const uid = ses.user.id;
  loadCtl?.abort(); loadCtl = new AbortController();
  const cached = store.cached(uid);
  if (cached) { store.init(cached.rows, cached.me); lastSig = sigOf(cached.rows); render(); }
  const ctl = loadCtl;
  try { await pull(uid); }
  catch (e) {
    if (ctl !== loadCtl) return; // odjava usred prve prijave
    if (e.noMember) { await db.signOut(); store.forget(uid); store.clear(); return renderLogin(e.message); }
    if (!cached) return renderLogin(navigator.onLine ? "Podaci se ne mogu učitati. Pokušaj ponovno." : "Nema veze s internetom. Prva prijava treba vezu.");
  }
  render();
  sync();
  refreshLicence(store.tenant.licenceCode).then(() => render()).catch(() => {});
  clearInterval(syncTimer); syncTimer = setInterval(() => sync(), SYNC_MS);
  startLive();
}

/* ---------- Uživo: novi kvar / šteta / primopredaja stiže u ured odmah (Supabase Realtime) ----------
   Pretplata na flota_records svoje tvrtke; poslužitelj šalje samo retke koje korisnik smije čitati (RLS). Na događaj se podaci
   ponovno učitaju (kao kod redovnog osvježavanja) i prikaže se skočna obavijest + kratki zvuk + obavijest preglednika (ako je dopuštena).
   Ako pretplata padne, rezerva je češće osvježavanje (svakih LIVE_FALLBACK_MS umjesto 45 s). */
const SYNC_MS = 45000, LIVE_FALLBACK_MS = 10000;
let liveStop = null, liveOk = false, liveTimer = null, livePending = false;
export const liveState = () => ({ subscribed: liveOk, active: !!liveStop });
function stopLive() { liveStop?.(); liveStop = null; liveOk = false; clearTimeout(liveTimer); liveTimer = null; clearInterval(fallbackTimer); fallbackTimer = null; }
let fallbackTimer = null;
function startLive() {
  stopLive();
  if (!store.ready) return;
  const cid = store.meta.companyId;
  // dok pretplata nije potvrđena (ili je pala), rezerva: osvježavanje svakih LIVE_FALLBACK_MS
  fallbackTimer = setInterval(() => sync(), LIVE_FALLBACK_MS);
  let stopped = false;
  const stop = db.watchRecords(cid, () => liveSoon(), (ok) => {
    const was = liveOk; liveOk = ok;
    // status može stići i sinkrono (prije nego je liveStop postavljen), zato vlastita zastavica
    if (ok) { clearInterval(fallbackTimer); fallbackTimer = null; }
    else if (!stopped && !fallbackTimer) fallbackTimer = setInterval(() => sync(), LIVE_FALLBACK_MS);
    if (ok && !was) liveSoon(); // nakon (ponovnog) spajanja provjeri što je stiglo dok veza nije radila
  });
  liveStop = () => { stopped = true; stop(); };
  if (liveOk) { clearInterval(fallbackTimer); fallbackTimer = null; }
}
function liveSoon() { clearTimeout(liveTimer); liveTimer = setTimeout(livePull, 300); }
async function livePull() {
  if (!store.ready || !navigator.onLine) return;
  if (livePending) return;
  livePending = true;
  try {
    const before = new Set(store.raw("obavijesti").map((n) => n.id));
    const m = store.meta; const ctl = loadCtl;
    const rows = await db.fetchAll(m.userId, ctl?.signal);
    if (!rows || ctl !== loadCtl || !store.ready) return;
    const sig = sigOf(rows);
    if (sig === lastSig) return;
    if (formBusy()) { clearTimeout(liveTimer); liveTimer = setTimeout(livePull, 1500); return; }
    lastSig = sig; store.init(rows, rows.me);
    const fresh = store.role === "admin" ? store.raw("obavijesti").filter((n) => !before.has(n.id) && !n.read && n.forRole === "admin") : [];
    render();
    if (fresh.length) announce(fresh);
  } catch (e) { console.warn("Osvježavanje uživo nije uspjelo", e?.message || e); }
  finally { livePending = false; }
}
/* Zvuk obavijesti (bez datoteke); preglednik ga dopušta tek nakon prvog klika/dodira na stranici.
   P1-2: hitan kvar ima zaseban, upadljiviji zvuk (tri kratka tona, dvaput); prekidač zvuka pamti se po uređaju (localStorage). */
const SOUND_KEY = "dh-logix-flota.zvuk";
export function soundOn() { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } }
function setSound(on) { try { localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* bez pohrane */ } }
const noticeAudio = createNoticeAudio(() => window.AudioContext || window.webkitAudioContext, soundOn);
const noticeTracker = createNoticeTracker();
const isUrgent = (n) => n.tone === "danger" && isFaultNotice(n);
function syncNoticeAudio(taskPending) {
  const { companyId, userId } = store.meta;
  const events = taskPending.map((n) => ({ key: "task:" + n.key, kind: "task" }));
  if (store.role === "admin") { // demo/flt-ciak: bez PER-142 prava (canDo/preview); Uprava i voditelj (RLS: voditelj vidi samo svoje)
    for (const r of store.faultNotices) if (!r.data.read && r.data.by !== userId) {
      events.push({ key: "fault:" + r.id, kind: isUrgent(r.data) ? "urgent" : "normal" });
    }
  }
  const fresh = noticeTracker.take(JSON.stringify([companyId, userId]), events);
  if (!fresh.length || document.visibilityState === "hidden") return;
  noticeAudio.play(fresh.find((e) => e.kind === "urgent")?.kind || fresh[0].kind);
}
function announce(list) {
  const n = list.find(isUrgent) || list[0];
  if (!list.some(isFaultNotice)) noticeAudio.play("normal"); // kvar već ima zvuk iz potvrđenog prikaza
  try { if ("Notification" in window && Notification.permission === "granted") { const x = new Notification(n.title || "DH-Logix Flota", { body: (n.text || "") + (list.length > 1 ? ` (+${list.length - 1})` : ""), tag: "flota-" + n.id, icon: "icons/icon-192.png" }); x.onclick = () => { window.focus(); if (n.href) ctx.nav(n.href); x.close(); }; } } catch { /* obavijest preglednika nije dostupna */ }
}
window.addEventListener("online", () => sync());
window.addEventListener("offline", () => refreshChip());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
ctx.sync = (o) => sync(o);
ctx.flushSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(async () => {
  if (!store.ready || !store.pending || !navigator.onLine) return;
  await db.flush(store.meta.companyId, () => toast("Izmjena nije spremljena u oblak: nemate ovlasti."));
  refreshChip();
  if (!formBusy()) render();
}, 400); }; })();


// demo/flt-ciak (Pero): zvuk se otključa i prvim dodirom/klikom bilo gdje u Floti (iOS dopušta resume() samo unutar korisničke radnje).
// Bez toga Uprava na računalu nakon svakog učitavanja ne bi čula novi kvar dok ponovno ne dodirne zvučnik (prije 4b7d1db zvuk je radio odmah).
// Dodir na sam zvučnik ide kroz handlers.zvuk. Ne iscrtava se cijela stranica (klik ne smije izgubiti cilj); osvježi se samo gumb.
function primeOnGesture(e) {
  if (!soundOn() || noticeAudio.ready() || e.target?.closest?.('[data-act="zvuk"]')) return;
  noticeAudio.prime().then((ok) => {
    const b = ok && document.querySelector('[data-act="zvuk"]'); if (!b) return;
    b.setAttribute("aria-pressed", "true"); b.setAttribute("aria-label", "Isključi zvuk obavijesti"); b.setAttribute("title", "Isključi zvuk obavijesti"); b.innerHTML = icon("volume-2", "icon-md");
  });
}
for (const ev of ["pointerdown", "touchend", "keydown"]) document.addEventListener(ev, primeOnGesture, { capture: true, passive: true });
handlers.zvuk = async () => {
  if (soundOn() && noticeAudio.ready()) { setSound(false); render(); toast("Zvuk obavijesti isključen"); return; }
  setSound(true);
  const started = await noticeAudio.prime();
  const audible = started && noticeAudio.play("test");
  render();
  toast(audible ? "Zvuk uključen. Čuješ li probni ton?" : "Zvuk nije pokrenut. Ostani u Floti i ponovno dodirni zvučnik.");
};
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-act]");
  if (a && handlers[a.dataset.act]) { e.preventDefault(); handlers[a.dataset.act](a, e); }
  const g = e.target.closest("[data-go]");
  if (g) { e.preventDefault(); ctx.nav(g.dataset.go); }
});
document.addEventListener("change", (e) => { const a = e.target.closest("[data-change]"); if (a && handlers[a.dataset.change]) handlers[a.dataset.change](a, e); });
document.addEventListener("input", (e) => { const a = e.target.closest("[data-input]"); if (a && handlers[a.dataset.input]) handlers[a.dataset.input](a, e); });
window.addEventListener("hashchange", render);

export async function start() {
  store.onChange(() => { alertCache = null; if (store.ready) { refreshChip(); if (store.pending) ctx.flushSoon(); } });
  initGalleries(ctx);
  for (const m of MODULES) m.init?.(ctx);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  let ses = null;
  try { ses = await db.session(); } catch (e) { console.warn(e); }
  if (!ses) return render();
  await boot(ses);
}

