from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

out = Path("../web/public/icons")
out.mkdir(parents=True, exist_ok=True)


def font(px):
    try:
        return ImageFont.truetype("arial.ttf", px)
    except OSError:
        return ImageFont.load_default(size=px)


def make(size, name, text_scale):
    img = Image.new("RGB", (size, size), "#1d4ed8")
    d = ImageDraw.Draw(img)
    d.text((size / 2, size / 2), "SB", fill="white",
           font=font(int(size * text_scale)), anchor="mm")
    img.save(out / name)
    print("saved", name)


make(192, "icon-192.png", 0.42)
make(512, "icon-512.png", 0.42)
make(512, "maskable-512.png", 0.30)  # extra padding so round masks don't clip it