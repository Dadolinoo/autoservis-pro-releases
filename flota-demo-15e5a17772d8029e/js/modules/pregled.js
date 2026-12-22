/* Nadzorna ploča: sastavlja se iz kartica koje isporučuju sami moduli (stats / widgets).
   Novi izgled Pregleda (Damir odabrao prijedlog docs/flota-pregled.png @538b6f0; ChatGPT-ov opis u autoservis-pro-kod #116, komentar 7782369640):
   pet ravnomjernih kartica u jednom redu (Vozila u floti, Ističe u N dana, Isteklo, Troškovi ovaj mjesec, Otvoreni kvarovi),
   ispod lijevo Najbliži rokovi + Troškovi po mjesecima, desno Zahtijeva pažnju + Sljedeći servisi; ostale kartice modula ostaju ispod u desnom stupcu (ništa se ne gubi; stupci su poravnati). */
import { esc, icon } from "../util.js";

export default {
  id: "pregled", title: "Pregled", icon: "layout-dashboard", core: true,
  pages: [{ route: "pregled", title: "Pregled flote", short: "Pregled", icon: "layout-dashboard", roles: ["admin"], nav: true, navOrder: 0, bottom: true, render }],
};

const MAIN5 = [/^Vozila u floti$/, /^Ističe u \d+ dana$/, /^Isteklo$/, /^Troškovi ovaj mjesec$/, /^Otvoreni kvarovi$/];
const tone = (t) => (t === "danger" ? "danger" : t === "warning" ? "warning" : "");
const statCard = (s, main) => `<a class="card stat-card interactive ${tone(s.tone)}${main ? " pg-main" : ""}" data-go="${s.href}" href="#/${s.href}"><span class="icon-tile ${tone(s.tone)}">${icon(s.icon, "icon-lg")}</span><div class="stat-content"><span class="stat-label">${esc(s.label)}</span><span class="stat-number">${s.value}</span><span class="stat-sub">${esc(s.sub || "")}</span></div></a>`;

function render(ctx) {
  const mods = ctx.MODULES.filter((m) => ctx.enabled(m.id));
  const stats = mods.flatMap((m) => m.stats?.(ctx) || []).sort((a, b) => a.order - b.order);
  const widgets = mods.flatMap((m) => m.widgets?.(ctx) || []).sort((a, b) => a.order - b.order);
  // pet glavnih kartica redom kao na prijedlogu; kartica koju korisnik ne smije vidjeti (modul isključen/bez prava) jednostavno izostaje
  const five = MAIN5.map((re) => stats.find((s) => re.test(s.label))).filter(Boolean);
  const restStats = stats.filter((s) => !five.includes(s));
  const has = (w, t) => w.html.includes("<h3>" + t);
  const pick = (col, titles) => titles.flatMap((t) => widgets.filter((w) => w.col === col && has(w, t)));
  const left = pick("main", ["Najbliži rokovi", "Troškovi po mjesecima"]);
  const right = pick("side", ["Zahtijeva pažnju", "Sljedeći servisi"]);
  const placed = new Set([...left, ...right]);
  const restW = widgets.filter((w) => !placed.has(w));
  return `<div class="pregled-page">
  <div class="page-head pregled-head"><div><p class="page-description">${esc(ctx.store.tenant.name)} · <span class="pregled-period">Sljedećih ${ctx.warnDays} dana</span></p></div><a class="btn btn-secondary btn-small" href="#/danas">${icon("arrow-left")} Danas</a></div>
  <div class="stats-grid pregled-stats" data-n="${five.length}">${five.map((s) => statCard(s, true)).join("")}</div>
  ${restStats.length ? `<div class="stats-grid pregled-stats-rest">${restStats.map((s) => statCard(s, false)).join("")}</div>` : ""}
  <div class="grid-2 pregled-cols"><div class="stack">${left.map((w) => w.html).join("")}</div><div class="stack">${right.map((w) => w.html).join("")}${restW.map((w) => w.html).join("")}</div></div>
  </div>`;
}
