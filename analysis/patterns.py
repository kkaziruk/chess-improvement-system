"""Fixed pattern definitions and the export that data-contract.md describes (patterns.json, progress.json, games.jsonl, moments.jsonl).
Once published, a definition keeps its meaning: add a new id instead of editing one, so progress stays comparable."""

import argparse
import collections as C
import datetime as D
import json
import math
import pickle
import sqlite3
import statistics as S
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import chess
from features import structure

WIN, LOW = 80, 60  # win probability that counts as clearly winning; seconds that count as short of time


def period(d):
    """Break or term, on a typical US university calendar. Edit the dates to match your own year."""
    m = d[5:]
    return "break" if "05-12" <= m <= "08-22" or m >= "12-18" or m <= "01-10" else "term"


def exp(g):
    return 1 / (1 + 10 ** ((g["opp"] - g["my"]) / 400))


SC = {"win": 1, "draw": 0.5, "loss": 0}


def side(g, me):
    return [r for r in g["m"] if r["me"] == me]


def main_structure(g):
    s = [r["st"] for r in g["m"] if r["phase"] == "middlegame"]
    return C.Counter(s).most_common(1)[0][0] if s else None


def winning(g, me, low):
    return any(r["w0"] >= WIN and (r["left"] < LOW) == low for r in side(g, me)) and (
        low or not winning(g, me, True)
    )


def mid_gap(g):  # seconds spent on moves 11-25, player minus opponent; None if the game was shorter
    return (
        sum(r["spent"] * (1 if r["me"] else -1) for r in g["m"] if 20 < r["ply"] <= 50)
        if len(g["m"]) >= 50
        else None
    )


def blitz5(g):
    return g["base"] == 300 and g["inc"] == 0


def black(g):
    return g["color"] == "black"


@dataclass(frozen=True)
class Pattern:
    """A situation, not a verdict. Whether it is a weakness is measured, never written into the definition."""

    id: str
    title: str
    sentence: str
    phase: str
    test: Callable  # (game, me) -> did this player reach the situation?
    baseline: str = "rating"  # "rating": the expected score. "opponents": the same test on the opponents.
    openings: tuple = ()
    structures: tuple = ()


def slow_middlegame(g, me):
    gap = mid_gap(g) if me and blitz5(g) else None
    return gap is not None and gap >= 30


GAME = [
    Pattern(
        "win-under-a-minute",
        "Winning positions with under a minute left",
        "A clearly winning position with less than a minute on the clock.",
        "any",
        lambda g, me: blitz5(g) and winning(g, me, True),
        "opponents",
    ),
    Pattern(
        "win-with-time",
        "Winning positions with time in hand",
        "A clearly winning position with a minute or more left.",
        "any",
        lambda g, me: blitz5(g) and winning(g, me, False),
        "opponents",
    ),
    Pattern(
        "slow-moves-11-25",
        "Slow play on moves 11 to 25",
        "Thirty seconds or more beyond the opponent spent on moves 11 to 25.",
        "middlegame",
        slow_middlegame,
    ),
    Pattern(
        "first-game-back",
        "First game after a break of 30 minutes or more",
        "The first game of a sitting.",
        "any",
        lambda g, me: me and g["gap"] is not None and g["gap"] >= 1800,
    ),
    Pattern(
        "own-d-pawn-only",
        "You keep a d-pawn and your opponent has none",
        "Your central d-pawn stays and theirs is gone.",
        "middlegame",
        lambda g, me: me and main_structure(g) == f"One-sided centre ({g['color']} kept the d-pawn)",
        structures=("One-sided centre",),
    ),
    Pattern(
        "ruy-lopez-black",
        "Ruy Lopez as Black",
        "The defence to 3.Bb5 after 1.e4 e5.",
        "opening",
        lambda g, me: me and black(g) and g["first"][:5] == "e4 e5 Nf3 Nc6 Bb5".split(),
        openings=("Ruy Lopez",),
        structures=("Closed e4/e5 centre",),
    ),
    Pattern(
        "closed-e4e5-black-results",
        "Closed e4/e5 centres as Black",
        "Slow positions with pawns fixed on e4 and e5.",
        "middlegame",
        lambda g, me: me and black(g) and main_structure(g) == "Closed e4/e5 centre",
        structures=("Closed e4/e5 centre",),
    ),
    Pattern(
        "open-e-file-d4d5-black",
        "Symmetrical d4/d5 centres with an open e-file, as Black",
        "The structure of the French Exchange and similar lines.",
        "middlegame",
        lambda g, me: me and black(g) and main_structure(g) == "Symmetrical d4/d5, open e-file",
        openings=("French Exchange",),
        structures=("Symmetrical d4/d5, open e-file",),
    ),
    Pattern(
        "caro-kann-black",
        "Caro-Kann as Black",
        "The defence 1.e4 c6.",
        "opening",
        lambda g, me: me and black(g) and g["first"][:2] == ["e4", "c6"],
        openings=("Caro-Kann",),
    ),
]


def measure(G, d):
    hit = [g for g in G if d.test(g, True)]
    if not hit:
        return None
    n = len(hit)
    s = sum(SC[g["result"]] for g in hit) / n
    if d.baseline == "opponents":
        o = [g for g in G if d.test(g, False)]
        b = sum(1 - SC[g["result"]] for g in o) / len(o) if o else None
        nb = len(o)
    else:
        b = S.mean(map(exp, hit))
        nb = None
    p = (s + b) / 2 if b is not None else s
    se = math.sqrt(p * (1 - p) * (1 / n + (1 / nb if nb else 0))) if b is not None else 1
    return dict(n=n, score=s, base=b, z=(s - b) / se if b is not None and se else 0, hit=hit)


def pick(d, byg, L, kinds, n):
    """The costliest position from each game that shows the pattern, at most n."""
    c = []
    for g in L:
        x = [
            m
            for m in byg[g["game_id"]]
            if m["kind"] in kinds
            and (d.id != "win-under-a-minute" or m["clock_left"] < 2 * LOW)
            and (d.phase != "middlegame" or m["phase"] == "middlegame")
        ]
        if x:
            c.append(max(x, key=lambda m: (m["kind"] == "conversion", m["win_prob_loss"])))
    c.sort(key=lambda m: -m["win_prob_loss"])
    return c[:n]


def week(d):
    x = D.date.fromisoformat(d)
    return (x - D.timedelta(days=x.weekday())).isoformat()


def export(table, games, evals, moments, out, since):
    ALL = [g for g in pickle.load(open(table, "rb")) if g["time_class"] == "blitz"]
    NEW = [g for g in ALL if g["date"] >= since]
    OLD = [g for g in ALL if g["date"] < since]
    M = [json.loads(l) for l in open(moments)]
    byg = C.defaultdict(list)
    for m in M:
        m["structure"] = structure(chess.Board(m["fen"]))
        m["pattern_ids"] = []
        byg[m["game_id"]].append(m)
    pats, prog = [], []
    for d in GAME:
        a, o = measure(NEW, d), measure(OLD, d) if OLD else None
        if not a or a["base"] is None:
            continue
        bad = [g for g in a["hit"] if g["result"] != "win"]
        good = [g for g in a["hit"] if g["result"] == "win"]

        ex, ok = pick(d, byg, bad, ("error", "conversion"), 12), pick(d, byg, good, ("strength", "quiet"), 4)
        for m in M:
            if m["game_id"] in {g["game_id"] for g in a["hit"]} and m["position_id"] in {
                x["position_id"] for x in ex + ok
            }:
                m["pattern_ids"].append(d.id)
        same = bool(o) and abs(o["z"]) >= 1 and (o["z"] > 0) == (a["z"] > 0)
        strong = a["n"] >= 30 and abs(a["z"]) >= 2 and (not o or same)
        pats.append(
            dict(
                pattern_id=d.id,
                title=d.title,
                one_sentence=d.sentence,
                phase=d.phase,
                kind=("weakness" if a["z"] < 0 else "strength") if strong else "neutral",
                openings=list(d.openings),
                structures=list(d.structures),
                unit="game",
                n_games=a["n"],
                n_opportunities=a["n"],
                n_misses=len(bad),
                score=round(a["score"], 3),
                baseline=round(a["base"], 3),
                baseline_is="opponents in the same situation"
                if d.baseline == "opponents"
                else "score expected from ratings",
                older_games=o
                and dict(n=o["n"], score=round(o["score"], 3), baseline=o["base"] and round(o["base"], 3)),
                by_period={
                    p: dict(n=len(x), score=round(S.mean(SC[g["result"]] for g in x), 3))
                    for p in ("break", "term")
                    if (x := [g for g in a["hit"] if period(g["date"]) == p])
                },
                confidence="strong" if strong else "tentative",
                confidence_reason=f"z={a['z']:.1f} in games since {since}"
                + (f", z={o['z']:.1f} in {o['n']} older games" if o else ""),
                example_position_ids=[m["position_id"] for m in ex],
                counterexample_position_ids=[m["position_id"] for m in ok],
                all_game_ids=[g["game_id"] for g in a["hit"]],
            )
        )
        W = C.defaultdict(list)
        [W[week(g["date"])].append(g) for g in ALL if d.test(g, True)]
        prog += [
            dict(
                pattern_id=d.id,
                week=w,
                period=period(w),
                n_opportunities=len(L),
                n_misses=sum(g["result"] != "win" for g in L),
                score=round(S.mean(SC[g["result"]] for g in L), 3),
            )
            for w, L in sorted(W.items())
        ]
    out = Path(out)
    (out / "patterns.json").write_text(json.dumps(pats, indent=1))
    (out / "progress.json").write_text(json.dumps(prog))
    (out / "moments.jsonl").write_text("".join(json.dumps(m) + "\n" for m in M))
    ev = dict(sqlite3.connect(evals).execute("select game_id, rows from evals"))
    T = {g["game_id"]: g for g in ALL}
    with open(out / "games.jsonl", "w") as f:
        for l in open(games):
            g = json.loads(l)
            t = T.get(g["game_id"])
            if not t:
                continue
            sg = 1 if g["color"] == "white" else -1
            ph = [r["phase"] for r in t["m"] if r["me"]]
            f.write(
                json.dumps(
                    dict(
                        game_id=g["game_id"],
                        url=g["url"],
                        date_utc=g["date"],
                        time_class=g["time_class"],
                        time_control=g["tc"],
                        rated=g["rated"],
                        color=g["color"],
                        my_rating=g["my"],
                        opp_rating=g["opp"],
                        result=g["result"],
                        termination=g["how"],
                        eco=g["eco"],
                        opening_name=g["opening"],
                        opening_family=" ".join(g["opening"].split()[:2]),
                        structure=main_structure(t),
                        period=period(g["date"]),
                        pgn=g["pgn"],
                        evals=[sg * e[0] for e in json.loads(ev[g["game_id"]])],
                        clocks=g["clk"],
                        phase_moves={p: ph.count(p) for p in ("opening", "middlegame", "endgame")},
                        best_adv=round(max(r["w0"] for r in t["m"] if r["me"]), 1),
                    )
                )
                + "\n"
            )
    for p in pats:
        print(
            p["pattern_id"],
            p["n_games"],
            p["score"],
            p["baseline"],
            p["older_games"],
            p["confidence"],
            p["confidence_reason"],
            len(p["example_position_ids"]),
            len(p["counterexample_position_ids"]),
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ("table", "games", "evals", "moments", "out"):
        p.add_argument(name)
    p.add_argument(
        "--since", required=True, help="recent games start here; older ones check whether a pattern lasts"
    )
    export(**vars(p.parse_args()))
