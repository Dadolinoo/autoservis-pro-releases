import { esc, icon, matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { confirmBox, toast, formModal, modal, closeAllModals } from "../ui.js";
import { GROUPS } from "../core.js";
import * as db from "../db.js";
import { APP_VERSION } from "../config.js";
import { LICENCE_TEXT, statusFor, statusText, refreshLicence } from "../licence.js";
import { TYPES as ROK_TYPES, rokTypes } from "./rokovi.js";

export const VERSION = APP_VERSION;
const ROLE_LABEL = { admin: "Administrator", driver: "Vozač" };
// P1-3: uloge u bazi
const DB_ROLE_LABEL = { admin: "Uprava", odjel: "Odjel flote", voditelj: "Voditelj poslovnice", vozac: "Vozač" };
const roleLabel = (u) => DB_ROLE_LABEL[u.dbRole] || ROLE_LABEL[u.role] || "Vozač";
const genPass = () => { const A = "abcdefghjkmnpqrstuvwxyz23456789"; const a = new Uint8Array(10); crypto.getRandomValues(a); return Array.from(a, (b) => A[b % A.length]).join(""); };
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "").slice(0, 30);

function logoFromFile(file) {
  return new Promise((resolve) => {
    const r = new FileReader(); r.onerror = () => resolve(null);
    r.onload = () => { const img = new Image(); img.onerror = () => resolve(null); img.onload = () => {
      const k = Math.min(1, 192 / Math.max(img.width, img.height)); const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL("image/png"));
    }; img.src = r.result; };
    r.readAsDataURL(file);
  });
}
async function call(body, okMsg) {
  try { const j = await db.usersFn(body); if (okMsg) toast(okMsg); await ctxRef.sync({ quiet: false }); ctxRef.rerender(); return j; }
  // FLT-003: kod neuspjeha (i djelomičnog) prikaz se ponovno čita iz baze, da stanje korisnika bude stvarno, ne pretpostavljeno
  catch (e) { toast(e.message); try { await ctxRef.sync({ quiet: true }); ctxRef.rerender(); } catch { /* bez veze: ostaje stari prikaz */ } return null; }
}
let ctxRef = null;

export default {
  id: "postavke", title: "Postavke", icon: "settings", core: true, group: "sustav",
  pages: [{ route: "postavke", title: "Postavke", icon: "settings", roles: ["admin", "driver"], nav: true, navOrder: 99, render }],
  init(ctx) {
    ctxRef = ctx;
    ctx.on("set-warn", (el) => { store.saveCompany({ settings: { warnDays: +el.value } }); ctx.rerender(); toast("Spremljeno"); });
    ctx.on("set-svc-km", (el) => {
      const raw = String(el.value).trim(); const n = Math.round(+raw);
      if (raw === "" || !Number.isFinite(n) || n < 0 || n > 100000) { el.classList.add("invalid"); toast("Upiši broj kilometara od 0 do 100 000."); return; }
      el.classList.remove("invalid"); store.saveCompany({ settings: { serviceWarnKm: n } }); toast("Spremljeno");
    });
    ctx.on("mod-toggle", (el) => {
      const id = el.dataset.id; const d = [...(store.tenant.disabledModules || [])];
      const i = d.indexOf(id); if (i >= 0) d.splice(i, 1); else d.push(id);
      store.saveCompany({ disabledModules: d }); ctx.rerender();
    });
    ctx.on("co-edit", () => formModal({
      title: "Podaci tvrtke", submitLabel: "Spremi",
      fields: [{ name: "name", label: "Naziv tvrtke", required: true, value: store.tenant.name, full: true }, { name: "city", label: "Grad", value: store.tenant.city },
        { name: "accent", label: "Boja programa", type: "color", value: store.tenant.settings.accent || "#F59E0B" }],
      onSubmit(f) { store.saveCompany({ name: f.name.trim(), city: f.city.trim(), settings: { accent: f.accent === "#f59e0b" ? "" : f.accent } }); ctx.rerender(); toast("Spremljeno"); },
    }));
    ctx.on("co-accent-reset", () => { store.saveCompany({ settings: { accent: "" } }); ctx.rerender(); });
    ctx.on("co-logo", async (el) => {
      const f = el.files[0]; if (!f) return; const logo = await logoFromFile(f);
      if (!logo || logo.length > 200000) return toast("Logo nije moguće učitati (najviše 150 kB).");
      store.saveCompany({ settings: { logo } }); ctx.rerender(); toast("Logo spremljen");
    });
    ctx.on("co-logo-del", () => { store.saveCompany({ settings: { logo: "" } }); ctx.rerender(); });
    ctx.on("vt-edit", () => formModal({
      title: "Vrste vozila", submitLabel: "Spremi", intro: "Jedna vrsta po retku (npr. Dostavno, Teretno, Osobno, Viličar). Postojeća vozila zadržavaju svoju vrstu.",
      fields: [{ name: "list", label: "Vrste", type: "textarea", value: ctx.vehicleTypes().join("\n"), full: true }],
      onSubmit(f) { const l = [...new Set(f.list.split(/[\n,;]/).map((x) => x.trim()).filter(Boolean))].slice(0, 20); if (!l.length) return toast("Upiši barem jednu vrstu."); store.saveCompany({ settings: { vehicleTypes: l } }); ctx.rerender(); toast("Spremljeno"); },
    }));
    ctx.on("rt-edit", () => formModal({
      title: "Dodatne vrste rokova", submitLabel: "Spremi", intro: "Registracija, AO, kasko i tehnički pregled su uvijek tu. Ovdje dodajte svoje (npr. Vatrogasni aparat, PP oprema, Tahograf baždarenje), jedan po retku.",
      fields: [{ name: "list", label: "Dodatni rokovi", type: "textarea", value: (store.tenant.settings.deadlineTypes || []).map((d) => d.label).join("\n"), full: true }],
      onSubmit(f) {
        const l = [...new Set(f.list.split(/\n/).map((x) => x.trim()).filter(Boolean))].slice(0, 20);
        store.saveCompany({ settings: { deadlineTypes: l.map((label) => ({ key: "x-" + slug(label).replace(/\./g, "-"), label })) } }); ctx.rerender(); toast("Spremljeno");
      },
    }));
    ctx.on("u-new", () => {
      const m = formModal({
        title: "Novi korisnik", submitLabel: "Otvori prijavu", intro: "Vozač se prijavljuje korisničkim imenom i lozinkom (e-mail nije potreban). Lozinku mu predaj osobno.",
        fields: [{ name: "name", label: "Ime i prezime", required: true, full: true }, { name: "username", label: "Korisničko ime", required: true, placeholder: "npr. ivan.horvat" },
          { name: "role", label: "Uloga", type: "select", options: [["vozac", "Vozač"], ["voditelj", "Voditelj poslovnice"], ["odjel", "Odjel flote"], ["admin", "Uprava (vidi sve)"]] },
          { name: "branchId", label: "Poslovnica", type: "select", options: ctx.branchOptions() },
          { name: "password", label: "Lozinka (min. 8 znakova)", required: true, value: genPass() }],
        async onSubmit(f) { if (f.role === "voditelj" && !(m?.el?.querySelectorAll?.('[name="un-br"]:checked') || []).length) { toast("Voditelju odaberi barem jednu poslovnicu."); return false; } const j = await call({ action: "create", name: f.name, username: f.username.trim().toLowerCase(), role: f.role /* PER-142 (Damir 18:16): flota-users izravno otvara i Odjel flote */, branchId: f.branchId || null, password: f.password, branches: f.role === "voditelj" ? [...(m?.el?.querySelectorAll?.('[name="un-br"]:checked') || [])].map((x) => x.value) : undefined }, null);
          if (j) modal({ title: "Prijava je otvorena", body: '<p>Predaj korisniku:</p><dl class="kv"><dt>Korisničko ime</dt><dd><b>' + esc(j.user.username) + '</b></dd><dt>Lozinka</dt><dd>ona koju si upisao</dd></dl><p class="muted">Lozinka se ne sprema u programu i kasnije se ne može vidjeti — samo promijeniti.</p>', footer: '<button class="btn btn-primary" data-close>U redu</button>' }); },
      });
      // P1-3: voditelj poslovnice – odabir jedne ili više poslovnica (vidljivo samo kad je uloga Voditelj poslovnice)
      const roleSel = m?.el?.querySelector?.('[name="role"]');
      if (roleSel) {
        const box = document.createElement("div"); box.id = "un-brs"; box.hidden = true; box.style.marginTop = "12px";
        box.innerHTML = '<div class="muted" style="font-size:13px;margin-bottom:4px">Poslovnice voditelja</div>' + ctx.branches().map((b) => '<label class="check-row" style="display:flex;gap:8px;align-items:center;padding:4px 0"><input type="checkbox" name="un-br" value="' + esc(b.id) + '"> ' + esc(b.name) + '</label>').join("");
        roleSel.closest(".field")?.after(box) || roleSel.after(box);
        roleSel.addEventListener("change", () => { box.hidden = roleSel.value !== "voditelj"; });
      }
      const nm = m?.el?.querySelector?.('[name="name"]'); const un = m?.el?.querySelector?.('[name="username"]');
      if (nm && un) nm.addEventListener("input", () => { if (!un.dataset.touched) un.value = slug(nm.value); }), un.addEventListener("input", () => { un.dataset.touched = "1"; });
    });
    ctx.on("u-pass", (el) => formModal({ title: "Nova lozinka", submitLabel: "Promijeni", intro: "Korisnik: " + esc(ctx.userName(el.dataset.id)),
      fields: [{ name: "password", label: "Nova lozinka (min. 8 znakova)", required: true, value: genPass(), full: true }],
      onSubmit(f) { call({ action: "setPassword", userId: el.dataset.id, password: f.password }, "Lozinka promijenjena"); } }));
    ctx.on("u-branch", (el) => formModal({ title: "Poslovnica korisnika", submitLabel: "Spremi", fields: [{ name: "branchId", label: "Poslovnica", type: "select", options: ctx.branchOptions(), value: store.tenant.users.find((u) => u.id === el.dataset.id)?.branchId || "", full: true }],
      onSubmit(f) { call({ action: "setBranch", userId: el.dataset.id, branchId: f.branchId || null }, "Spremljeno"); } }));
    // P1-3: uloga i poslovnice (Uprava / Voditelj poslovnice / Vozač); voditelj može imati više poslovnica
    ctx.on("u-role", (el) => {
      const u = store.tenant.users.find((x) => x.id === el.dataset.id); if (!u) return;
      const cur = u.dbRole || (u.role === "admin" ? "admin" : "vozac");
      const opts = [["admin", "Uprava (vidi sve)"], ["odjel", "Odjel flote"], ["voditelj", "Voditelj poslovnice"], ["vozac", "Vozač"]].map(([v, l]) => '<option value="' + v + '"' + (v === cur ? " selected" : "") + '>' + l + '</option>').join("");
      const brs = ctx.branches().map((b) => '<label class="check-row" style="display:flex;gap:8px;align-items:center;padding:4px 0"><input type="checkbox" name="ur-br" value="' + esc(b.id) + '"' + ((u.branches || []).includes(b.id) ? " checked" : "") + '> ' + esc(b.name) + '</label>').join("");
      const m = modal({ title: "Uloga i poslovnice", body: '<p class="muted">Korisnik: <b>' + esc(u.name) + '</b></p><div class="form-group"><label class="form-label" for="ur-role">Uloga</label><select class="select" id="ur-role">' + opts + '</select></div>' +
        '<div class="form-group" id="ur-brs"><label class="form-label">Poslovnice voditelja (vidi samo njih)</label>' + (brs || '<p class="muted">Nema poslovnica.</p>') + '</div><p class="form-error" id="ur-err" hidden></p>',
        footer: '<button class="btn btn-secondary" data-close>Odustani</button><button class="btn btn-primary" id="ur-save">Spremi</button>' });
      const sel = m.el.querySelector("#ur-role"); const box = m.el.querySelector("#ur-brs");
      const vis = () => { box.hidden = sel.value !== "voditelj"; }; vis(); sel.addEventListener("change", vis);
      m.el.querySelector("#ur-save").addEventListener("click", async () => {
        const role = sel.value; const branches = role === "voditelj" ? [...m.el.querySelectorAll('[name="ur-br"]:checked')].map((x) => x.value) : [];
        const err = m.el.querySelector("#ur-err");
        if (role === "voditelj" && !branches.length) { err.textContent = "Voditelju odaberi barem jednu poslovnicu."; err.hidden = false; return; }
        try { await db.setMember(u.id, role, branches); m.close(); toast("Spremljeno"); await ctx.sync({ quiet: false }); ctx.rerender(); }
        catch (e) { err.textContent = e.message; err.hidden = false; }
      });
    });
    ctx.on("u-active", (el) => { const on = el.dataset.on !== "1"; confirmBox({ title: on ? "Uključiti prijavu?" : "Isključiti prijavu?", text: on ? "Korisnik se ponovno može prijaviti." : "Korisnik se više ne može prijaviti. Njegovi upisi ostaju.", okLabel: on ? "Uključi" : "Isključi", danger: !on, onOk: () => call({ action: "setActive", userId: el.dataset.id, active: on }, "Spremljeno") }); });
    ctx.on("lic-check", async () => { toast("Provjeravam licencu…"); await refreshLicence(store.tenant.licenceCode); ctx.rerender(); });
    ctx.on("lic-copy", async () => { try { await navigator.clipboard.writeText(store.tenant.licenceCode || ""); toast("Kod tvrtke kopiran"); } catch { toast(store.tenant.licenceCode || ""); } });
    ctx.on("u-search", (el) => { uQ = el.value; ctx.rerender(); });
    ctx.on("u-search-clr", () => { uQ = ""; ctx.rerender(); });
    ctx.on("sync-now", async () => { await ctx.sync({ quiet: false }); ctx.rerender(); toast(store.pending ? "Još čeka: " + store.pending : "Sve je spremljeno u oblak"); });
  },
};

function licenceCard() {
  const t = store.tenant; const s = statusFor(t); const st = statusText(s);
  return '<div class="card"><div class="card-head"><h3>Licenca</h3><span class="badge ' + (st.tone === "ok" ? "active" : st.tone === "warning" ? "expiring" : "expired") + '">' + (s.mode === "license" ? "Licenca" : "Probno") + '</span></div>' +
    '<p class="sec" style="margin-top:0">' + esc(LICENCE_TEXT) + '</p><dl class="kv"><dt>Stanje</dt><dd>' + esc(st.text) + '</dd><dt>Kod tvrtke</dt><dd><b class="mono">' + esc(t.licenceCode || "—") + '</b></dd>' +
    (s.checkedAt ? '<dt>Zadnja provjera</dt><dd>' + esc(new Date(s.checkedAt).toLocaleString("hr-HR")) + '</dd>' : "") + '</dl>' +
    (store.role === "admin" ? '<div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap"><button class="btn btn-secondary" data-act="lic-copy">' + icon("key-round") + ' Kopiraj kod tvrtke</button><button class="btn btn-secondary" data-act="lic-check">' + icon("refresh-cw") + ' Provjeri sada</button></div>' : "") + '</div>';
}

let uQ = "";
function usersCard(ctx) {
  const allU = store.tenant.users.slice().sort((a, b) => (a.role === b.role ? 0 : a.role === "admin" ? -1 : 1) || (a.name || "").localeCompare(b.name || "", "hr"));
  const us = allU.filter((u) => matchHr(`${u.name || ""} ${u.username || ""} ${roleLabel(u)} ${u.dbRole === "voditelj" ? (u.branches || []).map((b) => ctx.branchName(b)).join(" ") : ctx.branchName(u.branchId)}`, uQ));
  return '<div class="card card-flush"><div class="card-head" style="padding:var(--card-pad) var(--card-pad) 0"><h3>Korisnici <span class="muted" style="font-weight:400">· ' + us.length + (uQ.trim() ? ' / ' + allU.length : '') + '</span></h3><button class="btn btn-primary btn-small" data-act="u-new">' + icon("plus") + ' Novi korisnik</button></div>' +
    '<div class="toolbar f2-toolbar-search" style="padding:12px var(--card-pad) 0">' + searchFieldHtml({ input: "u-search", clear: "u-search-clr", value: uQ, placeholder: "Pretraži korisnika, korisničko ime, ulogu ili poslovnicu…", aria: "Pretraga korisnika" }) + '</div>' +
    '<div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Ime</th><th>Korisničko ime</th><th>Uloga</th><th>Poslovnica</th><th>Prijava</th><th></th></tr></thead><tbody>' +
    us.map((u) => '<tr><td class="main">' + esc(u.name) + '</td><td data-l="Korisničko ime"><span class="mono">' + esc(u.username || "") + '</span></td><td data-l="Uloga">' + roleLabel(u) + '</td><td data-l="Poslovnica">' + esc(u.dbRole === "voditelj" ? (u.branches || []).map((b) => ctx.branchName(b)).join(", ") : ctx.branchName(u.branchId)) + '</td><td data-l="Prijava">' + (u.active === false ? '<span class="badge expired">Isključena</span>' : '<span class="badge active">Aktivna</span>') + '</td>' +
      '<td class="row-actions"><button class="btn btn-secondary btn-small" data-act="u-pass" data-id="' + u.id + '">Lozinka</button> <button class="btn btn-secondary btn-small" data-act="u-branch" data-id="' + u.id + '">Poslovnica</button>' + (u.id !== store.user.id ? ' <button class="btn btn-secondary btn-small" data-act="u-role" data-id="' + u.id + '">Uloga</button>' : "") + (u.id !== store.user.id ? ' <button class="btn btn-secondary btn-small" data-act="u-active" data-id="' + u.id + '" data-on="' + (u.active === false ? "0" : "1") + '">' + (u.active === false ? "Uključi" : "Isključi") + '</button>' : "") + '</td></tr>').join("") +
    '</tbody></table></div></div>';
}

function render(ctx) {
  const role = store.role; const t = store.tenant; const st = t.settings || {};
  const mods = ctx.MODULES.filter((m) => !m.core);
  const extra = (st.deadlineTypes || []).map((d) => d.label);
  const admin = role === "admin" && store.isUprava ? (
    '<div class="card"><div class="card-head"><h3>Tvrtka</h3><button class="btn btn-secondary btn-small" data-act="co-edit">' + icon("pencil") + ' Uredi</button></div>' +
      '<div class="row" style="gap:16px;align-items:center;flex-wrap:wrap"><div class="logo-box">' + (st.logo ? '<img src="' + st.logo + '" alt="Logo">' : icon("image-plus", "icon-lg")) + '</div>' +
      '<dl class="kv grow" style="margin:0"><dt>Naziv</dt><dd>' + esc(t.name) + '</dd><dt>Grad</dt><dd>' + esc(t.city || "—") + '</dd><dt>Boja</dt><dd><span class="swatch" style="background:' + esc(st.accent || "#F59E0B") + '"></span> ' + esc(st.accent || "zadana (DH-Logix)") + (st.accent ? ' <button class="btn btn-ghost btn-small" data-act="co-accent-reset">Vrati zadanu</button>' : "") + '</dd></dl></div>' +
      '<div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap"><label class="btn btn-secondary">' + icon("upload") + ' ' + (st.logo ? "Zamijeni logo" : "Dodaj logo") + '<input type="file" accept="image/png,image/jpeg,image/webp" data-input="co-logo" hidden></label>' + (st.logo ? '<button class="btn btn-secondary" data-act="co-logo-del">' + icon("trash-2") + ' Ukloni logo</button>' : "") + '<a class="btn btn-secondary" href="#/poslovnice">' + icon("building-2") + ' Poslovnice (' + ctx.branches().length + ')</a><a class="btn btn-secondary" href="#/uvoz">' + icon("file-up") + ' Uvoz iz CSV/Excela</a></div></div>' +
    '<div class="card"><div class="card-head"><h3>Poslovnice i prava</h3></div><div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn btn-secondary" href="#/poslovnice">Poslovnice</a><a class="btn btn-secondary" href="#/prava">Prava pristupa</a><a class="btn btn-secondary" href="#/uvoz">Uvoz podataka</a></div></div>' +
    usersCard(ctx) +
    '<div class="card"><div class="card-head"><h3>Vozni park</h3></div><dl class="kv"><dt>Vrste vozila</dt><dd>' + esc(ctx.vehicleTypes().join(", ")) + ' <button class="btn btn-ghost btn-small" data-act="vt-edit">Uredi</button></dd>' +
      '<dt>Rokovi</dt><dd>' + esc(Object.values(ROK_TYPES).map((x) => x.label).concat(extra).join(", ")) + ' <button class="btn btn-ghost btn-small" data-act="rt-edit">Dodaj svoje</button></dd></dl>' +
      '<div class="form-group" style="max-width:360px;margin:14px 0 0"><label class="form-label" for="warn">Upozori unaprijed (rokovi, gume, servis)</label><select class="select" id="warn" data-input="set-warn">' + [7, 14, 30, 60].map((n) => '<option value="' + n + '"' + (ctx.warnDays === n ? " selected" : "") + '>' + n + ' dana</option>').join("") + '</select></div>' +
      '<div class="form-group" style="max-width:360px;margin:14px 0 0"><label class="form-label" for="svc-km">Upozori na servis X km prije</label><div class="row" style="gap:8px;align-items:center"><input class="input" id="svc-km" type="number" inputmode="numeric" min="0" max="100000" step="100" value="' + ctx.serviceWarnKm + '" data-change="set-svc-km"><span class="muted">km</span></div><p class="muted" style="font-size:12.5px;margin:6px 0 0">Žuto upozorenje kad do servisa po kilometrima ostane toliko ili manje; crveno kad je servis prekoračen. Vrijedi za administratora i vozače.</p></div></div>' +
    '<div class="card"><div class="card-head"><h3>Moduli <span class="muted" style="font-weight:400">· ' + mods.filter((m) => ctx.enabled(m.id)).length + ' od ' + mods.length + ' uključeno</span></h3></div><p class="sec" style="margin:0 0 14px">Isključeni modul nestaje iz izbornika svih korisnika tvrtke, a podaci ostaju spremljeni.</p>' +
      GROUPS.map(([gid, glabel]) => { const ms = mods.filter((m) => (m.group || "") === gid); return ms.length ? '<div class="mod-group-title">' + esc(glabel || "Ostalo") + '</div><div class="mod-grid">' + ms.map((m) => { const on = ctx.enabled(m.id); return '<div class="card mod-card ' + (on ? "" : "off") + '"><span class="icon-tile">' + icon(m.icon, "icon-md") + '</span><div class="grow"><div class="t" style="font-weight:600">' + esc(m.title) + '</div><div class="muted" style="font-size:13px;margin:2px 0 10px">' + esc(m.desc || "") + '</div><button class="chip ' + (on ? "on" : "") + '" data-act="mod-toggle" data-id="' + m.id + '" aria-pressed="' + on + '">' + (on ? "Uključen" : "Isključen") + '</button></div></div>'; }).join("") + '</div>' : ""; }).join("") + '</div>'
  ) : '<div class="card"><div class="card-head"><h3>Moj profil</h3></div><dl class="kv"><dt>Ime</dt><dd>' + esc(store.user.name) + '</dd><dt>Korisničko ime</dt><dd class="mono">' + esc(store.user.username || "") + '</dd><dt>Poslovnica</dt><dd>' + esc(ctx.branchName(store.user.branchId)) + '</dd></dl><p class="muted" style="margin-bottom:0">Lozinku mijenja administrator tvrtke.</p></div>';
  const izgledCard = '<div class="card"><div class="card-head"><h3>' + icon("sparkles", "icon-md") + ' Izgled i čitljivost</h3></div>' + '<div class="row wrap" style="gap:10px;align-items:center">' + '<button type="button" class="btn btn-secondary" data-act="tema">' + icon(ctx.themeLight?.() ? "moon" : "sun", "icon-sm") + ' ' + (ctx.themeLight?.() ? "Prebaci na tamnu temu" : "Prebaci na svijetlu temu") + '</button>' + '<button type="button" class="btn ' + (ctx.largeText?.() ? "btn-primary" : "btn-secondary") + '" data-act="veci-tekst" aria-pressed="' + (!!ctx.largeText?.()) + '">' + icon("file-text", "icon-sm") + ' Veći tekst: ' + (ctx.largeText?.() ? "Uključeno" : "Isključeno") + '</button>' + '<button type="button" class="btn ' + (ctx.animationsPrefOn?.() !== false ? "btn-primary" : "btn-secondary") + '" data-act="animacije" aria-pressed="' + (ctx.animationsPrefOn?.() !== false) + '">' + icon("sparkles", "icon-sm") + ' Animacije: ' + (ctx.animationsPrefOn?.() !== false ? "Uključeno" : "Isključeno") + '</button>' + (ctx.enabled("servis-veza") ? '<a class="btn btn-secondary" href="#/servis-veza">' + icon("workflow", "icon-sm") + ' Veza sa Servisom</a>' : "") + '</div></div>';
  return '<div class="page-head"><div><h1 class="page-title">Postavke</h1><p class="page-description">' + esc(t.name) + ' · ' + (role === "admin" ? (store.isUprava ? "Uprava" : "Voditelj poslovnice") : ROLE_LABEL[role]) + '</p></div></div><div class="stack">' + izgledCard + admin + licenceCard() +
    '<div class="card"><div class="card-head"><h3>O programu</h3></div><dl class="kv"><dt>Program</dt><dd>DH-Logix Flota</dd><dt>Verzija</dt><dd>' + esc(VERSION) + '</dd><dt>Podaci</dt><dd>U oblaku (DH-Logix), odvojeno po tvrtki' + (store.pending ? ' · na uređaju čeka ' + store.pending + ' izmjena' : " · sve spremljeno") + '</dd><dt>Autorsko pravo</dt><dd>© 2026 DH-Logix, Damir Hranilović. Sva prava pridržana.</dd></dl>' +
    '<div style="margin-top:16px"><button class="btn btn-secondary" data-act="sync-now">' + icon("refresh-cw") + ' Osvježi podatke</button></div></div></div>';
}
