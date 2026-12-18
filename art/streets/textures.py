"""Author the shared signage, glazing and street-tree KTX2 sheets. Pillow, numpy and basisu."""

import random
import subprocess
import tempfile

import numpy as np
from mesh import ASSETS
from PIL import Image, ImageDraw, ImageFont

# Label, secondary line, enamel, ink, serif
SIGNS = [
    ("STIXX CITY HALL", "MUNICIPAL  BUILDING   •   1891", "41362e", "ffe5a5", 1),
    ("CENTRAL PRECINCT", "STIXX CITY   /   POLICE DEPARTMENT", "152d4d", "e5e8e6", 0),
    ("PORT OF STIXX", "PIERS  01  –  04     •     FREIGHT", "22535c", "f5efe0", 0),
    ("STIXX COURIER", "PARCELS    /    EXPRESS    /    AIR", "d25724", "fff6e5", 0),
    ("DESIGNER DROP", "STIXX     •     COLLECTIONS", "202026", "f9e2b8", 1),
    ("THE SPOT", "JAZZ   –   SOUL   –   LATE NIGHTS", "4d1730", "f9a2b5", 1),
    ("UNION TRUST", "BANKING   &   EXCHANGE", "1c3f38", "e7c882", 1),
    ("CROWN HOTEL", "EST.  1928     •     DOWNTOWN", "512933", "f7d89f", 1),
    ("CITY PHARMACY", "PRESCRIPTIONS   +   PHOTO", "21654e", "ffffff", 0),
    ("QUAY COFFEE", "ROASTERS    /    BAKERY", "653c29", "ffe1ae", 1),
    ("MERRITT & CO.", "TAILORS   •   SINCE  1948", "2b3741", "f3e7cd", 1),
    ("METRO NEWS", "BOOKS   •   CARDS   •   GIFTS", "912c25", "fff4da", 0),
    ("GRAND ARCADE", "THE SHOPS ON GRAND", "25343c", "e6b377", 1),
    ("CAPITOL", "CINEMA     ★     SHOWS DAILY", "85231b", "ffedab", 0),
    ("P    PARKING", "24 HRS     /     PUBLIC GARAGE", "194d68", "ffffff", 0),
    ("CASA LUNA", "PASTA    •    VINO", "7d3829", "ffdba2", 1),
    ("Grand Ave", "DOWNTOWN    100 BLOCK", "1a504a", "ffffff", 0),
    ("Civic Plaza", "CITY HALL    /    COURTS", "1a504a", "ffffff", 0),
    ("Pier St", "PORT OF STIXX", "1a504a", "ffffff", 0),
    ("Central Ave", "PRECINCT   /   SOUTH", "1a504a", "ffffff", 0),
    ("NO PARKING", "LOADING ZONE     ↔", "f1e9d6", "a31b22", 0),
    ("STIXX TRANSIT", "CROSSTOWN    •    LOCAL", "22334c", "fff7d7", 0),
    ("WESTLINE", "FREIGHT    /    STIXX CITY", "27435c", "f0efec", 0),
    ("MERIDIAN", "INSURANCE   &   SECURITIES", "242933", "d9b988", 1),
    ("FINCH MARKET", "PRODUCE   /   FLOWERS", "345345", "ffe1af", 1),
    ("STIXX RECORDS", "VINYL     •     STEREO", "222026", "ffd967", 0),
    ("STIXX SAVINGS", "DOWNTOWN BRANCH", "263957", "f9f0d2", 1),
    ("LANTERN", "KITCHEN   &   BAR", "983023", "fff0be", 1),
    ("GRAND CENTRAL", "TRANSIT  AUTHORITY", "304749", "f4d690", 1),
    ("WATERFRONT", "PUBLIC PROMENADE", "22535c", "f5efe0", 0),
    ("LEONARD", "ARTS   &   LETTERS", "433632", "fcd598", 1),
    ("MARKET STREET", "STIXX CITY  •  HISTORIC DISTRICT", "352924", "ffe2ae", 1),
]


def tile(i, cols, rows, pad=0.003):
    return (
        (i % cols + pad) / cols,
        (i // cols + pad) / rows,
        (i % cols + 1 - pad) / cols,
        (i // cols + 1 - pad) / rows,
    )


def sign(i):
    return tile(i, 4, 16, 0.016)


def window(i):
    return tile(i, 8, 8, 0.01)


def emit(im, name, quality=True):
    with tempfile.TemporaryDirectory() as tmp:
        im.save(tmp + "/src.png")
        subprocess.run(
            [
                "basisu",
                "-ktx2",
                "-file",
                tmp + "/src.png",
                "-output_file",
                str(ASSETS / "tex" / (name + ".ktx2")),
                "-mipmap",
                "-max_threads",
                "5",
            ]
            + (["-uastc", "-uastc_level", "1", "-uastc_rdo_l", "1.7"] if quality else ["-q", "190"]),
            check=True,
            stdout=subprocess.DEVNULL,
        )


def grain(im, amount):
    a = np.asarray(im).astype(float)
    noise = np.random.default_rng(21).normal(0, amount, (*a.shape[:2], 1))
    return Image.fromarray(np.clip(a + noise, 0, 255).astype("uint8"))


def lettering(name="civic_signs"):
    im = Image.new("RGB", (2048, 2048))
    d = ImageDraw.Draw(im)
    for i, (title, sub, base, ink, serif) in enumerate(SIGNS):
        x, y = i % 4 * 512, i // 4 * 128
        d.rectangle((x, y, x + 511, y + 127), "#" + base)
        d.rectangle((x + 9, y + 7, x + 502, y + 120), outline="#" + ink, width=2)
        for line, mid, size, style in [(title, 52, 68, "Serif" if serif else "Sans"), (sub, 99, 20, "Sans")]:
            while True:
                font = ImageFont.truetype("DejaVu" + style + "Condensed-Bold.ttf", size)
                if font.getlength(line) < 462:
                    break
                size -= 1
            d.text((x + 256, y + mid), line, font=font, fill="#" + ink, anchor="mm")
    emit(grain(im, 3), name)


def glazing():
    im = Image.new("RGB", (2048, 2048))
    em = Image.new("RGB", im.size)
    rng = random.Random(92)
    for i in range(64):
        # Tall curtain wall, casements, walk-up sash, and shopfronts.
        x, y = i % 8 * 256, i // 8 * 256
        style = i // 16
        lit = i % 4 in (0, 3) or style == 3
        warm = i % 5 != 0
        glass = Image.new("RGB", (256, 256))
        light = Image.new("RGB", glass.size)
        d, e = ImageDraw.Draw(glass), ImageDraw.Draw(light)

        def rect(a, b, c, f, col, glow="#000000"):
            d.rectangle((a, b, c, f), col)
            e.rectangle((a, b, c, f), glow)

        blue = rng.choice([(83, 110, 131), (66, 89, 108), (56, 73, 84), (94, 109, 119)])
        for j in range(256):
            k = 0.5 + 0.5 * j / 256
            if style >= 2:
                k *= 0.74
            col = tuple(round(v * k) for v in blue)
            rect(0, j, 255, j, col, ("#9b6a3a" if warm else "#637080") if lit else "#000000")
        for j in range(0, 256, 32):
            h = rng.randint(60, 182)
            rect(
                j,
                h,
                j + 32,
                255,
                rng.choice(["#2b3641", "#1b2730", "#303643"]),
                ("#664222" if warm else "#33383d") if lit else "#000000",
            )
            for k in range(h + 6, 252, 14):
                for l in range(j + 3, j + 30, 8):
                    if rng.random() < 0.33:
                        d.rectangle((l, k, l + 3, k + 6), "#505257")
        if style == 3:
            for j in range(3):
                for k in range(10, 245, 13):
                    height = rng.randint(10, 28)
                    color = rng.choice(["#af6335", "#d4914c", "#5b4334", "#577377", "#bcaa86", "#903c2b"])
                    rect(k, 183 - j * 42 - height, k + 11, 183 - j * 42, color, "#59341b")
                rect(8, 184 - j * 42, 247, 189 - j * 42, "#171c20")
            rect(20, 19, 234, 25, "#fff6d0", "#fff1ab")
            rect(0, 195, 255, 255, "#23292c")
        elif i % 3 == 0:
            for a, b in [(3, 41), (207, 251)]:
                rect(a, 4, b, 252, "#948676", "#805942" if lit else "#000000")
                for k in range(a, b, 7):
                    d.line((k, 4, k, 252), "#715f52", 3)
        else:
            h = rng.choice([16, 55, 72, 132, 200])
            for k in range(0, h, 6):
                rect(0, k, 255, k + 4, "#867e71" if lit else "#41434a", "#ae8148" if lit else "#000000")
        frame = "#161e24"
        for k in [0, 127, 250] if style != 2 else [0, 249]:
            rect(k, 0, k + 6, 255, frame)
            d.line((k + 6, 0, k + 6, 255), "#697077", 2)
        for k in [0, [38, 82, 126, 37][style], 248]:
            rect(0, k, 255, k + 7, frame)
            d.line((0, k + 7, 255, k + 7), "#6a6d69", 2)
        im.paste(glass, (x, y))
        em.paste(light, (x, y))
    emit(grain(im, 2), "civic_windows")
    emit(em, "civic_lights", False)


def leaves():
    rng = random.Random(327)
    im = Image.new("RGBA", (512, 512), (52, 62, 31, 0))
    d = ImageDraw.Draw(im)
    for i in range(170):
        a = rng.uniform(0, 6.283)
        r = rng.uniform(0, 192)
        x = 256 + r * np.cos(a)
        y = 256 + r * np.sin(a)
        for j in range(42):
            u = x + rng.gauss(0, 19)
            v = y + rng.gauss(0, 17)
            if not 15 < u < 497 or not 15 < v < 497:
                continue
            k = rng.uniform(0.52, 1.24) * (1.25 - v * 0.001)
            col = tuple(int(b * k) for b in (89, 105, 47))
            w = rng.randint(-10, 10)
            d.polygon([(u - w, v - 9), (u + 5, v - 2), (u + w, v + 10), (u - 5, v + 2)], col)
    emit(im, "civic_leaves")


if __name__ == "__main__":
    lettering()
    glazing()
    leaves()
