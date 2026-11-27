// Places people want to go that have no railway station of their own: hill towns, regions, pilgrimages.
// Each maps to the nearest railheads, best first. The caller is offered those instead of being asked for "a station".
export interface Poi { key: string; en: string; hi: string; ids: string[]; aliases: RegExp }

const R = (s: string) => new RegExp(s, "i");

export const POIS: Poi[] = [
  { key: "kashmir", en: "Kashmir", hi: "कश्मीर", ids: ["JAT", "PTKC"], aliases: R("kashmir|srinagar|pahalgam|gulmarg|sonmarg|amarnath|कश्मीर|श्रीनगर|पहलगाम|गुलमर्ग|सोनमर्ग|अमरनाथ") },
  { key: "vaishno", en: "Vaishno Devi", hi: "वैष्णो देवी", ids: ["JAT"], aliases: R("vaishno|katra|वैष्णो|वैष्णव देवी|कटरा") },
  { key: "ladakh", en: "Ladakh", hi: "लद्दाख", ids: ["JAT", "PTKC"], aliases: R("ladakh|\\bleh\\b|लद्दाख|लेह") },
  { key: "shimla", en: "Shimla", hi: "शिमला", ids: ["KLK", "CDG"], aliases: R("shimla|kufri|शिमला|कुफरी") },
  { key: "manali", en: "Manali", hi: "मनाली", ids: ["CDG", "PTKC", "KLK"], aliases: R("manali|kullu|dharamshala|mcleod|dalhousie|मनाली|कुल्लू|धर्मशाला|मैक्लोडगंज|डलहौज़ी|डलहौजी|हिमाचल|himachal") },
  { key: "darjeeling", en: "Darjeeling", hi: "दार्जिलिंग", ids: ["NJP", "SGUJ"], aliases: R("darjeeling|gangtok|sikkim|kalimpong|दार्जिलिंग|गंगटोक|सिक्किम|कालिम्पोंग") },
  { key: "goa", en: "Goa", hi: "गोवा", ids: ["MAO", "VSG"], aliases: R("\\bgoa\\b|गोवा") },
  { key: "mussoorie", en: "Mussoorie", hi: "मसूरी", ids: ["DDN", "HW"], aliases: R("mussoorie|mussorie|rishikesh|मसूरी|ऋषिकेश") },
  { key: "chardham", en: "Kedarnath and Badrinath", hi: "केदारनाथ", ids: ["HW", "DDN"], aliases: R("kedarnath|badrinath|char ?dham|केदारनाथ|बद्रीनाथ|चार धाम|गंगोत्री|यमुनोत्री") },
  { key: "ooty", en: "Ooty", hi: "ऊटी", ids: ["CBE"], aliases: R("\\booty\\b|coonoor|ऊटी|कुन्नूर") },
  { key: "munnar", en: "Munnar", hi: "मुन्नार", ids: ["ERS"], aliases: R("munnar|alleppey|alappuzha|thekkady|मुन्नार|अलेप्पी|अलाप्पुझा") },
  { key: "pushkar", en: "Pushkar", hi: "पुष्कर", ids: ["AII"], aliases: R("pushkar|पुष्कर") },
  { key: "vrindavan", en: "Vrindavan", hi: "वृंदावन", ids: ["MTJ"], aliases: R("vrindavan|vrindaban|वृंदावन|वृन्दावन|गोवर्धन") },
  { key: "bodhgaya", en: "Bodh Gaya", hi: "बोधगया", ids: ["GAYA"], aliases: R("bodh ?gaya|बोध ?गया") },
  { key: "sarnath", en: "Sarnath", hi: "सारनाथ", ids: ["BSB"], aliases: R("sarnath|सारनाथ") },
  { key: "konark", en: "Konark", hi: "कोणार्क", ids: ["BBS"], aliases: R("konark|कोणार्क") },
  { key: "northeast", en: "Shillong and Kaziranga", hi: "शिलॉन्ग", ids: ["GHY"], aliases: R("shillong|kaziranga|meghalaya|cherrapunji|शिलॉन्ग|शिलांग|काजीरंगा|मेघालय") },
];

const NOTE_SKIP = new Set<string>();

// Finds a place with no station of its own in free text, and says whether it was the start or the end of the trip.
export function nearbyFor(text: string): { poi: Poi; slot: "to" | "from"; said: string } | undefined {
  for (const poi of POIS) {
    const m = poi.aliases.exec(text);
    if (!m || NOTE_SKIP.has(poi.key)) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 8);
    const slot = /^\s*(से|se\b)/i.test(after) || /(from|से पहले)\s*$/i.test(text.slice(Math.max(0, m.index - 6), m.index)) ? "from" : "to";
    const said = /[a-z]/i.test(m[0]) ? m[0].replace(/\b\w/g, (c) => c.toUpperCase()) : m[0];
    return { poi, slot, said };
  }
  return undefined;
}
