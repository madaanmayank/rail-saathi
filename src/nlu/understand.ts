// Understanding: the LLM (if a key is set on the server) first, the rule parser as the fallback.
import { parse, type Parsed } from "./rules";
import { attempt, getHealth } from "@/services/mode";
import { CITIES, STATION_NAMES } from "@/data/places";
import type { Lang } from "@/lang/languages";

const PLACE_IDS = new Set([...CITIES.map((c) => c.id), ...Object.keys(STATION_NAMES)]);

function clean(p: Partial<Parsed>, fallback: Parsed): Parsed {
  const out: Parsed = { ...fallback, source: "llm" };
  if (p.intent) out.intent = p.intent;
  for (const k of ["from", "to"] as const) if (p[k] && PLACE_IDS.has(p[k]!)) out[k] = p[k];
  if (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date)) out.date = p.date;
  for (const k of ["pax", "choice", "age"] as const) if (typeof p[k] === "number" && p[k]! > 0 && p[k]! < 120) out[k] = p[k];
  if (typeof p.lower === "boolean") out.lower = p.lower || fallback.lower;
  if (p.cls && ["SL", "3A", "2A", "1A", "CC"].includes(p.cls)) out.cls = p.cls;
  if (p.time && ["morning", "afternoon", "evening", "night", "any"].includes(p.time)) out.time = p.time;
  if (p.kind && ["any", "rajdhani", "fast"].includes(p.kind)) out.kind = p.kind;
  if (p.name) out.name = p.name;
  if (p.gender === "M" || p.gender === "F") out.gender = p.gender;
  if (p.lang) out.lang = p.lang;
  return out;
}

export async function understand(text: string, lang: Lang, expecting: string, today: string): Promise<Parsed> {
  const rules = parse(text, lang, expecting);
  const live = getHealth().llm
    ? async () => {
        const r = await fetch("/api/nlu", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, lang, expecting, today, places: [...PLACE_IDS] }),
        });
        if (!r.ok) throw new Error("nlu " + r.status);
        return clean(await r.json(), rules);
      }
    : null;
  return attempt("Understanding", live, () => rules, 4500, true);
}
