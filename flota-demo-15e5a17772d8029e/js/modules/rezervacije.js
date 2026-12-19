/* Rezervacija vozila: kalendar po vozilima, zaposlenik rezervira slobodno vozilo, bez preklapanja. */
import { esc, icon, fmtDate, iso, addDays, fromISO, todayISO, dayDiff } from "../util.js";
import { store } from "../store.js";
import { formModal, confirmBox, modal, popup, toast } from "../ui.js";

const WD = ["ned", "pon", "uto", "sri", "čet", "pet", "sub"];
const DAYS = 14;
let calStart = null;          // prvi dan prikazan u kalendaru
const draft = { from: null, to: null, purpose: "" };

const active = () => store.col("rezervacije").filter((r) => r.status !== "otkazana");
/** Preklapanje po danima (granice uključene). */
export const overlaps = (list, vehicleId, from, to, ignoreId) => list.find((r) => r.status !== "otkazana" && r.id !== ignoreId && r.vehicleId === vehicleId && !(r.to < from || r.from > to));
const rangeTxt = (r) => (r.from === r.to ? fmtDate(r.from) : `${fmtDate(r.from)} – ${fmtDate(r.to)}`);

export default {
  id: "rezervacije", title: "Rezervacija vozila", icon: "calendar-range", requires: ["vozila"], group: "voznje", since: 2,
  desc: "Kalendar zajedničkih vozila: zaposlenik rezervira slobodno vozilo, a preklapanje nije moguće.",

  seed({ data, tenant, rnd, today }) {
    const users = tenant.users.filter((u) => u.role === "driver");
    const purposes = ["Terenski rad", "Službeni put", "Sastanak s klijentom", "Dostava", "Prijevoz opreme"];
    const out = [];
    const pool = data.vozila.filter((v) => !v.driverId);
    pool.forEach((v, i) => {
      let cur = -5 + Math.floor(rnd() * 3);
      for (let k = 0; k < 3 && cur < 14; k++) {
        const from = cur + Math.floor(rnd() * 3), len = 1 + Math.floor(rnd() * 3), to = from + len - 1;
        out.push({ vehicleId: v.id, userId: users[Math.floor(rnd() * users.length)].id, from: iso(addDays(fromISO(today), from)), to: iso(addDays(fromISO(today), to)), purpose: purposes[Math.floor(rnd() * purposes.length)], status: "aktivna" });
        cur = to + 2 + Math.floor(rnd() * 2);
      }
    });
    // stalni primjer za prvog vozača: sutra i prekosutra
    const first = pool[0], u1 = users[0];
    if (first && u1) {
      const from = iso(addDays(fromISO(today), 2)), to = iso(addDays(fromISO(today), 3));
      for (let i = out.length - 1; i >= 0; i--) if (out[i].vehicleId === first.id && !(out[i].to < from || out[i].from > to)) out.splice(i, 1);
      out.push({ vehicleId: first.id, userId: u1.id, from, to, purpose: "Terenski rad", status: "aktivna" });
    }
    return { rezervacije: out.map((r, i) => ({ id: `${tenant.id}-rz${i + 1}`, ...r })) };
  },

  pages: [
    { route: "rezervacije", title: "Rezervacije", icon: "calendar-range", roles: ["admin"], nav: true, navOrder: 20, render: renderAdmin },
    { route: "moje-rezervacije", title: "Rezervacije", icon: "calendar-range", roles: ["driver"], nav: true, navOrder: 60, render: renderDriver },
  ],
  driverTile: { route: "moje-rezervacije", label: "Rezerviraj", icon: "calendar-range" },

  driverCards(ctx) {
    const t = todayISO();
    const mine = active().filter((r) => r.userId === store.user.id && r.to >= t).sort((a, b) => (a.from || "").localeCompare(b.from || ""))[0];
    if (!mine) return [];
    const d = dayDiff(t, mine.from);
    return [`<a class="card interactive banner" href="#/moje-rezervacije" data-go="moje-rezervacije"><span class="icon-tile">${icon("calendar-range", "icon-lg")}</span><div class="grow"><div class="t">Rezervirano: ${esc(ctx.vehicleLabel(mine.vehicleId))}</div><div class="s">${rangeTxt(mine)} · ${d <= 0 ? "danas" : d === 1 ? "sutra" : `za ${d} dana`}</div></div>${icon("chevron-right")}</a>`];
  },

  widgets(ctx) {
    const t = todayISO(), tm = iso(addDays(new Date(), 1));
    const rows = active().filter((r) => r.from <= tm && r.to >= t).sort((a, b) => (a.from || "").localeCompare(b.from || "")).slice(0, 5);
    return [{ order: 45, col: "side", html: `<div class="card"><div class="card-head"><h3>Rezervacije danas i sutra</h3><a class="btn btn-secondary btn-small" href="#/rezervacije">Kalendar</a></div><div class="list">${rows.map((r) => `<div class="list-item"><span class="icon-tile">${icon("calendar-range", "icon-md")}</span><div class="grow"><div class="t plate">${esc(ctx.vehicleLabel(r.vehicleId))}</div><div class="s">${esc(ctx.userName(r.userId))} · ${rangeTxt(r)}</div></div></div>`).join("") || `<div class="empty">Nema rezervacija.</div>`}</div></div>` }];
  },

  vehicleSections(ctx, v) {
    const t = todayISO();
    const rows = active().filter((r) => r.vehicleId === v.id && r.to >= t).sort((a, b) => (a.from || "").localeCompare(b.from || "")).slice(0, 4);
    return [{ col: "side", html: `<div class="card"><div class="card-head"><h3>Nadolazeće rezervacije</h3></div><div class="list">${rows.map((r) => `<div class="list-item"><span class="icon-tile">${icon("calendar-range", "icon-md")}</span><div class="grow"><div class="t">${esc(ctx.userName(r.userId))}</div><div class="s">${rangeTxt(r)} · ${esc(r.purpose)}</div></div></div>`).join("") || `<div class="empty">Nema rezervacija.</div>`}</div></div>` }];
  },

  init(ctx) {
    ctx.on("rz-shift", (el) => { calStart = iso(addDays(fromISO(calStart || todayISO()), +el.dataset.d)); ctx.rerender(); });
    ctx.on("rz-today", () => { calStart = null; ctx.rerender(); });
    ctx.on("rz-new", (el) => reserveForm(ctx, el.dataset?.v));
    ctx.on("rz-open", (el) => {
      const r = store.find("rezervacije", el.dataset.id); if (!r) return;
      const m = modal({ title: `Rezervacija · ${ctx.vehicleLabel(r.vehicleId)}`, body: `<dl class="kv"><dt>Vozilo</dt><dd>${esc(ctx.vehicleFull(r.vehicleId))}</dd><dt>Rezervirao</dt><dd>${esc(ctx.userName(r.userId))}</dd><dt>Termin</dt><dd>${rangeTxt(r)}</dd><dt>Svrha</dt><dd>${esc(r.purpose)}</dd></dl>`, footer: `<button class="btn btn-secondary" data-close>Zatvori</button><button class="btn btn-secondary" data-act="rz-cancel" data-id="${r.id}">${icon("ban")} Otkaži rezervaciju</button>` });
    });
    ctx.on("rz-cancel", (el) => confirmBox({ title: "Otkazati rezervaciju?", text: "Vozilo u tom terminu ponovno postaje slobodno.", okLabel: "Otkaži", danger: true, onOk: () => { store.update("rezervacije", el.dataset.id, { status: "otkazana" }); ctx.rerender(); toast("Rezervacija otkazana"); } }));
    // vozač: raspon datuma → popis slobodnih vozila
    ctx.on("rz-range", () => {
      draft.from = document.getElementById("rz-from").value; draft.to = document.getElementById("rz-to").value;
      draft.purpose = document.getElementById("rz-purpose")?.value || "";
      const box = document.getElementById("rz-free"); if (box) box.innerHTML = freeList(ctx);
    });
    ctx.on("rz-book", (el) => {
      const from = draft.from || todayISO(), to = draft.to || from;
      const purpose = document.getElementById("rz-purpose").value.trim() || "Službeni put";
      const err = validate(ctx, el.dataset.v, from, to); if (err) return popup({ icon: "triangle-alert", tone: "danger", title: err.title, text: err.text });
      store.add("rezervacije", { vehicleId: el.dataset.v, userId: store.user.id, from, to, purpose, status: "aktivna" });
      ctx.rerender();
      popup({ icon: "circle-check", tone: "success", title: "Vozilo je rezervirano", text: `${ctx.vehicleLabel(el.dataset.v)} · ${rangeTxt({ from, to })}.` });
    });
  },
};

function validate(ctx, vehicleId, from, to, ignoreId) {
  if (!from || !to) return { title: "Odaberi datume", text: "Upiši datum početka i završetka rezervacije." };
  if (to < from) return { title: "Provjeri datume", text: "Završetak ne može biti prije početka." };
  if (to < todayISO()) return { title: "Datum je prošao", text: "Rezervacija mora biti od danas nadalje." };
  const c = overlaps(store.col("rezervacije"), vehicleId, from, to, ignoreId);
  if (c) return { title: "Vozilo je već zauzeto", text: `${ctx.vehicleLabel(vehicleId)} je rezervirano ${rangeTxt(c)} (${ctx.userName(c.userId)}). Odaberi drugi termin ili drugo vozilo.` };
  return null;
}

function reserveForm(ctx, vehicleId) {
  const t = todayISO();
  formModal({
    title: "Nova rezervacija", submitLabel: "Rezerviraj",
    fields: [
      { name: "vehicleId", label: "Vozilo", type: "select", options: ctx.vehicleOptions(), value: vehicleId || ctx.poolVehicles()[0]?.id || ctx.vehicles()[0]?.id, full: true },
      { name: "userId", label: "Zaposlenik / vozač", type: "select", options: store.tenant.users.map((u) => [u.id, u.name]), value: ctx.drivers()[0]?.id, full: true },
      { name: "from", label: "Od", type: "date", required: true, value: t }, { name: "to", label: "Do", type: "date", required: true, value: t },
      { name: "purpose", label: "Svrha", full: true, placeholder: "npr. Terenski rad" },
    ],
    onSubmit(f) {
      const err = validate(ctx, f.vehicleId, f.from, f.to); if (err) { popup({ icon: "triangle-alert", tone: "danger", title: err.title, text: err.text }); return false; }
      store.add("rezervacije", { vehicleId: f.vehicleId, userId: f.userId, from: f.from, to: f.to, purpose: f.purpose || "Službeni put", status: "aktivna" });
      ctx.rerender(); toast("Rezervacija spremljena");
    },
  });
}

function renderAdmin(ctx) {
  const start = calStart || todayISO();
  const days = Array.from({ length: DAYS }, (_, i) => iso(addDays(fromISO(start), i)));
  const end = days[DAYS - 1], t = todayISO();
  const rs = active().filter((r) => r.from <= end && r.to >= start);
  const head = days.map((d) => { const x = fromISO(d); return `<div class="cal-day ${d === t ? "today" : ""} ${x.getDay() === 0 || x.getDay() === 6 ? "we" : ""}"><span>${WD[x.getDay()]}</span><b>${x.getDate()}</b></div>`; }).join("");
  const rows = ctx.vehicles().map((v) => {
    const bars = rs.filter((r) => r.vehicleId === v.id).map((r) => {
      const a = Math.max(0, dayDiff(start, r.from)), b = Math.min(DAYS - 1, dayDiff(start, r.to));
      return `<button class="cal-bar" style="grid-column:${a + 1}/${b + 2}" data-act="rz-open" data-id="${r.id}" title="${esc(ctx.userName(r.userId))} · ${rangeTxt(r)}">${esc(ctx.userName(r.userId).split(" ")[0])}</button>`;
    }).join("");
    return `<div class="cal-label"><a class="plate" href="#/vozilo/${v.id}">${esc(v.plate)}</a><span class="muted">${v.driverId ? esc(ctx.userName(v.driverId)) : "zajedničko"}</span></div><div class="cal-track">${bars}</div>`;
  }).join("");
  const list = active().filter((r) => r.to >= t).sort((a, b) => (a.from || "").localeCompare(b.from || "")).slice(0, 12);
  return `<div class="page-head"><div><h1 class="page-title">Rezervacija vozila</h1><p class="page-description">Kalendar vozila za idućih ${DAYS} dana. Preklapanje termina nije moguće.</p></div>
    <button class="btn btn-primary" data-act="rz-new">${icon("plus")} Nova rezervacija</button></div>
  <div class="toolbar"><div class="chips"><button class="chip" data-act="rz-shift" data-d="-7">${icon("chevron-left")} Tjedan</button><button class="chip" data-act="rz-today">Danas</button><button class="chip" data-act="rz-shift" data-d="7">Tjedan ${icon("chevron-right")}</button></div><span class="muted">${fmtDate(start)} – ${fmtDate(end)}</span></div>
  <div class="card card-flush"><div class="cal-scroll"><div class="cal"><div class="cal-corner">Vozilo</div><div class="cal-head">${head}</div>${rows}</div></div></div>
  <div class="card card-flush" style="margin-top:var(--card-gap)"><div class="card-head"><h3>Nadolazeće rezervacije</h3></div><div style="padding:0 var(--card-padding)" class="list">${list.map((r) => `<div class="list-item"><span class="icon-tile">${icon("calendar-range", "icon-md")}</span><div class="grow"><div class="t"><span class="plate">${esc(ctx.vehicleLabel(r.vehicleId))}</span> · ${esc(ctx.userName(r.userId))}</div><div class="s">${rangeTxt(r)} · ${esc(r.purpose)}</div></div><button class="btn btn-secondary btn-small" data-act="rz-cancel" data-id="${r.id}">Otkaži</button></div>`).join("") || `<div class="empty">Nema nadolazećih rezervacija.</div>`}</div></div>`;
}

function freeList(ctx) {
  const from = draft.from || todayISO(), to = draft.to || from;
  if (to < from) return `<div class="empty">Završetak ne može biti prije početka.</div>`;
  const free = ctx.poolVehicles().filter((v) => !overlaps(store.col("rezervacije"), v.id, from, to));
  const busy = ctx.poolVehicles().filter((v) => overlaps(store.col("rezervacije"), v.id, from, to));
  return `<div class="list">${free.map((v) => `<div class="list-item"><span class="icon-tile success">${icon("circle-check", "icon-md")}</span><div class="grow"><div class="t plate">${esc(v.plate)}</div><div class="s">${esc(v.make)} ${esc(v.model)} · ${esc(v.type)}</div></div><button class="btn btn-primary btn-small" data-act="rz-book" data-v="${v.id}">Rezerviraj</button></div>`).join("") || `<div class="empty">Nema slobodnih vozila u tom terminu.</div>`}
  ${busy.map((v) => { const c = overlaps(store.col("rezervacije"), v.id, from, to); return `<div class="list-item" style="opacity:.6"><span class="icon-tile">${icon("ban", "icon-md")}</span><div class="grow"><div class="t plate">${esc(v.plate)}</div><div class="s">Zauzeto ${rangeTxt(c)}</div></div></div>`; }).join("")}</div>`;
}

function renderDriver(ctx) {
  if (!draft.from) { draft.from = draft.to = todayISO(); }
  const mine = active().filter((r) => r.userId === store.user.id && r.to >= todayISO()).sort((a, b) => (a.from || "").localeCompare(b.from || ""));
  return `<div class="page-head"><div><h1 class="page-title">Rezervacija vozila</h1><p class="page-description">Odaberi termin pa rezerviraj slobodno zajedničko vozilo.</p></div></div>
  <div class="card" style="margin-bottom:var(--card-gap)"><div class="field-grid">
    <div class="form-group"><label class="form-label" for="rz-from">Od</label><input class="input" id="rz-from" type="date" value="${draft.from}" min="${todayISO()}" data-input="rz-range"></div>
    <div class="form-group"><label class="form-label" for="rz-to">Do</label><input class="input" id="rz-to" type="date" value="${draft.to}" min="${todayISO()}" data-input="rz-range"></div>
    <div class="form-group full"><label class="form-label" for="rz-purpose">Svrha</label><input class="input" id="rz-purpose" placeholder="npr. Terenski rad" value="${esc(draft.purpose)}"></div></div>
    <div class="card-head" style="margin:6px 0 4px"><h3>Slobodna vozila</h3></div><div id="rz-free">${freeList(ctx)}</div></div>
  <div class="card"><div class="card-head"><h3>Moje rezervacije</h3></div><div class="list">${mine.map((r) => `<div class="list-item"><span class="icon-tile">${icon("calendar-range", "icon-md")}</span><div class="grow"><div class="t"><span class="plate">${esc(ctx.vehicleLabel(r.vehicleId))}</span></div><div class="s">${rangeTxt(r)} · ${esc(r.purpose)}</div></div><button class="btn btn-secondary btn-small" data-act="rz-cancel" data-id="${r.id}">Otkaži</button></div>`).join("") || `<div class="empty">Nemaš nadolazećih rezervacija.</div>`}</div></div>`;
}
