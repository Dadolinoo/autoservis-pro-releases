/* PER-142: Prava pristupa – Uprava svakom voditelju posebno određuje module i radnje (pregled, unos, izmjena, odobravanje).
   Uzor: CIAK ekran „Prava pristupa”. Zaštita je u bazi (flota_set_rights, RLS s flota_private.mgr_can); ovaj ekran je samo sučelje. */
import { esc, icon } from "../util.js";
import { store } from "../store.js";
import * as db from "../db.js";
import { toast } from "../ui.js";
import { RIGHT_MODULES, APPROVAL_MODULES, ACTIONS, defaultRights } from "../core.js";

const LABEL = {
  vozila: "Vozila i kartice vozila", poslovnice: "Poslovnica", rokovi: "Rokovi vozila", servisi: "Servisi", gume: "Gume", dokumenti: "Dokumenti",
  nalozi: "Putni nalozi", rezervacije: "Rezervacije", primopredaja: "Primopredaja", kilometraza: "Kilometraža", troskovi: "Troškovi",
  potrosnja: "Potrošnja goriva", kazne: "Kazne i cestarine", stete: "Štete i nezgode", kvarovi: "Kvarovi", upozorenja: "Upozorenja",
  "vozaci-rokovi": "Rokovi vozača", "servis-veza": "Nalozi iz Servisa", uvoz: "Uvoz podataka", poruke: "Poruke (s voditeljima)", zahtjevi: "Zahtjevi vozačima (fotografije)",
};
const ACT_LABEL = { pregled: "Vidi", unos: "Unos", izmjena: "Izmjena", odobravanje: "Odobravanje" };
// ovisnosti (iste provjere radi baza): modul → moduli koje traži
const NEEDS = { potrosnja: ["troskovi"] };
let selId = null;
// PER-142 (Damir 17:05): gotovi predlošci prava po ulozi; Uprava ih kvačicama doradi
const ALL3 = ["pregled", "unos", "izmjena"];
const pick = (mods, acts) => Object.fromEntries(mods.map((m) => [m, acts]));
const TEMPLATES = {
  voditelj: { label: "Voditelj poslovnice", rights: () => defaultRights() },
  odjel: { label: "Odjel flote", rights: () => ({ ...defaultRights(), zahtjevi: ["pregled", "unos", "odobravanje"], poruke: ["pregled", "unos"] }) },
  pregled: { label: "Samo pregled", rights: () => pick(RIGHT_MODULES.filter((m) => m !== "poslovnice" && m !== "uvoz"), ["pregled"]) },
  troskovi: { label: "Troškovi i financije", rights: () => ({ ...pick(["vozila", "troskovi", "potrosnja", "kazne"], ALL3), troskovi: [...ALL3, "odobravanje"] }) },
};

export default {
  id: "prava", title: "Prava pristupa", icon: "key-round", core: true, group: "sustav",
  pages: [{ route: "prava", title: "Prava pristupa", icon: "key-round", roles: ["admin"], upravaOnly: true, nav: true, navOrder: 95, render }],
  init(ctx) {
    ctx.on("pr-user", (el) => { selId = el.value; ctx.rerender(); });
    ctx.on("pr-cb", (el) => fix(el));
    ctx.on("pr-save", () => save(ctx, false));
    ctx.on("pr-save-view", () => save(ctx, true));
    ctx.on("pr-tpl", (el) => { const t = TEMPLATES[el.dataset.t]; if (!t || !current()) return; paint(t.rights()); toast("Označen predložak „" + t.label + "” – po potrebi promijeni kvačice i spremi"); });
    ctx.on("pr-default", () => { const u = current(); if (!u) return; paint(defaultRights()); toast("Označena zadana prava – spremi za potvrdu"); });
  },
};
const managers = () => store.tenant.users.filter((u) => u.dbRole === "voditelj" || u.dbRole === "odjel").sort((a, b) => (a.name || "").localeCompare(b.name || "", "hr"));
const current = () => { const ms = managers(); return ms.find((u) => u.id === selId) || ms[0] || null; };
const companyOn = (m) => !(store.tenant.disabledModules || []).includes(m);

function render(ctx) {
  const ms = managers(); const u = current();
  const head = '<div class="page-head"><div><h1 class="page-title">Prava pristupa</h1><p class="page-description">Uprava vidi sve module. Odaberi što vidi svaki voditelj u svojoj poslovnici i što smije Odjel flote.</p></div>' +
    '<div class="row wrap"><button class="btn btn-secondary" data-act="u-new">' + icon("plus") + ' Novi korisnik</button></div></div>';
  if (!u) return head + '<div class="card"><b>Još nema voditelja ni Odjela flote.</b><p class="muted">Dodaj korisnika s ulogom „Voditelj poslovnice” (gumb Novi korisnik ili Postavke › Korisnici), a zatim mu ovdje odredi prava.</p></div>';
  const r = u.rights ?? defaultRights();
  const opt = (m) => '<option value="' + esc(m.id) + '"' + (m.id === u.id ? " selected" : "") + '>' + esc(m.name) + ' · ' + (m.dbRole === "odjel" ? "Odjel flote · cijela tvrtka" : 'Voditelj · ' + esc((m.branches || []).map((b) => ctx.branchName(b)).join(", ") || "bez poslovnice")) + '</option>';
  const mods = RIGHT_MODULES.filter(companyOn);
  const row = (m) => '<tr data-m="' + esc(m) + '"><td class="main">' + esc(LABEL[m] || m) + (NEEDS[m] ? '<div class="muted" style="font-size:12px">zahtijeva: ' + NEEDS[m].map((x) => esc(LABEL[x])).join(", ") + '</div>' : "") + '</td>' +
    ACTIONS.map((a) => '<td data-l="' + ACT_LABEL[a] + '" style="text-align:center">' + (a === "odobravanje" && !APPROVAL_MODULES.includes(m) ? '<span class="muted">—</span>'
      : '<input type="checkbox" class="pr-cb" data-change="pr-cb" data-m="' + esc(m) + '" data-a="' + a + '" aria-label="' + esc((LABEL[m] || m) + ": " + ACT_LABEL[a]) + '"' + ((r[m] || []).includes(a) ? " checked" : "") + '>') + '</td>').join("") + '</tr>';
  const left = '<div class="card"><div class="form-group"><label class="form-label" for="pr-user">Voditelj</label><select class="select" id="pr-user" data-change="pr-user">' + ms.map(opt).join("") + '</select></div>' +
    (u.rights == null ? '<p class="muted" style="margin:4px 0 10px">Ovaj voditelj ima zadana prava (svi moduli osim Poslovnice i Uvoza). Promijeni kvačice i spremi.</p>' : "") +
    '<div class="table-scroll"><table class="data-table cards-m pr-table"><thead><tr><th>Modul</th>' + ACTIONS.map((a) => '<th style="text-align:center">' + ACT_LABEL[a] + '</th>').join("") + '</tr></thead><tbody>' + mods.map(row).join("") + '</tbody></table></div>' +
    '<p class="form-error" id="pr-err" hidden></p>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn btn-primary" data-act="pr-save">' + icon("check") + ' Spremi prava</button>' +
    '<button class="btn btn-secondary" data-act="pr-save-view">' + icon("users") + ' Spremi i pogledaj kao korisnik</button>' +
    '</div><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px"><span class="muted" style="font-size:13px;align-self:center">Predložak:</span>' + Object.entries(TEMPLATES).map(([k, t]) => '<button class="btn btn-ghost btn-small" data-act="pr-tpl" data-t="' + k + '">' + t.label + '</button>').join("") + '</div></div>';
  const rules = ['Isključeni moduli nestaju iz izbornika i pregleda voditelja.', 'Izmjena vrijedi samo za odabranu osobu.', 'Vozači zadržavaju svoje funkcije u mobilnoj aplikaciji.',
    'Pregled flote i sigurnosne blokade ostaju aktivni.', 'Potrošnja goriva zahtijeva Troškove.', 'Svaka radnja (unos, izmjena, odobravanje) uključuje i pregled.',
    'Odobravanje znači: voditelj potvrđuje ili vraća vozaču na ispravak unose svojih vozača (uz razlog). Uprava sve unose vidi odmah, sa stanjem.',
    'Zaštita je u bazi: bez prava baza odbija čitanje i upis, i kad netko zaobiđe sučelje.'];
  const right = '<div class="card"><div class="card-head"><h3>Pravila</h3></div><ul class="pr-rules">' + rules.map((t) => '<li>' + esc(t) + '</li>').join("") + '</ul></div>';
  return head + '<div class="grid-2 pr-grid"><div class="stack">' + left + '</div><div class="stack">' + right + '</div></div>';
}

const boxes = () => [...document.querySelectorAll("#page .pr-cb")];
const box = (m, a) => document.querySelector('#page .pr-cb[data-m="' + m + '"][data-a="' + a + '"]');
function paint(r) { for (const b of boxes()) b.checked = (r[b.dataset.m] || []).includes(b.dataset.a); }
/** ovisnosti u sučelju: radnja uključuje „Vidi”; bez „Vidi” nema ni radnji; Potrošnja goriva uključuje Troškove */
function fix(el) {
  const m = el.dataset.m, a = el.dataset.a;
  if (el.checked && a !== "pregled") { const p = box(m, "pregled"); if (p) p.checked = true; }
  if (!el.checked && a === "pregled") for (const x of ACTIONS) { const b = box(m, x); if (b) b.checked = false; }
  if (box(m, "pregled")?.checked) for (const need of NEEDS[m] || []) { const p = box(need, "pregled"); if (p && !p.checked) { p.checked = true; toast((LABEL[m] || m) + " zahtijeva " + LABEL[need]); } }
  if (!box(m, "pregled")?.checked) for (const [dep, needs] of Object.entries(NEEDS)) if (needs.includes(m) && box(dep, "pregled")?.checked) { for (const x of ACTIONS) { const b = box(dep, x); if (b) b.checked = false; } toast(LABEL[dep] + " isključena jer zahtijeva " + LABEL[m]); }
}
function collect() {
  const out = {};
  for (const b of boxes()) if (b.checked) (out[b.dataset.m] ||= []).push(b.dataset.a);
  // moduli isključeni za tvrtku (nisu na ekranu) zadržavaju dosadašnja prava
  const u = current(); const prev = u?.rights ?? defaultRights();
  for (const m of RIGHT_MODULES) if (!companyOn(m) && prev[m]) out[m] = prev[m];
  return out;
}
async function save(ctx, view) {
  const u = current(); if (!u) return; const err = document.getElementById("pr-err"); if (err) err.hidden = true;
  try {
    await db.setRights(u.id, collect());
    await ctx.sync({ quiet: false }); toast("Prava spremljena: " + u.name);
    if (view) { store.setPreview(u.id); ctx.nav("pregled"); } else ctx.rerender();
  } catch (e) { if (err) { err.textContent = e.message; err.hidden = false; } else toast(e.message); }
}
