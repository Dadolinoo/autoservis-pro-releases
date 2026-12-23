/* Zvuk u otvorenoj Floti. Preglednik otključava audio tek nakon radnje korisnika. */
function tone(ac, freq, at, len, type = "sine", vol = 0.19) {
  const osc = ac.createOscillator(), gain = ac.createGain(), start = ac.currentTime + at;
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + len);
  osc.connect(gain); gain.connect(ac.destination);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  osc.start(start); osc.stop(start + len + 0.01);
}

export function createNoticeAudio(getConstructor, enabled) {
  let ac;
  return {
    ready: () => ac?.state === "running",
    async prime() {
      try {
        const Audio = getConstructor(); if (!Audio) return false;
        if (!ac || ac.state === "closed") ac = new Audio();
        if (ac.state !== "running") await ac.resume();
        return ac.state === "running";
      } catch { return false; }
    },
    play(kind = "normal") {
      if (!enabled() || ac?.state !== "running") return false;
      try {
        // Mala odgoda daje uređaju vremena nakon resume(); hitan kvar zadržava prepoznatljiv alarm.
        if (kind === "urgent") for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) tone(ac, 1175, 0.045 + k * 0.9 + i * 0.14, 0.115, "square", 0.1);
        else if (kind === "task" || kind === "test") {
          tone(ac, 660, 0.045, 0.16); tone(ac, 880, 0.21, 0.22);
        } else tone(ac, 880, 0.045, 0.30);
        return true;
      } catch { return false; }
    },
  };
}

/** Prvi prikaz je početno stanje, a ne nova obavijest. Isti događaj ne svira pri svakom renderu. */
export function createNoticeTracker() {
  let scope = "", known = new Set();
  return {
    reset() { scope = ""; known = new Set(); },
    take(nextScope, events) {
      if (nextScope !== scope) { scope = nextScope; known = new Set(events.map((e) => e.key)); return []; }
      const fresh = [];
      for (const e of events) if (!known.has(e.key)) { fresh.push(e); known.add(e.key); }
      if (known.size > 2000) known = new Set(events.map((e) => e.key));
      return fresh;
    },
  };
}

export function isFaultNotice(data) {
  return data?.forRole === "admin" && (data.href === "kvarovi" || data.href === "zadaci") && /^Novi kvar/.test(data.title || "");
}
