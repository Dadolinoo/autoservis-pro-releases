/* Zajedničke komponente za novi izgled DH-Logix Flote (Korak 1):
   - HR registracijska pločica (plateHtml)
   - Oznaka stanja s 15 % prozirnosti pozadine (statusChip)
   - Kartica (fltCard)
   - Bočna ploča / slide-over drawer (openSidePanel) */
import { esc, icon, plateHtml } from "./util.js";

export { plateHtml };

const TONES = {
  ok: "ok",
  active: "ok",
  warn: "warn",
  warning: "warn",
  expiring: "warn",
  danger: "danger",
  expired: "danger",
  info: "info",
  idle: "idle",
  neutral: "idle",
};

/** Oznaka stanja (zelena #34d399, narančasta #fbbf24, crvena #fb7185, plava #60a5fa, siva #cbd5e1; 15% prozirna pozadina). */
export function statusChip(tone, label) {
  const t = TONES[tone] || "idle";
  return `<span class="flt-chip flt-chip-${t}"><span class="flt-dot"></span>${esc(label)}</span>`;
}

/** Zajednička kartica s opcionalnim zaglavljem i akcijskom poveznicom. */
export function fltCard({ title = "", iconName = "", actionHtml = "", body = "", cls = "" } = {}) {
  return `<section class="flt-card${cls ? " " + cls : ""}">
    ${title ? `<div class="flt-card-h">${iconName ? icon(iconName, "icon-sm") : ""}<span>${esc(title)}</span>${actionHtml ? `<div class="flt-card-act">${actionHtml}</div>` : ""}</div>` : ""}
    ${body}
  </section>`;
}

/** Zajednička bočna ploča (slide-over s desne strane) za detalje bez napuštanja popisa. */
export function openSidePanel({ title = "", subtitle = "", body = "", footer = "" } = {}) {
  document.querySelectorAll(".flt-drawer-backdrop").forEach((el) => el.remove());
  const wrap = document.createElement("div");
  wrap.className = "flt-drawer-backdrop";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.innerHTML = `
    <aside class="flt-drawer">
      <div class="flt-drawer-head">
        <div>
          <h2 class="flt-drawer-title">${esc(title)}</h2>
          ${subtitle ? `<div class="flt-drawer-sub">${esc(subtitle)}</div>` : ""}
        </div>
        <button type="button" class="icon-button" data-drawer-close aria-label="Zatvori">${icon("x", "icon-md")}</button>
      </div>
      <div class="flt-drawer-body">${body}</div>
      ${footer ? `<div class="flt-drawer-foot">${footer}</div>` : ""}
    </aside>`;
  const close = () => {
    document.removeEventListener("keydown", onKey);
    wrap.remove();
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap || e.target.closest("[data-drawer-close]")) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add("open"));
  return { el: wrap, close };
}
