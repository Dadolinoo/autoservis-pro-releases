/* Početna za vozača: moje vozilo, rokovi, brze radnje koje dolaze iz uključenih modula. */
import { esc, icon, fmtKm } from "../util.js";

export default {
  id: "vozac", title: "Vozač", icon: "user-round", core: true,
  pages: [{ route: "pocetna", title: "Moje vozilo", short: "Početna", icon: "truck", roles: ["driver"], nav: true, navOrder: 0, bottom: true, render }],
};

function render(ctx) {
  const v = ctx.myVehicle();
  const tiles = ctx.MODULES.filter((m) => ctx.enabled(m.id) && m.driverTile).map((m) => m.driverTile);
  const mine = new Set(ctx.myVehicles().map((x) => x.id));
  const al = ctx.alerts().filter((a) => ((a.vehicleId && mine.has(a.vehicleId)) || (!a.vehicleId && a.driverId === ctx.store.user.id)) && a.module !== "kvarovi" && !a.adminOnly)
    .sort((a, b) => (a.severity === "danger" ? 0 : 1) - (b.severity === "danger" ? 0 : 1));
  const plateOf = (a) => (a.vehicleId && mine.size > 1 ? ctx.vehicleLabel(a.vehicleId) : "");
  const cards = ctx.MODULES.filter((m) => ctx.enabled(m.id) && m.driverCards).flatMap((m) => m.driverCards(ctx) || []);
  return `<div class="page-head"><div><h1 class="page-title">Bok, ${esc(ctx.store.user.name.split(" ")[0])}</h1><p class="page-description">Tvoje zaduženo vozilo i brze radnje.</p></div></div>
  ${v ? `<div class="card driver-hero" style="margin-bottom:var(--card-gap)"><div class="row"><span class="icon-tile">${icon("truck", "icon-lg")}</span><div><div class="plate">${esc(v.plate)}</div><div class="sec">${esc(v.make)} ${esc(v.model)} · ${v.year}</div></div></div>
    <div class="row" style="margin-top:8px"><span class="muted">Kilometraža</span><b style="font-size:18px">${fmtKm(v.km)}</b></div></div>` : `<div class="card driver-hero" style="margin-bottom:var(--card-gap)"><div class="row"><span class="icon-tile">${icon("truck", "icon-lg")}</span><div><div class="t" style="font-weight:600">Nemaš stalno zaduženo vozilo</div><div class="sec">Vozilo možeš rezervirati ili preuzeti uz primopredaju.</div></div></div></div>`}
  ${cards.join("")}
  <div class="tiles" style="margin-bottom:var(--card-gap)">${tiles.map((t) => `<a class="card interactive tile" href="#/${t.route}" data-go="${t.route}"><span class="icon-tile">${icon(t.icon, "icon-lg")}</span>${esc(t.label)}</a>`).join("")}</div>
  <div class="card" id="driver-alerts"><div class="card-head"><h3>Servis i rokovi ${mine.size > 1 ? "mojih vozila" : "mog vozila"}</h3>${al.length ? `<span class="badge ${al.some((a) => a.severity === "danger") ? "expired" : "expiring"}">${al.length}</span>` : ""}</div><div class="list">${al.map((a) => `<div class="list-item driver-alert ${a.severity}" data-alert="${esc(a.module)}" data-vehicle="${esc(a.vehicleId || "")}"><span class="icon-tile ${a.severity}">${icon(a.icon || "triangle-alert", "icon-md")}</span><div class="grow"><div class="t">${esc(a.title.split(" — ")[0]).replace(/\s+/g, "\u00a0")}${plateOf(a) ? ` <span class="plate plate-sm">${esc(plateOf(a))}</span>` : ""}</div><div class="s">${esc(a.text)}</div></div><span class="badge ${a.severity === "danger" ? "expired" : "expiring"}">${a.severity === "danger" ? "Prekoračeno" : "Uskoro"}</span></div>`).join("") || `<div class="list-item"><span class="sev-dot ok"></span><div class="grow"><div class="t">Sve je uredno</div><div class="s">Nema servisa ni rokova koji uskoro ističu.</div></div></div>`}</div></div>`;
}
