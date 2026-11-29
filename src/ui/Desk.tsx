// The booking window: the form an agent would fill, filling itself as the caller talks.
// English throughout (this side is for the viewer); the phone stays in the caller's language.
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Conversation } from "./useConversation";
import { classLabel, dateLabel, placeLabel, quotaOf, seatColour, type Session, type Step } from "@/dialog/engine";
import { hhmm, type Option } from "@/engine/rail";
import { FEATURES, type FeatureId } from "@/dialog/features";
import { concessionOf, concessionPct, paxFare } from "@/engine/concessions";

const SECTIONS = ["IRCTC account", "Trip", "Train", "Passengers", "Payment", "Ticket"] as const;

export function stageOf(step: Step): number {
  if (step.startsWith("id_")) return 0;
  if (["options", "alt", "tatkal_q", "wl_q", "retry_q"].includes(step)) return 2;
  if (["pax_saved_q", "digilocker_q", "digilocker_wait", "pax_name", "pax_age", "pax_gender"].includes(step)) return 3;
  if (["readback", "pin", "paying"].includes(step)) return 4;
  if (["booked", "wa_cancel_q", "return_q"].includes(step)) return 5;
  return 1;
}

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25 } };
// A row that was just heard: slides in with a green ring that fades, so a reviewer sees what changed.
const pop = { initial: { opacity: 0, y: 8, boxShadow: "0 0 0 3px rgba(31, 157, 85, 0.6)" }, animate: { opacity: 1, y: 0, boxShadow: "0 0 0 0px rgba(31, 157, 85, 0)" }, transition: { duration: 1.1, ease: "easeOut" as const } };

function Field({ label, value, live }: { label: string; value?: string | number | null; live?: boolean }) {
  return (
    // Re-mounts when the value changes, so a field that was just heard flashes once.
    <motion.div key={value ? `v-${value}` : "empty"} className={`field ${value ? "set" : ""} ${live && !value ? "live" : ""}`}
      initial={value ? { boxShadow: "0 0 0 3px rgba(31, 157, 85, 0.55)", scale: 1.04 } : false}
      animate={{ boxShadow: "0 0 0 0px rgba(31, 157, 85, 0)", scale: 1 }} transition={{ duration: 0.9, ease: "easeOut" }}>
      <span>{label}</span>
      <AnimatePresence mode="popLayout">
        {value ? <motion.b key={String(value)} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}>{value}</motion.b> : <i>{live ? "listening…" : "—"}</i>}
      </AnimatePresence>
    </motion.div>
  );
}

function Seat({ o }: { o: Option }) {
  const c = seatColour(o);
  const a = o.avail;
  const word = c === "green" ? `Confirmed${a.status === "AVL" ? ` · ${a.count} left` : ""}` : a.status === "RAC" ? "RAC, seat likely" : a.status === "WL" ? `Waitlist · ${Math.round(a.chance * 100)}% chance` : "Full";
  return <span className={`chip ${c}`}><i />{word}</span>;
}

function latest(s: Session): [FeatureId, string] | undefined {
  const e = Object.entries(s.features);
  return e.length ? (e[e.length - 1] as [FeatureId, string]) : undefined;
}

// Features appear only when they happen in this call, one card each, newest last.
export function FeaturePanel({ c }: { c: Conversation }) {
  const used = Object.entries(c.session?.features ?? {}) as [FeatureId, string][];
  if (!used.length) return null;
  const last = used[used.length - 1][0];
  return (
    <div className="feats">
      <div className="feats-h"><b>Features used in this call</b></div>
      <div className="feats-grid">
        <AnimatePresence initial={false}>
          {used.map(([id, detail]) => (
            <motion.div layout key={id} className={`feat on ${last === id ? "last" : ""}`} initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.3 }}>
              <b><i>✓</i>{FEATURES.find((f) => f.id === id)?.title}</b>
              <span>{detail}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function Desk({ c }: { c: Conversation }) {
  const s = c.session;
  const idStep = !!s && s.step.startsWith("id_");
  const idDone = !!s && (!!s.idVerified || s.profile.passengers.some((p) => p.verified && !s.passengers.includes(p)) || (!s.kyc && !idStep));
  const now = s ? (idStep && s.afterId ? 4 : stageOf(s.step)) : -1;
  const ended = s && ["ended", "handoff"].includes(s.step);
  const state = (i: number) => (!s ? "todo" : i === 0 ? (idStep ? "now" : idDone ? "done" : "todo") : i < now || (i === 5 && s.booking) ? "done" : i === now && !ended ? "now" : i === now ? "done" : "todo");

  // Keep the step being filled in view: as the call moves on (trip, trains, passengers, payment), the panel scrolls to it.
  const body = useRef<HTMLDivElement>(null);
  const filled = s ? [s.slots.from, s.slots.to, s.slots.date, s.slots.pax, s.slots.cls, s.options?.length, s.passengers.length, s.booking?.pnr].join("|") : "";
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const t = window.setTimeout(() => {
      const secs = el.querySelectorAll<HTMLElement>(".sec.now, .sec.done");
      const target = el.querySelector<HTMLElement>(".sec.now") ?? secs[secs.length - 1];
      if (!target) return;
      const top = target.offsetTop - 12; // .desk-body is position: relative
      el.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }, 120);
    return () => window.clearTimeout(t);
  }, [now, filled]);

  return (
    <div className="desk">
      <div className="desk-proto" role="note">
        <span className="proto-tag">Prototype only</span>
        <p><b>This panel is for reviewers.</b> It shows what the assistant is doing behind the call. A real caller only hears a phone call: they never see this screen.</p>
      </div>
      <div className="desk-bar">
        <span className="lights"><i /><i /><i /></span>
        <span className="desk-title">Rail Saathi · Live call</span>
        <span className="desk-status">{!s ? "Waiting for a call" : c.listening ? "● Listening" : c.busy ? "Understanding…" : c.speaking ? "Speaking" : ended ? "Call ended" : "On call"}</span>
      </div>
      {s && latest(s) && (
        <AnimatePresence mode="popLayout">
          <motion.div key={latest(s)![0] + latest(s)![1]} className="feat-banner" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
            <span className="feat-dot">✦</span><b>{FEATURES.find((f) => f.id === latest(s)![0])?.title}</b><span className="feat-line">{latest(s)![1]}</span>
          </motion.div>
        </AnimatePresence>
      )}
      <div className="desk-body" ref={body}>
        {!s && (
          <div className="desk-empty">
            <b>No forms. The caller just talks.</b>
            <span>Start the call and just talk.</span>
          </div>
        )}
        {s && s.task === "service" ? <ServiceView s={s} /> : SECTIONS.map((name, i) => (
          <section key={name} className={`sec ${state(i)}`}>
            <header>
              <span className="num">{state(i) === "done" ? "✓" : i + 1}</span>
              <b>{name}</b>
              <span className="sec-state">{state(i) === "now" ? "Filling by voice" : state(i) === "done" ? "Done" : i === 0 && s ? "Before payment" : ""}</span>
            </header>
            {s && state(i) !== "todo" && <div className="sec-body">{renderSection(i, s, c)}</div>}
          </section>
        ))}
        {s && <CrmCard s={s} />}
      </div>
    </div>
  );
}

function renderSection(i: number, s: Session, c: Conversation) {
  const live = !c.speaking;
  if (i === 0) {
    const me = s.profile.passengers.find((p) => p.verified);
    if (!s.kyc && !me) return <motion.p className="muted" {...fade}>Confirmed once, just before payment.</motion.p>;
    const who = s.kyc ?? me!;
    const otpDone = !["id_confirm", "id_otp"].includes(s.step);
    return (
      <div className="grid3">
        <Field label="IRCTC account for this number" value={who.name} />
        <Field label="Caller confirmed" value={s.step === "id_confirm" ? "" : "Yes"} live={s.step === "id_confirm"} />
        <Field label="OTP" value={s.step === "id_confirm" ? "" : otpDone ? "Verified" : "SMS sent"} live={s.step === "id_otp"} />
      </div>
    );
  }
  if (i === 1) {
    const sl = s.slots;
    const ask = !sl.to ? "to" : !sl.from ? "from" : !sl.date ? "date" : !sl.pax ? "pax" : "time";
    const t = sl.time === "any" ? "Any time" : sl.time ? sl.time[0].toUpperCase() + sl.time.slice(1) : "";
    return (
      <>
        {(s.step === "region_pick" || s.step === "confirm_place") && (
          <div className="pick-row">{(s.regionChoices ?? s.placeCandidates ?? []).map((id, k) => <button key={id + k} onClick={() => c.sendDigits(String(k + 1))}>{k + 1}. {placeLabel(id, "en")}</button>)}</div>
        )}
        {s.step === "route_confirm" && <p className="check-note">Checking the route with the caller before anything is booked.</p>}
        <div className="grid3">
          <Field label="From" value={placeLabel(sl.from, "en")} live={live && ask === "from"} />
          <Field label="To" value={placeLabel(sl.to, "en")} live={live && ask === "to"} />
          <Field label="Date" value={sl.date ? dateLabel(sl.date, "en") : ""} live={live && ask === "date"} />
          <Field label="Travellers" value={sl.pax ?? ""} live={live && ask === "pax"} />
          <Field label="Time" value={t} live={live && s.step === "pref"} />
          <Field label="Class" value={sl.cls ? classLabel(sl.cls) : ""} live={live && s.step === "cls"} />
          <Field label="Berth" value={sl.berth ? ({ LB: "Lower", MB: "Middle", UB: "Upper", SL: "Side lower", SU: "Side upper", any: "Any" } as Record<string, string>)[sl.berth] : sl.cls === "CC" ? "Chair seat" : ""} live={live && s.step === "berth"} />
        </div>
      </>
    );
  }
  if (i === 2) {
    const list = s.step === "alt" && s.alts[s.altIndex] ? [s.chosen!, s.alts[s.altIndex]] : s.chosen && !["options"].includes(s.step) ? [s.chosen] : s.options;
    return (
      <div className="trainlist">
        {list.map((o, k) => {
          const isAlt = s.step === "alt" && k === 1;
          const picked = s.chosen === o && s.step !== "alt";
          const note = isAlt ? (o.reason === "nearby" ? `Same train, get off at ${placeLabel(o.to, "en")}` : o.reason === "further" ? `Ticket till ${placeLabel(o.bookTo, "en")}, get off at ${placeLabel(o.to, "en")}` : o.reason === "earlier" ? `Ticket from ${placeLabel(o.bookFrom, "en")}` : o.reason === "otherdate" ? `On ${dateLabel(o.date, "en")}` : `In ${classLabel(o.cls)}`) : "";
          return (
            <motion.button key={o.train.number + o.to + k} className={`trow ${picked ? "picked" : ""} ${isAlt ? "alt" : ""} ${s.step === "alt" && k === 0 ? "faded" : ""}`} {...fade}
              onClick={() => (s.step === "options" ? c.sendDigits(String(k + 1)) : isAlt ? c.sendText(s.lang === "en" ? "yes" : "हाँ") : undefined)}>
              <span className="tnum">{s.step === "options" ? k + 1 : isAlt ? "↳" : "✓"}</span>
              <span className="tinfo">
                <b>{o.train.number} {o.train.name}</b>
                <small>{placeLabel(o.from, "en")} {hhmm(o.depMin)} → {placeLabel(o.to, "en")} {hhmm(o.arrMin)}{o.arrDayOffset ? ` (+${o.arrDayOffset})` : ""} · {classLabel(o.cls)}</small>
                {note && <em>{note}</em>}
              </span>
              <Seat o={o} />
              <span className="tfare">₹{o.fare}</span>
            </motion.button>
          );
        })}
      </div>
    );
  }
  if (i === 3) {
    const need = Math.max(0, (s.slots.pax ?? 1) - s.passengers.length);
    return (
      <div className="paxlist">
        {s.step === "digilocker_wait" && (
          <div className="consent"><span>DigiLocker consent sent to the caller's WhatsApp.</span><button onClick={c.approveDigilocker}>Simulate approval</button></div>
        )}
        {s.passengers.map((p, k) => (
          <motion.div key={p.name + k} className="prow" {...pop}>
            <b>{p.name}</b><span>{p.age} · {p.gender === "F" ? "Female" : "Male"}{p.lower ? " · Lower berth" : ""}</span>
            {concessionPct(p) > 0 && <motion.span className="disc" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.2 }}>{concessionOf(p) === "divyang" ? "Divyangjan" : "Senior"} −{concessionPct(p)}%</motion.span>}
            <span className="src">{p.verified ? "Saved passenger" : "Said on call"}</span>
          </motion.div>
        ))}
        {Array.from({ length: need }, (_, k) => <div key={k} className="prow empty"><b>Passenger {s.passengers.length + k + 1}</b><span>{k === 0 && live && s.step.startsWith("pax_") ? "listening…" : "—"}</span></div>)}
      </div>
    );
  }
  if (i === 4) {
    const base = s.chosen?.fare ?? 0;
    const full = base * Math.max(1, s.passengers.length);
    const total = s.passengers.length ? s.passengers.reduce((sum, p) => sum + paxFare(base, p, quotaOf(s)), 0) : full;
    const saved = full - total;
    const read = !["readback"].includes(s.step);
    return (
      <>
        <div className="grid3">
          <Field label="Read back to caller" value={read ? "Confirmed" : ""} live={s.step === "readback"} />
          <Field label="Payment" value={s.booking ? "Paid by UPI" : s.step === "paying" ? "Waiting for UPI" : ""} live={s.step === "paying"} />
          <Field label="Amount" value={`₹${total}`} />
        </div>
        {saved > 0 && (
          <motion.div className="saving" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <b>Concession applied: −₹{saved}</b>
            <span>{s.passengers.filter((p) => concessionPct(p) > 0).map((p) => `${p.name.split(" ")[0]} ${concessionOf(p) === "divyang" ? "Divyangjan" : "senior"} −${concessionPct(p)}%`).join(" · ")} · full fare ₹{full}</span>
          </motion.div>
        )}
        {s.step === "paying" && (
          <div className="consent"><span>{s.device === "feature" ? "UPI 123PAY request on the caller's phone" : "UPI link sent on WhatsApp"} for ₹{total}.</span>
            <button onClick={() => c.pay(true)}>Simulate payment</button><button className="ghost2" onClick={() => c.pay(false)}>Fail it</button></div>
        )}
      </>
    );
  }
  const b = s.booking;
  if (!b) return null;
  const st = b.passengers[0]?.status ?? "";
  const human = st === "CNF" ? `Confirmed · coach ${b.passengers[0].coach}, berths ${b.passengers.map((p) => `${p.berth} ${p.berthType}`).join(", ")}` : st.startsWith("RAC") ? "RAC: place on the train, full berth likely at chart time" : "Waitlist: caller is told the chance and gets a full refund if it doesn't confirm";
  return (
    <motion.div className="ticketrow" {...fade}>
      <div><span>PNR</span><b>{b.pnr}</b></div>
      <div><span>Journey</span><b>{placeLabel(b.from, "en")} → {placeLabel(b.to, "en")}, {dateLabel(b.date, "en")} {hhmm(b.depMin)}</b></div>
      <div><span>Status</span><b className={st === "CNF" ? "okt" : "warnt"}>{human}</b></div>
      <div><span>Sent</span><b>Ticket and voice note on WhatsApp</b></div>
      {s.callbackAt && <div><span>Return call</span><b>{s.callbackAt}</b></div>}
    </motion.div>
  );
}

// For status, train location and cancel: the ticket as the record holds it, updated as the caller asks.
function ServiceView({ s }: { s: Session }) {
  const b = s.booking ?? s.profile.bookings.find((x) => x.passengers.some((p) => !p.cancelled)) ?? s.profile.bookings[0];
  const last = [...s.crm].reverse().find((n) => ["status", "location", "cancel", "refund", "waitlist", "delay", "complaint", "platform", "chart", "sample"].includes(n.kind));
  const label = ({ cancel: "Cancellation", location: "Train location", refund: "Refund status", waitlist: "Waitlist confirmed", delay: "Train delay alert", complaint: "Complaint noted", platform: "Platform changed", chart: "Chart prepared", sample: "Ticket status" } as Record<string, string>)[last?.kind ?? ""] ?? "Ticket status";
  if (last?.kind === "complaint") {
    return (
      <motion.section className="sec now" {...fade}>
        <header><span className="num">✓</span><b>Complaint noted</b><span className="sec-state">Sent to Rail Madad</span></header>
        <div className="sec-body"><div className="ticketrow"><div><span>Passed to</span><b>Rail Madad (139)</b></div><div><span>Caller was told</span><b>It is written down and sent; they can also call 139</b></div></div></div>
      </motion.section>
    );
  }
  if (!b) return <div className="desk-empty"><b>No ticket on this number.</b><span>Nothing to look up.</span></div>;
  return (
    <motion.section className="sec now" {...fade}>
      <header>
        <span className="num">✓</span><b>{label}</b><span className="sec-state">{b.sample ? "Demo ticket" : last ? "Record updated" : "Looking up"}</span>
      </header>
      <div className="sec-body">
        <div className="ticketrow">
          <div><span>PNR</span><b>{b.pnr}</b></div>
          <div><span>Train</span><b>{b.trainNumber} {b.trainName}</b></div>
          <div><span>Journey</span><b>{placeLabel(b.from, "en")} → {placeLabel(b.to, "en")}</b></div>
          <div><span>Departs</span><b>{dateLabel(b.date, "en")}, {hhmm(b.depMin)}</b></div>
        </div>
        <div className="paxlist" style={{ marginTop: 10 }}>
          {b.passengers.map((p, k) => (
            <motion.div key={p.name + k} className="prow" {...fade}>
              <b>{p.name}</b>
              <span>{p.status === "CNF" ? `Coach ${p.coach}, seat ${p.berth}` : p.status === "CAN" ? "Cancelled" : p.status}</span>
              <span className={`chip ${p.cancelled ? "red" : p.status === "CNF" ? "green" : "yellow"}`}><i />{p.cancelled ? "Cancelled" : p.status === "CNF" ? "Confirmed" : p.status}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}

// The customer record: who this is, and what happened, newest first. Notes from this call are marked.
function CrmCard({ s }: { s: Session }) {
  const notes = s.profile.crm ?? [];
  const mine = new Set(s.crm.map((n) => n.at));
  const verified = s.idVerified || s.profile.passengers.some((p) => p.verified && !s.passengers.includes(p));
  return (
    <section className="crm">
      <header><b>Customer record</b><span>{s.crm.length ? "Updated this call" : notes.length ? "History" : "New customer"}</span></header>
      <div className="crm-who">
        <div><span>Customer</span><b>{s.profile.name ?? "New caller"}</b></div>
        <div><span>Number</span><b>{s.phone.replace(/(\d{5})(\d{5})/, "$1 $2")}</b></div>
        <div><span>IRCTC account</span><b>{verified ? "Confirmed" : "Not yet"}</b></div>
        <div><span>Tickets</span><b>{s.profile.bookings.length}</b></div>
      </div>
      {s.profile.bookings.length > 0 && (
        <div className="crm-hist">
          <span>Tickets on record</span>
          {s.profile.bookings.slice(0, 3).map((b) => {
            const live = b.passengers.filter((p) => !p.cancelled);
            return (
              <div key={b.pnr} className={`crm-t ${s.booking?.pnr === b.pnr && s.task === "service" ? "cur" : ""}`}>
                <b>{placeLabel(b.from, "en")} → {placeLabel(b.to, "en")}</b>
                <small>{dateLabel(b.date, "en")} · PNR {b.pnr}</small>
                <i className={live.length ? "ok" : "no"}>{live.length ? (live.length < b.passengers.length ? "Part cancelled" : "Active") : "Cancelled"}</i>
              </div>
            );
          })}
        </div>
      )}
      <ol className="crm-log">
        {notes.slice(0, 6).map((n) => (
          <motion.li key={n.at + n.kind} {...fade}>
            <time>{Date.now() - n.at < 43200000 ? new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : new Date(n.at).toLocaleDateString([], { day: "numeric", month: "short" })}</time>
            <span>{n.text}</span>
            {mine.has(n.at) && <em>This call</em>}
          </motion.li>
        ))}
      </ol>
    </section>
  );
}
