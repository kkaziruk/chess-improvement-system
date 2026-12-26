"""Shared definitions: win probability, game phase, pawn structure, and a per-move table joining moves, clocks and engine evals."""

import json
import math
import os
import shutil
import sqlite3

import chess

P = chess.PAWN


def find_engine():
    """The Stockfish binary: $STOCKFISH if set, else the one on PATH."""
    path = os.environ.get("STOCKFISH") or shutil.which("stockfish") or "/usr/games/stockfish"
    if not os.path.exists(path):
        raise SystemExit("Stockfish not found. Install it, or set STOCKFISH to its path.")
    return path


def wp(cp):
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * max(-1500, min(1500, cp)))) - 1)


def phase(b, ply):
    pieces = chess.popcount(b.occupied & ~b.pawns & ~b.kings)
    return "endgame" if pieces <= 6 else "opening" if ply <= 20 else "middlegame"


def structure(b):
    """Name the centre from pawns on the c, d and e files. Symmetric in colour where the plans are."""
    W = {chess.square_file(s): chess.square_rank(s) + 1 for s in sorted(b.pieces(P, True), reverse=True)}
    K = {chess.square_file(s): 8 - chess.square_rank(s) for s in sorted(b.pieces(P, False))}
    c, d, e = 2, 3, 4

    def side(X, Y, me):  # structures owned by one side; ranks are counted from that side's own first rank
        if d in X and c not in X and e not in X and d not in Y:
            return f"Isolated queen's pawn ({me} has it)"
        if d in X and c in X and e not in X and 1 not in X and d not in Y:
            return f"Hanging pawns ({me})"
        if X.get(e) == 5 and Y.get(e) == 3 and Y.get(d) == 4:
            return f"Advance/French chain ({me} e-pawn on the 5th)"
        if X.get(e) == 4 and X.get(d) == 5 and Y.get(e) == 4 and Y.get(d) == 3:
            return f"King's Indian chain ({me} has space)"
        if X.get(e) == 4 and X.get(c) == 4 and d not in X and c not in Y:
            return f"Maroczy bind ({me})"
        if e in X and d not in X and c in X and d in Y and c not in Y and e in Y:
            return f"Open Sicilian ({me} is the 1.e4 side)"
        if X.get(d) == 4 and c not in X and X.get(e, 9) <= 3 and Y.get(d) == 4 and c in Y and e not in Y:
            return f"Carlsbad ({me} has the minority side)"
        if X.get(d) == 4 and e not in X and d not in Y and e in Y and c in Y:
            return f"Caro/Slav centre ({me} has d4 v e6/c6)"
        if X.get(e) == 4 and X.get(d) == 4 and Y.get(d) == 3 and e not in Y:
            return f"Classical centre v d6 ({me} has e4+d4)"
        if X.get(e) == 4 and X.get(d) == 4 and d not in Y:
            return f"Classical big centre ({me})"
        return None

    # Carlsbad: minority side lacks the c-pawn, majority side lacks the e-pawn
    r = side(W, K, "white") or side(K, W, "black")
    if r:
        return r
    if W.get(e) == 4 and K.get(e) == 4:
        return "Closed e4/e5 centre" if d in W and d in K else "Open e4/e5 (a d-pawn is gone)"
    if d in W and d in K and e not in W and e not in K:
        return "Symmetrical d4/d5, open e-file"
    if d in W and d in K and e in W and e in K:
        return (
            "Closed queen's pawn (d4/d5, e-pawns home)"
            if K.get(d) == 4 and W.get(d) == 4
            else "Flexible centre, d-pawns on"
        )
    if d not in W and d not in K and e not in W and e not in K:
        return "Fully open centre"
    if d not in W and d not in K:
        return "Open d-file"
    for me, X, Y in (("white", W, K), ("black", K, W)):
        if X.get(d) == 5 and Y.get(d) == 3:
            return f"d5 wedge v d6 ({me} has space)"
    for me, X, Y in (("white", W, K), ("black", K, W)):
        if d in X and d not in Y:
            return f"One-sided centre ({me} kept the d-pawn)"
    return "Mixed centre, both d-pawns on"


def describe(b):
    """Short factual sentences about a position: files, weak and passed pawns, bishop pair, kings."""
    out = []
    name = {True: "White", False: "Black"}
    files = "abcdefgh"
    F = {c: [chess.square_file(q) for q in b.pieces(chess.PAWN, c)] for c in (True, False)}
    op = [files[f] for f in range(8) if f not in F[True] and f not in F[False]]
    if op:
        out.append("Open files: " + ", ".join(op))
    for c in (True, False):
        half = [files[f] for f in range(8) if f not in F[c] and f in F[not c]]
        if half:
            out.append(f"{name[c]} half-open files: " + ", ".join(half))
        iso = sorted(
            chess.square_name(q)
            for q in b.pieces(chess.PAWN, c)
            if not {chess.square_file(q) - 1, chess.square_file(q) + 1} & set(F[c])
        )
        if iso:
            out.append(f"{name[c]} isolated pawns: " + ", ".join(iso))
        dbl = sorted({files[f] for f in F[c] if F[c].count(f) > 1})
        if dbl:
            out.append(f"{name[c]} doubled pawns on: " + ", ".join(dbl))
        pas = []
        for q in b.pieces(chess.PAWN, c):
            f, r = chess.square_file(q), chess.square_rank(q)
            if not any(
                abs(chess.square_file(e) - f) <= 1
                and (chess.square_rank(e) > r if c else chess.square_rank(e) < r)
                for e in b.pieces(chess.PAWN, not c)
            ):
                pas.append(chess.square_name(q))
        if pas:
            out.append(f"{name[c]} passed pawns: " + ", ".join(sorted(pas)))
        if len(b.pieces(chess.BISHOP, c)) == 2 and len(b.pieces(chess.BISHOP, not c)) < 2:
            out.append(f"{name[c]} has the bishop pair")
        k = b.king(c)
        if chess.square_file(k) in (3, 4) and b.queens:
            out.append(f"{name[c]} king is still in the centre")
    return out


def load(games, db):
    ev = dict(sqlite3.connect(db).execute("select game_id, rows from evals"))
    for line in open(games):
        g = json.loads(line)
        if g["game_id"] in ev:
            g["ev"] = json.loads(ev[g["game_id"]])
            yield g


def moves(g):
    """One row per move by either player, scored from the mover's side."""
    b = chess.Board()
    out = []
    prev = {True: float(g["base"]), False: float(g["base"])}
    for i, u in enumerate(g["uci"]):
        s = 1 if b.turn else -1
        w0, w1 = wp(s * g["ev"][i][0]), wp(s * g["ev"][i + 1][0])
        clk = g["clk"][i]
        mv = chess.Move.from_uci(u)
        best = g["ev"][i][2].split(" ")[0]
        out.append(
            dict(
                ply=i + 1,
                me=b.turn == (g["color"] == "white"),
                phase=phase(b, i + 1),
                st=structure(b),
                w0=w0,
                w1=w1,
                loss=0 if u == best else max(0, w0 - w1),
                left=prev[b.turn],
                spent=max(0, prev[b.turn] - clk + g["inc"]) if clk is not None else 0,
                fen=b.fen(),
                uci=u,
                best=best,
                piece=b.piece_type_at(mv.from_square),
                cap=b.is_capture(mv),
            )
        )
        if clk is not None:
            prev[b.turn] = clk
        b.push(mv)
    return out
