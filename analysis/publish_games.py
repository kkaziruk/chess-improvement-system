"""Turn the private library of my own games into files that can be public, for web/mine/.

    python publish_games.py <folder with games.json, moves.json, labels.json, rescue.json>

What goes in: the date, time control, colour, result, opening, pawn structure, moves, engine results and move labels of
every game the engine has checked. What stays out: opponents, ratings, clock times, notes, and the chess.com game
numbers, which would lead to all of those."""

import datetime
import json
import pathlib
import re
import sys

import chess

OUT = pathlib.Path(__file__).resolve().parent.parent / "web" / "mine"
HOW = {
    "checkmated": "mate",
    "resigned": "resigned",
    "timeout": "time",
    "abandoned": "left",
    "repetition": "repetition",
    "agreed": "agreed",
    "stalemate": "stalemate",
    "insufficient": "material",
    "timevsinsufficient": "material",
}
AL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def british(s):
    return s.replace("Defense", "Defence").replace("Center", "Centre")


def named(s):
    """The structures are written to the player ("your d-pawn"). Name the player instead."""
    s = s.replace("Only you have", "Only Zack has").replace("Only they have", "Only the opponent has")
    s = re.sub(r"\b[Yy]our\b", "Zack’s", s)
    s = re.sub(r"\bTheir\b", "Opponent’s", s)
    return re.sub(r"\btheir\b", "opponent’s", s)


def check(moves, san):
    """The moves must replay, so a row can never be published against the wrong game."""
    b = chess.Board()
    for i, s in enumerate(san.split()):
        m = b.parse_san(s)
        assert (AL[m.from_square], AL[m.to_square]) == (moves[2 * i], moves[2 * i + 1])
        b.push(m)


KEYS = ("id", "ply", "title", "text")


def move(i, san):
    return f"{i // 2 + 1}{'...' if i % 2 else '.'} {san}"


def offered(b, m):
    """What a move offers: the piece it puts on a square where it can be taken, less anything it takes there."""
    worth = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
    piece, taken = b.piece_type_at(m.from_square), b.piece_type_at(m.to_square)
    b.push(m)
    risk = any(x.to_square == m.to_square for x in b.legal_moves)
    b.pop()
    return (worth[piece] - (worth[taken] if taken else 0) if risk else 0), chess.piece_name(piece)


def highlights(rows, plays, letters):
    """Three rooms of moments, picked by rule: brilliant moves, comebacks and the best played games."""
    bold, back, clean = [], [], []
    for r, (_, san, ev, _) in zip(rows, plays, strict=True):
        gid, date, _, _, white, res, how, _, fam, _, *acc = r
        san = san.split()
        if res != (2 if white else 0) or how not in ("mate", "resigned") or len(san) < 24:
            continue
        end = f"I won {'by checkmate' if how == 'mate' else 'by resignation'} at move {(len(san) + 1) // 2}."
        chance = [(ord(c) - 40) if white else 100 - (ord(c) - 40) for c in ev]
        day = datetime.date.fromisoformat(date)
        day = f"{day.day} {day:%B %Y}"
        b = chess.Board()
        for i, s in enumerate(san):
            m = b.parse_san(s)
            if letters.get(gid, "")[i : i + 1] == "!" and (i % 2 == 0) == bool(white):
                worth, piece = offered(b, m)
                if worth >= 3 and chance[i + 1] >= 60:
                    text = f"{day}. I put my {piece} where it can be taken, and the engine gives me {chance[i + 1]}%{' or more' if chance[i + 1] >= 95 else ''}. {end}"
                    bold.append((worth, -(len(san) - i), gid, i + 1, f"{move(i, s)}, {fam}", text))
            b.push(m)
        low = min(chance)
        at = max(p for p, x in enumerate(chance) if x == low)
        if low <= 5 and len(san) - at >= 10:
            text = f"{day}. After {move(at - 1, san[at - 1])} the engine gives me 5% or less. {end}"
            back.append((at, gid, at, f"{fam}, lost at move {(at + 1) // 2}", text))
        if len(san) >= 50:
            me, them = acc if white else acc[::-1]
            text = f"{day}. My accuracy was {me:.0f}% and my opponent’s was {them:.0f}%. {end}"
            clean.append((min(me, them), gid, len(san), f"{fam}, {me:.0f}% against {them:.0f}%", text))

    def room(title, about, found, n=12):
        best = sorted(found, reverse=True)[:n]
        return {"room": title, "about": about, "items": [dict(zip(KEYS, x[-4:], strict=True)) for x in best]}

    return [
        room("Brilliant moves", "Moves that offer a piece and hold up when Stockfish checks them.", bold),
        room("Comebacks", "Games I won by checkmate or resignation after being lost.", back),
        room("Best played", "Wins of 25 moves or more in which both of us made few mistakes.", clean),
    ]


def main(src):
    src = pathlib.Path(src)
    games, moves, labels, rescue = (
        json.loads((src / f"{n}.json").read_text(encoding="utf-8"))
        for n in ("games", "moves", "labels", "rescue")
    )
    rows, plays, letters, new = [], [], {}, {}
    for r, m in zip(games, moves, strict=True):
        if len(r) < 19:  # not checked by the engine
            continue
        old, date, _, seconds, white, _, _, _, res, how, name, fam, shape, acc, their = r[:15]
        squares, san, chances, best = m[:4]
        check(squares, san)
        gid = f"z-{len(rows) + 1}"
        new[old] = gid
        month = datetime.date.fromisoformat(date).strftime("%B %Y")
        base = int(str(seconds).split("+")[0]) // 60
        rows.append(
            [
                gid,
                date,
                month,
                base,
                white,
                res if white else 2 - res,
                HOW[how],
                british(name),
                british(fam),
                named(shape),
            ]
            + ([acc, their] if white else [their, acc])
        )
        w = [ord(c) - 30 for c in chances]
        plays.append([squares, san, "".join(chr(40 + (x if white else 100 - x)) for x in w), best])
        if old in labels["games"]:
            letters[gid] = labels["games"][old]
    saved = [[new[i], ply, kind, fen, w0, w1, cp] for i, ply, kind, fen, _, w0, w1, cp in rescue if i in new]
    walk = highlights(rows, plays, letters)
    OUT.mkdir(exist_ok=True)
    for n, d in (("games", rows), ("moves", plays), ("labels", letters), ("rescue", saved), ("walk", walk)):
        t = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
        (OUT / f"{n}.json").write_text(t + "\n", encoding="utf-8")
        print(n, len(d), len(t) // 1000, "KB")


if __name__ == "__main__":
    main(sys.argv[1])
