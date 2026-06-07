# Moving this into its own GitHub repo

You asked for **The Ground Up** to live in its own repository, separate from the
Tenju website. I built it that way — everything is in this single self-contained
`cyberbook/` folder with no ties to the rest of this repo — but I could **not
create the new repo myself**: this session's GitHub access is locked to the
`tenju-site` repository, and creating a new repo returns
`403: Resource not accessible by integration`. You have full permissions, so you
can do it in about 30 seconds.

It's currently parked on the branch `claude/cybersecurity-audiobook-curriculum-FAYEd`
of `tenju-site` purely as durable storage — **it is not on `main` and never
touched your live tenju.ai site.**

## Option A — fresh repo, clean history (simplest)

```bash
# 1) Create an empty repo on github.com named e.g. "the-ground-up" (no README).

# 2) From a clone of tenju-site on that branch, copy the folder out and init:
cp -R cyberbook ~/the-ground-up
cd ~/the-ground-up
git init
git add .
git commit -m "The Ground Up — cybersecurity & networking audio textbook + platform"
git branch -M main
git remote add origin git@github.com:clayskaggsmagic-ops/the-ground-up.git
git push -u origin main
```

That's it. Then `cd ~/the-ground-up && ./serve.sh` and open http://localhost:8000.

## Option B — keep full git history

I also leave a git bundle so you can preserve every overnight commit:

```bash
# from a tenju-site clone, on this branch:
git bundle create the-ground-up.bundle claude/cybersecurity-audiobook-curriculum-FAYEd
# then, in a new empty dir:
git clone the-ground-up.bundle the-ground-up
cd the-ground-up
# (the cyberbook/ folder is your project; you can `git filter-repo` to hoist it to
#  the root, or just keep working inside cyberbook/.)
git remote add origin git@github.com:clayskaggsmagic-ops/the-ground-up.git
git push -u origin main
```

## Notes
- The three root-level symlinks (`chapters`, `flashcards`, `quizzes`) were only
  used while generating content; the real files live in `data/`. They are
  gitignored and safe to delete: `rm chapters flashcards quizzes`.
- Nothing here depends on the Tenju site, Node packages, or any server. Copy the
  folder anywhere and it works.
