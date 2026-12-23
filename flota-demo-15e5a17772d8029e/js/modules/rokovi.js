/* Rokovi: registracija, AO, kasko, tehnički pregled. */
import { esc, icon, fmtDate, daysUntil, relDays, iso, addDays, fromISO, todayISO , matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { formModal, toast } from "../ui.js";

export const TYPES = {
  registracija: { label: "Registracija", icon: "file-text", years: 1 },
  ao: { label: "AO osiguranje", icon: "shield", years: 1 },
  kasko: { label: "Kasko osiguranje", icon: "shield-check", years: 1 },
  tehnicki: { label: "Tehnički pregled", icon: "clipboard-list", years: 1 },
};

/** Ugrađeni rokovi + dodatni rokovi tvrtke (Postavke › Vozni park). */
export function rokTypes() {
  const extra = {};
  for (const d of store.tenant?.settings?.deadlineTypes || []) if (d?.key && d?.label) extra[d.key] = { label: d.label, icon: "calendar-clock", years: 1 };
  return { ...TYPES, ...extra };
}
const rt = (k) => rokTypes()[k] || { label: k, icon: "calendar-clock", years: 1 };

const OFFSETS = [-4, 6, 12, 19, 27, -11, 44, 61, 83, 120, 160, 210, 255, 300, 340, 95, 140, 70];

export default {
  id: "rokovi", title: "Rokovi vozila", icon: "calendar-clock", requires: ["vozila"], group: "vozni-park",
  desc: "Registracija, AO i kasko osiguranje, tehnički pregled — s upozorenjem 30 dana unaprijed.",

  seed({ data, rnd, today }) {
    const out = []; let k = 0;
    data.vozila.forEach((v, vi) => {
      for (const t of Object.keys(TYPES)) {
        if (t === "kasko" && v.year < 2019 && !/osob/i.test(v.type || "")) continue;
        const r = rnd();
        let off = r < .03 ? -Math.ceil(rnd() * 12) : r < .15 ? Math.ceil(rnd() * 28) : 35 + Math.floor(rnd() * 320);
        out.push({ id: `${v.id}-${t}`, vehicleId: v.id, type: t, date: iso(addDays(fromISO(today), off)) });
        k++;
      }
    });
    // da demo uvijek pokaže zanimljive slučajeve
    const set = (vi, t, off) => { const r = out.find((x) => x.vehicleId === data.vozila[vi]?.id && x.type === t); if (r) r.date = iso(addDays(fromISO(today), off)); };
    set(0, "tehnicki", 9); set(0, "ao", 210);
    if (data.vozila.length > 3) { set(1, "registracija", -4); set(2, "kasko", 12); set(3, "ao", 21); set(3, "registracija", 140); set(4, "tehnicki", 27); }
    return { rokovi: out };
  },

  pages: [{ route: "rokovi", title: "Rokovi vozila", icon: "calendar-clock", roles: ["admin"], nav: true, navOrder: 20, render }],

  alerts(ctx) {
    return store.col("rokovi").map((r) => ({ r, d: daysUntil(r.date) })).filter(({ d }) => d <= ctx.warnDays).map(({ r, d }) => ({
      id: r.id, severity: d < 0 ? "danger" : "warning", vehicleId: r.vehicleId, sortKey: d, module: "rokovi",
      title: `${rt(r.type).label} — ${ctx.vehicleLabel(r.vehicleId)}`,
      text: d < 0 ? `Isteklo ${fmtDate(r.date)} (${relDays(d)}). Vozilo ne smije na cestu.` : `Ističe ${fmtDate(r.date)} (${relDays(d)}).`,
      icon: rt(r.type).icon, href: "vozilo/" + r.vehicleId, actionRenew: r.id,
    }));
  },

  stats(ctx) {
    const rs = store.col("rokovi"); const w = ctx.warnDays;
    const exp = rs.filter((r) => daysUntil(r.date) < 0).length;
    const soon = rs.filter((r) => { const d = daysUntil(r.date); return d >= 0 && d <= w; }).length;
    return [
      { order: 20, label: `Ističe u ${w} dana`, value: soon, sub: "registracija, osiguranja, tehnički", icon: "calendar-clock", tone: "warning", href: "rokovi" },
      { order: 30, label: "Isteklo", value: exp, sub: exp ? "treba hitno riješiti" : "sve je uredno", icon: "triangle-alert", tone: "danger", href: "rokovi" },
    ];
  },

  widgets(ctx) {
    const rows = store.col("rokovi").map((r) => ({ ...r, d: daysUntil(r.date) })).sort((a, b) => a.d - b.d).slice(0, 7);
    return [{ order: 10, col: "main", html: `<div class="card card-flush"><div class="card-head"><h3>Najbliži rokovi</h3><a class="btn btn-secondary btn-small" href="#/rokovi">Svi rokovi</a></div>
      <div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Rok</th><th>Datum</th><th>Stanje</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="clickable" data-act="v-open" data-id="${r.vehicleId}"><td class="main"><span class="plate">${esc(ctx.vehicleLabel(r.vehicleId))}</span></td><td data-l="Rok">${rt(r.type).label}</td><td data-l="Datum">${fmtDate(r.date)}</td><td>${ctx.badge(r.d)}</td></tr>`).join("")}
      </tbody></table></div></div>` }];
  },

  vehicleSections(ctx, v) {
    const rs = store.col("rokovi").filter((r) => r.vehicleId === v.id);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Rokovi i osiguranja</h3><button class="btn btn-secondary btn-small" data-act="rok-new" data-v="${v.id}">${icon("plus")} Dodaj</button></div><div class="list">
      ${rs.map((r) => `<div class="list-item"><span class="icon-tile ${ctx.severity(daysUntil(r.date))==="danger"?"danger":ctx.severity(daysUntil(r.date))==="warning"?"warning":""}">${icon(rt(r.type).icon, "icon-md")}</span>
      <div class="grow"><div class="t">${rt(r.type).label}</div><div class="s">${fmtDate(r.date)} · ${relDays(daysUntil(r.date))}</div></div>${ctx.badge(daysUntil(r.date))}
      <button class="btn btn-secondary btn-small" data-act="rok-renew" data-id="${r.id}">Obnovi</button></div>`).join("") || `<div class="empty">Nema upisanih rokova.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("rok-renew", (el) => {
      const r = store.find("rokovi", el.dataset.id);
      const next = iso(addDays(fromISO(r.date < todayISO() ? todayISO() : r.date), 365));
      formModal({
        title: `Obnova: ${rt(r.type).label}`, intro: `${ctx.vehicleFull(r.vehicleId)} — trenutno do ${fmtDate(r.date)}.`, submitLabel: "Spremi obnovu",
        fields: [{ name: "date", label: "Vrijedi do", type: "date", required: true, value: next, full: true }, { name: "cost", label: "Trošak (€)", type: "number", step: "0.01", inputmode: "decimal", full: true }],
        onSubmit(f) {
          store.update("rokovi", r.id, { date: f.date });
          if (+f.cost > 0 && ctx.enabled("troskovi")) store.add("troskovi", { vehicleId: r.vehicleId, date: todayISO(), cat: r.type === "registracija" ? "registracija" : r.type === "tehnicki" ? "ostalo" : "osiguranje", amount: +f.cost, note: rt(r.type).label });
          ctx.rerender(); toast("Rok obnovljen");
        },
      });
    });
    ctx.on("rok-new", (el) => formModal({
      title: "Novi rok", submitLabel: "Dodaj",
      fields: [
        { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: el.dataset.v, full: true },
        { name: "type", label: "Vrsta", type: "select", options: Object.entries(rokTypes()).map(([k, t]) => [k, t.label]), full: true },
        { name: "date", label: "Vrijedi do", type: "date", required: true, full: true },
      ],
      onSubmit(f) { store.add("rokovi", { ...f }); ctx.rerender(); toast("Rok dodan"); },
    }));
    ctx.on("rok-filter", (el) => { fType = el.dataset.v; ctx.rerender(); });
    ctx.on("rk-search", (el) => { rkQ = el.value; ctx.rerender(); });
    ctx.on("rk-search-clr", () => { rkQ = ""; ctx.rerender(); });
  },
};

let fType = "sve";
let rkQ = "";
function render(ctx) {
  const rs = store.col("rokovi").map((r) => ({ ...r, d: daysUntil(r.date) })).filter((r) => (fType === "sve" || r.type === fType) && matchHr(`${ctx.vehicleLabel(r.vehicleId)} ${rt(r.type).label} ${r.date || ""}`, rkQ)).sort((a, b) => a.d - b.d);
  return `<div class="page-head"><div><h1 class="page-title">Rokovi vozila</h1><p class="page-description">Svi rokovi vozila poredani po datumu. Upozorenja se pokazuju ${ctx.warnDays} dana unaprijed.</p></div>
    <button class="btn btn-primary" data-act="rok-new">${icon("plus")} Novi rok</button></div>
  <div class="toolbar f2-toolbar-search">${searchFieldHtml({ input: "rk-search", clear: "rk-search-clr", value: rkQ, placeholder: "Pretraži vozilo, vrstu roka ili datum…", aria: "Pretraga rokova" })}<div class="chips">${[["sve", "Svi"], ...Object.entries(rokTypes()).map(([k, t]) => [k, t.label])].map(([k, l]) => `<button class="chip ${fType === k ? "on" : ""}" data-act="rok-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Rok</th><th>Vrijedi do</th><th>Preostalo</th><th>Stanje</th><th></th></tr></thead><tbody>
  ${rs.map((r) => `<tr><td class="main"><a class="plate" href="#/vozilo/${r.vehicleId}">${esc(ctx.vehicleLabel(r.vehicleId))}</a></td><td data-l="Rok">${rt(r.type).label}</td><td data-l="Vrijedi do">${fmtDate(r.date)}</td><td data-l="Preostalo">${relDays(r.d)}</td><td>${ctx.badge(r.d)}</td>
  <td class="right"><button class="btn btn-secondary btn-small" data-act="rok-renew" data-id="${r.id}">Obnovi</button></td></tr>`).join("")}</tbody></table></div></div>`;
}
