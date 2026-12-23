/* Putni nalozi i evidencija vožnji: vozač otvara i zatvara vožnju, ured vidi pregled, izvoz CSV i ispis. */
import { esc, icon, fmtDT, fmtHM, fmtKm, fmtNum, fmtDate, iso, addDays, fromISO, todayISO, nowStamp, downloadCSV, dayDiff, plateHtml, matchHr, searchFieldHtml, pluralHr } from "../util.js";
import { store } from "../store.js";
import { PURPOSE_SUGGESTIONS, purposeLabel, prepareOrderWrite } from "../normalizacija.js";
import { formModal, toast, popup } from "../ui.js";

export const PURPOSES = ["Dostava robe", "Prijevoz zaposlenika", "Službeni put", "Servis i održavanje", "Sastanak s klijentom", "Terenski rad"];
const ROUTES = {
  t1: [["Zagreb", "Karlovac", 56], ["Zagreb", "Varaždin", 80], ["Zagreb", "Osijek", 280], ["Zagreb", "Split", 410], ["Zagreb", "Rijeka", 160], ["Zagreb", "Slavonski Brod", 190], ["Zagreb", "Sisak", 55], ["Zagreb", "Zadar", 300], ["Zagreb", "Velika Gorica", 20], ["Zagreb", "Koprivnica", 100]],
  t2: [["Rijeka", "Pula", 105], ["Rijeka", "Zagreb", 160], ["Rijeka", "Karlovac", 130], ["Rijeka", "Opatija", 15], ["Rijeka", "Senj", 70], ["Rijeka", "Krk", 40], ["Rijeka", "Ljubljana", 120]],
};
const pad = (n, w = 4) => String(n).padStart(w, "0");
const noOf = (seq) => `PN-${new Date().getFullYear()}-${pad(seq)}`;
/** Kratka deterministička oznaka vozača (V + 5 znakova base36 iz FNV-1a hasha user_id); radi potpuno offline. */
export function driverTag(driverId) {
  const s = String(driverId || "");
  if (!s) return "";
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return "V" + h.toString(36).toUpperCase().padStart(7, "0").slice(-5);
}
export function nextOrderNo(list, { isAdmin = true, vehicle = null, vehicleId = "", driverId = "", year = new Date().getFullYear() } = {}) {
  const existing = new Set((list || []).map((n) => String(n?.no || "")));
  if (isAdmin) {
    const re = new RegExp("^PN-" + year + "-(\\d+)$");
    let max = 0;
    for (const n of list || []) { const m = re.exec(String(n?.no || "")); if (m) max = Math.max(max, +m[1] || 0); }
    let seq = max + 1;
    let cand = `PN-${year}-${pad(seq)}`;
    while (existing.has(cand)) { seq++; cand = `PN-${year}-${pad(seq)}`; }
    return cand;
  }
  // Vozač zbog RLS-a vidi samo naloge svog vozila: prefiks s oznakom vozila sprječava sudar brojeva s drugim vozilima u tvrtki
  const rawTag = String(vehicle?.plate || vehicleId || driverId || "V").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "V";
  // Krug 3 (P1): vozilo bez stalnog vozača dijeli više vozača koji zbog RLS-a ne vide tuđe naloge -> u broj ide i oznaka vozača.
  // Poznato ograničenje: isti vozač koji istovremeno otvori nalog na dva uređaja bez signala može dobiti isti broj.
  const drv = driverTag(driverId);
  const tag = drv ? rawTag + "-" + drv : rawTag;
  const re = new RegExp("^PN-" + year + "-" + tag + "-(\\d+)$");
  let max = 0;
  for (const n of list || []) { const m = re.exec(String(n?.no || "")); if (m) max = Math.max(max, +m[1] || 0); }
  let seq = max + 1;
  let cand = `PN-${year}-${tag}-${pad(seq)}`;
  while (existing.has(cand)) { seq++; cand = `PN-${year}-${tag}-${pad(seq)}`; }
  return cand;
}
const nextNo = (vehicleId) => nextOrderNo(store.col("nalozi"), {
  isAdmin: store.role === "admin",
  vehicle: vehicleId ? store.find("vozila", vehicleId) : null,
  vehicleId,
  driverId: store.user?.id || "",
});
const km = (n) => (n.endKm != null ? n.endKm - n.startKm : null);

/** Kompaktni prikaz dugog broja naloga u tablici (npr. PN-2026-ZG2227HI-V29D19-0001 -> PN-2026-…-0001); puni broj ostaje u title, CSV-u, ispisu i pretrazi. */
export function formatOrderNo(no) {
  const full = String(no ?? "").trim();
  if (!full) return { short: "—", full: "", isShortened: false };
  const parts = full.split("-").filter(Boolean);
  if (full.length > 16 && parts.length >= 4) {
    return { short: `${parts[0]}-${parts[1]}-…-${parts[parts.length - 1]}`, full, isShortened: true };
  }
  if (full.length > 18) {
    return { short: `${full.slice(0, 8)}…${full.slice(-4)}`, full, isShortened: true };
  }
  return { short: full, full, isShortened: false };
}

/** Spojeni prikaz polaska i dolaska za jedan stupac tablice (datum gore, vrijeme od–do dolje; za višednevne vožnje oba datuma). */
export function fmtTripTimeCell(startAt, endAt) {
  if (!startAt) return { top: "—", sub: "", title: "—" };
  const sDay = String(startAt).slice(0, 10);
  const sHm = fmtHM(startAt);
  const fullTitle = `${fmtDT(startAt)} – ${endAt ? fmtDT(endAt) : "u tijeku"}`;
  if (!endAt) {
    return { top: fmtDate(sDay), sub: `${sHm} – u tijeku`, title: fullTitle };
  }
  const eDay = String(endAt).slice(0, 10);
  const eHm = fmtHM(endAt);
  if (sDay === eDay) {
    return { top: fmtDate(sDay), sub: `${sHm} – ${eHm}`, title: fullTitle };
  }
  return { top: `${fmtDate(sDay)} ${sHm}`, sub: `→ ${fmtDate(eDay)} ${eHm}`, title: fullTitle };
}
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
    ctx.on("n-search", (el) => { flt.q = el.value; ctx.rerender(); });
    ctx.on("n-search-clr", () => { flt.q = ""; ctx.rerender(); });
    ctx.on("n-print", () => window.print());
    ctx.on("pn-veh", (el) => { const v = ctx.vehicle(el.value); const k = document.getElementById("pn-km"); if (v && k) k.value = v.km; });
    ctx.on("n-csv", () => {
      const rows = filtered(ctx);
      downloadCSV(`putni-nalozi-${todayISO()}.csv`, [["Br. naloga", "Vozilo", "Vozač", "Relacija", "Svrha", "Polazak", "Dolazak", "Početni km", "Završni km", "Prijeđeno km", "Status"],
        ...rows.map((n) => [n.no, ctx.vehicleLabel(n.vehicleId), ctx.userName(n.driverId), n.route, purposeLabel(n.purpose), fmtDT(n.startAt), fmtDT(n.endAt), n.startKm, n.endKm ?? "", km(n) ?? "", n.status === "otvoren" ? "U tijeku" : "Zatvoren"])]);
      toast(`Izvezeno ${rows.length} ${pluralHr(rows.length, "nalog", "naloga", "naloga")} (CSV)`);
    });
    ctx.on("n-new", () => {
      const v0 = ctx.vehicles()[0];
      formModal({
        title: "Novi putni nalog", submitLabel: "Spremi nalog",
        fields: [
          { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: v0?.id },
          { name: "driverId", label: "Vozač", type: "select", options: ctx.driverOptions(), value: v0?.driverId },
          { name: "from", label: "Polazište", required: true, placeholder: "npr. Zagreb" }, { name: "to", label: "Odredište", required: true, placeholder: "npr. Karlovac" },
          { name: "purpose", label: "Svrha", type: "text", suggestions: PURPOSE_SUGGESTIONS, placeholder: "Odaberi ili upiši svrhu vožnje", full: true },
          { name: "startKm", label: "Početni km", type: "number", inputmode: "numeric", required: true, value: v0?.km }, { name: "endKm", label: "Završni km (prazno = u tijeku)", type: "number", inputmode: "numeric" },
        ],
        onSubmit(f) {
          const s = +f.startKm, e = f.endKm ? +f.endKm : null;
          if (e != null && e < s) { popup({ icon: "triangle-alert", tone: "danger", title: "Provjeri kilometre", text: "Završni km ne može biti manji od početnog." }); return false; }
          const now = nowStamp();
          store.add("nalozi", prepareOrderWrite({ no: nextNo(f.vehicleId), vehicleId: f.vehicleId, driverId: f.driverId, from: f.from, to: f.to, route: `${f.from} – ${f.to}`, purpose: f.purpose, startKm: s, endKm: e, startAt: now, endAt: e != null ? now : null, status: e != null ? "zatvoren" : "otvoren" }, ctx.lang));
          if (e != null) bumpKm(ctx, f.vehicleId, e, f.driverId);
          ctx.rerender(); toast("Putni nalog spremljen");
        },
      });
    });
    ctx.on("pn-endkm-input", (el) => {
      const start = +el.dataset.start || 0;
      const v = Math.round(+el.value);
      const badge = document.getElementById("pn-dist-badge");
      if (!badge) return;
      if (!el.value || !Number.isFinite(v)) { badge.className = "pn-dist muted"; badge.textContent = "Upiši završni km"; return; }
      const d = v - start;
      if (d < 0) { badge.className = "pn-dist bad"; badge.textContent = `${fmtNum(d)} km · Manje od početnog`; }
      else { badge.className = "pn-dist ok"; badge.textContent = `${fmtNum(d)} km ✓`; }
    });
    ctx.on("n-open", () => {
      const existingOpen = store.col("nalozi").find((n) => n.driverId === store.user.id && n.status === "otvoren");
      if (existingOpen) {
        return popup({ icon: "triangle-alert", tone: "warning", title: "Vožnja je već otvorena", text: `Već imaš otvoren putni nalog ${existingOpen.no} (${existingOpen.route}). Zatvori ga prije otvaranja novog.` });
      }
      const g = (id) => document.getElementById(id);
      const from = g("pn-from").value.trim(), to = g("pn-to").value.trim(), skm = Math.round(+g("pn-km").value);
      let bad = false;
      [["pn-from", from], ["pn-to", to], ["pn-km", skm]].forEach(([id, val]) => { g(id).classList.toggle("invalid", !val); if (!val) bad = true; });
      if (bad) return;
      const rec = store.add("nalozi", prepareOrderWrite({ no: nextNo(g("pn-veh").value), vehicleId: g("pn-veh").value, driverId: store.user.id, from, to, route: `${from} → ${to}`, purpose: g("pn-purpose").value, startKm: skm, endKm: null, startAt: nowStamp(), endAt: null, status: "otvoren" }, ctx.lang));
      ctx.rerender();
      toast(navigator.onLine === false ? `${rec.no} otvoren bez signala — poslat će se kad se vrati veza` : `Vožnja ${rec.no} je otvorena`);
    });
    ctx.on("n-close", (el) => {
      const n = store.find("nalozi", el.dataset.id); if (!n || n.status === "zatvoren") return;
      const inp = document.getElementById("pn-endkm");
      const note = String(document.getElementById("pn-note")?.value || "").trim().slice(0, 240);
      const e = Math.round(+inp.value);
      if (!e) { inp.classList.add("invalid"); inp.focus(); return; }
      if (e < n.startKm) { inp.classList.add("invalid"); return popup({ icon: "triangle-alert", tone: "danger", title: "Provjeri stanje", text: `Završni km (${fmtKm(e)}) ne može biti manji od početnog (${fmtKm(n.startKm)}).` }); }
      store.update("nalozi", n.id, { endKm: e, endAt: nowStamp(), status: "zatvoren", ...(note ? { note } : {}) });
      bumpKm(ctx, n.vehicleId, e, n.driverId);
      ctx.rerender();
      toast(navigator.onLine === false ? `${n.no} zatvoren bez signala (${fmtKm(e - n.startKm)})` : `Vožnja ${n.no} zatvorena — prijeđeno ${fmtKm(e - n.startKm)}`);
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
  return store.col("nalozi").filter((n) => (flt.st === "sve" || (flt.st === "otvoren" ? n.status === "otvoren" : n.status === "zatvoren")) &&
    matchHr(`${n.no || ""} ${ctx.vehicleLabel(n.vehicleId)} ${ctx.userName(n.driverId)} ${n.route || ""} ${n.from || ""} ${n.to || ""} ${n.purpose || ""} ${n.note || ""}`, flt.q)).sort(sortNew);
}

function renderAdmin(ctx, focusId = "") {
  const rows = filtered(ctx);
  const all = store.col("nalozi");
  const openCount = all.filter((n) => n.status === "otvoren").length;
  const lim = iso(addDays(new Date(), -30));
  const closed30 = all.filter((n) => n.status === "zatvoren" && (n.startAt || "").slice(0, 10) >= lim);
  const sumKm = closed30.reduce((s, n) => s + km(n), 0);
  const visibleRows = (() => {
    const sl = rows.slice(0, 80);
    if (focusId && !sl.some((x) => x.id === focusId)) {
      const h = all.find((x) => x.id === focusId);
      if (h) sl.unshift(h);
    }
    return sl;
  })();
  return `<div class="page-head"><div><h1 class="page-title">Putni nalozi</h1><p class="page-description">Evidencija vožnji: tko je vozio koje vozilo, kamo i koliko km.</p></div>
    <div class="row wrap no-print"><button class="btn btn-secondary" data-act="n-csv">${icon("download")} Izvoz CSV</button><button class="btn btn-secondary" data-act="n-print">${icon("printer")} Ispis</button><button class="btn btn-primary" data-act="n-new">${icon("plus")} Novi nalog</button></div></div>
  <div class="stats-grid" style="margin-bottom:var(--card-gap)">
    <div class="card stat-card"><span class="icon-tile">${icon("route", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Vožnje u tijeku</span><span class="stat-number">${openCount}</span><span class="stat-sub">${pluralHr(openCount, "otvoreni nalog", "otvorena naloga", "otvorenih naloga")}</span></div></div>
    <div class="card stat-card"><span class="icon-tile">${icon("gauge", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Prijeđeno (30 dana)</span><span class="stat-number">${fmtNum(sumKm)} km</span><span class="stat-sub">${closed30.length} ${pluralHr(closed30.length, "zatvoreni nalog", "zatvorena naloga", "zatvorenih naloga")}</span></div></div>
    <div class="card stat-card"><span class="icon-tile">${icon("calendar-days", "icon-lg")}</span><div class="stat-content"><span class="stat-label">Prosjek po vožnji</span><span class="stat-number">${closed30.length ? fmtNum(sumKm / closed30.length) : 0} km</span><span class="stat-sub">zadnjih 30 dana</span></div></div></div>
  <div class="toolbar no-print">${searchFieldHtml({ input: "n-search", clear: "n-search-clr", value: flt.q, placeholder: "Pretraži broj naloga, vozilo, vozača, relaciju ili svrhu…", aria: "Pretraga putnih naloga" })}
    <div class="chips">${[["sve", "Svi"], ["otvoren", "U tijeku"], ["zatvoren", "Zatvoreni"]].map(([k, l]) => `<button class="chip ${flt.st === k ? "on" : ""}" data-act="n-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush pn-table-card"><div class="table-scroll pn-table-scroll"><table class="data-table cards-m pn-table"><thead><tr><th class="pn-col-no">Br. naloga</th><th class="pn-col-veh">Vozilo</th><th class="pn-col-drv">Vozač</th><th class="pn-col-route">Relacija</th><th class="pn-col-purpose">Svrha</th><th class="pn-col-time">Vrijeme</th><th class="numeric pn-col-km">Km (od–do)</th><th class="numeric pn-col-dist">Prijeđeno</th><th class="pn-col-status">Status</th></tr></thead><tbody>
  ${visibleRows.map((n) => {
    const noFmt = formatOrderNo(n.no);
    const drv = ctx.userName(n.driverId);
    const route = n.route || "—";
    const purp = purposeLabel(n.purpose) || "—";
    const tm = fmtTripTimeCell(n.startAt, n.endAt);
    const kmTitle = `Početni: ${fmtNum(n.startKm)} km · Završni: ${n.endKm != null ? fmtNum(n.endKm) + " km" : "u tijeku"}`;
    const noCell = noFmt.isShortened
      ? `<span class="pn-no-screen" tabindex="0" title="${esc(noFmt.full)}" aria-label="${esc(noFmt.full)}">${esc(noFmt.short)}</span><span class="pn-no-full pn-no-print">${esc(noFmt.full)}</span>`
      : `<span title="${esc(noFmt.full)}">${esc(noFmt.full)}</span>`;
    return `<tr data-focus-id="${esc(n.id)}"${n.id === focusId ? ' class="row-selected f2-focus-hit"' : ""}><td class="main pn-col-no">${noCell}</td><td class="pn-col-veh" data-l="Vozilo"><a class="plate" href="#/vozilo/${n.vehicleId}">${esc(ctx.vehicleLabel(n.vehicleId))}</a></td><td class="pn-col-drv" data-l="Vozač"><span class="pn-trunc" title="${esc(drv)}">${esc(drv)}</span></td><td class="pn-col-route" data-l="Relacija"><span class="pn-route" title="${esc(route)}">${esc(route)}</span></td><td class="pn-col-purpose" data-l="Svrha"><span class="pn-purpose" title="${esc(purp)}">${esc(purp)}</span></td><td class="pn-col-time" data-l="Vrijeme"><div class="pn-stack" title="${esc(tm.title)}"><span class="pn-top">${esc(tm.top)}</span>${tm.sub ? `<span class="pn-sub">${esc(tm.sub)}</span>` : ""}</div></td><td class="numeric pn-col-km" data-l="Km (od–do)"><div class="pn-stack pn-km-stack" title="${esc(kmTitle)}"><span class="pn-top">${fmtNum(n.startKm)}</span><span class="pn-sub">${n.endKm != null ? "→ " + fmtNum(n.endKm) : "→ —"}</span></div></td><td class="numeric pn-col-dist" data-l="Prijeđeno">${n.endKm != null ? fmtKm(km(n)) : "—"}</td><td class="pn-col-status" data-l="Status">${n.status === "otvoren" ? `<span class="badge expiring">U tijeku</span>` : `<span class="badge active">Zatvoren</span>`}</td></tr>`;
  }).join("") || `<tr><td colspan="9" class="empty">Nema naloga za zadani filtar.</td></tr>`}</tbody></table></div></div>
  <p class="muted print-only" style="margin-top:12px">© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</p>`;
}

function fmtTripDuration(startAt) {
  if (!startAt) return "—";
  const t = new Date(startAt).getTime();
  if (!Number.isFinite(t)) return "—";
  const mins = Math.max(1, Math.round((Date.now() - t) / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function renderDriver(ctx) {
  const mine = store.col("nalozi").filter((n) => n.driverId === store.user.id).sort(sortNew);
  const open = mine.find((n) => n.status === "otvoren");
  const v = open ? (ctx.vehicle(open.vehicleId) || ctx.myVehicle()) : ctx.myVehicle();
  const opts = [...(v ? [v] : []), ...ctx.poolVehicles().filter((x) => x.id !== v?.id)];
  const v0 = v || opts[0];
  const off = typeof navigator !== "undefined" && navigator.onLine === false;

  const tripFuelCount = open
    ? store.col("troskovi").filter((t) => t.cat === "gorivo" && (t.tripId === open.id || (t.vehicleId === open.vehicleId && t.driverId === store.user.id && (t.date || "") >= (open.startAt || "").slice(0, 10)))).length
    : 0;

  const body = open ? `
    <div class="drv-live-trip">
      <div class="drv-live-head"><span class="drv-live-dot"></span><span>Vožnja u tijeku · ${esc(open.no)}</span></div>
      <div class="drv-live-route">${esc(open.route)}</div>
      <div class="drv-live-sub">${esc(open.purpose)} · otvoreno ${fmtDT(open.startAt)}</div>
      <div class="drv-live-kvs">
        <div><span>Početni km</span><b>${fmtNum(open.startKm)}</b></div>
        <div><span>Trajanje</span><b>${esc(fmtTripDuration(open.startAt))}</b></div>
        <div><span>Točenja</span><b>${tripFuelCount}</b></div>
      </div>
    </div>

    <div class="flt-card">
      <div class="flt-card-h"><span>Zatvaranje vožnje</span><a class="btn btn-secondary btn-small" href="#/moje-gorivo">${icon("fuel", "icon-sm")} Točenje</a></div>
      <div class="form-group">
        <label class="form-label" for="pn-endkm">Završni km (stanje brojila) *</label>
        <div class="pn-km-wrap">
          <input class="input" id="pn-endkm" type="number" inputmode="numeric" data-start="${open.startKm}" data-input="pn-endkm-input" placeholder="npr. ${fmtNum(open.startKm + 120)}">
          <span id="pn-dist-badge" class="pn-dist muted">Početni: ${fmtNum(open.startKm)} km</span>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="pn-note">Napomena (nije obavezno)</label>
        <input class="input" id="pn-note" placeholder="npr. Isporuka predana u 09:30">
      </div>
      <button type="button" class="btn btn-primary fault-submit" data-act="n-close" data-id="${esc(open.id)}">${icon("square", "icon-sm")} Zatvori vožnju</button>
    </div>`
    : !v0 ? `<div class="flt-card empty">Nema dostupnog vozila. Rezerviraj vozilo ili se javi u ured.</div>`
    : `<div class="flt-card">
      <div class="flt-card-h"><span>Otvori vožnju</span></div>
      <div class="form-group"><label class="form-label" for="pn-veh">Vozilo</label><select class="select" id="pn-veh" data-input="pn-veh">${opts.map((x) => `<option value="${x.id}">${esc(x.plate)} · ${esc(x.make)} ${esc(x.model)}</option>`).join("")}</select></div>
      <div class="form-group"><label class="form-label" for="pn-purpose">Svrha</label><select class="select" id="pn-purpose">${PURPOSES.map((p) => `<option>${p}</option>`).join("")}</select></div>
      <div class="field-grid">
        <div class="form-group"><label class="form-label" for="pn-from">Polazište *</label><input class="input" id="pn-from" placeholder="npr. ${esc(store.tenant.city || "Zagreb")}" value="${esc(store.tenant.city || "Zagreb")}"></div>
        <div class="form-group"><label class="form-label" for="pn-to">Odredište *</label><input class="input" id="pn-to" placeholder="npr. Rijeka"></div>
      </div>
      <div class="form-group"><label class="form-label" for="pn-km">Početni km (stanje brojila) *</label><input class="input" id="pn-km" type="number" inputmode="numeric" value="${v0.km || 0}"></div>
      <button type="button" class="btn btn-primary fault-submit" data-act="n-open">${icon("play", "icon-sm")} Otvori vožnju</button>
    </div>`;

  return `<div class="drv-subpage">
    <div class="drv-subhead">
      <a class="drv-back-btn" href="#/vozac-pocetna" aria-label="Natrag">${icon("arrow-left", "icon-md")}</a>
      <h1 class="drv-subtitle">Putni nalog</h1>
      ${v0 ? plateHtml(v0.plate, v0, { sm: true }) : ""}
    </div>
    ${body}
    ${off || store.pending > 0 ? `<div class="drv-offline-bar" role="status"><span class="drv-offline-ico">${icon(off ? "wifi-off" : "cloud", "icon-sm")}</span><div class="drv-offline-copy"><b>Čeka slanje</b><span>Poslat će se kad se vrati veza.</span></div></div>` : ""}
    <div class="flt-card">
      <div class="flt-card-h"><span>Moje zadnje vožnje</span></div>
      <div class="list">${mine.filter((n) => n !== open).slice(0, 6).map((n) => `<div class="list-item"><span class="icon-tile">${icon("route", "icon-md")}</span><div class="grow"><div class="t">${esc(n.route)}</div><div class="s">${esc(n.no)} · ${fmtDT(n.startAt)} · ${esc(n.purpose || "")}</div></div><b>${fmtKm(km(n))}</b></div>`).join("") || `<div class="empty">Još nema vožnji.</div>`}</div>
    </div>
  </div>`;
}
