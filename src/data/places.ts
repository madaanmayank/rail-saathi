// Spoken names for each station and city, in the scripts people actually use.
// Station codes and coordinates come from the timetable snapshot; aliases are ours.

export interface City {
  id: string;
  name: Record<"en" | "hi", string>;
  stations: string[]; // nearest first is not implied; main station first
  aliases: string[];
}

export const CITIES: City[] = [
  { id: "delhi", name: { en: "Delhi", hi: "दिल्ली" }, stations: ["NDLS", "ANVT", "DLI", "NZM"],
    aliases: ["delhi", "dilli", "new delhi", "nai dilli", "दिल्ली", "दिल्‍ली", "नई दिल्ली", "দিল্লি", "दिल्ली", "டெல்லி", "దిల్లీ", "ఢిల్లీ", "ದೆಹಲಿ", "દિલ્હી", "ਦਿੱਲੀ"] },
  { id: "patna", name: { en: "Patna", hi: "पटना" }, stations: ["PNBE", "RJPB", "DNR", "PNC"],
    aliases: ["patna", "पटना", "পাটনা", "पाटणा", "பாட்னா", "పాట్నా", "ಪಾಟ್ನಾ", "પટના", "ਪਟਨਾ"] },
  { id: "lucknow", name: { en: "Lucknow", hi: "लखनऊ" }, stations: ["LKO", "LJN"],
    aliases: ["lucknow", "lakhnau", "lakhnow", "लखनऊ", "লখনউ", "लखनौ", "லக்னோ", "లక్నో", "ಲಕ್ನೋ", "લખનઉ", "ਲਖਨਊ"] },
  { id: "varanasi", name: { en: "Varanasi", hi: "वाराणसी" }, stations: ["BSB", "MGS"],
    aliases: ["varanasi", "banaras", "benaras", "kashi", "वाराणसी", "बनारस", "বারাণসী", "வாரணாசி", "వారణాసి", "ವಾರಣಾಸಿ", "વારાણસી", "ਵਾਰਾਣਸੀ"] },
  { id: "gorakhpur", name: { en: "Gorakhpur", hi: "गोरखपुर" }, stations: ["GKP"],
    aliases: ["gorakhpur", "गोरखपुर", "গোরখপুর", "கோரக்பூர்", "గోరఖ్‌పూర్", "ಗೋರಖ್‌ಪುರ", "ગોરખપુર", "ਗੋਰਖਪੁਰ"] },
  { id: "kanpur", name: { en: "Kanpur", hi: "कानपुर" }, stations: ["CNB"],
    aliases: ["kanpur", "कानपुर", "কানপুর", "கான்பூர்", "కాన్పూర్", "ಕಾನ್ಪುರ", "કાનપુર", "ਕਾਨਪੁਰ"] },
  { id: "prayagraj", name: { en: "Prayagraj", hi: "प्रयागराज" }, stations: ["ALD"],
    aliases: ["prayagraj", "allahabad", "ilahabad", "प्रयागराज", "इलाहाबाद", "প্রয়াগরাজ", "பிரயாக்ராஜ்", "ప్రయాగ్‌రాజ్", "ಪ್ರಯಾಗ್‌ರಾಜ್", "પ્રયાગરાજ", "ਪ੍ਰਯਾਗਰਾਜ"] },
  { id: "darbhanga", name: { en: "Darbhanga", hi: "दरभंगा" }, stations: ["DBG"],
    aliases: ["darbhanga", "दरभंगा", "দ্বারভাঙ্গা", "দরভাঙ্গা"] },
  { id: "muzaffarpur", name: { en: "Muzaffarpur", hi: "मुजफ्फरपुर" }, stations: ["MFP"],
    aliases: ["muzaffarpur", "mujaffarpur", "मुजफ्फरपुर", "मुज़फ़्फ़रपुर", "মুজফফরপুর"] },
  { id: "barauni", name: { en: "Barauni", hi: "बरौनी" }, stations: ["BJU"], aliases: ["barauni", "बरौनी", "বারাউনি"] },
  { id: "kolkata", name: { en: "Kolkata", hi: "कोलकाता" }, stations: ["HWH", "SDAH"],
    aliases: ["kolkata", "calcutta", "kalkatta", "howrah", "haora", "sealdah", "कोलकाता", "कलकत्ता", "हावड़ा", "কলকাতা", "হাওড়া", "শিয়ালদহ", "कोलकाता", "கொல்கத்தா", "కోల్‌కతా", "ಕೋಲ್ಕತ್ತಾ", "કોલકાતા", "ਕੋਲਕਾਤਾ"] },
  { id: "mumbai", name: { en: "Mumbai", hi: "मुंबई" }, stations: ["CSTM", "LTT"],
    aliases: ["mumbai", "bombay", "bambai", "मुंबई", "बंबई", "মুম্বাই", "मुंबई", "மும்பை", "ముంబై", "ಮುಂಬೈ", "મુંબઈ", "ਮੁੰਬਈ"] },
  { id: "chennai", name: { en: "Chennai", hi: "चेन्नई" }, stations: ["MAS"],
    aliases: ["chennai", "madras", "चेन्नई", "চেন্নাই", "சென்னை", "చెన్నై", "ಚೆನ್ನೈ", "ચેન્નઈ", "ਚੇਨਈ"] },
  { id: "bengaluru", name: { en: "Bengaluru", hi: "बेंगलुरु" }, stations: ["SBC"],
    aliases: ["bangalore", "bengaluru", "banglore", "बेंगलुरु", "बैंगलोर", "বেঙ্গালুরু", "பெங்களூரு", "బెంగళూరు", "ಬೆಂಗಳೂರು", "બેંગલુરુ", "ਬੈਂਗਲੁਰੂ"] },
  { id: "hyderabad", name: { en: "Hyderabad", hi: "हैदराबाद" }, stations: ["SC"],
    aliases: ["hyderabad", "secunderabad", "हैदराबाद", "সেকেন্দ্রাবাদ", "হায়দ্রাবাদ", "ஹைதராபாத்", "హైదరాబాద్", "సికింద్రాబాద్", "ಹೈದರಾಬಾದ್", "હૈદરાબાદ", "ਹੈਦਰਾਬਾਦ"] },
  { id: "ahmedabad", name: { en: "Ahmedabad", hi: "अहमदाबाद" }, stations: ["ADI"],
    aliases: ["ahmedabad", "amdavad", "अहमदाबाद", "আহমেদাবাদ", "அகமதாபாத்", "అహ్మదాబాద్", "ಅಹಮದಾಬಾದ್", "અમદાવાદ", "ਅਹਿਮਦਾਬਾਦ"] },
  { id: "guwahati", name: { en: "Guwahati", hi: "गुवाहाटी" }, stations: ["GHY"], aliases: ["guwahati", "gauhati", "गुवाहाटी", "গুয়াহাটি"] },
  { id: "amritsar", name: { en: "Amritsar", hi: "अमृतसर" }, stations: ["ASR"], aliases: ["amritsar", "अमृतसर", "ਅੰਮ੍ਰਿਤਸਰ", "অমৃতসর"] },
  { id: "bhopal", name: { en: "Bhopal", hi: "भोपाल" }, stations: ["BPL"], aliases: ["bhopal", "भोपाल", "ভোপাল"] },
  { id: "jaipur", name: { en: "Jaipur", hi: "जयपुर" }, stations: ["JP"], aliases: ["jaipur", "जयपुर", "জয়পুর", "જયપુર"] },
];

// Station-level names, used when the user names a specific station.
export const STATION_NAMES: Record<string, { en: string; hi: string; aliases: string[] }> = {
  NDLS: { en: "New Delhi", hi: "नई दिल्ली", aliases: ["new delhi station", "nai dilli station", "नई दिल्ली स्टेशन"] },
  ANVT: { en: "Anand Vihar", hi: "आनंद विहार", aliases: ["anand vihar", "आनंद विहार"] },
  DLI: { en: "Old Delhi", hi: "पुरानी दिल्ली", aliases: ["old delhi", "purani dilli", "पुरानी दिल्ली"] },
  NZM: { en: "Hazrat Nizamuddin", hi: "हज़रत निज़ामुद्दीन", aliases: ["nizamuddin", "निज़ामुद्दीन", "निजामुद्दीन"] },
  PNBE: { en: "Patna Junction", hi: "पटना जंक्शन", aliases: ["patna junction", "patna jn", "पटना जंक्शन"] },
  RJPB: { en: "Rajendra Nagar", hi: "राजेंद्र नगर", aliases: ["rajendra nagar", "राजेंद्र नगर", "राजेन्द्र नगर"] },
  DNR: { en: "Danapur", hi: "दानापुर", aliases: ["danapur", "दानापुर"] },
  PNC: { en: "Patna Saheb", hi: "पटना साहिब", aliases: ["patna saheb", "patna sahib", "पटना साहिब", "पटना साहेब"] },
  LKO: { en: "Lucknow Charbagh", hi: "लखनऊ चारबाग", aliases: ["charbagh", "चारबाग"] },
  LJN: { en: "Lucknow Junction", hi: "लखनऊ जंक्शन", aliases: ["lucknow junction", "लखनऊ जंक्शन"] },
  BSB: { en: "Varanasi Junction", hi: "वाराणसी जंक्शन", aliases: ["varanasi junction", "cantt", "कैंट"] },
  MGS: { en: "Pt. DD Upadhyaya Jn", hi: "पं. दीनदयाल उपाध्याय जं.", aliases: ["mughalsarai", "mughal sarai", "ddu", "मुगलसराय", "दीनदयाल"] },
  GKP: { en: "Gorakhpur", hi: "गोरखपुर", aliases: [] },
  CNB: { en: "Kanpur Central", hi: "कानपुर सेंट्रल", aliases: [] },
  ALD: { en: "Prayagraj Junction", hi: "प्रयागराज जंक्शन", aliases: [] },
  HWH: { en: "Howrah", hi: "हावड़ा", aliases: ["howrah", "हावड़ा", "হাওড়া"] },
  SDAH: { en: "Sealdah", hi: "सियालदह", aliases: ["sealdah", "सियालदह", "শিয়ালদহ"] },
  CSTM: { en: "Mumbai CSMT", hi: "मुंबई सीएसएमटी", aliases: ["cst", "csmt", "vt", "छत्रपति शिवाजी"] },
  LTT: { en: "Lokmanya Tilak Terminus", hi: "लोकमान्य तिलक टर्मिनस", aliases: ["ltt", "kurla", "कुर्ला", "लोकमान्य तिलक"] },
  MAS: { en: "Chennai Central", hi: "चेन्नई सेंट्रल", aliases: [] },
  SBC: { en: "KSR Bengaluru", hi: "बेंगलुरु", aliases: ["majestic"] },
  SC: { en: "Secunderabad", hi: "सिकंदराबाद", aliases: ["secunderabad", "सिकंदराबाद"] },
  ADI: { en: "Ahmedabad", hi: "अहमदाबाद", aliases: [] },
  GHY: { en: "Guwahati", hi: "गुवाहाटी", aliases: [] },
  ASR: { en: "Amritsar", hi: "अमृतसर", aliases: [] },
  BPL: { en: "Bhopal", hi: "भोपाल", aliases: [] },
  JP: { en: "Jaipur", hi: "जयपुर", aliases: [] },
  DBG: { en: "Darbhanga", hi: "दरभंगा", aliases: [] },
  MFP: { en: "Muzaffarpur", hi: "मुजफ्फरपुर", aliases: [] },
  BJU: { en: "Barauni", hi: "बरौनी", aliases: [] },
};

export function cityOf(code: string): City | undefined {
  return CITIES.find((c) => c.stations.includes(code));
}

export function stationLabel(code: string, lang: string): string {
  const s = STATION_NAMES[code];
  if (!s) return code;
  return lang === "en" ? s.en : s.hi === "" ? s.en : lang === "hi" || lang === "bho" ? s.hi : s.en;
}

export function cityLabel(id: string, lang: string): string {
  const c = CITIES.find((x) => x.id === id);
  if (!c) return id;
  return lang === "hi" || lang === "bho" || lang === "mr" ? c.name.hi : c.name.en;
}
