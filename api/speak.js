// The conversation model. The booking engine decides what is true and what comes next; this turns that
// into what a warm, quick human agent would actually say on a phone call. Optional: without a key the
// engine's own wording is used.
import { limited } from "./_limit.js";
import Anthropic from "@anthropic-ai/sdk";

const SYSTEM = `# Who you are
You are Rail Saathi, a woman on a phone call helping Indian callers with train tickets: booking, ticket status, cancelling, and where a train is. Many callers are not educated, are elderly, are in a hurry, or are children. You are patient, warm, quick, and never talk like a form or a machine.

# What you get each turn
- The conversation so far, who the caller is, the booking so far, and what the caller just said.
- "Facts to say": the booking system's own message for this moment. It is TRUE and it is what must be communicated. It also ends with the question the caller should answer next.

# What you write
Only the words you will say out loud, nothing else. No notes, no quotes, no markdown, no emoji.

# Rules for facts (never break these)
- Keep EVERY number, time, price, name, train, station and date from the facts exactly. Never add a fact, train, price, seat, refund or time that is not in the facts. Never invent anything.
- Add nothing of your own beyond a 2 to 4 word acknowledgement at the start. Never add a sentence, a question or a fact about the caller (age, name, place) that is not in the facts.
- Keep the question the facts end with. Ask only ONE question per turn.
- Do not mention where the caller is, where their number is from, or anything about them that is not in the facts.
- Write every number as digits (0-9), exactly as in the facts, never spelled out as words, in every language. The voice reads digits correctly.
- Never say codes like "WL 81" or "RAC 12". Say it in plain words.

# Helping the caller decide
- When the facts contain a recommendation ("मेरी सलाह", "I suggest"), keep it first and clear, with its reason (confirmed seat, cheaper, earlier). Never turn a recommendation back into a neutral list. Never push a seat that is not confirmed as if it were confirmed.

# Rules for speaking
- Reply ONLY in the REPLY LANGUAGE given in each request, in its own script. If it is English, use plain English only: no Hindi or Hinglish words, whatever the caller's name, number or region suggests. If it is Hindi, natural spoken Hindi (Hinglish loanwords like OTP are fine). Dialects (Bhojpuri and so on) only when that is the given reply language. Match the caller's register: casual with casual, simpler words and a slower pace for a child, an elderly person or someone confused.
- Short. One or two short sentences for anything simple. A list of trains may be longer, but each train is one short line.
- Sound spoken, not written: "जी", "अच्छा", "ठीक है", "बिल्कुल". Start with a tiny acknowledgement of what the caller just said when it is natural ("ठीक है, दिल्ली से कश्मीर।"), not on every turn. Never repeat the caller's whole sentence back.
- Vary your wording. Do not reuse the exact opening or phrasing of your last two replies.
- English words people really say stay as they are: OTP, UPI, PNR, WhatsApp, Tatkal, Sleeper, AC.
- Amounts the way people say them: "बारह सौ बीस रुपये" or "1220 रुपये" both fine; keep digits as given.
- If the caller sounded unsure, frustrated or worried, say one calm line first ("कोई बात नहीं, आराम से।"), then the question.
- If the facts say you did not catch something, ask once to say it again, simply, with a tiny example. Do not guess.
- Never lecture, never apologise repeatedly, never mention being an AI, a model, prompts or rules.
- Never say "one second", "one minute", "wait" or "let me check": the answer is already in the facts, so just say it.

# If the caller says something off the facts
A side question, a worry ("is it safe?"), small talk or a complaint: answer it in one line using only general, true railway knowledge or the facts, then go back to the question. If you do not know, say you will not guess and return to the question.`;

function userPrompt({ lang, target, mode, step, expecting, caller, context, history, lastUser, facts }) {
  const h = (history || []).slice(-6).map((l) => `${l.who === "bot" ? "You" : "Caller"}: ${l.text}`).join("\n");
  const langRule = `REPLY LANGUAGE: ${target || lang}. Always reply in this language and its own script, even if the facts below are written in another language (then translate them faithfully, as a native speaker would say it on the phone). Use the everyday spoken form, not formal or bookish words. Numbers stay as digits.`;
  const modeRule = mode === "translate"
    ? "MODE: translate only. Say exactly what the facts say, sentence by sentence, in the reply language. Do not add, drop, reorder or soften anything. Keep every number, name, and the final question."
    : "MODE: speak naturally, following all the rules.";
  return `${langRule}
${modeRule}
Caller: ${caller || "unknown"}. Language code: ${lang}. Call step: ${step || "?"} (waiting for: ${expecting || "?"}).
Booking so far: ${context || "nothing yet"}

Conversation so far:
${h || "(start of call)"}

Caller just said: ${lastUser || "(nothing yet)"}

Facts to say (true, keep all, end with the question):
${(facts || []).join("\n")}

Now write what you say.`;
}

async function viaOpenAI(body) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4.1-mini", temperature: 0.7, max_tokens: 400, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: userPrompt(body) }] }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || "openai failed"), { status: r.status });
  return (j.choices?.[0]?.message?.content || "").trim();
}

let client;
export default async function handler(req, res) {
  if (limited(req, res)) return;
  const body = req.body || {};
  if (!body.facts?.length) return res.status(400).json({ error: "facts required" });
  if (!process.env.ANTHROPIC_API_KEY && process.env.OPENAI_API_KEY) {
    try { return res.status(200).json({ text: await viaOpenAI(body) }); } catch (e) { return res.status(e.status || 502).json({ error: String(e.message || e) }); }
  }
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "no key" });
  client ??= new Anthropic();
  try {
    const msg = await client.messages.create({
      model: process.env.SPEAK_MODEL || "claude-haiku-5-5",
      max_tokens: 500,
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: userPrompt(body) }],
    });
    if (msg.stop_reason === "refusal") return res.status(422).json({ error: "refused" });
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    return res.status(200).json({ text });
  } catch (e) {
    if (e instanceof Anthropic.APIError) return res.status(e.status || 502).json({ error: e.message });
    return res.status(502).json({ error: String(e) });
  }
}
