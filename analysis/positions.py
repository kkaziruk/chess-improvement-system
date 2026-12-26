"""Prepare the positions the planning board loads (web/positions.json).

Two sources:
  python positions.py classics positions/games.pgn web/positions.json
      Each game carries a StudyPly header: the half-move the student is asked to find a plan for.
  python positions.py own games.jsonl moments.jsonl web/positions.json --ids 123-28 456-31
      Positions from your own games, exported by patterns.py. This file holds your ratings and
      results, so think before publishing it.
"""

import argparse
import io
import json
from concurrent.futures import ThreadPoolExecutor

import chess
import chess.engine
import chess.pgn
from features import describe, find_engine, structure


def san_line(board, moves, n=10):
    board, out = board.copy(), []
    for m in moves[:n]:
        out.append(board.san(m))
        board.push(m)
    return out


def material(board):
    value = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}
    white, black = (sum(v * len(board.pieces(t, c)) for t, v in value.items()) for c in (True, False))
    return f"Material points: White {white}, Black {black}"


def study(pid, moves, ply, source, engine, depth):
    """Everything the board needs about the position before half-move `ply` (1 = White's first move)."""
    b = chess.Board()
    for m in moves[: ply - 1]:
        b.push(m)
    me, played, last = b.turn, moves[ply - 1], moves[ply - 2]

    def line(info, board=b, n=10):
        return {"cp": info["score"].pov(me).score(mate_score=10000), "line": san_line(board, info["pv"], n)}

    with chess.engine.SimpleEngine.popen_uci(engine) as e:
        e.configure({"Hash": 64})
        top = e.analyse(b, chess.engine.Limit(depth=depth), multipv=4)
        threat = None
        if not b.is_check():  # what the opponent would do if the player could pass
            n = b.copy()
            n.push(chess.Move.null())
            threat = line(e.analyse(n, chess.engine.Limit(depth=depth - 3)), n, 6)
        actual = e.analyse(b, chess.engine.Limit(depth=depth), root_moves=[played])
    return {
        "id": pid,
        "fen": b.fen(),
        "side": "white" if me else "black",
        "last": [chess.square_name(last.from_square), chess.square_name(last.to_square)],
        "best": [line(i) for i in top],
        "threat": threat,
        "depth": min(i["depth"] for i in top),
        "played": {"san": b.san(played), "cp": line(actual)["cp"], "line": san_line(b, moves[ply - 1 :])},
        "features": [*describe(b), material(b)],
        "structure": structure(b),
        "source": source,
    }


def classics(path):
    with open(path) as f:
        while game := chess.pgn.read_game(f):
            h = game.headers
            slug = f"{h['White'].split()[-1]}-{h['Black'].split()[-1]}-{h['Date'][:4]}".lower()
            source = {"kind": "classic", "white": h["White"], "black": h["Black"], "event": h["Event"]}
            source |= {"year": h["Date"][:4], "result": h["Result"]}
            yield f"{slug}-{h['StudyPly']}", list(game.mainline_moves()), int(h["StudyPly"]), source


def own(games, moments, ids):
    by_game = {g["game_id"]: g for g in map(json.loads, open(games))}
    by_id = {m["position_id"]: m for m in map(json.loads, open(moments))}
    for pid in ids:
        m = by_id[pid]
        g = by_game[m["game_id"]]
        moves = list(chess.pgn.read_game(io.StringIO(g["pgn"])).mainline_moves())
        source = {"kind": "own", "opening": g["opening_name"], "date": g["date_utc"], "result": g["result"]}
        source |= {"url": g["url"], "time_spent": m["time_spent"]}
        yield pid, moves, m["ply"], source


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--engine", default=find_engine())
    p.add_argument("--depth", type=int, default=21)
    sub = p.add_subparsers(dest="kind", required=True)
    c = sub.add_parser("classics")
    c.add_argument("pgn")
    c.add_argument("out")
    o = sub.add_parser("own")
    o.add_argument("games")
    o.add_argument("moments")
    o.add_argument("out")
    o.add_argument("--ids", nargs="+", required=True)
    a = p.parse_args()
    jobs = classics(a.pgn) if a.kind == "classics" else own(a.games, a.moments, a.ids)
    with ThreadPoolExecutor(4) as pool:
        out = list(pool.map(lambda j: study(*j, a.engine, a.depth), jobs))
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)
    for r in out:
        print(
            r["id"],
            r["side"],
            [(x["cp"], x["line"][0]) for x in r["best"]],
            "played",
            r["played"]["san"],
            r["played"]["cp"],
        )
