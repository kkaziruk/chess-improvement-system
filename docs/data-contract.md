# Data formats

The analysis tools write these files and the board reads the last one. Scores in centipawns or win probability (0 to 100) are from the player's side.

A `game_id` is the chess.com game id. A `position_id` is `<game_id>-<ply>`, where ply 1 is White's first move and the position is the one *before* that move. Both ids stay the same when the tools run again, because notes and practice history refer to them.

| File | One entry per | What it holds |
|---|---|---|
| `games.jsonl` | game | players' ratings, result, opening, main pawn structure, PGN, evaluation and clock for every half-move |
| `moments.jsonl` | position worth studying | FEN, the move played, the three best moves with lines, the refutation, clock, what the opponent threatens, short facts about the position |
| `patterns.json` | recurring situation | how often it arose, the score in it, the baseline it is compared with, confidence and the reason for it, example and counterexample positions |
| `progress.json` | pattern and week | opportunities, misses and score |
| `web/positions.json` | position on the board | FEN, best lines, threat, facts, structure, and the source game |

`moments.jsonl` has a `kind`: `error` (cost 10 points of win probability or more), `strength` (a hard decision handled well), `quiet` (several plans are fine) or `conversion` (a winning position that was not won).

Two rules keep progress measurable:

1. `n_opportunities` is always reported. Without it, fewer mistakes could just mean fewer chances to make them.
2. A pattern's definition never changes once it has been used. A better definition gets a new id.
