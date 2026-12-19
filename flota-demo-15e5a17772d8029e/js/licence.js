/* Licenca Flote (meka provjera): DHF1 ključ iz licencnog registra (program=flota) za kod tvrtke.
   Bez ključa: 15 dana probe; nakon isteka licence još 5 dana. Program se ne zaključava (meki način), samo upozorava.
   Ključ potpisuje samo DH-Logix Admin; ovdje se provjerava javnim ključem (njime se ključ ne može stvoriti). */
import { FN_REGISTRY, SUPABASE_KEY, DEMO_PAKET } from "./config.js";

export const TRIAL_DAYS = 15, GRACE_DAYS = 5, WARN_DAYS = 7;
export const LICENCE_TEXT = "Licencni ključ dobivate od DH-Logixa. Program 15 dana radi probno, a nakon isteka licence još 5 dana.";
const PUBLIC_KEY_B64 = "MCowBQYDK2VwAyEAZwJFWEYPeyQhzKoqKnRaExuAs7AxOjOQrz5mfh63WzA=";
const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const DAY = 86400000;

const ymd = (d) => { const x = new Date(d); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const utc = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const diffDays = (a, b) => Math.round((utc(a) - utc(b)) / DAY);
export const addDaysStr = (s, n) => new Date(utc(s) + n * DAY).toISOString().slice(0, 10);
const normCode = (c) => String(c || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
const checkChar = (s15) => { let sum = 0; for (let i = 0; i < s15.length; i++) sum += (ALPHA.indexOf(s15[i]) + 1) * (i + 3); return ALPHA[sum % 32]; };
export const validCode = (c) => { const n = normCode(c); return n.length === 16 && [...n].every((ch) => ALPHA.includes(ch)) && checkChar(n.slice(0, 15)) === n[15]; };

/** Isto kao Knjigovodstvo: trial | active | expiring | grace | expired. */
export function computeStatus({ today, trialEnd, license }) {
  const mode = license ? "license" : "trial";
  const end = license ? license.expires : trialEnd;
  const daysLeft = diffDays(end, today) + 1;
  let state, graceLeft = 0;
  if (daysLeft >= 1) state = mode === "trial" ? "trial" : daysLeft <= WARN_DAYS ? "expiring" : "active";
  else { const over = -daysLeft + 1; if (over <= GRACE_DAYS) { state = "grace"; graceLeft = GRACE_DAYS - over + 1; } else state = "expired"; }
  return { mode, state, daysLeft: Math.max(0, daysLeft), expires: end, graceLeft };
}

const b64uBytes = (s) => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, ""); const b = atob(t.padEnd(Math.ceil(t.length / 4) * 4, "=")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
let pub = null;
async function verifySig(key) {
  try {
    pub ||= await crypto.subtle.importKey("spki", b64uBytes(PUBLIC_KEY_B64), { name: "Ed25519" }, false, ["verify"]);
    const [p, body, sig] = key.split(".");
    return await crypto.subtle.verify({ name: "Ed25519" }, pub, b64uBytes(sig), new TextEncoder().encode(p + "." + body));
  } catch { return null; } // preglednik bez Ed25519: oslanjamo se na registar (on potpis već provjerava)
}
/** Payload DHF1 ključa ako vrijedi za ovaj kod tvrtke, inače null. */
export async function checkKey(key, code) {
  const k = String(key || "").replace(/\s+/g, ""); const parts = k.split(".");
  if (parts.length !== 3 || parts[0] !== "DHF1") return null;
  let p; try { p = JSON.parse(new TextDecoder().decode(b64uBytes(parts[1]))); } catch { return null; }
  if (!p || p.program !== "flota" || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.expires || ""))) return null;
  const codes = (Array.isArray(p.machineIds) ? p.machineIds : [p.machineId]).map(normCode);
  if (!codes.includes(normCode(code))) return null;
  if ((await verifySig(k)) === false) return null;
  return p;
}

const CK = (code) => "dh-logix-flota.licenca." + normCode(code);
/** Povuci ključ iz registra (meko: bez veze vrijedi zadnji poznati). */
export async function refreshLicence(code, { fetchImpl = fetch } = {}) {
  if (DEMO_PAKET === "ogledni" || globalThis.FLOTA_DEMO_MODE === "ogledni") return null; // ogledni način: bez mreže
  if (!validCode(code)) return null;
  try {
    const r = await fetchImpl(FN_REGISTRY, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY }, body: JSON.stringify({ action: "keyForMachine", machineCode: code, program: "flota" }) });
    const j = await r.json();
    let lic = null;
    if (j && j.ok && j.found && !j.revoked) { const p = await checkKey(j.key, code); if (p) lic = { expires: p.expires, licenseId: p.licenseId || null, shopName: p.shopName || null }; }
    const rec = { lic, checkedAt: new Date().toISOString(), revoked: !!(j && j.revoked) };
    try { localStorage.setItem(CK(code), JSON.stringify(rec)); } catch { /* nije bitno */ }
    return rec;
  } catch { return cachedLicence(code); }
}
export function cachedLicence(code) { try { return JSON.parse(localStorage.getItem(CK(code)) || "null"); } catch { return null; } }

export function statusFor(tenant, rec = cachedLicence(tenant.licenceCode), now = new Date()) {
  const today = ymd(now);
  const trialStart = tenant.trialStart || today;
  return { ...computeStatus({ today, trialEnd: addDaysStr(trialStart, TRIAL_DAYS - 1), license: (rec && rec.lic) || null }), checkedAt: (rec && rec.checkedAt) || null };
}

const fmt = (s) => { const [y, m, d] = s.split("-"); return Number(d) + ". " + Number(m) + ". " + y + "."; };
export function statusText(s) {
  const dana = (n) => n + " " + (n === 1 ? "dan" : "dana");
  if (s.state === "trial") return { tone: "warning", text: "Probno razdoblje: još " + dana(s.daysLeft) + "." };
  if (s.state === "active") return { tone: "ok", text: "Licenca vrijedi do " + fmt(s.expires) + "." };
  if (s.state === "expiring") return { tone: "warning", text: "Licenca ističe " + fmt(s.expires) + " (još " + dana(s.daysLeft) + ")." };
  if (s.state === "grace") return { tone: "danger", text: (s.mode === "trial" ? "Probno razdoblje je isteklo" : "Licenca je istekla") + ". Program radi još " + dana(s.graceLeft) + "." };
  return { tone: "danger", text: (s.mode === "trial" ? "Probno razdoblje" : "Licenca") + " i dodatnih 5 dana su istekli. Javite se DH-Logixu." };
}
