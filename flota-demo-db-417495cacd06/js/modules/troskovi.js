/* Troškovi i gorivo: ured vidi analizu, vozač upisuje točenje goriva s računom. */
import { esc, icon, fmtDate, fmtEur, fmtNum, fmtKm, iso, addDays, fromISO, todayISO, monthKey, MONTHS , photoImg, dataUrlBlob } from "../util.js";
import * as db from "../db.js";
import { store } from "../store.js";
import { formModal, toast, modal } from "../ui.js";

export const CATS = { gorivo: "Gorivo", servis: "Servis", gume: "Gume", osiguranje: "Osiguranje", registracija: "Registracija", ostalo: "Ostalo" };
const photoState = {};

export default {
  id: "troskovi", title: "Troškovi", icon: "receipt", requires: ["vozila"], group: "troskovi",
  desc: "Gorivo, servisi, gume i ostali troškovi po vozilu i po mjesecu.",

  seed({ data, rnd, today }) {
    const out = [];
    for (const v of data.vozila) {
      const heavy = /teret|kamion/i.test(v.type || "");
      for (let k = 0; k < 16; k++) {
        const ago = Math.floor(rnd() * 175);
        const date = iso(addDays(fromISO(today), -ago));
        const r = rnd();
        if (r < .72) { const l = Math.round((heavy ? 120 + rnd() * 90 : /dostav|kombi/i.test(v.type || "") ? 55 + rnd() * 25 : 38 + rnd() * 14) * 10) / 10; const p = 1.46 + rnd() * .14; out.push({ id: `${v.id}-g${k}`, vehicleId: v.id, date, cat: "gorivo", liters: l, amount: Math.round(l * p * 100) / 100, km: v.km - ago * 90, driverId: v.driverId, note: "" }); }
        else if (r < .84) out.push({ id: `${v.id}-x${k}`, vehicleId: v.id, date, cat: "gume", amount: Math.round((heavy ? 640 : 280) * (0.8 + rnd() * .5)), note: "Zamjena guma" });
        else if (r < .93) out.push({ id: `${v.id}-o${k}`, vehicleId: v.id, date, cat: "osiguranje", amount: Math.round((heavy ? 980 : 430) * (0.8 + rnd() * .4)), note: "AO polica" });
        else out.push({ id: `${v.id}-e${k}`, vehicleId: v.id, date, cat: "ostalo", amount: Math.round(30 + rnd() * 120), note: "Autopraonica, cestarina" });
      }
    }
    return { troskovi: out };
  },

  pages: [
    { route: "troskovi", title: "Troškovi", icon: "receipt", roles: ["admin"], nav: true, navOrder: 50, render: renderAdmin },
    { route: "moje-gorivo", title: "Gorivo", icon: "fuel", roles: ["driver"], nav: true, navOrder: 30, bottom: true, render: renderDriver },
  ],
  driverTile: { route: "moje-gorivo", label: "Gorivo", icon: "fuel" },

  stats() {
    const m = monthKey(todayISO()); const cur = sum(store.col("troskovi").filter((t) => monthKey(t.date) === m));
    return [{ order: 40, label: "Troškovi ovaj mjesec", value: fmtEur(cur), sub: "gorivo, servisi, ostalo", icon: "euro", href: "troskovi" }];
  },
  widgets(ctx) { return [{ order: 20, col: "main", html: `<div class="card"><div class="card-head"><h3>Troškovi po mjesecima</h3><a class="btn btn-secondary btn-small" href="#/troskovi">Detalji</a></div>${monthCols(store.col("troskovi"))}</div>` }]; },

  vehicleSections(ctx, v) {
    const ts = store.col("troskovi").filter((t) => t.vehicleId === v.id);
    const by = {}; ts.forEach((t) => (by[t.cat] = (by[t.cat] || 0) + t.amount));
    const max = Math.max(1, ...Object.values(by));
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Troškovi (6 mjeseci)</h3><b>${fmtEur(sum(ts))}</b></div><div class="bars">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<div class="bar-row"><span class="sec">${CATS[c]}</span><div class="bar-track"><div class="bar-fill" style="width:${a / max * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("") || `<div class="empty">Nema troškova.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("t-new", () => formModal({
      title: "Novi trošak", submitLabel: "Spremi trošak",
      fields: [{ name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), full: true }, { name: "cat", label: "Vrsta", type: "select", options: Object.entries(CATS) }, { name: "date", label: "Datum", type: "date", value: todayISO(), required: true }, { name: "amount", label: "Iznos (€)", type: "number", step: "0.01", inputmode: "decimal", required: true, full: true }, { name: "note", label: "Napomena", full: true }],
      onSubmit(f) { store.add("troskovi", { ...f, amount: +f.amount }); ctx.rerender(); toast("Trošak spremljen"); },
    }));
    ctx.on("t-filter", (el) => { cat = el.dataset.v; ctx.rerender(); });
    ctx.on("fuel-save", async (btn) => {
      const v = ctx.myVehicle(); const g = (id) => document.getElementById(id);
      const l = +String(g("fu-l").value).replace(",", "."), a = +String(g("fu-a").value).replace(",", "."), km = +g("fu-km").value;
      let bad = false; [["fu-l", l], ["fu-a", a]].forEach(([id, val]) => { g(id).classList.toggle("invalid", !val); if (!val) bad = true; });
      if (bad) return;
      if (km && km < v.km) { g("fu-km").classList.add("invalid"); return toast("Stanje brojila je manje od zadnjeg poznatog (" + fmtNum(v.km) + " km)."); }
      btn.disabled = true;
      // račun ide u privatnu mapu tvrtke u oblaku; bez veze ostaje u zapisu dok se ne pošalje
      let receipt = null, photo = null;
      if (photoState.fuel) {
        try { receipt = await db.uploadReceipt(store.meta.companyId, store.user.id, dataUrlBlob(photoState.fuel)); }
        catch (e) { console.warn("Račun nije poslan, spremam ga u zapis", e?.message || e); photo = photoState.fuel; }
      }
      const station = g("fu-st").value.trim().slice(0, 80);
      store.add("troskovi", { vehicleId: v.id, driverId: store.user.id, date: todayISO(), cat: "gorivo", liters: l, amount: a, km: km || v.km, station, receipt, photo, note: station });
      if (km && km > v.km) store.update("vozila", v.id, { km });
      photoState.fuel = null; ctx.rerender(); toast("Točenje goriva spremljeno");
    });
    ctx.on("fuel-photo", async (el) => {
      const f = el.files[0]; if (!f) return;
      const { shrinkImage } = await import("../util.js"); photoState.fuel = await shrinkImage(f, 1400, 0.72);
      document.getElementById("fu-photo-box").innerHTML = `<img src="${photoState.fuel}" alt=""><span class="grow"><b>Račun fotografiran</b><br><span class="muted" style="font-size:13px">Dodirni za zamjenu</span></span><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden>`;
    });
  },
};

const sum = (a) => a.reduce((s, x) => s + x.amount, 0);
let cat = "sve";

function monthCols(ts) {
  const now = new Date(); const keys = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); keys.push([`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, MONTHS[d.getMonth()]]); }
  const vals = keys.map(([k]) => sum(ts.filter((t) => monthKey(t.date) === k))); const max = Math.max(1, ...vals);
  return `<div class="cols">${keys.map(([k, l], i) => `<div class="col"><b>${fmtNum(vals[i] / 1000, 1)}k</b><i style="height:${Math.max(3, vals[i] / max * 100)}%"></i><span>${l}</span></div>`).join("")}</div>`;
}

function renderAdmin(ctx) {
  const all = store.col("troskovi");
  const ts = all.filter((t) => cat === "sve" || t.cat === cat).sort((a, b) => b.date.localeCompare(a.date));
  const byCat = {}; all.forEach((t) => (byCat[t.cat] = (byCat[t.cat] || 0) + t.amount));
  const byV = {}; all.forEach((t) => (byV[t.vehicleId] = (byV[t.vehicleId] || 0) + t.amount));
  const topV = Object.entries(byV).sort((a, b) => b[1] - a[1]).slice(0, 6); const maxV = topV[0]?.[1] || 1;
  const maxC = Math.max(1, ...Object.values(byCat));
  const liters = sum(all.filter((t) => t.cat === "gorivo").map((t) => ({ amount: t.liters || 0 })));
  return `<div class="page-head"><div><h1 class="page-title">Troškovi</h1><p class="page-description">Ukupno ${fmtEur(sum(all))} u zadnjih 6 mjeseci · ${fmtNum(liters)} l goriva</p></div><button class="btn btn-primary" data-act="t-new">${icon("plus")} Novi trošak</button></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Po mjesecima</h3></div>${monthCols(all)}</div>
    <div class="card"><div class="card-head"><h3>Po vrsti</h3></div><div class="bars">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<div class="bar-row"><span class="sec">${CATS[c]}</span><div class="bar-track"><div class="bar-fill" style="width:${a / maxC * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("")}</div></div></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Najskuplja vozila</h3></div><div class="bars">${topV.map(([id, a]) => `<div class="bar-row"><a class="plate" href="#/vozilo/${id}">${esc(ctx.vehicleLabel(id))}</a><div class="bar-track"><div class="bar-fill alt" style="width:${a / maxV * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("")}</div></div><div></div></div>
  <div class="toolbar"><div class="chips">${[["sve", "Sve"], ...Object.entries(CATS)].map(([k, l]) => `<button class="chip ${cat === k ? "on" : ""}" data-act="t-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Datum</th><th>Vozilo</th><th>Vrsta</th><th>Opis</th><th>Račun</th><th class="numeric">Iznos</th></tr></thead><tbody>
  ${ts.slice(0, 40).map((t) => `<tr><td class="main">${fmtDate(t.date)}</td><td data-l="Vozilo"><span class="plate">${esc(ctx.vehicleLabel(t.vehicleId))}</span></td><td data-l="Vrsta">${CATS[t.cat]}</td><td data-l="Opis">${t.liters ? fmtNum(t.liters, 1) + " l" + (t.km ? " · " + fmtNum(t.km) + " km" : "") + (t.station ? " · " + esc(t.station) : "") : esc(t.note || "—")}</td><td data-l="Račun">${t.receipt || t.photo ? photoImg(t.receipt || t.photo) : '<span class="muted">—</span>'}</td><td class="numeric" data-l="Iznos">${fmtEur(t.amount)}</td></tr>`).join("")}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle(); if (!v) return `<div class="empty">Nemaš zaduženo vozilo.</div>`;
  const mine = store.col("troskovi").filter((t) => t.vehicleId === v.id && t.cat === "gorivo").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return `<div class="page-head"><div><h1 class="page-title">Točenje goriva</h1><p class="page-description"><span class="plate">${esc(v.plate)}</span> · ${esc(v.fuel)}</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)"><div class="field-grid">
    <div class="form-group"><label class="form-label" for="fu-l">Litara *</label><input class="input" id="fu-l" type="number" step="0.01" inputmode="decimal" placeholder="npr. 62,4"></div>
    <div class="form-group"><label class="form-label" for="fu-a">Iznos (€) *</label><input class="input" id="fu-a" type="number" step="0.01" inputmode="decimal" placeholder="npr. 98,50"></div>
    <div class="form-group"><label class="form-label" for="fu-km">Stanje brojila (km)</label><input class="input" id="fu-km" type="number" inputmode="numeric" value="${v.km}"></div>
    <div class="form-group"><label class="form-label" for="fu-st">Benzinska postaja</label><input class="input" id="fu-st" placeholder="npr. INA Jankomir" autocomplete="off"></div></div>
    <label class="photo-pick" id="fu-photo-box"><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden><span class="icon-tile">${icon("camera", "icon-md")}</span><span class="grow"><b>Fotografiraj račun</b><br><span class="muted" style="font-size:13px">Otvori kameru ili odaberi sliku</span></span></label>
    <button class="btn btn-primary btn-large btn-block" style="margin-top:16px" data-act="fuel-save">${icon("check")} Spremi točenje</button></div>
  <div class="card"><div class="card-head"><h3>Moja zadnja točenja</h3></div><div class="list">${mine.map((t) => `<div class="list-item">${t.receipt || t.photo ? photoImg(t.receipt || t.photo) : `<span class="thumb">${icon("fuel", "icon-md")}</span>`}<div class="grow"><div class="t">${fmtNum(t.liters, 1)} l · ${fmtEur(t.amount)}</div><div class="s">${fmtDate(t.date)}${t.km ? " · " + fmtNum(t.km) + " km" : ""}${t.station ? " · " + esc(t.station) : ""}</div></div></div>`).join("") || `<div class="empty">Još nema upisa.</div>`}</div></div>`;
}
