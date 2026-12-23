/* Jezgra DH-Logix Flote: registar modula, usmjeravanje, upozorenja, školjka (sidebar/topbar/donja navigacija).
   Modul se dodaje ili izbacuje samo u modules/index.js — jezgra ne poznaje pojedine module. */
import { store } from "./store.js";
import { normalizeCountryCode, defaultCurrencyForBranch, defaultCurrencyForCountry } from "./valute.js";
import * as db from "./db.js";
import { refreshLicence, statusFor, statusText } from "./licence.js";
import { APP_VERSION } from "./config.js";
import { esc, icon, fmtNum, fmtDate, rng, todayISO, daysUntil, fromISO, iso, addDays, plateHtml, fmtMeterShort, matchHr, costSearchText } from "./util.js";
import { fmtMoney } from "./valute.js";
import { MODULES } from "./modules/index.js";
import { taskNotices, taskNoticeSignature, taskReadKey, readTaskNotices, markTaskNoticeRead } from "./task-notices.js";
import { createNoticeAudio, createNoticeTracker, isFaultNotice } from "./notice-audio.js";
import { popup, closeAllModals, initGalleries, toast, confirmBox, showPhoto, modal } from "./ui.js";
import { closeExpandedMapIfOpen } from "./karta-modal.js";
import { animationsPrefOn, setAnimationsPref, initAnimationPrefs, notifyOutboxSynced , animationsEnabled } from "./animacije.js";
import { getLang, setLang, initLangPref, t as i18nT, LANG_LABELS, SUPPORTED_LANGS } from "./i18n.js";
import { flushPendingAccepts } from "./modules/danas.js";

const handlers = {};
let alertCache = null;
const ctx = {
  store, MODULES, esc, icon,
  on(name, fn) { handlers[name] = fn; },
  nav(route) { if (location.hash === "#/" + route) render(); else location.hash = "#/" + route; },
  rerender: () => render(),
  enabled: (id) => moduleOn(id),
  /** PER-142: smije li prijavljeni (ili pregledani) voditelj radnju u modulu; Uprava i vozač uvijek true (vozač ima svoja pravila). */
  canDo: (mod, action) => canDo(mod, action),
  moduleOfColl: (c, rec) => moduleOfColl(c, rec),
  get warnDays() { return store.tenant.settings?.warnDays ?? 30; },
  /** Km prije sljedećeg servisa kad se javlja upozorenje (Postavke › Vozni park); zadano 1500 km. */
  get serviceWarnKm() { const n = +store.tenant.settings?.serviceWarnKm; return Number.isFinite(n) && n >= 0 && store.tenant.settings?.serviceWarnKm !== null && store.tenant.settings?.serviceWarnKm !== "" ? n : 1500; },
  /** Vozila koja vozi prijavljeni vozač (stalno zadužena njemu). */
  myVehicles() { return this.vehicles().filter((v) => v.driverId === store.user.id); },
  vehicles: () => store.col("vozila"),
  allVehicles: () => store.raw("vozila"),
  /** Vrste vozila po tvrtki (Postavke › Vozni park); zadano Dostavno, Teretno, Osobno. */
  vehicleTypes() { const t = store.tenant.settings?.vehicleTypes; const base = Array.isArray(t) && t.length ? t : ["Osobno", "Kombi", "Dostavno", "Kamion", "Teretno", "Viljuškar", "Radni stroj"]; return base.includes("Viljuškar") ? base : [...base, "Viljuškar", "Radni stroj"]; },
  branches: () => store.raw("poslovnice").slice().sort((a, b) => { const rank = (k) => k === "uprava" ? 0 : k === "skladiste" ? 1 : 2; return rank(a.kind) - rank(b.kind) || (a.sort || 0) - (b.sort || 0) || (a.name || "").localeCompare(b.name || "", "hr"); }),
  branchName(id) { return store.raw("poslovnice").find((b) => b.id === id)?.name || "—"; },
  branchOf(id) { return store.raw("poslovnice").find((b) => b.id === id) || null; },
  branchCountry(id) { const b = this.branchOf(id); return normalizeCountryCode(b?.country || b?.drzava || "HR"); },
  defaultCurrency(vehicleId) { const v = this.vehicle(vehicleId) || store.raw("vozila").find((x) => x.id === vehicleId); const br = v ? this.branchOf(v.branchId) : null; return br ? defaultCurrencyForBranch(br) : defaultCurrencyForCountry(store.tenant?.settings?.country || "HR"); },
  get lang() { let fb = "hr"; try { fb = store.tenant?.settings?.lang || "hr"; } catch { /* prije inita */ } return getLang({ fallback: fb }); },
  t(key, vars) { return i18nT(key, vars, this.lang); },
  setLang(code) { return setLang(code); },
  langOptions: () => SUPPORTED_LANGS.map((k) => [k, LANG_LABELS[k] || k]),
  branchOptions(empty = "— bez poslovnice —") { return [["", empty], ...this.branches().map((b) => [b.id, b.name])]; },
  // P1-3: voditelj bira samo svoje poslovnice (bez „bez poslovnice” i bez tuđih)
  branchChoices() { return store.isVoditelj ? this.branches().filter((b) => store.myBranches.includes(b.id)).map((b) => [b.id, b.name]) : this.branchOptions(); },
  vehicle: (id) => store.col("vozila").find((v) => v.id === id),
  vehicleLabel(id) { const v = this.vehicle(id); return v ? v.plate : "—"; },
  vehicleFull(id) { const v = this.vehicle(id); return v ? `${v.plate} · ${v.make} ${v.model}` : "—"; },
  userName(id) { return store.tenant.users.find((u) => u.id === id)?.name || "—"; },
  myVehicle() { return this.vehicles().find((v) => v.driverId === store.user.id); },
  drivers: () => {
    const bf = store.branchFilter, cf = store.countryFilter;
    const allowed = bf ? new Set([bf]) : cf ? new Set(store.raw("poslovnice").filter((b) => normalizeCountryCode(b.country || b.drzava || "HR") === cf).map((b) => b.id)) : null;
    return store.tenant.users.filter((u) => u.role === "driver" && u.active !== false && (!allowed || allowed.has(u.branchId)));
  },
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

/* ---------- PER-142: prava voditelja po modulu i radnji ---------- */
/** Moduli na koje se odnose prava voditelja (isti popis kao flota_private.right_modules u bazi). */
export const RIGHT_MODULES = ["vozila", "poslovnice", "rokovi", "servisi", "gume", "dokumenti", "nalozi", "rezervacije", "primopredaja", "kilometraza",
  "troskovi", "potrosnja", "kazne", "stete", "kvarovi", "upozorenja", "vozaci-rokovi", "servis-veza", "uvoz", "poruke", "zahtjevi"];
/** Moduli s potvrdom unosa vozača (radnja „odobravanje”). */
export const APPROVAL_MODULES = ["kilometraza", "troskovi", "nalozi", "kvarovi", "stete", "primopredaja", "zahtjevi"];
export const ACTIONS = ["pregled", "unos", "izmjena", "odobravanje"];
const COLL_MODULE = { km: "kilometraza", primopredaje: "primopredaja", vozacRokovi: "vozaci-rokovi", servisNalozi: "servis-veza", vozila: "vozila", poslovnice: "poslovnice" };
export function moduleOfColl(c, rec) {
  if (c === "obavijesti") { const r = String(rec?.href || "").split("/")[0]; return r === "km" ? "kilometraza" : RIGHT_MODULES.includes(r) ? r : null; }
  const m = COLL_MODULE[c] || c; return RIGHT_MODULES.includes(m) ? m : null;
}
/** Zadana prava (rights = null): sve kao do sada, bez Poslovnica i Uvoza. */
export const defaultRights = () => Object.fromEntries(RIGHT_MODULES.filter((m) => m !== "poslovnice" && m !== "uvoz").map((m) => [m, APPROVAL_MODULES.includes(m) ? ACTIONS : ACTIONS.slice(0, 3)]));
/** Čija prava vrijede: prijavljeni voditelj ili voditelj kojeg Uprava upravo „gleda kao korisnik”; inače nitko (bez ograničenja). */
function rightsSubject() { if (!store.ready) return null; return store.preview || (store.isStaff ? store.user : null); }
export function canDo(mod, action) {
  const u = rightsSubject(); if (!u || !mod || !RIGHT_MODULES.includes(mod)) return true;
  const r = u.rights ?? defaultRights();
  return (r[mod] || []).includes(action);
}
store.guard = (name, op, rec) => {
  if (!rightsSubject() || name === "obavijesti") return true;
  const mod = moduleOfColl(name, rec); const act = op === "ins" ? "unos" : "izmjena";
  if (canDo(mod, act)) return true;
  toast(op === "ins" ? "Nemaš pravo unosa u ovom modulu." : "Nemaš pravo izmjene u ovom modulu.");
  return false;
};

export function moduleOn(id) {
  const m = MODULES.find((x) => x.id === id);
  if (!m) return false;
  if (RIGHT_MODULES.includes(id) && !canDo(id, "pregled")) return false; // PER-142: isključen modul nestaje iz izbornika, pregleda i upozorenja
  if (m.core) return true;
  return !(store.tenant.disabledModules || []).includes(id);
}
export const activeModules = () => MODULES.filter((m) => moduleOn(m.id));

/* ---------- Usmjeravanje i navigacija ---------- */
/** Skupine u izborniku administratora (stranica bez skupine ide na vrh). */
export const GROUPS = [["", ""], ["vozni-park", "Vozni park"], ["voznje", "Vožnje"], ["troskovi", "Troškovi"], ["dogadjaji", "Događaji"], ["sustav", "Sustav"]];
const groupIdx = (g) => Math.max(0, GROUPS.findIndex(([id]) => id === (g || "")));
function allPages() { return activeModules().flatMap((m) => (m.pages || []).map((p) => ({ ...p, module: m.id, group: p.group ?? m.group ?? "" }))); }
// P1-3 → PER-142: Poslovnice i Uvoz voditelj vidi samo ako mu ih Uprava dodijeli (zadano ne); to sada radi moduleOn/canDo.
// Stranice samo za Upravu (upravaOnly, npr. Prava pristupa) ne vidi voditelj ni Uprava dok „gleda kao korisnik”.
function pagesFor(role) { return allPages().filter((p) => p.roles.includes(role) && !(p.upravaOnly && (!store.isUprava || store.preview)) && (!p.visible || p.visible(ctx)) && (p.route !== "pin-vozac" || (store.isUprava && location.pathname.split("/").includes(DEMO_ULOGE_PATH)))); }
function parseHash() {
  const [, route = "", param = ""] = location.hash.split("/");
  return { route: decodeURIComponent(route), param: decodeURIComponent(param) };
}
const SIMPLE_NAV = true;
export const MOBILE_OFFICE_MAIN = ["danas", "vozila", "zadaci", "troskovi"];
const SIMPLE_OFFICE = [
  ["danas", "Pregled", "layout-dashboard"],
  ["poslovnice", "Poslovnice", "building-2"],
  ["vozila", "Vozila", "truck"],
  ["rokovi-vozaca", "Vozači", "users"],
  ["rezervacije", "Kalendar", "calendar-days"],
  ["zadaci", "Zadaci", "clipboard-list"],
  ["troskovi", "Gorivo", "fuel"],
  ["nalozi", "Putni nalozi", "route"],
];
const SIMPLE_OFFICE_BOTTOM = [
  ["postavke", "Postavke", "settings"],
];
const SIMPLE_DRIVER = [
  ["vozac-pocetna", "Početna", "layout-dashboard"],
  ["moji-zadaci", "Zadaci", "clipboard-list"],
  ["moje-vozilo", "Vozilo", "truck"],
  ["moje-poruke", "Poruke", "users"],
];
const DEFAULT_ROUTE = { admin: "danas", driver: "vozac-pocetna" };

// Korak 1: svijetla tema (#f4f6fa) + tamna tema (#0b1020) + opcija „Veći tekst” (pamti se u localStorage)
const THEME_KEY = "dh-logix-flota.tema";
const TEXT_SIZE_KEY = "dh-logix-flota.veci-tekst";
const SIDEBAR_KEY = "dh-logix-flota.sazmi";
const themeLight = () => { try { return localStorage.getItem(THEME_KEY) !== "tamna"; } catch { return true; } };
const largeText = () => { try { return localStorage.getItem(TEXT_SIZE_KEY) === "1"; } catch { return false; } };
const sidebarCollapsed = () => { try { return localStorage.getItem(SIDEBAR_KEY) === "1"; } catch { return false; } };
function applyTheme() {
  const l = themeLight();
  document.documentElement.dataset.theme = l ? "svijetla" : "tamna";
  document.documentElement.dataset.textSize = largeText() ? "veci" : "normal";
  document.documentElement.dataset.sidebar = sidebarCollapsed() ? "collapsed" : "open";
  initAnimationPrefs(document);
  let _tl = "hr"; try { _tl = store.tenant?.settings?.lang || "hr"; } catch { /* store još nije učitan */ }
  initLangPref({ fallback: _tl, doc: document });
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = l ? "#EEF4FB" : "#080F20";
}
applyTheme();
const NAV_KEY = "dh-logix-flota.nav";
const navOpen = () => { try { return JSON.parse(localStorage.getItem(NAV_KEY) || "{}"); } catch { return {}; } };

/** Izbornik za ulogu: popis stranica, 4 gumba donje navigacije (mobitel) i ostatak u „Više”. */
function navModel(role) {
  // PER-142 (Damir 17:05): jednostavan raspored – ured ima 4 dijela, vozač 3 gumba. Ostale stranice ostaju dostupne iz kartica i poveznica.
  if (SIMPLE_NAV) {
    const all = pagesFor(role);
    const pick = (routes) => routes.map(([r, title, ic]) => { const p = all.find((x) => x.route === r); return p ? { ...p, title, short: title.split(" ")[0], icon: ic || p.icon } : null; }).filter(Boolean);
    if (role === "admin") {
      const mainNav = pick(SIMPLE_OFFICE);
      const bottomNav = pick(SIMPLE_OFFICE_BOTTOM).filter((p) => p.route !== "postavke" || store.isUprava || (!store.preview && store.isOdjel && canDo("poslovnice", "pregled")));
      const mobileMain = mainNav.filter((p) => MOBILE_OFFICE_MAIN.includes(p.route));
      const mobileRest = [...mainNav.filter((p) => !mobileMain.includes(p)), ...bottomNav];
      return { nav: mainNav, bottomNav, main: mobileMain, rest: mobileRest };
    }
    const items = pick(SIMPLE_DRIVER);
    return { nav: items, bottomNav: [], main: items, rest: [] };
  }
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
  if (!store.ready || store.preview) return [];
  const { companyId, userId } = store.meta;
  const role = store.role;
  const route = role === "driver" ? "moji-zadaci" : "zahtjevi";
  if (!pagesFor(role).some((p) => p.route === route)) return [];
  const read = readTaskNotices(taskReadStorage(), companyId, userId);
  return taskNotices(store.taskRows, { companyId, userId, role }).filter((n) => !read.has(n.key));
}
let taskFocusHash = "";
let focusHash = "";
let lastRouteKey = "";
function render() {
  alertCache = null;
  if (!store.ready) { closeExpandedMapIfOpen(); lastRouteKey = ""; focusHash = ""; const bs = document.getElementById("brand-style"); if (bs) bs.textContent = ""; return renderLogin(); }
  applyBrand();
  const root = document.getElementById("root");
  const role = store.role;
  const pages = pagesFor(role);
  let { route, param } = parseHash();
  let page = pages.find((p) => p.route === route);
  if (!page) { page = pages.find((p) => p.route === DEFAULT_ROUTE[role]) || pages[0]; route = page.route; }
  if (role !== "admin" || route !== "danas") closeExpandedMapIfOpen();
  const { nav, bottomNav = [], main, rest } = navModel(role);
  const alertCount = role === "admin" ? ctx.alerts().length : 0;
  const unreadN = store.unread().length;
  const taskPending = currentTaskNotices();
  const taskNewest = taskPending[0];
  const soundReady = soundOn() && noticeAudio.ready();
  const soundAction = soundReady ? "Isključi zvuk obavijesti" : "Uključi i isprobaj zvuk obavijesti";
  const badgeFor = (p) => pageBadge(p) + (["zadaci", "zahtjevi", "moji-zadaci"].includes(p.route) ? taskPending.length : 0);
  const countBadge = (p) => { const n = p.route === "upozorenja" ? alertCount : badgeFor(p); return n ? `<span class="badge-count">${n}</span>` : ""; };
  const isNavActive = (p) => p.route === route
    || (p.route === "danas" && (route === "pregled" || route === "upozorenja" || route === "potvrde"))
    || (p.route === "poslovnice" && route === "poslovnica")
    || (p.route === "vozila" && (route === "vozilo" || route === "gume" || route === "km" || route === "dokumenti" || route === "primopredaja" || route === "stete"))
    || (p.route === "rokovi-vozaca" && (route === "kazne" || route === "pin-vozac"))
    || (p.route === "rezervacije" && (route === "rokovi" || route === "servisi"))
    || (p.route === "zadaci" && (route === "kvarovi" || route === "zahtjevi" || route === "poruke"))
    || (p.route === "troskovi" && (route === "potrosnja-vozila" || route === "izvjestaj-mjesecni" || route === "uvoz" || route === "potrosnja"))
    || (p.route === "postavke" && (route === "prava" || route === "servis-veza"));
  const mobileSet = new Set(main.map((p) => p.route));
  const dockItem = (p) => {
    const cls = ["bn-item", isNavActive(p) ? "on" : "", !mobileSet.has(p.route) ? "bn-desktop-only" : ""].filter(Boolean).join(" ");
    return `<a class="${cls}" href="#/${p.route}"${isNavActive(p) ? ' aria-current="page"' : ""}>${icon(p.icon)}<span>${esc(p.title)}</span>${badgeFor(p) ? `<span class="badge-count">${badgeFor(p)}</span>` : ""}</a>`;
  };
  const dockItems = role === "admin" ? nav : main;
  const bn = dockItems.map(dockItem).join("")
    + (rest.length ? `<button type="button" class="bn-item bn-mobile-only ${rest.some((p) => isNavActive(p)) ? "on" : ""}" data-act="more">${icon("ellipsis")}<span>Više</span></button>` : "");
  const canSettings = bottomNav.some((p) => p.route === "postavke");
  const hr = new Date().getHours();
  const greetWord = hr < 11 ? "Dobro jutro" : hr < 18 ? "Dobar dan" : "Dobra večer";
  const firstName = String(store.user.name || "").trim().split(/\s+/)[0] || "";
  const headingText = ["danas", "pregled", "vozac-pocetna"].includes(route) && firstName ? `${greetWord}, ${firstName}` : page.title;
  const logoSrc = store.tenant.settings?.logo;
  const hasLogo = logoSrc && /^data:image\/(png|jpeg|webp);base64,/.test(logoSrc);
  const isLight = themeLight();

  const pv = store.preview;
  const routeKey = `${route}|${param || ""}`;
  const isNewRoute = routeKey !== lastRouteKey;
  lastRouteKey = routeKey;
  const roCls = role !== "admin" ? "" : ["unos", "izmjena", "odobravanje"].filter((a) => !canDo(page.module, a)).map((a) => " ro-" + a).join("");
  const _act = typeof document !== "undefined" ? document.activeElement : null;
  const _keepInp = _act && _act.tagName === "INPUT" && _act.dataset?.input ? { key: _act.dataset.input, s: _act.selectionStart, e: _act.selectionEnd } : null;
  root.innerHTML = `
  ${pv ? `<div class="preview-bar" role="status">${icon("users")} <span>Pregled kao: <b>${esc(pv.name)}</b> · ${pv.dbRole === "odjel" ? "Odjel flote" : "Voditelj"} · ${esc(pv.dbRole === "odjel" ? "cijela tvrtka" : ((pv.branches || []).map((b) => ctx.branchName(b)).join(", ") || "bez poslovnica"))}. Vidiš izbornik i module kao on; podaci su i dalje tvoji.</span><button class="btn btn-small btn-secondary" data-act="preview-exit">Izađi iz pregleda</button></div>` : ""}
  ${topBanner()}
  <div class="app"><div class="app-shell">
    <main class="main-content">
      <header class="topbar f2-topbar">
        <div class="f2-topbar-left">
          ${hasLogo ? `<div class="f2-brand-logo"><img src="${logoSrc}" alt=""></div>` : ""}
          <div class="f2-topbar-titles">
            <div class="f2-kicker">DH-Logix Flota · ${esc(store.tenant.name)}</div>
            <div class="topbar-title">${esc(headingText)}</div>
          </div>
        </div>
        <div class="f2-topbar-right">
          ${role === "admin" ? `<button type="button" class="cmdk-btn" data-act="cmdk" aria-label="Brza pretraga (Ctrl+K)"><span class="cmdk-left">${icon("search", "icon-sm")}<span class="cmdk-txt">Traži…</span></span><span class="cmdk-kbd">Ctrl+K</span></button>` : ""}
          ${countrySelect(role)}${branchSelect(role)}
          <button type="button" class="f2-theme-toggle" data-act="tema" aria-pressed="${isLight}" aria-label="${isLight ? "Prebaci na tamnu temu" : "Prebaci na svijetlu temu"}" title="${isLight ? "Prebaci na tamnu temu" : "Prebaci na svijetlu temu"}"><span class="f2-theme-seg${isLight ? " on" : ""}">${icon("sun", "icon-sm")}</span><span class="f2-theme-seg${!isLight ? " on" : ""}">${icon("moon", "icon-sm")}</span></button>
          ${syncChip()}
          ${role === "admin" && moduleOn("upozorenja") ? `<a class="icon-button" href="#/upozorenja" aria-label="Upozorenja" title="Upozorenja">${icon("bell", "icon-sm")}${alertCount ? `<span class="dot">${alertCount}</span>` : ""}</a>` : ""}
          <button type="button" class="icon-button" data-act="zvuk" aria-pressed="${soundReady}" aria-label="${soundAction}" title="${soundAction}">${icon(soundReady ? "volume-2" : "volume-x", "icon-sm")}</button>
          ${canSettings ? `<a class="icon-button" href="#/postavke" aria-label="Postavke" title="Postavke">${icon("settings", "icon-sm")}</a>` : ""}
          <button type="button" class="icon-button" data-act="logout" aria-label="${demoAccounts() ? "Odjava / promijeni ulogu" : "Odjava"}" title="${demoAccounts() ? "Odjava / promijeni ulogu" : "Odjava"}">${icon("log-out", "icon-sm")}</button>
        </div>
      </header>
      ${taskNewest && !["vozac-pocetna", "moj-kvar", "moji-km", "moje-gorivo", "moja-voznja"].includes(route) ? `<aside class="task-notice" aria-label="Obavijesti o zadacima">
        <div class="task-notice-copy" role="status"><strong>${esc(taskNewest.title)}${taskPending.length > 1 ? ` <span>· +${taskPending.length - 1}</span>` : ""}</strong><span>${esc(taskNewest.text)}</span></div>
        <button type="button" class="btn btn-secondary btn-small" data-act="task-notice-open" data-id="${esc(taskNewest.id)}">Otvori zadatak</button>
      </aside>` : ""}
      <div class="page${isNewRoute ? " page-enter f2-route-enter" : ""}${roCls}" id="page" data-module="${esc(page.module)}">${safe(() => page.render(ctx, param), page)}</div>
      <footer class="app-footer">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</footer>
    </main>
  </div></div>
  <div class="f2-dock">
    <nav class="bottom-nav f2-dock-pill" aria-label="Glavna navigacija">${bn}</nav>
    ${role === "admin" ? `<button type="button" class="f2-dock-plus" data-act="quick-add" aria-label="Brzo dodaj" title="Brzo dodaj">${icon("plus", "icon-md")}</button>` : ""}
  </div>`;
  const taskPage = route === "zahtjevi" || route === "moji-zadaci";
  if (taskPage && param && taskFocusHash !== location.hash) {
    taskFocusHash = location.hash;
    const target = root.querySelector("[data-task-target]");
    if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: "start" }); }
    else window.scrollTo(0, 0);
  } else if (param && focusHash !== location.hash) {
    taskFocusHash = "";
    const focusEl = [...root.querySelectorAll("[data-focus-id]")].find((el) => el.dataset.focusId === param);
    if (focusEl) {
      focusHash = location.hash;
      focusEl.classList.add("f2-focus-hit");
      focusEl.scrollIntoView({ block: "center" });
    } else if (!_keepInp) window.scrollTo(0, 0);
  } else if (!taskPage || !param) { taskFocusHash = ""; if (!param) focusHash = ""; if (!_keepInp) window.scrollTo(0, 0); }
  if (_keepInp) {
    const _el = root.querySelector(`input[data-input="${_keepInp.key}"]`);
    if (_el) { _el.focus(); try { _el.setSelectionRange(_keepInp.s ?? _el.value.length, _keepInp.e ?? _el.value.length); } catch { /* ok */ } }
  }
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
let noticeShowTimer = null; // FLT-021 (sesija): odgođeni prikaz (350 ms)
let noticeCloseTimer = null; // FLT-021 (sesija): odgođena obrada zatvaranja (300 ms)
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
  const sess = noticeSession; // FLT-021 (sesija): prijava se pamti pri zakazivanju, ne tek pri prikazu
  noticeShowTimer = setTimeout(() => {
    noticeShowTimer = null;
    if (sess !== noticeSession) return; // odjava (i nova prijava) u međuvremenu: stari poziv ne dira stanje nove prijave
    if (!store.ready) { noticePending = false; shownNotice = null; return; } // odjava prije prikaza
    let reviewed = false;
    let pop = null;
    pop = popup({
      icon: n.icon || "triangle-alert", tone: n.tone || "warning", title: n.title, text: n.text,
      actions: [
        { label: "Kasnije", run: () => { laterNotices.add(n.id); } },
        { label: "Pregledano", run: () => { reviewed = true; markReviewed(n); } },
        { label: "Otvori", primary: true, run: () => { reviewed = true; markReviewed(n); if (n.href) ctx.nav(n.href); } },
      ],
      // zatvoreno bez odluke (X, klik izvan) = kao „Kasnije”; zatim prikaži sljedeću nepregledanu
      onClose: () => { noticeCloseTimer = setTimeout(() => {
        noticeCloseTimer = null;
        if (pop?.el?._staleNotice || sess !== noticeSession) return; // FLT-021 (sesija): zatvaranje prozora iz prethodne prijave ne mijenja stanje nove
        shownNotice = null; noticePending = false; if (store.ready && !reviewed && !laterNotices.has(n.id)) laterNotices.add(n.id); if (store.ready) { render(); maybeShowNotice(); }
      }, 300); },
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
ctx.on("preview-exit", () => { store.setPreview(null); ctx.nav("prava"); toast("Pregled završen"); });
ctx.on("nav-group", (el) => {
  const o = navOpen(); const g = el.dataset.g; o[g] = o[g] === false;
  try { localStorage.setItem(NAV_KEY, JSON.stringify(o)); } catch { /* nije bitno */ }
  render();
});
/* Odabir uloge bez lozinke: SAMO demo build na putanji flota-demo-15e5a17772d8029e (Damirov izričit zahtjev 16. 12. 2026. 17:24).
   deploy-prijava.sh uz FLOTA_DEMO_ULOGE=da doda js/demo-uloge.js koji postavi window.FLOTA_DEMO_ULOGE s tri postojeća demo računa
   (dhl.demo.admin = Uprava, dhl.demo.voditelj = Voditelj, dhl.demo.vozac = Vozač). Klik radi pravu prijavu (Supabase sesija) tog korisnika.
   U izvornom (pravom) buildu te datoteke nema, a i izvan te putanje se gumbi ne prikazuju, pa prijava i dalje traži lozinku. */
const DEMO_ULOGE_PATH = "flota-demo-15e5a17772d8029e";
const DEMO_ULOGE = { uprava: "dhl.demo.admin", voditelj: "dhl.demo.voditelj", vozac: "dhl.demo.vozac" };
function demoAccounts() {
  const d = globalThis.FLOTA_DEMO_ULOGE;
  if (!d || typeof d !== "object") return null;
  if (!location.pathname.split("/").includes(DEMO_ULOGE_PATH)) return null;
  const ok = (x, u) => x && x.username === u && typeof x.password === "string" && x.password.length > 0;
  return Object.keys(DEMO_ULOGE).every((k) => ok(d[k], DEMO_ULOGE[k])) ? d : null;
}
function ogledniDemoButtons() {
  return '<div class="demo-login" id="demo-login"><p class="demo-login-note">Demo za prezentaciju · ogledni podaci, bez prijave (ništa se ne šalje u oblak)</p>' +
    '<button type="button" class="btn btn-primary btn-block demo-btn" data-demo="admin">' + icon("shield-check", "icon-md") + '<span><b>Uđi kao admin</b><small>Pregled poslovnica, vozila, rokova</small></span></button>' +
    '<button type="button" class="btn btn-block demo-btn demo-btn-driver" data-demo="driver">' + icon("user-round", "icon-md") + '<span><b>Uđi kao vozač</b><small>Upis kilometara i goriva s računom</small></span></button>' +
    '<div class="login-err demo-err" role="alert"></div></div>';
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
  // FLT-021 (sesija): odjava odmah završava prijavu za skočne obavijesti – otvoreni prozori su iz stare prijave, zakazani pozivi se brišu
  document.querySelectorAll(".modal-overlay .popup").forEach((x) => { x.closest(".modal-overlay")._staleNotice = true; });
  clearTimeout(noticeShowTimer); noticeShowTimer = null; clearTimeout(noticeCloseTimer); noticeCloseTimer = null;
  noticeSession++;
  closeAllModals(); // FLT-021: odjava zatvara skočnu obavijest
  noticePending = false; shownNotice = null; // FLT-021: odjava oslobađa stanje skočnog prozora za sljedeću prijavu
  laterNotices.clear(); // FLT-021: „Kasnije” vrijedi samo za tu prijavu; nakon nove prijave nepregledane se opet prikažu
  const root = document.getElementById("root");
  const ogledni = db.isDemo === true;
  const act = !ogledni && location.hash.startsWith("#/aktivacija");
  const demo = !act && (ogledni || demoAccounts() !== null);
  document.title = (act ? "Nova tvrtka" : "Prijava") + " · DH-Logix Flota";
  const f = (id, label, type = "text", extra = "") => '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label><input class="input" id="' + id + '" type="' + type + '" ' + extra + '></div>';
  root.innerHTML = '<div class="login-wrap"><div class="card login-card">' +
    '<div class="login-brand"><div class="sidebar-brand-logo">' + icon("truck", "icon-lg") + '</div><div><div class="sidebar-brand-title">DH-Logix Flota</div><div class="sidebar-brand-subtitle">' + (act ? "Prva prijava nove tvrtke" : "Prijava u vozni park") + '</div></div></div>' +
    (act ? '<form id="act-form" autocomplete="off">' + f("ac-code", "Pozivni kod (dobivate od DH-Logixa)") + f("ac-company", "Naziv tvrtke") + f("ac-city", "Grad") + f("ac-name", "Vaše ime i prezime") + f("ac-user", "Korisničko ime", "text", 'autocapitalize="none" autocomplete="username"') + f("ac-pass", "Lozinka (najmanje 8 znakova)", "password", 'autocomplete="new-password"') +
      '<div class="login-err" role="alert">' + esc(err) + '</div><button class="btn btn-primary btn-large btn-block" type="submit">' + icon("check") + ' Otvori tvrtku</button><p class="muted login-alt"><a href="#/">Natrag na prijavu</a></p></form>'
    : demo ? (ogledni ? ogledniDemoButtons() : demoButtons())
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
    if (db.isDemo) { root.querySelectorAll(".demo-btn").forEach((x) => { x.disabled = true; }); try { const ses = await db.demoSignIn(b.dataset.demo === "admin" ? "admin" : "driver"); await boot(ses); } catch (er) { root.querySelectorAll(".demo-btn").forEach((x) => { x.disabled = false; }); const e2 = root.querySelector(".demo-err"); if (e2) e2.textContent = er.message || "Prijava nije uspjela."; } return; }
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
const COUNTRY_META = {
  HR: { tag: "HR", name: "Hrvatska", cur: "EUR" },
  BA: { tag: "BIH", name: "Bosna i Hercegovina", cur: "KM" },
  BIH: { tag: "BIH", name: "Bosna i Hercegovina", cur: "KM" },
  RS: { tag: "SRB", name: "Srbija", cur: "RSD" },
  SRB: { tag: "SRB", name: "Srbija", cur: "RSD" },
  ME: { tag: "MNE", name: "Crna Gora", cur: "EUR" },
  MNE: { tag: "MNE", name: "Crna Gora", cur: "EUR" },
  SI: { tag: "SLO", name: "Slovenija", cur: "EUR" },
  SLO: { tag: "SLO", name: "Slovenija", cur: "EUR" },
};
let countryMenuOpen = false;
export function renderCountrySelectHtml({ role = "admin", countries = [], countryFilter = "", branchFilter = "", branches = [], open = false } = {}) {
  if (role !== "admin") return "";
  const cs = Array.isArray(countries) ? countries : [];
  if (cs.length <= 1) return "";
  const cur = countryFilter || "";
  const curMeta = cur ? (COUNTRY_META[cur] || { tag: cur, name: cur, cur: "EUR" }) : null;
  const label = curMeta ? curMeta.tag + " · " + curMeta.name : "Sve države";
  const bs = (branches || []).filter((b) => !cur || normalizeCountryCode(b.country || b.drzava || "HR") === cur);
  const bf = branchFilter || "";
  return '<div class="drz-wrap">'
    + '<button type="button" class="drz-btn" data-act="country-menu" aria-expanded="' + !!open + '" aria-label="Država i poslovnica">'
    + '<span class="drz-globe">' + icon("layers", "icon-sm") + '</span>'
    + '<span>' + esc(label) + '</span>'
    + icon(open ? "chevron-up" : "chevron-down", "icon-sm")
    + '</button>'
    + (open ? '<div class="drz-dd" role="menu">'
      + '<div class="drz-h">Država</div>'
      + '<button type="button" class="drz-o' + (!cur ? " on" : "") + '" data-act="pick-country" data-c=""><span>Sve države</span><small>EUR</small></button>'
      + '<div class="drz-hr"></div>'
      + cs.map((c) => {
        const m = COUNTRY_META[c] || { tag: c, name: c, cur: "EUR" };
        return '<button type="button" class="drz-o' + (cur === c ? " on" : "") + '" data-act="pick-country" data-c="' + esc(c) + '"><span class="drz-cc">' + esc(m.tag) + '</span><span>' + esc(m.name) + '</span><small>' + esc(m.cur) + '</small></button>';
      }).join("")
      + '<div class="drz-hr"></div>'
      + '<div class="drz-h">Poslovnica</div>'
      + '<button type="button" class="drz-o' + (!bf ? " on" : "") + '" data-act="pick-branch" data-b=""><span>Sve poslovnice</span><small>' + bs.length + '</small></button>'
      + bs.map((b) => '<button type="button" class="drz-o' + (bf === b.id ? " on" : "") + '" data-act="pick-branch" data-b="' + esc(b.id) + '"><span>' + esc(b.name) + '</span><small>›</small></button>').join("")
      + '</div>' : "")
    + '</div>';
}
function countrySelect(role) {
  return renderCountrySelectHtml({
    role,
    countries: store.countries(),
    countryFilter: store.countryFilter,
    branchFilter: store.branchFilter,
    branches: ctx.branches(),
    open: countryMenuOpen,
  });
}
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => { if (countryMenuOpen && !e.target?.closest?.(".drz-wrap")) { countryMenuOpen = false; render(); } });
  document.addEventListener("keydown", (e) => { if (countryMenuOpen && e.key === "Escape") { countryMenuOpen = false; render(); } });
}
function branchSelect(role) {
  if (role !== "admin") return "";
  if (store.countries().length > 1) return "";
  const cf = store.countryFilter;
  const bs = ctx.branches().filter((b) => !cf || normalizeCountryCode(b.country || b.drzava || "HR") === cf);
  if (!bs.length) return "";
  const cur = store.branchFilter;
  return '<select class="select branch-pick" data-input="branch-filter" aria-label="Poslovnica">' + '<option value="">Sve poslovnice</option>' + bs.map((b) => '<option value="' + esc(b.id) + '"' + (b.id === cur ? " selected" : "") + ">" + esc(b.name) + "</option>").join("") + "</select>";
}
function syncChip() { return '<span id="sync-slot">' + syncChipInner() + "</span>"; }
function refreshChip() { const el = document.getElementById("sync-slot"); if (el) el.innerHTML = syncChipInner(); }
let lastPullFailed = false;
let lastPullConfirmed = false;
export function renderSyncChipHtml({ pending = 0, online = true, rejectedCount = 0, migrationPending = false, pullFailed = false, pullConfirmed = false } = {}) {
  const n = +pending || 0;
  const rj = +rejectedCount || 0;
  if (migrationPending) {
    return '<span class="f2-status-pill err" role="button" tabindex="0" data-act="outbox-migration" title="Pohrana je puna – slanje je zaustavljeno, ' + n + " " + izmjena(n) + ' čeka na uređaju"><span class="f2-status-dot"></span><span>Pohrana puna' + (n ? " · " + n : "") + "</span></span>";
  }
  if (!online && rj > 0) {
    return '<span class="f2-status-pill err" role="button" tabindex="0" data-act="outbox-rejected" title="Nema veze; oblak nije prihvatio ' + rj + " " + izmjena(rj) + ' – dodirni za razlog"><span class="f2-status-dot"></span><span>Offline · Odbijeno ' + rj + (n ? " · čeka " + n : "") + "</span></span>";
  }
  if (!online) {
    return '<span class="f2-status-pill off" title="Nema veze — izmjene se spremaju na uređaju"><span class="f2-status-dot"></span><span>Offline' + (n ? " · " + n : "") + "</span></span>";
  }
  if (rj > 0) {
    return '<span class="f2-status-pill err" role="button" tabindex="0" data-act="outbox-rejected" title="Oblak nije prihvatio ' + rj + " " + izmjena(rj) + ' – dodirni za razlog"><span class="f2-status-dot"></span><span>Odbijeno · ' + rj + "</span></span>";
  }
  if (pullFailed) {
    return '<span class="f2-status-pill err" title="Zadnje osvježavanje iz oblaka nije uspjelo"><span class="f2-status-dot"></span><span>Greška sinkronizacije</span></span>';
  }
  if (n > 0) {
    return '<span class="f2-status-pill pending" title="Šaljem izmjene u oblak"><span class="f2-status-dot"></span><span>Čeka slanje · ' + n + "</span></span>";
  }
  if (!pullConfirmed) {
    return '<span class="f2-status-pill off" title="Povezano — čekam potvrdu sinkronizacije"><span class="f2-status-dot"></span><span>Online</span></span>';
  }
  return '<span class="f2-status-pill" title="Povezano i sinkronizirano"><span class="f2-status-dot"></span><span>Online<span class="f2-status-extra"> · sinkronizirano</span></span></span>';
}
export function syncChipInner() {
  return renderSyncChipHtml({
    pending: store.pending,
    online: typeof navigator === "undefined" ? true : navigator.onLine,
    rejectedCount: store.rejected.length,
    migrationPending: !!db.outbox.migrationPending,
    pullFailed: lastPullFailed,
    pullConfirmed: lastPullConfirmed || db.isDemo,
  });
}
/* ---------- FLT-001: izmjene koje oblak nije prihvatio ---------- */
const COLL_LABEL = { km: "Kilometri", troskovi: "Trošak / gorivo", nalozi: "Putni nalog", kvarovi: "Kvar", stete: "Šteta", rezervacije: "Rezervacija", primopredaje: "Primopredaja", obavijesti: "Obavijest", rokovi: "Rok", servisi: "Servis", gume: "Gume", kazne: "Kazna", dokumenti: "Dokument" };
const TABLE_LABEL = { flota_vehicles: "Vozilo", flota_branches: "Poslovnica", flota_companies: "Postavke tvrtke" };
const OP_LABEL = { ins: "novi upis", upd: "izmjena", del: "brisanje" };
const izmjena = (n) => { const d = n % 10, s = n % 100; return d === 1 && s !== 11 ? "izmjena" : d >= 2 && d <= 4 && (s < 12 || s > 14) ? "izmjene" : "izmjena"; };
const nisuSpremljene = (n) => { const d = n % 10, s = n % 100; return d === 1 && s !== 11 ? "nije spremljena" : d >= 2 && d <= 4 && (s < 12 || s > 14) ? "nisu spremljene" : "nije spremljeno"; };
function rejectedLabel(it) {
  const what = TABLE_LABEL[it.table] || COLL_LABEL[it.row?.collection] || "Zapis";
  const d = it.row?.data || {}; const extra = [d.date, d.plate || it.row?.data?.plate, d.km ? fmtNum(d.km) + " km" : "", d.amount ? fmtNum(d.amount, 2) + " €" : ""].filter(Boolean).join(" · ");
  return what + " (" + (OP_LABEL[it.op] || it.op) + ")" + (extra ? " · " + extra : "");
}
function showRejected() {
  const list = store.rejected;
  if (!list.length) return toast("Sve izmjene su prihvaćene u oblaku.");
  const m = modal({ title: "Nije spremljeno u oblak", cls: "rej-list",
    body: '<p class="sec" style="margin:0 0 12px">Oblak nije prihvatio ove izmjene. Ostaju sačuvane na ovom uređaju (ništa nije obrisano). Ispravite zapis ili ih pošaljite ponovno.</p><div class="list">' +
      list.map((it, i) => '<div class="list-item"><span class="icon-tile danger">' + icon("triangle-alert", "icon-md") + '</span><div class="grow"><div class="t">' + esc(rejectedLabel(it)) + '</div><div class="s">' + (it.rejUnsaved ? "⚠️ Razlog nije spremljen na uređaju (pohrana je puna). " : "") + 'Razlog: ' + esc(db.rejectReason(it.rej)) + (it.rej?.at ? " · " + esc(new Date(it.rej.at).toLocaleString("hr-HR")) : "") + "</div>" + (isSukob(it) ? '<div class="row" style="gap:8px;margin-top:8px"><button class="btn btn-secondary" type="button" data-theirs="' + i + '">Uzmi njihovo</button>' + (canKeepMine(it) ? '<button class="btn btn-primary" type="button" data-mine="' + i + '">Zadrži moje</button>' : "") + "</div>" + (canKeepMine(it) ? "" : '<div class="s" style="margin-top:6px">Ovaj unos je već poslan na potvrdu ili obrađen, pa ga više ne možete mijenjati. Možete zadržati stanje iz oblaka („Uzmi njihovo”) ili se obratiti voditelju.</div>') : "") + "</div></div>").join("") + "</div>",
    footer: '<button class="btn btn-secondary" data-close type="button">Zatvori</button><button class="btn btn-primary" data-retry type="button">Pošalji ponovno</button>' });
  m.el.querySelector("[data-retry]").addEventListener("click", async () => { db.outbox.retryRejected(); m.close(); refreshChip(); if (navigator.onLine) { await sync({ quiet: false }); } else toast("Nema veze – izmjene će se poslati kad se veza vrati."); });
  // Claude #1: sukob se razrješava kroz sučelje – „Zadrži moje” (vaša polja preko trenutačnog stanja u oblaku) ili „Uzmi njihovo” (vaša izmjena se odbacuje)
  m.el.querySelectorAll("[data-mine]").forEach((b) => b.addEventListener("click", async () => {
    const it = list[Number(b.dataset.mine)];
    try { await db.keepMine(store.meta.companyId, it); } catch (e) { return toast("Nije moguće dohvatiti stanje iz oblaka – pokušajte kad bude veze."); }
    m.close(); refreshChip(); if (navigator.onLine) await sync({ quiet: false }); else toast("Nema veze – izmjena će se poslati kad se veza vrati.");
  }));
  m.el.querySelectorAll("[data-theirs]").forEach((b) => b.addEventListener("click", async () => {
    const it = list[Number(b.dataset.theirs)];
    if (!window.confirm("Odbaciti vašu izmjenu? Ostaje stanje iz oblaka (izmjena drugog korisnika).")) return;
    db.discardMine(it); m.close(); refreshChip(); await sync({ quiet: false });
  }));
}
/** Claude runda 3 (W5b): vozač smije mijenjati svoj unos koji ide na potvrdu samo dok mu je vraćen; inače „Zadrži moje” ne može uspjeti pa se ne nudi. */
const APPROVAL_COLLS = ["km", "troskovi", "nalozi", "kvarovi", "stete", "primopredaje"];
// Claude runda 4 (X7): vozač ne smije brisati zapise (brisanje smije samo Uprava), pa mu se kod sukoba brisanja „Zadrži moje” ne nudi
const canKeepMine = (it) => !(store.dbRole === "vozac" && it.op === "del") && !(store.dbRole === "vozac" && it.table === "flota_records" && APPROVAL_COLLS.includes(it.row?.collection) && it.row?.data?.potvrda?.stanje !== "vraceno");
const isSukob = (it) => it.rej?.code === "FLOTA_SUKOB" && (it.table === "flota_records" || it.table === "flota_vehicles");
ctx.on("outbox-rejected", () => showRejected());
/* sync P1 (#1): iz fix/flt-019 – upozorenja reda čekanja (odbijeno/sukob, puna pohrana, zaustavljen prijenos) */
/* FLT-015: stari red nije potpuno prenesen (puna pohrana) – ništa se ne šalje dok se ne oslobodi prostor */
const MIGRATION_TEXT = "Neposlane izmjene na ovom uređaju nije bilo moguće do kraja pripremiti za slanje jer je pohrana preglednika puna. Ništa nije izgubljeno i ništa nije poslano dvaput – slanje je zaustavljeno dok ne oslobodite prostor (npr. obrišite stare podatke stranica u pregledniku), a zatim se nastavlja samo.";
function migrationWarn() { popup({ icon: "triangle-alert", tone: "danger", title: "Slanje izmjena je zaustavljeno", text: MIGRATION_TEXT }); }
ctx.on("outbox-migration", () => migrationWarn());
let migrationWarned = false;
/** Pošalji red i javi odbijene jednom porukom (umjesto tihe greške). */
async function flushReport() {
  if (db.isDemo) return; let n = 0, unsaved = 0, conflicts = 0; const sent = await db.flush(store.meta.companyId, (it, e, info) => { n++; if (e?.code === "FLOTA_SUKOB") conflicts++; if (info && info.saved === false) unsaved++; });
  if (n) popup({ icon: "triangle-alert", tone: "danger", title: conflicts === n ? (n === 1 ? "Sukob: zapis je u međuvremenu izmijenjen" : n + " " + izmjena(n) + " u sukobu") : n === 1 ? "Izmjena nije spremljena u oblak" : n + " " + izmjena(n) + " " + nisuSpremljene(n) + " u oblak",
    text: (conflicts ? "Netko je u međuvremenu izmijenio isti zapis (sync, #1) – tvoja izmjena nije prepisala njegovu. " : "") + "Sačuvane su na ovom uređaju. Dodirnite „Prikaži” za razlog." + (unsaved ? " ⚠️ Pohrana je puna pa razlog odbijanja nije spremljen na uređaju; odbijena izmjena neće se slati automatski – oslobodite prostor ili je pošaljite ručno." : ""),
    actions: [{ label: "Kasnije" }, { label: "Prikaži", primary: true, run: () => showRejected() }] });
  // FLT-015: upozorenje jednom po otvaranju dok prijenos nije dovršen
  if (db.outbox.migrationPending) { if (!migrationWarned) { migrationWarned = true; migrationWarn(); } } else migrationWarned = false;
  if (sent > 0) { appliedSeq = ++pullSeq; if (livePendingEpoch && livePendingEpoch === liveEpoch) liveAgain = true; }
  refreshChip();
  return sent;
}
/* FLT-002: unos koji se ne može trajno spremiti na uređaj (puna pohrana) – jasno upozorenje umjesto tihe greške */
function localSaveFailed(e) { popup({ icon: "triangle-alert", tone: "danger", title: "Unos nije spremljen", text: e?.message || "Lokalna pohrana je puna. Oslobodite prostor pa pokušajte ponovno." }); }
ctx.localSaveFailed = localSaveFailed;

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
  return [...document.querySelectorAll(".modal-overlay.show")].some((o) => !o.querySelector(".modal.popup, .modal.modal-map-expanded"));
}
let loadCtl = null, pullSeq = 0, appliedSeq = 0;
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
ctx.on("country-filter", (el) => { store.setCountryFilter(el.value); render(); });
ctx.on("country-menu", () => { countryMenuOpen = !countryMenuOpen; render(); });
ctx.on("pick-country", (el) => { countryMenuOpen = false; store.setCountryFilter(el.dataset.c || ""); render(); });
ctx.on("pick-branch", (el) => { countryMenuOpen = false; store.setBranchFilter(el.dataset.b || ""); render(); });
ctx.on("logout", () => confirmBox({ title: "Odjaviti se?", text: (store.pending ? "Na ovom uređaju čeka " + store.pending + " neposlanih izmjena. Pošalji ih prije odjave (treba veza)." : (demoAccounts() ? "Vratit ćete se na odabir uloge." : "Za ponovnu prijavu trebat će korisničko ime i lozinka.")) + (store.rejected.length ? " Oblak nije prihvatio " + store.rejected.length + " " + izmjena(store.rejected.length) + ": ostaju sačuvane na ovom uređaju i ponovno se prikazuju nakon prijave." : ""), okLabel: demoAccounts() ? "Odjava / promijeni ulogu" : "Odjava", danger: true, onOk: async () => {
  if (store.pending) { await flushReport(); if (store.pending) { toast("Izmjene još nisu poslane. Spoji se na internet pa probaj ponovno."); return; } }
  stopLive();
  noticeTracker.reset();
  const uid = store.meta?.userId; loadCtl?.abort(); loadCtl = null; appliedSeq = ++pullSeq; resetPullState(); await db.signOut(); if (uid) store.forget(uid); store.clear(); lastSig = ""; clearInterval(syncTimer); syncTimer = null; location.hash = "#/"; render();
} }));

/* ---------- Učitavanje i sinkronizacija ---------- */
// PER-142: potpis uključuje uloge, prava i poslovnice članova – inače se promjena prava (bez promjene zapisa) ne učita dok se ne promijeni neki zapis
const sigOf = (rows) => taskNoticeSignature(rows.records) + "|" + JSON.stringify(rows.records.filter((r) => r.collection === "obavijesti" && isFaultNotice(r.data)).map((r) => [r.id, r.data.read, r.updated_at]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))) + "|" + rows.records.length + "|" + rows.vehicles.length + "|" + rows.members.length + "|" + rows.branches.length + "|" + rows.members.map((m) => m.user_id + ":" + m.role + ":" + m.active + ":" + JSON.stringify(m.rights ?? null)).sort().join(",") + "|" + (rows.memberBranches || []).map((x) => x.user_id + ":" + x.branch_id).sort().join(",") + "|" + [rows.company.updated_at, ...rows.records.slice(0, 1).map((r) => r.updated_at), ...rows.vehicles.map((v) => v.updated_at).sort().slice(-1)].join("|");
export function resetPullState() {
  lastPullFailed = false;
  lastPullConfirmed = false;
}
function markPullSuccess(ctl, seq) {
  if (ctl !== loadCtl || seq < appliedSeq) return false;
  appliedSeq = seq;
  lastPullFailed = false;
  lastPullConfirmed = true;
  return true;
}
function markPullFailure(ctl, seq) {
  if (ctl !== loadCtl || seq < appliedSeq) return false;
  lastPullFailed = true;
  return true;
}
export async function pull(userId, fetchFn = db.fetchAll) {
  const ctl = loadCtl, seq = ++pullSeq;
  try {
    const rows = await fetchFn(userId, ctl?.signal);
    if (!rows || !markPullSuccess(ctl, seq)) return false; // odjava ili već primijenjen noviji odgovor (#189, F2-7d)
    const sig = sigOf(rows);
    if (sig !== lastSig) { lastSig = sig; store.init(rows, rows.me); return true; }
    return false;
  } catch (e) {
    markPullFailure(ctl, seq);
    throw e;
  }
}
export async function sync({ quiet = true, fetchFn = db.fetchAll, flushFn = flushReport } = {}) {
  if (!store.ready || (typeof navigator !== "undefined" && !navigator.onLine)) { refreshChip(); return; }
  const m = store.meta;
  const ctl = loadCtl;
  const sent = (await flushFn()) + (await flushPendingAccepts().catch(() => 0));
  if (ctl !== loadCtl || !store.ready) { refreshChip(); return; }
  if (sent > 0) notifyOutboxSynced(sent);
  refreshChip();
  if (formBusy()) return;
  try { const changed = await pull(m.userId, fetchFn); refreshChip(); if (changed || sent) render(); } catch (e) { refreshChip(); console.warn("Osvježavanje nije uspjelo", e?.message || e); }
}
export async function boot(ses, { fetchFn = db.fetchAll, skipTimers = false } = {}) {
  stopLive();
  noticeSession++;
  laterNotices.clear(); // FLT-021: nova prijava = novi prikaz; nepregledane obavijesti se opet pokažu
  const uid = ses.user.id;
  loadCtl?.abort(); loadCtl = new AbortController(); appliedSeq = ++pullSeq;
  resetPullState(); // F2-7c: nova sesija ne smije naslijediti staru potvrdu sinkronizacije prije vlastitog pulla
  const cached = store.cached(uid);
  if (cached) { store.init(cached.rows, cached.me); lastSig = sigOf(cached.rows); render(); }
  const ctl = loadCtl;
  try { await pull(uid, fetchFn); }
  catch (e) {
    if (ctl !== loadCtl) return; // odjava ili promjena sesije usred prve prijave
    if (e.noMember) { await db.signOut(); store.forget(uid); store.clear(); return renderLogin(e.message); }
    if (!cached) return renderLogin((typeof navigator === "undefined" || navigator.onLine) ? "Podaci se ne mogu učitati. Pokušaj ponovno." : "Nema veze s internetom. Prva prijava treba vezu.");
  }
  if (ctl !== loadCtl) return;
  render();
  if (skipTimers) return;
  sync();
  refreshLicence(store.tenant.licenceCode).then(() => render()).catch(() => {});
  clearInterval(syncTimer); syncTimer = setInterval(() => sync(), SYNC_MS);
  startLive();
}

/* ---------- Uživo: novi kvar / šteta / primopredaja stiže u ured odmah (Supabase Realtime) ----------
   Pretplata na flota_records svoje tvrtke; poslužitelj šalje samo retke koje korisnik smije čitati (RLS). Na događaj se podaci
   ponovno učitaju (kao kod redovnog osvježavanja) i prikaže se skočna obavijest + kratki zvuk + obavijest preglednika (ako je dopuštena).
   Ako pretplata padne, rezerva je češće osvježavanje (svakih LIVE_FALLBACK_MS umjesto 45 s). */
const SYNC_MS = 45000, LIVE_FALLBACK_MS = 10000, LIVE_RECONNECT_BASE_MS = 1500, LIVE_RECONNECT_MAX_MS = 30000, LIVE_CONNECT_GRACE_MS = 5000;
let liveStop = null, liveOk = false, liveTimer = null, livePendingEpoch = 0, liveAgain = false;
let liveReconnectTimer = null, liveReconnectAttempt = 0, liveEpoch = 0, liveStartedAt = 0;
export const liveState = () => ({ subscribed: liveOk, active: !!liveStop, reconnecting: !!liveReconnectTimer });
function stopLive() {
  liveEpoch++;
  liveStop?.(); liveStop = null;
  liveOk = false; livePendingEpoch = 0; liveAgain = false; liveStartedAt = 0;
  clearTimeout(liveTimer); liveTimer = null;
  clearTimeout(liveReconnectTimer); liveReconnectTimer = null;
  liveReconnectAttempt = 0;
  clearInterval(fallbackTimer); fallbackTimer = null;
}
let fallbackTimer = null;
function scheduleLiveReconnect(epoch) {
  if (epoch !== liveEpoch || !store.ready || db.isDemo) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (liveReconnectTimer) return;
  const delay = Math.min(LIVE_RECONNECT_MAX_MS, LIVE_RECONNECT_BASE_MS * Math.pow(2, liveReconnectAttempt));
  liveReconnectAttempt = Math.min(liveReconnectAttempt + 1, 6);
  liveReconnectTimer = setTimeout(() => {
    liveReconnectTimer = null;
    if (epoch !== liveEpoch || !store.ready || db.isDemo || liveOk) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return; // M12-2: ne otvaraj kanal dok je uređaj offline
    startLive({ resetBackoff: false });
  }, delay);
}
function startLive({ resetBackoff = true } = {}) {
  const prevAttempt = resetBackoff ? 0 : liveReconnectAttempt;
  stopLive();
  liveReconnectAttempt = prevAttempt;
  if (db.isDemo || !store.ready) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return; // M12-2: oporavak prepusti 'online' događaju
  const epoch = ++liveEpoch;
  liveStartedAt = Date.now();
  const cid = store.meta.companyId;
  // dok pretplata nije potvrđena (ili je pala), rezerva: osvježavanje svakih LIVE_FALLBACK_MS
  fallbackTimer = setInterval(() => sync(), LIVE_FALLBACK_MS);
  let stopped = false;
  let stopFn = () => {};
  let tearDownSync = false;
  stopFn = db.watchRecords(cid, () => {
    if (!stopped && epoch === liveEpoch) liveSoon();
  }, (ok, status) => {
    if (stopped || epoch !== liveEpoch) return;
    const was = liveOk; liveOk = !!ok;
    // status može stići i sinkrono (prije nego je liveStop postavljen), zato vlastita zastavica
    if (ok) {
      clearInterval(fallbackTimer); fallbackTimer = null;
      clearTimeout(liveReconnectTimer); liveReconnectTimer = null;
      liveReconnectAttempt = 0;
      if (!was) liveSoon(); // nakon (ponovnog) spajanja provjeri što je stiglo dok veza nije radila
    } else {
      if (!fallbackTimer) fallbackTimer = setInterval(() => sync(), LIVE_FALLBACK_MS);
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED" || status === "AUTH_ERROR" || status === "NO_SESSION") {
        stopped = true;
        tearDownSync = true;
        liveStartedAt = 0;
        try { stopFn(); } catch { /* već zatvoreno */ }
        scheduleLiveReconnect(epoch);
      }
    }
  });
  if (tearDownSync) {
    try { stopFn(); } catch { /* već zatvoreno */ }
    liveStop = () => { stopped = true; };
  } else {
    liveStop = () => { stopped = true; stopFn(); };
  }
  if (liveOk) { clearInterval(fallbackTimer); fallbackTimer = null; }
}
function ensureLive() {
  if (db.isDemo || !store.ready) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const sockOk = typeof db.isLiveConnected === "function" ? db.isLiveConnected() : true;
  // R1: ne prekidaj svježe spajanje koje još čeka SUBSCRIBED dok je socket spojen
  if (liveStop && !liveOk && !liveReconnectTimer && sockOk && liveStartedAt && (Date.now() - liveStartedAt) < LIVE_CONNECT_GRACE_MS) return;
  if (!liveStop || !liveOk || !sockOk) startLive({ resetBackoff: true });
}
function liveSoon() { clearTimeout(liveTimer); liveTimer = setTimeout(livePull, 300); }
async function livePull() {
  if (!store.ready || !liveStop || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  const ctl = loadCtl, epoch = liveEpoch;
  if (livePendingEpoch === epoch && epoch !== 0) { liveAgain = true; return; }
  livePendingEpoch = epoch;
  const seq = ++pullSeq;
  try {
    const before = new Set(store.raw("obavijesti").map((n) => n.id));
    const m = store.meta;
    const rows = await db.fetchAll(m.userId, ctl?.signal);
    if (!rows || ctl !== loadCtl || epoch !== liveEpoch || !store.ready || seq < appliedSeq) return; // odjava, promjena sesije ili noviji odgovor (#189, F2-7d, M12-1)
    const sig = sigOf(rows);
    if (sig === lastSig) { markPullSuccess(ctl, seq); refreshChip(); return; }
    if (formBusy()) { clearTimeout(liveTimer); liveTimer = setTimeout(livePull, 1500); return; }
    if (!markPullSuccess(ctl, seq)) return;
    lastSig = sig; store.init(rows, rows.me);
    const fresh = store.role === "admin" ? store.raw("obavijesti").filter((n) => !before.has(n.id) && !n.read && n.forRole === "admin") : [];
    render();
    if (fresh.length) announce(fresh);
  } catch (e) { markPullFailure(ctl, seq); refreshChip(); console.warn("Osvježavanje uživo nije uspjelo", e?.message || e); }
  finally {
    if (livePendingEpoch === epoch) {
      livePendingEpoch = 0;
      if (liveAgain && liveStop && epoch === liveEpoch) { liveAgain = false; liveSoon(); }
    }
  }
}
/* Zvuk obavijesti (bez datoteke); preglednik ga dopušta tek nakon prvog klika/dodira na stranici.
   P1-2: hitan kvar ima zaseban, upadljiviji zvuk (tri kratka tona, dvaput); prekidač zvuka pamti se po uređaju (localStorage). */
const SOUND_KEY = "dh-logix-flota.zvuk";
export function soundOn() { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } }
function setSound(on) { try { localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* bez pohrane */ } }
const noticeAudio = createNoticeAudio(() => window.AudioContext || window.webkitAudioContext, soundOn);
const noticeTracker = createNoticeTracker();
const isUrgent = (n) => n.tone === "danger" && /^Novi kvar/.test(n.title || "");
function syncNoticeAudio(taskPending) {
  if (!store.ready || store.preview) return;
  const { companyId, userId } = store.meta;
  const events = taskPending.map((n) => ({ key: "task:" + n.key, kind: "task" }));
  if (store.role === "admin" && canDo("kvarovi", "pregled")) {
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
window.addEventListener("online", () => { ensureLive(); sync(); });
window.addEventListener("offline", () => { clearTimeout(liveReconnectTimer); liveReconnectTimer = null; refreshChip(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { ensureLive(); sync(); } });
ctx.sync = (o) => sync(o);
ctx.flushSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(async () => {
  if (!store.ready || !store.pending || !navigator.onLine) return;
  const sent = (await flushReport()) + (await flushPendingAccepts().catch(() => 0));
  if (sent > 0) notifyOutboxSynced(sent);
  refreshChip();
  if (!formBusy()) render();
}, 400); }; })();


handlers.tema = (el) => {
  const next = themeLight() ? "tamna" : "svijetla";
  const commit = () => {
    try { localStorage.setItem(THEME_KEY, next); } catch { /* bez pohrane */ }
    applyTheme();
    render();
  };
  const desktopHover = typeof window !== "undefined"
    && window.innerWidth >= 900
    && typeof window.matchMedia === "function"
    && window.matchMedia("(hover: hover)").matches;
  if (desktopHover && animationsEnabled() && typeof document !== "undefined" && typeof document.startViewTransition === "function") {
    const rect = el?.getBoundingClientRect?.();
    const x = rect ? Math.round(rect.left + rect.width / 2) : window.innerWidth - 48;
    const y = rect ? Math.round(rect.top + rect.height / 2) : 32;
    const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    try {
      const vt = document.startViewTransition(commit);
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${Math.ceil(maxR)}px at ${x}px ${y}px)`] },
          { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
        );
      }).catch(() => {});
      return;
    } catch { /* fallback na trenutnu promjenu */ }
  }
  commit();
};
handlers["veci-tekst"] = () => { try { localStorage.setItem(TEXT_SIZE_KEY, largeText() ? "0" : "1"); } catch { /* bez pohrane */ } applyTheme(); render(); };
handlers.animacije = () => { setAnimationsPref(!animationsPrefOn()); render(); };
handlers.jezik = (el) => { setLang(el.value); render(); };
handlers["sidebar-toggle"] = () => { try { localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed() ? "0" : "1"); } catch { /* bez pohrane */ } applyTheme(); render(); };
ctx.themeLight = themeLight;
ctx.largeText = largeText;
ctx.animationsPrefOn = animationsPrefOn;
// Preglednik otključava Web Audio tek nakon radnje korisnika; prvi dodir/klik u Floti otključa zvuk bez potrebe da korisnik zasebno klikne zvučnik.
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

// #7 P9: nova verzija SW-a preuzme otvorenu karticu (skipWaiting + clients.claim). Da stara stranica ne učitava
// lazy datoteke iz novog paketa: bez otvorenog obrasca odmah osvježi, inače traka „Nova verzija · Osvježi” (unos se ne gubi).
// Prvo preuzimanje (stranica prije bez kontrolera) ne osvježava; osvježava se najviše jednom.
function watchSwUpdate() {
  const sw = navigator.serviceWorker; let had = !!sw.controller, done = false;
  sw.addEventListener("controllerchange", () => {
    if (!had) { had = true; return; }
    if (done) return; done = true;
    const busy = !!document.querySelector(".modal-overlay input, .modal-overlay textarea, .modal-overlay select, form input:focus, form textarea:focus");
    if (!busy) { location.reload(); return; }
    if (document.getElementById("sw-update-bar")) return;
    const bar = document.createElement("div");
    bar.id = "sw-update-bar"; bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:100000;display:flex;gap:12px;align-items:center;background:#0f172a;color:#fff;padding:10px 16px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.3);font-size:14px;font-weight:600";
    bar.innerHTML = '<span>Nova verzija</span><button type="button" style="background:#fff;color:#0f172a;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer">Osvježi</button>';
    bar.querySelector("button").addEventListener("click", () => location.reload());
    document.body.appendChild(bar);
  });
}

export async function start() {
  // FLT-002 (iz fix/flt-019): obrasci i radnje koje bacaju LocalSaveError (puna pohrana) ne smiju završiti tiho
  window.addEventListener("error", (e) => { if (e.error?.localSave) { e.preventDefault(); localSaveFailed(e.error); } });
  window.addEventListener("unhandledrejection", (e) => { if (e.reason?.localSave) { e.preventDefault(); localSaveFailed(e.reason); } });
  // FLT-014: red čekanja dijele sve kartice istog korisnika – oznaka se osvježava i kad druga kartica nešto upiše ili pošalje
  window.addEventListener("storage", (e) => { if (!e.key || e.key.startsWith("dh-logix-flota.outbox.")) refreshChip(); });
  store.onChange(() => { alertCache = null; if (store.ready) { refreshChip(); if (store.pending) ctx.flushSoon(); } });
  initGalleries(ctx);
  for (const m of MODULES) m.init?.(ctx);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) { watchSwUpdate(); navigator.serviceWorker.register("sw.js").catch(() => {}); }
  let ses = null;
  try { ses = await db.session(); } catch (e) { console.warn(e); }
  if (!ses) return render();
  await boot(ses);
}

/* ---------- Globalna brza pretraga (Ctrl+K / /) i brzi unos ---------- */
export function buildGlobalSearchGroups(query, c = ctx) {
  const q = String(query || "").trim();
  const allow = (mod) => (typeof c.enabled === "function" ? c.enabled(mod) : moduleOn(mod)) && c.canDo(mod, "pregled");
  const vsAll = c.vehicles();
  const vids = new Set(vsAll.map((v) => v.id));
  const bf = store.branchFilter, cf = store.countryFilter;
  const scopedBranches = c.branches().filter((b) => {
    if (bf && b.id !== bf) return false;
    if (cf && normalizeCountryCode(b.country || b.drzava || "HR") !== cf) return false;
    return true;
  });
  const canCosts = !store.isVoditelj && allow("troskovi");
  const groups = [];

  // 1. Vozila
  if (allow("vozila")) {
    const items = vsAll.filter((v) => matchHr(`${v.plate} ${v.make} ${v.model} ${v.type} ${v.vin || ""} ${c.userName(v.driverId)} ${c.branchName(v.branchId)}`, q)).slice(0, q ? 6 : 4);
    if (items.length) groups.push({
      key: "vozila", label: "Vozila", badge: items.length,
      items: items.map((v) => ({
        id: v.id,
        href: "#/vozilo/" + v.id,
        leftHtml: plateHtml(v.plate, v, { sm: true }),
        title: `${v.make || ""} ${v.model || ""}`.trim() || v.plate,
        sub: `${v.type || "Vozilo"} · ${c.branchName(v.branchId) || "—"} · ${fmtMeterShort(v)}`,
      })),
    });
  }

  // 2. Vozači (F2-13: koristi c.drivers() s aktivnim filtrom; F2-14: pravi modul vozaci-rokovi)
  if (allow("vozaci-rokovi")) {
    const drvs = typeof c.drivers === "function" ? c.drivers() : [];
    const items = drvs.filter((u) => {
      const mv = c.vehicleOfDriver(u.id);
      return matchHr(`${u.name} ${u.phone || ""} ${u.username || ""} ${c.branchName(u.branchId)} ${mv?.plate || ""} ${mv?.make || ""} ${mv?.model || ""}`, q);
    }).slice(0, q ? 5 : 3);
    if (items.length) groups.push({
      key: "vozaci", label: "Vozači", badge: items.length,
      items: items.map((u) => {
        const mv = c.vehicleOfDriver(u.id);
        return {
          id: u.id,
          href: "#/rokovi-vozaca/" + u.id,
          leftHtml: `<span class="icon-tile">${icon("user-round", "icon-sm")}</span>`,
          title: u.name,
          sub: `Vozač${c.branchName(u.branchId) ? " · " + c.branchName(u.branchId) : ""}${mv ? " · " + mv.plate : ""}`,
        };
      }),
    });
  }

  // 3. Poslovnice (F2-13: poštuje aktivni filtar poslovnice/države)
  if (allow("poslovnice")) {
    const items = scopedBranches.filter((b) => matchHr(`${b.name} ${b.city || ""} ${b.address || ""} ${b.country || b.drzava || ""} ${b.phone || ""}`, q)).slice(0, q ? 5 : 3);
    if (items.length) groups.push({
      key: "poslovnice", label: "Poslovnice", badge: items.length,
      items: items.map((b) => ({
        id: b.id,
        href: "#/poslovnica/" + b.id,
        leftHtml: `<span class="icon-tile">${icon(b.kind === "skladiste" ? "warehouse" : "building-2", "icon-sm")}</span>`,
        title: b.name,
        sub: [b.city, b.address].filter(Boolean).join(" · ") || "Poslovna jedinica",
      })),
    });
  }

  // 4. Zadaci (F2-12: izravno na #/zahtjevi/<id>)
  if (allow("zahtjevi")) {
    const drvIds = new Set((typeof c.drivers === "function" ? c.drivers() : []).map((u) => u.id));
    const items = store.col("zahtjevi").filter((z) => {
      if (z.vehicleId && !vids.has(z.vehicleId)) return false;
      if (!z.vehicleId && (bf || cf) && z.driverId && !drvIds.has(z.driverId)) return false;
      return matchHr(`${z.text || ""} ${z.stanje || ""} ${c.userName(z.driverId)} ${z.vehicleId ? c.vehicleLabel(z.vehicleId) : ""}`, q);
    }).slice(0, q ? 5 : 2);
    if (items.length) groups.push({
      key: "zadaci", label: "Zadaci", badge: items.length,
      items: items.map((z) => ({
        id: z.id,
        href: "#/zahtjevi/" + z.id,
        leftHtml: `<span class="icon-tile">${icon("clipboard-list", "icon-sm")}</span>`,
        title: (z.text || "Zadatak vozaču").slice(0, 64),
        sub: `${c.userName(z.driverId)}${z.at ? " · " + fmtDate(String(z.at).slice(0, 10)) : ""}`,
      })),
    });
  }

  // 5. Gorivo / Troškovi (F2-11: cardNo/dobavljač/receiptNo/txNo/invoiceNo; F2-14: canCosts + moduleOn)
  if (canCosts) {
    const items = store.col("troskovi").filter((t) => vids.has(t.vehicleId) && matchHr(
      costSearchText(t, { vehicleLabel: c.vehicleLabel(t.vehicleId), driverName: c.userName(t.driverId) }),
      q
    )).slice(0, q ? 5 : 2);
    if (items.length) groups.push({
      key: "gorivo", label: "Gorivo i troškovi", badge: items.length,
      items: items.map((t) => ({
        id: t.id,
        href: "#/troskovi/" + t.id,
        leftHtml: `<span class="icon-tile">${icon("fuel", "icon-sm")}</span>`,
        title: `${c.vehicleLabel(t.vehicleId)} · ${fmtMoney(+t.amount || 0, t.currency || "EUR")}`,
        sub: [fmtDate(t.date), t.station || t.vendor || t.supplier || t.note || t.cat, t.cardNo || t.receiptNo || ""].filter(Boolean).join(" · "),
      })),
    });
  }

  // 6. Kazne, cestarine i ENC (F2-11)
  if (allow("kazne")) {
    const items = store.col("kazne").filter((k) => vids.has(k.vehicleId) && matchHr(
      `${k.place || ""} ${k.reason || ""} ${k.note || ""} ${k.type || ""} ${k.status || ""} ${k.ref || ""} ${k.date || ""} ${k.due || ""} ${c.vehicleLabel(k.vehicleId)} ${c.userName(k.driverId)}`,
      q
    )).slice(0, q ? 5 : 2);
    if (items.length) groups.push({
      key: "kazne", label: "Kazne i cestarine", badge: items.length,
      items: items.map((k) => ({
        id: k.id,
        href: "#/kazne/" + k.id,
        leftHtml: `<span class="icon-tile">${icon("ticket", "icon-sm")}</span>`,
        title: `${k.place || k.type || "Kazna"} · ${c.vehicleLabel(k.vehicleId)}`,
        sub: [fmtDate(k.date), c.userName(k.driverId), canCosts && k.amount ? fmtMoney(+k.amount, k.currency || "EUR") : ""].filter(Boolean).join(" · "),
      })),
    });
  }

  // 7. Putni nalozi
  if (allow("nalozi")) {
    const items = store.col("nalozi").filter((n) => vids.has(n.vehicleId) && matchHr(`${n.no || ""} ${n.route || ""} ${n.from || ""} ${n.to || ""} ${n.purpose || ""} ${n.note || ""} ${c.vehicleLabel(n.vehicleId)} ${c.userName(n.driverId)}`, q)).slice(0, q ? 5 : 2);
    if (items.length) groups.push({
      key: "nalozi", label: "Putni nalozi", badge: items.length,
      items: items.map((n) => ({
        id: n.id,
        href: "#/nalozi/" + n.id,
        leftHtml: `<span class="icon-tile">${icon("route", "icon-sm")}</span>`,
        title: `${n.no || "Nalog"} · ${n.route || [n.from, n.to].filter(Boolean).join(" → ")}`,
        sub: `${c.vehicleLabel(n.vehicleId)} · ${c.userName(n.driverId)}${n.purpose ? " · " + n.purpose : ""}`,
      })),
    });
  }

  // 8. Kvarovi i servisi
  const ksItems = [];
  if (allow("kvarovi")) {
    for (const k of store.col("kvarovi")) {
      if (!vids.has(k.vehicleId)) continue;
      if (!matchHr(`${k.category || ""} ${k.text || ""} ${k.status || ""} ${c.vehicleLabel(k.vehicleId)} ${c.userName(k.driverId)}`, q)) continue;
      ksItems.push({
        id: k.id,
        href: "#/zadaci/" + k.id,
        leftHtml: `<span class="icon-tile">${icon("triangle-alert", "icon-sm")}</span>`,
        title: `${k.category || "Kvar"} · ${c.vehicleLabel(k.vehicleId)}`,
        sub: `${String(k.text || "").slice(0, 60)} · ${fmtDate(k.date)}`,
      });
      if (ksItems.length >= (q ? 4 : 2)) break;
    }
  }
  if (allow("servisi")) {
    for (const sv of store.col("servisi")) {
      if (!vids.has(sv.vehicleId)) continue;
      if (!matchHr(`${sv.kind || ""} ${sv.vendor || ""} ${sv.note || ""} ${c.vehicleLabel(sv.vehicleId)}`, q)) continue;
      ksItems.push({
        id: sv.id,
        href: "#/servisi/" + sv.id,
        leftHtml: `<span class="icon-tile">${icon("wrench", "icon-sm")}</span>`,
        title: `${sv.kind || "Servis"} · ${c.vehicleLabel(sv.vehicleId)}`,
        sub: [fmtDate(sv.date), sv.vendor, canCosts && sv.cost ? fmtMoney(+sv.cost, sv.currency || "EUR") : ""].filter(Boolean).join(" · "),
      });
      if (ksItems.length >= (q ? 6 : 3)) break;
    }
  }
  if (ksItems.length) groups.push({ key: "kvarovi-servisi", label: "Kvarovi i servisi", badge: ksItems.length, items: ksItems });

  // 9. Rokovi
  if (allow("rokovi")) {
    const items = store.col("rokovi").filter((r) => vids.has(r.vehicleId) && matchHr(`${r.type || ""} ${r.date || ""} ${c.vehicleLabel(r.vehicleId)}`, q)).slice(0, q ? 5 : 2);
    if (items.length) groups.push({
      key: "rokovi", label: "Rokovi", badge: items.length,
      items: items.map((r) => ({
        id: r.id,
        href: "#/vozilo/" + r.vehicleId,
        leftHtml: `<span class="icon-tile">${icon("calendar-clock", "icon-sm")}</span>`,
        title: `${r.type || "Rok"} · ${c.vehicleLabel(r.vehicleId)}`,
        sub: `Rok: ${fmtDate(r.date)}`,
      })),
    });
  }

  return groups;
}

export function renderGlobalSearchHtml(query, c = ctx) {
  const groups = buildGlobalSearchGroups(query, c);
  if (!groups.length) return '<div class="empty">Nema rezultata za upit.</div>';
  return groups.map((g) => `<div class="cmdk-group" data-group="${esc(g.key)}"><div class="cmdk-group-h"><span>${esc(g.label)}</span><span class="badge neutral">${g.badge}</span></div>${g.items.map((it) => `<a class="cmdk-item" href="${esc(it.href)}" data-close><span class="cmdk-item-l">${it.leftHtml}<span><div class="cmdk-item-t">${esc(it.title)}</div><div class="cmdk-item-s">${esc(it.sub)}</div></span></span>${icon("chevron-right")}</a>`).join("")}</div>`).join("");
}

function openCommandPalette() {
  if (!store.ready || store.role !== "admin") return;
  const m = modal({
    title: "Brza pretraga",
    cls: "cmdk-modal",
    body: `<div class="f2-search-box f2-cmdk-search">${icon("search", "icon-sm f2-search-ic")}<input class="input f2-search-inp" id="cmdk-q" type="search" placeholder="Tablica, VIN, vozač, poslovnica, zadatak, gorivo, nalog, kvar, rok…" autocomplete="off" aria-label="Globalna pretraga"><button type="button" class="f2-search-clr" id="cmdk-clr" aria-label="Očisti pretragu" style="display:none">×</button></div><div class="cmdk-list" id="cmdk-res">${renderGlobalSearchHtml("")}</div><div class="cmdk-foot"><span>Ctrl+K ili / za pretragu</span><span>Esc zatvori</span></div>`,
  });
  const inp = m.el.querySelector("#cmdk-q");
  const clr = m.el.querySelector("#cmdk-clr");
  const res = m.el.querySelector("#cmdk-res");
  const update = () => {
    const val = inp?.value || "";
    if (clr) clr.style.display = val ? "" : "none";
    if (res) res.innerHTML = renderGlobalSearchHtml(val);
  };
  inp?.focus();
  inp?.addEventListener("input", update);
  clr?.addEventListener("click", () => { if (inp) { inp.value = ""; inp.focus(); update(); } });
  const onEsc = (e) => {
    if (!document.body.contains(m.el)) { document.removeEventListener("keydown", onEsc); return; }
    if (e.key === "Escape") { e.preventDefault(); document.removeEventListener("keydown", onEsc); m.close(); }
  };
  document.addEventListener("keydown", onEsc);
}
handlers.cmdk = () => openCommandPalette();
handlers["quick-add"] = () => {
  const allActions = [
    { mod: "zahtjevi", label: "Novi zadatak", sub: "vozaču, s rokom", icon: "clipboard-list", tone: "amber", run: () => ctx.nav("zahtjevi") },
    { mod: "rezervacije", label: "Rezervacija", sub: "vozilo za datum", icon: "calendar-days", tone: "blue", run: () => handlers["rz-new"] ? handlers["rz-new"]() : ctx.nav("rezervacije") },
    { mod: "troskovi", label: "Trošak", sub: "račun, slika ili ručno", icon: "euro", tone: "green", run: () => handlers["t-new"] ? handlers["t-new"]() : ctx.nav("troskovi") },
    { mod: "troskovi", label: "Točenje", sub: "litre, km i iznos", icon: "fuel", tone: "amber", run: () => handlers["t-fuel-new"] ? handlers["t-fuel-new"]() : ctx.nav("troskovi") },
    { mod: "kvarovi", label: "Kvar ili šteta", sub: "s fotografijom", icon: "triangle-alert", tone: "red", run: () => ctx.nav("zadaci") },
    { mod: "kilometraza", label: "Kilometraža", sub: "novo stanje km", icon: "gauge", tone: "purple", run: () => handlers["km-admin-new"] ? handlers["km-admin-new"]() : ctx.nav("km") },
    { mod: "primopredaja", label: "Primopredaja", sub: "vozilo drugom vozaču", icon: "repeat", tone: "slate", run: () => ctx.nav("primopredaja") },
    { mod: "nalozi", label: "Putni nalog", sub: "nova vožnja ili relacija", icon: "route", tone: "blue", run: () => ctx.nav("nalozi") },
    { mod: "vozila", label: "Novo vozilo / viljuškar", sub: "u vozni park", icon: "truck", tone: "slate", run: () => handlers["v-new"] ? handlers["v-new"]() : ctx.nav("vozila") },
  ];
  const actions = allActions.filter((a) => canDo(a.mod, "unos") || canDo(a.mod, "pregled"));
  if (!actions.length) return toast("Nemaš ovlasti za brzi unos.");
  let activeIdx = 0;
  const m = modal({
    title: "Brzo dodaj",
    cls: "plus-modal",
    body: '<div class="plus-grid">' + actions.map((a, i) =>
      '<button type="button" class="plus-item' + (i === 0 ? " active" : "") + '" data-qa="' + i + '">'
      + '<span class="plus-ic tone-' + a.tone + '">' + icon(a.icon, "icon-sm") + '</span>'
      + '<span class="plus-tx"><b>' + esc(a.label) + '</b><small>' + esc(a.sub) + '</small></span>'
      + '</button>'
    ).join("") + '</div><div class="plus-foot"><span>↑↓←→ odabir · Enter otvori</span> <span>Esc zatvori</span></div>',
  });
  const btns = [...m.el.querySelectorAll("[data-qa]")];
  const setActive = (idx) => {
    activeIdx = (idx + btns.length) % btns.length;
    btns.forEach((b, i) => b.classList.toggle("active", i === activeIdx));
    btns[activeIdx]?.focus();
  };
  const runIdx = (idx) => { const fn = actions[idx]?.run; m.close(); fn?.(); };
  btns.forEach((btn, i) => {
    btn.addEventListener("mouseenter", () => setActive(i));
    btn.addEventListener("click", () => runIdx(i));
  });
  const onKey = (e) => {
    if (!document.body.contains(m.el)) { document.removeEventListener("keydown", onKey); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(activeIdx + 2); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(activeIdx - 2); }
    else if (e.key === "ArrowRight") { e.preventDefault(); setActive(activeIdx + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); setActive(activeIdx - 1); }
    else if (e.key === "Enter") { e.preventDefault(); document.removeEventListener("keydown", onKey); runIdx(activeIdx); }
    else if (e.key === "Escape") { document.removeEventListener("keydown", onKey); }
  };
  document.addEventListener("keydown", onKey);
  setTimeout(() => btns[0]?.focus(), 30);
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCommandPalette(); return; }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const t = e.target;
    const typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (!typing && !document.querySelector(".modal-overlay.show")) { e.preventDefault(); openCommandPalette(); }
  }
});
