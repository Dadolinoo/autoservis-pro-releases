/* PER-142: Zadaci – jedan sandučić (Damir 17:05): potvrde unosa vozača, zahtjevi za slikanje i provjeru vozila, poruke.
   Statusi: Čeka / Riješeno / Vraćeno. Radnje ostaju one iz modula potvrde, zahtjevi i poruke. */
import { esc, icon } from "../util.js";
import { store } from "../store.js";
import { entries } from "./potvrde.js";
import { requests } from "./zahtjevi.js";
import { messages, unreadMessages, canMessage } from "./poruke.js";

let tab = "ceka";
const P_ST = { ceka: "ceka", potvrdeno: "rijeseno", vraceno: "vraceno" };
const Z_ST = { poslano: "ceka", odgovoreno: "ceka", prihvaceno: "rijeseno", vraceno: "vraceno" };
const LBL = { ceka: ["Čeka", "expiring"], rijeseno: ["Riješeno", "active"], vraceno: ["Vraćeno", "expired"] };
const b = (s) => '<span class="badge ' + LBL[s][1] + '">' + LBL[s][0] + '</span>';

export function tasks(ctx) {
  const out = [];
  for (const { c, r } of entries(ctx)) out.push({ kind: "Potvrda unosa", st: P_ST[r.potvrda.stanje] || "ceka", who: ctx.userName(r.driverId || r.userId), veh: ctx.vehicleLabel(r.vehicleId), text: c, href: "potvrde", at: r.potvrda.at });
  for (const z of requests()) if (store.role === "admin") out.push({ kind: "Zahtjev za vozilo", st: Z_ST[z.stanje] || "ceka", who: ctx.userName(z.driverId), veh: ctx.vehicleLabel(z.vehicleId), text: z.text, href: "zahtjevi", at: z.at });
  if (canMessage()) {
    const me = store.user.id; const seen = new Set();
    for (const m of messages().slice().reverse()) { const other = m.from === me ? m.to : m.from; if (seen.has(other)) continue; seen.add(other);
      out.push({ kind: "Poruka", st: m.to === me && !m.read ? "ceka" : "rijeseno", who: store.tenant.users.find((u) => u.id === other)?.name || "—", veh: "", text: m.text, href: "poruke", at: m.at }); }
  }
  return out;
}

function render(ctx) {
  const all = tasks(ctx);
  const n = (s) => all.filter((t) => t.st === s).length;
  const rows = all.filter((t) => tab === "sve" || t.st === tab);
  return '<div class="page-head"><div><h1 class="page-title">Zadaci</h1><p class="page-description">Potvrde unosa, zahtjevi za slikanje i provjeru vozila te poruke.</p></div>' +
    '<div class="row wrap" style="gap:6px"><a class="btn btn-secondary btn-small" href="#/potvrde">Unosi vozača</a>' + (ctx.canDo("zahtjevi", "pregled") ? '<a class="btn btn-secondary btn-small" href="#/zahtjevi">Zahtjevi vozačima</a>' : "") + (canMessage() && ctx.canDo("poruke", "pregled") ? '<a class="btn btn-secondary btn-small" href="#/poruke">Poruke' + (unreadMessages().length ? " (" + unreadMessages().length + ")" : "") + '</a>' : "") + '</div></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:var(--card-gap)">' + [["ceka", "Čeka", n("ceka")], ["vraceno", "Vraćeno", n("vraceno")], ["rijeseno", "Riješeno", n("rijeseno")], ["sve", "Sve", all.length]].map(([f, l, k]) => '<button class="btn btn-small ' + (tab === f ? "btn-primary" : "btn-secondary") + '" data-act="zd-tab" data-f="' + f + '">' + l + ' (' + k + ')</button>').join("") + '</div>' +
    (rows.length ? '<div class="card card-flush"><div class="list">' + rows.map((t) => '<a class="list-item" href="#/' + t.href + '" style="text-decoration:none;color:inherit"><span class="icon-tile">' + icon(t.kind === "Poruka" ? "users" : t.kind === "Zahtjev za vozilo" ? "camera" : "check-check", "icon-md") + '</span><div class="grow"><div class="t">' + esc(t.kind) + ' · ' + esc(t.who) + (t.veh && t.veh !== "—" ? ' · ' + esc(t.veh) : "") + '</div><div class="sec">' + esc(String(t.text || "").slice(0, 120)) + '</div></div>' + b(t.st) + '</a>').join("") + '</div></div>'
      : '<div class="card"><p class="muted">Nema zadataka u ovom prikazu.</p></div>');
}
export default {
  id: "zadaci", title: "Zadaci", icon: "clipboard-list", core: true,
  pages: [{ route: "zadaci", title: "Zadaci", icon: "clipboard-list", roles: ["admin"], nav: false, render }],
  init(ctx) { ctx.on("zd-tab", (el) => { tab = el.dataset.f; ctx.rerender(); }); },
};
