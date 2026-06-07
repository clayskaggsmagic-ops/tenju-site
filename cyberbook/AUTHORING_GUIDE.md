# Authoring Guide — "The Ground Up"

Every chapter is written to be **read on a screen AND listened to as an audiobook**, by a
**total beginner** who has only a light software background. Follow this guide exactly so all
54 chapters feel like one book by one author.

## Voice & tone
- Warm, plain-English, patient. You are a great teacher sitting next to a smart friend who
  knows nothing about networking or security yet. Never condescending, never breezy.
- Define every term the first time it appears, in-line, before you use it. Assume zero prior
  knowledge of networking, security, or systems. A light familiarity with "code exists" is the
  only thing you may assume.
- Build a ladder. Each idea rests on an earlier one. Cross-reference by chapter number, e.g.
  "(we met sockets in Chapter 14)". Earlier chapters can forward-reference lightly.
- Use concrete analogies (the postal system, an apartment building, a nightclub bouncer), then
  immediately connect the analogy back to the real mechanism so the reader isn't left with only
  a metaphor.
- Tell the truth. When something is a simplification, say so and say where the full story lives.

## Audio-first writing (critical — this becomes a narrated audiobook)
- Write in flowing prose that **sounds good read aloud**. Prefer sentences and short paragraphs
  over dense bullet lists. Bullets are fine for genuine lists, but explain them in prose too.
- A listener cannot see the page. Whenever you show something visual (a diagram, a table, a code
  snippet, an address like `192.168.1.1`), **first describe it in words** so a listener who never
  sees it still fully understands. Example: "Picture an IP address as four numbers separated by
  dots, each from zero to two hundred fifty-five — for instance, one ninety-two, dot, one
  sixty-eight, dot, one, dot, one."
- Put any code or command examples inside fenced code blocks (```). The narrator skips these;
  your prose must carry the meaning without them.
- Spell out acronyms the first time: "DNS, the Domain Name System".

## Length & depth
- Target **3,500–6,000 words per chapter** of real, substantive content. Go deep. This is a
  ~1,000-page book; do not pad with filler, but do not be shallow either. Depth over breadth.
- Each chapter should leave the reader genuinely able to explain the topic to someone else.

## File format for each chapter — `chapters/chNN.md`
Start with a YAML front-matter block, then the body:

```
---
id: chNN
num: N
title: "Exact Title From book.json"
part: "Part X — ..."
reading_time_min: 30
objectives:
  - "After this chapter you can ..."
  - "After this chapter you can ..."
summary: "One-paragraph plain-English summary, written to be read aloud as the chapter intro."
---

# N. Title

(body: use ##, ### headings; flowing prose; analogies; code in fenced blocks)

## Key terms
A short glossary of the terms introduced, each with a one-sentence plain definition.

## Recap
A spoken-friendly 150–250 word recap a listener could replay to lock in the chapter.
```

## Flashcards — `flashcards/chNN.json`
12–20 cards per chapter. Atomic, one idea each. Good cards test understanding, not trivia.
```json
{
  "chapter": "chNN",
  "cards": [
    { "id": "chNN-c01", "front": "Clear question", "back": "Concise, correct answer (1–3 sentences).", "tags": ["topic"] }
  ]
}
```

## Quiz / exercises — `quizzes/chNN.json`
8–14 items per chapter. Mix of types. For `mcq`, `answer` is the 0-based index of the correct
choice. Include a teaching `explanation` for every item.
```json
{
  "chapter": "chNN",
  "questions": [
    { "id": "chNN-q01", "type": "mcq", "prompt": "…", "choices": ["…","…","…","…"], "answer": 2, "explanation": "Why, and why the others are wrong." },
    { "id": "chNN-q02", "type": "short", "prompt": "Explain in your own words …", "answer": "Model answer / rubric.", "explanation": "What a good answer includes." },
    { "id": "chNN-q03", "type": "lab", "prompt": "Hands-on: try this safely on your own machine …", "answer": "What you should observe.", "explanation": "Why this teaches the concept. Only suggest things that are legal and safe on the reader's OWN equipment." }
  ]
}
```

## Safety & ethics (especially Parts IV–V)
- This is a defender's education. Teach how attacks work at a **conceptual and mechanistic**
  level so the reader can defend against them. Explain the *why* and the *shape* of attacks.
- Do **not** write copy-paste, weaponized, ready-to-run exploit code against real third-party
  targets, malware source, or step-by-step instructions optimized for harming systems the reader
  doesn't own. Tooling names, methodology, and concepts: yes. A working payload aimed at victims:
  no.
- Labs must be legal and safe: the reader's own machine, deliberately vulnerable practice apps
  (e.g. DVWA, OWASP Juice Shop, TryHackMe/HackTheBox), and isolated VMs only. Always say so.
- Every offensive chapter must connect back to defense: "here's how a defender sees / stops this."

## Consistency contract
- Use the exact titles and IDs from `data/book.json`.
- American English. Oxford comma. Numbers under 10 spelled out in prose.
- Write `chapters/chNN.md`, `flashcards/chNN.json`, and `quizzes/chNN.json` for every chapter
  assigned to you. Valid JSON only — no trailing commas, no comments inside the JSON files.
