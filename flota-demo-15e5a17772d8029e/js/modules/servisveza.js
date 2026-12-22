/* Veza s DH-Logix Servisom (DEMO SIMULACIJA): zatvoreni radni nalog iz Servisa sam se upisuje u servisnu povijest vozila. */
import { esc, icon, fmtDate, fmtEur, fmtKm, fmtDT, iso, addDays, fromISO, todayISO, nowStamp } from "../util.js";
import { store } from "../store.js";
import { toast } from "../ui.js";

const JOBS = [
  { kind: "Veliki servis", work: "Zamjena ulja i filtara (ulje, zrak, gorivo, kabina), kontrola kočnica i podvozja", cost: 428.5 },
  { kind: "Kočnice", work: "Zamjena prednjih kočnih pločica i diskova, odzračivanje kočionog sustava", cost: 362.0 },
  { kind: "Mali servis", work: "Zamjena ulja i filtra ulja, kontrola razina tekućina", cost: 168.9 },
  { kind: "Zamjena guma", work: "Sezonska zamjena guma, balansiranje i provjera tlaka", cost: 84.0 },
  { kind: "Popravak", work: "Zamjena žarulja i senzora parkiranja, dijagnostika grešaka", cost: 126.4 },
  { kind: "Veliki servis", work: "Zamjena zupčastog remena i vodene pumpe, ulje i filtri", cost: 689.0 },
];
let spin = 0;
const no = (n) => `RN-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`;
const nextNo = () => no(300 + store.col("servisNalozi").length + 1);

export default {
  id: "servis-veza", title: "Veza s DH-Logix Servisom", icon: "workflow", requires: ["vozila", "servisi"], group: "vozni-park", since: 2,
  desc: "Demo simulacija: zatvoreni nalog iz DH-Logix Servisa sam se upisuje u servisnu povijest vozila.",

  seed({ data, tenant, today }) {
    const out = []; const sv = data.servisi || [];
    [[2, 150, 0], [5, 118, 2], [7, 190, 4]].forEach(([vi, ago, j]) => {
      const v = data.vozila[vi]; if (!v) return;
      const job = JOBS[j % JOBS.length]; const date = iso(addDays(fromISO(today), -ago));
      const id = `${tenant.id}-rn${out.length + 1}`;
      out.push({ id, no: no(280 + out.length + 1), vehicleId: v.id, closedAt: `${date}T15:40`, km: Math.max(1000, v.km - Math.round(ago * 105)), kind: job.kind, work: job.work, cost: job.cost, imported: true });
      sv.push({ id: `${id}-s`, vehicleId: v.id, date, km: out[out.length - 1].km, kind: job.kind, cost: job.cost, vendor: "DH-Logix Servis", note: job.work, nextDate: null, nextKm: null, source: "servis", refNo: out[out.length - 1].no });
    });
    data.servisi = sv;
    return { servisNalozi: out };
  },

  pages: [{ route: "servis-veza", title: "Nalozi iz Servisa", icon: "workflow", roles: ["admin"], nav: true, navOrder: 38, render }],

  widgets(ctx) {
    const rows = store.col("servisNalozi").sort((a, b) => (b.closedAt || "").localeCompare(a.closedAt || "")).slice(0, 3);
    return [{ order: 35, col: "side", html: `<div class="card"><div class="card-head"><h3>Iz DH-Logix Servisa</h3><a class="btn btn-secondary btn-small" href="#/servis-veza">Otvori</a></div><div class="list">${rows.map((n) => `<div class="list-item"><span class="icon-tile info">${icon("workflow", "icon-md")}</span><div class="grow"><div class="t"><span class="plate">${esc(ctx.vehicleLabel(n.vehicleId))}</span> · ${esc(n.kind)}</div><div class="s">${esc(n.no)} · zatvoren ${fmtDate(n.closedAt.slice(0, 10))}</div></div></div>`).join("") || `<div class="empty">Još nema naloga.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("sv-sim", () => {
      const vs = ctx.vehicles(); if (!vs.length) return;
      const v = vs[(spin * 3 + 1) % vs.length]; const job = JOBS[spin % JOBS.length]; spin++;
      const rec = store.add("servisNalozi", { no: nextNo(), vehicleId: v.id, closedAt: nowStamp(), km: v.km, kind: job.kind, work: job.work, cost: job.cost, imported: false });
      if (ctx.enabled("servisi")) {
        store.add("servisi", { vehicleId: v.id, date: todayISO(), km: v.km, kind: job.kind, cost: job.cost, vendor: "DH-Logix Servis", note: job.work, nextDate: iso(addDays(new Date(), 365)), nextKm: v.km + 15000, source: "servis", refNo: rec.no });
        if (ctx.enabled("troskovi")) store.add("troskovi", { vehicleId: v.id, date: todayISO(), cat: "servis", amount: job.cost, note: `${job.kind} (${rec.no})` });
        store.update("servisNalozi", rec.id, { imported: true });
      }
      store.notify({ title: `Zatvoren nalog iz Servisa: ${v.plate}`, text: `${rec.no} · ${job.kind}. Upisano u servisnu povijest vozila.`, icon: "workflow", tone: "info", href: "vozilo/" + v.id });
      ctx.rerender(); toast("Nalog je stigao i upisan");
    });
  },
};

function render(ctx) {
  const rows = store.col("servisNalozi").sort((a, b) => (b.closedAt || "").localeCompare(a.closedAt || ""));
  return `<div class="page-head"><div><h1 class="page-title">Servisni nalozi iz DH-Logix Servisa</h1><p class="page-description">Veza s DH-Logix Servisom: zatvoreni radni nalog za vozilo ove tvrtke upisuje se u servisnu povijest vozila.</p></div>
    <button class="btn btn-primary" data-act="sv-sim">${icon("zap")} Simuliraj dolazak zatvorenog naloga</button></div>
  <div class="info-box" style="margin-bottom:var(--card-gap)"><span class="icon-tile info">${icon("info", "icon-md")}</span><div><b>Ovo je demo simulacija.</b> Gumb „Simuliraj dolazak zatvorenog naloga” pokazuje što se događa kad serviser u DH-Logix Servisu zatvori nalog: nalog se sam upiše u servisnu povijest vozila, u troškove i obavijesti ured. <b>U pravoj verziji to je potpuno automatski</b> — nitko ništa ne prepisuje, a vozilo se povezuje po registraciji.</div></div>
  <div class="card card-flush"><div class="card-head"><h3>Servisni nalozi iz DH-Logix Servisa</h3></div><div style="padding:0 var(--card-padding)" class="list">${rows.map((n) => `<div class="list-item"><span class="icon-tile info">${icon("workflow", "icon-md")}</span><div class="grow"><div class="t"><a class="plate" href="#/vozilo/${n.vehicleId}">${esc(ctx.vehicleLabel(n.vehicleId))}</a> · ${esc(n.kind)} <span class="muted" style="font-weight:400">${esc(n.no)}</span></div><div class="s">${esc(n.work)}</div><div class="s">Zatvoren ${fmtDT(n.closedAt)} · ${fmtKm(n.km)} · ${fmtEur(n.cost)}</div></div>${n.imported ? `<span class="badge active">Upisano u servisnu povijest</span>` : `<span class="badge expiring">Čeka modul Servisi</span>`}</div>`).join("") || `<div class="empty">Još nema naloga iz Servisa. Klikni na simulaciju.</div>`}</div></div>`;
}
