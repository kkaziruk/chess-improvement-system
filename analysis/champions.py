"""Build the games library: every World Championship game, evaluated and labelled, for web/library/.

    python champions.py eval                 # Stockfish on every position; safe to stop and resume
    python champions.py check                # a longer look at the positions where something happened
    python champions.py write                # games, moves, labels, positions to win again and the daily moments

The games are in positions/world-championship.pgn. Opening names come from lichess-org/chess-openings (public domain):
put its a.tsv to e.tsv in data/openings/."""

import argparse
import collections
import csv
import json
import math
import multiprocessing as mp
import pathlib
import re
import sqlite3
import time

import chess
import chess.engine
import chess.pgn
from features import find_engine, structure, wp

ROOT = pathlib.Path(__file__).resolve().parent.parent
PGN = ROOT / "positions" / "world-championship.pgn"
DB = ROOT / "data" / "champions.db"
OUT = ROOT / "web" / "library"
MATE = 10000


def read_games(path=PGN):
    with open(path, encoding="utf-8") as h:
        while g := chess.pgn.read_game(h):
            yield g


# ---------- engine ----------
ENG = None
NODES = 0


def init(nodes):
    global ENG, NODES
    NODES = nodes
    ENG = chess.engine.SimpleEngine.popen_uci(find_engine())
    ENG.configure({"Hash": 64, "Threads": 1})


def look(fen, nodes=None, pv=2):
    """[[centipawns for White, line in UCI], ...], best move first."""
    b = chess.Board(fen)
    info = ENG.analyse(b, chess.engine.Limit(nodes=nodes or NODES), multipv=pv)
    return [[i["score"].white().score(mate_score=MATE), [m.uci() for m in i["pv"][:10]]] for i in info]


def work(fen):
    return fen, json.dumps(look(fen))


def key(b):
    return b.fen()


def evaluate(nodes, workers):
    DB.parent.mkdir(exist_ok=True)
    db = sqlite3.connect(DB)
    db.execute("create table if not exists pos(fen text primary key, rows text)")
    done = {r[0] for r in db.execute("select fen from pos")}
    todo = {}
    for g in read_games():
        b = g.board()
        for m in [None, *g.mainline_moves()]:
            if m:
                b.push(m)
            if any(b.legal_moves) and key(b) not in done:  # old games went on after a fivefold repetition
                todo[key(b)] = 1
    print(len(todo), "positions to do", flush=True)
    t = time.time()
    with mp.Pool(workers, init, (nodes,)) as pool:
        for k, r in enumerate(pool.imap_unordered(work, todo, chunksize=16), 1):
            db.execute("insert or replace into pos values(?,?)", r)
            if k % 500 == 0:
                db.commit()
                print(k, f"{(time.time() - t) / k * 1000:.0f} ms each", flush=True)
    db.commit()


def check(nodes, workers):
    """Look longer at both sides of every move that gave something away, and at every move that stood out."""
    db = sqlite3.connect(DB)
    db.execute("create table if not exists checked(fen text primary key)")
    done = {r[0] for r in db.execute("select fen from checked")}
    todo = {}
    for g in games(db):
        for i, m in enumerate(g.moves):
            if m.drop >= 14 or m.gave:
                for f in (g.fens[i], g.fens[i + 1]):
                    if f in g.rows and f not in done:
                        todo[f] = 1
    print(len(todo), "positions to check", flush=True)
    t = time.time()
    with mp.Pool(workers, init, (nodes,)) as pool:
        for k, r in enumerate(pool.imap_unordered(work, todo, chunksize=4), 1):
            db.execute("insert or replace into pos values(?,?)", r)
            db.execute("insert or replace into checked values(?)", r[:1])
            if k % 200 == 0:
                db.commit()
                print(k, f"{(time.time() - t) / k * 1000:.0f} ms each", flush=True)
    db.commit()


# ---------- what the engine's numbers say about each move ----------
VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}


def material(b, side):
    return sum(VALUE[p.piece_type] * (1 if p.color == side else -1) for p in b.piece_map().values())


class Move:
    """One move by one player. Chances are winning chances in per cent for the player who made it."""

    def __init__(self, b, m, rows, after):
        side = b.turn
        mine = lambda cp: wp(cp if side else -cp)  # noqa: E731
        self.move, self.san, self.side = m, b.san(m), side
        self.best = chess.Move.from_uci(rows[0][1][0])
        self.top = self.best == m
        self.before = mine(rows[0][0])
        self.after = self.before if after is None else mine(after)
        self.drop = max(0, self.before - self.after)
        self.only = b.legal_moves.count() == 1
        self.gap = self.before - mine(rows[1][0]) if self.top and len(rows) > 1 else 0
        self.retakes = bool(b.move_stack) and b.is_capture(m) and b.peek().to_square == m.to_square
        # a sacrifice needs a free choice: no recapture, no way out of check, no king move
        self.free = not self.retakes and not b.is_check() and b.piece_type_at(m.from_square) != chess.KING
        self.offer = 0

    @property
    def gave(self):
        """The best move by a clear margin, and it leaves material behind."""
        return self.top and self.free and self.gap >= 6 and self.offer >= 3


def offered(b, line, side):
    """Material still missing for `side` four half-moves after its move, if the line is not simply winning it back."""
    start = material(b, side)
    c = b.copy(stack=False)
    low = []
    for k, u in enumerate(line[:7]):
        c.push(chess.Move.from_uci(u))
        if k in (3, 5):
            low.append(material(c, side) - start)
    return -max(low) if low else 0


class Record:
    pass


def games(db):
    """Every game with its positions, the engine's rows and one Move for each move played."""
    for n, src in enumerate(read_games()):
        g = Record()
        g.n, g.head = n, src.headers
        b = src.board()
        g.fens, g.rows, boards = [key(b)], {}, [b.copy()]
        played = list(src.mainline_moves())
        for m in played:
            b.push(m)
            g.fens.append(key(b))
            boards.append(b.copy())
        for f in g.fens:
            if r := db.execute("select rows from pos where fen=?", (f,)).fetchone():
                g.rows[f] = json.loads(r[0])
        g.boards = boards
        # centipawns for White after each half-move; the end of a game needs no engine
        g.cp = []
        for f, x in zip(g.fens, boards, strict=True):
            if x.is_checkmate():
                g.cp.append(-MATE if x.turn else MATE)
            elif f in g.rows:
                g.cp.append(g.rows[f][0][0])
            else:
                g.cp.append(0)
        g.moves = []
        for i, m in enumerate(played):
            v = Move(boards[i], m, g.rows[g.fens[i]], g.cp[i + 1])
            if v.drop <= 3 and i > 8:
                nxt = g.rows.get(g.fens[i + 1])
                v.offer = offered(boards[i], [m.uci(), *(nxt[0][1] if nxt else [])], v.side)
            g.moves.append(v)
        yield g


def label(g, i, book):
    """One letter: ! brilliant, G great, B best, E excellent, g good, k book, f only legal move, i inaccuracy,
    m mistake, x missed chance, b blunder."""
    m = g.moves[i]
    if i < book:
        return "k"
    if m.only:
        return "f"
    if m.gave and m.after >= 45 and m.before - m.gap < 95:
        return "!"
    if m.top and m.gap >= 18 and not m.retakes and m.before - m.gap < 90:
        return "G"
    if m.top:
        return "B"
    if m.drop > 8 and i and g.moves[i - 1].drop > 10 and m.before >= 65:
        return "x"
    if m.drop > 20:
        return "b"
    if m.drop > 10:
        return "m"
    if m.drop > 5:
        return "i"
    return "E" if m.drop <= 2 else "g"


def accuracy(g):
    """Lichess's published formula: each move scored on the chances it gave away, weighted by how sharp the game was."""
    w = [wp(c) for c in g.cp]
    n = len(g.moves)
    if n < 2:
        return None
    size = max(2, min(8, n // 10))
    parts = [w[:size]] * (size - 2) + [w[k : k + size] for k in range(n + 1 - size + 1)]
    weight = []
    for p in parts[:n]:
        mean = sum(p) / len(p)
        weight.append(max(0.5, min(12, math.sqrt(sum((x - mean) ** 2 for x in p) / len(p)))))
    out = []
    for side in (0, 1):
        a = [(max(0, min(100, 103.1668 * math.exp(-0.04354 * g.moves[i].drop) - 3.1669)), weight[i])
             for i in range(side, n, 2) if i < len(weight)]  # fmt: skip
        if not a:
            return None
        mean = sum(x * y for x, y in a) / sum(y for _, y in a)
        harmonic = len(a) / sum(1 / max(x, 0.1) for x, _ in a)
        out.append(round((mean + harmonic) / 2, 1))
    return out


# ---------- names ----------
def openings():
    """Position (without counters) -> opening name."""
    out = {}
    for f in sorted((ROOT / "data" / "openings").glob("*.tsv")):
        with open(f, encoding="utf-8") as h:
            for r in csv.DictReader(h, delimiter="\t"):
                b = chess.Board()
                for s in r["pgn"].split():
                    if not s[0].isdigit():
                        b.push_san(s)
                out[b.epd()] = r["name"]
    if not out:
        raise SystemExit("Put the opening tables in data/openings/ first.")
    return out


def british(name):
    return name.replace("Defense", "Defence").replace("Center", "Centre")


def opening(g, names):
    """The deepest named position, and how many half-moves the game stayed on named ground."""
    name, book = "Unusual opening", 0
    for i, b in enumerate(g.boards[:41]):
        if x := names.get(b.epd()):
            name, book = x, i
    return british(name), book


def family(name):
    head, _, tail = name.partition(":")
    if head == "Sicilian Defence" and tail:
        v = tail.split(",")[0].replace("Variation", "").strip()
        return "Sicilian: " + v
    return head


def ident(h, seen):
    year = re.search(r"\d{4}", h["Event"])[0]
    names = {"1910": ("Janowski", "a", "b"), "1993": ("FIDE", "p", "f")}  # two matches in one year
    word, one, other = names.get(year, ("", "", ""))
    extra = other if word in h["Event"] else one
    i = f"{year}{extra}-{h['Round']}"
    assert i not in seen, i
    seen.add(i)
    return i


def surname(n):
    return {"Ding Liren": "Ding", "Gukesh Dommaraju": "Gukesh"}.get(n, n.split()[-1])


AL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
pair = lambda m: AL[m.from_square] + AL[m.to_square]  # noqa: E731
RES = {"1-0": 2, "1/2-1/2": 1, "0-1": 0}


def dump(name, data):
    OUT.mkdir(exist_ok=True)
    t = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (OUT / name).write_text(t + "\n", encoding="utf-8")
    print(name, len(t) // 1000, "KB")


# ---------- positions to win again ----------
def rescues(g, gid):
    """Won positions that were let go in one move, in games the player then failed to win."""
    res = RES[g.head["Result"]]
    for i, m in enumerate(g.moves):
        if i < 24 or m.before < 74 or m.after > 60 or res == (2 if m.side else 0):
            continue
        b = g.boards[i]
        men = chess.popcount(b.occupied & ~b.pawns & ~b.kings)
        up = material(b, m.side)
        kind = "ending" if men <= 4 else "piece" if up >= 3 else "pawns" if up >= 1 else "attack"
        cp = g.cp[i] if m.side else -g.cp[i]
        yield [gid, i + 1, kind, g.fens[i], round(m.before), round(m.after), min(cp, 2000)]


def thin(rows, per, most, group):
    """Keep the clearest few from each group."""
    seen, out = collections.Counter(), []
    for r in rows:
        if seen[group(r)] < per:
            seen[group(r)] += 1
            out.append(r)
    return out[:most]


# ---------- one moment a day ----------
def score_all(job):
    """Every legal move in a position: [chances, best reply]. Then the best line."""
    fen, nodes = job
    b = chess.Board(fen)
    side = b.turn
    n = b.legal_moves.count()
    ENG.configure({"Hash": 256})
    info = ENG.analyse(b, chess.engine.Limit(nodes=nodes * n), multipv=n)
    out = {}
    for x in info:
        cp = x["score"].pov(side).score(mate_score=MATE)
        pv = [m.uci() for m in x["pv"]]
        c = b.copy(stack=False)
        c.push(x["pv"][0])
        w = 100 if c.is_checkmate() else 50 if c.is_stalemate() else round(wp(cp))
        out[pv[0]] = [w, pv[1] if len(pv) > 1 else None]
    top = info[0]
    return fen, out, [m.uci() for m in top["pv"]], top["score"].pov(side).score(mate_score=MATE)


def say_chance(w):
    return "a forced win" if w >= 99 else f"winning chances of {w}%"


def worse(w, side):
    if w >= 99:
        return "still wins by force"
    if w <= 5:
        return "loses"
    return "only draws" if w == 50 else f"leaves {side} at {w}%"


def ending(g, i, who, them):
    """How the game ended, told from move i."""
    res = RES[g.head["Result"]]
    left = math.ceil((len(g.moves) - i - 1) / 2)
    if res == 1:
        t = "The game was drawn"
    else:
        t = f"{who if res == (2 if g.moves[i].side else 0) else them} went on to win"
    return t + (f", {left} moves later." if left > 1 else ".")


def daily(found, workers):
    """Turn the candidates into questions with one clear answer, and describe them only with facts from the board."""
    out = []
    jobs = [(g.fens[i], 60000) for g, _, i in found]
    with mp.Pool(workers, init, (0,)) as pool:
        for (g, gid, i), (fen, moves, line, cp) in zip(found, pool.imap(score_all, jobs), strict=True):
            order = sorted(moves.items(), key=lambda kv: -kv[1][0])
            if order[0][0] != line[0] or len(order) < 2 or order[0][1][0] - order[1][1][0] < 22:
                continue
            b, m = g.boards[i], g.moves[i]
            side = "White" if b.turn else "Black"
            who, them = [surname(g.head[c]) for c in (("White", "Black") if b.turn else ("Black", "White"))]
            num = f"{i // 2 + 1}{'.' if b.turn else '...'} "
            best = b.san(chess.Move.from_uci(line[0]))
            second = b.san(chess.Move.from_uci(order[1][0]))
            top, next_ = order[0][1][0], order[1][1][0]
            keep = worse(next_, side)
            lesson = (
                f"It is mate in {MATE - cp}. The next best move, {second}, {keep}."
                if cp > MATE - 30
                else f"It gives {side} {say_chance(top)}. The next best move, {second}, {keep}."
            )
            end = ending(g, i, who, them)
            real = (
                f"{who} found it. {end}"
                if m.move.uci() == line[0]
                else f"{who} played {num}{m.san}, and {side}’s chances went from {top}% to {moves[m.move.uci()][0]}%. {end}"
            )
            line = line[: min(7, len(line) - (len(line) + 1) % 2)]  # end on the solver's own move
            out.append(
                {
                    "id": gid,
                    "ply": i + 1,
                    "fen": fen,
                    "line": line,
                    "moves": moves,
                    "before": f"You are {who}, with the {side.lower()} pieces. What do you play?",
                    "head": num + best,
                    "lesson": lesson,
                    "real": real,
                }
            )
    return out


# ---------- starting lines for the repertoire ----------
CHAPTERS = [
    ("ruy-lopez", "Ruy Lopez", "w", "e4 e5 Nf3 Nc6 Bb5"),
    ("italian", "Italian Game", "w", "e4 e5 Nf3 Nc6 Bc4"),
    ("queens-gambit", "Queen's Gambit", "w", "d4 d5 c4"),
    ("catalan", "Catalan Opening", "w", "d4 Nf6 c4 e6 g3"),
    ("sicilian", "Sicilian Defence", "b", "e4 c5"),
    ("french", "French Defence", "b", "e4 e6"),
    ("nimzo-indian", "Nimzo-Indian Defence", "b", "d4 Nf6 c4 e6 Nc3 Bb4"),
    ("grunfeld", "Grünfeld Defence", "b", "d4 Nf6 c4 g6 Nc3 d5"),
]


class Tree:
    """The moves played from one starting line, up to move 12."""

    def __init__(self, played, names, start, side):
        self.start, self.side = start, side
        self.count, self.cp, self.name = collections.Counter(), {}, {}
        self.lines, self.pos = [], {}
        head = start.split()
        for g in played:
            line = [m.san for m in g.moves[:24]]
            if line[: len(head)] != head:
                continue
            for k in range(len(head), len(line) + 1):
                p = " ".join(line[:k])
                self.count[p] += 1
                self.cp[p] = g.cp[k]
                if x := names.get(g.boards[k].epd()):
                    self.name[p] = british(x)

    def grow(self, p, above=""):
        """Follow moves played at least three times: up to two for your own side, four for the other."""
        name = self.name.get(p, above)
        if name != above:
            t = name.rpartition(": ")[2]
            self.pos.setdefault(p, {})["t"] = t.removeprefix(above.rpartition(": ")[2] + ", ")
        depth = p.count(" ")
        if p != self.start:
            self.pos.setdefault(p, {})["e"] = round(self.cp[p] / 100, 1)
        kids = [
            q for q, n in self.count.items() if n >= 3 and q.startswith(p + " ") and q.count(" ") == depth + 1
        ]
        kids.sort(key=lambda q: -self.count[q])
        own = (depth % 2 == 1) == (self.side == "w")
        for q in kids[: 2 if own else 4]:
            self.grow(q, name)
        if not kids and p != self.start:
            self.lines.append(p)


def chapters(played, names):
    out = []
    for cid, title, side, start in CHAPTERS:
        t = Tree(played, names, start, side)
        t.grow(start)
        out.append({"id": cid, "name": title, "side": side, "start": start, "lines": t.lines, "pos": t.pos})
        print(f"  {title}: {t.count[start]} games, {len(t.lines)} lines")
    return out


def write(workers):
    db = sqlite3.connect(DB)
    names = openings()
    rows, moves, labels, lost, days, seen, played = [], [], {}, [], [], set(), []
    for g in games(db):
        h = g.head
        gid = ident(h, seen)
        name, book = opening(g, names)
        acc = accuracy(g) if len(g.moves) > 1 else None
        last = g.boards[-1]
        how = "mate" if last.is_checkmate() else "stalemate" if last.is_stalemate() else ""
        at = g.boards[min(24, len(g.moves))]
        shape = structure(at)
        shape = shape[0].upper() + shape[1:]
        shape = re.sub(r"\b(white|black)\b", lambda m: m[1].capitalize(), shape)
        rows.append([gid, h["Event"], (h["Event"], h["White"], h["Black"]), int(h["Round"]), h["White"], h["Black"],
                     RES[h["Result"]], how, name, family(name), shape, *(acc or [None, None])])  # fmt: skip
        moves.append(
            [
                "".join(pair(m.move) for m in g.moves),
                " ".join(m.san for m in g.moves),
                "".join(chr(40 + round(wp(c))) for c in g.cp),
                "".join(pair(m.best) for m in g.moves),
            ]
        )
        labels[gid] = "".join(label(g, i, book) for i in range(len(g.moves)))
        lost += rescues(g, gid)
        played.append(g)
        for i, m in enumerate(g.moves):
            r = g.rows[g.fens[i]]
            if i < 20 or len(r) < 2 or g.boards[i].is_check():
                continue
            sign = 1 if m.side else -1
            top, second = wp(sign * r[0][0]), wp(sign * r[1][0])
            c = chess.Move.from_uci(r[0][1][0])
            if c.promotion:
                continue
            if (
                top >= 80
                and second <= 58
                and not (g.boards[i].is_capture(c) and g.boards[i].peek().to_square == c.to_square)
            ):
                quiet = not g.boards[i].is_capture(c)
                days.append((top - second + (8 if quiet else 0) + (12 if m.top else 0), g, gid, i))
    # a match is named after its two players; a tournament after its year
    people = collections.defaultdict(list)
    for r in rows:
        for n in (r[4], r[5]):
            if n not in people[r[1]]:
                people[r[1]].append(n)
    for r in rows:
        p = people[r[1]]
        year = re.search(r"\d{4}", r[1])[0]
        r[2] = f"{surname(p[0])} v {surname(p[1])} {year}" if len(p) == 2 else f"Tournament of {year}"
    dump("games.json", rows)
    dump("moves.json", moves)
    dump("labels.json", labels)
    dump("openings.json", {"chapters": chapters(played, names)})
    lost.sort(key=lambda r: r[5] - r[4])
    lost = thin(lost, 1, 999, lambda r: r[0])
    lost = thin(lost, 2, 40, lambda r: r[0].split("-")[0])
    dump("rescue.json", lost)
    days.sort(key=lambda d: -d[0])
    days = thin(days, 1, 999, lambda d: d[2])
    days = thin(days, 3, 120, lambda d: d[2].split("-")[0])
    day = daily([d[1:] for d in days], workers)
    # spread the years out, the same way each time
    day.sort(key=lambda d: sum(ord(c) * 31**k for k, c in enumerate(d["id"])) % 9973)
    dump("day.json", day)
    print(len(rows), "games,", len(lost), "positions to win again,", len(day), "daily moments")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("stage", choices=["eval", "check", "write"])
    p.add_argument("--nodes", type=int, help="per position: 40,000 for eval, 200,000 for check")
    p.add_argument("--workers", type=int, default=mp.cpu_count())
    a = p.parse_args()
    if a.stage == "eval":
        evaluate(a.nodes or 40000, a.workers)
    elif a.stage == "check":
        check(a.nodes or 200000, a.workers)
    else:
        write(a.workers)
