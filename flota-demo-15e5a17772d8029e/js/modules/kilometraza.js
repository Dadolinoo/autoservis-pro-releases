/* Kilometraža (Korak 3, km.html stil): vozač upisuje stanje brojila s tipkovnicom, provjerom razlike, fotografijom i ekranom za provjeru. Smanjenje km može samo ured preko „Ispravi kilometre” uz razlog. */
import { esc, icon, fmtDate, fmtKm, fmtNum, todayISO, iso, addDays, fromISO, plateHtml } from "../util.js";
import { store, KM_PENDING_MSG } from "../store.js";
import { formModal, FormError, toast, popup } from "../ui.js";
import { showSaveFeedback } from "../animacije.js";

const KINDS = { pocetak: "Početak dana", kraj: "Kraj dana", voznja: "Vožnja" };
const kindLabel = (k) => KINDS[k] || "Upis";
const MAX_KM_JUMP = 2500;

/** Evaluira novo stanje brojila u odnosu na zadnje poznato. */
export function evaluateKm(val, lastKm, maxJump = MAX_KM_JUMP) {
  const n = Math.round(Number(val));
  const last = Math.round(Number(lastKm) || 0);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, tone: "muted", delta: null, text: "Upiši stanje brojila" };
  const diff = n - last;
  if (diff < 0) return { ok: false, tone: "danger", delta: diff, code: "lower", text: `${fmtNum(diff)} km · Manje od zadnjeg stanja (samo ured može ispraviti)` };
  if (diff === 0) return { ok: true, tone: "warn", delta: 0, code: "same", text: "0 km razlike" };
  if (diff > maxJump) return { ok: false, tone: "danger", delta: diff, code: "jump", text: `+${fmtNum(diff)} km · Nemoguć skok, provjeri brojilo` };
  return { ok: true, tone: "ok", delta: diff, code: "ok", text: `+${fmtNum(diff)} km ✓` };
}

const kmState = { kind: null, raw: "", step: "input", photo: null };

export default {
  id: "kilometraza", title: "Kilometraža", icon: "gauge", requires: ["vozila"], group: "voznje", since: 2,
  desc: "Upisi stanja brojila (početak/kraj dana, vožnja) s fotografijom. Smanjenje km može samo ured uz razlog.",

  seed({ data, rnd, today }) {
    const out = [];
    for (const v of data.vozila) {
      let cur = v.km;
      for (let i = 0; i < 6; i++) {
        const d = iso(addDays(fromISO(today), -(i * 4 + Math.floor(rnd() * 3))));
        out.push({ vehicleId: v.id, driverId: v.driverId, date: d, time: i % 2 ? "16:30" : "07:30", kind: i % 2 ? "kraj" : "pocetak", km: cur, photo: null });
        cur -= 140 + Math.floor(rnd() * 260);
      }
    }
    return { km: out };
  },

  pages: [
    { route: "km", title: "Kilometraža", icon: "gauge", roles: ["admin"], nav: true, navOrder: 20, render: renderAdmin },
    { route: "moji-km", title: "Upiši km", icon: "gauge", roles: ["driver"], nav: true, navOrder: 20, bottom: true, render: renderDriver },
  ],
  driverTile: { route: "moji-km", label: "Upiši km", icon: "gauge" },

  vehicleSections(ctx, v) {
    const rows = store.col("km").filter((k) => k.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.km - a.km).slice(0, 6);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Zadnji upisi km</h3><a class="btn btn-secondary btn-small" href="#/km">Svi</a></div><div class="list">${rows.map((k) => `<div class="list-item"><span class="icon-tile">${icon("gauge", "icon-md")}</span><div class="grow"><div class="t">${fmtKm(k.km)}</div><div class="s">${fmtDate(k.date)}${k.time ? " " + esc(k.time) : ""} · ${kindLabel(k.kind)} · ${esc(ctx.userName(k.driverId))}</div></div></div>`).join("") || `<div class="empty">Nema upisa.</div>`}</div></div>` }];
  },

  init(ctx) {
    // administrator: redovni upis samo podiže stanje vozila; smanjenje samo kroz „Ispravi kilometre” uz razlog (FLT-005/018/019)
    ctx.on("km-admin-new", () => formModal({
      title: "Upiši kilometre", submitLabel: "Spremi",
      fields: [
        { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), full: true },
        { name: "date", label: "Datum", type: "date", value: todayISO(), required: true },
        { name: "km", label: "Stanje brojila (km)", type: "number", inputmode: "numeric", required: true },
      ],
      onSubmit(f) {
        const km = Math.round(+f.km); if (!(km >= 0)) return false;
        const v = ctx.vehicle(f.vehicleId);
        store.add("km", { vehicleId: f.vehicleId, driverId: v?.driverId || null, date: f.date, time: new Date().toTimeString().slice(0, 5), kind: "ured", km, photo: null, by: store.user.id });
        const locked = v && km > v.km && store.kmLocked(v.id);
        if (v && km > v.km && !locked) store.update("vozila", v.id, { km });
        ctx.rerender();
        if (locked) toast("Upis spremljen. Stanje vozila ažurira se nakon što se pošalje prethodni ispravak kilometraže.", 4200);
        else if (v && km < v.km) toast("Upis spremljen. Stanje vozila (" + fmtKm(v.km) + ") nije smanjeno – za smanjenje koristi „Ispravi kilometre” uz razlog.", 4200);
        else { toast("Kilometri spremljeni"); showSaveFeedback({ offline: navigator.onLine === false, label: "Kilometri spremljeni", sub: fmtKm(km) }); }
      },
    }));
    ctx.on("km-fix", (el) => {
      const k = store.find("km", el.dataset.id); if (!k) return;
      const v = ctx.vehicle(k.vehicleId);
      formModal({
        title: "Ispravi kilometre",
        intro: (v ? v.plate + " · " : "") + fmtDate(k.date) + " · upisao " + ctx.userName(k.driverId),
        submitLabel: "Spremi ispravak",
        fields: [
          { name: "km", label: "Stanje brojila (km)", type: "number", inputmode: "numeric", value: k.km, required: true },
          { name: "date", label: "Datum", type: "date", value: k.date, required: true },
          { name: "veh", label: "Stanje vozila", type: "select", options: [["da", "Postavi i na vozilo (zadnji upis)"], ["ne", "Ne mijenjaj stanje vozila"]], value: v && v.km === k.km ? "da" : "ne", full: true },
          { name: "reason", label: "Razlog ispravka", full: true, placeholder: "npr. krivo očitano brojilo", help: "Obavezno kad se stanje vozila smanjuje; razlog ostaje zapisan." },
        ],
        onSubmit(f) {
          const km = Math.round(+f.km); if (!(km >= 0)) return false;
          const reason = String(f.reason || "").trim().slice(0, 300);
          const lower = v && f.veh === "da" && km < v.km;
          if (lower && reason.length < 3) throw new FormError("Smanjenje stanja vozila (" + fmtKm(v.km) + " → " + fmtKm(km) + ") traži razlog ispravka.");
          if (v && f.veh === "da" && km !== v.km && store.kmLocked(v.id)) throw new FormError("Prethodni ispravak kilometraže ovog vozila još nije poslan u oblak (treba veza). Pošalji ga (ili riješi odbijenu izmjenu) pa ispravi ponovno – tako razlog svakog ispravka ostaje zapisan.");
          if (lower && store.kmPending(v.id)) throw new FormError(KM_PENDING_MSG); // FLT-019: prije ikakve promjene očitanja ili vozila
          const at = new Date().toISOString();
          store.update("km", k.id, { km, date: f.date, fixedBy: store.user.id, fixedFrom: k.fixedFrom ?? k.km, fixedAt: at, ...(reason ? { fixReason: reason } : {}) });
          if (v && f.veh === "da" && km !== v.km) store.update("vozila", v.id, lower ? { km, kmFix: { from: v.km, to: km, reason, by: store.user.id, at } } : { km });
          ctx.rerender(); toast("Ispravak spremljen");
        },
      });
    });

    ctx.on("km-kind", (el) => {
      kmState.kind = el.dataset.v;
      document.querySelectorAll(".km-seg [data-act=km-kind]").forEach((b) => b.classList.toggle("on", b.dataset.v === kmState.kind));
    });
    ctx.on("km-key", (el) => {
      const key = el.dataset.k;
      const inp = document.getElementById("km-val");
      let s = String(inp ? inp.value : kmState.raw).replace(/\D/g, "");
      if (key === "back") s = s.slice(0, -1);
      else if (key === "clear") s = "";
      else if (s.length < 7) s += key;
      kmState.raw = s;
      if (inp) inp.value = s;
      updateKmLiveHint(ctx, s);
    });
    ctx.on("km-input", (el) => {
      const s = String(el.value || "").replace(/\D/g, "").slice(0, 7);
      kmState.raw = s;
      if (el.value !== s) el.value = s;
      updateKmLiveHint(ctx, s);
    });
    ctx.on("km-review", () => {
      const v = ctx.myVehicle(); if (!v) return;
      const inp = document.getElementById("km-val");
      const raw = inp ? inp.value : kmState.raw;
      kmState.raw = String(raw || "").replace(/\D/g, "");
      const ev = evaluateKm(kmState.raw, v.km);
      if (!ev.ok) {
        if (inp) { inp.classList.add("invalid"); inp.focus(); }
        return popup({
          icon: "triangle-alert", tone: "danger",
          title: ev.code === "lower" ? "Stanje brojila je manje od zadnjeg" : "Provjeri upis kilometara",
          text: ev.code === "lower"
            ? `Upisano je ${fmtKm(+kmState.raw)}, a zadnje poznato stanje je ${fmtKm(v.km)}. Smanjenje kilometraže može napraviti samo ured preko „Ispravi kilometre” uz razlog.`
            : ev.text,
        });
      }
      kmState.step = "review";
      ctx.rerender();
    });
    ctx.on("km-back-edit", () => {
      kmState.step = "input";
      ctx.rerender();
    });
    ctx.on("km-save", () => {
      const v = ctx.myVehicle(); if (!v) return;
      const inp = document.getElementById("km-val");
      const raw = inp ? inp.value : kmState.raw;
      const val = Math.round(Number(String(raw || "").replace(/\D/g, "")));
      const ev = evaluateKm(val, v.km);
      if (!ev.ok) {
        if (inp) { inp.classList.add("invalid"); inp.focus(); }
        return popup({
          icon: "triangle-alert", tone: "danger",
          title: ev.code === "lower" ? "Provjeri stanje brojila" : "Neispravan unos",
          text: ev.code === "lower"
            ? `Stanje brojila (${fmtKm(val)}) ne može biti manje od zadnjeg poznatog (${fmtKm(v.km)}). Smanjenje može napraviti samo ured uz razlog.`
            : ev.text,
        });
      }
      const kind = kmState.kind || document.querySelector(".km-seg .on")?.dataset.v || "voznja";
      const time = new Date().toTimeString().slice(0, 5);
      store.add("km", { vehicleId: v.id, driverId: store.user.id, date: todayISO(), time, kind, km: val, photo: kmState.photo || null });
      if (val > v.km) store.update("vozila", v.id, { km: val });
      kmState.photo = null; kmState.raw = ""; kmState.step = "input";
      ctx.rerender();
      const isOff = navigator.onLine === false;
      toast(isOff ? "Spremljeno u red — poslat će se kad se vrati veza" : `Kilometri spremljeni (${fmtKm(val)})`);
      showSaveFeedback({ offline: isOff, label: "Kilometri spremljeni", sub: isOff ? "Poslat će se kad se vrati veza" : fmtKm(val) });
    });
    ctx.on("km-photo", async (el) => {
      const f = el.files?.[0]; if (!f) return;
      const { shrinkImage } = await import("../util.js");
      kmState.photo = await shrinkImage(f);
      ctx.rerender();
    });
  },
};

function updateKmLiveHint(ctx, raw) {
  const v = ctx.myVehicle(); if (!v) return;
  const ev = evaluateKm(raw, v.km);
  const deltaEl = document.getElementById("km-delta");
  const bigEl = document.getElementById("km-big-num");
  if (bigEl) bigEl.textContent = raw ? fmtNum(+raw) : fmtNum(v.km);
  if (deltaEl) {
    deltaEl.className = "km-delta tone-" + ev.tone;
    deltaEl.textContent = ev.text;
  }
}

function renderAdmin(ctx) {
  const rows = store.col("km").sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.km - a.km).slice(0, 60);
  return `<div class="page-head"><div><h1 class="page-title">Kilometraža</h1><p class="page-description">Upisi vozača (početak/kraj dana, vožnja) s fotografijom brojila. Smanjenje km može samo ured preko „Ispravi” uz razlog.</p></div><button class="btn btn-primary" data-act="km-admin-new">${icon("plus")} Upiši km</button></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vozilo</th><th>Datum</th><th>Vrsta</th><th>Vozač</th><th class="numeric">Stanje brojila</th><th>Foto</th><th></th></tr></thead><tbody>
  ${rows.map((k) => `<tr><td class="main">${plateHtml(ctx.vehicleLabel(k.vehicleId), ctx.vehicle(k.vehicleId), { sm: true })}</td><td data-l="Datum">${fmtDate(k.date)}${k.time ? " " + esc(k.time) : ""}</td><td data-l="Vrsta">${k.kind === "ured" ? "Ured" : kindLabel(k.kind)}</td><td data-l="Vozač">${esc(ctx.userName(k.driverId))}</td><td class="numeric" data-l="Km">${fmtKm(k.km)}${k.fixedFrom != null ? ` <span class="muted" title="Ispravljeno (prije ${fmtKm(k.fixedFrom)}): ${esc(k.fixReason || "")}">(ispr.)</span>` : ""}</td><td>${k.photo ? `<img class="thumb" src="${k.photo}" alt="">` : `<span class="muted">—</span>`}</td><td><button class="btn btn-secondary btn-small" data-act="km-fix" data-id="${k.id}">Ispravi kilometre</button></td></tr>`).join("") || `<tr><td colspan="7" class="empty">Još nema upisa.</td></tr>`}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle();
  if (!v) return `<div class="drv-home"><div class="flt-card"><h3>Nemaš dodijeljeno vozilo</h3><p class="muted">Obrati se administratoru.</p></div></div>`;
  const mine = store.col("km").filter((k) => k.vehicleId === v.id && (!k.driverId || k.driverId === store.user.id)).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.km - a.km).slice(0, 6);
  const kind = kmState.kind || defKind(mine);
  kmState.kind = kind;
  const lastRec = mine[0];
  const off = typeof navigator !== "undefined" && navigator.onLine === false;

  if (kmState.step === "review" && kmState.raw) {
    const val = Math.round(+kmState.raw);
    const diff = val - (v.km || 0);
    const nowHm = new Date().toTimeString().slice(0, 5);
    return `<div class="drv-subpage">
      <div class="drv-subhead">
        <button type="button" class="drv-back-btn" data-act="km-back-edit" aria-label="Natrag">${icon("arrow-left", "icon-md")}</button>
        <h1 class="drv-subtitle">Provjeri kilometre</h1>
        ${plateHtml(v.plate, v, { sm: true })}
      </div>

      ${kmState.photo ? `<div class="km-odo-preview"><img src="${kmState.photo}" alt="Brojilo"><span class="km-odo-tag">✓ Fotografija dodana</span><span class="km-odo-digits">${esc(kmState.raw)}</span></div>` : ""}

      <div class="km-sum-card">
        <div class="km-sum-row"><span>Vozilo</span><b>${esc(v.make)} ${esc(v.model)}</b></div>
        <div class="km-sum-row"><span>Kada</span><b>${esc(kindLabel(kind))} · ${fmtDate(todayISO())} ${nowHm}</b></div>
        <div class="km-sum-row"><span>Stanje brojila</span><b>${fmtKm(val)}</b></div>
        <div class="km-sum-row"><span>Prijeđeno od zadnjeg</span><b style="color:var(--st-ok)">+${fmtNum(diff)} km</b></div>
      </div>

      <p class="km-offline-note">Ako nema signala, upis se sprema na mobitelu i šalje se sam čim se veza vrati.</p>

      <div class="row" style="gap:8px">
        <button type="button" class="btn btn-secondary" data-act="km-back-edit">Ispravi</button>
        <button type="button" class="btn btn-primary grow" data-act="km-save">${icon("check", "icon-sm")} Spremi kilometre</button>
      </div>
      ${off || store.pending > 0 ? `<div class="drv-offline-bar" role="status"><span class="drv-offline-ico">${icon(off ? "wifi-off" : "cloud", "icon-sm")}</span><div class="drv-offline-copy"><b>Čeka slanje</b><span>Poslat će se kad se vrati veza.</span></div></div>` : ""}
    </div>`;
  }

  const ev = evaluateKm(kmState.raw, v.km);
  return `<div class="drv-subpage">
    <div class="drv-subhead">
      <a class="drv-back-btn" href="#/vozac-pocetna" aria-label="Natrag">${icon("arrow-left", "icon-md")}</a>
      <h1 class="drv-subtitle">Upiši kilometre</h1>
      ${plateHtml(v.plate, v, { sm: true })}
    </div>

    <div>
      <span class="fault-sec-label">Kada?</span>
      <div class="km-seg">
        ${Object.entries(KINDS).map(([k, l]) => `<button type="button" class="km-seg-btn ${k === kind ? "on" : ""}" data-act="km-kind" data-v="${k}">${l}</button>`).join("")}
      </div>
    </div>

    <div>
      <label class="fault-sec-label" for="km-val">Stanje brojila</label>
      <div class="km-big-box">
        <input class="km-big-input" id="km-val" type="number" inputmode="numeric" value="${esc(kmState.raw)}" placeholder="${fmtNum((v.km || 0) + 120)}" data-input="km-input" aria-label="Novo stanje brojila (km)">
        <span class="km-big-unit">km</span>
      </div>
      <div class="km-hint-bar">
        <span>Zadnje: ${fmtKm(v.km || 0)}${lastRec?.time ? " (" + esc(lastRec.time) + ")" : ""}</span>
        <span id="km-delta" class="km-delta tone-${ev.tone}">${esc(ev.text)}</span>
      </div>
    </div>

    <div>
      <span class="fault-sec-label">Fotografija brojila</span>
      <label class="km-cam-card" id="km-photo-box">
        <input type="file" accept="image/*" capture="environment" data-input="km-photo" hidden>
        ${kmState.photo
          ? `<img class="km-cam-thumb" src="${kmState.photo}" alt=""><div class="grow"><b>✓ Fotografija brojila dodana</b><p>Dodirni za zamjenu</p></div>`
          : `<span class="km-cam-ico">${icon("camera", "icon-md")}</span><div class="grow"><b>Fotografiraj brojilo</b><p>Otvara kameru · preporučeno</p></div>`}
      </label>
    </div>

    <div class="km-keypad" aria-label="Brojčana tipkovnica">
      ${["1","2","3","4","5","6","7","8","9","clear","0","back"].map((k) =>
        `<button type="button" class="km-kp-btn ${k === "clear" || k === "back" ? "fn" : ""}" data-act="km-key" data-k="${k}">${k === "back" ? "⌫" : k === "clear" ? "C" : k}</button>`
      ).join("")}
    </div>

    <button type="button" class="btn btn-primary fault-submit" data-act="km-review">${icon("arrow-right", "icon-sm")} Provjeri prije slanja</button>
    ${off || store.pending > 0 ? `<div class="drv-offline-bar" role="status"><span class="drv-offline-ico">${icon(off ? "wifi-off" : "cloud", "icon-sm")}</span><div class="drv-offline-copy"><b>Čeka slanje</b><span>Poslat će se kad se vrati veza.</span></div></div>` : ""}

    <div class="flt-card" style="margin-top:4px">
      <div class="flt-card-h"><span>Moji zadnji upisi</span></div>
      <div class="list">${mine.map((k) => `<div class="list-item">${k.photo ? `<img class="thumb" src="${k.photo}" alt="">` : `<span class="thumb">${icon("gauge", "icon-md")}</span>`}<div class="grow"><div class="t">${fmtKm(k.km)}</div><div class="s">${fmtDate(k.date)}${k.time ? " " + esc(k.time) : ""} · ${kindLabel(k.kind)}</div></div></div>`).join("") || `<div class="empty">Još nema upisa.</div>`}</div>
    </div>
  </div>`;
}

function defKind(mine) {
  const t = todayISO();
  const today = mine.filter((k) => k.date === t);
  if (today.some((k) => k.kind === "pocetak")) return "kraj";
  return new Date().getHours() < 12 ? "pocetak" : "voznja";
}
