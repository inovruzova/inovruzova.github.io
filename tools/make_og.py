"""Generate assets/og.png (1200x630), the social-media preview image.

Draws a seeded fractal branch with pomegranate fruits beside the name.
Usage: python tools/make_og.py
"""
import math
import pathlib
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1200, 630
NIGHT, INDIGO, TEAL, PLUM, ORANGE, LIGHT, LEAF = (
    "#0B1C26", "#23426A", "#24799A", "#5C1149", "#D9782D", "#F4F6F8", "#3E6E6A")


def font(names, size):
    for n in names:
        for base in (pathlib.Path("C:/Windows/Fonts"), pathlib.Path("/usr/share/fonts/truetype/dejavu")):
            p = base / n
            if p.exists():
                return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def main():
    img = Image.new("RGB", (W, H), NIGHT)

    glow = Image.new("RGB", (W, H), NIGHT)
    gd = ImageDraw.Draw(glow)
    gd.ellipse((560, 380, 1340, 900), fill=TEAL)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    img = Image.blend(img, glow, 0.35)
    d = ImageDraw.Draw(img)
    d.line((640, 560, 1200, 560), fill=TEAL, width=2)

    rnd = random.Random(1579)
    fruits = []

    def grow(x, y, length, angle, depth):
        x2 = x + math.cos(angle) * length
        y2 = y + math.sin(angle) * length
        colour = INDIGO if depth > 5 else ("#4F7C83" if depth > 2 else LEAF)
        d.line((x, y, x2, y2), fill=colour, width=max(1, int(depth * 1.9)))
        if depth <= 1:
            if rnd.random() < 0.2:
                fruits.append((x2, y2))
            return
        for i in range(3 if rnd.random() < 0.3 else 2):
            spread = 0.35 + rnd.random() * 0.3
            grow(x2, y2, length * (0.7 + rnd.random() * 0.1),
                 angle + (i - 0.5) * spread * 1.3 + (rnd.random() - 0.5) * 0.2, depth - 1)

    grow(930, 560, 115, -math.pi / 2, 8)
    for x, y in fruits[:14]:
        d.ellipse((x - 9, y - 9, x + 9, y + 9), fill=PLUM, outline="#8A2470", width=2)
    d.ellipse((924, 552, 936, 564), fill=ORANGE)

    serif = font(["georgia.ttf", "DejaVuSerif.ttf"], 72)
    sans = font(["segoeui.ttf", "DejaVuSans.ttf"], 30)
    small = font(["segoeui.ttf", "DejaVuSans.ttf"], 24)
    d.text((80, 200), "Ilhama Novruzova", font=serif, fill=LIGHT)
    d.text((82, 300), "AI engineer and founder · Baku, Azerbaijan", font=sans, fill="#A9BCCA")
    lines = ["I build AI systems that see — satellite radar,",
             "engineering images, documents."]
    for i, line in enumerate(lines):
        d.text((82, 380 + i * 38), line, font=small, fill="#E8EEF2")
    d.rectangle((82, 470, 150, 474), fill=ORANGE)

    out = ROOT / "assets" / "og.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, optimize=True)
    print(f"wrote {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
