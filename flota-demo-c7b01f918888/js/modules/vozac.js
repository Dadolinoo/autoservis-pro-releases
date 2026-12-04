/* Početna za vozača: moje vozilo, rokovi, brze radnje koje dolaze iz uključenih modula. */
import { esc, icon, fmtKm } from "../util.js";

export default {
  id: "vozac", title: "Vozač", icon: "user-round", core: true,
  pages: [{ route: "pocetna", title: "Moje vozilo", short: "Početna", icon: "truck", roles: ["driver"], nav: true, navOrder: 0, bottom: true, render }],
};

function render(ctx) {
  const v = ctx.myVehicle();
  const tiles = ctx.MODULES.filter((m) => ctx.enabled(m.id) && m.driverTile).map((m) => m.driverTile);
  const al = ctx.alerts().filter((a) => (a.vehicleId === v?.id || a.driverId === ctx.store.user.id) && a.module !== "kvarovi" && !a.adminOnly);
  const cards = ctx.MODULES.filter((m) => ctx.enabled(m.id) && m.driverCards).flatMap((m) => m.driverCards(ctx) || []);
  return `<div class="page-head"><div><h1 class="page-title">Bok, ${esc(ctx.store.user.name.split(" ")[0])}</h1><p class="page-description">Tvoje zaduženo vozilo i brze radnje.</p></div></div>
  ${v ? `<div class="card driver-hero" style="margin-bottom:var(--card-gap)"><div class="row"><span class="icon-tile">${icon("truck", "icon-lg")}</span><div><div class="plate">${esc(v.plate)}</div><div class="sec">${esc(v.make)} ${esc(v.model)} · ${v.year}</div></div></div>
    <div class="row" style="margin-top:8px"><span class="muted">Kilometraža</span><b style="font-size:18px">${fmtKm(v.km)}</b></div></div>` : `<div class="card driver-hero" style="margin-bottom:var(--card-gap)"><div class="row"><span class="icon-tile">${icon("truck", "icon-lg")}</span><div><div class="t" style="font-weight:600">Nemaš stalno zaduženo vozilo</div><div class="sec">Vozilo možeš rezervirati ili preuzeti uz primopredaju.</div></div></div></div>`}
  ${cards.join("")}
  <div class="tiles" style="margin-bottom:var(--card-gap)">${tiles.map((t) => `<a class="card interactive tile" href="#/${t.route}" data-go="${t.route}"><span class="icon-tile">${icon(t.icon, "icon-lg")}</span>${esc(t.label)}</a>`).join("")}</div>
  <div class="card"><div class="card-head"><h3>Rokovi i upozorenja</h3></div><div class="list">${al.map((a) => `<div class="list-item"><span class="sev-dot ${a.severity}"></span><div class="grow"><div class="t">${esc(a.title.split(" — ")[0])}</div><div class="s">${esc(a.text)}</div></div></div>`).join("") || `<div class="list-item"><span class="sev-dot ok"></span><div class="grow"><div class="t">Sve je uredno</div><div class="s">Nema rokova koji uskoro ističu.</div></div></div>`}</div></div>`;
}
