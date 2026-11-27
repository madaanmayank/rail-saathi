// English spellings of Indian names -> Devanagari, so Hindi callers hear and read "उत्तर संपर्क क्रांति", not "Uttar Sampark Kranti".
// Rule-based (ITRANS-like) with a dictionary for railway words and common names.

const WORDS: Record<string, string> = {
  express: "एक्सप्रेस", exp: "एक्सप्रेस", mail: "मेल", sf: "सुपरफास्ट", superfast: "सुपरफास्ट", rajdhani: "राजधानी", duronto: "दुरंतो",
  shatabdi: "शताब्दी", jan: "जन", garib: "गरीब", rath: "रथ", humsafar: "हमसफ़र", antyodaya: "अंत्योदय", special: "स्पेशल", weekly: "साप्ताहिक",
  passenger: "पैसेंजर", link: "लिंक", double: "डबल", decker: "डेकर", ac: "एसी", jn: "जंक्शन", junction: "जंक्शन", cantt: "कैंट", cant: "कैंट",
  terminal: "टर्मिनल", terminus: "टर्मिनस", central: "सेंट्रल", city: "सिटी", road: "रोड", town: "टाउन", new: "नई", old: "पुरानी", north: "नॉर्थ",
  south: "साउथ", east: "ईस्ट", west: "वेस्ट", delhi: "दिल्ली", newdelhi: "नई दिल्ली", mumbai: "मुंबई", howrah: "हावड़ा", kolkata: "कोलकाता",
  sampark: "संपर्क", kranti: "क्रांति", uttar: "उत्तर", sampoorna: "संपूर्ण", vikramshila: "विक्रमशिला", seemanchal: "सीमांचल", farakka: "फरक्का",
  magadh: "मगध", poorva: "पूर्वा", shramjeevi: "श्रमजीवी", vaishali: "वैशाली", lichchavi: "लिच्छवी", gorakhdham: "गोरखधाम", awadh: "अवध", assam: "असम",
  navyug: "नवयुग", dhauladhar: "धौलाधर", himachal: "हिमाचल", jammu: "जम्मू", tawi: "तवी", amritsar: "अमृतसर", sikkim: "सिक्किम", mahananda: "महानंदा",
  brahmaputra: "ब्रह्मपुत्र", guwahati: "गुवाहाटी", dibrugarh: "डिब्रूगढ़", lucknow: "लखनऊ", patna: "पटना", gorakhpur: "गोरखपुर", varanasi: "वाराणसी",
  kashi: "काशी", vishwanath: "विश्वनाथ", ganga: "गंगा", sagar: "सागर", kalka: "कालका", paschim: "पश्चिम", purva: "पूर्वा", bihar: "बिहार",
  rajendra: "राजेंद्र", nagar: "नगर", anand: "आनंद", vihar: "विहार", nizamuddin: "निज़ामुद्दीन", hazrat: "हज़रत", chandigarh: "चंडीगढ़",
  bhagalpur: "भागलपुर", jaynagar: "जयनगर", muzaffarpur: "मुज़फ़्फ़रपुर", darbhanga: "दरभंगा", golden: "गोल्डन", temple: "टेंपल", frontier: "फ्रंटियर",
  shaheed: "शहीद", pooja: "पूजा", jhelum: "झेलम", malwa: "मालवा", janata: "जनता", kerala: "केरल", karnataka: "कर्नाटक", tamil: "तमिल", nadu: "नाडु",
  telangana: "तेलंगाना", andhra: "आंध्र", pradesh: "प्रदेश", gujarat: "गुजरात", punjab: "पंजाब", haryana: "हरियाणा", rohtak: "रोहतक", ambala: "अंबाला",
  panipat: "पानीपत", jaipur: "जयपुर", indore: "इंदौर", bhopal: "भोपाल", kanpur: "कानपुर", agra: "आगरा", mathura: "मथुरा", pune: "पुणे", surat: "सूरत",
  bareilly: "बरेली", saryu: "सरयू", chhattisgarh: "छत्तीसगढ़", kurukshetra: "कुरुक्षेत्र", orissa: "ओडिशा", odisha: "ओडिशा", barmer: "बाड़मेर",
  karnavati: "कर्णावती", mahabodhi: "महाबोधि", kalindi: "कालिंदी", shan: "शान", yamuna: "यमुना", hisar: "हिसार", bathinda: "बठिंडा", firozpur: "फ़िरोज़पुर", haridwar: "हरिद्वार", dehradun: "देहरादून", ajmer: "अजमेर", jodhpur: "जोधपुर", udaipur: "उदयपुर", raipur: "रायपुर", ranchi: "रांची",
  pathankot: "पठानकोट", siliguri: "सिलीगुड़ी", jalpaiguri: "जलपाईगुड़ी", madgaon: "मडगांव", vasco: "वास्को", gama: "गामा", da: "द", coimbatore: "कोयंबटूर", ernakulam: "एर्नाकुलम", bhubaneswar: "भुवनेश्वर", gaya: "गया", dhanbad: "धनबाद", jamshedpur: "जमशेदपुर", allahabad: "इलाहाबाद", prayagraj: "प्रयागराज", meerut: "मेरठ", moradabad: "मुरादाबाद", saharanpur: "सहारनपुर",
};

const CONS: [string, string][] = [
  ["chh", "छ"], ["kh", "ख"], ["gh", "घ"], ["ch", "च"], ["jh", "झ"], ["th", "थ"], ["dh", "ध"], ["ph", "फ"], ["bh", "भ"], ["sh", "श"],
  ["k", "क"], ["g", "ग"], ["c", "क"], ["j", "ज"], ["t", "त"], ["d", "द"], ["n", "न"], ["p", "प"], ["b", "ब"], ["m", "म"], ["y", "य"], ["r", "र"],
  ["l", "ल"], ["v", "व"], ["w", "व"], ["s", "स"], ["h", "ह"], ["f", "फ़"], ["z", "ज़"], ["q", "क"], ["x", "क्स"],
];
// [roman, independent vowel, matra]
const VOW: [string, string, string][] = [
  ["aa", "आ", "ा"], ["ai", "ऐ", "ै"], ["au", "औ", "ौ"], ["ee", "ई", "ी"], ["ii", "ई", "ी"], ["oo", "ऊ", "ू"], ["uu", "ऊ", "ू"], ["ou", "औ", "ौ"],
  ["a", "अ", ""], ["e", "ए", "े"], ["i", "इ", "ि"], ["o", "ओ", "ो"], ["u", "उ", "ु"],
];

function word(w: string): string {
  let lw = w.toLowerCase();
  if (WORDS[lw]) return WORDS[lw];
  lw = lw.replace(/garh/g, "\u0001").replace(/ksh/g, "\u0002");
  let out = "";
  let i = 0;
  let afterCons = false;
  let afterVowel = false;
  while (i < lw.length) {
    if (lw[i] === "\u0001" || lw[i] === "\u0002") {
      const piece = lw[i] === "\u0001" ? "गढ़" : "क्ष";
      out += afterCons ? "्" + piece : piece;
      i += 1; afterCons = lw[i - 1] === "\u0002"; afterVowel = false;
      continue;
    }
    const c = CONS.find(([r]) => lw.startsWith(r, i));
    if (c) {
      const next = lw.slice(i + c[0].length);
      const nextIsCons = !!next && !/^[aeiou]/.test(next) && /^[a-z\u0001\u0002]/.test(next);
      // n or m before another consonant after a vowel is a nasal: कालिंदी, संपर्क
      if ((c[0] === "n" || (c[0] === "m" && /^[bpm]/.test(next))) && afterVowel && nextIsCons && !next.startsWith("h")) {
        out += "ं"; i += 1; afterCons = false; afterVowel = false; continue;
      }
      if (afterCons) out += "्"; // cluster: त्त, क्र, स्त
      out += c[1];
      i += c[0].length;
      afterCons = true; afterVowel = false;
      continue;
    }
    const v = VOW.find(([r]) => lw.startsWith(r, i));
    if (v) {
      const isLast = i + v[0].length >= lw.length;
      let matra = v[2];
      if (isLast && v[0] === "a") matra = "ा";
      if (isLast && v[0] === "i") matra = "ी";
      if (isLast && v[0] === "u") matra = "ू";
      out += afterCons ? matra : v[1];
      i += v[0].length;
      afterCons = false; afterVowel = true;
      continue;
    }
    out += lw[i];
    i++;
    afterCons = false; afterVowel = false;
  }
  return out;
}

export function toDevanagari(text: string): string {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2") // NewDelhi -> New Delhi
    .split(/(\s+|-|\/)/)
    .map((tok) => (/^[A-Za-z]+$/.test(tok) ? word(tok) : tok === "-" || tok === "/" ? " " : tok))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
