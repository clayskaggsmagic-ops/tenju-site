# The Ground Up — Cybersecurity & Networking, from zero

A complete, plain-English **audio textbook** plus a **spaced-repetition learning
platform** that teaches how computers and the internet really work, and how
networks are attacked and defended — starting from "what is a bit" and finishing
on real attacks and the defenses that stop them.

Everything runs **locally**. No account, no server, no internet required to study
(content lives in this folder; your progress lives in your browser).

---

## What's in here

```
cyberbook/
├── index.html            the app (reader · narrator · flashcards · quizzes)
├── app.js  styles.css     all the logic and styling (vanilla JS, no build step)
├── data/
│   ├── book.json          the 54-chapter, 7-part table of contents
│   ├── manifest.json       generated stats (words, pages, card counts)
│   ├── chapters/chNN.md    the textbook, one file per chapter
│   ├── flashcards/chNN.json  per-chapter flashcard decks
│   └── quizzes/chNN.json    per-chapter quizzes & lab exercises
├── audio/
│   ├── generate_audiobook.py   builds the Apple Books .m4b (run on your Mac)
│   └── narration/chNN.txt      ready-made narration scripts (already generated)
├── build/
│   ├── validate.py        integrity check + manifest builder
│   └── selftest.cjs       Node tests for the scheduler & markdown engine
├── serve.sh  start.command    one-click local launchers
└── MOVE_TO_NEW_REPO.md    how to lift this into its own GitHub repo
```

---

## 1. Run the website (the main way to use this)

The app reads local files, so it needs to be served over `http://` (browsers
block file access when you just double-click `index.html`). Two easy ways:

**macOS — double-click:** open `start.command`. It starts a tiny local server and
opens the app in your browser. (First time: right-click → Open to get past
Gatekeeper.)

**Any system — terminal:**
```bash
cd cyberbook
./serve.sh           # or:  python3 -m http.server 8000
# then open http://localhost:8000
```

### What you can do in the app
- **Read** any chapter. Your place, scroll progress, and "read" status save
  automatically.
- **Listen** with the built-in narrator (the **Listen** button in the reader).
  Drag the speed slider from **0.5× to 4×**; it remembers your spot per chapter
  and highlights the sentence being read.
- **Review** flashcards with real **spaced repetition** (an SM-2 scheduler, like
  Anki). Rate each card *Again / Hard / Good / Easy* and it schedules the next
  showing. Built to survive **sporadic use**: miss a month and cards simply
  become due again — nothing resets or breaks. A daily "new cards" limit keeps a
  long gap from dumping hundreds of cards on you at once.
- **Decks** lets you drill one chapter or part at a time.
- **Quizzes** auto-grade multiple-choice questions and give model answers for the
  written and hands-on lab exercises.
- **Review scope** (Settings) ties quizzing to *where you are in the book* — by
  default you're only reviewed on chapters you've actually reached.

Your data never leaves the browser. **Settings → Export** saves a backup file;
**Import** restores it (handy for moving to another device).

---

## 2. Make the Apple Books audiobook (.m4b)

The narration scripts are already generated in `audio/narration/`. To turn them
into a single chaptered file you can load into **Apple Books**:

```bash
cd cyberbook/audio
brew install ffmpeg                                   # one-time (macOS)
python3 generate_audiobook.py --engine say --voice Samantha
```

This produces `audio/ground-up.m4b` with one chapter marker per chapter and
proper audiobook metadata. Import it by dragging the file onto the **Books** app
(or Finder → right-click → Open With → Books). Use the **playback-speed** button
in Books to speed it up (¾× up to 2×); the in-app web narrator goes higher (4×).

Pick a different built-in voice with `--list-voices`. On Linux, use
`--engine espeak` (`sudo apt install espeak-ng ffmpeg`). See the long help at the
top of `generate_audiobook.py`.

> Why a script instead of a prebuilt file? A full narration is many hours and
> hundreds of megabytes, and the best voices live on your own machine. Running it
> locally gives you the highest-quality result and lets you choose the voice.

---

## 3. Maintain it (you basically don't)

- `python3 build/validate.py` — checks every chapter has valid content and rebuilds
  `data/manifest.json`.
- `node build/selftest.cjs` — runs the unit tests for the spaced-repetition
  scheduler and the markdown renderer.

There's no database and no dependencies to update. Copy the folder anywhere and it
keeps working.

---

## The curriculum at a glance

1. **Part I — How computers & the internet actually work** (bits, CPU, OS, files,
   processes, the command line, encoding).
2. **Part II — Networking from the ground up** (the layered model, IP, routing,
   TCP/UDP, DNS, your home network, HTTP, TLS, the physical internet).
3. **Part III — Security fundamentals** (CIA & risk, cryptography, authentication,
   authorization, identity, durable principles).
4. **Part IV — Where weaknesses come from** (how software breaks, memory
   corruption, web vulns, OS security, malware, social engineering).
5. **Part V — Offensive security** (the attacker mindset and the full intrusion
   lifecycle, taught for defenders).
6. **Part VI — Defensive security** (architecture, network defense, hardening,
   monitoring/SOC, incident response, threat intel, secure development).
7. **Part VII — The bigger picture** (privacy tech, cloud, law & ethics, and where
   to go next).

Built to be learned in order, but you can jump anywhere. Welcome — and have fun.
