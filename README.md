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
- Platform changed; chart ready (final seats, RAC in plain words)
- Unfinished booking: picks up where the last call stopped

**Any situation**
- Unsure or unclear callers, noisy stations, slow / repeat / wait
- Payment fails: seat held, a new request is sent
- Groups above six: two tickets on the same train, said upfront
- Wheelchair help: lower berth, wheelchair and porter at the station
- Concessions and quotas: senior citizen and Divyangjan fare concessions (saving said in words), ladies quota, lower-berth quota for seniors and women 45+; rates live in `src/engine/concessions.ts` and are simulated placeholders to confirm before launch
- Complaints: noted and passed to Rail Madad (139)
- Hand over to a person with the conversation so far

**Any language**
- Ten languages and dialects (Hindi, Bhojpuri, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Punjabi, English), mixed sentences, switching mid-call
- The first digits of the caller's number pick the starting language (a stand-in for the area code)
- Keypad phones too: UPI 123PAY, WhatsApp voice notes

**WhatsApp**
- The same conversation on WhatsApp, one voice note or text at a time: hello, intro, trip in one voice note, then one question per reply; OTP by SMS, UPI request, ticket card (simulated in the app's WhatsApp step)

**Next (not built yet)**
- A real WhatsApp number (see below)

Simulated: seats, fares, IRCTC booking and account OTP, UPI, DigiLocker-free passenger entry, outbound calls (stored and played in the demo, not placed on a phone line).

## Try it

**One command, no keys needed.**

```bash
git clone https://github.com/madaanmayank/rail-saathi.git
cd rail-saathi
docker compose up --build
```

Then open http://localhost:5173 in Chrome.

Without Docker (Node 20+):

```bash
npm install
npm run dev
```

The site has three tabs: **Overview**, **Try it live** (WhatsApp voice notes, the preferred way, or a phone call; each has a "Watch a demo") and **Use cases** (status, cancel, refunds, alerts we call you with, and tricky situations, each one playable). Your booking is saved in your browser, so the next cases know you.

Without any keys it runs as an "Offline demo": understanding is rule-based, voice uses the browser's own speech (Chrome or Edge works best, and you can type instead), and the welcome page plays pre-saved audio.

## Live services (optional)

Put keys in `.env.local` (copy `.env.example`) locally, or in Vercel environment variables, to switch on the live parts. Each one falls back to the offline version automatically if it fails or is slow.

| Variable | Turns on |
|---|---|
| `ANTHROPIC_API_KEY` | Claude understands each turn (mixed languages, corrections, side questions) and phrases each reply naturally. `NLU_MODEL` and `SPEAK_MODEL` choose the model (default `claude-haiku-5-5`). |
| `SARVAM_API_KEY` | Sarvam speech-to-text and text-to-speech in Indian languages. Locally this runs as a streaming voice line the caller can interrupt. |
| `OPENAI_API_KEY` | Optional. Used instead of Claude for understanding if no Anthropic key is set. |

The streaming voice line uses a WebSocket relay (`server/relay.mjs`) that runs inside the local dev server. Vercel's serverless functions cannot hold a WebSocket, so a deployed copy falls back to turn-by-turn speech through `/api/stt` and `/api/tts`.

## Deploy on Vercel

1. Push this repo to GitHub and import it at vercel.com. The Vite preset is detected (`npm run build`, output `dist`).
2. Optional: add `ANTHROPIC_API_KEY` and `SARVAM_API_KEY` under Settings, Environment Variables. Without them the live link runs as the offline demo.
3. Deploy. `vercel.json` sets function durations and bundles the train data for `api/rail.js`.

The cost-bearing endpoints are rate limited per visitor on Vercel. Set a spend limit on the provider accounts as well.

## What is real and what is simulated

- **Real:** the timetable (stations, trains, stops and times) from [datameet/railways](https://github.com/datameet/railways), CC0, a 2016 snapshot, so some times are out of date. Speech and understanding are real when keys are set.
- **Simulated:** seat availability, fares (estimated from distance and class), IRCTC booking, the IRCTC account OTP, PNR and running status, UPI and UPI 123PAY payments, WhatsApp messages, and the outbound calls (stored and played in the demo, not placed on a phone line). A live version needs an IRCTC partner arrangement, a payment gateway and a telephony provider.
- "Today" is the real date, so "today" and "tomorrow" mean what they say. The sample callers' tickets and calls are written a few days ahead of today. Add `?today=demo` (25 Oct 2026, the festival season) or `?today=2026-12-01` to pin a date.
- Add `?mode=mock` to force everything offline. **Under the hood** shows each step marked Live, Mock or Snapshot.

## Languages

Hindi, Bhojpuri, English and Hinglish, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati and Punjabi, including mixed sentences and switching mid-call. The first digits of the caller's number pick the starting language (a stand-in for the area code). Translations are drafts and need native-speaker review.

## How it is built

- `src/dialog/engine.ts` the conversation engine: steps, routing, route check, decisions, cancellation, return and outbound calls, customer record.
- `src/engine/rail.ts` train search, simulated seats, fares, ranking, alternates, Tatkal.
- `src/nlu/rules.ts` offline understanding; `api/nlu.js` Claude understanding; `api/speak.js` the conversation model that phrases each reply.
- `api/suggest.js` Claude writes the tappable suggested replies from what the assistant just said (an empty list means none are shown); `src/ui/suggest.ts` holds the offline fallback.
- `src/voice/` browser speech, and the streaming voice line (`live.ts`) with `server/relay.mjs`.
- `src/ui/` the walkthrough (`Walk.tsx`), the call screen, the booking window and customer record, and the demo cases.
- `src/store/profiles.ts` callers and their records, kept in the browser's localStorage.
- `scripts/build-timetable.mjs`, `scripts/build-network.mjs` build the train data from the datameet dataset.

## WhatsApp, for real

The app's WhatsApp step runs the same engine turn by turn. A live number needs: a WhatsApp Business account (Meta Cloud API, or a provider such as Twilio or Gupshup), a verified sender number and display name, a webhook (a small server or a Vercel function) that receives each message, downloads voice notes and sends them to Sarvam speech-to-text, keeps each sender's session (a small store such as Redis or Postgres, keyed by phone number), runs `handle()` and replies with text plus a voice note from Sarvam text-to-speech (uploaded as audio media), and approved message templates for messages we start (reminders, chart ready). Payments would use a UPI payment link or WhatsApp Pay; the ticket goes as a PDF or image.

## Saved demo voice (no credits spent on replays)

Scripted demos ("Watch a demo") run offline on a fixed day with fixed ticket numbers, so every run says exactly the same words. Every line that has been spoken once is saved as a small file in `public/audio/demo/` (with a `manifest.json`), and the app plays it from there: a replay makes no voice call and no model call. A line with no saved file falls back to Sarvam, then to the browser voice.

To record new lines after you change a demo script or any wording: run the dev server (`npm run dev`, with `SARVAM_API_KEY` in `.env.local`), open `http://localhost:5173/?record=1`, and play the demos. In record mode the voice is not played, each new line is fetched once and saved, and the demo runs on at once. Then shrink the files (needs ffmpeg) and commit them:

```bash
node scripts/pack-demo-audio.mjs
```

## Welcome page audio

The welcome page plays clips spoken once with the Sarvam voice and saved in `public/audio/welcome/`, so it never calls a voice model. Sound is off until the visitor turns it on. To regenerate after changing a sentence: `node scripts/make-welcome-audio.mjs --force --only=hero` (needs `SARVAM_API_KEY`).

Not affiliated with IRCTC or Indian Railways.
