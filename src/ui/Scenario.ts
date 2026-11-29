// Scripted demo runs: play a whole call with no mic, entirely on mock data.
import { useEffect, useRef, useState } from "react";
import type { Conversation } from "./useConversation";
import type { Opening } from "@/dialog/engine";
import { DEMO_DAY, pinClock } from "@/data/calendar";
import { resetNumber } from "@/store/profiles";

export type Act = { say: string; conf?: number } | { keys: string } | { pay: boolean } | { dl: true } | { wa: string } | { noise: boolean } | { wait: number } | { yesUntil: string } | { confirm: true } | { pickTrain: true };
export type CaseGroup = "Start here" | "Your ticket" | "We call you" | "Tricky situations";
export interface Scenario { id: string; title: string; blurb: string; group: CaseGroup; lang: string; phone: string; channel: "call" | "app"; acts: Act[]; actsEn?: Act[]; callback?: boolean; personal?: boolean; opening?: Opening }

// The cases, in the order a viewer should watch them. Each is a phone number the app recognises differently.
export const SCENARIOS: Scenario[] = [
  {
    id: "first", group: "Start here", title: "Book a ticket", lang: "Hindi", phone: "98765 43210", channel: "call",
    blurb: "Full booking, then a return call is set.",
    acts: [
      { say: "पटना जाना है {d+10} को, मैं, मेरी पत्नी और मेरी माँ, माँ को नीचे की सीट" }, { say: "दिल्ली से" }, { confirm: true }, { say: "स्लीपर" },
      { pickTrain: true }, { say: "कमला देवी, 62" }, { say: "सुनीता देवी, 34" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true }, { wait: 600 }, { say: "वहाँ पहुँचकर आप ही कॉल कर लेना" },
    ],
    actsEn: [
      { say: "I want to go to Patna on {d+10}. Me, my wife and my mother, a lower berth for my mother" }, { say: "From Delhi" }, { confirm: true }, { say: "Sleeper" },
      { pickTrain: true }, { say: "Kamla Devi, 62, female" }, { say: "Sunita Devi, 34, female" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true }, { wait: 600 }, { say: "Call me after I reach there" },
    ],
  },
  {
    id: "status", opening: "ticket", group: "Your ticket", title: "Check status", lang: "Hindi", phone: "98350 00003", channel: "call", personal: true,
    blurb: "Is my ticket confirmed? Where is the train?",
    acts: [{ say: "मेरा टिकट कन्फर्म हुआ क्या?" }, { say: "ट्रेन कहाँ है अभी?" }],
    actsEn: [{ say: "Is my ticket confirmed?" }, { say: "Where is my train now?" }],
  },
  {
    id: "cancel", opening: "ticket", group: "Your ticket", title: "Cancel a passenger", lang: "Hindi", phone: "98350 00003", channel: "call", personal: true,
    blurb: "One name, refund said first.",
    acts: [{ say: "{name} का टिकट कैंसल करना है" }, { say: "हाँ" }],
    actsEn: [{ say: "I want to cancel {name}'s ticket" }, { say: "Yes" }],
  },
  {
    id: "returning", opening: "trip", group: "Your ticket", title: "Book another ticket", lang: "Hindi", phone: "98350 00001", channel: "call", personal: true,
    blurb: "Known by number. Same trip, saved family.",
    acts: [
      { say: "हाँ, {d+10} को" }, { say: "दो लोग" }, { say: "स्लीपर" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [{ say: "Yes, on {d+10}" }, { say: "Two people" }, { say: "Sleeper" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
  },
  {
    id: "resume", group: "Tricky situations", title: "Unfinished booking", lang: "Hindi / Bhojpuri", phone: "98350 00002", channel: "call",
    blurb: "Continues where the last call stopped.",
    acts: [{ say: "हाँ" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
    actsEn: [{ say: "Yes" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
  },
  {
    id: "returnnow", opening: "trip", group: "Your ticket", title: "Book the return too", lang: "Hindi", phone: "98350 00001", channel: "call", personal: true,
    blurb: "After booking, gives the return date and books it in the same call.",
    acts: [
      { say: "हाँ, {d+10} को" }, { say: "दो लोग" }, { say: "स्लीपर" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true },
      { wait: 600 }, { say: "{d+22} को लौटना है" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [
      { say: "Yes, on {d+10}" }, { say: "Two people" }, { say: "Sleeper" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true },
      { wait: 600 }, { say: "I come back on {d+22}" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "callback", group: "We call you", title: "We call after they arrive", lang: "Hindi", phone: "98350 00004", channel: "call", callback: true,
    blurb: "Rail Saathi phones the caller at the destination and offers the return journey.",
    acts: [{ say: "हाँ, {d+20} को लौटना है" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
    actsEn: [{ say: "Yes, I come back on {d+20}" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
  },
  {
    id: "refund", opening: "open", group: "Your ticket", title: "Refund status", lang: "Hindi", phone: "98350 00008", channel: "call",
    blurb: "Where is my refund? Answered from the record.",
    acts: [{ say: "मेरा रिफंड कब आएगा?" }],
    actsEn: [{ say: "Where is my refund?" }],
  },
  {
    id: "wlcall", group: "We call you", title: "Waitlist confirmed", lang: "Hindi", phone: "98350 00005", channel: "call", callback: true,
    blurb: "We call when a waitlisted seat gets confirmed.",
    acts: [],
  },
  {
    id: "delaycall", group: "We call you", title: "Train running late", lang: "Hindi", phone: "98350 00006", channel: "call", callback: true,
    blurb: "We call before departure if the train is late.",
    acts: [],
  },
  {
    id: "move", opening: "ticket", group: "Your ticket", title: "Move to another date", lang: "Hindi", phone: "98350 00003", channel: "call", personal: true,
    blurb: "Same people, new date. The old ticket cancels itself.",
    acts: [{ say: "मेरे टिकट की तारीख बदलनी है, {d+20} को चाहिए" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
    actsEn: [{ say: "I want to move my ticket to {d+20}" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
  },
  {
    id: "cxcall", group: "We call you", title: "Train cancelled", lang: "Hindi", phone: "98350 00009", channel: "call", callback: true,
    blurb: "Refund is automatic. We offer another train.",
    acts: [{ say: "हाँ, {d+5} की देख लो" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
    actsEn: [{ say: "Yes, look at {d+5}" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: true }],
  },
  {
    id: "platform", group: "We call you", title: "Platform changed", lang: "Hindi", phone: "98350 00010", channel: "call", callback: true,
    blurb: "We call before they reach the station: new platform, same time.",
    acts: [],
  },
  {
    id: "chart", group: "We call you", title: "Chart ready", lang: "Hindi", phone: "98350 00011", channel: "call", callback: true,
    blurb: "The chart is out: who got a berth, and what RAC means, in plain words.",
    acts: [],
  },
  {
    id: "group", group: "Tricky situations", title: "Group of eight", lang: "Hindi", phone: "98100 00007", channel: "call",
    blurb: "One ticket holds six. It says so once and books two tickets on the same train.",
    acts: [
      { say: "हम आठ लोग हैं, दिल्ली से पटना {d+12} को जाना है" }, { confirm: true }, { say: "स्लीपर" }, { pickTrain: true },
      { say: "राम कुमार 40 पुरुष, सीता देवी 38 महिला, लव कुमार 12 पुरुष, कुश कुमार 12 पुरुष" },
      { say: "गीता देवी 60 महिला, मोहन लाल 65 पुरुष, राधा कुमारी 30 महिला, श्याम सुंदर 32 पुरुष" },
      { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [
      { say: "We are eight people, from Delhi to Patna on {d+12}" }, { confirm: true }, { say: "Sleeper" }, { pickTrain: true },
      { say: "Ram Kumar 40 male, Sita Devi 38 female, Luv Kumar 12 male, Kush Kumar 12 male" },
      { say: "Geeta Devi 60 female, Mohan Lal 65 male, Radha Kumari 30 female, Shyam Sundar 32 male" },
      { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "wheelchair", group: "Tricky situations", title: "Needs a wheelchair", lang: "Hindi", phone: "98100 00008", channel: "call",
    blurb: "Lower berth, and a wheelchair with a porter at the station, without being asked.",
    acts: [
      { say: "मेरे पापा व्हीलचेयर पर हैं, उनके साथ दिल्ली से वाराणसी {d+14} को जाना है, हम दो लोग" }, { confirm: true }, { say: "थ्री एसी" }, { pickTrain: true },
      { say: "मोहन लाल, 72, पुरुष" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [
      { say: "My father uses a wheelchair. Two of us, from Delhi to Varanasi on {d+14}" }, { confirm: true }, { say: "Third AC" }, { pickTrain: true },
      { say: "Mohan Lal, 72, male" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "senior", group: "Tricky situations", title: "Senior couple", lang: "Hindi", phone: "98100 00009", channel: "call",
    blurb: "Senior concession on the fare, and the lower berth quota, said in plain words.",
    acts: [
      { say: "दिल्ली से वाराणसी {d+14} को जाना है, हम दो लोग" }, { confirm: true }, { say: "थ्री एसी" }, { pickTrain: true },
      { say: "मोहन लाल, 66, पुरुष" }, { say: "गीता देवी, 62, महिला" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [
      { say: "We want to go from Delhi to Varanasi on {d+14}, two of us" }, { confirm: true }, { say: "Third AC" }, { pickTrain: true },
      { say: "Mohan Lal, 66, male" }, { say: "Geeta Devi, 62, female" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "divyang", group: "Tricky situations", title: "Divyangjan concession", lang: "Hindi", phone: "98100 00010", channel: "call",
    blurb: "Asks for the concession, says whose it is, and is reminded about the certificate.",
    acts: [
      { say: "मुझे और मेरे बेटे को दिल्ली से पटना जाना है {d+12} को, बेटा दिव्यांग है, हम दो लोग" }, { confirm: true }, { say: "स्लीपर" }, { pickTrain: true },
      { say: "अमित कुमार, 20, पुरुष" }, { say: "अमित" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [
      { say: "My son and I want to go from Delhi to Patna on {d+12}, he is Divyangjan, two of us" }, { confirm: true }, { say: "Sleeper" }, { pickTrain: true },
      { say: "Amit Kumar, 20, male" }, { say: "Amit" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "ladies", group: "Tricky situations", title: "Mother and daughters", lang: "Hindi", phone: "98100 00011", channel: "call",
    blurb: "Only women and children: booked under the ladies quota.",
    acts: [
      { say: "दिल्ली से जयपुर {d+16} को जाना है, हम तीन लोग" }, { confirm: true }, { say: "स्लीपर" }, { pickTrain: true },
      { say: "सुनीता शर्मा 34 महिला, रिया 10 महिला, पिया 8 महिला" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
    actsEn: [
      { say: "Delhi to Jaipur on {d+16}, three of us" }, { confirm: true }, { say: "Sleeper" }, { pickTrain: true },
      { say: "Sunita Sharma 34 female, Riya 10 female, Piya 8 female" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "complaint", opening: "open", group: "Tricky situations", title: "Complaint", lang: "Hindi", phone: "98350 00001", channel: "call",
    blurb: "Noted and passed to Rail Madad.",
    acts: [{ say: "ट्रेन में बहुत गंदगी थी, मुझे शिकायत करनी है" }],
    actsEn: [{ say: "The coach was very dirty, I want to complain" }],
  },
  {
    id: "nostation", opening: "trip", group: "Tricky situations", title: "No station: Kashmir", lang: "Hindi", phone: "98350 00001", channel: "call",
    blurb: "Offers the nearest stations.",
    acts: [{ say: "नहीं, दिल्ली से कश्मीर जाना है" }, { say: "जम्मू तवी" }, { confirm: true }, { say: "{d+30}" }, { say: "दो लोग" }, { say: "स्लीपर" }],
    actsEn: [{ say: "No, I want to go from Delhi to Kashmir" }, { say: "Jammu Tawi" }, { confirm: true }, { say: "{d+30}" }, { say: "Two people" }, { say: "Sleeper" }],
  },
  {
    id: "messy", group: "Tricky situations", title: "Unsure caller", lang: "Hindi", phone: "99340 12345", channel: "call",
    blurb: "Says 'I don't know'. It guides with examples.",
    acts: [{ say: "गांव जाना है दिवाली पे" }, { say: "दरभंगा" }, { say: "पता नहीं" }, { say: "दिल्ली" }, { confirm: true },
      { say: "मैं, मेरी घरवाली और दो बच्चे" }, { say: "स्लीपर" }, { say: "कितने का है?" }, { say: "सस्ता वाला" }, { say: "हां" }],
    actsEn: [{ say: "I want to go home for Diwali" }, { say: "Darbhanga" }, { say: "I don't know" }, { say: "Delhi" }, { confirm: true }, { say: "Me, my wife and two kids" }, { say: "Sleeper" }, { say: "How much is it?" }, { say: "The cheapest one" }, { say: "Yes" }],
  },
  {
    id: "noisy", group: "Tricky situations", title: "Noisy station", lang: "Hindi / English", phone: "98100 00003", channel: "call",
    blurb: "Misheard place. Offers two to pick.",
    acts: [{ noise: true }, { say: "patna jana hai", conf: 0.4 }, { say: "patna jana hai", conf: 0.4 }, { keys: "1" }, { noise: false }, { say: "Delhi se kal, do log" }, { confirm: true }],
  },
  {
    id: "payfail", opening: "trip", group: "Tricky situations", title: "Payment fails, then works", lang: "Hindi", phone: "98350 00001", channel: "call",
    blurb: "The UPI payment fails. The seat is held and a new request is sent.",
    acts: [{ say: "हाँ, {d+10} को" }, { say: "दो लोग" }, { say: "स्लीपर" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: false }, { wait: 1500 }, { pay: true }],
    actsEn: [{ say: "Yes, on {d+10}" }, { say: "Two people" }, { say: "Sleeper" }, { pickTrain: true }, { yesUntil: "paying" }, { wait: 900 }, { pay: false }, { wait: 1500 }, { pay: true }],
  },
  {
    id: "human", opening: "open", group: "Tricky situations", title: "Asks for a person", lang: "Hindi", phone: "98350 00001", channel: "call",
    blurb: "Hands over to a human, with the conversation so far.",
    acts: [{ say: "मुझे किसी इंसान से बात करनी है" }],
    actsEn: [{ say: "I want to talk to a person" }],
  },
  {
    id: "bengali", group: "Tricky situations", title: "Bengali caller", lang: "Bengali", phone: "98300 00004", channel: "call",
    blurb: "Greeted and answered in Bengali.",
    acts: [{ say: "আমি কলকাতা থেকে পাটনা যাব কাল, দুজন" }, { confirm: true }, { say: "sleeper" }, { say: "প্রথম" }, { say: "হ্যাঁ" }, { say: "রাহুল দাস, ৩৪, পুরুষ" }, { say: "মিতা দাস, ৩০, মহিলা" }, { yesUntil: "id_otp" }, { wait: 900 }, { keys: "OTP" }, { wait: 900 }, { pay: true }],
  },
];

// "Yes" in the caller's own language, so a scripted yes never switches the call to Hindi.
const YES: Record<string, string> = { en: "Yes", hi: "हाँ", bho: "हाँ", bn: "হ্যাঁ", mr: "हो", ta: "ஆமாம்", te: "అవును", kn: "ಹೌದು", gu: "હા", pa: "ਹਾਂ" };

export function useScenario(c: Conversation) {
  const [running, setRunning] = useState<Scenario | null>(null);
  const idx = useRef(0);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (running && (!c.session || !c.active)) { if (c.session) endDemo(running); return; } // the call was hung up or replaced: the script stops with it
    if (!running || !c.session) return;
    if (c.speaking || c.busy || c.callerTalking) return;
    if (idx.current >= running.acts.length) { endDemo(running); return; }
    timer.current = window.setTimeout(async () => {
      const a = running.acts[idx.current++];
      if ("say" in a) await c.callerSays(a.say, a.conf ?? 0.92);
      else if ("keys" in a) await c.sendDigits(a.keys === "OTP" ? c.session?.otp ?? "" : a.keys);
      else if ("confirm" in a) { if (c.session?.step === "route_confirm") await c.callerSays(c.session.lang === "en" ? "Yes" : "हाँ"); }
      else if ("yesUntil" in a) {
        // Say "yes" until the call reaches the step (the number of confirmations varies with what the data offers).
        for (let i = 0; i < 6 && c.session && c.session.step !== a.yesUntil && c.active; i++) await c.callerSays(YES[c.session.lang] ?? "हाँ");
      }
      else if ("pickTrain" in a) {
        // Take the train it recommends, whichever way the data offers it (a list, a nearby station, another date), until it asks for people.
        const en = c.session?.lang === "en";
        for (let i = 0; i < 6 && c.session && c.active && !/^(pax_|readback|pax_saved_q)/.test(c.session.step); i++)
          await c.callerSays(c.session.step === "options" ? (en ? "The first one" : "पहली वाली") : c.session.step === "berth" ? (en ? "Night, any berth" : "रात की, कोई भी बर्थ") : c.session.step === "cls" ? (en ? "Sleeper" : "स्लीपर") : (en ? "Yes" : "हाँ"));
      }
      else if ("pay" in a) await c.pay(a.pay);
      else if ("dl" in a) await c.approveDigilocker();
      else if ("wa" in a) await c.waSend(a.wa);
      else if ("noise" in a) c.setNoisy(a.noise);
      else if ("wait" in a) await new Promise((r) => setTimeout(r, a.wait));
      setTick((n) => n + 1);
    }, 700);
    return () => { if (timer.current) clearTimeout(timer.current); };
  });
  const [, setTick] = useState(0);

  // A demo runs on a fixed day and on its own sample caller, and leaves nothing behind.
  const endDemo = (sc: Scenario | null) => {
    setRunning(null); c.setNoisy(false); pinClock(null);
    if (sc) resetNumber(sc.phone);
  };

  const play = async (sc: Scenario, lang: "hi" | "en" = "hi") => {
    pinClock(DEMO_DAY);
    resetNumber(sc.phone);
    c.setHandsFree(false);
    c.stopListening();
    idx.current = 0;
    const english = lang === "en" && !!sc.actsEn;
    await c.begin(sc.phone, { demo: true, lang: english ? "en" : undefined, callback: sc.callback, opening: sc.opening });
    setRunning(english ? { ...sc, acts: sc.actsEn! } : sc);
  };
  const stop = () => endDemo(running);
  return { running, play, stop };
}
