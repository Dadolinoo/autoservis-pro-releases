/* Poslovnice i centralno skladište: pregled voznog parka po lokaciji, kartica poslovnice, premještaji vozila. */
import { esc, icon, fmtDate, fmtKm, fmtNum, fmtEur, daysUntil, plateHtml, fmtMeterShort, matchHr, searchFieldHtml, pluralHr } from "../util.js";
import { store } from "../store.js";
import { formModal, confirmBox, toast } from "../ui.js";
import { typeIcon } from "./vozila.js";
import { normalizeCountryCode } from "../valute.js";
import { pruneOcrCacheForCountries } from "../racunOcr.js";
import { vehicleTypeLabel } from "../normalizacija.js";

const one = (n) => n % 10 === 1 && n % 100 !== 11;
const KIND = { uprava: "Uprava", skladiste: "Centralno skladište", poslovnica: "Poslovnica" };
const COUNTRIES = [["HR", "Hrvatska (EUR)"], ["SI", "Slovenija (EUR)"], ["BA", "Bosna i Hercegovina (BAM)"], ["RS", "Srbija (RSD)"], ["ME", "Crna Gora (EUR)"]];
const vehOf = (bid) => store.raw("vozila").filter((v) => (bid === "" ? !v.branchId : v.branchId === bid));
let q = "";

export default {
  id: "poslovnice", title: "Poslovnice", icon: "building-2", core: true, group: "vozni-park",
  desc: "Vozila i vozači po poslovnicama i skladištu.",
  pages: [
    { route: "poslovnice", title: "Poslovnice", icon: "building-2", roles: ["admin"], nav: true, navOrder: 5, render: renderList },
    { route: "poslovnica", title: "Poslovnica", icon: "building-2", roles: ["admin"], render: renderDetail },
  ],
  stats: (ctx) => { const unb = store.raw("vozila").filter((v) => !v.branchId).length; return ctx.branches().length ? [{ order: 12, label: "Poslovnice", value: ctx.branches().length, sub: unb ? `${unb} ${pluralHr(unb, "vozilo", "vozila", "vozila")} bez poslovnice` : "sva vozila su raspoređena", icon: "building-2", href: "poslovnice" }] : []; },
  init(ctx) {
    ctx.on("br-open", (el) => ctx.nav("poslovnica/" + encodeURIComponent(el.dataset.id)));
    ctx.on("br-search", (el) => { q = el.value; ctx.rerender(); });
    ctx.on("br-search-clr", () => { q = ""; ctx.rerender(); });
    ctx.on("br-new", () => branchForm(ctx));
    ctx.on("br-edit", (el) => branchForm(ctx, store.find("poslovnice", el.dataset.id)));
    ctx.on("br-filter", (el) => { store.setBranchFilter(el.dataset.id); ctx.nav("vozila"); });
    ctx.on("br-del", (el) => {
      const b = store.find("poslovnice", el.dataset.id); if (!b) return;
      const nv = vehOf(b.id).length, nu = store.tenant.users.filter((u) => u.branchId === b.id).length;
      if (nv || nu) return toast("Prvo premjesti vozila (" + nv + ") i korisnike (" + nu + ") u drugu poslovnicu.");
      confirmBox({ title: "Obrisati poslovnicu?", text: b.name, okLabel: "Obriši", danger: true, onOk: () => { store.remove("poslovnice", b.id); pruneOcrCacheForCountries(store.countries()).catch(() => {}); ctx.nav("poslovnice"); } });
    });
  },
};

function branchForm(ctx, b) {
  formModal({
    title: b ? "Uredi poslovnicu" : "Nova poslovnica", submitLabel: b ? "Spremi" : "Dodaj",
    fields: [{ name: "name", label: "Naziv", required: true, value: b?.name, full: true }, { name: "kind", label: "Vrsta", type: "select", options: Object.entries(KIND), value: b?.kind || "poslovnica" },
      { name: "country", label: "Država", type: "select", options: COUNTRIES, value: normalizeCountryCode(b?.country || b?.drzava || "HR") },
      { name: "city", label: "Grad", value: b?.city }, { name: "address", label: "Adresa", value: b?.address, full: true }, { name: "postal", label: "Poštanski broj", value: b?.postal },
      { name: "phone", label: "Telefon", value: b?.phone }, { name: "hours", label: "Radno vrijeme", value: b?.hours, full: true, placeholder: "Pon - Pet: 08:00-16:00 · Sub: 08:00-13:00" }],
    onSubmit(f) {
      const name = f.name.trim(); if (store.raw("poslovnice").some((x) => x.id !== b?.id && x.name.toLowerCase() === name.toLowerCase())) { toast("Poslovnica s tim nazivom već postoji."); return false; }
      const rec = { ...f, name, country: normalizeCountryCode(f.country || "HR") }; if (b) store.update("poslovnice", b.id, rec); else store.add("poslovnice", { ...rec, sort: rec.kind === "skladiste" ? 0 : 10 }); pruneOcrCacheForCountries(store.countries()).catch(() => {});
      ctx.rerender(); toast(b ? "Spremljeno" : "Poslovnica dodana");
    },
  });
}

function counts(ctx, vs) { const by = {}; vs.forEach((v) => { const k = vehicleTypeLabel(v.type) || "—"; by[k] = (by[k] || 0) + 1; }); return Object.entries(by).sort((a, b) => b[1] - a[1]); }
function alertN(ctx, vs) { const ids = new Set(vs.map((v) => v.id)); const al = ctx.alerts().filter((a) => ids.has(a.vehicleId)); return { danger: al.filter((a) => a.severity === "danger").length, warning: al.filter((a) => a.severity === "warning").length }; }

function card(ctx, b) {
  const vs = vehOf(b.id); const a = alertN(ctx, vs); const drv = store.tenant.users.filter((u) => u.branchId === b.id && u.role === "driver" && u.active !== false).length;
  return '<button class="card interactive branch-card ' + (b.kind === "skladiste" ? "is-wh" : "") + '" data-act="br-open" data-id="' + esc(b.id) + '">' +
    '<div class="row" style="gap:12px;align-items:flex-start"><span class="icon-tile">' + icon(b.kind === "skladiste" ? "warehouse" : "building-2", "icon-md") + '</span><div class="grow" style="text-align:left;min-width:0"><div class="t">' + esc(b.name) + '</div><div class="s">' + esc([b.address, b.city].filter(Boolean).join(", ") || KIND[b.kind]) + '</div></div>' +
    '<div class="big-n">' + vs.length + '<span>' + (one(vs.length) ? "vozilo" : "vozila") + '</span></div></div>' +
    '<div class="type-chips">' + (counts(ctx, vs).map(([t, n]) => '<span class="sug-chip">' + icon(typeIcon(t)) + ' ' + esc(t) + ' <b>' + n + '</b></span>').join("") || '<span class="muted" style="font-size:13px">Nema vozila</span>') + '</div>' +
    '<div class="row branch-foot"><span class="muted">' + icon("user-round") + ' ' + drv + (one(drv) ? " vozač" : " vozača") + '</span>' + (a.danger ? '<span class="badge expired">' + a.danger + ' hitno</span>' : "") + (a.warning ? '<span class="badge expiring">' + a.warning + ' uskoro</span>' : "") + (!a.danger && !a.warning && vs.length ? '<span class="badge active">Uredno</span>' : "") + '</div></button>';
}

function renderList(ctx) {
  const cf = store.countryFilter;
  const all = ctx.branches().filter((b) => !cf || normalizeCountryCode(b.country || b.drzava || "HR") === cf);
  const bs = all.filter((b) => matchHr(`${b.name} ${b.city || ""} ${b.address || ""} ${b.country || b.drzava || ""} ${b.phone || ""} ${vehOf(b.id).map((v) => `${v.plate} ${v.make} ${v.model}`).join(" ")}`, q));
  const none = vehOf("");
  const totals = counts(ctx, store.raw("vozila"));
  return '<div class="page-head"><div><h1 class="page-title">Poslovnice</h1><p class="page-description">' + all.length + ' lokacija · ' + store.raw("vozila").length + ' vozila' + (totals.length ? " (" + totals.map(([t, n]) => n + " " + t.toLowerCase()).join(", ") + ")" : "") + '</p></div>' +
    '<div class="row" style="gap:8px"><a class="btn btn-secondary" href="#/uvoz">' + icon("file-up") + ' Uvoz</a><button class="btn btn-primary" data-act="br-new">' + icon("plus") + ' Nova poslovnica</button></div></div>' +
    '<div class="toolbar">' + searchFieldHtml({ input: "br-search", clear: "br-search-clr", value: q, placeholder: "Pretraži poslovnice po nazivu, gradu, adresi ili vozilu…", aria: "Pretraga poslovnica" }) + '</div>' +
    (all.length ? '<div class="branch-grid">' + bs.map((b) => card(ctx, b)).join("") + '</div>' : '<div class="card empty-state"><span class="icon-tile">' + icon("building-2", "icon-lg") + '</span><h3>Još nema poslovnica</h3><p class="muted">Dodaj poslovnice i skladište ručno ili ih uvezi iz CSV/Excel datoteke.</p></div>') +
    (none.length ? '<div class="card" style="margin-top:var(--card-gap)"><div class="card-head"><h3>Vozila bez poslovnice <span class="muted" style="font-weight:400">· ' + none.length + '</span></h3></div><div class="list">' + none.slice(0, 12).map((v) => '<a class="list-item" href="#/vozilo/' + esc(v.id) + '" style="text-decoration:none;color:inherit">' + plateHtml(v.plate, v, { sm: true }) + '<div class="grow s">' + esc(v.make) + ' ' + esc(v.model) + '</div>' + icon("chevron-right") + '</a>').join("") + '</div></div>' : "");
}

function lastOf(list, vid, f = () => true) { return list.filter((x) => x.vehicleId === vid && f(x)).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]; }
function dateCell(ctx, r) { if (!r) return '<span class="muted">—</span>'; const d = daysUntil(r.date); return fmtDate(r.date) + '<br>' + ctx.badge(d); }

function renderDetail(ctx, id) {
  const b = store.find("poslovnice", id);
  if (!b) return '<div class="empty">Poslovnica nije pronađena. <a href="#/poslovnice">Natrag</a></div>';
  const vs = vehOf(b.id).sort((a, c) => String(a.plate).localeCompare(String(c.plate)));
  const rok = store.raw("rokovi"), gume = store.raw("gume"), tr = store.raw("troskovi"), st = store.raw("stete");
  const users = store.tenant.users.filter((u) => u.branchId === b.id);
  const ids = new Set(vs.map((v) => v.id));
  const moves = store.raw("premjestaji").filter((m) => ids.has(m.vehicleId) || m.from === b.id || m.to === b.id).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 10);
  const a = alertN(ctx, vs);
  const row = (v) => {
    const g = gume.find((x) => x.vehicleId === v.id && x.mounted); const f = lastOf(tr, v.id, (x) => x.cat === "gorivo");
    const ost = st.filter((x) => x.vehicleId === v.id && x.status !== "zatvoreno" && x.status !== "rijeseno").length;
    const reg = lastOf(rok, v.id, (x) => x.type === "registracija"), ao = lastOf(rok, v.id, (x) => x.type === "ao"), teh = lastOf(rok, v.id, (x) => x.type === "tehnicki");
    return '<tr class="clickable" data-act="v-open" data-id="' + esc(v.id) + '"><td class="main"><span class="plate">' + esc(v.plate) + '</span>' + (v.demo ? ' <span class="demo-tag">demo</span>' : "") + '<div class="s">' + esc(v.make) + ' ' + esc(v.model) + '</div></td>' +
      '<td data-l="Vrsta">' + esc(v.type) + '</td><td data-l="Vozač">' + esc(ctx.userName(v.driverId)) + '</td><td class="numeric" data-l="Km">' + fmtKm(v.km) + '</td>' +
      '<td data-l="Registracija">' + dateCell(ctx, reg) + '</td><td data-l="AO">' + dateCell(ctx, ao) + '</td><td data-l="Tehnički">' + dateCell(ctx, teh) + '</td>' +
      '<td data-l="Gume">' + (g ? esc(g.season) + '<div class="s">' + fmtNum(g.depth, 1) + ' mm</div>' : '<span class="muted">—</span>') + '</td>' +
      '<td data-l="Zadnje gorivo">' + (f ? fmtDate(f.date) + '<div class="s">' + fmtNum(f.liters || 0, 1) + ' l · ' + fmtEur(f.amount) + '</div>' : '<span class="muted">—</span>') + '</td>' +
      '<td data-l="Štete">' + (ost ? '<span class="badge expired">' + ost + '</span>' : '<span class="muted">0</span>') + '</td></tr>';
  };
  return '<div class="page-head"><div class="row"><a class="icon-button" href="#/poslovnice" aria-label="Natrag">' + icon("arrow-left", "icon-md") + '</a><div><h1 class="page-title">' + esc(b.name) + '</h1><p class="page-description">' + KIND[b.kind] + (b.city ? " · " + esc(b.city) : "") + '</p></div></div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-secondary" data-act="br-filter" data-id="' + esc(b.id) + '">' + icon("layers") + ' Prikaži samo ovu poslovnicu</button><button class="btn btn-secondary" data-act="br-edit" data-id="' + esc(b.id) + '">' + icon("pencil") + ' Uredi</button><button class="btn btn-secondary" data-act="br-del" data-id="' + esc(b.id) + '" aria-label="Obriši">' + icon("trash-2") + '</button></div></div>' +
    '<div class="stats-row branch-stats"><div class="card stat-mini"><b>' + vs.length + '</b><span>' + (one(vs.length) ? "vozilo" : "vozila") + '</span></div>' + counts(ctx, vs).map(([t, n]) => '<div class="card stat-mini"><b>' + n + '</b><span>' + esc(t) + '</span></div>').join("") +
    '<div class="card stat-mini"><b>' + users.filter((u) => u.role === "driver").length + '</b><span>vozača</span></div><div class="card stat-mini ' + (a.danger ? "danger" : a.warning ? "warning" : "") + '"><b>' + (a.danger + a.warning) + '</b><span>upozorenja</span></div></div>' +
    '<div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Podaci</h3></div><dl class="kv"><dt>Adresa</dt><dd>' + esc([b.address, [b.postal, b.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—") + '</dd><dt>Telefon</dt><dd>' + (b.phone ? '<a href="tel:' + esc(b.phone.replace(/\s/g, "")) + '">' + esc(b.phone) + '</a>' : "—") + '</dd><dt>Radno vrijeme</dt><dd>' + esc(b.hours || "—") + '</dd></dl></div>' +
    '<div class="card"><div class="card-head"><h3>Vozači i korisnici</h3></div><div class="list">' + (users.map((u) => '<div class="list-item"><span class="icon-tile">' + icon(u.role === "admin" ? "shield-check" : "user-round", "icon-md") + '</span><div class="grow"><div class="t">' + esc(u.name) + '</div><div class="s">' + (u.role === "admin" ? "Administrator" : "Vozač") + (ctx.vehicleOfDriver(u.id) ? " · " + esc(ctx.vehicleOfDriver(u.id).plate) : "") + '</div></div></div>').join("") || '<div class="empty">Nema korisnika u ovoj poslovnici.</div>') + '</div></div></div>' +
    '<div class="card card-flush" style="margin-bottom:var(--card-gap)"><div class="card-head" style="padding:var(--card-pad) var(--card-pad) 0"><h3>Vozila</h3></div><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Vrsta</th><th>Vozač</th><th class="numeric">Km</th><th>Registracija</th><th>AO</th><th>Tehnički</th><th>Gume</th><th>Zadnje gorivo</th><th>Štete</th></tr></thead><tbody>' +
    (vs.map(row).join("") || '<tr><td colspan="10" class="empty">Nema vozila u ovoj poslovnici.</td></tr>') + '</tbody></table></div></div>' +
    '<div class="card"><div class="card-head"><h3>Premještaji vozila</h3></div><div class="list">' + (moves.map((m) => '<div class="list-item"><span class="icon-tile">' + icon("repeat", "icon-md") + '</span><div class="grow"><div class="t"><span class="plate">' + esc(ctx.vehicleLabel(m.vehicleId)) + '</span> ' + esc(ctx.branchName(m.from)) + ' → ' + esc(ctx.branchName(m.to)) + '</div><div class="s">' + esc(String(m.at || "").replace("T", " ")) + (m.by ? " · " + esc(ctx.userName(m.by)) : "") + '</div></div></div>').join("") || '<div class="empty">Nema premještaja.</div>') + '</div></div>';
}
