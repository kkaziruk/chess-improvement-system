"""Second, deeper pass on the few positions that matter. Writes moments.jsonl in the shape data-contract.md describes."""

import argparse
import json
import multiprocessing as mp
import random

import chess
import chess.engine
from features import describe, find_engine, load, moves, wp


def init(a):
    global A, ENG
    A = a
    ENG = chess.engine.SimpleEngine.popen_uci(a.engine)
    ENG.configure({"Hash": 128, "Threads": 1})


def line(b, pv):
    b = b.copy()
    out = []
    for m in pv[:8]:
        out.append(b.san(m))
        b.push(m)
    return out


def score(b, i):
    return wp(i["score"].pov(b.turn).score(mate_score=10000))


def threat(b):
    if b.is_check():
        return None
    n = b.copy()
    n.push(chess.Move.null())
    n = chess.Board(n.fen())
    if not n.is_valid() or n.is_game_over():
        return None
    i = ENG.analyse(n, chess.engine.Limit(nodes=A.nodes // 4), game=object())
    return (
        dict(line=line(n, i["pv"][:4]), win_prob_if_ignored=round(100 - score(n, i), 1))
        if i.get("pv")
        else None
    )


def work(c):
    b = chess.Board(c["fen"])
    lim = chess.engine.Limit(nodes=A.nodes)
    mv = chess.Move.from_uci(c["uci"])
    top = [i for i in ENG.analyse(b, lim, multipv=3, game=object()) if "pv" in i]
    best = [
        dict(uci=i["pv"][0].uci(), san=b.san(i["pv"][0]), win_prob=round(score(b, i), 1), pv=line(b, i["pv"]))
        for i in top
    ]
    hit = next((x for x in best if x["uci"] == c["uci"]), None)
    if hit:
        pw, ref = hit["win_prob"], hit["pv"][1:]
    else:
        i = ENG.analyse(b, chess.engine.Limit(nodes=A.nodes // 2), root_moves=[mv], game=object())
        pw = round(min(score(b, i), best[0]["win_prob"]), 1)
        ref = line(b, i["pv"])[1:]
    loss = round(best[0]["win_prob"] - pw, 1)
    ok = [x["uci"] for x in best if best[0]["win_prob"] - x["win_prob"] <= 4]
    kind = (
        "conversion"
        if c["want"] == "conversion"
        else "error"
        if loss >= 10
        else c["want"]
        if c["want"] != "error" and loss <= 3
        else None
    )
    if kind is None:
        return None
    return dict(
        position_id=f"{c['gid']}-{c['ply']}",
        game_id=c["gid"],
        ply=c["ply"],
        kind=kind,
        fen=c["fen"],
        phase=c["phase"],
        structure=c["st"],
        side=c["color"],
        played=dict(uci=c["uci"], san=b.san(mv), win_prob=pw),
        best=best,
        refutation=ref,
        win_prob_loss=loss,
        clock_left=c["left"],
        time_spent=round(c["spent"], 1),
        pattern_ids=[],
        practice_ok=c["phase"] != "opening",
        accepted=ok,
        eval_cp=top[0]["score"].pov(b.turn).score(mate_score=10000),
        opponent_threat=threat(b),
        features=describe(b),
        plan_moves_played=c["next"],
    )


A3 = 3  # errors kept per game: the costliest ones


def candidates(g):
    """Errors, well-handled positions, one quiet planning position per third game, and the moment a win was in hand but not won."""
    M = moves(g)
    out = []
    conv = False
    rnd = random.Random(g["game_id"])
    quiet = []
    for r in M:
        if not r["me"]:
            continue
        want = (
            "error"
            if r["loss"] >= 10
            else "strength"
            if r["loss"] < 1
            and r["phase"] != "opening"
            and 30 < r["w0"] < 90
            and r["spent"] >= 10
            and not r["cap"]
            else None
        )
        c = dict(r, want=want, gid=g["game_id"], color=g["color"], next=g["san"][r["ply"] - 1 : r["ply"] + 7])
        if not conv and g["result"] != "win" and r["w0"] >= 85 and r["ply"] > 20:
            conv = True
            out.append(dict(c, want="conversion"))
        elif want:
            out.append(c)
        elif (
            r["phase"] == "middlegame"
            and r["ply"] <= 40
            and 35 < r["w0"] < 65
            and r["loss"] < 2
            and not r["cap"]
        ):
            quiet.append(c)
    er = sorted((c for c in out if c["want"] == "error"), key=lambda c: -c["loss"])[:A3]
    sg = [c for c in out if c["want"] == "strength"]
    out = [c for c in out if c["want"] == "conversion"] + er + ([rnd.choice(sg)] if sg else [])
    if quiet and rnd.random() < 0.33:
        out.append(dict(rnd.choice(quiet), want="quiet"))
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("games")
    p.add_argument("db")
    p.add_argument("out")
    p.add_argument("--limit", type=int)
    p.add_argument("--engine", default=find_engine())
    p.add_argument("--nodes", type=int, default=300000)
    a = p.parse_args()
    G = list(load(a.games, a.db))
    G = G[-a.limit :] if a.limit else G
    old = set()
    try:
        old = {json.loads(l)["game_id"] for l in open(a.out)}
    except FileNotFoundError:
        pass
    C = [c for g in G if g["game_id"] not in old for c in candidates(g)]
    print(len(G), "games", len(C), "candidates", flush=True)
    with mp.Pool(initializer=init, initargs=(a,)) as pool, open(a.out, "a") as f:
        n = 0
        for m in pool.imap(work, C):
            if m:
                f.write(json.dumps(m) + "\n")
                n += 1
    print(n, "moments")
