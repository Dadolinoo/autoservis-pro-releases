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
