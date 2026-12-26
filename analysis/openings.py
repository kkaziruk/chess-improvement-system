"""Per opening and colour: result against rating, evaluation and clock when the opening ends, structures, and opponents' choices."""

import collections as C
import json
import statistics as S

from patterns import period

SC = {"win": 1, "draw": 0.5, "loss": 0}


def exp(g):
    return 1 / (1 + 10 ** ((g["opp"] - g["my"]) / 400))


TREE = [
    ("black", "Ruy Lopez", "e4 e5 Nf3 Nc6 Bb5"),
    ("black", "Italian", "e4 e5 Nf3 Nc6 Bc4"),
    ("black", "Scotch / centre", "e4 e5 Nf3 Nc6 d4"),
    ("black", "Other 1.e4 e5", "e4 e5"),
    ("black", "Caro-Kann Advance", "e4 c6 d4 d5 e5"),
    ("black", "Caro-Kann Exchange/Panov", "e4 c6 d4 d5 exd5"),
    ("black", "Other Caro-Kann", "e4 c6"),
    ("black", "French", "e4 e6"),
    ("black", "Sicilian", "e4 c5"),
    ("black", "Other v 1.e4", "e4"),
    ("black", "1.d4 d5", "d4 d5"),
    ("black", "1.d4 Nf6", "d4 Nf6"),
    ("black", "Other v 1.d4", "d4"),
    ("black", "Flank openings", ""),
    ("white", "1.e4 e5", "e4 e5"),
    ("white", "1.e4 Sicilian", "e4 c5"),
    ("white", "1.e4 Caro-Kann", "e4 c6"),
    ("white", "1.e4 French", "e4 e6"),
    ("white", "1.e4 other", "e4"),
    ("white", "1.d4 d5 2.c4", "d4 d5 c4"),
    ("white", "1.d4 d5 other", "d4 d5"),
    ("white", "1.d4 Nf6 2.c4", "d4 Nf6 c4"),
    ("white", "1.d4 Nf6 other", "d4 Nf6"),
    ("white", "1.d4 other", "d4"),
    ("white", "Other first moves", ""),
]


def family(g):
    f = g["first"]
    return next(n for c, n, p in TREE if c == g["color"] and f[: len(p.split())] == p.split())


def table(G):
    F = C.defaultdict(list)
    [F[g["color"], family(g)].append(g) for g in G]
    out = []
    for (col, fam), L in F.items():
        at = [r for g in L for r in g["m"] if r["me"] and r["ply"] in (23, 24)]
        mg = [r for g in L for r in g["m"] if r["me"] and r["phase"] == "middlegame"]
        op = [r for g in L for r in g["m"] if not r["me"] and r["phase"] == "middlegame"]
        st = C.Counter()
        [
            st.update([C.Counter(r["st"] for r in g["m"] if r["phase"] == "middlegame").most_common(1)[0][0]])
            for g in L
            if any(r["phase"] == "middlegame" for r in g["m"])
        ]
        n = len(L)
        s = S.mean(SC[g["result"]] for g in L)
        e = S.mean(map(exp, L))

        def rate(R):
            return sum(r["loss"] >= 10 for r in R) / len(R) if R else None

        out.append(
            dict(
                color=col,
                opening=fam,
                n_games=n,
                score=round(s, 3),
                expected=round(e, 3),
                z=round((s - e) / (0.23 / n) ** 0.5, 1),
                win_prob_move_12=round(S.mean(r["w0"] for r in at), 1) if at else None,
                clock_move_12=round(S.mean(r["left"] for r in at)) if at else None,
                middlegame_mistakes=rate(mg),
                opponent_middlegame_mistakes=rate(op),
                structures=dict(st.most_common(6)),
                opponent_lines=dict(C.Counter(" ".join(g["first"][:8]) for g in L).most_common(8)),
                by_period={
                    p: dict(n=len(x), score=round(S.mean(SC[g["result"]] for g in x), 3))
                    for p in ("break", "term")
                    if (x := [g for g in L if period(g["date"]) == p])
                },
                game_ids=[g["game_id"] for g in L],
            )
        )
    return sorted(out, key=lambda o: (o["color"], -o["n_games"]))


if __name__ == "__main__":
    import pickle
    import sys

    T = table(pickle.load(open(sys.argv[1], "rb")))
    json.dump(T, open(sys.argv[2], "w"), indent=1)
    for o in T:
        print(
            o["color"],
            o["opening"],
            o["n_games"],
            f"{o['score']:.0%} exp {o['expected']:.0%} z={o['z']}",
            "wp12",
            o["win_prob_move_12"],
            "clk",
            o["clock_move_12"],
            o["middlegame_mistakes"]
            and f"{o['middlegame_mistakes']:.1%}/{o['opponent_middlegame_mistakes'] or 0:.1%}",
        )
