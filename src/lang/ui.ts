// Words on the phone screen. Always in the caller's language, never mixed.
import type { Lang } from "./languages";

const hi = {
  appName: "रेल साथी", tagline: "टिकट बुक, स्टेटस, कैंसल, ट्रेन कहाँ है, सब बोलकर", callAs: "किस नंबर से कॉल करें", call: "कॉल करें", callEnded: "कॉल खत्म",
  callAgain: "फिर से कॉल करें", talk: "बोलिए", listening: "सुन रही हूँ…", speaking: "बोल रही हूँ…", thinking: "समझ रही हूँ…", youSaid: "आपने कहा",
  typeHere: "यहाँ लिखिए", send: "भेजें", hangup: "कॉल काटें", aadhaar: "आधार नंबर", otp: "SMS वाला कोड", newPin: "नया पिन बनाइए", pinAgain: "पिन दोबारा",
  useKeypad: "कीपैड पर दबाइए", to: "कहाँ जाना है", from: "कहाँ से", when: "कब", people: "कितने लोग", time: "समय", lower: "नीचे की सीट",
  seatSure: "सीट पक्की", seatMaybe: "शायद मिलेगी", seatHard: "मुश्किल", another: "दूसरा रास्ता", tatkalTitle: "कल सुबह तत्काल",
  tatkalSub: "खुलने से 5 मिनट पहले कॉल करेंगे", digilocker: "डिजीलॉकर", allowNames: "परिवार के नाम डिजीलॉकर से भरें?", allow: "अनुमति दें",
  years: "साल", pinHint: "अपना 4 अंक का पिन दबाइए", pay: "भुगतान करें", failTest: "भुगतान फेल करें (टेस्ट)", ticket: "टिकट",
  sentWa: "व्हाट्सऐप पर भेज दिया", connecting: "साथी से जोड़ रहे हैं", backToCall: "कॉल पर वापस", any: "कोई भी", morning: "सुबह", afternoon: "दोपहर",
  evening: "शाम", night: "रात", demoPin: "डेमो पिन", keypad: "कीपैड", keyboard: "लिखें", whatsapp: "व्हाट्सऐप", payWith: "किसी भी UPI ऐप से",
  shareNames: "नाम और आधार स्थिति रेल साथी के साथ साझा करें?", noise: "शोर", getOff: "पर उतरें", ticketTill: "तक टिकट", ticketFrom: "से टिकट",
  micOff: "माइक नहीं चल रहा। नीचे लिखकर जवाब दीजिए।",
  passengers: "यात्री", total: "कुल", heldIt: "रेल साथी", fewTrains: "ट्रेनें", sms: "संदेश",
  callers: ["रमेश, पुराने ग्राहक", "अधूरी बुकिंग", "नया कॉलर, दिल्ली", "नया कॉलर, कोलकाता", "नया कॉलर, चेन्नई"],
};
type UI = typeof hi;

const en: UI = {
  appName: "Rail Saathi", tagline: "Book, check status, cancel, find your train. Just talk.", callAs: "Call from", call: "Call", callEnded: "Call ended",
  callAgain: "Call again", talk: "Speak", listening: "Listening…", speaking: "Speaking…", thinking: "Thinking…", youSaid: "You said",
  typeHere: "Type here", send: "Send", hangup: "End call", aadhaar: "Aadhaar number", otp: "Code from SMS", newPin: "Create a PIN", pinAgain: "PIN again",
  useKeypad: "Use the keypad", to: "Going to", from: "From", when: "When", people: "People", time: "Time", lower: "Lower berth",
  seatSure: "Seat sure", seatMaybe: "Maybe", seatHard: "Unlikely", another: "Another way", tatkalTitle: "Tatkal tomorrow morning",
  tatkalSub: "We'll call 5 minutes before it opens", digilocker: "DigiLocker", allowNames: "Fill family names from DigiLocker?", allow: "Allow",
  years: "yrs", pinHint: "Press your 4-digit PIN", pay: "Pay", failTest: "Fail payment (test)", ticket: "Ticket",
  sentWa: "Sent to WhatsApp", connecting: "Connecting you to a person", backToCall: "Back to call", any: "Any", morning: "Morning", afternoon: "Afternoon",
  evening: "Evening", night: "Night", demoPin: "Demo PIN", keypad: "Keypad", keyboard: "Type", whatsapp: "WhatsApp", payWith: "Pay with any UPI app",
  shareNames: "Share names and Aadhaar status with Rail Saathi?", noise: "Noisy", getOff: "get off at", ticketTill: "ticket till", ticketFrom: "ticket from",
  micOff: "The mic isn't available. Type your answer below.",
  passengers: "Passengers", total: "Total", heldIt: "Rail Saathi", fewTrains: "trains", sms: "Messages",
  callers: ["Ramesh, returning", "Booking left halfway", "New caller, Delhi", "New caller, Kolkata", "New caller, Chennai"],
};

const bn: UI = {
  ...en,
  appName: "রেল সাথী", tagline: "কথা বলে ট্রেনের সব কাজ, যেকোনো ফোনে", callAs: "কোন নম্বর থেকে কল", call: "কল করুন", callEnded: "কল শেষ",
  callAgain: "আবার কল করুন", talk: "বলুন", listening: "শুনছি…", speaking: "বলছি…", thinking: "বুঝছি…", youSaid: "আপনি বললেন", typeHere: "এখানে লিখুন",
  send: "পাঠান", hangup: "কল কাটুন", aadhaar: "আধার নম্বর", otp: "এসএমএস কোড", newPin: "নতুন পিন", pinAgain: "আবার পিন", useKeypad: "কিপ্যাডে টিপুন",
  to: "কোথায় যাবেন", from: "কোথা থেকে", when: "কবে", people: "কতজন", time: "সময়", lower: "নিচের সিট", seatSure: "সিট নিশ্চিত", seatMaybe: "হয়তো",
  seatHard: "কঠিন", another: "অন্য উপায়", allow: "অনুমতি দিন", years: "বছর", pinHint: "আপনার ৪ সংখ্যার পিন টিপুন", pay: "পেমেন্ট করুন", ticket: "টিকিট",
  sentWa: "হোয়াটসঅ্যাপে পাঠানো হয়েছে", any: "যেকোনো", morning: "সকাল", afternoon: "দুপুর", evening: "সন্ধ্যা", night: "রাত", passengers: "যাত্রী", total: "মোট",
} as UI;

export function ui(lang: Lang | undefined): UI {
  if (lang === "en") return en;
  if (lang === "bn") return bn;
  if (lang === "hi" || lang === "bho" || lang === "mr" || !lang) return hi;
  return en; // other languages: English chrome until translated
}
