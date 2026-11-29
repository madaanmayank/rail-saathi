// Clock and festival calendar.
// "Today" is the real date. Add ?today=demo (the festival season: 25 Oct 2026) or ?today=2026-12-01 to the URL to pin a date.
// Festival dates are approximate and for demo use only; each festival lists its next few dates, and the next one ahead is used.

export const FESTIVALS: { id: string; dates: string[]; aliases: string[]; label: Record<string, string> }[] = [
  { id: "diwali", dates: ["2026-11-08", "2027-10-29"], aliases: ["diwali", "deepawali", "दिवाली", "दीवाली", "दीपावली", "দীপাবলি", "দিওয়ালি", "दिवाळी", "தீபாவளி", "దీపావళి", "ದೀಪಾವಳಿ", "દિવાળી", "ਦੀਵਾਲੀ"], label: { en: "Diwali", hi: "दिवाली" } },
  { id: "chhath", dates: ["2026-11-15", "2027-11-03"], aliases: ["chhath", "chath", "chhat", "छठ", "छठी", "ছট", "छट"], label: { en: "Chhath", hi: "छठ" } },
  { id: "bhaidooj", dates: ["2026-11-10", "2027-10-31"], aliases: ["bhai dooj", "bhaiya dooj", "भाई दूज", "भैया दूज", "ভাইফোঁটা"], label: { en: "Bhai Dooj", hi: "भाई दूज" } },
  { id: "christmas", dates: ["2026-12-25", "2027-12-25"], aliases: ["christmas", "क्रिसमस", "বড়দিন", "கிறிஸ்துமஸ்", "క్రిస్మస్"], label: { en: "Christmas", hi: "क्रिसमस" } },
  { id: "newyear", dates: ["2027-01-01", "2028-01-01"], aliases: ["new year", "naya saal", "नया साल", "নববর্ষ"], label: { en: "New Year", hi: "नया साल" } },
  { id: "sankranti", dates: ["2027-01-14", "2028-01-14"], aliases: ["sankranti", "makar sankranti", "pongal", "lohri", "मकर संक्रांति", "संक्रांति", "पोंगल", "পৌষ সংক্রান্তি", "பொங்கல்", "సంక్రాంతి", "ಸಂಕ್ರಾಂತಿ", "ઉત્તરાયણ", "ਲੋਹੜੀ"], label: { en: "Sankranti", hi: "संक्रांति" } },
];

function readTodayParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("today");
}

export const DEMO_BASE = "2026-10-25"; // the date the sample callers' tickets were written for

// Scripted demos run on one fixed day, like a recording, so every run says the same words (and the saved voice can be reused).
export const DEMO_DAY = "2026-11-29";
let clockOverride: string | null = null;
export function pinClock(day: string | null): void { clockOverride = day; }

export function today(): Date {
  if (clockOverride) return new Date(clockOverride + "T00:00:00");
  const p = readTodayParam();
  if (p === "demo") return new Date(DEMO_BASE + "T00:00:00");
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return new Date(p + "T00:00:00");
  return startOfDay(new Date());
}

// True only when the date was pinned in the URL, so the page can say so.
export function isDemoClock(): boolean {
  const p = readTodayParam();
  return !!p && p !== "real";
}

// The next date of a festival that is still ahead (or only just passed).
export function nextFestivalDate(f: { dates: string[] }): string {
  const floor = addDays(today(), -3);
  return f.dates.find((d) => new Date(d + "T00:00:00") >= floor) ?? f.dates[f.dates.length - 1];
}

const MONTHS_HI = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "12 नवंबर" / "12 November" for today + n days: used by demo scripts and suggested replies, so they never go stale.
export function dateWords(n: number, lang: "hi" | "en"): string {
  const d = addDays(today(), n);
  return `${d.getDate()} ${(lang === "en" ? MONTHS_EN : MONTHS_HI)[d.getMonth()]}`;
}
// Replace {d+N} placeholders in a line with real dates.
export function fillDates(text: string, lang: "hi" | "en"): string {
  return text.replace(/\{d\+(\d+)\}/g, (_, n) => dateWords(+n, lang));
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function iso(d: Date): string {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
}

export function festivalNear(dateIso: string, windowDays = 10): { id: string; daysBefore: number } | null {
  const d = new Date(dateIso + "T00:00:00");
  for (const f of FESTIVALS) for (const date of f.dates) {
    const diff = daysBetween(d, new Date(date + "T00:00:00"));
    if (diff >= -2 && diff <= windowDays) return { id: f.id, daysBefore: diff };
  }
  return null;
}

// Advance reservation period: bookings open 60 days ahead, travel day not counted.
export const ARP_DAYS = 60;
