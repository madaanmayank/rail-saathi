// Live-or-mock switch. Every outside service goes through `attempt`, which times out and falls back
// to the local mock, and reports what happened so the screen can show "Live", "Mock" or "Fell back".
export type Mode = "auto" | "live" | "mock";
export type Source = "live" | "mock" | "snapshot" | "fallback";

const MODE_KEY = "railsaathi.mode";

export function getMode(): Mode {
  const p = new URLSearchParams(window.location.search).get("mode");
  if (p === "mock" || p === "live" || p === "auto") return p;
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m === "mock" || m === "live" || m === "auto") return m;
  } catch { /* ignore */ }
  return "auto";
}

export function setMode(m: Mode): void {
  try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ }
  const url = new URL(window.location.href);
  url.searchParams.delete("mode");
  window.history.replaceState(null, "", url);
}

export interface Health { llm: boolean; llmName?: string; stt: boolean; tts: boolean; checked: boolean; voiceIssue?: string }
let health: Health = { llm: false, stt: false, tts: false, checked: false };

export async function checkHealth(): Promise<Health> {
  if (getMode() === "mock") return (health = { llm: false, stt: false, tts: false, checked: true });
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch("/api/health", { signal: ctrl.signal });
    clearTimeout(timer);
    const j = await r.json();
    health = { llm: !!j.llm, llmName: j.llmName ?? undefined, stt: !!j.sarvam, tts: !!j.sarvam, checked: true, voiceIssue: j.sarvamReason };
  } catch {
    health = { llm: false, stt: false, tts: false, checked: true };
  }
  return health;
}

export function getHealth(): Health {
  return health;
}

// Sarvam stopped working mid-session (credits ran out, network): switch to the browser voice for the rest of it, and say so once.
const healthListeners = new Set<(h: Health) => void>();
export function onHealth(l: (h: Health) => void): () => void { healthListeners.add(l); return () => healthListeners.delete(l); }
export function voiceDown(reason: string): void {
  if (!health.tts && !health.stt) return;
  health = { ...health, tts: false, stt: false, voiceIssue: reason };
  report("Sarvam voice", "fallback", `${reason}; using the browser voice`);
  healthListeners.forEach((l) => l(health));
}

export interface ServiceEvent { service: string; source: Source; detail?: string; at: number }
type Listener = (e: ServiceEvent) => void;
const listeners = new Set<Listener>();
export function onService(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function report(service: string, source: Source, detail?: string): void {
  const e = { service, source, detail, at: Date.now() };
  listeners.forEach((l) => l(e));
}

export async function attempt<T>(service: string, live: (() => Promise<T>) | null, mock: () => T | Promise<T>, timeoutMs = 4000, quietMock = false): Promise<T> {
  if (!live || getMode() === "mock") {
    const v = await mock();
    if (!quietMock) report(service, "mock");
    return v;
  }
  try {
    const v = await Promise.race([
      live(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
    ]);
    report(service, "live");
    return v;
  } catch (err) {
    report(service, "fallback", String((err as Error).message ?? err));
    const v = await mock();
    return v;
  }
}
