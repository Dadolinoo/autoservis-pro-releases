import { esc, icon } from "../util.js";

export default {
  id: "upozorenja", title: "Upozorenja", icon: "bell", core: true,
  desc: "Sva upozorenja svih modula na jednom mjestu (30 dana unaprijed).",
  pages: [{ route: "upozorenja", title: "Upozorenja", icon: "bell", roles: ["admin"], nav: true, navOrder: 5, bottom: true, render }],
  widgets(ctx) {
    const a = ctx.alerts().slice(0, 5);
    return [{ order: 5, col: "side", html: `<div class="card"><div class="card-head"><h3>Zahtijeva pažnju</h3><a class="btn btn-secondary btn-small" href="#/upozorenja">Sva</a></div><div class="list">${a.map(item).join("") || `<div class="empty">Sve je uredno.</div>`}</div></div>` }];
  },
};
const item = (a) => `<a class="list-item" data-go="${a.href}" href="#/${a.href}" style="text-decoration:none;color:inherit"><span class="sev-dot ${a.severity}"></span><div class="grow"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.text)}</div></div></a>`;

function render(ctx) {
  const all = ctx.alerts();
  const grp = [["danger", "Hitno", all.filter((a) => a.severity === "danger")], ["warning", `Uskoro (${ctx.warnDays} dana)`, all.filter((a) => a.severity === "warning")]];
  return `<div class="page-head"><div><h1 class="page-title">Upozorenja</h1><p class="page-description">${all.length ? `${all.length} stavki traži pažnju` : "Sve je uredno"} — sakupljena iz svih uključenih modula.</p></div></div>
  <div class="stack">${grp.map(([s, l, items]) => items.length ? `<div class="card card-flush"><div class="card-head"><h3>${l} <span class="badge ${s === "danger" ? "expired" : "expiring"}">${items.length}</span></h3></div><div style="padding:0 var(--card-padding)" class="list">${items.map((a) => `<div class="list-item"><span class="icon-tile ${s}">${icon(a.icon || "bell", "icon-md")}</span><div class="grow"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.text)}</div></div>${a.actionRenew ? `<button class="btn btn-secondary btn-small" data-act="rok-renew" data-id="${a.actionRenew}">Obnovi</button>` : ""}<a class="btn btn-secondary btn-small" href="#/${a.href}">Otvori</a></div>`).join("")}</div></div>` : "").join("") || `<div class="card empty">Nema upozorenja. Sve je uredno.</div>`}</div>`;
}
