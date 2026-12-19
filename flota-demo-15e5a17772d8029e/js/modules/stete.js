/* Štete i nezgode: fotografije, podaci o europskom izvješću, status prijave osiguranju. */
import { esc, icon, fmtDate, fmtDT, iso, addDays, fromISO, todayISO, nowStamp, dayDiff, demoPhoto } from "../util.js";
import { store } from "../store.js";
import { formModal, toast, popup, galleryHtml, galleries, showPhoto } from "../ui.js";

const ST = {
  nije_prijavljeno: ["Nije prijavljeno osiguranju", "expiring"],
  prijavljeno: ["Prijavljeno osiguranju", "info"],
  obrada: ["U obradi", "info"],
  likvidirano: ["Likvidirano", "active"],
  odbijeno: ["Odbijeno", "expired"],
};
const INSURERS = ["Adria osiguranje", "Jadran Polica", "Slavonija osiguranje", "Sava Premium osiguranje"];

export default {
  id: "stete", title: "Štete i nezgode", icon: "siren", requires: ["vozila"], group: "dogadjaji", since: 2,
  desc: "Prijava štete s fotografijama, podaci o europskom izvješću i status prijave osiguranju.",

  seed({ data, tenant, today }) {
    const d = (n) => iso(addDays(fromISO(today), -n));
    const u = (vi) => data.vozila[vi]?.driverId || tenant.users.find((x) => x.role === "driver").id;
    const mk = (vi, ago, time, place, desc, status, eiz, claim, photos) => data.vozila[vi] && ({ vehicleId: data.vozila[vi].id, driverId: u(vi), date: d(ago), time, place, desc, status, eiz, insurer: INSURERS[vi % INSURERS.length], claimNo: claim, photos });
    const list = tenant.id === "t1" ? [
      mk(3, 9, "10:35", "Parkiralište trgovačkog centra, Zagreb", "Vozilo udareno u bok pri parkiranju, druga strana je ostavila podatke.", "obrada", { has: true, no: "EIZ-2026-0418", other: { name: "Ivo Marić", plate: "ZG 2231-KP", insurer: "Jadran Polica" } }, "ŠT-2026-5521", [demoPhoto("Oštećenje – bok vozila", 20), demoPhoto("Mjesto nezgode", 210)]),
      mk(6, 2, "16:10", "Skladište Jankomir, rampa 4", "Ogrebena lijeva strana teretnog prostora o stup rampe.", "nije_prijavljeno", { has: false }, "", [demoPhoto("Ogrebotina – stup rampe", 30)]),
      mk(4, 4, "08:20", "Ulica Vjekoslava Heinzela, Zagreb", "Udarac u zaštitni stup, oštećen prednji branik i desno svjetlo.", "nije_prijavljeno", { has: false }, "", [demoPhoto("Prednji branik", 8), demoPhoto("Svjetlo – detalj", 340)]),
      mk(1, 70, "14:05", "A3, naplatna postaja Lipovac", "Kamenčić razbio vjetrobransko staklo.", "likvidirano", { has: false }, "ŠT-2026-4107", []),
    ] : [
      mk(1, 6, "12:30", "Riva, Rijeka", "Lagani kontakt u koloni, oštećen stražnji branik.", "prijavljeno", { has: true, no: "EIZ-2026-0099", other: { name: "Nikola Kos", plate: "RI 4412-GH", insurer: "Adria osiguranje" } }, "ŠT-2026-2210", [demoPhoto("Stražnji branik", 190)]),
    ];
    return { stete: list.filter(Boolean).map((r, i) => ({ id: `${tenant.id}-st${i + 1}`, ...r })) };
  },

  pages: [
    { route: "stete", title: "Štete i nezgode", icon: "siren", roles: ["admin"], nav: true, navOrder: 20, badge: () => store.col("stete").filter((s) => s.status === "nije_prijavljeno").length, render: renderAdmin },
    { route: "moja-steta", title: "Šteta", icon: "siren", roles: ["driver"], nav: true, navOrder: 50, render: renderDriver },
  ],
  driverTile: { route: "moja-steta", label: "Prijavi štetu", icon: "siren" },

  alerts(ctx) {
    const t = todayISO();
    return store.col("stete").filter((s) => s.status === "nije_prijavljeno").map((s) => {
      const d = dayDiff(s.date, t);
      return { id: s.id, severity: d >= 3 ? "danger" : "warning", sortKey: d >= 3 ? -3 : 2, vehicleId: s.vehicleId, module: "stete", icon: "siren", href: "stete",
        title: `Šteta nije prijavljena osiguranju — ${ctx.vehicleLabel(s.vehicleId)}`, text: `Nezgoda od ${fmtDate(s.date)} (${d === 0 ? "danas" : `prije ${d} ${d === 1 ? "dan" : "dana"}`}): ${s.desc}` };
    });
  },

  stats() {
    const open = store.col("stete").filter((s) => s.status !== "likvidirano" && s.status !== "odbijeno").length;
    const unrep = store.col("stete").filter((s) => s.status === "nije_prijavljeno").length;
    return [{ order: 55, label: "Otvorene štete", value: open, sub: unrep ? `${unrep} nije prijavljeno osiguranju` : "sve prijavljene", icon: "siren", tone: unrep ? "warning" : "", href: "stete" }];
  },

  vehicleSections(ctx, v) {
    const rows = store.col("stete").filter((s) => s.vehicleId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Štete i nezgode</h3></div><div class="list">${rows.map((s) => `<div class="list-item"><div class="grow"><div class="t">${esc(s.desc)}</div><div class="s">${fmtDate(s.date)} · ${ST[s.status][0]}</div></div></div>`).join("") || `<div class="empty">Nema prijavljenih šteta.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("st-status", (el) => { store.update("stete", el.dataset.id, { status: el.dataset.s }); ctx.rerender(); });
    ctx.on("st-photo", (el) => { const s = store.find("stete", el.dataset.id); showPhoto(s.photos[+el.dataset.i], `${ctx.vehicleLabel(s.vehicleId)} · fotografija ${+el.dataset.i + 1}`); });
    ctx.on("st-edit", (el) => {
      const s = store.find("stete", el.dataset.id);
      formModal({
        title: `Prijava osiguranju · ${ctx.vehicleLabel(s.vehicleId)}`, submitLabel: "Spremi",
        fields: [
          { name: "status", label: "Status prijave", type: "select", options: Object.entries(ST).map(([k, v]) => [k, v[0]]), value: s.status, full: true },
          { name: "insurer", label: "Osiguravatelj", type: "select", options: INSURERS, value: s.insurer }, { name: "claimNo", label: "Broj štete", value: s.claimNo, placeholder: "npr. ŠT-2026-1234" },
          { name: "eizNo", label: "Broj europskog izvješća", value: s.eiz?.no || "", full: true, placeholder: "ostavi prazno ako nije ispunjeno" },
        ],
        onSubmit(f) { store.update("stete", s.id, { status: f.status, insurer: f.insurer, claimNo: f.claimNo, eiz: { ...(s.eiz || {}), has: !!f.eizNo || !!s.eiz?.has, no: f.eizNo } }); ctx.rerender(); toast("Prijava spremljena"); },
      });
    });
    ctx.on("eiz-toggle", (el) => { document.getElementById("st-eiz-box").hidden = el.value !== "da"; });
    ctx.on("st-save", () => {
      const v = ctx.myVehicle() || ctx.vehicles()[0]; const g = (id) => document.getElementById(id);
      const place = g("st-place").value.trim(), desc = g("st-desc").value.trim();
      g("st-place").classList.toggle("invalid", !place); g("st-desc").classList.toggle("invalid", !desc);
      if (!place || !desc) return;
      const has = g("st-eiz").value === "da";
      const rec = store.add("stete", { vehicleId: v.id, driverId: store.user.id, date: todayISO(), time: nowStamp().slice(11, 16), place, desc, status: "nije_prijavljeno",
        eiz: has ? { has: true, no: "", other: { name: g("st-o-name").value.trim(), plate: g("st-o-plate").value.trim(), insurer: g("st-o-ins").value.trim() } } : { has: false },
        insurer: "", claimNo: "", photos: [...(galleries.st || [])] });
      store.notify({ vehicleId: v.id, title: `Nova šteta: ${v.plate}`, text: `${store.user.name}: ${desc}`, icon: "siren", tone: "danger", href: "stete" });
      galleries.st = []; ctx.rerender();
      popup({ icon: "circle-check", tone: "success", title: "Šteta je prijavljena", text: "Ured je obaviješten i prijavit će štetu osiguranju. Hvala!" });
    });
  },
};

function renderAdmin(ctx) {
  const rows = store.col("stete").sort((a, b) => (a.status !== "nije_prijavljeno") - (b.status !== "nije_prijavljeno") || (b.date || "").localeCompare(a.date || ""));
  return `<div class="page-head"><div><h1 class="page-title">Štete i nezgode</h1><p class="page-description">Prijave vozača s fotografijama, europsko izvješće i status prijave osiguranju.</p></div></div>
  <div class="stack">${rows.map((s) => `<div class="card"><div class="row wrap"><span class="plate" style="font-size:16px">${esc(ctx.vehicleLabel(s.vehicleId))}</span><span class="badge ${ST[s.status][1]}">${ST[s.status][0]}</span><span class="spacer"></span><span class="muted">${fmtDate(s.date)} ${esc(s.time || "")} · ${esc(ctx.userName(s.driverId))}</span></div>
    <p style="margin:10px 0 4px">${esc(s.desc)}</p><div class="sec" style="font-size:13px">${icon("map-pin")} ${esc(s.place)}</div>
    ${s.photos.length ? `<div class="gallery" style="margin-top:12px">${s.photos.map((p, i) => `<div class="g-thumb"><img src="${p}" alt="Fotografija ${i + 1}" data-act="st-photo" data-id="${s.id}" data-i="${i}" style="cursor:zoom-in"></div>`).join("")}</div>` : ""}
    <dl class="kv" style="margin-top:12px"><dt>Europsko izvješće</dt><dd>${s.eiz?.has ? `Da${s.eiz.no ? ` · ${esc(s.eiz.no)}` : " · broj još nije upisan"}` : "Nije ispunjeno"}</dd>
      ${s.eiz?.has && s.eiz.other?.name ? `<dt>Druga strana</dt><dd>${esc(s.eiz.other.name)}${s.eiz.other.plate ? ` · ${esc(s.eiz.other.plate)}` : ""}${s.eiz.other.insurer ? ` · ${esc(s.eiz.other.insurer)}` : ""}</dd>` : ""}
      <dt>Osiguravatelj</dt><dd>${esc(s.insurer || "—")}${s.claimNo ? ` · broj štete ${esc(s.claimNo)}` : ""}</dd></dl>
    <div class="row wrap" style="margin-top:12px"><div class="chips">${Object.entries(ST).map(([k, l]) => `<button class="chip ${s.status === k ? "on" : ""}" data-act="st-status" data-id="${s.id}" data-s="${k}">${l[0]}</button>`).join("")}</div><span class="spacer"></span><button class="btn btn-secondary btn-small" data-act="st-edit" data-id="${s.id}">${icon("pencil")} Podaci o prijavi</button></div></div>`).join("") || `<div class="empty">Nema prijavljenih šteta.</div>`}</div>`;
}

function renderDriver(ctx) {
  const v = ctx.myVehicle() || ctx.vehicles()[0];
  const mine = store.col("stete").filter((s) => s.driverId === store.user.id).slice(0, 4);
  return `<div class="page-head"><div><h1 class="page-title">Prijava štete</h1><p class="page-description"><span class="plate">${esc(v.plate)}</span> · ${esc(v.make)} ${esc(v.model)}</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)">
    <div class="form-group"><label class="form-label" for="st-place">Mjesto nezgode *</label><input class="input" id="st-place" placeholder="Ulica, grad ili dionica ceste"></div>
    <div class="form-group"><label class="form-label" for="st-desc">Što se dogodilo? *</label><textarea class="textarea" id="st-desc" rows="3" placeholder="Kratki opis nezgode i oštećenja"></textarea></div>
    <div class="form-group"><label class="form-label">Fotografije (do 5)</label>${galleryHtml("st", { max: 5, label: "Fotografiraj štetu" })}</div>
    <div class="form-group"><label class="form-label" for="st-eiz">Je li ispunjeno europsko izvješće o nezgodi?</label><select class="select" id="st-eiz" data-input="eiz-toggle"><option value="ne">Ne</option><option value="da">Da</option></select></div>
    <div id="st-eiz-box" hidden><div class="field-grid"><div class="form-group"><label class="form-label" for="st-o-name">Druga strana (ime)</label><input class="input" id="st-o-name"></div><div class="form-group"><label class="form-label" for="st-o-plate">Registracija</label><input class="input" id="st-o-plate" placeholder="ZG 1234-AB"></div><div class="form-group full"><label class="form-label" for="st-o-ins">Osiguravatelj druge strane</label><input class="input" id="st-o-ins"></div></div></div>
    <button class="btn btn-primary btn-large btn-block" style="margin-top:8px" data-act="st-save">${icon("siren")} Pošalji prijavu štete</button></div>
  ${mine.length ? `<div class="card"><div class="card-head"><h3>Moje prijave</h3></div><div class="list">${mine.map((s) => `<div class="list-item"><div class="grow"><div class="t">${esc(s.desc)}</div><div class="s">${fmtDate(s.date)} · ${ST[s.status][0]}</div></div></div>`).join("")}</div></div>` : ""}`;
}
