"""What was on the board when the clock ran out, and how winning positions slipped."""

import collections as C
import pickle
import statistics as S
import sys

G = [g for g in pickle.load(open(sys.argv[1], "rb")) if g["time_class"] == "blitz"]


def side(g, me):
    return [r for r in g["m"] if r["me"] == me]


for me in (True, False):
    bad = "loss" if me else "win"
    L = [g for g in G if g["result"] == bad and g["how"] == "timeout"]
    c = C.Counter()
    for g in L:
        r = g["m"][-1]
        w = r["w1"] if r["me"] == me else 100 - r["w1"]
        c[
            "winning"
            if w >= 80
            else "better"
            if w >= 60
            else "level"
            if w > 40
            else "worse"
            if w > 20
            else "losing"
        ] += 1
    print(
        "ME " if me else "OPP",
        len(L),
        "time losses:",
        dict(c),
        "| had been winning (80+) at some point:",
        sum(any(r["w0"] >= 80 for r in side(g, me)) for g in L),
        "| endgame at the end:",
        sum(g["m"][-1]["phase"] == "endgame" for g in L),
    )
for me in (True, False):
    won = "win" if me else "loss"
    for lo, hi in ((80, 90), (90, 97), (97, 101)):
        # peak standing the player reached
        L = [g for g in G if side(g, me) and lo <= max(r["w0"] for r in side(g, me)) < hi]
        print(
            "ME " if me else "OPP",
            f"peak {lo}-{hi}",
            len(L),
            f"won {S.mean(g['result'] == won for g in L):.0%}",
        ) if L else 0
    A = [g for g in G if any(r["w0"] >= 80 for r in side(g, me))]
    first = [next(r for r in side(g, me) if r["w0"] >= 80) for g in A]
    B = C.defaultdict(list)
    for g, r in zip(A, first, strict=False):
        B[(r["phase"], "<60s" if r["left"] < 60 else "60-150s" if r["left"] < 150 else ">150s")].append(
            g["result"] == won
        )
    print(
        "  first winning, by phase and clock:",
        {k: (len(v), round(S.mean(v), 2)) for k, v in sorted(B.items())},
    )
