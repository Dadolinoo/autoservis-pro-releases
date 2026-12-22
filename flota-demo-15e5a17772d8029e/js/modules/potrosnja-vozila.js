/* DEMO 17.12.2026: „Potrošnja po vozilu” – l/100 km po vozilu iz unosa goriva, filtar po poslovnici, prosjek flote,
   upozorenje na odstupanje > 20 % od vlastitog prosjeka ili od sličnih vozila. Samo čitanje postojećih podataka. */
import { esc, icon, fmtDate, fmtNum, fmtPct, fmtKm } from "../util.js";
import { store } from "../store.js";
import { consumptionRows, fleetAverage, DEV_LIMIT } from "../izvjestaji-calc.js";

let sort = { key: "dev", dir: -1 };
let branch = null; // null = preuzmi globalni filtar poslovnice
let onlyDev = false;

export function readData() {
  return { vozila: store.raw("vozila"), troskovi: store.raw("troskovi"), km: store.raw("km"), nalozi: store.raw("nalozi"), servisi: store.raw("servisi"), kazne: store.raw("kazne") };
}
/** Poslovnice koje korisnik smije vidjeti (voditelj samo svoje). */
export function visibleBranches(ctx) {
  const bs = ctx.branches();
  return store.isVoditelj ? bs.filter((b) => store.myBranches.includes(b.id)) : bs;
}
export function currentBranch(ctx) {
  const allowed = new Set(visibleBranches(ctx).map((b) => b.id));
  const b = branch ?? store.branchFilter ?? "";
  return b && allowed.has(b) ? b : "";
}
export function branchSelectHtml(ctx, act, cur) {
  return `<select class="select" data-change="${act}" aria-label="Poslovnica"><option value="">Sve poslovnice</option>${visibleBranches(ctx).map((b) => `<option value="${esc(b.id)}"${b.id === cur ? " selected" : ""}>${esc(b.name)}</option>`).join("")}</select>`;
}
export function scopeVehicles(ctx, b) {
  let vs = store.raw("vozila");
  if (store.isVoditelj) vs = vs.filter((v) => store.myBranches.includes(v.branchId));
  return b ? vs.filter((v) => v.branchId === b) : vs;
}

const CSS = `<style>
.gi-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:var(--card-gap);margin-bottom:var(--card-gap)}
.gi-cards .stat-number{font-size:26px}
.gi-sort{background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0;display:inline-flex;gap:4px;align-items:center}
.gi-sort .gi-arrow{opacity:.8;font-size:11px}
tr.gi-dev td{background:var(--warning-bg,rgba(251,191,36,.08))}
.gi-devlist .list-item{cursor:pointer}
.gi-note{font-size:12px;color:var(--text-muted)}
.gi-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.gi-toolbar .select{width:auto;min-width:220px;max-width:100%}
@media (max-width:700px){.gi-toolbar .select,.gi-toolbar input{width:100%;min-width:0;max-width:none}.gi-toolbar{align-items:stretch;flex-direction:column}}
</style>`;

const n1 = (x) => (Number.isFinite(x) ? fmtNum(x, 1) : "—");
const pct = (x) => (Number.isFinite(x) ? fmtPct(x) : "—");
const devScore = (r) => Math.max(Math.abs(r.devOwn ?? 0), Math.abs(r.devPeer ?? 0));

function statusBadge(r) {
  if (r.status === "nedovoljno") return `<span class="badge info">Nedovoljno podataka</span>`;
  if (r.status === "odstupanje") return `<span class="badge ${Math.max(r.devOwn ?? 0, r.devPeer ?? 0) > 0.35 ? "expired" : "expiring"}">Odstupanje</span>`;
  return `<span class="badge active">Uobičajeno</span>`;
}

const COLS = [
  ["plate", "Vozilo"], ["branch", "Poslovnica"], ["type", "Vrsta"], ["avg", "Prosjek l/100 km", 1], ["recent", "Zadnje razdoblje", 1],
  ["devOwn", "Od vlastitog prosjeka", 1], ["devPeer", "Od sličnih vozila", 1], ["liters", "Litre", 1], ["dist", "Km", 1], ["status", "Status"],
];
function val(r, key, ctx) {
  switch (key) {
    case "plate": return r.vehicle.plate || "";
    case "branch": return ctx.branchName(r.vehicle.branchId);
    case "type": return r.vehicle.type || "";
    case "status": return r.status === "odstupanje" ? 2 : r.status === "ok" ? 1 : 0;
    case "dev": return r.status === "nedovoljno" ? -1 : devScore(r);
    default: return r[key];
  }
}

export function compute(ctx) {
  const b = currentBranch(ctx);
  const data = readData();
  const ids = new Set(scopeVehicles(ctx, "").map((v) => v.id));
  // usporedba sa sličnim vozilima računa se nad svim vozilima koja korisnik vidi, prikaz se zatim filtrira po poslovnici
  const all = consumptionRows({ ...data, vozila: data.vozila.filter((v) => ids.has(v.id)) });
  const rows = b ? all.filter((r) => r.vehicle.branchId === b) : all;
  return { b, rows };
}

function render(ctx) {
  const { b, rows } = compute(ctx);
  const avg = fleetAverage(rows);
  const withData = rows.filter((r) => r.avg != null).length;
  const devs = rows.filter((r) => r.status === "odstupanje").sort((x, y) => devScore(y) - devScore(x));
  const noData = rows.filter((r) => r.status === "nedovoljno");
  const incons = rows.filter((r) => r.inconsistent > 0).length;
  let list = onlyDev ? devs : rows.slice();
  const dir = sort.dir;
  list.sort((x, y) => {
    const a = val(x, sort.key, ctx), c = val(y, sort.key, ctx);
    if (a == null && c == null) return 0; if (a == null) return 1; if (c == null) return -1;
    return (typeof a === "string" ? a.localeCompare(c, "hr", { numeric: true }) : a - c) * dir;
  });
  const th = ([k, label, numeric]) => `<th class="${numeric ? "numeric" : ""}" aria-sort="${sort.key === k ? (dir > 0 ? "ascending" : "descending") : "none"}"><button class="gi-sort" data-act="pv-sort" data-k="${k}">${label}${sort.key === k ? `<span class="gi-arrow">${dir > 0 ? "▲" : "▼"}</span>` : ""}</button></th>`;
  const why = (r) => [r.flags.includes("vlastiti") ? `zadnje razdoblje ${pct(r.devOwn)} od vlastitog prosjeka` : "", r.flags.includes("slična") ? `prosjek ${pct(r.devPeer)} od sličnih vozila (${esc(r.peerKind)}, ${n1(r.peer)} l/100 km)` : ""].filter(Boolean).join("; ");
  return `${CSS}<div class="page-head"><div><h1 class="page-title">Potrošnja po vozilu</h1><p class="page-description">Prosjek l/100 km po vozilu iz unosa goriva (litre i km točenja). Upozorenje kad zadnje razdoblje odstupa više od ${Math.round(DEV_LIMIT * 100)} % od vlastitog prosjeka ili kad prosjek vozila odstupa više od ${Math.round(DEV_LIMIT * 100)} % od sličnih vozila.</p></div></div>
  <div class="toolbar troskovi-tabs" style="margin-bottom:14px"><div class="chips"><a class="chip" href="#/troskovi">Troškovi</a>${ctx.canDo("potrosnja", "pregled") ? '<a class="chip on" href="#/potrosnja-vozila">Potrošnja po vozilu</a>' : ""}<a class="chip" href="#/izvjestaj-mjesecni">Mjesečni izvještaj</a></div></div>
  <div class="gi-toolbar"><label class="gi-note" for="pv-branch">Poslovnica</label>${branchSelectHtml(ctx, "pv-branch", b).replace("<select ", '<select id="pv-branch" ')}
    <div class="chips"><button class="chip ${onlyDev ? "" : "on"}" data-act="pv-only" data-v="0">Sva vozila</button><button class="chip ${onlyDev ? "on" : ""}" data-act="pv-only" data-v="1">Samo odstupanja</button></div></div>
  <div class="gi-cards">
    <div class="card"><div class="muted">Prosjek flote</div><div class="stat-number">${avg == null ? "—" : `${n1(avg)} <small>l/100 km</small>`}</div><div class="gi-note">ukupne litre / ukupni km, ${withData} od ${rows.length} vozila</div></div>
    <div class="card"><div class="muted">Odstupanja</div><div class="stat-number" style="${devs.length ? "color:var(--warning)" : ""}">${devs.length}</div><div class="gi-note">više od ${Math.round(DEV_LIMIT * 100)} % odstupanja</div></div>
    <div class="card"><div class="muted">Nedovoljno podataka</div><div class="stat-number">${noData.length}</div><div class="gi-note">manje od dva usporediva točenja</div></div>
  </div>
  ${incons ? `<div class="card" style="margin-bottom:var(--card-gap);border-color:var(--warning-border,var(--warning))"><b>Provjeri podatke:</b> kod ${incons} vozila km upisan pri točenju ne odgovara povijesti kilometraže. Za ta vozila potrošnja se računa samo iz usporedivih točenja ili je označena kao „Nedovoljno podataka”.</div>` : ""}
  <div class="card gi-devlist" style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>Odstupanja</h3><span class="badge ${devs.length ? "expiring" : "active"}">${devs.length}</span></div>
    <div class="list">${devs.map((r) => `<div class="list-item" data-act="v-open" data-id="${esc(r.id)}"><span class="icon-tile warning">${icon("fuel")}</span><div class="grow"><div class="t"><span class="plate">${esc(r.vehicle.plate)}</span> · ${n1(r.avg)} l/100 km</div><div class="s">${why(r)}</div></div>${statusBadge(r)}</div>`).join("") || `<div class="empty">Nema vozila s odstupanjem.</div>`}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m" id="pv-table"><thead><tr>${COLS.map(th).join("")}</tr></thead><tbody>
  ${list.map((r) => `<tr class="clickable ${r.status === "odstupanje" ? "gi-dev" : ""}" data-act="v-open" data-id="${esc(r.id)}" data-status="${r.status}"><td class="main"><span class="plate">${esc(r.vehicle.plate)}</span><div class="s">${esc(r.vehicle.make || "")} ${esc(r.vehicle.model || "")}</div></td>
    <td data-l="Poslovnica">${esc(ctx.branchName(r.vehicle.branchId))}</td><td data-l="Vrsta">${esc(r.vehicle.type || "—")}</td>
    <td class="numeric" data-l="Prosjek l/100 km">${n1(r.avg)}</td><td class="numeric" data-l="Zadnje razdoblje">${n1(r.recent)}${r.recentDate ? ` <span class="muted">(${fmtDate(r.recentDate)})</span>` : ""}</td>
    <td class="numeric" data-l="Od vlastitog prosjeka"${r.flags.includes("vlastiti") ? ' style="color:var(--warning);font-weight:600"' : ""}>${pct(r.devOwn)}</td>
    <td class="numeric" data-l="Od sličnih vozila"${r.flags.includes("slična") ? ' style="color:var(--warning);font-weight:600"' : ""}>${pct(r.devPeer)}</td>
    <td class="numeric" data-l="Litre">${r.intervals ? fmtNum(r.liters, 1) : "—"}</td><td class="numeric" data-l="Km">${r.intervals ? fmtKm(Math.round(r.dist)) : "—"}</td>
    <td data-l="Status">${statusBadge(r)}${r.note ? `<div class="gi-note">${esc(r.note)}</div>` : ""}</td></tr>`).join("") || `<tr><td colspan="10" class="empty">Nema vozila za zadani filtar.</td></tr>`}</tbody></table></div></div>`;
}

export default {
  id: "potrosnja-vozila", title: "Potrošnja po vozilu", icon: "gauge", group: "troskovi",
  pages: [{ route: "potrosnja-vozila", title: "Potrošnja po vozilu", icon: "gauge", roles: ["admin"], nav: true, navOrder: 21, visible: (ctx) => ctx.canDo("troskovi", "pregled") && ctx.canDo("potrosnja", "pregled"), render }],
  init(ctx) {
    ctx.on("pv-sort", (el) => { const k = el.dataset.k; if (sort.key === k) sort.dir = -sort.dir; else sort = { key: k, dir: ["plate", "branch", "type"].includes(k) ? 1 : -1 }; ctx.rerender(); });
    ctx.on("pv-branch", (el) => { branch = el.value; ctx.rerender(); });
    ctx.on("pv-only", (el) => { onlyDev = el.dataset.v === "1"; ctx.rerender(); });
  },
};
