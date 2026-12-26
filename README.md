![Middlegame planner. Chess training: state a plan, and Stockfish tests it](docs/header.png)

# Middlegame Planner

Puzzles tell you there is something to find. A real middlegame doesn't.

This is a chess training board for the part in between: you get a position with no hints, explain your plan in your own words, and commit to it. Stockfish then plays the strongest replies against *your* plan, and a coach asks about the flaw it found before showing you the answer.

![The coach asks what is wrong with the move, with the board set to that moment](docs/question.png)

## What happens when you commit

1. **Your words become moves.** "I play knight to c5, then push b4" is read as `Nc5 b4`. "If he plays Nd7" is read as a reply you expect. You can also play the moves on the board or draw arrows.
2. **The plan is stress-tested.** Your moves are played in order against the engine's best replies. If a later move fails, Stockfish may insert up to two preparing moves before the plan counts as broken, because "right idea, wrong moment" is a different mistake from "wrong idea".
3. **The coach asks first.** You get a question only for a flaw that matters: a move that costs about 12% or more in winning chances, a line that relies on a weak reply, a wrong verdict on who is better, a threat you missed, or a plan with no moves in it. Three questions at most, and the hints never name the move until your third try.
4. **You see the evidence.** Every claim comes with a line you can step through on the board.

Then you can play the position out against Stockfish, write your own lesson, and find it all again in the memory bank.

![The plan tested against the strongest replies, next to the engine's choices and the master's move](docs/lines.png)

The ten positions come from classic games between 1895 and 1938, by Rubinstein, Nimzowitsch, Capablanca, Botvinnik and others.

## Run it

No build step. Any static file server works:

```sh
python -m http.server 8000 --directory web
```

Open http://localhost:8000. The engine runs in the browser and your work is saved there. Speech uses the browser's own recogniser, which in Chrome sends audio to Google; typing does not send anything.

The coach works from fixed rules over the engine's results. When the page runs as a Claude artifact, a language model takes over the wording: it reads looser speech, writes the review and rates the thinking. It is given the engine's lines as facts, any move it mentions that is not in a checked line is labelled as unchecked, and its ratings are capped by what the engine found.

## Find your own patterns

`analysis/` turns a chess.com history into training positions. It needs Python 3.10+ and [Stockfish](https://stockfishchess.org/download/).

```sh
pip install -r requirements.txt
cd analysis
python fetch.py <username> ../data/raw                                   # download every month
python build_games.py <username> ../data/raw ../data/games.jsonl         # moves, clocks, ratings
python analyze.py ../data/games.jsonl ../data/evals.db --time-class blitz # evaluate every position; safe to stop and resume
python screen.py ../data/games.jsonl ../data/evals.db ../data/table.pkl  # where do you err more than your opponents?
python moments.py ../data/games.jsonl ../data/evals.db ../data/moments.jsonl
mkdir -p ../data/out
python patterns.py ../data/table.pkl ../data/games.jsonl ../data/evals.db ../data/moments.jsonl ../data/out --since 2026-01-01
python positions.py own ../data/out/games.jsonl ../data/out/moments.jsonl ../web/positions.json --ids <position ids>
```

`openings.py` and `timeloss.py` read the same table, for results by opening and for games lost on the clock.

How it avoids fooling you:

- **Your opponents are the control group.** They played the same games on the same clock, so "I blunder in time trouble" only counts if you do it more than they do.
- **Errors are clustered by game.** Ten blunders in one bad game are not ten independent pieces of evidence.
- **Definitions are fixed before they are measured.** A pattern describes a situation. Whether it is a weakness is worked out from the games, and it is called strong only with 30 or more recent games, a gap of two standard errors, and the same direction in your older games if there are any.

Screening many patterns will still turn up some by chance, and an association is not a cause. The `data/` folder is ignored by git, because it holds your games and your opponents' names.

## Where things are

| | |
|---|---|
| `web/engine.js` | Stockfish in a worker, move parsing, the stress test |
| `web/coach.js` | which flaws get a question, how answers are graded, reading a plan from words |
| `web/prompts.js` | everything said to a language model, when there is one |
| `web/runtime.js` | saving, speech and the model, inside or outside Claude |
| `web/app.js` | the board and the pages |
| `analysis/` | the game analysis tools; [data formats](docs/data-contract.md) |
| `positions/games.pgn` | the classic games; `StudyPly` marks the move to plan |

## Tests

```sh
npm install && npx playwright install chromium
npm test                 # coaching rules and the stress test
npm run test:browser     # the real page with the real engine
python -m pytest tests   # structures, statistics, and the whole pipeline on made-up archives
```

## Not done yet

- There is no evidence yet that training this way improves results.
- The board always promotes to a queen.
- Reading a plan from words without a language model only understands moves. Ideas such as "bring the knight to the outpost" need a move, on the board or in words.

## Licence

GPL-3.0-or-later, because the page ships [Stockfish.js](https://github.com/nmrugg/stockfish.js) 19 (GPLv3). Chess pieces by Colin M.L. Burnett (GPLv2+). Rules by [chess.js](https://github.com/jhlywa/chess.js) 0.10.3 (BSD-2-Clause). The licence texts are in `web/vendor/`.
