// Recognise any of ~4,800 stations from what a caller says, in English letters or Devanagari.
// Names are compared by their consonant "skeleton", so रोहतक, Rohtak and ROHTAK JN all match.
import index from "./stationIndex.json";
import { FESTIVALS } from "./calendar";
import { toDevanagari } from "@/lang/translit";

type Row = [code: string, name: string, lon: number, lat: number, trains: number];
const ROWS = index as Row[];

const DEV: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh",
  "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l",
  "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "ळ": "l",
  "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऋ": "ri",
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ं": "\u0001", "ँ": "n", "ः": "h", "्": "", "़": "",
};

export function translit(s: string): string {
  // anusvara before b/p/m sounds like m (अंबाला = ambala)
  return [...s].map((ch) => (DEV[ch] !== undefined ? DEV[ch] : ch)).join("").replace(/\u0001(?=[bpm])/g, "m").replace(/\u0001/g, "n");
}

export function skeleton(s: string): string {
  let x = translit(s).toLowerCase().replace(/[^a-z]/g, "");
  x = x.replace(/ph/g, "f").replace(/([bdgkjct])h/g, "$1").replace(/sh/g, "s").replace(/w/g, "v").replace(/z/g, "j").replace(/q/g, "k").replace(/ck/g, "k");
  x = x.replace(/(.)\1+/g, "$1");
  return x.charAt(0) + x.slice(1).replace(/[aeiouy]/g, "");
}

const NOISE = /\b(JN|JUNCTION|CANT|CANTT|CANTONMENT|CITY|TOWN|ROAD|RD|TERMINUS|TERM|TRM|CENTRAL|CNTL|BG|MG|HALT|NEW|OLD|MAIN|BIHAR)\b/g;
export function baseName(name: string): string {
  return name.toUpperCase().replace(/[^A-Z ]/g, " ").replace(NOISE, " ").replace(/\s+/g, " ").trim();
}

export interface Group { id: string; base: string; codes: string[]; trains: number; lon: number; lat: number }
const GROUPS = new Map<string, Group>();
const BY_SKEL = new Map<string, Group[]>();
const CODE_GROUP = new Map<string, Group>();
for (const [code, name, lon, lat, trains] of ROWS) {
  const base = baseName(name);
  if (!base) continue;
  let g = GROUPS.get(base);
  if (!g) { g = { id: "g:" + base, base, codes: [], trains: 0, lon, lat }; GROUPS.set(base, g); }
  g.codes.push(code);
  g.trains += trains;
  CODE_GROUP.set(code, g);
}
for (const g of GROUPS.values()) {
  g.codes.sort((a, b) => (ROWS.find((r) => r[0] === b)?.[4] ?? 0) - (ROWS.find((r) => r[0] === a)?.[4] ?? 0));
  const keys = [skeleton(g.base)];
  const first = g.base.split(" ")[0];
  if (g.base.includes(" ") && first.length >= 4) keys.push(skeleton(first));
  for (const k of keys) {
    if (k.length < 2 || (k.length === 2 && g.trains < 40)) continue;
    BY_SKEL.set(k, [...(BY_SKEL.get(k) ?? []), g]);
  }
}

// Words that are never places, so "jana", "hai", "kal" are not mistaken for tiny stations.
const STOP = new Set(["पर", "हैं", "है", "को", "के", "की", "का", "में", "से", "और", "भी", "तो", "ही", "जी", "हम", "मैं", "मेरे", "मेरी", "मेरा", "उनके", "उनकी", "उनका", "हमारे", "पापा", "मम्मी", "साथ", "व्हीलचेयर", "male", "female", "purush", "mahila", "aurat", "aadmi", "ladka", "ladki", "saal", "years", "year", "age", "umar", "umr", "jana", "jaana", "hai", "mujhe", "humein", "hamko", "hum", "main", "kal", "aaj", "parso", "log", "logo", "seat", "neeche", "ticket", "train",
  "chahiye", "wali", "wala", "subah", "raat", "shaam", "dopahar", "koi", "bhi", "nahi", "haan", "yes", "no", "please", "book", "karo", "karna", "chalna", "ghar",
  "जाना", "है", "मुझे", "हमें", "हमको", "हम", "मैं", "कल", "आज", "परसों", "लोग", "सीट", "नीचे", "टिकट", "ट्रेन", "चाहिए", "वाली", "वाला", "सुबह", "रात", "शाम",
  "दोपहर", "कोई", "भी", "नहीं", "हाँ", "हां", "करो", "करना", "चलना", "घर", "जाने", "जाए", "लौटना", "लौटूंगा", "लौटूँगा", "लौटेंगे", "वापसी", "वापस", "कॉल", "लेना", "पहुँचकर", "पहुंचकर", "पहुँच", "पहुंच", "return", "back", "call", "reach", "सुनाइए", "सुनाओ", "सुना", "सुनाएं", "बताइए", "बताओ", "बताएं", "दिखाइए", "दिखाओ", "दिखाएं", "बाकी", "दूसरा", "तीसरा", "तीसरी", "पहला", "पत्नी", "पति", "घरवाली", "बीवी", "माँ", "मां", "मम्मी", "पापा", "बेटा", "बेटी", "बच्चे", "बच्चा", "भाई", "बहन", "दादी", "दादा", "नानी", "नाना", "बुआ", "चाचा", "सास", "ससुर", "अरे", "क्लास", "बर्थ", "एसी", "स्लीपर", "चेयर", "कार", "थ्री", "टू", "सेकंड", "फर्स्ट", "ऊपर", "बीच", "मिडिल", "लोअर", "अपर", "साइड", "class", "berth", "sleeper", "upper", "middle", "lower", "side", "ओह", "अच्छा", "अबे", "अरेरे", "ठीक", "बस", "यार", "भाई", "सुनो", "देखो", "वाह", "बदलना", "बदल", "नया", "मेरा", "मेरी", "और", "साथ", "के", "की", "को", "से", "तक", "में"]);

// Festivals, months, days and numbers are never stations ("छठ से पहले" is a date, not a place).
for (const f of FESTIVALS) for (const a of f.aliases) for (const w of a.split(" ")) STOP.add(w.toLowerCase());
for (const w of ["पहले", "बाद", "नवंबर", "दिसंबर", "अक्टूबर", "जनवरी", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार", "रविवार", "अगले", "हफ्ते",
  "एक", "दो", "तीन", "चार", "पांच", "पाँच", "छह", "सात", "आठ", "november", "december", "october", "january", "pehle", "baad", "agle", "hafte",
  "डेट", "तारीख", "दिन", "बदलनी", "बदलना", "बदल", "वापस", "सबसे", "सस्ता", "जल्दी", "पहली", "दूसरी", "तीसरी", "वाली", "हाँ", "नहीं"]) STOP.add(w);

// Everyday Hinglish words that sound like small stations ("meri" ~ Muri, "aur" ~ Aurai).
for (const w of ["meri", "mera", "mere", "wife", "mummy", "mumy", "papa", "maa", "aur", "ko", "ki", "ka", "ke", "se", "mein", "me", "hum", "hai", "hain", "ji", "bhai",
  "behen", "beta", "beti", "bachche", "bacche", "log", "logo", "saath", "sath", "liye", "wala", "wali", "abhi", "phir", "fir", "accha", "achha", "theek", "thik", "bas",
  "sirf", "pehle", "baad", "kab", "kahan", "kitne", "kitna", "paisa", "paise", "sasta", "jaldi", "lower", "upper", "berth", "sleeper", "chair", "car", "family", "ghar",
  "gaon", "the", "and", "with", "from", "to", "for", "my", "me", "want", "go", "going", "tomorrow", "today", "people", "ticket", "train", "station", "seat"]) STOP.add(w);

export interface PlaceHit { id: string; label: string; idx: number; len: number }

// Finds station names in free text. Tries two-word names first, then single words.
export function findStations(text: string): PlaceHit[] {
  const words: { w: string; i: number }[] = [];
  const re = /[\p{L}\p{M}]+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) words.push({ w: m[0], i: m.index });
  const hits: PlaceHit[] = [];
  const used = new Set<number>();
  for (const span of [2, 1]) {
    for (let k = 0; k + span <= words.length; k++) {
      if ([...Array(span).keys()].some((d) => used.has(k + d))) continue;
      const phrase = words.slice(k, k + span).map((x) => x.w).join(" ");
      if (span === 1 && /^[a-z]+$/i.test(phrase) && phrase.length < 4) continue;
      if (span === 1 && ([...phrase].length < 3 || STOP.has(phrase.toLowerCase()) || /(ंगे|ँगे|ेंगे|ेगा|ेगी|ूंगा|ूँगा|ऊंगा|ाएं|ाएँ)$/.test(phrase))) continue;
      if (span === 2 && words.slice(k, k + 2).some((x) => STOP.has(x.w.toLowerCase()))) continue;
      const sk = skeleton(phrase);
      if (sk.length < 2) continue;
      const g = best(phrase, BY_SKEL.get(sk) ?? []);
      if (!g || g.trains < 4 || (sk.length === 2 && g.trains < 40)) continue;
      hits.push({ id: g.id, label: phrase, idx: words[k].i, len: phrase.length });
      for (let d = 0; d < span; d++) used.add(k + d);
    }
  }
  return hits.sort((a, b) => a.idx - b.idx);
}

// Among names with the same consonants, pick the one whose vowels match too, then the busiest.
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Loose spelling: Hindi script drops the short "a", and English spellings vary (Indore/इंदौर, Bareilly/बरेली).
function loose(x: string): string {
  return x.toLowerCase().replace(/[^a-z]/g, "").replace(/au|ou/g, "o").replace(/ai|ei/g, "e").replace(/y/g, "i").replace(/w/g, "v")
    .replace(/a/g, "").replace(/(.)\1+/g, "$1").replace(/e$/, "");
}
function best(phrase: string, groups: Group[]): Group | undefined {
  if (!groups.length) return undefined;
  const p = loose(translit(phrase));
  const scored = groups.map((g) => {
    const w = g.base.toLowerCase();
    const dist = Math.min(lev(p, loose(w)), lev(p, loose(w.split(" ")[0])));
    return { g, dist };
  });
  scored.sort((a, b) => a.dist - b.dist || b.g.trains - a.g.trains);
  const top = scored[0];
  return top.dist <= Math.max(1, Math.floor(p.length / 4)) ? top.g : undefined;
}

export function groupCodes(id: string): string[] {
  return GROUPS.get(id.replace(/^g:/, ""))?.codes ?? [];
}

const SPOKEN = new Map<string, string>(); // what the caller called a place, e.g. "रोहतक"
export function rememberSpoken(id: string, label: string) { if (/[\u0900-\u097F]/.test(label)) SPOKEN.set(id, label); }

function title(s: string) { return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()); }

export function groupLabel(id: string, lang: string): string {
  const g = GROUPS.get(id.replace(/^g:/, ""));
  if (!g) return id;
  if (lang === "hi" || lang === "bho" || lang === "mr") return SPOKEN.get(id) ?? toDevanagari(title(g.base));
  return title(g.base);
}

export function codeLabel(code: string, lang: string): string {
  const row = ROWS.find((r) => r[0] === code);
  if (!row) return code;
  const g = CODE_GROUP.get(code);
  if (g && (lang === "hi" || lang === "bho" || lang === "mr") && SPOKEN.has(g.id) && g.codes[0] === code) return SPOKEN.get(g.id)!;
  if (lang === "hi" || lang === "bho" || lang === "mr") return toDevanagari(title(row[1]));
  return title(row[1]).replace(/\bJn\b/, "Jn.");
}

export function isKnownCode(code: string): boolean { return CODE_GROUP.has(code); }
export function groupOfCode(code: string): Group | undefined { return CODE_GROUP.get(code); }
