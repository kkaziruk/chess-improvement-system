"""Draw docs/findings.svg from docs/findings.json: my score in each situation against the score to expect."""

import json
from html import escape
from pathlib import Path

HERE = Path(__file__).parent
ROWS = sorted(
    json.loads((HERE / "findings.json").read_text())["patterns"],
    key=lambda p: (p["confidence"] != "strong", p["score"] - p["baseline"]),
)
BG, INK, SOFT, LINE, GOLD = "#14120f", "#f3ead6", "#b3a994", "#38332a", "#d8b15c"
WIDTH, LEFT, RIGHT, TOP, STEP = 1200, 520, 1110, 150, 56
LOW, HIGH = 0.2, 0.8


def x(score):
    return LEFT + (score - LOW) / (HIGH - LOW) * (RIGHT - LEFT)


def text(px, py, s, size=17, fill=INK, anchor="start", weight=400):
    return f'<text x="{px:.1f}" y="{py:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" stroke="{BG}" stroke-width="5" paint-order="stroke">{escape(s)}</text>'


height = TOP + STEP * len(ROWS) + 50
out = [
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {height}" role="img" '
    'font-family="system-ui, -apple-system, Segoe UI, Helvetica, Arial, sans-serif">',
    "<title>My score in nine situations, against the score to expect</title>",
    f'<rect width="{WIDTH}" height="{height}" rx="14" fill="{BG}"/>',
    text(36, 52, "Where my points go", 27, weight=650),
    text(36, 82, "Score in blitz games since June 2026. A draw counts as half a point.", 17, SOFT),
]
key = [
    ("my score, strong evidence", GOLD, GOLD),
    ("my score, tentative", BG, GOLD),
    ("score to expect", SOFT, SOFT),
]
for i, (name, fill, stroke) in enumerate(key):
    px = LEFT + [0, 236, 420][i]
    out.append(f'<circle cx="{px}" cy="114" r="7" fill="{fill}" stroke="{stroke}" stroke-width="2.5"/>')
    out.append(text(px + 15, 120, name, 16, SOFT))
for tick in (20, 30, 40, 50, 60, 70, 80):
    px, bottom = x(tick / 100), TOP + STEP * len(ROWS)
    out.append(f'<line x1="{px:.1f}" x2="{px:.1f}" y1="{TOP}" y2="{bottom}" stroke="{LINE}"/>')
    out.append(text(px, bottom + 26, f"{tick}%", 15, SOFT, "middle"))
for i, p in enumerate(ROWS):
    y = TOP + STEP * (i + 0.5)
    strong, a, b = p["confidence"] == "strong", x(p["score"]), x(p["baseline"])
    out.append(text(36, y + 1, p["title"], 17, weight=650 if strong else 400))
    out.append(text(36, y + 20, f"{p['games']} games", 14, SOFT))
    out.append(
        f'<line x1="{a:.1f}" x2="{b:.1f}" y1="{y}" y2="{y}" stroke="{GOLD}" stroke-width="2" opacity=".55"/>'
    )
    out.append(f'<circle cx="{b:.1f}" cy="{y}" r="7" fill="{SOFT}" stroke="{BG}" stroke-width="2"/>')
    out.append(
        f'<circle cx="{a:.1f}" cy="{y}" r="8" fill="{GOLD if strong else BG}" stroke="{GOLD}" stroke-width="2.5"/>'
    )
    side = -1 if a < b else 1
    out.append(text(a + side * 17, y + 6, f"{p['score']:.0%}", 17, INK, "end" if side < 0 else "start", 650))
(HERE / "findings.svg").write_text("\n".join([*out, "</svg>"]) + "\n")
