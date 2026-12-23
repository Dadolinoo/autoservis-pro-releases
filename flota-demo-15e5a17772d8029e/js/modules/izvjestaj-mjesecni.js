/* DEMO 17.12.2026: „Mjesečni izvještaj troškova” – mjesec i poslovnica, zbroj po kategoriji, po vozilu i po poslovnici,
   trošak po km; izvoz u Excel (.xlsx, lokalni SheetJS) i PDF (ispis preglednika). Samo čitanje postojećih podataka. */
import { esc, icon, fmtNum, fmtEur, fmtKm, fmtDate, todayISO, pluralHr } from "../util.js";
import { store } from "../store.js";
import { toast } from "../ui.js";
import { monthlyReport, costItems, monthsWithData, defaultMonth, monthLabel, CATS, r2, r1, prevMonth } from "../izvjestaji-calc.js";
import { readData, currentBranch, branchSelectHtml, scopeVehicles } from "./potrosnja-vozila.js";

let month = null;
let branch = null;

const CSS = `<style>
.gi-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:var(--card-gap);margin-bottom:var(--card-gap)}
.gi-cards .stat-number{font-size:26px}
.gi-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.gi-toolbar .select{width:auto;min-width:220px;max-width:100%}
.gi-note{font-size:12px;color:var(--text-muted)}
.mi-head{display:none}
.mi-toolbar-labels{}
@media (max-width:700px){.gi-toolbar .select{width:100%;min-width:0}.gi-toolbar{align-items:stretch;flex-direction:column}}
@media print{
  @page{size:A4 landscape;margin:12mm}
  .mi-head{display:flex!important;align-items:center;gap:14px;border-bottom:2px solid #F59E0B;padding-bottom:8px;margin-bottom:12px}
  .mi-head .mi-logo{font-weight:800;font-size:20px;color:#111;white-space:nowrap}.mi-head .mi-logo span{color:#D97706}
  .gi-toolbar,.page-head,.troskovi-tabs{display:none!important}
  .mi-head + .page-head{display:none!important}
  select{display:none!important}
  .gi-cards{grid-template-columns:repeat(4,1fr)!important}
  .grid-2{display:block!important}
  .data-table td,.data-table th{white-space:nowrap!important}
  .mi-head .mi-meta{margin-left:auto;text-align:right;font-size:11px;color:#333}
  .mi-section{break-inside:auto}.mi-section h3{margin:12px 0 6px}
  .data-table.cards-m thead{display:table-header-group!important}
  .data-table.cards-m{display:table!important;width:100%}.data-table.cards-m tbody{display:table-row-group!important}.data-table.cards-m tr{display:table-row!important}.data-table.cards-m td,.data-table.cards-m th{display:table-cell!important}
  .data-table.cards-m td::before{display:none!important}
  tr{break-inside:avoid}
}
</style>`;

function data() { return readData(); }
function months(d) {
  const ms = monthsWithData(costItems(d));
  const cur = todayISO().slice(0, 7);
  const set = new Set(ms); set.add(cur); set.add(prevMonth(cur));
  return [...set].sort().reverse();
}
function current(ctx) {
  const d = data();
  const m = month || defaultMonth(costItems(d), todayISO());
  const b = branch ?? currentBranch(ctx);
  const allowed = scopeVehicles(ctx, "");
  const vs = b ? allowed.filter((v) => v.branchId === b) : allowed;
  const rep = monthlyReport(d, { month: m, vehicles: vs, branches: store.raw("poslovnice"), today: todayISO(), defaultCountry: store.tenant?.settings?.country || "HR" });
  return { d, m, b, rep, branchName: b ? ctx.branchName(b) : "Sve poslovnice" };
}
const eur = (x) => (Number.isFinite(x) ? fmtEur(x) : "—");
const perkm = (x) => (Number.isFinite(x) ? `${fmtNum(x, 3)} €/km` : "—");

function render(ctx) {
  const { m, b, rep, branchName } = current(ctx);
  const ms = months(data());
  const company = store.tenant.name;
  const catRows = rep.cats.map((c) => `<tr><td class="main">${esc(CATS[c])}</td><td class="numeric" data-l="Iznos">${eur(rep.totals[c])}</td><td class="numeric" data-l="Udio">${rep.total > 0 ? fmtNum(rep.totals[c] / rep.total * 100, 1) + " %" : "—"}</td></tr>`).join("");
  return `${CSS}<div class="mi-head"><div class="mi-logo">DH-<span>Logix</span> Flota</div><div><b>Mjesečni izvještaj troškova</b><br>${esc(company)}</div><div class="mi-meta">Razdoblje: ${esc(monthLabel(m))}<br>Poslovnica: ${esc(branchName)}<br>Datum izrade: ${fmtDate(todayISO())}</div></div>
  <div class="page-head"><div><h1 class="page-title">Mjesečni izvještaj troškova</h1><p class="page-description">Troškovi po mjesecu i poslovnici: po kategoriji, po vozilu i po poslovnici, s troškom po prijeđenom kilometru. Izvoz u Excel ili PDF.</p></div></div>
  <div class="toolbar troskovi-tabs" style="margin-bottom:14px"><div class="chips"><a class="chip" href="#/troskovi">Troškovi</a>${ctx.canDo("potrosnja", "pregled") ? '<a class="chip" href="#/potrosnja-vozila">Potrošnja po vozilu</a>' : ""}<a class="chip on" href="#/izvjestaj-mjesecni">Mjesečni izvještaj</a></div></div>
  <div class="gi-toolbar"><label class="gi-note" for="mi-month">Mjesec</label><select class="select" id="mi-month" data-change="mi-month">${ms.map((x) => `<option value="${x}"${x === m ? " selected" : ""}>${esc(monthLabel(x))}</option>`).join("")}</select>
    <label class="gi-note" for="mi-branch">Poslovnica</label>${branchSelectHtml(ctx, "mi-branch", b).replace("<select ", '<select id="mi-branch" ')}
    <span style="flex:1"></span><button class="btn btn-secondary" data-act="mi-xlsx">${icon("download")} Excel (.xlsx)</button><button class="btn btn-primary" data-act="mi-pdf">${icon("printer")} PDF / ispis</button></div>
  <div class="gi-cards">
    <div class="card"><div class="muted">Ukupni troškovi · ${esc(monthLabel(m))}</div><div class="stat-number" id="mi-total">${eur(rep.total)}</div><div class="gi-note">${esc(branchName)} · ${rep.vehiclesWithCost} ${pluralHr(rep.vehiclesWithCost, "vozilo", "vozila", "vozila")} s troškom</div></div>
    <div class="card"><div class="muted">Prijeđeno</div><div class="stat-number">${rep.km > 0 ? fmtKm(Math.round(rep.km)) : "—"}</div><div class="gi-note">iz stanja km i putnih naloga</div></div>
    <div class="card"><div class="muted">Trošak po km</div><div class="stat-number">${perkm(rep.perKm)}</div><div class="gi-note">ukupni troškovi / prijeđeni km</div></div>
    <div class="card"><div class="muted">Gorivo</div><div class="stat-number">${fmtNum(rep.liters, 1)} <small>l</small></div><div class="gi-note">${eur(rep.totals.gorivo || 0)}</div></div>
  </div>
  ${rep.unassigned > 0 && !b ? `<p class="gi-note">Troškovi bez vozila (${eur(rep.unassigned)}) nisu uključeni.</p>` : ""}
  ${((rep.estimatedCount || 0) + (rep.fallbackCount || 0)) > 0 ? `<p class="gi-note">${esc(ctx.t?.("report.rateNote", { count: (rep.estimatedCount || 0) + (rep.fallbackCount || 0) }) || ("Dio troškova preračunat je po ranijem ili procijenjenom tečaju (" + ((rep.estimatedCount || 0) + (rep.fallbackCount || 0)) + ")."))}</p>` : ""}
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card card-flush mi-section"><div class="card-head" style="padding:12px 16px 0"><h3>Po kategoriji</h3></div><div class="table-scroll"><table class="data-table cards-m" id="mi-cats"><thead><tr><th>Kategorija</th><th class="numeric">Iznos</th><th class="numeric">Udio</th></tr></thead><tbody>${catRows}<tr><td class="main"><b>Ukupno</b></td><td class="numeric"><b>${eur(rep.total)}</b></td><td class="numeric"></td></tr></tbody></table></div></div>
  <div class="card card-flush mi-section"><div class="card-head" style="padding:12px 16px 0"><h3>Po poslovnici</h3></div><div class="table-scroll"><table class="data-table cards-m" id="mi-branches"><thead><tr><th>Poslovnica</th><th class="numeric">Vozila</th><th class="numeric">Ukupno</th><th class="numeric">Km</th><th class="numeric">€/km</th></tr></thead><tbody>${rep.perBranch.map((x) => `<tr><td class="main">${esc(x.name)}</td><td class="numeric" data-l="Vozila">${x.vehicles}</td><td class="numeric" data-l="Ukupno">${eur(x.total)}</td><td class="numeric" data-l="Km">${x.km > 0 ? fmtNum(Math.round(x.km)) : "—"}</td><td class="numeric" data-l="€/km">${Number.isFinite(x.perKm) ? fmtNum(x.perKm, 3) : "—"}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Nema podataka.</td></tr>`}</tbody></table></div></div></div>
  ${(rep.perCountry || []).length > 1 ? `<div class="card card-flush mi-section" style="margin-bottom:var(--card-gap)"><div class="card-head" style="padding:12px 16px 0"><h3>${esc(ctx.t?.("report.byCountry") || "Po državi")}</h3></div><div class="table-scroll"><table class="data-table cards-m" id="mi-countries"><thead><tr><th>${esc(ctx.t?.("report.country") || "Država")}</th><th class="numeric">${esc(ctx.t?.("report.vehicles") || "Vozila")}</th><th class="numeric">${esc(ctx.t?.("report.total") || "Ukupno")}</th><th class="numeric">Km</th><th class="numeric">€/km</th></tr></thead><tbody>${rep.perCountry.map((x) => `<tr><td class="main">${esc(x.country)}</td><td class="numeric" data-l="Vozila">${x.vehicles}</td><td class="numeric" data-l="Ukupno">${eur(x.total)}</td><td class="numeric" data-l="Km">${x.km > 0 ? fmtNum(Math.round(x.km)) : "—"}</td><td class="numeric" data-l="€/km">${Number.isFinite(x.perKm) ? fmtNum(x.perKm, 3) : "—"}</td></tr>`).join("")}</tbody></table></div></div>` : ""}
  <div class="card card-flush mi-section"><div class="card-head" style="padding:12px 16px 0"><h3>Po vozilu</h3></div><div class="table-scroll"><table class="data-table cards-m" id="mi-vehicles"><thead><tr><th>Vozilo</th><th>Poslovnica</th>${rep.cats.map((c) => `<th class="numeric">${esc(CATS[c])}</th>`).join("")}<th class="numeric">Ukupno</th><th class="numeric">Km</th><th class="numeric">€/km</th></tr></thead><tbody>
  ${rep.perVehicle.map((x) => `<tr class="clickable" data-act="v-open" data-id="${esc(x.id)}"><td class="main"><span class="plate">${esc(x.vehicle.plate)}</span></td><td data-l="Poslovnica">${esc(ctx.branchName(x.vehicle.branchId))}</td>${rep.cats.map((c) => `<td class="numeric" data-l="${esc(CATS[c])}">${x.cats[c] ? eur(x.cats[c]) : "—"}</td>`).join("")}<td class="numeric" data-l="Ukupno"><b>${eur(x.total)}</b></td><td class="numeric" data-l="Km">${x.km > 0 ? fmtNum(Math.round(x.km)) : "—"}</td><td class="numeric" data-l="€/km">${Number.isFinite(x.perKm) ? fmtNum(x.perKm, 3) : "—"}</td></tr>`).join("") || `<tr><td colspan="${rep.cats.length + 5}" class="empty">Nema vozila.</td></tr>`}</tbody></table></div></div>
  <p class="muted print-only" style="margin-top:12px">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</p>`;
}

async function loadXlsx() {
  if (!globalThis.XLSX) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/vendor/xlsx-0.18.5.mini.min.js"; s.onload = res; s.onerror = () => rej(new Error("xlsx")); document.head.appendChild(s); });
  return globalThis.XLSX;
}
const EUR_FMT = "#,##0.00 \"€\"", KM_FMT = "#,##0", PKM_FMT = "#,##0.000";
function sheet(XLSX, aoa, fmts, widths) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  for (let R = range.s.r; R <= range.e.r; R++) for (let C = range.s.c; C <= range.e.c; C++) {
    const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
    if (cell && cell.t === "n" && fmts[C]) cell.z = fmts[C];
  }
  ws["!cols"] = widths.map((w) => ({ wch: w }));
  return ws;
}
async function exportXlsx(ctx) {
  const { m, rep, branchName } = current(ctx);
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  const head = [["DH-Logix Flota – Mjesečni izvještaj troškova"], [store.tenant.name], [`Mjesec: ${monthLabel(m)}`], [`Poslovnica: ${branchName}`], [`Datum izrade: ${fmtDate(todayISO())}`], []];
  const cats = rep.cats;
  const s1 = [...head, ["Kategorija", "Iznos (€)", "Udio (%)"], ...cats.map((c) => [CATS[c], r2(rep.totals[c]), rep.total > 0 ? r1(rep.totals[c] / rep.total * 100) : null]), ["Ukupno", r2(rep.total), null], [],
    ["Prijeđeno (km)", Math.round(rep.km)], ["Trošak po km (€/km)", Number.isFinite(rep.perKm) ? Math.round(rep.perKm * 1000) / 1000 : null], ["Gorivo (l)", r1(rep.liters)]];
  XLSX.utils.book_append_sheet(wb, sheet(XLSX, s1, { 1: EUR_FMT }, [34, 16, 12]), "Sažetak");
  const s2 = [["Vozilo", "Marka i model", "Poslovnica", ...cats.map((c) => CATS[c] + " (€)"), "Ukupno (€)", "Km", "€/km"],
    ...rep.perVehicle.map((x) => [x.vehicle.plate, `${x.vehicle.make || ""} ${x.vehicle.model || ""}`.trim(), ctx.branchName(x.vehicle.branchId), ...cats.map((c) => r2(x.cats[c])), r2(x.total), x.km > 0 ? Math.round(x.km) : null, Number.isFinite(x.perKm) ? Math.round(x.perKm * 1000) / 1000 : null])];
  const f2 = { [3 + cats.length]: EUR_FMT, [4 + cats.length]: KM_FMT, [5 + cats.length]: PKM_FMT }; cats.forEach((_, i) => (f2[3 + i] = EUR_FMT));
  XLSX.utils.book_append_sheet(wb, sheet(XLSX, s2, f2, [14, 26, 26, ...cats.map(() => 14), 14, 10, 10]), "Po vozilu");
  const s3 = [["Poslovnica", "Vozila", ...cats.map((c) => CATS[c] + " (€)"), "Ukupno (€)", "Km", "€/km"],
    ...rep.perBranch.map((x) => [x.name, x.vehicles, ...cats.map((c) => r2(x.cats[c])), r2(x.total), x.km > 0 ? Math.round(x.km) : null, Number.isFinite(x.perKm) ? Math.round(x.perKm * 1000) / 1000 : null])];
  const f3 = { [2 + cats.length]: EUR_FMT, [3 + cats.length]: KM_FMT, [4 + cats.length]: PKM_FMT }; cats.forEach((_, i) => (f3[2 + i] = EUR_FMT));
  XLSX.utils.book_append_sheet(wb, sheet(XLSX, s3, f3, [30, 8, ...cats.map(() => 14), 14, 10, 10]), "Po poslovnici");
  if ((rep.perCountry || []).length > 1) {
    const s4 = [["Država", "Vozila", ...cats.map((c) => CATS[c] + " (€)"), "Ukupno (€)", "Km", "€/km"],
      ...rep.perCountry.map((x) => [x.country, x.vehicles, ...cats.map((c) => r2(x.cats[c])), r2(x.total), x.km > 0 ? Math.round(x.km) : null, Number.isFinite(x.perKm) ? Math.round(x.perKm * 1000) / 1000 : null])];
    XLSX.utils.book_append_sheet(wb, sheet(XLSX, s4, f3, [12, 8, ...cats.map(() => 14), 14, 10, 10]), "Po državi");
  }
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `DH-Logix-Flota-troskovi-${m}${branchName !== "Sve poslovnice" ? "-" + branchName.replace(/[^\p{L}\p{N}]+/gu, "-") : ""}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export default {
  id: "izvjestaj-mjesecni", title: "Mjesečni izvještaj", icon: "file-text", group: "troskovi",
  pages: [{ route: "izvjestaj-mjesecni", title: "Mjesečni izvještaj", icon: "file-text", roles: ["admin"], nav: true, navOrder: 51, visible: (ctx) => ctx.canDo("troskovi", "pregled"), render }],
  init(ctx) {
    ctx.on("mi-month", (el) => { month = el.value; ctx.rerender(); });
    ctx.on("mi-branch", (el) => { branch = el.value; ctx.rerender(); });
    ctx.on("mi-pdf", () => { const t = document.title; document.title = `DH-Logix Flota – Mjesečni izvještaj troškova ${current(ctx).m}`; window.print(); setTimeout(() => (document.title = t), 1000); });
    ctx.on("mi-xlsx", () => exportXlsx(ctx).catch((e) => { console.error(e); toast("Excel datoteka nije izrađena."); }));
  },
};
