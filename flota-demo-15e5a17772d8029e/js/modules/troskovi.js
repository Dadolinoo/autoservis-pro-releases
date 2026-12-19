/* Troškovi i gorivo: ured vidi analizu, vozač upisuje točenje goriva s računom. */
import { esc, icon, fmtDate, fmtEur, fmtNum, fmtKm, iso, addDays, fromISO, todayISO, monthKey, MONTHS , photoImg, dataUrlBlob } from "../util.js";
import * as db from "../db.js";
import { store } from "../store.js";
import { formModal, toast, modal, FormError } from "../ui.js";
import { fmt2 } from "../racun.js";

export const CATS = { gorivo: "Gorivo", servis: "Servis", gume: "Gume", osiguranje: "Osiguranje", registracija: "Registracija", ostalo: "Ostalo", povrat: "Povrat" };
/** FLT-017: null ako je vrijednost valjan iznos u centima (najviše dvije decimale, najmanje 0,01), inače poruka. */
export function centsError(v, what = "Iznos") {
  const c = Math.abs(v) * 100;
  if (Math.abs(c - Math.round(c)) > 1e-7) return what + " može imati najviše dvije decimale (npr. 12,50).";
  if (Math.round(c) < 1) return what + " mora biti najmanje 0,01.";
  return null;
}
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
      fields: [{ name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), full: true }, { name: "cat", label: "Vrsta", type: "select", options: Object.entries(CATS) }, { name: "date", label: "Datum", type: "date", value: todayISO(), required: true }, { name: "amount", label: "Iznos (€)", type: "number", step: "0.01", inputmode: "decimal", required: true, full: true, help: "Iznos mora biti veći od 0. Kod vrste „Povrat” iznos se sprema kao negativan, a opis je obavezan." }, { name: "note", label: "Napomena / opis", full: true }],
      onSubmit(f) {
        // FLT-004 (Damirova odluka A): svi troškovi > 0; negativan iznos samo kao „Povrat” (samo administrator) uz obavezan opis
        const amt = Number(String(f.amount).replace(",", "."));
        if (!Number.isFinite(amt) || amt === 0) throw new FormError("Iznos mora biti broj različit od 0.");
        // FLT-017: iznos se provjerava u centima prije spremanja – najviše dvije decimale i najmanje 0,01 € (ništa se ne zaokružuje na 0,00)
        const cErr = centsError(amt, "Iznos"); if (cErr) throw new FormError(cErr);
        let amount = amt;
        if (f.cat === "povrat") { if (!String(f.note || "").trim()) throw new FormError("Povrat traži opis (npr. za što je novac vraćen)."); amount = -Math.abs(amt); }
        else if (amt < 0) throw new FormError("Iznos troška mora biti veći od 0. Negativan iznos unesi kao vrstu „Povrat” uz opis.");
        store.add("troskovi", { ...f, note: String(f.note || "").trim(), amount: Math.round(amount * 100) / 100 }); ctx.rerender(); toast("Trošak spremljen");
      },
    }));
    ctx.on("t-filter", (el) => { cat = el.dataset.v; ctx.rerender(); });
    ctx.on("fuel-save", async (btn) => {
      const v = ctx.myVehicle(); const g = (id) => document.getElementById(id);
      let cErr = "";
      const l = +String(g("fu-l").value).replace(",", "."), a = +String(g("fu-a").value).replace(",", "."), km = +g("fu-km").value;
      // FLT-004: litre i iznos moraju biti konačni brojevi veći od 0 (prije slanja fotografije i spremanja)
      // FLT-017: i litre i iznos – najviše dvije decimale i najmanje 0,01 (ništa se ne zaokružuje na 0)
      let bad = false; [["fu-l", l, "Litre"], ["fu-a", a, "Iznos"]].forEach(([id, val, nm]) => { const ok = Number.isFinite(val) && val > 0 && !centsError(val, nm); g(id).classList.toggle("invalid", !ok); if (!ok) { bad = true; if (Number.isFinite(val) && val > 0) cErr ||= centsError(val, nm); } });
      if (!Number.isFinite(km) || km < 0) { g("fu-km").classList.add("invalid"); bad = true; }
      if (bad) return toast(cErr || "Litre i iznos moraju biti veći od 0.");
      if (km && km < v.km) { g("fu-km").classList.add("invalid"); return toast("Stanje brojila je manje od zadnjeg poznatog (" + fmtNum(v.km) + " km)."); }
      btn.disabled = true;
      // račun ide u privatnu mapu tvrtke u oblaku; bez veze ostaje u zapisu dok se ne pošalje
      let receipt = null, photo = null;
      if (photoState.fuel) {
        // FLT-002 (iz fix/flt-019): već poslani račun (prethodni pokušaj kojem nije uspjelo spremanje na uređaj) koristi se ponovno – bez dvostrukog slanja
        if (photoState.fuelReceipt?.src === photoState.fuel) receipt = photoState.fuelReceipt.path;
        else {
          try { receipt = await db.uploadReceipt(store.meta.companyId, store.user.id, dataUrlBlob(photoState.fuel)); photoState.fuelReceipt = { src: photoState.fuel, path: receipt }; }
          catch (e) { console.warn("Račun nije poslan, spremam ga u zapis", e?.message || e); photo = photoState.fuel; }
        }
      }
      const station = g("fu-st").value.trim().slice(0, 80);
      // FLT-002: ako se unos ne može trajno spremiti na uređaj, obrazac i fotografija ostaju, gumb se ponovno uključuje i javlja se upozorenje
      try { store.add("troskovi", { vehicleId: v.id, driverId: store.user.id, date: datumTocenja(g("fu-d")), cat: "gorivo", liters: l, amount: a, km: km || v.km, station, receipt, photo, note: station, ...(g("fu-oib")?.value.trim() ? { oib: g("fu-oib").value.trim().slice(0, 11) } : {}) }); }
      catch (e) { btn.disabled = false; if (e?.localSave) return ctx.localSaveFailed(e); throw e; }
      if (km && km > v.km) store.update("vozila", v.id, { km });
      photoState.fuel = null; photoState.fuelReceipt = null; ctx.rerender(); toast("Točenje goriva spremljeno");
    });
    /* ---------- PER-137: Slikaj račun (OCR lokalno, ekran za potvrdu, ništa se ne sprema automatski) ---------- */
    ctx.on("racun-slikaj", () => document.getElementById("racun-ocr-kamera")?.click());
    ctx.on("racun-galerija", () => document.getElementById("racun-ocr-galerija")?.click());
    ctx.on("racun-ocr", async (el) => {
      const f = el.files?.[0]; el.value = ""; if (!f) return;
      await slikajRacun(ctx, f);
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
  // novi izgled Pregleda: stupci s osi iznosa (kao na prijedlogu); vrijednosti i dalje iz zapisa troškova
  const top = Math.max(1000, Math.ceil(max / 1000) * 1000); const ticks = [1, 0.8, 0.6, 0.4, 0.2, 0];
  return `<div class="mchart" role="img" aria-label="Troškovi po mjesecima: ${keys.map(([, l], i) => l + " " + fmtEur(vals[i])).join(", ")}"><div class="mchart-axis">${ticks.map((f) => `<span>${fmtNum(top * f)} €</span>`).join("")}</div><div class="cols mchart-cols">${keys.map(([k, l], i) => `<div class="col" title="${esc(l)}: ${fmtEur(vals[i])}"><i style="height:${Math.max(2, vals[i] / top * 100)}%"></i><span>${l}</span></div>`).join("")}</div></div>`;
}

function renderAdmin(ctx) {
  const all = store.col("troskovi");
  const ts = all.filter((t) => cat === "sve" || t.cat === cat).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const byCat = {}; all.forEach((t) => (byCat[t.cat] = (byCat[t.cat] || 0) + t.amount));
  const byV = {}; all.forEach((t) => (byV[t.vehicleId] = (byV[t.vehicleId] || 0) + t.amount));
  const topV = Object.entries(byV).sort((a, b) => b[1] - a[1]).slice(0, 6); const maxV = topV[0]?.[1] || 1;
  const maxC = Math.max(1, ...Object.values(byCat));
  const liters = sum(all.filter((t) => t.cat === "gorivo").map((t) => ({ amount: t.liters || 0 })));
  return `<div class="page-head"><div><h1 class="page-title">Troškovi</h1><p class="page-description">Ukupno ${fmtEur(sum(all))} u zadnjih 6 mjeseci · ${fmtNum(liters)} l goriva</p></div><button class="btn btn-primary" data-act="t-new">${icon("plus")} Novi trošak</button></div>
  <div class="toolbar troskovi-tabs" style="margin-bottom:14px"><div class="chips"><a class="chip on" href="#/troskovi">Troškovi</a>${ctx.canDo("potrosnja", "pregled") ? '<a class="chip" href="#/potrosnja-vozila">Potrošnja po vozilu</a>' : ""}<a class="chip" href="#/izvjestaj-mjesecni">Mjesečni izvještaj</a></div></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Po mjesecima</h3></div>${monthCols(all)}</div>
    <div class="card"><div class="card-head"><h3>Po vrsti</h3></div><div class="bars">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<div class="bar-row"><span class="sec">${CATS[c]}</span><div class="bar-track"><div class="bar-fill" style="width:${a / maxC * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("")}</div></div></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Najskuplja vozila</h3></div><div class="bars">${topV.map(([id, a]) => `<div class="bar-row"><a class="plate" href="#/vozilo/${id}">${esc(ctx.vehicleLabel(id))}</a><div class="bar-track"><div class="bar-fill alt" style="width:${a / maxV * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("")}</div></div><div></div></div>
  <div class="toolbar"><div class="chips">${[["sve", "Sve"], ...Object.entries(CATS)].map(([k, l]) => `<button class="chip ${cat === k ? "on" : ""}" data-act="t-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Datum</th><th>Vozilo</th><th>Vrsta</th><th>Opis</th><th>Račun</th><th class="numeric">Iznos</th></tr></thead><tbody>
  ${ts.slice(0, 40).map((t) => `<tr><td class="main">${fmtDate(t.date)}</td><td data-l="Vozilo"><span class="plate">${esc(ctx.vehicleLabel(t.vehicleId))}</span></td><td data-l="Vrsta">${CATS[t.cat]}</td><td data-l="Opis">${t.liters ? fmtNum(t.liters, 1) + " l" + (t.km ? " · " + fmtNum(t.km) + " km" : "") + (t.station ? " · " + esc(t.station) : "") : esc(t.note || "—")}</td><td data-l="Račun">${t.receipt || t.photo ? photoImg(t.receipt || t.photo) : '<span class="muted">—</span>'}</td><td class="numeric" data-l="Iznos">${fmtEur(t.amount)}</td></tr>`).join("")}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle(); if (!v) return `<div class="empty">Nemaš zaduženo vozilo.</div>`;
  const mine = store.col("troskovi").filter((t) => t.vehicleId === v.id && t.cat === "gorivo").sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 6);
  return `<div class="page-head"><div><h1 class="page-title">Točenje goriva</h1><p class="page-description"><span class="plate">${esc(v.plate)}</span> · ${esc(v.fuel)}</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)"><div class="field-grid">
    <div class="form-group"><label class="form-label" for="fu-l">Litara *</label><input class="input" id="fu-l" type="number" step="0.01" inputmode="decimal" placeholder="npr. 62,4"></div>
    <div class="form-group"><label class="form-label" for="fu-a">Iznos (€) *</label><input class="input" id="fu-a" type="number" step="0.01" inputmode="decimal" placeholder="npr. 98,50"></div>
    <div class="form-group"><label class="form-label" for="fu-km">Stanje brojila (km)</label><input class="input" id="fu-km" type="number" inputmode="numeric" value="${v.km}"></div>
    <div class="form-group"><label class="form-label" for="fu-d">Datum</label><input class="input" id="fu-d" type="date" value="${todayISO()}" max="${todayISO()}"></div>
    <div class="form-group"><label class="form-label" for="fu-oib">OIB izdavatelja (s računa)</label><input class="input" id="fu-oib" inputmode="numeric" maxlength="11" autocomplete="off"></div>
    <div class="form-group"><label class="form-label" for="fu-st">Benzinska postaja</label><input class="input" id="fu-st" placeholder="npr. INA Jankomir" autocomplete="off"></div></div>
    <div class="ocr-gumbi" style="display:flex;gap:8px;margin-bottom:8px"><button type="button" class="btn btn-secondary" style="flex:1" data-act="racun-slikaj">${icon("camera")} Slikaj račun</button><button type="button" class="btn btn-secondary" style="flex:1" data-act="racun-galerija">${icon("image-plus")} Iz galerije</button></div>
    <input type="file" accept="image/*" capture="environment" data-input="racun-ocr" id="racun-ocr-kamera" hidden><input type="file" accept="image/*" data-input="racun-ocr" id="racun-ocr-galerija" hidden>
    <label class="photo-pick" id="fu-photo-box"><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden><span class="icon-tile">${icon("camera", "icon-md")}</span><span class="grow"><b>Fotografiraj račun</b><br><span class="muted" style="font-size:13px">Otvori kameru ili odaberi sliku</span></span></label>
    <button class="btn btn-primary btn-large btn-block" style="margin-top:16px" data-act="fuel-save">${icon("check")} Spremi točenje</button></div>
  <div class="card"><div class="card-head"><h3>Moja zadnja točenja</h3></div><div class="list">${mine.map((t) => `<div class="list-item">${t.receipt || t.photo ? photoImg(t.receipt || t.photo) : `<span class="thumb">${icon("fuel", "icon-md")}</span>`}<div class="grow"><div class="t">${fmtNum(t.liters, 1)} l · ${fmtEur(t.amount)}</div><div class="s">${fmtDate(t.date)}${t.km ? " · " + fmtNum(t.km) + " km" : ""}${t.station ? " · " + esc(t.station) : ""}</div></div></div>`).join("") || `<div class="empty">Još nema upisa.</div>`}</div></div>`;
}

/* ---------- PER-137: Slikaj račun ---------- */
function datumTocenja(el) {
  const v = el?.value || "";
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= todayISO() ? v : todayISO();
}
const hrDatum = (iso) => { const [y, m, d] = String(iso).split("-"); return (+d) + ". " + (+m) + ". " + y + "."; };
const POLJA = [
  { k: "litre", id: "fu-l", label: "Litara", vrsta: "broj" },
  { k: "iznos", id: "fu-a", label: "Iznos (€)", vrsta: "broj" },
  { k: "datum", id: "fu-d", label: "Datum", vrsta: "datum" },
  { k: "postaja", id: "fu-st", label: "Benzinska postaja", vrsta: "tekst" },
  // PER-142 (Damir 17:05): cijena po litri i OIB s računa
  { k: "cijena", id: "fu-cj", label: "Cijena po litri (€/l)", vrsta: "broj", samoInfo: true },
  { k: "oib", id: "fu-oib", label: "OIB izdavatelja", vrsta: "tekst" },
];
const prikaz = (p, v) => (v === null || v === undefined || v === "" ? "" : p.vrsta === "broj" ? fmt2(v).replace(".", ",") : p.vrsta === "datum" ? hrDatum(v) : String(v));
const vrijednostPolja = (p) => { const el = document.getElementById(p.id); return el ? String(el.value || "").trim() : ""; };
/** Već upisano u obrascu. Zadani datum (danas) ne računa se kao upisan. */
function upisano(p) {
  const v = vrijednostPolja(p);
  if (p.vrsta === "datum" && v === todayISO()) return "";
  return v;
}
const norm = (p, v) => (p.vrsta === "broj" ? fmt2(+String(v).replace(",", ".")) : String(v));

async function slikajRacun(ctx, file) {
  const { shrinkImage } = await import("../util.js");
  // fotografija računa ostaje priložena kao i do sada (photoState.fuel → upload pri spremanju)
  let foto = null;
  try { foto = await shrinkImage(file, 1400, 0.72); } catch { /* nema pregleda */ }
  if (foto) {
    photoState.fuel = foto; photoState.fuelReceipt = null;
    const box = document.getElementById("fu-photo-box");
    if (box) box.innerHTML = '<img src="' + foto + '" alt=""><span class="grow"><b>Račun fotografiran</b><br><span class="muted" style="font-size:13px">Dodirni za zamjenu</span></span><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden>';
  }
  const ac = new AbortController();
  const m = modal({ title: "Čitam račun…", cls: "ocr-racun", body: '<p class="sec" id="ocr-stanje">Pripremam prepoznavanje na uređaju…</p><p class="muted" style="font-size:13px">Fotografija se obrađuje na ovom uređaju i ne šalje se nigdje.</p>',
    footer: '<button class="btn btn-secondary" data-close type="button">Odustani</button>', onClose: () => ac.abort() });
  let out;
  try {
    const { prepoznajRacun } = await import("../racunOcr.js");
    out = await prepoznajRacun(file, { signal: ac.signal, onStatus: (st) => { const e = document.getElementById("ocr-stanje"); if (e && st.prolaz) e.textContent = "Čitam račun (prolaz " + st.prolaz + "/" + st.ukupno + ")…"; } });
  } catch (e) {
    m.close();
    if (e?.name !== "OdustaoError") toast("Račun nije moguće pročitati. Upiši podatke ručno; fotografija je priložena.");
    return;
  }
  if (ac.signal.aborted) return;
  m.close();
  potvrdaRacuna(ctx, out);
}

function potvrdaRacuna(ctx, out) {
  const r = out.rez;
  const red = (p) => {
    const v = r[p.k];
    const ima = v !== null && v !== undefined;
    const staro = upisano(p);
    const sukob = ima && !!staro && norm(p, v) !== norm(p, staro);
    const val = !ima ? "" : p.vrsta === "broj" ? fmt2(v) : v;
    const nap = !ima ? ' <span class="muted">(nije pronađeno – upiši ručno)</span>' : r.sigurno?.[p.k] === false ? ' <span class="muted">(provjeri)</span>' : "";
    const tip = p.vrsta === "datum" ? 'type="date"' : p.vrsta === "broj" ? 'type="number" step="0.01" inputmode="decimal"' : 'type="text"';
    return '<div class="form-group ocr-red" data-k="' + p.k + '"><label class="form-label" for="ocr-' + p.k + '">' + p.label + nap + '</label>' +
      '<input class="input" id="ocr-' + p.k + '" ' + tip + ' value="' + esc(val) + '"' + (p.samoInfo ? ' readonly title="Izračunato: iznos / litre"' : "") + '>' +
      (sukob ? '<label class="ocr-prepisi" style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:13px"><input type="checkbox" data-prepisi="' + p.k + '"> <span>Prepiši upisano (u obrascu je: <b>' + esc(prikaz(p, p.vrsta === "broj" ? +String(staro).replace(",", ".") : staro)) + "</b>)</span></label>" : "") + "</div>";
  };
  if ((r.cijena === null || r.cijena === undefined) && r.iznos && r.litre) { r.cijena = Math.round((r.iznos / r.litre) * 1000) / 1000; r.sigurno = { ...(r.sigurno || {}), cijena: false }; }
  const naslo = POLJA.filter((p) => r[p.k] !== null && r[p.k] !== undefined).length;
  const mm = modal({ title: "Provjeri podatke s računa", cls: "ocr-racun ocr-potvrda",
    body: '<p class="sec" style="margin:0 0 12px">' + (naslo ? "Prepoznato s fotografije. Provjeri i po potrebi ispravi." : "S računa nisam uspio pročitati podatke. Upiši ih ručno.") + " Ništa se ne sprema dok ne dodirneš „Spremi točenje”.</p>" + POLJA.map(red).join("") + (r.oib ? '<p class="muted" style="font-size:13px">OIB na računu: ' + esc(r.oib) + "</p>" : ""),
    footer: '<button class="btn btn-secondary" data-close type="button">Odustani</button><button class="btn btn-primary" data-ocr-upisi type="button">Upiši u obrazac</button>' });
  mm.el.querySelector("[data-ocr-upisi]").addEventListener("click", () => {
    let n = 0;
    for (const p of POLJA) {
      const inp = mm.el.querySelector("#ocr-" + p.k); const v = String(inp?.value || "").trim();
      if (!v) continue;
      const cb = mm.el.querySelector('[data-prepisi="' + p.k + '"]');
      if (cb && !cb.checked) continue; // upisano se ne prepisuje bez „Prepiši”
      if (p.samoInfo) continue; // cijena po litri je samo za provjeru (iznos / litre)
      const el = document.getElementById(p.id); if (!el) continue;
      if (p.vrsta === "broj") { const x = +v.replace(",", "."); if (!Number.isFinite(x)) continue; el.value = fmt2(x); }
      else if (p.vrsta === "datum") { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) continue; el.value = v; }
      else el.value = v.slice(0, 80);
      el.classList.remove("invalid"); n++;
    }
    mm.close();
    toast(n ? "Podaci s računa upisani u obrazac. Provjeri i spremi točenje." : "Ništa nije upisano.");
  });
}
