/* Rokovi vozača: vozačka dozvola, liječnički pregled, tahografska kartica — upozorenja kao za vozila. */
import { esc, icon, fmtDate, daysUntil, relDays, iso, addDays, fromISO } from "../util.js";
import { store } from "../store.js";
import { formModal, toast } from "../ui.js";

export const TYPES = {
  vozacka: { label: "Vozačka dozvola", icon: "id-card", years: 10 },
  lijecnicki: { label: "Liječnički pregled", icon: "stethoscope", years: 2 },
  tahograf: { label: "Tahografska kartica", icon: "credit-card", years: 5 },
};
let fType = "sve";

export default {
  id: "vozaci-rokovi", title: "Rokovi vozača", icon: "id-card", requires: ["vozila"], group: "vozni-park", since: 2,
  desc: "Vozačka dozvola, liječnički pregled i tahografska kartica s upozorenjem unaprijed.",

  seed({ data, tenant, rnd, today }) {
    const out = [];
    const at = (n) => iso(addDays(fromISO(today), n));
    tenant.users.filter((u) => u.role === "driver").forEach((u) => {
      const v = data.vozila.find((x) => x.driverId === u.id);
      out.push({ userId: u.id, type: "vozacka", date: at(200 + Math.floor(rnd() * 2400)) });
      out.push({ userId: u.id, type: "lijecnicki", date: at(40 + Math.floor(rnd() * 650)) });
      if (!v || !/osob/i.test(v.type || "")) out.push({ userId: u.id, type: "tahograf", date: at(90 + Math.floor(rnd() * 1500)) });
    });
    const set = (uid, t, n) => { const r = out.find((x) => x.userId === uid && x.type === t); if (r) r.date = at(n); };
    if (tenant.id === "t1") { set("u-d2", "lijecnicki", 11); set("u-d3", "tahograf", 26); set("u-d5", "lijecnicki", -6); set("u-d1", "vozacka", 410); }
    else { set("u2-d1", "tahograf", 19); }
    return { vozacRokovi: out.map((r, i) => ({ id: `${tenant.id}-vr${i + 1}`, ...r })) };
  },

  pages: [
    { route: "rokovi-vozaca", title: "Rokovi vozača", icon: "id-card", roles: ["admin"], nav: true, navOrder: 25, render: renderAdmin },
    { route: "moji-rokovi", title: "Moji rokovi", icon: "id-card", roles: ["driver"], nav: true, navOrder: 70, render: renderDriver },
  ],
  driverTile: { route: "moji-rokovi", label: "Moji rokovi", icon: "id-card" },

  alerts(ctx) {
    return store.col("vozacRokovi").map((r) => ({ r, d: daysUntil(r.date) })).filter(({ d }) => d <= ctx.warnDays).map(({ r, d }) => ({
      id: r.id, severity: d < 0 ? "danger" : "warning", sortKey: d, driverId: r.userId, module: "vozaci-rokovi", icon: TYPES[r.type].icon, href: "rokovi-vozaca",
      title: `${TYPES[r.type].label} — ${ctx.userName(r.userId)}`,
      text: d < 0 ? `Isteklo ${fmtDate(r.date)} (${relDays(d)}). Vozač ne smije voziti dok se ne obnovi.` : `Ističe ${fmtDate(r.date)} (${relDays(d)}).`,
    }));
  },

  driverCards(ctx) {
    const mine = store.col("vozacRokovi").filter((r) => r.userId === store.user.id).map((r) => ({ r, d: daysUntil(r.date) })).filter(({ d }) => d <= ctx.warnDays).sort((a, b) => a.d - b.d);
    return mine.map(({ r, d }) => `<a class="card interactive banner" href="#/moji-rokovi" data-go="moji-rokovi"><span class="icon-tile ${d < 0 ? "danger" : "warning"}">${icon(TYPES[r.type].icon, "icon-lg")}</span><div class="grow"><div class="t">${TYPES[r.type].label}</div><div class="s">${d < 0 ? `Isteklo ${fmtDate(r.date)}` : `Ističe ${fmtDate(r.date)} (${relDays(d)})`}</div></div>${icon("chevron-right")}</a>`);
  },

  init(ctx) {
    ctx.on("vr-filter", (el) => { fType = el.dataset.v; ctx.rerender(); });
    ctx.on("vr-new", () => formModal({
      title: "Novi rok vozača", submitLabel: "Dodaj rok",
      fields: [
        { name: "userId", label: "Vozač", type: "select", options: ctx.driverOptions(), full: true },
        { name: "type", label: "Vrsta", type: "select", options: Object.entries(TYPES).map(([k, t]) => [k, t.label]), full: true },
        { name: "date", label: "Vrijedi do", type: "date", required: true, full: true },
      ],
      onSubmit(f) { store.add("vozacRokovi", { ...f }); ctx.rerender(); toast("Rok dodan"); },
    }));
    ctx.on("vr-renew", (el) => {
      const r = store.find("vozacRokovi", el.dataset.id); const t = TYPES[r.type];
      const next = new Date(fromISO(r.date)); next.setFullYear(Math.max(next.getFullYear(), new Date().getFullYear()) + t.years);
      formModal({
        title: `Obnovi: ${t.label}`, submitLabel: "Spremi", intro: `${ctx.userName(r.userId)} · dosadašnji rok ${fmtDate(r.date)}`,
        fields: [{ name: "date", label: "Novi rok vrijedi do", type: "date", required: true, value: iso(next), full: true }],
        onSubmit(f) { store.update("vozacRokovi", r.id, { date: f.date }); ctx.rerender(); toast("Rok obnovljen"); },
      });
    });
  },
};

function renderAdmin(ctx) {
  const rs = store.col("vozacRokovi").map((r) => ({ ...r, d: daysUntil(r.date) })).filter((r) => fType === "sve" || r.type === fType).sort((a, b) => a.d - b.d);
  return `<div class="page-head"><div><h1 class="page-title">Rokovi vozača</h1><p class="page-description">Vozačke dozvole, liječnički pregledi i tahografske kartice. Upozorenja se pokazuju ${ctx.warnDays} dana unaprijed.</p></div>
    <button class="btn btn-primary" data-act="vr-new">${icon("plus")} Novi rok</button></div>
  <div class="toolbar"><div class="chips">${[["sve", "Svi"], ...Object.entries(TYPES).map(([k, t]) => [k, t.label])].map(([k, l]) => `<button class="chip ${fType === k ? "on" : ""}" data-act="vr-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozač</th><th>Vozilo</th><th>Rok</th><th>Vrijedi do</th><th>Preostalo</th><th>Stanje</th><th></th></tr></thead><tbody>
  ${rs.map((r) => { const v = ctx.vehicleOfDriver(r.userId); return `<tr><td class="main">${esc(ctx.userName(r.userId))}</td><td data-l="Vozilo">${v ? `<a class="plate" href="#/vozilo/${v.id}">${esc(v.plate)}</a>` : "—"}</td><td data-l="Rok">${TYPES[r.type].label}</td><td data-l="Vrijedi do">${fmtDate(r.date)}</td><td data-l="Preostalo">${relDays(r.d)}</td><td>${ctx.badge(r.d)}</td><td class="right"><button class="btn btn-secondary btn-small" data-act="vr-renew" data-id="${r.id}">Obnovi</button></td></tr>`; }).join("")}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const rs = store.col("vozacRokovi").filter((r) => r.userId === store.user.id).map((r) => ({ ...r, d: daysUntil(r.date) })).sort((a, b) => a.d - b.d);
  return `<div class="page-head"><div><h1 class="page-title">Moji rokovi</h1><p class="page-description">Valjanost tvojih dokumenata. Javi se u ured prije isteka.</p></div></div>
  <div class="card"><div class="list">${rs.map((r) => `<div class="list-item"><span class="icon-tile ${ctx.severity(r.d) === "danger" ? "danger" : ctx.severity(r.d) === "warning" ? "warning" : ""}">${icon(TYPES[r.type].icon, "icon-md")}</span><div class="grow"><div class="t">${TYPES[r.type].label}</div><div class="s">Vrijedi do ${fmtDate(r.date)} · ${relDays(r.d)}</div></div>${ctx.badge(r.d)}</div>`).join("") || `<div class="empty">Nema upisanih rokova.</div>`}</div></div>`;
}
