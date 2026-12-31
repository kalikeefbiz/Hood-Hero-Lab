"""Central Precinct, ground floor. World coordinates, entrance on the low-Z side."""

from mesh import WHITE

OLIVE, BRASS, STONE, IRON = "41472c", "d7af60", "d5cbb5", "33393b"


# Padded waiting benches face the counters (+Z). Shared with the seating index.
LOBBY_BENCHES = ((126, 23), (132, 23))


def station(m):
    def wall(x, z, w, d, exterior=False):
        m.box(x, 0, z, w, 4, d, STONE, "Stone")
        m.solid("precinct", x, z, w, d, 12.7 if exterior else 4)
        if not exterior:
            m.box(x, 0, z, w + 0.025, 1.03, d + 0.025, OLIVE)
            m.box(x, 1.03, z, w + 0.03, 0.045, d + 0.03, BRASS)

    def noticeboard(x, z, width):
        m.box(x, 1.25, z, width, 1.26, 0.1, IRON)
        m.panel(x, 1.3, z + 0.052, width - 0.12, 1.16, "9b744e")
        for i in range(10):
            px = x + (i % 5 - 2) * 0.18 * width
            py = 1.4 + (i // 5) * 0.53 + (i % 3) * 0.026
            m.panel(px, py, z + 0.061, 0.118 * width, 0.42, ["cfcfc5", "d6b880", "cecd9a"][i % 3])
            m.panel(px, py + 0.28, z + 0.069, 0.081 * width, 0.06, OLIVE)
            m.panel(px, py + 0.035, z + 0.069, 0.074 * width, 0.15, "9d9b90" if i % 2 else "a69e8c")

    def desk(x, z):
        m.box(x, 0, z, 2.5, 0.98, 0.89, "735541", solid="desk")
        m.box(x, 0.98, z, 2.6, 0.08, 0.96, "b39672")
        m.box(x, 0.095, z - 0.455, 2.48, 0.8, 0.05, OLIVE)
        for y in [0.13, 0.87]:
            m.box(x, y, z - 0.489, 2.4, 0.02, 0.018, BRASS)
        for dx in [-1.19, 1.19]:
            m.box(x + dx, 0.13, z - 0.488, 0.02, 0.76, 0.019, BRASS)
        for side in [-1, 1]:
            for j in range(3):
                m.box(x + side * 0.91, 0.09 + j * 0.28, z + 0.452, 0.61, 0.26, 0.04, "94775a")
                m.box(x + side * 0.91, 0.27 + j * 0.28, z + 0.48, 0.2, 0.03, 0.05, IRON)
        m.box(x, 1.06, z, 0.44, 0.04, 0.26, IRON)
        m.box(x, 1.06, z, 0.12, 0.21, 0.08, IRON)
        m.box(x, 1.21, z, 0.81, 0.49, 0.075, IRON)
        m.box(x, 1.24, z + 0.041, 0.75, 0.43, 0.01, "72adbf", "Bulb")
        m.box(x, 1.06, z + 0.29, 0.53, 0.035, 0.17, IRON)
        for i in range(4):
            m.box(x - 0.07, 1.28 + 0.09 * i, z + 0.052, 0.45, 0.024, 0.01, "426779")
        m.box(x - 0.71, 1.06, z + 0.09, 0.34, 0.08, 0.24, IRON)
        m.beam((x - 0.89, 1.154, z + 0.1), (x - 0.53, 1.154, z + 0.1), 0.045, "151719")
        for dx in [-0.87, -0.55]:
            m.box(x + dx, 1.11, z + 0.1, 0.09, 0.088, 0.09, "151719")
        for i in range(4):
            m.box(x + 0.85, 1.06 + i * 0.04, z + i * 0.02, 0.41, 0.04, 0.29, "e3c988" if i % 2 else WHITE)

    def seat(x, z, side):
        m.solid("chair", x, z, 0.54, 0.54, 0.99)
        for dx in [-0.2, 0.2]:
            for dz in [-0.18, 0.18]:
                m.beam((x + dx, 0.02, z + dz), (x + dx, 0.47, z + dz), 0.024, IRON)
            m.beam((x + dx, 0.51, z + side * 0.22), (x + dx, 0.92, z + side * 0.29), 0.02, IRON)
        m.box(x, 0.435, z, 0.54, 0.09, 0.54, OLIVE)
        m.box(x, 0.68, z + side * 0.265, 0.54, 0.29, 0.072, OLIVE)

    def casework(x, z):
        m.box(x, 0, z, 0.96, 1.94, 0.61, IRON, solid="files")
        for h in range(5):
            m.box(x, 0.05 + h * 0.37, z - 0.34, 0.89, 0.34, 0.08, "777e71")
            m.box(x, 0.21 + h * 0.37, z - 0.4, 0.24, 0.06, 0.07, BRASS)
            m.box(x - 0.29, 0.23 + h * 0.37, z - 0.39, 0.18, 0.08, 0.02, "dfdcce")

    # Structural perimeter and terrazzo. No collision across either doorway.
    for x in [116.16, 141.84]:
        wall(x, 31, 0.32, 20, True)
    wall(129, 40.84, 26, 0.32, True)
    for x in [121, 137]:
        wall(x, 21.16, 10, 0.32, True)
    for x in [125.5, 132.5]:
        wall(x, 20.65, 1, 0.88, True)
    wall(129, 20.65, 0.32, 0.88, True)
    for x in [126.15, 131.85]:
        wall(x, 20.65, 0.3, 0.88, True)
    m.box(129, 3.24, 20.66, 7, 0.76, 0.9, OLIVE)
    m.ground(129, 0.022, 31, 25.7, 19.65, "cec5ad", "Stone")
    for x in range(117, 142):
        m.ground(x, 0.026, 31, 0.012, 19.6, "756e60", "Metal")
    for z in range(22, 41):
        m.ground(129, 0.026, z, 25.7, 0.012, "756e60", "Metal")
    for x in [123.4, 134.6]:
        m.ground(x, 0.03, 31, 0.24, 19.5, OLIVE, "Metal")
        for edge in [-0.15, 0.15]:
            m.ground(x + edge, 0.03, 31, 0.028, 19.5, BRASS, "Metal")
    for z in [22.3, 28.3, 35.4]:
        m.ground(129, 0.033, z, 11.2, 0.21, OLIVE, "Metal")
    for z in [24, 30, 34.5, 38]:
        m.box(129, 3.935, z, 25.65, 0.055, 0.09, "847e71")
    for x in [119, 125, 129, 133, 139]:
        for z in [24, 30, 34.5, 38]:
            m.box(x, 3.81, z, 1.76, 0.17, 0.62, IRON)
            m.box(x, 3.77, z, 1.6, 0.05, 0.52, "ffedc2", "Bulb")
            m.box(x, 3.749, z, 1.64, 0.035, 0.038, IRON)

    # Records counter, waiting benches, chief's office and filing cabinets.
    for x, z in LOBBY_BENCHES:
        desk(x, 26)
        m.solid("bench", x, z, 2.2, 0.55, 1.05)
        for offset in [-0.84, 0.84]:
            m.box(x + offset, 0, z, 0.15, 0.46, 0.47, IRON)
        m.box(x, 0.35, z, 2.2, 0.087, 0.48, IRON)
        for offset in [-0.72, 0, 0.72]:
            m.box(x + offset, 0.43, z, 0.69, 0.1, 0.52, OLIVE)
            m.box(x + offset, 0.51, z - 0.23, 0.69, 0.52, 0.078, OLIVE)
        for offset in [-1.09, 1.09]:
            m.box(x + offset, 0.38, z, 0.065, 0.33, 0.38, IRON)
        # Service window, pass-through opening and acoustic strip.
        for dx in [-1.21, 1.21]:
            m.box(x + dx, 1.04, 25.6, 0.065, 2.9, 0.09, IRON)
        m.box(x, 2.48, 25.6, 2.5, 0.15, 0.09, IRON)
        m.box(x, 2.52, 25.544, 2.46, 0.025, 0.022, BRASS)
    wall(119.3, 28, 6, 0.2)
    wall(122.2, 23.6, 0.2, 4.8)
    desk(119, 25)
    seat(119, 26.1, 1)
    for x in [117, 118, 119, 120]:
        casework(x, 27.55)
    noticeboard(119, 21.43, 3.47)
    noticeboard(119, 28.21, 3.47)
    # Duty board, pin-up rail and folders in the chief's office.
    for x in [126, 132]:
        noticeboard(x - 1 if x < 129 else x + 1, 21.43, 2.21)
    for s in [-1, 1]:
        seat(119 + s * 0.82, 23.71, -1)
    m.beam((118.5, 1.065, 25), (118.5, 1.52, 25), 0.032, BRASS)
    m.beam((118.5, 1.64, 25), (118.5, 1.48, 25), 0.108, OLIVE, end=0.173)

    # Two separate interview rooms, with inset observation glass.
    for z in [27, 33]:
        wall(139, z, 6, 0.2)
    for z in [24, 30]:
        wall(136, z - 0.9, 0.2, 4.2)
        m.box(135.88, 1.3, z - 0.9, 0.05, 1.36, 2.8, "283741")
        m.box(136.12, 1.3, z - 0.9, 0.05, 1.36, 2.8, "283741")
        for dx in [-0.147, 0.147]:
            for dz in [-1.4, 1.4]:
                m.box(136 + dx, 1.26, z - 0.9 + dz, 0.087, 1.48, 0.073, IRON)
            for y in [1.26, 2.66]:
                m.box(136 + dx, y, z - 0.9, 0.087, 0.067, 2.84, IRON)
        m.solid("table", 139, z, 1.68, 0.86, 0.82)
        m.box(139, 0.73, z, 1.68, 0.09, 0.86, "888d88")
        for dx in [-0.67, 0.67]:
            m.box(139 + dx, 0, z, 0.13, 0.73, 0.59, IRON)
        m.box(138.61, 0.82, z, 0.48, 0.023, 0.3, "e1dfc6")
        m.box(138.85, 0.82, z - 0.2, 0.215, 0.022, 0.03, OLIVE)
        m.beam((141.49, 3.34, z - 1.9), (141.65, 3.34, z - 1.9), 0.145, IRON)
        m.beam((141.48, 3.34, z - 1.9), (141.4, 3.31, z - 1.86), 0.066, "171e25")
        for side in [-1, 1]:
            seat(139, z + side, side)
        m.box(139.48, 0.82, z, 0.25, 0.09, 0.16, IRON)
        m.box(139.48, 0.89, z - 0.09, 0.04, 0.02, 0.02, "ff3723", "Bulb")

    # Evidence intake and two rows of boxed property.
    wall(135, 38, 0.2, 6)
    for x in [137.4, 140.9]:
        m.solid("racks", x, 37.55, 1.05, 4.55, 2.7)
        for y in [0.12, 0.77, 1.42, 2.07, 2.72]:
            m.box(x, y, 37.55, 1.05, 0.065, 4.55, IRON)
            if y < 2.7:
                for z in [36, 37, 38, 39]:
                    m.box(x, y + 0.07, z, 0.93, 0.48, 0.84, "b69160")
                    m.box(x, y + 0.52, z, 0.97, 0.08, 0.88, "dbc095")
                    m.box(x, y + 0.23, z, 0.95, 0.17, 0.36, WHITE)
                    m.box(x, y + 0.34, z + 0.094, 0.962, 0.026, 0.14, "973d2e")
                    m.box(x, y + 0.26, z, 0.962, 0.038, 0.28, IRON)
        for z in [35.3, 39.8]:
            m.box(x, 0, z, 0.97, 2.76, 0.07, IRON)

    # Booking and four locked cells with a bunk, pillow, plumbing and barred gate.
    desk(120, 32)
    for x in [120, 124, 128, 132]:
        wall(x, 38.35, 0.2, 4.9)
    for x in [118, 122, 126, 130]:
        m.solid("cell", x, 36, 4, 0.15, 4)
        for i in range(-10, 11):
            m.box(x + i * 0.19, 0, 36, 0.044, 3.95, 0.065, IRON)
        for y in [0.09, 1.04, 2.65, 3.84]:
            m.box(x, y, 36, 4, 0.09, 0.11, IRON)
        m.box(x + 0.92, 1, 36, 0.24, 0.3, 0.18, "92805b")
        for dx in [-0.84, 0.84]:
            m.box(x + dx, 0.03, 35.95, 0.064, 3.82, 0.098, IRON)
        m.box(x + 0.92, 1.13, 35.89, 0.11, 0.04, 0.06, "232321")
        m.ground(x + 0.92, 0.032, 37.35, 0.44, 0.44, "444b4d", "Metal")
        for dz in [-0.16, -0.08, 0, 0.08, 0.16]:
            m.ground(x + 0.92, 0.035, 37.35 + dz, 0.4, 0.03, "a7a8a4", "Metal")
        m.box(x, 2.53, 40.614, 0.97, 0.37, 0.065, IRON)
        for i in range(5):
            m.box(x, 2.56 + 0.065 * i, 40.563, 0.94, 0.023, 0.045, "959d92")
        m.box(x - 1.26, 0, 38.54, 0.99, 0.45, 2.34, IRON, solid="bunk")
        m.box(x - 1.26, 0.45, 38.54, 0.98, 0.16, 2.3, "778477")
        m.box(x - 1.26, 0.61, 39.29, 0.81, 0.12, 0.43, STONE)
        m.solid("basin", x + 1.24, 40.05, 0.61, 0.85, 1.02)
        m.beam((x + 1.24, 0.04, 39.96), (x + 1.24, 0.47, 39.96), 0.168, "9da8a9", sides=12, end=0.303)
        m.beam((x + 1.24, 0.47, 39.96), (x + 1.24, 0.485, 39.96), 0.224, "34454a", sides=12)
        m.box(x + 1.24, 0, 40.32, 0.54, 0.5, 0.25, "7e8686")
        m.box(x + 1.24, 1, 40.33, 0.62, 0.046, 0.36, "b6bbba")
        m.beam((x + 1.24, 1.01, 40.37), (x + 1.24, 1.16, 40.37), 0.038, IRON)
        m.beam((x + 1.24, 1.16, 40.37), (x + 1.24, 1.16, 40.22), 0.028, IRON)
        m.box(x + 1.24, 0.48, 40.33, 0.64, 0.54, 0.25, "939f9e")
