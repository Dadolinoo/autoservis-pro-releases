/* Oblak: prijava (Supabase Auth), učitavanje podataka tvrtke i red čekanja izmjena (radi i bez veze, šalje kad se veza vrati). */
import { SUPABASE_URL, SUPABASE_KEY, FN_USERS, LOGIN_DOMAIN, RECEIPT_BUCKET } from "./config.js";
import * as demo from "./demo.js";

/** Ogledni način (samo demo kopija s js/demo-mode.js): sve ostaje u pregledniku, nema veze s bazom (FLT-008). */
export const isDemo = demo.IS_DEMO;
export async function demoSignIn(role) { if (!isDemo) throw new Error("Nije ogledni način."); return demo.signInAs(role); }

let sb = null;
export function client() {
  if (isDemo) throw new Error("Ogledni način nema vezu s bazom.");
  if (!sb) {
    const lib = globalThis.supabase;
    if (!lib?.createClient) throw new Error("Supabase klijent nije učitan.");
    sb = lib.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "dh-logix-flota.auth" } });
  }
  return sb;
}
export const emailOf = (u) => String(u || "").trim().toLowerCase() + "@" + LOGIN_DOMAIN;

export async function session() { if (isDemo) return demo.session(); const { data } = await client().auth.getSession(); return data.session || null; }
export async function signIn(username, password) {
  if (isDemo) throw new Error("U oglednom načinu ulazi se gumbom „Uđi kao admin” ili „Uđi kao vozač”.");
  const { data, error } = await client().auth.signInWithPassword({ email: emailOf(username), password });
  if (error) throw new Error(/invalid/i.test(error.message) ? "Pogrešno korisničko ime ili lozinka." : /fetch|network/i.test(error.message) ? "Nema veze s internetom." : "Prijava nije uspjela.");
  return data.session;
}
export async function signOut() { if (isDemo) return demo.signOut(); try { await client().auth.signOut(); } catch { /* bez veze: lokalno ipak odjavi */ } }

/** Poziv edge funkcije flota-users (korisnici tvrtke). */
export async function usersFn(body) {
  if (isDemo) return demo.usersFn(body);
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
  if (isDemo) return signal?.aborted ? null : demo.fetchAll(userId);
  const c = client();
  let mq = c.from("flota_members").select("*").eq("user_id", userId);
  const { data: me, error: e1 } = await mq.maybeSingle();
  if (e1) throw e1;
  if (!me) { const e = new Error("Korisnik nije povezan ni s jednom tvrtkom."); e.noMember = true; throw e; }
  if (!me.active) { const e = new Error("Prijava je isključena. Javi se administratoru."); e.noMember = true; throw e; }
  const [company, members, branches, vehicles, records] = await Promise.all([
    c.from("flota_companies").select("*").eq("id", me.company_id).single().then((r) => { if (r.error) throw r.error; return r.data; }),
    all(() => c.from("flota_members").select("user_id, username, name, role, active, branch_id").order("name"), signal),
    all(() => c.from("flota_branches").select("*").order("sort").order("name"), signal),
    all(() => c.from("flota_vehicles").select("*").order("id"), signal),
    all(() => c.from("flota_records").select("*").order("updated_at", { ascending: false }), signal),
  ]);
  if ([members, branches, vehicles, records].includes(null)) return null; // odjava usred učitavanja
  return { me, company, members, branches, vehicles, records };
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
  if (isDemo) { flushing = demo.flush(outbox).finally(() => { flushing = null; }); return flushing; }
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
  if (isDemo) return demo.uploadReceipt(companyId, userId, blob);
  const path = companyId + "/" + userId + "/" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
  const { error } = await client().storage.from(RECEIPT_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return path;
}
const urlCache = new Map();
export async function receiptUrl(path) {
  if (isDemo) return demo.receiptUrl(path);
  const hit = urlCache.get(path); if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await client().storage.from(RECEIPT_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 3300e3 });
  return data.signedUrl;
}
