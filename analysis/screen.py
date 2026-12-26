"""Look for patterns: compare the player's moves with the opponents' moves in the same games, cell by cell. Prints the largest reliable gaps."""

import argparse
import collections as C
import math
import multiprocessing as mp
import pickle

from features import load, moves

SC = {"win": 1, "draw": 0.5, "loss": 0}


def slim(g):
    m = moves(g)
    for r in m:
        r.pop("fen")
        r.pop("uci")
        r.pop("best")
    for r, s in zip(m, g["san"], strict=False):
        r["san"] = s
    g = {k: v for k, v in g.items() if k not in ("pgn", "ev", "uci", "san")} | dict(first=g["san"][:16], m=m)
    return g


def table(games, db, since=""):
    with mp.Pool() as p:
        return [g for g in p.imap(slim, (g for g in load(games, db) if g["date"] >= since), 20)]


def cells(G, dims, minn=150):
    """A test per cell with errors clustered by game, because moves from one game are not independent."""
    out = []
    for name, f in dims.items():
        T = C.defaultdict(lambda: C.defaultdict(lambda: [0, 0, 0, 0, 0.0, 0.0]))
        for g in G:
            for r in g["m"]:
                k = f(g, r)
                if k is None:
                    continue
                t = T[k][g["game_id"]]
                o = 0 if r["me"] else 2
                t[o] += 1
                t[o + 1] += r["loss"] >= 10
                t[4 if r["me"] else 5] += r["loss"]
        for k, t in T.items():
            v = list(t.values())
            nm, no = sum(x[0] for x in v), sum(x[2] for x in v)
            if nm < minn or no < minn:
                continue
            pm, po = sum(x[1] for x in v) / nm, sum(x[3] for x in v) / no
            se = math.sqrt(
                sum((x[1] - pm * x[0]) ** 2 for x in v) / nm**2
                + sum((x[3] - po * x[2]) ** 2 for x in v) / no**2
            )
            out.append(
                (
                    name,
                    k,
                    len(v),
                    nm,
                    pm,
                    po,
                    (pm - po) / se if se else 0,
                    sum(x[4] for x in v) / nm,
                    sum(x[5] for x in v) / no,
                )
            )
    return out


PN = {1: "pawn", 2: "knight", 3: "bishop", 4: "rook", 5: "queen", 6: "king"}


def ev(w):
    return (
        "winning"
        if w >= 80
        else "better"
        if w >= 60
        else "level"
        if w > 40
        else "worse"
        if w > 20
        else "losing"
    )


def clk(s):
    return (
        "<15s"
        if s < 15
        else "15-30s"
        if s < 30
        else "30-60s"
        if s < 60
        else "1-2m"
        if s < 120
        else "2-3m"
        if s < 180
        else ">3m"
    )


def tm(s):
    return "0-1s" if s < 1 else "1-3s" if s < 3 else "3-8s" if s < 8 else "8-20s" if s < 20 else ">20s"


DIMS = {
    "phase": lambda g, r: r["phase"],
    "phase x standing": lambda g, r: (r["phase"], ev(r["w0"])),
    "clock": lambda g, r: clk(r["left"]) if g["base"] == 300 else None,
    "time spent": lambda g, r: (r["phase"], tm(r["spent"])),
    "piece": lambda g, r: (r["phase"], PN[r["piece"]]),
    "capture": lambda g, r: (r["phase"], "capture" if r["cap"] else "quiet"),
    "structure": lambda g, r: r["st"] if r["phase"] == "middlegame" else None,
}
if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("games")
    p.add_argument("db")
    p.add_argument("table", help="where to write the per-move table the other scripts read")
    p.add_argument("--since", default="", help="only games from this date on, YYYY-MM-DD")
    p.add_argument("--min-moves", type=int, default=150, help="ignore cells with fewer moves than this")
    a = p.parse_args()
    G = table(a.games, a.db, a.since)
    with open(a.table, "wb") as f:
        pickle.dump(G, f)
    print(len(G), "games")
    for r in sorted(cells(G, DIMS, a.min_moves), key=lambda r: (r[0], -r[6])):
        print(
            f"{r[0]:17}{str(r[1]):55} g={r[2]:4} n={r[3]:6} me={r[4]:.1%} opp={r[5]:.1%} z={r[6]:+.1f} loss {r[7]:.2f}/{r[8]:.2f}"
        )
