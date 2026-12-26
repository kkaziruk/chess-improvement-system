"""Evaluate every position of the selected games with Stockfish, one single-threaded engine per CPU.
Results go to SQLite one game at a time, so a run can stop and resume, and new games only cost their own time."""

import argparse
import io
import json
import multiprocessing as mp
import sqlite3
import time

import chess.engine
import chess.pgn
from features import find_engine

A = None
ENG = None


def init(a):
    global A, ENG
    A = a
    ENG = chess.engine.SimpleEngine.popen_uci(a.engine)
    ENG.configure({"Hash": 64, "Threads": 1})


def work(job):
    game_id, pgn = job
    game = chess.pgn.read_game(io.StringIO(pgn))
    b = game.board()
    rows = []
    key = object()
    nodes = [None] + list(game.mainline())
    for n in nodes:
        if n is not None:
            b.push(n.move)
        if b.is_game_over():
            r = b.result()
            cp = 0 if r == "1/2-1/2" else (10000 if r == "1-0" else -10000)
            rows.append([cp, None, "", 0])
            continue
        i = ENG.analyse(b, chess.engine.Limit(nodes=A.nodes), game=key)
        s = i["score"].white()
        rows.append(
            [
                s.score(mate_score=10000),
                s.mate(),
                " ".join(m.uci() for m in i.get("pv", [])[:8]),
                i.get("depth", 0),
            ]
        )
    return game_id, json.dumps(rows)


def select(lines, time_class=None, since="", limit=None):
    """(game_id, pgn) pairs, newest first, so an interrupted run has covered the most recent games."""
    games = [
        g for g in map(json.loads, lines) if g["date"] >= since and time_class in (None, g["time_class"])
    ]
    games.sort(key=lambda g: g["ts"], reverse=True)
    return [(g["game_id"], g["pgn"]) for g in games[:limit]]


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("games", help="games.jsonl from build_games.py")
    p.add_argument("db")
    p.add_argument("--engine", default=find_engine())
    p.add_argument("--nodes", type=int, default=100000)
    p.add_argument("--workers", type=int, default=mp.cpu_count())
    p.add_argument("--time-class", help="only blitz, rapid or bullet games")
    p.add_argument("--since", default="", help="only games from this date on, YYYY-MM-DD")
    p.add_argument("--limit", type=int, help="only the newest N games")
    a = p.parse_args()
    db = sqlite3.connect(a.db)
    db.execute("create table if not exists evals(game_id text primary key, nodes int, rows text)")
    done = {r[0] for r in db.execute("select game_id from evals")}
    jobs = [j for j in select(open(a.games), a.time_class, a.since, a.limit) if j[0] not in done]
    t = time.time()
    print(len(jobs), "to do", flush=True)
    with mp.Pool(a.workers, init, (a,)) as pool:
        for k, (u, r) in enumerate(pool.imap_unordered(work, jobs), 1):
            db.execute("insert or replace into evals values(?,?,?)", (u, a.nodes, r))
            db.commit()
            if k % 25 == 0:
                print(k, f"{(time.time() - t) / k:.2f}s/game", flush=True)
