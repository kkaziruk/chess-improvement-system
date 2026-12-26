"""The definitions the statistics rest on, and one run of the whole pipeline on made-up archives."""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import chess
import chess.pgn
import pytest

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "analysis"))
from analyze import select  # noqa: E402
from build_games import add_gaps  # noqa: E402
from features import describe, phase, structure, wp  # noqa: E402
from openings import family  # noqa: E402
from patterns import GAME, measure, period  # noqa: E402
from screen import cells  # noqa: E402


def after(moves):
    b = chess.Board()
    for m in moves.split():
        b.push_san(m)
    return b


def test_win_probability_is_symmetric():
    assert wp(0) == 50
    assert wp(100) + wp(-100) == pytest.approx(100)
    assert wp(10000) < 100  # mate scores are capped, so one blunder cannot dominate an average


@pytest.mark.parametrize(
    "moves, name",
    [
        ("e4 e6 d4 d5 exd5 exd5", "Symmetrical d4/d5, open e-file"),
        ("e4 e6 d4 d5 e5", "Advance/French chain (white e-pawn on the 5th)"),
        ("e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6", "Closed e4/e5 centre"),
        ("e4 c5 Nf3 d6 d4 cxd4 Nxd4 e6", "Open Sicilian (white is the 1.e4 side)"),
        ("d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 e3", "Carlsbad (white has the minority side)"),
    ],
)
def test_structures(moves, name):
    assert structure(after(moves)) == name


def test_structure_is_the_same_with_colours_reversed():
    b = after("d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 e3")
    assert structure(b.mirror()) == "Carlsbad (black has the minority side)"


def test_describe():
    facts = describe(chess.Board("4k3/p7/8/3P4/8/8/P7/4K3 w - - 0 1"))
    assert "White passed pawns: d5" in facts
    assert "White isolated pawns: a2, d5" in facts


def test_phase():
    assert phase(chess.Board(), 1) == "opening"
    assert phase(chess.Board(), 30) == "middlegame"
    assert phase(chess.Board("4k3/8/8/8/8/8/R7/4K3 w - - 0 1"), 60) == "endgame"


def test_newest_games_are_analysed_first():
    rows = [
        json.dumps(dict(game_id=str(i), pgn="", ts=i, date=f"2026-01-0{i}", time_class=c))
        for i, c in ((1, "blitz"), (3, "blitz"), (2, "rapid"))
    ]
    assert [i for i, _ in select(rows)] == ["3", "2", "1"]
    assert [i for i, _ in select(rows, "blitz", limit=1)] == ["3"]
    assert [i for i, _ in select(rows, since="2026-01-02")] == ["3", "2"]


def test_openings_and_periods():
    assert family(dict(color="black", first="e4 e5 Nf3 Nc6 Bb5 a6".split())) == "Ruy Lopez"
    assert period("2026-07-01") == "break" and period("2026-10-01") == "term"


def test_a_new_sitting_starts_after_a_break():
    # each game lasts 100 seconds: White uses 60, Black 40
    games = [dict(ts=t, base=300, inc=0, clk=[270, 280, 240, 260]) for t in (1000, 1110, 4000)]
    add_gaps(games)
    assert [g["gap"] for g in games] == [None, 10, 2790]
    first = next(p for p in GAME if p.id == "first-game-back")
    assert [first.test(g, True) for g in games] == [False, False, True]


def test_a_pattern_is_measured_against_the_rating_expectation():
    caro = next(p for p in GAME if p.id == "caro-kann-black")
    game = dict(color="black", first=["e4", "c6"], my=1500, opp=1500)
    r = measure([dict(game, result="win")] * 40 + [dict(game, result="loss")] * 10, caro)
    assert (r["n"], r["score"], r["base"]) == (50, 0.8, 0.5)
    assert r["z"] > 3
    assert measure([dict(game, first=["d4", "d5"], result="win")], caro) is None


def test_screen_clusters_errors_by_game():
    """Twenty-five errors in one game are weaker evidence than one error in each of 25 games."""

    def game(i, errors):
        mine = [dict(me=True, loss=20 if k < errors else 0) for k in range(50)]
        return dict(game_id=str(i), m=mine + [dict(me=False, loss=0) for _ in range(50)])

    z = [
        cells([game(i, n(i)) for i in range(50)], {"all": lambda g, r: "x"})[0][6]
        for n in (lambda i: i % 2, lambda i: 25 * (i == 0))
    ]
    assert z[0] > 4 * z[1]


def archive(folder):
    """The classic games as if a player called 'me' had played them as 5-minute blitz."""
    games = []
    with open(ROOT / "positions" / "games.pgn") as f:
        while g := chess.pgn.read_game(f):
            clocks = {True: 300.0, False: 300.0}
            for n in g.mainline():
                clocks[not n.turn()] = max(1, clocks[not n.turn()] - 6)
                n.set_clock(clocks[not n.turn()])
            i, white = len(games), len(games) % 2 == 0
            won = g.headers["Result"] == "1-0"
            side = {
                c: dict(
                    username="me" if (c == "white") == white else "them",
                    rating=1500,
                    result="win" if (c == "white") == won else "timeout",
                )
                for c in ("white", "black")
            }
            games.append(
                dict(
                    rules="chess",
                    time_class="blitz",
                    time_control="300",
                    rated=True,
                    url=f"https://example.org/{i}",
                    end_time=1782000000 + i,
                    pgn=str(g),
                    **side,
                )
            )
    folder.mkdir()
    (folder / "2026-06.json").write_text(json.dumps(dict(games=games)))
    return len(games)


@pytest.mark.skipif(not (os.environ.get("STOCKFISH") or shutil.which("stockfish")), reason="needs Stockfish")
def test_the_pipeline_runs_end_to_end(tmp_path):
    n = archive(tmp_path / "raw")

    def run(script, *args):
        cmd = [sys.executable, ROOT / "analysis" / script, *args]
        r = subprocess.run(list(map(str, cmd)), cwd=tmp_path, capture_output=True, text=True)
        assert r.returncode == 0, r.stderr
        return r.stdout

    assert f"{n} games" in run("build_games.py", "me", "raw", "games.jsonl")
    run("analyze.py", "games.jsonl", "evals.db", "--nodes", 2000)
    assert run("analyze.py", "games.jsonl", "evals.db").startswith("0 to do")  # a second run resumes
    assert "phase" in run("screen.py", "games.jsonl", "evals.db", "table.pkl", "--min-moves", 20)
    run("moments.py", "games.jsonl", "evals.db", "moments.jsonl", "--nodes", 3000)
    (tmp_path / "out").mkdir()
    run(
        "patterns.py", "table.pkl", "games.jsonl", "evals.db", "moments.jsonl", "out", "--since", "2026-01-01"
    )
    run("openings.py", "table.pkl", "openings.json")
    assert "time losses" in run("timeloss.py", "table.pkl")
    moments = [json.loads(x) for x in open(tmp_path / "out" / "moments.jsonl")]
    assert moments
    pid = next(m["position_id"] for m in moments if m["ply"] > 2)
    run(
        "positions.py",
        "--depth",
        6,
        "own",
        "out/games.jsonl",
        "out/moments.jsonl",
        "board.json",
        "--ids",
        pid,
    )
    board = json.loads((tmp_path / "board.json").read_text())
    assert board[0]["id"] == pid and board[0]["source"]["kind"] == "own"
