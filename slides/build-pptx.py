"""Rebuild the beamer deck (main.pdf) as an editable PowerPoint file with embedded clips.

Run from slides/, after `latexmk -pdf main.tex` and `python get-clips.py`:
    python build-pptx.py [main.pdf] [main.pptx]
Needs: pip install python-pptx pymupdf

The script reads positions, colors and text from the PDF and writes native text boxes, shapes and
pictures. A still inside \\clip{name}{...} becomes the embedded video/name.mp4 at the same height.
Clicks first start the videos of a slide and then show its overlays. Speaker notes come from \\note{...} in main.tex.
Display formulas and icons become pictures. A new run overwrites edits made in PowerPoint.
"""
import io
import re
import struct
import sys
from pathlib import Path

import pymupdf
from lxml import etree
from PIL import Image, ImageFont
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls, qn
from pptx.util import Emu, Pt

HERE = Path(__file__).parent
PDF = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "main.pdf"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "main.pptx"
W, H = 453.543, 255.118                       # beamer page in PDF points
K = 12192000 / W                              # EMU per PDF point
S = K / 12700                                 # font scale: slide points per PDF point
FONT, BAR, BG = "Calibri", "23373B", "FAFAFA"
THEME = dict(dk1="000000", lt1="FFFFFF", dk2=BAR, lt2=BG, accent1="4C78A8", accent2="126E63",
             accent3="8E5BA8", accent4="B5443A", accent5="3E9B4F", accent6="D6409F",
             hlink="126E63", folHlink="126E63")
SCHEME = {v: k for k, v in THEME.items() if k not in ("hlink", "folHlink")}
SCHEME.update({"000000": "tx1", "FFFFFF": "bg1", BAR: "tx2", BG: "bg2"})
# Calibri is narrower than Latin Modern Sans. These factors give both fonts the same line width.
FACTOR = {(0, 5): 1.12, (0, 6): 1.08, (0, 7): 1.12, (0, 8): 1.12, (0, 9): 1.06, (0, 10): 1.035, (0, 12): 1.02,
          (0, 14): 1.01, (0, 17): .95, (1, 7): 1.1, (1, 8): 1.1, (1, 9): 1.06, (1, 10): 1.05, (1, 12): 1.1, (1, 14): 1.1}
KITCHEN = [(111, 14), (620, 14), (708, 340), (696, 368), (35, 368), (22, 340)]   # outline in the 730x384 clips
CALIBRI = [ImageFont.truetype(f"C:/Windows/Fonts/{f}", 200) for f in ("calibri.ttf", "calibrib.ttf")]
ALT = {
    "fig1_alignment": "Fig. 1: belief in hindering, indifference and helping over time, baseline scene",
    "fig1_robotgoal": "Fig. 1: belief in the robot's goal over time, baseline scene",
    "fig1_frames": "Fig. 1: four frames of the baseline helping scene",
    "fig2_alignment": "Fig. 2: belief in hindering, indifference and helping over time, optimized scene",
    "fig2_cheesegoal": "Fig. 2: belief in the cheese's goal over time, optimized scene",
    "fig2_frames": "Fig. 2: four frames of the optimized helping scene",
    "fig3_experiment1": "Fig. 3: share of matching answers per clip for six conditions",
    "fig4a_hopper": "Fig. 4a: a hopping robot pulls a box uphill",
    "fig4b_boxes": "Fig. 4b: how often viewers picked box (a) as heavier in six comparisons",
    "fig4c_stumble": "Fig. 4c: value function over time, with a forced dip in the shaded period",
}
CLIP_ALT = {
    "blocking": "opening scene, the robot settles on green while the cheese tries to reach it",
    "help-baseline": "baseline helping scene, the cheese reaches pink alone and the robot walks to green",
    "help-optimized": "optimized helping scene, the robot pushes the cheese toward its goal",
    "hinder-optimized": "optimized hindering scene, the robot pushes the cheese into a corner and blocks the door",
    "twist": "plot twist, the robot helps at first and hinders in the second half",
    "irony": "irony, the robot pushes the cheese away from green and toward pink",
    "flashback-help": "flashback that makes the push look helpful",
    "flashback-hinder": "flashback that makes the push look like hindering",
    "mime-only": "a hopping robot pulls a box uphill as if the box is heavy",
    "mime": "three hopping robots with a light box, a heavy box and the mime",
    "stumble": "a hopping robot stumbles on a hill and recovers",
    "arc": "the robot's fortunes rise, fall and rise again",
}


def hexcol(c):
    return "%02X%02X%02X" % tuple(round(255 * v) for v in c) if isinstance(c, (tuple, list)) else "%06X" % c


def norm(t):
    return re.sub(r"[\W_]+", "", t).lower()


# ------------------------------------------------------------------ read the PDF
class Obj:
    """One element of a slide, with the set of overlay steps that show it."""
    def __init__(self, kind, key, box, **kw):
        self.kind, self.key, self.box, self.steps = kind, key, pymupdf.Rect(box), set()
        self.__dict__.update(kw)


def is_bar(d):
    r = d["rect"]
    return r.width > W - 2 and (r.height > H - 2 or r.y1 < 32)


def assets():
    out = []
    for f in sorted((HERE / "assets").iterdir()):
        im = Image.open(f).convert("RGB")
        out.append((f, im.size, im.resize((8, 8)).tobytes()))
    return out


ASSETS = assets()


def find_asset(doc, xref):
    im = Image.open(io.BytesIO(doc.extract_image(xref)["image"])).convert("RGB")
    thumb = im.resize((8, 8)).tobytes()
    same = [a for a in ASSETS if a[1] == im.size]
    return min(same, key=lambda a: sum(abs(x - y) for x, y in zip(a[2], thumb)))[0] if same else None


def read_page(doc, page):
    objs = []
    clips = [(Path(l["file"]).stem, l["from"]) for l in page.get_links() if "video/" in (l.get("file") or "")]
    uris = [(l["uri"], l["from"]) for l in page.get_links() if l.get("uri")]
    for d in page.get_drawings():
        if is_bar(d) or d["rect"].y1 < 32 and d["rect"].height > 5:
            continue
        r = d["rect"]
        key = ("d", *[round(2 * v) for v in r], len(d["items"]), str(d.get("fill")), str(d.get("color")))
        objs.append(Obj("draw", key, r, d=d))
    for im in page.get_image_info(xrefs=True):
        r = pymupdf.Rect(im["bbox"])
        f = find_asset(doc, im["xref"]) if im["xref"] else None
        if not f:                             # a color gradient: keep it as a picture
            objs.append(Obj("shot", ("s", *map(round, r)), r, alt="Color scale from hinder to help"))
            continue
        crop = pymupdf.Rect(r)
        if Image.open(f).size == (800, 600):  # \kitchen cuts this margin off
            z = r.width / 800
            crop = pymupdf.Rect(r.x0 + 24 * z, r.y0 + 100 * z, r.x0 + 776 * z, r.y0 + 520 * z)
        clip = None
        for name, l in clips:
            if (l & crop).get_area() > .3 * l.get_area() and l.height > 20:
                clip, crop = name, crop & l
        objs.append(Obj("image", ("i", f.stem, round(crop.width)), crop, file=f, full=r, clip=clip))
    objs = [o for o in objs if -5 < o.box.x0 < W and -5 < o.box.y0 < H]
    lines = []
    flags = pymupdf.TEXT_PRESERVE_WHITESPACE
    for b in page.get_text("dict", flags=flags)["blocks"]:
        for l in b.get("lines", []):
            if l["bbox"][0] > W or l["bbox"][3] < 0:
                continue
            count, turned = len(lines), abs(l["dir"][1]) > .5
            seg = []
            for s in l["spans"]:
                mid = pymupdf.Point((s["bbox"][0] + s["bbox"][2]) / 2, (s["bbox"][1] + s["bbox"][3]) / 2)
                if any(mid in r for _, r in clips):       # "Play clip" links: replaced by the video
                    continue
                s["uri"] = next((u for u, r in uris if mid in r), None)
                if "Awesome" in s["font"]:
                    if s["text"].strip():
                        objs.append(Obj("icon", ("k", *map(round, s["bbox"])), s["bbox"], color=s["color"]))
                    lines.append((seg, turned, False, None))
                    seg = []
                elif s["text"].strip() or seg:
                    seg.append(s)
            # a credit line stays centered when its "Play clip" link is gone
            row = pymupdf.Rect(l["bbox"])
            for _, r in sorted(clips, key=lambda c: c[1].x0):
                if r.height < 20 and r.y0 < row.y1 and r.y1 > row.y0 and r.x0 - row.x1 < 20:
                    row |= r
            mid, cut = (row.x0 + row.x1) / 2, row.x1 > l["bbox"][2] + 1 or any(row.intersects(r) for _, r in clips)
            lines.append((seg, turned, len(lines) > count, None))
            if cut and abs(mid - W / 2) < 3:
                lines[count] = (*lines[count][:3], W / 2)
    for seg, turned, icon, mid in lines:
        while seg and not seg[-1]["text"].strip():
            seg.pop()
        if seg:
            objs.append(make_line(seg, turned, icon, mid))
    return objs


def make_line(spans, turned=False, icon=False, mid=None):
    number = re.match(r"\d\.$", spans[0]["text"].strip()) and len(spans) > 1 and spans.pop(0)
    while number and not spans[0]["text"].strip():
        spans.pop(0)
    big = max(spans, key=lambda s: (round(s["size"], 1), len(s["text"])))
    box = pymupdf.Rect(spans[0]["bbox"][0], big["bbox"][1], max(s["bbox"][2] for s in spans), big["bbox"][3])
    if turned:
        box = pymupdf.Rect(spans[0]["bbox"])
        for s in spans:
            box |= s["bbox"]
    text = "".join(s["text"] for s in spans)
    if mid:
        half = box.width / 2
        box.x0, box.x1 = mid - half, mid + half
    return Obj("line", ("t", text, round(box.x0) if len(text) < 40 else 0, round(big["origin"][1])), box, spans=spans, text=text,
               base=big["origin"][1], size=big["size"], turned=turned, icon=icon,
               mid=mid, bullet=(number["text"].strip(), number["bbox"][0]) if number else None)


def math(o):
    return any("Math" in s["font"] or "LMRoman" in s["font"] for s in o.spans)


def pull_formulas(objs):
    """Display formulas (and formulas with large brackets) become one picture each."""
    lines = [o for o in objs if o.kind == "line"]
    def stacked(o):                           # a superscript directly above a subscript
        side = [s["origin"][1] - o.base for s in o.spans if s["size"] < o.size * .85 and s["text"].strip()]
        return any(a * b < -.5 for a, b in zip(side, side[1:]))
    seeds = [o for o in lines if any("Extension" in s["font"] for s in o.spans) or stacked(o) and len(re.findall(r"[A-Za-z]{3,}", o.text)) < 3]
    done = set()
    for seed in seeds:
        if seed in done:
            continue
        group, box = {seed}, pymupdf.Rect(seed.box)
        grown = True
        while grown:
            grown = False
            for o in lines:
                if o in group or o.box.y0 > box.y1 + 3 or o.box.y1 < box.y0 - 6 or o.box.x0 > box.x1 + 30 or o.box.x1 < box.x0 - 30 or o.bullet:
                    continue
                words = len(re.findall(r"[A-Za-z]{3,}", o.text))
                within = (o.box & box).get_area() > .5 * o.box.get_area()
                if words < 3 and (math(o) or within or o.text.strip().endswith("=")) or o.size < 8.5 and words < 7 and o.box.y0 > box.y0:
                    group.add(o)
                    box |= o.box
                    grown = True
        for o in objs:
            if o.kind == "draw" and o.box.height < 1.5 and o.box in box + (-1, -1, 1, 1):
                group.add(o)
        done |= group
        text = " ".join(o.text for o in sorted(group & set(lines), key=lambda o: (round(o.base), o.box.x0)))
        objs = [o for o in objs if o not in group]
        objs.append(Obj("shot", ("f", *map(round, box)), box + (-1, -1.5, 1.5, 2), alt="Formula: " + text))
    return objs


def read_deck():
    doc, frames = pymupdf.open(PDF), []
    for page in doc:
        objs = pull_formulas(read_page(doc, page))
        number = "".join(o.text for o in objs if o.kind == "line" and o.box.x0 > 410 and o.box.y0 > 243)
        if not frames or number != frames[-1]["number"] or not number:
            frames.append(dict(number=number, objs=[], seen={}, pages=[]))
        fr = frames[-1]
        step = len(fr["pages"])
        fr["pages"].append(page)
        for o in objs:
            if o.key in fr["seen"]:
                old = fr["seen"][o.key]
                old.steps.add(step)
                if o.kind == "line" and o.mid and not old.mid:
                    old.mid, old.box = o.mid, o.box
            else:
                o.steps, fr["seen"][o.key] = {step}, o
                fr["objs"].append(o)
    return frames


# ------------------------------------------------------------------ group lines into text boxes
def width(o_or_text, bold=0, size=10):
    if isinstance(o_or_text, Obj):
        return sum(width(s["text"], "Bold" in s["font"], s["size"]) for s in o_or_text.spans)
    return CALIBRI[bool(bold)].getlength(o_or_text) / 200 * size * factor(bold, size)


def factor(bold, size):
    return FACTOR.get((int(bool(bold)), round(size)), 1.04)


def attach_bullets(lines):
    out = []
    for o in lines:
        t = o.text.strip()
        if t == "\u22c6" or re.fullmatch(r"\d\.", t):
            host = [p for p in lines if p is not o and abs(p.base - o.base) < 2 and 0 < p.box.x0 - o.box.x0 < 25]
            if host:
                host[0].bullet = (t, o.box.x0)
                continue
        out.append(o)
    return out


def container(o, rects):
    c = pymupdf.Point((o.box.x0 + o.box.x1) / 2, (o.box.y0 + o.box.y1) / 2)
    inside = [r for r in rects if c in r.box and r.steps >= o.steps and r.box.width > o.box.width - 1]
    return min(inside, key=lambda r: r.box.get_area()) if inside else None


def make_boxes(lines, rects):
    lines = attach_bullets(lines)
    for o in lines:
        o.host = container(o, rects)
    left, boxes = sorted(lines, key=lambda o: (o.box.y0, o.box.x0)), []
    while left:
        box = [left.pop(0)]
        while True:
            a = box[-1]
            best = None
            for b in left:
                d = b.base - a.base
                if d < 3 or d > 2.7 * a.size or b.steps != a.steps or b.host is not a.host or abs(b.size - a.size) > .3 or a.turned or b.icon or a.icon and a.host and a.host.node:
                    continue
                if any(c is not b and c is not a and 2 < c.base - a.base < d - 2 and c.box.x0 < a.box.x1 and c.box.x1 > a.box.x0 for c in lines):
                    continue
                same_left = abs(b.box.x0 - box[0].box.x0) < 1.5
                same_mid = abs(b.box.x0 + b.box.x1 - a.box.x0 - a.box.x1) < 3
                if not (same_left or same_mid):
                    continue
                table = any(c is not b and abs(c.base - b.base) < 2 and c.host is b.host and not c.bullet for c in lines)
                if d > 1.4 * a.size and (table or a.host and a.host.node):
                    continue
                best = b
                break
            if not best:
                break
            left.remove(best)
            box.append(best)
        boxes.append(box)
    return boxes


def paragraphs(box):
    """Join wrapped lines. A line starts a new paragraph if its first word fits on the line before."""
    right = max(o.box.x1 for o in box)
    widest = max(o.box.width for o in box)
    paras = [[box[0]]]
    for a, b in zip(box, box[1:]):
        first = b.text.split()[0]
        w = width(first, "Bold" in b.spans[0]["font"], b.size) + a.size * .28
        fits = a.box.width + w < widest - 1 if abs(a.box.x0 - b.box.x0) > 1.5 else a.box.x1 + w < right - 1
        looks = [{(s["color"], "Bold" in s["font"]) for s in o.spans if s["text"].strip()} for o in (a, b)]
        restyled = len(looks[0]) == len(looks[1]) == 1 and looks[0] != looks[1] and a.host and a.host.node
        if b.bullet or fits or restyled or b.base - a.base > 1.4 * a.size:
            paras.append([b])
        else:
            paras[-1].append(b)
    return paras


def alignment(box, host):
    if box[0].icon or any(o.bullet for o in box):
        return "l"
    if box[0].mid:
        return "ctr"
    xs, mids = [o.box.x0 for o in box], [(o.box.x0 + o.box.x1) / 2 for o in box]
    if len(box) > 1:
        return "ctr" if max(xs) - min(xs) > 1.5 and max(mids) - min(mids) < 4 else "l"
    if host and host.node and abs(mids[0] - (host.box.x0 + host.box.x1) / 2) < 1.5:
        return "ctr"
    return "ctr" if abs(mids[0] - W / 2) < 1.5 and xs[0] > 32 else "l"


# ------------------------------------------------------------------ write PowerPoint
def e(v):
    return Emu(round(v * K))


def color(fmt, hexa):
    scheme = SCHEME.get(hexa)
    if not scheme:
        fmt.rgb = RGBColor.from_string(hexa)
        return
    fmt.rgb = RGBColor(0, 0, 0)
    el = fmt._xFill if hasattr(fmt, "_xFill") else fmt._color._xClr.getparent()
    for c in list(el):
        el.remove(c)
    etree.SubElement(el, qn("a:schemeClr")).set("val", scheme)


def write_runs(p, lines, scale=1):
    spans = []
    for i, o in enumerate(lines):
        for s in o.spans:
            spans.append(dict(s, line=o))
        if i + 1 < len(lines):
            if spans[-1]["text"].endswith("-") and lines[i + 1].text[0].islower():
                spans[-1]["text"] = spans[-1]["text"][:-1]
            else:
                spans.append(dict(spans[-1], text=" "))
    runs = []
    for s in spans:
        o = s["line"]
        drop = o.base - s["origin"][1]
        small = s["size"] < o.size * .85 and abs(drop) > .5 and s["text"].strip()
        style = ("Bold" in s["font"], "Oblique" in s["font"] or "MathItalic" in s["font"], "Mono" in s["font"],
                 s["color"], round(o.size if small else s["size"], 1), (25000 if drop > 0 else -25000) if small else 0, s["uri"])
        if runs and not s["text"].strip():
            runs[-1][1] += s["text"]
        elif runs and runs[-1][0] == style:
            runs[-1][1] += s["text"]
        else:
            runs.append([style, s["text"]])
    for (bold, ital, mono, col, size, shift, uri), text in runs:
        r = p.add_run()
        text = re.sub(r"([→∝∈])(?=[^\s,])", r"\1 ", re.sub(r"(?<=\S)([∝∈])", r" \1", text))
        r.text = re.sub(r"\s+", " ", text.replace("\u22c6", "").replace("\ufe01", "")) if text.strip() else " "
        f = r.font
        f.size = Pt(int(2 * size * factor(bold, size) * S * scale) / 2)
        f.bold, f.italic = bold or None, ital or None
        if mono:
            f.name = "Consolas"
            f.size = Pt(int(1.8 * size * S) / 2)
        color(f.color, hexcol(col))
        if shift:
            r._r.get_or_add_rPr().set("baseline", str(shift))
        if uri:
            r.hyperlink.address = uri


def set_text(tf, paras, align, host_shape=False):
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    prev = None
    for i, lines in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        o = lines[0]
        fs = int(2 * o.size * factor("Bold" in o.spans[0]["font"], o.size) * S) / 2
        natural = 1.2207 * fs
        lead = (lines[1].base - o.base) * S if len(lines) > 1 else 1.2 * o.size * S
        gap = 0
        if prev is not None:
            gap = (o.base - prev.base) * S - lead
            if gap < 0:
                lead, gap = lead + gap, 0
        p.line_spacing = round(min(lead / natural, 1.0), 2)
        p.space_before = Pt(round(gap + max(0, lead - natural), 1)) if i else Pt(0)
        p.alignment = PP_ALIGN.CENTER if align == "ctr" else PP_ALIGN.LEFT
        if o.bullet:
            ppr = p._p.get_or_add_pPr()
            ind = round((o.box.x0 - o.bullet[1]) * K)
            ppr.set("marL", str(ind))
            ppr.set("indent", str(-ind))
            tag = '<a:buFont %s typeface="+mj-lt"/><a:buAutoNum %s type="arabicPeriod"/>' if o.bullet[0][0].isdigit() \
                else '<a:buFont %s typeface="Arial"/><a:buChar %s char="&#8226;"/>'
            for part in re.findall(r"<[^>]+/>", tag):
                ppr.append(parse_xml(part % nsdecls("a")))
        write_runs(p, lines)
        prev = lines[-1]


def add_textbox(shapes, box, align, limit):
    paras = paragraphs(box)
    x0, x1 = min(o.bullet[1] if o.bullet else o.box.x0 for o in box), max(o.box.x1 for o in box)
    need = max(width(o) for o in box)
    if align == "ctr":
        mid, half = (x0 + x1) / 2, max(x1 - x0, need) / 2 + 3
        x0, x1 = mid - half, mid + half
    else:
        x1 = max(x1, min(o.box.x0 for o in box) + need) + 3
        if limit and len(box) > 1:
            x1 = min(max(x1, x0 + 20), max(limit, x1 - 2))
    o = box[0]
    lead = (paras[0][1].base - o.base) if len(paras[0]) > 1 else 1.2 * o.size
    fs = o.size * factor("Bold" in o.spans[0]["font"], o.size)
    pct = min(lead / (1.2207 * fs), 1)
    top = o.base - fs * (.952 - 1.2207 * (1 - pct))
    bottom = box[-1].base + .28 * o.size
    tb = shapes.add_textbox(e(x0), e(top), e(x1 - x0), e(bottom - top))
    tb.text_frame.word_wrap = len(box) > 1
    set_text(tb.text_frame, paras, align)
    if o.turned:                              # rotate around the center of the original label
        w, h = need + 6, 1.3 * o.size
        cx, cy = (o.box.x0 + o.box.x1) / 2, (o.box.y0 + o.box.y1) / 2
        tb.left, tb.top, tb.width, tb.height, tb.rotation = e(cx - w / 2), e(cy - h / 2), e(w), e(h), -90
        tb.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
    tb.name = "Text: " + o.text[:30]
    return tb


def shape_kind(d):
    kinds = "".join(i[0] for i in d["items"])
    r = d["rect"]
    if kinds in ("re", "qu"):
        return "rect"
    if kinds in ("llll", "lll") and d["fill"] is not None or kinds == "llll":
        pts = [q for i in d["items"] for q in i[1:]]
        if all(min(abs(q.x - r.x0), abs(q.x - r.x1)) < .1 and min(abs(q.y - r.y0), abs(q.y - r.y1)) < .1 for q in pts):
            return "rect"
    if kinds == "cccc" and abs(r.width - r.height) < .2:
        return "ellipse"
    if kinds == "lclclclc":
        return "round"
    if kinds == "l":
        return "line"
    return "free"


def style_shape(sh, d):
    if d.get("fill") is not None and shape_kind(d) != "line":
        sh.fill.solid()
        color(sh.fill.fore_color, hexcol(d["fill"]))
    elif shape_kind(d) != "line":
        sh.fill.background()
    if d.get("color") is not None:
        color(sh.line.color, hexcol(d["color"]))
        sh.line.width = Pt(round((d["width"] or .4) * S, 2))
        if d.get("dashes") and d["dashes"].strip()[:3] != "[] ":
            sh.line.dash_style = MSO_LINE.DASH if (d["width"] or 0) > .9 else MSO_LINE.LONG_DASH
    else:
        sh.line.fill.background()


def add_drawing(shapes, o):
    d, r, kind = o.d, o.box, shape_kind(o.d)
    if kind == "line":
        a, b = d["items"][0][1:3]
        sh = shapes.add_connector(MSO_CONNECTOR.STRAIGHT, e(a.x), e(a.y), e(b.x), e(b.y))
    elif kind in ("rect", "ellipse", "round"):
        auto = dict(rect=MSO_SHAPE.RECTANGLE, ellipse=MSO_SHAPE.OVAL, round=MSO_SHAPE.ROUNDED_RECTANGLE)[kind]
        sh = shapes.add_shape(auto, e(r.x0), e(r.y0), e(r.width), e(r.height))
        if kind == "round":
            c = next(i for i in d["items"] if i[0] == "c")
            sh.adjustments[0] = min(.5, abs(c[1].x - c[4].x) / min(r.width, r.height))
    else:
        w, h = max(r.width, .01), max(r.height, .01)
        sh = shapes.add_shape(MSO_SHAPE.RECTANGLE, e(r.x0), e(r.y0), e(w), e(h))
        pt = lambda q: f'<a:pt x="{round((q.x - r.x0) * K)}" y="{round((q.y - r.y0) * K)}"/>'
        path, cur, start = "", None, None
        for i in d["items"]:
            if i[0] == "re":
                q = i[1]
                path += f"<a:moveTo>{pt(q.tl)}</a:moveTo>" + "".join(f"<a:lnTo>{pt(c)}</a:lnTo>" for c in (q.tr, q.br, q.bl)) + "<a:close/>"
                continue
            if cur is None or abs(cur - i[1]) > .05:
                path += f"<a:moveTo>{pt(i[1])}</a:moveTo>"
            path += f"<a:lnTo>{pt(i[2])}</a:lnTo>" if i[0] == "l" else "<a:cubicBezTo>" + "".join(map(pt, i[2:5])) + "</a:cubicBezTo>"
            cur = i[-1]
        close = "<a:close/>" if d.get("closePath") or d.get("fill") is not None else ""
        geom = parse_xml(f'<a:custGeom {nsdecls("a")}><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/>'
                         f'<a:pathLst><a:path w="{round(w * K)}" h="{round(h * K)}">{path}{close}</a:path></a:pathLst></a:custGeom>')
        old = sh._element.spPr.find(qn("a:prstGeom"))
        old.getparent().replace(old, geom)
    style_shape(sh, d)
    st = sh._element.find(qn("p:style"))
    if st is not None:
        sh._element.remove(st)
    sh.name = {"line": "Line", "rect": "Box", "round": "Box", "ellipse": "Dot"}.get(kind, "Drawing")
    return sh


def shot(page, box, dpi=500):
    return page.get_pixmap(clip=box, dpi=dpi, alpha=False)


def icon_png(page, box, col):
    pm = shot(page, box, 600)
    im = Image.frombytes("RGB", (pm.width, pm.height), pm.samples)
    bg, fg = im.getpixel((0, 0)), ((col >> 16) & 255, (col >> 8) & 255, col & 255)
    den = sum((f - b) ** 2 for f, b in zip(fg, bg)) or 1
    alpha = Image.new("L", im.size)
    alpha.putdata([max(0, min(255, round(255 * sum((p - b) * (f - b) for p, f, b in zip(px, fg, bg)) / den))) for px in im.get_flattened_data()])
    out = Image.new("RGBA", im.size, fg + (0,))
    out.putalpha(alpha)
    buf = io.BytesIO()
    out.save(buf, "PNG")
    buf.seek(0)
    return buf


def add_picture(shapes, o, box):
    pic = shapes.add_picture(str(o.file), e(box.x0), e(box.y0), e(box.width), e(box.height))
    f, c = o.full, o.box
    pic.crop_left, pic.crop_right = max(0, (c.x0 - f.x0) / f.width), max(0, (f.x1 - c.x1) / f.width)
    pic.crop_top, pic.crop_bottom = max(0, (c.y0 - f.y0) / f.height), max(0, (f.y1 - c.y1) / f.height)
    name = o.file.stem
    describe(pic, name, ALT.get(name, "Frames from the kitchen world: " + name.split("_", 2)[-1].replace("_", " ")))
    return pic


def describe(sh, name, alt):
    sh.name = name
    sh._element.xpath(".//p:cNvPr")[0].set("descr", alt)


def add_clip(slide, name, box):
    """Embed the video at the height of the still and centered on it."""
    mp4, jpg = HERE / f"video/{name}.mp4", HERE / f"video/{name}.jpg"
    iw, ih = Image.open(jpg).size
    w = box.height * iw / ih
    mv = slide.shapes.add_movie(str(mp4), e((box.x0 + box.x1 - w) / 2), e(box.y0), e(w), e(box.height), str(jpg), "video/mp4")
    describe(mv, "Video: " + name, "Video: " + CLIP_ALT[name])
    if (iw, ih) == (730, 384):                # mask the black corners around the kitchen
        path = "".join(f'<a:{"lnTo" if i else "moveTo"}><a:pt x="{a}" y="{b}"/></a:{"lnTo" if i else "moveTo"}>' for i, (a, b) in enumerate(KITCHEN))
        geom = mv._element.spPr.find(qn("a:prstGeom"))
        geom.getparent().replace(geom, parse_xml(f'<a:custGeom {nsdecls("a")}><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/>'
                                                 f'<a:pathLst><a:path w="730" h="384">{path}<a:close/></a:path></a:pathLst></a:custGeom>'))
    data = mp4.read_bytes()                   # length: time scale and duration in the mvhd box
    scale, length = struct.unpack(">II", data[data.index(b"mvhd") + 16:][:8])
    return mv, round(1000 * length / scale)


# ------------------------------------------------------------------ animations
def timing(slide, moves, videos):
    """moves: {step: [(shape, "entr"|"exit")]}, videos: [(shape, length in ms)]"""
    n = [2]

    def nid():
        n[0] += 1
        return n[0]

    def effect(sh, cls, first):
        vis = "visible" if cls == "entr" else "hidden"
        grp = ' grpId="0"' if sh._element.tag == qn("p:sp") else ""
        return (f'<p:par><p:cTn id="{nid()}" presetID="1" presetClass="{cls}" presetSubtype="0" fill="hold"{grp} nodeType="{"clickEffect" if first else "withEffect"}">'
                f'<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="{nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
                f'<p:tgtEl><p:spTgt spid="{sh.shape_id}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>'
                f'<p:to><p:strVal val="{vis}"/></p:to></p:set></p:childTnLst></p:cTn></p:par>')

    def command(sh, preset, cmd, ms):
        return (f'<p:par><p:cTn id="{nid()}" presetID="{preset}" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst>'
                f'<p:childTnLst><p:cmd type="call" cmd="{cmd}"><p:cBhvr><p:cTn id="{nid()}" dur="{ms}" fill="hold"/><p:tgtEl><p:spTgt spid="{sh.shape_id}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>')

    clicks = ""
    steps = [command(sh, 1, "playFrom(0.0)", ms) for sh, ms in videos]
    steps += ["".join(effect(sh, cls, i == 0) for i, (sh, cls) in enumerate(moves[step])) for step in sorted(moves)]
    for inner in steps:
        clicks += (f'<p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>'
                   f'<p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{inner}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>')
    main = (f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>{clicks}</p:childTnLst></p:cTn>'
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>') if clicks else ""
    vids = ""
    for sh, _ in videos:                      # a click on the video itself pauses it and starts it again
        on = f'<p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="{sh.shape_id}"/></p:tgtEl></p:cond>'
        vids += (f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="{nid()}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst>{on}</p:stCondLst>'
                 f'<p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst><p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
                 f'<p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{command(sh, 2, "togglePause", 1)}</p:childTnLst></p:cTn></p:par>'
                 f'</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:nextCondLst>{on}</p:nextCondLst></p:seq>')
    for sh, _ in videos:
        vids += (f'<p:video><p:cMediaNode vol="80000"><p:cTn id="{nid()}" fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>'
                 f'<p:tgtEl><p:spTgt spid="{sh.shape_id}"/></p:tgtEl></p:cMediaNode></p:video>')
    builds = "".join(f'<p:bldP spid="{sh.shape_id}" grpId="0"{" animBg=" + chr(34) + "1" + chr(34) if sh._element.spPr.find(qn("a:solidFill")) is not None or not sh.has_text_frame or not sh.text_frame.text else ""}/>'
                     for sh in {m[0].shape_id: m[0] for ms in moves.values() for m in ms}.values() if sh._element.tag == qn("p:sp"))
    for old in slide._element.findall(qn("p:timing")):
        slide._element.remove(old)
    if not (main or vids):
        return
    slide._element.append(parse_xml(
        f'<p:timing {nsdecls("p")}><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>{main}{vids}</p:childTnLst></p:cTn></p:par></p:tnLst>'
        + (f"<p:bldLst>{builds}</p:bldLst>" if builds else "") + "</p:timing>"))


# ------------------------------------------------------------------ template
def template():
    prs = Presentation()
    prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)
    keep = {"Title Slide", "Title Only"}
    for lay in list(prs.slide_layouts):
        if lay.name not in keep:
            prs.slide_layouts.remove(lay)
    master = prs.slide_master
    theme = next(r.target_part for r in master.part.rels.values() if r.reltype.endswith("/theme"))
    root = etree.fromstring(theme.blob)
    root.set("name", "Seminar")
    for k, v in THEME.items():
        el = root.find(".//" + qn("a:" + k))
        for c in list(el):
            el.remove(c)
        etree.SubElement(el, qn("a:srgbClr")).set("val", v)
    for tag in ("a:majorFont", "a:minorFont"):
        root.find(".//" + qn(tag)).find(qn("a:latin")).set("typeface", FONT)
    theme._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
    bg = '<p:bg %s><p:bgPr><a:solidFill><a:schemeClr val="bg2"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>' % nsdecls("p", "a")
    csld = master._element.find(qn("p:cSld"))
    for old in csld.findall(qn("p:bg")):
        csld.remove(old)
    csld.insert(0, parse_xml(bg))

    def place(sh, x, y, w, h):
        sh.left, sh.top, sh.width, sh.height = e(x), e(y), e(w), e(h)

    def restyle(sh, size, col, bold=False, anchor=MSO_ANCHOR.MIDDLE, algn="l"):
        tf = sh.text_frame
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = anchor
        body = sh._element.txBody
        for af in body.bodyPr.xpath("a:normAutofit|a:spAutoFit"):
            body.bodyPr.remove(af)
        ls = body.find(qn("a:lstStyle"))
        for c in list(ls):
            ls.remove(c)
        ls.append(parse_xml(f'<a:lvl1pPr {nsdecls("a")} marL="0" indent="0" algn="{algn}"><a:buNone/><a:defRPr sz="{size * 100}" b="{int(bold)}">'
                            f'<a:solidFill><a:schemeClr val="{col}"/></a:solidFill></a:defRPr></a:lvl1pPr>'))

    for holder in [master, *prs.slide_layouts]:
        first = holder.name == "Title Slide" if holder is not master else False
        for ph in list(holder.placeholders):
            kind = ph.placeholder_format.type
            name = str(kind)
            if "DATE" in name:
                ph._element.getparent().remove(ph._element)
            elif "SLIDE_NUMBER" in name:
                place(ph, W - 60, 245, 55, 8)
                restyle(ph, 12, "tx2", algn="r")
            elif "FOOTER" in name:
                place(ph, 4, 245, 200, 8)
                restyle(ph, 12, "tx2")
            elif "SUBTITLE" in name:
                place(ph, 28.3, 108.5, 400, 32)
                restyle(ph, 26, "tx2", anchor=MSO_ANCHOR.TOP)
            elif "TITLE" in name:
                place(ph, *((28.3, 85, 397, 24) if first else (8.5, 2, 436, 26)))
                restyle(ph, 32 if first else 28, "tx2" if first else "bg1", True)
            elif "BODY" in name:
                place(ph, 28.3, 40, 397, 195)
        if holder is not master and not first:
            bar = holder.shapes._spTree
            bar.insert(2, parse_xml(
                f'<p:sp {nsdecls("p", "a")}><p:nvSpPr><p:cNvPr id="90" name="Title bar"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/>'
                f'<a:ext cx="12192000" cy="{round(BAR_H * K)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>'))
    return prs


BAR_H = 29.2


def footer(slide, kind, idx, inner):
    slide.shapes._spTree.append(parse_xml(
        f'<p:sp {nsdecls("p", "a")}><p:nvSpPr><p:cNvPr id="{800 + idx}" name="{kind}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="{kind}" sz="quarter" idx="{idx}"/></p:nvPr></p:nvSpPr>'
        f'<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p>{inner}</a:p></p:txBody></p:sp>'))


# ------------------------------------------------------------------ speaker notes
def balanced(t, i):
    depth, j = 0, i
    while True:
        depth += {"{": 1, "}": -1}.get(t[j], 0) if t[j - 1] != "\\" else 0
        j += 1
        if not depth:
            return t[i + 1:j - 1]


def plain(t):
    t = t.replace("``", "“").replace("''", "”").replace("--", "–").replace("\\ ", " ").replace("$\\beta=1$", "β = 1").replace("$N=70$", "N = 70")
    t = re.sub(r"\\(?:textbf|texttt|emph|textit)\{([^{}]*)\}", r"\1", t)
    t = re.sub(r"\\([%$&#_])", r"\1", t).replace("~", " ")
    return "\n\n".join(" ".join(p.split()) for p in t.split("\n\n")).strip()


def read_notes():
    tex, out = (HERE / "main.tex").read_text(encoding="utf8"), {}
    for body in tex.split("\\begin{frame}")[1:]:
        body = body.split("\\end{frame}")[0]
        if "\\note{" not in body or "\\thesection" in body:   # the dividers come below
            continue
        title = "" if "\\titlepage" in body else plain(balanced(body, 0))
        out[norm(title)] = plain(balanced(body, body.index("\\note{") + 5))
    talk, mark = tex.split("\\appendix")[0], "\\renewcommand{\\partnote}"
    for n, part in enumerate(re.split(r"(?m)^(?=\\section\{)", talk)[1:], 1):
        before = talk[:talk.index(part)]
        if mark in before[before.rfind("\\end{frame}"):]:
            name = plain(balanced(part, part.index("{")))
            out[norm(f"Part {n}: {name}")] = plain(balanced(before, before.rindex(mark) + len(mark)))
    return out


# ------------------------------------------------------------------ slides
def cluster(objs):
    """Connected drawings form one group, so that a diagram moves as a whole."""
    groups = []
    for o in objs:
        hit = [g for g in groups if g[0].steps == o.steps and any((o.box + (-1.5, -1.5, 1.5, 1.5)).intersects(p.box + (-.1, -.1, .1, .1)) for p in g)]
        merged = [o]
        for g in hit:
            merged = g + merged
            groups.remove(g)
        groups.append(merged)
    return groups


def build_slide(prs, fr, notes):
    objs, last = fr["objs"], len(fr["pages"]) - 1
    first = not fr["number"]
    slide = prs.slides.add_slide(next(l for l in prs.slide_layouts if l.name == ("Title Slide" if first else "Title Only")))
    lines = [o for o in objs if o.kind == "line"]
    made = []                                 # (shape, steps)
    if first:
        head = [o for o in lines if o.size > 13]
        sub = [o for o in lines if 11 < o.size <= 13]
        slide.shapes.title.text_frame.text = " ".join(o.text for o in head)
        p = slide.placeholders[1].text_frame.paragraphs[0]
        write_runs(p, sub)
        for r in p.runs:
            r.font.size = None
        title = ""
    else:
        head, sub = [o for o in lines if o.box.y1 < 27], []
        title = " ".join(o.text for o in head)
        slide.shapes.title.text_frame.text = title
        foot = [o for o in lines if o.box.y0 > 243 and o.size < 5.5]
        text = " ".join(o.text for o in foot if o.box.x0 < 400)
        if text:
            footer(slide, "ftr", 11, f"<a:r><a:rPr lang='en-US'/><a:t>{text.replace('&', '&amp;')}</a:t></a:r>")
        footer(slide, "sldNum", 12, "<a:fld id='{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}' type='slidenum'><a:rPr lang='en-US'/><a:t>‹#›</a:t></a:fld>")
        sub = foot
    lines = [o for o in lines if o not in head and o not in sub]

    draws = [o for o in objs if o.kind == "draw"]
    for o in draws:
        o.node = o.d.get("color") is not None or shape_kind(o.d) == "ellipse"
    rects = [o for o in draws if shape_kind(o.d) in ("rect", "round", "ellipse") and o.box.height > 5]
    boxes = make_boxes(lines, rects)
    inside = {}                               # shape text: one centered box in one node
    for b in boxes:
        h = b[0].host
        if h:
            inside.setdefault(h, []).append(b)
    centered = {}
    for h, bs in inside.items():
        y0, y1 = bs[0][0].box.y0, bs[0][-1].box.y1
        full = [(o.box.x0 + o.box.x1) / 2 for o in bs[0]]
        icons = any(o.kind == "icon" and o.box in h.box for o in objs)
        if len(bs) == 1 and not icons and not any(o.bullet for o in bs[0]) and all(abs(m - (h.box.x0 + h.box.x1) / 2) < 1.5 for m in full) \
                and abs((y0 + y1) / 2 - (h.box.y0 + h.box.y1) / 2) < 3 and h.steps == bs[0][0].steps:
            centered[h] = bs[0]
    panels = {o for o in draws if not o.node and (o in inside and o not in centered) or o.box.width > 390 and o.box.height < 2 or o.box.height > 5 and o.d.get("fill") is not None
              and hexcol(o.d["fill"]) in ("E3E6E7", "CED3D3") or any(q.kind == "image" and q.box in o.box for q in objs)}
    free = [b for b in boxes if b not in centered.values()]

    def draw(shapes, o):
        sh = add_drawing(shapes, o)
        if o in centered:
            set_text(sh.text_frame, paragraphs(centered[o]), "ctr")
            sh.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
            sh.text_frame.word_wrap = any(len(p) > 1 for p in paragraphs(centered[o]))
            sh.name = "Box: " + centered[o][0].text[:30]
        return sh

    def text(shapes, b):
        h = b[0].host
        limit = h.box.x1 - 3 if h else 428
        return add_textbox(shapes, b, alignment(b, h), limit)

    for o in draws:
        if o in panels:
            made.append((draw(slide.shapes, o), o.steps))
    for g in cluster([o for o in draws if o not in panels]):
        area = pymupdf.Rect(g[0].box)
        for o in g:
            area |= o.box
        own = [b for b in free if b[0].steps == g[0].steps and all(o.box in area + ((-1, -1, 1, 1) if len(o.text) > 4 else (-22, -3, 3, 11)) for o in b)]
        if len(g) + len(own) < 3:
            made += [(draw(slide.shapes, o), o.steps) for o in g]
            continue
        grp = slide.shapes.add_group_shape()
        for o in g:
            draw(grp.shapes, o)
        for b in own:
            text(grp.shapes, b)
            free.remove(b)
        grp.name = "Diagram"
        made.append((grp, g[0].steps))

    videos = {}                               # clip name: (shape, length)
    for o in objs:
        page = fr["pages"][max(o.steps)]
        if o.kind == "shot":
            pm = shot(page, o.box)
            pic = slide.shapes.add_picture(io.BytesIO(pm.tobytes("png")), e(o.box.x0), e(o.box.y0), e(o.box.width), e(o.box.height))
            describe(pic, "Formula" if o.alt.startswith("Formula") else "Color scale", o.alt)
            made.append((pic, o.steps))
        elif o.kind == "icon":
            box = o.box + (-1, -1, 1, 1)
            pic = slide.shapes.add_picture(icon_png(page, box, o.color), e(box.x0), e(box.y0), e(box.width), e(box.height))
            describe(pic, "Icon", "")
            made.append((pic, o.steps))
        elif o.kind == "image":
            if not o.clip:
                made.append((add_picture(slide.shapes, o, o.box), o.steps))
            elif o.clip not in videos:        # one video replaces all stills of the clip
                videos[o.clip] = add_clip(slide, o.clip, o.box)
                made.append((videos[o.clip][0], set(range(last + 1))))
    for b in free:
        made.append((text(slide.shapes, b), b[0].steps))

    moves = {}
    for sh, steps in made:
        if 0 not in steps:
            moves.setdefault(min(steps), []).append((sh, "entr"))
        if max(steps) < last:
            moves.setdefault(max(steps) + 1, []).insert(0, (sh, "exit"))
    out = [sh.name for ms in moves.values() for sh, cls in ms if cls == "exit"]
    if out:
        print("Leaves the slide on click:", title, out)
    timing(slide, moves, list(videos.values()))
    note = notes.get(norm(title))
    if note:
        slide.notes_slide.notes_text_frame.text = note
    return title


def main():
    prs, notes = template(), read_notes()
    prs.core_properties.title = "Storytelling as Inverse Inverse Planning"
    prs.core_properties.author = "Aldo Costa, Jonas Ingenhaag"
    used = [norm(build_slide(prs, fr, notes)) for fr in read_deck()]
    lost = set(notes) - set(used)
    if lost:
        print("Notes without a slide:", lost)
    prs.save(OUT)
    print(f"{len(used)} slides in {OUT}, {OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
