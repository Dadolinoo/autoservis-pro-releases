/* Dokumenti: prometna dozvola, police, računi, ugovori. U demou se sprema samo naziv datoteke. */
import { esc, icon, fmtDate, todayISO, iso, addDays, fromISO, matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { formModal, toast, popup } from "../ui.js";

const KINDS = ["Prometna dozvola", "Polica AO", "Polica kasko", "Račun", "Ugovor", "Ostalo"];

export default {
  id: "dokumenti", title: "Dokumenti", icon: "file-text", requires: ["vozila"], group: "vozni-park",
  desc: "Prometne dozvole, police, računi i ugovori uz svako vozilo.",

  seed({ data, today, rnd }) {
    const out = [];
    for (const v of data.vozila) {
      const base = v.plate.replace(/[^A-Z0-9]/g, "");
      out.push({ id: `${v.id}-d1`, vehicleId: v.id, kind: "Prometna dozvola", name: `Prometna-dozvola-${base}.pdf`, date: iso(addDays(fromISO(today), -300 - Math.floor(rnd() * 300))), size: 480000 });
      out.push({ id: `${v.id}-d2`, vehicleId: v.id, kind: "Polica AO", name: `Polica-AO-2026-${base}.pdf`, date: iso(addDays(fromISO(today), -120 - Math.floor(rnd() * 200))), size: 312000 });
      if (rnd() > .4) out.push({ id: `${v.id}-d3`, vehicleId: v.id, kind: "Račun", name: `Racun-servis-${base}.pdf`, date: iso(addDays(fromISO(today), -20 - Math.floor(rnd() * 90))), size: 150000 });
    }
    return { dokumenti: out };
  },

  pages: [{ route: "dokumenti", title: "Dokumenti", icon: "file-text", roles: ["admin"], nav: true, navOrder: 70, render }],

  vehicleSections(ctx, v) {
    const ds = store.col("dokumenti").filter((d) => d.vehicleId === v.id);
    return [{ col: "main", html: `<div class="card"><div class="card-head"><h3>Dokumenti</h3><button class="btn btn-secondary btn-small" data-act="doc-new" data-v="${v.id}">${icon("plus")} Dodaj</button></div><div class="list">${ds.map(row).join("") || `<div class="empty">Nema dokumenata.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("doc-new", (el) => formModal({
      title: "Novi dokument", submitLabel: "Dodaj dokument", intro: "Demo: sprema se naziv datoteke, a sam sadržaj ostaje na uređaju.",
      fields: [{ name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: el.dataset?.v, full: true }, { name: "kind", label: "Vrsta", type: "select", options: KINDS, full: true }, { name: "file", label: "Datoteka", type: "file", full: true }],
      onSubmit(f, files) { const file = files.file; store.add("dokumenti", { vehicleId: f.vehicleId, kind: f.kind, name: file?.name || `${f.kind}.pdf`, size: file?.size || 200000, date: todayISO() }); ctx.rerender(); toast("Dokument dodan"); },
    }));
    ctx.on("doc-open", (el) => popup({ icon: "file-text", title: store.find("dokumenti", el.dataset.id).name, text: "U punoj verziji dokument se otvara iz sigurne pohrane tvrtke. U demou datoteke nisu spremljene." }));
    ctx.on("doc-filter", (el) => { f = el.dataset.v; ctx.rerender(); });
    ctx.on("doc-search", (el) => { docQ = el.value; ctx.rerender(); });
    ctx.on("doc-search-clr", () => { docQ = ""; ctx.rerender(); });
    ctx.on("doc-del", (el) => { store.remove("dokumenti", el.dataset.id); ctx.rerender(); });
  },
};

const row = (d) => `<div class="list-item"><span class="icon-tile">${icon("file-text", "icon-md")}</span><div class="grow"><div class="t" style="overflow-wrap:anywhere">${esc(d.name)}</div><div class="s">${esc(d.kind)} · ${fmtDate(d.date)} · ${Math.max(1, Math.round(d.size / 1024))} kB</div></div>
  <button class="icon-button" data-act="doc-open" data-id="${d.id}" aria-label="Otvori">${icon("chevron-right")}</button><button class="icon-button" data-act="doc-del" data-id="${d.id}" aria-label="Obriši">${icon("trash-2")}</button></div>`;

let f = "sve", docQ = "";
function render(ctx) {
  const ds = store.col("dokumenti").filter((d) => (f === "sve" || d.kind === f) && matchHr(`${d.name || ""} ${d.kind || ""} ${d.date || ""} ${ctx.vehicleLabel(d.vehicleId)}`, docQ)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return `<div class="page-head"><div><h1 class="page-title">Dokumenti</h1><p class="page-description">${store.col("dokumenti").length} dokumenata uz vozila</p></div><button class="btn btn-primary" data-act="doc-new">${icon("plus")} Novi dokument</button></div>
  <div class="toolbar f2-toolbar-search">${searchFieldHtml({ input: "doc-search", clear: "doc-search-clr", value: docQ, placeholder: "Pretraži naziv dokumenta, vrstu ili tablicu…", aria: "Pretraga dokumenata" })}<div class="chips">${["sve", ...KINDS].map((k) => `<button class="chip ${f === k ? "on" : ""}" data-act="doc-filter" data-v="${k}">${k === "sve" ? "Svi" : k}</button>`).join("")}</div></div>
  <div class="card"><div class="list">${ds.slice(0, 50).map((d) => `<div class="list-item"><span class="icon-tile">${icon("file-text", "icon-md")}</span><div class="grow"><div class="t" style="overflow-wrap:anywhere">${esc(d.name)}</div><div class="s"><a class="plate" href="#/vozilo/${d.vehicleId}">${esc(ctx.vehicleLabel(d.vehicleId))}</a> · ${esc(d.kind)} · ${fmtDate(d.date)}</div></div><button class="icon-button" data-act="doc-open" data-id="${d.id}" aria-label="Otvori">${icon("chevron-right")}</button><button class="icon-button" data-act="doc-del" data-id="${d.id}" aria-label="Obriši">${icon("trash-2")}</button></div>`).join("")}</div></div>`;
}
