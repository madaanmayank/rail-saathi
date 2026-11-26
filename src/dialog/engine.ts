// The conversation. One state machine serves the phone call, the app and WhatsApp.
import { alternates, hhmm, pnr, search, tatkalOption, type ClassCode, type Option, type TimeOfDay, type TrainKind } from "@/engine/rail";
import { addDays, daysBetween, iso, today } from "@/data/calendar";
import { CITIES, STATION_NAMES, cityLabel, cityOf, stationLabel } from "@/data/places";
import { LANGS, detectLanguage, regionFor, type Lang } from "@/lang/languages";
import { t, type StringKey } from "@/lang/strings";
import { understand } from "@/nlu/understand";
import type { Parsed } from "@/nlu/rules";
import { digilockerPeople, ensureProfile, saveProfile, type Booking, type BookedPassenger, type Passenger, type Profile } from "@/store/profiles";
import { report } from "@/services/mode";

export type Channel = "call" | "app" | "wa";
export type Step =
  | "greet" | "resume_q" | "returning_q" | "collect" | "confirm_place" | "pref" | "options" | "alt" | "tatkal_q"
  | "pax_saved_q" | "digilocker_q" | "digilocker_wait" | "pax_name" | "pax_age" | "pax_gender" | "readback" | "change"
  | "pin" | "paying" | "booked" | "ended" | "handoff" | "wa_cancel_q" | "wa_confirm_heard";

export interface Slots { from?: string; to?: string; date?: string; pax?: number; lower?: boolean; cls?: ClassCode; time?: TimeOfDay | "any"; kind?: TrainKind }

export interface WaMessage { id: string; from: "bot" | "user"; text: string; kind?: "ticket" | "pay" | "digilocker" | "voice" | "tatkal" | "resume"; at: number; voice?: boolean }

export interface Session {
  phone: string;
  device: "feature" | "smart";
  lang: Lang;
  region: string;
  profile: Profile;
  step: Step;
  slots: Slots;
  options: Option[];
  allOptions: Option[];
  alts: Option[];
  altIndex: number;
  chosen?: Option;
  passengers: Passenger[];
  draft?: Partial<Passenger>;
  lowConf: number;
  silences: number;
  pinTries: number;
  placeSlot?: "from" | "to";
  placeCandidates?: string[];
  booking?: Booking;
  cancelTarget?: { pnr: string; names: string[]; refund: number };
  heard?: string;
  wa: WaMessage[];
  lastUser?: string;
  lastParsed?: Parsed;
}

export interface Turn { say: string[]; end?: boolean }

let msgId = 0;
function wa(s: Session, from: "bot" | "user", text: string, kind?: WaMessage["kind"], voice?: boolean) {
  s.wa.push({ id: String(++msgId), from, text, kind, at: Date.now(), voice });
}

export function newSession(phoneRaw: string, device: "feature" | "smart"): Session {
  const profile = ensureProfile(phoneRaw);
  const reg = regionFor(phoneRaw);
  return {
    phone: profile.phone, device, lang: profile.lang ?? reg.lang, region: reg.region, profile, step: "greet",
    slots: {}, options: [], allOptions: [], alts: [], altIndex: 0, passengers: [], lowConf: 0, silences: 0, pinTries: 0, wa: [],
  };
}

// ---------- labels ----------
function placeLabel(id: string | undefined, lang: Lang): string {
  if (!id) return "";
  if (STATION_NAMES[id]) return stationLabel(id, lang);
  return cityLabel(id, lang);
}
export function dateLabel(isoDate: string, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(LANGS[lang].bcp, { day: "numeric", month: "long" }).format(new Date(isoDate + "T00:00:00"));
  } catch {
    return isoDate;
  }
}
function statusText(o: Option, lang: Lang): string {
  const a = o.avail;
  if (a.status === "AVL") return t(lang, "st_avl");
  if (a.status === "RAC") return t(lang, "st_rac", { n: a.count });
  if (a.status === "WL") return t(lang, "st_wl", { n: a.count, p: Math.round(a.chance * 100) });
  return t(lang, "st_regret");
}
const CLASS_LABEL: Record<ClassCode, string> = { SL: "Sleeper", "3A": "3AC", "2A": "2AC", "1A": "1AC", CC: "Chair Car" };
export function classLabel(c: ClassCode): string { return CLASS_LABEL[c]; }
function trainLabel(o: Option): string {
  const name = o.train.name.replace(/\s+/g, " ").trim();
  return name.length > 34 ? `${o.train.number} ${name.split(" ").slice(0, 3).join(" ")}` : name;
}

// ---------- greeting ----------
export function start(s: Session): Turn {
  const p = s.profile;
  report("Caller recognised", "mock", p.name ? `Returning caller, ${LANGS[s.lang].name}` : `New caller, ${s.region}, ${LANGS[s.lang].name}`);
  if (p.pending && p.name) {
    const pend = p.pending as { step: Step; slots: Slots };
    s.slots = { ...pend.slots };
    s.step = "resume_q";
    return say(s, "resume", { name: p.name, to: placeLabel(s.slots.to, s.lang) });
  }
  if (p.name && p.lastRoute) {
    s.step = "returning_q";
    const names = p.passengers.slice(0, 2).map((x) => x.name.split(" ")[0]).join(", ");
    return say(s, "greet_back", { name: p.name, from: placeLabel(p.lastRoute.from, s.lang), to: placeLabel(p.lastRoute.to, s.lang), pax: names || t(s.lang, "people", { n: 1 }) });
  }
  s.step = "collect";
  return say(s, "greet_new");
}

function say(s: Session, key: StringKey, vars: Record<string, string | number> = {}): Turn {
  return { say: [t(s.lang, key, vars)] };
}
function join(...turns: Turn[]): Turn {
  return { say: turns.flatMap((x) => x.say), end: turns.some((x) => x.end) };
}

function expecting(s: Session): string {
  switch (s.step) {
    case "collect": return !s.slots.to ? "to" : !s.slots.from ? "from" : !s.slots.date ? "date" : "pax";
    case "confirm_place": case "options": return "choice";
    case "alt": return "alt";
    case "pref": return "pref";
    case "pax_name": return "name";
    case "pax_age": return "age";
    case "pax_gender": return "gender";
    case "pin": return "pin";
    default: return "yesno";
  }
}

// ---------- main turn ----------
export interface UserInput { text?: string; digits?: string; confidence?: number }

export async function handle(s: Session, input: UserInput, channel: Channel): Promise<Turn> {
  if (input.text) {
    const detected = detectLanguage(input.text, s.lang);
    if (detected !== s.lang) { s.lang = detected; report("Language detected", "mock", LANGS[detected].name); }
    s.lastUser = input.text;
  }
  // Keypad input
  if (input.digits) return keypad(s, input.digits, channel);

  const text = input.text ?? "";
  const p = await understand(text, s.lang, expecting(s), iso(today()));
  s.lastParsed = p;
  if (p.intent === "lang" && p.lang) {
    s.lang = p.lang;
    report("Language switched", "mock", LANGS[p.lang].name);
    return reprompt(s);
  }
  if (p.intent === "human") return handoff(s);
  if (p.intent === "repeat") return reprompt(s);
  if (channel === "wa" && (p.intent === "status" || p.intent === "cancel" || p.intent === "where") && !["collect", "options", "alt"].includes(s.step)) {
    return waService(s, p, text);
  }
  const turn = await route(s, p, input);
  if (turn) { s.lowConf = 0; s.silences = 0; return turn; }
  return lowConfidence(s);
}

function lowConfidence(s: Session): Turn {
  s.lowConf += 1;
  report("Low confidence", "mock", `attempt ${s.lowConf}`);
  if (s.lowConf >= 3) return handoff(s);
  if (s.lowConf === 2 && s.step === "options" && s.options.length >= 2) {
    return say(s, "keypad_two", { a: trainLabel(s.options[0]), b: trainLabel(s.options[1]) });
  }
  if (s.step === "confirm_place" && s.placeCandidates) {
    return say(s, "keypad_two", { a: placeLabel(s.placeCandidates[0], s.lang), b: placeLabel(s.placeCandidates[1], s.lang) });
  }
  return join(say(s, "repeat"), reprompt(s));
}

function handoff(s: Session): Turn {
  s.step = "handoff";
  report("Handed to a person", "mock", "Transcript sent to support console");
  return { say: [t(s.lang, "handoff")], end: true };
}

export function reprompt(s: Session): Turn {
  switch (s.step) {
    case "greet": case "collect": return nextQuestion(s);
    case "returning_q": case "resume_q": return start({ ...s, step: "greet" } as Session);
    case "pref": return say(s, "ask_pref");
    case "options": return presentOptions(s, false);
    case "alt": return altLine(s);
    case "pax_name": return say(s, s.passengers.length ? "pax_next" : "pax_name");
    case "pax_age": return say(s, "pax_age", { name: s.draft?.name ?? "" });
    case "pax_gender": return say(s, "pax_gender", { name: s.draft?.name ?? "" });
    case "readback": return readback(s);
    case "pin": return say(s, "pin_ask");
    case "confirm_place": return say(s, "which_station", { a: placeLabel(s.placeCandidates?.[0], s.lang), b: placeLabel(s.placeCandidates?.[1], s.lang) });
    case "digilocker_q": return say(s, "digilocker_offer");
    case "pax_saved_q": return paxSavedQuestion(s);
    default: return say(s, "ok");
  }
}

function mergeSlots(s: Session, p: Parsed) {
  for (const k of ["from", "to", "date", "pax", "lower", "cls", "time", "kind"] as const) {
    if (p[k] !== undefined && p[k] !== null) (s.slots as Record<string, unknown>)[k] = p[k];
  }
  if (p.from || p.to || p.date || p.pax) report("Understood", p.source === "llm" ? "live" : "mock", describeSlots(s.slots));
}

export function describeSlots(sl: Slots): string {
  const parts: string[] = [];
  if (sl.from) parts.push(`from ${placeLabel(sl.from, "en")}`);
  if (sl.to) parts.push(`to ${placeLabel(sl.to, "en")}`);
  if (sl.date) parts.push(dateLabel(sl.date, "en"));
  if (sl.pax) parts.push(`${sl.pax} people`);
  if (sl.lower) parts.push("lower berth");
  if (sl.cls) parts.push(CLASS_LABEL[sl.cls]);
  return parts.join(", ");
}

async function route(s: Session, p: Parsed, input: UserInput): Promise<Turn | null> {
  switch (s.step) {
    case "greet":
    case "collect":
    case "change": {
      if (s.step === "change") {
        if (p.date) { s.slots.date = p.date; s.chosen = undefined; return runSearch(s); }
        if (p.choice || /train|ट्रेन|গাড়ি|गाडी/.test(s.lastUser ?? "")) { s.step = "options"; return presentOptions(s, false); }
        if (p.pax || /yatri|यात्री|passenger|naam|नाम/.test(s.lastUser ?? "")) { if (p.pax) s.slots.pax = p.pax; s.passengers = []; return startPassengers(s); }
      }
      const before = JSON.stringify(s.slots);
      if (s.step === "collect" && !s.slots.to && p.intent === "yes") return null;
      mergeSlots(s, p);
      if ((input.confidence ?? 1) < 0.55 && (p.to || p.from)) {
        const slot = p.to ? "to" : "from";
        const id = (p.to ?? p.from)!;
        const city = CITIES.find((c) => c.id === id) ?? cityOf(id);
        if (city && city.stations.length >= 2) {
          s.placeSlot = slot;
          s.placeCandidates = [city.stations[0], city.stations[city.stations.length > 3 ? 3 : 1]];
          s.step = "confirm_place";
          report("Unsure what was heard", "mock", `Offering ${s.placeCandidates.join(" or ")}`);
          return say(s, "which_station", { a: placeLabel(s.placeCandidates[0], s.lang), b: placeLabel(s.placeCandidates[1], s.lang) });
        }
      }
      if (JSON.stringify(s.slots) === before && p.intent !== "book") return null;
      s.step = "collect";
      return nextQuestion(s);
    }
    case "returning_q": {
      const lr = s.profile.lastRoute!;
      if (p.intent === "yes" || (p.date && !p.to)) {
        s.slots.from = lr.from; s.slots.to = lr.to;
        const saved = s.profile.passengers;
        s.slots.pax = saved.length >= 2 ? 2 : 1;
        if (p.date) s.slots.date = p.date;
        if (p.lower) s.slots.lower = true;
        s.step = "collect";
        return nextQuestion(s);
      }
      if (p.intent === "no" && !p.to) { s.step = "collect"; return say(s, "ask_to"); }
      s.step = "collect";
      return route(s, p, input);
    }
    case "resume_q": {
      const pend = s.profile.pending as { step: Step };
      if (p.intent === "yes") { s.profile.pending = undefined; saveProfile(s.profile); s.step = pend.step === "pref" ? "pref" : "collect"; report("Resumed half-finished booking", "mock"); return s.step === "pref" ? say(s, "ask_pref") : nextQuestion(s); }
      if (p.intent === "no") { s.profile.pending = undefined; saveProfile(s.profile); s.slots = {}; s.step = "collect"; return say(s, "ask_to"); }
      s.profile.pending = undefined; s.slots = {}; s.step = "collect";
      return route(s, p, input);
    }
    case "confirm_place": {
      const c = p.choice ?? (p.to && s.placeCandidates?.includes(p.to) ? s.placeCandidates.indexOf(p.to) + 1 : undefined);
      if (!c || !s.placeCandidates?.[c - 1]) return null;
      s.slots[s.placeSlot!] = s.placeCandidates[c - 1];
      s.step = "collect";
      return nextQuestion(s);
    }
    case "pref": {
      mergeSlots(s, p);
      if (!s.slots.time && !s.slots.kind && p.intent !== "yes" && p.intent !== "no" && !p.choice) return null;
      if (!s.slots.time) s.slots.time = "any";
      return runSearch(s);
    }
    case "options": {
      let idx = p.choice ? p.choice - 1 : -1;
      if (idx < 0 && s.lastUser) {
        const lu = s.lastUser.toLowerCase();
        idx = s.options.findIndex((o) => lu.includes(o.train.name.toLowerCase().split(" ")[0]) || lu.includes(o.train.number));
      }
      if (p.date && idx < 0) { s.slots.date = p.date; return runSearch(s); }
      if (idx < 0 || !s.options[idx]) return null;
      return choose(s, s.options[idx]);
    }
    case "alt": {
      if (p.intent === "yes" || p.choice === 1) { const o = s.alts[s.altIndex]; report("Alternate accepted", "mock", o.reason); s.chosen = o; return startPassengers(s); }
      if (p.intent === "no" || p.intent === "more") { s.altIndex += 1; return s.altIndex < s.alts.length ? altLine(s) : tatkalOffer(s); }
      return null;
    }
    case "tatkal_q": {
      if (p.intent === "yes") {
        const o = s.chosen!;
        const at = o.cls === "SL" ? "11:00" : "10:00";
        s.profile.tatkalJobs.push({ train: o.train.number, date: o.date, at });
        saveProfile(s.profile);
        s.step = "ended";
        wa(s, "bot", `Tatkal: ${o.train.name}, ${dateLabel(o.date, s.lang)}. ${at}`, "tatkal");
        report("Tatkal callback scheduled", "mock", `${at}, one day before travel`);
        return { say: [t(s.lang, "tatkal_set", { time: at })], end: true };
      }
      if (p.intent === "no") return startPassengers(s);
      return null;
    }
    case "pax_saved_q": {
      if (p.intent === "yes") return readback(s);
      if (p.intent === "no") { s.passengers = []; s.step = "digilocker_q"; return say(s, "digilocker_offer"); }
      return null;
    }
    case "digilocker_q": {
      if (p.intent === "yes") {
        s.step = "digilocker_wait";
        wa(s, "bot", "DigiLocker", "digilocker");
        report("DigiLocker consent link sent", "mock", "Waiting for approval on WhatsApp");
        return say(s, "ok");
      }
      if (p.intent === "no") { s.step = "pax_name"; return say(s, "pax_name"); }
      return null;
    }
    case "pax_name": {
      const name = p.name ?? (s.lastUser ?? "").trim();
      if (!name) return null;
      s.draft = { name };
      s.step = "pax_age";
      return say(s, "pax_age", { name });
    }
    case "pax_age": {
      if (!p.age) return null;
      s.draft = { ...s.draft, age: p.age };
      if (p.gender) return addPassenger(s, p.gender);
      s.step = "pax_gender";
      return say(s, "pax_gender", { name: s.draft.name! });
    }
    case "pax_gender": {
      if (!p.gender) return null;
      return addPassenger(s, p.gender);
    }
    case "readback": {
      if (p.intent === "yes") { s.step = "pin"; report("Read-back confirmed", "mock"); return say(s, "pin_ask"); }
      if (p.intent === "no" || p.intent === "change") { s.step = "change"; return say(s, "change_what"); }
      if (p.date) { s.slots.date = p.date; return runSearch(s); }
      return null;
    }
    case "pin": return null;
    case "digilocker_wait": return { say: [] };
    case "paying": return say(s, s.device === "feature" ? "pay_123" : "pay_link", { total: total(s) });
    case "wa_cancel_q": {
      if (p.intent === "yes") return doCancel(s);
      if (p.intent === "no") { s.step = "booked"; s.cancelTarget = undefined; return say(s, "ok"); }
      return null;
    }
    case "booked": case "ended": case "handoff": {
      if (p.intent === "book" || p.to) { s.step = "collect"; s.slots = {}; s.chosen = undefined; s.passengers = []; mergeSlots(s, p); return nextQuestion(s); }
      return null;
    }
    default:
      return null;
  }
}

function keypad(s: Session, d: string, channel: Channel): Turn | Promise<Turn> {
  if (s.step === "pin") {
    if (d.length < 4) return { say: [] };
    if (d === s.profile.pin) { report("PIN verified", "mock"); return startPayment(s); }
    s.pinTries += 1;
    if (s.pinTries >= 3) return handoff(s);
    return say(s, "pin_wrong");
  }
  const n = Number(d.slice(-1));
  if (s.step === "options" && s.options[n - 1]) return choose(s, s.options[n - 1]);
  if (s.step === "confirm_place" && s.placeCandidates?.[n - 1]) { s.slots[s.placeSlot!] = s.placeCandidates[n - 1]; s.step = "collect"; return nextQuestion(s); }
  if (n === 1 || n === 2) return handle(s, { text: n === 1 ? "haan" : "nahi" }, channel);
  return { say: [] };
}

function nextQuestion(s: Session): Turn {
  const sl = s.slots;
  if (!sl.to) return say(s, "ask_to");
  if (!sl.from) {
    const hint = s.profile.lastRoute?.from;
    return hint ? say(s, "ask_from_hint", { city: placeLabel(hint, s.lang) }) : say(s, "ask_from");
  }
  if (!sl.date) return say(s, "ask_date");
  if (!sl.pax) return say(s, "ask_pax");
  if (!sl.time && !sl.kind) { s.step = "pref"; return say(s, "ask_pref"); }
  return runSearch(s);
}

function runSearch(s: Session): Turn {
  const sl = s.slots;
  const input = { from: sl.from!, to: sl.to!, date: sl.date!, cls: sl.cls ?? "SL", time: sl.time ?? "any", kind: sl.kind ?? "any" } as const;
  let res = search(input);
  if (!res.length && sl.time && sl.time !== "any") res = search({ ...input, time: "any" });
  report("Trains searched", "snapshot", `${res.length} trains, ${placeLabel(sl.from, "en")} to ${placeLabel(sl.to, "en")}, ${dateLabel(sl.date!, "en")}`);
  report("Seats checked", "mock", "Simulated availability");
  s.allOptions = res;
  const seenNames = new Set<string>();
  s.options = res.filter((o) => (seenNames.has(o.train.name) ? false : (seenNames.add(o.train.name), true))).slice(0, 3);
  if (!res.length) { s.step = "collect"; s.slots.date = iso(addDays(new Date(sl.date + "T00:00:00"), 1)); return say(s, "no_trains"); }
  s.step = "options";
  return presentOptions(s, true);
}

function presentOptions(s: Session, withIntro: boolean): Turn {
  const lines = s.options.map((o, i) =>
    t(s.lang, "opt", { i: i + 1, train: trainLabel(o), time: hhmm(o.depMin), status: statusText(o, s.lang), fare: o.fare }),
  );
  return { say: [...(withIntro ? [t(s.lang, "searching"), t(s.lang, "found", { n: s.options.length })] : []), ...lines, t(s.lang, "pick")] };
}

function choose(s: Session, o: Option): Turn {
  s.chosen = o;
  report("Train chosen", "mock", `${o.train.number} ${o.train.name}`);
  const weak = o.avail.status === "REGRET" || (o.avail.status === "WL" && o.avail.chance < 0.6);
  if (!weak) return startPassengers(s);
  const sl = s.slots;
  s.alts = alternates({ from: sl.from!, to: sl.to!, date: sl.date!, cls: sl.cls ?? "SL" }, [o, ...s.allOptions.filter((x) => x !== o)]);
  s.alts = s.alts.filter((a, i, arr) => arr.findIndex((b) => b.train.number === a.train.number && b.reason === a.reason) === i);
  report("Alternates checked", "mock", s.alts.length ? s.alts.map((a) => a.reason).join(", ") : "none better");
  s.altIndex = 0;
  if (!s.alts.length) return tatkalOffer(s);
  s.step = "alt";
  return join(say(s, "no_confirmed"), altLine(s));
}

function altLine(s: Session): Turn {
  const a = s.alts[s.altIndex];
  const base = s.chosen!;
  const vars: Record<string, string | number> = { train: trainLabel(a), fare: a.fare, to: placeLabel(a.to, s.lang), from: placeLabel(a.from, s.lang) };
  let key: StringKey = "alt_otherclass";
  if (a.reason === "nearby") { key = "alt_nearby"; vars.a = placeLabel(base.to, s.lang); vars.b = placeLabel(a.to, s.lang); }
  else if (a.reason === "further") { key = "alt_further"; vars.term = placeLabel(a.bookTo, s.lang); }
  else if (a.reason === "earlier") { key = "alt_earlier"; vars.start = placeLabel(a.bookFrom, s.lang); }
  else if (a.reason === "otherdate") { key = "alt_otherdate"; vars.date = dateLabel(a.date, s.lang); }
  else vars.cls = CLASS_LABEL[a.cls];
  return { say: [t(s.lang, key, vars), t(s.lang, "alt_pick")] };
}

function tatkalOffer(s: Session): Turn {
  const o = s.chosen!;
  const days = daysBetween(today(), new Date(o.date + "T00:00:00"));
  if (days < 2) return startPassengers(s);
  const tq = tatkalOption(o);
  s.step = "tatkal_q";
  return say(s, "tatkal_offer", { time: o.cls === "SL" ? "11" : "10", fare: tq.fare });
}

function pickSaved(s: Session): Passenger[] {
  const saved = [...s.profile.passengers];
  const n = s.slots.pax ?? 1;
  if (s.slots.lower) saved.sort((a, b) => Number(!!b.lower) - Number(!!a.lower) || b.age - a.age);
  return saved.slice(0, n);
}

function paxSavedQuestion(s: Session): Turn {
  return say(s, "pax_saved", { names: s.passengers.map((p) => p.name.split(" ")[0]).join(", ") });
}

function startPassengers(s: Session): Turn {
  const n = s.slots.pax ?? 1;
  if (s.profile.passengers.length >= n) {
    s.passengers = pickSaved(s);
    s.step = "pax_saved_q";
    return paxSavedQuestion(s);
  }
  s.passengers = [];
  s.step = "digilocker_q";
  return say(s, "digilocker_offer");
}

export function digilockerApproved(s: Session): Turn {
  const n = s.slots.pax ?? 1;
  s.passengers = digilockerPeople(s.phone, n);
  if (s.slots.lower && !s.passengers.some((p) => p.lower)) s.passengers[s.passengers.length - 1].lower = true;
  report("Names from DigiLocker", "mock", s.passengers.map((p) => p.name).join(", "));
  wa(s, "bot", t(s.lang, "digilocker_done", { names: s.passengers.map((p) => p.name).join(", ") }));
  return join(say(s, "digilocker_done", { names: s.passengers.map((p) => p.name.split(" ")[0]).join(", ") }), readback(s));
}

function addPassenger(s: Session, gender: "M" | "F"): Turn {
  const p: Passenger = { name: s.draft!.name!, age: s.draft!.age!, gender };
  s.passengers.push(p);
  s.draft = undefined;
  if (s.passengers.length < (s.slots.pax ?? 1)) { s.step = "pax_name"; return say(s, "pax_next"); }
  if (s.slots.lower) {
    const oldest = [...s.passengers].sort((a, b) => b.age - a.age)[0];
    oldest.lower = true;
  }
  return readback(s);
}

function total(s: Session): number {
  return (s.chosen?.fare ?? 0) * Math.max(1, s.passengers.length);
}

function readback(s: Session): Turn {
  const o = s.chosen!;
  s.step = "readback";
  const lowerWanted = s.slots.lower || s.passengers.some((p) => p.lower);
  return say(s, "readback", {
    train: trainLabel(o),
    date: dateLabel(o.date, s.lang),
    from: placeLabel(o.from, s.lang),
    to: placeLabel(o.to, s.lang),
    pax: t(s.lang, "people", { n: s.passengers.length }),
    berth: lowerWanted ? t(s.lang, "berth_lower") : statusText(o, s.lang),
    total: total(s),
  });
}

function startPayment(s: Session): Turn {
  s.step = "paying";
  wa(s, "bot", `UPI ₹${total(s)}`, "pay");
  report(s.device === "feature" ? "UPI 123PAY request" : "UPI payment link sent", "mock", `₹${total(s)}`);
  return say(s, s.device === "feature" ? "pay_123" : "pay_link", { total: total(s) });
}

const BERTH_TYPES = ["SU", "LB", "MB", "UB", "LB", "MB", "UB", "SL"];
function allocate(o: Option, pax: Passenger[]): BookedPassenger[] {
  const coachPrefix = o.cls === "SL" ? "S" : o.cls === "3A" ? "B" : o.cls === "2A" ? "A" : o.cls === "1A" ? "H" : "C";
  const avail = o.avail;
  const coach = `${coachPrefix}${1 + (Number(o.train.number) % 7)}`;
  let berth = 9 + (Number(o.train.number.slice(-2)) % 40);
  return pax.map((p, i) => {
    if (avail.status === "AVL") {
      if (p.lower) { while (BERTH_TYPES[berth % 8] !== "LB") berth++; }
      const b = berth++;
      return { ...p, coach, berth: b, berthType: BERTH_TYPES[b % 8], status: "CNF" };
    }
    if (avail.status === "RAC") return { ...p, coach: "", berth: 0, berthType: "", status: `RAC ${avail.count + i}` };
    return { ...p, coach: "", berth: 0, berthType: "", status: `WL ${avail.count + i}` };
  });
}

export function paymentDone(s: Session, ok: boolean): Turn {
  if (s.step !== "paying") return { say: [] };
  if (!ok) { report("Payment failed", "mock", "New link sent"); return say(s, "pay_failed"); }
  const o = s.chosen!;
  const passengers = allocate(o, s.passengers);
  const b: Booking = {
    pnr: pnr(), trainNumber: o.train.number, trainName: o.train.name, date: o.date, from: o.from, to: o.to, bookFrom: o.bookFrom, bookTo: o.bookTo,
    depMin: o.depMin, arrMin: o.arrMin, cls: o.cls, quota: o.quota, farePer: o.fare, total: total(s), passengers, createdAt: Date.now(),
  };
  s.booking = b;
  const prof = s.profile;
  prof.bookings.unshift(b);
  prof.lastRoute = { from: s.slots.from!, to: s.slots.to! };
  prof.lang = s.lang;
  for (const p of s.passengers) if (!prof.passengers.some((x) => x.name === p.name)) prof.passengers.push(p);
  if (!prof.name) prof.name = s.passengers[0]?.name.split(" ")[0];
  prof.pending = undefined;
  saveProfile(prof);
  report("Payment received", "mock", `₹${b.total}`);
  report("Ticket booked", "mock", `PNR ${b.pnr}`);
  wa(s, "bot", t(s.lang, "wa_ticket"), "ticket");
  wa(s, "bot", t(s.lang, "wa_howto"), "voice", true);
  report("Ticket sent on WhatsApp", "mock");
  s.step = "booked";
  return { say: [t(s.lang, "booked", { pnr: spaced(b.pnr), berths: berthSummary(b) })], end: false };
}

function spaced(p: string): string { return p.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3"); }
export function berthSummary(b: Booking): string {
  return b.passengers.map((p) => (p.status === "CNF" ? `${p.coach} ${p.berth} ${p.berthType}` : p.status)).join(", ");
}

export function silence(s: Session): Turn {
  if (["ended", "handoff", "booked", "digilocker_wait"].includes(s.step)) return { say: [] };
  if (s.step === "paying") return say(s, "pay_reminder");
  s.silences += 1;
  if (s.silences === 1) return say(s, "silence");
  return leaveForWhatsApp(s);
}

export function leaveForWhatsApp(s: Session): Turn {
  if (s.slots.to && s.step !== "booked") {
    s.profile.pending = { step: s.step === "pref" ? "pref" : "collect", slots: s.slots };
    if (!s.profile.name) s.profile.name = undefined;
    saveProfile(s.profile);
    wa(s, "bot", t(s.lang, "resume", { name: s.profile.name ?? "", to: placeLabel(s.slots.to, s.lang) }), "resume");
    report("Session saved", "mock", "Resume on WhatsApp or the next call");
  }
  s.step = "ended";
  return { say: [t(s.lang, "bye_wa")], end: true };
}

// ---------- WhatsApp services after booking ----------
function hoursToDeparture(b: Booking): number {
  const dep = new Date(b.date + "T00:00:00").getTime() + b.depMin * 60000;
  const now = today().getTime() + 10 * 3600000;
  return (dep - now) / 3600000;
}

function refundFor(b: Booking, count: number): number {
  const h = hoursToDeparture(b);
  const flat: Record<ClassCode, number> = { SL: 60, "3A": 180, "2A": 200, "1A": 240, CC: 180 };
  const anyConfirmed = b.passengers.some((p) => p.status === "CNF");
  let per: number;
  if (!anyConfirmed) per = b.farePer - 20;
  else if (h > 72) per = b.farePer - flat[b.cls];
  else if (h > 24) per = b.farePer * 0.75;
  else if (h > 8) per = b.farePer * 0.5;
  else per = 0;
  return Math.max(0, Math.round(per * count));
}

function waService(s: Session, p: Parsed, text: string): Turn {
  const b = s.booking ?? s.profile.bookings[0];
  if (!b) { s.step = "collect"; return say(s, "wa_help"); }
  if (p.intent === "status") {
    const st = b.passengers.filter((x) => !x.cancelled).map((x) => `${x.name.split(" ")[0]} ${x.status === "CNF" ? `${x.coach}/${x.berth}` : x.status}`).join(", ");
    report("PNR status", "mock", b.pnr);
    return say(s, "wa_status", { pnr: b.pnr, status: st, time: hhmm(b.depMin), from: placeLabel(b.from, s.lang) });
  }
  if (p.intent === "where") {
    report("Running status", "mock", b.trainNumber);
    return { say: [`${b.trainName}: ${hhmm(b.depMin)}, ${placeLabel(b.from, s.lang)}, platform ${1 + (Number(b.trainNumber) % 9)}.`] };
  }
  // cancel: match a passenger name if one was said, else the whole ticket
  const lower = text.toLowerCase();
  const live = b.passengers.filter((x) => !x.cancelled);
  const named = live.filter((x) => lower.includes(x.name.split(" ")[0].toLowerCase()));
  const everyone = /\b(sab|sabka|sabhi|all|everyone|poora|pura|whole)\b|सब|पूरा|সবার|সব|सर्व/.test(lower) || live.length === 1;
  if (!named.length && !everyone) {
    s.step = "booked";
    return say(s, "wa_which", { names: live.map((x) => x.name.split(" ")[0]).join(", ") });
  }
  const targets = named.length ? named : live;
  const refund = refundFor(b, targets.length);
  s.cancelTarget = { pnr: b.pnr, names: targets.map((x) => x.name), refund };
  s.step = "wa_cancel_q";
  return say(s, "wa_cancel_q", { who: targets.map((x) => x.name.split(" ")[0]).join(", "), refund });
}

function doCancel(s: Session): Turn {
  const c = s.cancelTarget!;
  const b = s.profile.bookings.find((x) => x.pnr === c.pnr)!;
  for (const x of b.passengers) if (c.names.includes(x.name)) { x.cancelled = true; x.status = "CAN"; }
  saveProfile(s.profile);
  s.booking = b;
  s.step = "booked";
  report("Cancelled", "mock", `${c.names.join(", ")}, refund ₹${c.refund}`);
  return say(s, "wa_cancelled", { refund: c.refund });
}

export function journeyCard(s: Session) {
  const o = s.chosen;
  return {
    from: placeLabel(o?.from ?? s.slots.from, s.lang),
    to: placeLabel(o?.to ?? s.slots.to, s.lang),
    date: s.slots.date ? dateLabel(o?.date ?? s.slots.date, s.lang) : "",
    pax: s.passengers.length || s.slots.pax || 0,
    lower: !!(s.slots.lower || s.passengers.some((p) => p.lower)),
    time: s.slots.time,
    kind: s.slots.kind,
    cls: o?.cls ?? s.slots.cls,
    train: o ? `${o.train.number} ${o.train.name}` : "",
    dep: o ? hhmm(o.depMin) : "",
    arr: o ? hhmm(o.arrMin) : "",
    status: o ? statusText(o, s.lang) : "",
    fare: o ? total(s) || o.fare : 0,
    passengers: s.passengers,
    booking: s.booking,
  };
}

export { placeLabel, statusText };
