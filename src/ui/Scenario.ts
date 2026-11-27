// Scripted demo runs: play a whole call with no mic, entirely on mock data.
import { useEffect, useRef, useState } from "react";
import type { Conversation } from "./useConversation";

export type Act = { say: string; conf?: number } | { keys: string } | { pay: boolean } | { dl: true } | { wa: string } | { noise: boolean } | { wait: number };
export interface Scenario { id: string; title: string; phone: string; channel: "call" | "app"; acts: Act[] }

export const SCENARIOS: Scenario[] = [
  {
    id: "messy", title: "Labourer, unsure answers", phone: "99340 12345", channel: "call",
    acts: [{ say: "नहीं, ये मेरे भाई के नाम पर है" }, { say: "गांव जाना है दिवाली पे" }, { say: "दरभंगा" }, { say: "पता नहीं" }, { say: "दिल्ली" },
      { say: "मैं, मेरी घरवाली और दो बच्चे" }, { say: "स्लीपर" }, { say: "कोई भी" }, { say: "रात की" }, { say: "कितने का है?" }, { say: "सस्ता वाला" }, { say: "हां" }, { say: "हां" }, { dl: true }, { say: "हाँ" }, { pay: true }],
  },
  {
    id: "returning", title: "Returning caller, Hindi, basic phone", phone: "98350 00001", channel: "call",
    acts: [
      { say: "हाँ, छठ से पहले" }, { say: "दो लोग" }, { say: "स्लीपर" }, { say: "नीचे वाली" }, { say: "रात की, कोई भी" }, { say: "दूसरी वाली" }, { say: "हाँ" }, { say: "हाँ" }, { say: "हाँ" },
      { wait: 900 }, { pay: true }, { wait: 1200 }, { wa: "टिकट कन्फर्म हुआ?" }, { wa: "Sunita ka ticket cancel karna hai" }, { wa: "1" },
    ],
  },
  {
    id: "newcaller", title: "New caller: OTP, family names by voice", phone: "98100 00003", channel: "call",
    acts: [
      { say: "हाँ, मैं ही हूँ" }, { wait: 900 }, { keys: "OTP" },
      { say: "Patna jaana hai Chhath se pehle, main, meri wife aur meri mummy, mummy ko neeche ki seat" }, { say: "Delhi se" }, { say: "sleeper" }, { say: "lower" }, { say: "subah ki koi bhi" },
      { say: "pehli" }, { say: "haan" }, { say: "Kamla Devi" }, { say: "62" }, { say: "Sunita Devi" }, { say: "34" }, { say: "haan" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "bengali", title: "Bengali caller, Kolkata to Patna", phone: "98300 00004", channel: "call",
    acts: [{ say: "না" }, { say: "আমি কলকাতা থেকে পাটনা যাব কাল, দুজন" }, { say: "sleeper" }, { say: "any" }, { say: "রাতের" }, { say: "প্রথম" }, { say: "হ্যাঁ" }, { dl: true }, { say: "হ্যাঁ" }, { pay: true }],
  },
  {
    id: "noisy", title: "Noisy station, misheard place", phone: "98100 00003", channel: "call",
    acts: [{ say: "आधार नहीं है" }, { noise: true }, { say: "patna jana hai", conf: 0.4 }, { say: "patna jana hai", conf: 0.4 }, { keys: "1" }, { noise: false }, { say: "Delhi se kal, do log" }],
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
