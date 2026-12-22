/* Obavijesti za zadatke (zahtjevi vozačima). Čitamo samo retke potvrđene u bazi, ne lokalni red čekanja. */
export const TASK_READ_PREFIX = "dh-logix-flota.zadaci-pregledano.";
const MAX_READ = 256;
const inMemory = new Map();

export function isTaskRow(row) {
  return row?.collection === "zahtjevi";
}

const epoch = (s) => typeof s === "string" ? Date.parse(s) : NaN;
const latestEvent = (primary, fallback) => Number.isFinite(epoch(primary)) ? primary : Number.isFinite(epoch(fallback)) ? fallback : null;

export function taskNotices(rows, { companyId, userId, role } = {}) {
  if (!companyId || !userId || !["driver", "admin"].includes(role)) return [];
  const own = (rows || []).filter((row) => row?.company_id === companyId && row.id && isTaskRow(row));
  const unique = new Map();
  for (const row of own) {
    if (!row.data || !row.driver_id) continue;
    const d = row.data, driver = role === "driver";
    if (driver ? row.driver_id !== userId : d.from !== userId) continue;
    const state = d.stanje;
    let at, title;
    if (driver && state === "poslano") {
      at = latestEvent(d.at, row.updated_at); title = "Novi zadatak";
    } else if (driver && state === "vraceno") {
      at = latestEvent(d.reviewedAt, row.updated_at); title = "Zadatak vraćen na dopunu";
    } else if (!driver && state === "odgovoreno") {
      at = latestEvent(d.answeredAt, row.updated_at); title = "Stigao je odgovor vozača";
    } else continue;
    if (!at) continue;
    const key = JSON.stringify([row.id, state, at]);
    unique.set(key, { key, id: row.id, at, title, text: typeof d.text === "string" ? d.text : "",
      route: driver ? "moji-zadaci" : "zahtjevi" });
  }
  return [...unique.values()].sort((a, b) => epoch(b.at) - epoch(a.at) || a.key.localeCompare(b.key));
}

/** Potpis samo događaja koji utječu na obavijesti; bez fotografija i opisa zadatka. */
export function taskNoticeSignature(rows) {
  return JSON.stringify((rows || []).filter(isTaskRow).map((r) =>
    [r.id, r.driver_id, r.data?.from, r.data?.stanje, r.data?.at, r.data?.answeredAt, r.data?.reviewedAt, r.updated_at])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}

export function taskReadKey(companyId, userId) {
  return TASK_READ_PREFIX + JSON.stringify([companyId, userId]);
}
export function readTaskNotices(storage, companyId, userId) {
  const key = taskReadKey(companyId, userId);
  let onDisk = [];
  try {
    const saved = JSON.parse(storage.getItem(key) || "[]");
    if (Array.isArray(saved)) onDisk = saved.filter((v) => typeof v === "string").slice(-MAX_READ);
  } catch { /* nedostupna pohrana */ }
  return new Set([...onDisk, ...(inMemory.get(key) || [])]);
}
export function markTaskNoticeRead(storage, companyId, userId, noticeKey) {
  const key = taskReadKey(companyId, userId);
  const known = readTaskNotices(storage, companyId, userId);
  known.delete(noticeKey);
  const saved = [...known, noticeKey].slice(-MAX_READ);
  inMemory.set(key, saved);
  try { storage.setItem(key, JSON.stringify(saved)); } catch { /* puna ili nedostupna pohrana */ }
  return new Set(saved);
}
