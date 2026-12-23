/* Skočni prozori: uvijek u sredini ekrana, fade, unutar safe area. */
import { esc, icon } from "./util.js";

let stack = [];

export function modal({ title, body, footer = "", cls = "", onClose, closable = true, html = false }) {
  const ov = document.createElement("div");
  ov.className = "modal-overlay";
  ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
  ov.innerHTML = `<div class="modal ${cls}">
    ${title ? `<div class="modal-header"><div class="modal-title">${esc(title)}</div>${closable ? `<button class="icon-button" data-close aria-label="Zatvori">${icon("x", "icon-md")}</button>` : ""}</div>` : ""}
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-footer">${footer}</div>` : ""}
  </div>`;
  document.body.appendChild(ov);
  const api = {
    el: ov,
    close() {
      if (ov._closing) return; ov._closing = true;
      ov.classList.remove("show");
      setTimeout(() => { ov.remove(); stack = stack.filter((x) => x !== api); onClose?.(); }, 230);
    },
  };
  ov.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]") || (closable && e.target === ov)) api.close();
  });
  stack.push(api);
  requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add("show")));
  return api;
}
export const closeAllModals = () => { [...stack].forEach((m) => m.close()); };
export const hasModal = () => stack.length > 0;

/** Poruka u sredini ekrana (fade-in / fade-out), npr. nova obavijest. */
export function popup({ icon: ic = "bell", tone = "", title, text, actions = [], onClose }) {
  const footer = actions.length
    ? actions.map((a, i) => `<button class="btn ${a.primary ? "btn-primary" : "btn-secondary"}" data-pop="${i}">${esc(a.label)}</button>`).join("")
    : `<button class="btn btn-primary" data-close>U redu</button>`;
  const m = modal({
    cls: "popup", closable: true, footer, onClose,
    body: `<div class="icon-tile ${tone}">${icon(ic, "icon-lg")}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>`,
  });
  m.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pop]"); if (!b) return;
    const a = actions[+b.dataset.pop]; m.close(); a?.run?.();
  });
  return m;
}

export function toast(text, ms = 1900) {
  const m = modal({ cls: "popup", closable: false, body: `<div class="icon-tile success">${icon("circle-check", "icon-lg")}</div><p style="color:var(--text-primary);font-weight:600;font-size:15px">${esc(text)}</p>` });
  setTimeout(() => m.close(), ms);
  return m;
}

export function confirmBox({ title, text, okLabel = "Da", danger = false, onOk }) {
  return popup({
    icon: danger ? "triangle-alert" : "circle-alert", tone: danger ? "danger" : "warning", title, text,
    actions: [{ label: "Odustani" }, { label: okLabel, primary: true, run: onOk }],
  });
}

/** Polja obrasca. field: {name,label,type,options,required,value,full,placeholder,step} */
export function fieldHtml(f) {
  const v = f.value ?? "";
  const id = "f-" + f.name;
  let input;
  if (f.type === "select") {
    input = `<select class="select" id="${id}" name="${f.name}" ${f.required ? "required" : ""}>${f.options.map((o) => {
      const [val, lab] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(lab)}</option>`;
    }).join("")}</select>`;
  } else if (f.type === "textarea") {
    input = `<textarea class="textarea" id="${id}" name="${f.name}" rows="3" placeholder="${esc(f.placeholder || "")}" ${f.required ? "required" : ""}>${esc(v)}</textarea>`;
  } else if (f.type === "photo") {
    input = `<label class="photo-pick" id="${id}-l"><input type="file" accept="image/*" capture="environment" name="${f.name}" data-photo>
      <span class="icon-tile">${icon("camera", "icon-md")}</span><span class="grow"><b>${esc(f.pickLabel || "Dodaj fotografiju")}</b><br><span class="muted" style="font-size:13px">Otvori kameru ili odaberi sliku</span></span></label>`;
  } else if (f.type === "file") {
    input = `<label class="photo-pick"><input type="file" name="${f.name}" data-file><span class="icon-tile">${icon("file-up", "icon-md")}</span><span class="grow"><b data-fname>Odaberi datoteku</b><br><span class="muted" style="font-size:13px">Sprema se naziv i veličina datoteke</span></span></label>`;
  } else {
    const dlId = Array.isArray(f.suggestions) && f.suggestions.length ? `${id}-dl` : "";
    const dlHtml = dlId ? `<datalist id="${dlId}">${f.suggestions.map((s) => {
      const [val, lab] = Array.isArray(s) ? s : [s, ""];
      return `<option value="${esc(val)}">${lab ? esc(lab) : ""}</option>`;
    }).join("")}</datalist>` : "";
    input = `<input class="input" id="${id}" name="${f.name}" type="${f.type || "text"}" value="${esc(v)}" ${dlId ? `list="${dlId}"` : ""} ${f.step ? `step="${f.step}"` : ""} ${f.min != null ? `min="${f.min}"` : ""} ${f.inputmode ? `inputmode="${f.inputmode}"` : ""} placeholder="${esc(f.placeholder || "")}" ${f.required ? "required" : ""} autocomplete="off">${dlHtml}`;
  }
  return `<div class="form-group ${f.full ? "full" : ""}"><label class="form-label" for="${id}">${esc(f.label)}${f.required ? " *" : ""}</label>${input}${f.help ? `<div class="form-help">${esc(f.help)}</div>` : ""}</div>`;
}

/** Greška provjere obrasca: formModal je prikazuje u obrascu i ostavlja ga otvorenim (FLT-004/005). */
export class FormError extends Error { constructor(msg) { super(msg); this.name = "FormError"; this.formError = true; } }
function showFormError(root, text) {
  let el = root.querySelector("[data-form-error]");
  if (!el) { el = document.createElement("div"); el.className = "form-error"; el.setAttribute("role", "alert"); el.dataset.formError = "1"; root.querySelector(".modal-body")?.prepend(el); }
  el.textContent = "⚠️ " + text;
}
/** Obrazac u modalu; onSubmit(values, photos) -> false ostavlja prozor otvorenim. */
export function formModal({ title, fields, submitLabel = "Spremi", onSubmit, intro = "", onChange = null }) {
  const photos = {};
  const m = modal({
    title,
    body: `<form id="flota-form" novalidate>${intro ? `<p class="sec" style="margin:0 0 16px">${esc(intro)}</p>` : ""}<div class="field-grid">${fields.map(fieldHtml).join("")}</div></form>`,
    footer: `<button class="btn btn-secondary" data-close type="button">Odustani</button><button class="btn btn-primary" data-submit type="button">${esc(submitLabel)}</button>`,
  });
  const form = m.el.querySelector("form");
  m.el.addEventListener("change", async (e) => {
    const t = e.target;
    // V1: obrazac može reagirati na promjenu polja (npr. valuta prati odabrano vozilo)
    if (onChange && t.name) { try { onChange(t.name, t, form); } catch (err) { console.error("formModal onChange", err); } }
    if (t.matches("[data-photo]") && t.files[0]) {
      const { shrinkImage } = await import("./util.js");
      photos[t.name] = await shrinkImage(t.files[0]);
      const lab = t.closest(".photo-pick");
      if (photos[t.name]) lab.innerHTML = `<input type="file" accept="image/*" capture="environment" name="${t.name}" data-photo><img src="${photos[t.name]}" alt=""><span class="grow"><b>Fotografija dodana</b><br><span class="muted" style="font-size:13px">Dodirni za zamjenu</span></span>`;
    }
    if (t.matches("[data-file]") && t.files[0]) {
      photos[t.name] = { name: t.files[0].name, size: t.files[0].size };
      t.closest(".photo-pick").querySelector("[data-fname]").textContent = t.files[0].name;
    }
  });
  const submit = () => {
    const bad = [...form.querySelectorAll("[required]")].find((el) => !String(el.value).trim());
    form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
    if (bad) { bad.classList.add("invalid"); bad.focus(); return; }
    const values = Object.fromEntries(new FormData(form).entries());
    for (const k of Object.keys(photos)) delete values[k];
    // FLT-002 (iz fix/flt-019): ako se unos ne može trajno spremiti (LocalSaveError), obrazac ostaje otvoren s unesenim podacima i upozorenjem
    let res;
    try { res = onSubmit(values, photos); }
    catch (e) { if (!e?.localSave && !e?.formError) throw e; showFormError(m.el, e.message); return; }
    if (res !== false) m.close();
  };
  m.el.querySelector("[data-submit]").addEventListener("click", submit);
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
  return m;
}

/* ---------- Galerija fotografija (više slika, za obrasce na stranici) ---------- */
export const galleries = {};
export function galleryHtml(id, { max = 4, label = "Dodaj fotografiju" } = {}) {
  const list = (galleries[id] ||= []);
  return `<div class="gallery" id="gal-${id}">${list.map((src, i) => `<div class="g-thumb"><img src="${src}" alt="Fotografija ${i + 1}"><button type="button" class="g-del" data-act="gal-del" data-g="${id}" data-i="${i}" aria-label="Ukloni fotografiju">${icon("x")}</button></div>`).join("")}
    ${list.length < max ? `<label class="photo-pick g-add"><input type="file" accept="image/*" capture="environment" data-input="gal-add" data-g="${id}" data-max="${max}" data-label="${esc(label)}"><span class="icon-tile">${icon("camera", "icon-md")}</span><span class="grow"><b>${esc(label)}</b><br><span class="muted" style="font-size:13px">${list.length}/${max} · kamera ili odabir slike</span></span></label>` : ""}</div>`;
}
function redrawGallery(id, max, label) { const el = document.getElementById("gal-" + id); if (el) el.outerHTML = galleryHtml(id, { max, label }); }
export function initGalleries(ctx) {
  ctx.on("gal-add", async (el) => {
    const f = el.files[0]; if (!f) return;
    const { shrinkImage } = await import("./util.js");
    const src = await shrinkImage(f); const id = el.dataset.g;
    if (src) (galleries[id] ||= []).push(src);
    redrawGallery(id, +el.dataset.max || 4, el.dataset.label || "Dodaj fotografiju");
  });
  ctx.on("gal-del", (el) => {
    const id = el.dataset.g; (galleries[id] ||= []).splice(+el.dataset.i, 1);
    const add = document.querySelector(`#gal-${id} [data-max]`);
    redrawGallery(id, +(add?.dataset.max || 4), add?.dataset.label || "Dodaj fotografiju");
  });
}

/** Povećana fotografija u sredini ekrana. */
export function showPhoto(src, title = "Fotografija") {
  return modal({ title, cls: "photo-view", body: `<img src="${src}" alt="${esc(title)}" style="width:100%;border-radius:12px;display:block">` });
}
