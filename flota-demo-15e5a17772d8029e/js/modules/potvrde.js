/* PER-142: Unosi vozača – stanje potvrde (Čeka potvrdu / Potvrđeno / Vraćeno).
   Uprava vidi sve unose vozača odmah (nema ručnog prosljeđivanja). Voditelj vidi unose vozača svojih poslovnica u modulima koje smije vidjeti,
   a potvrđuje ili vraća (uz razlog) samo s pravom „odobravanje”. Vozač na početnoj vidi vraćene unose s razlogom i ispravlja ih.
   Stanje mijenja samo baza (RPC flota_review_record); vozačev ispravak vraćenog unosa baza sama vraća u „Čeka potvrdu”. */
import { esc, icon, fmtNum } from "../util.js";
import { store } from "../store.js";
import * as db from "../db.js";
import { modal, toast, formModal } from "../ui.js";

const COLLS = ["km", "troskovi", "nalozi", "kvarovi", "stete", "primopredaje"];
const COLL_LABEL = { km: "Kilometraža", troskovi: "Trošak", nalozi: "Putni nalog", kvarovi: "Kvar", stete: "Šteta", primopredaje: "Primopredaja" };
const STANJE = { ceka: ["Čeka potvrdu", "expiring"], potvrdeno: ["Potvrđeno", "active"], vraceno: ["Vraćeno", "expired"] };
let filter = "ceka";

const who = (r) => r.driverId || r.userId || r.by || null;
const dateOf = (r) => r.date || String(r.stamp || r.at || r.potvrda?.at || "").slice(0, 10);
function summary(c, r) {
  if (c === "km") return fmtNum(r.km) + " km" + (r.kind ? " · " + r.kind : "");
  if (c === "troskovi") return (r.cat || "trošak") + " · " + fmtNum(r.amount) + " €" + (r.liters ? " · " + fmtNum(r.liters) + " l" : "") + (r.note ? " · " + r.note : "");
  if (c === "nalozi") return (r.no ? "br. " + r.no + " · " : "") + (r.route || [r.from, r.to].filter(Boolean).join(" → "));
  if (c === "kvarovi") return (r.severity === "hitno" ? "HITNO · " : "") + (r.text || "");
  if (c === "stete") return (r.place ? r.place + " · " : "") + (r.desc || "");
  if (c === "primopredaje") return (r.type || "") + (r.km ? " · " + fmtNum(r.km) + " km" : "");
  return "";
}
export function entries(ctx, all = false) {
  const out = [];
  for (const c of COLLS) for (const r of store.col(c)) if (r.potvrda && (all || ctx.canDo(ctx.moduleOfColl(c, r), "pregled"))) out.push({ c, r });
  return out.sort((a, b) => String(b.r.potvrda?.at || "").localeCompare(String(a.r.potvrda?.at || "")));
}
const canReview = (ctx, c, r) => ctx.canDo(ctx.moduleOfColl(c, r), "odobravanje");
const badge = (r) => { const [l, cls] = STANJE[r.potvrda?.stanje] || ["—", ""]; return '<span class="badge ' + cls + '">' + esc(l) + '</span>'; };

export default {
  id: "potvrde", title: "Unosi vozača", icon: "check-check", core: true, group: "dogadjaji",
  pages: [{ route: "potvrde", title: "Unosi vozača", icon: "check-check", roles: ["admin"], nav: true, navOrder: 5, render,
    visible: (ctx) => ctx.store.isUprava || ["kilometraza", "troskovi", "nalozi", "kvarovi", "stete", "primopredaja"].some((m) => ctx.canDo(m, "pregled")),
    badge: (ctx) => entries(ctx).filter((e) => e.r.potvrda.stanje === "ceka" && canReview(ctx, e.c, e.r)).length }],
  driverCards(ctx) {
    if (ctx.store.role !== "driver") return [];
    const me = ctx.store.user.id; const mine = []; for (const c of COLLS) for (const r of store.raw(c)) if (r.potvrda && who(r) === me) mine.push({ c, r });
    const back = mine.filter((e) => e.r.potvrda.stanje === "vraceno"); const wait = mine.filter((e) => e.r.potvrda.stanje === "ceka").length;
    if (!back.length && !wait) return [];
    return ['<div class="card" id="vraceni-unosi" style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>Moji unosi</h3>' + (back.length ? '<span class="badge expired">Vraćeno: ' + back.length + '</span>' : "") + '</div>' +
      (wait ? '<p class="muted" style="margin:0 0 8px">Čeka potvrdu voditelja: ' + wait + '</p>' : "") +
      '<div class="list">' + back.map(({ c, r }) => '<div class="list-item vraceni" data-id="' + esc(r.id) + '"><div class="grow"><div class="t">' + esc(COLL_LABEL[c]) + ' · ' + esc(dateOf(r)) + '</div><div class="sec">' + esc(summary(c, r)) + '</div>' +
        '<div class="sec" style="color:var(--danger)"><b>Razlog vraćanja:</b> ' + esc(r.potvrda.razlog || "") + (r.potvrda.byName ? " (" + esc(r.potvrda.byName) + ")" : "") + '</div></div>' +
        '<button class="btn btn-primary btn-small" data-act="pv-fix" data-c="' + c + '" data-id="' + esc(r.id) + '">' + icon("pencil") + ' Ispravi</button></div>').join("") + '</div></div>'];
  },
  init(ctx) {
    ctx.on("pv-filter", (el) => { filter = el.dataset.f; ctx.rerender(); });
    ctx.on("pv-ok", (el) => review(ctx, el.dataset.id, "potvrdi"));
    ctx.on("pv-back", (el) => {
      const m = modal({ title: "Vrati vozaču na ispravak", body: '<div class="form-group"><label class="form-label" for="pv-reason">Razlog (vozač ga vidi)</label><textarea class="textarea" id="pv-reason" rows="3" maxlength="300"></textarea></div><p class="form-error" id="pv-err" hidden></p>',
        footer: '<button class="btn btn-secondary" data-close>Odustani</button><button class="btn btn-primary" id="pv-send">Vrati vozaču</button>' });
      m.el.querySelector("#pv-send").addEventListener("click", async () => {
        const reason = m.el.querySelector("#pv-reason").value.trim(); const err = m.el.querySelector("#pv-err");
        if (!reason) { err.textContent = "Upiši razlog vraćanja."; err.hidden = false; return; }
        if (await review(ctx, el.dataset.id, "vrati", reason, err)) m.close();
      });
    });
    ctx.on("pv-fix", (el) => fixEntry(ctx, el.dataset.c, el.dataset.id));
  },
};

async function review(ctx, id, decision, reason, errEl) {
  try { await db.reviewRecord(id, decision, reason); toast(decision === "potvrdi" ? "Unos potvrđen" : "Unos vraćen vozaču"); await ctx.sync({ quiet: false }); ctx.rerender(); return true; }
  catch (e) { if (errEl) { errEl.textContent = e.message; errEl.hidden = false; } else toast(e.message); return false; }
}

function render(ctx) {
  const all = entries(ctx);
  const n = (s) => all.filter((e) => e.r.potvrda.stanje === s).length;
  const tabs = [["ceka", "Čeka potvrdu", n("ceka")], ["vraceno", "Vraćeno", n("vraceno")], ["potvrdeno", "Potvrđeno", n("potvrdeno")], ["sve", "Sve", all.length]];
  const rows = all.filter((e) => filter === "sve" || e.r.potvrda.stanje === filter);
  const tr = ({ c, r }) => '<tr data-id="' + esc(r.id) + '"><td class="main">' + esc(COLL_LABEL[c]) + '</td><td data-l="Datum">' + esc(dateOf(r)) + '</td><td data-l="Vozilo">' + esc(ctx.vehicleLabel(r.vehicleId)) + '</td><td data-l="Vozač">' + esc(ctx.userName(who(r))) + '</td>' +
    '<td data-l="Unos">' + esc(summary(c, r)) + (r.potvrda.razlog ? '<div class="muted" style="font-size:12px">Razlog: ' + esc(r.potvrda.razlog) + '</div>' : "") + (r.potvrda.prethodniRazlog && r.potvrda.stanje === "ceka" ? '<div class="muted" style="font-size:12px">Ispravljeno nakon vraćanja: ' + esc(r.potvrda.prethodniRazlog) + '</div>' : "") + '</td>' +
    '<td data-l="Stanje">' + badge(r) + (r.potvrda.byName && r.potvrda.stanje !== "ceka" ? '<div class="muted" style="font-size:12px">' + esc(r.potvrda.byName) + '</div>' : "") + '</td>' +
    '<td data-l="">' + (r.potvrda.stanje === "ceka" && canReview(ctx, c, r) ? '<div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn btn-primary btn-small" data-act="pv-ok" data-id="' + esc(r.id) + '">' + icon("check") + ' Potvrdi</button><button class="btn btn-secondary btn-small" data-act="pv-back" data-id="' + esc(r.id) + '">Vrati</button></div>' : "") + '</td></tr>';
  return '<div class="page-head"><div><h1 class="page-title">Unosi vozača</h1><p class="page-description">' + (store.isUprava ? "Svi unosi vozača odmah, sa stanjem potvrde. Potvrđuje ih voditelj poslovnice (ili Uprava)." : "Unosi vozača tvojih poslovnica. Potvrdi ih ili vrati vozaču na ispravak uz razlog.") + '</p></div></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:var(--card-gap)">' + tabs.map(([f, l, k]) => '<button class="btn btn-small ' + (filter === f ? "btn-primary" : "btn-secondary") + '" data-act="pv-filter" data-f="' + f + '">' + esc(l) + ' <span class="badge-count" style="position:static;margin-left:4px">' + k + '</span></button>').join("") + '</div>' +
    (rows.length ? '<div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m pv-table"><thead><tr><th>Vrsta</th><th>Datum</th><th>Vozilo</th><th>Vozač</th><th>Unos</th><th>Stanje</th><th></th></tr></thead><tbody>' + rows.map(tr).join("") + '</tbody></table></div></div>'
      : '<div class="card"><p class="muted">Nema unosa u ovom prikazu.</p></div>');
}

// vozač ispravlja vraćeni unos: jednostavna polja tog unosa (tekst i brojevi); fotografije i veze ostaju
const SKIP = new Set(["id", "vehicleId", "driverId", "userId", "by", "at", "potvrda", "photo", "photos", "receipt", "checks", "stamp", "status", "read", "forRole", "no", "demo"]);
const FIELD_LABEL = { km: "Kilometri", kind: "Vrsta", date: "Datum", time: "Vrijeme", amount: "Iznos (€)", liters: "Litre", station: "Postaja", note: "Napomena", text: "Opis", desc: "Opis", place: "Mjesto", from: "Od", to: "Do", route: "Relacija", startKm: "Početni km", endKm: "Završni km", fuel: "Gorivo", type: "Vrsta", severity: "Hitnost", cat: "Kategorija" };
function fixEntry(ctx, c, id) {
  const r = store.find(c, id); if (!r || r.potvrda?.stanje !== "vraceno") return;
  const keys = Object.keys(r).filter((k) => !SKIP.has(k) && (typeof r[k] === "string" || typeof r[k] === "number"));
  formModal({ title: "Ispravi: " + COLL_LABEL[c], submitLabel: "Pošalji ispravak",
    intro: "Razlog vraćanja: " + (r.potvrda.razlog || ""),
    fields: keys.map((k) => ({ name: k, label: FIELD_LABEL[k] || k, type: typeof r[k] === "number" ? "number" : (k === "text" || k === "desc" || k === "note") ? "textarea" : "text", value: r[k] })),
    onSubmit(f) {
      const patch = {}; for (const k of keys) { const v = f[k]; patch[k] = typeof r[k] === "number" ? (v === "" ? r[k] : +v) : String(v ?? ""); }
      patch.potvrda = { ...r.potvrda, stanje: "ceka" }; // baza svejedno sama postavlja „ceka” i čuva razlog u povijesti
      store.update(c, id, patch); toast("Ispravak poslan voditelju"); setTimeout(() => ctx.sync({ quiet: true }).then(() => ctx.rerender()), 800); ctx.rerender();
    } });
}
