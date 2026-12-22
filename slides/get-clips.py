"""Fetch the authors' supplementary videos and cut the clips linked from main.tex.

Run once per computer, from slides/:   python get-clips.py
Needs ffmpeg on PATH, or:              pip install imageio-ffmpeg
Clips go to video/ (git-ignored, about 80 MB with the sources).
Source: https://osf.io/gyh8a/?view_only=0558bbedab964ae49e552ec3263227cf
"""
import shutil
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).parent
SRC, OUT = HERE / "video/source", HERE / "video"
VIEW = "?view_only=0558bbedab964ae49e552ec3263227cf"
OSF = {"character": "nszpf", "plot-twist": "kp5h6", "irony": "82ubc",
       "flashback": "rhmpw", "mime-and-stumble": "v7gk4", "narrative-arc": "hu5rj"}
KITCHEN = "crop=730:384:115:178"  # cuts off the on-screen label, which gives away the answer

# clip name: (source, start s, end s, filter)
CLIPS = {
    "blocking": ("character", 53.4, 62, KITCHEN),
    "help-baseline": ("character", 12.6, 20, KITCHEN),
    "help-optimized": ("character", 35, 45, KITCHEN),
    "hinder-optimized": ("character", 76.4, 84, KITCHEN),
    "twist": ("plot-twist", 23, 33, KITCHEN),
    "irony": ("irony", 8.4, 25, KITCHEN),
    "flashback-help": ("flashback", 8.8, 15, KITCHEN),
    "flashback-hinder": ("flashback", 21, 26.6, KITCHEN),
    "mime": ("mime-and-stumble", 12, 52, "null"),
    "stumble": ("mime-and-stumble", 65.5, 83, "null"),
    "arc": ("narrative-arc", 0, 56, "null"),
}


def ffmpeg(*args):
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", *map(str, args)], check=True)


def fetch(name):
    path = SRC / f"{name}.m4v"
    if not path.exists():
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(f"https://osf.io/download/{OSF[name]}/{VIEW}", part)
        part.rename(path)


def clip(item):
    name, (src, start, end, vf) = item
    ffmpeg("-ss", start, "-to", end, "-i", SRC / f"{src}.m4v", "-an", "-vf", vf,
           "-c:v", "libx264", "-crf", 18, "-pix_fmt", "yuv420p", OUT / f"{name}.mp4")


if __name__ == "__main__":
    FFMPEG = shutil.which("ffmpeg")
    if not FFMPEG:
        from imageio_ffmpeg import get_ffmpeg_exe
        FFMPEG = get_ffmpeg_exe()
    SRC.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(3) as pool:
        for job, items in ((fetch, OSF), (clip, CLIPS.items())):
            list(pool.map(job, items))
    print(f"{len(CLIPS)} clips in {OUT}")
