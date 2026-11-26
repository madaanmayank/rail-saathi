// Understanding through Claude. Optional: without ANTHROPIC_API_KEY the app uses its rule parser.
import Anthropic from "@anthropic-ai/sdk";

const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "from", "to", "date", "pax", "lower", "cls", "time", "kind", "choice", "name", "age", "gender", "lang"],
  properties: {
    intent: { type: "string", enum: ["book", "yes", "no", "choose", "status", "cancel", "where", "human", "change", "repeat", "more", "lang", "unknown"] },
    from: nullable({ type: "string" }),
    to: nullable({ type: "string" }),
    date: nullable({ type: "string" }),
    pax: nullable({ type: "integer" }),
    lower: nullable({ type: "boolean" }),
    cls: nullable({ type: "string", enum: ["SL", "3A", "2A", "1A", "CC"] }),
    time: nullable({ type: "string", enum: ["morning", "afternoon", "evening", "night", "any"] }),
    kind: nullable({ type: "string", enum: ["any", "rajdhani", "fast"] }),
    choice: nullable({ type: "integer" }),
    name: nullable({ type: "string" }),
    age: nullable({ type: "integer" }),
    gender: nullable({ type: "string", enum: ["M", "F"] }),
    lang: nullable({ type: "string", enum: ["hi", "bho", "en", "bn", "mr", "ta", "te", "kn", "gu", "pa"] }),
  },
};

const SYSTEM = `You extract booking details from what a caller said to an Indian Railways ticket assistant.
Callers speak Hindi, Hinglish, Bhojpuri, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Punjabi or English, often mixed, and speech-to-text may be imperfect.
Return only what the caller actually said. Use null for anything not said; never guess a place or date.
"from"/"to" must be one of the given place ids (city ids like "patna", or station codes like "RJPB"). Prefer a station code only if a specific station was named.
"date" is YYYY-MM-DD, resolved against today's date; "before a festival" means about 3 days before it (Diwali 2026-11-08, Chhath 2026-11-15).
"lower" is true if they want a lower berth or mention an elderly parent needing one.
"choice" is 1-3 when they pick an option ("doosri wali" = 2).
"intent": yes/no for confirmations, choose for picking an option, status/cancel/where for an existing ticket, human to talk to a person, lang if they ask to switch language (set "lang"), book for anything that gives trip details.`;

let client;
export default async function handler(req, res) {
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "no key" });
  const { text, lang, expecting, today, places } = req.body || {};
  if (!text) return res.status(400).json({ error: "text required" });
  client ??= new Anthropic();
  try {
    const msg = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 1024,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: `Today: ${today}. Current language: ${lang}. The assistant is waiting for: ${expecting}.\nPlace ids: ${(places || []).join(", ")}\nCaller said: ${text}`,
      }],
    });
    if (msg.stop_reason === "refusal") return res.status(422).json({ error: "refused" });
    const block = msg.content.find((b) => b.type === "text");
    const out = JSON.parse(block?.text || "{}");
    for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
    return res.status(200).json(out);
  } catch (e) {
    if (e instanceof Anthropic.APIError) return res.status(e.status || 502).json({ error: e.message });
    return res.status(502).json({ error: String(e) });
  }
}
