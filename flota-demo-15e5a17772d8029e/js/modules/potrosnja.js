/* Potrošnja goriva: prosjek l/100 km po vozilu iz unosa goriva; upozorenje kad zadnje točenje odstupa više od 20 % od prosjeka. */
import { esc, icon, fmtDate, fmtNum, fmtPct, iso, addDays, fromISO, rng } from "../util.js";
import { store } from "../store.js";

export const LIMIT = 0.2;
const PROFILE = { Kamion: { base: 26, perDay: 170, tank: 140 }, Kombi: { base: 10.2, perDay: 110, tank: 55 }, Osobno: { base: 6.4, perDay: 70, tank: 38 } };
let flt = "sve";

/** Potrošnja između uzastopnih točenja (do punog spremnika): litre zadnjeg točenja / prijeđeni km. */
export function fuelStats(vehicleId) {
  const fills = store.col("troskovi").filter((t) => t.vehicleId === vehicleId && t.cat === "gorivo" && t.liters > 0 && t.km > 0)
    .sort((a, b) => a.km - b.km || (a.date || "").localeCompare(b.date || ""));
  const iv = [];
  for (let i = 1; i < fills.length; i++) {
    const dist = fills[i].km - fills[i - 1].km; if (dist < 50) continue;
    const cons = (fills[i].liters / dist) * 100; if (cons < 2 || cons > 60) continue;
    iv.push({ date: fills[i].date, km: fills[i].km, dist, liters: fills[i].liters, cons });
  }
  const last = iv[iv.length - 1];
  const base = iv.slice(0, -1);
  const sumL = base.reduce((s, x) => s + x.liters, 0), sumD = base.reduce((s, x) => s + x.dist, 0);
  const avg = sumD ? (sumL / sumD) * 100 : null;
  const dev = last && avg && base.length >= 4 ? last.cons / avg - 1 : null;
  return { iv, last, avg, dev, n: fills.length };
}
const devTone = (dev) => (dev == null ? "info" : dev > 0.35 ? "expired" : Math.abs(dev) > LIMIT ? "expiring" : "active");
const devText = (dev) => (dev == null ? "—" : Math.abs(dev) > LIMIT ? `${fmtPct(dev)} · ${dev > 0 ? "veća potrošnja" : "niža od uobičajene"}` : `${fmtPct(dev)} · uobičajeno`);

export default {
  id: "potrosnja", title: "Potrošnja goriva", icon: "fuel", requires: ["vozila", "troskovi"], group: "troskovi", since: 2,
  desc: "Prosjek l/100 km po vozilu iz unosa goriva i upozorenje kad zadnje točenje odstupa više od 20 %.",

  /** Dosadašnji demo unosi goriva nisu imali smislene kilometre pa se zamjenjuju dosljednima (ručni unosi ostaju). */
  seed({ data, rnd, today, tenant }) {
    const keep = (data.troskovi || []).filter((t) => !(t.cat === "gorivo" && /-g\d+$/.test(String(t.id))));
    const fuel = [];
    const anomalies = tenant.id === "t1" ? { 1: 1.34, 5: 1.27, 8: 0.77, 11: 1.18 } : { 2: 1.31 };
    data.vozila.forEach((v, vi) => {
      const p = PROFILE[v.type] || PROFILE.Kombi;
      const base = (v.fuel === "Hibrid" ? 4.9 : v.fuel === "Benzin" ? p.base * 1.12 : p.base) * (0.92 + rnd() * 0.16);
      const perDay = p.perDay * (0.8 + rnd() * 0.4);
      const rows = []; let day = -176, odo = 0;
      while (day < -1) {
        const cons = base * (1 + (rnd() - 0.5) * 0.12);
        const liters = p.tank * (0.62 + rnd() * 0.3);
        const dist = (liters / cons) * 100;
        day += Math.max(1, Math.round(dist / perDay)); odo += dist;
        if (day > -1) break;
        rows.push({ day, odo, liters });
      }
      if (!rows.length) return;
      const shift = v.km - 8 - Math.round(rnd() * 40) - rows[rows.length - 1].odo;
      const f = anomalies[vi];
      rows.forEach((r, k) => {
        let liters = r.liters;
        if (f && k === rows.length - 1) liters = r.liters * f;
        liters = Math.round(liters * 10) / 10;
        const price = 1.44 + 0.12 * Math.sin(r.day / 29) + rnd() * 0.04;
        fuel.push({ id: `${v.id}-f${k}`, vehicleId: v.id, date: iso(addDays(fromISO(today), r.day)), cat: "gorivo", liters, amount: Math.round(liters * price * 100) / 100, km: Math.round(r.odo + shift), driverId: v.driverId, note: "" });
      });
    });
    data.troskovi = [...keep, ...fuel];
    return { potrosnjaVer: [1] };
  },

  pages: [{ route: "potrosnja", title: "Potrošnja goriva", icon: "fuel", roles: ["admin"], nav: true, navOrder: 20, render: renderAdmin }],

  alerts(ctx) {
    const out = [];
    for (const v of ctx.vehicles()) {
      const s = fuelStats(v.id); if (s.dev == null || Math.abs(s.dev) <= LIMIT) continue;
      out.push({ id: `${v.id}-pot`, severity: s.dev > 0.35 ? "danger" : "warning", sortKey: s.dev > 0.35 ? -1 : 1, vehicleId: v.id, module: "potrosnja", icon: "fuel", href: "potrosnja",
        title: `Potrošnja goriva — ${v.plate}`, text: `Zadnje točenje ${fmtNum(s.last.cons, 1)} l/100 km, prosjek ${fmtNum(s.avg, 1)} (${fmtPct(s.dev)}). ${s.dev > 0 ? "Provjeri vozilo, tlak guma i način vožnje." : "Moguće je da točenje nije upisano — provjeri unose."}` });
    }
    return out;
  },

  stats(ctx) {
    const bad = ctx.vehicles().filter((v) => { const s = fuelStats(v.id); return s.dev != null && Math.abs(s.dev) > LIMIT; }).length;
    return [{ order: 45, label: "Odstupanje goriva", value: bad, sub: bad ? "više od 20 % od prosjeka" : "potrošnja uobičajena", icon: "fuel", tone: bad ? "warning" : "", href: "potrosnja" }];
  },

  driverCards(ctx) {
    const v = ctx.myVehicle(); if (!v) return [];
    const s = fuelStats(v.id); if (!s.avg) return [];
    return [`<div class="card" style="margin-bottom:var(--card-gap)"><div class="row"><span class="icon-tile">${icon("fuel", "icon-lg")}</span><div class="grow"><div class="t">Moja potrošnja</div><div class="s">Prosjek ${fmtNum(s.avg, 1)} l/100 km · zadnje točenje ${fmtNum(s.last.cons, 1)}</div></div>${s.dev != null && Math.abs(s.dev) > LIMIT ? `<span class="badge expiring">${fmtPct(s.dev)}</span>` : `<span class="badge active">Uredno</span>`}</div></div>`];
  },

  vehicleSections(ctx, v) {
    const s = fuelStats(v.id); const iv = s.iv.slice(-10);
    if (!iv.length) return [];
    const max = Math.max(...iv.map((x) => x.cons), s.avg || 0) * 1.05;
    return [{ col: "main", html: `<div class="card"><div class="card-head"><h3>Potrošnja goriva</h3><span class="badge ${devTone(s.dev)}">${s.avg ? `${fmtNum(s.avg, 1)} l/100 km` : "—"}</span></div>
      <div class="cons-chart">${s.avg ? `<i class="cons-avg" style="bottom:${s.avg / max * 100}%"><em>prosjek</em></i>` : ""}${iv.map((x) => `<div class="cons-col" title="${fmtDate(x.date)} · ${fmtNum(x.cons, 1)} l/100 km"><b>${fmtNum(x.cons, 1)}</b><i class="${s.avg && Math.abs(x.cons / s.avg - 1) > LIMIT ? "out" : ""}" style="height:${x.cons / max * 100}%"></i></div>`).join("")}</div>
      <div class="muted" style="font-size:12px;margin-top:8px">Zadnjih ${iv.length} točenja · ${s.dev != null ? devText(s.dev) : "premalo podataka za usporedbu"}</div></div>` }];
  },

  init(ctx) { ctx.on("po-filter", (el) => { flt = el.dataset.v; ctx.rerender(); }); },
};

function renderAdmin(ctx) {
  const rows = ctx.vehicles().map((v) => ({ v, s: fuelStats(v.id) })).filter((x) => x.s.avg);
  const list = rows.filter((x) => flt === "sve" || (x.s.dev != null && Math.abs(x.s.dev) > LIMIT)).sort((a, b) => Math.abs(b.s.dev ?? 0) - Math.abs(a.s.dev ?? 0));
  const byType = {};
  rows.forEach(({ v, s }) => { (byType[v.type] ||= { l: 0, d: 0 }); const b = s.iv.slice(0, -1); byType[v.type].l += b.reduce((x, y) => x + y.liters, 0); byType[v.type].d += b.reduce((x, y) => x + y.dist, 0); });
  const types = Object.entries(byType).map(([t, x]) => [t, x.d ? x.l / x.d * 100 : 0]); const mx = Math.max(1, ...types.map((x) => x[1]));
  const bad = rows.filter((x) => x.s.dev != null && Math.abs(x.s.dev) > LIMIT).length;
  return `<div class="page-head"><div><h1 class="page-title">Potrošnja goriva</h1><p class="page-description">Prosjek l/100 km po vozilu računa se iz unosa goriva. Upozorenje se javlja kad zadnje točenje odstupa više od ${Math.round(LIMIT * 100)} % od prosjeka.</p></div></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Prosjek po vrsti vozila</h3></div><div class="bars">${types.map(([t, a]) => `<div class="bar-row"><span class="sec">${t}</span><div class="bar-track"><div class="bar-fill" style="width:${a / mx * 100}%"></div></div><span class="right">${fmtNum(a, 1)} l</span></div>`).join("")}</div></div>
    <div class="card"><div class="card-head"><h3>Odstupanja</h3></div><div class="stat-number" style="${bad ? "color:var(--warning)" : ""}">${bad}</div><div class="muted">${bad ? "vozila s većim ili manjim odstupanjem od prosjeka" : "nema odstupanja"}</div></div></div>
  <div class="toolbar"><div class="chips">${[["sve", "Sva vozila"], ["odstupanje", "Samo odstupanja"]].map(([k, l]) => `<button class="chip ${flt === k ? "on" : ""}" data-act="po-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Vrsta</th><th class="numeric">Prosjek l/100 km</th><th class="numeric">Zadnje točenje</th><th>Odstupanje</th><th class="numeric">Točenja</th></tr></thead><tbody>
  ${list.map(({ v, s }) => `<tr class="clickable" data-act="v-open" data-id="${v.id}"><td class="main"><span class="plate">${esc(v.plate)}</span></td><td data-l="Vrsta">${v.type}</td><td class="numeric" data-l="Prosjek">${fmtNum(s.avg, 1)}</td><td class="numeric" data-l="Zadnje">${fmtNum(s.last.cons, 1)} <span class="muted">(${fmtDate(s.last.date)})</span></td><td><span class="badge ${devTone(s.dev)}">${devText(s.dev)}</span></td><td class="numeric" data-l="Točenja">${s.n}</td></tr>`).join("") || `<tr><td colspan="6" class="empty">Nema vozila za zadani filtar.</td></tr>`}</tbody></table></div></div>`;
}
