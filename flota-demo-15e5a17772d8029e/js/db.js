/* Oblak: prijava (Supabase Auth), učitavanje podataka tvrtke i red čekanja izmjena (radi i bez veze, šalje kad se veza vrati). */
import { SUPABASE_URL, SUPABASE_KEY, FN_USERS, LOGIN_DOMAIN, RECEIPT_BUCKET } from "./config.js";

let sb = null;
export function client() {
  if (!sb) {
    const lib = globalThis.supabase;
    if (!lib?.createClient) throw new Error("Supabase klijent nije učitan.");
    sb = lib.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "dh-logix-flota.auth" } });
  }
  return sb;
}
export const emailOf = (u) => String(u || "").trim().toLowerCase() + "@" + LOGIN_DOMAIN;

export async function session() { const { data } = await client().auth.getSession(); return data.session || null; }
export async function signIn(username, password) {
  const { data, error } = await client().auth.signInWithPassword({ email: emailOf(username), password });
  if (error) throw new Error(/invalid/i.test(error.message) ? "Pogrešno korisničko ime ili lozinka." : /fetch|network/i.test(error.message) ? "Nema veze s internetom." : "Prijava nije uspjela.");
  return data.session;
}
export async function signOut() { try { await client().auth.signOut(); } catch { /* bez veze: lokalno ipak odjavi */ } }

/** Poziv edge funkcije flota-users (korisnici tvrtke). */
export async function usersFn(body) {
  const s = await session();
  const r = await fetch(FN_USERS, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + (s?.access_token || SUPABASE_KEY) }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { /* prazno */ }
  if (!r.ok || !j?.ok) throw new Error(j?.error || "Poslužitelj nije dostupan.");
  return j;
}

async function all(q, signal) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    if (signal?.aborted) return null;
    const { data, error } = await q().range(from, from + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out;
    if (signal?.aborted) return null;
  }
}

/** Sve što prijavljeni korisnik smije vidjeti (RLS odlučuje). */
export async function fetchAll(userId, signal) {
  const c = client();
  let mq = c.from("flota_members").select("*").eq("user_id", userId);
  const { data: me, error: e1 } = await mq.maybeSingle();
  if (e1) throw e1;
  if (!me) { const e = new Error("Korisnik nije povezan ni s jednom tvrtkom."); e.noMember = true; throw e; }
  if (!me.active) { const e = new Error("Prijava je isključena. Javi se administratoru."); e.noMember = true; throw e; }
  const [company, members, branches, vehicles, records, memberBranches] = await Promise.all([
    c.from("flota_companies").select("*").eq("id", me.company_id).single().then((r) => { if (r.error) throw r.error; return r.data; }),
    all(() => c.from("flota_members").select("*").order("name"), signal), // PER-142: uz prava voditelja (rights)
    all(() => c.from("flota_branches").select("*").order("sort").order("name"), signal),
    all(() => c.from("flota_vehicles").select("*").order("id"), signal),
    all(() => c.from("flota_records").select("*").order("updated_at", { ascending: false }), signal),
    // P1-3: poslovnice voditelja (uprava vidi sve, voditelj svoje); prije migracije tablice nema → prazno
    all(() => c.from("flota_member_branches").select("user_id, branch_id"), signal).catch(() => []),
  ]);
  if ([members, branches, vehicles, records, memberBranches].includes(null)) return null; // odjava usred učitavanja
  return { me, company, members, branches, vehicles, records, memberBranches };
}

/** P1-3: uprava dodjeljuje ulogu (admin = Uprava, voditelj, vozac) i poslovnice voditelja (RPC flota_set_member, provjera u bazi). */
export async function setMember(userId, role, branches) {
  const { error } = await client().rpc("flota_set_member", { p_user: userId, p_role: role, p_branches: branches || [] });
  if (error) throw new Error(error.message || "Spremanje nije uspjelo.");
}

/** PER-142: Uprava postavlja prava voditelja { modul: ["pregled","unos","izmjena","odobravanje"] }; null = zadana prava. Provjera u bazi (RPC flota_set_rights). */
export async function setRights(userId, rights) {
  const { data, error } = await client().rpc("flota_set_rights", { p_user: userId, p_rights: rights });
  if (error) throw new Error(error.message || "Spremanje prava nije uspjelo.");
  return data;
}
/** PER-142: potvrda ili vraćanje unosa vozača (RPC flota_review_record; baza provjerava pravo odobravanja i poslovnicu). */
export async function reviewRecord(id, decision, reason) {
  const { data, error } = await client().rpc("flota_review_record", { p_id: id, p_decision: decision, p_reason: reason || null });
  if (error) throw new Error(error.message || "Spremanje nije uspjelo.");
  return data;
}

/* ---------- Uživo (Supabase Realtime) ---------- */
/* Obavijest o novom kvaru/šteti/primopredaji: pretplata na izmjene flota_records svoje tvrtke. Poslužitelj šalje samo retke koje
   prijavljeni korisnik smije čitati (RLS). Vraća funkciju za prekid pretplate. onChange() = stigla izmjena; onStatus(ok) = stanje veze. */
export function watchRecords(companyId, onChange, onStatus) {
  const c = client();
  let ch = null;
  try {
    ch = c.channel("flota-records-" + companyId + "-" + Math.random().toString(36).slice(2, 8))
      .on("postgres_changes", { event: "*", schema: "public", table: "flota_records", filter: "company_id=eq." + companyId }, () => { try { onChange(); } catch (e) { console.warn(e); } })
      .subscribe((status) => onStatus?.(status === "SUBSCRIBED", status));
  } catch (e) { console.warn("Pretplata uživo nije uspjela", e?.message || e); onStatus?.(false); }
  return () => { if (ch) { try { c.removeChannel(ch); } catch { /* već zatvoreno */ } ch = null; } };
}

/* ---------- Red čekanja ---------- */
const OB_KEY = (uid) => "dh-logix-flota.outbox." + uid;
export const outbox = {
  uid: null, list: [],
  load(uid) { this.uid = uid; try { this.list = JSON.parse(localStorage.getItem(OB_KEY(uid)) || "[]"); } catch { this.list = []; } },
  persist() { if (!this.uid) return; try { localStorage.setItem(OB_KEY(this.uid), JSON.stringify(this.list)); } catch (e) { console.warn("Red čekanja nije spremljen", e); } },
  /** op: ins | upd | del; table: flota_vehicles | flota_records | flota_companies | flota_branches; row = puni red (za ins/upd). */
  push(op, table, id, row) {
    const i = this.list.findIndex((x) => x.table === table && x.id === id);
    if (i >= 0) {
      const ex = this.list[i];
      if (op === "del") { if (ex.op === "ins") this.list.splice(i, 1); else this.list[i] = { op, table, id }; }
      else { ex.row = row; if (ex.op === "del") ex.op = "upd"; }
    } else this.list.push({ op, table, id, row });
    this.persist();
  },
  get size() { return this.list.length; },
};

const isNet = (e) => !e?.code && /fetch|network|load failed|timeout/i.test(String(e?.message || e));
const keyCols = (table, companyId, id) => table === "flota_companies" ? { id: companyId } : { company_id: companyId, id };

let flushing = null;
/** Pošalji red čekanja. Mrežna greška = stani i pokušaj kasnije; odbijeno (RLS) = makni iz reda i javi. */
export function flush(companyId, onRejected) {
  if (flushing) return flushing;
  flushing = (async () => {
    const c = client(); let sent = 0;
    while (outbox.list.length) {
      const it = outbox.list[0];
      try {
        const k = keyCols(it.table, companyId, it.id);
        let res;
        if (it.op === "del") res = await c.from(it.table).delete().match(k);
        else if (it.op === "ins") {
          res = await c.from(it.table).insert(it.row);
          if (res.error?.code === "23505") res = await c.from(it.table).update(it.row).match(k);
        } else res = await c.from(it.table).update(it.row).match(k);
        if (res.error) { if (isNet(res.error)) break; console.warn("Izmjena odbijena", it.table, it.op, res.error.message); onRejected?.(it, res.error); }
        outbox.list.shift(); outbox.persist(); sent++;
      } catch (e) { if (isNet(e)) break; console.warn("Izmjena nije poslana", e); outbox.list.shift(); outbox.persist(); }
    }
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}

/* ---------- Fotografije računa (privatni bucket, putanja tvrtka/korisnik/datoteka) ---------- */
export async function uploadReceipt(companyId, userId, blob) {
  const path = companyId + "/" + userId + "/" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
  const { error } = await client().storage.from(RECEIPT_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return path;
}
const urlCache = new Map();
export async function receiptUrl(path) {
  const hit = urlCache.get(path); if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await client().storage.from(RECEIPT_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 3300e3 });
  return data.signedUrl;
}

/* ---------- PER-142: poruke i zahtjevi vozačima (RPC; baza provjerava uloge i prava) ---------- */
async function rpc(name, args) {
  const { data, error } = await client().rpc(name, args);
  if (error) throw new Error(error.message || "Spremanje nije uspjelo.");
  return data;
}
export const sendMessage = (to, text, thread) => rpc("flota_send_message", { p_to: to, p_text: text, p_thread: thread || null });
export const readMessage = (id) => rpc("flota_read_message", { p_id: id });
export const createRequest = (driver, vehicle, text, items, due) => rpc("flota_create_request", { p_driver: driver, p_vehicle: vehicle, p_text: text, p_items: items || [], p_due: due || null });
export const answerRequest = (id, photos, items, note) => rpc("flota_answer_request", { p_id: id, p_photos: photos, p_items: items, p_note: note || null });
export const reviewRequest = (id, decision, reason) => rpc("flota_review_request", { p_id: id, p_decision: decision, p_reason: reason || null });
