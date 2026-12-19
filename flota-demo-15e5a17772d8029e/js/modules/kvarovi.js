/* Kvarovi: vozač prijavljuje kvar (opis + foto), ured dobiva skočni prozor i vodi status. */
import { esc, icon, fmtDate, todayISO } from "../util.js";
import { store } from "../store.js";
import { toast, popup } from "../ui.js";

const SEV = { nisko: ["Nije hitno", "info"], srednje: ["Treba pogledati", "expiring"], hitno: ["Hitno — vozilo stoji", "expired"] };
const ST = { novo: "Novo", obrada: "U obradi", rijeseno: "Riješeno" };
const photoState = {};

export default {
  id: "kvarovi", title: "Kvarovi", icon: "shield-alert", requires: ["vozila"], group: "dogadjaji",
  desc: "Vozač javlja kvar s fotografijom, ured odmah vidi obavijest.",

  seed({ data, today, iso, addDays, fromISO }) {
    const v = data.vozila; if (v.length < 4) return { kvarovi: [] };
    const d = (n) => iso(addDays(fromISO(today), -n));
    return { kvarovi: [
      { id: "k1", vehicleId: v[2].id, driverId: v[2].driverId, date: d(1), severity: "srednje", status: "novo", text: "Čuje se zujanje iz prednjeg desnog kotača pri brzini iznad 80 km/h.", photo: null },
      { id: "k2", vehicleId: v[3].id, driverId: v[3].driverId, date: d(4), severity: "hitno", status: "obrada", text: "Svijetli lampica za tlak ulja, vozilo ostavljeno u skladištu.", photo: null },
      { id: "k3", vehicleId: v[0].id, driverId: v[0].driverId, date: d(19), severity: "nisko", status: "rijeseno", text: "Puknuta žarulja lijevog stop svjetla.", photo: null },
    ] };
  },

  pages: [
    { route: "kvarovi", title: "Kvarovi", icon: "shield-alert", roles: ["admin"], nav: true, navOrder: 60, badge: () => store.col("kvarovi").filter((k) => k.status === "novo").length, render: renderAdmin },
    { route: "moj-kvar", title: "Kvar", icon: "shield-alert", roles: ["driver"], nav: true, navOrder: 40, render: renderDriver },
  ],
  driverTile: { route: "moj-kvar", label: "Prijavi kvar", icon: "shield-alert" },

  alerts(ctx) {
    return store.col("kvarovi").filter((k) => k.status !== "rijeseno").map((k) => ({ id: k.id, severity: k.severity === "hitno" ? "danger" : "warning", sortKey: k.severity === "hitno" ? -2 : 3, vehicleId: k.vehicleId, module: "kvarovi", icon: "shield-alert", href: "kvarovi", title: `Prijavljen kvar — ${ctx.vehicleLabel(k.vehicleId)}`, text: k.text }));
  },
  stats() { const n = store.col("kvarovi").filter((k) => k.status !== "rijeseno").length; return [{ order: 50, label: "Otvoreni kvarovi", value: n, sub: "prijavili vozači", icon: "shield-alert", tone: n ? "warning" : "", href: "kvarovi" }]; },

  vehicleSections(ctx, v) {
    const ks = store.col("kvarovi").filter((k) => k.vehicleId === v.id);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Kvarovi</h3></div><div class="list">${ks.map((k) => `<div class="list-item"><div class="grow"><div class="t">${esc(k.text)}</div><div class="s">${fmtDate(k.date)} · ${ST[k.status]}</div></div></div>`).join("") || `<div class="empty">Nema prijavljenih kvarova.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("kvar-photo", async (el) => {
      const f = el.files[0]; if (!f) return;
      const { shrinkImage } = await import("../util.js"); photoState.k = await shrinkImage(f);
      document.getElementById("kv-photo-box").innerHTML = `<img src="${photoState.k}" alt=""><span class="grow"><b>Fotografija dodana</b><br><span class="muted" style="font-size:13px">Dodirni za zamjenu</span></span><input type="file" accept="image/*" capture="environment" data-input="kvar-photo" hidden>`;
    });
    ctx.on("kvar-save", () => {
      const v = ctx.myVehicle(); const t = document.getElementById("kv-text");
      if (!t.value.trim()) { t.classList.add("invalid"); t.focus(); return; }
      const sev = document.getElementById("kv-sev").value;
      const rec = store.add("kvarovi", { vehicleId: v.id, driverId: store.user.id, date: todayISO(), severity: sev, status: "novo", text: t.value.trim(), photo: photoState.k || null });
      store.notify({ vehicleId: v.id, title: `Novi kvar: ${v.plate}`, text: `${store.user.name}: ${rec.text}`, icon: "shield-alert", tone: sev === "hitno" ? "danger" : "warning", href: "kvarovi" });
      photoState.k = null; ctx.rerender();
      popup({ icon: "circle-check", tone: "success", title: "Kvar je prijavljen", text: "Ured je obaviješten. Hvala!" });
    });
    ctx.on("kvar-status", (el) => { store.update("kvarovi", el.dataset.id, { status: el.dataset.s }); ctx.rerender(); });
  },
};

function renderAdmin(ctx) {
  const ks = store.col("kvarovi").sort((a, b) => (a.status === "rijeseno") - (b.status === "rijeseno") || (b.date || "").localeCompare(a.date || ""));
  return `<div class="page-head"><div><h1 class="page-title">Kvarovi</h1><p class="page-description">Prijave vozača. Nova prijava stiže kao skočni prozor u sredini ekrana.</p></div></div>
  <div class="stack">${ks.map((k) => `<div class="card"><div class="row wrap"><span class="plate" style="font-size:16px">${esc(ctx.vehicleLabel(k.vehicleId))}</span><span class="badge ${SEV[k.severity][1]}">${SEV[k.severity][0]}</span><span class="spacer"></span><span class="muted">${fmtDate(k.date)} · ${esc(ctx.userName(k.driverId))}</span></div>
    <p style="margin:10px 0 12px">${esc(k.text)}</p>${k.photo ? `<img src="${k.photo}" alt="" style="max-width:240px;border-radius:10px;margin-bottom:12px">` : ""}
    <div class="chips">${Object.entries(ST).map(([s, l]) => `<button class="chip ${k.status === s ? "on" : ""}" data-act="kvar-status" data-id="${k.id}" data-s="${s}">${l}</button>`).join("")}</div></div>`).join("") || `<div class="empty">Nema prijavljenih kvarova.</div>`}</div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle(); if (!v) return `<div class="empty">Nemaš zaduženo vozilo.</div>`;
  const mine = store.col("kvarovi").filter((k) => k.driverId === store.user.id).slice(0, 5);
  return `<div class="page-head"><div><h1 class="page-title">Prijava kvara</h1><p class="page-description"><span class="plate">${esc(v.plate)}</span> · ${esc(v.make)} ${esc(v.model)}</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)">
    <div class="form-group"><label class="form-label" for="kv-sev">Koliko je hitno?</label><select class="select" id="kv-sev">${Object.entries(SEV).map(([k, s]) => `<option value="${k}" ${k === "srednje" ? "selected" : ""}>${s[0]}</option>`).join("")}</select></div>
    <div class="form-group"><label class="form-label" for="kv-text">Opis kvara *</label><textarea class="textarea" id="kv-text" rows="4" placeholder="Što se dogodilo? Gdje je vozilo?"></textarea></div>
    <label class="photo-pick" id="kv-photo-box"><input type="file" accept="image/*" capture="environment" data-input="kvar-photo" hidden><span class="icon-tile">${icon("camera", "icon-md")}</span><span class="grow"><b>Dodaj fotografiju</b><br><span class="muted" style="font-size:13px">Otvori kameru ili odaberi sliku</span></span></label>
    <button class="btn btn-primary btn-large btn-block" style="margin-top:16px" data-act="kvar-save">${icon("triangle-alert")} Pošalji prijavu</button></div>
  ${mine.length ? `<div class="card"><div class="card-head"><h3>Moje prijave</h3></div><div class="list">${mine.map((k) => `<div class="list-item"><div class="grow"><div class="t">${esc(k.text)}</div><div class="s">${fmtDate(k.date)} · ${ST[k.status]}</div></div></div>`).join("")}</div></div>` : ""}`;
}
