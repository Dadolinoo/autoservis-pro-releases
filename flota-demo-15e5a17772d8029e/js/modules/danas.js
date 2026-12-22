/* PER-142: početni zaslon „Danas” (Damir 17:05) – samo ono što traži akciju: hitni kvarovi, rokovi koji istječu, unosi za potvrdu, zahtjevi za provjeru vozila. */
import { esc, icon, todayISO, daysUntil } from "../util.js";
import { store } from "../store.js";
import { entries } from "./potvrde.js";
import { requests } from "./zahtjevi.js";

function render(ctx) {
  const sec = (title, ic, items, href, empty) => '<div class="card" style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>' + icon(ic, "icon-md") + ' ' + esc(title) + '</h3>' + (items.length ? '<span class="badge-count" style="position:static">' + items.length + '</span>' : "") + '</div>' +
    (items.length ? '<div class="list">' + items.slice(0, 8).map((x) => '<a class="list-item" href="#/' + x.href + '" style="text-decoration:none;color:inherit"><div class="grow"><div class="t">' + esc(x.t) + '</div><div class="sec">' + esc(x.s || "") + '</div></div>' + icon("chevron-right") + '</a>').join("") + '</div>' : '<p class="muted" style="margin:0">' + empty + '</p>') + '</div>';
  const hitni = ctx.canDo("kvarovi", "pregled") ? store.col("kvarovi").filter((k) => k.severity === "hitno" && k.status !== "rijeseno" && k.status !== "zatvoreno").map((k) => ({ t: ctx.vehicleLabel(k.vehicleId) + " · " + (k.text || ""), s: (k.date || "") + " · " + ctx.userName(k.driverId), href: "kvarovi" })) : [];
  const rokovi = ctx.canDo("rokovi", "pregled") ? store.col("rokovi").filter((r) => r.date && daysUntil(r.date) <= ctx.warnDays).sort((a, b) => (a.date || "").localeCompare(b.date || "")).map((r) => ({ t: ctx.vehicleLabel(r.vehicleId) + " · " + (r.type || "rok"), s: r.date + (daysUntil(r.date) < 0 ? " (isteklo)" : ""), href: "rokovi" })) : [];
  const potvrde = entries(ctx).filter((e) => e.r.potvrda.stanje === "ceka").map(({ c, r }) => ({ t: ctx.userName(r.driverId || r.userId) + " · " + ctx.vehicleLabel(r.vehicleId), s: c, href: "potvrde" }));
  const zah = ctx.canDo("zahtjevi", "pregled") ? requests().filter((z) => z.stanje === "odgovoreno" || z.stanje === "poslano").map((z) => ({ t: ctx.userName(z.driverId) + (z.vehicleId ? " · " + ctx.vehicleLabel(z.vehicleId) : ""), s: z.stanje === "odgovoreno" ? "Odgovor čeka pregled" : "Čeka vozača", href: "zahtjevi" })) : [];
  return '<div class="page-head"><div><h1 class="page-title">Danas</h1><p class="page-description">' + esc(store.tenant.name) + ' · ' + todayISO().split("-").reverse().join(".") + ' · samo ono što traži akciju</p></div></div>' +
    '<div class="grid-2"><div class="stack">' + sec("Hitni kvarovi", "shield-alert", hitni, "kvarovi", "Nema hitnih kvarova.") + sec("Rokovi koji istječu", "calendar-clock", rokovi, "rokovi", "Nema rokova koji istječu.") + '</div><div class="stack">' + sec("Unosi za potvrdu", "check-check", potvrde, "potvrde", "Nema unosa koji čekaju potvrdu.") + sec("Zahtjevi za provjeru vozila", "camera", zah, "zahtjevi", "Nema otvorenih zahtjeva.") + '</div></div>' +
    '<p class="muted" style="margin-top:8px"><a href="#/pregled">Cijeli pregled flote</a></p>';
}
export default {
  id: "danas", title: "Danas", icon: "layout-dashboard", core: true,
  pages: [{ route: "danas", title: "Danas", icon: "layout-dashboard", roles: ["admin"], nav: false, render,
    // broj novih kvarova (ranije oznaka na stavci Kvarovi, koje u jednostavnom izborniku nema)
    badge: (ctx) => ctx.canDo("kvarovi", "pregled") ? store.col("kvarovi").filter((k) => k.status === "novo").length : 0 }],
};
