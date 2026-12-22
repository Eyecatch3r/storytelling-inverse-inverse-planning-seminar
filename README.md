# Storytelling as Inverse Inverse Planning

Seminar talk by Aldo Costa and Jonas Ingenhaag. Master seminar "Theory of Mind", HHU Düsseldorf, 21 January 2027.

The talk reads Chandra, Li, Tenenbaum and Ragan-Kelley (2023), *Storytelling as Inverse Inverse Planning*, together with Borges (1941), *The Garden of Forking Paths*.

| File | Content |
|---|---|
| `slides/main.pdf` | Slides (beamer) |
| `slides/build-pptx.py` | Script that builds `slides/main.pptx`, the editable PowerPoint version with the videos inside |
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
python build-pptx.py
```

`build-pptx.py` needs `pip install python-pptx pymupdf` and the Calibri font. It reads `main.pdf`, `main.tex` and `video/`. A new run overwrites edits that you made in PowerPoint.

`main.pptx` works alone on every computer with PowerPoint. The clip links in `main.pdf` open files in `slides/video/`, so keep both in the same folder.

## Sources

- Code of the authors: https://github.com/kach/acting-as-inverse-inverse-planning
- Videos of the authors: https://osf.io/gyh8a/?view_only=0558bbedab964ae49e552ec3263227cf

The figures `fig*` come from the CogSci paper. The figures `siggraph_*` come from the SIGGRAPH version, *Acting as Inverse Inverse Planning* (arXiv:2305.16913). Both papers have a CC BY 4.0 license. We cropped the figures. The videos have no stated license, so the clips and `main.pptx` are not in this repository.
