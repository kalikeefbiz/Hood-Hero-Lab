"""Author the shared signage and street-tree KTX2 sheets (windows: windows.py). Pillow, numpy and basisu."""

import json
import random
import subprocess
import tempfile
from typing import NamedTuple

import numpy as np
from mesh import ASSETS, ROOT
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


SHEET = json.loads((ROOT / "src/strip/windowSheet.json").read_text())


class Pane(NamedTuple):
    """One window of the sheet, cut to fit by mesh.face. src/strip/windows.ts does the same for older models."""

    design: str
    always_lit: bool = False

    def cut(self, w, h, pick):
        x, y, tw, th = SHEET["tiles"][self.design]
        x, y, tw, th = x + 3, y + 3, tw - 6, th - 6
        # A picture stretches by a fifth at most. Past that, part of it is left out.
        wide = (w / h) / (tw / th)
        if wide < 1 / 1.2:
            keep = tw * wide * 1.2
            x, tw = x + (tw - keep) * ((pick >> 8) % 3) / 2, keep
        elif wide > 1.2:
            keep = th * 1.2 / wide
            y, th = y + (th - keep) * 0.6, keep
        size = SHEET["size"]
        return x / size, y / size, (x + tw) / size, (y + th) / size


def window(kind, n=0):
    """Window n of 16 for a kind of building ("sets" in windowSheet.json)."""
    return Pane(SHEET["sets"][kind][n % 16], kind in ("shop", "carriage"))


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
    leaves()
