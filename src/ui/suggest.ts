// Suggested replies under each answer: two or three things the caller could say right now, fitted to the question.
// They show what a good answer looks like (name, age and gender together; a whole trip in one sentence), and a tap sends it.
import type { Session } from "@/dialog/engine";
import { fillDates } from "@/data/calendar";

type L = "hi" | "en";
const S: Record<string, Record<L, string[]>> = {
  start: { hi: ["दिल्ली से पटना, {d+10}, हम दो लोग", "मेरा टिकट कन्फर्म हुआ क्या?", "एक टिकट कैंसल करना है", "ट्रेन अभी कहाँ है?"], en: ["Delhi to Patna on {d+10}, two of us", "Is my ticket confirmed?", "Cancel one ticket", "Where is my train now?"] },
  to: { hi: ["पटना जाना है", "वाराणसी", "गाँव जाना है, बिहार"], en: ["To Patna", "Varanasi", "Going home to Bihar"] },
  from: { hi: ["दिल्ली से", "आनंद विहार से"], en: ["From Delhi", "From Anand Vihar"] },
  date: { hi: ["कल", "{d+10}", "अगले हफ्ते"], en: ["Tomorrow", "{d+10}", "Next week"] },
  pax: { hi: ["मैं अकेला", "हम दो लोग", "मैं, मेरी पत्नी और माँ"], en: ["Just me", "Two of us", "Me, my wife and my mother"] },
  cls: { hi: ["स्लीपर", "थ्री एसी", "चेयर कार", "सेकंड सिटिंग"], en: ["Sleeper", "Third AC", "Chair Car", "Second Sitting"] },
  berth: { hi: ["नीचे वाली, रात की ट्रेन", "कोई भी चलेगी", "ऊपर वाली, सुबह की"], en: ["Lower berth, night train", "Anything is fine", "Upper berth, morning"] },
  options: { hi: ["हाँ, वही ले लो", "सबसे सस्ता वाला", "दूसरी वाली"], en: ["Yes, take that one", "The cheapest one", "The second one"] },
  yesno: { hi: ["हाँ", "नहीं"], en: ["Yes", "No"] },
  alt: { hi: ["हाँ, ठीक है", "कोई और रास्ता?"], en: ["Yes, that's fine", "Any other option?"] },
  readback: { hi: ["हाँ, बुक कर दो", "तारीख बदलनी है"], en: ["Yes, book it", "Change the date"] },
  saved: { hi: ["हाँ, वही लोग", "नहीं, कोई और जा रहा है"], en: ["Yes, the same people", "No, someone else"] },
  name: { hi: ["रमेश कुमार, 45, पुरुष", "सुनीता देवी, 40, महिला", "रमेश 45 पुरुष, सुनीता 40 महिला"], en: ["Ramesh Kumar, 45, male", "Sunita Devi, 40, female", "Ramesh 45 male, Sunita 40 female"] },
  relname: { hi: ["कमला देवी, 62", "सुनीता देवी, 34"], en: ["Kamla Devi, 62", "Sunita Devi, 34"] },
  age: { hi: ["45 साल", "62"], en: ["45", "62 years"] },
  gender: { hi: ["पुरुष", "महिला"], en: ["Male", "Female"] },
  return: { hi: ["{d+22} को लौटना है", "पहुँचकर कॉल कर लेना", "अभी नहीं"], en: ["Coming back on {d+22}", "Call me after I reach", "Not now"] },
  after: { hi: ["टिकट कन्फर्म हुआ?", "ट्रेन कहाँ है?", "एक टिकट कैंसल करना है", "वापसी का टिकट बुक करना है"], en: ["Is my ticket confirmed?", "Where is the train?", "Cancel one ticket", "Book the return"] },
  pick: { hi: ["पहला", "दूसरा"], en: ["The first", "The second"] },
  moveDate: { hi: ["{d+20}", "अगले हफ्ते"], en: ["{d+20}", "Next week"] },
  cancelWho: { hi: ["सबका", "सिर्फ एक का"], en: ["Everyone", "Just one"] },
};

export interface Suggestion { text: string; digits?: boolean }

export function suggestions(s: Session | null): Suggestion[] {
  if (!s) return [];
  const l: L = s.lang === "en" ? "en" : "hi";
  const say = (k: string) => S[k][l].map((text) => ({ text: fillDates(text, l) }));
  const sl = s.slots;
  switch (s.step) {
    case "greet": case "returning_q": case "resume_q":
      return s.step === "greet" && !s.profile.name ? say("start") : [...S.yesno[l], ...S.after[l].slice(0, 1)].map((text) => ({ text }));
    case "collect": case "change":
      return !sl.to && !sl.from ? say("start") : !sl.to ? say("to") : !sl.from ? say("from") : !sl.date ? say("date") : say("pax");
    case "cls": return say("cls");
    case "berth": return say("berth");
    case "options": return say("options");
    case "alt": case "tatkal_q": return say("alt");
    case "readback": return say("readback");
    case "pax_saved_q": return say("saved");
    case "pax_name": return s.draft?.gender ? say("relname") : say("name");
    case "pax_age": return say("age");
    case "pax_gender": return say("gender");
    case "divyang_who": return s.passengers.map((p) => ({ text: p.name.split(" ")[0] }));
    case "id_otp": return s.otp ? [{ text: s.otp, digits: true }] : [];
    case "return_q": return say("return");
    case "move_date": case "rebook_q": return say("moveDate");
    case "confirm_place": case "region_pick": return say("pick");
    case "wa_cancel_q": case "wl_q": case "retry_q": case "route_confirm": case "change_confirm": case "id_confirm": return say("yesno");
    case "booked": case "ended": return say("after");
    default: return [];
  }
}
