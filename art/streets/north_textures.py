"""Street signs and shop fascia for the Nawf; same padded sheet format as Downtown."""

import textures
from mesh import ASSETS
from PIL import Image
from textures import emit

SIGNS = [
    ("NAWF BODEGA", "GROCERY    •    COLD CUTS    •    EBT", "eaa322", "8b2516", 0),
    ("NAWF AVE", "L O C A L    /    E X P R E S S", "182131", "ffffff", 0),
    ("RIVER DELI", "SANDWICHES   •   LOTTO   •   ATM", "1e5d43", "fff5db", 0),
    ("FRESH CUTS", "BARBER SHOP   /   WALK INS", "203356", "f4e5c8", 1),
    ("THE NAWF", "COMMUNITY CENTER", "41495b", "ffc15d", 0),
    ("SOTO AUTO", "TIRES  –  BRAKES  –  OIL", "a33928", "faf1ce", 0),
    ("MARTÍNEZ", "FRUTAS    Y    VERDURAS", "4c612f", "fff5cf", 0),
    ("STREET MARKET", "FRESH PRODUCE   /   CLOTHING   /   GIFTS", "a73525", "ffe19b", 0),
    ("NORTH COURTS", "STIXX HOUSING AUTHORITY", "633e31", "ebd29a", 1),
    ("LAUNDRY", "WASH    •    DRY    •    FOLD", "276a83", "e9eeee", 0),
    ("B & G LIQUORS", "WINE    •    BEER    •    ICE", "7b2732", "fff1b9", 0),
    ("NEW STAR", "TAKE OUT   /   DELIVERY", "ac3728", "f9e084", 1),
    ("SOUND SYSTEM", "RECORDS  /  TAPES  /  STEREO", "39244a", "edba62", 0),
    ("ROSA BEAUTY", "SALON   •   BRAIDS   •   NAILS", "692f4a", "ffddb9", 1),
    ("ACE HARDWARE", "KEYS CUT    /    PAINT    /    TOOLS", "802f20", "fff6df", 0),
    ("NORTH STORAGE", "DELIVERIES   /   GATE   3", "264849", "ffffff", 0),
    ("FOOD STAMPS", "ACCEPTED   HERE", "faeacb", "95312b", 0),
    ("ATM", "CASH   INSIDE", "293945", "f7cb42", 0),
    ("99¢", "COLD   DRINKS", "cf3922", "f6eacf", 0),
    ("OPEN", "7 DAYS A WEEK", "10353a", "e65928", 0),
    ("Nawf Ave", "STIXX CITY    •    NORTHSIDE", "244e40", "ffffff", 0),
    ("Mason St", "NORTHSIDE", "244e40", "ffffff", 0),
    ("Union St", "NORTHSIDE", "244e40", "ffffff", 0),
    ("Freeman Blvd", "NORTHSIDE", "244e40", "ffffff", 0),
    ("LOW CLEARANCE", "14 FT   –   8 IN", "e7ac34", "292325", 0),
    ("DOWNTOWN  →", "TRANSFER    /    GRAND AVE", "192734", "ffffff", 0),
    ("THE COURT", "STIXX PARKS    •    NORTHSIDE", "2c513f", "ffdb81", 0),
    ("NORTHSIDE GYM", "BOXING CLUB    •    EST. 1976", "412837", "ffcf6c", 0),
    ("REPAIR", "RADIO   /   TV   /   PHONE", "133f4f", "fbd077", 0),
    ("BENDICIÓN", "IGLESIA   DE   LA   COMUNIDAD", "f1dfbd", "743725", 1),
    ("FISH & CHIPS", "THE ORIGINAL    •    SINCE 1951", "264664", "fff4db", 1),
    ("DO NOT ENTER", "SERVICE ACCESS ONLY", "98231d", "ffffff", 0),
]
if __name__ == "__main__":
    textures.SIGNS = SIGNS
    textures.lettering("north_signs")
    # Transcode the original repository artwork. Only the mural region is sampled by its mesh.
    with Image.open(ASSETS / "neighborhoods/nawf.webp") as source:
        emit(source, "north_memorial")
