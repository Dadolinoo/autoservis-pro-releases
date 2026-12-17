/* PER-142: Zahtjevi vozaču – poslika vozilo i provjeri urednost po točkama (Damir 17:01).
   Šalje Odjel flote (uz pravo), Uprava, ili voditelj svojim vozačima. Vozač u mobilnoj aplikaciji vidi zahtjev i šalje fotografije s potvrdom točaka.
   Pošiljatelj ili Uprava pregleda odgovor i prihvati ga ili vrati uz razlog. Sve kroz RPC (baza provjerava prava). Fotografije su smanjene slike u zapisu, kao kod primopredaje. */
import { esc, icon } from "../util.js";
import { store } from "../store.js";
import { focusTask } from "../task-notices.js";
import * as db from "../demo-zadaci.js"; // DEMO 17.12.2026: bez RPC-a, nad postojećim zbirkama
import { modal, toast, galleries, galleryHtml } from "../ui.js";

const ST = { poslano: ["Čeka", "expiring"], odgovoreno: ["Odgovoreno – za pregled", "expiring"], prihvaceno: ["Riješeno", "active"], vraceno: ["Vraćeno", "expired"] };
export const DEFAULT_ITEMS = ["Vanjština vozila (oštećenja)", "Unutrašnjost (čistoća)", "Gume i svjetla", "Dokumenti i oprema u vozilu"];
const badge = (z) => { const [l, c] = ST[z.stanje] || ["—", ""]; return '<span class="badge ' + c + '">' + esc(l) + '</span>'; };
const canSend = () => store.isUprava;
const canReview = () => store.isUprava;
export const requests = () => store.raw("zahtjevi").map((z) => db.merged(z)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
const itemsHtml = (z, edit) => (z.items || []).length ? '<div class="stack" style="gap:4px;margin:8px 0">' + z.items.map((it, i) => edit
  ? '<label class="check-row"><span class="grow">' + esc(it.t) + '</span><select class="select zh-item" data-i="' + i + '" style="width:auto"><option value="">— odaberi —</option><option value="1">Uredno</option><option value="0">Nije uredno</option></select></label>'
  : '<div class="check-row"><span class="grow">' + esc(it.t) + '</span>' + (it.ok === true ? '<span class="badge active">Uredno</span>' : it.ok === false ? '<span class="badge expired">Nije uredno</span>' : '<span class="muted">—</span>') + '</div>').join("") + '</div>' : "";
const photosHtml = (z) => (z.photos || []).length ? '<div class="gallery" style="margin-top:8px">' + z.photos.map((p, i) => '<div class="g-thumb"><img src="' + p + '" alt="Fotografija ' + (i + 1) + '" data-act="zh-photo" data-id="' + esc(z.id) + '" data-i="' + i + '"></div>').join("") + '</div>' : "";

function renderOffice(ctx, taskId) {
  const zs = focusTask(requests(), taskId);
  const drivers = store.tenant.users.filter((u) => u.dbRole === "vozac" && u.active !== false);
  const form = !canSend() ? "" : '<div class="card" style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>Novi zahtjev vozaču</h3></div><div class="field-grid">' +
    '<div class="form-group"><label class="form-label" for="zh-drv">Vozač</label><select class="select" id="zh-drv">' + drivers.map((d) => '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>').join("") + '</select></div>' +
    '<div class="form-group"><label class="form-label" for="zh-veh">Vozilo</label><select class="select" id="zh-veh"><option value="">— bez vozila —</option>' + ctx.vehicleOptions().map(([id, l]) => '<option value="' + esc(id) + '">' + esc(l) + '</option>').join("") + '</select></div>' +
    '<div class="form-group" style="grid-column:1/-1"><label class="form-label" for="zh-text">Što vozač treba napraviti</label><input class="input" id="zh-text" value="Poslikaj vozilo i provjeri urednost." maxlength="1000"></div>' +
    '<div class="form-group" style="grid-column:1/-1"><label class="form-label" for="zh-items">Točke provjere (jedna po retku)</label><textarea class="textarea" id="zh-items" rows="4">' + esc(DEFAULT_ITEMS.join("\n")) + '</textarea></div></div>' +
    '<button class="btn btn-primary" data-act="zh-new">' + icon("camera") + ' Pošalji zahtjev</button></div>';
  const card = (z) => '<div class="card zh-card" data-id="' + esc(z.id) + '"' + (z.id === taskId ? ' data-task-target tabindex="-1"' : '') + ' style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>' + esc(ctx.userName(z.driverId)) + (z.vehicleId ? ' · ' + esc(ctx.vehicleLabel(z.vehicleId)) : "") + '</h3>' + badge(z) + '</div>' +
    '<div class="sec">' + esc(z.text) + '</div><div class="muted" style="font-size:12px">Poslao: ' + esc(z.fromName || "") + ' · ' + esc(String(z.at || "").slice(0, 16).replace("T", " ")) + '</div>' + itemsHtml(z, false) +
    (z.note ? '<div class="sec">Napomena vozača: ' + esc(z.note) + '</div>' : "") + photosHtml(z) +
    (z.stanje === "vraceno" && z.razlog ? '<div class="sec" style="color:var(--danger)">Razlog vraćanja: ' + esc(z.razlog) + '</div>' : "") +
    (z.stanje === "odgovoreno" && canReview() ? '<div class="row" style="gap:8px;margin-top:10px"><button class="btn btn-primary btn-small" data-act="zh-ok" data-id="' + esc(z.id) + '">' + icon("check") + ' Prihvati</button><button class="btn btn-secondary btn-small" data-act="zh-back" data-id="' + esc(z.id) + '">Vrati vozaču</button></div>' : "") + '</div>';
  return '<div class="page-head"><div><h1 class="page-title">Zahtjevi vozačima</h1><p class="page-description">Fotografije vozila i provjera urednosti.</p></div></div>' + form + (zs.length ? zs.map(card).join("") : '<div class="card"><p class="muted">Nema zahtjeva.</p></div>');
}

function renderDriver(ctx, taskId) {
  const zs = focusTask(requests().filter((z) => z.driverId === store.user.id), taskId);
  const card = (z) => { const open = z.stanje === "poslano" || z.stanje === "vraceno";
    return '<div class="card zh-card" data-id="' + esc(z.id) + '"' + (z.id === taskId ? ' data-task-target tabindex="-1"' : '') + ' style="margin-bottom:var(--card-gap)"><div class="card-head"><h3>' + (z.vehicleId ? esc(ctx.vehicleLabel(z.vehicleId)) : "Zahtjev") + '</h3>' + badge(z) + '</div><div class="sec">' + esc(z.text) + '</div>' +
      (z.stanje === "vraceno" && z.razlog ? '<div class="sec" style="color:var(--danger)"><b>Vraćeno:</b> ' + esc(z.razlog) + '</div>' : "") +
      (open ? itemsHtml(z, true) + galleryHtml("zh-" + z.id, { max: 6, label: "Slikaj vozilo" }) + '<div class="form-group" style="margin-top:8px"><label class="form-label" for="zh-note-' + esc(z.id) + '">Napomena</label><input class="input" id="zh-note-' + esc(z.id) + '" maxlength="500"></div><button class="btn btn-primary btn-block" data-act="zh-answer" data-id="' + esc(z.id) + '">' + icon("check") + ' Pošalji odgovor</button>'
        : itemsHtml(z, false) + photosHtml(z)) + '</div>'; };
  return '<div class="page-head"><div><h1 class="page-title">Moji zadaci</h1><p class="page-description">Zahtjevi za fotografije i provjeru vozila.</p></div></div>' + (zs.length ? zs.map(card).join("") : '<div class="card"><p class="muted">Nemaš zadataka.</p></div>');
}

export default {
  id: "zahtjevi", title: "Zahtjevi vozačima", icon: "camera", core: true, group: "dogadjaji",
  pages: [
    { route: "zahtjevi", title: "Zahtjevi vozačima", icon: "camera", roles: ["admin"], nav: true, navOrder: 45, render: renderOffice },
    { route: "moji-zadaci", title: "Moji zadaci", short: "Zadaci", icon: "clipboard-list", roles: ["driver"], nav: true, navOrder: 45, render: renderDriver },
  ],
  init(ctx) {
    ctx.on("zh-photo", (el) => { const z = requests().find((x) => x.id === el.dataset.id); import("../ui.js").then(({ showPhoto }) => showPhoto(z.photos[+el.dataset.i], "Fotografija " + (+el.dataset.i + 1))); });
    ctx.on("zh-new", async () => {
      const v = (id) => document.getElementById(id)?.value || "";
      const items = v("zh-items").split("\n").map((x) => x.trim()).filter(Boolean);
      try { await db.createRequest(v("zh-drv"), v("zh-veh") || null, v("zh-text"), items, null); toast("Zahtjev poslan vozaču"); await ctx.sync({ quiet: false }); ctx.rerender(); }
      catch (e) { toast(e.message); }
    });
    ctx.on("zh-answer", async (el) => {
      const id = el.dataset.id; const photos = [...(galleries["zh-" + id] || [])];
      const sels = [...document.querySelectorAll('.zh-card[data-id="' + id + '"] .zh-item')];
      if (sels.some((s) => !s.value)) { toast("Označi svaku točku (uredno / nije uredno)."); return; }
      if (!photos.length) { toast("Dodaj barem jednu fotografiju vozila."); return; }
      try { await db.answerRequest(id, photos, sels.length ? sels.map((s) => s.value === "1") : null, document.getElementById("zh-note-" + id)?.value || ""); galleries["zh-" + id] = []; toast("Odgovor poslan"); await ctx.sync({ quiet: false }); ctx.rerender(); }
      catch (e) { toast(e.message); }
    });
    ctx.on("zh-ok", async (el) => { try { await db.reviewRequest(el.dataset.id, "prihvati"); toast("Odgovor prihvaćen"); await ctx.sync({ quiet: false }); ctx.rerender(); } catch (e) { toast(e.message); } });
    ctx.on("zh-back", (el) => {
      const m = modal({ title: "Vrati vozaču", body: '<div class="form-group"><label class="form-label" for="zh-reason">Razlog (vozač ga vidi)</label><textarea class="textarea" id="zh-reason" rows="3" maxlength="300"></textarea></div>',
        footer: '<button class="btn btn-secondary" data-close>Odustani</button><button class="btn btn-primary" id="zh-send">Vrati</button>' });
      m.el.querySelector("#zh-send").addEventListener("click", async () => {
        const reason = m.el.querySelector("#zh-reason").value.trim(); if (!reason) { toast("Upiši razlog vraćanja."); return; }
        try { await db.reviewRequest(el.dataset.id, "vrati", reason); m.close(); toast("Vraćeno vozaču"); await ctx.sync({ quiet: false }); ctx.rerender(); } catch (e) { toast(e.message); }
      });
    });
  },
};
