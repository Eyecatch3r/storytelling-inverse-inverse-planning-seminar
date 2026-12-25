"""Download the authors' trained hopper networks and write js/hill-data.js.

The authors' repository has no licence file, so js/hill-data.js stays local (git-ignored).
Usage: python tools/get-hill-data.py [folder with the .bin files]
"""
import base64
import json
import pathlib
import struct
import sys
import urllib.request

COMMIT = "5b31902bde406493b835c5b6af683d1e3c3baf62"
URL = f"https://raw.githubusercontent.com/kach/acting-as-inverse-inverse-planning/{COMMIT}/lampworld/weights/"
OUT = pathlib.Path(__file__).resolve().parent.parent / "js" / "hill-data.js"


def unpack(b, i=0):
    """Decode the part of MessagePack that flax uses: maps, arrays, strings, integers, bytes, extensions."""
    c = b[i]
    i += 1
    if c < 0x80:
        return c, i
    if c < 0x90 or c in (0xDE, 0xDF):
        n, i = (c & 15, i) if c < 0x90 else size(b, i, 2 if c == 0xDE else 4)
        out = {}
        for _ in range(n):
            k, i = unpack(b, i)
            out[k], i = unpack(b, i)
        return out, i
    if c < 0xA0 or c == 0xDC:
        n, i = (c & 15, i) if c < 0xA0 else size(b, i, 2)
        out = []
        for _ in range(n):
            v, i = unpack(b, i)
            out.append(v)
        return out, i
    if c < 0xC0 or c in (0xD9, 0xDA):
        n, i = (c & 31, i) if c < 0xC0 else size(b, i, 1 if c == 0xD9 else 2)
        return b[i:i + n].decode(), i + n
    if c in (0xCC, 0xCD, 0xCE):
        return size(b, i, 1 << (c - 0xCC))
    if c in (0xC4, 0xC5, 0xC6):
        n, i = size(b, i, 1 << (c - 0xC4))
        return b[i:i + n], i + n
    if c in (0xC7, 0xC8, 0xC9):  # flax stores an array as extension 1: [shape, dtype, bytes]
        n, i = size(b, i, 1 << (c - 0xC7))
        return unpack(b[i + 1:i + 1 + n])[0], i + 1 + n
    raise ValueError(f"unexpected MessagePack byte {c:#x}")


def size(b, i, n):
    return struct.unpack(">" + {1: "B", 2: "H", 4: "I"}[n], b[i:i + n])[0], i + n


def read(name):
    if len(sys.argv) > 1:
        return (pathlib.Path(sys.argv[1]) / name).read_bytes()
    return urllib.request.urlopen(URL + name).read()


nets = {}
for key, name in {"piLight": "xtheta-0.1", "piHeavy": "xtheta-0.5", "vLight": "xphi-0.1"}.items():
    params = unpack(read(name + ".bin"))[0]["params"]
    nets[key] = []
    for i in range(3):
        layer = {}
        for part in ("kernel", "bias"):
            shape, dtype, raw = params[f"Dense_{i}"][part]
            assert dtype == "float32", dtype
            layer[part] = base64.b64encode(raw).decode()
            if part == "kernel":
                layer["shape"] = shape
        nets[key].append(layer)
OUT.write_text("self.HILL_DATA = " + json.dumps(nets) + ";\n", encoding="utf-8")
print("wrote", OUT, OUT.stat().st_size // 1024, "KB")
