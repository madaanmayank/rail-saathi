// Tappable reply suggestions, written by Claude from what the assistant just said. Optional: without ANTHROPIC_API_KEY the app
// falls back to a small fixed set. An empty list is a valid answer: it means "nothing useful to suggest here".
import { limited } from "./_limit.js";
import Anthropic from "@anthropic-ai/sdk";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["suggestions"],
  properties: { suggestions: { type: "array", items: { type: "string" } } },
};

const SYSTEM = `You write tappable reply suggestions for a caller using Rail Saathi, an Indian train-ticket assistant on a phone call or WhatsApp.
You get what the assistant just said, the step the call is on, what the assistant expects next, and the booking so far.
Return 0 to 3 short things the caller could plausibly say next.

Rules:
- They must answer or follow on from the assistant's LAST message. Never repeat the opening menu once the conversation has moved on.
- Write them in the caller's language and script, first person, spoken style. Short: under 8 words, except a trip in one sentence or passenger details.
- Asked a class: offer three of Sleeper, Third AC, Chair Car, Second Sitting, and always include one sitting class. Asked which train: "the first one", "the cheapest", or a sensible alternative.
- Asked for a name, age and gender: an example like "Ramesh Kumar, 45, male"; two people at once is a good second option.
- A yes/no question: the yes and the no, plus one useful third option only if natural.
- After the assistant read out a ticket status or train location: things people really ask next (where is the train, cancel one passenger, book the return).
- After a cancellation, refund or complaint: one or two natural follow-ups, or nothing.
- Return an EMPTY list when no suggestion helps: the assistant is saying goodbye, the caller must enter an OTP or pay on their phone, a complaint was only noted, or the assistant is just thinking.
- Use ordinary Indian names and places. Dates: only "tomorrow" (or its translation) or dates that appear in the booking so far, or a date within the next two weeks from today.
- Never invent facts about the caller's ticket. Never suggest paying, confirming a purchase, or sharing an OTP or PIN.
- Distinct options, no duplicates, no numbering.`;

function userPrompt({ lang, step, expecting, lastBot, context, history, today }) {
  const h = (history || []).slice(-4).map((l) => `${l.who === "bot" ? "Assistant" : "Caller"}: ${l.text}`).join("\n");
  return `Today: ${today}. Caller's language: ${lang}. Step: ${step || "?"}. The assistant expects: ${expecting || "?"}.
Booking so far: ${context || "nothing yet"}
Recent conversation:
${h || "(start)"}

The assistant's last message:
${lastBot}

What could the caller say next?`;
}

let client;
export default async function handler(req, res) {
  if (limited(req, res, 120)) return;
  const body = req.body || {};
  if (!body.lastBot) return res.status(400).json({ error: "lastBot required" });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "no key" });
  client ??= new Anthropic();
  try {
    const msg = await client.messages.create({
      model: process.env.SUGGEST_MODEL || process.env.NLU_MODEL || "claude-haiku-5-5",
      max_tokens: 400,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: userPrompt(body) }],
    });
    const block = msg.content.find((b) => b.type === "text");
    const out = JSON.parse(block?.text || "{}");
    const list = (Array.isArray(out.suggestions) ? out.suggestions : [])
      .map((x) => String(x).trim()).filter(Boolean)
      .filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
    return res.status(200).json({ suggestions: list });
  } catch (e) {
    return res.status(e instanceof Anthropic.APIError ? e.status || 502 : 502).json({ error: String(e.message || e) });
  }
}
