/* PIN za vozača — SAMO demo flota-demo-15e5a17772d8029e i samo Uprava (Damir 16. 12. 2026. 17:32, opcija 2).
   Uprava bira poslovnicu i vozilo i generira PIN. Aktivni PIN je spremljen u postavkama demo tvrtke (flota_companies.settings.demoPin).
   Istodobno vrijedi jedan PIN: vozilo iz PIN-a je zaduženo na demo vozača (dhl.demo.vozac), sva ostala vozila demo tvrtke na demo admina,
   pa baza (RLS) vozaču vraća samo vozilo iz PIN-a. */
import { esc, icon } from "../util.js";
import { store } from "../store.js";
import { toast } from "../ui.js";
import * as db from "../db.js";

export const DEMO_COMPANY = "cc47f937-5609-4764-8c8b-ff61f02deda5";
export const demoPinOn = () => location.pathname.split("/").some((x) => ["flota-demo-15e5a17772d8029e", "flota-demo-15e5a17772d8029eobavijesti"].includes(x)) && store.meta?.companyId === DEMO_COMPANY;
let selBranch = "";

function render(ctx) {
  if (!store.isUprava || !demoPinOn()) return '<div class="card"><b>PIN za vozača je dostupan samo Upravi u demou.</b></div>';
  const cur = store.tenant.settings?.demoPin || null;
  const branches = ctx.branches();
  if (!selBranch) selBranch = cur?.branchId || branches[0]?.id || "";
  const veh = store.raw("vozila").filter((v) => v.branchId === selBranch).sort((a, b) => String(a.plate).localeCompare(String(b.plate), "hr"));
  const curV = cur ? store.raw("vozila").find((v) => v.id === cur.vehicleId) : null;
  return '<div class="stack" style="max-width:560px">' +
    (cur ? '<div class="card" id="pin-aktivan"><div class="card-head"><h3>Aktivni PIN</h3></div><div style="font-size:40px;font-weight:800;letter-spacing:.2em" id="pin-vrijednost">' + esc(cur.pin) + '</div>' +
      '<div class="muted">' + esc(curV ? curV.plate + " · " + curV.make + " " + curV.model : cur.vehicleId) + " · " + esc(ctx.branchName(cur.branchId)) + '</div><p class="muted" style="font-size:13px">Vozač na mobitelu upiše ovaj PIN i vidi samo ovo vozilo. Novi PIN poništava ovaj.</p></div>'
      : '<div class="card" id="pin-aktivan"><b>Nema aktivnog PIN-a.</b></div>') +
    '<div class="card"><div class="card-head"><h3>Novi PIN za vozača</h3></div>' +
    '<div class="form-group"><label class="form-label" for="pin-branch">Poslovnica</label><select class="input" id="pin-branch" data-change="pin-branch">' + branches.map((b) => '<option value="' + esc(b.id) + '"' + (b.id === selBranch ? " selected" : "") + ">" + esc(b.name) + "</option>").join("") + "</select></div>" +
    '<div class="form-group"><label class="form-label" for="pin-vehicle">Vozilo</label><select class="input" id="pin-vehicle">' + (veh.map((v) => '<option value="' + esc(v.id) + '">' + esc(v.plate + " · " + v.make + " " + v.model) + "</option>").join("") || '<option value="">Nema vozila u poslovnici</option>') + "</select></div>" +
    '<div class="login-err" id="pin-err" role="alert"></div>' +
    '<button class="btn btn-primary btn-large btn-block" data-act="pin-gen" id="pin-gen">' + icon("shield-check") + " Generiraj PIN</button></div></div>";
}

async function generate(ctx) {
  if (!store.isUprava || !demoPinOn()) return;
  const branchId = document.getElementById("pin-branch")?.value, vehicleId = document.getElementById("pin-vehicle")?.value;
  const err = document.getElementById("pin-err");
  const v = store.raw("vozila").find((x) => x.id === vehicleId && x.branchId === branchId);
  if (!v) { if (err) err.textContent = "Odaberi poslovnicu i vozilo."; return; }
  const btn = document.getElementById("pin-gen"); btn.disabled = true;
  try {
    const c = db.client();
    const uprava = store.tenant.users.find((u) => u.dbRole === "admin");
    const vozac = store.tenant.users.find((u) => u.dbRole === "vozac" && u.username === "dhl.demo.vozac");
    if (!uprava || !vozac) throw new Error("Demo korisnici nisu nađeni.");
    const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    // sva ostala vozila na demo admina, vozilo iz PIN-a na demo vozača
    let r = await c.from("flota_vehicles").update({ driver_id: uprava.id }).eq("company_id", DEMO_COMPANY).neq("id", vehicleId).select("id");
    if (r.error) throw r.error;
    r = await c.from("flota_vehicles").update({ driver_id: vozac.id }).eq("company_id", DEMO_COMPANY).eq("id", vehicleId).select("id");
    if (r.error) throw r.error;
    const { data: comp, error: e1 } = await c.from("flota_companies").select("settings").eq("id", DEMO_COMPANY).single();
    if (e1) throw e1;
    const demoPin = { pin, vehicleId, branchId, at: new Date().toISOString() };
    const { error: e2 } = await c.from("flota_companies").update({ settings: { ...(comp.settings || {}), demoPin } }).eq("id", DEMO_COMPANY);
    if (e2) throw e2;
    await ctx.sync?.();
    store.tenant.settings = { ...store.tenant.settings, demoPin };
    toast("PIN generiran.");
    ctx.rerender();
  } catch (e) { if (err) err.textContent = "PIN nije generiran: " + (e.message || e); btn.disabled = false; }
}

export default {
  id: "pin", title: "PIN za vozača", icon: "shield-check", core: true, group: "sustav",
  pages: [{ route: "pin-vozac", title: "PIN za vozača", icon: "shield-check", roles: ["admin"], nav: true, navOrder: 97, render }],
  init(ctx) {
    ctx.on("pin-gen", () => generate(ctx));
    ctx.on("pin-branch", (el) => { selBranch = el.value; ctx.rerender(); });
  },
};
