/* Dvodijelni inbox za Zadatke, kvarove i odobravanje (lijevo popis s filterima, desno detalj + slika + gumbi). */
import { esc, icon, fmtDate, plateHtml , matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import * as db from "../db.js";
import { entries } from "./potvrde.js";
import { requests } from "./zahtjevi.js";
import { toast, modal, showPhoto } from "../ui.js";

let filterKey = "sve";
let searchQ = "";
let selectedId = null;
let lastFocusId = "";

function buildItems(ctx) {
  const items = [];
  if (ctx.canDo("kvarovi", "pregled")) {
    for (const k of store.col("kvarovi")) {
      const v = ctx.vehicle(k.vehicleId);
      const isUrgent = k.severity === "hitno" || k.drivable === "ne";
      const done = k.status === "rijeseno";
      items.push({
        id: "kvar:" + k.id,
        rawId: k.id,
        kind: "kvar",
        kindLabel: isUrgent ? "Hitni kvar" : "Kvar",
        urgent: isUrgent && !done,
        pending: !done,
        done,
        dot: done ? "success" : isUrgent ? "danger" : "warning",
        badge: done ? ["Riješeno", "active"] : k.status === "obrada" ? ["U obradi", "expiring"] : isUrgent ? ["Ne smije voziti", "expired"] : ["Novo", "expiring"],
        v,
        who: ctx.userName(k.driverId),
        date: k.date || "",
        title: (k.category ? k.category + " · " : "") + (v ? v.plate : "Vozilo"),
        text: k.text || "",
        photo: k.photo || (k.photos && k.photos[0]) || null,
        raw: k,
      });
    }
  }
  if (ctx.canDo("zahtjevi", "pregled")) {
    for (const z of requests()) {
      const v = z.vehicleId ? ctx.vehicle(z.vehicleId) : null;
      const done = z.stanje === "prihvaceno";
      const waitApprove = z.stanje === "odgovoreno";
      items.push({
        id: "zah:" + z.id,
        rawId: z.id,
        kind: "zahtjev",
        kindLabel: "Zadatak vozaču",
        urgent: false,
        pending: waitApprove || z.stanje === "poslano" || z.stanje === "vraceno",
        waitApprove,
        done,
        dot: done ? "success" : waitApprove ? "info" : "warning",
        badge: done ? ["Odobreno", "active"] : waitApprove ? ["Čeka odobrenje", "info"] : z.stanje === "vraceno" ? ["Vraćeno", "expired"] : ["Čeka vozača", "expiring"],
        v,
        who: ctx.userName(z.driverId),
        date: String(z.at || "").slice(0, 10),
        title: "Provjera vozila · " + ctx.userName(z.driverId),
        text: z.text || "Poslikaj vozilo i provjeri urednost.",
        photo: (z.photos && z.photos[0]) || null,
        photos: z.photos || [],
        items: z.items || [],
        raw: z,
      });
    }
  }
  for (const e of entries(ctx)) {
    const r = e.r;
    const st = r.potvrda.stanje;
    const v = r.vehicleId ? ctx.vehicle(r.vehicleId) : null;
    items.push({
      id: "pot:" + e.c + ":" + r.id,
      rawId: r.id,
      coll: e.c,
      kind: "potvrda",
      kindLabel: "Unos vozača (" + e.c + ")",
      urgent: false,
      pending: st === "ceka",
      waitApprove: st === "ceka",
      done: st === "prihvaceno",
      dot: st === "prihvaceno" ? "success" : st === "vraceno" ? "danger" : "info",
      badge: st === "prihvaceno" ? ["Odobreno", "active"] : st === "vraceno" ? ["Vraćeno", "expired"] : ["Čeka odobrenje", "info"],
      v,
      who: ctx.userName(r.driverId || r.userId),
      date: String(r.date || r.startAt || "").slice(0, 10),
      title: `Unos (${e.c}) · ${v ? v.plate : "—"}`,
      text: r.note || r.text || (r.km ? r.km + " km" : (!store.isVoditelj && ctx.canDo("troskovi", "pregled") && r.amount ? r.amount + " €" : "Unos čeka pregled")),
      photo: r.photo || null,
      raw: r,
    });
  }
  items.sort((a, b) => (b.urgent - a.urgent) || (b.pending - a.pending) || b.date.localeCompare(a.date));
  return items;
}

function render(ctx, focusId = "") {
  const all = buildItems(ctx);
  const filtered = all.filter((it) => {
    if (filterKey === "hitno" && !it.urgent) return false;
    if (filterKey === "ceka" && !(it.waitApprove || (it.kind === "kvar" && !it.done))) return false;
    if (filterKey === "zavrseno" && !it.done) return false;
    if (!searchQ.trim()) return true;
    return matchHr(`${it.title} ${it.text} ${it.kindLabel} ${it.who} ${it.v?.plate || ""} ${it.v?.make || ""} ${it.v?.model || ""} ${it.v?.branchId ? ctx.branchName(it.v.branchId) : ""}`, searchQ);
  });
  if (!focusId) { lastFocusId = ""; } else if (focusId !== lastFocusId) { const fHit = all.find((x) => x.id === focusId || x.rawId === focusId); if (fHit) { lastFocusId = focusId; selectedId = fHit.id; if (!filtered.some((x) => x.id === fHit.id)) filtered.unshift(fHit); } }
  const active = filtered.find((x) => x.id === selectedId) || filtered[0] || null;
  if (active) selectedId = active.id;

  const counts = {
    sve: all.length,
    hitno: all.filter((x) => x.urgent).length,
    ceka: all.filter((x) => x.waitApprove || (x.kind === "kvar" && !x.done)).length,
    zavrseno: all.filter((x) => x.done).length,
  };

  let detailHtml = '<div class="card empty-state"><div class="icon-tile">' + icon("circle-check", "icon-md") + '</div><b>Nema odabrane stavke</b><p class="muted">Odaberi zadatak ili kvar s lijeve strane.</p></div>';
  if (active) {
    const drTxt = active.kind === "kvar"
      ? (active.raw.drivable === "ne" || active.raw.severity === "hitno" ? "Ne, hitno — vozilo ne smije voziti" : active.raw.drivable === "oprezno" || active.raw.severity === "srednje" ? "Oprezno — potreban pregled" : "Da, vozi normalno")
      : "";
    detailHtml = `
    <div class="card inbox-detail">
      <div class="inbox-detail-head">
        <div>
          <div class="row wrap" style="gap:8px;margin-bottom:8px">
            ${active.v ? `<a href="#/vozilo/${esc(active.v.id)}" style="text-decoration:none">${plateHtml(active.v.plate, active.v)}</a>` : ""}
            <span class="badge neutral">${esc(active.kindLabel)}</span>
            <span class="badge ${active.badge[1]}">${esc(active.badge[0])}</span>
          </div>
          <h2 style="margin:0;font-size:19px;font-weight:800">${esc(active.title)}</h2>
          <div class="muted" style="font-size:13px;margin-top:4px">Vozač: <b>${esc(active.who)}</b> · ${fmtDate(active.date)}${active.v?.branchId ? " · " + esc(ctx.branchName(active.v.branchId)) : ""}</div>
        </div>
        ${active.v ? `<a class="btn btn-secondary btn-small" href="#/vozilo/${esc(active.v.id)}">Karton vozila</a>` : ""}
      </div>

      ${drTxt ? `<div style="margin-bottom:12px"><span class="muted" style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em">Procjena voznosti</span><div style="margin-top:4px"><span class="badge ${active.raw.severity === "hitno" ? "expired" : active.raw.severity === "srednje" ? "expiring" : "active"}">${drTxt}</span></div></div>` : ""}

      <div style="font-size:14.5px;line-height:1.55;color:var(--text-primary)">${esc(active.text)}</div>

      ${active.items && active.items.length ? `<div class="stack" style="gap:6px;margin-top:14px">${active.items.map((it) => `<div class="check-row"><span class="grow">${esc(it.t)}</span>${it.ok === true ? '<span class="badge active">Uredno</span>' : it.ok === false ? '<span class="badge expired">Nije uredno</span>' : '<span class="badge neutral">Čeka</span>'}</div>`).join("")}</div>` : ""}

      ${active.photo ? `<div class="inbox-photo-box"><img src="${active.photo}" alt="Fotografija od vozača" data-act="inb-zoom" data-src="${esc(active.photo)}"></div>` : ""}

      <div class="inbox-actions">
        ${active.kind === "kvar" ? `
          <button class="btn btn-primary" data-act="inb-kvar-st" data-id="${esc(active.rawId)}" data-s="rijeseno">${icon("check", "icon-sm")} Označi riješeno</button>
          <button class="btn btn-secondary" data-act="inb-kvar-st" data-id="${esc(active.rawId)}" data-s="obrada">${icon("wrench", "icon-sm")} U obradi</button>
        ` : active.kind === "zahtjev" ? `
          ${active.raw.stanje !== "prihvaceno" ? `<button class="btn btn-primary" data-act="inb-zh-ok" data-id="${esc(active.rawId)}">${icon("check", "icon-sm")} Odobri</button>
          <button class="btn btn-danger-soft" data-act="inb-zh-back" data-id="${esc(active.rawId)}">${icon("arrow-left", "icon-sm")} Vrati na doradu</button>` : '<span class="badge active">Odobreno i zatvoreno</span>'}
        ` : `
          <a class="btn btn-primary" href="#/potvrde">${icon("check-check", "icon-sm")} Otvori potvrdu unosa</a>
        `}
      </div>
    </div>`;
  }

  return `
  <div class="page-head">
    <div>
      <h1 class="page-title">Zadaci i kvarovi</h1>
      <p class="page-description">Prijave kvarova s terena, zahtjevi za provjeru vozila i unosi za odobrenje</p>
    </div>
    <div class="row wrap" style="gap:8px">
      <a class="btn btn-primary btn-small" href="#/zahtjevi">${icon("plus", "icon-sm")} Novi zadatak vozaču</a>
      <a class="btn btn-secondary btn-small" href="#/potvrde">Unosi vozača</a>
    </div>
  </div>

  <div class="toolbar f2-toolbar-search">
    ${searchFieldHtml({ input: "inb-search", clear: "inb-search-clr", value: searchQ, placeholder: "Pretraži zadatak, kvar, vozilo ili vozača…", aria: "Pretraga zadataka" })}
  </div>
  <div class="seg-tabs">
    ${[["sve", "Sve", counts.sve], ["hitno", "Hitni kvarovi", counts.hitno], ["ceka", "Čeka odobrenje", counts.ceka], ["zavrseno", "Završeno", counts.zavrseno]].map(([k, l, n]) =>
      `<button type="button" class="seg-tab ${filterKey === k ? "on" : ""}" data-act="inb-filter" data-f="${k}">${l} <span class="seg-cnt">${n}</span></button>`
    ).join("")}
  </div>

  <div class="inbox-shell">
    <div class="card card-flush">
      <div class="inbox-list">
        ${filtered.map((it) => `
          <button type="button" class="inbox-row ${active && active.id === it.id ? "active" : ""}" data-act="inb-sel" data-id="${esc(it.id)}" data-focus-id="${esc(it.rawId)}">
            <span class="inbox-row-dot ${it.dot}"></span>
            <div class="inbox-row-body">
              <div class="inbox-row-head">
                <span class="inbox-row-title">${esc(it.title)}</span>
                <span class="inbox-row-date">${fmtDate(it.date)}</span>
              </div>
              <div class="inbox-row-text">${esc(it.text)}</div>
              <div class="inbox-row-foot">
                <span class="badge ${it.badge[1]}" style="font-size:11px;padding:2px 7px">${esc(it.badge[0])}</span>
                <span class="muted" style="font-size:11.5px">${esc(it.who)}</span>
                ${it.photo ? '<span class="muted" style="font-size:11.5px">📷 Slika</span>' : ""}
              </div>
            </div>
          </button>`).join("") || '<div class="empty">Nema stavki u ovom filteru.</div>'}
      </div>
    </div>
    <div>${detailHtml}</div>
  </div>`;
}

export default {
  id: "zadaci", title: "Zadaci i kvarovi", icon: "clipboard-list", core: true,
  pages: [{ route: "zadaci", title: "Zadaci i kvarovi", icon: "clipboard-list", roles: ["admin"], nav: false, render,
    badge: (ctx) => (ctx.canDo("kvarovi", "pregled") ? store.col("kvarovi").filter((k) => k.status !== "rijeseno").length : 0) }],
  init(ctx) {
    ctx.on("inb-filter", (el) => { filterKey = el.dataset.f; selectedId = null; ctx.rerender(); });
    ctx.on("inb-search", (el) => { searchQ = el.value; ctx.rerender(); });
    ctx.on("inb-search-clr", () => { searchQ = ""; ctx.rerender(); });
    ctx.on("inb-sel", (el) => { selectedId = el.dataset.id; if (typeof history !== "undefined" && typeof location !== "undefined" && location.hash.startsWith("#/zadaci/")) { lastFocusId = ""; history.replaceState(null, "", "#/zadaci"); } ctx.rerender(); });
    ctx.on("inb-zoom", (el) => { if (el.dataset.src) showPhoto(el.dataset.src, "Fotografija od vozača"); });
    ctx.on("inb-kvar-st", (el) => { store.update("kvarovi", el.dataset.id, { status: el.dataset.s }); ctx.rerender(); toast("Status kvara spremljen"); });
    ctx.on("inb-zh-ok", async (el) => {
      try { await db.reviewRequest(el.dataset.id, "prihvati"); toast("Odobreno"); await ctx.sync({ quiet: false }); ctx.rerender(); }
      catch (e) { toast(e.message || "Greška"); }
    });
    ctx.on("inb-zh-back", (el) => {
      const m = modal({
        title: "Vrati vozaču na doradu",
        body: '<div class="form-group"><label class="form-label" for="inb-reason">Razlog vraćanja (vozač ga vidi)</label><textarea class="textarea" id="inb-reason" rows="3" maxlength="300"></textarea></div>',
        footer: '<button class="btn btn-secondary" data-close>Odustani</button><button class="btn btn-primary" id="inb-send">Vrati na doradu</button>',
      });
      m.el.querySelector("#inb-send").addEventListener("click", async () => {
        const reason = m.el.querySelector("#inb-reason").value.trim();
        if (!reason) { toast("Upiši razlog vraćanja."); return; }
        try { await db.reviewRequest(el.dataset.id, "vrati", reason); m.close(); toast("Vraćeno vozaču"); await ctx.sync({ quiet: false }); ctx.rerender(); }
        catch (e) { toast(e.message || "Greška"); }
      });
    });
  },
};
