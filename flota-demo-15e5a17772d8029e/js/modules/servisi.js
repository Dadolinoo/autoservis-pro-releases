/* Servisi: povijest i sljedeći servis po datumu ili kilometrima. */
import { esc, icon, fmtDate, fmtEur, fmtKm, fmtNum, daysUntil, relDays, iso, addDays, fromISO, todayISO , matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { formModal, toast } from "../ui.js";
import { SERVICE_KIND_SUGGESTIONS, serviceKindLabel, prepareServiceWrite } from "../normalizacija.js";
import { SUPPORTED_CURRENCIES, applyExpenseCurrency, fmtMoney, currencyForVehicleChange, currencyForSave } from "../valute.js";

const KINDS = ["Mali servis", "Veliki servis", "Zamjena guma", "Kočnice", "Popravak", "Zamjena ulja"];
const VENDORS = ["Autoservis Tomić", "Truck Servis Zagreb", "Vulkal d.o.o.", "Auto Kuća Horvat", "MAN Servis Zagreb", "Ovlašteni servis Sever"];

export default {
  id: "servisi", title: "Servisi", icon: "wrench", requires: ["vozila"], group: "vozni-park",
  desc: "Povijest servisa i podsjetnik na sljedeći servis po datumu ili kilometrima.",

  seed({ data, rnd, today }) {
    const out = [];
    data.vozila.forEach((v, i) => {
      const n = 2 + Math.floor(rnd() * 2);
      for (let k = 0; k < n; k++) {
        const ago = 20 + k * 150 + Math.floor(rnd() * 60);
        const kind = KINDS[Math.floor(rnd() * KINDS.length)];
        const km = Math.max(1000, v.km - Math.round((ago / 365) * 38000));
        const last = k === 0;
        out.push({
          id: `${v.id}-s${k}`, vehicleId: v.id, date: iso(addDays(fromISO(today), -ago)), km, kind,
          cost: Math.round((kind === "Veliki servis" ? 520 : kind === "Zamjena guma" ? 380 : kind === "Kočnice" ? 290 : 160) * (0.8 + rnd() * 0.7) * 100) / 100,
          vendor: VENDORS[Math.floor(rnd() * VENDORS.length)], note: "",
          nextDate: last ? iso(addDays(fromISO(today), [8, 24, 70, 150, 36, 19, 120][i % 7])) : null,
          nextKm: last ? v.km + [4200, 900, 9000, 14000, 1300, 7000][i % 6] : null,
        });
      }
    });
    return { servisi: out };
  },

  pages: [{ route: "servisi", title: "Servisi", icon: "wrench", roles: ["admin"], nav: true, navOrder: 30, render }],

  alerts(ctx) {
    const out = [];
    for (const v of ctx.vehicles()) {
      const last = latest(v.id); if (!last) continue;
      if (last.nextDate) { const d = daysUntil(last.nextDate); if (d <= ctx.warnDays) out.push({ id: last.id + "-d", severity: d < 0 ? "danger" : "warning", vehicleId: v.id, sortKey: d, module: "servisi", icon: "wrench", href: "vozilo/" + v.id, title: `Servis — ${v.plate}`, text: `Sljedeći servis ${fmtDate(last.nextDate)} (${relDays(d)}).` }); }
      if (last.nextKm) { const left = last.nextKm - v.km; if (left <= ctx.serviceWarnKm) out.push({ id: last.id + "-k", severity: left <= 0 ? "danger" : "warning", vehicleId: v.id, sortKey: left <= 0 ? -1 : 25, module: "servisi", icon: "gauge", href: "vozilo/" + v.id, title: `Servis po kilometrima — ${v.plate}`, text: left <= 0 ? `Prekoračeno za ${fmtKm(-left)}.` : `Do servisa je preostalo još ${fmtKm(left)}.` }); }
    }
    return out;
  },

  widgets(ctx) {
    const rows = ctx.vehicles().map((v) => ({ v, s: latest(v.id) })).filter((x) => x.s?.nextDate).sort((a, b) => a.s.nextDate.localeCompare(b.s.nextDate)).slice(0, 4);
    return [{ order: 30, col: "side", html: `<div class="card"><div class="card-head"><h3>Sljedeći servisi</h3><a class="btn btn-secondary btn-small" href="#/servisi">Svi</a></div><div class="list">
      ${rows.map(({ v, s }) => `<div class="list-item"><span class="icon-tile">${icon("wrench", "icon-md")}</span><div class="grow"><div class="t plate">${esc(v.plate)}</div><div class="s">${fmtDate(s.nextDate)} · ${relDays(daysUntil(s.nextDate))}</div></div>${ctx.badge(daysUntil(s.nextDate))}</div>`).join("")}</div></div>` }];
  },

  vehicleSections(ctx, v) {
    const hist = store.col("servisi").filter((s) => s.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const last = hist[0];
    return [{ col: "main", html: `<div class="card"><div class="card-head"><h3>Servisi</h3><button class="btn btn-secondary btn-small" data-act="serv-new" data-v="${v.id}">${icon("plus")} Novi servis</button></div>
      ${last?.nextDate ? `<div class="list-item" style="padding-top:0"><span class="icon-tile warning">${icon("calendar-clock", "icon-md")}</span><div class="grow"><div class="t">Sljedeći servis: ${fmtDate(last.nextDate)}</div><div class="s">${last.nextKm ? `ili na ${fmtKm(last.nextKm)} (još ${fmtKm(Math.max(0, last.nextKm - v.km))})` : ""}</div></div>${ctx.badge(daysUntil(last.nextDate))}</div>` : ""}
      <div class="list">${hist.map((s) => `<div class="list-item"><div class="grow"><div class="t">${esc(serviceKindLabel(s.kind))}${s.source === "servis" ? ` <span class="badge info">iz Servisa</span>` : ""}</div><div class="s">${fmtDate(s.date)} · ${fmtKm(s.km)} · ${esc(s.vendor)}</div></div><b>${fmtMoney(s.cost, s.currency || "EUR")}</b></div>`).join("") || `<div class="empty">Nema upisanih servisa.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("sr-search", (el) => { srQ = el.value; ctx.rerender(); });
    ctx.on("sr-search-clr", () => { srQ = ""; ctx.rerender(); });
    ctx.on("serv-new", (el) => {
      const v0 = el.dataset.v ? ctx.vehicle(el.dataset.v) : ctx.vehicles()[0];
      let manualCur = false;
      formModal({
        title: "Novi servis", submitLabel: "Spremi servis",
        fields: [
          { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: v0.id, full: true },
          { name: "kind", label: "Vrsta servisa", type: "text", suggestions: SERVICE_KIND_SUGGESTIONS, required: true, placeholder: "Odaberi ili upiši vrstu servisa" }, { name: "date", label: "Datum", type: "date", required: true, value: todayISO() },
          { name: "km", label: "Kilometraža", type: "number", inputmode: "numeric", required: true, value: v0.km }, { name: "cost", label: "Trošak", type: "number", step: "0.01", inputmode: "decimal", required: true },
          { name: "currency", label: "Valuta", type: "select", options: SUPPORTED_CURRENCIES, value: ctx.defaultCurrency(v0.id) },
          { name: "vendor", label: "Servis", full: true, placeholder: "Naziv servisa" },
          { name: "nextDate", label: "Sljedeći servis (datum)", type: "date" }, { name: "nextKm", label: "Sljedeći servis (km)", type: "number", inputmode: "numeric" },
        ],
        onChange(name, el, form) {
          if (name === "currency") { manualCur = true; return; }
          if (name !== "vehicleId") return;
          const sel = form.querySelector('[name="currency"]'); if (!sel) return;
          sel.value = currencyForVehicleChange({ existing: null, manual: manualCur, current: sel.value, vehicleCurrency: ctx.defaultCurrency(el.value) });
        },
        onSubmit(f) {
          const veh = ctx.vehicle(f.vehicleId);
          const br = veh ? ctx.branchOf(veh.branchId) : null;
          const cur = currencyForSave({ existing: null, manual: manualCur, chosen: f.currency, vehicleCurrency: ctx.defaultCurrency(f.vehicleId) });
          const priced = applyExpenseCurrency({ date: f.date, amount: +f.cost, currency: cur }, { branch: br });
          const rec = prepareServiceWrite({ ...f, km: +f.km, cost: +f.cost, currency: priced.currency, amount_eur: priced.amount_eur, exchange_rate: priced.exchange_rate, exchange_rate_date: priced.exchange_rate_date, exchange_rate_source: priced.exchange_rate_source, exchange_rate_fallback: priced.exchange_rate_fallback, rate_estimated: priced.rate_estimated, rate_status: priced.rate_status, needs_rate_refresh: priced.needs_rate_refresh, nextKm: f.nextKm ? +f.nextKm : null, nextDate: f.nextDate || null }, ctx.lang);
          const savedSrv = store.add("servisi", rec);
          if (ctx.enabled("troskovi")) store.add("troskovi", applyExpenseCurrency({ vehicleId: f.vehicleId, serviceId: savedSrv?.id || null, date: f.date, cat: "servis", amount: +f.cost, currency: cur, note: serviceKindLabel(rec.kind) }, { branch: br }));
          ctx.rerender(); toast("Servis spremljen");
        },
      });
    });
  },
};

export function latest(vehicleId) {
  return store.col("servisi").filter((s) => s.vehicleId === vehicleId).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
}

let srQ = "";
function render(ctx, focusId = "") {
  const canCosts = !store.isVoditelj && ctx.canDo("troskovi", "pregled");
  const all = store.col("servisi").filter((x) => matchHr(`${ctx.vehicleLabel(x.vehicleId)} ${serviceKindLabel(x.kind)} ${x.vendor || ""} ${x.note || ""} ${x.date || ""}`, srQ)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const upcoming = ctx.vehicles().map((v) => ({ v, s: latest(v.id) })).filter((x) => (x.s?.nextDate || x.s?.nextKm) && matchHr(`${x.v.plate} ${x.v.make || ""} ${x.v.model || ""} ${x.s?.vendor || ""}`, srQ)).sort((a, b) => (a.s.nextDate || "9").localeCompare(b.s.nextDate || "9"));
  return `<div class="page-head"><div><h1 class="page-title">Servisi</h1><p class="page-description">Sljedeći servis po datumu ili kilometrima i cijela povijest.</p></div>
    <button class="btn btn-primary" data-act="serv-new">${icon("plus")} Novi servis</button></div>
  <div class="toolbar f2-toolbar-search">${searchFieldHtml({ input: "sr-search", clear: "sr-search-clr", value: srQ, placeholder: "Pretraži vozilo, vrstu servisa, servisera ili napomenu…", aria: "Pretraga servisa" })}</div>
  <div class="card card-flush" style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>Planirani servisi</h3></div><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Datum</th><th>Ili na km</th><th class="numeric">Trenutno</th><th>Stanje</th></tr></thead><tbody>
  ${upcoming.map(({ v, s }) => `<tr class="clickable" data-act="v-open" data-id="${v.id}"><td class="main"><span class="plate">${esc(v.plate)}</span></td><td data-l="Datum">${s.nextDate ? fmtDate(s.nextDate) : "—"}</td><td data-l="Na km">${s.nextKm ? fmtKm(s.nextKm) : "—"}</td><td class="numeric" data-l="Trenutno">${fmtKm(v.km)}</td><td>${s.nextDate ? ctx.badge(daysUntil(s.nextDate)) : ""}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="card card-flush"><div class="card-head"><h3>Povijest servisa</h3></div><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Datum</th><th>Vrsta</th><th>Servis</th><th class="numeric">Km</th><th class="numeric">Trošak</th></tr></thead><tbody>
  ${(() => { const sl = all.slice(0, 40); if (focusId && !sl.some((x) => x.id === focusId)) { const h = store.col("servisi").find((x) => x.id === focusId); if (h) sl.unshift(h); } return sl; })().map((s) => `<tr data-focus-id="${esc(s.id)}"${s.id === focusId ? ' class="row-selected f2-focus-hit"' : ""}><td class="main"><span class="plate">${esc(ctx.vehicleLabel(s.vehicleId))}</span></td><td data-l="Datum">${fmtDate(s.date)}</td><td data-l="Vrsta">${esc(serviceKindLabel(s.kind))}${s.source === "servis" ? ` <span class="badge info">iz Servisa</span>` : ""}</td><td data-l="Servis">${esc(s.vendor)}</td><td class="numeric" data-l="Km">${fmtNum(s.km)}</td><td class="numeric" data-l="Trošak">${canCosts ? fmtEur(s.cost) : "—"}</td></tr>`).join("")}</tbody></table></div></div>`;
}
