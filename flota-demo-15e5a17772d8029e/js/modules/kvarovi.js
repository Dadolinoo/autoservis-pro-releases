/* Kvarovi: vozač prijavljuje kvar (kategorija + opis + foto + može li se voziti), ured dobiva obavijest i vodi status. */
import { esc, icon, fmtDate, todayISO, plateHtml, fmtNum, demoPhoto , matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { toast, popup, showPhoto } from "../ui.js";

const SEV = { nisko: ["Da, normalno", "active"], srednje: ["Oprezno", "expiring"], hitno: ["Ne, hitno", "expired"] };
const ST = { novo: "Novo", obrada: "U obradi", rijeseno: "Riješeno" };
const CATS = ["Kočnice", "Motor", "Gume", "Svjetla", "Ostalo"];

const formState = { category: "Kočnice", drivable: "ne", severity: "hitno", photos: [] };

export default {
  id: "kvarovi", title: "Kvarovi", icon: "shield-alert", requires: ["vozila"], group: "dogadjaji",
  desc: "Vozač javlja kvar s fotografijom i procjenom voznosti, ured odmah vidi obavijest.",

  seed({ data, today, iso, addDays, fromISO }) {
    const v = data.vozila; if (v.length < 4) return { kvarovi: [] };
    const d = (n) => iso(addDays(fromISO(today), -n));
    return { kvarovi: [
      { id: "k1", vehicleId: v[2].id, driverId: v[2].driverId, date: d(1), category: "Kočnice", drivable: "oprezno", severity: "srednje", status: "novo", text: "Čuje se škripanje i vibracija iz prednjeg desnog kotača pri kočenju iznad 60 km/h.", photo: demoPhoto("Prednji desni kotač · kočnica", 28) },
      { id: "k2", vehicleId: v[3].id, driverId: v[3].driverId, date: d(2), category: "Motor", drivable: "ne", severity: "hitno", status: "obrada", text: "Svijetli crvena lampica tlaka ulja, vozilo ostavljeno na parkingu skladišta.", photo: demoPhoto("Instrument tabla · lampica ulja", 8) },
      { id: "k3", vehicleId: v[0].id, driverId: v[0].driverId, date: d(19), category: "Svjetla", drivable: "da", severity: "nisko", status: "rijeseno", text: "Pregorjela žarulja lijevog stop svjetla.", photo: null },
    ] };
  },

  pages: [
    { route: "kvarovi", title: "Kvarovi", icon: "shield-alert", roles: ["admin"], nav: true, navOrder: 60, badge: () => store.col("kvarovi").filter((k) => k.status === "novo").length, render: renderAdmin },
    { route: "moj-kvar", title: "Prijava kvara", icon: "shield-alert", roles: ["driver"], nav: true, navOrder: 40, render: renderDriver },
  ],
  driverTile: { route: "moj-kvar", label: "Prijavi kvar", icon: "shield-alert" },

  alerts(ctx) {
    return store.col("kvarovi").filter((k) => k.status !== "rijeseno").map((k) => ({ id: k.id, severity: k.severity === "hitno" ? "danger" : "warning", sortKey: k.severity === "hitno" ? -2 : 3, vehicleId: k.vehicleId, module: "kvarovi", icon: "shield-alert", href: "zadaci", title: `Prijavljen kvar — ${ctx.vehicleLabel(k.vehicleId)}`, text: k.text }));
  },
  stats() { const n = store.col("kvarovi").filter((k) => k.status !== "rijeseno").length; return [{ order: 50, label: "Otvoreni kvarovi", value: n, sub: "prijavili vozači", icon: "shield-alert", tone: n ? "warning" : "", href: "zadaci" }]; },

  vehicleSections(ctx, v) {
    const ks = store.col("kvarovi").filter((k) => k.vehicleId === v.id);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Kvarovi</h3></div><div class="list">${ks.map((k) => `<div class="list-item"><div class="grow"><div class="t">${esc(k.text)}</div><div class="s">${fmtDate(k.date)} · ${ST[k.status]}</div></div></div>`).join("") || `<div class="empty">Nema prijavljenih kvarova.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("kvar-cat", (el) => { formState.category = el.dataset.cat; ctx.rerender(); });
    ctx.on("kvar-drv", (el) => {
      formState.drivable = el.dataset.drv;
      formState.severity = el.dataset.drv === "ne" ? "hitno" : el.dataset.drv === "oprezno" ? "srednje" : "nisko";
      ctx.rerender();
    });
    ctx.on("kvar-photo", async (el) => {
      const files = [...(el.files || [])]; if (!files.length) return;
      const { shrinkImage } = await import("../util.js");
      for (const f of files.slice(0, 4)) {
        const img = await shrinkImage(f);
        if (img) formState.photos.push(img);
      }
      ctx.rerender();
    });
    ctx.on("kvar-photo-rm", (el) => { formState.photos.splice(+el.dataset.i, 1); ctx.rerender(); });
    ctx.on("kvar-save", () => {
      const v = ctx.myVehicle(); if (!v) return;
      const t = document.getElementById("kv-text");
      if (!t || !t.value.trim()) { t?.classList.add("invalid"); t?.focus(); toast("Upiši kratak opis kvara."); return; }
      const sev = formState.severity;
      const rec = store.add("kvarovi", {
        vehicleId: v.id,
        driverId: store.user.id,
        date: todayISO(),
        category: formState.category,
        drivable: formState.drivable,
        severity: sev,
        status: "novo",
        km: v.km || 0,
        text: t.value.trim(),
        photo: formState.photos[0] || null,
        photos: formState.photos.slice(0, 4),
      });
      store.notify({ vehicleId: v.id, title: `Novi kvar: ${v.plate}`, text: `${store.user.name} [${formState.category}]: ${rec.text}`, icon: "shield-alert", tone: sev === "hitno" ? "danger" : "warning", href: "kvarovi" });
      formState.photos = [];
      ctx.rerender();
      popup({ icon: "circle-check", tone: "success", title: "Prijava poslana upravi", text: "Odjel flote odmah vidi tvoju prijavu kvara i procjenu voznosti." });
    });
    ctx.on("kv-search", (el) => { kvQ = el.value; ctx.rerender(); });
    ctx.on("kv-search-clr", () => { kvQ = ""; ctx.rerender(); });
    ctx.on("kvar-st", (el) => { store.update("kvarovi", el.dataset.id, { status: el.dataset.s }); ctx.rerender(); toast("Status kvara ažuriran"); });
    ctx.on("kvar-zoom", (el) => { const k = store.find("kvarovi", el.dataset.id); if (k?.photo) showPhoto(k.photo, "Fotografija kvara"); });
  },
};

let kvQ = "";
function renderAdmin(ctx) {
  const ks = store.col("kvarovi").filter((k) => matchHr(`${ctx.vehicleLabel(k.vehicleId)} ${k.category || ""} ${k.text || ""} ${ctx.userName(k.driverId)} ${ST[k.status] || ""}`, kvQ)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return `<div class="page-head"><div><h1 class="page-title">Kvarovi</h1><p class="page-description">Prijave kvarova s terena · za dvodijelni pregled otvori <a href="#/zadaci">Zadaci i kvarovi</a></p></div></div>
  <div class="toolbar f2-toolbar-search">${searchFieldHtml({ input: "kv-search", clear: "kv-search-clr", value: kvQ, placeholder: "Pretraži kvar, vozilo, kategoriju ili vozača…", aria: "Pretraga kvarova" })}</div>
  <div class="stack">${ks.map((k) => {
    const [sl, sc] = SEV[k.severity] || ["—", ""];
    const v = ctx.vehicle(k.vehicleId);
    return `<div class="card"><div class="row wrap" style="margin-bottom:8px">
      ${v ? plateHtml(v.plate, v, { sm: true }) : `<span class="plate">${esc(ctx.vehicleLabel(k.vehicleId))}</span>`}
      ${k.category ? `<span class="badge neutral">${esc(k.category)}</span>` : ""}
      <span class="badge ${sc}">${sl}</span>
      <span class="badge ${k.status === "rijeseno" ? "active" : k.status === "obrada" ? "expiring" : "info"}">${ST[k.status]}</span>
      <span class="muted" style="margin-left:auto;font-size:12.5px">${fmtDate(k.date)} · ${esc(ctx.userName(k.driverId))}</span>
    </div>
    <p style="margin:0 0 12px">${esc(k.text)}</p>
    ${k.photo ? `<img src="${k.photo}" alt="Kvar" data-act="kvar-zoom" data-id="${esc(k.id)}" style="max-height:170px;border-radius:10px;cursor:zoom-in;margin-bottom:12px;display:block">` : ""}
    <div class="row wrap">${Object.entries(ST).map(([s, l]) => `<button class="btn btn-small ${k.status === s ? "btn-primary" : "btn-secondary"}" data-act="kvar-st" data-id="${esc(k.id)}" data-s="${s}">${l}</button>`).join("")}</div></div>`;
  }).join("") || '<div class="card empty-state">Nema prijavljenih kvarova.</div>'}</div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle();
  if (!v) return `<div class="fault-wrap"><div class="card empty-state">Nemaš zaduženo vozilo.</div></div>`;
  return `
  <div class="fault-wrap">
    <div class="fault-head">
      <a class="fault-back" href="#/vozac-pocetna">${icon("arrow-left", "icon-md")} Prijava kvara</a>
      ${plateHtml(v.plate, v)}
    </div>

    <div>
      <span class="fault-sec-label">Što nije u redu?</span>
      <div class="fault-chips">
        ${CATS.map((c) => `<button type="button" class="fault-chip ${formState.category === c ? "on" : ""}" data-act="kvar-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}
      </div>
    </div>

    <div>
      <label class="fault-sec-label" for="kv-text">Opis</label>
      <textarea class="textarea" id="kv-text" rows="3" placeholder="Opiši ukratko što se događa (zvuk, lampica, oštećenje)..."></textarea>
    </div>

    <div>
      <span class="fault-sec-label">Fotografije</span>
      <div class="fault-photos">
        ${formState.photos.map((p, i) => `<div class="fault-thumb"><img src="${p}" alt="Slika ${i + 1}"><button type="button" class="fault-thumb-rm" data-act="kvar-photo-rm" data-i="${i}" aria-label="Ukloni">×</button></div>`).join("")}
        <label class="fault-add-photo">
          ${icon("plus", "icon-md")}
          <span>Dodaj</span>
          <input type="file" accept="image/*" capture="environment" multiple data-input="kvar-photo" hidden>
        </label>
      </div>
    </div>

    <div>
      <span class="fault-sec-label">Može li se voziti?</span>
      <div class="drivable-top">
        <button type="button" class="drivable-btn ${formState.drivable === "da" ? "on-ok" : ""}" data-act="kvar-drv" data-drv="da">Da</button>
        <button type="button" class="drivable-btn ${formState.drivable === "oprezno" ? "on-warn" : ""}" data-act="kvar-drv" data-drv="oprezno">Oprezno</button>
      </div>
      <button type="button" class="drivable-btn drivable-btn-stop ${formState.drivable === "ne" ? "on-danger" : ""}" data-act="kvar-drv" data-drv="ne">${icon("triangle-alert", "icon-sm")} Ne, vozilo nije za vožnju</button>
    </div>

    <div class="fault-auto-note">${icon("map-pin", "icon-sm")} Lokacija i ${fmtNum(v.km || 0)} km dodaju se automatski</div>

    <button type="button" class="btn btn-primary fault-submit" data-act="kvar-save">Pošalji upravi</button>
    ${(typeof navigator !== "undefined" && navigator.onLine === false) || store.pending > 0 ? `<div class="drv-offline-bar" role="status"><span class="drv-offline-ico">${icon(navigator.onLine === false ? "wifi-off" : "cloud", "icon-sm")}</span><div class="drv-offline-copy"><b>Čeka slanje</b><span>Poslat će se kad se vrati veza.</span></div></div>` : ""}
  </div>`;
}
