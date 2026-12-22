# Storytelling as Inverse Inverse Planning

Seminar talk by Aldo Costa and Jonas Ingenhaag. Master seminar "Theory of Mind", HHU Düsseldorf, 21 January 2027.

The talk reads Chandra, Li, Tenenbaum and Ragan-Kelley (2023), *Storytelling as Inverse Inverse Planning*, together with Borges (1941), *The Garden of Forking Paths*.

| File | Content |
|---|---|
| `slides/main.pdf` | Slides |
| `slides/summary.pdf` | One-page handout |
| `slides/main-notes.tex` | Slides with speaker notes on a second screen |
| `slides/get-clips.py` | Download of the authors' videos for the clip links |
| `notes.md` | Reading notes, time plan, answers to likely questions |

## Build

Run these commands in `slides/`:

```
latexmk -pdf main.tex
latexmk -pdf summary.tex
latexmk -pdf main-notes.tex
python get-clips.py
```

The clip links in the slides open files in `slides/video/`. Run `get-clips.py` once on the computer that you present from. Keep `main.pdf` and `video/` in the same folder.

## Sources

- Code of the authors: https://github.com/kach/acting-as-inverse-inverse-planning
- Videos of the authors: https://osf.io/gyh8a/?view_only=0558bbedab964ae49e552ec3263227cf

The figures `fig*` come from the CogSci paper. The figures `siggraph_*` come from the SIGGRAPH version, *Acting as Inverse Inverse Planning* (arXiv:2305.16913). Both papers have a CC BY 4.0 license. We cropped the figures. The videos have no stated license, so they are not in this repository.
