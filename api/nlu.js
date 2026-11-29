// Understanding through Claude. Optional: without ANTHROPIC_API_KEY the app uses its rule parser.
import { limited } from "./_limit.js";
import Anthropic from "@anthropic-ai/sdk";

const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "from", "to", "date", "pax", "lower", "cls", "time", "kind", "choice", "name", "age", "gender", "lang", "reply", "near", "near_place", "near_slot", "berth"],
  properties: {
    intent: { type: "string", enum: ["book", "yes", "no", "choose", "status", "cancel", "where", "human", "change", "repeat", "slow", "wait", "stop", "price", "dontknow", "cheapest", "fastest", "anyone", "more", "lang", "question", "chat", "noise", "unknown"] },
    reply: nullable({ type: "string" }),
    berth: { type: "string", enum: ["LB", "MB", "UB", "SL", "SU", "any", "none"] },
    near: { type: "array", items: { type: "string" } },
    near_place: { type: "string" },
    near_slot: { type: "string", enum: ["to", "from", "none"] },
    from: nullable({ type: "string" }),
    to: nullable({ type: "string" }),
    date: nullable({ type: "string" }),
    pax: nullable({ type: "integer" }),
    lower: nullable({ type: "boolean" }),
    cls: nullable({ type: "string", enum: ["SL", "3A", "2A", "1A", "CC", "2S"] }),
    time: nullable({ type: "string", enum: ["morning", "afternoon", "evening", "night", "any"] }),
    kind: nullable({ type: "string", enum: ["any", "rajdhani", "fast"] }),
    choice: nullable({ type: "integer" }),
    name: nullable({ type: "string" }),
    age: nullable({ type: "integer" }),
    gender: nullable({ type: "string", enum: ["M", "F"] }),
    lang: nullable({ type: "string", enum: ["hi", "bho", "en", "bn", "mr", "ta", "te", "kn", "gu", "pa"] }),
  },
};

const SYSTEM = `You are the ears of Rail Saathi, a female voice assistant that books Indian Railways tickets on a phone call.
Callers are often poor, elderly, children or people who never went to school. They speak Hindi, Hinglish, Bhojpuri, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Punjabi or English, often mixed, and speech-to-text is imperfect.
You get the conversation so far, the step the call is on, and what the caller just said. Read it the way a patient human agent would.

Fill the fields with only what the caller actually said in this turn (use the conversation to resolve "wahi", "same", "doosri wali"). Use null for anything not said; never guess.
- "from"/"to": the place name in plain English spelling (e.g. "Patna", "Rohtak", "New Delhi", "Anand Vihar"), as the caller meant it. Fix obvious speech-to-text slips of Indian place names.
- "near": when the place the caller wants to go to (or start from) is NOT itself a railway station town (a hill town, a region like Kashmir or Ladakh, a village, a tourist spot), set "near" to the 2-3 nearest major railway stations people actually use, nearest first, in plain English spelling (Kashmir -> ["Jammu Tawi"], Shimla -> ["Kalka","Chandigarh"], Pahalgam -> ["Jammu Tawi","Pathankot"]), "near_place" to the place as the caller said it, and "near_slot" to "to" or "from". Leave "to"/"from" null in that case. Use an empty array, empty string and "none" when the place is a station town (Delhi, Patna, Rohtak).
- "cls": the class they want (SL sleeper, 3A third AC, 2A second AC, 1A first AC, CC chair car, 2S second sitting); "AC" alone means 3A. "berth": LB lower, MB middle, UB upper, SL side lower, SU side upper, "any" if they say any/whatever, else "none".
- "date": YYYY-MM-DD resolved against today; "before a festival" means about 3 days before it (Diwali 2026-11-08, Chhath 2026-11-15).
- "pax": number of travellers. "lower": true for a lower berth or an elderly parent. "choice": which option they picked (1-based).
- "name"/"age"/"gender": a passenger's details when the step asks for them.
- "intent":
  yes / no: answers to the question asked. choose: picks an option. book: gives trip details. change: wants to change something already given.
  repeat: asks to hear the last thing again ("kya bola", "phir se boliye", "samjha nahi", "dobara"). slow: asks to speak slower. wait: asks to hold on.
  status: asks if the ticket is confirmed / PNR / seat number. cancel: wants to cancel (set "name" if one passenger is named). where: asks where the train is or the platform.
  stop: wants to end the call. human: wants a person. price: asks the fare. dontknow: does not know the answer.
  cheapest / fastest / anyone: how to pick a train. more: wants other options. lang: asks for another language (set "lang").
- "lang": ALWAYS set it to the language the caller is actually speaking in this turn, whatever the script it arrived in. Speech-to-text often writes Punjabi, Bhojpuri, Marathi or Gujarati in Devanagari or Latin letters (e.g. "सानूं कल अमृतसर जाणा है" or "saanu kal amritsar jaana ae" is Punjabi, "pa"). Hindi or Hinglish is "hi", plain English is "en". Use null only when the turn is too short to tell (a number, "haan", a name).
  question: asks something you can answer (how this works, is it safe, refund, Tatkal, what is RAC, what was just said).
  chat: small talk, thanks, a complaint, or something off topic.
  noise: the text is gibberish, unrelated words, the assistant's own voice, or clearly a speech-to-text error (e.g. "koi screen nahi mili aur din dikh").
- "reply": only for question, chat, noise, dontknow, or when the caller is confused. One or two short spoken sentences in the caller's language and dialect (simple words, female first person: "main dekh rahi hoon"), written in that language's script, that respond naturally and then ask the current question again in a simpler way. For noise, say you did not catch it and re-ask simply. Never invent train, fare or seat facts. Otherwise null.`;

function userPrompt({ text, lang, expecting, today, step, context, history }) {
  const h = (history || []).slice(-8).map((l) => `${l.who === "bot" ? "Assistant" : "Caller"}: ${l.text}`).join("\n");
  return `Today: ${today}. Caller's language so far: ${lang}. Step: ${step || "?"}, waiting for: ${expecting}.
Booking so far: ${context || "nothing yet"}
Conversation:
${h || "(start)"}

Caller just said: ${text}`;
}

function tidy(out) {
  for (const k of Object.keys(out)) if (out[k] === null || out[k] === "" || out[k] === "none" || (Array.isArray(out[k]) && !out[k].length)) delete out[k];
  return out;
}

// OpenAI path, used when OPENAI_API_KEY is set and no Anthropic key is.
async function viaOpenAI(body) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      temperature: 0,
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: userPrompt(body) }],
      response_format: { type: "json_schema", json_schema: { name: "booking", strict: true, schema: SCHEMA } },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || "openai failed"), { status: r.status });
  return tidy(JSON.parse(j.choices?.[0]?.message?.content || "{}"));
}

let client;
export default async function handler(req, res) {
  if (limited(req, res)) return;
  const body = req.body || {};
  if (!body.text) return res.status(400).json({ error: "text required" });
  if (!process.env.ANTHROPIC_API_KEY && process.env.OPENAI_API_KEY) {
    try { return res.status(200).json(await viaOpenAI(body)); }
    catch (e) { return res.status(e.status || 502).json({ error: String(e.message || e) }); }
  }
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "no key" });
  
  client ??= new Anthropic();
  try {
    // Haiku answers in well under a second, which a phone call needs. NLU_MODEL can switch it (e.g. claude-opus-5-5).
    const model = process.env.NLU_MODEL || "claude-haiku-5-5";
    const msg = await client.messages.create({
      model,
      max_tokens: 1024,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: userPrompt(body),
      }],
    });
    if (msg.stop_reason === "refusal") return res.status(422).json({ error: "refused" });
    const block = msg.content.find((b) => b.type === "text");
    return res.status(200).json(tidy(JSON.parse(block?.text || "{}")));
  } catch (e) {
    if (e instanceof Anthropic.APIError) return res.status(e.status || 502).json({ error: e.message });
    return res.status(502).json({ error: String(e) });
  }
}
