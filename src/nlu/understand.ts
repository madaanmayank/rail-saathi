// Understanding: Claude reads each turn with the whole conversation (if a key is set on the server).
// The rule parser is the fallback, and still supplies family words, regions and spoken digits.
import { parse, type Parsed } from "./rules";
import { attempt, getHealth } from "@/services/mode";
import { CITIES, STATION_NAMES } from "@/data/places";
import { findStations } from "@/data/stations";
import type { Lang } from "@/lang/languages";

export interface TurnContext { step: string; expecting: string; context: string; history: { who: "bot" | "user"; text: string }[] }

// "Patna" -> "patna", "Rajendra Nagar" -> "RJPB", "Rohtak" -> "g:ROHTAK"
// New city names that the 2016 timetable still has under the old ones.
const RENAMED: Record<string, string> = {
  mysuru: "mysore", bengaluru: "bangalore", mangaluru: "mangalore", belagavi: "belgaum", kalaburagi: "gulbarga", hubballi: "hubli",
  prayagraj: "allahabad", gurugram: "gurgaon", puducherry: "pondicherry", "ayodhya dham": "ayodhya", "pt deen dayal upadhyaya": "mughalsarai",
};
export function placeId(name: string | null | undefined): string | undefined {
  if (!name) return undefined;
  let n = name.toLowerCase().trim();
  n = RENAMED[n] ?? n;
  name = RENAMED[name.toLowerCase().trim()] ?? name;
  const city = CITIES.find((c) => c.id === n || c.name.en.toLowerCase() === n || c.aliases.includes(n));
  if (city) return city.id;
  const st = Object.entries(STATION_NAMES).find(([code, v]) => code.toLowerCase() === n || v.en.toLowerCase() === n || v.aliases.includes(n));
  if (st) return st[0];
  return findStations(name)[0]?.id ?? findStations(name.split(/\s+/)[0])[0]?.id;
}

function fromLlm(p: Record<string, any>, rules: Parsed): Parsed {
  // Claude is trusted for what was said; rules only add what Claude doesn't return.
  const out: Parsed = { intent: p.intent ?? "unknown", source: "llm", relations: rules.relations, assist: rules.assist, divyang: rules.divyang, region: rules.region, self: rules.self, digits: rules.digits, candidates: rules.candidates };
  const from = placeId(p.from), to = placeId(p.to);
  if (from) out.from = from;
  if (to) out.to = to;
  if (p.to && !to && rules.to) out.to = rules.to;
  if (p.from && !from && rules.from) out.from = rules.from;
  if (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date)) out.date = p.date;
  for (const k of ["pax", "choice", "age"] as const) if (typeof p[k] === "number" && p[k] > 0 && p[k] < 120) out[k] = p[k];
  if (typeof p.lower === "boolean") out.lower = p.lower || rules.lower;
  if (rules.assist || rules.divyang) out.lower = true;
  if (["LB", "MB", "UB", "SL", "SU", "any"].includes(p.berth)) out.berth = p.berth; else if (rules.berth) out.berth = rules.berth;
  if (p.cls && ["SL", "3A", "2A", "1A", "CC", "2S"].includes(p.cls)) out.cls = p.cls;
  if (p.time && ["morning", "afternoon", "evening", "night", "any"].includes(p.time)) out.time = p.time;
  if (p.kind && ["any", "rajdhani", "fast"].includes(p.kind)) out.kind = p.kind;
  if (p.name) out.name = p.name;
  // Gender is never guessed from a name: only what the caller said (or a relation like "wife") counts.
  if (p.lang) out.lang = p.lang;
  if (p.reply) out.reply = p.reply;
  // Where it isn't a station: our table first, otherwise the nearest railheads Claude names for the place.
  out.nearby = rules.nearby;
  if (!out.nearby && Array.isArray(p.near) && p.near.length && ((p.near_slot ?? "to") === "from" ? !out.from : !out.to)) {
    const ids = [...new Set(p.near.map((n: string) => placeId(n)).filter(Boolean))].slice(0, 3) as string[];
    if (ids.length) { out.nearby = { label: p.near_place || (p.near_slot === "from" ? p.from : p.to) || "", ids, slot: p.near_slot === "from" ? "from" : "to" }; if (out.intent === "unknown") out.intent = "book"; }
  }
  if (out.nearby) { if (out.nearby.slot === "to") delete out.to; else delete out.from; }
  // Claude may call a trip answer "unknown" when it only carries details; treat details as booking info.
  if (out.intent === "unknown" && (out.to || out.from || out.date || out.pax)) out.intent = "book";
  if (out.intent === "unknown" && rules.intent !== "unknown") out.intent = rules.intent;
  return out;
}

export async function understand(text: string, lang: Lang, ctx: TurnContext, today: string, offline = false): Promise<Parsed> {
  const rules = parse(text, lang, ctx.expecting);
  // Spoken OTP digits are exact; no need to wait for the model.
  if (ctx.expecting === "otp" && rules.digits && rules.digits.length >= 6) return rules;
  // Passenger details (name, age, gender) read cleanly by rules: no need to wait for the model.
  if (["pax_name", "pax_age", "pax_gender"].includes(ctx.step) && (rules.age || rules.gender || (rules.name && ctx.step === "pax_name"))) return rules;
  const live = !offline && getHealth().llm
    ? async () => {
        const r = await fetch("/api/nlu", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, lang, today, ...ctx }),
        });
        if (!r.ok) throw new Error("nlu " + r.status);
        return fromLlm(await r.json(), rules);
      }
    : null;
  return attempt("Understanding", live, () => rules, 9000, true);
}
