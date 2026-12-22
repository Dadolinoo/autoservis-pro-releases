import { esc, icon, fmtNum, fmtKm, fmtDate } from "../util.js";
import { store, KM_PENDING_MSG } from "../store.js";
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

export const TYPE_ICON = { Kamion: "truck", Kombi: "van", Osobno: "car", Teretno: "truck", Dostavno: "van" };
export const typeIcon = (t) => TYPE_ICON[t] || (/teret|kamion/i.test(t || "") ? "truck" : /dostav|kombi/i.test(t || "") ? "van" : /osob/i.test(t || "") ? "car" : "truck");
const demoTag = (v) => v.demo ? ' <span class="demo-tag" title="Primjer vozila za prezentaciju">demo</span>' : "";

export default {
  id: "vozila", title: "Vozila", icon: "truck", core: true, group: "vozni-park",
  desc: "Popis vozila, kartica vozila, zaduženi vozač.",

  seed({ tenant, size }) {
    const src = tenant.id === "t2" ? FLEET2 : FLEET;
    const drivers = tenant.users.filter((u) => u.role === "driver");
    const vozila = src.slice(0, size).map((r, i) => ({
      id: `${tenant.id}-v${i + 1}`, plate: r[0], type: r[1], make: r[2], model: r[3], year: r[4], vin: r[5],
      km: r[6], fuel: r[7], driverId: drivers[i] ? drivers[i].id : (i % 3 === 2 ? drivers[i % drivers.length]?.id : null) || null,
    }));
    // jedan vozač = jedno vozilo (demo)
    const used = new Set();
    for (const v of vozila) { if (v.driverId && used.has(v.driverId)) v.driverId = null; if (v.driverId) used.add(v.driverId); }
    return { vozila };
  },

  pages: [
    { route: "vozila", title: "Vozila", icon: "truck", roles: ["admin"], nav: true, navOrder: 10, bottom: true, render: renderList },
    { route: "vozilo", title: "Kartica vozila", icon: "truck", roles: ["admin"], render: renderDetail },
  ],

  stats: (ctx) => [{ order: 10, label: "Vozila u floti", value: ctx.vehicles().length, sub: `${ctx.vehicles().filter((v) => v.driverId).length} sa zaduženim vozačem`, icon: "truck", href: "vozila" }],

  init(ctx) {
    ctx.on("v-filter", (el) => { filter.type = el.dataset.v; ctx.rerender(); });
    ctx.on("v-move", (el) => { const v = store.find("vozila", el.dataset.id); formModal({ title: "Premjesti vozilo", intro: v.plate + " · sada: " + ctx.branchName(v.branchId), submitLabel: "Premjesti",
      fields: [{ name: "branchId", label: "Nova poslovnica", type: "select", options: ctx.branchChoices(), value: v.branchId || "", full: true }],
      onSubmit(f) { if ((f.branchId || null) === (v.branchId || null)) return; store.update("vozila", v.id, { branchId: f.branchId || null }); ctx.rerender(); toast("Vozilo premješteno · zapisano u povijest"); } }); });
    ctx.on("v-search", (el) => { filter.q = el.value; const pos = el.selectionStart; ctx.rerender(); const n = document.querySelector('[data-input="v-search"]'); n?.focus(); n?.setSelectionRange(pos, pos); });
    ctx.on("v-new", () => vehicleForm(ctx));
    ctx.on("v-edit", (el) => vehicleForm(ctx, store.find("vozila", el.dataset.id)));
    ctx.on("v-del", (el) => confirmBox({ title: "Obrisati vozilo?", text: "Vozilo se uklanja s popisa. Upisi (km, troškovi, rokovi) ostaju spremljeni.", okLabel: "Obriši", danger: true, onOk: () => { store.remove("vozila", el.dataset.id); ctx.nav("vozila"); } }));
    ctx.on("v-open", (el) => ctx.nav("vozilo/" + el.dataset.id));
    ctx.on("v-back", () => ctx.nav("vozila"));
  },
};

const filter = { type: "Sve", q: "" };

function vehicleBadge(ctx, v) {
  const worst = (ctx.alerts().filter((a) => a.vehicleId === v.id).map((a) => a.severity));
  if (worst.includes("danger")) return `<span class="badge expired">Hitno</span>`;
  if (worst.includes("warning")) return `<span class="badge expiring">Uskoro</span>`;
  return `<span class="badge active">Uredno</span>`;
}

function renderList(ctx) {
  const all = ctx.vehicles();
  const types = ["Sve", ...new Set([...ctx.vehicleTypes(), ...all.map((v) => v.type).filter(Boolean)])];
  const q = filter.q.trim().toLowerCase();
  const rows = all.filter((v) => (filter.type === "Sve" || v.type === filter.type) &&
    (!q || `${v.plate} ${v.make} ${v.model} ${ctx.userName(v.driverId)} ${ctx.branchName(v.branchId)}`.toLowerCase().includes(q)));
  return `
  <div class="page-head"><div><h1 class="page-title">Vozila</h1><p class="page-description">${all.length} vozila u floti „${esc(store.tenant.name)}”</p></div>
    ${store.isVoditelj && !ctx.branchChoices().length ? "" : `<button class="btn btn-primary" data-act="v-new">${icon("plus")} Novo vozilo</button>`}</div>
  <div class="toolbar"><input class="input" placeholder="Pretraži po registraciji, modelu, vozaču ili poslovnici" value="${esc(filter.q)}" data-input="v-search" aria-label="Pretraga">
    <div class="chips">${types.map((t) => `<button class="chip ${filter.type === t ? "on" : ""}" data-act="v-filter" data-v="${t}">${t === "Sve" ? "Sva vozila" : t}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m">
    <thead><tr><th>Registracija</th><th>Vozilo</th><th>Vrsta</th><th>Poslovnica</th><th>Vozač</th><th class="numeric">Kilometraža</th><th>Stanje</th></tr></thead>
    <tbody>${rows.map((v) => `<tr class="clickable" data-act="v-open" data-id="${v.id}">
      <td class="main"><span class="plate">${esc(v.plate)}</span>${demoTag(v)}</td><td data-l="Vozilo">${esc(v.make)} ${esc(v.model)} <span class="muted">(${v.year})</span></td>
      <td data-l="Vrsta">${esc(v.type)}</td><td data-l="Poslovnica">${esc(ctx.branchName(v.branchId))}</td><td data-l="Vozač">${esc(ctx.userName(v.driverId))}</td>
      <td class="numeric" data-l="Km">${fmtKm(v.km)}</td><td>${vehicleBadge(ctx, v)}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">Nema vozila za zadani filtar.</td></tr>`}</tbody></table></div></div>`;
}

function renderDetail(ctx, id) {
  const v = ctx.vehicle(id);
  if (!v) return `<div class="empty">Vozilo nije pronađeno. <a href="#/vozila">Natrag na popis</a></div>`;
  const secs = ctx.MODULES.filter((m) => ctx.enabled(m.id) && m.vehicleSections).flatMap((m) => m.vehicleSections(ctx, v));
  return `
  <div class="page-head"><div class="row"><button class="icon-button" data-act="v-back" aria-label="Natrag">${icon("arrow-left", "icon-md")}</button>
    <div><h1 class="page-title"><span class="plate">${esc(v.plate)}</span></h1><p class="page-description">${esc(v.make)} ${esc(v.model)} · ${v.year} · ${esc(v.type)}${demoTag(v)}</p></div></div>
    <div class="row">${vehicleBadge(ctx, v)}<button class="btn btn-secondary" data-act="v-move" data-id="${v.id}">${icon("building-2")} Premjesti</button><button class="btn btn-secondary" data-act="v-edit" data-id="${v.id}">${icon("pencil")} Uredi</button><button class="btn btn-secondary" data-act="v-del" data-id="${v.id}" aria-label="Obriši">${icon("trash-2")}</button></div></div>
  <div class="grid-2">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Osnovni podaci</h3></div><dl class="kv">
        <dt>Registracija</dt><dd class="plate">${esc(v.plate)}</dd><dt>Marka i model</dt><dd>${esc(v.make)} ${esc(v.model)}</dd>
        <dt>Godište</dt><dd>${v.year}</dd><dt>Vrsta</dt><dd>${esc(v.type)}</dd><dt>Poslovnica</dt><dd>${v.branchId ? `<a href="#/poslovnica/${esc(v.branchId)}">${esc(ctx.branchName(v.branchId))}</a>` : "—"}</dd><dt>Gorivo</dt><dd>${esc(v.fuel)}</dd>
        <dt>Broj šasije</dt><dd>${esc(v.vin)}</dd><dt>Kilometraža</dt><dd><b>${fmtKm(v.km)}</b></dd><dt>Zaduženi vozač</dt><dd>${esc(ctx.userName(v.driverId))}</dd></dl></div>
      ${secs.filter((s) => s.col !== "side").map((s) => s.html).join("")}
    </div>
    <div class="stack">${secs.filter((s) => s.col === "side").map((s) => s.html).join("")}</div>
  </div>`;
}

function vehicleForm(ctx, v) {
  const drivers = [["", "— bez vozača —"], ...store.tenant.users.filter((u) => u.role === "driver" && (u.active !== false || u.id === v?.driverId)).map((u) => [u.id, u.name])];
  const types = [...new Set([...ctx.vehicleTypes(), ...(v?.type ? [v.type] : [])])];
  formModal({
    title: v ? "Uredi vozilo" : "Novo vozilo", submitLabel: v ? "Spremi" : "Dodaj vozilo",
    fields: [
      { name: "plate", label: "Registracija", required: true, value: v?.plate, placeholder: "ZG 1234-AB" },
      { name: "type", label: "Vrsta", type: "select", options: types, value: v?.type || types[0] },
      { name: "branchId", label: "Poslovnica", type: "select", options: ctx.branchChoices(), value: v?.branchId || store.branchFilter || (store.isVoditelj ? (ctx.branchChoices()[0]?.[0] || "") : "") },
      { name: "make", label: "Marka", required: true, value: v?.make }, { name: "model", label: "Model", required: true, value: v?.model },
      { name: "year", label: "Godište", type: "number", inputmode: "numeric", value: v?.year || 2022 },
      { name: "fuel", label: "Gorivo", type: "select", options: ["Dizel", "Benzin", "Hibrid", "Električno"], value: v?.fuel || "Dizel" },
      { name: "vin", label: "Broj šasije", value: v?.vin, full: true },
      { name: "km", label: "Kilometraža", type: "number", inputmode: "numeric", value: v?.km ?? 0 },
      ...(v ? [{ name: "kmReason", label: "Razlog ispravka kilometraže", full: true, placeholder: "samo ako smanjuješ kilometražu", help: "Smanjenje kilometraže je ispravak: razlog je obavezan i ostaje zapisan." }] : []),
      { name: "driverId", label: "Zaduženi vozač", type: "select", options: drivers, value: v?.driverId || "" },
    ],
    onSubmit(f) {
      if (store.isVoditelj && !store.myBranches.includes(f.branchId)) { toast("Voditelj može spremiti vozilo samo u svoju poslovnicu."); return false; }
      const { kmReason = "", ...rest } = f;
      const rec = { ...rest, year: +f.year, km: Math.max(0, Math.round(+f.km || 0)), driverId: f.driverId || null, branchId: f.branchId || null };
      if (v) {
        if (rec.km !== v.km && store.kmLocked(v.id)) throw new FormError("Prethodni ispravak kilometraže ovog vozila još nije poslan u oblak (treba veza). Pošalji ga (ili riješi odbijenu izmjenu) pa ispravi ponovno – tako razlog svakog ispravka ostaje zapisan.");
        // FLT-005 (Damirova odluka A): smanjenje km samo kao ispravak s razlogom; nepromijenjen km se ne šalje
        const reason = String(kmReason).trim().slice(0, 300);
        if (rec.km < v.km) {
          if (store.kmPending(v.id)) throw new FormError(KM_PENDING_MSG); // FLT-019
          if (reason.length < 3) throw new FormError("Smanjenje kilometraže (" + fmtKm(v.km) + " → " + fmtKm(rec.km) + ") je ispravak: upiši razlog.");
          rec.kmFix = { from: v.km, to: rec.km, reason, by: store.user.id, at: new Date().toISOString() };
        } else if (rec.km === v.km) delete rec.km;
        store.update("vozila", v.id, rec);
      } else store.add("vozila", rec);

      ctx.rerender(); toast(v ? "Vozilo spremljeno" : "Vozilo dodano");
    },
  });
}
