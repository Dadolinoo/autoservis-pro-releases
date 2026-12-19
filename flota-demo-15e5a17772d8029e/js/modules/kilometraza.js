/* Kilometraža: vozač upisuje stanje brojila + fotografiju; admin vidi sve upise. */
import { esc, icon, fmtDate, fmtKm, fmtNum, iso, addDays, fromISO, todayISO } from "../util.js";
import { store, KM_PENDING_MSG } from "../store.js";
import { toast, modal, formModal, FormError } from "../ui.js";
const KINDS = { pocetak: "Početak dana", kraj: "Kraj dana", voznja: "Vožnja" };
const kindLabel = (k) => KINDS[k] || "Upis";

export default {
  id: "kilometraza", title: "Kilometraža", icon: "gauge", requires: ["vozila"], group: "voznje",
  desc: "Vozač upisuje kilometre i fotografira brojilo; ured vidi povijest.",

  seed({ data, rnd, today, tenant }) {
    const out = [];
    for (const v of data.vozila) {
      const per = 2400 + Math.floor(rnd() * 900); let km = v.km;
      const rows = [];
      for (let k = 0; k < 7; k++) { rows.push({ date: iso(addDays(fromISO(today), -k * 9 - (k ? 1 : 0))), km }); km -= Math.round(per / 4 * (0.7 + rnd() * 0.6)); }
      rows.forEach((r, k) => out.push({ id: `${v.id}-k${k}`, vehicleId: v.id, driverId: v.driverId, date: r.date, km: r.km, photo: null }));
    }
    return { km: out };
  },

  pages: [
    { route: "km", title: "Kilometraža", icon: "gauge", roles: ["admin"], nav: true, navOrder: 40, render: renderAdmin },
    { route: "moj-km", title: "Kilometri", short: "Km", icon: "gauge", roles: ["driver"], nav: true, navOrder: 20, render: renderDriver },
  ],
  driverTile: { route: "moj-km", label: "Upiši km", icon: "gauge" },

  vehicleSections(ctx, v) {
    const rows = store.col("km").filter((k) => k.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 5);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Zadnji upisi kilometara</h3></div><div class="list">${rows.map((k) => `<div class="list-item">${k.photo ? `<img class="thumb" src="${k.photo}" alt="">` : `<span class="thumb">${icon("gauge", "icon-md")}</span>`}<div class="grow"><div class="t">${fmtKm(k.km)}</div><div class="s">${fmtDate(k.date)} · ${esc(ctx.userName(k.driverId))}</div></div></div>`).join("") || `<div class="empty">Nema upisa.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("km-save", async () => {
      const v = ctx.myVehicle(); const inp = document.getElementById("km-val");
      const val = Math.round(+String(inp.value).replace(",", "."));
      if (!val) { inp.classList.add("invalid"); inp.focus(); return; }
      if (val < v.km) { inp.classList.add("invalid"); return modal({ title: "Provjeri stanje", body: `<p>Upisano stanje (${fmtKm(val)}) je manje od zadnjeg poznatog (${fmtKm(v.km)}). Provjeri brojilo.</p>`, footer: `<button class="btn btn-primary" data-close>U redu</button>` }); }
      const kind = document.querySelector(".km-kind .chip.on")?.dataset.v || "voznja";
      const d = new Date(); const time = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      store.add("km", { vehicleId: v.id, driverId: store.user.id, date: todayISO(), time, kind, km: val, photo: photoState.km || null });
      store.update("vozila", v.id, { km: val }); photoState.km = null;
      ctx.rerender(); toast("Kilometri spremljeni");
    });
    ctx.on("km-kind", (el) => { document.querySelectorAll(".km-kind .chip").forEach((c) => c.classList.toggle("on", c === el)); });
    // administrator: redovni upis samo podiže stanje vozila; smanjenje samo kroz „Ispravi kilometre” uz razlog (FLT-005, Damirova odluka A)
    ctx.on("km-admin-new", () => formModal({ title: "Upiši kilometre", submitLabel: "Spremi",
      fields: [{ name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), full: true }, { name: "date", label: "Datum", type: "date", value: todayISO(), required: true }, { name: "km", label: "Stanje brojila (km)", type: "number", inputmode: "numeric", required: true }],
      onSubmit(f) { const km = Math.round(+f.km); if (!(km >= 0)) return false; const v = ctx.vehicle(f.vehicleId); store.add("km", { vehicleId: f.vehicleId, driverId: v?.driverId || null, date: f.date, kind: "ured", km, photo: null, by: store.user.id });
        const locked = v && km > v.km && store.kmLocked(v.id);
        if (v && km > v.km && !locked) store.update("vozila", v.id, { km });
        ctx.rerender();
        if (locked) toast("Upis spremljen. Stanje vozila ažurira se nakon što se pošalje prethodni ispravak kilometraže.", 4200);
        else if (v && km < v.km) toast("Upis spremljen. Stanje vozila (" + fmtKm(v.km) + ") nije smanjeno – za smanjenje koristi „Ispravi kilometre” uz razlog.", 4200); else toast("Kilometri spremljeni"); } }));
    ctx.on("km-fix", (el) => { const k = store.find("km", el.dataset.id); if (!k) return; const v = ctx.vehicle(k.vehicleId);
      formModal({ title: "Ispravi kilometre", intro: (v ? v.plate + " · " : "") + fmtDate(k.date) + " · upisao " + ctx.userName(k.driverId), submitLabel: "Spremi ispravak",
        fields: [{ name: "km", label: "Stanje brojila (km)", type: "number", inputmode: "numeric", value: k.km, required: true }, { name: "date", label: "Datum", type: "date", value: k.date, required: true },
          { name: "veh", label: "Stanje vozila", type: "select", options: [["da", "Postavi i na vozilo (zadnji upis)"], ["ne", "Ne mijenjaj stanje vozila"]], value: v && v.km === k.km ? "da" : "ne", full: true },
          { name: "reason", label: "Razlog ispravka", full: true, placeholder: "npr. krivo očitano brojilo", help: "Obavezno kad se stanje vozila smanjuje; razlog ostaje zapisan." }],
        onSubmit(f) { const km = Math.round(+f.km); if (!(km >= 0)) return false;
          const reason = String(f.reason || "").trim().slice(0, 300); const lower = v && f.veh === "da" && km < v.km;
          if (lower && reason.length < 3) throw new FormError("Smanjenje stanja vozila (" + fmtKm(v.km) + " → " + fmtKm(km) + ") traži razlog ispravka.");
          if (v && f.veh === "da" && km !== v.km && store.kmLocked(v.id)) throw new FormError("Prethodni ispravak kilometraže ovog vozila još nije poslan u oblak (treba veza). Pošalji ga (ili riješi odbijenu izmjenu) pa ispravi ponovno – tako razlog svakog ispravka ostaje zapisan.");
          if (lower && store.kmPending(v.id)) throw new FormError(KM_PENDING_MSG); // FLT-019: prije ikakve promjene očitanja ili vozila
          const at = new Date().toISOString();
          store.update("km", k.id, { km, date: f.date, fixedBy: store.user.id, fixedFrom: k.fixedFrom ?? k.km, fixedAt: at, ...(reason ? { fixReason: reason } : {}) });
          if (v && f.veh === "da" && km !== v.km) store.update("vozila", v.id, lower ? { km, kmFix: { from: v.km, to: km, reason, by: store.user.id, at } } : { km });
          ctx.rerender(); toast("Ispravak spremljen"); } }); });
    ctx.on("km-photo", async (el) => {
      const f = el.files[0]; if (!f) return;
      const { shrinkImage } = await import("../util.js"); photoState.km = await shrinkImage(f);
      document.getElementById("km-photo-box").innerHTML = `<img src="${photoState.km}" alt=""><span class="grow"><b>Fotografija brojila dodana</b><br><span class="muted" style="font-size:13px">Dodirni za zamjenu</span></span><input type="file" accept="image/*" capture="environment" data-input="km-photo" hidden>`;
    });
  },
};
const photoState = {};

function renderAdmin(ctx) {
  const rows = store.col("km").sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.km - a.km).slice(0, 60);
  return `<div class="page-head"><div><h1 class="page-title">Kilometraža</h1><p class="page-description">Upisi vozača (početak/kraj dana, vožnja) s fotografijom brojila. Administrator može upisati i ispraviti.</p></div><button class="btn btn-primary" data-act="km-admin-new">${icon("plus")} Upiši km</button></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Datum</th><th>Vrsta</th><th>Vozač</th><th class="numeric">Stanje brojila</th><th>Foto</th><th></th></tr></thead><tbody>
  ${rows.map((k) => `<tr><td class="main"><span class="plate">${esc(ctx.vehicleLabel(k.vehicleId))}</span></td><td data-l="Datum">${fmtDate(k.date)}${k.time ? " " + esc(k.time) : ""}</td><td data-l="Vrsta">${k.kind === "ured" ? "Ured" : kindLabel(k.kind)}</td><td data-l="Vozač">${esc(ctx.userName(k.driverId))}</td><td class="numeric" data-l="Km">${fmtKm(k.km)}${k.fixedFrom != null ? ` <span class="muted" title="Ispravljeno, prije ${fmtKm(k.fixedFrom)}">(ispr.)</span>` : ""}</td><td>${k.photo ? `<img class="thumb" src="${k.photo}" alt="">` : `<span class="muted">—</span>`}</td><td><button class="btn btn-secondary btn-small" data-act="km-fix" data-id="${k.id}">Ispravi</button></td></tr>`).join("") || `<tr><td colspan="7" class="empty">Još nema upisa.</td></tr>`}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle();
  if (!v) return `<div class="empty">Nemaš zaduženo vozilo.</div>`;
  const mine = store.col("km").filter((k) => k.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 6);
  return `<div class="page-head"><div><h1 class="page-title">Upis kilometara</h1><p class="page-description"><span class="plate">${esc(v.plate)}</span> · ${esc(v.make)} ${esc(v.model)}</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)"><div class="muted" style="font-size:13px">Zadnje poznato stanje</div><div style="font-size:30px;font-weight:700;font-variant-numeric:tabular-nums">${fmtKm(v.km)}</div>
    <div class="chips km-kind" style="margin-top:14px">${Object.entries(KINDS).map(([k, l]) => `<button class="chip ${k === defKind(mine) ? "on" : ""}" data-act="km-kind" data-v="${k}">${l}</button>`).join("")}</div>
    <div class="form-group" style="margin-top:12px"><label class="form-label" for="km-val">Novo stanje brojila (km) *</label><input class="input" id="km-val" type="number" inputmode="numeric" placeholder="npr. ${fmtNum(v.km + 120)}"></div>
    <label class="photo-pick" id="km-photo-box"><input type="file" accept="image/*" capture="environment" data-input="km-photo" hidden><span class="icon-tile">${icon("camera", "icon-md")}</span><span class="grow"><b>Fotografiraj brojilo</b><br><span class="muted" style="font-size:13px">Otvori kameru ili odaberi sliku</span></span></label>
    <button class="btn btn-primary btn-large btn-block" style="margin-top:16px" data-act="km-save">${icon("check")} Spremi kilometre</button></div>
  <div class="card"><div class="card-head"><h3>Moji zadnji upisi</h3></div><div class="list">${mine.map((k) => `<div class="list-item">${k.photo ? `<img class="thumb" src="${k.photo}" alt="">` : `<span class="thumb">${icon("gauge", "icon-md")}</span>`}<div class="grow"><div class="t">${fmtKm(k.km)}</div><div class="s">${fmtDate(k.date)}${k.time ? " " + esc(k.time) : ""} · ${kindLabel(k.kind)}</div></div></div>`).join("") || `<div class="empty">Još nema upisa.</div>`}</div></div>`;
}

/** Prijedlog vrste upisa: ujutro početak dana, ako je danas već upisan početak onda kraj dana. */
function defKind(mine) { const t = todayISO(); const today = mine.filter((k) => k.date === t); if (today.some((k) => k.kind === "pocetak")) return "kraj"; return new Date().getHours() < 12 ? "pocetak" : "voznja"; }
