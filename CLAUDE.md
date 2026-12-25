# Seminar presentation: Storytelling as Inverse Inverse Planning

## Seminar
- Masterseminar "Theory of Mind" 2026/27, HHU Düsseldorf, Dialog Systems and Machine Learning group.
- Organizer: Prof. Dr. Milica Gasic.
- Thursdays 12:30–14:00, room 25.33.00.41. Language: English. 5 CP.
- Page: https://www.cs.hhu.de/lehrstuehle-und-arbeitsgruppen/dialog-systems-and-machine-learning/lehre-und-abschlussarbeiten/standard-titel/oberseminar-1-1-1-1-2-2
- **This session: 21.01.2027, "Theory of Mind and storytelling".**
- Presenters: Aldo Costa and Jonas Ingenhaag (joint talk). Name both on every deliverable.
- Talk length and grading: not stated on the page. Ask the organizer.

## Readings (in `papers/`)
1. Chandra, Li, Tenenbaum, Ragan-Kelley (2023). *Storytelling as Inverse Inverse Planning.* CogSci version of SIGGRAPH 2023 work. Code: https://github.com/kach/acting-as-inverse-inverse-planning. Videos: https://osf.io/gyh8a/?view_only=0558bbedab964ae49e552ec3263227cf
2. Borges (1941). *The Garden of Forking Paths.* Companion literary text for the session.

## Neighbouring sessions (for links in the talk)
- 03.12.2026 Bayesian theory of mind (Baker et al.) — the inverse planner this paper builds on.
- 17.12.2026 LLM-augmented inverse planning.
- 14.01.2027 Memo probabilistic programming hands-on — candidate tool for a live demo.

## Layout
- `papers/` — source PDFs. Do not edit. Git-ignored (copyright): keep them local only.
- `notes.md` — reading notes and talk outline.
- `slides/` — the deck (`main.tex`), the presenter version with speaker notes (`main-notes.tex`), the one-page handout (`summary.tex`), paper figures in `assets/` (`fig*` = CogSci paper, `siggraph_*` = SIGGRAPH version, both CC BY 4.0).
- `slides/get-clips.py` — downloads the authors' videos and cuts the clips into `slides/video/` (git-ignored). Each important clip has its own scene slide (`\clip{name}{still}` in `main.tex`), and the next slide explains it.
- `slides/build-pptx.py` — converts `main.pdf` into `main.pptx` (native text and shapes, embedded videos, speaker notes from `main.tex`). `main.pptx` is git-ignored because it contains the videos. A new run overwrites edits made in PowerPoint.
- `slides/anim/` — older drawn hindering example. The deck no longer uses it.
- `playground/` — interactive page for our own understanding (not part of the talk). Open `playground/index.html`. Details in `playground/README.md`.
