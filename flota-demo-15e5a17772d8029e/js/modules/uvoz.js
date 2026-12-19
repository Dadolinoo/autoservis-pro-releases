/* Uvoz poslovnica i vozila iz CSV ili Excel (.xlsx) datoteke. Isti broj registracije = ažuriranje postojećeg vozila. */
import { esc, icon, downloadCSV, todayISO } from "../util.js";
import { store } from "../store.js";
import { toast, confirmBox } from "../ui.js";

const DATE_COLS = { registracija: ["registracija do", "reg do", "registracija vrijedi do", "istek registracije"], ao: ["ao do", "ao osiguranje do", "osiguranje do", "polica ao do"], kasko: ["kasko do", "kasko osiguranje do"], tehnicki: ["tehnički do", "tehnicki do", "tehnički pregled do", "tehnicki pregled do"] };
export const SPEC = {
  poslovnice: { title: "Poslovnice", cols: [["name", "Naziv", ["naziv", "poslovnica", "ime", "naziv poslovnice"], true], ["kind", "Vrsta", ["vrsta", "tip"]], ["address", "Adresa", ["adresa", "ulica"]], ["postal", "Poštanski broj", ["poštanski broj", "postanski broj", "pbr", "pošta"]], ["city", "Grad", ["grad", "mjesto"]], ["phone", "Telefon", ["telefon", "tel", "mobitel"]], ["hours", "Radno vrijeme", ["radno vrijeme"]]],
    sample: [["Centralno skladište", "skladište", "Industrijska 1", "10000", "Zagreb", "01 2345 678", "Pon - Pet: 07:00-15:00"], ["Poslovnica Split", "poslovnica", "Splitska 5", "21000", "Split", "021 123 456", "Pon - Pet: 08:00-18:00 · Sub: 08:00-13:00"]] },
  vozila: { title: "Vozila", cols: [["plate", "Registracija", ["registracija", "reg. oznaka", "registarska oznaka", "tablice", "reg"], true], ["type", "Vrsta", ["vrsta", "tip", "vrsta vozila"]], ["make", "Marka", ["marka", "proizvođač"]], ["model", "Model", ["model"]], ["year", "Godište", ["godište", "godiste", "godina"]], ["fuel", "Gorivo", ["gorivo"]], ["vin", "Broj šasije", ["broj šasije", "broj sasije", "vin", "šasija"]], ["km", "Kilometraža", ["kilometraža", "kilometraza", "km", "stanje km"]], ["branch", "Poslovnica", ["poslovnica", "lokacija", "skladište"]], ["driver", "Vozač", ["vozač", "vozac", "korisničko ime vozača"]],
      ["registracija", "Registracija do", DATE_COLS.registracija], ["ao", "AO do", DATE_COLS.ao], ["kasko", "Kasko do", DATE_COLS.kasko], ["tehnicki", "Tehnički do", DATE_COLS.tehnicki]],
    sample: [["ZG 1234-AB", "Dostavno", "Renault", "Master", "2021", "Dizel", "VF1MA000000000001", "84500", "Centralno skladište", "", "2027-03-15", "2027-03-15", "", "2027-03-10"]] },
};

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.*:]/g, "").trim();
/** CSV: odvajač ; , ili tab (prepoznaje se iz zaglavlja), navodnici po RFC 4180. */
export function parseCSV(text) {
  text = String(text).replace(/^\ufeff/, "");
  const first = text.split(/\r?\n/)[0] || ""; const sep = [";", "\t", ","].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = "", qd = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (qd) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else qd = false; } else cell += c; continue; }
    if (c === '"') qd = true; else if (c === sep) { row.push(cell); cell = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ""));
}
/** Datum: 2027-03-15, 15.3.2027., 15/03/2027 ili Excel serijski broj. */
const okDate = (y, m, d) => { const dt = new Date(Date.UTC(+y, +m - 1, +d)); return dt.getUTCFullYear() === +y && dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d ? y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0") : null; };
export function parseDate(v) {
  if (v == null || v === "") return "";
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10); }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return okDate(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})\.?$/))) return okDate(m[3], m[2], m[1]);
  return null;
}
const num = (v) => { if (v === "" || v == null) return null; const n = Number(String(v).replace(/\s|\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const plateKey = (p) => String(p || "").toUpperCase().replace(/[^0-9A-ZČĆŠĐŽ]/g, "");

/** Redovi → zapisi + greške po retku (ništa se još ne sprema). */
export function mapRows(kind, rows, { branches = [], users = [], vehicles = [] } = {}) {
  const spec = SPEC[kind]; const head = (rows[0] || []).map(norm);
  const idx = {}; for (const [key, label, aliases] of spec.cols) { const i = head.findIndex((h) => h === norm(label) || aliases.includes(h)); if (i >= 0) idx[key] = i; }
  const missing = spec.cols.filter((c) => c[3] && idx[c[0]] == null).map((c) => c[1]);
  if (missing.length) return { error: "Nedostaje stupac: " + missing.join(", ") + ". Preuzmi predložak.", items: [] };
  const items = []; const seen = new Set();
  rows.slice(1).forEach((r, i) => {
    const g = (k) => (idx[k] == null ? "" : r[idx[k]] ?? ""); const errs = []; const line = i + 2;
    if (kind === "poslovnice") {
      const name = String(g("name")).trim(); if (!name) return;
      if (seen.has(name.toLowerCase())) errs.push("dvaput u datoteci"); seen.add(name.toLowerCase());
      const ex = branches.find((b) => b.name.toLowerCase() === name.toLowerCase());
      items.push({ line, errs, action: ex ? "upd" : "new", id: ex?.id, rec: { name, kind: /sklad/i.test(String(g("kind"))) ? "skladiste" : "poslovnica", address: String(g("address")).trim(), postal: String(g("postal")).trim(), city: String(g("city")).trim(), phone: String(g("phone")).trim(), hours: String(g("hours")).trim() } });
    } else {
      const plate = String(g("plate")).trim().toUpperCase(); if (!plate) return;
      const pk = plateKey(plate); if (seen.has(pk)) errs.push("dvaput u datoteci"); seen.add(pk);
      const km = num(g("km")), year = num(g("year"));
      if (Number.isNaN(km) || (km != null && km < 0)) errs.push("kilometraža nije broj");
      if (Number.isNaN(year)) errs.push("godište nije broj");
      const bname = String(g("branch")).trim(); const br = bname ? branches.find((b) => b.name.toLowerCase() === bname.toLowerCase()) : null;
      const dname = String(g("driver")).trim().toLowerCase(); const drv = dname ? users.find((u) => u.role === "driver" && (u.username === dname || u.name.toLowerCase() === dname)) : null;
      if (dname && !drv) errs.push("vozač „" + g("driver") + "” nije pronađen");
      const dates = {}; for (const k of Object.keys(DATE_COLS)) { const d = parseDate(g(k)); if (d === null) errs.push(k + ": neispravan datum"); else if (d) dates[k] = d; }
      const ex = vehicles.find((v) => plateKey(v.plate) === pk);
      const rec = { plate, type: String(g("type")).trim(), make: String(g("make")).trim(), model: String(g("model")).trim(), fuel: String(g("fuel")).trim(), vin: String(g("vin")).trim() };
      // FLT-005 (Damirova odluka A): uvoz ne smije smanjiti kilometražu postojećeg vozila
      if (ex && km != null && !Number.isNaN(km) && Math.round(km) < (+ex.km || 0)) errs.push("kilometraža " + Math.round(km) + " manja je od trenutne (" + ex.km + ") – smanjenje je moguće samo ručno kroz „Ispravi kilometre” ili „Uredi vozilo” uz razlog");
      // FLT-018: dok vozilo ima neposlan ispravak kilometraže, uvoz ne mijenja njegovu kilometražu
      if (ex && km != null && !Number.isNaN(km) && Math.round(km) !== +ex.km && store.kmLocked(ex.id)) errs.push("vozilo ima neposlan ispravak kilometraže – pričekaj slanje pa uvezi ponovno");
      if (km != null && !Number.isNaN(km) && !(ex && Math.round(km) === +ex.km)) rec.km = Math.round(km); if (year != null && !Number.isNaN(year)) rec.year = Math.round(year);
      items.push({ line, errs, action: ex ? "upd" : "new", id: ex?.id, rec, branchName: bname, branchId: br?.id || null, newBranch: !!bname && !br, driverId: drv?.id || null, dates });
    }
  });
  return { items };
}

/** Spremi provjerene zapise (prazna polja ne brišu postojeće podatke). */
export function applyImport(kind, items, st = store) {
  let n = 0; const ok = items.filter((x) => !x.errs.length);
  if (kind === "poslovnice") {
    for (const it of ok) { const rec = Object.fromEntries(Object.entries(it.rec).filter(([k, v]) => v !== "" || k === "name")); if (it.action === "upd") st.update("poslovnice", it.id, rec); else st.add("poslovnice", { ...rec, sort: rec.kind === "skladiste" ? 0 : 10 }); n++; }
    return n;
  }
  const bmap = new Map(st.raw("poslovnice").map((b) => [b.name.toLowerCase(), b.id]));
  for (const it of ok) {
    let bid = it.branchId;
    if (it.newBranch) { const k = it.branchName.toLowerCase(); bid = bmap.get(k); if (!bid) { bid = st.add("poslovnice", { name: it.branchName, kind: /sklad/i.test(it.branchName) ? "skladiste" : "poslovnica", sort: 10 }).id; bmap.set(k, bid); } }
    const rec = Object.fromEntries(Object.entries(it.rec).filter(([, v]) => v !== "" && v != null));
    if (bid) rec.branchId = bid; if (it.driverId) rec.driverId = it.driverId;
    let vid = it.id;
    if (it.action === "upd") st.update("vozila", vid, rec);
    else vid = st.add("vozila", { type: "Dostavno", make: "", model: "", year: null, fuel: "Dizel", vin: "", km: 0, driverId: null, branchId: null, ...rec }).id;
    for (const [type, date] of Object.entries(it.dates)) {
      const ex = st.raw("rokovi").find((r) => r.vehicleId === vid && r.type === type);
      if (ex) st.update("rokovi", ex.id, { date }); else st.add("rokovi", { vehicleId: vid, type, date });
    }
    n++;
  }
  return n;
}

let kind = "vozila", preview = null, fileName = "";
async function readFile(file) {
  if (/\.(xlsx|xls|ods)$/i.test(file.name)) {
    if (!globalThis.XLSX) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/vendor/xlsx-0.18.5.mini.min.js"; s.onload = res; s.onerror = () => rej(new Error("Excel čitač se nije učitao (treba veza).")); document.head.appendChild(s); });
    const wb = globalThis.XLSX.read(await file.arrayBuffer(), { type: "array" });
    return globalThis.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
  }
  return parseCSV(await file.text());
}

export default {
  id: "uvoz", title: "Uvoz podataka", icon: "file-up", core: true, group: "sustav",
  pages: [{ route: "uvoz", title: "Uvoz podataka", icon: "file-up", roles: ["admin"], nav: true, navOrder: 90, render }],
  init(ctx) {
    ctx.on("im-kind", (el) => { kind = el.dataset.v; preview = null; ctx.rerender(); });
    ctx.on("im-tpl", () => { const s = SPEC[kind]; downloadCSV("predlozak-" + kind + ".csv", [s.cols.map((c) => c[1]), ...s.sample]); });
    ctx.on("im-file", async (el) => {
      const f = el.files[0]; if (!f) return; fileName = f.name;
      try { const rows = await readFile(f); preview = mapRows(kind, rows, { branches: store.raw("poslovnice"), users: store.tenant.users, vehicles: store.raw("vozila") }); }
      catch (e) { preview = { error: e.message || "Datoteku nije moguće pročitati.", items: [] }; }
      ctx.rerender();
    });
    ctx.on("im-go", () => {
      const ok = preview.items.filter((x) => !x.errs.length);
      confirmBox({ title: "Uvesti " + ok.length + " redaka?", text: "Novi zapisi se dodaju, postojeći (isti naziv / registracija) se ažuriraju. Prazna polja ne brišu postojeće podatke.", okLabel: "Uvezi", onOk: () => { const n = applyImport(kind, preview.items); preview = null; ctx.rerender(); toast("Uvezeno: " + n); } });
    });
    ctx.on("im-clear", () => { preview = null; ctx.rerender(); });
  },
};

function render() {
  const s = SPEC[kind];
  const pv = preview;
  const ok = pv ? pv.items.filter((x) => !x.errs.length) : [];
  const tbl = pv && pv.items.length ? '<div class="card card-flush" style="margin-top:var(--card-gap)"><div class="card-head" style="padding:var(--card-pad) var(--card-pad) 0"><h3>' + esc(fileName) + ' <span class="muted" style="font-weight:400">· ' + pv.items.length + ' redaka, ' + ok.length + ' ispravno</span></h3><div class="row" style="gap:8px"><button class="btn btn-secondary btn-small" data-act="im-clear">Odustani</button><button class="btn btn-primary btn-small" data-act="im-go" ' + (ok.length ? "" : "disabled") + '>' + icon("check") + ' Uvezi ' + ok.length + '</button></div></div>' +
    '<div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Red</th><th>' + (kind === "vozila" ? "Registracija" : "Naziv") + '</th><th>Radnja</th><th>Detalji</th><th>Provjera</th></tr></thead><tbody>' +
    pv.items.slice(0, 300).map((it) => '<tr><td>' + it.line + '</td><td class="main">' + esc(it.rec.plate || it.rec.name) + '</td><td data-l="Radnja">' + (it.action === "upd" ? '<span class="badge expiring">ažurira</span>' : '<span class="badge active">novo</span>') + '</td><td data-l="Detalji">' +
      esc(kind === "vozila" ? [it.rec.type, it.rec.make, it.rec.model, it.branchName && (it.branchName + (it.newBranch ? " (nova poslovnica)" : "")), Object.keys(it.dates).length ? Object.keys(it.dates).length + " rokova" : ""].filter(Boolean).join(" · ") : [it.rec.city, it.rec.address, it.rec.kind === "skladiste" ? "skladište" : ""].filter(Boolean).join(" · ")) +
      '</td><td>' + (it.errs.length ? '<span class="badge expired">' + esc(it.errs.join("; ")) + '</span>' : '<span class="badge active">OK</span>') + '</td></tr>').join("") + '</tbody></table></div></div>' : "";
  return '<div class="page-head"><div><h1 class="page-title">Uvoz podataka</h1><p class="page-description">Poslovnice i vozila iz CSV ili Excel datoteke (.xlsx). Prvi redak su nazivi stupaca.</p></div></div>' +
    '<div class="card"><div class="chips" style="margin-bottom:14px">' + Object.entries(SPEC).map(([k, v]) => '<button class="chip ' + (k === kind ? "on" : "") + '" data-act="im-kind" data-v="' + k + '">' + v.title + '</button>').join("") + '</div>' +
    '<p class="sec" style="margin-top:0">Stupci: ' + s.cols.map((c) => esc(c[1]) + (c[3] ? " *" : "")).join(", ") + '.' + (kind === "vozila" ? " Poslovnica koja ne postoji bit će dodana. Datumi: 15.3.2027. ili 2027-03-15." : "") + '</p>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-secondary" data-act="im-tpl">' + icon("download") + ' Preuzmi predložak (CSV)</button><label class="btn btn-primary">' + icon("upload") + ' Odaberi datoteku<input type="file" accept=".csv,.txt,.xlsx,.xls,.ods,text/csv" data-input="im-file" hidden></label></div>' +
    (pv && pv.error ? '<div class="login-err" style="margin-top:12px">' + esc(pv.error) + '</div>' : "") + '</div>' + tbl;
}
