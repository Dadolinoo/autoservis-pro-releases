/* DH-Logix Flota — Mikro-animacije Korak 1 (stavke 1, 2 i 6).
   Poštuje prefers-reduced-motion: reduce i prekidač „Animacije” u Postavkama.
   Iznosi i km u bazu uvijek idu odmah kao pravi brojevi; ova datoteka je samo vizualna povratna informacija. */
import { icon, esc } from "./util.js";

export const ANIM_KEY = "dh-logix-flota.animacije";
export const ANIM_KEY_SHORT = "flota_animacije";

/** Korisnička postavka u Postavkama (true = uključeno). */
export function animationsPrefOn(storage = globalThis.localStorage) {
  try {
    if (storage?.getItem(ANIM_KEY_SHORT) === "0") return false;
    if (storage?.getItem(ANIM_KEY) === "off") return false;
    return true;
  } catch { return true; }
}

/** Sprema korisničku postavku i ažurira data-anim i data-animacije na korijenskom HTML elementu. */
export function setAnimationsPref(on, { storage = globalThis.localStorage, doc = globalThis.document } = {}) {
  const val = !!on;
  try {
    storage?.setItem(ANIM_KEY_SHORT, val ? "1" : "0");
    storage?.setItem(ANIM_KEY, val ? "on" : "off");
  } catch { /* bez localStorage */ }
  if (doc?.documentElement) {
    doc.documentElement.dataset.anim = val ? "1" : "0";
    doc.documentElement.dataset.animacije = val ? "on" : "off";
  }
  return val;
}

/** Je li animiranje aktivno (korisnik uključio + OS nije uključio „Smanji pokrete”). */
export function animationsEnabled({ storage = globalThis.localStorage, matchMedia = globalThis.matchMedia } = {}) {
  if (!animationsPrefOn(storage)) return false;
  try {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)")?.matches) return false;
  } catch { /* bez matchMedia */ }
  return true;
}

/** Sinkronizira data-animacije i data-page-visible (zaustavlja animacije kad je ekran skriven). */
let visBound = false;
export function initAnimationPrefs(doc = globalThis.document) {
  if (!doc?.documentElement) return;
  const _on = animationsPrefOn(); doc.documentElement.dataset.anim = _on ? "1" : "0"; doc.documentElement.dataset.animacije = _on ? "on" : "off";
  const syncVis = () => {
    doc.documentElement.dataset.pageVisible = doc.visibilityState === "hidden" ? "0" : "1";
  };
  syncVis();
  if (!visBound && typeof doc.addEventListener === "function") {
    visBound = true;
    doc.addEventListener("visibilitychange", syncVis);
  }
}

/** Kratka vibracija na mobitelu uz zaštitu (nikad ne baca grešku; isključena kad su animacije isključene). */
export function hapticTap(ms = 25, { nav = globalThis.navigator, enabled = animationsEnabled() } = {}) {
  if (!enabled) return false;
  try {
    if (nav && typeof nav.vibrate === "function") { nav.vibrate(ms); return true; }
  } catch { /* uređaj ne podržava vibraciju */ }
  return false;
}

let activeFx = null;
let fxTimer = null;
let pendingOfflineFx = false;

/** Stavka 1: Veliki ✓ + kratka vibracija za spremanje km/točenja, ili oblak „čeka slanje” bez signala. */
export function showSaveFeedback({ offline = false, label = "Spremljeno", sub = "" } = {}) {
  if (typeof document === "undefined" || !document.body) return null;
  clearTimeout(fxTimer);
  if (activeFx) { activeFx.remove(); activeFx = null; }
  const isOff = !!offline;
  pendingOfflineFx = isOff;
  const el = document.createElement("div");
  el.className = "fl-save-fx" + (isOff ? " fl-save-fx--offline" : "");
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.dataset.saveState = isOff ? "pending" : "done";
  el.innerHTML = '<div class="fl-save-fx-ico">' + icon(isOff ? "cloud" : "check", "icon-lg") + '</div>'
    + '<div class="fl-save-fx-txt">' + esc(isOff ? "Čeka slanje" : label) + '</div>'
    + (sub || isOff ? '<div class="fl-save-fx-sub">' + esc(sub || "Poslat će se kad se vrati veza") + '</div>' : "");
  document.body.appendChild(el);
  activeFx = el;
  if (!isOff) hapticTap(25);
  const holdMs = isOff ? 1500 : 1050;
  fxTimer = setTimeout(() => {
    if (activeFx !== el) return;
    el.classList.add("fl-save-fx--out");
    setTimeout(() => { if (activeFx === el) { el.remove(); activeFx = null; } }, animationsEnabled() ? 190 : 0);
  }, holdMs);
  return el;
}

/** Stavka 1 (nastavak): kad outbox uspješno pošalje zapise s mobitela, oblak „čeka slanje” prelazi u ✓. */
export function notifyOutboxSynced(sentCount = 1) {
  if (!(sentCount > 0) || typeof document === "undefined" || !document.body) return false;
  if (!pendingOfflineFx && !document.querySelector(".drv-offline-bar")) return false;
  pendingOfflineFx = false;
  showSaveFeedback({ offline: false, label: "Poslano u oblak", sub: sentCount === 1 ? "Zapis je sinkroniziran" : sentCount + " zapisa sinkronizirano" });
  return true;
}

/** Stavka 2: Zeleno zatvaranje kartice zadatka na „Prihvaćam” (bez odgode ako su animacije isključene). */
export function animateTaskAccept(cardEl, onDone) {
  if (!cardEl || !animationsEnabled()) { onDone?.(); return; }
  cardEl.classList.add("fl-task-accepted");
  setTimeout(() => onDone?.(), 210);
}
