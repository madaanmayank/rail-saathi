// Users are keyed by phone number. Stored in localStorage so a returning caller is recognised.
import { DEMO_BASE, addDays, daysBetween, iso, today } from "@/data/calendar";
import type { Lang } from "@/lang/languages";
import type { ClassCode, Quota } from "@/engine/rail";

export interface Passenger { name: string; age: number; gender: "M" | "F"; verified?: boolean; lower?: boolean; divyang?: boolean }
export interface BookedPassenger extends Passenger { coach: string; berth: number; berthType: string; status: string; cancelled?: boolean; fare?: number }
export interface Booking {
  pnr: string;
  trainNumber: string;
  trainName: string;
  date: string;
  from: string;
  to: string;
  bookFrom: string;
  bookTo: string;
  depMin: number;
  arrMin: number;
  cls: ClassCode;
  quota: Quota;
  farePer: number;
  total: number;
  passengers: BookedPassenger[];
  createdAt: number;
  sample?: boolean; // a demo ticket made so a visitor can try status, cancel, refund and return
  refund?: number; // total refunded so far, and when it started
  refundAt?: number;
}
export interface Profile {
  phone: string;
  name?: string;
  lang?: Lang;
  pin: string;
  lastRoute?: { from: string; to: string };
  passengers: Passenger[];
  bookings: Booking[];
  pending?: unknown; // a saved, half-finished session
  tatkalJobs: { train: string; date: string; at: string }[];
  crm?: { at: number; kind: string; text: string }[]; // the customer record: what happened on each call
  callbacks?: Callback[]; // calls Rail Saathi will make, e.g. "after you arrive, help with the return"
}
export interface Callback {
  id: string; kind: "return" | "wl" | "delay" | "cancelled" | "platform" | "chart"; due: string; pnr: string; outDate: string;
  outSlots: { from?: string; to?: string; pax?: number; cls?: string; berth?: string; lower?: boolean };
  passengers: Passenger[];
}

const KEY = "railsaathi.profiles.v2";

// The visitor's own number: a booking made here is saved in this browser, so the product knows them on the next call.
export const YOUR_PHONE = "98765 43210";

export const DEMO_NUMBERS = [
  { phone: "98350 00001", label: "Ramesh, returning, Bihar" },
  { phone: "98350 00002", label: "Booking left halfway" },
  { phone: "98350 00003", label: "Ticket help" },
  { phone: "98350 00004", label: "Return call" },
  { phone: "98350 00005", label: "Waitlist call" },
  { phone: "98350 00006", label: "Delay call" },
  { phone: "98350 00008", label: "Refund" },
  { phone: "98350 00009", label: "Cancelled train call" },
  { phone: "98350 00010", label: "Platform change call" },
  { phone: "98350 00011", label: "Chart ready call" },
  { phone: "98100 00003", label: "New caller, Delhi" },
  { phone: "98300 00004", label: "New caller, Kolkata" },
  { phone: "98400 00005", label: "New caller, Chennai" },
];

function rawSeed(): Record<string, Profile> {
  return {
    "9835000001": {
      phone: "9835000001", name: "Ramesh", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "patna" },
      crm: [
        { at: Date.UTC(2026, 9, 20, 9, 40), kind: "booking", text: "Ticket booked, PNR 4521876309, ₹1190, 2 passengers" },
        { at: Date.UTC(2026, 9, 20, 9, 38), kind: "irctc", text: "IRCTC account confirmed by OTP" },
        { at: Date.UTC(2026, 9, 20, 9, 31), kind: "call", text: "First call, from this number" },
      ],
      passengers: [
        { name: "Ramesh Kumar", age: 38, gender: "M", verified: true },
        { name: "Sunita Devi", age: 34, gender: "F", verified: true },
        { name: "Kamla Devi", age: 62, gender: "F", verified: true, lower: true },
      ],
      bookings: [{
        pnr: "4521876309", trainNumber: "12394", trainName: "Sampoorna Kranti Express", date: "2026-11-02", from: "NDLS", to: "PNBE", bookFrom: "NDLS", bookTo: "PNBE",
        depMin: 17 * 60 + 15, arrMin: 8 * 60 + 5, cls: "SL", quota: "GN", farePer: 595, total: 1190, createdAt: Date.UTC(2026, 9, 20),
        passengers: [
          { name: "Ramesh Kumar", age: 38, gender: "M", status: "CNF", coach: "S4", berth: 23, berthType: "Lower" },
          { name: "Sunita Devi", age: 34, gender: "F", status: "CNF", coach: "S4", berth: 24, berthType: "Middle" },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
    },
    "9835000003": {
      phone: "9835000003", name: "Meena", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "lucknow" },
      crm: [
        { at: Date.UTC(2026, 9, 18, 14, 5), kind: "booking", text: "Ticket booked, PNR 6128403957, ₹2020, 2 passengers" },
        { at: Date.UTC(2026, 9, 18, 14, 3), kind: "irctc", text: "IRCTC account confirmed by OTP" },
      ],
      passengers: [
        { name: "Meena Devi", age: 41, gender: "F", verified: true },
        { name: "Rohit Kumar", age: 17, gender: "M", verified: true },
      ],
      bookings: [{
        pnr: "6128403957", trainNumber: "12004", trainName: "Lucknow Shatabdi Express", date: "2026-10-29", from: "NDLS", to: "LKO", bookFrom: "NDLS", bookTo: "LKO",
        depMin: 6 * 60 + 10, arrMin: 12 * 60 + 40, cls: "CC", quota: "GN", farePer: 1010, total: 2020, createdAt: Date.UTC(2026, 9, 18),
        passengers: [
          { name: "Meena Devi", age: 41, gender: "F", status: "CNF", coach: "C2", berth: 31, berthType: "" },
          { name: "Rohit Kumar", age: 17, gender: "M", status: "CNF", coach: "C2", berth: 32, berthType: "" },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
    },
    "9835000004": {
      phone: "9835000004", name: "Anil", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "patna" },
      crm: [
        { at: Date.UTC(2026, 9, 17, 11, 20), kind: "callback", text: "Return-journey call scheduled: after arrival in Patna" },
        { at: Date.UTC(2026, 9, 17, 11, 18), kind: "booking", text: "Ticket booked, PNR 7340182956, ₹1200, 2 passengers" },
      ],
      passengers: [
        { name: "Anil Kumar", age: 36, gender: "M", verified: true },
        { name: "Rina Devi", age: 33, gender: "F", verified: true },
      ],
      bookings: [],
      tatkalJobs: [],
      callbacks: [{
        id: "cb-1", kind: "return", due: "2026-10-25T18:00:00", pnr: "7340182956", outDate: "2026-10-24",
        outSlots: { from: "delhi", to: "patna", pax: 2, cls: "SL", berth: "any" },
        passengers: [
          { name: "Anil Kumar", age: 36, gender: "M", verified: true },
          { name: "Rina Devi", age: 33, gender: "F", verified: true },
        ],
      }],
    },
    "9835000005": {
      phone: "9835000005", name: "Kavita", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "patna" },
      crm: [{ at: Date.UTC(2026, 9, 22, 8, 10), kind: "booking", text: "Ticket booked on the waitlist, PNR 5120938476" }],
      passengers: [{ name: "Kavita Singh", age: 41, gender: "F", verified: true }, { name: "Arjun Singh", age: 12, gender: "M", verified: true }],
      bookings: [{
        pnr: "5120938476", trainNumber: "12394", trainName: "Sampoorna Kranti Express", date: "2026-11-04", from: "NDLS", to: "PNBE", bookFrom: "NDLS", bookTo: "PNBE",
        depMin: 17 * 60 + 15, arrMin: 8 * 60 + 5, cls: "SL", quota: "GN", farePer: 595, total: 1190, createdAt: Date.UTC(2026, 9, 22),
        passengers: [
          { name: "Kavita Singh", age: 41, gender: "F", status: "WL 12", coach: "", berth: 0, berthType: "" },
          { name: "Arjun Singh", age: 12, gender: "M", status: "WL 13", coach: "", berth: 0, berthType: "" },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
      callbacks: [{ id: "cb-wl", kind: "wl", due: "2026-10-25T09:00:00", pnr: "5120938476", outDate: "2026-11-04", outSlots: {}, passengers: [] }],
    },
    "9835000006": {
      phone: "9835000006", name: "Imran", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "lucknow" },
      crm: [{ at: Date.UTC(2026, 9, 21, 10, 0), kind: "booking", text: "Ticket booked, PNR 6671203948, ₹1010, 1 passenger" }],
      passengers: [{ name: "Imran Khan", age: 34, gender: "M", verified: true }],
      bookings: [{
        pnr: "6671203948", trainNumber: "12004", trainName: "Lucknow Shatabdi Express", date: "2026-10-25", from: "NDLS", to: "LKO", bookFrom: "NDLS", bookTo: "LKO",
        depMin: 17 * 60 + 30, arrMin: 23 * 60 + 55, cls: "CC", quota: "GN", farePer: 1010, total: 1010, createdAt: Date.UTC(2026, 9, 21),
        passengers: [{ name: "Imran Khan", age: 34, gender: "M", status: "CNF", coach: "C1", berth: 14, berthType: "" }],
      } as unknown as Booking],
      tatkalJobs: [],
      callbacks: [{ id: "cb-delay", kind: "delay", due: "2026-10-25T15:00:00", pnr: "6671203948", outDate: "2026-10-25", outSlots: {}, passengers: [] }],
    },
    "9835000008": {
      phone: "9835000008", name: "Ravi", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "patna" },
      crm: [
        { at: Date.UTC(2026, 9, 23, 12, 5), kind: "cancel", text: "Cancelled Dev on PNR 8830194627, refund ₹830" },
        { at: Date.UTC(2026, 9, 19, 9, 0), kind: "booking", text: "Ticket booked, PNR 8830194627, ₹1660, 2 passengers" },
      ],
      passengers: [{ name: "Ravi Rao", age: 39, gender: "M", verified: true }, { name: "Dev Rao", age: 9, gender: "M", verified: true }],
      bookings: [{
        pnr: "8830194627", trainNumber: "12394", trainName: "Sampoorna Kranti Express", date: "2026-11-02", from: "NDLS", to: "PNBE", bookFrom: "NDLS", bookTo: "PNBE",
        depMin: 17 * 60 + 15, arrMin: 8 * 60 + 5, cls: "SL", quota: "GN", farePer: 830, total: 1660, createdAt: Date.UTC(2026, 9, 19), refund: 830, refundAt: Date.UTC(2026, 9, 23),
        passengers: [
          { name: "Ravi Rao", age: 39, gender: "M", status: "CNF", coach: "S4", berth: 31, berthType: "LB" },
          { name: "Dev Rao", age: 9, gender: "M", status: "CAN", coach: "", berth: 0, berthType: "", cancelled: true },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
    },
    "9835000009": {
      phone: "9835000009", name: "Sana", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "jaipur" },
      crm: [{ at: Date.UTC(2026, 9, 22, 10, 0), kind: "booking", text: "Ticket booked, PNR 7742019386, ₹420, 2 passengers" }],
      passengers: [{ name: "Sana Khan", age: 31, gender: "F", verified: true }, { name: "Zoya Khan", age: 7, gender: "F", verified: true }],
      bookings: [{
        pnr: "7742019386", trainNumber: "12915", trainName: "Ashram Express", date: "2026-10-26", from: "NDLS", to: "JP", bookFrom: "NDLS", bookTo: "JP",
        depMin: 15 * 60 + 5, arrMin: 21 * 60 + 40, cls: "SL", quota: "GN", farePer: 210, total: 420, createdAt: Date.UTC(2026, 9, 22),
        passengers: [
          { name: "Sana Khan", age: 31, gender: "F", status: "CNF", coach: "S2", berth: 41, berthType: "LB" },
          { name: "Zoya Khan", age: 7, gender: "F", status: "CNF", coach: "S2", berth: 42, berthType: "MB" },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
      callbacks: [{ id: "cb-cx", kind: "cancelled", due: "2026-10-25T12:00:00", pnr: "7742019386", outDate: "2026-10-26", outSlots: {}, passengers: [] }],
    },
    "9835000010": {
      phone: "9835000010", name: "Geeta", lang: "hi", pin: "1234",
      lastRoute: { from: "delhi", to: "varanasi" },
      crm: [{ at: Date.UTC(2026, 9, 20, 9, 0), kind: "booking", text: "Ticket booked, PNR 5520918734, ₹1530, 2 passengers" }],
      passengers: [{ name: "Geeta Mishra", age: 58, gender: "F", verified: true }, { name: "Mohan Mishra", age: 61, gender: "M", verified: true }],
      bookings: [{
        pnr: "5520918734", trainNumber: "12560", trainName: "Shiv Ganga Express", date: "2026-10-25", from: "NDLS", to: "BSB", bookFrom: "NDLS", bookTo: "BSB",
        depMin: 20 * 60 + 5, arrMin: 8 * 60 + 15, cls: "3A", quota: "GN", farePer: 765, total: 1530, createdAt: Date.UTC(2026, 9, 20),
        passengers: [
          { name: "Geeta Mishra", age: 58, gender: "F", status: "CNF", coach: "B2", berth: 33, berthType: "LB" },
          { name: "Mohan Mishra", age: 61, gender: "M", status: "CNF", coach: "B2", berth: 36, berthType: "LB" },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
      callbacks: [{ id: "cb-pf", kind: "platform", due: "2026-10-25T18:30:00", pnr: "5520918734", outDate: "2026-10-25", outSlots: {}, passengers: [] }],
    },
    "9835000011": {
      phone: "9835000011", name: "Arjun", lang: "hi", pin: "1234",
      lastRoute: { from: "mumbai", to: "patna" },
      crm: [{ at: Date.UTC(2026, 9, 18, 11, 0), kind: "booking", text: "Ticket booked, PNR 4410782265, ₹1340, 2 passengers (waitlist)" }],
      passengers: [{ name: "Arjun Singh", age: 27, gender: "M", verified: true }, { name: "Pooja Singh", age: 25, gender: "F", verified: true }],
      bookings: [{
        pnr: "4410782265", trainNumber: "13202", trainName: "Lokmanya Tilak Patna Express", date: "2026-10-26", from: "LTT", to: "PNBE", bookFrom: "LTT", bookTo: "PNBE",
        depMin: 23 * 60 + 25, arrMin: 6 * 60 + 40, cls: "SL", quota: "GN", farePer: 670, total: 1340, createdAt: Date.UTC(2026, 9, 18),
        passengers: [
          { name: "Arjun Singh", age: 27, gender: "M", status: "WL 4", coach: "", berth: 0, berthType: "" },
          { name: "Pooja Singh", age: 25, gender: "F", status: "WL 5", coach: "", berth: 0, berthType: "" },
        ],
      } as unknown as Booking],
      tatkalJobs: [],
      callbacks: [{ id: "cb-chart", kind: "chart", due: "2026-10-26T19:25:00", pnr: "4410782265", outDate: "2026-10-26", outSlots: {}, passengers: [] }],
    },
    "9835000002": {
      phone: "9835000002", name: "Sunil", lang: "bho", pin: "1234",
      lastRoute: { from: "delhi", to: "gorakhpur" },
      passengers: [{ name: "Sunil Yadav", age: 29, gender: "M", verified: true }],
      bookings: [], tatkalJobs: [],
      pending: { step: "pref", slots: { from: "delhi", to: "gorakhpur", date: "2026-11-05", pax: 1 } },
    },
  };
}

export function digits(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
}

// The sample callers' tickets and calls were written for 25 Oct 2026: move them so they are always a few days ahead of today.
function seed(): Record<string, Profile> {
  const out = rawSeed();
  const offset = daysBetween(new Date(DEMO_BASE + "T00:00:00"), today());
  if (!offset) return out;
  const sh = (d: string) => iso(addDays(new Date(d.slice(0, 10) + "T00:00:00"), offset));
  for (const p of Object.values(out)) {
    for (const b of p.bookings) b.date = sh(b.date);
    for (const c of p.callbacks ?? []) { c.due = sh(c.due) + c.due.slice(10); c.outDate = sh(c.outDate); }
    const slots = (p.pending as { slots?: { date?: string } } | undefined)?.slots;
    if (slots?.date) slots.date = sh(slots.date);
  }
  return out;
}

function load(): Record<string, Profile> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Record<string, Profile> & { __day?: string };
      if (saved.__day === iso(today())) return saved;
      // A new day: the sample callers get fresh dates; the visitor's own record stays.
      const fresh = seed();
      const keep = Object.fromEntries(Object.entries(saved).filter(([k]) => k !== "__day" && !(k in fresh))) as Record<string, Profile>;
      return { ...fresh, ...keep };
    }
  } catch { /* storage may be blocked */ }
  return seed();
}

function persist(): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...all(), __day: iso(today()) })); } catch { /* ignore */ }
}

let cache: Record<string, Profile> | null = null;
function all(): Record<string, Profile> {
  if (!cache) cache = load();
  return cache;
}

export function getProfile(phone: string): Profile | undefined {
  return all()[digits(phone)];
}

export function saveProfile(p: Profile): void {
  all()[digits(p.phone)] = p;
  persist();
}

export function ensureProfile(phone: string): Profile {
  return getProfile(phone) ?? { phone: digits(phone), pin: "1234", passengers: [], bookings: [], tatkalJobs: [] };
}

// Put one demo number back to its starting state, so each scenario plays the same every time.
export function resetNumber(phone: string): void {
  const fresh = seed()[digits(phone)];
  if (fresh) all()[digits(phone)] = fresh; else delete all()[digits(phone)];
  persist();
}

export function resetDemo(): void {
  cache = seed();
  persist();
}

// Mock DigiLocker: returns verified names for the caller's family (demo data only).
export function digilockerPeople(phone: string, count: number): Passenger[] {
  const pool: Passenger[] = [
    { name: "Mohan Lal", age: 41, gender: "M" },
    { name: "Geeta Devi", age: 37, gender: "F" },
    { name: "Shanti Devi", age: 64, gender: "F", lower: true },
    { name: "Arjun Kumar", age: 15, gender: "M" },
    { name: "Pooja Kumari", age: 12, gender: "F" },
  ];
  const start = Number(digits(phone).slice(-1)) % 2;
  return pool.slice(start, start + count).map((p) => ({ ...p, verified: true }));
}
