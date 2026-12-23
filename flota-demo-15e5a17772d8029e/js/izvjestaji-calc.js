/* DEMO 17.12.2026: izračuni za nove demo mogućnosti „Potrošnja po vozilu” i „Mjesečni izvještaj troškova”.
   Čiste funkcije bez pristupa bazi i bez izmjena podataka (samo čitanje postojećih zbirki). Bez ovisnosti o pregledniku. */

import { amountEurOf, normalizeCountryCode, normalizeCurrencyCode } from "./valute.js";
import { normalizeFuel, normalizeVehicleType, fuelLabel, vehicleTypeLabel } from "./normalizacija.js";

export const DEV_LIMIT = 0.2;          // odstupanje > 20 % = upozorenje
export const MIN_DIST = 50;            // najmanji razmak između dva točenja (km) da bi se računao interval
export const PLAUSIBLE = [2, 60];      // mogući raspon l/100 km (kao postojeći modul Potrošnja goriva)
const ODO_TOL = 50;                    // tolerancija (km) pri provjeri km točenja prema povijesti kilometraže

const num = (x) => { if (x === null || x === undefined || x === "") return null; const n = Number(x); return Number.isFinite(n) ? n : null; };
const day = (s) => String(s || "").slice(0, 10);
const byId = (list, key = "vehicleId") => { const m = new Map(); for (const r of list || []) { const k = r[key]; if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };

export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Intervali između uzastopnih točenja (kao postojeći izračun): litre kasnijeg točenja / prijeđeni km. */
export function intervalsFromFills(fills) {
  const f = (fills || []).map((t) => ({ date: day(t.date), km: num(t.km), liters: num(t.liters) }))
    .filter((t) => t.liters > 0 && t.km > 0 && t.date)
    .sort((a, b) => a.km - b.km || a.date.localeCompare(b.date));
  const iv = []; let skipped = 0;
  for (let i = 1; i < f.length; i++) {
    const dist = f[i].km - f[i - 1].km;
    if (dist < MIN_DIST) { skipped++; continue; }
    const cons = (f[i].liters / dist) * 100;
    if (cons < PLAUSIBLE[0] || cons > PLAUSIBLE[1]) { skipped++; continue; }
    iv.push({ date: f[i].date, from: f[i - 1].date, km: f[i].km, dist, liters: f[i].liters, cons });
  }
  return { fills: f, iv, skipped };
}
const wavg = (iv) => { const d = iv.reduce((s, x) => s + x.dist, 0); return d > 0 ? iv.reduce((s, x) => s + x.liters, 0) / d * 100 : null; };

/** Zapisi kilometraže vozila (uzlazno po datumu). Samo oni se koriste kao pouzdano stanje km:
 *  km putnih naloga u testnim podacima zna odstupati od kilometraže, a km točenja u demo podacima je nasumičan. */
export function odoHistory(vehicle, kmRecs) {
  const pts = [];
  for (const k of kmRecs || []) { const km = num(k.km); if (km > 0 && k.date) pts.push({ date: day(k.date), km }); }
  pts.sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
  return pts;
}

const interp = (pts, d, vehicleKm, today) => {
  // linearna procjena stanja km na datum d između susjednih zapisa kilometraže
  const before = pts.filter((p) => p.date <= d), after = pts.filter((p) => p.date > d);
  const a = before[before.length - 1];
  let b = after[0];
  if (!b && today && vehicleKm > 0 && today > (a?.date || "")) b = { date: today, km: vehicleKm };
  if (a && b) {
    const span = days(b.date) - days(a.date);
    return span > 0 ? a.km + (b.km - a.km) * (days(d) - days(a.date)) / span : a.km;
  }
  if (a && !b) return a.km;   // nakon zadnjeg zapisa: km ne može biti manji od njega
  if (!a && b) return b.km;  // prije prvog zapisa: km ne može biti veći od njega (usporedba niže samo prema gore)
  return null;
};
const ODO_HARD = 300; // prije prvog / nakon zadnjeg zapisa dopušta se veća razlika (vožnja između), ali ne i km iz drugog razdoblja
const days = (s) => Math.round(Date.parse(s + "T00:00:00Z") / 86400000);

/** Točenja čiji km odstupa više od 100 km ili 5 % od procijenjenog stanja km na datum točenja, ili je veći od trenutnog stanja vozila. */
export function inconsistentFills(fills, pts, vehicleKm, today) {
  const bad = [];
  if (!pts.length) return bad;
  for (const f of fills || []) {
    const km = num(f.km); if (!(km > 0) || !f.date) continue;
    if (vehicleKm > 0 && km > vehicleKm + ODO_TOL) { bad.push(f); continue; }
    const est = interp(pts, day(f.date), vehicleKm, today);
    if (est == null) continue;
    const d = day(f.date);
    if (d < pts[0].date) { if (km > est + ODO_HARD) bad.push(f); continue; }
    if (d > pts[pts.length - 1].date) { if (km < est - ODO_HARD) bad.push(f); continue; }
    if (Math.abs(km - est) > Math.max(100, est * 0.05)) bad.push(f);
  }
  // kronologija: km točenja mora rasti s datumom
  const chrono = (fills || []).map((f) => ({ f, date: day(f.date), km: num(f.km) })).filter((x) => x.km > 0 && x.date).sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
  for (let i = 1; i < chrono.length; i++) {
    if (chrono[i].km < chrono[i - 1].km - ODO_TOL) { if (!bad.includes(chrono[i].f)) bad.push(chrono[i].f); if (!bad.includes(chrono[i - 1].f)) bad.push(chrono[i - 1].f); }
  }
  return bad;
}

/** Kilometri prijeđeni u razdoblju [from, to] (datumi uključeni): iz stanja km (kilometraža, nalozi), inače iz zbroja putnih naloga.
 *  Za tekući mjesec (koji sadrži today) prednost imaju putni nalozi; bez naloga ostaje stanje km. */
export function kmInPeriod(vehicle, kmRecs, trips, from, to, today, fills) {
  const pts = odoHistory(vehicle, kmRecs);
  const inR = pts.filter((p) => p.date >= from && p.date <= to);
  const beforeR = pts.filter((p) => p.date < from);
  let start = beforeR.length ? beforeR[beforeR.length - 1] : inR[0];
  let end = inR.length ? inR[inR.length - 1] : null;
  const vkm = num(vehicle?.km);
  if (today && to >= today && vkm > 0 && (!end || vkm > end.km)) end = { date: today, km: vkm };
  let odo = null;
  if (start && end && end.km >= start.km && (end.date > start.date || end.km > start.km)) odo = end.km - start.km;
  let trip = 0;
  for (const n of trips || []) {
    const d = day(n.startAt); const s = num(n.startKm), e = num(n.endKm);
    if (d >= from && d <= to && s != null && e != null && e > s) trip += e - s;
  }
  // tekući (nezavršeni) mjesec: km iz zatvorenih putnih naloga ako ih vozilo ima (Damir 17.12.2026.)
  if (today && from <= today && today <= to && trip > 0) return { km: trip, source: "putni nalozi" };
  if (odo != null && odo > 0 && odo >= trip) return { km: odo, source: "stanje km" };
  if (trip > 0) return { km: trip, source: "putni nalozi" };
  // povijest kilometraže ne pokriva početak mjeseca (demo: zapisi tek od 19.11.): km iz km upisanih pri točenju,
  // ako točenja slijede kilometražu (nijedno nedosljedno) i ima ih prije mjeseca i u mjesecu
  if (!beforeR.length && Array.isArray(fills) && fills.length) {
    const fs_ = fills.map((f) => ({ date: day(f.date), km: num(f.km) })).filter((f) => f.km > 0 && f.date).sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
    const before = fs_.filter((f) => f.date < from), inM = fs_.filter((f) => f.date >= from && f.date <= to);
    if (before.length && inM.length && inM[inM.length - 1].km > before[before.length - 1].km) return { km: inM[inM.length - 1].km - before[before.length - 1].km, source: "km točenja" };
    if (!before.length && inM.length >= 2 && inM[inM.length - 1].km > inM[0].km) return { km: inM[inM.length - 1].km - inM[0].km, source: "km točenja" };
  }
  if (odo === 0) return { km: 0, source: "stanje km" };
  return { km: null, source: null };
}

/**
 * Potrošnja po vozilu.
 * data: { vozila, troskovi, km, nalozi }
 * Vraća retke s l/100 km, odstupanjima i statusom; nikad NaN/Infinity.
 */
export function consumptionRows(data, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const fuel = byId((data.troskovi || []).filter((t) => t.cat === "gorivo"));
  const kmBy = byId(data.km), trBy = byId(data.nalozi);
  const rows = (data.vozila || []).map((v) => {
    const allFills = fuel.get(v.id) || [];
    const pts = odoHistory(v, kmBy.get(v.id));
    const bad = inconsistentFills(allFills, pts, num(v.km), today);
    const badSet = new Set(bad);
    // točenja čiji km ne odgovara kilometraži ne ulaze u izračun (dala bi besmislenu potrošnju)
    const { fills, iv } = intervalsFromFills(allFills.filter((f) => !badSet.has(f)));
    const r = { vehicle: v, id: v.id, fills: allFills.length, intervals: iv.length, liters: iv.reduce((s, x) => s + x.liters, 0), dist: iv.reduce((s, x) => s + x.dist, 0),
      avg: null, recent: null, recentDate: null, devOwn: null, devPeer: null, peer: null, peerKind: null, flags: [], status: "ok", inconsistent: bad.length, note: "" };
    if (iv.length) {
      r.avg = wavg(iv);
      const last = iv[iv.length - 1]; r.recent = last.cons; r.recentDate = last.date;
      const base = iv.slice(0, -1);
      if (base.length >= 2) { const b = wavg(base); if (b > 0) r.devOwn = last.cons / b - 1; }
    }
    if (!Number.isFinite(r.avg)) r.avg = null;
    if (allFills.length === 0) r.note = "nema unosa goriva";
    else if (!iv.length) r.note = bad.length && fills.length < 2 ? "km točenja ne odgovara kilometraži" : allFills.length < 2 ? "samo jedno točenje" : "premalen razmak između točenja";
    else if (bad.length) r.note = "km nekih točenja ne odgovara kilometraži";
    return r;
  });
  // usporedba sa sličnim vozilima: ista vrsta (i gorivo ako ima ≥ 3), inače cijela flota; usporedba s medijanom
  const valid = rows.filter((r) => r.avg != null);
  for (const r of valid) {
    const rType = normalizeVehicleType(r.vehicle.type || "");
    const rFuel = normalizeFuel(r.vehicle.fuel || "");
    const same = valid.filter((o) => o !== r && normalizeVehicleType(o.vehicle.type || "") === rType);
    const sameFuel = same.filter((o) => normalizeFuel(o.vehicle.fuel || "") === rFuel);
    let peers = null, kind = null;
    if (sameFuel.length >= 3) { peers = sameFuel; kind = `${rType ? vehicleTypeLabel(rType) : "ista vrsta"} · ${fuelLabel(rFuel)}`; }
    else if (same.length >= 3) { peers = same; kind = rType ? vehicleTypeLabel(rType) : "ista vrsta"; }
    else { const all = valid.filter((o) => o !== r); if (all.length >= 3) { peers = all; kind = "cijela flota"; } }
    if (!peers) continue;
    const m = median(peers.map((o) => o.avg));
    if (m > 0) { r.peer = m; r.peerKind = kind; r.devPeer = r.avg / m - 1; }
  }
  for (const r of rows) {
    if (r.avg == null) { r.status = "nedovoljno"; continue; }
    if (r.devOwn != null && Math.abs(r.devOwn) > DEV_LIMIT) r.flags.push("vlastiti");
    if (r.devPeer != null && Math.abs(r.devPeer) > DEV_LIMIT) r.flags.push("slična");
    r.status = r.flags.length ? "odstupanje" : "ok";
  }
  return rows;
}

/** Prosjek flote (ponderiran: ukupne litre / ukupni km). */
export function fleetAverage(rows) {
  const v = rows.filter((r) => r.avg != null && r.dist > 0);
  const d = v.reduce((s, r) => s + r.dist, 0);
  return d > 0 ? v.reduce((s, r) => s + r.liters, 0) / d * 100 : null;
}

/* ---------------- Mjesečni izvještaj troškova ---------------- */
export const CATS = { gorivo: "Gorivo", servis: "Servis", gume: "Gume", osiguranje: "Osiguranje", registracija: "Registracija", kazne: "Kazne i cestarine", ostalo: "Ostalo" };
export const MONTH_NAMES = ["siječanj", "veljača", "ožujak", "travanj", "svibanj", "lipanj", "srpanj", "kolovoz", "rujan", "listopad", "studeni", "prosinac"];
export const monthLabel = (ym) => { const [y, m] = String(ym).split("-").map(Number); return `${MONTH_NAMES[m - 1] || "?"} ${y}.`; };
export const monthEnd = (ym) => { const [y, m] = ym.split("-").map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; };
export function prevMonth(ym) { let [y, m] = ym.split("-").map(Number); m--; if (m === 0) { m = 12; y--; } return `${y}-${String(m).padStart(2, "0")}`; }

/** Sve stavke troška: troškovi (po kategoriji) + servisi s iznosom koji nisu već upisani u troškove (servis upisan ručno upisuje oboje). */
export function costItems(data) {
  const out = [];
  const tr = data.troskovi || [];
  for (const t of tr) { const rawA = num(t.amount); if (rawA == null || !t.date) continue; const a = amountEurOf(t); out.push({ vehicleId: t.vehicleId || null, date: day(t.date), cat: CATS[t.cat] ? t.cat : "ostalo", amount: a, liters: num(t.liters), src: "troskovi", rateEstimated: !!t.rate_estimated, rateFallback: !!t.exchange_rate_fallback }); }
  const svcT = tr.filter((t) => t.cat === "servis");
  for (const s of data.servisi || []) {
    const rawA = num(s.cost); if (!(rawA > 0) || !s.date) continue;
    const sCur = normalizeCurrencyCode(s.currency) || "EUR";
    const dup = svcT.some((t) => {
      if (t.serviceId && s.id) return t.serviceId === s.id;
      const tCur = normalizeCurrencyCode(t.currency) || "EUR";
      return !t.serviceId && t.vehicleId === s.vehicleId && day(t.date) === day(s.date) && tCur === sCur && Math.abs((num(t.amount) ?? NaN) - rawA) < 0.005;
    });
    if (!dup) {
      const a = amountEurOf({ ...s, amount: rawA });
      out.push({ vehicleId: s.vehicleId || null, date: day(s.date), cat: "servis", amount: a, liters: null, src: "servisi", rateEstimated: !!s.rate_estimated, rateFallback: !!s.exchange_rate_fallback });
    }
  }
  for (const k of data.kazne || []) {
    const rawA = num(k.amount); if (!(rawA > 0) || !k.date) continue;
    const a = amountEurOf({ ...k, amount: rawA });
    out.push({ vehicleId: k.vehicleId || null, date: day(k.date), cat: "kazne", amount: a, liters: null, src: "kazne", rateEstimated: !!k.rate_estimated, rateFallback: !!k.exchange_rate_fallback });
  }
  return out;
}

/** Mjeseci s podacima (uzlazno). */
export function monthsWithData(items) { return [...new Set(items.map((i) => i.date.slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort(); }

/** Zadani mjesec: zadnji puni mjesec ako ima podatke, inače zadnji mjesec s podacima prije tekućeg, inače tekući. */
export function defaultMonth(items, today) {
  const cur = today.slice(0, 7), prev = prevMonth(cur);
  const ms = monthsWithData(items);
  if (ms.includes(prev)) return prev;
  const earlier = ms.filter((m) => m < cur);
  return earlier.length ? earlier[earlier.length - 1] : cur;
}

/** Izvještaj za mjesec. vehicles = vozila u opsegu (već filtrirana po poslovnici). */
export function monthlyReport(data, { month, vehicles, branches, today, defaultCountry = "HR" }) {
  const items = costItems(data).filter((i) => i.date.slice(0, 7) === month);
  const vids = new Set(vehicles.map((v) => v.id));
  const inScope = items.filter((i) => i.vehicleId && vids.has(i.vehicleId));
  const cats = Object.keys(CATS).filter((c) => inScope.some((i) => i.cat === c) || ["gorivo", "servis", "gume", "registracija", "ostalo"].includes(c));
  const zero = () => Object.fromEntries(cats.map((c) => [c, 0]));
  const kmBy = byId(data.km), trBy = byId(data.nalozi);
  const fuelBy = byId((data.troskovi || []).filter((t) => t.cat === "gorivo"));
  const from = `${month}-01`, to = monthEnd(month);
  const bName = new Map((branches || []).map((b) => [b.id, b.name]));
  const perVehicle = vehicles.map((v) => {
    const row = { vehicle: v, id: v.id, cats: zero(), total: 0, liters: 0, km: null, kmSource: null, perKm: null };
    for (const i of inScope) if (i.vehicleId === v.id) { row.cats[i.cat] += i.amount; row.total += i.amount; if (i.cat === "gorivo" && i.liters > 0) row.liters += i.liters; }
    const vf = (fuelBy.get(v.id) || []);
    const okFills = inconsistentFills(vf, odoHistory(v, kmBy.get(v.id)), num(v.km), today).length ? [] : vf;
    const k = kmInPeriod(v, kmBy.get(v.id), trBy.get(v.id), from, to, today, okFills);
    row.km = k.km; row.kmSource = k.source;
    row.perKm = k.km > 0 ? row.total / k.km : null;
    return row;
  });
  const byBranch = new Map();
  for (const r of perVehicle) {
    const bid = r.vehicle.branchId || "";
    if (!byBranch.has(bid)) byBranch.set(bid, { id: bid, name: bid ? (bName.get(bid) || bid) : "Bez poslovnice", vehicles: 0, cats: zero(), total: 0, km: 0, perKm: null });
    const b = byBranch.get(bid); b.vehicles++;
    for (const c of cats) b.cats[c] += r.cats[c];
    b.total += r.total; if (r.km > 0) b.km += r.km;
  }
  const perBranch = [...byBranch.values()].map((b) => ({ ...b, perKm: b.km > 0 ? b.total / b.km : null })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "hr"));
  const bCountry = new Map((branches || []).map((b) => [b.id, normalizeCountryCode(b.country || b.drzava || "HR")]));
  const byCountry = new Map();
  for (const r of perVehicle) {
    const defCc = normalizeCountryCode(defaultCountry, "HR"); const cc = r.vehicle.branchId ? (bCountry.get(r.vehicle.branchId) || defCc) : defCc;
    if (!byCountry.has(cc)) byCountry.set(cc, { country: cc, vehicles: 0, cats: zero(), total: 0, liters: 0, km: 0, perKm: null });
    const g = byCountry.get(cc); g.vehicles++;
    for (const c of cats) g.cats[c] += r.cats[c];
    g.total += r.total; g.liters += r.liters; if (r.km > 0) g.km += r.km;
  }
  const perCountry = [...byCountry.values()].map((g) => ({ ...g, perKm: g.km > 0 ? g.total / g.km : null })).sort((a, b) => b.total - a.total || a.country.localeCompare(b.country));
  const totals = zero(); let total = 0, km = 0, liters = 0;
  for (const r of perVehicle) { for (const c of cats) totals[c] += r.cats[c]; total += r.total; if (r.km > 0) km += r.km; liters += r.liters; }
  const unassigned = items.filter((i) => !i.vehicleId).reduce((s, i) => s + i.amount, 0);
  const estimatedCount = inScope.filter((i) => i.rateEstimated).length;
  const fallbackCount = inScope.filter((i) => i.rateFallback).length;
  return { month, cats, totals, total, km, liters, perKm: km > 0 ? total / km : null, perVehicle: perVehicle.sort((a, b) => b.total - a.total), perBranch, perCountry, unassigned,
    estimatedCount, fallbackCount, vehiclesWithCost: perVehicle.filter((r) => r.total > 0).length };
}

/** Zaokruživanje za izvoz; neispravan broj = null (prazna ćelija). */
export const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
export const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
