/* Pregled flote (Korak 5: Pregled po ulogama — Uprava, Odjel, Voditelj u spojeno.html stilu) + Mobilna početna vozača. */
import {
  esc, icon, todayISO, daysUntil, relDays, fmtDate, fmtEur, fmtNum,
  plateHtml, isMachineType, fmtDateLongHr, ownershipLabel, fmtMeter, fmtMeterShort, pluralHr
} from "../util.js";
import { statusChip } from "../ui-components.js";
import { store } from "../store.js";
import * as db from "../db.js";
import { entries } from "./potvrde.js";
import { requests } from "./zahtjevi.js";
import { toast } from "../ui.js";
import { amountEurOf, fmtMoney } from "../valute.js";
import { animateTaskAccept } from "../animacije.js";
import { openExpandedMapModal, refreshExpandedMapIfOpen } from "../karta-modal.js";

export const PENDING_ACCEPT_KEY = "dh-logix-flota.pending-accept.v1";
export function readPendingAccepts(storage = globalThis.localStorage) {
  try { const arr = JSON.parse(storage?.getItem(PENDING_ACCEPT_KEY) || "[]"); return new Set(Array.isArray(arr) ? arr : []); }
  catch { return new Set(); }
}
export function queuePendingAccept(id, storage = globalThis.localStorage) {
  if (!id) return false;
  try { const s = readPendingAccepts(storage); s.add(id); storage?.setItem(PENDING_ACCEPT_KEY, JSON.stringify([...s].slice(-100))); return true; }
  catch { return false; }
}
export function clearPendingAccept(id, storage = globalThis.localStorage) {
  try { const s = readPendingAccepts(storage); s.delete(id); storage?.setItem(PENDING_ACCEPT_KEY, JSON.stringify([...s])); return true; }
  catch { return false; }
}
/** Zadatak je stvarno prihvaćen samo kad je potvrđen u zapisu (u_tijeku / odgovoreno / prihvaceno / acceptedAt). */
export function isTaskAccepted(z) {
  if (!z) return false;
  return z.stanje === "u_tijeku" || z.stanje === "odgovoreno" || z.stanje === "prihvaceno" || !!z.acceptedAt;
}
/** Prihvat čeka mrežu / slanje upravi (nije još potvrđen u bazi). */
export function isTaskAcceptPending(z, storage = globalThis.localStorage) {
  if (!z || isTaskAccepted(z)) return false;
  return readPendingAccepts(storage).has(z.id);
}
/** Trajna greška prihvata (RLS/ovlast, neispravno stanje, zapis više nije poslano/vraceno) – ponovni pokušaj ne pomaže. */
const PERMANENT_ACCEPT_CODES = new Set(["42501", "22023"]);
const PERMANENT_ACCEPT_HTTP = new Set([400, 403, 404, 409, 422]);
export function isPermanentAcceptError(e, rec) {
  if (rec && rec.stanje && !["poslano", "vraceno"].includes(rec.stanje)) return true;
  if (!e) return false;
  if (PERMANENT_ACCEPT_CODES.has(String(e.code || ""))) return true;
  if (PERMANENT_ACCEPT_HTTP.has(Number(e.status))) return true;
  return /već odgovoren|već obrađen|već prihvaćen|nije pronađen|nije u stanju/i.test(String(e.message || ""));
}
function applyAccepted(rec, res) {
  if (!rec) return;
  rec.stanje = res?.stanje || "u_tijeku";
  rec.acceptedAt = res?.acceptedAt || new Date().toISOString();
}
/**
 * Jedan pokušaj prihvata: "ok" (potvrđen), "pending" (mrežna/privremena greška – ostaje u redu, Čeka mrežu)
 * ili "failed" (trajna greška – ID se briše iz reda, bez Čeka mrežu).
 */
export async function submitAccept(id, { acceptImpl = db.acceptRequest, records = () => store.raw("zahtjevi"), storage = globalThis.localStorage, online } = {}) {
  if (!id) return { status: "failed", error: new Error("Nedostaje zahtjev.") };
  const list = typeof records === "function" ? records() : [];
  const rec = list.find((z) => z.id === id);
  if (rec && isTaskAccepted(rec)) { clearPendingAccept(id, storage); return { status: "ok", rec }; }
  if (rec && isPermanentAcceptError(null, rec)) {
    clearPendingAccept(id, storage);
    return { status: "failed", error: new Error("Zahtjev više nije moguće prihvatiti."), rec };
  }
  queuePendingAccept(id, storage);
  const isOnline = online ?? (typeof navigator === "undefined" ? true : navigator.onLine !== false);
  if (!isOnline) return { status: "pending", rec };
  try {
    const res = await acceptImpl(id);
    clearPendingAccept(id, storage);
    applyAccepted(rec, res);
    return { status: "ok", res, rec };
  } catch (error) {
    if (isPermanentAcceptError(error)) { clearPendingAccept(id, storage); return { status: "failed", error, rec }; }
    return { status: "pending", error, rec };
  }
}
/** Šalje sve prihvate zadataka na čekanju kroz RPC čim se vrati veza; trajne greške briše iz reda, mrežne ostavlja. */
export async function flushPendingAccepts({ acceptImpl = db.acceptRequest, records = () => store.raw("zahtjevi"), storage = globalThis.localStorage } = {}) {
  const pending = [...readPendingAccepts(storage)];
  if (!pending.length || typeof acceptImpl !== "function") return 0;
  let sent = 0;
  for (const id of pending) {
    const r = await submitAccept(id, { acceptImpl, records, storage, online: true });
    if (r.status === "ok") sent++;
  }
  return sent;
}
import { renderRegionMap, normalizeCountry, countryPlateCode } from "../karta-regije.js";

function driverConsumption(vehicleId) {
  const gs = store.col("troskovi")
    .filter((t) => t.vehicleId === vehicleId && t.cat === "gorivo" && +t.liters > 0 && +t.km > 0)
    .sort((a, b) => (+a.km || 0) - (+b.km || 0));
  if (gs.length < 2) return null;
  let totL = 0, totKm = 0;
  for (let i = 1; i < gs.length; i++) {
    const dk = (+gs[i].km) - (+gs[i - 1].km);
    if (dk > 20 && dk < 3000) { totKm += dk; totL += (+gs[i].liters || 0); }
  }
  return totKm > 0 ? Math.round((totL / totKm) * 1000) / 10 : null;
}

function fmtElapsed(startAt) {
  if (!startAt) return "—";
  const t = new Date(startAt).getTime();
  if (!Number.isFinite(t)) return "—";
  const mins = Math.max(1, Math.round((Date.now() - t) / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function offlineQueueBanner() {
  const off = typeof navigator !== "undefined" && navigator.onLine === false;
  const n = store.pending || 0;
  if (!off && !n) return "";
  return `<div class="drv-offline-bar" role="status">
    <span class="drv-offline-ico">${icon(off ? "wifi-off" : "cloud", "icon-sm")}</span>
    <div class="drv-offline-copy">
      <b>Čeka slanje${n ? " (" + n + ")" : ""}</b>
      <span>Poslat će se kad se vrati veza.</span>
    </div>
  </div>`;
}

let f2MapMode = "karta";
let lastOverviewMapData = null;
let f2UrgentExpanded = false;

const HR_MONTHS_SHORT = ["SIJ", "VELJ", "OŽU", "TRA", "SVI", "LIP", "SRP", "KOL", "RUJ", "LIS", "STU", "PRO"];

function fmtDayMonthHr(isoDate) {
  if (!isoDate || isoDate.length < 10) return { day: "—", mon: "" };
  const m = parseInt(isoDate.slice(5, 7), 10);
  const d = parseInt(isoDate.slice(8, 10), 10);
  return {
    day: Number.isFinite(d) ? String(d) : "—",
    mon: m >= 1 && m <= 12 ? HR_MONTHS_SHORT[m - 1] : "",
  };
}

function renderDonutSvg(counts, total) {
  const r = 52;
  const cx = 70;
  const cy = 70;
  const C = 2 * Math.PI * r;
  const segs = [
    { key: "vozi", val: counts.vozi, color: "#0EA5E9" },
    { key: "servis", val: counts.servis, color: "#F59E0B" },
    { key: "kvar", val: counts.kvar, color: "#EF4444" },
    { key: "stoji", val: counts.stoji, color: "#94A3B8" },
    { key: "nepotvrdjeno", val: counts.nepotvrdjeno || 0, color: "#64748B" },
  ].filter((s) => s.val > 0);

  let acc = 0;
  const arcs = total > 0 ? segs.map((s) => {
    const len = (s.val / total) * C;
    const gap = segs.length > 1 ? Math.min(3.5, len * 0.25) : 0;
    const dash = Math.max(0.5, len - gap);
    const offset = -acc;
    acc += len;
    return `<circle class="f2-donut-seg" style="--f2-seg-from:${(offset + dash).toFixed(2)};--f2-seg-to:${offset.toFixed(2)}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${dash.toFixed(2)} ${(C - dash).toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>`;
  }).join("") : "";

  const unverifiedOnly = counts.vozi === 0 && (counts.nepotvrdjeno || 0) > 0;
  const centerNum = unverifiedOnly ? counts.nepotvrdjeno : counts.vozi;
  const centerSub = unverifiedOnly ? "nije potvrđeno" : "u pogonu";

  return `<svg class="f2-donut-svg" viewBox="0 0 140 140" role="img" aria-label="Stanje flote: ${centerNum} od ${total} ${centerSub}">
    <circle class="f2-donut-track" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke-width="14"/>
    ${arcs}
    <text class="f2-donut-big" x="${cx}" y="${cy - 2}" text-anchor="middle">${centerNum}<tspan class="f2-donut-of">/${total}</tspan></text>
    <text class="f2-donut-sub" x="${cx}" y="${cy + 16}" text-anchor="middle">${centerSub}</text>
  </svg>`;
}

export function buildFuelSeries12(vids, canCosts, nowDate = new Date()) {
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
    const ym = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    months.push({ ym, label: HR_MONTHS_SHORT[d.getMonth()], eur: 0, liters: 0, estimated: false });
  }
  const byYm = new Map(months.map((m) => [m.ym, m]));
  if (canCosts) {
    for (const t of store.col("troskovi")) {
      if (t.cat !== "gorivo" || !vids.has(t.vehicleId) || !t.date) continue;
      const bucket = byYm.get(String(t.date).slice(0, 7));
      if (!bucket) continue;
      // F2-1: uvijek preračun u EUR preko amountEurOf (uključujući miješane EUR/BAM/RSD i negativni storno)
      bucket.eur += amountEurOf(t);
      bucket.liters += +t.liters || 0;
      if (t.rate_estimated || t.exchange_rate_fallback) bucket.estimated = true;
    }
  }
  return months;
}

function renderFuelChartSvg(series) {
  const W = 340, H = 112;
  const padL = 14, padR = 14, padT = 12, padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const vals = series.map((m) => m.eur);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(100, ...vals);
  const span = Math.max(1, maxVal - minVal);
  const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW;
  const baseY = padT + plotH - ((0 - minVal) / span) * plotH;

  const pts = series.map((m, i) => {
    const x = padL + i * stepX;
    const y = padT + plotH - ((m.eur - minVal) / span) * plotH;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, ...m };
  });

  const linePath = pts.map((p, i) => (i === 0 ? "M" : "L") + p.x + " " + p.y).join(" ");
  const areaPath = linePath + ` L${pts[pts.length - 1].x} ${baseY.toFixed(1)} L${pts[0].x} ${baseY.toFixed(1)} Z`;

  const gridLines = [0.25, 0.5, 0.75, 1].map((k) => {
    const y = (padT + plotH * k).toFixed(1);
    return `<line class="f2-fuel-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/>`;
  }).join("");

  const labels = pts.filter((_, i) => i === 0 || i === 2 || i === 4 || i === 6 || i === 8 || i === pts.length - 1).map((p) =>
    `<text class="f2-fuel-lbl" x="${p.x}" y="${H - 6}" text-anchor="middle">${p.label}</text>`
  ).join("");

  const dots = pts.map((p) =>
    `<circle class="f2-fuel-dot" cx="${p.x}" cy="${p.y}" r="2.6"><title>${p.label}: ${fmtNum(Math.round(p.eur))} € (${fmtNum(Math.round(p.liters))} l)</title></circle>`
  ).join("");

  return `<svg class="f2-fuel-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graf troška goriva za zadnjih 12 mjeseci">
    <defs>
      <linearGradient id="f2FuelGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.30"/>
        <stop offset="100%" stop-color="var(--primary)" stop-opacity="0.01"/>
      </linearGradient>
    </defs>
    ${gridLines}
    <path class="f2-fuel-area" d="${areaPath}" fill="url(#f2FuelGrad)"/>
    <path class="f2-fuel-line" pathLength="100" d="${linePath}" fill="none"/>
    ${dots}
    ${labels}
  </svg>`;
}

export function renderAdminOverview(ctx) {
  const pv = store.preview;
  const effRole = pv ? pv.dbRole : store.dbRole;
  const isVoditelj = effRole === "voditelj";
  const vodBranches = isVoditelj ? new Set(pv ? (pv.branches || []) : store.myBranches) : null;
  const scopeBranch = (v) => !vodBranches || !vodBranches.size || vodBranches.has(v.branchId);

  const vs = ctx.vehicles().filter(scopeBranch);
  const vids = new Set(vs.map((v) => v.id));
  const leased = vs.filter((v) => v.ownership === "najam" || v.ownership === "leasing");

  const canFaults = ctx.canDo("kvarovi", "pregled");
  const canDeadlines = ctx.canDo("rokovi", "pregled");
  const canCosts = !isVoditelj && ctx.canDo("troskovi", "pregled");
  const canFines = ctx.canDo("kazne", "pregled");
  // F2-3: bez prava na rokove i kvarove aplikacija ne može potvrditi da je vozilo sigurno dostupno „u pogonu”
  const statusVerified = canDeadlines && canFaults;

  const openFaults = canFaults
    ? store.col("kvarovi").filter((k) => vids.has(k.vehicleId) && k.status !== "rijeseno" && k.status !== "zatvoreno")
    : [];

  const allDeadlines = [];
  if (canDeadlines) {
    for (const r of store.col("rokovi")) {
      if (!r.date || !vids.has(r.vehicleId)) continue;
      const d = daysUntil(r.date);
      const v = ctx.vehicle(r.vehicleId);
      if (v) allDeadlines.push({ kind: "rok", v, label: r.type || "Rok", date: r.date, days: d, href: "vozilo/" + v.id });
    }
  }
  for (const v of leased) {
    if (!v.leaseUntil) continue;
    const d = daysUntil(v.leaseUntil);
    allDeadlines.push({ kind: "najam", v, label: `Istek ${ownershipLabel(v).toLowerCase()}a`, date: v.leaseUntil, days: d, href: "vozilo/" + v.id });
  }
  allDeadlines.sort((a, b) => a.days - b.days);

  const soonDeadlines = allDeadlines.filter((d) => d.days <= 30);
  const upcomingDeadlines = allDeadlines.filter((d) => d.days <= 90).slice(0, 6);

  // Vozilo s isteklom registracijom NIJE „u pogonu” (#15 pravilo)
  const expiredRegVehIds = new Set(
    allDeadlines.filter((d) => d.days < 0 && /reg/i.test(d.label)).map((d) => d.v.id)
  );
  const faultByVeh = new Map();
  for (const k of openFaults) {
    const prev = faultByVeh.get(k.vehicleId);
    const urgent = k.severity === "hitno" || k.drivable === "ne";
    if (!prev || urgent) faultByVeh.set(k.vehicleId, { urgent, k });
  }

  // Isključiva podjela stanja vozila: zbroj = ukupno vozila = prsten (F2-3: nepotvrđeno ako nema prava)
  const counts = { vozi: 0, servis: 0, kvar: 0, stoji: 0, nepotvrdjeno: 0 };
  const vehStateMap = new Map();
  for (const v of vs) {
    const f = faultByVeh.get(v.id);
    if (expiredRegVehIds.has(v.id) || v.status === "neaktivno" || v.status === "stoji") {
      counts.stoji++;
      vehStateMap.set(v.id, { key: "stoji", label: expiredRegVehIds.has(v.id) ? "Stoji · reg." : "Stoji", dot: "#94A3B8" });
    } else if (f && f.urgent) {
      counts.kvar++;
      vehStateMap.set(v.id, { key: "kvar", label: "Kvar", dot: "#EF4444" });
    } else if (v.status === "u_servisu" || f) {
      counts.servis++;
      vehStateMap.set(v.id, { key: "servis", label: "U servisu", dot: "#F59E0B" });
    } else if (!statusVerified) {
      counts.nepotvrdjeno++;
      vehStateMap.set(v.id, { key: "nepotvrdjeno", label: "Nije potvrđeno", dot: "#64748B" });
    } else {
      counts.vozi++;
      vehStateMap.set(v.id, { key: "vozi", label: "U pogonu", dot: "#0EA5E9" });
    }
  }

  // Karta + tablica poslovnica (F2-5: jednaki kontrolni zbrojevi, neraspoređeno odvojeno od Zagreba)
  const allBranches = store.raw("poslovnice");
  const scopedBranches = (isVoditelj && vodBranches?.size
    ? allBranches.filter((b) => vodBranches.has(b.id))
    : allBranches
  ).filter((b) => !store.countryFilter || normalizeCountry(b.country || b.drzava) === store.countryFilter)
   .filter((b) => !store.branchFilter || b.id === store.branchFilter);

  const openTrips = store.col("nalozi").filter((n) => n.status === "otvoren" && vids.has(n.vehicleId));
  const statusByVeh = new Map();
  for (const v of vs) {
    const st = vehStateMap.get(v.id)?.key;
    statusByVeh.set(v.id, st === "kvar" || st === "stoji" ? "bad" : st === "servis" || st === "nepotvrdjeno" ? "warn" : "ok");
  }

  const mapHtml = renderRegionMap({
    branches: scopedBranches,
    vehicles: vs,
    openTrips,
    statusByVehicle: statusByVeh,
    activeCountry: store.countryFilter,
    multiCountry: store.countries().length > 1,
  });

  lastOverviewMapData = {
    branches: scopedBranches,
    vehicles: vs,
    openTrips,
    statusByVehicle: statusByVeh,
    ctx,
  };
  refreshExpandedMapIfOpen(lastOverviewMapData);

  // Tablica poslovnica (zbroj po poslovnicama + neraspoređeno = ukupno vozila)
  const branchRows = scopedBranches.map((b) => {
    const bvs = vs.filter((v) => v.branchId === b.id);
    const active = bvs.filter((v) => vehStateMap.get(v.id)?.key === "vozi").length;
    const issues = bvs.length - active;
    const cc = normalizeCountry(b.country || b.drzava);
    return { id: b.id, name: b.name, cc, total: bvs.length, active, issues };
  }).filter((r) => r.total > 0 || scopedBranches.length <= 8);

  const scopedBranchIds = new Set(scopedBranches.map((b) => b.id));
  const unVs = vs.filter((v) => !v.branchId || !scopedBranchIds.has(v.branchId));
  if (unVs.length > 0) {
    const unAct = unVs.filter((v) => vehStateMap.get(v.id)?.key === "vozi").length;
    branchRows.push({ id: "", name: "Neraspoređeno", cc: "—", total: unVs.length, active: unAct, issues: unVs.length - unAct });
  }

  const branchTableHtml = branchRows.length
    ? `<div class="f2-br-table-wrap"><table class="f2-br-table">
        <thead><tr><th>Poslovnica</th><th>Država</th><th>Vozila</th><th>Stanje</th></tr></thead>
        <tbody>${branchRows.map((r) => `<tr>
          <td>${r.id ? `<a href="#/poslovnica/${esc(r.id)}">${esc(r.name)}</a>` : esc(r.name)}</td>
          <td><span class="f2-cc-tag">${esc(r.cc)}</span></td>
          <td class="num"><b>${r.total}</b></td>
          <td>${r.issues ? `<span class="f2-st-pill warn">${r.active} ok · ${r.issues} pažnja</span>` : `<span class="f2-st-pill ok">${r.active} u redu</span>`}</td>
        </tr>`).join("")}</tbody>
      </table></div>`
    : '<div class="empty">Nema poslovnica za odabrani filtar.</div>';

  // F2-1 & F2-4: Gorivo — 12 mjeseci samo kad canCosts === true (bez curenja potrošnje ni lažne nule)
  let fuelCardHtml = "";
  if (canCosts) {
    const fuelSeries = buildFuelSeries12(vids, true);
    const total12Eur = fuelSeries.reduce((s, m) => s + m.eur, 0);
    const total12Liters = fuelSeries.reduce((s, m) => s + m.liters, 0);
    const hasEstimated = fuelSeries.some((m) => m.estimated);
    const lastM = fuelSeries[fuelSeries.length - 1]?.eur || 0;
    const prevM = fuelSeries[fuelSeries.length - 2]?.eur || 0;
    const momPct = prevM > 0 ? Math.round(((lastM - prevM) / prevM) * 100) : null;
    const consVals = vs.map((v) => driverConsumption(v.id)).filter((n) => n != null);
    const avgCons = consVals.length ? Math.round((consVals.reduce((s, n) => s + n, 0) / consVals.length) * 10) / 10 : null;

    fuelCardHtml = `<article class="card f2-card f2-fuel-card">
        <div class="f2-card-h">
          <span class="f2-card-title">Gorivo · ${new Date().getFullYear()}.</span>
          <span class="f2-card-pill">12 mjeseci${hasEstimated ? " · procjena" : ""}</span>
        </div>
        <div class="f2-fuel-kpi">
          <strong class="f2-fuel-num">${fmtNum(Math.round(total12Eur))} €</strong>
          ${momPct != null ? `<span class="f2-fuel-delta ${momPct <= 0 ? "ok" : "warn"}">${momPct > 0 ? "+" : ""}${momPct} % mj.</span>` : `<span class="f2-fuel-delta neu">${fmtNum(Math.round(total12Liters))} l</span>`}
        </div>
        ${renderFuelChartSvg(fuelSeries)}
        <div class="f2-card-foot">
          <span>${avgCons != null ? "Prosjek <b>" + fmtNum(avgCons, 1) + " l/100 km</b>" : fmtNum(Math.round(total12Liters)) + " l ukupno"}</span>
          <a href="#/troskovi">Gorivo →</a>
        </div>
      </article>`;
  } else {
    fuelCardHtml = `<article class="card f2-card f2-fuel-card f2-card-restricted">
        <div class="f2-card-h">
          <span class="f2-card-title">Troškovi goriva</span>
          <span class="f2-card-pill">Ograničen prikaz</span>
        </div>
        <div class="f2-restricted-body">
          <p class="muted" style="margin:0">Pregled troškova i potrošnje goriva dostupan je ulogama s pravom pristupa modulu Troškovi.</p>
        </div>
        <div class="f2-card-foot">
          <span>Uloga: ${esc(isVoditelj ? "Voditelj poslovnice" : "Ograničena prava")}</span>
          <a href="#/vozila">Vozila →</a>
        </div>
      </article>`;
  }

  // Srednji red — Hitno / Treba reagirati (F2-2 prava polja kazni + F2-6 leasing km ≥90% + strogi redoslijed hitnosti)
  const urgentItems = [];

  // 1. Hitni kvarovi (prio 0) i ostali kvarovi (prio 2)
  for (const k of openFaults) {
    const v = ctx.vehicle(k.vehicleId);
    const stop = k.severity === "hitno" || k.drivable === "ne";
    urgentItems.push({
      prio: stop ? 0 : 2,
      tone: stop ? "danger" : "warn",
      kicker: stop ? "HITAN KVAR · NE VOZITI" : "PRIJAVLJEN KVAR",
      title: `${k.category ? k.category : "Kvar"}${v ? " · " + v.plate : ""}`,
      sub: `${String(k.text || "Prijavljen kvar").slice(0, 72)} · ${ctx.userName(k.driverId)}`,
      href: "zadaci",
      btn: stop ? "Pošalji na servis" : "Otvori kvar",
    });
  }

  // 2. Istekli rokovi (istekla registracija prio 0, ostali istekli prio 1)
  for (const d of allDeadlines.filter((x) => x.days < 0)) {
    const isReg = /reg/i.test(d.label);
    urgentItems.push({
      prio: isReg ? 0 : 1,
      tone: "danger",
      kicker: `ISTEKLO PRIJE ${Math.abs(d.days)} ${pluralHr(Math.abs(d.days), "DAN", "DANA", "DANA")}`,
      title: `${d.label} · ${d.v.plate}`,
      sub: `${d.v.make || ""} ${d.v.model || ""} · ${fmtDate(d.date)}`,
      href: d.href,
      btn: isReg ? "Naruči registraciju" : "Otvori rok",
    });
  }

  // 3. F2-2: Sve otvorene kazne (type === "kazna" && status === "otvoreno"), prava polja due / place i fmtMoney, bez preranog slice(0,3)
  if (canFines) {
    const openFines = store.col("kazne").filter((kz) =>
      vids.has(kz.vehicleId)
      && (kz.type || "kazna") === "kazna"
      && (kz.status || "otvoreno") === "otvoreno"
    );
    for (const kz of openFines) {
      const v = ctx.vehicle(kz.vehicleId);
      const dueStr = kz.due || "";
      const dueDays = dueStr ? daysUntil(dueStr) : null;
      const overdue = dueDays != null && dueDays < 0;
      const cur = kz.currency || "EUR";
      urgentItems.push({
        prio: overdue ? 1 : 3,
        tone: overdue ? "danger" : "warn",
        kicker: overdue ? `ROK PLAĆANJA PROŠAO (${Math.abs(dueDays)} d)` : "NEPLAĆENA KAZNA",
        title: `Kazna ${fmtMoney(+kz.amount || 0, cur)}${v ? " · " + v.plate : ""}`,
        sub: `${kz.place || "Kazna"}${dueStr ? " · rok " + fmtDate(dueStr) : ""}`,
        href: "kazne",
        btn: "Pregledaj kaznu",
      });
    }
  }

  // 4. F2-6: Leasing km prekoračenje (>= 90% od leaseKm)
  for (const v of vs) {
    const lim = +v.leaseKm || 0;
    if (lim > 0 && +v.km >= lim * 0.9) {
      const pct = Math.round((+v.km / lim) * 100);
      urgentItems.push({
        prio: pct >= 98 ? 2 : 4,
        tone: pct >= 98 ? "danger" : "warn",
        kicker: `LEASING KILOMETRI · ${pct} %`,
        title: `Leasing ${fmtNum(+v.km)} / ${fmtNum(lim)} km · ${v.plate}`,
        sub: `${v.make || ""} ${v.model || ""} · ${ctx.branchName(v.branchId) || ""}`,
        href: "vozilo/" + v.id,
        btn: "Pregledaj",
      });
    }
  }

  // 5. Skori rokovi (<= 30 dana)
  for (const d of soonDeadlines.filter((x) => x.days >= 0)) {
    urgentItems.push({
      prio: d.days <= 7 ? 3 : 4,
      tone: d.days <= 7 ? "danger" : "warn",
      kicker: `ROK ${relDays(d.days).toUpperCase()}`,
      title: `${d.label} · ${d.v.plate}`,
      sub: `${d.v.make || ""} ${d.v.model || ""} · ${fmtDate(d.date)}`,
      href: d.href,
      btn: "Zakaži",
    });
  }

  // 6. Potvrde za voditelja
  if (isVoditelj) {
    const pendingConfirms = entries(ctx).filter((e) => !e.vehicleId || vids.has(e.vehicleId));
    if (pendingConfirms.length) {
      urgentItems.push({
        prio: 4,
        tone: "warn",
        kicker: "ČEKA POTVRDU VODITELJA",
        title: `${pendingConfirms.length} unosa na potvrdi`,
        sub: "Kilometraža, gorivo i prijave vozača poslovnice",
        href: "potvrde",
        btn: "Otvori potvrde",
      });
    }
  }

  urgentItems.sort((a, b) => a.prio - b.prio);

  const visibleUrgent = f2UrgentExpanded ? urgentItems : urgentItems.slice(0, 3);
  const extraUrgent = Math.max(0, urgentItems.length - 3);

  // Donji red — Vozila (najvažnijih 6: kvar/stoji/servis/nepotvrđeno prvo, pa u pogonu)
  const stateRank = { kvar: 0, stoji: 1, servis: 2, nepotvrdjeno: 3, vozi: 4 };
  const topVehicles = vs.slice()
    .sort((a, b) => (stateRank[vehStateMap.get(a.id)?.key] ?? 9) - (stateRank[vehStateMap.get(b.id)?.key] ?? 9))
    .slice(0, 6);

  return `
  <div class="f2-dash" data-role-view="${esc(effRole)}">
    <section class="f2-dash-top" aria-label="Sažetak flote">
      <article class="card f2-card f2-donut-card">
        <div class="f2-card-h">
          <span class="f2-card-title">Stanje flote</span>
          <span class="f2-card-pill">${vs.length} ${pluralHr(vs.length, "vozilo", "vozila", "vozila")}</span>
        </div>
        <div class="f2-donut-body">
          ${renderDonutSvg(counts, vs.length)}
          <ul class="f2-donut-leg">
            <li><i style="background:#0EA5E9"></i><span><b>${counts.vozi}</b> u pogonu</span></li>
            <li><i style="background:#F59E0B"></i><span><b>${counts.servis}</b> u servisu</span></li>
            <li><i style="background:#EF4444"></i><span><b>${counts.kvar}</b> s kvarom</span></li>
            <li><i style="background:#94A3B8"></i><span><b>${counts.stoji}</b> stoji${expiredRegVehIds.size ? " · registracija" : ""}</span></li>
            ${counts.nepotvrdjeno > 0 ? `<li><i style="background:#64748B"></i><span><b>${counts.nepotvrdjeno}</b> nije potvrđeno</span></li>` : ""}
          </ul>
        </div>
      </article>

      <article class="card f2-card f2-map-card">
        <div class="f2-card-h">
          <span class="f2-card-title">Poslovnice na karti</span>
          <div class="f2-map-head-acts">
            <div class="f2-seg" role="group" aria-label="Prikaz poslovnica">
              <button type="button" class="f2-seg-btn${f2MapMode === "karta" ? " on" : ""}" data-act="f2-map-mode" data-mode="karta" aria-pressed="${f2MapMode === "karta"}">Karta</button>
              <button type="button" class="f2-seg-btn${f2MapMode === "tablica" ? " on" : ""}" data-act="f2-map-mode" data-mode="tablica" aria-pressed="${f2MapMode === "tablica"}">Tablica</button>
            </div>
            <button type="button" class="f2-map-expand-btn" data-act="f2-map-expand" aria-label="Povećaj kartu" title="Povećaj kartu"><svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg><span>Povećaj</span></button>
          </div>
        </div>
        <div class="f2-map-body">
          ${f2MapMode === "tablica" ? branchTableHtml : `<div class="f2-map-stage">${mapHtml}<button type="button" class="f2-map-mob-trigger" data-act="f2-map-expand" aria-label="Povećaj kartu"></button></div>`}
        </div>
        <div class="f2-card-foot">
          <span><b>${vs.length}</b> ${pluralHr(vs.length, "vozilo", "vozila", "vozila")} · ${scopedBranches.length} ${pluralHr(scopedBranches.length, "poslovnica", "poslovnice", "poslovnica")}${unVs.length ? " · " + unVs.length + " nerasp." : ""}</span>
          <a href="#/poslovnice">Poslovnice →</a>
        </div>
      </article>

      ${fuelCardHtml}
    </section>

    <section class="f2-dash-mid" aria-label="Hitno i treba reagirati">
      <div class="f2-sec-head">
        <div class="f2-sec-title">
          <h2>Treba reagirati</h2>
          ${urgentItems.length ? `<span class="f2-sec-count">${urgentItems.length}</span>` : ""}
        </div>
        <div class="f2-sec-acts">
          ${extraUrgent > 0 ? `<button type="button" class="f2-more-pill" data-act="f2-urgent-toggle" aria-expanded="${f2UrgentExpanded}">${f2UrgentExpanded ? "Prikaži manje" : "+" + extraUrgent + " još"}</button>` : ""}
          <a class="f2-sec-link" href="#/upozorenja">Sve →</a>
        </div>
      </div>
      ${visibleUrgent.length ? `<div class="f2-urgent-grid">${visibleUrgent.map((u) => `
        <article class="card f2-card f2-urgent-card tone-${u.tone}">
          <div class="f2-urgent-kicker"><i class="f2-u-dot"></i><span>${esc(u.kicker)}</span></div>
          <div class="f2-urgent-title">${esc(u.title)}</div>
          <div class="f2-urgent-sub">${esc(u.sub)}</div>
          <div class="f2-urgent-act"><a class="btn btn-secondary btn-small" href="#/${esc(u.href)}">${esc(u.btn)}</a></div>
        </article>`).join("")}</div>`
        : statusVerified
          ? `<div class="card f2-card f2-urgent-empty"><b>Sve je u redu</b><span>Trenutno nema hitnih kvarova, isteklih registracija ni rokova.</span></div>`
          : `<div class="card f2-card f2-urgent-empty f2-urgent-unverified"><b>Nema vidljivih upozorenja</b><span>Stanje flote nije potpuno provjereno za ovu ulogu.</span></div>`}
    </section>

    <section class="f2-dash-bot" aria-label="Vozila i sljedeći rokovi">
      <article class="card f2-card f2-veh-card">
        <div class="f2-card-h">
          <span class="f2-card-title">Vozila</span>
          <a class="f2-sec-link" href="#/vozila">Sva vozila</a>
        </div>
        ${topVehicles.length ? `<div class="f2-veh-list">${topVehicles.map((v) => {
          const st = vehStateMap.get(v.id) || { label: "U pogonu", dot: "#0EA5E9" };
          return `<a class="f2-veh-row" href="#/vozilo/${esc(v.id)}">
            <span class="f2-veh-plate">${plateHtml(v.plate, v, { sm: true })}</span>
            <span class="f2-veh-main">
              <b>${esc(v.make || "")} ${esc(v.model || "")}</b>
              <small>${esc(ctx.userName(v.driverId) || ctx.branchName(v.branchId) || "—")}</small>
            </span>
            <span class="f2-veh-km">${fmtMeterShort(v)}</span>
            <span class="f2-veh-st"><i style="background:${st.dot}"></i><span>${esc(st.label)}</span></span>
          </a>`;
        }).join("")}</div>` : '<div class="empty">Nema vozila u odabranom prikazu.</div>'}
      </article>

      <article class="card f2-card f2-dl-card">
        <div class="f2-card-h">
          <span class="f2-card-title">Sljedeći rokovi</span>
          <a class="f2-sec-link" href="#/rezervacije">Kalendar</a>
        </div>
        ${upcomingDeadlines.length ? `<div class="f2-dl-list">${upcomingDeadlines.map((d) => {
          const dm = fmtDayMonthHr(d.date);
          const tone = d.days < 0 ? "danger" : d.days <= 14 ? "warn" : "neu";
          return `<a class="f2-dl-row" href="#/${esc(d.href)}">
            <span class="f2-dl-date"><b>${esc(dm.day)}</b><small>${esc(dm.mon)}</small></span>
            <span class="f2-dl-main">
              <b>${esc(d.label)}</b>
              <small>${esc(d.v.plate)} · ${esc(d.v.make || "")} ${esc(d.v.model || "")}</small>
            </span>
            <span class="f2-dl-rem ${tone}">${esc(relDays(d.days))}</span>
          </a>`;
        }).join("")}</div>` : '<div class="empty">Nema nadolazećih rokova u sljedećih 90 dana.</div>'}
      </article>
    </section>
  </div>`;
}

function renderDriverHome(ctx) {
  const v = ctx.myVehicle();
  const firstName = String(store.user?.name || "Vozač").split(" ")[0];
  const openTrip = store.col("nalozi").find((n) => n.driverId === store.user.id && n.status === "otvoren");
  const tripFuelCount = openTrip
    ? store.col("troskovi").filter((t) => t.cat === "gorivo" && (t.tripId === openTrip.id || (t.vehicleId === openTrip.vehicleId && t.driverId === store.user.id && (t.date || "") >= (openTrip.startAt || "").slice(0, 10)))).length
    : 0;

  const myTasks = requests().filter((z) => z.driverId === store.user.id && (z.stanje === "poslano" || z.stanje === "u_tijeku" || z.stanje === "odgovoreno" || z.stanje === "vraceno"));
  const topTask = myTasks[0] || null;
  const regDeadline = v ? store.col("rokovi").filter((r) => r.vehicleId === v.id && /reg|tehni/i.test(r.type || "")).sort((a, b) => (a.date || "").localeCompare(b.date || ""))[0] : null;
  const regDays = regDeadline?.date ? daysUntil(regDeadline.date) : null;
  const cons = v ? driverConsumption(v.id) : null;

  return `<div class="drv-home">
    <div class="drv-hello-row">
      <div>
        <div class="drv-hello">Bok, ${esc(firstName)}</div>
        <div class="drv-sub">${fmtDateLongHr(todayISO())}</div>
      </div>
      ${v ? plateHtml(v.plate, v, { sm: true }) : ""}
    </div>

    ${openTrip ? `<a class="drv-live-trip" href="#/moja-voznja">
      <div class="drv-live-head"><span class="drv-live-dot"></span><span>Vožnja u tijeku · ${esc(openTrip.no || "PN")}</span><span class="drv-live-go">Zatvori →</span></div>
      <div class="drv-live-route">${esc(openTrip.route || ((openTrip.from || "") + " → " + (openTrip.to || "")))}</div>
      <div class="drv-live-sub">${esc(openTrip.purpose || "Vožnja")} · otvoreno ${esc((openTrip.startAt || "").slice(11, 16) || "danas")}</div>
      <div class="drv-live-kvs">
        <div><span>Početni km</span><b>${fmtNum(openTrip.startKm || 0)}</b></div>
        <div><span>Trajanje</span><b>${esc(fmtElapsed(openTrip.startAt))}</b></div>
        <div><span>Točenja</span><b>${tripFuelCount}</b></div>
      </div>
    </a>` : ""}

    ${v ? `<a class="drv-veh-card" href="#/moje-vozilo" style="text-decoration:none;color:inherit">
      <div class="drv-veh-top">
        <div>
          <div class="drv-veh-kicker">Moje vozilo</div>
          <div class="drv-veh-name">${esc(v.make || v.brand || "")} ${esc(v.model)}</div>
        </div>
        ${plateHtml(v.plate, v)}
      </div>
      <div class="drv-veh-meta">
        <div><span>Kilometri</span><b>${fmtMeterShort(v)}</b></div>
        <div><span>Potrošnja</span><b>${cons != null ? fmtNum(cons, 1) + " l/100" : "—"}</b></div>
        <div><span>Registracija</span><b style="${regDays != null && regDays <= 14 ? "color:var(--st-danger)" : ""}">${regDays != null ? (regDays >= 0 ? "za " + regDays + " d" : "Isteklo") : "U redu"}</b></div>
      </div>
    </a>` : `<div class="flt-card"><p class="muted" style="margin:0">Nemaš trenutno dodijeljeno vozilo. Javi se uredu.</p></div>`}

    ${topTask ? `<div class="drv-task-card">
      <div class="drv-task-kicker">Aktivni zadatak</div>
      <div class="drv-task-title">${esc(String(topTask.text || "Novi zadatak").slice(0, 120))}</div>
      <div class="drv-task-actions">
        ${isTaskAccepted(topTask)
          ? `<span class="btn btn-small" style="background:rgba(26,18,4,.15);color:#1a1204">${icon("check", "icon-sm")} Prihvaćeno</span>`
          : isTaskAcceptPending(topTask)
            ? `<span class="btn btn-small" style="background:rgba(26,18,4,.12);color:#1a1204">${icon("cloud", "icon-sm")} Čeka mrežu (prihvat na čekanju)</span><button type="button" class="btn btn-small" style="background:#1a1204;color:#fde68a" data-act="drv-accept-retry" data-id="${esc(topTask.id)}">Pokušaj ponovo</button>`
            : `<button type="button" class="btn btn-small" style="background:#1a1204;color:#fde68a" data-act="drv-accept" data-id="${esc(topTask.id)}">Prihvaćam</button>`}
        <a class="btn btn-small" style="background:rgba(26,18,4,.14);color:#1a1204" href="#/moji-zadaci/${esc(topTask.id)}">Detalji</a>
      </div>
    </div>` : ""}

    <div class="drv-grid">
      <a class="drv-tile drv-tile-danger" href="#/moj-kvar"><span class="drv-tile-ico">${icon("shield-alert", "icon-md")}</span><div><div class="drv-tile-label">Prijavi kvar</div><div class="drv-tile-sub">Slika + može li voziti</div></div></a>
      <a class="drv-tile" href="#/moje-gorivo"><span class="drv-tile-ico">${icon("fuel", "icon-md")}</span><div><div class="drv-tile-label">Točenje</div><div class="drv-tile-sub">Slikaj račun (OCR)</div></div></a>
      <a class="drv-tile" href="#/moji-km"><span class="drv-tile-ico">${icon("gauge", "icon-md")}</span><div><div class="drv-tile-label">Upiši km</div><div class="drv-tile-sub">Stanje brojila + slika</div></div></a>
      <a class="drv-tile" href="#/moja-voznja"><span class="drv-tile-ico">${icon("route", "icon-md")}</span><div><div class="drv-tile-label">Putni nalog</div><div class="drv-tile-sub">${openTrip ? "Vožnja u tijeku" : "Otvori ili zatvori vožnju"}</div></div></a>
    </div>

    ${offlineQueueBanner()}
  </div>`;
}

function renderDriverVehicle(ctx) {
  const v = ctx.myVehicle();
  if (!v) return `<div class="drv-home"><div class="flt-card"><h3>Moje vozilo</h3><p class="muted">Trenutno nemaš dodijeljeno vozilo.</p></div></div>`;
  const rokovi = store.col("rokovi").filter((r) => r.vehicleId === v.id);
  const cons = driverConsumption(v.id);
  return `<div class="drv-home">
    <div class="page-head" style="margin-bottom:4px"><div><h1 class="page-title">Moje vozilo</h1></div></div>
    <div class="flt-card">
      <div class="drv-veh-top"><div><div class="drv-veh-name">${esc(v.make || v.brand || "")} ${esc(v.model)}</div><div class="muted" style="font-size:13px">${esc(v.type || "")} · ${v.year || "—"}</div></div>${plateHtml(v.plate, v)}</div>
      <div class="drv-veh-meta" style="margin-top:12px">
        <div><span>Stanje</span><b>${fmtMeter(v)}</b></div>
        <div><span>Potrošnja</span><b>${cons != null ? fmtNum(cons, 1) + " l/100 km" : "—"}</b></div>
        <div><span>Poslovnica</span><b>${esc(ctx.branchName(v.branchId) || "—")}</b></div>
      </div>
    </div>
    <div class="flt-card"><div class="flt-card-h"><span>Rokovi vozila</span></div>${rokovi.map((r) => `<div class="vc-dl"><div class="vc-dl-t"><b>${esc(r.type || "Rok")}</b><span>do ${fmtDate(r.date)}</span></div></div>`).join("") || '<p class="muted">Nema unesenih rokova.</p>'}</div>
  </div>`;
}

function renderDriverMessages() {
  const myTasks = requests().filter((z) => z.driverId === store.user.id);
  return `<div class="drv-home"><div class="page-head" style="margin-bottom:4px"><div><h1 class="page-title">Poruke</h1></div></div>
    <div class="flt-card"><div class="list">${myTasks.map((z) => `<a class="list-item" href="#/moji-zadaci/${esc(z.id)}" style="text-decoration:none;color:inherit"><div class="grow"><div class="t">Uprava · Zadatak</div><div class="s">${esc(String(z.text || "").slice(0, 90))}</div></div>${icon("chevron-right")}</a>`).join("") || '<div class="empty">Nema poruka.</div>'}</div></div>
  </div>`;
}

export default {
  id: "danas", title: "Pregled", icon: "layout-dashboard", core: true,
  pages: [
    { route: "danas", title: "Pregled", icon: "layout-dashboard", roles: ["admin"], nav: false, render: renderAdminOverview,
      badge: (ctx) => ctx.canDo("kvarovi", "pregled") ? store.col("kvarovi").filter((k) => k.status === "novo").length : 0 },
    { route: "vozac-pocetna", title: "Početna", short: "Početna", icon: "layout-dashboard", roles: ["driver"], nav: true, navOrder: 1, bottom: true, render: renderDriverHome },
    { route: "moje-vozilo", title: "Vozilo", short: "Vozilo", icon: "truck", roles: ["driver"], nav: true, navOrder: 3, bottom: true, render: renderDriverVehicle },
    { route: "moje-poruke", title: "Poruke", short: "Poruke", icon: "users", roles: ["driver"], nav: true, navOrder: 4, bottom: true, render: renderDriverMessages },
  ],
  init(ctx) {
    const handleAccept = async (el) => {
      const id = el.dataset.id;
      if (!id) return;
      const r = await submitAccept(id);
      if (r.status === "ok") {
        animateTaskAccept(el.closest?.(".drv-task-card"), () => {
          toast("Zadatak prihvaćen");
          ctx.rerender();
          ctx.sync?.({ quiet: true });
        });
        return;
      }
      if (r.status === "failed") {
        toast("Prihvat nije uspio: " + (r.error?.message || "zahtjev više nije moguće prihvatiti"));
        ctx.rerender();
        ctx.sync?.({ quiet: true });
        return;
      }
      if (r.error) console.warn("Prihvat zadatka čeka mrežu", r.error?.message || r.error);
      toast(r.error ? "Prihvat nije poslan — čeka mrežu (možeš pokušati ponovo)" : "Nema mreže — prihvat čeka slanje upravi");
      ctx.rerender();
    };
    ctx.on("drv-accept", handleAccept);
    ctx.on("drv-accept-retry", handleAccept);
    ctx.on("f2-map-mode", (el) => {
      const m = el.dataset.mode === "tablica" ? "tablica" : "karta";
      if (f2MapMode !== m) { f2MapMode = m; ctx.rerender(); }
    });
    ctx.on("f2-map-expand", (el) => {
      if (!lastOverviewMapData) return;
      openExpandedMapModal(lastOverviewMapData, { triggerEl: el });
    });
    ctx.on("f2-urgent-toggle", () => {
      f2UrgentExpanded = !f2UrgentExpanded;
      ctx.rerender();
    });
  },
};
