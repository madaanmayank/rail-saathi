// Rail engine: train search, simulated seat availability, fares, ranking and alternates.
// Timetable is a real 2016 snapshot (datameet/railways, CC0). Availability and fares are simulated.
import timetable from "@/data/timetable.json";
import { CITIES, cityOf } from "@/data/places";
import { groupCodes } from "@/data/stations";
import { report } from "@/services/mode";
import { addDays, festivalNear, iso } from "@/data/calendar";

export type ClassCode = "SL" | "3A" | "2A" | "1A" | "CC" | "2S"; // 2S = Second Sitting
export type Quota = "GN" | "TQ" | "LD"; // general, Tatkal, ladies
export type TimeOfDay = "morning" | "afternoon" | "evening" | "night";
export type TrainKind = "any" | "rajdhani" | "fast";

interface Stop { code: string; arr: number | null; dep: number | null; day: number; km: number }
export interface Train { number: string; name: string; type: string; classes: ClassCode[]; stops: Stop[] }
export interface Station { code: string; name: string; lon: number; lat: number }

// The 2016 data has no Second Sitting flag. Ordinary day-running Express, Mail and Superfast trains with a Sleeper, and Jan Shatabdi, carry 2S (simulated).
function withSecondSitting(t: Train): Train {
  const has = /^(Exp|Mail|SF|JShtb)$/.test(t.type) && (t.classes.includes("SL") || t.type === "JShtb");
  return has && !t.classes.includes("2S") ? { ...t, classes: [...t.classes, "2S"] } : t;
}
const TRAINS: Train[] = (timetable as { trains: Train[] }).trains.map(withSecondSitting);
const CURATED = new Set((timetable as { stations: Station[] }).stations.map((s) => s.code));
export const STATIONS = (timetable as { stations: Station[] }).stations;
export const DATA_SOURCE = (timetable as { source: string }).source;

export interface Availability {
  status: "AVL" | "RAC" | "WL" | "REGRET";
  count: number; // seats available, RAC number, or waitlist number
  chance: number; // 0..1, chance of a confirmed berth by chart time
}

export interface Option {
  train: Train;
  date: string; // journey date at boarding
  from: string; // boarding station code
  to: string;
  bookFrom: string; // station the ticket is booked from (differs for the earlier-station trick)
  bookTo: string; // station the ticket is booked to (differs for the further-station trick)
  cls: ClassCode;
  quota: Quota;
  depMin: number;
  arrMin: number;
  arrDayOffset: number;
  durationMin: number;
  km: number;
  fare: number; // per passenger
  avail: Availability;
  reason: "best" | "cheapest" | "fastest" | "confirmed" | "nearby" | "earlier" | "further" | "otherdate" | "otherclass";
  note?: string;
}

// ---------- deterministic randomness ----------
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

// Trains in the snapshot carry no running days; give each a stable pattern (most run daily).
function runsOn(train: Train, dateIso: string): boolean {
  const r = hash("days" + train.number);
  if (r < 0.62) return true; // daily
  const dow = new Date(dateIso + "T00:00:00").getDay();
  if (r < 0.85) return ((dow + Math.floor(r * 100)) % 7) % 2 === 0; // about 3-4 days a week
  return dow === Math.floor(r * 1000) % 7; // weekly
}

const EAST = new Set(["patna", "darbhanga", "muzaffarpur", "barauni", "gorakhpur", "varanasi", "kolkata", "guwahati", "lucknow", "prayagraj"]);

export function availability(train: Train, from: string, to: string, dateIso: string, cls: ClassCode, quota: Quota = "GN", bookFrom?: string, bookTo?: string): Availability {
  const origin = train.stops[0].code;
  const terminus = train.stops[train.stops.length - 1].code;
  const startsAtOrigin = (bookFrom ?? from) === origin;
  const endsAtTerminus = (bookTo ?? to) === terminus;
  const toCity = cityOf(to)?.id ?? "";
  const fest = festivalNear(dateIso, 10);
  let demand = 0.45 + hash(train.number + dateIso + cls) * 0.5; // 0.45..0.95
  if (fest && EAST.has(toCity)) demand += 0.42 - fest.daysBefore * 0.015;
  const city = cityOf(to);
  if (city && city.stations[0] !== to) demand -= 0.14; // smaller stations in the city keep their own seats
  if (cls === "SL") demand += 0.15;
  if (cls === "1A") demand -= 0.35;
  if (cls === "2A") demand -= 0.15;
  if (!startsAtOrigin) demand += 0.18; // intermediate stations draw from a smaller pooled quota
  if (bookTo && bookTo !== to) demand -= endsAtTerminus ? 0.3 : 0.15; // longer tickets use the end-to-end quota
  if (bookFrom && bookFrom !== from) demand -= 0.2;
  if (quota === "TQ") demand -= 0.35; // Tatkal quota released a day before

  const seed = hash("n" + train.number + dateIso + cls + from + to + quota + (bookFrom ?? "") + (bookTo ?? ""));
  if (demand < 0.9) return { status: "AVL", count: Math.max(2, Math.round((0.9 - demand) * 180 + seed * 20)), chance: 1 };
  if (demand < 1.0) return { status: "RAC", count: Math.max(1, Math.round((demand - 0.9) * 300 + seed * 10)), chance: 0.92 };
  const wl = Math.round((demand - 1.0) * 260 + seed * 25) + 1;
  if (wl > 160) return { status: "REGRET", count: 0, chance: 0 };
  const chance = Math.max(0.04, Math.min(0.95, 1.05 - wl / 70));
  return { status: "WL", count: wl, chance: Math.round(chance * 100) / 100 };
}

// ---------- fares (estimated, not official) ----------
const PER_KM: Record<ClassCode, number> = { SL: 0.48, "3A": 1.32, "2A": 1.9, "1A": 3.2, CC: 1.0, "2S": 0.3 };
const FIXED: Record<ClassCode, number> = { SL: 40, "3A": 70, "2A": 85, "1A": 100, CC: 55, "2S": 15 };
const TATKAL: Partial<Record<ClassCode, [number, number]>> = { SL: [100, 200], "3A": [300, 400], "2A": [400, 500], CC: [125, 225], "2S": [10, 15] };

export function fare(train: Train, km: number, cls: ClassCode, quota: Quota = "GN"): number {
  const premium = /Raj|Drnt|Shtb/.test(train.type) ? 1.35 : 1;
  const base = Math.max(km, 100) * PER_KM[cls] * premium;
  let total = base + FIXED[cls];
  if (quota === "TQ") {
    const band = TATKAL[cls];
    if (band) total += Math.min(band[1], Math.max(band[0], base * 0.3));
  }
  return Math.round(total / 5) * 5;
}

// ---------- search ----------
export function stopsFor(cityOrCode: string): string[] {
  if (cityOrCode.startsWith("g:")) return groupCodes(cityOrCode);
  const city = CITIES.find((c) => c.id === cityOrCode);
  return city ? city.stations : [cityOrCode];
}

// Fetch trains for stations outside the small built-in set from /api/rail, once per route.
const fetched = new Set<string>();
export async function ensureRoute(from: string, to: string): Promise<void> {
  const f = stopsFor(from), t = stopsFor(to);
  if (f.every((c) => CURATED.has(c)) && t.every((c) => CURATED.has(c))) return;
  const key = f.join(",") + ">" + t.join(",");
  if (fetched.has(key)) return;
  try {
    const r = await fetch("/api/rail", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: f, to: t }) });
    if (!r.ok) throw new Error("rail " + r.status);
    const { trains } = (await r.json()) as { trains: Train[] };
    for (const tr of trains) {
      const i = TRAINS.findIndex((x) => x.number === tr.number);
      if (i >= 0) TRAINS[i] = tr; else TRAINS.push(tr);
    }
    fetched.add(key);
    report("Full network searched", "snapshot", `${trains.length} trains serve this route`);
  } catch (e) {
    report("Full network search", "fallback", "Using built-in stations only");
  }
}

export function bucket(min: number): TimeOfDay {
  const h = Math.floor((min % 1440) / 60);
  if (h >= 4 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

export interface SearchInput {
  from: string; // city id or station code
  to: string;
  date: string;
  cls?: ClassCode;
  time?: TimeOfDay | "any";
  kind?: TrainKind;
  quota?: Quota;
}

function build(train: Train, fromCode: string, toCode: string, date: string, cls: ClassCode, quota: Quota, bookFrom?: string, bookTo?: string): Option | null {
  const i = train.stops.findIndex((s) => s.code === fromCode);
  const j = train.stops.findIndex((s) => s.code === toCode);
  if (i < 0 || j <= i) return null;
  const a = train.stops[i], b = train.stops[j];
  const depMin = a.dep ?? a.arr ?? 0;
  const arrMin = b.arr ?? b.dep ?? 0;
  const startKm = bookFrom ? train.stops.find((s) => s.code === bookFrom)?.km ?? a.km : a.km;
  const endKm = bookTo ? train.stops.find((s) => s.code === bookTo)?.km ?? b.km : b.km;
  const km = Math.max(1, endKm - startKm);
  const dayOffset = b.day - a.day;
  const durationMin = dayOffset * 1440 + arrMin - depMin;
  return {
    train, date, from: fromCode, to: toCode, bookFrom: bookFrom ?? fromCode, cls, quota,
    bookTo: bookTo ?? toCode,
    depMin, arrMin, arrDayOffset: dayOffset, durationMin, km,
    fare: fare(train, km, cls, quota),
    avail: availability(train, fromCode, toCode, date, cls, quota, bookFrom, bookTo),
    reason: "best",
  };
}

function kindOk(train: Train, kind: TrainKind = "any"): boolean {
  if (kind === "rajdhani") return /Raj|Drnt|Shtb/.test(train.type);
  if (kind === "fast") return /Raj|Drnt|SF|Shtb|GR/.test(train.type);
  return true;
}

const certainty = (o: Option) => (o.avail.status === "AVL" ? 3 : o.avail.status === "RAC" ? 2 : o.avail.status === "WL" ? o.avail.chance : -1);

export function search(input: SearchInput): Option[] {
  const cls = input.cls ?? "SL";
  const quota = input.quota ?? "GN";
  const froms = stopsFor(input.from), tos = stopsFor(input.to);
  const out: Option[] = [];
  for (const t of TRAINS) {
    if (!t.classes.includes(cls) || !kindOk(t, input.kind) || !runsOn(t, input.date)) continue;
    const f = t.stops.find((s) => froms.includes(s.code));
    if (!f) continue;
    const fi = t.stops.indexOf(f);
    const cands = t.stops.filter((s, k) => tos.includes(s.code) && k > fi).sort((a, b) => tos.indexOf(a.code) - tos.indexOf(b.code));
    if (!cands.length) continue;
    const o = build(t, f.code, cands[0].code, input.date, cls, quota);
    if (!o) continue;
    if (input.time && input.time !== "any" && bucket(o.depMin) !== input.time && !(input.time === "evening" && bucket(o.depMin) === "night")) continue;
    out.push(o);
  }
  return rank(out);
}

export function rank(options: Option[]): Option[] {
  const sorted = [...options].sort((a, b) => certainty(b) - certainty(a) || a.durationMin - b.durationMin || a.fare - b.fare);
  if (sorted.length) {
    const cheapest = Math.min(...sorted.map((o) => o.fare));
    const fastest = Math.min(...sorted.map((o) => o.durationMin));
    for (const o of sorted) {
      o.reason = o.avail.status === "AVL" ? "confirmed" : "best";
      if (o.fare === cheapest && o.avail.status !== "REGRET") o.reason = "cheapest";
      if (o.durationMin === fastest && o.avail.status === "AVL") o.reason = "fastest";
    }
  }
  return sorted;
}

// Alternates, in the order we offer them: same city other station, earlier boarding station trick,
// another date, another class. Each returns only options better than what we had.
export function alternates(input: SearchInput, current: Option[]): Option[] {
  const cls = input.cls ?? "SL";
  const best = current[0];
  const hasConfirmed = current.some((o) => o.avail.status === "AVL");
  if (hasConfirmed) return [];
  const out: Option[] = [];
  const froms = stopsFor(input.from), tos = stopsFor(input.to);

  // 1) Earlier-station booking on the same trains: book from the train's origin, board at your station.
  for (const o of current.slice(0, 6)) {
    if (o.from === o.train.stops[0].code) continue;
    const origin = o.train.stops[0].code;
    const alt = build(o.train, o.from, o.to, input.date, cls, "GN", origin);
    if (alt && certainty(alt) > certainty(o)) {
      alt.reason = "earlier";
      alt.note = origin;
      out.push(alt);
    }
  }
  // 2) Same train, another station in the same city ("Patna Junction full hai, Rajendra Nagar se seat hai").
  for (const o of current.slice(0, 8)) {
    for (const s of o.train.stops) {
      if (!tos.includes(s.code) || s.code === o.to) continue;
      const alt = build(o.train, o.from, s.code, input.date, cls, "GN");
      if (alt && alt.avail.status === "AVL") { alt.reason = "nearby"; out.push(alt); }
    }
  }
  // 3) Same train, book to a further station and get off at yours (longer tickets use a bigger quota).
  for (const o of current.slice(0, 8)) {
    const term = o.train.stops[o.train.stops.length - 1].code;
    if (term === o.to) continue;
    const alt = build(o.train, o.from, o.to, input.date, cls, "GN", undefined, term);
    if (alt && certainty(alt) > certainty(o) && alt.avail.status !== "WL") { alt.reason = "further"; alt.note = term; out.push(alt); }
  }
  // 4) A day earlier or later.
  for (const delta of [-1, 1, -2]) {
    const d = iso(addDays(new Date(input.date + "T00:00:00"), delta));
    const r = search({ ...input, date: d }).filter((o) => o.avail.status === "AVL");
    if (r[0]) { r[0].reason = "otherdate"; out.push(r[0]); break; }
  }
  // 5) Another class.
  const otherClass: ClassCode = cls === "SL" ? "3A" : "SL";
  const r2 = search({ ...input, cls: otherClass }).filter((o) => o.avail.status === "AVL");
  if (r2[0]) { r2[0].reason = "otherclass"; out.push(r2[0]); }

  const seen = new Set<string>();
  return out
    .filter((o) => { const k = o.train.number + o.date + o.cls + o.bookFrom + o.to + o.bookTo; if (seen.has(k)) return false; seen.add(k); return true; })
    .filter((o) => !best || certainty(o) > certainty(best))
    .slice(0, 3);
}

export function tatkalOption(o: Option): Option {
  const t = build(o.train, o.from, o.to, o.date, o.cls === "1A" ? "2A" : o.cls, "TQ");
  return t ?? o;
}

export function hhmm(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function pnr(): string {
  return String(Math.floor(2_000_000_000 + Math.random() * 7_000_000_000));
}
