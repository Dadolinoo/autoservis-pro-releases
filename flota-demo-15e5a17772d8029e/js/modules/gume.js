/* Gume: ljetni/zimski komplet po vozilu, dubina profila, skladište i rok sezonske zamjene. */
import { esc, icon, fmtDate, fmtNum, daysUntil, relDays, iso, fromISO, todayISO } from "../util.js";
import { store } from "../store.js";
import { normalizeTireStatus, tireStatusLabel, prepareTireWrite } from "../normalizacija.js";
import { formModal, confirmBox, toast } from "../ui.js";

const SEASON = { ljetne: "Ljetne", zimske: "Zimske" };
const BRANDS = ["Sava", "Continental", "Michelin", "Hankook", "Goodyear", "Bridgestone"];
const SIZES = { Kamion: "295/80 R22.5", Kombi: "235/65 R16C", Osobno: "205/55 R16" };
const WAREHOUSE = { t1: "Skladište Jankomir, Zagreb", t2: "Skladište Kantrida, Rijeka" };
let flt = "sve";

/** Zimska oprema: 15. 11. – 15. 4. Vraća datum do kojeg treba zamijeniti komplet koji je trenutno na vozilu. */
export function swapDeadline(mountedSeason, todayStr = todayISO()) {
  const t = fromISO(todayStr), y = t.getFullYear();
  const nov = (yy) => new Date(yy, 10, 15), apr = (yy) => new Date(yy, 3, 15);
  const winter = t >= nov(y) || t <= apr(y);
  let target;
  if (mountedSeason === "zimske") target = winter ? (t <= apr(y) ? apr(y) : apr(y + 1)) : apr(y);
  else target = winter ? (t >= nov(y) ? nov(y) : nov(y - 1)) : nov(y);
  return iso(target);
}
export const currentSeason = (todayStr = todayISO()) => { const t = fromISO(todayStr), y = t.getFullYear(); return t >= new Date(y, 10, 15) || t <= new Date(y, 3, 15) ? "zimske" : "ljetne"; };
const isMountedTire = (g) => normalizeTireStatus(g?.status || g?.location, g?.mounted) === "mounted";
const mounted = (vid) => store.col("gume").find((g) => g.vehicleId === vid && isMountedTire(g));
const stored = (vid) => store.col("gume").find((g) => g.vehicleId === vid && !isMountedTire(g));
const depthTone = (d) => (d < 1.6 ? "expired" : d < 3 ? "expiring" : "active");

export default {
  id: "gume", title: "Gume", icon: "disc-3", requires: ["vozila"], group: "vozni-park", since: 2,
  desc: "Ljetni i zimski komplet po vozilu, dubina profila, skladište i rok sezonske zamjene.",

  seed({ data, tenant, rnd, today }) {
    const out = []; const season = currentSeason(today);
    const other = season === "zimske" ? "ljetne" : "zimske";
    const wrong = tenant.id === "t1" ? [4, 9] : [2];     // vozila koja još voze krivu sezonu
    const shallow = tenant.id === "t1" ? { 7: 2.4, 12: 1.4 } : { 4: 2.6 };
    data.vozila.forEach((v, i) => {
      const heavy = /teret|kamion/i.test(v.type || "");
      const brand = BRANDS[(i * 2) % BRANDS.length], size = SIZES[v.type] || SIZES.Kombi;
      const dm = Math.round((heavy ? 7 + rnd() * 5 : 4.2 + rnd() * 4) * 10) / 10, ds = Math.round((heavy ? 7 + rnd() * 4 : 4.5 + rnd() * 3.5) * 10) / 10;
      const mountSeason = wrong.includes(i) ? other : season;
      const sh = shallow[i];
      out.push({ vehicleId: v.id, season: mountSeason, brand, size, dot: `${10 + (i * 7) % 40}${22 + (i % 3)}`, depth: sh ?? dm, location: "Na vozilu", mounted: true });
      out.push({ vehicleId: v.id, season: mountSeason === "zimske" ? "ljetne" : "zimske", brand: BRANDS[(i * 2 + 1) % BRANDS.length], size, dot: `${5 + (i * 3) % 45}${21 + (i % 3)}`, depth: ds, location: `${WAREHOUSE[tenant.id] || "Skladište"}, polica ${"ABC"[i % 3]}${1 + (i % 6)}`, mounted: false });
    });
    return { gume: out.map((g, i) => ({ id: `${tenant.id}-gu${i + 1}`, ...g })) };
  },

  pages: [{ route: "gume", title: "Gume", icon: "disc-3", roles: ["admin"], nav: true, navOrder: 35, render: renderAdmin }],

  alerts(ctx) {
    const out = [];
    for (const v of ctx.vehicles()) {
      const m = mounted(v.id); if (!m) continue;
      const due = swapDeadline(m.season), d = daysUntil(due);
      if (d <= ctx.warnDays) {
        const wantWinter = m.season === "ljetne";
        out.push({ id: m.id + "-sez", severity: d < 0 ? "danger" : "warning", sortKey: d, vehicleId: v.id, module: "gume", icon: "disc-3", href: "gume",
          title: `${wantWinter ? "Zimske gume" : "Ljetne gume"} — ${v.plate}`,
          text: d < 0 ? `${SEASON[m.season]} gume su još na vozilu, rok zamjene je bio ${fmtDate(due)} (${relDays(d)}).` : `Sezonska zamjena ${SEASON[m.season].toLowerCase()} guma do ${fmtDate(due)} (${relDays(d)}).` });
      }
      if (m.depth < 3) out.push({ id: m.id + "-dub", severity: m.depth < 1.6 ? "danger" : "warning", sortKey: m.depth < 1.6 ? -5 : 8, vehicleId: v.id, module: "gume", icon: "disc-3", href: "gume",
        title: `Dubina profila — ${v.plate}`, text: m.depth < 1.6 ? `Profil ${fmtNum(m.depth, 1)} mm je ispod zakonskih 1,6 mm. Gume treba odmah zamijeniti.` : `Profil ${fmtNum(m.depth, 1)} mm je ispod preporučenih 3 mm.` });
    }
    return out;
  },

  vehicleSections(ctx, v) {
    const sets = store.col("gume").filter((g) => g.vehicleId === v.id).sort((a, b) => b.mounted - a.mounted);
    const m = mounted(v.id), due = m ? swapDeadline(m.season) : null;
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Gume</h3><a class="btn btn-secondary btn-small" href="#/gume">Sve</a></div>
      ${m ? `<div class="list-item" style="padding-top:0"><span class="icon-tile warning">${icon("calendar-clock", "icon-md")}</span><div class="grow"><div class="t">Sezonska zamjena do ${fmtDate(due)}</div><div class="s">${relDays(daysUntil(due))}</div></div>${ctx.badge(daysUntil(due))}</div>` : ""}
      <div class="list">${sets.map((g) => `<div class="list-item"><span class="icon-tile ${g.mounted ? "" : "info"}">${icon("disc-3", "icon-md")}</span><div class="grow"><div class="t">${SEASON[g.season]} · ${esc(g.brand)} ${esc(g.size)}</div><div class="s">${g.mounted ? "Na vozilu" : esc(g.location)} · DOT ${esc(g.dot)}</div></div><span class="badge ${depthTone(g.depth)}">${fmtNum(g.depth, 1)} mm</span></div>`).join("") || `<div class="empty">Nema evidentiranih guma.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("g-filter", (el) => { flt = el.dataset.v; ctx.rerender(); });
    ctx.on("g-swap", (el) => {
      const v = ctx.vehicle(el.dataset.v), m = mounted(v.id), s = stored(v.id); if (!m || !s) return;
      confirmBox({ title: `Zamijeniti komplet na ${v.plate}?`, text: `Na vozilo se montiraju ${SEASON[s.season].toLowerCase()} gume (${s.brand} ${s.size}). Skinuti komplet ide u skladište.`, okLabel: "Zamijeni", onOk: () => {
        const loc = s.location; store.update("gume", s.id, prepareTireWrite({ status: "mounted", mounted: true, location: tireStatusLabel("mounted") })); store.update("gume", m.id, prepareTireWrite({ status: "stored", mounted: false, location: loc }));
        ctx.rerender(); toast("Komplet zamijenjen");
      } });
    });
    ctx.on("g-measure", (el) => {
      const v = ctx.vehicle(el.dataset.v), m = mounted(v.id), s = stored(v.id);
      formModal({
        title: `Mjerenje profila · ${v.plate}`, submitLabel: "Spremi",
        fields: [
          { name: "dm", label: `Na vozilu (${m ? SEASON[m.season].toLowerCase() : "—"}), mm`, type: "number", step: "0.1", inputmode: "decimal", required: true, value: m?.depth },
          { name: "ds", label: `Skladište (${s ? SEASON[s.season].toLowerCase() : "—"}), mm`, type: "number", step: "0.1", inputmode: "decimal", value: s?.depth },
          { name: "loc", label: "Lokacija skladišnog kompleta", full: true, value: s?.location },
        ],
        onSubmit(f) { if (m) store.update("gume", m.id, { depth: +f.dm }); if (s) store.update("gume", s.id, { depth: f.ds ? +f.ds : s.depth, location: f.loc || s.location }); ctx.rerender(); toast("Mjerenje spremljeno"); },
      });
    });
  },
};

function renderAdmin(ctx) {
  const rows = ctx.vehicles().map((v) => ({ v, m: mounted(v.id), s: stored(v.id) })).filter((x) => x.m).map((x) => ({ ...x, due: swapDeadline(x.m.season) }));
  const need = (x) => daysUntil(x.due) <= ctx.warnDays, low = (x) => x.m.depth < 3;
  const list = rows.filter((x) => flt === "sve" || (flt === "zamjena" ? need(x) : low(x))).sort((a, b) => daysUntil(a.due) - daysUntil(b.due));
  const season = currentSeason();
  const onRight = rows.filter((x) => x.m.season === season).length;
  return `<div class="page-head"><div><h1 class="page-title">Gume</h1><p class="page-description">Sada je ${season === "zimske" ? "zimska" : "ljetna"} sezona: ${onRight} od ${rows.length} vozila ima ${season} gume. Zimska oprema vrijedi od 15. 11. do 15. 4.</p></div></div>
  <div class="toolbar"><div class="chips">${[["sve", "Sva vozila"], ["zamjena", "Treba zamjenu"], ["dubina", "Niski profil"]].map(([k, l]) => `<button class="chip ${flt === k ? "on" : ""}" data-act="g-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Na vozilu</th><th class="numeric">Profil</th><th>Rok zamjene</th><th>Skladišni komplet</th><th></th></tr></thead><tbody>
  ${list.map(({ v, m, s, due }) => `<tr><td class="main"><a class="plate" href="#/vozilo/${v.id}">${esc(v.plate)}</a></td>
    <td data-l="Na vozilu"><span class="badge ${m.season === "zimske" ? "info" : "expiring"}">${SEASON[m.season]}</span> ${esc(m.brand)} ${esc(m.size)}</td>
    <td class="numeric" data-l="Profil"><span class="badge ${depthTone(m.depth)}">${fmtNum(m.depth, 1)} mm</span></td>
    <td data-l="Rok zamjene">${fmtDate(due)} ${ctx.badge(daysUntil(due))}</td>
    <td data-l="Skladište">${s ? `${SEASON[s.season]} · ${fmtNum(s.depth, 1)} mm<div class="muted" style="font-size:12px">${esc(s.location)}</div>` : "—"}</td>
    <td class="right"><div class="row wrap" style="justify-content:flex-end"><button class="btn btn-secondary btn-small" data-act="g-measure" data-v="${v.id}">Mjerenje</button>${s ? `<button class="btn btn-primary btn-small" data-act="g-swap" data-v="${v.id}">Zamijeni</button>` : ""}</div></td></tr>`).join("") || `<tr><td colspan="6" class="empty">Nema vozila za zadani filtar.</td></tr>`}</tbody></table></div></div>`;
}
