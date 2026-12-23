import { ICONS } from "./icons.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const icon = (name, cls = "icon-sm") =>
  `<svg class="lucide ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS["circle-alert"]}</svg>`;
export const uid = (p = "id") => { const a = new Uint8Array(9); crypto.getRandomValues(a); return p + "-" + Array.from(a, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join(""); };

export const DAY = 86400000;
export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const todayISO = () => iso(startOfDay());
export const iso = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const addDays = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
export const fromISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const fmtDate = (s) => { if (!s) return "—"; const d = fromISO(s.slice(0, 10)); return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}.`; };
export const daysUntil = (s) => Math.round((fromISO(s) - startOfDay()) / DAY);
export const fmtNum = (n, dec = 0) => Number(n ?? 0).toLocaleString("hr-HR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
export const fmtEur = (n) => fmtNum(n, 2) + " €";
export const fmtKm = (n) => fmtNum(n) + " km";
export const monthKey = (s) => s.slice(0, 7);
export const MONTHS = ["sij", "velj", "ožu", "tra", "svi", "lip", "srp", "kol", "ruj", "lis", "stu", "pro"];

/** Hrvatska množina: 1 (21, 31…) -> one; 2–4 (22–24…) -> few; 0, 5–20, 11–14, 111–114… -> many. */
export function pluralHr(n, one, few, many) {
  const abs = Math.abs(Math.trunc(Number(n) || 0));
  const m100 = abs % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  const m10 = abs % 10;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
}

export function relDays(n) {
  if (n < 0) return `prije ${-n} ${pluralHr(-n, "dan", "dana", "dana")}`;
  if (n === 0) return "danas";
  if (n === 1) return "sutra";
  return `za ${n} ${pluralHr(n, "dan", "dana", "dana")}`;
}

export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Smanji sliku na dataURL (za demo, sprema se u localStorage). */
export function shrinkImage(file, max = 560, q = 0.62) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onerror = () => resolve(null);
    r.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", q));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

/* ---------- Dodaci za nove module ---------- */
export const pad2 = (n) => String(n).padStart(2, "0");
/** Lokalno vrijeme kao "YYYY-MM-DDTHH:MM". */
export const nowStamp = () => { const d = new Date(); return `${iso(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
export const fmtDT = (s) => (s ? `${fmtDate(s.slice(0, 10))} ${s.slice(11, 16)}` : "—");
export const fmtHM = (s) => (s ? s.slice(11, 16) : "—");
export const nowHM = () => nowStamp().slice(11, 16);
export const fmtPct = (x) => `${x > 0 ? "+" : ""}${Math.round(x * 100)} %`;
export const dayDiff = (a, b) => Math.round((fromISO(b.slice(0, 10)) - fromISO(a.slice(0, 10))) / DAY);

/** Izmišljena „fotografija” (SVG) za demo podatke, bez vanjskih slika. */
export function demoPhoto(label, hue = 36) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 38% 24%)"/><stop offset="1" stop-color="hsl(${(hue + 30) % 360} 30% 12%)"/></linearGradient></defs><rect width="320" height="240" fill="url(#g)"/><g fill="none" stroke="hsl(${hue} 80% 70%)" stroke-opacity=".55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="112" y="84" width="96" height="64" rx="10"/><circle cx="160" cy="116" r="18"/><path d="M134 84l8-12h36l8 12"/></g><text x="160" y="196" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="15" fill="#e8edf7" fill-opacity=".85">${String(label).replace(/[<>&"]/g, "")}</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

/** CSV za hrvatski Excel: separator ';' i BOM. */
export function downloadCSV(name, rows) {
  const cell = (v) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/** dataURL → Blob (za slanje fotografije računa u oblak). */
export function dataUrlBlob(u) { const [h, b] = u.split(","); const bin = atob(b); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: (h.match(/data:([^;]+)/) || [])[1] || "image/jpeg" }); }
/** Slika iz zapisa: dataURL izravno, fotografija iz oblaka (putanja u bucketu) preko potpisanog linka (data-receipt). */
export const photoImg = (src, cls = "thumb") => !src ? "" : /^(data:|https?:)/.test(String(src)) ? `<img class="${cls}" src="${src}" alt="">` : `<img class="${cls}" data-receipt="${esc(src)}" alt="Račun" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">`;

/* ---------- Redizajn: HR tablice, viljuškari/strojevi i najam/leasing ---------- */
const HR_PLATE_RE = /^[A-ZČĆĐŠŽ]{2}\s*\d{3,4}[\s-]?[A-Z]{1,2}$/i;

export function isMachineType(type) {
  return /vilju[sš]kar|stroj|bager|dizalica|utovariva/i.test(String(type || ""));
}

export function isHrPlate(plate, vehicle) {
  if (vehicle && isMachineType(vehicle.type) && !HR_PLATE_RE.test(String(plate || "").trim())) return false;
  const s = String(plate || "").trim();
  return HR_PLATE_RE.test(s) || /^[A-Z0-9]{2,3}-[A-Z0-9]-[A-Z0-9]{3}$/i.test(s) || /^[A-Z]{2}[\s-][A-Z]{2}[\s-]?\d{3}$/i.test(s);
}

/** Prava HR tablica s plavom EU/HR trakom za registrirana vozila, ili čista inventarna oznaka za viljuškare/strojeve. */
export function plateHtml(plate, vehicle, opts = {}) {
  const txt = String(plate || "—").trim();
  const sz = opts.lg ? " hr-plate-lg" : opts.sm ? " hr-plate-sm" : "";
  if (isHrPlate(txt, vehicle)) {
    const cc = esc(opts.country || "HR");
    return `<span class="hr-plate${sz}"><span class="hr-plate-eu">${cc}</span><span class="hr-plate-num">${esc(txt)}</span></span>`;
  }
  return `<span class="asset-tag${sz}"><span class="asset-tag-dot"></span>${esc(txt)}</span>`;
}

export function fmtMeter(v) {
  if (!v) return "—";
  const unit = v.meterUnit || (isMachineType(v.type) ? "h" : "km");
  return unit === "h" ? fmtNum(v.km || 0) + " radnih sati" : fmtKm(v.km || 0);
}

export function fmtMeterShort(v) {
  if (!v) return "—";
  const unit = v.meterUnit || (isMachineType(v.type) ? "h" : "km");
  return unit === "h" ? fmtNum(v.km || 0) + " h" : fmtKm(v.km || 0);
}

export function ownershipLabel(v) {
  const o = v?.ownership || "vlastito";
  if (o === "najam") return "Najam";
  if (o === "leasing") return "Leasing";
  return "Vlastito";
}

export function fmtDateLongHr(isoStr) {
  if (!isoStr) return "";
  const d = fromISO(isoStr.slice(0, 10));
  const days = ["Nedjelja", "Ponedjeljak", "Utorak", "Srijeda", "Četvrtak", "Petak", "Subota"];
  const months = ["siječnja", "veljače", "ožujka", "travnja", "svibnja", "lipnja", "srpnja", "kolovoza", "rujna", "listopada", "studenoga", "prosinca"];
  return `${days[d.getDay()]}, ${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}.`;
}

/** Normalizira hrvatske dijakritike (č/ć/š/ž/đ -> c/c/s/z/d) i mala slova za lokalnu i globalnu pretragu. */
export function foldHr(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[čć]/g, "c")
    .replace(/š/g, "s")
    .replace(/ž/g, "z")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Provjerava sadrži li tekst sve riječi upita (bez obzira na velika/mala slova i č/ć/š/ž/đ). */
export function matchHr(haystack, query) {
  const q = foldHr(query).trim();
  if (!q) return true;
  const h = foldHr(haystack);
  return q.split(/\s+/).every((tok) => h.includes(tok));
}

/** Jedinstveno polje brze lokalne pretrage s gumbom za brisanje (×). */
export function searchFieldHtml({ input, clear, value = "", placeholder = "Pretraži…", aria = "Pretraga" }) {
  const v = String(value || "");
  return `<div class="f2-search-box">${icon("search", "icon-sm f2-search-ic")}<input class="input f2-search-inp" type="search" placeholder="${esc(placeholder)}" value="${esc(v)}" data-input="${esc(input)}" aria-label="${esc(aria)}">${v ? `<button type="button" class="f2-search-clr" data-act="${esc(clear)}" aria-label="Očisti pretragu" title="Očisti">×</button>` : ""}</div>`;
}

/** Zajednički tekst za lokalnu i globalnu pretragu goriva/troškova (F2-11b). */
export function costSearchText(t, { vehicleLabel = "", catLabel = "", driverName = "" } = {}) {
  if (!t) return "";
  return `${vehicleLabel} ${catLabel || t.cat || ""} ${t.station || ""} ${t.vendor || ""} ${t.supplier || ""} ${t.provider || ""} ${t.merchant || ""} ${t.cardNo || ""} ${t.receiptNo || ""} ${t.txNo || ""} ${t.invoiceNo || ""} ${t.importSource || ""} ${t.note || ""} ${t.fuelType || ""} ${t.date || ""} ${driverName}`;
}
