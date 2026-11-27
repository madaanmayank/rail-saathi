// Scripted demo runs: play a whole call with no mic, entirely on mock data.
import { useEffect, useRef, useState } from "react";
import type { Conversation } from "./useConversation";

export type Act = { say: string; conf?: number } | { keys: string } | { pay: boolean } | { dl: true } | { wa: string } | { noise: boolean } | { wait: number };
export type CaseGroup = "Start here" | "Ticket help" | "Returning callers" | "Edge cases";
export interface Scenario { id: string; title: string; blurb: string; group: CaseGroup; lang: string; phone: string; channel: "call" | "app"; acts: Act[] }

// The cases, in the order a viewer should watch them. Each is a phone number the app recognises differently.
export const SCENARIOS: Scenario[] = [
  {
    id: "first", group: "Start here", title: "First-time caller", lang: "Hindi", phone: "98100 00003", channel: "call",
    blurb: "Full booking, start to ticket.",
    acts: [
      { say: "हाँ, मैं ही हूँ" }, { wait: 900 }, { keys: "OTP" },
      { say: "पटना जाना है छठ से पहले, मैं, मेरी पत्नी और मेरी माँ, माँ को नीचे की सीट" }, { say: "दिल्ली से" }, { say: "स्लीपर" }, { say: "सुबह की कोई भी" },
      { say: "पहली" }, { say: "हाँ" }, { say: "कमला देवी" }, { say: "62" }, { say: "सुनीता देवी" }, { say: "34" }, { say: "हाँ" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "status", group: "Ticket help", title: "Check status", lang: "Hindi", phone: "98350 00003", channel: "call",
    blurb: "Is my ticket confirmed? Where is the train?",
    acts: [{ say: "मेरा टिकट कन्फर्म हुआ क्या?" }, { say: "ट्रेन कहाँ है अभी?" }],
  },
  {
    id: "cancel", group: "Ticket help", title: "Cancel a passenger", lang: "Hindi", phone: "98350 00003", channel: "call",
    blurb: "One name, refund said first.",
    acts: [{ say: "रोहित का टिकट कैंसल करना है" }, { say: "हाँ" }],
  },
  {
    id: "returning", group: "Returning callers", title: "Returning caller", lang: "Hindi", phone: "98350 00001", channel: "call",
    blurb: "Known by number. Same trip, saved family.",
    acts: [
      { say: "हाँ, छठ से पहले" }, { say: "दो लोग" }, { say: "स्लीपर" }, { say: "नीचे वाली" }, { say: "रात की" }, { say: "पहली वाली" }, { say: "हाँ" }, { say: "हाँ" },
      { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "resume", group: "Returning callers", title: "Unfinished booking", lang: "Hindi / Bhojpuri", phone: "98350 00002", channel: "call",
    blurb: "Continues where the last call stopped.",
    acts: [{ say: "हाँ" }, { say: "रात की" }, { say: "पहली" }, { say: "हाँ" }, { say: "हाँ" }, { say: "हाँ" }, { wait: 900 }, { pay: true }],
  },
  {
    id: "nostation", group: "Edge cases", title: "No station: Kashmir", lang: "Hindi", phone: "98350 00001", channel: "call",
    blurb: "Offers the nearest stations.",
    acts: [{ say: "नहीं, दिल्ली से कश्मीर जाना है" }, { say: "जम्मू तवी" }, { say: "पच्चीस दिसंबर" }, { say: "दो लोग" }, { say: "स्लीपर" }, { say: "कोई भी" }, { say: "सुबह की" }],
  },
  {
    id: "messy", group: "Edge cases", title: "Unsure caller", lang: "Hindi", phone: "99340 12345", channel: "call",
    blurb: "Says 'I don't know'. It guides with examples.",
    acts: [{ say: "नहीं, ये मेरे भाई के नाम पर है" }, { say: "गांव जाना है दिवाली पे" }, { say: "दरभंगा" }, { say: "पता नहीं" }, { say: "दिल्ली" },
      { say: "मैं, मेरी घरवाली और दो बच्चे" }, { say: "स्लीपर" }, { say: "कोई भी" }, { say: "रात की" }, { say: "कितने का है?" }, { say: "सस्ता वाला" }, { say: "हां" }],
  },
  {
    id: "noisy", group: "Edge cases", title: "Noisy station", lang: "Hindi / English", phone: "98100 00003", channel: "call",
    blurb: "Misheard place. Offers two to pick.",
    acts: [{ say: "आधार नहीं है" }, { noise: true }, { say: "patna jana hai", conf: 0.4 }, { say: "patna jana hai", conf: 0.4 }, { keys: "1" }, { noise: false }, { say: "Delhi se kal, do log" }],
  },
  {
    id: "bengali", group: "Edge cases", title: "Bengali caller", lang: "Bengali", phone: "98300 00004", channel: "call",
    blurb: "Greeted and answered in Bengali.",
    acts: [{ say: "না" }, { say: "আমি কলকাতা থেকে পাটনা যাব কাল, দুজন" }, { say: "sleeper" }, { say: "any" }, { say: "রাতের" }, { say: "প্রথম" }, { say: "হ্যাঁ" }],
  },
];

export function useScenario(c: Conversation) {
  const [running, setRunning] = useState<Scenario | null>(null);
  const idx = useRef(0);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!running || !c.session) return;
    if (c.speaking || c.busy) return;
    if (idx.current >= running.acts.length) { setRunning(null); c.setNoisy(false); return; }
    timer.current = window.setTimeout(async () => {
      const a = running.acts[idx.current++];
      if ("say" in a) await c.sendText(a.say, a.conf ?? 0.92);
      else if ("keys" in a) await c.sendDigits(a.keys === "OTP" ? c.session?.otp ?? "" : a.keys);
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

  const play = async (sc: Scenario) => {
    c.setHandsFree(false);
    c.stopListening();
    idx.current = 0;
    await c.begin(sc.phone);
    setRunning(sc);
  };
  const stop = () => { setRunning(null); c.setNoisy(false); };
  return { running, play, stop };
}
