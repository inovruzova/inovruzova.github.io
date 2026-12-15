"""Optimise source photos for the website.

Reads every image in /photos (jpg, jpeg, png, webp), fixes phone rotation,
and writes WebP versions to /assets/img:

    photos/<name>.<ext>  ->  assets/img/<name>-<width>.webp

The longest side is capped at 1600 px; a half-size copy is added for phones.
It also writes assets/img/manifest.json, which build.mjs reads for image sizes.
Files that are already up to date are skipped.

Usage (from the repository root):  python tools/optimize_images.py
"""
import json
import pathlib
import sys

from PIL import Image, ImageOps

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "photos"
OUT = ROOT / "assets" / "img"
MAX_SIDE = 1600
MIN_HALF = 480
QUALITY = 80


def widths_for(w, h):
    scale = min(1.0, MAX_SIDE / max(w, h))
    full = round(w * scale)
    half = round(full / 2)
    return sorted({full, half}) if half >= MIN_HALF else [full]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {}
    sources = sorted(p for p in SRC.iterdir()
                     if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"})
    for src in sources:
        name = src.stem.lower()
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im)
            w, h = im.size
            widths = widths_for(w, h)
            for width in widths:
                dest = OUT / f"{name}-{width}.webp"
                if dest.exists() and dest.stat().st_mtime >= src.stat().st_mtime:
                    continue
                height = round(h * width / w)
                frame = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
                frame.resize((width, height), Image.LANCZOS).save(
                    dest, "WEBP", quality=QUALITY, method=6)
                print(f"  wrote {dest.relative_to(ROOT)}")
            full = widths[-1]
            manifest[name] = {"w": full, "h": round(h * full / w), "widths": widths}
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Images: {len(manifest)} in manifest.")


if __name__ == "__main__":
    sys.exit(main())
