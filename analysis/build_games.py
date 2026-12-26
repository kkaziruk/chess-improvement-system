"""Turn raw archives into one flat games table (moves, clocks, FEN-ready UCI, ratings, dates). No engine needed."""

import glob
import io
import json
import multiprocessing as mp
import re
import sys
import time

import chess
import chess.pgn

ME = sys.argv[1].lower()


def one(g):
    if g["rules"] != "chess" or g["time_class"] == "daily" or not g.get("pgn"):
        return None
    pg = chess.pgn.read_game(io.StringIO(g["pgn"]))
    h = pg.headers
    if "SetUp" in h:
        return None
    uci, san, clk = [], [], []
    b = pg.board()
    for n in pg.mainline():
        san.append(b.san(n.move))
        uci.append(n.move.uci())
        b.push(n.move)
        clk.append(n.clock())
    w = g["white"]["username"].lower() == ME
    me, op = (g["white"], g["black"]) if w else (g["black"], g["white"])
    res = "win" if me["result"] == "win" else "loss" if op["result"] == "win" else "draw"
    base, _, inc = g["time_control"].partition("+")
    return dict(
        game_id=g["url"].rsplit("/", 1)[-1],
        url=g["url"],
        ts=g["end_time"],
        date=time.strftime("%Y-%m-%d", time.gmtime(g["end_time"])),
        time_class=g["time_class"],
        tc=g["time_control"],
        base=int(base),
        inc=int(inc or 0),
        rated=g["rated"],
        color="white" if w else "black",
        my=me["rating"],
        opp=op["rating"],
        result=res,
        how=me["result"] if res != "win" else op["result"],
        eco=h.get("ECO", ""),
        opening=re.sub(r"-\d.*", "", h.get("ECOUrl", "").rsplit("/", 1)[-1]).replace("-", " "),
        uci=uci,
        san=san,
        clk=clk,
        pgn=g["pgn"],
    )


if __name__ == "__main__":
    G = [g for f in sorted(glob.glob(sys.argv[2] + "/*.json")) for g in json.load(open(f))["games"]]
    with mp.Pool() as p:
        R = [r for r in p.imap(one, G, 50) if r and len(r["uci"]) > 1]
    R.sort(key=lambda r: r["ts"])
    with open(sys.argv[3], "w") as f:
        for r in R:
            f.write(json.dumps(r) + "\n")
    print(len(R), "games")
