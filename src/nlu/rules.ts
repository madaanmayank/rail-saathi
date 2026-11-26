// Rule-based understanding for Hindi, Hinglish, Bhojpuri, English and 7 more Indian languages.
// Works with no API key. When an LLM key is set, /api/nlu is tried first and this is the fallback.
import { CITIES, STATION_NAMES } from "@/data/places";
import { FESTIVALS, addDays, iso, today } from "@/data/calendar";
import type { ClassCode, TimeOfDay, TrainKind } from "@/engine/rail";
import { namedLanguage, type Lang } from "@/lang/languages";

export type Intent =
  | "book" | "yes" | "no" | "choose" | "status" | "cancel" | "where" | "human" | "change" | "repeat" | "more" | "lang" | "unknown";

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
  [1, ["ek", "one", "एक", "akela", "akele", "alone", "অকেলা", "এক", "একা", "ஒன்று", "ஒரு", "ఒకటి", "ఒక", "ಒಂದು", "એક", "ਇੱਕ", "ਇਕ"]],
  [2, ["do", "two", "दो", "दोन", "দুই", "দু", "இரண்டு", "రెండు", "ಎರಡು", "બે", "ਦੋ", "dono", "दोनों"]],
  [3, ["teen", "tin", "three", "तीन", "তিন", "மூன்று", "మూడు", "ಮೂರು", "ત્રણ", "ਤਿੰਨ"]],
  [4, ["char", "chaar", "four", "चार", "চার", "நான்கு", "నాలుగు", "ನಾಲ್ಕು", "ચાર", "ਚਾਰ"]],
  [5, ["paanch", "panch", "five", "पांच", "पाँच", "पाच", "পাঁচ", "ஐந்து", "ఐదు", "ಐದು", "પાંચ", "ਪੰਜ"]],
  [6, ["chhe", "chhah", "six", "छह", "छः", "सहा", "ছয়", "ஆறு", "ఆరు", "ಆರು", "છ", "ਛੇ"]],
];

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

function parseDate(text: string): string | undefined {
  const t0 = today();
  const before = has(text, ["pehle", "pahle", "before", "पहले", "पहिले", "আগে", "आधी", "முன்", "முன்பு", "ముందు", "ಮುನ್ನ", "ಮೊದಲು", "પહેલાં", "ਪਹਿਲਾਂ"]);
  const after = has(text, ["baad", "after", "बाद", "পরে", "नंतर", "பிறகு", "తర్వాత", "ನಂತರ", "પછી", "ਬਾਅਦ"]);
  for (const f of FESTIVALS) {
    if (f.aliases.some((a) => text.includes(a.toLowerCase()))) {
      const d = new Date(f.date + "T00:00:00");
      return iso(addDays(d, before ? -3 : after ? 2 : 0));
    }
  }
  const m = text.match(/\b(\d{1,2})\s*(?:tarikh|तारीख|তারিখ|तारखेला|ஆம் தேதி|వ తేదీ|ನೇ ತಾರೀಖು|તારીખ|ਤਾਰੀਖ)?\s*([^\s\d]+)?/);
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

  if (has(text, ["insaan", "insan", "aadmi se baat", "agent", "human", "person", "operator", "इंसान", "मनुष्य", "किसी से बात", "মানুষ", "माणसाशी"])) return { intent: "human", source: "rules" };
  if (has(text, ["phir se bolo", "dobara", "repeat", "again", "दोबारा", "फिर से", "आবার বলুন", "पुन्हा", "மீண்டும்", "మళ్ళీ", "ಮತ್ತೆ", "ફરી", "ਦੁਬਾਰਾ"]) && text.split(" ").length <= 4) return { intent: "repeat", source: "rules" };
  if (has(text, ["cancel", "radd", "रद्द", "कैंसल", "কেনসেল", "বাতিল", "रद्द", "ரத்து", "రద్దు", "ರದ್ದು", "રદ", "ਰੱਦ"])) out.intent = "cancel";
  else if (has(text, ["confirm hua", "confirm hai", "confirm", "status", "pnr", "कन्फर्म", "स्टेटस", "কনফার্ম", "স্ট্যাটাস", "कन्फर्म", "உறுதி", "ஸ்டேட்டஸ்", "ఖరారు", "ಖಚಿತ", "કન્ફર્મ", "ਪੱਕੀ"])) out.intent = "status";
  else if (has(text, ["kahan hai", "kaha hai", "where is", "platform", "running", "late", "कहाँ है", "कहां है", "प्लेटफार्म", "কোথায়", "कुठे आहे", "எங்கே", "ఎక్కడ", "ಎಲ್ಲಿದೆ", "ક્યાં છે", "ਕਿੱਥੇ"])) out.intent = "where";
  else if (has(text, ["badal", "badlo", "change", "बदल", "বদল", "बदला", "மாற்ற", "మార్చ", "ಬದಲ", "બદલ", "ਬਦਲ"])) out.intent = "change";
  else if (has(text, ["aur", "dusra raasta", "doosra raasta", "another", "other option", "और", "দুসরা", "अजून", "வேறு", "వేరే", "ಬೇರೆ", "બીજો", "ਹੋਰ"]) && expecting === "alt") out.intent = "more";

  for (const [n, words] of ORDINALS) if (has(text, words)) { out.choice = n; if (out.intent === "unknown") out.intent = "choose"; }
  if (expecting === "choice" && !out.choice) { const n = text.match(/^\s*(\d)\s*$/); if (n) { out.choice = +n[1]; out.intent = "choose"; } }

  const places = findPlaces(text);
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
  if (n && (PEOPLE.test(text) || expecting === "pax" || /\b(hum|ham)\b|हम|আমরা|आम्ही/.test(text))) out.pax = n;
  if (expecting === "age" && n) out.age = n;
  if (expecting === "age") { const a = text.match(/\b(\d{1,3})\b/); if (a) out.age = +a[1]; }

  if (has(text, ["neeche", "niche", "lower", "नीचे", "निचली", "नीचे वाली", "নিচে", "নিচের", "खालची", "खाली", "கீழ்", "కింద", "ಕೆಳಗಿನ", "ಕೆಳಗೆ", "નીચે", "ਹੇਠ", "ਥੱਲੇ"])) out.lower = true;

  if (has(text, ["3ac", "3 ac", "third ac", "thri ac", "three ac", "3a", "थर्ड एसी", "3 टियर", "थ्री एसी"])) out.cls = "3A";
  else if (has(text, ["2ac", "2 ac", "second ac", "two ac", "सेकंड एसी", "टू एसी"])) out.cls = "2A";
  else if (has(text, ["first ac", "1ac", "1 ac", "फर्स्ट एसी"])) out.cls = "1A";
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

  if (expecting === "gender" || expecting === "age") {
    if (has(text, ["purush", "aadmi", "male", "man", "ladka", "पुरुष", "आदमी", "लड़का", "पुरूष", "পুরুষ", "ছেলে", "ஆண்", "పురుషుడు", "ಪುರುಷ", "પુરુષ", "ਮਰਦ"])) out.gender = "M";
    if (has(text, ["mahila", "aurat", "female", "woman", "ladki", "महिला", "औरत", "लड़की", "স্ত্রী", "মহিলা", "মেয়ে", "स्त्री", "பெண்", "స్త్రీ", "ಮಹಿಳೆ", "સ્ત્રી", "ਔਰਤ"])) out.gender = "F";
  }

  if (expecting === "name") {
    const cleaned = raw.replace(/(mera|meri|uska|uski|unka|naam|name|is|hai|ji|जी|नाम|है|मेरा|उसका|উনার|নাম|আমার|my|his|her)/gi, " ").replace(/\s+/g, " ").trim();
    if (cleaned) out.name = cleaned.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  if (has(text, NO) && !out.to && !out.date) out.intent = out.intent === "unknown" ? "no" : out.intent;
  else if (has(text, YES) && out.intent === "unknown") out.intent = "yes";
  if (expecting === "yesno" && /^\s*1\s*$/.test(text)) out.intent = "yes";
  if (expecting === "yesno" && /^\s*2\s*$/.test(text)) out.intent = "no";

  if (out.intent === "unknown" && (out.to || out.from || out.date || out.pax || out.cls || out.time || out.lower || out.kind)) out.intent = "book";
  return out;
}

// Places that sound alike or that people say loosely; used to offer "A or B?" instead of guessing.
export function stationChoicesFor(cityId: string): string[] {
  return CITIES.find((c) => c.id === cityId)?.stations ?? [];
}
