// Rule-based understanding for Hindi, Hinglish, Bhojpuri, English and 7 more Indian languages.
// Works with no API key. When an LLM key is set, /api/nlu is tried first and this is the fallback.
import { CITIES, STATION_NAMES } from "@/data/places";
import { findStations, rememberSpoken } from "@/data/stations";
import { FESTIVALS, addDays, iso, nextFestivalDate, today } from "@/data/calendar";
import type { ClassCode, TimeOfDay, TrainKind } from "@/engine/rail";
import { namedLanguage, type Lang } from "@/lang/languages";
import { nearbyFor } from "@/data/regions";

export type Intent =
  | "book" | "yes" | "no" | "choose" | "status" | "cancel" | "where" | "human" | "change" | "repeat" | "more" | "lang"
  | "wait" | "price" | "dontknow" | "stop" | "cheapest" | "fastest" | "anyone" | "slow" | "question" | "chat" | "noise" | "unknown";

export interface Parsed {
  intent: Intent;
  from?: string; // city id or station code
  to?: string;
  date?: string;
  pax?: number;
  lower?: boolean;
  cls?: ClassCode;
  time?: TimeOfDay | "any";
  kind?: TrainKind;
  choice?: number;
  name?: string;
  age?: number;
  gender?: "M" | "F";
  lang?: Lang;
  candidates?: string[]; // station codes when a place was ambiguous
  region?: string; // a state or "home" said instead of a city
  relations?: { rel: string; gender: "M" | "F"; senior: boolean; child: boolean }[];
  assist?: boolean; // someone needs a wheelchair or help at the station
  divyang?: boolean; // someone is Divyangjan (asks for the concession and a lower berth)
  self?: boolean; // caller included themselves ("main", "hum")
  digits?: string; // a long number said aloud (Aadhaar)
  berth?: "LB" | "MB" | "UB" | "SL" | "SU" | "any"; // berth preference
  nearby?: { label: string; ids: string[]; slot: "to" | "from" }; // a place with no station: the nearest railheads
  reply?: string; // Claude's own answer to a question, small talk or a mishearing, ending with the current question
  source: "rules" | "llm";
}

const DIGITS: Record<string, string> = {};
["०१२३४५६७८९", "০১২৩৪৫৬৭৮৯", "௦௧௨௩௪௫௬௭௮௯", "౦౧౨౩౪౫౬౭౮౯", "೦೧೨೩೪೫೬೭೮೯", "૦૧૨૩૪૫૬૭૮૯", "੦੧੨੩੪੫੬੭੮੯"].forEach((set) =>
  [...set].forEach((ch, i) => (DIGITS[ch] = String(i))),
);

export function normalize(text: string): string {
  return [...text.toLowerCase()].map((c) => DIGITS[c] ?? c).join("").replace(/[.,!?।॥"“”'’]/g, " ").replace(/\s+/g, " ").trim();
}

const NUMBER_WORDS: [number, string[]][] = [
  [1, ["ek", "one", "एक", "akela", "akele", "alone", "अकेला", "अकेले", "अकेली", "sirf main", "bas main", "just me", "only me", "सिर्फ मैं", "बस मैं", "केवल मैं", "मैं अकेला", "मैं अकेली", "অকেলা", "এক", "একা", "ஒன்று", "ஒரு", "ఒకటి", "ఒక", "ಒಂದು", "એક", "ਇੱਕ", "ਇਕ"]],
  [2, ["do", "two", "दो", "दोन", "দুই", "দু", "இரண்டு", "రెండు", "ಎರಡು", "બે", "ਦੋ", "dono", "दोनों"]],
  [3, ["teen", "tin", "three", "तीन", "তিন", "மூன்று", "మూడు", "ಮೂರು", "ત્રણ", "ਤਿੰਨ"]],
  [4, ["char", "chaar", "four", "चार", "চার", "நான்கு", "నాలుగు", "ನಾಲ್ಕು", "ચાર", "ਚਾਰ"]],
  [5, ["paanch", "panch", "five", "पांच", "पाँच", "पाच", "পাঁচ", "ஐந்து", "ఐదు", "ಐದು", "પાંચ", "ਪੰਜ"]],
  [6, ["chhe", "chhah", "six", "छह", "छः", "सहा", "ছয়", "ஆறு", "ఆరు", "ಆರು", "છ", "ਛੇ"]],
  [7, ["saat", "seven", "सात", "সাত", "ஏழு", "ఏడు", "ಏಳು", "સાત", "ਸੱਤ"]],
  [8, ["aath", "eight", "आठ", "আট", "எட்டு", "ఎనిమిది", "ಎಂಟು", "આઠ", "ਅੱਠ"]],
  [9, ["nau", "nine", "नौ", "নয়", "ஒன்பது", "తొమ్మిది", "ಒಂಬತ್ತು", "નવ", "ਨੌਂ"]],
  [10, ["ten", "दस", "দশ", "பத்து", "పది", "ಹತ್ತು", "દસ", "ਦਸ"]],
];

const TENS: [number, string[]][] = [
  [5, ["पांच", "पाँच"]], [8, ["आठ"]], [10, ["दस"]], [12, ["बारह"]], [15, ["पंद्रह"]], [18, ["अठारह"]], [20, ["बीस"]], [25, ["पच्चीस"]], [30, ["तीस"]],
  [32, ["बत्तीस"]], [35, ["पैंतीस"]], [40, ["चालीस"]], [45, ["पैंतालीस"]], [50, ["पचास"]], [55, ["पचपन"]], [60, ["साठ"]], [62, ["बासठ"]], [65, ["पैंसठ"]],
  [70, ["सत्तर"]], [75, ["पचहत्तर"]], [80, ["अस्सी"]], [85, ["पचासी"]],
];
function ageIn(text: string): number | undefined {
  const d = text.match(/\b(\d{1,3})\b/);
  if (d) return +d[1];
  const words = text.split(" ");
  for (const [n, list] of [...TENS].reverse()) if (list.some((w) => words.includes(w))) return n;
  return numberIn(text);
}

// Family words -> gender and life stage. Lets us count people and skip questions we can infer.
const RELATIONS: [RegExp, string, "M" | "F", boolean, boolean][] = [
  [/(mummy|mumm?y|mother|\bmom\b|maa\b|mataji|amma|मम्मी|माँ|मां|माता|अम्मा|माई|মা|आई)/, "maa", "F", true, false],
  [/(papa|father|\bdad\b|pitaji|babuji|पापा|पिताजी|बाबूजी|बाबा|বাবা)/, "papa", "M", true, false],
  [/(dadi|nani|दादी|नानी)/, "dadi", "F", true, false],
  [/(dada|nana|दादा|नाना)/, "dada", "M", true, false],
  [/(wife|patni|biwi|gharwali|पत्नी|बीवी|घरवाली|मिसेज|বউ)/, "wife", "F", false, false],
  [/(husband|pati\b|पति|आदमी|घरवाला)/, "husband", "M", false, false],
  [/(bhai|brother|भाई|भैया)/, "bhai", "M", false, false],
  [/(behen|bahan|sister|बहन|दीदी)/, "behen", "F", false, false],
  [/(beta\b|bete|son|बेटा|बेटे|लड़का)/, "beta", "M", false, true],
  [/(beti|daughter|बेटी|बिटिया|लड़की)/, "beti", "F", false, true],
  [/(bachch|bacch|baby|बच्च|बच्चा|बच्चे)/, "bachcha", "M", false, true],
  [/(dost|friend|दोस्त|साथी)/, "dost", "M", false, false],
];

const ENUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const PEOPLE = /(\blog\b|\blogo\b|लोग|लोगों|\bpeople\b|\bpersons\b|\bpassengers\b|\bjan\b|\bjane\b|जन|जण|জন|பேர்|మంది|ಜನ|લોકો|ਲੋਕ|सवारी|आदमी|\bbacch)/;

function numberIn(raw: string): number | undefined {
  const bn = raw.match(/(এক|দু|দুই|তিন|চার|পাঁচ)জন/);
  if (bn) return { এক: 1, দু: 2, দুই: 2, তিন: 3, চার: 4, পাঁচ: 5 }[bn[1]];
  // Ignore numbers that are part of a date ("12 november", "12 tarikh").
  const text = raw.replace(/\b\d{1,2}\s*(tarikh|तारीख|november|december|october|january|nov|dec|oct|jan|नवंबर|दिसंबर|অক্টোবর|নভেম্বর|ডিসেম্বর)/g, " ");
  const d = text.match(/\b(\d{1,2})\b/);
  if (d) return +d[1];
  const words = text.split(" ");
  for (const [n, list] of NUMBER_WORDS) if (list.some((w) => words.includes(w))) return n;
  return undefined;
}

function has(text: string, words: string[]): boolean {
  const toks = text.split(" ");
  return words.some((w) => (w.includes(" ") ? text.includes(w) : toks.includes(w) || (/[^\x00-\x7F]/.test(w) && w.length > 2 && text.includes(w))));
}

const YES = ["haan", "han", "haa", "ha", "ji", "jee", "yes", "yeah", "ok", "okay", "theek", "thik", "sahi", "bilkul", "chalega", "हाँ", "हां", "हा", "जी", "ठीक", "सही", "बिल्कुल", "चलेगा", "हो", "হ্যাঁ", "হাঁ", "ঠিক", "আচ্ছা", "ஆம்", "சரி", "ஆமாம்", "అవును", "సరే", "ಹೌದು", "ಸರಿ", "હા", "બરાબર", "ਹਾਂ", "ਠੀਕ", "book karo", "kar do", "kardo", "बुक करो", "कर दो"];
const NO = ["nahi", "nahin", "nai", "na", "no", "mat", "galat", "नहीं", "नही", "ना", "गलत", "নাহ", "না", "ভুল", "नाही", "இல்லை", "வேண்டாம்", "వద్దు", "కాదు", "ಬೇಡ", "ಇಲ್ಲ", "ના", "નહીં", "ਨਹੀਂ", "ਨਾ"];

const ORDINALS: [number, string[]][] = [
  [1, ["pehli", "pehla", "pahli", "pahila", "first", "पहली", "पहला", "पहिली", "প্রথম", "முதல்", "முதலாவது", "మొదటి", "మొదటిది", "ಮೊದಲ", "ಮೊದಲನೆಯದು", "પહેલી", "ਪਹਿਲੀ"]],
  [2, ["doosri", "dusri", "doosra", "dusra", "second", "दूसरी", "दूसरा", "दुसरी", "দ্বিতীয়", "இரண்டாவது", "రెండవ", "రెండవది", "ಎರಡನೇ", "ಎರಡನೆಯದು", "બીજી", "ਦੂਜੀ"]],
  [3, ["teesri", "tisri", "teesra", "third", "तीसरी", "तीसरा", "तिसरी", "তৃতীয়", "மூன்றாவது", "మూడవ", "మూడవది", "ಮೂರನೇ", "ಮೂರನೆಯದು", "ત્રીજી", "ਤੀਜੀ"]],
];

const FROM_MARK = ["se", "say", "from", "से", "থেকে", "पासून", "हून", "இலிருந்து", "லிருந்து", "నుండి", "ఇంద", "ಇಂದ", "ನಿಂದ", "થી", "ਤੋਂ"];

const COMMON_WORDS = /^(सकते|सकता|सकती|सकें|सके|कर|करें|करो|करिए|दीजिए|दीजिये|दो|चाहिए|जाना|आना|रहे|रहा|रही|बुक|टिकट|ठीक|यही|वही|हमें|मुझे|sakte|sakta|sakti|kar|karo|dijiye|chahiye|jana|book|ticket|theek|yahi)$/i;

function findPlaces(text: string): { id: string; idx: number; from: boolean }[] {
  const hits: { id: string; idx: number; len: number }[] = [];
  for (const [code, s] of Object.entries(STATION_NAMES))
    for (const a of [s.en.toLowerCase(), ...s.aliases]) {
      const i = text.indexOf(a.toLowerCase());
      if (i >= 0 && a.length > 3) hits.push({ id: code, idx: i, len: a.length });
    }
  for (const c of CITIES)
    for (const a of c.aliases) {
      const i = text.indexOf(a.toLowerCase());
      if (i >= 0) hits.push({ id: c.id, idx: i, len: a.length });
    }
  // Any other station in India, matched by sound (रोहतक, Rohtak).
  for (const h of findStations(text)) {
    if (hits.some((x) => h.idx < x.idx + x.len && x.idx < h.idx + h.len)) continue;
    // Everyday words that happen to sound like a small station ("सकते" ~ Sakti) are never places.
    if (COMMON_WORDS.test(text.slice(h.idx, h.idx + h.len).trim())) continue;
    rememberSpoken(h.id, h.label);
    hits.push({ id: h.id, idx: h.idx, len: h.len });
  }
  // Keep the longest match at each position (station names beat city names).
  hits.sort((a, b) => a.idx - b.idx || b.len - a.len);
  const out: { id: string; idx: number; len: number }[] = [];
  for (const h of hits) {
    const last = out[out.length - 1];
    if (last && h.idx < last.idx + last.len) continue;
    out.push(h);
  }
  return out.map((h) => {
    const after = text.slice(h.idx + h.len, h.idx + h.len + 14).trim();
    const fromMarked = FROM_MARK.some((m) => after.startsWith(m) || text.slice(h.idx + h.len).trimStart().startsWith(m));
    const before = text.slice(Math.max(0, h.idx - 6), h.idx);
    return { id: h.id, idx: h.idx, from: fromMarked || /from\s*$/.test(before) };
  });
}

const MONTHS: [number, string[]][] = [
  [10, ["october", "oct", "अक्टूबर", "অক্টোবর", "ऑक्टोबर"]], [11, ["november", "nov", "नवंबर", "नवम्बर", "নভেম্বর", "नोव्हेंबर", "நவம்பர்", "నవంబర్", "ನವೆಂಬರ್", "નવેમ્બર", "ਨਵੰਬਰ"]],
  [12, ["december", "dec", "दिसंबर", "दिसम्बर", "ডিসেম্বর", "डिसेंबर", "டிசம்பர்", "డిసెంబర్", "ಡಿಸೆಂಬರ್", "ડિસેમ્બર", "ਦਸੰਬਰ"]],
  [1, ["january", "jan", "जनवरी", "জানুয়ারি", "जानेवारी", "ஜனவரி", "జనవరి", "ಜನವರಿ", "જાન્યુઆરી", "ਜਨਵਰੀ"]],
  [2, ["february", "feb", "फरवरी", "फ़रवरी", "ফেব্রুয়ারি", "फेब्रुवारी", "பிப்ரவரி", "ఫిబ్రవరి", "ಫೆಬ್ರವರಿ", "ફેબ્રુઆરી", "ਫਰਵਰੀ"]],
  [3, ["march", "मार्च", "মার্চ", "மார்ச்", "మార్చి", "ಮಾರ್ಚ್", "માર્ચ", "ਮਾਰਚ"]],
  [4, ["april", "apr", "अप्रैल", "अप्रेल", "এপ্রিল", "एप्रिल", "ஏப்ரல்", "ఏప్రిల్", "ಏಪ್ರಿಲ್", "એપ્રિલ", "ਅਪ੍ਰੈਲ"]],
  [5, ["may", "मई", "মে", "मे", "மே", "మే", "ಮೇ", "મે", "ਮਈ"]],
  [6, ["june", "jun", "जून", "জুন", "जून", "ஜூன்", "జూన్", "ಜೂನ್", "જૂન", "ਜੂਨ"]],
  [7, ["july", "jul", "जुलाई", "জুলাই", "जुलै", "ஜூலை", "జూలై", "ಜುಲೈ", "જુલાઈ", "ਜੁਲਾਈ"]],
  [8, ["august", "aug", "अगस्त", "আগস্ট", "ऑगस्ट", "ஆகஸ்ட்", "ఆగస్టు", "ಆಗಸ್ಟ್", "ઑગસ્ટ", "ਅਗਸਤ"]],
  [9, ["september", "sep", "sept", "सितंबर", "सितम्बर", "সেপ্টেম্বর", "सप्टेंबर", "செப்டம்பர்", "సెప్టెంబర్", "ಸೆಪ್ಟೆಂಬರ್", "સપ્ટેમ્બર", "ਸਤੰਬਰ"]],
];
const WEEKDAYS: [number, string[]][] = [
  [0, ["sunday", "ravivar", "itwar", "रविवार", "इतवार", "রবিবার", "ஞாயிறு", "ఆదివారం", "ಭಾನುವಾರ", "રવિવાર", "ਐਤਵਾਰ"]],
  [1, ["monday", "somvar", "सोमवार", "সোমবার", "திங்கள்", "సోమవారం", "ಸೋಮವಾರ", "સોમવાર", "ਸੋਮਵਾਰ"]],
  [2, ["tuesday", "mangalvar", "मंगलवार", "मंगळवार", "মঙ্গলবার", "செவ்வாய்", "మంగళవారం", "ಮಂಗಳವಾರ", "મંગળવાર", "ਮੰਗਲਵਾਰ"]],
  [3, ["wednesday", "budhvar", "बुधवार", "বুধবার", "புதன்", "బుధవారం", "ಬುಧವಾರ", "બુધવાર", "ਬੁੱਧਵਾਰ"]],
  [4, ["thursday", "guruvar", "brihaspativar", "गुरुवार", "বৃহস্পতিবার", "வியாழன்", "గురువారం", "ಗುರುವಾರ", "ગુરુવાર", "ਵੀਰਵਾਰ"]],
  [5, ["friday", "shukravar", "शुक्रवार", "শুক্রবার", "வெள்ளி", "శుక్రవారం", "ಶುಕ್ರವಾರ", "શુક્રવાર", "ਸ਼ੁੱਕਰਵਾਰ"]],
  [6, ["saturday", "shanivar", "शनिवार", "শনিবার", "சனி", "శనివారం", "ಶನಿವಾರ", "શનિવાર", "ਸ਼ਨੀਵਾਰ"]],
];

const HI_DAYS: Record<string, number> = { एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14,
  पंद्रह: 15, पन्द्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19, बीस: 20, इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25, छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, अठाईस: 28, उनतीस: 29, तीस: 30, इकतीस: 31 };
// "पच्चीस दिसंबर" -> "25 दिसंबर": spoken day numbers next to a month name.
function dayWordsToDigits(text: string): string {
  const w = text.split(" ");
  return w.map((x, i) => (HI_DAYS[x] !== undefined && w[i + 1] && MONTHS.some(([, names]) => names.some((n) => w[i + 1].startsWith(n))) ? String(HI_DAYS[x]) : x)).join(" ");
}

function parseDate(rawText: string): string | undefined {
  const text = dayWordsToDigits(rawText);
  const t0 = today();
  const before = has(text, ["pehle", "pahle", "before", "पहले", "पहिले", "আগে", "आधी", "முன்", "முன்பு", "ముందు", "ಮುನ್ನ", "ಮೊದಲು", "પહેલાં", "ਪਹਿਲਾਂ"]);
  const after = has(text, ["baad", "after", "बाद", "পরে", "नंतर", "பிறகு", "తర్వాత", "ನಂತರ", "પછી", "ਬਾਅਦ"]);
  for (const f of FESTIVALS) {
    if (f.aliases.some((a) => text.includes(a.toLowerCase()))) {
      const d = new Date(nextFestivalDate(f) + "T00:00:00");
      return iso(addDays(d, before ? -3 : after ? 2 : 0));
    }
  }
  // The day is the number sitting right next to a month name or "तारीख" ("24 दिसंबर"), not just the first number in the sentence
  // ("हम 4 लोगों को ... 24 दिसंबर को" has a 4 that is the number of people).
  const DATE_RE = /\b(\d{1,2})\s*(?:tarikh|तारीख|তারিখ|तारखेला|ஆம் தேதி|వ తేదీ|ನೇ ತಾರೀಖು|તારીખ|ਤਾਰੀਖ)?\s*([^\s\d]+)?/g;
  const adjacent = [...text.matchAll(DATE_RE)].find((x) => MONTHS.some(([, names]) => names.some((n) => (x[2] ?? "").startsWith(n))) || /tarikh|तारीख|তারিখ|तारख|தேதி|తేదీ|ತಾರೀಖು|તારીખ|ਤਾਰੀਖ/.test(x[0]));
  const m = adjacent ?? text.match(/\b(\d{1,2})\s*(?:tarikh|तारीख|তারিখ|तारखेला|ஆம் தேதி|వ తేదీ|ನೇ ತಾರೀಖು|તારીખ|ਤਾਰੀਖ)?\s*([^\s\d]+)?/);
  if (m) {
    const day = +m[1];
    const month = MONTHS.find(([, names]) => names.some((n) => (m[2] ?? "").startsWith(n) || text.includes(n)))?.[0];
    const looksLikeDate = month || /tarikh|तारीख|তারিখ|तारख|தேதி|తేదీ|ತಾರೀಖು|તારીખ|ਤਾਰੀਖ/.test(text);
    if (looksLikeDate && day >= 1 && day <= 31) {
      let mon = month ?? t0.getMonth() + 1;
      let year = t0.getFullYear();
      let d = new Date(year, mon - 1, day);
      if (!month && d < t0) d = new Date(year, mon, day);
      if (month && d < t0) d = new Date(year + 1, mon - 1, day);
      return iso(d);
    }
  }
  if (has(text, ["parso", "parson", "day after tomorrow", "परसों", "পরশু", "परवा", "நாளை மறுநாள்", "ఎల్లుండి", "ನಾಡಿದ್ದು", "પરમદિવસ", "ਪਰਸੋਂ"])) return iso(addDays(t0, 2));
  if (has(text, ["kal", "kaal", "tomorrow", "कल", "কাল", "আগামীকাল", "उद्या", "நாளை", "రేపు", "ನಾಳೆ", "કાલે", "આવતીકાલે", "ਕੱਲ੍ਹ", "ਕੱਲ"])) return iso(addDays(t0, 1));
  if (has(text, ["aaj", "today", "आज", "আজ", "இன்று", "ఈరోజు", "ಇಂದು", "આજે", "ਅੱਜ"])) return iso(t0);
  for (const [dow, names] of WEEKDAYS) {
    if (has(text, names)) {
      let delta = (dow - t0.getDay() + 7) % 7 || 7;
      if (has(text, ["agle", "next", "अगले", "পরের", "पुढच्या"])) delta += delta < 7 ? 7 : 0;
      return iso(addDays(t0, delta));
    }
  }
  if (has(text, ["agle hafte", "next week", "अगले हफ्ते", "अगले सप्ताह", "পরের সপ্তাহে", "पुढच्या आठवड्यात"])) return iso(addDays(t0, 7));
  return undefined;
}

export function parse(raw: string, lang: Lang, expecting?: string): Parsed {
  const text = normalize(raw);
  const out: Parsed = { intent: "unknown", source: "rules" };
  if (!text) return out;

  const switched = namedLanguage(raw);
  if (switched && text.split(" ").length <= 5) return { intent: "lang", lang: switched, source: "rules" };

  // Long digit strings said aloud (Aadhaar, OTP): keep only the digits.
  const DIGIT_WORDS: Record<string, string> = { "शून्य": "0", "zero": "0", "एक": "1", "one": "1", "दो": "2", "two": "2", "तीन": "3", "three": "3", "चार": "4", "four": "4",
    "पांच": "5", "पाँच": "5", "five": "5", "छह": "6", "छः": "6", "six": "6", "सात": "7", "seven": "7", "आठ": "8", "eight": "8", "नौ": "9", "nine": "9" };
  const spokenDigits = expecting === "otp" ? text.split(" ").map((w) => DIGIT_WORDS[w] ?? (/^\d+$/.test(w) ? w : "")).join("") : "";
  const allDigits = (spokenDigits.length > text.replace(/[^0-9]/g, "").length ? spokenDigits : text.replace(/[^0-9]/g, ""));
  if (allDigits.length >= 4 && (expecting === "aadhaar" || expecting === "otp" || allDigits.length >= 10)) out.digits = allDigits;

  if (has(text, ["dhire", "dheere", "slowly", "slow", "धीरे", "आराम से"])) return { intent: "slow", source: "rules" };
  if (/(kya bola|kya kaha|samjha nahi|samajh nahi|phir se bolo|dobara bolo|क्या बोला|क्या कहा|समझा नहीं|समझ नहीं आया|फिर से बोलो|दोबारा बोलो|again|repeat|what did you say)/.test(text)) return { intent: "repeat", source: "rules" };
  if (/(ruko|ruk jao|ek minute|ek min|wait|thoda ruk|poochh|puchh|रुको|रुकिए|एक मिनट|ज़रा रुक|जरा रुक|पूछ के|पूछकर|पूछता|पूछती)/.test(text)) return { intent: "wait", source: "rules" };
  if (/(rehne do|chhodo|chodo|nahi karna|band karo|baad mein|रहने दो|छोड़ो|नहीं करना|बंद करो|बाद में करेंगे|stop|leave it)/.test(text) && expecting !== "yesno") return { intent: "stop", source: "rules" };
  if (/(pata nahi|nahi pata|maloom nahi|malum nahi|yaad nahi|पता नहीं|नहीं पता|मालूम नहीं|याद नहीं|don't know|dont know|not sure)/.test(text)) out.intent = "dontknow";
  if (/(kitna|kitne paise|kiraya|kitne ka|price|fare|cost|कितना|कितने पैसे|किराया|कितने का|कितने रुपये)/.test(text)) out.intent = "price";
  if (/(sasta|sasti|cheap|kam paise|सस्ता|सस्ती|कम पैसे|कम किराया)/.test(text)) out.intent = "cheapest";
  if (/(jaldi pahunch|jaldi wali|fast|जल्दी पहुँच|जल्दी पहुंच|जल्दी वाली|सबसे जल्दी)/.test(text) && expecting === "choice") out.intent = "fastest";
  if (/(aap hi|aap chun|koi bhi|kuch bhi|jo theek|आप ही|आप चुन|कोई भी|कुछ भी|जो ठीक|any one|anyone|any)/.test(text) && expecting === "choice") out.intent = "anyone";
  if (/(\bbihar\b|बिहार)/.test(text) && !/patna|पटना|दरभंगा|मुजफ्फरपुर|बरौनी|darbhanga|muzaffarpur/.test(text)) out.region = "bihar";
  else if (/(\bup\b|u\.p|uttar pradesh|उत्तर प्रदेश|यूपी)/.test(text) && !/lucknow|लखनऊ|gorakhpur|गोरखपुर|varanasi|वाराणसी|बनारस|kanpur|कानपुर/.test(text)) out.region = "up";
  else if (/(bengal|बंगाल|বাংলা)/.test(text) && !/kolkata|कोलकाता|কলকাতা|howrah|हावड़ा/.test(text)) out.region = "bengal";
  else if (/(\bgaon\b|gaanv|\bghar\b|desh jaana|गांव|गाँव|घर जाना|घर जा|अपने घर|मुलुक)/.test(text)) out.region = "home";

  const rels: NonNullable<Parsed["relations"]> = [];
  for (const [re, rel, g, senior, child] of RELATIONS) if (re.test(text)) rels.push({ rel, gender: g, senior, child });
  if (rels.length) out.relations = rels;
  if (/(\bmain\b|\bmai\b|\bmujhe\b|\bhum\b|\bham\b|myself|\bme\b|\bi\b)/.test(text) || /(?:^|\s)(मैं|मै|मुझे|हम|हमें|हमको|हमलोग|हमनी|खुद)(?=\s|$)/.test(text)) out.self = true;

  if (has(text, ["insaan", "insan", "aadmi se baat", "agent", "human", "person", "operator", "इंसान", "मनुष्य", "किसी से बात", "মানুষ", "माणसाशी"])) return { intent: "human", source: "rules" };
  if (has(text, ["cancel", "radd", "रद्द", "कैंसल", "কেনসেল", "বাতিল", "रद्द", "ரத்து", "రద్దు", "ರದ್ದು", "રદ", "ਰੱਦ"])) out.intent = "cancel";
  else if (has(text, ["confirm hua", "confirm hai", "confirm", "confirmed", "is my ticket", "my ticket", "status", "pnr", "कन्फर्म", "स्टेटस", "কনফার্ম", "স্ট্যাটাস", "कन्फर्म", "உறுதி", "ஸ்டேட்டஸ்", "ఖరారు", "ಖಚಿತ", "કન્ફર્મ", "ਪੱਕੀ"])) out.intent = "status";
  else if (has(text, ["kahan hai", "kaha hai", "where is", "platform", "running", "late", "कहाँ है", "कहां है", "प्लेटफार्म", "কোথায়", "कुठे आहे", "எங்கே", "ఎక్కడ", "ಎಲ್ಲಿದೆ", "ક્યાં છે", "ਕਿੱਥੇ"])) out.intent = "where";
  else if (has(text, ["badal", "badlo", "change", "बदल", "বদল", "बदला", "மாற்ற", "మార్చ", "ಬದಲ", "બદલ", "ਬਦਲ"])) out.intent = "change";
  else if (has(text, ["aur", "dusra raasta", "doosra raasta", "another", "other option", "और", "দুসরা", "अजून", "வேறு", "వేరే", "ಬೇರೆ", "બીજો", "ਹੋਰ"]) && expecting === "alt") out.intent = "more";

  for (const [n, words] of ORDINALS) if (has(text, words)) { out.choice = n; if (out.intent === "unknown") out.intent = "choose"; }
  if (expecting === "choice" && !out.choice) { const n = text.match(/\b([1-3])\b/); if (n) { out.choice = +n[1]; out.intent = "choose"; } }

  // Passenger answers are never places: "Gaya Prasad" is a name, "male" is not Maula Ali.
  const places = expecting === "name" || expecting === "age" || expecting === "gender" ? [] : findPlaces(text);
  if (places.length) {
    const fromP = places.find((p) => p.from);
    const toP = places.find((p) => !p.from && p !== fromP);
    if (fromP) out.from = fromP.id;
    if (toP) out.to = toP.id;
    if (!fromP && places.length >= 2) { out.from = places[0].id; out.to = places[1].id; }
    if (expecting === "from" && !fromP && places.length === 1) { out.from = places[0].id; out.to = undefined; }
  }
  out.date = parseDate(text);

  const n = numberIn(text);
  const solo = /सिर्फ मैं|बस मैं|केवल मैं|मैं अकेल|अकेला|अकेले|just me|only me|\bakela\b|\bakele\b/.test(text);
  if (solo) out.pax = 1;
  // "हम दो लोग", "we are 2 people": a stated head count wins over counting the relations named.
  else if (n && PEOPLE.test(text)) out.pax = n;
  else if (rels.length && (expecting === "pax" || (out.self && /(aur|और|saath|साथ|with|and)/.test(text)))) {
    // "main, meri gharwali aur do bachche" = me + wife + 2 children
    const self = out.self || /(aur main|और मैं|main aur|मैं और)/.test(text) ? 1 : 0;
    out.pax = self + rels.length + (n && n > 1 ? n - 1 : 0);
  }
  else if (/\b(\w+)\s+of\s+us\b|\bwe(?:'re| are)\s+(\w+)\b/i.test(text) && ENUM[(text.match(/\b(\w+)\s+of\s+us\b|\bwe(?:'re| are)\s+(\w+)\b/i)!.slice(1).find(Boolean) ?? "").toLowerCase()]) {
    out.pax = ENUM[(text.match(/\b(\w+)\s+of\s+us\b|\bwe(?:'re| are)\s+(\w+)\b/i)!.slice(1).find(Boolean) ?? "").toLowerCase()];
  }
  else if (n && (PEOPLE.test(text) || expecting === "pax" || /\b(hum|ham)\b|हम|আমরা|आम्ही/.test(text))) out.pax = n;
  if (expecting === "age") { const a = ageIn(text); if (a) out.age = a; }
  if (expecting === "name") {
    // "Kamla Devi, 62, mahila": the name, age and gender can come in one breath.
    const d = text.match(/\b(\d{1,3})\b/);
    if (d && +d[1] > 0 && +d[1] < 110) out.age = +d[1];
    else for (const [n, list] of [...TENS].reverse()) if (list.some((w) => text.split(" ").includes(w))) { out.age = n; break; }
  }

  if (/wheel ?chair|व्हील ?चेयर|व्हीलचेयर|चल नहीं (पाते|पाती|सकते|सकती)|chal nahi (pate|pati|sakte|sakti)|হুইলচেয়ার|ਵ੍ਹੀਲਚੇਅਰ/i.test(text)) { out.assist = true; out.lower = true; }
  if (/divyang|दिव्यांग|viklang|विकलांग|handicap|disabled|disability|दिव्यांगजन|blind|visually impaired|दृष्टिहीन|नेत्रहीन|अंधे|अंधा|\bdeaf\b|অক্ষম|ਦਿਵਿਆਂਗ/i.test(text)) { out.divyang = true; out.lower = true; }
  if (has(text, ["neeche", "niche", "lower", "नीचे", "निचली", "नीचे वाली", "নিচে", "নিচের", "खालची", "खाली", "கீழ்", "కింద", "ಕೆಳಗಿನ", "ಕೆಳಗೆ", "નીચે", "ਹੇਠ", "ਥੱਲੇ"])) out.lower = true;

  if (has(text, ["3ac", "3 ac", "third ac", "thri ac", "three ac", "3a", "थर्ड एसी", "3 टियर", "थ्री एसी"])) out.cls = "3A";
  else if (has(text, ["2ac", "2 ac", "second ac", "two ac", "सेकंड एसी", "टू एसी"])) out.cls = "2A";
  else if (has(text, ["first ac", "1ac", "1 ac", "फर्स्ट एसी"])) out.cls = "1A";
  else if (has(text, ["second sitting", "2s", "sitting", "सेकंड सिटिंग", "सेकेंड सिटिंग", "सेकण्ड सिटिंग", "सिटिंग", "बैठने वाली", "बैठकर"])) out.cls = "2S";
  else if (has(text, ["chair car", "चेयर कार"])) out.cls = "CC";
  else if (has(text, ["sleeper", "slipar", "स्लीपर", "স্লিপার", "ஸ்லீப்பர்", "స్లీపర్", "ಸ್ಲೀಪರ್", "સ્લીપર", "ਸਲੀਪਰ"])) out.cls = "SL";
  else if (has(text, ["ac", "एसी", "এসি", "ஏசி", "ఏసీ", "ಎಸಿ", "એસી", "ਏਸੀ"])) out.cls = "3A";

  if (has(text, ["subah", "subha", "morning", "सुबह", "সকাল", "सकाळ", "காலை", "ఉదయం", "ಬೆಳಿಗ್ಗೆ", "સવાર", "ਸਵੇਰ"])) out.time = "morning";
  else if (has(text, ["dopahar", "dupahar", "afternoon", "दोपहर", "দুপুর", "दुपार", "மதியம்", "మధ్యాహ్నం", "ಮಧ್ಯಾಹ್ನ", "બપોર", "ਦੁਪਹਿਰ"])) out.time = "afternoon";
  else if (has(text, ["shaam", "sham", "evening", "शाम", "সন্ধ্যা", "संध्याकाळ", "மாலை", "సాయంత్రం", "ಸಂಜೆ", "સાંજ", "ਸ਼ਾਮ"])) out.time = "evening";
  else if (has(text, ["raat", "night", "रात", "রাত", "रात्री", "இரவு", "రాత్రి", "ರಾತ್ರಿ", "રાત", "ਰਾਤ"])) out.time = "night";
  if (has(text, ["koi bhi", "any", "kuch bhi", "कोई भी", "যেকোনো", "কোনো একটা", "कोणतीही", "எதுவும்", "ఏదైనా", "ಯಾವುದಾದರೂ", "કોઈપણ", "ਕੋਈ ਵੀ"])) { out.time = out.time ?? "any"; out.kind = "any"; }
  if (has(text, ["rajdhani", "राजधानी", "রাজধানী", "ராஜதானி", "రాజధాని", "ರಾಜಧಾನಿ", "રાજધાની", "ਰਾਜਧਾਨੀ", "duronto", "दुरंतो"])) out.kind = "rajdhani";
  else if (has(text, ["tez", "fast", "jaldi", "तेज़", "तेज", "जल्दी", "দ্রুত", "जलद", "வேகம்", "వేగ", "ವೇಗ", "ઝડપી", "ਤੇਜ਼", "vande bharat", "वंदे भारत"])) out.kind = "fast";

  if (rels.length === 1 && (expecting === "gender" || expecting === "age" || expecting === "name")) out.gender = rels[0].gender;
  if (expecting === "gender" || expecting === "age" || expecting === "name") {
    if (has(text, ["purush", "aadmi", "male", "man", "ladka", "पुरुष", "आदमी", "लड़का", "पुरूष", "পুরুষ", "ছেলে", "ஆண்", "పురుషుడు", "ಪುರುಷ", "પુરુષ", "ਮਰਦ", "ਮੁੰਡਾ", "ਆਦਮੀ", "मुलगा", "पुरूष", "છોકરો", "પુરૂષ", "అబ్బాయి", "ಗಂಡು", "ಹುಡುಗ", "ஆண்மகன்", "purus", "pursh"])) out.gender = "M";
    if (has(text, ["mahila", "aurat", "female", "woman", "ladki", "महिला", "औरत", "लड़की", "স্ত্রী", "মহিলা", "মেয়ে", "स्त्री", "பெண்", "స్త్రీ", "ಮಹಿಳೆ", "સ્ત્રી", "ਔਰਤ", "ਕੁੜੀ", "ਜਨਾਨੀ", "मुलगी", "છોકરી", "అమ్మాయి", "ಹೆಣ್ಣು", "ಹುಡುಗಿ", "ladies", "lady", "girl", "mahilaa", "stree"])) out.gender = "F";
  }

  if (expecting === "name" && !(rels.length && raw.trim().split(/\s+/).length <= 3 && !/naam|नाम/.test(text))) {
    const ageWords = TENS.flatMap(([, l]) => l).join("|");
    const cleaned = raw
      .replace(/\b\d{1,3}\b/g, " ")
      .replace(new RegExp(`(^|\\s)(${ageWords}|साल|वर्ष|उम्र|उमर|saal|sal|baras|years?|yrs?|old|age|male|female|purush|mahila|aurat|aadmi|ladka|ladki|पुरुष|पुरूष|महिला|औरत|आदमी|लड़का|लड़की|ਮਰਦ|ਔਰਤ|ਮੁੰਡਾ|ਕੁੜੀ|ਸਾਲ|পুরুষ|মহিলা|ছেলে|মেয়ে|বছর|मुलगा|मुलगी|स्त्री|ஆண்|பெண்|పురుషుడు|స్త్రీ|ಪುರುಷ|ಮಹಿಳೆ|પુરુષ|સ્ત્રી)(?=\\s|$|,)`, "gi"), " ")
      .split(/\s+/).filter((w) => !/^(mera|meri|uska|uski|unka|naam|name|is|hai|ji|जी|नाम|है|मेरा|मेरी|उसका|उसकी|उनका|উনার|নাম|আমার|my|his|her|the|of|मैं|में|का|की|के|हूं|हूँ|हैं|वह|वो|यह|ये|साथ|मेरे|main|hoon|hun|ka|ki|am|i|she|he|they|with|woh|wo|vo|yeh|ye|বয়স|সাথে|বয়েস|வயது|வயசு)$/i.test(w.replace(/[,।.]/g, ""))).join(" ")
      .replace(/[,।.]/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned) out.name = cleaned.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  if (has(text, NO) && !out.to && !out.date) out.intent = out.intent === "unknown" ? "no" : out.intent;
  else if (has(text, YES) && out.intent === "unknown") out.intent = "yes";
  if (expecting === "yesno" && /^\s*1\s*$/.test(text)) out.intent = "yes";
  if (expecting === "yesno" && /^\s*2\s*$/.test(text)) out.intent = "no";

  // Berth preference: lower, middle, upper, side lower, side upper, or "any".
  if (has(text, ["side lower", "साइड लोअर", "साइड वाली नीचे", "साइड नीचे"])) out.berth = "SL";
  else if (has(text, ["side upper", "साइड अपर", "साइड ऊपर"])) out.berth = "SU";
  else if (has(text, ["middle", "मिडिल", "बीच वाली", "बीच की", "बीच में", "बिच"])) out.berth = "MB";
  else if (has(text, ["upper", "अपर", "ऊपर", "उपर"])) out.berth = "UB";
  else if (has(text, ["lower", "लोअर", "नीचे", "निचली", "niche", "neeche"])) out.berth = "LB";
  else if (expecting === "berth" && has(text, ["any", "koi bhi", "कोई भी", "कोई भी चलेगी", "जो मिले", "जो भी मिल", "कुछ भी"])) out.berth = "any";
  if (out.berth === "LB") out.lower = true;
  if (out.berth && out.intent === "unknown") out.intent = "choose";
  // "Kashmir", "Shimla", "Goa": no station of their own. Offer the nearest ones instead of asking for "a station".
  const poi = nearbyFor(text);
  if (poi) { out.nearby = { label: lang === "en" ? (/[a-z]/i.test(poi.said) ? poi.said : poi.poi.en) : /[\u0900-\u097F]/.test(poi.said) ? poi.said : poi.poi.hi, ids: poi.poi.ids, slot: poi.slot }; if (poi.slot === "to") out.to = undefined; else out.from = undefined; }
  if (out.intent === "unknown" && out.nearby) out.intent = "book";
  if (out.intent === "unknown" && (out.to || out.from || out.date || out.pax || out.cls || out.time || out.lower || out.kind || out.region)) out.intent = "book";
  if (rels.some((r) => r.senior)) out.lower = true;
  return out;
}

// Places that sound alike or that people say loosely; used to offer "A or B?" instead of guessing.
export function stationChoicesFor(cityId: string): string[] {
  return CITIES.find((c) => c.id === cityId)?.stations ?? [];
}
