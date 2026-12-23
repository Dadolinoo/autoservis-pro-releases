/* Rokovi vozača: vozačka dozvola, liječnički pregled, tahografska kartica — upozorenja kao za vozila. */
import { esc, icon, fmtDate, fmtNum, daysUntil, relDays, iso, addDays, fromISO, todayISO, plateHtml, matchHr, searchFieldHtml, pluralHr } from "../util.js";
import { statusChip } from "../ui-components.js";
import { store } from "../store.js";
import { formModal, toast } from "../ui.js";

export const TYPES = {
  vozacka: { label: "Vozačka dozvola", icon: "id-card", years: 10 },
  lijecnicki: { label: "Liječnički pregled", icon: "stethoscope", years: 2 },
  tahograf: { label: "Tahografska kartica", icon: "credit-card", years: 5 },
};
let fType = "sve";
let fQ = "";
let selDriverId = null;
let lastFocusId = "";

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
    ctx.on("vr-search", (el) => { fQ = el.value; ctx.rerender(); });
    ctx.on("vr-search-clr", () => { fQ = ""; ctx.rerender(); });
    ctx.on("drv-pick", (el) => { selDriverId = el.dataset.id; if (typeof history !== "undefined" && typeof location !== "undefined" && location.hash.startsWith("#/rokovi-vozaca/")) { lastFocusId = ""; history.replaceState(null, "", "#/rokovi-vozaca"); } ctx.rerender(); });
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

const AV_COLORS = ["#f59e0b", "#60a5fa", "#34d399", "#a78bfa", "#fb7185", "#38bdf8", "#84cc16"];
const initials = (name) => String(name || "V").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "V";

function renderAdmin(ctx, focusId = "") {
  const drivers = store.tenant.users.filter((u) => u.role === "driver");
  const allRokovi = store.col("vozacRokovi").map((r) => ({ ...r, d: daysUntil(r.date) }));
  const allKazne = store.col("kazne");
  const allNalozi = store.col("nalozi");
  const allTroskovi = store.col("troskovi");
  const mk = todayISO().slice(0, 7);

  const rows = drivers.map((u, idx) => {
    const v = ctx.vehicleOfDriver(u.id);
    const rs = allRokovi.filter((r) => r.userId === u.id).sort((a, b) => a.d - b.d);
    const soon = rs.filter((r) => r.d <= ctx.warnDays);
    const unpaidFines = allKazne.filter((k) => k.driverId === u.id && k.status !== "placeno").length;
    const openTrip = allNalozi.find((n) => n.driverId === u.id && n.status === "otvoren");
    const monthTrips = allNalozi.filter((n) => n.driverId === u.id && (n.startAt || "").startsWith(mk) && n.endKm != null);
    const monthKm = monthTrips.reduce((s, n) => s + Math.max(0, (+n.endKm || 0) - (+n.startKm || 0)), 0);
    const monthLiters = allTroskovi.filter((t) => t.driverId === u.id && t.cat === "gorivo" && (t.date || "").startsWith(mk)).reduce((s, t) => s + (+t.liters || 0), 0);
    const onField = !!openTrip || !!v;
    return { u, idx, v, rs, soon, unpaidFines, openTrip, monthKm, monthLiters, onField };
  });

  const cAll = rows.length;
  const cField = rows.filter((r) => r.onField).length;
  const cSoon = rows.filter((r) => r.soon.length > 0).length;
  const cNoVeh = rows.filter((r) => !r.v).length;

  const shown = rows.filter((r) => {
    const passType = fType === "teren" ? r.onField : fType === "uskoro" ? r.soon.length > 0 : fType === "bez" ? !r.v : true;
    if (!passType) return false;
    if (!fQ.trim()) return true;
    const dlTxt = r.rs.map((x) => TYPES[x.type]?.label || x.type).join(" ");
    return matchHr(`${r.u.name} ${r.u.phone || ""} ${r.u.username || ""} ${ctx.branchName(r.u.branchId)} ${r.v?.plate || ""} ${r.v?.make || ""} ${r.v?.model || ""} ${dlTxt}`, fQ);
  });

  if (!focusId) { lastFocusId = ""; } else if (focusId !== lastFocusId && rows.some((r) => r.u.id === focusId)) { lastFocusId = focusId; selDriverId = focusId; if (!shown.some((r) => r.u.id === focusId)) { const hit = rows.find((r) => r.u.id === focusId); if (hit) shown.unshift(hit); } }
  if (!selDriverId || !shown.some((r) => r.u.id === selDriverId)) {
    selDriverId = shown[0]?.u.id || rows[0]?.u.id || null;
  }
  const sel = rows.find((r) => r.u.id === selDriverId) || null;

  return `
  <div class="page-head">
    <div>
      <h1 class="page-title">Vozači</h1>
      <p class="page-description">${cAll} ${pluralHr(cAll, "vozač", "vozača", "vozača")} · ${cNoVeh} bez dodijeljenog vozila · osobni rokovi, kazne i PIN</p>
    </div>
    <div class="row" style="gap:8px">
      <a class="btn btn-secondary btn-small" href="#/kazne">Kazne</a>
      <a class="btn btn-secondary btn-small" href="#/pin-vozac">PIN za vozača</a>
      <button type="button" class="btn btn-primary" data-act="vr-new">${icon("plus", "icon-sm")} Novi rok</button>
    </div>
  </div>

  <div class="toolbar f2-toolbar-search">
    ${searchFieldHtml({ input: "vr-search", clear: "vr-search-clr", value: fQ, placeholder: "Pretraži vozača, telefon, poslovnicu ili vozilo…", aria: "Pretraga vozača" })}
    <div class="chips">
      ${[["sve", "Svi", cAll], ["teren", "Na terenu", cField], ["uskoro", "Rok uskoro", cSoon], ["bez", "Bez vozila", cNoVeh]].map(([k, l, n]) =>
        `<button type="button" class="chip ${fType === k ? "on" : ""}" data-act="vr-filter" data-v="${k}">${l} <b>${n}</b></button>`
      ).join("")}
    </div>
  </div>

  <div class="drv-mgr-grid">
    <section class="sp-card">
      <div class="table-scroll">
        <table class="data-table cards-m drv-mgr-table">
          <thead><tr><th>Vozač</th><th>Vozilo</th><th>Stanje</th><th>Osobni rokovi</th><th>Kazne</th><th></th></tr></thead>
          <tbody>
            ${shown.map((r) => {
              const avColor = AV_COLORS[r.idx % AV_COLORS.length];
              const isSel = r.u.id === selDriverId;
              const statusHtml = r.openTrip
                ? statusChip("ok", "U vožnji")
                : r.v ? statusChip("ok", "Na terenu") : statusChip("neutral", "Bez vozila");
              const dlHtml = r.soon.length
                ? r.soon.slice(0, 2).map((x) => statusChip(x.d < 0 ? "danger" : "warn", (TYPES[x.type]?.label || x.type) + " · " + relDays(x.d))).join(" ")
                : statusChip("ok", "Sve OK");
              const fineHtml = r.unpaidFines ? statusChip("danger", r.unpaidFines + " neplaćena") : '<span class="muted">—</span>';
              return `<tr class="clickable ${isSel ? "row-selected" : ""}${isSel && focusId && r.u.id === focusId ? " f2-focus-hit" : ""}" data-act="drv-pick" data-id="${esc(r.u.id)}" data-focus-id="${esc(r.u.id)}">
                <td data-label="Vozač"><div class="drv-cell"><span class="drv-av" style="background:${avColor}">${esc(initials(r.u.name))}</span><div><b>${esc(r.u.name)}</b><span class="muted" style="display:block;font-size:12px">${esc(ctx.branchName(r.u.branchId) || "Vozač")}</span></div></div></td>
                <td data-label="Vozilo">${r.v ? plateHtml(r.v.plate, r.v, { sm: true }) : '<span class="muted">nema dodijeljeno</span>'}</td>
                <td data-label="Stanje" class="drv-status-cell">${statusHtml}</td>
                <td data-label="Rokovi"><div class="row wrap" style="gap:4px">${dlHtml}</div></td>
                <td data-label="Kazne">${fineHtml}</td>
                <td class="right muted drv-chev-cell">${icon("chevron-right", "icon-sm")}</td>
              </tr>`;
            }).join("") || '<tr><td colspan="6" class="empty">Nema vozača za zadani filtar.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>

    ${sel ? `<aside class="sp-card drv-mgr-side">
      <div class="drv-side-head">
        <span class="drv-av lg" style="background:${AV_COLORS[sel.idx % AV_COLORS.length]}">${esc(initials(sel.u.name))}</span>
        <div>
          <h3 style="margin:0;font-size:17px">${esc(sel.u.name)}</h3>
          <div class="muted" style="font-size:12.5px">Vozač · ${esc(ctx.branchName(sel.u.branchId) || store.tenant.name)}</div>
        </div>
      </div>

      <div class="drv-side-sec">TRENUTNO</div>
      <div class="drv-side-kv"><span>Vozilo</span>${sel.v ? `<a href="#/vozilo/${esc(sel.v.id)}">${plateHtml(sel.v.plate, sel.v, { sm: true })}</a>` : '<span class="muted">Nema dodijeljeno</span>'}</div>
      <div class="drv-side-kv"><span>Aktivna vožnja</span><b>${sel.openTrip ? esc(sel.openTrip.route) : "Nema otvorene vožnje"}</b></div>
      <div class="drv-side-kv"><span>Ovaj mjesec</span><b>${fmtNum(sel.monthKm)} km · ${fmtNum(sel.monthLiters, 0)} l</b></div>

      <div class="drv-side-sec" style="margin-top:14px">OSOBNI ROKOVI</div>
      ${sel.rs.map((x) => `<div class="drv-side-kv">
        <span>${esc(TYPES[x.type]?.label || x.type)}</span>
        <div class="row" style="gap:6px;align-items:center">
          <b style="${x.d <= ctx.warnDays ? (x.d < 0 ? "color:var(--st-danger)" : "color:var(--st-warn)") : ""}">do ${fmtDate(x.date)}</b>
          <button type="button" class="btn btn-secondary btn-small" data-act="vr-renew" data-id="${esc(x.id)}">Obnovi</button>
        </div>
      </div>`).join("") || '<p class="muted" style="font-size:12.5px;margin:6px 0">Nema upisanih osobnih rokova.</p>'}

      <div class="drv-side-actions">
        <a class="btn btn-secondary grow" href="#/zahtjevi">${icon("clipboard-list", "icon-sm")} Zadaj zadatak</a>
        <a class="btn btn-secondary" href="#/nalozi">${icon("route", "icon-sm")} Nalozi</a>
      </div>
    </aside>` : ""}
  </div>`;
}

function renderDriver(ctx) {
  const rs = store.col("vozacRokovi").filter((r) => r.userId === store.user.id).map((r) => ({ ...r, d: daysUntil(r.date) })).sort((a, b) => a.d - b.d);
  return `<div class="page-head"><div><h1 class="page-title">Moji rokovi</h1><p class="page-description">Valjanost tvojih dokumenata. Javi se u ured prije isteka.</p></div></div>
  <div class="card"><div class="list">${rs.map((r) => `<div class="list-item"><span class="icon-tile ${ctx.severity(r.d) === "danger" ? "danger" : ctx.severity(r.d) === "warning" ? "warning" : ""}">${icon(TYPES[r.type].icon, "icon-md")}</span><div class="grow"><div class="t">${TYPES[r.type].label}</div><div class="s">Vrijedi do ${fmtDate(r.date)} · ${relDays(r.d)}</div></div>${ctx.badge(r.d)}</div>`).join("") || `<div class="empty">Nema upisanih rokova.</div>`}</div></div>`;
}
