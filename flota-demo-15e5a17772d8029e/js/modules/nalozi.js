/* Putni nalozi i evidencija vožnji: vozač otvara i zatvara vožnju, ured vidi pregled, izvoz CSV i ispis. */
import { esc, icon, fmtDT, fmtKm, fmtNum, fmtDate, iso, addDays, fromISO, todayISO, nowStamp, downloadCSV, dayDiff } from "../util.js";
import { store } from "../store.js";
import { formModal, toast, popup } from "../ui.js";

export const PURPOSES = ["Dostava robe", "Prijevoz zaposlenika", "Službeni put", "Servis i održavanje", "Sastanak s klijentom", "Terenski rad"];
const ROUTES = {
  t1: [["Zagreb", "Karlovac", 56], ["Zagreb", "Varaždin", 80], ["Zagreb", "Osijek", 280], ["Zagreb", "Split", 410], ["Zagreb", "Rijeka", 160], ["Zagreb", "Slavonski Brod", 190], ["Zagreb", "Sisak", 55], ["Zagreb", "Zadar", 300], ["Zagreb", "Velika Gorica", 20], ["Zagreb", "Koprivnica", 100]],
  t2: [["Rijeka", "Pula", 105], ["Rijeka", "Zagreb", 160], ["Rijeka", "Karlovac", 130], ["Rijeka", "Opatija", 15], ["Rijeka", "Senj", 70], ["Rijeka", "Krk", 40], ["Rijeka", "Ljubljana", 120]],
};
const pad = (n, w = 4) => String(n).padStart(w, "0");
const noOf = (seq) => `PN-${new Date().getFullYear()}-${pad(seq)}`;
const nextNo = () => noOf(1 + Math.max(0, ...store.col("nalozi").map((n) => +String(n.no).split("-").pop() || 0)));
const km = (n) => (n.endKm != null ? n.endKm - n.startKm : null);
const sortNew = (a, b) => (b.startAt || "").localeCompare(a.startAt || "");

export const tripFor = (data, vehicleId, stamp) =>
  (data.nalozi || []).find((n) => n.vehicleId === vehicleId && n.startAt && n.startAt <= stamp && stamp <= (n.endAt || "9999"));

export default {
  id: "nalozi", title: "Putni nalozi", icon: "route", requires: ["vozila"], group: "voznje", since: 2,
  desc: "Evidencija vožnji: vozač otvara i zatvara vožnju, ured vidi pregled s izvozom u CSV i ispisom.",

  seed({ data, tenant, rnd, today }) {
    const drivers = tenant.users.filter((u) => u.role === "driver");
    const routes = ROUTES[tenant.id] || ROUTES.t1;
    const heavy = (v) => /teret|kamion/i.test(v.type || "");
    const out = [];
    data.vozila.forEach((v, vi) => {
      const pool = v.driverId ? [v.driverId] : drivers.map((d) => d.id);
      const n = 5 + Math.floor(rnd() * 3);
      const days = new Set();
      while (days.size < n) days.add(1 + Math.floor(rnd() * 32));
      const list = [...days].sort((a, b) => a - b); // od najnovijeg prema starijem
      let endKm = v.km - 5 - Math.floor(rnd() * 25);
      for (const ago of list) {
        const r = routes[Math.floor(rnd() * routes.length)];
        const dist = r[2] * 2 + 4 + Math.floor(rnd() * 9);
        const hh = 6 + Math.floor(rnd() * 4), mm = [0, 15, 30, 45][Math.floor(rnd() * 4)];
        const dur = Math.max(1.2, dist / (heavy(v) ? 55 : 70) + 0.8 + rnd());
        const d = iso(addDays(fromISO(today), -ago));
        const start = hh * 60 + mm, end = Math.min(23 * 60 + 40, Math.round(start + dur * 60));
        const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        out.push({ vehicleId: v.id, driverId: pool[Math.floor(rnd() * pool.length)], from: r[0], to: r[1], route: `${r[0]} – ${r[1]} – ${r[0]}`, purpose: PURPOSES[Math.floor(rnd() * PURPOSES.length)], startKm: endKm - dist, endKm, startAt: `${d}T${hm(start)}`, endAt: `${d}T${hm(end)}`, status: "zatvoren" });
        endKm -= dist + 5 + Math.floor(rnd() * 40);
      }
    });
    // otvorene vožnje: dvije u tijeku danas, jedna zaboravljena od jučer (daje upozorenje)
    const open = (vi, ago, hm, route, purpose) => {
      const v = data.vozila[vi]; if (!v || !v.driverId) return;
      const r = (ROUTES[tenant.id] || ROUTES.t1)[route % (ROUTES[tenant.id] || ROUTES.t1).length];
      const d = iso(addDays(fromISO(today), -ago));
      for (let i = out.length - 1; i >= 0; i--) if (out[i].vehicleId === v.id && out[i].startAt.slice(0, 10) >= d) out.splice(i, 1);
      out.push({ vehicleId: v.id, driverId: v.driverId, from: r[0], to: r[1], route: `${r[0]} – ${r[1]}`, purpose, startKm: v.km, endKm: null, startAt: `${d}T${hm}`, endAt: null, status: "otvoren" });
    };
    if (tenant.id === "t1") { open(0, 0, "07:30", 0, "Dostava robe"); open(2, 1, "18:10", 3, "Službeni put"); open(4, 0, "08:45", 8, "Sastanak s klijentom"); }
    else open(0, 0, "07:15", 0, "Dostava robe");
    out.sort((a, b) => (a.startAt || "").localeCompare(b.startAt || ""));
    return { nalozi: out.map((n, i) => ({ id: `${tenant.id}-pn${i + 1}`, no: noOf(i + 1), ...n })) };
  },

  pages: [
    { route: "nalozi", title: "Putni nalozi", icon: "route", roles: ["admin"], nav: true, navOrder: 10, bottom: true, short: "Nalozi", render: renderAdmin, badge: () => store.col("nalozi").filter((n) => n.status === "otvoren").length },
    { route: "moja-voznja", title: "Vožnja", icon: "route", roles: ["driver"], nav: true, navOrder: 10, bottom: true, render: renderDriver },
  ],
  driverTile: { route: "moja-voznja", label: "Vožnja", icon: "route" },

  driverCards(ctx) {
    const o = store.col("nalozi").find((n) => n.driverId === store.user.id && n.status === "otvoren");
    if (!o) return [];
    return [`<a class="card interactive banner" href="#/moja-voznja" data-go="moja-voznja"><span class="icon-tile warning">${icon("route", "icon-lg")}</span><div class="grow"><div class="t">Vožnja u tijeku</div><div class="s">${esc(o.route)} · od ${(o.startAt || "").slice(11, 16)} · ${esc(ctx.vehicleLabel(o.vehicleId))}</div></div><span class="btn btn-primary btn-small">Zatvori</span></a>`];
  },

  alerts(ctx) {
    const now = nowStamp();
    return store.col("nalozi").filter((n) => n.status === "otvoren" && n.startAt && dayDiff(n.startAt, now) >= 1).map((n) => ({
      id: n.id, severity: "warning", sortKey: 4, vehicleId: n.vehicleId, driverId: n.driverId, module: "nalozi", icon: "route", href: "nalozi", adminOnly: true,
      title: `Nezatvoren putni nalog — ${ctx.vehicleLabel(n.vehicleId)}`, text: `${n.no} (${n.route}) otvoren ${fmtDT(n.startAt)}, vozač ${ctx.userName(n.driverId)} još nije upisao završni km.`,
    }));
  },

  stats() {
    const open = store.col("nalozi").filter((n) => n.status === "otvoren").length;
    const lim = iso(addDays(new Date(), -30));
    const k30 = store.col("nalozi").filter((n) => n.status === "zatvoren" && (n.startAt || "").slice(0, 10) >= lim).reduce((s, n) => s + km(n), 0);
    return [{ order: 15, label: "Vožnje u tijeku", value: open, sub: `${fmtNum(k30)} km u zadnjih 30 dana`, icon: "route", href: "nalozi" }];
  },

  vehicleSections(ctx, v) {
    const rows = store.col("nalozi").filter((n) => n.vehicleId === v.id).sort(sortNew).slice(0, 5);
    return [{ col: "main", html: `<div class="card"><div class="card-head"><h3>Zadnje vožnje</h3><a class="btn btn-secondary btn-small" href="#/nalozi">Putni nalozi</a></div><div class="list">${rows.map((n) => `<div class="list-item"><span class="icon-tile ${n.status === "otvoren" ? "warning" : ""}">${icon("route", "icon-md")}</span><div class="grow"><div class="t">${esc(n.route)}</div><div class="s">${fmtDT(n.startAt)} · ${esc(ctx.userName(n.driverId))} · ${esc(n.purpose)}</div></div><b>${n.endKm != null ? fmtKm(km(n)) : `<span class="badge expiring">U tijeku</span>`}</b></div>`).join("") || `<div class="empty">Nema vožnji.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("n-filter", (el) => { flt.st = el.dataset.v; ctx.rerender(); });
    ctx.on("n-search", (el) => { flt.q = el.value; const p = el.selectionStart; ctx.rerender(); const n = document.querySelector('[data-input="n-search"]'); n?.focus(); n?.setSelectionRange(p, p); });
    ctx.on("n-print", () => window.print());
    ctx.on("pn-veh", (el) => { const v = ctx.vehicle(el.value); const k = document.getElementById("pn-km"); if (v && k) k.value = v.km; });
    ctx.on("n-csv", () => {
      const rows = filtered(ctx);
      downloadCSV(`putni-nalozi-${todayISO()}.csv`, [["Br. naloga", "Vozilo", "Vozač", "Relacija", "Svrha", "Polazak", "Dolazak", "Početni km", "Završni km", "Prijeđeno km", "Status"],
        ...rows.map((n) => [n.no, ctx.vehicleLabel(n.vehicleId), ctx.userName(n.driverId), n.route, n.purpose, fmtDT(n.startAt), fmtDT(n.endAt), n.startKm, n.endKm ?? "", km(n) ?? "", n.status === "otvoren" ? "U tijeku" : "Zatvoren"])]);
      toast(`Izvezeno ${rows.length} naloga (CSV)`);
    });
    ctx.on("n-new", () => {
      const v0 = ctx.vehicles()[0];
      formModal({
        title: "Novi putni nalog", submitLabel: "Spremi nalog",
        fields: [
          { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: v0?.id },
          { name: "driverId", label: "Vozač", type: "select", options: ctx.driverOptions(), value: v0?.driverId },
          { name: "from", label: "Polazište", required: true, placeholder: "npr. Zagreb" }, { name: "to", label: "Odredište", required: true, placeholder: "npr. Karlovac" },
          { name: "purpose", label: "Svrha", type: "select", options: PURPOSES, full: true },
          { name: "startKm", label: "Početni km", type: "number", inputmode: "numeric", required: true, value: v0?.km }, { name: "endKm", label: "Završni km (prazno = u tijeku)", type: "number", inputmode: "numeric" },
        ],
        onSubmit(f) {
          const s = +f.startKm, e = f.endKm ? +f.endKm : null;
          if (e != null && e < s) { popup({ icon: "triangle-alert", tone: "danger", title: "Provjeri kilometre", text: "Završni km ne može biti manji od početnog." }); return false; }
          const now = nowStamp();
          store.add("nalozi", { no: nextNo(), vehicleId: f.vehicleId, driverId: f.driverId, from: f.from, to: f.to, route: `${f.from} – ${f.to}`, purpose: f.purpose, startKm: s, endKm: e, startAt: now, endAt: e != null ? now : null, status: e != null ? "zatvoren" : "otvoren" });
          if (e != null) bumpKm(ctx, f.vehicleId, e, f.driverId);
          ctx.rerender(); toast("Putni nalog spremljen");
        },
      });
    });
    ctx.on("n-open", () => {
      const v = ctx.myVehicle(); const g = (id) => document.getElementById(id);
      const from = g("pn-from").value.trim(), to = g("pn-to").value.trim(), skm = Math.round(+g("pn-km").value);
      let bad = false;
      [["pn-from", from], ["pn-to", to], ["pn-km", skm]].forEach(([id, val]) => { g(id).classList.toggle("invalid", !val); if (!val) bad = true; });
      if (bad) return;
      const rec = store.add("nalozi", { no: nextNo(), vehicleId: g("pn-veh").value, driverId: store.user.id, from, to, route: `${from} – ${to}`, purpose: g("pn-purpose").value, startKm: skm, endKm: null, startAt: nowStamp(), endAt: null, status: "otvoren" });
      ctx.rerender();
      popup({ icon: "route", tone: "success", title: "Vožnja je otvorena", text: `${rec.no} · ${rec.route}. Sretan put! Kad završiš, upiši završni km.` });
    });
    ctx.on("n-close", (el) => {
      const n = store.find("nalozi", el.dataset.id); const inp = document.getElementById("pn-endkm");
      const e = Math.round(+inp.value);
      if (!e) { inp.classList.add("invalid"); inp.focus(); return; }
      if (e < n.startKm) { inp.classList.add("invalid"); return popup({ icon: "triangle-alert", tone: "danger", title: "Provjeri stanje", text: `Završni km (${fmtKm(e)}) ne može biti manji od početnog (${fmtKm(n.startKm)}).` }); }
      store.update("nalozi", n.id, { endKm: e, endAt: nowStamp(), status: "zatvoren" });
      bumpKm(ctx, n.vehicleId, e, n.driverId);
      ctx.rerender();
      popup({ icon: "circle-check", tone: "success", title: "Vožnja je zatvorena", text: `${n.no}: prijeđeno ${fmtKm(e - n.startKm)}. Kilometraža vozila je ažurirana.` });
    });
  },
};

/** Zatvorena vožnja podiže kilometražu vozila i (ako je modul uključen) upisuje stanje brojila. */
function bumpKm(ctx, vehicleId, endKm, driverId) {
  const v = ctx.vehicle(vehicleId); if (!v || endKm <= v.km) return;
  store.update("vozila", v.id, { km: endKm });
  if (ctx.enabled("kilometraza")) store.add("km", { vehicleId, driverId, date: todayISO(), km: endKm, photo: null });
}

const flt = { st: "sve", q: "" };
function filtered(ctx) {
  const q = flt.q.trim().toLowerCase();
  return store.col("nalozi").filter((n) => (flt.st === "sve" || (flt.st === "otvoren" ? n.status === "otvoren" : n.status === "zatvoren")) &&
    (!q || `${n.no} ${ctx.vehicleLabel(n.vehicleId)} ${ctx.userName(n.driverId)} ${n.route} ${n.purpose}`.toLowerCase().includes(q))).sort(sortNew);
}

function renderAdmin(ctx) {
  const rows = filtered(ctx);
  const all = store.col("nalozi");
  const lim = iso(addDays(new Date(), -30));
  const closed30 = all.filter((n) => n.status === "zatvoren" && (n.startAt || "").slice(0, 10) >= lim);
  const sumKm = closed30.reduce((s, n) => s + km(n), 0);
  return `<div class="page-head"><div><h1 class="page-title">Putni nalozi</h1><p class="page-description">Evidencija vožnji: tko je vozio koje vozilo, kamo i koliko km.</p></div>
    <div class="row wrap no-print"><button class="btn btn-secondary" data-act="n-csv">${icon("download")} Izvoz CSV</button><button class="btn btn-secondary" data-act="n-print">${icon("printer")} Ispis</button><button class="btn btn-primary" data-act="n-new">${icon("plus")} Novi nalog</button></div></div>
  <div class="stats-grid" style="margin-bottom:var(--card-gap)">
    <div class="card stat-card"><span class="icon-tile">${icon("route", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Vožnje u tijeku</span><span class="stat-number">${all.filter((n) => n.status === "otvoren").length}</span><span class="stat-sub">otvoreni nalozi</span></div></div>
    <div class="card stat-card"><span class="icon-tile">${icon("gauge", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Prijeđeno (30 dana)</span><span class="stat-number">${fmtNum(sumKm)} km</span><span class="stat-sub">${closed30.length} zatvorenih naloga</span></div></div>
    <div class="card stat-card"><span class="icon-tile">${icon("calendar-days", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Prosjek po vožnji</span><span class="stat-number">${closed30.length ? fmtNum(sumKm / closed30.length) : 0} km</span><span class="stat-sub">zadnjih 30 dana</span></div></div></div>
  <div class="toolbar no-print"><input class="input" placeholder="Pretraži po vozilu, vozaču ili relaciji" value="${esc(flt.q)}" data-input="n-search" aria-label="Pretraga">
    <div class="chips">${[["sve", "Svi"], ["otvoren", "U tijeku"], ["zatvoren", "Zatvoreni"]].map(([k, l]) => `<button class="chip ${flt.st === k ? "on" : ""}" data-act="n-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Br. naloga</th><th>Vozilo</th><th>Vozač</th><th>Relacija</th><th>Svrha</th><th>Polazak</th><th>Dolazak</th><th class="numeric">Km početni</th><th class="numeric">Km završni</th><th class="numeric">Prijeđeno</th><th>Status</th></tr></thead><tbody>
  ${rows.slice(0, 80).map((n) => `<tr><td class="main">${esc(n.no)}</td><td data-l="Vozilo"><a class="plate" href="#/vozilo/${n.vehicleId}">${esc(ctx.vehicleLabel(n.vehicleId))}</a></td><td data-l="Vozač">${esc(ctx.userName(n.driverId))}</td><td data-l="Relacija">${esc(n.route)}</td><td data-l="Svrha">${esc(n.purpose)}</td><td data-l="Polazak">${fmtDT(n.startAt)}</td><td data-l="Dolazak">${fmtDT(n.endAt)}</td><td class="numeric" data-l="Km početni">${fmtNum(n.startKm)}</td><td class="numeric" data-l="Km završni">${n.endKm != null ? fmtNum(n.endKm) : "—"}</td><td class="numeric" data-l="Prijeđeno">${n.endKm != null ? fmtKm(km(n)) : "—"}</td><td>${n.status === "otvoren" ? `<span class="badge expiring">U tijeku</span>` : `<span class="badge active">Zatvoren</span>`}</td></tr>`).join("") || `<tr><td colspan="11" class="empty">Nema naloga za zadani filtar.</td></tr>`}</tbody></table></div></div>
  <p class="muted print-only" style="margin-top:12px">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</p>`;
}

function renderDriver(ctx) {
  const mine = store.col("nalozi").filter((n) => n.driverId === store.user.id).sort(sortNew);
  const open = mine.find((n) => n.status === "otvoren");
  const v = ctx.myVehicle();
  const opts = [...(v ? [v] : []), ...ctx.poolVehicles().filter((x) => x.id !== v?.id)];
  const v0 = v || opts[0];
  const form = open ? `<div class="card" style="margin-bottom:var(--card-gap)"><div class="row"><span class="icon-tile warning">${icon("route", "icon-lg")}</span><div class="grow"><div class="t" style="font-weight:700;font-size:16px">Vožnja u tijeku</div><div class="sec">${esc(open.no)} · <span class="plate">${esc(ctx.vehicleLabel(open.vehicleId))}</span></div></div></div>
      <dl class="kv" style="margin:14px 0"><dt>Relacija</dt><dd>${esc(open.route)}</dd><dt>Svrha</dt><dd>${esc(open.purpose)}</dd><dt>Polazak</dt><dd>${fmtDT(open.startAt)}</dd><dt>Početni km</dt><dd><b>${fmtNum(open.startKm)}</b></dd></dl>
      <div class="form-group"><label class="form-label" for="pn-endkm">Završni km (stanje brojila) *</label><input class="input" id="pn-endkm" type="number" inputmode="numeric" placeholder="npr. ${fmtNum(open.startKm + 120)}"></div>
      <button class="btn btn-primary btn-large btn-block" data-act="n-close" data-id="${open.id}">${icon("square")} Zatvori vožnju</button></div>`
    : !v0 ? `<div class="card empty">Nema dostupnog vozila. Rezerviraj vozilo ili se javi u ured.</div>`
    : `<div class="card" style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>Nova vožnja</h3></div>
      <div class="form-group"><label class="form-label" for="pn-veh">Vozilo</label><select class="select" id="pn-veh" data-input="pn-veh">${opts.map((x) => `<option value="${x.id}">${esc(x.plate)} · ${esc(x.make)} ${esc(x.model)}</option>`).join("")}</select></div>
      <div class="field-grid"><div class="form-group"><label class="form-label" for="pn-from">Polazište *</label><input class="input" id="pn-from" placeholder="npr. ${store.tenant.city}" value="${esc(store.tenant.city)}"></div>
      <div class="form-group"><label class="form-label" for="pn-to">Odredište *</label><input class="input" id="pn-to" placeholder="npr. Karlovac"></div></div>
      <div class="form-group"><label class="form-label" for="pn-purpose">Svrha</label><select class="select" id="pn-purpose">${PURPOSES.map((p) => `<option>${p}</option>`).join("")}</select></div>
      <div class="form-group"><label class="form-label" for="pn-km">Početni km (stanje brojila) *</label><input class="input" id="pn-km" type="number" inputmode="numeric" value="${v0.km}"></div>
      <button class="btn btn-primary btn-large btn-block" data-act="n-open">${icon("play")} Otvori vožnju</button></div>`;
  return `<div class="page-head"><div><h1 class="page-title">Vožnja</h1><p class="page-description">Otvori vožnju prije polaska i zatvori je kad završiš.</p></div></div>${form}
  <div class="card"><div class="card-head"><h3>Moje zadnje vožnje</h3></div><div class="list">${mine.filter((n) => n !== open).slice(0, 6).map((n) => `<div class="list-item"><span class="icon-tile">${icon("route", "icon-md")}</span><div class="grow"><div class="t">${esc(n.route)}</div><div class="s">${fmtDT(n.startAt)} · ${esc(ctx.vehicleLabel(n.vehicleId))}</div></div><b>${fmtKm(km(n))}</b></div>`).join("") || `<div class="empty">Još nema vožnji.</div>`}</div></div>`;
}
