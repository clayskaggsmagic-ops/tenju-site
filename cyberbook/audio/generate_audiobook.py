#!/usr/bin/env python3
"""
generate_audiobook.py  —  Turn "The Ground Up" into a chaptered .m4b audiobook
that imports straight into Apple Books (with its own built-in speed control).

WHAT IT DOES
  1. Reads data/book.json and every chapter's Markdown.
  2. Extracts clean, listenable narration text (strips code blocks, markup, and
     front-matter; turns the chapter summary into a spoken intro). Writes one
     .txt per chapter to audio/narration/ so you can read or tweak it.
  3. (If a text-to-speech engine + ffmpeg are present) synthesizes each chapter
     to audio and muxes everything into a single ground-up.m4b with proper
     chapter markers and metadata.

WHY A SCRIPT INSTEAD OF A PREBUILT FILE
  High-quality narration of a ~1,000-page book is hundreds of hours of audio and
  hundreds of megabytes. The best voices live on your own Mac. So this runs once,
  locally, and produces exactly the file you drop into Apple Books.

QUICK START (macOS — recommended, uses the built-in `say` voices)
  brew install ffmpeg                       # one-time; `say` already ships with macOS
  python3 generate_audiobook.py --engine say --voice Samantha
  # ...then drag audio/ground-up.m4b onto the Apple Books app (or File > Add).

OTHER MODES
  python3 generate_audiobook.py --text-only          # just build the .txt scripts
  python3 generate_audiobook.py --engine espeak      # Linux (apt install espeak-ng ffmpeg)
  python3 generate_audiobook.py --chapters ch01,ch02 # only some chapters
  python3 generate_audiobook.py --list-voices        # (macOS) list installed voices

Apple Books speed control: once imported, tap the playback-speed button in the
Books player (¾×, 1×, 1¼× … up to 2×). The web app's narrator goes 0.5×–4×.
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # cyberbook/
DATA = ROOT / "data"
NARR = Path(__file__).resolve().parent / "narration"
OUT  = Path(__file__).resolve().parent / "ground-up.m4b"

# --------------------------------------------------------------------------- #
#  Markdown  ->  spoken narration text
# --------------------------------------------------------------------------- #
def split_front_matter(src: str):
    m = re.match(r"^---\n(.*?)\n---\n?", src, re.S)
    if not m:
        return {}, src
    meta, body = {}, src[m.end():]
    cur = None
    for line in m.group(1).splitlines():
        ls = line.rstrip()
        lm = re.match(r"^([A-Za-z0-9_]+):\s*(.*)$", ls)
        if re.match(r"^\s*-\s+", ls) and cur:
            meta.setdefault(cur, [])
            if isinstance(meta[cur], list):
                meta[cur].append(re.sub(r'^\s*-\s+', '', ls).strip().strip('"\''))
        elif lm:
            cur, val = lm.group(1), lm.group(2).strip().strip('"\'')
            meta[cur] = val if val else []
    return meta, body

def md_to_speech(md: str) -> str:
    """Strip Markdown to clean, listenable prose. Drops code blocks entirely."""
    # remove fenced code blocks (a listener can't use them)
    md = re.sub(r"```.*?```", " ", md, flags=re.S)
    out_lines = []
    for line in md.splitlines():
        s = line.rstrip()
        if not s.strip():
            out_lines.append("")
            continue
        # headings -> spoken section cue
        h = re.match(r"^(#{1,4})\s+(.*)$", s)
        if h:
            title = h.group(2).strip()
            # skip the redundant top "# N. Title" (we announce it ourselves)
            if h.group(1) == "#":
                continue
            out_lines.append("")
            out_lines.append(f"{title}.")
            out_lines.append("")
            continue
        if re.match(r"^\s*---\s*$", s):
            continue
        s = re.sub(r"^\s*>\s?", "", s)            # blockquote marker
        s = re.sub(r"^\s*[-*+]\s+", "", s)        # bullet marker
        s = re.sub(r"^\s*\d+\.\s+", "", s)        # numbered marker
        out_lines.append(s)
    text = "\n".join(out_lines)
    # inline markup
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"\*([^*]+)\*", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)   # links -> link text
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()

def chapter_narration(meta: dict, body: str, num, title: str) -> str:
    intro = [f"Chapter {num}. {title}."]
    summary = meta.get("summary")
    if isinstance(summary, str) and summary.strip():
        intro.append(summary.strip())
    return intro[0] + "\n\n" + ("\n\n".join(intro[1:]) + "\n\n" if len(intro) > 1 else "") + md_to_speech(body)

# --------------------------------------------------------------------------- #
#  Engines
# --------------------------------------------------------------------------- #
def have(cmd): return shutil.which(cmd) is not None

def synth_say(text_file: Path, wav: Path, voice: str):
    aiff = wav.with_suffix(".aiff")
    cmd = ["say", "-f", str(text_file), "-o", str(aiff)]
    if voice: cmd[1:1] = ["-v", voice]
    subprocess.run(cmd, check=True)
    return aiff

def synth_espeak(text_file: Path, wav: Path, voice: str):
    engine = "espeak-ng" if have("espeak-ng") else "espeak"
    cmd = [engine, "-f", str(text_file), "-w", str(wav)]
    if voice: cmd[1:1] = ["-v", voice]
    subprocess.run(cmd, check=True)
    return wav

def to_m4a(src_audio: Path, m4a: Path):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src_audio),
                    "-c:a", "aac", "-b:a", "64k", str(m4a)], check=True)

def duration_s(audio: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "default=noprint_wrappers=1:nokey=1", str(audio)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout.strip())

# --------------------------------------------------------------------------- #
#  Main
# --------------------------------------------------------------------------- #
def load_chapters():
    book = json.loads((DATA / "book.json").read_text())
    chapters = []
    for part in book["parts"]:
        for ch in part["chapters"]:
            chapters.append(ch)
    return book, chapters

def main():
    ap = argparse.ArgumentParser(description="Build a chaptered .m4b audiobook for Apple Books.")
    ap.add_argument("--engine", choices=["say", "espeak", "none"], default="none",
                    help="TTS engine. 'say' = macOS (best), 'espeak' = Linux, 'none' = text only.")
    ap.add_argument("--voice", default="", help="Voice name (e.g. Samantha on macOS).")
    ap.add_argument("--text-only", action="store_true", help="Only write narration .txt files.")
    ap.add_argument("--chapters", default="", help="Comma-separated chapter ids (default: all).")
    ap.add_argument("--bitrate", default="64k", help="AAC bitrate (default 64k — plenty for speech).")
    ap.add_argument("--list-voices", action="store_true", help="List macOS voices and exit.")
    args = ap.parse_args()

    if args.list_voices:
        if have("say"): subprocess.run(["say", "-v", "?"])
        else: print("`say` not found — you are probably not on macOS.")
        return

    NARR.mkdir(exist_ok=True)
    book, chapters = load_chapters()
    want = set(filter(None, args.chapters.split(","))) if args.chapters else None

    # 1) Build narration text for every available chapter -------------------
    prepared = []   # (ch, txt_path)
    for ch in chapters:
        if want and ch["id"] not in want:
            continue
        md_path = DATA / ch["file"]
        if not md_path.exists():
            print(f"  …skipping {ch['id']} (not generated yet)")
            continue
        meta, body = split_front_matter(md_path.read_text())
        speech = chapter_narration(meta, body, ch["num"], ch["title"])
        txt = NARR / f"{ch['id']}.txt"
        txt.write_text(speech)
        words = len(speech.split())
        prepared.append((ch, txt, words))
        print(f"  ✓ narration {ch['id']}  ({words:,} words)")

    if not prepared:
        print("No chapters available yet. Run again once data/chapters/*.md exist.")
        return

    total_words = sum(w for *_ , w in prepared)
    est_min = total_words / 150          # ~150 wpm spoken at 1x
    print(f"\nPrepared {len(prepared)} chapters, {total_words:,} words "
          f"(~{est_min/60:.1f} listening hours at 1x).")
    print(f"Narration scripts written to: {NARR}")

    if args.text_only or args.engine == "none":
        print("\nText-only mode. To render audio:")
        print("  macOS:  python3 generate_audiobook.py --engine say --voice Samantha")
        print("  Linux:  python3 generate_audiobook.py --engine espeak")
        return

    # 2) Synthesize + mux into a single .m4b --------------------------------
    if not have("ffmpeg") or not have("ffprobe"):
        sys.exit("ffmpeg/ffprobe not found. Install it (macOS: `brew install ffmpeg`).")
    synth = synth_say if args.engine == "say" else synth_espeak
    if args.engine == "say" and not have("say"):
        sys.exit("`say` not found — that engine is macOS-only. Try --engine espeak.")

    work = Path(tempfile.mkdtemp(prefix="groundup_"))
    m4a_parts, chapter_meta, t_ms = [], [], 0
    TB = 1000  # ms timebase
    try:
        for ch, txt, _ in prepared:
            print(f"  ♪ synthesizing {ch['id']} — {ch['title']}")
            raw = synth(txt, work / f"{ch['id']}.wav", args.voice)
            m4a = work / f"{ch['id']}.m4a"
            to_m4a(raw, m4a)
            dur_ms = int(duration_s(m4a) * 1000)
            start, end = t_ms, t_ms + dur_ms
            chapter_meta.append((start, end, f"Ch {ch['num']}: {ch['title']}"))
            t_ms = end
            m4a_parts.append(m4a)

        # concat list
        concat = work / "concat.txt"
        concat.write_text("".join(f"file '{p}'\n" for p in m4a_parts))
        combined = work / "combined.m4a"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat",
                        "-safe", "0", "-i", str(concat), "-c", "copy", str(combined)], check=True)

        # ffmetadata with chapters
        meta_lines = [";FFMETADATA1",
                      f"title=The Ground Up — Cybersecurity & Networking",
                      f"artist=The Ground Up", "album=The Ground Up", "genre=Audiobook"]
        for start, end, title in chapter_meta:
            safe = title.replace("=", "-").replace(";", ",").replace("\\", "")
            meta_lines += ["[CHAPTER]", f"TIMEBASE=1/{TB}", f"START={start}",
                           f"END={end}", f"title={safe}"]
        meta_file = work / "ffmeta.txt"
        meta_file.write_text("\n".join(meta_lines) + "\n")

        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(combined),
                        "-i", str(meta_file), "-map_metadata", "1",
                        "-c", "copy", str(OUT)], check=True)
        print(f"\n✅ Built {OUT}  ({OUT.stat().st_size/1e6:.1f} MB, {len(chapter_meta)} chapters)")
        print("   Import into Apple Books: open the Books app and drag this file in,")
        print("   or Finder → right-click the .m4b → Open With → Books.")
    finally:
        shutil.rmtree(work, ignore_errors=True)

if __name__ == "__main__":
    main()
