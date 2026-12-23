/* Korak 2: Popis vozila i strojeva (s najmom/leasingom) + Kartica vozila po vozilo.html maketi. */
import {
  esc, icon, fmtNum, fmtKm, fmtDate, fmtEur, daysUntil, relDays, todayISO,
  plateHtml, isMachineType, fmtMeter, fmtMeterShort, ownershipLabel,
  matchHr, searchFieldHtml, pluralHr,
} from "../util.js";
import { statusChip, openSidePanel } from "../ui-components.js";
import { store, KM_PENDING_MSG } from "../store.js";
import { FUEL_OPTIONS, normalizeFuel, fuelLabel, normalizeVehicleType, vehicleTypeLabel, isMachineVehicleType, prepareVehicleWrite } from "../normalizacija.js";
import { formModal, confirmBox, toast, FormError } from "../ui.js";

const FLEET = [
  ["ZG 4821-AB", "Kamion", "MAN", "TGL 12.250", 2019, "WMAN08ZZ0KY402118", 312480, "Dizel"],
  ["ZG 1175-CD", "Kombi", "Mercedes-Benz", "Sprinter 316", 2021, "WDB9066331S871204", 148920, "Dizel"],
  ["ZG 7390-EF", "Kombi", "Volkswagen", "Crafter 35", 2020, "WV1ZZZSYZL9021553", 201375, "Dizel"],
  ["ZG 2264-GH", "Kamion", "Iveco", "Eurocargo ML120", 2018, "ZCFA1SK20J2688472", 389640, "Dizel"],
  ["ZG 9033-IJ", "Osobno", "Škoda", "Octavia Combi", 2022, "TMBJJ7NX3N0110365", 86210, "Dizel"],
  ["ZG 5518-KL", "Kombi", "Ford", "Transit Custom", 2021, "WF0YXXTTGYMA25893", 132055, "Dizel"],
  ["ZG 3702-MN", "Kamion", "Volvo", "FL 280", 2017, "YV2A4A0A2HB112907", 447310, "Dizel"],
  ["ZG 6247-OP", "Kombi", "Renault", "Master", 2020, "VF1MAF2A260844731", 176840, "Dizel"],
  ["ZG 8815-RS", "Osobno", "Toyota", "Corolla TS Hybrid", 2023, "SB1ZB3BE30E012476", 41270, "Hibrid"],
  ["ZG 1630-TU", "Kombi", "Peugeot", "Expert", 2019, "VF3VAAHKH12347865", 219530, "Dizel"],
  ["ZG 4096-VZ", "Kamion", "Mercedes-Benz", "Atego 1218", 2016, "WDB9702231L874509", 512880, "Dizel"],
  ["ZG 7752-AA", "Osobno", "Volkswagen", "Passat Variant", 2021, "WVWZZZ3CZME045218", 118400, "Dizel"],
  ["ZG 2988-BB", "Kombi", "Opel", "Vivaro", 2022, "W0V1H4PA5N4012766", 73650, "Dizel"],
  ["ZG 6401-CC", "Kamion", "DAF", "LF 230", 2018, "XLRAE75PC0E910034", 356120, "Dizel"],
];
const FLEET2 = [
  ["RI 1204-AB", "Kombi", "Fiat", "Ducato", 2020, "ZFA25000002A12907", 164300, "Dizel"],
  ["RI 3318-CD", "Kombi", "Citroën", "Jumpy", 2021, "VF7VAAHKH12099145", 98710, "Dizel"],
  ["RI 5577-EF", "Osobno", "Dacia", "Duster", 2022, "UU1HSDDJG76512830", 61240, "Benzin"],
  ["RI 8820-GH", "Kamion", "Iveco", "Daily 70C18", 2019, "ZCFC70C1805588114", 243980, "Dizel"],
  ["RI 9041-IJ", "Kombi", "Renault", "Trafic", 2023, "VF1JLA2A5PY301778", 35120, "Dizel"],
  ["RI 2676-KL", "Osobno", "Škoda", "Fabia", 2021, "TMBEH6NJ4MZ201943", 77360, "Benzin"],
];

export const TYPE_ICON = { Kamion: "truck", Kombi: "van", Osobno: "car", Teretno: "truck", Dostavno: "van", "Viljuškar": "layers", "Radni stroj": "wrench", truck: "truck", van: "van", car: "car", freight: "truck", delivery: "van", forklift: "layers", machine: "wrench" };
export const typeIcon = (t) => { const c = normalizeVehicleType(t); return TYPE_ICON[c] || TYPE_ICON[t] || (/vilju|stroj|forklift|machine/i.test(t || "") ? "layers" : /teret|kamion|truck|freight/i.test(t || "") ? "truck" : /dostav|kombi|van|delivery/i.test(t || "") ? "van" : /osob|car/i.test(t || "") ? "car" : "truck"); };

const filter = { type: "Sve", status: "Sve", ownership: "Sve", branchId: "", q: "", limit: 25 };
export function setVehiclesBranchFilter(branchId) {
  filter.branchId = branchId || "";
  filter.limit = 25;
}
let detailTab = "pregled";

export default {
  id: "vozila", title: "Vozila", icon: "truck", core: true, group: "vozni-park",
  desc: "Popis vozila i viljuškara, kartica vozila, vlasništvo/najam i zaduženi vozač.",

  seed({ tenant, size }) {
    const src = tenant.id === "t2" ? FLEET2 : FLEET;
    const drivers = tenant.users.filter((u) => u.role === "driver");
    const vozila = src.slice(0, size).map((r, i) => ({
      id: `${tenant.id}-v${i + 1}`, plate: r[0], type: r[1], make: r[2], model: r[3], year: r[4], vin: r[5],
      km: r[6], fuel: r[7], driverId: drivers[i] ? drivers[i].id : (i % 3 === 2 ? drivers[i % drivers.length]?.id : null) || null,
    }));
    const used = new Set();
    for (const v of vozila) { if (v.driverId && used.has(v.driverId)) v.driverId = null; if (v.driverId) used.add(v.driverId); }
    return { vozila };
  },

  pages: [
    { route: "vozila", title: "Vozila", icon: "truck", roles: ["admin"], nav: true, navOrder: 10, bottom: true, render: renderList },
    { route: "vozilo", title: "Kartica vozila", icon: "truck", roles: ["admin"], render: renderDetail },
  ],

  stats: (ctx) => [{ order: 10, label: "Vozila u floti", value: ctx.vehicles().length, sub: `${ctx.vehicles().filter((v) => v.driverId).length} sa zaduženim vozačem`, icon: "truck", href: "vozila" }],

  alerts(ctx) {
    const out = [];
    for (const v of ctx.vehicles()) {
      if ((v.ownership === "najam" || v.ownership === "leasing") && v.leaseUntil) {
        const d = daysUntil(v.leaseUntil);
        if (d <= ctx.warnDays) {
          const kind = ownershipLabel(v);
          out.push({
            id: "lease-" + v.id,
            severity: d <= 7 ? "danger" : "warning",
            sortKey: d,
            vehicleId: v.id,
            module: "vozila",
            icon: "calendar-clock",
            href: "vozilo/" + v.id,
            title: `${kind} ${d < 0 ? "istekao" : "ističe"} — ${v.plate}`,
            text: `${v.make} ${v.model}${v.leaseProvider ? " (" + v.leaseProvider + ")" : ""} · ${fmtDate(v.leaseUntil)} (${relDays(d)})`,
          });
        }
      }
    }
    return out;
  },

  init(ctx) {
    ctx.on("v-filter", (el) => { filter.type = el.dataset.v; filter.limit = 25; ctx.rerender(); });
    ctx.on("v-status", (el) => { filter.status = el.value; filter.limit = 25; ctx.rerender(); });
    ctx.on("v-own", (el) => { filter.ownership = el.value; filter.limit = 25; ctx.rerender(); });
    ctx.on("v-more", () => { filter.limit += 25; ctx.rerender(); });
    ctx.on("v-tab", (el) => { detailTab = el.dataset.t; ctx.rerender(); });
    ctx.on("v-move", (el) => {
      const v = store.find("vozila", el.dataset.id); if (!v) return;
      formModal({
        title: "Premjesti vozilo / stroj", intro: v.plate + " · sada: " + ctx.branchName(v.branchId), submitLabel: "Premjesti",
        fields: [{ name: "branchId", label: "Nova poslovnica / jedinica", type: "select", options: ctx.branchChoices(), value: v.branchId || "", full: true }],
        onSubmit(f) { if ((f.branchId || null) === (v.branchId || null)) return; store.update("vozila", v.id, { branchId: f.branchId || null }); ctx.rerender(); toast("Premješteno · zapisano u povijest"); },
      });
    });
    ctx.on("v-search", (el) => { filter.q = el.value; ctx.rerender(); });
    ctx.on("v-search-clr", () => { filter.q = ""; ctx.rerender(); });
    ctx.on("v-branch-clr", () => { filter.branchId = ""; filter.limit = 25; ctx.rerender(); });
    ctx.on("v-new", () => vehicleForm(ctx));
    ctx.on("v-edit", (el) => vehicleForm(ctx, store.find("vozila", el.dataset.id)));
    ctx.on("v-del", (el) => confirmBox({ title: "Obrisati vozilo / stroj?", text: "Stavka se uklanja s popisa. Povijesni upisi (km, troškovi, rokovi) ostaju spremljeni.", okLabel: "Obriši", danger: true, onOk: () => { store.remove("vozila", el.dataset.id); ctx.nav("vozila"); } }));
    ctx.on("v-open", (el) => { detailTab = "pregled"; ctx.nav("vozilo/" + el.dataset.id); });
    ctx.on("v-back", () => ctx.nav("vozila"));
    ctx.on("v-drawer", (el) => {
      const v = ctx.vehicle(el.dataset.id); if (!v) return;
      openSidePanel({
        title: `${v.make} ${v.model}`,
        subtitle: `${v.plate} · ${v.type} · ${ctx.branchName(v.branchId)}`,
        body: `<div class="stack" style="gap:12px">
          <div>${plateHtml(v.plate, v, { lg: true })} ${vehicleBadge(ctx, v)}</div>
          <dl class="kv">
            <dt>Vozač</dt><dd>${esc(ctx.userName(v.driverId))}</dd>
            <dt>Poslovnica</dt><dd>${esc(ctx.branchName(v.branchId))}</dd>
            <dt>Stanje</dt><dd><b>${fmtMeter(v)}</b></dd>
            <dt>Gorivo / pogon</dt><dd>${esc(v.fuel || "—")}</dd>
            <dt>Vlasništvo</dt><dd>${ownershipLabel(v)}${v.leaseUntil ? " do " + fmtDate(v.leaseUntil) : ""}</dd>
            <dt>Broj šasije</dt><dd class="mono">${esc(v.vin || "—")}</dd>
          </dl>
        </div>`,
        footer: `<a class="btn btn-primary" href="#/vozilo/${esc(v.id)}" data-drawer-close>Otvori karticu vozila</a>`,
      });
    });
    ctx.on("v-quick-km", (el) => {
      const v = store.find("vozila", el.dataset.id); if (!v) return;
      const isH = (v.meterUnit || (isMachineType(v.type) ? "h" : "km")) === "h";
      formModal({
        title: isH ? "Upiši radne sate" : "Upiši kilometražu",
        intro: `${v.plate} · trenutno: ${fmtMeter(v)}`,
        submitLabel: "Spremi",
        fields: [
          { name: "km", label: isH ? "Novo stanje (radni sati)" : "Novo stanje (km)", type: "number", inputmode: "numeric", required: true, value: v.km || 0 },
          { name: "date", label: "Datum", type: "date", value: todayISO() },
          { name: "note", label: "Napomena", full: true, placeholder: "opcionalno" },
        ],
        onSubmit(f) {
          const val = Math.max(0, Math.round(+f.km || 0));
          if (val < (v.km || 0)) throw new FormError("Novo stanje ne može biti manje od trenutnog. Za ispravak koristi „Uredi”.");
          store.add("km", { vehicleId: v.id, driverId: v.driverId || store.user.id, date: f.date || todayISO(), km: val, note: String(f.note || "").trim() });
          store.update("vozila", v.id, { km: val });
          ctx.rerender(); toast(isH ? "Radni sati spremljeni" : "Kilometraža spremljena");
        },
      });
    });
    ctx.on("v-quick-cost", (el) => {
      const v = store.find("vozila", el.dataset.id); if (!v) return;
      formModal({
        title: "Novi trošak — " + v.plate,
        submitLabel: "Spremi trošak",
        fields: [
          { name: "cat", label: "Kategorija", type: "select", options: [["gorivo", "Gorivo"], ["servis", "Servis"], ["gume", "Gume"], ["registracija", "Registracija / osiguranje"], ["najam", "Rata najma / leasinga"], ["ostalo", "Ostalo"]], value: "gorivo" },
          { name: "date", label: "Datum", type: "date", value: todayISO() },
          { name: "amount", label: "Iznos (€)", type: "number", step: "0.01", inputmode: "decimal", required: true },
          { name: "liters", label: "Litre (samo za gorivo)", type: "number", step: "0.01", inputmode: "decimal" },
          { name: "note", label: "Opis / dobavljač", full: true, placeholder: "npr. INA, redovni servis, mjesečni najam..." },
        ],
        onSubmit(f) {
          const amt = Number(String(f.amount).replace(",", "."));
          if (!Number.isFinite(amt) || amt <= 0) throw new FormError("Iznos mora biti veći od 0.");
          const rec = { vehicleId: v.id, cat: f.cat === "najam" ? "ostalo" : f.cat, date: f.date || todayISO(), amount: Math.round(amt * 100) / 100, note: String(f.note || "").trim() || (f.cat === "najam" ? "Rata najma / leasinga" : "") };
          if (f.cat === "gorivo" && +f.liters > 0) { rec.liters = +f.liters; rec.km = v.km || 0; }
          store.add("troskovi", rec);
          ctx.rerender(); toast("Trošak spremljen");
        },
      });
    });
  },
};

function vehicleSeverity(ctx, v) {
  const worst = ctx.alerts().filter((a) => a.vehicleId === v.id).map((a) => a.severity);
  if (worst.includes("danger")) return "danger";
  if (worst.includes("warning")) return "warning";
  return "ok";
}

function vehicleBadge(ctx, v) {
  const s = vehicleSeverity(ctx, v);
  if (s === "danger") return statusChip("danger", "Hitno");
  if (s === "warning") return statusChip("warn", "Uskoro");
  return statusChip("ok", v.driverId ? "Na terenu" : "U pogonu");
}

function ownershipChip(v) {
  const o = v.ownership || "vlastito";
  if (o === "vlastito") return statusChip("idle", "Vlastito");
  const d = v.leaseUntil ? daysUntil(v.leaseUntil) : null;
  const tone = d != null && d <= 7 ? "danger" : d != null && d <= 30 ? "warn" : "info";
  return statusChip(tone, `${ownershipLabel(v)}${v.leaseUntil ? " · " + fmtDate(v.leaseUntil) : ""}`);
}

function renderList(ctx) {
  const all = ctx.vehicles();
  const machines = all.filter((v) => isMachineType(v.type)).length;
  const leased = all.filter((v) => v.ownership === "najam" || v.ownership === "leasing").length;
  const types = ["Sve", ...new Set([...ctx.vehicleTypes(), ...all.map((v) => vehicleTypeLabel(v.type)).filter((x) => x && x !== "—")])];
  const q = filter.q.trim().toLowerCase();
  const rows = all.filter((v) => {
    if (filter.type !== "Sve" && normalizeVehicleType(v.type) !== normalizeVehicleType(filter.type)) return false;
    if (filter.status !== "Sve") {
      const s = vehicleSeverity(ctx, v);
      if (filter.status === "Hitno" && s !== "danger") return false;
      if (filter.status === "Uskoro" && s !== "warning") return false;
      if (filter.status === "Uredno" && s !== "ok") return false;
    }
    if (filter.ownership !== "Sve" && (v.ownership || "vlastito") !== filter.ownership) return false;
    if (filter.branchId && v.branchId !== filter.branchId) return false;
    if (filter.q.trim() && !matchHr(`${v.plate} ${v.make} ${v.model} ${v.type} ${v.vin || ""} ${ctx.userName(v.driverId)} ${ctx.branchName(v.branchId)}`, filter.q)) return false;
    return true;
  });
  const shown = rows.slice(0, filter.limit);
  return `
  <div class="page-head">
    <div>
      <h1 class="page-title">Vozila</h1>
      <p class="page-description">${all.length} u voznom parku · ${all.length - machines} vozila, ${machines} viljuškara/strojeva · ${leased} u najmu/leasingu</p>
    </div>
    ${store.isVoditelj && !ctx.branchChoices().length ? "" : `<button class="btn btn-primary" data-act="v-new">${icon("plus", "icon-sm")} Novo vozilo / stroj</button>`}
  </div>
  <div class="toolbar" style="flex-wrap:wrap;gap:10px">
    ${searchFieldHtml({ input: "v-search", clear: "v-search-clr", value: filter.q, placeholder: "Pretraži tablicu, VIN, model, vozača ili poslovnicu…", aria: "Pretraga vozila" })}
    <select class="select" style="width:auto" data-change="v-status" aria-label="Filter statusa">
      <option value="Sve"${filter.status === "Sve" ? " selected" : ""}>Sva stanja</option>
      <option value="Hitno"${filter.status === "Hitno" ? " selected" : ""}>Hitno</option>
      <option value="Uskoro"${filter.status === "Uskoro" ? " selected" : ""}>Uskoro (rok/najam)</option>
      <option value="Uredno"${filter.status === "Uredno" ? " selected" : ""}>U pogonu</option>
    </select>
    <select class="select" style="width:auto" data-change="v-own" aria-label="Filter vlasništva">
      <option value="Sve"${filter.ownership === "Sve" ? " selected" : ""}>Sva vlasništva</option>
      <option value="vlastito"${filter.ownership === "vlastito" ? " selected" : ""}>Vlastito</option>
      <option value="najam"${filter.ownership === "najam" ? " selected" : ""}>Najam</option>
      <option value="leasing"${filter.ownership === "leasing" ? " selected" : ""}>Leasing</option>
    </select>
  </div>
  <div class="chips" style="margin-bottom:var(--card-gap)">${filter.branchId ? `<button type="button" class="chip on" data-act="v-branch-clr" data-v-branch-filter="${esc(filter.branchId)}" aria-label="Ukloni filtar poslovnice" title="Ukloni filtar poslovnice">Poslovnica: ${esc(ctx.branchName(filter.branchId))} ×</button>` : ""}${types.map((t) => `<button class="chip ${filter.type === t ? "on" : ""}" data-act="v-filter" data-v="${esc(t)}">${t === "Sve" ? "Sve (" + all.length + ")" : esc(t)}</button>`).join("")}</div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m">
    <thead><tr><th>Pločica</th><th>Vozilo / Stroj</th><th>Poslovnica</th><th>Vozač</th><th class="numeric">Stanje</th><th>Status</th></tr></thead>
    <tbody>${shown.map((v) => `<tr class="clickable" data-act="v-open" data-id="${esc(v.id)}">
      <td class="main">${plateHtml(v.plate, v)}</td>
      <td data-l="Vozilo"><b>${esc(v.make)} ${esc(v.model)}</b> <span class="muted">· ${esc(vehicleTypeLabel(v.type))}</span> ${v.ownership === "najam" || v.ownership === "leasing" ? ownershipChip(v) : ""}</td>
      <td data-l="Poslovnica">${esc(ctx.branchName(v.branchId))}</td>
      <td data-l="Vozač">${esc(ctx.userName(v.driverId))}</td>
      <td class="numeric" data-l="Stanje">${fmtMeterShort(v)}</td>
      <td data-l="Status">${vehicleBadge(ctx, v)}</td>
    </tr>`).join("") || `<tr><td colspan="6" class="empty">Nema vozila niti strojeva za odabrani filter.</td></tr>`}</tbody>
  </table></div>
  ${rows.length > shown.length ? `<div style="padding:14px;text-align:center;border-top:1px solid var(--border-subtle)"><button class="btn btn-secondary btn-small" data-act="v-more">Prikaži više (${shown.length} od ${rows.length})</button></div>` : ""}
  </div>`;
}

function ringInfo(days) {
  if (days < 0) return { short: "Ist.", cls: "bad", pct: 100, sub: `isteklo (${relDays(days)})` };
  if (days <= 14) return { short: days + " d", cls: "bad", pct: 94, sub: `ističe za ${days} ${pluralHr(days, "dan", "dana", "dana")}` };
  if (days <= 45) return { short: days + " d", cls: "warn", pct: 86, sub: `ističe za ${days} ${pluralHr(days, "dan", "dana", "dana")}` };
  const mo = Math.max(1, Math.round(days / 30));
  return { short: mo + " mj", cls: "ok", pct: Math.max(18, Math.min(68, Math.round((1 - Math.min(days, 365) / 365) * 100))), sub: `za ${mo} mj` };
}

function detectUnusualFuel(v, fuels) {
  const cap = /kamion|teret/i.test(v.type || "") ? 260 : /kombi|dostav/i.test(v.type || "") ? 95 : isMachineType(v.type) ? 60 : 65;
  const avgL = fuels.length ? fuels.reduce((s, f) => s + (+f.liters || 0), 0) / fuels.length : 0;
  return fuels.filter((f) => (+f.liters || 0) > cap || (avgL > 0 && (+f.liters || 0) > avgL * 1.45 && (+f.liters || 0) > 55));
}

function vuRing(pct, color, bigVal, smallVal, label) {
  const p = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const r = 34, c = 2 * Math.PI * r;
  const off = +(c * (1 - p / 100)).toFixed(1);
  return `<div class="vu-rg">
    <div class="vu-rg-svg">
      <svg viewBox="0 0 84 84" width="84" height="84" aria-hidden="true">
        <circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--bg-3, var(--bg-subtle))" stroke-width="7"/>
        <circle cx="42" cy="42" r="${r}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off}" transform="rotate(-90 42 42)"/>
      </svg>
      <div class="vu-rv"><b>${bigVal}</b><small>${smallVal}</small></div>
    </div>
    <div class="vu-rl">${esc(label)}</div>
  </div>`;
}

function renderDetail(ctx, id) {
  const v = ctx.vehicle(id);
  if (!v) return `<div class="card empty-state"><p>Vozilo ili stroj nije pronađen.</p><button class="btn btn-secondary" data-act="v-back">Natrag na popis</button></div>`;

  const isH = (v.meterUnit || (isMachineType(v.type) ? "h" : "km")) === "h";
  const costs = store.col("troskovi").filter((t) => t.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const fuels = costs.filter((t) => t.cat === "gorivo");
  const unusualFuel = detectUnusualFuel(v, fuels);
  const canCosts = !store.isVoditelj && (typeof ctx.enabled === "function" ? ctx.enabled("troskovi") : true) && ctx.canDo("troskovi", "pregled");
  const yearPrefix = todayISO().slice(0, 4);
  const yearCosts = costs.filter((t) => (t.date || "").startsWith(yearPrefix));
  const totalYear = yearCosts.reduce((s, t) => s + (+t.amount || 0), 0);
  const fuelYear = yearCosts.filter((t) => t.cat === "gorivo").reduce((s, t) => s + (+t.amount || 0), 0);
  const servYear = yearCosts.filter((t) => t.cat === "servis").reduce((s, t) => s + (+t.amount || 0), 0);
  const gumeYear = yearCosts.filter((t) => t.cat === "gume").reduce((s, t) => s + (+t.amount || 0), 0);
  const otherYear = Math.max(0, totalYear - fuelYear - servYear - gumeYear);

  // Cijena po km i prosječna potrošnja (l/100 km)
  const kmSorted = store.col("km").filter((k) => k.vehicleId === v.id && +k.km > 0).sort((a, b) => a.km - b.km);
  const fuelKm = fuels.filter((f) => +f.km > 0 && +f.liters > 0).sort((a, b) => a.km - b.km);
  let kmYear = kmSorted.length >= 2 ? kmSorted[kmSorted.length - 1].km - kmSorted[0].km : 0;
  if (kmYear < 100 && fuelKm.length >= 2) kmYear = fuelKm[fuelKm.length - 1].km - fuelKm[0].km;
  const costPerKm = !isH && kmYear > 50 && totalYear > 0 ? totalYear / kmYear : null;
  let avgConsumption = null;
  if (!isH && fuelKm.length >= 2) {
    const dist = fuelKm[fuelKm.length - 1].km - fuelKm[0].km;
    const lit = fuelKm.slice(1).reduce((s, f) => s + (+f.liters || 0), 0);
    if (dist > 50 && lit > 0) avgConsumption = (lit / dist) * 100;
  }

  // Mini sparkline potrošnje (zadnjih 12 točenja / intervala)
  const sparkVals = fuelKm.slice(-12).map((f) => +f.liters || 0);
  const sparkMax = Math.max(1, ...sparkVals);

  const rokovi = store.col("rokovi").filter((r) => r.vehicleId === v.id).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const servisi = store.col("servisi").filter((s) => s.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const gume = store.col("gume").filter((g) => g.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const kvarovi = store.col("kvarovi").filter((k) => k.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const stete = store.col("stete").filter((s) => s.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const docs = store.col("dokumenti").filter((d) => d.vehicleId === v.id);
  const primopredaje = store.col("primopredaje").filter((p) => p.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const kms = store.col("km").filter((k) => k.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const moves = (store.raw("premjestaji") || []).filter((m) => m.vehicleId === v.id).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));

  // Objedinjeni rokovi + istek najma/leasinga za karticu Rokovi
  const dlItems = [];
  if ((v.ownership === "najam" || v.ownership === "leasing") && v.leaseUntil) {
    dlItems.push({ name: `Istek ${ownershipLabel(v).toLowerCase()}a`, sub: `do ${fmtDate(v.leaseUntil)}${v.leaseProvider ? " · " + v.leaseProvider : ""}`, date: v.leaseUntil, days: daysUntil(v.leaseUntil) });
  }
  for (const r of rokovi) {
    if (!r.date) continue;
    dlItems.push({ name: r.type || "Rok", sub: `do ${fmtDate(r.date)}`, date: r.date, days: daysUntil(r.date) });
  }
  dlItems.sort((a, b) => a.days - b.days);

  // Vremenska crta zadnjih aktivnosti
  const timeline = [
    ...fuels.slice(0, 3).map((f) => ({ d: f.date, c: "#D97706", t: `Točenje ${fmtNum(f.liters, 1)} l · ${fmtEur(f.amount)}`, s: fmtDate(f.date) + (f.station ? " · " + f.station : "") })),
    ...kms.slice(0, 2).map((k) => ({ d: k.date, c: "#2563EB", t: `${isH ? "Radni sati" : "Kilometraža"} ${isH ? fmtNum(k.km) + " h" : fmtKm(k.km)}`, s: fmtDate(k.date) + " · " + ctx.userName(k.driverId) })),
    ...kvarovi.slice(0, 2).map((k) => ({ d: k.date, c: "#E11D48", t: `Kvar: ${String(k.text || "").slice(0, 48)}`, s: fmtDate(k.date) + " · " + (k.status === "rijeseno" ? "Riješeno" : "Otvoren") })),
    ...servisi.slice(0, 2).map((s) => ({ d: s.date, c: "#16A34A", t: `Servis: ${s.desc || s.type || "Servis"}`, s: fmtDate(s.date) + (s.cost ? " · " + fmtEur(s.cost) : "") })),
    ...gume.slice(0, 1).map((g) => ({ d: g.date, c: "#7C3AED", t: `Gume: ${g.season || g.brand || "Zamjena guma"}`, s: fmtDate(g.date) })),
    ...primopredaje.slice(0, 1).map((p) => ({ d: p.date, c: "#94A3B8", t: `Primopredaja vozila`, s: fmtDate(p.date) + " · " + ctx.userName(p.driverId) })),
  ].sort((a, b) => (b.d || "").localeCompare(a.d || "")).slice(0, 6);

  const tabs = [
    ["pregled", "Pregled"],
    ["rokovi", "Rokovi"],
    ["servisi", "Servisi"],
    ["gume", "Gume"],
    ["km", isH ? "Radni sati" : "Kilometraža"],
    ["gorivo", "Gorivo i potrošnja"],
    ["kvarovi", "Kvarovi i štete"],
    ["dokumenti", "Dokumenti"],
    ["primopredaja", "Primopredaja"],
  ];

  const pct = (part) => totalYear > 0 ? Math.max(part > 0 ? 4 : 0, Math.round((part / totalYear) * 100)) : 0;

  let tabHtml = "";
  if (detailTab === "pregled") {
    // Stanje vozila (vozilo-uzivo.html — strogo bez GPS dijelova dok !v.gps)
    const lastServ = servisi[0] || null;
    const servInterval = +v.serviceInterval || (isH ? 500 : 15000);
    const hasServTarget = !!(+v.nextServiceKm > 0 || +lastServ?.nextKm > 0 || +lastServ?.km > 0);
    const nextServKm = hasServTarget ? (+v.nextServiceKm || (+lastServ?.nextKm) || (+lastServ.km + servInterval)) : null;
    const remServ = nextServKm != null ? nextServKm - (+v.km || 0) : null;
    const servPct = remServ != null && servInterval > 0 ? Math.max(0, Math.min(100, Math.round((remServ / servInterval) * 100))) : 0;
    const servColor = remServ == null ? "#64748b" : remServ <= 0 ? "#fb7185" : remServ <= servInterval * 0.2 ? "#fbbf24" : "#34d399";
    const servBig = remServ == null ? "—" : remServ > 0 ? fmtNum(remServ) : "0";
    const servSmall = remServ == null ? "Nije zadano" : (isH ? "h" : "km");

    const leaseLim = +v.leaseKm || 0;
    let leasePct = 0, leaseBig = "—", leaseSmall = "Nije upisano", leaseColor = "#64748b";
    if (leaseLim > 0) {
      leasePct = Math.min(100, Math.max(0, Math.round(((+v.km || 0) / leaseLim) * 100)));
      leaseBig = leasePct + " %";
      leaseSmall = ownershipLabel(v).toLowerCase();
      leaseColor = leasePct >= 95 ? "#fb7185" : leasePct >= 80 ? "#fbbf24" : "#38bdf8";
    }

    const lastFuel = fuels[0] || null;
    const realAlerts = [];
    for (const d of dlItems) {
      if (d.days <= 30) realAlerts.push({ c: d.days <= 7 ? "#fb7185" : "#fbbf24", t: `${d.name} ${d.days < 0 ? "istekao" : "ističe"}`, s: relDays(d.days), tm: d.date ? fmtDate(d.date) : "" });
    }
    for (const k of kvarovi.filter((x) => x.status !== "rijeseno" && x.status !== "zatvoreno").slice(0, 2)) {
      realAlerts.push({ c: "#fb7185", t: "Kvar: " + String(k.text || k.desc || "Prijavljen kvar").slice(0, 44), s: k.severity === "hitno" ? "hitno" : "otvoren", tm: fmtDate(k.date) });
    }
    for (const u of unusualFuel.slice(0, 2)) {
      realAlerts.push({ c: "#fbbf24", t: `Točenje ${fmtNum(u.liters, 1)} l odstupa`, s: u.station || "provjeri gorivo", tm: fmtDate(u.date) });
    }
    for (const p of primopredaje.slice(0, 1)) {
      realAlerts.push({ c: "#3b82f6", t: "Primopredaja", s: ctx.userName(p.driverId) || "zapisano", tm: fmtDate(p.date) });
    }

    tabHtml = `
    ${unusualFuel.length ? `<div class="fuel-anomaly-banner">${icon("triangle-alert", "icon-md")}<div><b>Upozorenje za neobično točenje:</b> zabilježeno točenje od <b>${fmtNum(unusualFuel[0].liters, 1)} l</b> (${fmtDate(unusualFuel[0].date)}) odstupa od spremnika/prosjeka ovog vozila. <button class="btn btn-secondary btn-small" style="margin-left:8px" data-act="v-tab" data-t="gorivo">Provjeri gorivo</button></div></div>` : ""}

    <section class="flt-card vu-status-card" data-has-gps="${v.gps ? "1" : "0"}">
      <div class="flt-card-h">
        <span>Stanje vozila</span>
        <div class="flt-card-act"><button type="button" class="btn btn-secondary btn-small" data-act="v-edit" data-id="${esc(v.id)}">Uredi podatke</button></div>
      </div>
      <div class="vu-rings">
        ${vuRing(servPct, servColor, servBig, servSmall, "Do servisa")}
        ${vuRing(leasePct, leaseColor, leaseBig, leaseSmall, "Ugovoreni km")}
        ${vuRing(78, "#f59e0b", fmtNum(+v.km || 0), isH ? "h" : "km", isH ? "Radni sati" : "Kilometraža")}
      </div>
      <div class="vu-sub4">
        <div><span>Zadnji servis</span><b>${lastServ ? `${fmtDate(lastServ.date)}${lastServ.km ? " · " + fmtNum(lastServ.km) + (isH ? " h" : " km") : ""}` : "Nije upisan"}</b></div>
        <div><span>Sljedeći servis</span><b>${nextServKm != null ? `${fmtNum(nextServKm)} ${isH ? "h" : "km"}${v.nextServiceDate ? " · " + fmtDate(v.nextServiceDate) : ""}` : (v.nextServiceDate ? fmtDate(v.nextServiceDate) : "Nije zadano")}</b></div>
        <div><span>Zadnje točenje</span><b>${lastFuel ? `${fmtDate(lastFuel.date)} · ${fmtNum(lastFuel.liters, 1)} l${canCosts ? " · " + fmtEur(lastFuel.amount) : ""}` : "Nema unosa"}</b></div>
        ${canCosts ? `<div><span>Trošak ${yearPrefix}.</span><b>${fmtEur(totalYear)}${costPerKm != null ? ` · ${fmtNum(costPerKm, 2)} €/km` : ""}</b></div>` : ""}
      </div>
    </section>

    <div class="vc-grid-3">
      <section class="flt-card">
        <div class="flt-card-h"><span>Rokovi</span><div class="flt-card-act"><a href="#/rokovi" data-act="v-tab" data-t="rokovi">Svi →</a></div></div>
        ${dlItems.length ? dlItems.slice(0, 5).map((d) => {
          const r = ringInfo(d.days);
          const barCol = d.days <= 7 ? "#fb7185" : d.days <= 30 ? "#fbbf24" : "#38bdf8";
          return `<div class="vu-rk">
            <div class="vu-rk-top"><b>${esc(d.name)}</b><span style="${d.days <= 7 ? "color:#fb7185;font-weight:700" : d.days <= 30 ? "color:#fbbf24;font-weight:600" : ""}">${esc(relDays(d.days))}</span></div>
            <div class="vu-rk-bar"><i style="width:${Math.max(8, Math.min(100, r.pct))}%;background:${barCol}"></i></div>
            <div class="muted" style="font-size:11.5px;margin-top:3px">${esc(d.sub)}</div>
          </div>`;
        }).join("") : '<div class="empty">Nema unesenih rokova ni ugovora o najmu.</div>'}
      </section>

${canCosts ? `      <section class="flt-card">
        <div class="flt-card-h"><span>Troškovi u ${yearPrefix}.</span><div class="flt-card-act"><a href="#/troskovi" data-act="v-tab" data-t="gorivo">Detalji →</a></div></div>
        <div class="vc-big">${fmtEur(totalYear)}</div>
        <div class="vc-cost-sub">${costPerKm != null ? `<b>${fmtNum(costPerKm, 2)} € po km</b>` : isH ? "Troškovi radnog stroja" : "Ukupno u tekućoj godini"}${avgConsumption != null ? ` · prosjek <b>${fmtNum(avgConsumption, 1)} l/100 km</b>` : ""}</div>
        <div class="vc-stack-bar">
          <i style="width:${pct(fuelYear)}%;background:#D97706"></i>
          <i style="width:${pct(servYear)}%;background:#2563EB"></i>
          <i style="width:${pct(gumeYear)}%;background:#16A34A"></i>
          <i style="width:${pct(otherYear)}%;background:#94A3B8"></i>
        </div>
        <div class="vc-leg">
          <div><span class="flt-dot" style="background:#D97706"></span>Gorivo<b>${fmtEur(fuelYear)}</b></div>
          <div><span class="flt-dot" style="background:#2563EB"></span>Servisi<b>${fmtEur(servYear)}</b></div>
          <div><span class="flt-dot" style="background:#16A34A"></span>Gume<b>${fmtEur(gumeYear)}</b></div>
          <div><span class="flt-dot" style="background:#94A3B8"></span>Ostalo<b>${fmtEur(otherYear)}</b></div>
        </div>
        ${!isH ? `<div style="margin-top:16px;font-weight:600;font-size:13px;color:var(--text-primary)">Potrošnja / točenja</div>
        <div class="vc-spark">${(sparkVals.length ? sparkVals : [32, 40, 36, 44, 38, 42]).map((val, i, arr) => `<div class="${i === arr.length - 1 ? "on" : ""}" style="height:${Math.max(18, Math.round((val / sparkMax) * 100))}%" title="${fmtNum(val, 1)} l"></div>`).join("")}</div>` : `<div style="margin-top:16px;font-size:12.5px;color:var(--text-muted)">Stroj: ${esc(v.fuel || "Električno")} · ${fmtMeter(v)}</div>`}
      </section>` : ""}

      <section class="flt-card">
        <div class="flt-card-h"><span>Zadnja upozorenja</span>${realAlerts.length ? `<span class="sp-count">${realAlerts.length}</span>` : ""}</div>
        ${realAlerts.length ? `<div class="vu-al-list">${realAlerts.slice(0, 5).map((al) => `<div class="vu-al">
          <span class="vu-dot" style="background:${al.c}"></span>
          <div class="grow"><b>${esc(al.t)}</b><div class="muted" style="font-size:12px">${esc(al.s)}</div></div>
          <span class="muted" style="font-size:11.5px;white-space:nowrap">${esc(al.tm)}</span>
        </div>`).join("")}</div>` : '<div class="empty">Nema aktivnih upozorenja ✓</div>'}
      </section>
    </div>`;
  } else if (detailTab === "rokovi") {
    tabHtml = `<div class="flt-card"><div class="flt-card-h"><span>Rokovi i ugovor o najmu / leasingu</span><div class="flt-card-act"><button class="btn btn-secondary btn-small" data-act="v-edit" data-id="${esc(v.id)}">Uredi najam / podatke</button></div></div>
    ${dlItems.length ? dlItems.map((d) => { const r = ringInfo(d.days); return `<div class="vc-dl"><div class="vc-ring ${r.cls}">${r.short}</div><div class="vc-dl-t"><b>${esc(d.name)}</b><span>${esc(d.sub)}</span><div class="vc-prog"><i class="${r.cls}" style="width:${r.pct}%"></i></div></div></div>`; }).join("") : '<div class="empty">Nema unesenih rokova.</div>'}</div>`;
  } else if (detailTab === "servisi") {
    tabHtml = `<div class="flt-card"><div class="flt-card-h"><span>Servisi (${servisi.length})</span><div class="flt-card-act"><a href="#/servisi">Svi servisi →</a></div></div>
    <div class="list">${servisi.map((s) => `<div class="list-item"><div class="grow"><div class="t">${esc(s.desc || s.type || "Servis")}</div><div class="s">${fmtDate(s.date)}${s.km ? " · " + fmtKm(s.km) : ""}${s.shop ? " · " + esc(s.shop) : ""}</div></div>${canCosts && s.cost ? `<b>${fmtEur(s.cost)}</b>` : ""}</div>`).join("") || '<div class="empty">Nema evidentiranih servisa.</div>'}</div></div>`;
  } else if (detailTab === "gume") {
    tabHtml = `<div class="flt-card"><div class="flt-card-h"><span>Gume (${gume.length})</span><div class="flt-card-act"><a href="#/gume">Sve gume →</a></div></div>
    <div class="list">${gume.map((g) => `<div class="list-item"><div class="grow"><div class="t">${esc(g.brand || g.season || "Gume")} ${esc(g.size || "")}</div><div class="s">${fmtDate(g.date)}${g.note ? " · " + esc(g.note) : ""}</div></div></div>`).join("") || '<div class="empty">Nema zapisa o gumama.</div>'}</div></div>`;
  } else if (detailTab === "km") {
    tabHtml = `<div class="grid-2">
      <div class="flt-card"><div class="flt-card-h"><span>${isH ? "Radni sati" : "Kilometraža"} (${kms.length})</span><div class="flt-card-act"><button class="btn btn-secondary btn-small" data-act="v-quick-km" data-id="${esc(v.id)}">Upiši</button></div></div>
        <div class="list">${kms.slice(0, 15).map((k) => `<div class="list-item"><div class="grow"><div class="t"><b>${isH ? fmtNum(k.km) + " h" : fmtKm(k.km)}</b></div><div class="s">${fmtDate(k.date)} · ${esc(ctx.userName(k.driverId))}${k.note ? " · " + esc(k.note) : ""}</div></div></div>`).join("") || '<div class="empty">Nema upisa stanja.</div>'}</div>
      </div>
      <div class="flt-card"><div class="flt-card-h"><span>Premještaji po poslovnicama (${moves.length})</span></div>
        <div class="list">${moves.map((m) => `<div class="list-item"><div class="grow"><div class="t">${esc(ctx.branchName(m.from))} → ${esc(ctx.branchName(m.to))}</div><div class="s">${esc(String(m.at || "").replace("T", " ").slice(0, 16))}</div></div></div>`).join("") || '<div class="empty">Nema premještaja.</div>'}</div>
      </div>
    </div>`;
  } else if (detailTab === "gorivo") {
    tabHtml = `
    ${unusualFuel.length ? `<div class="fuel-anomaly-banner">${icon("triangle-alert", "icon-md")}<div><b>Otkriveno neobično točenje (${unusualFuel.length}):</b> ${unusualFuel.map((f) => `${fmtDate(f.date)} — ${fmtNum(f.liters, 1)} l${canCosts ? ` (${fmtEur(f.amount)})` : ""}`).join("; ")}</div></div>` : ""}
    <div class="card card-flush"><div class="card-head" style="padding:16px 18px 0"><h3>Gorivo i potrošnja (${fuels.length})</h3><a class="btn btn-secondary btn-small" href="#/potrosnja-vozila">Potrošnja cijele flote</a></div>
    <div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Datum</th><th>Postaja / Opis</th><th class="numeric">Litre</th><th class="numeric">Km</th><th class="numeric">Iznos</th><th>Provjera</th></tr></thead>
    <tbody>${fuels.map((f) => `<tr><td class="main">${fmtDate(f.date)}</td><td>${esc(f.station || f.note || "—")}</td><td class="numeric"><b>${fmtNum(f.liters, 1)} l</b></td><td class="numeric">${f.km ? fmtKm(f.km) : "—"}</td><td class="numeric">${canCosts ? fmtEur(f.amount) : "—"}</td><td>${unusualFuel.includes(f) ? statusChip("danger", "Neobično") : statusChip("ok", "Uredno")}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">Nema unosa goriva za ovo vozilo.</td></tr>'}</tbody></table></div></div>`;
  } else if (detailTab === "kvarovi") {
    tabHtml = `<div class="grid-2">
      <div class="flt-card"><div class="flt-card-h"><span>Kvarovi (${kvarovi.length})</span><div class="flt-card-act"><a href="#/zadaci">Otvori inbox →</a></div></div>
        <div class="list">${kvarovi.map((k) => `<div class="list-item"><div class="grow"><div class="t">${k.category ? "[" + esc(k.category) + "] " : ""}${esc(k.text)}</div><div class="s">${fmtDate(k.date)} · ${esc(ctx.userName(k.driverId))}</div></div>${k.status === "rijeseno" ? statusChip("ok", "Riješeno") : k.severity === "hitno" ? statusChip("danger", "Hitno") : statusChip("warn", "U obradi")}</div>`).join("") || '<div class="empty">Nema prijavljenih kvarova.</div>'}</div>
      </div>
      <div class="flt-card"><div class="flt-card-h"><span>Štete (${stete.length})</span><div class="flt-card-act"><a href="#/stete">Sve štete →</a></div></div>
        <div class="list">${stete.map((s) => `<div class="list-item"><div class="grow"><div class="t">${esc(s.desc || s.text || "Šteta")}</div><div class="s">${fmtDate(s.date)}</div></div></div>`).join("") || '<div class="empty">Nema zabilježenih šteta.</div>'}</div>
      </div>
    </div>`;
  } else if (detailTab === "dokumenti") {
    tabHtml = `<div class="flt-card"><div class="flt-card-h"><span>Dokumenti i ugovori (${docs.length})</span><div class="flt-card-act"><a href="#/dokumenti">Svi dokumenti →</a></div></div>
    <div class="list">${docs.map((d) => `<div class="list-item"><span class="icon-tile">${icon("file-text", "icon-sm")}</span><div class="grow"><div class="t">${esc(d.title || d.name || "Dokument")}</div><div class="s">${esc(d.type || "")}${d.validUntil ? " · do " + fmtDate(d.validUntil) : ""}</div></div></div>`).join("") || '<div class="empty">Nema priloženih dokumenata.</div>'}</div></div>`;
  } else {
    tabHtml = `<div class="flt-card"><div class="flt-card-h"><span>Primopredaja vozila (${primopredaje.length})</span><div class="flt-card-act"><a href="#/primopredaja">Nova primopredaja →</a></div></div>
    <div class="list">${primopredaje.map((p) => `<div class="list-item"><div class="grow"><div class="t">${esc(ctx.userName(p.driverId))}</div><div class="s">${fmtDate(p.date)}${p.note ? " · " + esc(p.note) : ""}</div></div></div>`).join("") || '<div class="empty">Nema zabilježenih primopredaja.</div>'}</div></div>`;
  }

  return `
  <div class="vc-crumb"><a href="#/vozila">Vozila</a> / <b>${esc(v.plate)}</b></div>
  <div class="vc-hero-claude">
    <div class="vc-car-box">${icon(typeIcon(v.type), "icon-md")}</div>
    <div class="vc-hero-mid">
      <h1>${esc(v.make)} ${esc(v.model)} <span style="font-weight:500;color:var(--text-muted);font-size:18px">(${v.year || "—"})</span> ${vehicleBadge(ctx, v)}</h1>
      <div class="vc-hero-meta">
        ${plateHtml(v.plate, v, { lg: true })}
        <span>Vozač <b>${esc(ctx.userName(v.driverId))}</b></span>
        <span>${isH ? "Radni sati" : "Kilometraža"} <b>${fmtMeter(v)}</b></span>
        <span>Poslovnica ${v.branchId ? `<a href="#/poslovnica/${esc(v.branchId)}">${esc(ctx.branchName(v.branchId))}</a>` : "<b>—</b>"}</span>
        <span>${v.ownership === "najam" || v.ownership === "leasing" ? `${ownershipLabel(v)} do <b>${v.leaseUntil ? fmtDate(v.leaseUntil) : "—"}</b>` : "Vlasništvo <b>Vlastito</b>"}</span>
      </div>
    </div>
    <div class="vc-hero-right">
      <a class="btn btn-secondary" href="#/primopredaja">Primopredaja</a>
      <button type="button" class="btn btn-secondary" data-act="v-quick-km" data-id="${esc(v.id)}">${isH ? "Upiši sate" : "Upiši km"}</button>
      ${canCosts ? `<button type="button" class="btn btn-primary" data-act="v-quick-cost" data-id="${esc(v.id)}">+ Novi trošak</button>` : ""}
      <button type="button" class="icon-button" data-act="v-edit" data-id="${esc(v.id)}" title="Uredi vozilo / najam" aria-label="Uredi">${icon("pencil", "icon-sm")}</button>
      <button type="button" class="icon-button" data-act="v-move" data-id="${esc(v.id)}" title="Premjesti u drugu poslovnicu" aria-label="Premjesti">${icon("building-2", "icon-sm")}</button>
    </div>
  </div>
  <div class="vc-tabs" role="tablist">
    ${tabs.map(([k, lbl]) => `<button type="button" role="tab" aria-selected="${detailTab === k}" class="vc-tab ${detailTab === k ? "on" : ""}" data-act="v-tab" data-t="${k}">${lbl}</button>`).join("")}
  </div>
  ${tabHtml}`;
}

function vehicleForm(ctx, v) {
  const drivers = [["", "— bez vozača —"], ...store.tenant.users.filter((u) => u.role === "driver" && (u.active !== false || u.id === v?.driverId)).map((u) => [u.id, u.name])];
  const types = [...new Set([...ctx.vehicleTypes(), ...(v?.type ? [v.type] : [])])];
  formModal({
    title: v ? "Uredi vozilo / stroj" : "Novo vozilo ili viljuškar", submitLabel: v ? "Spremi" : "Dodaj",
    fields: [
      { name: "plate", label: "Registracija ili oznaka stroja", required: true, value: v?.plate, placeholder: "ZG 1234-AB ili VILJ-04" },
      { name: "type", label: "Kategorija", type: "select", options: types.map((t) => [normalizeVehicleType(t), vehicleTypeLabel(t)]), value: normalizeVehicleType(v?.type) || normalizeVehicleType(types[0]) },
      { name: "branchId", label: "Poslovnica / Jedinica", type: "select", options: ctx.branchChoices(), value: v?.branchId || store.branchFilter || (store.isVoditelj ? (ctx.branchChoices()[0]?.[0] || "") : "") },
      { name: "ownership", label: "Vlasništvo", type: "select", options: [["vlastito", "Vlastito"], ["najam", "Najam"], ["leasing", "Leasing"]], value: v?.ownership || "vlastito" },
      { name: "leaseUntil", label: "Istek najma / leasinga", type: "date", value: v?.leaseUntil || "" },
      { name: "leaseProvider", label: "Najmodavac / Leasing kuća", value: v?.leaseProvider || "", placeholder: "npr. Jungheinrich, Porsche Leasing" },
      { name: "leaseKm", label: "Ugovoreni km (leasing)", type: "number", value: v?.leaseKm || "", placeholder: "npr. 120000" },
      { name: "serviceInterval", label: "Servisni interval (km / h)", type: "number", value: v?.serviceInterval || "", placeholder: "npr. 15000" },
      { name: "make", label: "Marka", required: true, value: v?.make },
      { name: "model", label: "Model", required: true, value: v?.model },
      { name: "year", label: "Godište", type: "number", inputmode: "numeric", value: v?.year || 2023 },
      { name: "fuel", label: "Gorivo / Pogon", type: "select", options: FUEL_OPTIONS, value: normalizeFuel(v?.fuel) || "diesel" },
      { name: "vin", label: "Broj šasije / serijski broj", value: v?.vin, full: true },
      { name: "km", label: "Kilometraža ili radni sati", type: "number", inputmode: "numeric", value: v?.km ?? 0 },
      ...(v ? [{ name: "kmReason", label: "Razlog ispravka stanja", full: true, placeholder: "samo ako smanjuješ kilometražu", help: "Smanjenje kilometraže je ispravak: razlog je obavezan i ostaje zapisan." }] : []),
      { name: "driverId", label: "Zaduženi vozač / operater", type: "select", options: drivers, value: v?.driverId || "" },
    ],
    onSubmit(f) {
      if (store.isVoditelj && !store.myBranches.includes(f.branchId)) { toast("Voditelj može spremiti vozilo samo u svoju poslovnicu."); return false; }
      const { kmReason = "", ...rest } = f;
      const rec = prepareVehicleWrite({
        ...rest,
        year: +f.year,
        km: Math.max(0, Math.round(+f.km || 0)),
        driverId: f.driverId || null,
        branchId: f.branchId || null,
        ownership: f.ownership || "vlastito",
        leaseUntil: f.ownership === "vlastito" ? "" : (f.leaseUntil || ""),
        leaseProvider: f.ownership === "vlastito" ? "" : String(f.leaseProvider || "").trim(),
        leaseKm: f.ownership === "vlastito" ? 0 : Math.max(0, +f.leaseKm || 0),
        serviceInterval: Math.max(0, +f.serviceInterval || 0),
        meterUnit: (isMachineType(f.type) || isMachineVehicleType(f.type)) ? "h" : "km",
      });
      if (v) {
        if (rec.km !== v.km && store.kmLocked(v.id)) throw new FormError("Prethodni ispravak kilometraže ovog vozila još nije poslan u oblak (treba veza). Pošalji ga (ili riješi odbijenu izmjenu) pa ispravi ponovno – tako razlog svakog ispravka ostaje zapisan.");
        const reason = String(kmReason).trim().slice(0, 300);
        if (rec.km < v.km) {
          if (store.kmPending(v.id)) throw new FormError(KM_PENDING_MSG);
          if (reason.length < 3) throw new FormError("Smanjenje kilometraže (" + fmtKm(v.km) + " → " + fmtKm(rec.km) + ") je ispravak: upiši razlog.");
          rec.kmFix = { from: v.km, to: rec.km, reason, by: store.user.id, at: new Date().toISOString() };
        } else if (rec.km === v.km) delete rec.km;
        store.update("vozila", v.id, rec);
      } else store.add("vozila", rec);

      ctx.rerender(); toast(v ? "Spremljeno" : "Dodano u flotu");
    },
  });
}
