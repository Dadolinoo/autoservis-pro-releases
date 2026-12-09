/* Nadzorna ploča: sastavlja se iz kartica koje isporučuju sami moduli (stats / widgets). */
import { esc, icon } from "../util.js";

export default {
  id: "pregled", title: "Pregled", icon: "layout-dashboard", core: true,
  pages: [{ route: "pregled", title: "Pregled flote", short: "Pregled", icon: "layout-dashboard", roles: ["admin"], nav: true, navOrder: 0, bottom: true, render }],
};

function render(ctx) {
  const mods = ctx.MODULES.filter((m) => ctx.enabled(m.id));
  const stats = mods.flatMap((m) => m.stats?.(ctx) || []).sort((a, b) => a.order - b.order);
  const widgets = mods.flatMap((m) => m.widgets?.(ctx) || []).sort((a, b) => a.order - b.order);
  const tone = (t) => (t === "danger" ? "danger" : t === "warning" ? "warning" : "");
  return `<div class="page-head"><div><h1 class="page-title">Pregled flote</h1><p class="page-description">${esc(ctx.store.tenant.name)} · što vozni park traži od tebe u sljedećih ${ctx.warnDays} dana</p></div></div>
  <div class="stats-grid">${stats.map((s) => `<a class="card stat-card interactive ${tone(s.tone)}" data-go="${s.href}" href="#/${s.href}"><span class="icon-tile ${tone(s.tone)}">${icon(s.icon, "icon-lg")}</span><div class="stat-content"><span class="stat-label">${esc(s.label)}</span><span class="stat-number">${s.value}</span><span class="stat-sub">${esc(s.sub || "")}</span></div></a>`).join("")}</div>
  <div class="grid-2"><div class="stack">${widgets.filter((w) => w.col === "main").map((w) => w.html).join("")}</div><div class="stack">${widgets.filter((w) => w.col === "side").map((w) => w.html).join("")}</div></div>`;
}
