# LubDub

**Try it:** https://lubdub-sepia.vercel.app · **Watch it (84 s):** https://youtu.be/sFlBmLFcy1A

**You play the doctor.** Meet a patient, find out what is wrong, decide what to do, and get marked on how you did.

LubDub is a practice clinic for medical and nursing students, and for anyone curious enough to try. Six invented patients wait in a clinic you can walk around. Each consultation runs against a case clock: every question, examination and test costs a minute, and a sick patient gets worse if the one step that matters is left too late.

Built for [Burn The Chat](https://www.burnthechat.com/), the OpenUI buildathon (Application track).

![Driving to a house call](docs/town.png)

![Asking a patient questions](docs/ask.png)

## There is no chat window

You tap. A question is a card, an examination is a body you point at, a test is a row you add to an order. Every answer comes back as the screen that fits it:

| You do this | You get this |
|---|---|
| Ask a question | The patient's answer in their own voice, and fresh questions worth asking next |
| Examine | The finding, with heart or breath sounds to play where listening applies |
| Order a heart tracing | The trace, rate, rhythm and reading |
| Order a single blood value | One number on a gauge against its normal range |
| Order a blood gas | A table of values with the abnormal ones marked |
| Order an X-ray or scan | A picture slot beside the written report |
| Ask a specialist | A short opinion on the single most useful thing to do next |
| Hand the patient over | The receiving team's reply, which asks for exactly what you left out |
| Finish the case | A debrief: mark, four areas, the critical step, what you missed, what was really going on, and a timeline |
| Open your profile | A review question built from something you skipped last time |

You can also type or speak a question in your own words. The reply is still a screen, not a message.

![Three results, three different layouts](docs/results.png)

## How OpenUI does the work

Every one of those answer screens is an [OpenUI Lang](https://openui.com/docs/openui-lang) program, rendered by `@openuidev/react-lang` from a component library written for this app (`src/openui/library.tsx`): twenty-three components such as `AnswerCard`, `AskNext`, `FindingCard`, `TracingResult`, `ValueResult`, `PanelResult`, `ImageResult`, `ReplyCard`, `Quiz`, `ScoreCard`, `CriticalStep` and `Explanation`, plus one custom action, `@Ask(factId)`, that a question card fires when it is tapped.

A model composes each screen: it picks the components, orders them, and writes the words.

```
root = Stage([head, ecg, row])
head = Heading("Results", "The tracing matters most")
ecg = TracingResult("ecg", "Changes showing a heart attack affecting the lower wall of the heart.", [{word: "lower wall", meaning: "the underside of the heart"}])
row = Row([trop, xray])
trop = ValueResult("troponin", "Well above its normal range.")
xray = ImageResult("cxr", "Lungs clear, heart size normal.", [], "chest")
```

Three rules keep that safe for a teaching tool:

1. **Facts come from the case, not the model.** Components take ids (`"ecg"`, `"spread"`) and look the numbers, findings and marks up themselves. A composed screen cannot show a value the case does not contain.
2. **Every screen is checked before it is shown** (`src/openui/validate.ts`): it must parse, use only the components that belong on that kind of screen, answer the question that was asked, show every ready result exactly once, suggest only questions that are still open, and never name the diagnosis early.
3. **There is always a fallback.** A built-in composer (`src/openui/compose.ts`) writes the same OpenUI Lang from the case alone. If no model is configured, or the model's screen is rejected, the built-in one is drawn instead. The whole app, and its whole test suite, runs with no model at all.

**Behind the scenes**, a screen inside the app, shows the OpenUI code of every screen in your latest case, who wrote it (the model or the built-in composer), and how long it took.

## Marking is arithmetic

Gathering 30, Decisions 40, Efficiency 15, Communication 15. The mark is calculated from the case's answer key by fixed rules (`src/engine/scoring.ts`), so the same actions always earn the same mark. A missing essential treatment, a harmful one, or sending home someone who needed to stay caps the mark at 50. Hints cost 5 points each. A model never sets a mark; when one is configured it only judges closing words a student typed themselves, and when it is not, those parts are left out rather than guessed.

![The debrief](docs/debrief.png)

## What is in it

- **Six core cases**: chest pain, breathlessness, abdominal pain, fever and cough, vomiting and thirst, sudden weakness on one side. Each has 15 to 18 history facts, examination findings, test results, look-alike diagnoses, treatments that are essential, acceptable or harmful, a critical step with a time limit, an expert's run, and a handover.
- **A full-screen 3D world you play in.** In the town you drive an ambulance to house calls; inside the clinic you walk the corridor to a bedside. The camera follows you. Drive with the arrow keys or W A S D, or click the ground and the route is found for you round houses and walls. Stop in a lit circle and press Enter to knock, walk in, start a shift or open the case list. Drag to look around, scroll to zoom, and pop the eight floating icons on the way. It opens with a click-to-start reveal, and has sound: an engine that rises with speed, footsteps indoors, a pop for each icon, a chime at each circle and quiet music, all made in the browser.
- **A town with things in it**: houses with gable roofs, gardens and fences, a hospital with an emergency bay and a car park, a lake with a jetty, a rowing boat, reeds and ducks, a pine wood, benches, street lamps and zebra crossings. Sound stops when the tab is not in view.
- **Patients who move**: the bedside is a small 3D stage. The patient and whoever came with them breathe at the patient's own breathing rate, blink, turn to whoever is talking, and move their mouths and hands while an answer is spoken or read aloud. Each of the six has their own scene: their own companion, room sign and props, and a small performance that fits why they came in (a wave of chest pain, reaching for an inhaler, curling round a sore abdomen, coughing under a shawl, nodding off and reaching for water, lifting an arm that will not move). A button has them speak in turn, each in their own voice.
- **Natural voices**: speech is made on the server by [Kokoro](https://github.com/hexgrad/kokoro), an open speech model (Apache 2.0). Each character has a voice of their own from a male or a female set, the same every time you meet them, and each patient's pace and pauses follow the state they are in. The 3D mouths follow the loudness of the voice itself. Without the model the browser's own voice is used.
- **A bedside monitor** with a heart trace and a breathing wave that run at the patient's own rates, and each vital sign flagged high or low.
- **Screens that draw themselves**: each composed screen appears the way OpenUI streams one, the frame first and then each part.
- **The same patients in a case list**, with filters and your best score, so nothing depends on driving.
- **The consultation**: ask (tap, type or speak), examine by area and method, order from a catalogue of 22 tests with costs and waiting times, read results, keep notes, rank what you suspect and tag findings to it, then commit to a diagnosis, supporting findings, treatment and disposition. Urgent treatments can be given early, on the clock.
- **An emergency shift**: all six patients arrive over twenty minutes and share one clock. You choose who to see and in what order. In the bay the clock runs by itself, a minute every few seconds, and can be paused; with a patient it moves only when you act. Tests keep cooking while you are with someone else, and a patient left waiting too long gets worse and costs marks.
- **Three levels**: Study (suggested questions, hints, explanations of hard words), Exam and Hard (neither).
- **Closing**: a four-part handover with a reply from the receiving team.
- **After the case**: debrief, an expert replay that shows which steps you did and when, a skill profile with a streak, a weak-spot question, a case of the day, printing and a line to share.
- **Day and night themes**, a first-run tour, sounds and speech you can switch off.
- **Case checks** (`src/engine/checks.ts`): 22 consistency rules every case must pass.

## Honest limits

- **Every patient is invented, and the cases have not been reviewed by a doctor.** They are textbook presentations written for practice. LubDub makes no clinical claims and gives no doses.
- Voices carry feeling through pace, pauses and the choice of voice. The speech model has no emotion control of its own, so nobody sobs or shouts.
- Heart, breath and bowel sounds are **synthesised in the browser**, not recordings. Heart tracings are **drawn from the case**, not real recordings. Scan pictures are **drawings**; the finding is in the report.
- Test prices are invented practice prices.
- Spoken questions need a browser with speech recognition (Chrome).
- Not built: a case builder and class codes for teachers, generated cases beyond the six, Hindi, and guideline citations.

## Run it

Node 22 or newer.

```bash
npm install
npm run dev        # app on http://localhost:5180, server on :8787
```

With nothing else, the built-in composer writes every screen. To have a model compose them, copy `.env.example` to `.env` and fill in a key for any OpenAI-compatible endpoint (the OpenUI gateway by default; Gemini's compatible endpoint also works). The key stays on the server.

```bash
npm run build && npm start    # one server for the app and the API, on :8787
```

The first time speech is used the server fetches the Kokoro model from Hugging Face (about 90 MB) and keeps it in memory. Set `LUBDUB_NO_VOICE=1` to leave it out.

## Test it

```bash
npm test                                 # 43 unit tests: engine, marking, the shared shift clock, case checks, composer, screen validation, voices
npx playwright install chromium          # once
npm run e2e                              # 5 browser tests: a full case, a late critical step, every case and level, an emergency shift, the live shift clock
npx tsx scripts/live-check.ts            # with a model configured: asks it for one screen of each kind
```

The browser tests run the built app with no model, so they prove every screen works on its own.

## Layout

```
src/engine/     cases' shape, catalogue, the encounter (pure functions), marking, case checks
src/cases/      the six cases
src/openui/     the component library, the built-in composer, validation, the client
src/screens/    start, the 3D world (town and clinic), case list, emergency shift, brief, consultation, closing, debrief, replay, profile, behind the scenes, settings
src/ui/         shared pieces, the 3D world engine, sounds, speech, the tracing drawing
src/art/        illustrations
server/         the model endpoint and its prompts
tests/  e2e/    unit and browser tests
```

## Hosting it

The app is a static site and the server is one small Node process, so they can live together or apart.

- **Together:** `npm run build && npm start` serves both from one address. `render.yaml` describes this for Render's free plan.
- **Apart:** put the built app on a static host and name the server when you build it: `VITE_API_BASE=https://your-server.example npm run build`. The server answers the app from `localhost`, from the hosted copy, and from any address listed in `ALLOWED_ORIGINS`. `scripts/deploy-web.sh` does the build and puts it on Vercel.

A free host puts an idle server to sleep. LubDub is built for that: the app knocks on the server the moment it opens, and until the server answers, the built-in composer writes the screens, so nobody waits. `.github/workflows/keep-awake.yml` also knocks every ten minutes. On the free plan the natural voices are switched off (`LUBDUB_NO_VOICE=1`), and the browser's own voice is used.

## Licence

MIT.
