export type Lang = "hi" | "bho" | "en" | "bn" | "mr" | "ta" | "te" | "kn" | "gu" | "pa";

export const LANGS: Record<Lang, { name: string; native: string; bcp: string; script: RegExp | null; fallback: Lang }> = {
  hi: { name: "Hindi", native: "हिंदी", bcp: "hi-IN", script: /[ऀ-ॿ]/, fallback: "en" },
  bho: { name: "Bhojpuri", native: "भोजपुरी", bcp: "hi-IN", script: /[ऀ-ॿ]/, fallback: "hi" },
  en: { name: "English", native: "English", bcp: "en-IN", script: null, fallback: "hi" },
  bn: { name: "Bengali", native: "বাংলা", bcp: "bn-IN", script: /[ঀ-৿]/, fallback: "en" },
  mr: { name: "Marathi", native: "मराठी", bcp: "mr-IN", script: /[ऀ-ॿ]/, fallback: "hi" },
  ta: { name: "Tamil", native: "தமிழ்", bcp: "ta-IN", script: /[஀-௿]/, fallback: "en" },
  te: { name: "Telugu", native: "తెలుగు", bcp: "te-IN", script: /[ఀ-౿]/, fallback: "en" },
  kn: { name: "Kannada", native: "ಕನ್ನಡ", bcp: "kn-IN", script: /[ಀ-೿]/, fallback: "en" },
  gu: { name: "Gujarati", native: "ગુજરાતી", bcp: "gu-IN", script: /[઀-૿]/, fallback: "hi" },
  pa: { name: "Punjabi", native: "ਪੰਜਾਬੀ", bcp: "pa-IN", script: /[਀-੿]/, fallback: "hi" },
};

// Words people use to switch language by saying its name, in any script.
const LANG_WORDS: [Lang, RegExp][] = [
  ["bn", /bangla|bengali|বাংলা|बांग्ला|बंगाली/i],
  ["ta", /tamil|தமிழ்|तमिल/i],
  ["te", /telugu|తెలుగు|तेलुगु/i],
  ["kn", /kannada|ಕನ್ನಡ|कन्नड़|कन्नड/i],
  ["gu", /gujarati|ગુજરાતી|गुजराती/i],
  ["pa", /punjabi|ਪੰਜਾਬੀ|पंजाबी/i],
  ["mr", /marathi|मराठी/i],
  ["bho", /bhojpuri|भोजपुरी/i],
  ["en", /\benglish\b|इंग्लिश|अंग्रेज़ी|अंग्रेजी/i],
  ["hi", /\bhindi\b|हिंदी|हिन्दी/i],
];

export function namedLanguage(text: string): Lang | null {
  if (!/(mein|me|में|bolo|boliye|baat|speak|talk|in |ಲ್ಲಿ|ல்|లో|তে|માં|ਵਿੱਚ|मध्ये)/i.test(text) && text.trim().split(/\s+/).length > 2) return null;
  for (const [l, re] of LANG_WORDS) if (re.test(text)) return l;
  return null;
}

const MARATHI = /(आहे|आहेत|जायचे|जायचंय|पाहिजे|किती|कुठे|आम्ही|उद्या|(^|\s)(मला|नाही|हो)(\s|$))/;
// Punjabi often reaches us in Devanagari or Latin letters: a Hindi speech recogniser writes "ਸਾਨੂੰ ਜਾਣਾ ਹੈ" as "सानूं जाणा है",
// and people type "saanu jaana ae". These words are Punjabi, not Hindi.
const PUNJABI_DEV = /(सानूं|सानु|तुसीं|तुसी|असीं|जाणा|जाणे|कित्थे|किथे|किद्दां|कीवें|हैगा|हैगी|हैगे|साडी|साडा|साडे|तुहाडी|तुहाडा|मैनूं|मैनू|ओदा|ओदी|नईं|हुण|किन्ने|किन्नी|दस्सो)/;
const PUNJABI_LAT = /\b(saanu|sanu|tusi|tussi|asi|assi|jaana ae|jana ae|kithe|kitthe|kiddan|kidda|haiga|haigi|saadi|sadi|saada|tuhadi|tuhada|mainu|menu|hun|kinne|kinni|dasso|ae ji|sat sri akal|ji ae)\b/i;
// The same for the other languages: Gujarati or Bengali written in Hindi letters, and every language typed in Roman.
const GUJARATI_DEV = /(मारे|मने|अमारे|जवुं|जवानुं|जावुं|छे\b|केटला|क्यां|काले|आवती काले)/;
const BENGALI_DEV = /(आमि|आमरा|जाबो|जाब\b|कोथाय|कोलकाता थेके|थेके|आछे|कत\b|टिकिट)/;
const ROMAN: [Lang, RegExp][] = [
  ["bn", /\b(ami|amra|jabo|jaabo|kothay|theke|achhe|ache|koto|kal jabo|dujon|tinjon)\b/i],
  ["mr", /\b(mala|amhi|aamhi|jaycha|jaychay|jayche|ahe|aahe|udya|kuthe|kiti|pahije|nahi ka)\b/i],
  ["gu", /\b(mare|mane|amare|javu|javanu|che|chhe|ketla|kya|kale|aavti)\b/i],
  ["ta", /\b(naan|naanga|naangal|ponum|poganum|venum|vendum|enga|eppo|irukku|illa|nalaiku|naalai)\b/i],
  ["te", /\b(nenu|memu|vellali|vellalli|kavali|ekkada|eppudu|undi|ledu|repu|ninchi)\b/i],
  ["kn", /\b(naanu|naavu|hogbeku|hogabeku|beku|elli|yaavaga|ide|illa|naale|inda)\b/i],
  ["bho", /\b(hamni|hamnike|jaye ke|jaaye ke|ba\b|bani|baani|rauaa|raua|ka ho)\b/i],
];
const BHOJPURI = /(बा\b|बानी|हवे|जाए के|जाये के|हमनी|रउआ|का हो|बाड़ी|बाड़े|जाइब|चाहीं)/;
const HINGLISH = /\b(jaana|jana|hai|hain|kal|parso|log|mujhe|humein|chahiye|nahi|haan|ji|kahan|se|tak|wali|waala|neeche|upar|ki|ka|ke|koi|bhi|chalegi|chalega|karo|kya|hua|mera|meri|raat|subah|dopahar|shaam|doosri|pehli|teesri|theek|wala)\b/i;

const ENGLISH_WORDS = /\b(the|is|are|to|from|want|go|going|i|we|my|me|on|for|of|and|you|please|ticket|book|what|how|can|would|like|travel|need|yes|no|two|three|four|people|tomorrow|today)\b/g;

// Detect language from what the user actually said (script first, then word clues).
export function detectLanguage(text: string, current: Lang): Lang {
  const t = text.trim();
  if (!t) return current;
  for (const l of ["bn", "ta", "te", "kn", "gu", "pa"] as Lang[]) if (LANGS[l].script!.test(t)) return l;
  if (LANGS.hi.script!.test(t)) {
    if (PUNJABI_DEV.test(t)) return "pa";
    if (GUJARATI_DEV.test(t)) return "gu";
    if (BENGALI_DEV.test(t)) return "bn";
    if (MARATHI.test(t)) return "mr";
    if (BHOJPURI.test(t)) return "bho";
    return current === "mr" || current === "bho" ? current : "hi";
  }
  if (PUNJABI_LAT.test(t)) return "pa";
  // Two or more words of one language in Roman letters: that language (one word alone is too easy to mistake).
  for (const [l, re] of ROMAN) { const n = (t.match(new RegExp(re.source, "gi")) ?? []).length; if (n >= 2) return l; }
  // Latin script: Hinglish keeps Hindi replies, plain English switches to English.
  if (HINGLISH.test(t)) return current === "en" ? "hi" : current;
  // Romanised Punjabi, Bengali and the rest also arrive in Latin letters: only call it English when it clearly is.
  const english = (t.toLowerCase().match(ENGLISH_WORDS) ?? []).length;
  if (/[a-z]/i.test(t) && t.split(/\s+/).length >= 3 && english >= 2) return "en";
  return current;
}

// Mock map from mobile number prefix to home region and language (demo only).
// Real numbering series map to the telecom circle that first issued the number, and people port numbers,
// so this is only a first guess. The product switches as soon as the caller speaks.
export const PREFIX_REGION: { prefix: string; region: string; lang: Lang }[] = [
  { prefix: "9835", region: "Bihar", lang: "hi" },
  { prefix: "9934", region: "Bihar", lang: "bho" },
  { prefix: "9810", region: "Delhi", lang: "hi" },
  { prefix: "9830", region: "Kolkata", lang: "bn" },
  { prefix: "9840", region: "Chennai", lang: "ta" },
  { prefix: "9820", region: "Mumbai", lang: "mr" },
  { prefix: "9845", region: "Karnataka", lang: "kn" },
  { prefix: "9848", region: "Telangana and Andhra", lang: "te" },
  { prefix: "9825", region: "Gujarat", lang: "gu" },
  { prefix: "9814", region: "Punjab", lang: "pa" },
  { prefix: "9415", region: "Uttar Pradesh East", lang: "hi" },
];

export function regionFor(phone: string): { region: string; lang: Lang } {
  const digits = phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  const hit = PREFIX_REGION.find((p) => digits.startsWith(p.prefix));
  return hit ? { region: hit.region, lang: hit.lang } : { region: "India", lang: "hi" };
}
