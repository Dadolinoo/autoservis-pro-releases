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
/** Runda 7 (Monjo): pri odjavi brišu se zapisi o potvrdama (zadnje.*) ovog preglednika. */
let confEpoch = 0;
export function clearConfirmations() { confEpoch++; try { const ks = []; for (let i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i)); for (const k of ks) if (k && k.startsWith("dh-logix-flota.zadnje.")) localStorage.removeItem(k); } catch { /* bez localStorage */ } }
export async function signOut() { clearConfirmations(); if (isDemo) return demo.signOut(); try { await client().auth.signOut(); } catch { /* bez veze: lokalno ipak odjavi */ } }

/** Poziv edge funkcije flota-users (korisnici tvrtke). */
export async function usersFn(body) {
  if (isDemo) return demo.usersFn(body);
  const s = await session();
  const r = await fetch(FN_USERS, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + (s?.access_token || SUPABASE_KEY) }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { /* prazno */ }
  if (!r.ok || !j?.ok) throw new Error(j?.error || "Poslužitelj nije dostupan.");
  return j;
}

const withSignal = (q, signal) => (signal && typeof q?.abortSignal === "function" ? q.abortSignal(signal) : q);

async function all(q, signal) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    if (signal?.aborted) return null;
    const { data, error } = await withSignal(q().range(from, from + 999), signal);
    if (signal?.aborted) return null;
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out;
    if (signal?.aborted) return null;
  }
}

/** Sve što prijavljeni korisnik smije vidjeti (RLS odlučuje). */
export async function fetchAll(userId, signal) {
  if (isDemo) return signal?.aborted ? null : demo.fetchAll(userId);
  if (signal?.aborted) return null;
  const c = client();
  let mq = withSignal(c.from("flota_members").select("*").eq("user_id", userId), signal);
  const { data: me, error: e1 } = await mq.maybeSingle();
  if (signal?.aborted) return null;
  if (e1) throw e1;
  if (!me) { const e = new Error("Korisnik nije povezan ni s jednom tvrtkom."); e.noMember = true; throw e; }
  if (!me.active) { const e = new Error("Prijava je isključena. Javi se administratoru."); e.noMember = true; throw e; }
  const [company, members, branches, vehicles, records, memberBranches] = await Promise.all([
    withSignal(c.from("flota_companies").select("*").eq("id", me.company_id), signal).single().then((r) => { if (signal?.aborted) return null; if (r.error) throw r.error; return r.data; }),
    all(() => c.from("flota_members").select("*").order("name"), signal), // PER-142: uz prava voditelja (rights)
    all(() => c.from("flota_branches").select("*").order("sort").order("name"), signal),
    all(() => c.from("flota_vehicles").select("*").order("id"), signal),
    all(() => c.from("flota_records").select("*").order("updated_at", { ascending: false }), signal),
    // P1-3: poslovnice voditelja (uprava vidi sve, voditelj svoje); prije migracije tablice nema → prazno
    all(() => c.from("flota_member_branches").select("user_id, branch_id"), signal).catch(() => []),
  ]);
  if (signal?.aborted || [company, members, branches, vehicles, records, memberBranches].includes(null)) return null; // odjava usred učitavanja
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
  if (error) {
    const err = new Error(error.message || "Spremanje nije uspjelo.");
    if (error.code) err.code = error.code;
    if (error.status) err.status = error.status;
    throw err;
  }
  return data;
}

/* ---------- Uživo (Supabase Realtime) ---------- */
/* Obavijest o novom kvaru/šteti/primopredaji/zadatku: pretplata na izmjene flota_records svoje tvrtke. Poslužitelj šalje samo retke koje
   prijavljeni korisnik smije čitati (RLS). Prije subscribe() postavlja se autentificirani JWT na Realtime klijent (setAuth) kako kanal ne bi
   krenuo s anon ključem (uzrok propuštenih događaja nakon osvježavanja stranice, #12), te se prati TOKEN_REFRESHED. Vraća funkciju za prekid. */
export function isLiveConnected() {
  if (isDemo || !sb) return false;
  return typeof sb.realtime?.isConnected === "function" ? !!sb.realtime.isConnected() : true;
}

export function watchRecords(companyId, onChange, onStatus) {
  if (isDemo) { onStatus?.(false, "DEMO"); return () => {}; }
  const c = client();
  let ch = null;
  let authSub = null;
  let stopped = false;

  const subscribeChannel = () => {
    if (stopped) return;
    try {
      const created = c.channel("flota-records-" + companyId + "-" + Math.random().toString(36).slice(2, 8))
        .on("postgres_changes", { event: "*", schema: "public", table: "flota_records", filter: "company_id=eq." + companyId }, () => {
          if (stopped) return;
          try { onChange(); } catch (e) { console.warn(e); }
        })
        .subscribe((status) => {
          if (stopped) return;
          onStatus?.(status === "SUBSCRIBED", status);
        });
      ch = created;
      if (stopped && ch) {
        try { c.removeChannel(ch); } catch { /* već zatvoreno */ }
        ch = null;
      }
    } catch (e) {
      console.warn("Pretplata uživo nije uspjela", e?.message || e);
      if (!stopped) onStatus?.(false, "CHANNEL_ERROR");
    }
  };

  if (typeof c.auth?.onAuthStateChange === "function" && typeof c.realtime?.setAuth === "function") {
    try {
      const res = c.auth.onAuthStateChange((event, ses) => {
        if (stopped) return;
        if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && ses?.access_token) {
          Promise.resolve(c.realtime.setAuth(ses.access_token)).catch((e) => console.warn("Realtime setAuth nije uspio", e?.message || e));
        }
      });
      authSub = res?.data?.subscription || null;
    } catch (e) { console.warn("Realtime auth praćenje nije uspjelo", e?.message || e); }
  }

  const needsAuthPrep = typeof c.realtime?.setAuth === "function" && typeof c.auth?.getSession === "function";
  if (!needsAuthPrep) {
    subscribeChannel();
  } else {
    (async () => {
      try {
        const { data } = await c.auth.getSession();
        if (stopped) return;
        const token = data?.session?.access_token;
        if (!token) { onStatus?.(false, "NO_SESSION"); return; }
        await c.realtime.setAuth(token);
        if (stopped) return;
        subscribeChannel();
      } catch (e) {
        console.warn("Realtime prijava nije uspjela", e?.message || e);
        if (!stopped) onStatus?.(false, "AUTH_ERROR");
      }
    })();
  }

  return () => {
    stopped = true;
    if (authSub) { try { authSub.unsubscribe(); } catch { /* već zatvoreno */ } authSub = null; }
    if (ch) { try { c.removeChannel(ch); } catch { /* već zatvoreno */ } ch = null; }
  };
}


/* ---------- Red čekanja ---------- */
/* Stanja unosa (FLT-001/002): (1) nije spremljen – push baca LocalSaveError i ništa se ne mijenja; (2) spremljen na uređaju – u redu i u localStorageu;
   (3) potvrđen u oblaku – server je prihvatio baš poslanu verziju (v) pa je uklonjen iz reda. Odbijeni ostaje u redu s razlogom (rej) dok ga korisnik
   ne izmijeni ili ne pošalje ponovno; mrežna greška ništa ne označava. */
/* FLT-014: svaki zapis reda ima vlastiti ključ (dh-logix-flota.outbox.<uid>.<tablica>:<id>), pa kartice istog korisnika ne prepisuju
   tuđe neposlane unose; red se uvijek čita svjež iz localStoragea, potvrda/odbijanje dira samo ključ tog zapisa i samo ako je u njemu još
   ista verzija (v je jedinstvena oznaka, ne brojač po kartici); slanje je serijalizirano po korisniku (Web Locks, gdje postoje). */
const OB_OLD = (uid) => "dh-logix-flota.outbox." + uid;
const OB_PREFIX = (uid) => OB_OLD(uid) + ".";
const CACHE_KEY = (uid) => "dh-logix-flota.cache." + uid;
export class LocalSaveError extends Error {
  constructor(cause) { super("Unos nije spremljen na uređaju: lokalna pohrana je puna ili nedostupna. Oslobodite prostor (npr. obrišite stare fotografije u pregledniku) pa pokušajte ponovno."); this.name = "LocalSaveError"; this.localSave = true; this.cause = cause; }
}
let tick = 0;
const newV = () => Date.now().toString(36) + "-" + (++tick).toString(36) + "-" + Math.random().toString(36).slice(2, 10);
const newT = () => Date.now() * 1000 + (++tick % 1000);
/** Claude #1 2e: izmjena/brisanje bez poznate verzije (stavke iz verzije prije P1, zapisi iz stare kopije) šalje se s base = 1.
    Migracija 20261216210000 svim postojećim zapisima daje verziju 1, a svaka kasnija izmjena je podiže – pa takva stavka prolazi samo ako
    zapis od migracije nitko nije mijenjao; inače je vidljiv sukob (nikad tiho prepisivanje). Server izmjenu bez verzije odbija kao sukob. */
export const LEGACY_BASE = 1;
export const outbox = {
  uid: null, fly: null, lastError: null,
  /** FLT-015: true dok stari red (jedan ključ s popisom) nije potpuno prenesen u ključeve po zapisu – tada se ništa ne šalje. */
  migrationPending: false,
  /** FLT-016: odbijene verzije čiji razlog nije stao u pohranu (ključ → {v, rej}); samo u ovoj kartici, ne šalju se automatski. */
  blocked: new Map(),
  keyOf(table, id) { return OB_PREFIX(this.uid) + table + ":" + id; },
  readKey(k) { try { const j = JSON.parse(localStorage.getItem(k) || "null"); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; } },
  /** Trajno spremi jedan zapis (null = ukloni); kod pune pohrane jednom oslobodi lokalnu kopiju podataka iz oblaka pa pokuša opet. */
  writeKey(k, it) {
    if (!this.uid) return true;
    if (it === null) { try { localStorage.removeItem(k); } catch { /* nije bitno */ } return true; }
    const json = JSON.stringify(it);
    try { localStorage.setItem(k, json); return true; }
    catch (e) {
      this.lastError = e;
      try { if (localStorage.getItem(CACHE_KEY(this.uid)) !== null) { localStorage.removeItem(CACHE_KEY(this.uid)); localStorage.setItem(k, json); return true; } }
      catch (e2) { this.lastError = e2; }
      console.warn("Red čekanja nije spremljen", this.lastError);
      return false;
    }
  },
  load(uid) { this.uid = uid; this.blocked = new Map(); this.migrate(); },
  /** Zapisi starog formata (normalizirani), ili null ako starog ključa nema. */
  oldItems() {
    if (!this.uid) return null;
    let old = null; try { old = JSON.parse(localStorage.getItem(OB_OLD(this.uid)) || "null"); } catch { old = null; }
    if (!Array.isArray(old)) return null;
    return old.filter((x) => x?.table && x.id != null).map((x, i) => ({ ...x, v: String(x.v ?? "old-" + i), t: x.t ?? i + 1 }));
  },
  /** FLT-015: prijenos starog formata – idempotentan i siguran za ponavljanje: zapis koji već ima vlastiti ključ se ne dira,
      stari ključ (stara kopija) briše se tek kad su svi preneseni; dok prijenos nije dovršen red je unija obaju i ništa se ne šalje. */
  migrate() {
    const old = this.oldItems();
    if (!old) { this.migrationPending = false; return true; }
    let ok = true;
    for (const x of old) { const k = this.keyOf(x.table, x.id); if (this.readKey(k)) continue; if (!this.writeKey(k, x)) { ok = false; break; } }
    if (ok) { try { localStorage.removeItem(OB_OLD(this.uid)); } catch { ok = false; } }
    this.migrationPending = !ok;
    return ok;
  },
  /** Zapis starog formata za tablicu/id (samo dok prijenos nije dovršen). */
  oldItem(table, id) { return (this.oldItems() || []).find((x) => x.table === table && x.id === id) || null; },
  /** Aktualni red (svjež iz localStoragea, uključuje unose drugih kartica), poredan po vremenu unosa. */
  get list() {
    if (!this.uid) return [];
    const pre = OB_PREFIX(this.uid); const out = [];
    const seen = new Set();
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(pre)) { const it = this.readKey(k); if (it) { out.push(Object.defineProperty({ ...it }, "_k", { value: k, enumerable: false })); seen.add(k); } } }
    // FLT-015: dok stari ključ postoji, prikazuju se i njegovi još neprenesen zapisi (ništa ne „nestaje” iz prikaza)
    const old = this.oldItems();
    if (old) { this.migrationPending = true; for (const x of old) if (!seen.has(this.keyOf(x.table, x.id))) out.push(x); }
    // FLT-016: odbijene verzije čiji razlog nije spremljen prikazuju se kao odbijene (i ne šalju se automatski)
    const res = out.map((x) => { const b = !x.rej && this.blocked.get(x._k || this.keyOf(x.table, x.id)); return b && b.v === x.v ? { ...x, rej: b.rej, rejUnsaved: true } : x; });
    return res.sort((x, y) => (x.t || 0) - (y.t || 0));
  },
  set list(_) { /* red se uvijek čita iz localStoragea */ },
  persist() { return true; },
  /** op: ins | upd | del; table: flota_vehicles | flota_records | flota_companies | flota_branches; row = puni red (za ins/upd).
      Baca LocalSaveError ako se izmjena ne može trajno spremiti; tada red ostaje kakav je bio. Brisanje uvijek ide kao „del”
      (i za još neposlan upis), jer druga kartica možda baš šalje taj upis – brisanje nepostojećeg reda na serveru je bezopasno. */
  /** Ključ stavke po oznaci radnje (op-id = v): dvije kartice koje mijenjaju isti zapis imaju svaka svoju stavku (H). */
  findKey(it) {
    const pre = OB_PREFIX(this.uid);
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(pre)) { const x = this.readKey(k); if (x && x.table === it.table && x.id === it.id && x.v === it.v) return k; } }
    return null;
  },
  TAB: Math.random().toString(36).slice(2, 10),
  push(op, table, id, row, meta) {
    // Spaja se samo s ranijom NEPOSLANOM stavkom iste kartice za isti zapis koja se trenutačno ne šalje; stavka druge kartice se ne dira.
    // Claude #1 1a/1b: stavka koja je već bar jednom poslana (att) se NE spaja – server ju je možda spremio, a odgovor se izgubio;
    // spajanje bi novu izmjenu poslalo pod istom oznakom radnje pa bi server vratio raniji rezultat (replay) i nova izmjena bi se tiho izgubila.
    const mine = this.list.filter((x) => x.table === table && x.id === id && (x.tab === this.TAB || !x.tab) && !x.rej && !x.att && !(this.fly && this.fly.v === x.v));
    const ex = mine.length ? mine[mine.length - 1] : null;
    const k = ex ? this.findKey(ex) : null;
    const it = op === "del" ? { op, table, id } : { op: ex ? (ex.op === "del" ? "upd" : ex.op) : op, table, id, row: ex?.row && ex.op !== "del" ? { ...ex.row, ...row } : row };
    it.t = ex?.t ?? newT(); it.v = ex?.v ?? newV(); it.tab = this.TAB;
    // sync P1: op-id (it.v) je jedinstven po radnji; base = verzija zapisa prije izmjene; patch = samo promijenjena polja
    // Claude #1 2e: stavka bez base (iz verzije prije P1) zadržava „pretpostavljenu” verziju LEGACY_BASE, a ne trenutačnu verziju iz prikaza
    if (ex && ex.base !== undefined) it.base = ex.base; else if (ex && ex.op !== "ins") it.base = LEGACY_BASE; else if (meta && meta.base !== undefined) it.base = meta.base;
    // Claude runda 4: i brisanje pamti početno stanje (za odluku je li stavka nastala na temelju potvrđene izmjene, vidi sawConfirmed)
    if (op === "del") { const b = ex?.before ?? meta?.before; if (b) it.before = b; }
    if (op !== "del" && row) {
      const before = ex?.before ?? meta?.before ?? null;
      if (before) { it.before = before; it.patch = diffRow(before, it.row); } else if (ex?.patch) it.patch = ex.patch;
    }
    if (ex) { if (!this.writeKey(k || this.keyOf(table, id), it)) throw new LocalSaveError(this.lastError); return; }
    if (!this.writeKey(this.keyOf(table, id) + ":" + it.v, it)) throw new LocalSaveError(this.lastError);
  },
  /** Server je prihvatio poslanu verziju: makni je samo ako je u localStorageu još ista (novija izmjena, i iz druge kartice, ostaje). */
  /** sync P1: nakon potvrde vlastite izmjene (nova verzija na serveru) sljedeće izmjene istog zapisa iz ovog preglednika koje su
      pošle od iste (stare) verzije dobivaju novu verziju kao početnu – inače bi vlastita druga izmjena izgledala kao sukob.
      Izmjene sa starijom početnom verzijom ostaju kakve jesu (pravi sukob). Prikaz dobiva novu verziju preko onVersion. */
  rebase(it, ver) {
    for (const x of this.list) {
      if (x.table !== it.table || x.id !== it.id || x.v === it.v || x.rej || x.op === "ins") continue;
      // stavka bez base (prije P1) šalje se s LEGACY_BASE – usporedba po stvarno poslanoj verziji
      if (it.op === "ins" ? x.base != null : (x.base ?? LEGACY_BASE) !== (it.base ?? LEGACY_BASE)) continue;
      // Claude runda 3/4 (W1, X1, X2, X6): stavka druge kartice (ili ranije/kasnije sesije) dobiva novu verziju samo ako je nastala NA TEMELJU
      // potvrđene izmjene – njeno početno stanje (before) za sva polja potvrđene izmjene jednako je onome što je poslužitelj prihvatio.
      // Odluka je po sadržaju, ne po vremenu (ne ovisi o satu uređaja ni o spajanju stavki). Istovremena izmjena istog polja ostaje na staroj
      // verziji → poslužitelj javlja sukob (nikad tiho prepisivanje); različita polja se prebaziraju (obje izmjene ostaju).
      const causal = !x.tab || !it.tab || x.tab === it.tab || sawConfirmed(x, it);
      if (!causal && fieldsOverlap(x, it)) continue;
      const k = this.findKey(x); if (k) this.writeKey(k, { ...x, base: ver });
    }
    try { this.onVersion?.(it.table, it.id, ver, it); } catch { /* prikaz nije bitan za slanje */ }
  },
  ack(it) { const k = this.findKey(it); if (k) this.writeKey(k, null); },
  /** Server je odbio poslanu verziju: zadrži je s razlogom (ako u međuvremenu nije izmijenjena).
      Vraća {saved} ili null (verzija je u međuvremenu izmijenjena). FLT-016: ako razlog ne stane u pohranu, verzija se blokira u ovoj
      kartici (ne šalje se automatski) i vraća se saved:false da korisnik dobije upozorenje; razlog se sprema čim bude prostora. */
  reject(it, err) {
    const k = this.findKey(it); const ex = k ? this.readKey(k) : null; if (!ex || ex.v !== it.v) return null;
    const rej = { code: String(err?.code || ""), message: String(err?.message || err || "Nepoznata greška").slice(0, 300), at: new Date().toISOString(), n: (ex.rej?.n || 0) + 1 };
    if (this.writeKey(k, { ...ex, rej })) { this.blocked.delete(k); return { saved: true }; }
    this.blocked.set(k, { v: it.v, rej });
    return { saved: false };
  },
  /** FLT-016: pokušaj trajno spremiti razloge koji ranije nisu stali (ili ih zaboravi ako je zapis u međuvremenu izmijenjen/uklonjen). */
  persistBlocked() {
    for (const [k, b] of [...this.blocked]) { const ex = this.readKey(k); if (!ex || ex.v !== b.v || ex.rej) { this.blocked.delete(k); continue; } if (this.writeKey(k, { ...ex, rej: b.rej })) this.blocked.delete(k); }
  },
  /** FLT-018: vozilo ima neposlan (ili odbijen) ispravak kilometraže – dok nije potvrđen u oblaku, daljnja promjena km tog vozila bila bi
      spojena s njim pa bi početno stanje i prvi razlog bili izgubljeni, a server bi odbio cijeli zapis. */
  kmLocked(vehicleId) {
    return this.list.some((it) => { const f = it?.row?.data?.kmFix; return it.table === "flota_vehicles" && it.id === vehicleId && f && typeof f === "object" && it.row.km === f.to; });
  },
  /** FLT-019: vozilo ima u redu (neposlanu ili odbijenu) izmjenu s kilometražom, i to izmjenu postojećeg vozila (ne unos novog – za njega
      baza još nema stanje). Ispravak (smanjenje) tada bi se spojio s tom izmjenom pa bi mu početno stanje (from) bilo lokalno, a ne ono u bazi
      (npr. neposlano povećanje 120.000 → 120.100, pa ispravak „120.100 → 119.900”), i server bi ga odbio. Obična povećanja se ne blokiraju. */
  kmPending(vehicleId) {
    return this.list.some((x) => x.table === "flota_vehicles" && x.id === vehicleId && x.op === "upd" && x.row && x.row.km !== undefined);
  },
  /** „Pošalji ponovno”: odbijeni zapisi ponovno ulaze u slanje (Damirova odluka A: samo ručno ili pri izmjeni zapisa). */
  retryRejected() { let n = 0; for (const x of this.list) { if (!x.rej) continue; const k = this.findKey(x); if (!k) continue; if (x.rejUnsaved) this.blocked.delete(k); else { const { rej, rejUnsaved, ...rest } = x; this.writeKey(k, rest); } n++; } return n; },
  get size() { return this.list.length; },
  get pending() { return this.list.filter((x) => !x.rej).length; },
  get rejected() { return this.list.filter((x) => x.rej); },
};

/** Je li stavka x „vidjela” potvrđenu stavku it: x.before jednak je it.row za polja potvrđene izmjene (prijedlog Claude, runda 4).
    Monjo runda 5 (Y1): za izmjenu s popisom promijenjenih polja uspoređuju se samo polja koja diraju OBJE stavke – nepovezano polje
    (koje x ne mijenja) ne može biti prepisano jer se šalje samo patch. Brisanje i stavka bez patcha (puni red) i dalje traže sva polja. */
function patchKeys(p) { const s = new Set(); for (const k of Object.keys(p || {})) { if (k === "data" && p.data && typeof p.data === "object") for (const f of Object.keys(p.data)) s.add("data." + f); else s.add(k); } return s; }
function sawConfirmed(x, it) {
  if (!x.before || !it.patch || !it.row) return false;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const only = x.op === "upd" && x.patch ? patchKeys(x.patch) : null;
  for (const k of patchKeys(it.patch)) {
    if (only && !only.has(k)) continue;
    const [a, b] = k.startsWith("data.") ? [x.before.data?.[k.slice(5)], it.row.data?.[k.slice(5)]] : [x.before[k], it.row[k]];
    if (!same(a, b)) return false;
  }
  return true;
}
/** Runda 7 (Monjo – lokalno zadržavanje): potvrda u zadnje.* čuva samo vrijednosti promijenjenih polja (ne cijeli red). */
function confRow(it) {
  if (!it.patch || !it.row) return null;
  const o = {}; for (const k of patchKeys(it.patch)) { if (k.startsWith("data.")) { (o.data ||= {})[k.slice(5)] = it.row.data?.[k.slice(5)] ?? null; } else o[k] = it.row[k] ?? null; }
  return o;
}
/** Monjo runda 5 (Y2): je li prikaz (red iz trenutačnog prikaza kartice) već pokazivao vrijednosti potvrđene izmjene – sva polja. */
export function viewSaw(row, it) { return sawConfirmed({ op: "view", before: row }, it); }
/** Monjo runda 6 (Z1) – opće pravilo: kartica nikad ne drži verziju noviju od onoga što prikazuje. Prikaz smije prijeći na verziju ver
    potvrđene stavke it samo ako (1) je prikaz bio točno na verziji od koje je stavka pošla (kontinuitet – nema preskakanja neviđene verzije) i
    (2) za svako polje potvrđene izmjene prikaz pokazuje potvrđenu vrijednost ILI to polje pokriva stavka iz reda koja je već prebazirana na ver
    (prikaz pokazuje njenu noviju lokalnu vrijednost, a ona je nastala na temelju potvrđene). */
export function viewMayAdvance(viewVer, row, it, ver, pending) {
  if (!it) return true;
  if (it.op !== "ins" && (viewVer ?? LEGACY_BASE) !== (it.base ?? LEGACY_BASE)) return false;
  if (it.op === "ins") return true;
  if (!it.patch || !it.row || !row) return false;
  // Runda 7 (Claude W1, Monjo N1): polje je „pokriveno” samo ako PRIKAZ pokazuje vrijednost stavke iz reda koja ga pokriva (vlastita novija lokalna
  // vrijednost). Sama prisutnost tuđe stavke u zajedničkom redu nije dokaz da je kartica vidjela izmjenu – a ta stavka može biti odbijena.
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const covered = new Set();
  for (const x of pending || []) if (x.base === ver && x.patch && x.row && !x.rej) for (const k of patchKeys(x.patch)) {
    const [a, b] = k.startsWith("data.") ? [row.data?.[k.slice(5)], x.row.data?.[k.slice(5)]] : [row[k], x.row[k]];
    if (same(a, b)) covered.add(k);
  }
  for (const k of patchKeys(it.patch)) {
    if (covered.has(k)) continue;
    const [a, b] = k.startsWith("data.") ? [row.data?.[k.slice(5)], it.row.data?.[k.slice(5)]] : [row[k], it.row[k]];
    if (!same(a, b)) return false;
  }
  return true;
}
/** Diraju li dvije stavke isto polje? Brisanje i stavka bez popisa promijenjenih polja (stari puni red) diraju sve. */
function fieldsOverlap(a, b) {
  if (a.op === "del" || b.op === "del" || !a.patch || !b.patch) return true;
  const keys = (p) => { const s = new Set(); for (const k of Object.keys(p)) { if (k === "data" && p.data && typeof p.data === "object") for (const f of Object.keys(p.data)) s.add("data." + f); else s.add(k); } return s; };
  const A = keys(a.patch); for (const k of keys(b.patch)) if (A.has(k)) return true;
  return false;
}
function diffRow(before, after) {
  const p = {};
  for (const k of ["vehicle_id", "driver_id", "km", "branch_id"]) if (k in (after || {}) && JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after[k] ?? null)) p[k] = after[k];
  const d = {}; const bd = before?.data || {}; const ad = after?.data || {};
  for (const k of new Set([...Object.keys(bd), ...Object.keys(ad)])) if (JSON.stringify(bd[k] ?? null) !== JSON.stringify(ad[k] ?? null)) d[k] = ad[k] ?? null;
  if (Object.keys(d).length) p.data = d;
  return p;
}
const sameRow = (cur, row) => Object.keys(row || {}).every((f) => f === "updated_at" || JSON.stringify(cur[f] ?? null) === JSON.stringify(row[f] ?? null));
const isNet = (e) => !e?.code && /fetch|network|load failed|timeout/i.test(String(e?.message || e));
const keyCols = (table, companyId, id) => table === "flota_companies" ? { id: companyId } : { company_id: companyId, id };
const ZERO = { code: "FLOTA_0_ROWS", message: "Server nije izmijenio nijedan redak: zapis nije pronađen ili nemate ovlasti za tu izmjenu." };
/** Razlog odbijanja razumljiv korisniku. */
export function rejectReason(e) {
  const c = String(e?.code || "");
  const msg = String(e?.message || "");
  if (/^FLOTA: /.test(msg)) return msg.slice(7, 200); // poruka provjere u bazi (FLT-004/005)
  if (c === "42501") return "nemate ovlasti za ovu izmjenu";
  if (c === "FLOTA_0_ROWS") return "zapis nije pronađen ili nemate ovlasti za izmjenu";
  if (c === "23514" || c === "22P02" || c === "23502") return "podaci nisu ispravni";
  if (c === "23503") return "povezani zapis (npr. vozilo) ne postoji";
  return String(e?.message || e || "nepoznata greška").slice(0, 160);
}

/** Stari put (baza bez migracije, bez verzija): zastarjela izmjena druge kartice → sukob, ne šalje se. */
function staleOtherTab(it) {
  try { const z = JSON.parse(localStorage.getItem("dh-logix-flota.zadnje." + it.table + ":" + it.id) || "null"); return !!(z && it.op !== "ins" && z.v !== it.v && z.t > (it.t || 0) && (!it.tab || z.tab !== it.tab)); } catch { return false; }
}
const STALE = { error: { code: "FLOTA_SUKOB", message: "FLOTA: Zapis je u međuvremenu izmijenjen (druga kartica ili korisnik). Vaša izmjena je sačuvana – pregledajte sukob." }, data: [] };
async function sendOne(c, it, companyId) {
  const k = keyCols(it.table, companyId, it.id);
  if (typeof c.rpc === "function" && (it.table === "flota_records" || it.table === "flota_vehicles")) {
    const patch = it.op === "upd" ? (it.patch ?? it.row) : null;
    // oznaka radnje: nove stavke imaju jedinstven it.v; stare (prenesene iz starog reda, v = 1, 2, …) dobivaju stalnu oznaku iz zapisa i verzije
                const opId = typeof it.v === "string" && it.v.length >= 8 ? it.v : "old:" + (outbox.uid || "") + ":" + it.table + ":" + it.id + ":" + it.v;
                const r = await c.rpc("flota_apply_op", { p_op_id: opId, p_table: it.table, p_id: String(it.id), p_op: it.op, p_row: it.op === "ins" ? it.row : null, p_patch: patch, p_base: it.op === "ins" ? null : (it.base ?? LEGACY_BASE) });
    if (r.error && (r.error.code === "PGRST202" || /flota_apply_op/.test(r.error.message || "") && /not find|Could not/i.test(r.error.message || ""))) { /* baza bez migracije: stari put dolje */ }
    else if (r.error) return r;
    else {
      const st = r.data?.status;
      if (st === "ok") return { data: [{ id: it.id }], error: null, version: r.data?.version ?? r.data?.row?.version ?? null };
      if (st === "conflict") return { error: { code: "FLOTA_SUKOB", message: "FLOTA: Zapis je u međuvremenu izmijenio netko drugi (sukob). Vaša izmjena je sačuvana – pregledajte sukob." } };
      return { error: { code: "FLOTA_0_ROWS", message: "FLOTA: " + (r.data?.reason || "Server nije spremio izmjenu.") } };
    }
  }
  if (staleOtherTab(it)) return STALE;
  if (it.op === "del") return c.from(it.table).delete().match(k);
  if (it.op === "ins") {
    const r = await c.from(it.table).insert(it.row);
    if (r.error?.code !== "23505") return r;
    // D: izgubljen odgovor na upis – ponovljeni upis vraća 23505. Ne prepisujemo postojeći red (možda ga je drugi korisnik u međuvremenu izmijenio).
    // Ako je postojeći red jednak poslanom, upis je već spremljen; inače je sukob i unos ostaje u redu.
    try {
      const q = await c.from(it.table).select("*").match(k);
      const cur = Array.isArray(q?.data) ? q.data[0] : q?.data;
      if (cur && sameRow(cur, it.row)) return { data: [cur], error: null };
    } catch { /* nema čitanja */ }
    return { error: { code: "FLOTA_SUKOB", message: "FLOTA: Zapis s ovom oznakom već postoji i razlikuje se od vašeg unosa (sukob). Vaš unos je sačuvan u redu." }, data: [] };
  }
  // UPDATE koji RLS ne dopusti ne vraća grešku nego 0 redaka: tražimo id natrag i 0 redaka smatramo odbijanjem
  const r = await c.from(it.table).update(it.row).match(k).select("id");
  if (!r.error && Array.isArray(r.data) && r.data.length === 0) return { error: ZERO, data: [] };
  return r;
}

let flushing = null;
/** Pošalji red čekanja. Broji samo potvrđene. Mrežna greška = stani i pokušaj kasnije (ništa se ne označava);
    odbijeno ili nemrežna iznimka = zapis ostaje u redu s razlogom (rej) i javlja se onRejected. */
export function flush(companyId, onRejected) {
  if (flushing) return flushing;
  // (ova grana nema ogledni demo.js)
  const run = async () => {
    // FLT-015: djelomično preneseni red se ne šalje (prijenos se pokuša dovršiti; ako ne uspije, ništa se ne šalje)
    if (!outbox.migrate()) return 0;
    outbox.persistBlocked();
    const c = client(); let sent = 0; const tried = new Set(); const epoch0 = confEpoch, uid0 = outbox.uid;
    for (;;) {
      const it = outbox.list.find((x) => !x.rej && !tried.has(x.table + "\u0000" + x.id + "\u0000" + x.v));
      if (!it) break;
      tried.add(it.table + "\u0000" + it.id + "\u0000" + it.v);
      let err = null;
      // E (Claude runda 2, V8/V8b/V9): klijentska provjera „druga kartica” (zadnje.*) više se ne radi prije slanja. Nakon ponovnog učitavanja
      // stavka prethodne sesije istog uređaja imala je drugi tab, pa je vlastita sljedeća izmjena bila lažno označena kao sukob.
      // Na putu kroz flota_apply_op odlučuje poslužitelj (provjera verzije). Provjera zadnje.* ostaje samo za stari put bez verzija (baza bez migracije), vidi sendOne.
      const sendT = newT();
      outbox.fly = it;
      // Claude #1 1a/1b: stavka je poslana bar jednom – nova izmjena istog zapisa ide kao nova stavka s novom oznakom radnje
      if (!it.att) { const k0 = outbox.findKey(it); const cur = k0 && outbox.readKey(k0); if (cur && cur.v === it.v) outbox.writeKey(k0, { ...cur, att: 1 }); }
      let newVer = null;
      try { if (!err) { const res = await sendOne(c, it, companyId); err = res?.error || null; newVer = res?.version ?? null; } }
      catch (e) { err = e || new Error("Nepoznata greška"); }
      finally { outbox.fly = null; }
      if (err && isNet(err)) break;
      if (err) { console.warn("Izmjena odbijena", it.table, it.op, err?.message || err); const rr = outbox.reject(it, err); if (rr) onRejected?.(it, err, rr); continue; }
      outbox.ack(it); sent++;
      if (newVer != null) outbox.rebase(it, Number(newVer));
      // Monjo runda 6: zapis o potvrdi nosi i verziju te izmjenu, da ga druge kartice istog preglednika (događaj storage) primijene na svoj prikaz
      // Runda 8 (Monjo): odgovor koji stigne nakon odjave (ili promjene korisnika) ne smije ponovno stvoriti potvrdu
      if (epoch0 === confEpoch && uid0 && uid0 === outbox.uid) try { localStorage.setItem("dh-logix-flota.zadnje." + it.table + ":" + it.id, JSON.stringify({ t: sendT, v: it.v, tab: it.tab || null, table: it.table, id: it.id, op: it.op, base: it.base ?? null, ver: newVer != null ? Number(newVer) : null, patch: it.patch ?? null, row: confRow(it), uid: outbox.uid || null, cid: companyId ?? null })); } catch { /* nije bitno */ }
    }
    return sent;
  };
  // FLT-014: samo jedna kartica istog korisnika šalje u isto vrijeme (druga čeka pa pročita aktualni red)
  const locks = globalThis.navigator?.locks;
  flushing = (locks?.request ? locks.request("dh-logix-flota.flush." + outbox.uid, run) : run()).finally(() => { flushing = null; });
  return flushing;
}

/** Claude #1 (razrješenje sukoba kroz sučelje) – „Zadrži moje”: stavka dobiva trenutačnu verziju zapisa s poslužitelja i novu oznaku radnje,
    pa se šalje kao izmjena samo promijenjenih polja preko tuđe izmjene (tuđa ostala polja ostaju). Ako je zapis u međuvremenu obrisan, šalje se kao novi upis. */
export async function keepMine(companyId, it) {
  const k = outbox.findKey(it); const ex = k ? outbox.readKey(k) : null; if (!ex) return false;
  const q = await client().from(it.table).select("version").match(keyCols(it.table, companyId, it.id));
  if (q.error) throw q.error;
  const cur = Array.isArray(q.data) ? q.data[0] : q.data;
  const { rej, rejUnsaved, att, ...rest } = ex;
  const nu = { ...rest, v: newV(), t: newT(), tab: outbox.TAB };
  if (ex.op === "del") { if (!cur) { outbox.blocked.delete(k); outbox.writeKey(k, null); return true; } nu.base = cur.version; }
  else if (!cur) { nu.op = "ins"; delete nu.base; delete nu.patch; delete nu.before; }
  else { nu.op = "upd"; nu.base = cur.version; if (ex.op === "ins") delete nu.patch; }
  if (!outbox.writeKey(outbox.keyOf(it.table, it.id) + ":" + nu.v, nu)) throw new LocalSaveError(outbox.lastError);
  outbox.blocked.delete(k); outbox.writeKey(k, null);
  return true;
}
/** „Uzmi njihovo”: vlastita odbijena izmjena se odbacuje (nakon potvrde korisnika); prikaz se osvježava iz oblaka. */
export function discardMine(it) { const k = outbox.findKey(it); if (!k) return false; outbox.blocked.delete(k); outbox.writeKey(k, null); return true; }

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

/* ---------- PER-142: poruke i zahtjevi vozačima (RPC; baza provjerava uloge i prava) ---------- */
async function rpc(name, args) {
  const { data, error } = await client().rpc(name, args);
  if (error) throw new Error(error.message || "Spremanje nije uspjelo.");
  return data;
}
export const sendMessage = (to, text, thread) => rpc("flota_send_message", { p_to: to, p_text: text, p_thread: thread || null });
export const readMessage = (id) => rpc("flota_read_message", { p_id: id });
export const createRequest = (driver, vehicle, text, items, due) => rpc("flota_create_request", { p_driver: driver, p_vehicle: vehicle, p_text: text, p_items: items || [], p_due: due || null });
export const acceptRequest = (id) => rpc("flota_accept_request", { p_id: id });
export const answerRequest = (id, photos, items, note) => rpc("flota_answer_request", { p_id: id, p_photos: photos, p_items: items, p_note: note || null });
export const reviewRequest = (id, decision, reason) => rpc("flota_review_request", { p_id: id, p_decision: decision, p_reason: reason || null });
