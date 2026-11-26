// Scripted demo runs: play a whole call with no mic, entirely on mock data.
import { useEffect, useRef, useState } from "react";
import type { Conversation } from "./useConversation";

export type Act = { say: string; conf?: number } | { keys: string } | { pay: boolean } | { dl: true } | { wa: string } | { noise: boolean } | { wait: number };
export interface Scenario { id: string; title: string; phone: string; channel: "call" | "app"; acts: Act[] }

export const SCENARIOS: Scenario[] = [
  {
    id: "returning", title: "Returning caller, Hindi, basic phone", phone: "98350 00001", channel: "call",
    acts: [
      { say: "हाँ, छठ से पहले" }, { say: "रात की, कोई भी" }, { say: "दूसरी वाली" }, { say: "हाँ" }, { say: "हाँ" }, { say: "हाँ" },
      { keys: "1234" }, { wait: 900 }, { pay: true }, { wait: 1200 }, { wa: "टिकट कन्फर्म हुआ?" }, { wa: "Sunita ka ticket cancel karna hai" }, { wa: "1" },
    ],
  },
  {
    id: "newcaller", title: "New caller, Hinglish, smartphone app", phone: "98100 00003", channel: "app",
    acts: [
      { say: "Patna jaana hai Chhath se pehle, teen log, maa ko neeche ki seat" }, { say: "Delhi se" }, { say: "subah ki koi bhi" },
      { say: "pehli" }, { say: "haan" }, { say: "haan" }, { wait: 1200 }, { dl: true }, { say: "haan" }, { keys: "1234" }, { wait: 900 }, { pay: true },
    ],
  },
  {
    id: "bengali", title: "Bengali caller, Kolkata to Patna", phone: "98300 00004", channel: "call",
    acts: [{ say: "আমি কলকাতা থেকে পাটনা যাব কাল, দুজন" }, { say: "রাতের" }, { say: "প্রথম" }, { say: "হ্যাঁ" }, { dl: true }, { say: "হ্যাঁ" }, { keys: "1234" }, { pay: true }],
  },
  {
    id: "noisy", title: "Noisy station, misheard place", phone: "98100 00003", channel: "call",
    acts: [{ noise: true }, { say: "patna jana hai", conf: 0.4 }, { say: "patna jana hai", conf: 0.4 }, { keys: "1" }, { noise: false }, { say: "Delhi se kal, do log" }],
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
      else if ("keys" in a) await c.sendDigits(a.keys);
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
