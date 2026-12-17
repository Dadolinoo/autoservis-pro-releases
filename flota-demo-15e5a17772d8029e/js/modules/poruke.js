/* PER-142: Poruke između Uprave, Odjela flote i voditelja poslovnica (Damir 17:01).
   Slanje samo kroz RPC flota_send_message (baza provjerava uloge i pravo), čitanje samo pošiljatelj, primatelj i Uprava (RLS). */
import { esc, icon } from "../util.js";
import { store } from "../store.js";
import * as db from "../db.js";
import { toast } from "../ui.js";

let peer = null;
const me = () => store.user.id;
const ROLE_HR = { admin: "Uprava", odjel: "Odjel flote", voditelj: "Voditelj poslovnice", vozac: "Vozač" };
export const canMessage = () => store.role === "admin" && (store.isUprava || store.isVoditelj || (store.isOdjel && true));
/** S kim prijavljeni korisnik smije razgovarati (isto pravilo kao baza). */
export function peers() {
  const us = store.tenant.users.filter((u) => u.active !== false && u.id !== me());
  if (store.isVoditelj) return us.filter((u) => u.dbRole === "admin" || u.dbRole === "odjel");
  if (store.isOdjel || store.isUprava) return us.filter((u) => u.dbRole === "voditelj" || (store.isUprava ? u.dbRole === "odjel" : u.dbRole === "admin"));
  return [];
}
export const messages = () => store.raw("poruke").slice().sort((a, b) => String(a.at).localeCompare(String(b.at)));
export const unreadMessages = () => messages().filter((m) => m.to === me() && !m.read);

function render(ctx) {
  const ps = peers(); if (!ps.some((p) => p.id === peer)) peer = ps[0]?.id || null;
  const all = messages();
  const list = '<div class="list pm-peers">' + (ps.length ? ps.map((p) => {
    const th = all.filter((m) => m.from === p.id || m.to === p.id); const last = th[th.length - 1]; const un = th.filter((m) => m.to === me() && !m.read).length;
    return '<a class="list-item ' + (p.id === peer ? "on" : "") + '" href="#/poruke" data-act="pm-peer" data-id="' + esc(p.id) + '" style="text-decoration:none;color:inherit"><span class="icon-tile">' + icon("users", "icon-md") + '</span><div class="grow"><div class="t">' + esc(p.name) + ' <span class="muted" style="font-weight:400">· ' + esc(ROLE_HR[p.dbRole] || "") + '</span></div><div class="sec">' + esc(last ? String(last.text).slice(0, 60) : "Nema poruka") + '</div></div>' + (un ? '<span class="badge-count">' + un + '</span>' : "") + '</a>';
  }).join("") : '<p class="muted">Nema sugovornika.</p>') + '</div>';
  const th = peer ? all.filter((m) => (m.from === peer && m.to === me()) || (m.from === me() && m.to === peer)) : [];
  const p = ps.find((x) => x.id === peer);
  const chat = !p ? "" : '<div class="card"><div class="card-head"><h3>' + esc(p.name) + '</h3></div><div class="pm-thread" id="pm-thread">' + (th.length ? th.map((m) => '<div class="pm-msg ' + (m.from === me() ? "mine" : "theirs") + '"><div class="pm-text">' + esc(m.text) + '</div><div class="pm-meta muted">' + esc(m.fromName || "") + ' · ' + esc(String(m.at || "").slice(0, 16).replace("T", " ")) + '</div></div>').join("") : '<p class="muted">Još nema poruka.</p>') + '</div>' +
    '<div class="row" style="gap:8px;margin-top:10px;align-items:flex-end"><textarea class="textarea" id="pm-text" rows="2" maxlength="2000" placeholder="Napiši poruku…" style="flex:1"></textarea><button class="btn btn-primary" data-act="pm-send">' + icon("arrow-right") + ' Pošalji</button></div></div>';
  return '<div class="page-head"><div><h1 class="page-title">Poruke</h1><p class="page-description">Uprava, Odjel flote i voditelji poslovnica.</p></div></div><div class="grid-2 pm-grid"><div class="stack"><div class="card">' + list + '</div></div><div class="stack">' + chat + '</div></div>';
}

export default {
  id: "poruke", title: "Poruke", icon: "users", core: true, group: "sustav",
  pages: [{ route: "poruke", title: "Poruke", icon: "users", roles: ["admin"], nav: false, render, visible: () => canMessage() }],
  init(ctx) {
    ctx.on("pm-peer", async (el) => {
      peer = el.dataset.id;
      for (const m of unreadMessages().filter((x) => x.from === peer)) { try { await db.readMessage(m.id); m.read = true; } catch { /* nije bitno */ } }
      ctx.rerender();
    });
    ctx.on("pm-send", async () => {
      const t = document.getElementById("pm-text"); const text = (t?.value || "").trim();
      if (!peer) return; if (!text) { toast("Upiši poruku."); return; }
      try { await db.sendMessage(peer, text); await ctx.sync({ quiet: false }); ctx.rerender(); }
      catch (e) { toast(e.message); }
    });
  },
};
