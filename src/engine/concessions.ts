// Concessions and quotas, in one place so the rules are easy to read and change.
// SIMULATED: the percentages and ages below follow the long-standing Indian Railways pattern but are placeholders.
// Check the current rules with Indian Railways before a real launch (senior fare concession in particular has been paused at times).
import type { Passenger } from "@/store/profiles";

export type ConcessionKind = "senior" | "divyang";

export const POLICY = {
  senior: { menAge: 60, womenAge: 58, menPct: 40, womenPct: 50 }, // fare concession
  divyang: { pct: 50 }, // Divyangjan concession, shown at boarding with the certificate or ID
  lowerBerthQuota: { menAge: 60, womenAge: 45 }, // lower berths held for seniors and women 45+
  ladiesChildAge: 12, // ladies quota: women travelling alone or with children under this age
};

export function concessionOf(p: Passenger): ConcessionKind | null {
  if (p.divyang) return "divyang";
  const s = POLICY.senior;
  if ((p.gender === "M" && p.age >= s.menAge) || (p.gender === "F" && p.age >= s.womenAge)) return "senior";
  return null;
}

export function concessionPct(p: Passenger): number {
  const k = concessionOf(p);
  if (k === "divyang") return POLICY.divyang.pct;
  if (k === "senior") return p.gender === "F" ? POLICY.senior.womenPct : POLICY.senior.menPct;
  return 0;
}

// What one passenger pays. Tatkal has no concession.
export function paxFare(base: number, p: Passenger, quota: string = "GN"): number {
  const pct = quota === "TQ" ? 0 : concessionPct(p);
  return pct ? Math.round((base * (1 - pct / 100)) / 5) * 5 : base;
}

export function lowerBerthEligible(p: Passenger): boolean {
  return (p.gender === "M" && p.age >= POLICY.lowerBerthQuota.menAge) || (p.gender === "F" && p.age >= POLICY.lowerBerthQuota.womenAge);
}

// A woman travelling alone or with children: everyone else in the group is a woman or a child.
export function ladiesQuota(passengers: Passenger[]): boolean {
  const adultWomen = passengers.filter((p) => p.gender === "F" && p.age >= 18);
  return adultWomen.length > 0 && passengers.every((p) => p.gender === "F" || p.age < POLICY.ladiesChildAge);
}
