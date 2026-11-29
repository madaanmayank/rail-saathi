// What Rail Saathi does for the caller, named so a viewer can see each one fire during a call.
export type FeatureId =
  | "language" | "identity" | "remember" | "resume" | "understand" | "change" | "home"
  | "nearby" | "dates" | "group" | "assist" | "concession" | "quota" | "otherclass" | "tatkal" | "waitlist" | "passengers" | "digilocker" | "upi" | "whatsapp" | "service" | "proximity" | "names" | "seat" | "decision" | "return" | "verify";

export const FEATURES: { id: FeatureId; title: string; what: string }[] = [
  { id: "language", title: "Speaks your language", what: "Starts in the language of the number's region, then switches to the language the caller speaks." },
  { id: "identity", title: "IRCTC account, once", what: "The IRCTC account linked to the number is confirmed with one OTP, before payment. Later calls skip it." },
  { id: "remember", title: "Remembers the caller", what: "Known by phone number: last route and saved passengers, so a repeat trip is one question." },
  { id: "resume", title: "Picks up where you left", what: "If the call drops or the caller hangs up, the next call or WhatsApp resumes the same booking." },
  { id: "understand", title: "Understands messy speech", what: "Mixed languages, everything in one sentence, mishearings and side questions, answered in plain words." },
  { id: "change", title: "Change your mind anytime", what: "New destination, date or people at any step. It updates and carries on." },
  { id: "home", title: "Knows 'home'", what: "\"Gaon jaana hai\" or a state name gets the nearest big stations from the caller's region." },
  { id: "proximity", title: "Places without a station", what: "Say Kashmir, Shimla or Goa: it offers the nearest railway stations instead of asking for one." },
  { id: "concession", title: "Concessions", what: "Senior citizen and Divyangjan concessions applied to the fare, with the saving said in words." },
  { id: "quota", title: "Quotas", what: "Ladies quota for a woman travelling alone or with children; lower berths held for seniors and women 45+." },
  { id: "group", title: "Groups above six", what: "One ticket holds six people. A bigger group is split into tickets on the same train, said upfront." },
  { id: "assist", title: "Wheelchair help", what: "A wheelchair or someone who can't walk far: lower berth, and a wheelchair with a porter booked at the station." },
  { id: "nearby", title: "Nearby station", what: "No seat to the station asked? Get off at a nearby one, book till a further one, or board from an earlier one." },
  { id: "dates", title: "Nearby dates", what: "No seat that day? Checks one or two days earlier or later." },
  { id: "otherclass", title: "Other class", what: "Offers 3AC or Sleeper if that is where the seats are." },
  { id: "tatkal", title: "Tatkal reminder", what: "Calls back just before Tatkal opens, with the refund rule said upfront." },
  { id: "waitlist", title: "Waitlist in plain words", what: "Says the chance of confirmation in words, no codes like WL 81." },
  { id: "passengers", title: "Saved passengers", what: "Pick family by name (\"Maa aur main\"), no spelling out names and ages again." },
  { id: "verify", title: "Checks before booking", what: "Repeats the route to confirm, reads everything back before payment, confirms the IRCTC account." },
  { id: "return", title: "Return journey", what: "Asks about the way back after booking, or calls them after they arrive." },
  { id: "decision", title: "Helps you decide", what: "Recommends the best option with a reason, steers to a confirmed seat." },
  { id: "seat", title: "Class and berth, asked", what: "Sleeper or AC, lower or upper berth: asked and honoured, not assumed." },
  { id: "names", title: "Names from the call", what: "Passengers just say names and ages aloud, and they are read back before payment. No form." },
  { id: "upi", title: "UPI on any phone", what: "UPI 123PAY on a keypad phone, a UPI link on WhatsApp for smartphones." },
  { id: "service", title: "Status, cancel, train location", what: "Not just booking: ask for ticket status, cancel (one passenger or all) or where the train is." },
  { id: "whatsapp", title: "Ticket on WhatsApp", what: "Ticket plus a voice note; ask status, train location or cancel by voice later." },
];

export function useFeature(s: { features: Partial<Record<FeatureId, string>> }, id: FeatureId, detail: string) {
  delete s.features[id]; // re-insert so the newest is last
  s.features[id] = detail;
}
