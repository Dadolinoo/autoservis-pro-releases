import { esc, icon } from "../util.js";
import { store } from "../store.js";
import { confirmBox, toast } from "../ui.js";
import { seedAll, GROUPS } from "../core.js";

export const VERSION = "0.2.0 demo";

export default {
  id: "postavke", title: "Postavke", icon: "settings", core: true, group: "sustav",
  pages: [{ route: "postavke", title: "Postavke", icon: "settings", roles: ["admin", "driver"], nav: true, navOrder: 99, render }],
  init(ctx) {
    ctx.on("set-warn", (el) => { store.tenant.settings.warnDays = +el.value; store.save(); ctx.rerender(); toast("Spremljeno"); });
    ctx.on("mod-toggle", (el) => {
      const id = el.dataset.id; const d = (store.tenant.disabledModules ||= []);
      const i = d.indexOf(id); if (i >= 0) d.splice(i, 1); else d.push(id);
      store.save(); ctx.rerender();
    });
    ctx.on("demo-reset", () => confirmBox({ title: "Vratiti demo podatke?", text: "Svi tvoji upisi u demou bit će zamijenjeni početnim primjernim podacima.", okLabel: "Vrati", danger: true, onOk: () => { store.reset(seedAll); location.hash = "#/"; location.reload(); } }));
  },
};

function render(ctx) {
  const role = store.role;
  const mods = ctx.MODULES.filter((m) => !m.core);
  return `<div class="page-head"><div><h1 class="page-title">Postavke</h1><p class="page-description">${esc(store.tenant.name)} · ${role === "admin" ? "Administrator" : "Vozač"}</p></div></div>
  <div class="stack">
  ${role === "admin" ? `<div class="card"><div class="card-head"><h3>Upozorenja</h3></div><div class="form-group" style="max-width:360px;margin:0"><label class="form-label" for="warn">Upozori unaprijed</label>
    <select class="select" id="warn" data-input="set-warn">${[7, 14, 30, 60].map((n) => `<option value="${n}" ${ctx.warnDays === n ? "selected" : ""}>${n} dana</option>`).join("")}</select></div></div>
  <div class="card"><div class="card-head"><h3>Moduli <span class="muted" style="font-weight:400">· ${mods.filter((m) => ctx.enabled(m.id)).length} od ${mods.length} uključeno</span></h3></div><p class="sec" style="margin:0 0 14px">Svaki modul je zasebna cjelina. Uključi ili isključi modul za ovu tvrtku — isključeni modul nestaje iz izbornika, a podaci ostaju spremljeni. Nove module dodajemo bez diranja ostatka programa.</p>
    ${GROUPS.map(([gid, glabel]) => { const ms = mods.filter((m) => (m.group || "") === gid); return ms.length ? `<div class="mod-group-title">${esc(glabel || "Ostalo")}</div><div class="mod-grid">${ms.map((m) => { const on = ctx.enabled(m.id); return `<div class="card mod-card ${on ? "" : "off"}"><span class="icon-tile">${icon(m.icon, "icon-md")}</span><div class="grow"><div class="t" style="font-weight:600">${esc(m.title)}</div><div class="muted" style="font-size:13px;margin:2px 0 10px">${esc(m.desc || "")}</div><button class="chip ${on ? "on" : ""}" data-act="mod-toggle" data-id="${m.id}" aria-pressed="${on}">${on ? "Uključen" : "Isključen"}</button></div></div>`; }).join("")}</div>` : ""; }).join("")}</div>` : ""}
  <div class="card"><div class="card-head"><h3>O programu</h3></div><dl class="kv"><dt>Program</dt><dd>DH-Logix Flota</dd><dt>Verzija</dt><dd>${VERSION}</dd><dt>Podaci</dt><dd>Lokalni demo podaci na ovom uređaju</dd><dt>Autorsko pravo</dt><dd>© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</dd></dl>
    <div style="margin-top:16px"><button class="btn btn-secondary" data-act="demo-reset">${icon("refresh-cw")} Vrati demo podatke</button></div></div></div>`;
}
