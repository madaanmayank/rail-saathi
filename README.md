# Rail Saathi

Everything about an Indian Railways journey by talking, in your own language, on any phone: book a ticket, check its status, cancel it, find your train. A voice-first prototype for the Scaler × Wispr Flow "India Runs on Voice" hackathon.

About 17.5 crore train tickets a year go through an agent or a cyber cafe (27% agent share, railway official, 2019, applied to 65 crore reserved tickets in June 2025 to June 2026). Rail Saathi does the agent's job on a phone call: you say where you want to go, it finds the train, reads everything back, takes a UPI payment and sends the ticket to WhatsApp.

## What it covers

Live in this prototype (simulated data where noted), grouped by stage of the journey. The same list is on the welcome page.

**Book**
- Book by voice: route, date, people, class, berth, one question at a time
- Route check: repeats where from and to, waits for a yes before anything is booked
- Best seat first: leads with the surest seat; RAC and waitlist explained in plain words
- Train full: nearby station, nearby date, other class
- No station there (Kashmir, Shimla, Goa): offers the nearest railheads
- People: names, age and gender by voice, saved family, lower berth for seniors
- Pay and receive: IRCTC account confirmed with one OTP before payment, UPI, ticket and voice note on WhatsApp
- Tatkal: a reminder call when nothing is available

**After booking**
- Check status (PNR, seats), track the train (location, platform)
- Cancel one passenger or all, refund said first; refund status
- Move the ticket to another date: same people and class, old ticket cancelled once the new one is paid
- Plan the return: asked once after booking, or on a callback after arrival
- Change your mind mid-call: confirmed before it changes

**We call you**
- After you arrive: offers the return journey
- Waitlist confirmed; train running late; train cancelled (automatic refund, replacement offered)
- Unfinished booking: picks up where the last call stopped

**Any situation**
- Unsure or unclear callers, noisy stations, slow / repeat / wait
- Payment fails: seat held, a new request is sent
- Complaints: noted and passed to Rail Madad (139)
- Hand over to a person with the conversation so far

**Any language**
- Ten languages and dialects (Hindi, Bhojpuri, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Punjabi, English), mixed sentences, switching mid-call
- The first digits of the caller's number pick the starting language (a stand-in for the area code)
- Keypad phones too: UPI 123PAY, WhatsApp voice notes

**Next (not built yet)**
- Platform change and chart-ready alerts
- Concessions and quotas (senior, ladies, disability, wheelchair)
- Groups above six (split into more than one ticket)

Simulated: seats, fares, IRCTC booking and account OTP, UPI, DigiLocker-free passenger entry, outbound calls (stored and played in the demo, not placed on a phone line).

## Welcome page audio

The welcome page plays pre-recorded clips (spoken once with the Sarvam voice and saved in `public/audio/welcome/`), so it never calls a voice model. Sound is off until the visitor turns it on. To regenerate after changing a sentence: `node scripts/make-welcome-audio.mjs --force --only=hero` (needs `SARVAM_API_KEY` in `.env.local`).

## Run it (no keys needed)

```bash
npm install
npm run dev
```

Open http://localhost:5173 in Chrome (speech input uses the browser's speech recognition; Chrome or Edge works best).

- **Basic phone call** (`#call`): a feature phone on a call. The booking form fills itself on the right as the caller speaks.
- **Smartphone app** (`#app`): the same conversation with one mic and at most three choices.
- **Play a demo call**: scripted calls (Hindi, Hinglish, Bengali, a noisy station) that run with no microphone.
- **No mic?** Type what the caller says in the box.
- Demo PIN is `1234`. Demo callers: `98350 00001` (returning), `98350 00002` (booking left halfway), `98100 00003` (new, Delhi), `98300 00004` (new, Kolkata), `98400 00005` (new, Chennai).

## Live services (optional)

Everything works on browser speech and local data. Put keys in `.env.local` (or Vercel environment variables) to switch on live services; each one falls back to the mock automatically if it fails or times out.

| Variable | Turns on |
|---|---|
| `SARVAM_API_KEY` | Sarvam speech-to-text (auto language detection) and text-to-speech in 22 Indian languages |
| `ANTHROPIC_API_KEY` | Claude for understanding free-form, mixed-language requests |

The header has an **Auto / Live / Mock** switch. Add `?mode=mock` to force everything local. The **Behind the scenes** panel marks every step Live, Mock, Snapshot or Fell back.

## What is real and what is simulated

- **Real:** the timetable (stations, trains, stops and times) from [datameet/railways](https://github.com/datameet/railways), CC0, a 2016 snapshot, so some times will be out of date.
- **Real when keys are set:** speech in and out (Sarvam), understanding (Claude).
- **Simulated:** seat availability, fares (estimated from distance and class), IRCTC booking, PNR status, UPI and UPI 123PAY payments, DigiLocker. A live version needs an IRCTC partner licence, DigiLocker requester onboarding and a payment gateway.
- The demo runs on a fixed date (25 Oct 2026) so the Diwali and Chhath rush is upcoming. Add `?today=real` to use today's date.

## Languages

Hindi, Bhojpuri, English and Hinglish, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati and Punjabi. The caller is greeted in the language of their number's home region, and the product switches as soon as they speak another language. Translations are drafts and need native-speaker review.

## How it is built

- `src/engine/rail.ts` – train search, simulated seats, fares, ranking, alternates (another station in the same city, booking to a further station, another date or class), Tatkal.
- `src/nlu/rules.ts` – rule-based understanding for 10 languages; `api/nlu.js` – Claude, used first when a key is set.
- `src/dialog/engine.ts` – one conversation engine for the call, the app and WhatsApp.
- `src/voice/speech.ts` – Sarvam or browser speech, with typed input as the last fallback.
- `scripts/build-timetable.mjs` – builds `src/data/timetable.json` from the datameet dataset.

Not affiliated with IRCTC or Indian Railways.
