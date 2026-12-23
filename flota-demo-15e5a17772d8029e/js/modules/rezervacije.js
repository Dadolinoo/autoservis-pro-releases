/* Rezervacija vozila: kalendar po vozilima, zaposlenik rezervira slobodno vozilo, bez preklapanja. */
import { esc, icon, fmtDate, iso, addDays, fromISO, todayISO, dayDiff, plateHtml, ownershipLabel, MONTHS , matchHr, searchFieldHtml } from "../util.js";
import { store } from "../store.js";
import { rokTypes } from "./rokovi.js";
import { TYPES as DRV_ROK_TYPES } from "./vozacirokovi.js";
import { formModal, confirmBox, modal, popup, toast } from "../ui.js";

const WD = ["ned", "pon", "uto", "sri", "čet", "pet", "sub"];
const DAYS = 14;
let calStart = null;          // prvi dan prikazan u kalendaru
const draft = { from: null, to: null, purpose: "" };
const calState = { q: "", mode: "week", freeOnly: false, kind: "sve" };

const ROK_FALLBACK = {
  registracija: "Registracija",
  tehnicki: "Tehnički pregled",
  ao: "AO osiguranje",
  kasko: "Kasko osiguranje",
  vozacka: "Vozačka dozvola",
  lijecnicki: "Liječnički pregled",
  tahograf: "Tahografska kartica",
  tahograf_bazdarenje: "Baždarenje tahografa",
  pp_aparat: "PP aparat",
  prva_pomoc: "Prva pomoć",
};
export function rokLabel(type) {
  if (!type) return "Rok";
  return rokTypes()[type]?.label || DRV_ROK_TYPES[type]?.label || ROK_FALLBACK[type] || String(type);
}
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
  const today = todayISO();
  if (!calStart) calStart = today;
  const span = calState.mode === "day" ? 1 : calState.mode === "month" ? 14 : 7;
  const startDt = fromISO(calStart);
  const days = Array.from({ length: span }, (_, i) => {
    const dt = addDays(startDt, i);
    return { iso: iso(dt), wd: WD[dt.getDay()], day: dt.getDate(), month: dt.getMonth(), isToday: iso(dt) === today };
  });
  const firstDay = days[0], lastDay = days[days.length - 1];
  const rangeTitle = span === 1
    ? `${firstDay.day}. ${MONTHS[firstDay.month]}`
    : `${firstDay.day}. – ${lastDay.day}. ${MONTHS[lastDay.month]}`;

  const vs = ctx.vehicles();
  const rezes = active();
  const rokovi = store.col("rokovi");
  const servisi = store.col("servisi");
  const kvarovi = store.col("kvarovi").filter((k) => k.status !== "rijeseno" && k.status !== "zatvoreno");
  const driverDeadlines = store.col("vozacRokovi")
    .filter((r) => r.date && r.date >= iso(addDays(startDt, -7)) && r.date <= iso(addDays(startDt, 30)))
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  const showRes = calState.kind === "sve" || calState.kind === "rezervacije";
  const showRok = calState.kind === "sve" || calState.kind === "rokovi";
  const showSrv = calState.kind === "sve" || calState.kind === "servisi";
  const showDrv = calState.kind === "sve" || calState.kind === "vozaci";

  const rows = vs.map((v) => {
    const evs = [];
    if (showRes) {
      for (const r of rezes) {
        if (r.vehicleId !== v.id || r.to < firstDay.iso || r.from > lastDay.iso) continue;
        evs.push({
          tone: "res",
          from: r.from < firstDay.iso ? firstDay.iso : r.from,
          to: r.to > lastDay.iso ? lastDay.iso : r.to,
          label: (() => { const u = ctx.userName(r.userId); return u && u !== "—" ? `${u} · ${r.purpose || "Rezervacija"}` : (r.purpose || "Rezervacija"); })(),
          act: `data-act="rz-open" data-id="${esc(r.id)}"`,
        });
      }
    }
    if (showRok) {
      for (const r of rokovi) {
        if (r.vehicleId !== v.id || !r.date) continue;
        const expired = r.date < today;
        if (r.date >= firstDay.iso && r.date <= lastDay.iso) {
          evs.push({ tone: expired ? "bad" : "info", from: r.date, to: r.date, label: rokLabel(r.type), href: "vozilo/" + v.id });
        } else if (expired && firstDay.iso <= today && today <= lastDay.iso) {
          evs.push({ tone: "bad", from: today, to: today, label: `${rokLabel(r.type)} istekao`, href: "vozilo/" + v.id });
        }
      }
      if ((v.ownership === "najam" || v.ownership === "leasing") && v.leaseUntil && v.leaseUntil >= firstDay.iso && v.leaseUntil <= lastDay.iso) {
        evs.push({ tone: v.leaseUntil < today ? "bad" : "info", from: v.leaseUntil, to: v.leaseUntil, label: `Istek ${ownershipLabel(v).toLowerCase()}a`, href: "vozilo/" + v.id });
      }
    }
    if (showSrv) {
      for (const s of servisi) {
        if (s.vehicleId !== v.id || !s.date || s.date < firstDay.iso || s.date > lastDay.iso) continue;
        evs.push({ tone: "info", from: s.date, to: s.date, label: s.kind || "Servis", href: "vozilo/" + v.id });
      }
      for (const k of kvarovi) {
        if (k.vehicleId !== v.id) continue;
        if (firstDay.iso <= today && today <= lastDay.iso) {
          evs.push({ tone: "bad", from: today, to: today, label: (k.category ? k.category + " · " : "") + (k.text || "Kvar").slice(0, 26), href: "vozilo/" + v.id });
        }
      }
    }
    return { v, evs };
  });

  const filteredRows = calState.q.trim()
    ? rows.filter((r) => matchHr(`${r.v.plate} ${r.v.make || ""} ${r.v.model || ""} ${ctx.userName(r.v.driverId)} ${ctx.branchName(r.v.branchId)} ${r.evs.map((e) => e.label).join(" ")}`, calState.q))
    : rows;
  const shownRows = (calState.freeOnly ? filteredRows.filter((r) => r.evs.length === 0) : filteredRows).slice(0, 24);
  const canAdd = ctx.canDo("rezervacije", "unos");

  return `
  <div class="page-head">
    <div>
      <h1 class="page-title">Kalendar flote</h1>
      <p class="page-description">Rezervacije, rokovi vozila i vozača, istek najma i servisi na jednom mjestu.</p>
    </div>
    ${canAdd ? `<button type="button" class="btn btn-primary" data-act="rz-new">${icon("plus", "icon-sm")} Nova rezervacija</button>` : ""}
  </div>

  <div class="cal-bar">
    <div class="cal-seg">
      ${[["day", "Dan"], ["week", "Tjedan"], ["month", "2 tjedna"]].map(([m, l]) =>
        `<button type="button" class="cal-seg-btn ${calState.mode === m ? "on" : ""}" data-act="cal-mode" data-m="${m}">${l}</button>`
      ).join("")}
    </div>
    <div class="cal-nav">
      <button type="button" class="cal-nav-btn" data-act="rz-prev" aria-label="Prethodno">${icon("chevron-left", "icon-sm")}</button>
      <button type="button" class="cal-nav-lbl" data-act="rz-today" title="Vrati na danas">${esc(rangeTitle)}</button>
      <button type="button" class="cal-nav-btn" data-act="rz-next" aria-label="Sljedeće">${icon("chevron-right", "icon-sm")}</button>
    </div>
    <button type="button" class="cal-free-btn ${calState.freeOnly ? "on" : ""}" data-act="cal-free">${icon("check", "icon-sm")} Samo slobodna vozila</button>
    <div class="cal-legend">
      <span><i class="dot-res"></i>Rezervacija</span>
      <span><i class="dot-bad"></i>Kvar / isteklo</span>
      <span><i class="dot-info"></i>Servis / rok</span>
    </div>
  </div>

  <div class="toolbar f2-toolbar-search">
    ${searchFieldHtml({ input: "rz-search", clear: "rz-search-clr", value: calState.q, placeholder: "Pretraži vozilo, vozača, svrhu ili rok u kalendaru…", aria: "Pretraga kalendara" })}
  </div>
  <div class="cal-kinds">
    ${[["sve", "Sve"], ["rezervacije", "Rezervacije"], ["rokovi", "Rokovi vozila"], ["servisi", "Servisi i kvarovi"], ["vozaci", "Rokovi vozača"]].map(([k, l]) =>
      `<button type="button" class="chip ${calState.kind === k ? "on" : ""}" data-act="cal-kind" data-k="${k}">${l}</button>`
    ).join("")}
  </div>

  <div class="cal-card">
    <div class="cal-scroll">
      <div class="cal-table" style="--cal-cols:${span}">
        <div class="cal-row cal-head">
          <div class="cal-vcol">Vozilo</div>
          ${days.map((d) => `<div class="cal-dcol ${d.isToday ? "today" : ""}"><span>${d.wd} ${d.day}</span></div>`).join("")}
        </div>
        ${shownRows.map(({ v, evs }) => {
          const dayCells = days.map((d) => {
            const here = evs.filter((e) => e.from <= d.iso && d.iso <= e.to);
            return `<div class="cal-cell ${d.isToday ? "today" : ""}">${here.slice(0, 2).map((e) =>
              e.href
                ? `<a class="cal-pill tone-${e.tone}" href="#/${esc(e.href)}" title="${esc(e.label)}">${esc(e.label)}</a>`
                : `<button type="button" class="cal-pill tone-${e.tone}" ${e.act} title="${esc(e.label)}">${esc(e.label)}</button>`
            ).join("")}</div>`;
          }).join("");
          return `<div class="cal-row">
            <a class="cal-vcol cal-vlink" href="#/vozilo/${esc(v.id)}">
              ${plateHtml(v.plate, v, { sm: true })}
              <span class="cal-vsub">${esc(v.make)} ${esc(v.model)}</span>
            </a>
            ${evs.length === 0
              ? `<div class="cal-free-span"><span class="cal-free-dot"></span>Slobodno cijelo razdoblje</div>`
              : dayCells}
          </div>`;
        }).join("") || `<div class="empty" style="padding:28px">Nema vozila za zadani filtar.</div>`}
      </div>
    </div>
  </div>

  ${showDrv && driverDeadlines.length ? `<div class="flt-card" style="margin-top:14px">
    <div class="flt-card-h"><span>Rokovi vozača (sljedećih 30 dana)</span><div class="flt-card-act"><a href="#/rokovi-vozaca">Svi vozači →</a></div></div>
    <div class="cal-drv-list">${driverDeadlines.slice(0, 8).map((r) => {
      const exp = r.date < today;
      return `<a class="cal-drv-pill ${exp ? "bad" : "info"}" href="#/rokovi-vozaca"><b>${esc(ctx.userName(r.userId))}</b> · ${esc(rokLabel(r.type))} · ${fmtDate(r.date)}</a>`;
    }).join("")}</div>
  </div>` : ""}`;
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
