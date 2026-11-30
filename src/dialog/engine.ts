// The conversation. One state machine serves the phone call, the app and WhatsApp.
import { alternates, ensureRoute, hhmm, pnr, search, stopsFor, tatkalOption, type ClassCode, type Option, type TimeOfDay, type TrainKind } from "@/engine/rail";
import { addDays, daysBetween, iso, today } from "@/data/calendar";
import { CITIES, STATION_NAMES, cityLabel, cityOf, stationLabel } from "@/data/places";
import { LANGS, detectLanguage, regionFor, type Lang } from "@/lang/languages";
import { t, type StringKey } from "@/lang/strings";
import { understand } from "@/nlu/understand";
import { codeLabel, groupLabel, skeleton } from "@/data/stations";
import { toDevanagari } from "@/lang/translit";
import { parse as parseRules, type Parsed } from "@/nlu/rules";
import { digilockerPeople, ensureProfile, saveProfile, type Booking, type BookedPassenger, type Passenger, type Profile } from "@/store/profiles";
import { attempt, getHealth, getMode, report } from "@/services/mode";
import { useFeature as feat, type FeatureId } from "./features";
import { concessionOf, concessionPct, ladiesQuota, lowerBerthEligible, paxFare } from "@/engine/concessions";

export type Channel = "call" | "app" | "wa";
export type Step =
  | "greet" | "resume_q" | "returning_q" | "collect" | "confirm_place" | "pref" | "options" | "alt" | "tatkal_q"
  | "pax_saved_q" | "digilocker_q" | "digilocker_wait" | "pax_name" | "pax_age" | "pax_gender" | "readback" | "change"
  | "pin" | "paying" | "booked" | "ended" | "handoff" | "wa_cancel_q" | "wa_confirm_heard"
  | "id_aadhaar" | "id_otp" | "id_pin1" | "id_pin2" | "region_pick" | "id_confirm" | "wl_q" | "retry_q" | "cls" | "berth" | "change_confirm" | "return_q" | "route_confirm" | "move_date" | "rebook_q" | "divyang_who" | "cancel_who";

export interface Slots { from?: string; to?: string; date?: string; pax?: number; lower?: boolean; cls?: ClassCode; berth?: "LB" | "MB" | "UB" | "SL" | "SU" | "any"; time?: TimeOfDay | "any"; kind?: TrainKind }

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
  queue?: Partial<Passenger>[]; // people the caller already named in the same breath, waiting for a missing age or gender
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
  lastSay: string[];
  log: { who: "bot" | "user"; text: string }[];
  slow: boolean;
  otp?: string;
  otpTries: number;
  pinDraft?: string;
  regionChoices?: string[];
  regionSlot?: "to" | "from";
  paxBase?: number;
  recMode?: "best" | "none"; // the options were presented as a recommendation, not a plain list
  showAll?: boolean;
  task?: "service"; // the call is about an existing ticket (status, location, cancel), not a new booking
  crm: { at: number; kind: string; text: string }[]; // notes written to the customer record during this call
  outbound?: Booking; // the trip just booked (or the one a callback is about), for the return journey
  outSlots?: Slots;
  returnDone?: boolean;
  moveFrom?: Booking; // the ticket being moved to another date: cancelled once the new one is paid
  rebookFrom?: Booking; // the ticket on a cancelled train, offered a replacement
  routeOk?: string; // "from>to" the caller has confirmed, so the same route is not asked twice
  returnAsked?: boolean;
  callbackAt?: string; // when we will call after they arrive
  pendingChange?: { upd: Slots; back: Step }; // a change of trip heard mid-call, waiting for a yes
  idVerified?: boolean; // the caller's IRCTC account was confirmed on this call
  afterId?: "pay"; // what to do once identity is confirmed
  regionPlace?: string;
  relations: NonNullable<Parsed["relations"]>;
  sms?: { text: string; at: number };
  kyc?: Passenger & { last4: string };
  features: Partial<Record<FeatureId, string>>;
  // What the call is about, when the screen knows it (a demo case): picks a greeting that fits instead of one line for every call.
  opening?: Opening;
  prefAsked?: boolean; // the berth / time question was asked once on this trip
  demo?: boolean; // a scripted demo: no live model calls, fixed ticket numbers, so every run says the same words
  sample?: boolean; // open demo: a caller with no ticket who asks about one gets a sample ticket to try it on
  assist?: boolean; // a traveller needs a wheelchair / help at the station
  divyang?: boolean; // the caller asked for the Divyangjan concession: we still need to know for whom
  assistSaid?: boolean;
  groupSaid?: boolean; // told that more than 6 people means two tickets
}

// "ticket": about a ticket they already hold. "trip": likely the same trip again. "open": no guess, just ask how to help.
export type Opening = "ticket" | "trip" | "open";

export interface Turn { say: string[]; end?: boolean; natural?: boolean }

let msgId = 0;
function wa(s: Session, from: "bot" | "user", text: string, kind?: WaMessage["kind"], voice?: boolean) {
  s.wa.push({ id: String(++msgId), from, text, kind, at: Date.now(), voice });
}

export function newSession(phoneRaw: string, device: "feature" | "smart", lang?: Lang): Session {
  const profile = ensureProfile(phoneRaw);
  const reg = regionFor(phoneRaw);
  return {
    phone: profile.phone, device, lang: lang ?? profile.lang ?? reg.lang, region: reg.region, profile, step: "greet",
    slots: {}, options: [], allOptions: [], alts: [], altIndex: 0, passengers: [], lowConf: 0, silences: 0, pinTries: 0, wa: [],
    lastSay: [], log: [], features: {}, crm: [], slow: false, otpTries: 0, relations: [],
  };
}

// ---------- labels ----------
function placeLabel(id: string | undefined, lang: Lang): string {
  if (!id) return "";
  if (id.startsWith("g:")) return groupLabel(id, lang);
  if (STATION_NAMES[id]) return stationLabel(id, lang);
  if (CITIES.some((c) => c.id === id)) return cityLabel(id, lang);
  return codeLabel(id, lang);
}
export function dateLabel(isoDate: string, lang: Lang): string {
  try {
    const d = new Date(isoDate + "T00:00:00");
    const out = new Intl.DateTimeFormat(LANGS[lang].bcp, { day: "numeric", month: "long" }).format(d);
    // A browser without month names for this language prints "M10 26": say it the Hindi way instead (the model translates it).
    return /M\d/.test(out) ? new Intl.DateTimeFormat("hi-IN", { day: "numeric", month: "long" }).format(d) : out;
  } catch {
    return isoDate;
  }
}
export function seatColour(o: Option): "green" | "yellow" | "red" {
  const a = o.avail;
  if (a.status === "AVL") return "green";
  if (a.status === "RAC" || (a.status === "WL" && a.chance >= 0.6)) return "yellow";
  return "red";
}
function statusText(o: Option, lang: Lang): string {
  const a = o.avail;
  if (a.status === "AVL") return t(lang, "st_avl");
  if (a.status === "RAC") return t(lang, "st_rac_plain"); // RAC is a sitting place, not "good chance"
  if (a.status === "WL" && a.chance >= 0.6) return t(lang, "st_wl_good");
  return t(lang, "st_hard");
}
export function statusDetail(o: Option, lang: Lang): string {
  const a = o.avail;
  if (a.status === "AVL") return t(lang, "st_avl");
  if (a.status === "RAC") return t(lang, "st_rac", { n: a.count });
  if (a.status === "WL") return t(lang, "st_wl", { n: a.count, p: Math.round(a.chance * 100) });
  return t(lang, "st_regret");
}
const CLASS_LABEL: Record<ClassCode, string> = { SL: "Sleeper", "3A": "3AC", "2A": "2AC", "1A": "1AC", CC: "Chair Car", "2S": "Second Sitting" };
export function classLabel(c: ClassCode): string { return CLASS_LABEL[c]; }
// Times and train names said the way a person would say them.
export function spokenTime(min: number, lang: Lang): string {
  const m = ((min % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60), mm = m % 60;
  if (lang === "en") {
    const part = h24 < 4 ? "at night" : h24 < 12 ? "in the morning" : h24 < 16 ? "in the afternoon" : h24 < 19 ? "in the evening" : "at night";
    const h12 = h24 % 12 || 12;
    return `${h12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${part}`;
  }
  if (lang !== "hi" && lang !== "bho" && lang !== "mr") return hhmm(min);
  const part = h24 < 4 ? "रात" : h24 < 12 ? "सुबह" : h24 < 16 ? "दोपहर" : h24 < 19 ? "शाम" : "रात";
  const h12 = h24 % 12 || 12;
  if (mm === 0) return `${part} ${h12} बजे`;
  if (mm === 30) return `${part} साढ़े ${h12} बजे`;
  return `${part} ${h12} बजकर ${mm} मिनट पर`;
}
const HI_WORDS: Record<string, string> = {
  express: "एक्सप्रेस", exp: "एक्सप्रेस", mail: "मेल", sf: "सुपरफास्ट", superfast: "सुपरफास्ट", rajdhani: "राजधानी", duronto: "दुरंतो", shatabdi: "शताब्दी",
  sampoorna: "संपूर्ण", kranti: "क्रांति", magadh: "मगध", poorva: "पूर्वा", farakka: "फरक्का", vikramshila: "विक्रमशिला", seemanchal: "सीमांचल",
  shramjeevi: "श्रमजीवी", garib: "गरीब", rath: "रथ", north: "नॉर्थ", east: "ईस्ट", new: "न्यू", delhi: "दिल्ली", patna: "पटना", howrah: "हावड़ा",
  gorakhdham: "गोरखधाम", vaishali: "वैशाली", sapt: "सप्त", lichchavi: "लिच्छवी", awadh: "अवध", assam: "असम", jansadharan: "जनसाधारण", humsafar: "हमसफ़र",
  bihar: "बिहार", sampark: "संपर्क", brahmaputra: "ब्रह्मपुत्र", mahananda: "महानंदा", kashi: "काशी", vishwanath: "विश्वनाथ", lucknow: "लखनऊ", mahabodhi: "महाबोधी",
  himgiri: "हिमगिरि", weekly: "वीकली", special: "स्पेशल", jn: "जंक्शन", anand: "आनंद", vihar: "विहार", terminal: "टर्मिनल", rajendra: "राजेंद्र", nagar: "नगर",
};
export function spokenTrain(o: Option, lang: Lang): string {
  if (lang !== "hi" && lang !== "bho" && lang !== "mr") return trainLabel(o);
  return toDevanagari(o.train.name);
}

function trainLabel(o: Option): string {
  // "DELHI ANAND VIHAR GUWAHATI NORTH EAST EXPRESS" -> "North East Express": the part people actually call it by.
  const words = o.train.name.replace(/\s+/g, " ").trim().toLowerCase().split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  const full = words.join(" ").replace(/\bExp\b/g, "Express").replace(/\bSf\b/g, "Superfast").replace(/\bJn\b/g, "Junction").replace(/\bT\.?\b/g, "Terminus");
  return full.length > 30 ? full.split(" ").slice(-3).join(" ") : full;
}

// ---------- greeting ----------
export function start(s: Session): Turn {
  const turn = startInner(s);
  turn.say = turn.say.map((x) => localNames(x, s.lang));
  return turn;
}

function startInner(s: Session): Turn {
  const p = s.profile;
  report("Caller recognised", "mock", p.name ? `Returning caller, ${LANGS[s.lang].name}` : `New caller, ${s.region}, ${LANGS[s.lang].name}`);
  feat(s, "language", `Started in ${LANGS[s.lang].name}: the number is from ${s.region}.`);
  crm(s, "call", p.name ? `Call from ${p.name}, recognised by number` : "Call from a new number");
  if (p.pending && p.name) {
    feat(s, "resume", `Last call ended halfway. Offered to continue the trip to ${placeLabel((p.pending as { slots: Slots }).slots.to, "en")}.`);
    const pend = p.pending as { step: Step; slots: Slots };
    s.slots = { ...pend.slots };
    s.step = "resume_q";
    return say(s, "resume", { name: p.name, to: placeLabel(s.slots.to, s.lang) });
  }
  // A caller who rings about a ticket they hold hears about that ticket, not "same trip again?".
  const upcoming = p.bookings.find((b) => b.passengers.some((x) => !x.cancelled));
  if (p.name && s.opening === "ticket" && upcoming) {
    s.step = "greet"; s.task = "service"; s.booking = upcoming;
    feat(s, "remember", `Recognised ${p.name} by number and opened with their ${placeLabel(upcoming.to, "en")} ticket.`);
    return say(s, "greet_ticket", { name: p.name, date: dateLabel(upcoming.date, s.lang), to: placeLabel(upcoming.to, s.lang) });
  }
  if (p.name && s.opening === "open") {
    s.step = "greet";
    feat(s, "remember", `Recognised ${p.name} by number.`);
    return say(s, "greet_open", { name: p.name });
  }
  if (p.name && p.lastRoute) {
    s.step = "returning_q";
    feat(s, "remember", `Recognised ${p.name} by number. Asked about the usual ${placeLabel(p.lastRoute.from, "en")} to ${placeLabel(p.lastRoute.to, "en")} trip.`);
    feat(s, "identity", "Verified on an earlier call, so no OTP this time.");
    const names = p.passengers.slice(0, 2).map((x) => x.name.split(" ")[0]).join(", ");
    return say(s, s.opening === "trip" ? "greet_trip" : "greet_back", { name: p.name, from: placeLabel(p.lastRoute.from, s.lang), to: placeLabel(p.lastRoute.to, s.lang), pax: names || t(s.lang, "people", { n: 1 }) });
  }
  if (p.name && p.passengers.some((x) => x.verified)) {
    s.step = "collect";
    feat(s, "identity", "Verified on an earlier call, so no OTP this time.");
    const hello = t(s.lang, "greet_new").split(/(?<=[।.!?])\s/)[0].replace(/,.*$/, "");
    return { say: [`${hello} ${p.name} जी।`.replace(" जी।", s.lang === "hi" || s.lang === "bho" ? " जी।" : "."), t(s.lang, "ask_route")] };
  }
  // First call from this number: confirm identity once (Aadhaar OTP, then a PIN). Mocked UIDAI e-KYC.
  // First call from this number: no identity check up front. The Aadhaar linked to the number is looked up quietly and
  // confirmed once, just before payment, when it actually matters.
  s.step = "collect";
  // Demos keep the opening line whose Sarvam voice is saved, so a replay never falls back to the browser voice.
  const hello = (s.demo ? DEMO_INTRO[s.lang] : undefined) ?? t(s.lang, "intro");
  const linked = s.phone.replace(/\D/g, "").padEnd(12, "7").slice(0, 12);
  s.kyc = { ...ekyc(s, linked), last4: linked.slice(-4) };
  report("IRCTC account found for this number", "mock", `${s.kyc.name} (confirmed before payment)`);
  return { say: [hello] };
}

const REGION_CITIES: Record<string, string[]> = {
  bihar: ["patna", "darbhanga", "muzaffarpur"],
  up: ["lucknow", "gorakhpur", "varanasi"],
  bengal: ["kolkata", "kolkata", "kolkata"],
};
// A sample ticket for the open demo: a visitor with nothing on record can still try status, cancel, refund, move and return.
function ensureSample(s: Session) {
  if (s.profile.bookings.some((b) => b.passengers.some((p) => !p.cancelled))) return;
  const date = iso(addDays(today(), 12));
  const b = {
    pnr: pnr(), trainNumber: "12394", trainName: "Sampoorna Kranti Express", date, from: "NDLS", to: "PNBE", bookFrom: "NDLS", bookTo: "PNBE",
    depMin: 17 * 60 + 15, arrMin: 8 * 60 + 5, cls: "SL", quota: "GN", farePer: 830, total: 1660, createdAt: Date.now(), sample: true,
    passengers: [
      { name: "Anita Rao", age: 38, gender: "F", status: "CNF", coach: "S3", berth: 25, berthType: "LB" },
      { name: "Dev Rao", age: 9, gender: "M", status: "CNF", coach: "S3", berth: 26, berthType: "MB" },
    ],
  } as unknown as Booking;
  s.profile.bookings.unshift(b);
  s.profile.lastRoute ??= { from: "delhi", to: "patna" };
  saveProfile(s.profile);
  crm(s, "sample", "Sample ticket created for this demo (Delhi to Patna, Anita and Dev Rao)");
  feat(s, "remember", "No ticket on this number yet, so a sample one was made to try status, cancel, refund, move and return on.");
}

function homeCities(s: Session): string[] {
  const r = s.region.toLowerCase();
  if (r.includes("bihar")) return REGION_CITIES.bihar;
  if (r.includes("uttar") || r.includes("lucknow")) return REGION_CITIES.up;
  if (r.includes("kolkata")) return ["kolkata", "patna", "guwahati"];
  return ["patna", "lucknow", "gorakhpur"];
}

function ekyc(s: Session, aadhaar: string): Passenger {
  const pool = digilockerPeople(s.phone + aadhaar.slice(-1), 1)[0];
  const first = ["Ramesh Kumar", "Suresh Yadav", "Vinod Paswan", "Mohammad Irfan", "Raju Mandal", "Arun Das"][Number(aadhaar.slice(-1)) % 6];
  const female = /Devi|Bai/.test(first);
  return { name: first, age: 25 + (Number(aadhaar.slice(-3)) % 40), gender: female ? "F" : "M", verified: true, lower: false, ...(pool ? {} : {}) };
}

// Writes a note to the customer record: kept on the profile, so the next call (and the booking window) shows it.
function crm(s: Session, kind: string, text: string) {
  const note = { at: Date.now(), kind, text };
  s.crm.push(note);
  s.profile.crm = [note, ...(s.profile.crm ?? [])].slice(0, 40);
  saveProfile(s.profile);
}

function say(s: Session, key: StringKey, vars: Record<string, string | number> = {}): Turn {
  return { say: [localNames(t(s.lang, key, vars), s.lang)] };
}

// Names are stored in English letters; Hindi callers should see and hear them in Devanagari.
const NAME_HI: Record<string, string> = {
  ramesh: "रमेश", sunita: "सुनीता", kamla: "कमला", sunil: "सुनील", mohan: "मोहन", geeta: "गीता", shanti: "शांति", arjun: "अर्जुन", pooja: "पूजा",
  suresh: "सुरेश", rekha: "रेखा", mohammad: "मोहम्मद", irfan: "इरफ़ान", lakshmi: "लक्ष्मी", arun: "अरुण", vinod: "विनोद", raju: "राजू",
  kumar: "कुमार", devi: "देवी", yadav: "यादव", lal: "लाल", das: "दास", paswan: "पासवान", mandal: "मंडल", kumari: "कुमारी", bai: "बाई",
};
export function localNames(text: string, lang: Lang): string {
  if (lang !== "hi" && lang !== "bho" && lang !== "mr") return text;
  return text.replace(/\b[A-Z][a-z]+\b/g, (w) => NAME_HI[w.toLowerCase()] ?? toDevanagari(w)); // names not in the list are transliterated
}
function join(...turns: Turn[]): Turn {
  return { say: turns.flatMap((x) => x.say), end: turns.some((x) => x.end) };
}

export function expecting(s: Session): string {
  switch (s.step) {
    case "collect": return !s.slots.to ? "to" : !s.slots.from ? "from" : !s.slots.date ? "date" : "pax";
    case "confirm_place": case "options": return "choice";
    case "alt": return "alt";
    case "pref": return "pref";
    case "pax_name": case "divyang_who": case "cancel_who": return "name";
    case "pax_age": return "age";
    case "pax_gender": return "gender";
    case "pin": case "id_pin1": case "id_pin2": return "pin";
    case "id_aadhaar": return "aadhaar";
    case "return_q": return "date";
    case "route_confirm": return "yesno";
    case "rebook_q": return "yesno";
    case "move_date": return "date";
    case "cls": return "class";
    case "berth": return "berth";
    case "id_confirm": case "wl_q": case "retry_q": return "yesno";
    case "id_otp": return "otp";
    case "region_pick": return "choice";
    default: return "yesno";
  }
}

// ---------- main turn ----------
export interface UserInput { text?: string; digits?: string; confidence?: number }

export async function handle(s: Session, input: UserInput, channel: Channel): Promise<Turn> {
  if (input.text) s.log.push({ who: "user", text: input.text });
  const turn = await handleInner(s, input, channel);
  turn.say = turn.say.map((x) => localNames(x, s.lang));
  // The conversation model: say it the way a warm, quick person would, keeping every fact.
  if (channel !== "wa") turn.say = await naturalise(s, turn, input.text ?? "");
  // Never leave the caller in silence: if nothing else applies, say what we need, simply.
  if (!turn.say.length && !turn.end && !["digilocker_wait", "paying", "ended", "handoff"].includes(s.step)) turn.say = join(say(s, "repeat"), reprompt(s)).say;
  if (turn.say.length) { s.lastSay = turn.say; s.log.push({ who: "bot", text: turn.say.join(" ") }); }
  s.log = s.log.slice(-12);
  return turn;
}

const GREETING_RE = /^(hi+|hello|hey|hlo|namaste|namaskar|नमस्ते|नमस्कार|हेलो|हैलो|हाय|राम राम|ram ram|pranam|प्रणाम|নমস্কার|ਸਤ ਸ੍ਰੀ ਅਕਾਲ|सत श्री अकाल|sat sri akal|வணக்கம்)[\s!.,।]*$/i;
async function handleInner(s: Session, input: UserInput, channel: Channel): Promise<Turn> {
  let detected: Lang = s.lang;
  if (input.text) {
    detected = detectLanguage(input.text, s.lang);
    if (detected !== s.lang) { s.lang = detected; report("Language detected", "mock", LANGS[detected].name); feat(s, "language", `Heard ${LANGS[detected].name} in the caller's voice and switched to it.`); }
    s.lastUser = input.text;
  }
  // Keypad input
  if (input.digits) return keypad(s, input.digits, channel);

  const text = input.text ?? "";
  // A bare "hello" / "नमस्ते" in the opening steps just gets the question again (no model call, no "didn't catch that").
  if (GREETING_RE.test(text.trim()) && ["collect", "greet"].includes(s.step) && !s.slots.to && !s.slots.from) return nextQuestion(s);
  const p = await understand(text, s.lang, { step: s.step, expecting: expecting(s), context: contextLine(s), history: s.log.slice(0, -1) }, iso(today()), s.demo);
  s.lastParsed = p;
  // Open demo: anyone may try status, cancel, refund, move or return, even before booking. With no ticket, make a sample one.
  if (s.sample && ["collect", "greet", "returning_q", "booked", "ended", "return_q"].includes(s.step) && !s.slots.to
    && (["status", "cancel", "where"].includes(p.intent) || /refund|रिफंड|reschedule|postpone|prepone|(तारीख|date).*(बदल|change|move)|वापसी|लौट|\breturn\b/i.test(text))) ensureSample(s);
  // Claude hears the language even when the speech recogniser wrote it in the wrong script (Punjabi as Devanagari). Follow it.
  // But Roman-typed Kannada or Tamil is not English: when our own word lists already named an Indian language, keep it.
  const romanIndian = p.lang === "en" && !["hi", "en"].includes(detected);
  if (p.source === "llm" && p.lang && p.lang !== s.lang && p.intent !== "lang" && !romanIndian && (text.trim().split(/\s+/).length >= 3 || p.lang !== "en")) {
    s.lang = p.lang;
    report("Language detected", "live", LANGS[p.lang].name);
    feat(s, "language", `Heard ${LANGS[p.lang].name} and switched to it.`);
  }
  if (p.intent === "lang" && p.lang) {
    s.lang = p.lang;
    report("Language switched", "mock", LANGS[p.lang].name);
    feat(s, "language", `Caller asked for ${LANGS[p.lang].name}; switched.`);
    return reprompt(s);
  }
  if (p.intent === "human") return handoff(s);
  // Things a caller can say at any moment.
  if (p.intent === "repeat") { report("Repeated slowly", "mock"); feat(s, "understand", "Caller asked to hear it again; repeated slower."); s.slow = true; return { say: s.lastSay.length ? s.lastSay : reprompt(s).say }; }
  if (p.intent === "slow") { s.slow = true; return { say: s.lastSay.length ? s.lastSay : reprompt(s).say }; }
  if (p.intent === "wait") return say(s, "wait_ok");
  if (p.intent === "stop" && !["booked", "ended"].includes(s.step)) {
    if (s.slots.to) { s.profile.pending = { step: "collect", slots: s.slots }; saveProfile(s.profile); }
    s.step = "ended";
    return { say: [t(s.lang, "stop_ok")], end: true };
  }
  if (p.intent === "price" && !["paying", "booked"].includes(s.step)) {
    const o = s.chosen ?? s.options[0];
    if (!o) return join(say(s, "price_later"), reprompt(s));
    return join(say(s, "price_info", { train: spokenTrain(o, s.lang), fare: o.fare }), reprompt(s));
  }
  // A complaint: written down and passed to Rail Madad, not argued with.
  if (channel !== "wa" && /complain|शिकायत|गंदा|गन्दा|गंदगी|dirty|filthy|bad service|खराब सर्विस|rude|बदतमीज|रिश्वत|bribe|overcharg|ज़्यादा पैसे|ज्यादा पैसे/i.test(text) && ["collect", "returning_q", "booked", "return_q", "ended", "greet"].includes(s.step) && !s.slots.to) {
    s.task = "service";
    crm(s, "complaint", `Complaint noted and sent to Rail Madad (139): "${text.slice(0, 80)}"`);
    feat(s, "service", "Complaint written down and passed to Rail Madad (139).");
    return join(say(s, "complaint_ack"), say(s, "next_complaint"));
  }
  // "Book the return": with a ticket on record and no trip under way, offer the way back for that ticket.
  if (channel !== "wa" && /वापसी|लौट|\breturn\b|wapas|वापस/i.test(text) && !p.date && ["collect", "greet", "returning_q", "ended", "booked"].includes(s.step) && !s.slots.to && !p.to) {
    const b = s.profile.bookings.find((x) => x.passengers.some((q) => !q.cancelled));
    if (b) {
      const live = b.passengers.filter((q) => !q.cancelled);
      s.outbound = b; s.outSlots = { from: b.from, to: b.to, pax: live.length, cls: b.cls, berth: "any" };
      s.passengers = live.map((q) => ({ name: q.name, age: q.age, gender: q.gender, verified: true, lower: q.lower })) as Passenger[];
      s.returnDone = false; s.returnAsked = true; s.step = "return_q";
      feat(s, "return", "Asked to book the way back for a ticket on record: same people and class, only the date is needed.");
      return say(s, "ask_return_date");
    }
  }
  // "Move my ticket to another date": needs a ticket, and no booking already under way.
  if (channel !== "wa" && /(तारीख|date|dinank|दिन).*(बदल|badal|change|move|shift|आगे|पीछे)|(टिकट|ticket).*(आगे|पीछे|move|shift|postpone|prepone|reschedule)|reschedule|postpone|prepone/i.test(text) && ["collect", "returning_q", "booked", "return_q", "ended", "greet"].includes(s.step) && !s.slots.to) {
    const b = s.profile.bookings.find((x) => x.passengers.some((p) => !p.cancelled));
    if (b) {
      s.task = "service"; s.booking = b;
      if (p.date && p.date !== b.date) return startMove(s, b, p.date);
      s.moveFrom = b; s.step = "move_date";
      return say(s, "move_ask", { date: dateLabel(b.date, s.lang) });
    }
  }
  // "Where is my refund?": answered from the record, not guessed.
  if (channel !== "wa" && /refund|रिफंड|पैसे वापस|पैसा वापस|paise wapas|ধরচ ফেরত/i.test(text) && ["collect", "returning_q", "booked", "return_q", "ended", "greet"].includes(s.step)) {
    const b = s.profile.bookings.find((x) => x.refund) ?? s.booking;
    s.task = "service";
    if (b?.refund) {
      s.booking = b;
      const who = b.passengers.filter((x) => x.cancelled).map((x) => x.name.split(" ")[0]).join(", ");
      crm(s, "refund", `Refund status read out: ₹${b.refund} for ${who || "cancelled passengers"}, 5 to 7 days`);
      return join(say(s, "refund_status", { who: who || (s.lang === "en" ? "your cancelled passengers" : "आपके कैंसल किए यात्रियों"), refund: b.refund }), say(s, "next_refund"));
    }
    crm(s, "refund", "Refund asked, nothing on record");
    return join(say(s, "refund_none"), say(s, "next_refund_none"));
  }
  // The return question is optional: "I don't know", noise or anything else that is not a date, a call request or a question
  // simply skips it. It is never asked twice.
  // "Call me when I get there" is the answer to the return question even if the model also wrote a reply.
  if (s.step === "return_q" && /call|कॉल|फोन|फ़ोन|पहुँच|पहुंच|arriv|reach|get there/i.test(text) && !p.date) { const r = await route(s, p, input); if (r) return r; }
  if (s.step === "return_q" && !p.reply && !["status", "cancel", "where", "price", "repeat", "slow", "wait", "stop", "human", "lang"].includes(p.intent)) {
    const r = await route(s, p, input);
    if (r) return r;
  }
  // Questions, small talk and mishearings: Claude answers in the caller's words and asks the current question again.
  if (p.reply && ["question", "chat", "noise", "dontknow", "unknown"].includes(p.intent)) {
    report(p.intent === "noise" ? "Didn't catch that" : "Answered in own words", "live", p.intent);
    if (p.intent === "noise") s.lowConf += 1;
    feat(s, "understand", p.intent === "noise" ? `Didn't trust a garbled line ("${text.slice(0, 40)}"), asked again simply.` : `Answered a side question in the caller's words: "${text.slice(0, 50)}"`);
    return { say: [p.reply], natural: true };
  }
  if (p.intent === "dontknow") return help(s);
  if (p.intent === "noise" || p.intent === "question" || p.intent === "chat") return join(say(s, "repeat"), reprompt(s));
  // A caller who was asking about a ticket now wants a new one: clear the ticket view; the old one stays in the record's history.
  if (s.task === "service" && (p.intent === "book" || p.to || p.from || p.nearby) && ["greet", "collect", "booked", "returning_q", "ended"].includes(s.step)) {
    s.task = undefined; s.booking = undefined; s.chosen = undefined; s.options = []; s.passengers = []; s.cancelTarget = undefined;
    crm(s, "booking_start", "New booking started; the earlier ticket stays in history");
  }
  const changed = await tripChange(s, p);
  if (changed) return changed;
  const serviceAsked = p.intent === "status" || p.intent === "cancel" || p.intent === "where";
  const hasTicket = !!s.booking || s.profile.bookings.some((b) => b.passengers.some((x) => !x.cancelled));
  if (serviceAsked && channel === "wa" && !["collect", "options", "alt"].includes(s.step)) return waService(s, p, text);
  // On a call: status, cancel and train location any time before a new trip is underway, then back to "anything else?".
  if (serviceAsked && channel !== "wa" && ["collect", "returning_q", "resume_q", "booked", "return_q", "ended", "greet", "id_confirm"].includes(s.step) && !s.slots.to) {
    if (!hasTicket) return join(say(s, "no_ticket"), reprompt(s));
    const t = waService(s, p, text);
    feat(s, "service", p.intent === "status" ? "Read out the ticket status by PNR, no app needed." : p.intent === "cancel" ? "Cancelled by voice, with the refund said upfront." : "Told where the train is.");
    // The follow-up fits what was just answered: after the status, the train; after the train, a good journey.
    return s.step === "wa_cancel_q" || s.step === "cancel_who" || s.step === "booked" && p.intent === "cancel" ? t : join(t, say(s, p.intent === "status" ? "next_status" : p.intent === "where" ? "next_where" : "anything_else"));
  }
  // Make sure trains for the route are loaded before any search this turn might run.
  const from = p.from ?? s.slots.from, to = p.to ?? s.slots.to;
  if (from && to) await ensureRoute(from, to);
  const turn = await route(s, p, input);
  if (turn) { s.lowConf = 0; s.silences = 0; return turn; }
  if (p.reply) { s.lowConf += 1; return { say: [p.reply], natural: true }; }
  return lowConfidence(s);
}

// Steps where the exact wording matters (identity, read-back, money, cancellation): never rephrased.
const FIXED_WORDING: Step[] = ["pax_name", "pax_age", "pax_gender", "id_confirm", "id_otp", "id_aadhaar", "id_pin1", "id_pin2", "pin", "readback", "paying", "wa_cancel_q", "digilocker_wait"];

// Fixed lines (identity, read-back) are translated once per language and remembered.
const TRANSLATED = new Map<string, string[]>();
// Bengali, Tamil, Devanagari and other native digits to 0-9, so "৩ এসি" still matches "3".
function toAsciiDigits(text: string): string {
  return text.replace(/[\u0966-\u096F\u09E6-\u09EF\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0AE6-\u0AEF\u0A66-\u0A6F]/g, (c) => String((c.charCodeAt(0) & 0xff) - ((c.charCodeAt(0) & 0x80) ? 0xe6 : 0x66)));
}

async function naturalise(s: Session, turn: Turn, userText: string): Promise<string[]> {
  // Hindi and English have complete scripts. Every other language has gaps, so the model also says it in the caller's own language.
  if (s.demo) return turn.say; // scripted demos use the engine's own wording, so they never change
  const foreign = s.lang !== "hi" && s.lang !== "en";
  const fixed = FIXED_WORDING.includes(s.step);
  const mode = fixed ? (foreign ? "translate" : null) : turn.end && !foreign ? null : "speak";
  if (!turn.say.length || turn.natural || !mode) return turn.say;
  if (!getHealth().llm || getMode() === "mock") return turn.say;
  const facts = turn.say;
  const numbers = (toAsciiDigits(facts.join(" ")).match(/\d+/g) ?? []).map((n) => String(+n)); // "03" and "3" are the same number
  const cacheKey = mode === "translate" ? `${s.lang}|${facts.join("|")}` : "";
  const hit = cacheKey ? TRANSLATED.get(cacheKey) : undefined;
  if (hit) return hit;
  const live = async () => {
    const r = await fetch("/api/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        lang: s.lang, target: `${LANGS[s.lang].name} (${LANGS[s.lang].native})`, mode, step: s.step, expecting: expecting(s), facts, lastUser: userText, context: contextLine(s), history: s.log.slice(0, -1),
        caller: s.profile.name ? `${s.profile.name}, returning caller` : "new caller",
      }),
    });
    if (!r.ok) throw new Error("speak " + r.status);
    const { text } = await r.json();
    const out = String(text ?? "").trim();
    // Guard: nothing may be lost or invented. Every number must survive, and it must not balloon.
    const said = new Set((toAsciiDigits(out).match(/\d+/g) ?? []).map((n) => String(+n)));
    // Other scripts run longer than Devanagari or Latin, so they get more room.
    if (!out || numbers.some((n) => !said.has(n)) || out.length > facts.join(" ").length * (foreign ? 2.4 : 1.7) + 50) throw new Error("rejected rewrite");
    return [out];
  };
  const out = await attempt("Conversation model", live, () => facts, foreign ? 11000 : 8000, true);
  if (out !== facts) { report("Conversation model", "live", foreign ? `Said in ${LANGS[s.lang].name}, facts checked` : "Rephrased naturally, facts checked"); if (cacheKey) TRANSLATED.set(cacheKey, out); }
  return out;
}

// The opening line of a call, in the caller's own language.
export async function startAsync(s: Session, callback = false): Promise<Turn> {
  const turn = callback ? startCallback(s) : start(s);
  turn.say = await naturalise(s, turn, "");
  return turn;
}

function lowConfidence(s: Session): Turn {
  s.lowConf += 1;
  report("Low confidence", "mock", `attempt ${s.lowConf}`);
  if (s.lowConf >= 4) return handoff(s);
  if (s.lowConf === 2 && s.step === "options" && s.options.length >= 2) {
    return say(s, "keypad_two", { a: trainLabel(s.options[0]), b: trainLabel(s.options[1]) });
  }
  if (s.step === "confirm_place" && s.placeCandidates) {
    return say(s, "keypad_two", { a: placeLabel(s.placeCandidates[0], s.lang), b: placeLabel(s.placeCandidates[1], s.lang) });
  }
  return help(s);
}

// "Kashmir", "Shimla": no station there. Offer the nearest railheads, or take the only one and say how to get on from it.
function offerNearby(s: Session, n: NonNullable<Parsed["nearby"]>): Turn {
  const slot = n.slot;
  s.slots[slot] = undefined;
  s.chosen = undefined; s.options = []; s.alts = [];
  const names = n.ids.map((id) => placeLabel(id, s.lang));
  feat(s, "proximity", `"${n.label}" has no station of its own. Nearest railheads: ${n.ids.map((id) => placeLabel(id, "en")).join(", ")}.`);
  report("Nearest stations offered", "live", `${n.label}: ${n.ids.map((id) => placeLabel(id, "en")).join(", ")}`);
  if (n.ids.length === 1) {
    s.slots[slot] = n.ids[0]; s.step = "collect";
    return join(say(s, "near_one", { place: n.label, a: names[0] }), nextQuestion(s));
  }
  s.regionChoices = n.ids; s.regionSlot = slot; s.regionPlace = n.label; s.step = "region_pick";
  return n.ids.length === 2 ? say(s, "near_pick2", { place: n.label, a: names[0], b: names[1] }) : say(s, "near_pick", { place: n.label, a: names[0], b: names[1], c: names[2] });
}

function changeWords(s: Session, upd: Slots): string {
  const parts: string[] = [];
  if (upd.to) parts.push(s.lang === "en" ? `to ${placeLabel(upd.to, s.lang)}` : `${placeLabel(upd.to, s.lang)} जाना है`);
  if (upd.from) parts.push(s.lang === "en" ? `from ${placeLabel(upd.from, s.lang)}` : `${placeLabel(upd.from, s.lang)} से`);
  if (upd.date) parts.push(s.lang === "en" ? `on ${dateLabel(upd.date, s.lang)}` : `${dateLabel(upd.date, s.lang)} को`);
  if (upd.pax) parts.push(t(s.lang, "people", { n: upd.pax }));
  return parts.join(", ");
}

// Applies a confirmed change and carries on from the first question that is now open.
async function applyChange(s: Session, upd: Slots): Promise<Turn> {
  Object.assign(s.slots, upd);
  s.chosen = undefined; s.options = []; s.alts = [];
  if (upd.pax) s.passengers = [];
  if (upd.from && upd.to && upd.from === s.slots.to) s.slots.to = undefined;
  if (s.slots.from && s.slots.to) { await ensureRoute(s.slots.from, s.slots.to); s.routeOk = `${s.slots.from}>${s.slots.to}`; } // the change itself was confirmed
  report("Trip changed", "mock", describeSlots(s.slots));
  feat(s, "change", `Changed mid-call after a quick confirmation: now ${describeSlots(s.slots)}.`);
  s.step = "collect";
  return join(say(s, "changed_to", { what: changeWords(s, upd) }), nextQuestion(s));
}

// A return ticket: same people, class and berth, the route turned around, on the date they give.
async function startReturn(s: Session, date: string): Promise<Turn> {
  const o = s.outSlots!;
  s.slots = { from: o.to, to: o.from, date, pax: o.pax, cls: o.cls, berth: o.berth, lower: o.lower };
  s.chosen = undefined; s.options = []; s.alts = []; s.booking = undefined; s.recMode = undefined; s.showAll = false;
  s.returnDone = true;
  s.step = "collect";
  if (s.slots.from && s.slots.to) { await ensureRoute(s.slots.from, s.slots.to); s.routeOk = `${s.slots.from}>${s.slots.to}`; }
  feat(s, "return", `Return booked from the same call: ${placeLabel(s.slots.from, "en")} to ${placeLabel(s.slots.to, "en")} on ${dateLabel(date, "en")}, same people and class.`);
  report("Return journey", "mock", describeSlots(s.slots));
  return join(say(s, "return_ok", { date: dateLabel(date, s.lang), from: placeLabel(s.slots.from, s.lang), to: placeLabel(s.slots.to, s.lang) }), nextQuestion(s));
}

// "Call me after I reach": we schedule an outbound call for after they arrive.
function scheduleReturnCall(s: Session): Turn {
  const ob = s.outbound!, o = s.outSlots!;
  const arrive = new Date(ob.date + "T00:00:00");
  if (ob.arrMin < ob.depMin) arrive.setDate(arrive.getDate() + 1); // overnight train
  arrive.setMinutes(ob.arrMin % 1440 + 180); // a few hours after arrival
  const when = `${dateLabel(iso(arrive), s.lang)}`;
  const cb = { id: "cb-" + Date.now(), kind: "return" as const, due: arrive.toISOString(), pnr: ob.pnr, outDate: ob.date, outSlots: o, passengers: s.passengers };
  s.profile.callbacks = [...(s.profile.callbacks ?? []), cb];
  saveProfile(s.profile);
  s.callbackAt = `${dateLabel(iso(arrive), "en")}, a few hours after arrival`;
  s.step = "booked";
  feat(s, "return", `Call scheduled for ${s.callbackAt}: we ring them at the destination and offer the return.`);
  report("Callback scheduled", "mock", `Return help, ${s.callbackAt}`);
  crm(s, "callback", `Return-journey call scheduled: ${s.callbackAt}`);
  return say(s, "cb_set", { place: placeLabel(o.to, s.lang), when });
}

// Outbound calls about a ticket they already hold: a waitlist that confirmed, or a train running late.
function serviceCallback(s: Session, cb: NonNullable<Session["profile"]["callbacks"]>[number]): Turn {
  const b = s.profile.bookings.find((x) => x.pnr === cb.pnr) ?? s.profile.bookings[0];
  s.task = "service"; s.booking = b; s.step = "booked";
  s.profile.callbacks = (s.profile.callbacks ?? []).filter((x) => x.id !== cb.id);
  const name = s.profile.name ?? "";
  let turn: Turn;
  if (cb.kind === "wl") {
    b.passengers = b.passengers.map((p, i) => ({ ...p, status: "CNF", coach: "S5", berth: 12 + i, berthType: i ? "MB" : "LB" })) as typeof b.passengers;
    const seats = b.passengers.map((p) => `${p.name.split(" ")[0]}: ${s.lang === "en" ? `coach ${p.coach}, seat ${p.berth}` : `कोच ${p.coach}, सीट ${p.berth}`}`).join("; ");
    crm(s, "waitlist", `Waitlist confirmed on PNR ${b.pnr}, we called to tell them`);
    feat(s, "return", "Outbound call: the waitlisted ticket confirmed, and we told them before they had to ask.");
    turn = say(s, "cb_wl", { name, train: b.trainName, date: dateLabel(b.date, s.lang), seats });
  } else if (cb.kind === "cancelled") {
    // The railway cancelled the train: the refund is automatic, and we offer a replacement.
    const total = b.passengers.reduce((n) => n + b.farePer, 0);
    b.passengers = b.passengers.map((p) => ({ ...p, status: "CAN", cancelled: true })) as typeof b.passengers;
    b.refund = total; b.refundAt = Date.now();
    s.rebookFrom = b; s.step = "rebook_q";
    crm(s, "cancelled", `Train cancelled, ${b.trainName}: refund of ₹${total} is automatic. We called and offered another train`);
    feat(s, "return", "Outbound call: the train was cancelled; the refund is automatic and another train is offered.");
    turn = say(s, "cb_cancelled", { name, train: b.trainName, date: dateLabel(b.date, s.lang), refund: total });
  } else if (cb.kind === "platform") {
    const was = 1 + (Number(b.trainNumber) % 9), now = was === 7 ? 4 : 7;
    crm(s, "platform", `Platform change, ${b.trainName}: ${was} to ${now}. We called to tell them`);
    feat(s, "return", "Outbound call: the platform changed, told before they reached the station.");
    turn = say(s, "cb_platform", { name, train: b.trainName, was, now, time: spokenTime(b.depMin, s.lang), coach: b.passengers[0]?.coach || "" });
  } else if (cb.kind === "chart") {
    // The chart is prepared: the first waitlisted person got a berth, the second is RAC (shares a side berth, travels for sure).
    b.passengers = b.passengers.map((p, i) => (i === 0 ? { ...p, status: "CNF", coach: "S4", berth: 22, berthType: "UB" } : { ...p, status: "RAC 3", coach: "S4", berth: 23, berthType: "SL" })) as typeof b.passengers;
    const [a, c] = b.passengers;
    crm(s, "chart", `Chart prepared on PNR ${b.pnr}: ${a.name.split(" ")[0]} confirmed S4-22, ${c?.name.split(" ")[0]} RAC 3. We called to tell them`);
    feat(s, "waitlist", "Outbound call: chart prepared, final seats said in plain words (confirmed, and RAC explained).");
    turn = say(s, "cb_chart", { name, train: b.trainName, a: a.name.split(" ")[0], b: c?.name.split(" ")[0] ?? "" });
  } else {
    crm(s, "delay", `Train delay alert, ${b.trainName}: about 40 minutes late`);
    feat(s, "return", "Outbound call: the train is running late, with the new time and platform.");
    turn = say(s, "cb_delay", { name, train: b.trainName, mins: 40, time: spokenTime(b.depMin + 40, s.lang), pf: 1 + (Number(b.trainNumber) % 9) });
  }
  saveProfile(s.profile);
  report("Outbound call", "mock", cb.kind === "wl" ? "Waitlist confirmed" : cb.kind === "cancelled" ? "Train cancelled" : "Train delay");
  turn.say = turn.say.map((x) => localNames(x, s.lang));
  return turn;
}

// A replacement for a cancelled train: the same route and people, on the date they pick.
async function startRebook(s: Session, date: string): Promise<Turn> {
  const b = s.rebookFrom!;
  const live = b.passengers.map((p) => ({ name: p.name, age: p.age, gender: p.gender, verified: true, lower: p.lower })) as Passenger[];
  s.slots = { from: b.from, to: b.to, date, pax: live.length, cls: b.cls, berth: "any", time: "any" };
  s.passengers = live; s.chosen = undefined; s.options = []; s.alts = []; s.booking = undefined; s.task = undefined; s.recMode = undefined; s.showAll = false;
  s.returnDone = true; s.routeOk = `${b.from}>${b.to}`; s.rebookFrom = undefined; s.step = "collect";
  await ensureRoute(b.from, b.to);
  crm(s, "rebook", `Replacement for the cancelled train, ${dateLabel(date, "en")}`);
  return join(say(s, "rebook_ok", { date: dateLabel(date, s.lang) }), nextQuestion(s));
}

// "Move my ticket to 3 November": search the new date with the same people, class and route. The old ticket is cancelled once the new one is paid.
async function startMove(s: Session, b: Booking, date: string): Promise<Turn> {
  const live = b.passengers.filter((p) => !p.cancelled).map((p) => ({ name: p.name, age: p.age, gender: p.gender, verified: true, lower: p.lower })) as Passenger[];
  s.moveFrom = b; s.task = undefined; s.booking = undefined;
  s.slots = { from: b.from, to: b.to, date, pax: live.length, cls: b.cls, berth: "any", time: "any" };
  s.passengers = live; s.chosen = undefined; s.options = []; s.alts = []; s.recMode = undefined; s.showAll = false;
  s.returnDone = true; s.routeOk = `${b.from}>${b.to}`; s.step = "collect";
  await ensureRoute(b.from, b.to);
  crm(s, "move", `Moving PNR ${b.pnr} to ${dateLabel(date, "en")}`);
  feat(s, "change", `Moving the ticket to ${dateLabel(date, "en")}: same people and class, old ticket cancelled when the new one is paid.`);
  return join(say(s, "move_ok", { date: dateLabel(date, s.lang) }), nextQuestion(s));
}

// The outbound call: we phone the caller after they reached, and ask about the way back.
export function startCallback(s: Session): Turn {
  const cb = s.profile.callbacks?.[0];
  if (!cb) return start(s);
  if (cb.kind !== "return") return serviceCallback(s, cb);
  s.outSlots = cb.outSlots as Slots;
  s.outbound = { date: cb.outDate, pnr: cb.pnr } as Booking;
  s.passengers = cb.passengers;
  s.step = "return_q";
  s.profile.callbacks = (s.profile.callbacks ?? []).slice(1);
  saveProfile(s.profile);
  feat(s, "return", "We called them after they reached, and offered help with the return journey.");
  report("Outbound call", "mock", "Return journey callback");
  crm(s, "outbound", "Rail Saathi called after arrival to help with the return journey");
  const turn = say(s, "cb_hello", { name: s.profile.name ?? "", place: placeLabel(s.outSlots.to, s.lang) });
  turn.say = turn.say.map((x) => localNames(x, s.lang));
  return turn;
}

// The caller changes their mind ("nahi, Lucknow jaana hai", "date badalni hai") at any point before payment.
const AFTER_TRIP: Step[] = ["cls", "berth", "retry_q", "pref", "options", "alt", "tatkal_q", "wl_q", "pax_saved_q", "digilocker_q", "pax_name", "pax_age", "pax_gender", "readback", "change", "confirm_place", "region_pick", "collect"];
async function tripChange(s: Session, p: Parsed): Promise<Turn | null> {
  if (!AFTER_TRIP.includes(s.step)) return null;
  const lu = (s.lastUser ?? "").toLowerCase();
  const wantsChange = p.intent === "change" || /badal|बदल|change|galat|गलत|nahi.*jaana|नहीं.*जाना|instead|की जगह/.test(lu);
  const inPassengerStep = ["pax_name", "pax_age", "pax_gender"].includes(s.step);
  if (s.step === "region_pick") return null; // answering the station question, not changing the trip
  if (inPassengerStep && !wantsChange) return null; // a name like "Gaya" or "Kamla" is a name, not a station
  // "ठीक है, आप यही टिकट बुक कर सकते हैं" is a yes, not a new destination.
  const agrees = p.intent === "yes" || /बुक कर|book kar|book it|यही|yahi|ठीक है|theek hai|thik hai|\bok\b|okay|हाँ|haan|चलेगा|chalega/.test(lu);
  if (agrees && !wantsChange) return null;
  if (p.nearby && !inPassengerStep) { mergeSlots(s, p); return offerNearby(s, p.nearby); }
  const upd: Slots = {};
  // Only a real station or city counts; a stray word ("सकते") must never become a destination.
  const real = (x?: string) => !!x && stopsFor(x).length > 0;
  if (real(p.to) && p.to !== s.slots.to) upd.to = p.to;
  if (real(p.from) && p.from !== s.slots.from) upd.from = p.from;
  if (!inPassengerStep && p.date && p.date !== s.slots.date && s.slots.date) upd.date = p.date;
  if (!inPassengerStep && wantsChange && p.pax && p.pax !== s.slots.pax) upd.pax = p.pax;
  // In the trip questions themselves, new values are normal answers, not changes.
  if (s.step === "collect" && !wantsChange) return null;

  if (Object.keys(upd).length) {
    // Never change the trip on a single hearing: it may be a mishearing or the bot's own voice. Ask first.
    s.pendingChange = { upd, back: s.step };
    s.step = "change_confirm";
    report("Change to confirm", "live", changeWords(s, upd));
    return say(s, "confirm_change", { what: changeWords(s, upd) });
  }
  if (!wantsChange) return null;
  if (/jagah|destination|station|kahan|जगह|स्टेशन|मंज़िल|मंजिल|कहाँ|कहां/.test(lu)) { s.slots.to = undefined; s.chosen = undefined; s.step = "collect"; return say(s, "ask_to_again"); }
  if (/din|date|tarikh|दिन|तारीख|डेट/.test(lu)) { s.slots.date = undefined; s.chosen = undefined; s.step = "collect"; return say(s, "ask_date_again"); }
  if (/log|yatri|passenger|लोग|यात्री|सवारी/.test(lu)) { s.slots.pax = undefined; s.passengers = []; s.chosen = undefined; s.step = "collect"; return say(s, "ask_pax"); }
  if (/train|ट्रेन|गाड़ी|gaadi/.test(lu) && s.options.length) { s.step = "options"; return presentOptions(s, false); }
  return null;
}

// When the caller is stuck, explain the question with an example instead of "say again".
function help(s: Session): Turn {
  const key: StringKey | null =
    s.step === "collect" || s.step === "greet" ? (!s.slots.to && !s.slots.from ? "help_route" : !s.slots.to ? "help_to" : !s.slots.from ? "help_from" : !s.slots.date ? "help_date" : "help_pax")
    : s.step === "pref" ? "help_pref"
    : s.step === "return_q" ? "return_ask"
    : s.step === "cls" ? "help_class"
    : s.step === "berth" ? "help_berth"
    : s.step === "options" || s.step === "region_pick" || s.step === "confirm_place" ? "help_choice"
    : s.step === "pax_name" ? "help_name"
    : s.step === "pax_age" ? "help_age"
    : s.step === "id_aadhaar" ? "aadhaar_help"
    : s.step === "id_otp" ? "otp_ask"
    : ["readback", "pax_saved_q", "digilocker_q", "alt", "tatkal_q", "returning_q", "resume_q", "id_confirm", "wl_q", "route_confirm"].includes(s.step) ? "help_yesno"
    : null;
  if (s.step === "collect" && !s.slots.to && s.lowConf >= 2) {
    const c = homeCities(s);
    s.regionChoices = c; s.step = "region_pick";
    return say(s, "home_pick", { a: placeLabel(c[0], s.lang), b: placeLabel(c[1], s.lang), c: placeLabel(c[2], s.lang) });
  }
  if (s.step === "id_aadhaar" && s.lowConf >= 2) { s.step = "collect"; return join(say(s, "aadhaar_skip"), nextQuestion(s)); }
  if (s.step === "pref") { s.slots.time = "any"; return runSearch(s); }
  if (s.step === "collect" && s.slots.to && s.slots.from && s.slots.date && s.slots.pax) return nextQuestion(s);
  if (!key) return join(say(s, "repeat"), reprompt(s));
  return say(s, key);
}

function handoff(s: Session): Turn {
  crm(s, "handoff", "Passed to a person with the conversation so far");
  s.step = "handoff";
  report("Handed to a person", "mock", "Transcript sent to support console");
  return { say: [t(s.lang, "handoff")], end: true };
}

export function reprompt(s: Session): Turn {
  switch (s.step) {
    case "greet": case "collect": return nextQuestion(s);
    case "returning_q": case "resume_q": return start({ ...s, step: "greet" } as Session);
    case "pref": return say(s, "ask_pref");
    case "return_q": return say(s, "return_ask");
    case "move_date": return say(s, "move_ask", { date: s.moveFrom ? dateLabel(s.moveFrom.date, s.lang) : "" });
    case "rebook_q": return say(s, "ask_rebook_date");
    case "route_confirm": return say(s, "route_confirm", { from: placeLabel(s.slots.from, s.lang), to: placeLabel(s.slots.to, s.lang) });
    case "change_confirm": return say(s, "confirm_change", { what: s.pendingChange ? changeWords(s, s.pendingChange.upd) : "" });
    case "cls": return say(s, "ask_class");
    case "berth": return say(s, "ask_berth");
    case "options": return presentOptions(s, false);
    case "alt": return altLine(s);
    case "pax_name": return say(s, s.passengers.length ? "pax_next" : "pax_name");
    case "pax_age": return say(s, "pax_age", { name: s.draft?.name ?? "" });
    case "pax_gender": return say(s, "pax_gender", { name: s.draft?.name ?? "" });
    case "readback": return readback(s);
    case "cancel_who": return say(s, "wa_which", { names: (s.booking?.passengers ?? []).filter((x) => !x.cancelled).map((x) => x.name.split(" ")[0]).join(", ") });
    case "divyang_who": return say(s, "divyang_who", { names: s.passengers.map((x) => x.name.split(" ")[0]).join(", ") });
    case "pin": return say(s, "pin_ask");
    case "confirm_place": return say(s, "which_station", { a: placeLabel(s.placeCandidates?.[0], s.lang), b: placeLabel(s.placeCandidates?.[1], s.lang) });
    case "digilocker_q": return say(s, "digilocker_offer");
    case "pax_saved_q": return paxSavedQuestion(s);
    case "id_aadhaar": return say(s, "aadhaar_ask");
    case "id_confirm": return say(s, "id_found", { name: s.kyc?.name ?? "", last4: (s.kyc?.last4 ?? "").split("").join(" ") });
    case "wl_q": return say(s, "wl_warn");
    case "id_otp": return say(s, "otp_ask");
    case "id_pin1": return say(s, "pin_new");
    case "id_pin2": return say(s, "pin_again");
    case "region_pick": if (s.regionPlace && s.regionChoices) return offerNearby(s, { label: s.regionPlace, ids: s.regionChoices, slot: s.regionSlot ?? "to" }); return say(s, "home_pick", { a: placeLabel(s.regionChoices?.[0], s.lang), b: placeLabel(s.regionChoices?.[1], s.lang), c: placeLabel(s.regionChoices?.[2], s.lang) });
    default: return say(s, "ok");
  }
}

function mergeSlots(s: Session, p: Parsed) {
  for (const k of ["from", "to", "date", "pax", "lower", "cls", "berth", "time", "kind"] as const) {
    if (p[k] !== undefined && p[k] !== null) (s.slots as Record<string, unknown>)[k] = p[k];
  }
  if (p.assist && !s.assist) {
    s.assist = true; s.slots.lower = true;
    feat(s, "assist", "Someone needs a wheelchair: lower berth, and a wheelchair with a porter booked at the boarding station.");
    crm(s, "assist", "Wheelchair and porter needed at the boarding station; lower berth");
  }
  if (p.divyang && !s.divyang) {
    s.divyang = true; s.slots.lower = true;
    feat(s, "concession", "Divyangjan concession asked for: applied to the right passenger, lower berth, certificate reminder at boarding.");
  }
  if (p.from || p.to || p.date || p.pax) report("Understood", p.source === "llm" ? "live" : "mock", describeSlots(s.slots));
  if ([p.from, p.to, p.date, p.pax].filter(Boolean).length >= 3) feat(s, "understand", `Took the whole trip from one sentence: ${describeSlots(s.slots)}.`);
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
  if (p.relations?.length) s.relations = p.relations;
  switch (s.step) {
    case "id_confirm": {
      if (p.intent === "yes") return sendOtp(s, false);
      if (p.intent === "no") {
        s.kyc = undefined;
        feat(s, "identity", "Caller said the IRCTC account isn't theirs; carried on without it. Asked only once.");
        if (s.afterId === "pay") { s.afterId = undefined; s.idVerified = true; return join(say(s, "id_no"), startPayment(s)); }
        s.step = "collect";
        return say(s, "id_no");
      }
      if (p.to || p.from) { mergeSlots(s, p); s.step = "collect"; s.kyc = undefined; return nextQuestion(s); }
      return null;
    }
    case "move_date": {
      const b = s.moveFrom;
      if (b && p.date && p.date !== b.date) return startMove(s, b, p.date);
      if (p.intent === "no" || p.intent === "stop") { s.moveFrom = undefined; s.step = "booked"; return say(s, "ok"); }
      return null;
    }
    case "rebook_q": {
      if (p.date) return startRebook(s, p.date);
      if (p.intent === "yes") return say(s, "ask_rebook_date");
      s.step = "booked"; s.rebookFrom = undefined;
      return say(s, "rebook_no");
    }
    case "route_confirm": {
      const sl = s.slots;
      if ((p.to || p.from || p.nearby) && p.intent !== "yes") {
        // A correction instead of a yes: "no, Lucknow". Apply it and confirm the new route.
        if (p.nearby) return offerNearby(s, p.nearby);
        if (p.to) sl.to = p.to;
        if (p.from) sl.from = p.from;
        if (sl.from && sl.from === sl.to) sl.to = undefined;
        s.chosen = undefined; s.options = []; s.alts = [];
        if (sl.from && sl.to) await ensureRoute(sl.from, sl.to);
        s.step = "collect";
        return nextQuestion(s);
      }
      if (p.intent === "yes" || p.intent === "anyone") {
        s.routeOk = `${sl.from}>${sl.to}`;
        mergeSlots(s, { ...p, to: undefined, from: undefined });
        s.step = "collect";
        return nextQuestion(s);
      }
      if (p.intent === "no") { sl.from = undefined; sl.to = undefined; s.routeOk = undefined; s.step = "collect"; return say(s, "route_redo"); }
      return null;
    }
    case "return_q": {
      const ob = s.outbound;
      if (!ob) { s.step = "booked"; return null; }
      const wantsCall = /call|कॉल|फोन|बाद में|बाद मे|later|पहुँच|पहुंच|पहुंचकर|arriv|reach|get there/i.test(s.lastUser ?? "");
      if (p.date) {
        if (p.date <= ob.date) return say(s, "return_date_after");
        return startReturn(s, p.date);
      }
      if (wantsCall) return scheduleReturnCall(s);
      if (p.intent === "yes" && !s.returnAsked) { s.returnAsked = true; return say(s, "ask_return_date"); }
      // The return is optional: one "no", or anything that is not a date or a call request, and we leave it. Never asked twice.
      s.step = "booked";
      crm(s, "return", "Return journey: caller skipped");
      return say(s, "return_no");
    }
    case "change_confirm": {
      const pc = s.pendingChange;
      if (!pc) { s.step = "collect"; return nextQuestion(s); }
      if (p.intent === "yes") { s.pendingChange = undefined; return applyChange(s, pc.upd); }
      if (p.intent === "no") { s.pendingChange = undefined; s.step = pc.back; return join(say(s, "keep_same"), reprompt(s)); }
      return null;
    }
    case "retry_q": {
      if (p.date) { s.slots.date = p.date; return runSearch(s); }
      if (p.intent === "yes") { s.slots.date = iso(addDays(new Date(s.slots.date + "T00:00:00"), 1)); s.slots.time = "any"; return runSearch(s); }
      if (p.intent === "no") { s.slots.date = undefined; s.step = "collect"; return say(s, "ask_date_again"); }
      return null;
    }
    case "wl_q": {
      if (p.intent === "yes") return startPassengers(s);
      if (p.intent === "no") { s.step = "options"; return presentOptions(s, false); }
      return null;
    }
    case "id_aadhaar": {
      if (p.intent === "no" || /nahi hai|नहीं है|याद नहीं|nahi yaad|पास नहीं/.test(s.lastUser ?? "")) { s.step = "collect"; return join(say(s, "aadhaar_skip"), nextQuestion(s)); }
      if (p.digits) return keypad(s, p.digits, "call") as Turn;
      if (p.to || p.from) { mergeSlots(s, p); s.step = "collect"; return join(say(s, "aadhaar_skip"), nextQuestion(s)); }
      return null;
    }
    case "id_otp": {
      const spoken = (s.lastUser ?? "").replace(/[^0-9०-९]/g, "");
      if (p.digits && p.digits.length >= 6) return keypad(s, p.digits.slice(0, 6), "call") as Turn;
      if (spoken.length >= 6) return keypad(s, spoken.slice(0, 6), "call") as Turn;
      if (/nahi aaya|नहीं आया|nahi mila|नहीं मिला|resend|dobara bhejo|फिर से भेजो/.test(s.lastUser ?? "")) return sendOtp(s, true);
      // "That account isn't mine": carry on without it, said once.
      if (p.intent === "no" && s.afterId === "pay") { s.kyc = undefined; s.afterId = undefined; s.idVerified = true; feat(s, "identity", "Caller said the IRCTC account isn't theirs; carried on without it."); return join(say(s, "id_no"), startPayment(s)); }
      return null;
    }
    case "id_pin1": case "id_pin2": case "pin":
      if (p.digits || /\d{3,}/.test(s.lastUser ?? "")) return say(s, "pin_no_speak");
      return null;
    case "region_pick": {
      const c = s.regionChoices ?? [];
      const slot = s.regionSlot ?? "to";
      let idx = p.choice ? p.choice - 1 : -1;
      const said = p.to ?? p.from;
      if (idx < 0 && said) idx = c.indexOf(said);
      if (idx < 0 && p.nearby) return offerNearby(s, p.nearby);
      if (idx < 0 && said) { s.slots[slot] = said; s.step = "collect"; s.regionSlot = undefined; s.regionPlace = undefined; return join(say(s, "near_ok", { a: placeLabel(said, s.lang) }), nextQuestion(s)); }
      if (idx < 0 && (p.intent === "yes" || p.intent === "anyone")) idx = 0;
      if (idx < 0 || !c[idx]) return null;
      s.slots[slot] = c[idx]; s.step = "collect"; s.regionSlot = undefined; s.regionPlace = undefined;
      return join(say(s, "near_ok", { a: placeLabel(c[idx], s.lang) }), nextQuestion(s));
    }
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
      // "If no train was found for the to-place but the caller says only a state or 'gaon', offer three stations."
      if (p.nearby && !s.slots[p.nearby.slot]) { mergeSlots(s, p); return offerNearby(s, p.nearby); }
      if (p.region && !p.to && !s.slots.to) {
        mergeSlots(s, p);
        const c = p.region === "home" ? homeCities(s) : REGION_CITIES[p.region] ?? homeCities(s);
        if (c[0] === c[1]) { s.slots.to = c[0]; s.step = "collect"; return nextQuestion(s); }
        s.regionChoices = c; s.step = "region_pick";
        report("Asked which station", "mock", p.region === "home" ? `Home region ${s.region}` : p.region);
        feat(s, "home", `Caller said "${p.region === "home" ? "home" : p.region}"; offered ${c.map((x) => placeLabel(x, "en")).join(", ")}.`);
        return p.region === "home"
          ? say(s, "home_pick", { a: placeLabel(c[0], s.lang), b: placeLabel(c[1], s.lang), c: placeLabel(c[2], s.lang) })
          : say(s, "region_pick", { region: p.region === "up" ? "यूपी" : p.region === "bihar" ? "बिहार" : "बंगाल", a: placeLabel(c[0], s.lang), b: placeLabel(c[1], s.lang), c: placeLabel(c[2], s.lang) });
      }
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
        s.routeOk = `${lr.from}>${lr.to}`; // they just heard the whole route and said yes
        if (p.pax) s.slots.pax = p.pax;
        if (p.date) s.slots.date = p.date;
        if (p.lower) s.slots.lower = true;
        s.step = "collect";
        return nextQuestion(s);
      }
      if (p.intent === "no" && !p.to && !p.nearby) { s.step = "collect"; return nextQuestion(s); }
      s.step = "collect";
      return route(s, p, input);
    }
    case "resume_q": {
      const pend = s.profile.pending as { step: Step };
      if (p.intent === "yes") { s.profile.pending = undefined; saveProfile(s.profile); s.step = pend.step === "pref" ? "pref" : "collect"; report("Resumed half-finished booking", "mock"); feat(s, "resume", "Caller said yes; continued the half-finished booking."); s.routeOk = `${s.slots.from}>${s.slots.to}`; return s.step === "pref" ? say(s, "ask_pref") : nextQuestion(s); }
      if (p.intent === "no") { s.profile.pending = undefined; saveProfile(s.profile); s.slots = {}; s.step = "collect"; return nextQuestion(s); }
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
    case "cls": {
      mergeSlots(s, p);
      if (!s.slots.cls) { if (["anyone", "yes", "dontknow", "cheapest"].includes(p.intent)) s.slots.cls = "SL"; else return null; }
      feat(s, "seat", `Asked the class and berth, not assumed: ${classLabel(s.slots.cls)}.`);
      s.step = "collect";
      return nextQuestion(s);
    }
    case "berth": {
      // Asked once: take the berth and time if heard, anything else means "any". Never re-asked.
      mergeSlots(s, p);
      if (!s.slots.berth && p.intent === "yes" && !s.slots.time) { s.slots.berth = "LB"; s.slots.lower = true; }
      s.slots.berth ??= "any";
      s.slots.time ??= "any";
      feat(s, "seat", `Asked berth and time once: ${s.slots.berth === "any" ? "any berth" : s.slots.berth}, ${s.slots.time === "any" ? "any time" : s.slots.time}.`);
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
      if (s.recMode && !p.choice && p.intent !== "cheapest" && p.intent !== "fastest") {
        if (p.intent === "yes" || p.intent === "anyone") return choose(s, s.options[0], s.recMode === "none");
        if (p.intent === "no" || p.intent === "more" || /सुना|बताइ|दिखा|और|दूसरी|बाकी|sunao|batao|aur|baaki/i.test(s.lastUser ?? "")) { s.showAll = true; s.recMode = undefined; return presentOptions(s, false); }
      }
      if (p.intent === "cheapest") { const o = [...s.options].sort((a, b) => a.fare - b.fare)[0]; return choose(s, o); }
      if (p.intent === "fastest") { const o = [...s.options].sort((a, b) => a.durationMin - b.durationMin)[0]; return choose(s, o); }
      if (p.intent === "anyone" || (p.intent === "yes" && !p.choice)) return choose(s, s.options[0]);
      if (p.intent === "more" || /aur dikhao|और दिखाओ|koi aur|कोई और|dusri train|दूसरी ट्रेन दिखा/.test(s.lastUser ?? "")) {
        const shown = new Set(s.options.map((o) => o.train.number));
        const next = s.allOptions.filter((o) => !shown.has(o.train.number)).slice(0, 3);
        if (next.length) { s.options = next; return join(say(s, "more_options"), presentOptions(s, false)); }
      }
      if (p.cls || p.time || p.kind) { mergeSlots(s, p); return join(say(s, "changed"), runSearch(s)); }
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
      if (p.intent === "yes" || p.choice === 1) { const o = s.alts[s.altIndex]; report("Alternate accepted", "mock", o.reason); s.chosen = o; return join(say(s, "train_ok", { train: spokenTrain(o, s.lang) }), startPassengers(s)); }
      if (p.intent === "no" || p.intent === "more") {
        s.altIndex += 1;
        if (s.altIndex < s.alts.length) return altLine(s);
        const c = s.chosen!;
        const reallyWeak = c.avail.status === "REGRET" || (c.avail.status === "WL" && c.avail.chance < 0.6);
        return reallyWeak ? tatkalOffer(s) : join(say(s, "keep_choice"), startPassengers(s));
      }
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
        feat(s, "tatkal", `Reminder call set for ${at}.`);
        return { say: [t(s.lang, "tatkal_set", { time: at })], end: true };
      }
      if (p.intent === "no") return startPassengers(s);
      return null;
    }
    case "pax_saved_q": {
      const lu = (s.lastUser ?? "").toLowerCase();
      const saved = s.profile.passengers;
      const byName = saved.filter((x) => mentions(lu, x.name));
      if (byName.length) { s.passengers = byName; s.slots.pax = byName.length; report("Passengers picked by name", "mock", byName.map((x) => x.name).join(", ")); feat(s, "passengers", `Picked ${byName.map((x) => x.name).join(", ")} by name from saved passengers.`); return readback(s); }
      if (p.pax === 1 && p.self) { s.passengers = saved.slice(0, 1); s.slots.pax = 1; return readback(s); }
      if (p.relations?.length) {
        const extra = saved.filter((x) => p.relations!.some((r) => (r.senior && x.age >= 55) || (r.gender === x.gender && !s.passengers.includes(x))));
        if (extra.length) { s.passengers = [...new Set([...s.passengers, ...extra.slice(0, p.relations.length)])]; s.slots.pax = s.passengers.length; s.slots.lower = s.slots.lower || p.lower; return readback(s); }
      }
      if (p.intent === "yes") return readback(s);
      if (p.intent === "no") { s.step = "pax_name"; s.passengers = saved.slice(0, 1); return say(s, "pax_who", { names: saved.map((x) => x.name.split(" ")[0]).join(", ") }); }
      return null;
    }
    case "digilocker_q": {
      if (p.intent === "yes") {
        s.step = "digilocker_wait";
        wa(s, "bot", "DigiLocker", "digilocker");
        report("DigiLocker consent link sent", "mock", "Waiting for approval on WhatsApp");
        feat(s, "digilocker", "Sent a DigiLocker consent link on WhatsApp for family details.");
        return say(s, "ok");
      }
      if (p.intent === "no") return askNextPassenger(s);
      return null;
    }
    case "pax_name": {
      if (p.intent === "yes" || p.intent === "no") return null;
      // Several people in one go: "Rahul 30 male, Priya 28 female". Take each, ask only for what is missing.
      const group = splitPeople(s.lastUser ?? "", s.lang);
      if (group.length >= 2) return takePeople(s, group);
      if (!p.name && p.relations?.length) {
        const r = p.relations[0];
        s.draft = { gender: r.gender, lower: r.senior };
        const female = ["maa", "wife", "behen", "beti", "dadi"].includes(r.rel);
        return say(s, "relation_name", { rel: `${female ? "आपकी" : "आपके"} ${REL_HI[r.rel] ?? r.rel}` });
      }
      const name = p.name ?? (s.lastUser ?? "").trim();
      if (!name || name.split(" ").length > 5) return null;
      s.draft = { ...s.draft, name };
      // Age and gender often come in the same breath ("Kamla Devi, 62, mahila"): use them and skip those questions.
      const g = p.gender ?? s.draft.gender;
      if (p.age) {
        s.draft.age = p.age;
        if (g) return addPassenger(s, g);
        s.step = "pax_gender";
        return say(s, "pax_gender", { name });
      }
      s.step = "pax_age";
      return say(s, "pax_age", { name });
    }
    case "pax_age": {
      if (!p.age) return null;
      s.draft = { ...s.draft, age: p.age };
      const g = p.gender ?? s.draft.gender;
      if (g) return addPassenger(s, g);
      s.step = "pax_gender";
      return say(s, "pax_gender", { name: s.draft.name! });
    }
    case "pax_gender": {
      if (!p.gender) return null;
      return addPassenger(s, p.gender);
    }
    case "cancel_who": {
      // Answer to "whose ticket should I cancel?": a name, or everyone.
      if (p.intent === "no" || p.intent === "stop") { s.step = "booked"; return say(s, "ok"); }
      const lower = (s.lastUser ?? "").toLowerCase();
      const bk = s.booking;
      if (!bk) { s.step = "booked"; return null; }
      const liveNames = bk.passengers.filter((x) => !x.cancelled);
      const named = liveNames.filter((x) => mentions(lower, x.name));
      const everyone = /\b(sab|sabka|sabhi|all|everyone|poora|pura|whole)\b|सब|पूरा|সবার|সব|सर्व/.test(lower);
      if (!named.length && !everyone) return null;
      return waService(s, { ...p, intent: "cancel" }, everyone && !named.length ? "cancel all" : s.lastUser ?? "");
    }
    case "divyang_who": {
      const lower = (s.lastUser ?? "").toLowerCase();
      const named = s.passengers.filter((x) => mentions(lower, x.name));
      const everyone = /\b(sab|sabhi|all|everyone|both|dono)\b|सब|सभी|दोनों|সবাই/.test(lower);
      if (!named.length && !everyone) return null;
      for (const x of named.length ? named : s.passengers) x.divyang = true;
      return readback(s);
    }
    case "readback": {
      if (p.intent === "yes") {
        report("Read-back confirmed", "mock");
        const knownCaller = s.idVerified || s.profile.passengers.some((x) => x.verified);
        if (s.kyc && !knownCaller) {
          s.afterId = "pay";
          feat(s, "identity", "Just before payment: the IRCTC account linked to this number, confirmed with one OTP (no separate yes/no).");
          return join(say(s, "id_check", { name: s.kyc.name }), sendOtp(s, false));
        }
        return startPayment(s);
      }
      if (p.intent === "no" || p.intent === "change") { s.step = "change"; return say(s, "change_what"); }
      if (p.date) { s.slots.date = p.date; return runSearch(s); }
      if (p.choice || p.cls || p.time) { mergeSlots(s, p); return join(say(s, "changed"), runSearch(s)); }
      return null;
    }
    case "digilocker_wait": return { say: [] };
    case "paying":
      if (/baad mein|बाद में|paise nahi|पैसे नहीं|abhi nahi|अभी नहीं|beta dega|बेटा देगा|later/.test(s.lastUser ?? "")) return say(s, "pay_later");
      return say(s, s.device === "feature" ? "pay_123" : "pay_link", { total: total(s) });
    case "wa_cancel_q": {
      if (p.intent === "yes") return doCancel(s);
      if (p.intent === "no") { s.step = "booked"; s.cancelTarget = undefined; return say(s, "ok"); }
      return null;
    }
    case "booked": case "ended": case "handoff": {
      if (p.intent === "book" || p.to) { s.step = "collect"; s.slots = {}; s.prefAsked = false; s.chosen = undefined; s.passengers = []; mergeSlots(s, p); return nextQuestion(s); }
      return null;
    }
    default:
      return null;
  }
}

const DEV: Record<string, string> = {
  ramesh: "रमेश", sunita: "सुनीता", kamla: "कमला", sunil: "सुनील", mohan: "मोहन", geeta: "गीता", shanti: "शांति", arjun: "अर्जुन", pooja: "पूजा",
  suresh: "सुरेश", rekha: "रेखा", mohammad: "मोहम्मद", irfan: "इरफ़ान", lakshmi: "लक्ष्मी", arun: "अरुण",
};
// Does the caller's sentence name this passenger? Works for English spellings and Devanagari ("रोहित" for Rohit).
function mentions(text: string, name: string): boolean {
  const first = name.split(" ")[0];
  const lu = text.toLowerCase();
  if (lu.includes(first.toLowerCase()) || lu.includes(devFirst(name))) return true;
  const sk = skeleton(first);
  return sk.length >= 3 && lu.split(/[\s,।]+/).some((w) => w.length >= 2 && skeleton(w) === sk);
}
function devFirst(name: string): string {
  const first = name.split(" ")[0];
  return DEV[first.toLowerCase()] ?? (toDevanagari(first) || "@@"); // any name the caller may say in Devanagari
}
const REL_HI: Record<string, string> = { maa: "माँ", papa: "पापा", wife: "पत्नी", husband: "पति", bhai: "भाई", behen: "बहन", beta: "बेटे", beti: "बेटी", bachcha: "बच्चे", dadi: "दादी", dada: "दादा", dost: "दोस्त" };

function sendOtp(s: Session, resend: boolean): Turn {
  s.otp = String(100000 + Math.floor(Math.random() * 900000));
  s.sms = { text: `IRCTC: ${s.otp} is your OTP to log in and book tickets. Do not share it. (demo)`, at: Date.now() };
  s.step = "id_otp";
  report(resend ? "OTP sent again" : "IRCTC account OTP sent", "mock", "IRCTC login is simulated");
  return say(s, resend ? "otp_resent" : "otp_ask");
}

function keypad(s: Session, d: string, channel: Channel): Turn | Promise<Turn> {
  if (s.step === "id_aadhaar") {
    if (d.length !== 12) return say(s, "aadhaar_retry");
    report("Aadhaar number entered", "mock", `XXXX XXXX ${d.slice(-4)}`);
    return sendOtp(s, false);
  }
  if (s.step === "id_otp") {
    if (d.length !== 6) { s.otpTries += 1; return s.otpTries >= 3 ? (s.otpTries = 0, sendOtp(s, true)) : say(s, "otp_wrong"); }
    const me: Passenger = s.kyc ? { name: s.kyc.name, age: s.kyc.age, gender: s.kyc.gender, verified: true } : ekyc(s, d);
    s.idVerified = true;
    s.profile.name = me.name.split(" ")[0];
    s.sms = undefined;
    if (s.afterId === "pay") {
      // Identity was asked just before payment: keep the passengers said on the call, remember them for next time, go on to pay.
      s.afterId = undefined;
      s.profile.passengers = s.passengers.length ? s.passengers.map((x) => ({ ...x, verified: x.verified ?? false })) : [me];
      saveProfile(s.profile);
      feat(s, "identity", "IRCTC account confirmed once with the SMS OTP (spoken or typed). Next calls from this number skip this.");
      crm(s, "irctc", "IRCTC account confirmed by OTP");
      report("IRCTC account confirmed by OTP", "mock", `${me.name}, ${me.age} (mock accepts any 6 digits)`);
      return join(say(s, "id_done", { name: me.name.split(" ")[0] }), startPayment(s));
    }
    s.passengers = [];
    s.profile.passengers = [me];
    s.step = "collect";
    saveProfile(s.profile);
    feat(s, "identity", "Confirmed once with the SMS OTP (spoken or typed). Next calls from this number skip this.");
  report("IRCTC account confirmed by OTP", "mock", `${me.name}, ${me.age} (mock accepts any 6 digits)`);
    return join(say(s, "id_done", { name: me.name.split(" ")[0] }), say(s, "id_ready"));
  }
  if (s.step === "id_pin1") { if (d.length !== 4) return say(s, "pin_new"); s.pinDraft = d; s.step = "id_pin2"; return say(s, "pin_again"); }
  if (s.step === "id_pin2") {
    if (d !== s.pinDraft) { s.step = "id_pin1"; return say(s, "pin_mismatch"); }
    s.profile.pin = d;
    saveProfile(s.profile);
    report("PIN set", "mock");
    s.step = "collect";
    return say(s, "id_ready");
  }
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
  if (s.lowConf >= 2) return help(s);
  return join(say(s, "repeat"), reprompt(s));
}

// One line about where the booking stands, so the model can read "wahi wali" or "pichhli train".
export function contextLine(s: Session): string {
  const parts = [describeSlots(s.slots)];
  if (s.options.length) parts.push("Trains offered: " + s.options.map((o, i) => `${i + 1}. ${o.train.name} ${hhmm(o.depMin)} Rs ${o.fare}`).join("; "));
  if (s.chosen) parts.push("Chosen: " + s.chosen.train.name);
  if (s.passengers.length) parts.push("Passengers: " + s.passengers.map((p) => `${p.name} ${p.age}`).join(", "));
  return parts.filter(Boolean).join(". ");
}

const DEMO_INTRO: Partial<Record<Lang, string>> = {
  hi: "नमस्ते, मैं रेल साथी हूँ। टिकट बुक करना, स्टेटस, कैंसल या ट्रेन कहाँ है, सब बोलकर पूछिए। जैसे: हम 4 लोगों को दिल्ली से पटना जाना है, 24 दिसंबर को। अब बताइए, आप क्या करना चाहते हैं?",
  en: "Hi, I'm Rail Saathi. Book a ticket, check status, cancel, or track your train, just by talking. For example: four of us want to go from Delhi to Patna on 24 December. Now tell me, what would you like to do?",
};

function nextQuestion(s: Session): Turn {
  const sl = s.slots;
  // Both places matter equally: ask for the whole route first, then only for what is still missing. Never assume a starting station.
  if (!sl.to && !sl.from) return say(s, "ask_route");
  if (!sl.to) return say(s, "ask_to");
  if (!sl.from) return say(s, "ask_from");
  // Both stations are known: say them back inside the next question instead of stopping for a yes. A wrong station is
  // corrected in one word, and the full read-back before payment still catches anything left.
  if (s.routeOk !== `${sl.from}>${sl.to}`) {
    s.routeOk = `${sl.from}>${sl.to}`;
    feat(s, "verify", "Said the route back as part of the next question, so a wrong station is caught without an extra yes/no.");
    const heard = say(s, "route_heard", { from: placeLabel(sl.from, s.lang), to: placeLabel(sl.to, s.lang) });
    return join(heard, nextQuestion(s));
  }
  if (!sl.date) return say(s, "ask_date");
  if (!sl.pax) return say(s, "ask_pax");
  // Said once, in the flow: a group above six goes on two tickets; a wheelchair is arranged at the station.
  if (sl.pax > 6 && !s.groupSaid) {
    s.groupSaid = true;
    feat(s, "group", `Group of ${sl.pax}: one ticket holds 6, so two tickets on the same train.`);
    return join(say(s, "group_split", { n: sl.pax, a: 6, b: sl.pax - 6 }), nextQuestion(s));
  }
  if (s.assist && !s.assistSaid) { s.assistSaid = true; return join(say(s, "assist_ok"), nextQuestion(s)); }
  if (!sl.cls) { s.step = "cls"; return say(s, "ask_class"); }
  if (sl.lower && !sl.berth) sl.berth = "LB"; // an elderly parent or a stated need: lower berth, no need to ask
  // No berth or time question: most callers don't care. Seniors get a lower berth and Divyangjan travellers are looked after once the
  // passengers are known (see finishPassengers); anyone can still say a berth or a time at any point.
  sl.berth ??= "any";
  // Time of day is asked once, as an open question; if they already said it (or said any), it is used as it is.
  if (!sl.time && s.demo) sl.time = "any"; // the saved demo voice has no time question
  if (!sl.time) { s.step = "pref"; return say(s, "ask_pref"); }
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
  s.showAll = false; s.recMode = undefined;
  const seenNames = new Set<string>();
  s.options = res.filter((o) => (seenNames.has(o.train.name) ? false : (seenNames.add(o.train.name), true))).slice(0, 3);
  if (!res.length) { s.step = "retry_q"; feat(s, "dates", `No train that day; offered the next day.`); return say(s, "no_trains"); }
  s.step = "options";
  return presentOptions(s, true);
}

function presentOptions(s: Session, withIntro: boolean): Turn {
  const ORD: Record<string, string[]> = { hi: ["पहली", "दूसरी", "तीसरी"], bho: ["पहिला", "दूसरा", "तीसरा"], en: ["First", "Second", "Third"], bn: ["প্রথম", "দ্বিতীয়", "তৃতীয়"] };
  const ord = ORD[s.lang] ?? ORD.en;
  const lines = s.options.map((o, i) =>
    t(s.lang, "opt", { i: i + 1, ord: ord[i], train: spokenTrain(o, s.lang), time: spokenTime(o.depMin, s.lang), status: statusText(o, s.lang), fare: o.fare }),
  );
  const pick = s.options.length === 1 ? t(s.lang, "help_yesno") : s.options.length === 2 ? t(s.lang, "pick2") : t(s.lang, "pick");
  const sl = s.slots;
  // Help the caller decide: lead with the best option and a reason, steer toward a confirmed seat, say plainly what the rest are.
  if (withIntro && s.options.length >= 2 && !s.showAll) {
    const best = s.options[0], rest = s.options.slice(1);
    const head = t(s.lang, "trip_summary", { date: dateLabel(sl.date!, s.lang), from: placeLabel(sl.from, s.lang), to: placeLabel(sl.to, s.lang), pax: t(s.lang, "people", { n: sl.pax ?? 1 }) });
    const vars = { n: s.options.length, train: spokenTrain(best, s.lang), time: spokenTime(best.depMin, s.lang), fare: best.fare, status: statusText(best, s.lang) };
    if (best.avail.status === "AVL") {
      s.recMode = "best";
      const others = rest.some((o) => o.avail.status === "AVL") ? "rec_others_more" : rest.every((o) => o.avail.status === "RAC") ? "rec_others_rac" : "rec_others_wl";
      feat(s, "decision", `Recommended the confirmed seat first (${best.train.name}) and said plainly what the others are.`);
      return { say: [head, t(s.lang, "rec_found", { ...vars, others: t(s.lang, others) })] };
    }
    s.recMode = "none";
    feat(s, "decision", "No confirmed seat on this day: said so, and offered nearby stations or dates instead of just listing.");
    return { say: [head, t(s.lang, "rec_none", vars)] };
  }
  s.recMode = undefined;
  const intro = withIntro
    ? [t(s.lang, "trip_summary", { date: dateLabel(sl.date!, s.lang), from: placeLabel(sl.from, s.lang), to: placeLabel(sl.to, s.lang), pax: t(s.lang, "people", { n: sl.pax ?? 1 }) }), s.options.length === 1 ? (s.lang === "en" ? "I found one train." : "एक ट्रेन मिली है।") : t(s.lang, "found", { n: s.options.length })]
    : [];
  return { say: [...intro, ...lines, pick] };
}

function choose(s: Session, o: Option, force = false): Turn {
  s.chosen = o;
  s.recMode = undefined;
  report("Train chosen", "mock", `${o.train.number} ${o.train.name}`);
  const weak = o.avail.status === "REGRET" || (o.avail.status === "WL" && o.avail.chance < 0.6);
  // A confirmed seat beats RAC or a waitlist: look for one (nearby station, other date, other class) before settling.
  const lookFirst = weak || force || o.avail.status === "RAC";
  if (!lookFirst) return join(say(s, "train_ok", { train: spokenTrain(o, s.lang) }), startPassengers(s));
  const sl = s.slots;
  s.alts = alternates({ from: sl.from!, to: sl.to!, date: sl.date!, cls: sl.cls ?? "SL" }, [o, ...s.allOptions.filter((x) => x !== o)]);
  s.alts = s.alts.filter((a, i, arr) => arr.findIndex((b) => b.train.number === a.train.number && b.reason === a.reason) === i);
  report("Alternates checked", "mock", s.alts.length ? s.alts.map((a) => a.reason).join(", ") : "none better");
  s.altIndex = 0;
  if (!s.alts.length) return weak ? tatkalOffer(s) : join(say(s, "train_ok", { train: spokenTrain(o, s.lang) }), startPassengers(s));
  s.step = "alt";
  return join(say(s, o.avail.status === "RAC" ? "rac_better" : "no_confirmed"), altLine(s));
}

function altLine(s: Session): Turn {
  const a = s.alts[s.altIndex];
  const base = s.chosen!;
  const note: Record<string, [FeatureId, string]> = {
    nearby: ["nearby", `No seat to ${placeLabel(base.to, "en")}; ${a.train.name} has seats to nearby ${placeLabel(a.to, "en")}.`],
    further: ["nearby", `Book till ${placeLabel(a.bookTo, "en")} (seats free) and get off at ${placeLabel(a.to, "en")}.`],
    earlier: ["nearby", `Book from ${placeLabel(a.bookFrom, "en")}, an earlier station, where seats are free; board at ${placeLabel(a.from, "en")}.`],
    otherdate: ["dates", `No seat on ${dateLabel(base.date, "en")}; seats on ${dateLabel(a.date, "en")}.`],
    otherclass: ["otherclass", `Sleeper is full; seats in ${CLASS_LABEL[a.cls]}.`],
  };
  const n = note[a.reason];
  if (n) feat(s, n[0], n[1]);
  const vars: Record<string, string | number> = { train: spokenTrain(a, s.lang), fare: a.fare, to: placeLabel(a.to, s.lang), from: placeLabel(a.from, s.lang) };
  let key: StringKey = "alt_otherclass";
  if (a.reason === "nearby") { key = a.train.number === base.train.number ? "alt_nearby" : "alt_othertrain"; vars.a = placeLabel(base.to, s.lang); vars.b = placeLabel(a.to, s.lang); }
  else if (a.reason === "further") { key = "alt_further"; vars.term = placeLabel(a.bookTo, s.lang); }
  else if (a.reason === "earlier") { key = "alt_earlier"; vars.start = placeLabel(a.bookFrom, s.lang); }
  else if (a.reason === "otherdate") { key = "alt_otherdate"; vars.date = dateLabel(a.date, s.lang); }
  else vars.cls = CLASS_LABEL[a.cls];
  return { say: [t(s.lang, key, vars), t(s.lang, "alt_pick")] };
}

function tatkalOffer(s: Session): Turn {
  const o = s.chosen!;
  const days = daysBetween(today(), new Date(o.date + "T00:00:00"));
  if (days < 2) { s.step = "wl_q"; feat(s, "waitlist", "Warned in plain words that the seat may not confirm."); return say(s, "wl_warn"); }
  const tq = tatkalOption(o);
  s.step = "tatkal_q";
  feat(s, "tatkal", "Waitlist too long; offered a reminder call before Tatkal opens.");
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
    feat(s, "passengers", `Suggested saved passengers: ${s.passengers.map((x) => x.name).join(", ")}. No names to spell.`);
    return paxSavedQuestion(s);
  }
  // Names come from the call itself: the caller just says them, and they are read back before payment.
  s.passengers = [...s.profile.passengers];
  // The caller confirmed their own Aadhaar details, so if they are travelling, they are passenger 1 already.
  const everyoneElseNamed = s.relations.length === n - 1;
  if (s.kyc && !s.passengers.length && (everyoneElseNamed || (n === 1 && !s.relations.length))) {
    s.passengers = [{ name: s.kyc.name, age: s.kyc.age, gender: s.kyc.gender, verified: true, lower: !!s.slots.lower && n === 1 }];
    feat(s, "identity", "Used the confirmed account details for the caller's own seat, nothing to say again.");
    if (s.passengers.length >= n) return readback(s);
  }
  s.paxBase = s.passengers.length;
  feat(s, "names", "No form to fill: names and ages are taken from what the caller says, then read back before payment.");
  return join(say(s, "names_intro"), askNextPassenger(s));
}

function askNextPassenger(s: Session): Turn {
  s.step = "pax_name";
  const named = s.passengers.length - (s.paxBase ?? (s.profile.passengers.length ? 1 : 0));
  const rel = s.relations[named];
  if (rel && (s.lang === "hi" || s.lang === "bho")) {
    s.draft = { gender: rel.gender, lower: rel.senior };
    const female = ["maa", "wife", "behen", "beti", "dadi"].includes(rel.rel);
    return say(s, "relation_name", { rel: `${female ? "आपकी" : "आपके"} ${REL_HI[rel.rel] ?? rel.rel}` });
  }
  return say(s, s.passengers.length ? "pax_next" : "pax_name");
}

export function digilockerApproved(s: Session): Turn {
  const n = s.slots.pax ?? 1;
  s.passengers = [...s.passengers, ...digilockerPeople(s.phone, Math.max(0, n - s.passengers.length))];
  if (s.slots.lower && !s.passengers.some((p) => p.lower)) s.passengers[s.passengers.length - 1].lower = true;
  report("Names from DigiLocker", "mock", s.passengers.map((p) => p.name).join(", "));
  feat(s, "digilocker", `Got ${s.passengers.map((p) => p.name).join(", ")} from DigiLocker. Nothing spelled out.`);
  wa(s, "bot", t(s.lang, "digilocker_done", { names: s.passengers.map((p) => p.name).join(", ") }));
  return join(say(s, "digilocker_done", { names: s.passengers.map((p) => p.name.split(" ")[0]).join(", ") }), readback(s));
}

// "Rahul 30 male, Priya 28 female and Aman 5": cut at commas and "and", then glue pieces with no name (just "30", "male") onto the person before.
function splitPeople(text: string, lang: Lang): Partial<Passenger>[] {
  text = toAsciiDigits(text); // "রাহুল দাস, ৩৪" -> "রাহুল দাস, 34", so the age is not taken for a second person
  // "mere saath meri maa hain, jinka naam Sunita hai": the relation only tells us the gender; the name is what follows.
  text = text.replace(/(?:मेरे साथ|mere saath|with me)\s+(.*?)\s*(?:जिनका|जिसका|जिनकी|जिसकी|jinka|jiska|jinki|jiski|whose)\s+(?:नाम|naam|name)\s*/i, (_m, rel: string) => {
    const r = parseRules(rel, lang, "name").relations?.[0];
    return `, ${r ? (r.gender === "F" ? "महिला" : "पुरुष") : ""} `;
  });
  const pieces = text.split(/\s*[,;।]\s*|\s+(?:aur|और|and|ਅਤੇ|ਤੇ|आणि|ও|এবং|மற்றும்|మరియు|ಮತ್ತು|અને)\s+/i).map((x) => x.trim()).filter(Boolean);
  const people: Partial<Passenger>[] = [];
  for (const piece of pieces) {
    const q = parseRules(piece, lang, "name");
    const named = !!q.name && !/^\d+$/.test(q.name);
    if (named || !people.length) people.push({ name: q.name, age: q.age, gender: q.gender });
    else { const last = people[people.length - 1]; last.age = last.age ?? q.age; last.gender = last.gender ?? q.gender; }
  }
  return people.filter((x) => x.name || x.age);
}

// Put everyone the caller named onto the booking. The first one with a gap becomes the question; the rest wait in the queue.
function takePeople(s: Session, people: Partial<Passenger>[]): Turn {
  const room = Math.max(1, (s.slots.pax ?? 1) - s.passengers.length);
  const list = people.slice(0, room);
  feat(s, "passengers", `Took ${list.length} people from one answer (name, age, gender), asking only for what was missing.`);
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (x.name && x.age && x.gender) { s.passengers.push({ name: x.name, age: x.age, gender: x.gender, lower: x.age >= 60 }); continue; }
    s.queue = list.slice(i + 1);
    s.draft = x;
    if (!x.name) { s.step = "pax_name"; return say(s, "pax_next"); }
    if (!x.age) { s.step = "pax_age"; return say(s, "pax_age", { name: x.name }); }
    s.step = "pax_gender"; return say(s, "pax_gender", { name: x.name });
  }
  s.queue = undefined; s.draft = undefined;
  return finishPassengers(s);
}

function finishPassengers(s: Session): Turn {
  if (s.passengers.length < (s.slots.pax ?? 1)) return askNextPassenger(s);
  if (s.slots.lower) {
    const oldest = [...s.passengers].sort((a, b) => b.age - a.age)[0];
    oldest.lower = true;
  }
  for (const p of s.passengers) if (lowerBerthEligible(p)) p.lower = true; // seniors and women 45+: lower berth quota
  // Divyangjan concession: one traveller is obvious; with several, ask whose.
  if (s.divyang && !s.passengers.some((p) => p.divyang)) {
    if (s.passengers.length === 1) s.passengers[0].divyang = true;
    else { s.step = "divyang_who"; return say(s, "divyang_who", { names: s.passengers.map((x) => x.name.split(" ")[0]).join(", ") }); }
  }
  return readback(s);
}

function addPassenger(s: Session, gender: "M" | "F"): Turn {
  const p: Passenger = { name: s.draft!.name!, age: s.draft!.age!, gender, lower: s.draft!.lower || s.draft!.age! >= 60 };
  s.passengers.push(p);
  s.draft = undefined;
  if (s.queue?.length) { const rest = s.queue; s.queue = undefined; return takePeople(s, rest.map((x) => ({ ...x }))); }
  return finishPassengers(s);
}

function total(s: Session): number {
  const o = s.chosen;
  if (!o) return 0;
  if (!s.passengers.length) return o.fare;
  return s.passengers.reduce((n, p) => n + paxFare(o.fare, p, quotaOf(s)), 0);
}
// The quota this booking goes under: ladies quota when it applies, else what the search used (general or Tatkal).
export function quotaOf(s: Session): "GN" | "TQ" | "LD" {
  const base = s.chosen?.quota ?? "GN";
  return base === "TQ" ? "TQ" : s.passengers.length && ladiesQuota(s.passengers) ? "LD" : base;
}
const KIND_WORDS: Record<"hi" | "en", Record<"senior" | "divyang", string>> = {
  hi: { senior: "सीनियर सिटिज़न", divyang: "दिव्यांग" },
  en: { senior: "senior citizen", divyang: "Divyangjan" },
};
// Said before the read-back: who got which concession and what it saved, then any quota in use.
function concessionNotes(s: Session): Turn {
  const o = s.chosen;
  if (!o) return { say: [] };
  const q = quotaOf(s);
  const k = s.lang === "en" ? "en" : "hi";
  const turns: Turn[] = [];
  // One line per kind and rate: a senior man (40%) and a senior woman (50%) are said separately.
  const groups = new Map<string, { kind: "senior" | "divyang"; who: typeof s.passengers }>();
  for (const p of s.passengers) {
    const kind = concessionOf(p);
    if (!kind) continue;
    const key = `${kind}-${concessionPct(p)}`;
    if (!groups.has(key)) groups.set(key, { kind, who: [] });
    groups.get(key)!.who.push(p);
  }
  for (const { kind, who } of groups.values()) {
    if (q === "TQ") continue;
    const saved = who.reduce((n, p) => n + (o.fare - paxFare(o.fare, p, q)), 0);
    if (!saved) continue;
    const pct = concessionPct(who[0]);
    feat(s, "concession", `${KIND_WORDS.en[kind]} concession, ${pct}% off for ${who.map((p) => p.name.split(" ")[0]).join(", ")}: saved ₹${saved}.`);
    crm(s, "concession", `${KIND_WORDS.en[kind]} concession applied to ${who.map((p) => p.name.split(" ")[0]).join(", ")}, saved ₹${saved}`);
    turns.push(say(s, "concession_line", { who: who.map((p) => p.name.split(" ")[0]).join(", "), kind: KIND_WORDS[k][kind], pct, saved }));
    if (kind === "divyang") turns.push(say(s, "concession_id"));
  }
  if (q === "LD") { feat(s, "quota", "Ladies quota: a woman travelling with women and children."); turns.push(say(s, "quota_ladies")); }
  const seniors = s.passengers.filter((p) => lowerBerthEligible(p));
  if (seniors.length) { feat(s, "quota", "Lower berth quota for seniors and women 45+."); turns.push(say(s, "quota_senior", { who: seniors.map((p) => p.name.split(" ")[0]).join(", ") })); }
  return turns.length ? join(...turns) : { say: [] };
}

const CLASS_WORDS: Record<string, Record<ClassCode, string>> = {
  hi: { SL: "स्लीपर", "3A": "थ्री एसी", "2A": "टू एसी", "1A": "फर्स्ट एसी", CC: "चेयर कार", "2S": "सेकंड सिटिंग" },
  en: { SL: "Sleeper", "3A": "Third AC", "2A": "Second AC", "1A": "First AC", CC: "Chair Car", "2S": "Second Sitting" },
};
const BERTH_WORDS: Record<string, Record<string, string>> = {
  hi: { LB: "नीचे वाली बर्थ", MB: "बीच वाली बर्थ", UB: "ऊपर वाली बर्थ", SL: "साइड लोअर बर्थ", SU: "साइड अपर बर्थ", any: "बर्थ जो मिल जाए" },
  en: { LB: "lower berth", MB: "middle berth", UB: "upper berth", SL: "side lower berth", SU: "side upper berth", any: "any berth" },
};
function seatWords(s: Session, o: Option, lowerWanted: boolean): string {
  const k = s.lang === "en" ? "en" : "hi";
  const cls = CLASS_WORDS[k][o.cls];
  if (o.cls === "CC") return cls;
  const b = lowerWanted ? "LB" : s.slots.berth ?? "any";
  return `${cls}, ${BERTH_WORDS[k][b]}`;
}

function readback(s: Session): Turn {
  const o = s.chosen!;
  const wasReady = s.step === "readback";
  s.step = "readback";
  const lowerWanted = s.slots.lower || s.passengers.some((p) => p.lower);
  return join(wasReady ? { say: [] } : say(s, "ready"), concessionNotes(s), say(s, "readback", {
    train: spokenTrain(o, s.lang),
    date: dateLabel(o.date, s.lang),
    from: placeLabel(o.from, s.lang),
    to: placeLabel(o.to, s.lang),
    pax: t(s.lang, "people", { n: s.passengers.length }),
    berth: seatWords(s, o, lowerWanted),
    total: total(s),
  }));
}

function startPayment(s: Session): Turn {
  s.step = "paying";
  wa(s, "bot", `UPI ₹${total(s)}`, "pay");
  report(s.device === "feature" ? "UPI 123PAY request" : "UPI payment link sent", "mock", `₹${total(s)}`);
  feat(s, "upi", s.device === "feature" ? `UPI 123PAY request for ₹${total(s)} on a keypad phone.` : `UPI link for ₹${total(s)} on WhatsApp.`);
  return say(s, s.device === "feature" ? "pay_123" : "pay_link", { total: total(s) });
}

const BERTH_TYPES = ["SU", "LB", "MB", "UB", "LB", "MB", "UB", "SL"];
function allocate(o: Option, pax: Passenger[], want?: string): BookedPassenger[] {
  const coachPrefix = o.cls === "SL" ? "S" : o.cls === "3A" ? "B" : o.cls === "2A" ? "A" : o.cls === "1A" ? "H" : "C";
  const avail = o.avail;
  const coach = `${coachPrefix}${1 + (Number(o.train.number) % 7)}`;
  let berth = 9 + (Number(o.train.number.slice(-2)) % 40);
  return pax.map((p, i) => {
    if (avail.status === "AVL") {
      const prefer = p.lower ? "LB" : want && want !== "any" ? want : undefined;
      if (prefer && o.cls !== "CC") { let guard = 0; while (BERTH_TYPES[berth % 8] !== prefer && guard++ < 16) berth++; }
      const b = berth++;
      return { ...p, coach, berth: b, berthType: BERTH_TYPES[b % 8], status: "CNF" };
    }
    if (avail.status === "RAC") return { ...p, coach: "", berth: 0, berthType: "", status: `RAC ${avail.count + i}` };
    return { ...p, coach: "", berth: 0, berthType: "", status: `WL ${avail.count + i}` };
  });
}

// A real ticket number is random; in a scripted demo it is derived from the call, so it is the same every run.
function newPnr(s: Session, i = 0): string {
  if (!s.demo) return pnr();
  let h = 2166136261;
  for (const ch of `${s.phone}|${s.chosen?.train.number}|${s.chosen?.date}|${s.profile.bookings.length}|${i}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return String(2_000_000_000 + (h % 7_000_000_000));
}

export function paymentDone(s: Session, ok: boolean): Turn {
  if (s.step !== "paying") return { say: [] };
  if (!ok) { report("Payment failed", "mock", "New link sent"); crm(s, "payment", "UPI payment failed, new request sent, seat held"); return say(s, "pay_failed"); }
  const o = s.chosen!;
  const q = quotaOf(s);
  const all = allocate(o, s.passengers, s.slots.berth).map((p) => ({ ...p, fare: paxFare(o.fare, p, q) }));
  // One IRCTC ticket holds at most 6 people: a bigger group gets more tickets on the same train.
  const chunks: BookedPassenger[][] = [];
  for (let i = 0; i < all.length; i += 6) chunks.push(all.slice(i, i + 6));
  const tickets: Booking[] = chunks.map((passengers, i) => ({
    pnr: newPnr(s, i), trainNumber: o.train.number, trainName: o.train.name, date: o.date, from: o.from, to: o.to, bookFrom: o.bookFrom, bookTo: o.bookTo,
    depMin: o.depMin, arrMin: o.arrMin, cls: o.cls, quota: q, farePer: o.fare, total: passengers.reduce((n, p) => n + (p.fare ?? o.fare), 0), passengers, createdAt: Date.now(),
  }));
  const b = tickets[0];
  s.booking = b;
  const prof = s.profile;
  for (const x of [...tickets].reverse()) prof.bookings.unshift(x);
  prof.lastRoute = { from: s.slots.from!, to: s.slots.to! };
  prof.lang = s.lang;
  for (const p of s.passengers) if (!prof.passengers.some((x) => x.name === p.name)) prof.passengers.push(p);
  if (!prof.name) prof.name = s.passengers[0]?.name.split(" ")[0];
  prof.pending = undefined;
  saveProfile(prof);
  report("Payment received", "mock", `₹${b.total}`);
  report("Ticket booked", "mock", `PNR ${b.pnr}`);
  crm(s, "booking", `Ticket booked, PNR ${b.pnr}, ₹${b.total}, ${b.passengers.length} passenger${b.passengers.length > 1 ? "s" : ""}`);
  wa(s, "bot", t(s.lang, "wa_ticket"), "ticket");
  wa(s, "bot", t(s.lang, "wa_howto"), "voice", true);
  report("Ticket sent on WhatsApp", "mock");
  feat(s, "whatsapp", "Ticket and a voice note sent on WhatsApp.");
  s.step = "booked";
  const st = b.passengers[0]?.status ?? "";
  // Say which ticket they got first: train, date, time, PNR and each person's seat. Only then, the optional return question.
  const k = s.lang === "en" ? "en" : "hi";
  const seatWord = (p: BookedPassenger) => (p.status === "CNF"
    ? `${p.name.split(" ")[0]}: ${k === "en" ? `coach ${p.coach}, seat ${p.berth}` : `कोच ${p.coach}, सीट ${p.berth}`}${BERTH_WORDS[k][p.berthType] ? ", " + BERTH_WORDS[k][p.berthType] : ""}`
    : `${p.name.split(" ")[0]}: ${p.status}`);
  const head = t(s.lang, "tk_head", { train: spokenTrain(o, s.lang), date: dateLabel(o.date, s.lang), time: spokenTime(b.depMin, s.lang), pnr: b.pnr.split("").join(" ") });
  const lines = st === "CNF"
    ? [t(s.lang, "tk_ok"), head, b.passengers.map(seatWord).join("; ") + ".", t(s.lang, "tk_sent")]
    : [st.startsWith("RAC") ? t(s.lang, "booked_rac") : t(s.lang, "booked_wl", { chance: o.avail.chance >= 0.6 ? (s.lang === "en" ? "good" : "अच्छी") : (s.lang === "en" ? "low" : "कम") }), head];
  if (tickets.length > 1) {
    lines.push(t(s.lang, "group_done", { n: tickets.length, pnrs: tickets.map((x) => x.pnr.slice(-4).split("").join(" ")).join(s.lang === "en" ? " and " : " और ") }));
    crm(s, "booking", `Group split into ${tickets.length} tickets: ${tickets.map((x) => x.pnr).join(", ")}`);
  }
  if (s.assist) { lines.push(t(s.lang, "assist_booked", { from: placeLabel(s.slots.from, s.lang) })); crm(s, "assist", `Wheelchair and porter requested at ${placeLabel(s.slots.from, "en")} for PNR ${b.pnr}`); }
  if (s.moveFrom) {
    const old = s.moveFrom;
    const live = old.passengers.filter((p) => !p.cancelled);
    const refund = refundFor(old, live.length);
    for (const p of old.passengers) { p.cancelled = true; p.status = "CAN"; }
    old.refund = (old.refund ?? 0) + refund; old.refundAt = Date.now();
    crm(s, "move", `Ticket moved: PNR ${old.pnr} cancelled, refund ₹${refund}; new PNR ${b.pnr}`);
    s.moveFrom = undefined;
    saveProfile(s.profile);
    lines.push(t(s.lang, "moved_old", { refund }));
  }
  if (!s.returnDone && s.slots.from && s.slots.to) {
    s.outbound = b;
    s.outSlots = { ...s.slots };
    s.returnAsked = false;
    s.step = "return_q";
    feat(s, "return", "Optional: asked about the way back after reading out the ticket. A date, a call from us after arrival, or no.");
    return { say: [...lines, t(s.lang, "return_ask")].map((x) => localNames(x, s.lang)), end: false };
  }
  return { say: lines.map((x) => localNames(x, s.lang)), end: false };
}

function spaced(p: string): string { return p.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3"); }
export function berthSummary(b: Booking): string {
  return b.passengers.map((p) => (p.status === "CNF" ? `${p.coach} ${p.berth} ${p.berthType}` : p.status)).join(", ");
}

export function silence(s: Session): Turn {
  if (["ended", "handoff", "booked", "return_q", "digilocker_wait"].includes(s.step)) return { say: [] };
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
    feat(s, "resume", "Call ended halfway; saved the trip to finish on WhatsApp or the next call.");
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
  const live = b.passengers.filter((p) => !p.cancelled);
  const unit = live.length ? live.reduce((n, p) => n + (p.fare ?? b.farePer), 0) / live.length : b.farePer; // concession passengers paid less
  const flat: Record<ClassCode, number> = { SL: 60, "3A": 180, "2A": 200, "1A": 240, CC: 180, "2S": 60 };
  const anyConfirmed = b.passengers.some((p) => p.status === "CNF");
  let per: number;
  if (!anyConfirmed) per = unit - 20;
  else if (h > 72) per = unit - flat[b.cls];
  else if (h > 24) per = unit * 0.75;
  else if (h > 8) per = unit * 0.5;
  else per = 0;
  return Math.max(0, Math.round(per * count));
}

function waService(s: Session, p: Parsed, text: string): Turn {
  const b = s.booking && s.booking.passengers.some((x) => !x.cancelled) ? s.booking : s.profile.bookings.find((x) => x.passengers.some((p) => !p.cancelled));
  if (!b) { s.step = "collect"; return say(s, "wa_help"); }
  s.booking = b; // so the booking window shows the ticket being talked about
  if (p.intent === "status") {
    const st = b.passengers.filter((x) => !x.cancelled).map((x) => `${x.name.split(" ")[0]} ${x.status === "CNF" ? (s.lang === "en" ? `coach ${x.coach}, seat ${x.berth}` : `कोच ${x.coach}, सीट ${x.berth}`) : x.status}`).join(", ");
    report("PNR status", "mock", b.pnr);
    s.task = "service";
    crm(s, "status", `Status checked, PNR ${b.pnr}: ${b.passengers.filter((x) => !x.cancelled).map((x) => `${x.name.split(" ")[0]} ${x.status === "CNF" ? "confirmed" : x.status}`).join(", ")}`);
    return say(s, "wa_status", { pnr: b.pnr.split("").join(" "), status: st, time: spokenTime(b.depMin, s.lang), from: placeLabel(b.from, s.lang) });
  }
  if (p.intent === "where") {
    report("Running status", "mock", b.trainNumber);
    s.task = "service";
    crm(s, "location", `Train location asked, ${b.trainName}: on time`);
    const pf = 1 + (Number(b.trainNumber) % 9);
    if (s.lang === "en") return { say: [`${b.trainName} is on time. It leaves ${placeLabel(b.from, "en")} at ${hhmm(b.depMin)} from platform ${pf}.`] };
    const name = s.lang === "hi" || s.lang === "bho" || s.lang === "mr" ? toDevanagari(b.trainName) : b.trainName;
    return { say: [`${name} समय पर चल रही है। ${placeLabel(b.from, s.lang)} से ${spokenTime(b.depMin, s.lang)} निकलेगी, प्लेटफ़ॉर्म नंबर ${pf} पर।`] };
  }
  // cancel: match a passenger name if one was said, else the whole ticket
  const lower = text.toLowerCase();
  const live = b.passengers.filter((x) => !x.cancelled);
  const named = live.filter((x) => mentions(lower, x.name));
  const everyone = /\b(sab|sabka|sabhi|all|everyone|poora|pura|whole)\b|सब|पूरा|সবার|সব|सर्व/.test(lower) || live.length === 1;
  if (!named.length && !everyone) {
    s.task = "service";
    s.step = "cancel_who";
    return say(s, "wa_which", { names: live.map((x) => x.name.split(" ")[0]).join(", ") });
  }
  const targets = named.length ? named : live;
  const refund = refundFor(b, targets.length);
  s.cancelTarget = { pnr: b.pnr, names: targets.map((x) => x.name), refund };
  s.task = "service"; s.booking = b;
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
  b.refund = (b.refund ?? 0) + c.refund; b.refundAt = Date.now(); // so a later "where is my refund?" has an answer
  report("Cancelled", "mock", `${c.names.join(", ")}, refund ₹${c.refund}`);
  crm(s, "cancel", `Cancelled ${c.names.map((n) => n.split(" ")[0]).join(", ")} on PNR ${c.pnr}, refund ₹${c.refund}`);
  const left = b.passengers.filter((x) => !x.cancelled).map((x) => x.name.split(" ")[0]);
  return join(say(s, "wa_cancelled", { refund: c.refund }), left.length ? say(s, "next_cancel_some", { names: left.join(", ") }) : say(s, "next_cancel_all"));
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
