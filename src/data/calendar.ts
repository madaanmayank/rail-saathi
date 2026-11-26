// Demo clock and festival calendar.
// The demo runs on a fixed "today" so the festival story (Diwali, Chhath) is upcoming.
// Add ?today=real (or ?today=2026-12-01) to the URL to change it.
// Festival dates are approximate and for demo use only.

export const FESTIVALS: { id: string; date: string; aliases: string[]; label: Record<string, string> }[] = [
  { id: "diwali", date: "2026-11-08", aliases: ["diwali", "deepawali", "दिवाली", "दीवाली", "दीपावली", "দীপাবলি", "দিওয়ালি", "दिवाळी", "தீபாவளி", "దీపావళి", "ದೀಪಾವಳಿ", "દિવાળી", "ਦੀਵਾਲੀ"], label: { en: "Diwali", hi: "दिवाली" } },
  { id: "chhath", date: "2026-11-15", aliases: ["chhath", "chath", "chhat", "छठ", "छठी", "ছট", "छट"], label: { en: "Chhath", hi: "छठ" } },
  { id: "bhaidooj", date: "2026-11-10", aliases: ["bhai dooj", "bhaiya dooj", "भाई दूज", "भैया दूज", "ভাইফোঁটা"], label: { en: "Bhai Dooj", hi: "भाई दूज" } },
  { id: "christmas", date: "2026-12-25", aliases: ["christmas", "क्रिसमस", "বড়দিন", "கிறிஸ்துமஸ்", "క్రిస్మస్"], label: { en: "Christmas", hi: "क्रिसमस" } },
  { id: "newyear", date: "2027-01-01", aliases: ["new year", "naya saal", "नया साल", "নববর্ষ"], label: { en: "New Year", hi: "नया साल" } },
  { id: "sankranti", date: "2027-01-14", aliases: ["sankranti", "makar sankranti", "pongal", "lohri", "मकर संक्रांति", "संक्रांति", "पोंगल", "পৌষ সংক্রান্তি", "பொங்கல்", "సంక్రాంతి", "ಸಂಕ್ರಾಂತಿ", "ઉત્તરાયણ", "ਲੋਹੜੀ"], label: { en: "Sankranti", hi: "संक्रांति" } },
];

function readTodayParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("today");
}

export function today(): Date {
  const p = readTodayParam();
  if (p === "real") return startOfDay(new Date());
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return new Date(p + "T00:00:00");
  return new Date("2026-10-25T00:00:00");
}

export function isDemoClock(): boolean {
  return readTodayParam() !== "real";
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
  for (const f of FESTIVALS) {
    const fd = new Date(f.date + "T00:00:00");
    const diff = daysBetween(d, fd);
    if (diff >= -2 && diff <= windowDays) return { id: f.id, daysBefore: diff };
  }
  return null;
}

// Advance reservation period: bookings open 60 days ahead, travel day not counted.
export const ARP_DAYS = 60;
