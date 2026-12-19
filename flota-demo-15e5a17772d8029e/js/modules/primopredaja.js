/* Primopredaja vozila: kontrolna lista prije vožnje s fotografijama; povijest po vozilu. */
import { esc, icon, fmtDT, fmtKm, nowStamp, demoPhoto, iso, addDays, fromISO } from "../util.js";
import { store } from "../store.js";
import { toast, popup, modal, galleryHtml, galleries, showPhoto, closeAllModals } from "../ui.js";

const ITEMS = [
  { k: "gume", label: "Gume", hint: "Stanje i tlak, vidljiva oštećenja", icon: "disc-3" },
  { k: "svjetla", label: "Svjetla i pokazivači", hint: "Duga, kratka, kočna, žmigavci", icon: "lightbulb" },
  { k: "ostecenja", label: "Oštećenja", hint: "Karoserija, stakla, retrovizori", icon: "car-front" },
  { k: "cistoca", label: "Čistoća", hint: "Kabina i teretni prostor", icon: "sparkles" },
];
const FUEL = ["Pun", "3/4", "1/2", "1/4", "Rezerva"];
const TYPES = { preuzimanje: "Preuzimanje", povrat: "Povrat" };
const draft = { checks: {}, type: "preuzimanje" };
const resetDraft = () => { draft.checks = {}; draft.type = "preuzimanje"; galleries.ph = []; };
const problems = (r) => ITEMS.filter((i) => r.checks?.[i.k] === "problem");

export default {
  id: "primopredaja", title: "Primopredaja vozila", icon: "clipboard-check", requires: ["vozila"], group: "voznje", since: 2,
  desc: "Kontrolna lista prije vožnje (gume, svjetla, oštećenja, čistoća, gorivo) s fotografijama i poviješću po vozilu.",

  seed({ data, tenant, rnd, today }) {
    const out = [];
    const ph = (l, h) => demoPhoto(l, h);
    data.vozila.forEach((v, i) => {
      const uid = v.driverId || tenant.users.find((u) => u.role === "driver").id;
      for (let k = 0; k < 2; k++) {
        const ago = 1 + k * 5 + Math.floor(rnd() * 3);
        out.push({ vehicleId: v.id, driverId: uid, stamp: `${iso(addDays(fromISO(today), -ago))}T${k ? "17:20" : "07:05"}`, type: k ? "povrat" : "preuzimanje", km: v.km - 120 - k * 340, fuel: FUEL[Math.floor(rnd() * 3)], checks: { gume: "ok", svjetla: "ok", ostecenja: "ok", cistoca: "ok" }, note: "", photos: [], resolved: true });
      }
    });
    // primjedbe koje još nisu riješene
    const prob = (vi, ago, checks, note, photos) => { const v = data.vozila[vi]; if (!v) return; out.push({ vehicleId: v.id, driverId: v.driverId || tenant.users.find((u) => u.role === "driver").id, stamp: `${iso(addDays(fromISO(today), -ago))}T07:40`, type: "preuzimanje", km: v.km - 30, fuel: "1/2", checks: { gume: "ok", svjetla: "ok", ostecenja: "ok", cistoca: "ok", ...checks }, note, photos, resolved: false }); };
    if (tenant.id === "t1") {
      prob(3, 1, { ostecenja: "problem" }, "Ogrebotina na lijevim vratima, vjerojatno s parkirališta.", [ph("Lijeva vrata", 24), ph("Detalj ogrebotine", 14)]);
      prob(6, 2, { gume: "problem", svjetla: "problem" }, "Prednja desna guma slabije napuhana, ne radi lijevo kratko svjetlo.", [ph("Prednja desna guma", 200)]);
      prob(1, 0, { cistoca: "problem" }, "Teretni prostor je prljav od prošle dostave.", [ph("Teretni prostor", 160)]);
    } else prob(1, 1, { ostecenja: "problem" }, "Napuknut desni retrovizor.", [ph("Desni retrovizor", 330)]);
    out.sort((a, b) => (a.stamp || "").localeCompare(b.stamp || ""));
    return { primopredaje: out.map((r, i) => ({ id: `${tenant.id}-ph${i + 1}`, ...r })) };
  },

  pages: [
    { route: "primopredaja", title: "Primopredaja", icon: "clipboard-check", roles: ["admin"], nav: true, navOrder: 30, render: renderAdmin },
    { route: "moja-primopredaja", title: "Primopredaja", icon: "clipboard-check", roles: ["driver"], nav: true, navOrder: 20, bottom: true, render: renderDriver },
  ],
  driverTile: { route: "moja-primopredaja", label: "Primopredaja", icon: "clipboard-check" },

  alerts(ctx) {
    return store.col("primopredaje").filter((r) => !r.resolved && problems(r).length).map((r) => ({
      id: r.id, severity: "warning", sortKey: 6, vehicleId: r.vehicleId, module: "primopredaja", icon: "clipboard-check", href: "primopredaja",
      title: `Primjedba pri primopredaji — ${ctx.vehicleLabel(r.vehicleId)}`, text: `${problems(r).map((p) => p.label).join(", ")} (${ctx.userName(r.driverId)}, ${fmtDT(r.stamp)}).`,
    }));
  },

  vehicleSections(ctx, v) {
    const rows = store.col("primopredaje").filter((r) => r.vehicleId === v.id).sort((a, b) => (b.stamp || "").localeCompare(a.stamp || "")).slice(0, 4);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Primopredaje</h3><a class="btn btn-secondary btn-small" href="#/primopredaja">Sve</a></div><div class="list">${rows.map((r) => `<div class="list-item" data-act="ph-open" data-id="${r.id}" style="cursor:pointer"><span class="icon-tile ${problems(r).length ? "warning" : "success"}">${icon(problems(r).length ? "triangle-alert" : "circle-check", "icon-md")}</span><div class="grow"><div class="t">${TYPES[r.type]} · ${esc(ctx.userName(r.driverId))}</div><div class="s">${fmtDT(r.stamp)} · gorivo ${esc(r.fuel)}${problems(r).length ? ` · ${problems(r).length} primjedb${problems(r).length === 1 ? "a" : "e"}` : ""}</div></div></div>`).join("") || `<div class="empty">Nema primopredaja.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("ph-filter", (el) => { flt = el.dataset.v; ctx.rerender(); });
    ctx.on("ph-type", (el) => { draft.type = el.dataset.v; el.parentElement.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === el)); });
    ctx.on("ph-set", (el) => {
      draft.checks[el.dataset.k] = el.dataset.v;
      el.parentElement.querySelectorAll(".seg-btn").forEach((b) => { b.classList.toggle("on", b === el); b.classList.toggle("bad", b === el && el.dataset.v === "problem"); });
    });
    ctx.on("ph-open", (el) => {
      const r = store.find("primopredaje", el.dataset.id); if (!r) return;
      const m = modal({
        title: `${TYPES[r.type]} · ${ctx.vehicleLabel(r.vehicleId)}`, cls: "modal-wide",
        body: `<dl class="kv" style="margin-bottom:14px"><dt>Vozač</dt><dd>${esc(ctx.userName(r.driverId))}</dd><dt>Vrijeme</dt><dd>${fmtDT(r.stamp)}</dd><dt>Kilometraža</dt><dd>${fmtKm(r.km)}</dd><dt>Gorivo</dt><dd>${esc(r.fuel)}</dd></dl>
          <div class="list">${ITEMS.map((i) => `<div class="list-item"><span class="icon-tile ${r.checks?.[i.k] === "problem" ? "danger" : "success"}">${icon(i.icon, "icon-md")}</span><div class="grow"><div class="t">${i.label}</div></div><span class="badge ${r.checks?.[i.k] === "problem" ? "expired" : "active"}">${r.checks?.[i.k] === "problem" ? "Problem" : "U redu"}</span></div>`).join("")}</div>
          ${r.note ? `<p style="margin:14px 0 0"><b>Napomena:</b> ${esc(r.note)}</p>` : ""}
          ${(r.photos || []).length ? `<div class="gallery" style="margin-top:14px">${(r.photos || []).map((p, i) => `<div class="g-thumb"><img src="${p}" alt="Fotografija ${i + 1}" data-act="ph-photo" data-id="${r.id}" data-i="${i}" style="cursor:zoom-in"></div>`).join("")}</div>` : ""}`,
        footer: `<button class="btn btn-secondary" data-close>Zatvori</button>${!r.resolved && problems(r).length ? `<button class="btn btn-primary" data-act="ph-resolve" data-id="${r.id}">${icon("check")} Označi kao riješeno</button>` : ""}`,
      });
    });
    ctx.on("ph-photo", (el) => { const r = store.find("primopredaje", el.dataset.id); showPhoto(r.photos[+el.dataset.i], `Fotografija ${+el.dataset.i + 1}`); });
    ctx.on("ph-resolve", (el) => { store.update("primopredaje", el.dataset.id, { resolved: true }); closeAllModals(); ctx.rerender(); toast("Primjedba riješena"); });
    ctx.on("ph-save", () => {
      const vid = document.getElementById("ph-veh").value; const v = ctx.vehicle(vid);
      const kmv = Math.round(+document.getElementById("ph-km").value);
      const km = document.getElementById("ph-km"); km.classList.toggle("invalid", !kmv);
      const missing = ITEMS.filter((i) => !draft.checks[i.k]);
      document.querySelectorAll(".check-row").forEach((r) => r.classList.toggle("missing", missing.some((i) => i.k === r.dataset.k)));
      if (!kmv || missing.length) { document.querySelector(".check-row.missing, .input.invalid")?.scrollIntoView({ block: "center" }); return; }
      const rec = store.add("primopredaje", { vehicleId: vid, driverId: store.user.id, stamp: nowStamp(), type: draft.type, km: kmv, fuel: document.getElementById("ph-fuel").value, checks: { ...draft.checks }, note: document.getElementById("ph-note").value.trim(), photos: [...(galleries.ph || [])], resolved: !ITEMS.some((i) => draft.checks[i.k] === "problem") });
      const bad = problems(rec);
      if (bad.length) store.notify({ vehicleId: v.id, title: `Primjedba pri primopredaji: ${v.plate}`, text: `${store.user.name}: ${bad.map((p) => p.label).join(", ")}${rec.note ? ` — ${rec.note}` : ""}`, icon: "clipboard-check", tone: "warning", href: "primopredaja" });
      resetDraft(); ctx.rerender();
      popup({ icon: "circle-check", tone: "success", title: "Primopredaja je spremljena", text: bad.length ? "Ured je obaviješten o primjedbama. Hvala!" : "Sve je u redu. Sretan put!" });
    });
  },
};

let flt = "sve";
function renderAdmin(ctx) {
  const all = store.col("primopredaje").sort((a, b) => (b.stamp || "").localeCompare(a.stamp || ""));
  const rows = all.filter((r) => flt === "sve" || (flt === "primjedbe" ? problems(r).length : !problems(r).length));
  return `<div class="page-head"><div><h1 class="page-title">Primopredaja vozila</h1><p class="page-description">Kontrolne liste koje vozači ispunjavaju prije vožnje i pri povratu vozila.</p></div></div>
  <div class="toolbar"><div class="chips">${[["sve", "Sve"], ["primjedbe", "S primjedbama"], ["uredno", "Uredno"]].map(([k, l]) => `<button class="chip ${flt === k ? "on" : ""}" data-act="ph-filter" data-v="${k}">${l}</button>`).join("")}</div></div>
  <div class="card card-flush"><div class="table-scroll"><table class="data-table cards-m"><thead><tr><th>Vrijeme</th><th>Vozilo</th><th>Vozač</th><th>Vrsta</th><th class="numeric">Km</th><th>Gorivo</th><th>Rezultat</th><th>Foto</th></tr></thead><tbody>
  ${rows.slice(0, 50).map((r) => `<tr class="clickable" data-act="ph-open" data-id="${r.id}"><td class="main">${fmtDT(r.stamp)}</td><td data-l="Vozilo"><span class="plate">${esc(ctx.vehicleLabel(r.vehicleId))}</span></td><td data-l="Vozač">${esc(ctx.userName(r.driverId))}</td><td data-l="Vrsta">${TYPES[r.type]}</td><td class="numeric" data-l="Km">${fmtKm(r.km)}</td><td data-l="Gorivo">${esc(r.fuel)}</td><td>${problems(r).length ? `<span class="badge ${r.resolved ? "info" : "expiring"}">${r.resolved ? "Riješeno" : `${problems(r).length} primjedb${problems(r).length === 1 ? "a" : "e"}`}</span>` : `<span class="badge active">Uredno</span>`}</td><td data-l="Foto">${(r.photos || []).length ? `${icon("camera")} ${(r.photos || []).length}` : `<span class="muted">—</span>`}</td></tr>`).join("") || `<tr><td colspan="8" class="empty">Nema zapisa.</td></tr>`}</tbody></table></div></div>`;
}

function renderDriver(ctx) {
  const mineV = ctx.myVehicle();
  const t = new Date(); const today = iso(t);
  const resv = store.col("rezervacije").find((r) => r.userId === store.user.id && r.status !== "otkazana" && r.from <= today && r.to >= today);
  const opts = [...(mineV ? [mineV] : []), ...ctx.vehicles().filter((v) => !v.driverId && v.id !== mineV?.id)];
  const v0 = (resv && ctx.vehicle(resv.vehicleId)) || mineV || opts[0];
  if (!v0) return `<div class="card empty">Nema dostupnog vozila za primopredaju.</div>`;
  const hist = store.col("primopredaje").filter((r) => r.driverId === store.user.id).sort((a, b) => (b.stamp || "").localeCompare(a.stamp || "")).slice(0, 4);
  return `<div class="page-head"><div><h1 class="page-title">Primopredaja vozila</h1><p class="page-description">Kratka kontrola prije vožnje. Označi svaku stavku i po potrebi fotografiraj.</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)">
    <div class="chips" style="margin-bottom:14px">${Object.entries(TYPES).map(([k, l]) => `<button class="chip ${draft.type === k ? "on" : ""}" data-act="ph-type" data-v="${k}">${l}</button>`).join("")}</div>
    <div class="field-grid"><div class="form-group"><label class="form-label" for="ph-veh">Vozilo</label><select class="select" id="ph-veh">${[...new Map([...opts, v0].map((x) => [x.id, x])).values()].map((x) => `<option value="${x.id}" ${x.id === v0.id ? "selected" : ""}>${esc(x.plate)} · ${esc(x.make)} ${esc(x.model)}</option>`).join("")}</select></div>
    <div class="form-group"><label class="form-label" for="ph-km">Stanje brojila (km) *</label><input class="input" id="ph-km" type="number" inputmode="numeric" value="${v0.km}"></div></div>
    <div class="checklist">${ITEMS.map((i) => `<div class="check-row ${draft.checks[i.k] ? "" : ""}" data-k="${i.k}"><span class="icon-tile">${icon(i.icon, "icon-md")}</span><div class="grow"><div class="t">${i.label}</div><div class="s">${i.hint}</div></div>
      <div class="seg"><button type="button" class="seg-btn ${draft.checks[i.k] === "ok" ? "on" : ""}" data-act="ph-set" data-k="${i.k}" data-v="ok">U redu</button><button type="button" class="seg-btn ${draft.checks[i.k] === "problem" ? "on bad" : ""}" data-act="ph-set" data-k="${i.k}" data-v="problem">Problem</button></div></div>`).join("")}</div>
    <div class="form-group" style="margin-top:14px"><label class="form-label" for="ph-fuel">Razina goriva</label><select class="select" id="ph-fuel">${FUEL.map((f, i) => `<option ${i === 1 ? "selected" : ""}>${f}</option>`).join("")}</select></div>
    <div class="form-group"><label class="form-label" for="ph-note">Napomena</label><textarea class="textarea" id="ph-note" rows="2" placeholder="Neobavezno: što si primijetio?"></textarea></div>
    <div class="form-group"><label class="form-label">Fotografije vozila (do 4)</label>${galleryHtml("ph", { max: 4, label: "Dodaj fotografiju vozila" })}</div>
    <button class="btn btn-primary btn-large btn-block" style="margin-top:8px" data-act="ph-save">${icon("check")} Spremi primopredaju</button></div>
  <div class="card"><div class="card-head"><h3>Moje zadnje primopredaje</h3></div><div class="list">${hist.map((r) => `<div class="list-item" data-act="ph-open" data-id="${r.id}" style="cursor:pointer"><span class="icon-tile ${problems(r).length ? "warning" : "success"}">${icon(problems(r).length ? "triangle-alert" : "circle-check", "icon-md")}</span><div class="grow"><div class="t">${esc(ctx.vehicleLabel(r.vehicleId))} · ${TYPES[r.type]}</div><div class="s">${fmtDT(r.stamp)}</div></div></div>`).join("") || `<div class="empty">Još nema primopredaja.</div>`}</div></div>`;
}
