# Good morning — start here ☕

You asked for a cybersecurity/networking audio textbook for a total beginner, with
flashcards, quizzes, an audiobook for Apple Books, and a local website that ties it
all together and survives sporadic use. It's built. Here's the 60-second tour.

## What got built overnight

| Piece | Status |
|---|---|
| **Textbook** | 54 chapters · 7 parts · ~274,000 words (~**912 pages**), beginner-first, from "what is a bit" to real attacks & defenses |
| **Flashcards** | **925 cards** with a real Anki-style spaced-repetition engine (SM-2) |
| **Quizzes / exercises** | **706 questions** — auto-graded multiple choice plus written & hands-on labs |
| **Audiobook** | ~**30 hours** of narration scripts ready; one command renders the Apple Books `.m4b` |
| **Website** | reader + speed-adjustable narrator + flashcards + quizzes, all local, zero maintenance |
| **Tests** | core-logic self-tests 11/11, headless app integration 16/16, content validation clean |

## Do these three things

**1. Open the app (2 min).**
```bash
cd cyberbook
./serve.sh              # macOS: or double-click start.command
# open http://localhost:8000   (then just start reading Chapter 1)
```
Read or hit **Listen** (speed slider 0.5×–4×). Flashcards show up in **Review** as you
go. Miss a week or a month — overdue cards just resurface; nothing breaks.

**2. Make the Apple Books audiobook (10 min, one-time).**
```bash
cd cyberbook/audio
brew install ffmpeg
python3 generate_audiobook.py --engine say --voice Samantha
# drag audio/ground-up.m4b onto the Books app
```
(Full why/how in `README.md`. The text is already prepared in `audio/narration/`.)

**3. Give it its own repo (30 sec).**
I couldn't create a new GitHub repo from my session — that permission was blocked
(`403`), and it never touched your live tenju.ai site. Everything is parked on the
branch `claude/cybersecurity-audiobook-curriculum-FAYEd` as a self-contained folder.
Migration steps are in `MOVE_TO_NEW_REPO.md` (basically: copy the `cyberbook/` folder
into a new empty repo and push).

## The honest caveats
- The `.m4b` is rendered on **your Mac**, not pre-baked — a full narration is many hours
  and hundreds of MB, and your Mac's voices are far better than anything in my sandbox.
  The script is tested and one command.
- I aimed for 1,000 pages and landed at ~912 of *real* content — I chose depth over
  padding to a number. Every chapter is substantive (3,500–6,000 words).

Full details: `README.md`. Enjoy — and welcome to the field.
