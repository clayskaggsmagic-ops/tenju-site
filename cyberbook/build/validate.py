#!/usr/bin/env python3
"""
validate.py — integrity check + manifest builder for "The Ground Up".

Checks every chapter referenced by data/book.json:
  • chapters/chNN.md exists and has YAML front-matter
  • flashcards/chNN.json is valid JSON with a non-empty "cards" array
  • quizzes/chNN.json is valid JSON; every mcq "answer" indexes a real choice
Then writes data/manifest.json (per-chapter word/card/quiz counts + totals) which
the build summary and (optionally) the app can use.

Run:  python3 build/validate.py        # report + write manifest
      python3 build/validate.py --strict   # exit 1 if anything is missing/invalid
"""
import json, re, sys, argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
WORDS_PER_PAGE = 300     # textbook-ish estimate for page count

def load_json(p):
    try:
        return json.loads(p.read_text()), None
    except FileNotFoundError:
        return None, "missing"
    except json.JSONDecodeError as e:
        return None, f"invalid JSON: {e}"

def front_matter_ok(md: str) -> bool:
    return bool(re.match(r"^---\n.*?\n---\n", md, re.S))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true")
    args = ap.parse_args()

    book = json.loads((DATA / "book.json").read_text())
    rows, problems = [], []
    tot_words = tot_cards = tot_q = 0
    chapters = [ch for part in book["parts"] for ch in part["chapters"]]

    for ch in chapters:
        cid = ch["id"]
        md_path = DATA / ch["file"]
        fc_path = DATA / "flashcards" / f"{cid}.json"
        qz_path = DATA / "quizzes" / f"{cid}.json"

        words = 0; have_md = md_path.exists()
        if have_md:
            md = md_path.read_text()
            words = len(re.sub(r"```.*?```", " ", md, flags=re.S).split())
            if not front_matter_ok(md):
                problems.append(f"{cid}: chapter missing YAML front-matter")
        else:
            problems.append(f"{cid}: chapter markdown missing")

        cards, err = load_json(fc_path)
        ncards = 0
        if err:
            problems.append(f"{cid}: flashcards {err}")
        else:
            ncards = len(cards.get("cards", []))
            if ncards == 0:
                problems.append(f"{cid}: flashcards file has no cards")

        quiz, err = load_json(qz_path)
        nq = 0
        if err:
            problems.append(f"{cid}: quiz {err}")
        else:
            qs = quiz.get("questions", [])
            nq = len(qs)
            for q in qs:
                if q.get("type") == "mcq":
                    ch_choices = q.get("choices", [])
                    a = q.get("answer")
                    if not isinstance(a, int) or not (0 <= a < len(ch_choices)):
                        problems.append(f"{cid}/{q.get('id','?')}: mcq answer index out of range")
            if nq == 0:
                problems.append(f"{cid}: quiz file has no questions")

        tot_words += words; tot_cards += ncards; tot_q += nq
        rows.append({"id": cid, "num": ch["num"], "title": ch["title"],
                     "words": words, "pages": round(words / WORDS_PER_PAGE, 1),
                     "cards": ncards, "questions": nq, "present": have_md})

    manifest = {
        "generated": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "totals": {
            "chapters_present": sum(1 for r in rows if r["present"]),
            "chapters_total": len(rows),
            "words": tot_words,
            "pages_estimate": round(tot_words / WORDS_PER_PAGE),
            "flashcards": tot_cards,
            "quiz_questions": tot_q,
            "listening_hours_1x": round(tot_words / 150 / 60, 1),
        },
        "chapters": rows,
    }
    (DATA / "manifest.json").write_text(json.dumps(manifest, indent=2))

    t = manifest["totals"]
    print(f"Chapters present : {t['chapters_present']}/{t['chapters_total']}")
    print(f"Words            : {t['words']:,}")
    print(f"Pages (~{WORDS_PER_PAGE}/pg): {t['pages_estimate']:,}")
    print(f"Flashcards       : {t['flashcards']:,}")
    print(f"Quiz questions   : {t['quiz_questions']:,}")
    print(f"Listening (1x)   : {t['listening_hours_1x']} hours")
    print(f"Manifest written : {DATA/'manifest.json'}")
    if problems:
        print(f"\n{len(problems)} issue(s):")
        for p in problems[:60]:
            print("  •", p)
        if len(problems) > 60:
            print(f"  …and {len(problems)-60} more")
        if args.strict:
            sys.exit(1)
    else:
        print("\nNo issues. ✔")

if __name__ == "__main__":
    main()
