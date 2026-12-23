import { SUPPORTED_CURRENCIES, applyExpenseCurrency, fmtMoney, currencyForVehicleChange, currencyForSave } from "../valute.js";
/* Kazne, cestarine i ENC: unos s datumom i vremenom, vozač se automatski predlaže iz putnih naloga i rezervacija. */
import { esc, icon, fmtDate, fmtEur, fmtNum, iso, addDays, fromISO, todayISO, daysUntil, nowHM, matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { modal, toast, confirmBox } from "../ui.js";

const TYPES = { kazna: ["Kazna", "siren"], cestarina: ["Cestarina", "milestone"], enc: ["ENC", "ticket"], parking: ["Parking", "map-pin"] };
let flt = "sve", kzQ = "";

/** Čista funkcija (radi i pri sijanju): tko je vozio vozilo u zadano vrijeme. */
export function suggestDriver(data, vehicleId, date, time) {
  const stamp = `${date}T${time || "12:00"}`;
  const trip = (data.nalozi || []).find((n) => n.vehicleId === vehicleId && n.startAt <= stamp && stamp <= (n.endAt || "9999"));
  if (trip) return { driverId: trip.driverId, source: "nalog", ref: trip.no, text: `putni nalog ${trip.no} (${trip.route}, ${trip.startAt.slice(11, 16)}${trip.endAt ? "–" + trip.endAt.slice(11, 16) : " – u tijeku"})` };
  const rez = (data.rezervacije || []).find((r) => r.status !== "otkazana" && r.vehicleId === vehicleId && r.from <= date && r.to >= date);
  if (rez) return { driverId: rez.userId, source: "rezervacija", ref: "", text: `rezervacija vozila ${fmtDate(rez.from)}${rez.to !== rez.from ? " – " + fmtDate(rez.to) : ""}` };
  const v = (data.vozila || []).find((x) => x.id === vehicleId);
  if (v?.driverId) return { driverId: v.driverId, source: "zaduzenje", ref: "", text: "stalno zaduženi vozač vozila" };
  return null;
}
const SRC = { nalog: "putnog naloga", rezervacija: "rezervacije", zaduzenje: "zaduženja vozila" };
const sug = (ctx, k) => k.driverId && !k.confirmed ? { driverId: k.driverId, source: k.source, ref: k.ref } : null;

export default {
  id: "kazne", title: "Kazne, cestarine i ENC", icon: "ticket", requires: ["vozila"], group: "troskovi", since: 2,
  desc: "Unos kazne, cestarine ili ENC-a s datumom i vremenom; vozač se predlaže iz putnih naloga i rezervacija.",

  seed({ data, tenant, rnd, today }) {
    const out = [];
    const trips = (data.nalozi || []).filter((n) => n.status === "zatvoren");
    const pick = (n) => trips[Math.floor(rnd() * trips.length)];
    const midTime = (n) => { const a = +n.startAt.slice(11, 13) * 60 + +n.startAt.slice(14, 16), b = +n.endAt.slice(11, 13) * 60 + +n.endAt.slice(14, 16); const m = Math.round((a + b) / 2); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
    const places = ["Prekoračenje brzine, A1 Lučko", "Nepropisno parkiranje, centar", "Prekoračenje brzine, D8", "Nepropisno zaustavljanje", "Vožnja kroz crveno svjetlo", "Prekoračenje brzine, A6"];
    const amounts = [60, 100, 130, 60, 200, 90];
    if (trips.length) {
      for (let i = 0; i < Math.min(6, trips.length); i++) {
        const n = pick(); const s = suggestDriver(data, n.vehicleId, n.startAt.slice(0, 10), midTime(n));
        const date = n.startAt.slice(0, 10); const dueIn = daysUntil(date) + 15;
        out.push({ vehicleId: n.vehicleId, type: "kazna", date, time: midTime(n), amount: amounts[i % amounts.length], place: places[i % places.length], driverId: s?.driverId || null, source: s?.source || null, ref: s?.ref || "", confirmed: i % 2 === 0, status: i < 4 ? "placeno" : "otvoreno", due: iso(addDays(fromISO(today), dueIn)) });
      }
      for (let i = 0; i < 16; i++) {
        const n = pick(); const date = n.startAt.slice(0, 10); const enc = i % 3 !== 0;
        out.push({ vehicleId: n.vehicleId, type: enc ? "enc" : "cestarina", date, time: n.startAt.slice(11, 16).replace(/:\d\d$/, ":" + String(10 + (i * 7) % 40)), amount: Math.round((enc ? 4 + rnd() * 24 : 6 + rnd() * 30) * 100) / 100, place: enc ? "ENC prolaz, autocesta" : "Naplatna postaja", driverId: n.driverId, source: "nalog", ref: n.no, confirmed: true, status: "placeno" });
      }
    }
    // jedna kazna za koju nema prijedloga vozača (vozilo bez zaduženja, bez naloga i rezervacije)
    const loose = data.vozila.find((v) => !v.driverId);
    if (loose) out.push({ vehicleId: loose.id, type: "kazna", date: iso(addDays(fromISO(today), -3)), time: "21:42", amount: 130, place: "Prekoračenje brzine, D1 Karlovac", driverId: null, source: null, ref: "", confirmed: false, status: "otvoreno", due: iso(addDays(fromISO(today), 12)) });
    out.sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.time || "").localeCompare(b.time || ""));
    return { kazne: out.map((k, i) => ({ id: `${tenant.id}-kz${i + 1}`, ...k })) };
  },

  pages: [
    { route: "kazne", title: "Kazne i cestarine", icon: "ticket", roles: ["admin"], nav: true, navOrder: 30, badge: () => store.col("kazne").filter((k) => k.type === "kazna" && k.status === "otvoreno").length, render: renderAdmin },
    { route: "moje-kazne", title: "Kazne i cestarine", icon: "ticket", roles: ["driver"], nav: true, navOrder: 65, render: renderDriver },
  ],

  alerts(ctx) {
    return store.col("kazne").filter((k) => k.type === "kazna" && k.status === "otvoreno" && k.due && daysUntil(k.due) <= 7).map((k) => {
      const d = daysUntil(k.due);
      return { id: k.id, severity: d < 0 ? "danger" : "warning", sortKey: d, vehicleId: k.vehicleId, module: "kazne", icon: "ticket", href: "kazne", adminOnly: true,
        title: `Neplaćena kazna — ${ctx.vehicleLabel(k.vehicleId)}`, text: `${k.place}, ${fmtMoney(k.amount, k.currency || "EUR")}. Rok plaćanja ${fmtDate(k.due)}${d < 0 ? " je prošao" : ""}.` };
    });
  },

  vehicleSections(ctx, v) {
    const rows = store.col("kazne").filter((k) => k.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 5);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Kazne i cestarine</h3><a class="btn btn-secondary btn-small" href="#/kazne">Sve</a></div><div class="list">${rows.map((k) => `<div class="list-item"><span class="icon-tile ${k.type === "kazna" ? "danger" : ""}">${icon(TYPES[k.type][1], "icon-md")}</span><div class="grow"><div class="t">${TYPES[k.type][0]} · ${esc(k.place)}</div><div class="s">${fmtDate(k.date)} ${esc(k.time)} · ${esc(ctx.userName(k.driverId))}</div></div><b>${fmtMoney(k.amount, k.currency || "EUR")}</b></div>`).join("") || `<div class="empty">Nema zapisa.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("kz-filter", (el) => { flt = el.dataset.v; ctx.rerender(); });
    ctx.on("kz-search", (el) => { kzQ = el.value; ctx.rerender(); });
    ctx.on("kz-search-clr", () => { kzQ = ""; ctx.rerender(); });
    ctx.on("kz-confirm", (el) => { store.update("kazne", el.dataset.id, { confirmed: true }); ctx.rerender(); toast("Vozač potvrđen"); });
    ctx.on("kz-pay", (el) => { store.update("kazne", el.dataset.id, { status: "placeno" }); ctx.rerender(); toast("Označeno kao plaćeno"); });
    ctx.on("kz-new", () => newForm(ctx));
  },
};

function newForm(ctx) {
  const opt = (arr) => arr.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
  const v0 = ctx.vehicles()[0];
  const m = modal({
    title: "Nova kazna, cestarina ili ENC", cls: "modal-wide",
    body: `<form id="kz-form" novalidate><div class="field-grid">
      <div class="form-group"><label class="form-label" for="kz-veh">Vozilo</label><select class="select" id="kz-veh">${opt(ctx.vehicleOptions())}</select></div>
      <div class="form-group"><label class="form-label" for="kz-type">Vrsta</label><select class="select" id="kz-type">${opt(Object.entries(TYPES).map(([k, t]) => [k, t[0]]))}</select></div>
      <div class="form-group"><label class="form-label" for="kz-date">Datum *</label><input class="input" id="kz-date" type="date" value="${todayISO()}"></div>
      <div class="form-group"><label class="form-label" for="kz-time">Vrijeme *</label><input class="input" id="kz-time" type="time" value="${nowHM()}"></div>
      <div class="form-group"><label class="form-label" for="kz-amount">Iznos *</label><input class="input" id="kz-amount" type="number" step="0.01" inputmode="decimal" placeholder="npr. 130"></div>
      <div class="form-group"><label class="form-label" for="kz-cur">Valuta</label><select class="select" id="kz-cur">${SUPPORTED_CURRENCIES.map((c) => `<option value="${c}"${c === ctx.defaultCurrency(v0?.id) ? " selected" : ""}>${c}</option>`).join("")}</select></div>
      <div class="form-group"><label class="form-label" for="kz-driver">Vozač</label><select class="select" id="kz-driver"><option value="">— nepoznat —</option>${opt(ctx.driverOptions())}</select></div>
      <div class="form-group full"><label class="form-label" for="kz-place">Opis / mjesto</label><input class="input" id="kz-place" placeholder="npr. Prekoračenje brzine, A1"></div></div>
      <div class="suggest" id="kz-sug"></div></form>`,
    footer: `<button class="btn btn-secondary" data-close type="button">Odustani</button><button class="btn btn-primary" data-submit type="button">Spremi</button>`,
  });
  const g = (id) => m.el.querySelector("#" + id);
  let manual = false, manualCur = false, cur = null;
  const recompute = () => {
    cur = suggestDriver(store.tenant.data, g("kz-veh").value, g("kz-date").value, g("kz-time").value);
    if (!manual) g("kz-driver").value = cur?.driverId || "";
    g("kz-sug").innerHTML = cur
      ? `<span class="icon-tile">${icon("route", "icon-md")}</span><div><b>Prijedlog vozača: ${esc(ctx.userName(cur.driverId))}</b><div class="muted" style="font-size:13px">Prema: ${esc(cur.text)}</div></div>`
      : `<span class="icon-tile">${icon("info", "icon-md")}</span><div><b>Nema prijedloga</b><div class="muted" style="font-size:13px">Za taj termin nema putnog naloga ni rezervacije. Odaberi vozača ručno.</div></div>`;
  };
  m.el.addEventListener("change", (e) => { if (e.target.id === "kz-driver") manual = true; if (e.target.id === "kz-cur") manualCur = true; if (e.target.id === "kz-veh") g("kz-cur").value = currencyForVehicleChange({ existing: null, manual: manualCur, current: g("kz-cur").value, vehicleCurrency: ctx.defaultCurrency(g("kz-veh").value) }); recompute(); });
  m.el.addEventListener("input", (e) => { if (["kz-date", "kz-time"].includes(e.target.id)) recompute(); });
  recompute();
  m.el.querySelector("[data-submit]").addEventListener("click", () => {
    const amount = +String(g("kz-amount").value).replace(",", ".");
    g("kz-amount").classList.toggle("invalid", !amount); g("kz-date").classList.toggle("invalid", !g("kz-date").value); g("kz-time").classList.toggle("invalid", !g("kz-time").value);
    if (!amount || !g("kz-date").value || !g("kz-time").value) return;
    const type = g("kz-type").value; const driverId = g("kz-driver").value || null;
    const fromSug = cur && driverId === cur.driverId;
    const vid = g("kz-veh").value; const veh = ctx.vehicle(vid); const chosenCur = currencyForSave({ existing: null, manual: manualCur, chosen: g("kz-cur").value, vehicleCurrency: ctx.defaultCurrency(vid) }); store.add("kazne", applyExpenseCurrency({ vehicleId: vid, type, date: g("kz-date").value, time: g("kz-time").value, amount, currency: chosenCur, place: g("kz-place").value.trim() || TYPES[type][0], driverId, source: fromSug ? cur.source : driverId ? "rucno" : null, ref: fromSug ? cur.ref : "", confirmed: !!driverId, status: type === "kazna" ? "otvoreno" : "placeno", due: type === "kazna" ? iso(addDays(new Date(), 15)) : undefined }, { branch: veh ? ctx.branchOf(veh.branchId) : null }));
    m.close(); ctx.rerender(); toast("Zapis spremljen");
  });
}

const driverCell = (ctx, k) => {
  if (k.driverId && k.confirmed) return `${esc(ctx.userName(k.driverId))}${k.source === "nalog" || k.source === "rezervacija" ? ` <span class="muted" style="font-size:12px">· iz ${SRC[k.source]}${k.ref ? " " + esc(k.ref) : ""}</span>` : ""}`;
  if (k.driverId) return `<span class="sug-chip">${icon("route")} Prijedlog: <b>${esc(ctx.userName(k.driverId))}</b> <span class="muted">(${SRC[k.source] || "—"}${k.ref ? " " + esc(k.ref) : ""})</span></span> <button class="btn btn-secondary btn-small" data-act="kz-confirm" data-id="${k.id}">Potvrdi</button>`;
  return `<span class="muted">Nema prijedloga</span>`;
};

function renderAdmin(ctx, focusId = "") {
  const all = store.col("kazne");
  const rows = all.filter((k) => (flt === "sve" || k.type === flt) && matchHr(`${k.place || ""} ${k.reason || ""} ${k.note || ""} ${k.type || ""} ${k.status || ""} ${k.ref || ""} ${k.date || ""} ${ctx.vehicleLabel(k.vehicleId)} ${ctx.userName(k.driverId)}`, kzQ)).sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.time || "").localeCompare(a.time || ""));
  const shown = rows.slice(0, 60);
  if (focusId && !shown.some((k) => k.id === focusId)) { const hit = all.find((k) => k.id === focusId); if (hit) shown.unshift(hit); }
  const sum = (t) => all.filter((k) => k.type === t).reduce((s, k) => s + k.amount, 0);
  const open = all.filter((k) => k.type === "kazna" && k.status === "otvoreno");
  return `<div class="page-head"><div><h1 class="page-title">Kazne, cestarine i ENC</h1><p class="page-description">Pri unosu se vozač automatski predlaže iz putnih naloga i rezervacija vozila.</p></div>
    <button class="btn btn-primary" data-act="kz-new">${icon("plus")} Novi zapis</button></div>
  <div class="stats-grid" style="margin-bottom:var(--card-gap)">
    <div class="card stat-card ${open.length ? "warning" : ""}"><span class="icon-tile ${open.length ? "warning" : ""}">${icon("siren", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Neplaćene kazne</span><span class="stat-number">${open.length}</span><span class="stat-sub">${fmtEur(open.reduce((s, k) => s + k.amount, 0))}</span></div></div>
    <div class="card stat-card"><span class="icon-tile">${icon("milestone", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Cestarine (6 mj.)</span><span class="stat-number">${fmtEur(sum("cestarina"))}</span></div></div>
    <div class="card stat-card"><span class="icon-tile">${icon("ticket", "icon-lg")}</span><div class="stat-content"><span class="stat-label">ENC (6 mj.)</span><span class="stat-number">${fmtEur(sum("enc"))}</span></div></div></div>
  <div class="toolbar f2-toolbar-search">${searchFieldHtml({ input: "kz-search", clear: "kz-search-clr", value: kzQ, placeholder: "Pretraži mjesto, opis, tablicu, vozača ili vrstu…", aria: "Pretraga kazni i cestarina" })}<div class="chips">${[["sve", "Sve"], ...Object.entries(TYPES).map(([k, t]) => [k, t[0]])].map(([k, l]) => `<button class="chip ${flt === k ? "on" : ""}" data-act="kz-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Datum i vrijeme</th><th>Vozilo</th><th>Vrsta</th><th>Opis</th><th class="numeric">Iznos</th><th>Vozač</th><th>Status</th></tr></thead><tbody>
  ${shown.map((k) => `<tr data-focus-id="${esc(k.id)}"${k.id === focusId ? ' class="row-selected f2-focus-hit"' : ""}><td class="main">${fmtDate(k.date)} ${esc(k.time)}</td><td data-l="Vozilo"><a class="plate" href="#/vozilo/${k.vehicleId}">${esc(ctx.vehicleLabel(k.vehicleId))}</a></td><td data-l="Vrsta">${TYPES[k.type][0]}</td><td data-l="Opis" class="wrap">${esc(k.place)}</td><td class="numeric" data-l="Iznos">${fmtMoney(k.amount, k.currency || "EUR")}</td><td data-l="Vozač" class="wrap">${driverCell(ctx, k)}</td><td>${k.status === "placeno" ? `<span class="badge active">Plaćeno</span>` : `<span class="badge expiring">Neplaćeno</span> <button class="btn btn-secondary btn-small" data-act="kz-pay" data-id="${k.id}">Plaćeno</button>`}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">Nema zapisa.</td></tr>`}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const mine = store.col("kazne").filter((k) => k.driverId === store.user.id && k.confirmed).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 12);
  return `<div class="page-head"><div><h1 class="page-title">Kazne i cestarine</h1><p class="page-description">Zapisi koji su evidentirani na tvoje ime prema putnim nalozima.</p></div></div>
  <div class="card"><div class="list">${mine.map((k) => `<div class="list-item"><span class="icon-tile ${k.type === "kazna" ? "danger" : ""}">${icon(TYPES[k.type][1], "icon-md")}</span><div class="grow"><div class="t">${TYPES[k.type][0]} · ${esc(k.place)}</div><div class="s">${fmtDate(k.date)} ${esc(k.time)} · ${esc(ctx.vehicleLabel(k.vehicleId))}</div></div><b>${fmtMoney(k.amount, k.currency || "EUR")}</b></div>`).join("") || `<div class="empty">Nema zapisa na tvoje ime.</div>`}</div></div>`;
}
