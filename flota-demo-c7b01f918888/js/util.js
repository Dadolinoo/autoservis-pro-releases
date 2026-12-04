import { ICONS } from "./icons.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const icon = (name, cls = "icon-sm") =>
  `<svg class="lucide ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS["circle-alert"]}</svg>`;
export const uid = (p = "id") => p + "-" + Math.random().toString(36).slice(2, 9);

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

export function relDays(n) {
  if (n < 0) return `prije ${-n} ${-n === 1 ? "dan" : "dana"}`;
  if (n === 0) return "danas";
  if (n === 1) return "sutra";
  return `za ${n} dana`;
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
