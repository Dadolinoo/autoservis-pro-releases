/* Uvećana interaktivna offline SVG karta poslovnica (#15):
   - Liquid Glass modal na računalu (~90% širine), fullscreen 100dvh na mobitelu (<= 900 px)
   - viewBox zoom 1–6× + pan (pinch, 1-prst povlačenje, kotačić, dvoklik, + / − / Cijela karta)
   - 1/zoom obrnuto skaliranje pinova + >= 44×44 px dodirne zone + lokalni odabir bez mijenjanja globalnog filtra
   - Dinamička lokalna legenda država (Sve + stvarno prisutne države), sr-only popis lokacija, tipkovnica na pinovima
   - livePull / rerender ažurira podatke bez zatvaranja modala i bez resetiranja zooma. */
import { esc, icon, pluralHr } from "./util.js";
import { modal } from "./ui.js";
import { setVehiclesBranchFilter } from "./modules/vozila.js";
import {
  COUNTRY_INFO,
  MAP_VIEWBOX,
  buildRegionMapModel,
  renderRegionMapSvgInner,
} from "./karta-regije.js";

const BASE_W = MAP_VIEWBOX.w;
const BASE_H = MAP_VIEWBOX.h;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const DRAG_THRESHOLD = 6;

let activeSession = null;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function clampViewBox(vb) {
  const minW = BASE_W / MAX_ZOOM;
  const w = clamp(vb.w, minW, BASE_W);
  const h = w * (BASE_H / BASE_W);
  const x = clamp(vb.x, 0, Math.max(0, BASE_W - w));
  const y = clamp(vb.y, 0, Math.max(0, BASE_H - h));
  return { x, y, w, h };
}

function svgContentRect(svg, vb) {
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return { left: 0, top: 0, width: BASE_W, height: BASE_H, scale: 1, baseScale: 1, rect: r };
  const scale = Math.min(r.width / vb.w, r.height / vb.h);
  const baseScale = Math.min(r.width / BASE_W, r.height / BASE_H);
  const width = vb.w * scale;
  const height = vb.h * scale;
  const left = r.left + (r.width - width) / 2;
  const top = r.top + (r.height - height) / 2;
  return { left, top, width, height, scale, baseScale, rect: r };
}

function clientToSvg(svg, vb, clientX, clientY) {
  const cr = svgContentRect(svg, vb);
  return {
    x: vb.x + (clientX - cr.left) / (cr.scale || 1),
    y: vb.y + (clientY - cr.top) / (cr.scale || 1),
  };
}

function svgToClient(svg, vb, sx, sy) {
  const cr = svgContentRect(svg, vb);
  return {
    x: cr.left + (sx - vb.x) * cr.scale,
    y: cr.top + (sy - vb.y) * cr.scale,
  };
}

function renderDetailHtml(pin, model) {
  if (!pin) {
    const items = model.pins.slice(0, 12).map((p) =>
      `<button type="button" class="kmap-loc-item" data-kmap-pick-pin="${esc(p.key)}">`
      + `<span class="kmap-loc-dot" style="background:${p.ringColor}"></span>`
      + `<span class="kmap-loc-name">${esc(p.pt.label || p.names)}</span>`
      + `<span class="kmap-loc-cnt">${p.count} ${pluralHr(p.count, "vozilo", "vozila", "vozila")}</span>`
      + `</button>`
    ).join("");
    return `<div class="kmap-panel-empty">`
      + `<div class="kmap-panel-eyebrow">Detalji poslovnice</div>`
      + `<p class="kmap-panel-hint">Dodirni ili odaberi oznaku na karti za stanje vozila i brzi ulaz u poslovnicu.</p>`
      + (items ? `<div class="kmap-loc-list">${items}</div>` : `<p class="muted" style="margin:0">Nema poslovnica s određenom lokacijom u trenutnom prikazu.</p>`)
      + `</div>`;
  }

  const multi = pin.branchStats.length > 1;
  const headerTitle = multi
    ? `${pin.pt.label || "Lokacija"} (${pin.branchStats.length} ${pluralHr(pin.branchStats.length, "poslovnica", "poslovnice", "poslovnica")})`
    : (pin.branchStats[0]?.name || pin.pt.label || "Poslovnica");

  const statsHtml = `<div class="kmap-stat-row">`
    + `<span class="kmap-stat ok"><b>${pin.ok}</b> u redu</span>`
    + `<span class="kmap-stat warn"><b>${pin.warn}</b> servis / rok</span>`
    + `<span class="kmap-stat bad"><b>${pin.bad}</b> kvar</span>`
    + `</div>`;

  if (!multi && pin.branchStats[0]) {
    const b = pin.branchStats[0];
    const ccInfo = COUNTRY_INFO[b.country];
    return `<div class="kmap-detail" data-selected-pin="${esc(pin.key)}">`
      + `<div class="kmap-detail-head"><div>`
      + `<div class="kmap-panel-eyebrow">${esc(ccInfo ? ccInfo.name : b.country)} · ${pin.count} ${pluralHr(pin.count, "vozilo", "vozila", "vozila")}</div>`
      + `<h3 class="kmap-detail-title">${esc(headerTitle)}</h3>`
      + `</div><button type="button" class="icon-button kmap-detail-clear" data-kmap-clear-pin aria-label="Ukloni odabir poslovnice">${icon("x", "icon-sm")}</button></div>`
      + statsHtml
      + `<div class="kmap-detail-acts">`
      + `<button type="button" class="btn btn-primary btn-small" data-kmap-open-branch="${esc(b.id)}">Otvori poslovnicu</button>`
      + `<button type="button" class="btn btn-secondary btn-small" data-kmap-open-vehicles="${esc(b.id)}">Vozila</button>`
      + `</div></div>`;
  }

  const rowsHtml = pin.branchStats.map((b) =>
    `<div class="kmap-group-item">`
    + `<div class="kmap-group-top"><b>${esc(b.name)}</b><span>${b.count} ${pluralHr(b.count, "vozilo", "vozila", "vozila")}</span></div>`
    + `<div class="kmap-group-sub"><span class="ok">${b.ok} u redu</span>${b.warn ? `<span class="warn">${b.warn} servis</span>` : ""}${b.bad ? `<span class="bad">${b.bad} kvar</span>` : ""}</div>`
    + `<div class="kmap-group-acts">`
    + `<button type="button" class="btn btn-primary btn-small" data-kmap-open-branch="${esc(b.id)}">Otvori poslovnicu</button>`
    + `<button type="button" class="btn btn-secondary btn-small" data-kmap-open-vehicles="${esc(b.id)}">Vozila</button>`
    + `</div></div>`
  ).join("");

  return `<div class="kmap-detail kmap-detail-multi" data-selected-pin="${esc(pin.key)}">`
    + `<div class="kmap-detail-head"><div>`
    + `<div class="kmap-panel-eyebrow">Više poslovnica na lokaciji · ${pin.count} ${pluralHr(pin.count, "vozilo", "vozila", "vozila")}</div>`
    + `<h3 class="kmap-detail-title">${esc(headerTitle)}</h3>`
    + `</div><button type="button" class="icon-button kmap-detail-clear" data-kmap-clear-pin aria-label="Ukloni odabir lokacije">${icon("x", "icon-sm")}</button></div>`
    + statsHtml
    + `<div class="kmap-group-list">${rowsHtml}</div></div>`;
}

function renderCountryBarHtml(model, localCountry) {
  const countries = model.availableCountries;
  const totalInScope = model.totalVehicles;
  const allOn = !localCountry ? " on" : "";
  const allBtn = `<button type="button" class="rm-cc-btn kmap-cc-btn${allOn}" data-kmap-cc="" aria-pressed="${!localCountry}">Sve · <b>${totalInScope}</b></button>`;
  const btns = countries.map((cc) => {
    const info = COUNTRY_INFO[cc];
    const n = model.byCountryAll.get(cc) || 0;
    const on = localCountry === cc ? " on" : "";
    return `<button type="button" class="rm-cc-btn kmap-cc-btn${on}" data-kmap-cc="${cc}" aria-pressed="${localCountry === cc}"><span class="rm-cc ${cc}">${cc}</span>${esc(info ? info.name : cc)} · <b>${n}</b></button>`;
  }).join("");
  return allBtn + btns;
}

function renderSummaryHtml(model) {
  const parts = [
    `<b>${model.visibleVehicleCount}</b> ${pluralHr(model.visibleVehicleCount, "vozilo", "vozila", "vozila")}`,
    `${model.pins.length} ${pluralHr(model.pins.length, "lokacija", "lokacije", "lokacija")}`,
  ];
  if (model.unassigned.count > 0) parts.push(`${model.unassigned.count} nerasp.`);
  if (model.unresolved.count > 0) parts.push(`${model.unresolved.count} bez lokacije`);
  return parts.join(" · ");
}

function renderSrListHtml(model) {
  return model.pins.map((p) =>
    `<li><button type="button" data-sr-pin="${esc(p.key)}">${esc(p.srText)}</button></li>`
  ).join("");
}

export function isExpandedMapOpen() {
  return !!activeSession;
}

export function closeExpandedMapIfOpen() {
  if (!activeSession) return;
  activeSession.modal.close({ skipHistoryBack: true, skipFocusRestore: true });
}

export function refreshExpandedMapIfOpen(data) {
  if (!activeSession || !data) return;
  activeSession.updateData(data);
}

export function openExpandedMapModal(data, { triggerEl = null } = {}) {
  if (activeSession) {
    activeSession.updateData(data);
    return activeSession;
  }

  let currentData = data;
  let localCountry = "";
  let selectedPinKey = "";
  let vb = { x: 0, y: 0, w: BASE_W, h: BASE_H };
  let model = buildRegionMapModel({
    branches: currentData.branches,
    vehicles: currentData.vehicles,
    openTrips: currentData.openTrips,
    statusByVehicle: currentData.statusByVehicle,
    activeCountry: localCountry,
  });

  const bodyHtml = `<div class="kmap-shell">`
    + `<div class="kmap-toolbar">`
    + `<div class="kmap-cc-bar" role="group" aria-label="Filtar države na karti">${renderCountryBarHtml(model, localCountry)}</div>`
    + `<div class="kmap-summary" data-kmap-summary>${renderSummaryHtml(model)}</div>`
    + `</div>`
    + `<div class="kmap-main">`
    + `<div class="kmap-canvas-wrap" data-kmap-canvas>`
    + `<svg class="rm-svg rm-svg-expanded" viewBox="0 0 ${BASE_W} ${BASE_H}" role="img" aria-label="Uvećana karta voznog parka regije" data-kmap-svg></svg>`
    + `<div class="kmap-zoom-ctrls" role="group" aria-label="Kontrole povećanja karte">`
    + `<button type="button" class="kmap-zbtn" data-kmap-zoom="in" aria-label="Povećaj kartu" title="Povećaj (+)">+</button>`
    + `<button type="button" class="kmap-zbtn" data-kmap-zoom="out" aria-label="Smanji kartu" title="Smanji (−)">−</button>`
    + `<button type="button" class="kmap-zbtn kmap-zbtn-reset" data-kmap-zoom="reset" aria-label="Prikaži cijelu kartu" title="Cijela karta">Cijela karta</button>`
    + `</div>`
    + `<div class="kmap-legend-strip"><span><i style="background:#0EA5E9"></i>u redu</span><span><i style="background:#F59E0B"></i>servis / rok</span><span><i style="background:#EF4444"></i>kvar</span><span><i class="rm-dash"></i>otvoreni nalozi</span></div>`
    + `<ul class="sr-only kmap-sr-list" aria-label="Popis lokacija na karti" data-kmap-sr-list></ul>`
    + `</div>`
    + `<aside class="kmap-panel" aria-label="Detalji odabrane poslovnice" data-kmap-panel></aside>`
    + `</div></div>`;

  let cleanupFns = [];
  const m = modal({
    title: "Poslovnice na karti",
    cls: "modal-map-expanded",
    body: bodyHtml,
    closable: true,
    a11y: true,
    triggerEl,
    returnFocusSelector: '[data-act="f2-map-expand"]',
    onClose: () => {
      for (const fn of cleanupFns) { try { fn(); } catch { /* ignore */ } }
      cleanupFns = [];
      activeSession = null;
    },
  });

  const root = m.el;
  const svg = root.querySelector("[data-kmap-svg]");
  const canvasWrap = root.querySelector("[data-kmap-canvas]");
  const ccBar = root.querySelector(".kmap-cc-bar");
  const summaryEl = root.querySelector("[data-kmap-summary]");
  const panelEl = root.querySelector("[data-kmap-panel]");
  const srListEl = root.querySelector("[data-kmap-sr-list]");
  const zoomInBtn = root.querySelector('[data-kmap-zoom="in"]');
  const zoomOutBtn = root.querySelector('[data-kmap-zoom="out"]');

  const currentZoom = () => BASE_W / vb.w;

  function computeHitRadiusSvg() {
    const cr = svgContentRect(svg, vb);
    return Math.max(24, Math.ceil(22 / Math.max(cr.baseScale || 0.7, 0.35)));
  }

  function applyViewBox() {
    vb = clampViewBox(vb);
    const z = currentZoom();
    svg.setAttribute("viewBox", `${vb.x.toFixed(2)} ${vb.y.toFixed(2)} ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}`);
    svg.dataset.zoom = z.toFixed(3);
    const inv = 1 / z;
    const hitR = computeHitRadiusSvg();
    svg.querySelectorAll(".rm-pin-g").forEach((g) => {
      const sc = g.querySelector(".rm-pin-scale");
      if (sc) sc.setAttribute("transform", `translate(${g.dataset.px} ${g.dataset.py}) scale(${inv.toFixed(4)})`);
      const hit = g.querySelector(".rm-hit");
      if (hit) hit.setAttribute("r", String(hitR));
    });
    if (zoomInBtn) zoomInBtn.disabled = z >= MAX_ZOOM - 0.01;
    if (zoomOutBtn) zoomOutBtn.disabled = z <= MIN_ZOOM + 0.01;
  }

  function ensurePinVisible(pinKey) {
    if (!pinKey) return;
    const pin = model.pins.find((p) => p.key === pinKey);
    if (!pin) return;
    const cr = svgContentRect(svg, vb);
    if (!cr.width || !cr.height) return;

    const canvasRect = canvasWrap.getBoundingClientRect();
    const panelRect = panelEl.getBoundingClientRect();
    const zRect = root.querySelector(".kmap-zoom-ctrls")?.getBoundingClientRect();

    let safeLeft = canvasRect.left + 28;
    let safeRight = canvasRect.right - 28;
    let safeTop = canvasRect.top + 28;
    let safeBottom = canvasRect.bottom - 36;

    if (panelRect.width > 0 && panelRect.height > 0) {
      const overlapX = Math.min(canvasRect.right, panelRect.right) - Math.max(canvasRect.left, panelRect.left);
      const overlapY = Math.min(canvasRect.bottom, panelRect.bottom) - Math.max(canvasRect.top, panelRect.top);
      if (overlapX > 10 && overlapY > 10) {
        if (panelRect.top > canvasRect.top + canvasRect.height * 0.4) {
          safeBottom = Math.min(safeBottom, panelRect.top - 24);
        } else if (panelRect.left > canvasRect.left + canvasRect.width * 0.4) {
          safeRight = Math.min(safeRight, panelRect.left - 24);
        }
      }
    }
    if (zRect && zRect.width > 0 && zRect.top < safeTop + 44) {
      safeTop = Math.max(safeTop, zRect.bottom + 12);
    }

    const pt = svgToClient(svg, vb, pin.pt.x, pin.pt.y);
    let dxPx = 0;
    let dyPx = 0;
    if (pt.x < safeLeft) dxPx = pt.x - (safeLeft + Math.min(48, (safeRight - safeLeft) * 0.25));
    else if (pt.x > safeRight) dxPx = pt.x - (safeRight - Math.min(48, (safeRight - safeLeft) * 0.25));
    if (pt.y < safeTop) dyPx = pt.y - (safeTop + Math.min(48, (safeBottom - safeTop) * 0.25));
    else if (pt.y > safeBottom) dyPx = pt.y - (safeBottom - Math.min(48, (safeBottom - safeTop) * 0.25));

    if (dxPx !== 0 || dyPx !== 0) {
      vb.x += dxPx / (cr.scale || 1);
      vb.y += dyPx / (cr.scale || 1);
      applyViewBox();
    }
  }

  function captureFocusState() {
    const ae = document.activeElement;
    if (!ae || !root.contains(ae)) return null;
    if (ae.dataset?.pinKey) return { kind: "pin", key: ae.dataset.pinKey };
    if (ae.dataset && "kmapCc" in ae.dataset) return { kind: "cc", cc: ae.dataset.kmapCc || "" };
    if (ae.dataset?.srPin) return { kind: "sr", key: ae.dataset.srPin };
    if (ae.dataset?.kmapPickPin) return { kind: "pick", key: ae.dataset.kmapPickPin };
    if (ae.hasAttribute("data-kmap-clear-pin")) return { kind: "clear" };
    if (ae.dataset?.kmapOpenBranch) return { kind: "open-br", id: ae.dataset.kmapOpenBranch };
    if (ae.dataset?.kmapOpenVehicles) return { kind: "open-veh", id: ae.dataset.kmapOpenVehicles };
    return null;
  }

  function restoreFocusState(fs) {
    if (!fs) return;
    let target = null;
    if (fs.kind === "pin") {
      target = [...svg.querySelectorAll("[data-pin-key]")].find((el) => el.dataset.pinKey === fs.key)
        || panelEl.querySelector("[data-kmap-open-branch], [data-kmap-clear-pin]")
        || root.querySelector("[data-close]");
    } else if (fs.kind === "cc") {
      target = [...ccBar.querySelectorAll("[data-kmap-cc]")].find((el) => (el.dataset.kmapCc || "") === fs.cc)
        || ccBar.querySelector('[data-kmap-cc=""]')
        || root.querySelector("[data-close]");
    } else if (fs.kind === "sr") {
      target = [...srListEl.querySelectorAll("[data-sr-pin]")].find((el) => el.dataset.srPin === fs.key)
        || panelEl.querySelector("[data-kmap-open-branch], [data-kmap-clear-pin]")
        || root.querySelector("[data-close]");
    } else if (fs.kind === "pick") {
      target = panelEl.querySelector("[data-kmap-open-branch], [data-kmap-clear-pin]")
        || [...svg.querySelectorAll("[data-pin-key]")].find((el) => el.dataset.pinKey === fs.key)
        || root.querySelector("[data-close]");
    } else if (fs.kind === "clear") {
      target = panelEl.querySelector("[data-kmap-pick-pin]")
        || svg.querySelector("[data-pin-key]")
        || root.querySelector("[data-close]");
    } else if (fs.kind === "open-br") {
      target = [...panelEl.querySelectorAll("[data-kmap-open-branch]")].find((el) => el.dataset.kmapOpenBranch === fs.id)
        || panelEl.querySelector("[data-kmap-clear-pin]")
        || root.querySelector("[data-close]");
    } else if (fs.kind === "open-veh") {
      target = [...panelEl.querySelectorAll("[data-kmap-open-vehicles]")].find((el) => el.dataset.kmapOpenVehicles === fs.id)
        || panelEl.querySelector("[data-kmap-clear-pin]")
        || root.querySelector("[data-close]");
    }
    if (target) {
      try { target.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }

  function renderAll() {
    const focusState = captureFocusState();
    model = buildRegionMapModel({
      branches: currentData.branches,
      vehicles: currentData.vehicles,
      openTrips: currentData.openTrips,
      statusByVehicle: currentData.statusByVehicle,
      activeCountry: localCountry,
    });
    if (localCountry && !model.availableCountries.includes(localCountry)) {
      localCountry = "";
      model = buildRegionMapModel({
        branches: currentData.branches,
        vehicles: currentData.vehicles,
        openTrips: currentData.openTrips,
        statusByVehicle: currentData.statusByVehicle,
        activeCountry: "",
      });
    }
    if (selectedPinKey && !model.pins.some((p) => p.key === selectedPinKey)) {
      selectedPinKey = "";
    }
    const selPin = selectedPinKey ? model.pins.find((p) => p.key === selectedPinKey) || null : null;
    const hitR = computeHitRadiusSvg();
    svg.innerHTML = renderRegionMapSvgInner(model, {
      expanded: true,
      activeCountry: localCountry,
      multiCountry: false,
      selectedPinKey,
      zoom: currentZoom(),
      hitRadiusSvg: hitR,
    });
    ccBar.innerHTML = renderCountryBarHtml(model, localCountry);
    summaryEl.innerHTML = renderSummaryHtml(model);
    srListEl.innerHTML = renderSrListHtml(model);
    panelEl.innerHTML = renderDetailHtml(selPin, model);
    panelEl.classList.toggle("has-selection", !!selPin);
    applyViewBox();
    restoreFocusState(focusState);
  }

  function zoomAt(factor, clientX, clientY) {
    const z0 = currentZoom();
    const z1 = clamp(z0 * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(z1 - z0) < 0.0001) return;
    const anchor = (clientX != null && clientY != null)
      ? clientToSvg(svg, vb, clientX, clientY)
      : { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
    const newW = BASE_W / z1;
    const newH = BASE_H / z1;
    const rx = (anchor.x - vb.x) / vb.w;
    const ry = (anchor.y - vb.y) / vb.h;
    vb = clampViewBox({
      x: anchor.x - rx * newW,
      y: anchor.y - ry * newH,
      w: newW,
      h: newH,
    });
    applyViewBox();
  }

  function resetView() {
    vb = { x: 0, y: 0, w: BASE_W, h: BASE_H };
    applyViewBox();
  }

  function selectPin(key) {
    selectedPinKey = key || "";
    renderAll();
    if (selectedPinKey) {
      requestAnimationFrame(() => {
        applyViewBox();
        ensurePinVisible(selectedPinKey);
      });
    }
  }

  const pointers = new Map();
  let moved = false;
  let downPinKey = "";
  let pinchDist = 0;
  let pinchMid = null;

  const onPointerDown = (e) => {
    if (e.button && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
    try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size === 1) {
      moved = false;
      const pinG = e.target.closest?.("[data-pin-key]");
      downPinKey = pinG ? pinG.dataset.pinKey : "";
    } else if (pointers.size === 2) {
      moved = true;
      downPinKey = "";
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  };

  const onPointerMove = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const prevX = p.x;
    const prevY = p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (pointers.size === 1) {
      const distFromStart = Math.hypot(p.x - p.startX, p.y - p.startY);
      if (distFromStart >= DRAG_THRESHOLD) moved = true;
      if (moved) {
        const cr = svgContentRect(svg, vb);
        const dx = p.x - prevX;
        const dy = p.y - prevY;
        vb.x -= dx / (cr.scale || 1);
        vb.y -= dy / (cr.scale || 1);
        applyViewBox();
      }
    } else if (pointers.size === 2) {
      moved = true;
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pinchDist > 0) {
        const factor = d / pinchDist;
        zoomAt(factor, mid.x, mid.y);
      }
      if (pinchMid) {
        const cr = svgContentRect(svg, vb);
        vb.x -= (mid.x - pinchMid.x) / (cr.scale || 1);
        vb.y -= (mid.y - pinchMid.y) / (cr.scale || 1);
        applyViewBox();
      }
      pinchDist = d;
      pinchMid = mid;
    }
  };

  const onPointerUp = (e) => {
    const p = pointers.get(e.pointerId);
    if (p) {
      const dist = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
      if (dist >= DRAG_THRESHOLD) moved = true;
    }
    const wasSingle = pointers.size === 1;
    pointers.delete(e.pointerId);
    try { svg.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size < 2) { pinchDist = 0; pinchMid = null; }
    if (wasSingle && !moved) {
      const pinG = e.target.closest?.("[data-pin-key]");
      const key = pinG?.dataset?.pinKey || downPinKey;
      if (key) selectPin(key);
    }
    downPinKey = "";
  };

  const onPointerCancel = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) { pinchDist = 0; pinchMid = null; }
    downPinKey = "";
  };

  const onWheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.25 : 1 / 1.25;
    zoomAt(factor, e.clientX, e.clientY);
  };

  const onDblClick = (e) => {
    if (e.target.closest?.("[data-pin-key]")) return;
    e.preventDefault();
    if (currentZoom() >= MAX_ZOOM - 0.25) resetView();
    else zoomAt(1.6, e.clientX, e.clientY);
  };

  const onSvgKeyDown = (e) => {
    const pinG = e.target.closest?.("[data-pin-key]");
    if (!pinG) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectPin(pinG.dataset.pinKey);
    }
  };

  const onRootClick = (e) => {
    const zBtn = e.target.closest?.("[data-kmap-zoom]");
    if (zBtn) {
      const act = zBtn.dataset.kmapZoom;
      if (act === "in") zoomAt(1.5);
      else if (act === "out") zoomAt(1 / 1.5);
      else if (act === "reset") resetView();
      return;
    }
    const ccBtn = e.target.closest?.("[data-kmap-cc]");
    if (ccBtn) {
      const nextCc = ccBtn.dataset.kmapCc || "";
      if (localCountry !== nextCc) {
        localCountry = nextCc;
        renderAll();
      }
      return;
    }
    const srBtn = e.target.closest?.("[data-sr-pin]");
    if (srBtn) { selectPin(srBtn.dataset.srPin); return; }
    const pickBtn = e.target.closest?.("[data-kmap-pick-pin]");
    if (pickBtn) { selectPin(pickBtn.dataset.kmapPickPin); return; }
    if (e.target.closest?.("[data-kmap-clear-pin]")) { selectPin(""); return; }

    const navigateReplacingModal = (targetRoute) => {
      const hash = "#/" + String(targetRoute || "").replace(/^#?\//, "");
      m.close({ skipHistoryBack: true, skipFocusRestore: true });
      try {
        const nextState = { ...(history.state || {}) };
        delete nextState.__flotaModal;
        history.replaceState(nextState, "", hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      } catch {
        location.replace(hash);
      }
    };

    const openBr = e.target.closest?.("[data-kmap-open-branch]");
    if (openBr) {
      const id = openBr.dataset.kmapOpenBranch;
      navigateReplacingModal("poslovnica/" + encodeURIComponent(id));
      return;
    }
    const openVeh = e.target.closest?.("[data-kmap-open-vehicles]");
    if (openVeh) {
      const id = openVeh.dataset.kmapOpenVehicles;
      setVehiclesBranchFilter(id);
      navigateReplacingModal("vozila");
    }
  };

  const onResize = () => {
    applyViewBox();
    if (selectedPinKey) ensurePinVisible(selectedPinKey);
  };

  svg.addEventListener("pointerdown", onPointerDown);
  svg.addEventListener("pointermove", onPointerMove);
  svg.addEventListener("pointerup", onPointerUp);
  svg.addEventListener("pointercancel", onPointerCancel);
  svg.addEventListener("wheel", onWheel, { passive: false });
  svg.addEventListener("dblclick", onDblClick);
  svg.addEventListener("keydown", onSvgKeyDown);
  root.addEventListener("click", onRootClick);
  window.addEventListener("resize", onResize);

  cleanupFns.push(() => {
    svg.removeEventListener("pointerdown", onPointerDown);
    svg.removeEventListener("pointermove", onPointerMove);
    svg.removeEventListener("pointerup", onPointerUp);
    svg.removeEventListener("pointercancel", onPointerCancel);
    svg.removeEventListener("wheel", onWheel);
    svg.removeEventListener("dblclick", onDblClick);
    svg.removeEventListener("keydown", onSvgKeyDown);
    root.removeEventListener("click", onRootClick);
    window.removeEventListener("resize", onResize);
  });

  renderAll();
  requestAnimationFrame(() => applyViewBox());

  activeSession = {
    modal: m,
    updateData(nextData) {
      currentData = nextData;
      renderAll();
    },
    close() {
      m.close();
    },
  };
  return activeSession;
}
