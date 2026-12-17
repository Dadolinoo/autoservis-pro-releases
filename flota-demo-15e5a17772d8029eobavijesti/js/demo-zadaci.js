/* DEMO 17.12.2026: Zadaci / zahtjevi vozaču BEZ migracije produkcijske baze.
   Umjesto RPC funkcija (flota_create_request, flota_answer_request, flota_review_request) koje na produkciji ne postoje,
   koriste se obični zapisi kroz postojeća pravila pristupa (vidi store.js toRow):
   - zahtjev uprave  -> zbirka 'dokumenti', driver_id = vozač (vozač ga smije čitati, samo uprava mijenjati)
   - odgovor vozača -> novi zapis zbirke 'stete' (vozač smije unositi svoje zapise), vehicle_id prazan da ne ovisi o zaduženju vozila
   Provjere su iste kao u izvornoj funkciji; baza ih ne provjerava dodatno (demo, samo demo tvrtka). */
import { store } from "./store.js";
import * as db from "./db.js";

const now = () => new Date().toISOString();
const fail = (m) => { throw new Error(m); };

async function send(confirmId) {
  const sent = await db.flush(store.meta.companyId);
  if (store.pending) fail("Nema veze s internetom ili spremanje nije uspjelo. Pokušaj ponovno.");
  // Odbijeni upis (RLS/provjera) flush makne iz reda bez greške; zato potvrdi da je zapis stvarno u bazi.
  if (confirmId) {
    const { data, error } = await db.client().from("flota_records").select("id").eq("company_id", store.meta.companyId).eq("id", confirmId).maybeSingle();
    if (error || !data) fail("Baza nije spremila zapis. Ništa nije poslano – pokušaj ponovno ili javi administratoru.");
  }
  return sent;
}

export async function createRequest(driver, vehicle, text, items) {
  if (store.role !== "admin" || !store.isUprava) fail("Nemaš pravo slanja zahtjeva vozačima.");
  const d = store.tenant.users.find((u) => u.id === driver && u.dbRole === "vozac" && u.active !== false);
  if (!d) fail("Vozač nije pronađen.");
  if (vehicle && !store.raw("vozila").some((v) => v.id === vehicle)) fail("Vozilo nije pronađeno.");
  const t = String(text || "").trim(); if (!t) fail("Upiši što vozač treba napraviti.");
  const its = (items || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 20).map((x) => ({ t: x.slice(0, 120), ok: null }));
  const id = "zah-" + crypto.randomUUID().replace(/-/g, "");
  store.add("zahtjevi", { id, driverId: driver, vehicleId: vehicle || null, text: t.slice(0, 1000), items: its, stanje: "poslano",
    from: store.user.id, fromName: store.user.name, at: now(), photos: [], povijest: [] });
  await send(id);
  return id;
}

export async function answerRequest(id, photos, items, note) {
  const z = store.find("zahtjevi", id);
  if (!z || store.role === "admin" || z.driverId !== store.user.id) fail("Zahtjev nije pronađen.");
  const view = merged(z);
  if (!["poslano", "vraceno"].includes(view.stanje)) fail("Zahtjev je već odgovoren.");
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 6) fail("Dodaj 1 do 6 fotografija vozila.");
  for (const ph of photos) if (!/^data:image\/(jpeg|png|webp);base64,/.test(ph)) fail("Neispravna fotografija.");
  const n = (z.items || []).length;
  if (n && (!Array.isArray(items) || items.length !== n || items.some((x) => typeof x !== "boolean"))) fail("Označi svaku točku (uredno / nije uredno).");
  const zid = "zod-" + crypto.randomUUID().replace(/-/g, "");
  store.add("zahtjevOdgovori", { id: zid, requestId: id, driverId: store.user.id,
    photos, itemOk: n ? items : [], note: String(note || "").trim().slice(0, 500) || null, at: now() });
  await send(zid);
}

export async function reviewRequest(id, decision, reason) {
  if (store.role !== "admin" || !store.isUprava) fail("Nemaš pravo pregleda odgovora.");
  const z = store.find("zahtjevi", id); if (!z) fail("Zahtjev nije pronađen.");
  if (merged(z).stanje !== "odgovoreno") fail("Vozač još nije odgovorio ili je odgovor već pregledan.");
  if (!["prihvati", "vrati"].includes(decision)) fail("Neispravna odluka.");
  const r = String(reason || "").trim(); if (decision === "vrati" && !r) fail("Upiši razlog vraćanja.");
  store.update("zahtjevi", id, { stanje: decision === "prihvati" ? "prihvaceno" : "vraceno", razlog: decision === "vrati" ? r.slice(0, 300) : null,
    reviewedBy: store.user.id, reviewedByName: store.user.name, reviewedAt: now() });
  await send();
}

/** Zahtjev + zadnji odgovor vozača. Odgovor nakon vraćanja ponovno otvara pregled. */
export function merged(z) {
  const ans = store.raw("zahtjevOdgovori").filter((a) => a.requestId === z.id).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const last = ans[ans.length - 1];
  if (!last) return z;
  const items = (z.items || []).map((it, i) => ({ ...it, ok: typeof last.itemOk?.[i] === "boolean" ? last.itemOk[i] : it.ok ?? null }));
  let stanje = z.stanje;
  if (stanje === "poslano") stanje = "odgovoreno";
  else if (stanje === "vraceno" && String(last.at) > String(z.reviewedAt || "")) stanje = "odgovoreno";
  return { ...z, items, photos: last.photos || [], note: last.note || null, answeredAt: last.at, stanje };
}
