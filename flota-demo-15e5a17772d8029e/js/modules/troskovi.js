/* Troškovi i gorivo: ured vidi analizu, vozač upisuje točenje goriva s računom. */
import { esc, icon, fmtDate, fmtEur, fmtNum, fmtKm, iso, addDays, fromISO, todayISO, monthKey, MONTHS, photoImg, dataUrlBlob, plateHtml , matchHr, searchFieldHtml, costSearchText } from "../util.js";
import * as db from "../db.js";
import { store } from "../store.js";
import { formModal, toast, modal, FormError } from "../ui.js";
import { showSaveFeedback } from "../animacije.js";
import { fmt2, fmt3, tankCapacityFor, hasExactTankCapacity, provjeriTocenje } from "../racun.js";
import { SUPPORTED_CURRENCIES, applyExpenseCurrency, amountEurOf, fmtMoney, currencyForVehicleChange, currencyForSave, defaultCurrencyForRecord, refreshEstimatedRecords } from "../valute.js";

/** V1 (Claude #3#7872455874): valuta prati odabrano vozilo dok je korisnik sam ne promijeni; kod uređivanja ostaje valuta zapisa (stari zapis bez valute = EUR). */
function currencyBinding(ctx, existing = null) {
  const st = { manual: false };
  return {
    st,
    onChange(name, el, form) {
      if (name === "currency") { st.manual = true; return; }
      if (name !== "vehicleId") return;
      const sel = form.querySelector('[name="currency"]'); if (!sel) return;
      sel.value = currencyForVehicleChange({ existing, manual: st.manual, current: sel.value, vehicleCurrency: ctx.defaultCurrency(el.value) });
    },
    saveCurrency(f) { return currencyForSave({ existing, manual: st.manual, chosen: f.currency, vehicleCurrency: ctx.defaultCurrency(f.vehicleId) }); },
  };
}
/** V2: zapisi s oznakom „procjena” preračunaju se kad stigne stvarni NBS tečaj. */
export async function refreshPendingRates(fetchImpl) {
  try { for (const r of await refreshEstimatedRecords(store.raw("troskovi"), fetchImpl ? { fetchImpl } : {})) store.update("troskovi", r.id, r); } catch (e) { console.warn("NBS tečaj nije osvježen", e?.message || e); }
}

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
    const by = {}; ts.forEach((t) => (by[t.cat] = (by[t.cat] || 0) + amountEurOf(t)));
    const max = Math.max(1, ...Object.values(by));
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Troškovi (6 mjeseci)</h3><b>${fmtEur(sum(ts))}</b></div><div class="bars">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<div class="bar-row"><span class="sec">${CATS[c]}</span><div class="bar-track"><div class="bar-fill" style="width:${a / max * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("") || `<div class="empty">Nema troškova.</div>`}</div></div>` }];
  },

  init(ctx) {
    const openExpenseModal = (existing = null) => {
      const v0 = existing ? ctx.vehicle(existing.vehicleId) : ctx.vehicles()[0];
      const defCur = existing ? defaultCurrencyForRecord(existing) : ctx.defaultCurrency(v0?.id);
      const cb = currencyBinding(ctx, existing);
      formModal({
        onChange: cb.onChange,
        title: existing ? "Uredi trošak" : "Novi trošak", submitLabel: existing ? "Spremi izmjene" : "Spremi trošak",
        fields: [
          { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: existing?.vehicleId || v0?.id, full: true },
          { name: "cat", label: "Vrsta", type: "select", options: Object.entries(CATS), value: existing?.cat || "gorivo" },
          { name: "date", label: "Datum", type: "date", value: existing?.date || todayISO(), required: true },
          { name: "amount", label: "Iznos", type: "number", step: "0.01", inputmode: "decimal", value: existing ? Math.abs(existing.amount) : "", required: true, help: "Iznos mora biti veći od 0. Kod vrste „Povrat” iznos se sprema kao negativan, a opis je obavezan." },
          { name: "currency", label: "Valuta", type: "select", options: SUPPORTED_CURRENCIES, value: defCur },
          { name: "note", label: "Napomena / opis", value: existing?.note || "", full: true },
        ],
        onSubmit(f) {
          // FLT-004 (Damirova odluka A): svi troškovi > 0; negativan iznos samo kao „Povrat” (samo administrator) uz obavezan opis
          const amt = Number(String(f.amount).replace(",", "."));
          if (!Number.isFinite(amt) || amt === 0) throw new FormError("Iznos mora biti broj različit od 0.");
          // FLT-017: iznos se provjerava u centima prije spremanja – najviše dvije decimale i najmanje 0,01 (ništa se ne zaokružuje na 0,00)
          const cErr = centsError(amt, "Iznos"); if (cErr) throw new FormError(cErr);
          let amount = amt;
          if (f.cat === "povrat") { if (!String(f.note || "").trim()) throw new FormError("Povrat traži opis (npr. za što je novac vraćen)."); amount = -Math.abs(amt); }
          else if (amt < 0) throw new FormError("Iznos troška mora biti veći od 0. Negativan iznos unesi kao vrstu „Povrat” uz opis.");
          const v = ctx.vehicle(f.vehicleId);
          const rec = applyExpenseCurrency({ ...(existing || {}), ...f, currency: cb.saveCurrency(f), note: String(f.note || "").trim(), amount: Math.round(amount * 100) / 100 }, { branch: v ? ctx.branchOf(v.branchId) : null });
          if (existing) store.update("troskovi", existing.id, rec);
          else store.add("troskovi", rec);
          ctx.rerender(); toast(existing ? "Trošak ažuriran" : "Trošak spremljen"); refreshPendingRates();
        },
      });
    };
    ctx.on("t-new", () => openExpenseModal(null));
    ctx.on("t-edit", (el) => { const ex = store.find("troskovi", el.dataset.id); if (ex) openExpenseModal(ex); });
    ctx.on("t-fuel-new", () => { const cb = currencyBinding(ctx, null); return formModal({
      onChange: cb.onChange,
      title: "Novo točenje", submitLabel: "Spremi točenje",
      fields: [
        { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), full: true },
        { name: "date", label: "Datum", type: "date", value: todayISO(), required: true },
        { name: "liters", label: "Litre (l)", type: "number", step: "0.01", inputmode: "decimal", required: true, placeholder: "npr. 46.20" },
        { name: "amount", label: "Iznos", type: "number", step: "0.01", inputmode: "decimal", required: true, placeholder: "npr. 71.80" },
        { name: "currency", label: "Valuta", type: "select", options: SUPPORTED_CURRENCIES, value: ctx.defaultCurrency(ctx.vehicles()[0]?.id) },
        { name: "km", label: "Stanje brojila (km)", type: "number", inputmode: "numeric", required: true, placeholder: "npr. 142500" },
        { name: "fuelType", label: "Vrsta goriva", placeholder: "npr. Eurodiesel" },
        { name: "station", label: "Postaja", placeholder: "npr. INA Jankomir" },
        { name: "note", label: "Napomena", full: true },
      ],
      onSubmit(f) {
        const v = ctx.vehicle(f.vehicleId);
        const l = Number(String(f.liters).replace(",", "."));
        const amt = Number(String(f.amount).replace(",", "."));
        const km = Math.round(Number(String(f.km).replace(/\D/g, "")));
        if (!Number.isFinite(l) || l <= 0) throw new FormError("Litre moraju biti veće od 0.");
        const lErr = centsError(l, "Litre"); if (lErr) throw new FormError(lErr);
        if (!Number.isFinite(amt) || amt <= 0) throw new FormError("Iznos mora biti veći od 0.");
        const cErr = centsError(amt, "Iznos"); if (cErr) throw new FormError(cErr);
        const check = provjeriTocenje({
          litre: l, iznos: amt, km, lastKm: v?.km || 0,
          olderReceipt: !!f.date && f.date < todayISO(), // Krug 3: naknadni unos starijeg računa u uredu
          tankCapacity: tankCapacityFor(v), tankEstimated: !hasExactTankCapacity(v),
        });
        if (!check.ok) throw new FormError(check.errors[0].text);
        const liters = Math.round(l * 100) / 100;
        const amount = Math.round(amt * 100) / 100;
        const fuelType = String(f.fuelType || "").trim().slice(0, 40);
        const station = String(f.station || "").trim().slice(0, 80);
        store.add("troskovi", applyExpenseCurrency({
          vehicleId: f.vehicleId,
          driverId: v?.driverId || store.user.id,
          date: f.date || todayISO(),
          cat: "gorivo",
          liters,
          amount,
          currency: cb.saveCurrency(f),
          km,
          ...(fuelType ? { fuelType } : {}),
          ...(station ? { station } : {}),
          note: String(f.note || "").trim(),
        }, { branch: v ? ctx.branchOf(v.branchId) : null }));
        if (v && km > v.km && !store.kmLocked(v.id)) store.update("vozila", v.id, { km });
        ctx.rerender();
        const tankWarn = check.warnings.find((w) => w.code === "tankExceeded");
        const olderWarn = check.warnings.find((w) => w.code === "kmLowerOlder");
        toast(tankWarn ? "Točenje spremljeno (upozorenje: prelazi procijenjeni spremnik)" : olderWarn ? "Stariji račun spremljen uz upozorenje: manje km od trenutnog stanja, km vozila nije mijenjan" : "Točenje spremljeno");
        showSaveFeedback({ offline: navigator.onLine === false, label: "Točenje spremljeno", sub: fmtNum(liters, 1) + " l" });
        refreshPendingRates();
      },
    }); });
    ctx.on("t-filter", (el) => { cat = el.dataset.v; ctx.rerender(); });
    ctx.on("t-search", (el) => { tQ = el.value; ctx.rerender(); });
    ctx.on("t-search-clr", () => { tQ = ""; ctx.rerender(); });
    ctx.on("fuel-pay", (el) => {
      fuelUi.payment = el.dataset.pay || "Kartica firme";
      document.querySelectorAll("[data-act=fuel-pay]").forEach((b) => b.classList.toggle("on", b.dataset.pay === fuelUi.payment));
    });
    ctx.on("fuel-live", () => updateFuelChecks(ctx));
    ctx.on("fuel-save", async (btn) => {
      const v = ctx.myVehicle(); const g = (id) => document.getElementById(id);
      if (!v) return;
      let cErr = "";
      const l = +String(g("fu-l")?.value || "").replace(",", ".");
      const a = +String(g("fu-a")?.value || "").replace(",", ".");
      const priceRaw = String(g("fu-cj")?.value || "").replace(",", ".").trim();
      const price = priceRaw ? +priceRaw : null;
      const km = Math.round(+String(g("fu-km")?.value || "").replace(/\D/g, ""));
      const receiptNo = String(g("fu-rno")?.value || "").trim().slice(0, 60);
      const fuelType = String(g("fu-gorivo")?.value || "").trim().slice(0, 40);
      const time = String(g("fu-time")?.value || "").trim().slice(0, 8);
      // FLT-004 & FLT-017: litre i iznos moraju biti konačni brojevi > 0, najviše 2 decimale
      let bad = false;
      [["fu-l", l, "Litre"], ["fu-a", a, "Iznos"]].forEach(([id, val, nm]) => {
        const ok = Number.isFinite(val) && val > 0 && !centsError(val, nm);
        g(id)?.classList.toggle("invalid", !ok);
        if (!ok) { bad = true; if (Number.isFinite(val) && val > 0) cErr ||= centsError(val, nm); }
      });
      if (bad) return toast(cErr || "Litre i iznos moraju biti veći od 0.");

      const existingReceipts = store.col("troskovi")
        .filter((t) => t.vehicleId === v.id && t.cat === "gorivo" && t.receiptNo)
        .map((t) => t.receiptNo);
      const check = provjeriTocenje({
        litre: l, cijena: price, iznos: a, km, lastKm: v.km || 0,
        tankCapacity: tankCapacityFor(v), tankEstimated: !hasExactTankCapacity(v), receiptNo, existingReceipts,
      });
      updateFuelChecks(ctx);
      if (!check.ok) {
        const first = check.errors[0];
        if (first.code === "kmRequired" || first.code === "kmLower") g("fu-km")?.classList.add("invalid");
        if (first.code === "tankExceeded") g("fu-l")?.classList.add("invalid");
        if (first.code === "duplicateReceipt") g("fu-rno")?.classList.add("invalid");
        return toast(first.text);
      }

      btn.disabled = true;
      let receipt = null, photo = null;
      if (photoState.fuel) {
        if (photoState.fuelReceipt?.src === photoState.fuel) receipt = photoState.fuelReceipt.path;
        else {
          try { receipt = await db.uploadReceipt(store.meta.companyId, store.user.id, dataUrlBlob(photoState.fuel)); photoState.fuelReceipt = { src: photoState.fuel, path: receipt }; }
          catch (e) { console.warn("Račun nije poslan, spremam ga u zapis", e?.message || e); photo = photoState.fuel; }
        }
      }
      const station = String(g("fu-st")?.value || "").trim().slice(0, 80);
      const openTrip = store.col("nalozi").find((n) => n.driverId === store.user.id && n.status === "otvoren");
      try {
        store.add("troskovi", applyExpenseCurrency({
          vehicleId: v.id,
          driverId: store.user.id,
          date: datumTocenja(g("fu-d")),
          ...(time ? { time } : {}),
          cat: "gorivo",
          liters: l,
          amount: a,
          currency: ctx.defaultCurrency(v.id),
          ...(price && Number.isFinite(price) ? { pricePerLiter: Math.round(price * 1000) / 1000 } : {}),
          ...(fuelType ? { fuelType } : {}),
          km,
          station,
          ...(receiptNo ? { receiptNo } : {}),
          payment: fuelUi.payment || "Kartica firme",
          ...(openTrip ? { tripId: openTrip.id, tripNo: openTrip.no } : {}),
          receipt,
          photo,
          note: station,
          ...(g("fu-oib")?.value.trim() ? { oib: g("fu-oib").value.trim().slice(0, 11) } : {}),
        }, { branch: ctx.branchOf(v.branchId) }));
      } catch (e) { btn.disabled = false; if (e?.localSave) return ctx.localSaveFailed(e); throw e; }
      if (km && km > v.km) store.update("vozila", v.id, { km });
      photoState.fuel = null; photoState.fuelReceipt = null;
      fuelUi.ocrFields.clear(); fuelUi.missingFields.clear(); fuelUi.ocrSummary = null;
      ctx.rerender();
      const isOff = navigator.onLine === false;
      toast(check.warnings.length ? "Točenje spremljeno (uz upozorenje na iznos)" : "Točenje goriva spremljeno");
      showSaveFeedback({ offline: isOff, label: "Točenje spremljeno", sub: isOff ? "Poslat će se kad se vrati veza" : fmtNum(l, 1) + " l" });
    });
    /* ---------- PER-137 + Korak 4: Slikaj račun (OCR lokalno, ekran za potvrdu, ✦ s računa) ---------- */
    ctx.on("racun-slikaj", () => document.getElementById("racun-ocr-kamera")?.click());
    ctx.on("racun-galerija", () => document.getElementById("racun-ocr-galerija")?.click());
    ctx.on("racun-ocr", async (el) => {
      const f = el.files?.[0]; el.value = ""; if (!f) return;
      await slikajRacun(ctx, f);
    });
    ctx.on("fuel-photo", async (el) => {
      const f = el.files[0]; if (!f) return;
      const { shrinkImage } = await import("../util.js"); photoState.fuel = await shrinkImage(f, 1400, 0.72);
      const box = document.getElementById("fu-photo-box");
      if (box) box.innerHTML = `<img src="${photoState.fuel}" alt=""><span class="grow"><b>Račun fotografiran</b><br><span class="muted" style="font-size:13px">Dodirni za zamjenu</span></span><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden>`;
    });
  },
};

const fuelUi = { payment: "Kartica firme", ocrFields: new Set(), missingFields: new Set(), ocrSummary: null };
const PAYMENTS = ["Kartica firme", "Gotovina", "Privatno"];

const sum = (a) => a.reduce((s, x) => s + amountEurOf(x), 0);
let cat = "sve";
let tQ = "";

function monthCols(ts) {
  const now = new Date(); const keys = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); keys.push([`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, MONTHS[d.getMonth()]]); }
  const vals = keys.map(([k]) => sum(ts.filter((t) => monthKey(t.date) === k))); const max = Math.max(1, ...vals);
  // novi izgled Pregleda: stupci s osi iznosa (kao na prijedlogu); vrijednosti i dalje iz zapisa troškova
  const top = Math.max(1000, Math.ceil(max / 1000) * 1000); const ticks = [1, 0.8, 0.6, 0.4, 0.2, 0];
  return `<div class="mchart" role="img" aria-label="Troškovi po mjesecima: ${keys.map(([, l], i) => l + " " + fmtEur(vals[i])).join(", ")}"><div class="mchart-axis">${ticks.map((f) => `<span>${fmtNum(top * f)} €</span>`).join("")}</div><div class="cols mchart-cols">${keys.map(([k, l], i) => `<div class="col" title="${esc(l)}: ${fmtEur(vals[i])}"><i style="height:${Math.max(2, vals[i] / top * 100)}%"></i><span>${l}</span></div>`).join("")}</div></div>`;
}

function renderAdmin(ctx, focusId = "") {
  const canCosts = !store.isVoditelj && ctx.canDo("troskovi", "pregled");
  const all = canCosts ? store.col("troskovi") : [];
  const ts = all.filter((t) => (cat === "sve" || t.cat === cat) && matchHr(costSearchText(t, { vehicleLabel: ctx.vehicleLabel(t.vehicleId), catLabel: CATS[t.cat] || t.cat || "", driverName: ctx.userName(t.driverId) }), tQ)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const byCat = {}; all.forEach((t) => (byCat[t.cat] = (byCat[t.cat] || 0) + amountEurOf(t)));
  const byV = {}; all.forEach((t) => (byV[t.vehicleId] = (byV[t.vehicleId] || 0) + amountEurOf(t)));
  const topV = Object.entries(byV).sort((a, b) => b[1] - a[1]).slice(0, 6); const maxV = topV[0]?.[1] || 1;
  const maxC = Math.max(1, ...Object.values(byCat));
  const liters = sum(all.filter((t) => t.cat === "gorivo").map((t) => ({ amount: t.liters || 0 })));
  return `<div class="page-head"><div><h1 class="page-title">Troškovi</h1><p class="page-description">${canCosts ? `Ukupno ${fmtEur(sum(all))} u zadnjih 6 mjeseci · ${fmtNum(liters)} l goriva` : "Iznosi troškova nisu vidljivi za ovu ulogu."}</p></div><button class="btn btn-primary" data-act="t-new">${icon("plus")} Novi trošak</button></div>
  <div class="toolbar troskovi-tabs" style="margin-bottom:14px"><div class="chips"><a class="chip on" href="#/troskovi">Troškovi</a>${ctx.canDo("potrosnja", "pregled") ? '<a class="chip" href="#/potrosnja-vozila">Potrošnja po vozilu</a>' : ""}<a class="chip" href="#/izvjestaj-mjesecni">Mjesečni izvještaj</a></div></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Po mjesecima</h3></div>${monthCols(all)}</div>
    <div class="card"><div class="card-head"><h3>Po vrsti</h3></div><div class="bars">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<div class="bar-row"><span class="sec">${CATS[c]}</span><div class="bar-track"><div class="bar-fill" style="width:${a / maxC * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("")}</div></div></div>
  <div class="grid-2" style="margin-bottom:var(--card-gap)"><div class="card"><div class="card-head"><h3>Najskuplja vozila</h3></div><div class="bars">${topV.map(([id, a]) => `<div class="bar-row"><a class="plate" href="#/vozilo/${id}">${esc(ctx.vehicleLabel(id))}</a><div class="bar-track"><div class="bar-fill alt" style="width:${a / maxV * 100}%"></div></div><span class="right">${fmtEur(a)}</span></div>`).join("")}</div></div><div></div></div>
  <div class="toolbar f2-toolbar-search">${searchFieldHtml({ input: "t-search", clear: "t-search-clr", value: tQ, placeholder: "Pretraži tablicu, postaju, karticu, dobavljača, račun ili napomenu…", aria: "Pretraga goriva i troškova" })}<div class="chips">${[["sve", "Sve"], ...Object.entries(CATS)].map(([k, l]) => `<button class="chip ${cat === k ? "on" : ""}" data-act="t-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Datum</th><th>Vozilo</th><th>Vrsta</th><th>Opis</th><th>Račun</th><th class="numeric">Iznos</th></tr></thead><tbody>
  ${(() => { const sl = ts.slice(0, 40); if (canCosts && focusId && !sl.some((x) => x.id === focusId)) { const h = all.find((x) => x.id === focusId); if (h) sl.unshift(h); } return sl; })().map((t) => {
    const cur = t.currency || "EUR";
    const eur = amountEurOf(t);
    const amtHtml = cur !== "EUR"
      ? `${fmtMoney(t.amount, cur)}<div class="s">${fmtEur(eur)}${(t.exchange_rate_fallback || t.rate_estimated) ? ` · <span title="${esc(t.exchange_rate_note || "Korišten raniji NBS tečaj")}">${t.rate_estimated ? "procjena" : "NBS " + esc(t.exchange_rate_date || "")}</span>` : ""}</div>`
      : fmtEur(eur);
    return `<tr class="clickable${t.id === focusId ? " row-selected f2-focus-hit" : ""}" data-act="t-edit" data-id="${esc(t.id)}" data-focus-id="${esc(t.id)}"><td class="main">${fmtDate(t.date)}</td><td data-l="Vozilo"><span class="plate">${esc(ctx.vehicleLabel(t.vehicleId))}</span></td><td data-l="Vrsta">${CATS[t.cat]}</td><td data-l="Opis">${t.liters ? fmtNum(t.liters, 1) + " l" + (t.km ? " · " + fmtNum(t.km) + " km" : "") + (t.station ? " · " + esc(t.station) : "") : esc(t.note || "—")}</td><td data-l="Račun">${t.receipt || t.photo ? photoImg(t.receipt || t.photo) : '<span class="muted">—</span>'}</td><td class="numeric" data-l="Iznos">${amtHtml}</td></tr>`;
  }).join("")}</tbody></table></div></div>`;
}


function updateFuelChecks(ctx) {
  const v = ctx.myVehicle(); if (!v) return;
  const g = (id) => document.getElementById(id);
  const kmEl = g("fu-km");
  const kmVal = Math.round(+String(kmEl?.value || "").replace(/\D/g, ""));
  const kmHint = g("fu-km-delta");
  if (kmHint) {
    if (!kmEl?.value) { kmHint.className = "pn-dist muted"; kmHint.textContent = "Obavezno"; }
    else if (kmVal < (v.km || 0)) { kmHint.className = "pn-dist bad"; kmHint.textContent = `${fmtNum(kmVal - (v.km || 0))} km · Manje od zadnjeg`; }
    else {
      const dk = kmVal - (v.km || 0);
      const l = +String(g("fu-l")?.value || "").replace(",", ".");
      const cons = dk > 15 && l > 0 ? ` · ${fmtNum((l / dk) * 100, 1)} l/100` : "";
      kmHint.className = "pn-dist ok";
      kmHint.textContent = `+${fmtNum(dk)} km ✓${cons}`;
    }
  }
  const box = g("fu-checks");
  if (!box) return;
  const l = +String(g("fu-l")?.value || "").replace(",", ".");
  const a = +String(g("fu-a")?.value || "").replace(",", ".");
  const cRaw = String(g("fu-cj")?.value || "").replace(",", ".").trim();
  const c = cRaw ? +cRaw : null;
  const rno = String(g("fu-rno")?.value || "").trim();
  if (!l && !a && !rno) { box.innerHTML = ""; return; }
  const existingReceipts = store.col("troskovi")
    .filter((t) => t.vehicleId === v.id && t.cat === "gorivo" && t.receiptNo)
    .map((t) => t.receiptNo);
  const res = provjeriTocenje({
    litre: l || 1, cijena: c, iznos: a || 1, km: kmVal || (v.km || 1), lastKm: v.km || 0,
    tankCapacity: tankCapacityFor(v), tankEstimated: !hasExactTankCapacity(v), receiptNo: rno, existingReceipts,
  });
  const msgs = [
    ...res.errors.filter((e) => ["tankExceeded", "duplicateReceipt", "kmLower"].includes(e.code)).map((e) => `<div class="fu-alert bad">${icon("triangle-alert", "icon-sm")} <span>${esc(e.text)}</span></div>`),
    ...res.warnings.map((w) => `<div class="fu-alert warn">${icon("info", "icon-sm")} <span>${esc(w.text)}</span></div>`),
  ];
  box.innerHTML = msgs.join("");
}

function renderDriver(ctx) {
  const v = ctx.myVehicle();
  if (!v) return `<div class="drv-home"><div class="flt-card"><h3>Nemaš zaduženo vozilo</h3><p class="muted">Obrati se administratoru.</p></div></div>`;
  const mine = store.col("troskovi")
    .filter((t) => t.vehicleId === v.id && t.cat === "gorivo" && (!t.driverId || t.driverId === store.user.id))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 6);
  const openTrip = store.col("nalozi").find((n) => n.driverId === store.user.id && n.status === "otvoren");
  const off = typeof navigator !== "undefined" && navigator.onLine === false;
  const fCls = (k) => fuelUi.ocrFields.has(k) ? "ocr-field ai" : fuelUi.missingFields.has(k) ? "ocr-field miss" : "ocr-field";
  const aiTag = (k) => fuelUi.ocrFields.has(k) ? '<span class="ocr-ai-tag">✦ s računa</span>' : fuelUi.missingFields.has(k) ? '<span class="ocr-miss-tag">Upiši ručno</span>' : "";

  return `<div class="drv-subpage">
    <div class="drv-subhead">
      <a class="drv-back-btn" href="#/vozac-pocetna" aria-label="Natrag">${icon("arrow-left", "icon-md")}</a>
      <h1 class="drv-subtitle">Točenje</h1>
      ${plateHtml(v.plate, v, { sm: true })}
    </div>

    ${openTrip ? `<div class="fu-trip-pill">${icon("route", "icon-sm")} Vezano uz otvoreni nalog <b>${esc(openTrip.no)}</b> (${esc(openTrip.route)})</div>` : ""}

    <div class="flt-card">
      <div class="flt-card-h"><span>Račun (OCR na mobitelu)</span></div>
      <div id="fu-rc-summary" class="fu-rc-summary" style="${fuelUi.ocrSummary || photoState.fuel ? "" : "display:none"}">
        ${photoState.fuel ? `<img class="fu-rc-thumb" src="${photoState.fuel}" alt="Račun">` : `<div class="fu-rc-thumb ph">${icon("receipt", "icon-md")}</div>`}
        <div class="grow">
          <b id="fu-rc-station">${esc(fuelUi.ocrSummary?.postaja || "Račun priložen")}</b>
          <div id="fu-rc-meta" class="muted" style="font-size:12px">${esc([fuelUi.ocrSummary?.brojRacuna ? "Račun " + fuelUi.ocrSummary.brojRacuna : "", fuelUi.ocrSummary?.datum ? fmtDate(fuelUi.ocrSummary.datum) : "", fuelUi.ocrSummary?.vrijeme || ""].filter(Boolean).join(" · ") || "Slika ostaje na uređaju do spremanja")}</div>
          ${fuelUi.ocrSummary ? '<span class="fu-rc-ok">✓ Pročitano s računa</span>' : ""}
        </div>
      </div>
      <div class="ocr-gumbi" style="display:flex;gap:8px;margin-bottom:8px">
        <button type="button" class="btn btn-secondary" style="flex:1" data-act="racun-slikaj">${icon("camera", "icon-sm")} Slikaj račun</button>
        <button type="button" class="btn btn-secondary" style="flex:1" data-act="racun-galerija">${icon("image-plus", "icon-sm")} Iz galerije</button>
      </div>
      <input type="file" accept="image/*" capture="environment" data-input="racun-ocr" id="racun-ocr-kamera" hidden>
      <input type="file" accept="image/*" data-input="racun-ocr" id="racun-ocr-galerija" hidden>
      <label class="photo-pick" id="fu-photo-box" style="margin-top:4px"><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden><span class="icon-tile">${icon("camera", "icon-sm")}</span><span class="grow"><b>${photoState.fuel ? "Račun fotografiran" : "Dodaj fotografiju bez OCR-a"}</b><br><span class="muted" style="font-size:12px">${photoState.fuel ? "Dodirni za zamjenu" : "Samo priloži sliku računa"}</span></span></label>
    </div>

    <div class="flt-card">
      <div class="flt-card-h"><span>Provjeri podatke</span></div>
      <div class="fu-grid-2">
        <div class="${fCls("litre")}" data-ocr-wrap="litre">
          <div class="ocr-field-head"><label class="form-label" for="fu-l">Litre *</label>${aiTag("litre")}</div>
          <input class="input" id="fu-l" type="number" step="0.01" inputmode="decimal" placeholder="npr. 46,20" data-input="fuel-live">
        </div>
        <div class="${fCls("iznos")}" data-ocr-wrap="iznos">
          <div class="ocr-field-head"><label class="form-label" for="fu-a">Iznos (€) *</label>${aiTag("iznos")}</div>
          <input class="input" id="fu-a" type="number" step="0.01" inputmode="decimal" placeholder="npr. 71,80" data-input="fuel-live">
        </div>
        <div class="${fCls("cijena")}" data-ocr-wrap="cijena">
          <div class="ocr-field-head"><label class="form-label" for="fu-cj">Cijena po litri (€)</label>${aiTag("cijena")}</div>
          <input class="input" id="fu-cj" type="number" step="0.001" inputmode="decimal" placeholder="npr. 1,554" data-input="fuel-live">
        </div>
        <div class="${fCls("gorivo")}" data-ocr-wrap="gorivo">
          <div class="ocr-field-head"><label class="form-label" for="fu-gorivo">Gorivo</label>${aiTag("gorivo")}</div>
          <input class="input" id="fu-gorivo" placeholder="npr. ${esc(v.fuel || "Eurodiesel")}" autocomplete="off">
        </div>
      </div>

      <div class="fu-grid-2" style="margin-top:10px">
        <div class="${fCls("postaja")}" data-ocr-wrap="postaja">
          <div class="ocr-field-head"><label class="form-label" for="fu-st">Benzinska postaja</label>${aiTag("postaja")}</div>
          <input class="input" id="fu-st" placeholder="npr. INA Jankomir" autocomplete="off">
        </div>
        <div class="${fCls("brojRacuna")}" data-ocr-wrap="brojRacuna">
          <div class="ocr-field-head"><label class="form-label" for="fu-rno">Broj računa</label>${aiTag("brojRacuna")}</div>
          <input class="input" id="fu-rno" placeholder="npr. 4471-112-08" autocomplete="off" data-input="fuel-live">
        </div>
        <div class="${fCls("datum")}" data-ocr-wrap="datum">
          <div class="ocr-field-head"><label class="form-label" for="fu-d">Datum</label>${aiTag("datum")}</div>
          <input class="input" id="fu-d" type="date" value="${todayISO()}" max="${todayISO()}">
        </div>
        <div class="${fCls("vrijeme")}" data-ocr-wrap="vrijeme">
          <div class="ocr-field-head"><label class="form-label" for="fu-time">Vrijeme</label>${aiTag("vrijeme")}</div>
          <input class="input" id="fu-time" type="time">
        </div>
      </div>
      <div class="form-group" style="margin-top:10px">
        <label class="form-label" for="fu-oib">OIB izdavatelja (neobavezno)</label>
        <input class="input" id="fu-oib" inputmode="numeric" maxlength="11" autocomplete="off">
      </div>

      <div class="fu-km-block">
        <div class="ocr-field-head">
          <label class="form-label" for="fu-km">Kilometri na brojilu *</label>
          <span class="muted" style="font-size:12px">Obavezno · zadnje ${fmtNum(v.km || 0)}</span>
        </div>
        <div class="pn-km-wrap">
          <input class="input" id="fu-km" type="number" inputmode="numeric" value="${v.km || ""}" placeholder="npr. ${fmtNum((v.km || 0) + 120)}" data-input="fuel-live">
          <span id="fu-km-delta" class="pn-dist ok">0 km</span>
        </div>
      </div>

      <div style="margin-top:12px">
        <span class="fault-sec-label">Plaćeno</span>
        <div class="fault-chips">
          ${PAYMENTS.map((p) => `<button type="button" class="fault-chip ${fuelUi.payment === p ? "on" : ""}" data-act="fuel-pay" data-pay="${esc(p)}">${esc(p)}</button>`).join("")}
        </div>
      </div>

      <div id="fu-checks" class="fu-checks"></div>

      <button type="button" class="btn btn-primary fault-submit" style="margin-top:14px" data-act="fuel-save">${icon("check", "icon-sm")} Spremi točenje</button>
    </div>

    ${off || store.pending > 0 ? `<div class="drv-offline-bar" role="status"><span class="drv-offline-ico">${icon(off ? "wifi-off" : "cloud", "icon-sm")}</span><div class="drv-offline-copy"><b>Čeka slanje</b><span>Poslat će se kad se vrati veza.</span></div></div>` : ""}

    <div class="flt-card">
      <div class="flt-card-h"><span>Moja zadnja točenja</span></div>
      <div class="list">${mine.map((t) => `<div class="list-item">${t.receipt || t.photo ? photoImg(t.receipt || t.photo) : `<span class="thumb">${icon("fuel", "icon-md")}</span>`}<div class="grow"><div class="t">${fmtNum(t.liters, 1)} l · ${fmtEur(t.amount)}</div><div class="s">${fmtDate(t.date)}${t.km ? " · " + fmtNum(t.km) + " km" : ""}${t.station ? " · " + esc(t.station) : ""}${t.receiptNo ? " · #" + esc(t.receiptNo) : ""}</div></div></div>`).join("") || `<div class="empty">Još nema upisa.</div>`}</div>
    </div>
  </div>`;
}

/* ---------- PER-137 + Korak 4: Slikaj račun ---------- */
function datumTocenja(el) {
  const v = el?.value || "";
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= todayISO() ? v : todayISO();
}
const hrDatum = (iso) => { const [y, m, d] = String(iso).split("-"); return (+d) + ". " + (+m) + ". " + y + "."; };
const POLJA = [
  { k: "litre", id: "fu-l", label: "Litre", vrsta: "broj" },
  { k: "iznos", id: "fu-a", label: "Iznos (€)", vrsta: "broj" },
  { k: "cijena", id: "fu-cj", label: "Cijena po litri (€/l)", vrsta: "broj3" },
  { k: "gorivo", id: "fu-gorivo", label: "Vrsta goriva", vrsta: "tekst" },
  { k: "datum", id: "fu-d", label: "Datum", vrsta: "datum" },
  { k: "vrijeme", id: "fu-time", label: "Vrijeme", vrsta: "vrijeme" },
  { k: "postaja", id: "fu-st", label: "Benzinska postaja", vrsta: "tekst" },
  { k: "brojRacuna", id: "fu-rno", label: "Broj računa", vrsta: "tekst" },
  { k: "oib", id: "fu-oib", label: "OIB izdavatelja", vrsta: "tekst" },
];
const prikaz = (p, v) => (v === null || v === undefined || v === "" ? "" : p.vrsta === "broj" ? fmt2(v).replace(".", ",") : p.vrsta === "broj3" ? fmt3(v).replace(".", ",") : p.vrsta === "datum" ? hrDatum(v) : String(v));
const vrijednostPolja = (p) => { const el = document.getElementById(p.id); return el ? String(el.value || "").trim() : ""; };
function upisano(p) {
  const v = vrijednostPolja(p);
  if (p.vrsta === "datum" && v === todayISO()) return "";
  return v;
}
const norm = (p, v) => (p.vrsta === "broj" ? fmt2(+String(v).replace(",", ".")) : p.vrsta === "broj3" ? fmt3(+String(v).replace(",", ".")) : String(v));

function markOcrFieldState(key, state) {
  const wrap = document.querySelector(`[data-ocr-wrap="${key}"]`);
  if (!wrap) return;
  wrap.classList.toggle("ai", state === "ai");
  wrap.classList.toggle("miss", state === "miss");
  const head = wrap.querySelector(".ocr-field-head");
  if (!head) return;
  head.querySelectorAll(".ocr-ai-tag, .ocr-miss-tag").forEach((x) => x.remove());
  if (state === "ai") head.insertAdjacentHTML("beforeend", '<span class="ocr-ai-tag">✦ s računa</span>');
  else if (state === "miss") head.insertAdjacentHTML("beforeend", '<span class="ocr-miss-tag">Upiši ručno</span>');
}

async function slikajRacun(ctx, file) {
  const { shrinkImage } = await import("../util.js");
  let foto = null;
  try { foto = await shrinkImage(file, 1400, 0.72); } catch { /* nema pregleda */ }
  if (foto) {
    photoState.fuel = foto; photoState.fuelReceipt = null;
    const box = document.getElementById("fu-photo-box");
    if (box) box.innerHTML = '<img src="' + foto + '" alt=""><span class="grow"><b>Račun fotografiran</b><br><span class="muted" style="font-size:12px">Dodirni za zamjenu</span></span><input type="file" accept="image/*" capture="environment" data-input="fuel-photo" hidden>';
  }
  const ac = new AbortController();
  const m = modal({ title: "Čitam račun…", cls: "ocr-racun", body: '<p class="sec" id="ocr-stanje">Pripremam prepoznavanje na uređaju…</p><p class="muted" style="font-size:13px">Fotografija se obrađuje na ovom uređaju i ne šalje se nigdje.</p>',
    footer: '<button class="btn btn-secondary" data-close type="button">Odustani</button>', onClose: () => ac.abort() });
  let out;
  try {
    const { prepoznajRacun } = await import("../racunOcr.js");
    out = await prepoznajRacun(file, { signal: ac.signal, country: ctx.branchCountry?.(ctx.myVehicle?.()?.branchId) || "HR", onStatus: (st) => { const e = document.getElementById("ocr-stanje"); if (e && st.prolaz) e.textContent = "Čitam račun (prolaz " + st.prolaz + "/" + st.ukupno + ")…"; } });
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
    const val = !ima ? "" : p.vrsta === "broj" ? fmt2(v) : p.vrsta === "broj3" ? fmt3(v) : v;
    const nap = !ima ? ' <span class="ocr-miss-tag">nije pronađeno</span>' : r.sigurno?.[p.k] === false ? ' <span class="muted">(provjeri)</span>' : ' <span class="ocr-ai-tag">✦ s računa</span>';
    const tip = p.vrsta === "datum" ? 'type="date"' : p.vrsta === "vrijeme" ? 'type="time"' : p.vrsta === "broj" ? 'type="number" step="0.01" inputmode="decimal"' : p.vrsta === "broj3" ? 'type="number" step="0.001" inputmode="decimal"' : 'type="text"';
    return '<div class="form-group ocr-red' + (!ima ? " miss" : "") + '" data-k="' + p.k + '"><label class="form-label" for="ocr-' + p.k + '">' + p.label + nap + '</label>' +
      '<input class="input" id="ocr-' + p.k + '" ' + tip + ' value="' + esc(val) + '">' +
      (sukob ? '<label class="ocr-prepisi" style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:13px"><input type="checkbox" data-prepisi="' + p.k + '"> <span>Prepiši upisano (u obrascu je: <b>' + esc(prikaz(p, p.vrsta === "broj" || p.vrsta === "broj3" ? +String(staro).replace(",", ".") : staro)) + "</b>)</span></label>" : "") + "</div>";
  };
  const naslo = POLJA.filter((p) => r[p.k] !== null && r[p.k] !== undefined).length;
  const mm = modal({ title: "Provjeri podatke s računa", cls: "ocr-racun ocr-potvrda",
    body: '<p class="sec" style="margin:0 0 12px">' + (naslo ? "Prepoznato s fotografije. Neprepoznata polja ostaju prazna — nikad ne pogađamo." : "S računa nisam uspio pročitati podatke. Upiši ih ručno.") + " Ništa se ne sprema dok ne dodirneš „Spremi točenje”.</p>" + POLJA.map(red).join("") + (r.oib ? '<p class="muted" style="font-size:13px">OIB na računu: ' + esc(r.oib) + "</p>" : ""),
    footer: '<button class="btn btn-secondary" data-close type="button">Odustani</button><button class="btn btn-primary" data-ocr-upisi type="button">Upiši u obrazac</button>' });
  mm.el.querySelector("[data-ocr-upisi]").addEventListener("click", () => {
    let n = 0;
    fuelUi.ocrFields.clear();
    fuelUi.missingFields.clear();
    for (const p of POLJA) {
      const inp = mm.el.querySelector("#ocr-" + p.k);
      const v = String(inp?.value || "").trim();
      const el = document.getElementById(p.id);
      if (!v) {
        if (["litre", "iznos", "cijena", "gorivo", "postaja", "brojRacuna"].includes(p.k) && (!el || !el.value.trim())) {
          fuelUi.missingFields.add(p.k);
          markOcrFieldState(p.k, "miss");
        }
        continue;
      }
      const cb = mm.el.querySelector('[data-prepisi="' + p.k + '"]');
      if (cb && !cb.checked) continue;
      if (!el) continue;
      if (p.vrsta === "broj") { const x = +v.replace(",", "."); if (!Number.isFinite(x)) continue; el.value = fmt2(x); }
      else if (p.vrsta === "broj3") { const x = +v.replace(",", "."); if (!Number.isFinite(x)) continue; el.value = fmt3(x); }
      else if (p.vrsta === "datum") { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) continue; el.value = v; }
      else el.value = v.slice(0, 80);
      el.classList.remove("invalid");
      fuelUi.ocrFields.add(p.k);
      markOcrFieldState(p.k, "ai");
      n++;
    }
    fuelUi.ocrSummary = { postaja: r.postaja, brojRacuna: r.brojRacuna, datum: r.datum, vrijeme: r.vrijeme };
    const sumBox = document.getElementById("fu-rc-summary");
    if (sumBox) {
      sumBox.style.display = "flex";
      const stEl = document.getElementById("fu-rc-station");
      const mtEl = document.getElementById("fu-rc-meta");
      if (stEl) stEl.textContent = r.postaja || "Račun očitan";
      if (mtEl) mtEl.textContent = [r.brojRacuna ? "Račun " + r.brojRacuna : "", r.datum ? fmtDate(r.datum) : "", r.vrijeme || ""].filter(Boolean).join(" · ");
    }
    mm.close();
    updateFuelChecks(ctx);
    toast(n ? "Podaci s računa upisani u obrazac. Provjeri i spremi točenje." : "Ništa nije upisano.");
  });
}
