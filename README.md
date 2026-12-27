![Chess improvement system: finds what costs me points, then trains it](docs/header.png)

# Chess Improvement System

This is my chess improvement system. It goes through my chess.com games, finds the habits that cost me points, and turns those moments into positions to train on. Then I explain my plan out loud, Stockfish tries to break it, and a coach asks me what I missed.

**[Open Lekochess](https://kkaziruk.github.io/lekochess/)**, the site that grew out of this, with films and lessons as well ([its code](https://github.com/kkaziruk/lekochess)). To look through my own games, [open the version in this repository](https://kkaziruk.github.io/chess-improvement-system/). Both run in your browser, with nothing to install.

An engine can tell you the best move in any position, and you can still make the same mistake for years. It never shows you the habit behind the move. Finding that habit takes thousands of games, a fair comparison, and care not to mistake chance for a pattern. Fixing it means catching the thought before the move is played.

![The coach asks what is wrong with the move, with the board set to that moment](docs/question.png)

## What it does

**It studies your games.** Give it a chess.com username and it downloads every game, checks every move with Stockfish, and looks for what keeps going wrong:

| Question | Tool |
|---|---|
| Where do I make more mistakes than my opponents: which phase, which piece, how much time left? | `screen.py` |
| Do I win my winning positions, and what happens when I'm short of time? | `patterns.py`, `timeloss.py` |
| Which openings score better or worse than my rating says they should? | `openings.py` |
| Which pawn structures suit me? | `screen.py`, `patterns.py` |
| Am I getting better, week by week? | `patterns.py` |

**It picks out the moments that matter.** Costly mistakes, hard decisions you got right, quiet positions with several good plans, and won games that slipped away. Any of them can go on the training board.

**It trains how you think.** You get a position with no hints. Say, type or play your plan, or draw it with arrows. Stockfish answers with the strongest replies, and the coach asks about the flaw before showing the answer.

**It lets you play the position out** against Stockfish, and tells you where it slipped.

**It remembers.** Every plan, note and lesson goes into a memory bank you can search, along with the thinking habits that keep coming up.

## The site in this repository

[This version](https://kkaziruk.github.io/chess-improvement-system/) puts all of it in one place, with 3,110 of my own games and every World Championship game from 1886 to 2024. Every position in both was checked with Stockfish.

[![The home page: three positions to work on, and what the analysis found](docs/home.png)](https://kkaziruk.github.io/chess-improvement-system/)

- **Openings**: an explorer of what I played from any position, how I scored and what the engine thinks, and a repertoire where you add your own moves, notes and arrows, or paste a PGN.
- **Practice**: the planning board, a position a day with one clear answer, and 40 winning positions I let slip. Take one over and beat Stockfish, on a clock that gets shorter each time you succeed.
- **Learn**: the 1,158 World Championship games, with famous moves, every match as a running score, and the wins the champions let slip.
- **Games**: my games as a map. Zoom in on an opening and it opens into variations and then single games. Search takes openings, results, months or moves ("caro-kann won", "e4 c6 d4 d5"). The highlights are my best moves and comebacks, picked by rule.
- **Progress**: the findings below, and a memory bank of your own plans and notes, which stays in your browser.

My games are published without the people I played, our ratings or the clock times.

## What it found in my games

I ran it on 3,110 of my own games. Two habits hold up, in recent games and in older ones:

- **I lose won games on the clock.** Clearly winning with under a minute left, I score 55%. My opponents score 71% in the same spot. With more time, there is no gap.
- **I spend my time too early.** When I use 30 seconds more than my opponent on moves 11 to 25, I score 34% where our ratings predict 47%.

[![My score in nine situations, against the score to expect](docs/findings.svg)](docs/findings.md)

[The full findings](docs/findings.md) also cover what stayed uncertain and what turned out to be noise. My ratings and my opponents are not in this repository.

## How a plan is tested

1. **Your words become moves.** "I play knight to c5, then push b4" is read as `Nc5 b4`. "If he plays Nd7" is read as a reply you expect. You can also play the moves on the board or draw arrows.
2. **The plan is stress-tested.** Your moves are played in order against the engine's best replies. If a later move fails, Stockfish may insert up to two preparing moves before the plan counts as broken, because "right idea, wrong moment" is a different mistake from "wrong idea".
3. **The coach asks first.** You get a question only for a flaw that matters: a move that costs about 12% or more in winning chances, a line that relies on a weak reply, a wrong verdict on who is better, a threat you missed, or a plan with no moves in it. Three questions at most, and the hints never name the move until your third try.
4. **You see the evidence.** Every claim comes with a line you can step through on the board.

![The plan tested against the strongest replies, next to the engine's choices and the master's move](docs/lines.png)

The board comes with ten positions from classic games by Rubinstein, Nimzowitsch, Capablanca, Botvinnik and others, so you can try it before analysing your own.

## Try the board

No build step. Any static file server works:

```sh
python -m http.server 8000 --directory web
```

Open http://localhost:8000. The engine runs in the browser and your work is saved there. Speech uses the browser's own recogniser, which in Chrome sends audio to Google; typing does not send anything.

The coach works from fixed rules over the engine's results.

## Analyse your own games

The tools in `analysis/` need Python 3.10+ and [Stockfish](https://stockfishchess.org/download/).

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

To rebuild the games library, put the tables from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) in `data/openings/`, then run `champions.py eval`, `champions.py check` and `champions.py write`. `publish_games.py` turns a private library of your own games into the stripped files in `web/mine/`.

`openings.py` and `timeloss.py` read the same table, for results by opening and for games lost on the clock.

How the analysis avoids fooling you:

- **Your opponents are the control group.** They played the same games on the same clock, so "I blunder in time trouble" only counts if you do it more than they do.
- **Errors are clustered by game.** Ten blunders in one bad game are not ten independent pieces of evidence.
- **Definitions are fixed before they are measured.** A pattern describes a situation. Whether it is a weakness is worked out from the games, and it is called strong only with 30 or more recent games, a gap of two standard errors, and the same direction in your older games if there are any.

Screening many patterns will still turn up some by chance, and an association is not a cause. The `data/` folder is ignored by git, because it holds your games and your opponents' names.

## Where things are

| | |
|---|---|
| `web/engine.js` | Stockfish in a worker, move parsing, the stress test |
| `web/coach.js` | which flaws get a question, how answers are graded, reading a plan from words |
| `web/prompts.js` | prompts for an optional language-model coach |
| `web/runtime.js` | saving, speech and other services the page can use |
| `web/index.html`, `home.js` | the landing page |
| `web/board.html`, `app.js` | the planning board and the memory bank |
| `web/index.html`, `shell.js` | the site: the bar, Home and the findings, with the pages below in frames |
| `web/games.html`, `library/` | the map, explorer and games pages, with the World Championship games |
| `web/mine/` | my own games, for the same pages |
| `analysis/champions.py` | evaluates the World Championship games and writes that data |
| `analysis/` | the game analysis tools; [data formats](docs/data-contract.md) |
| `docs/findings.md` | what the analysis found in my games |
| `positions/games.pgn` | the classic games; `StudyPly` marks the move to plan |
| `positions/world-championship.pgn` | every World Championship game, 1886 to 2024 |

## Tests

```sh
npm install && npx playwright install chromium
npm test                 # coaching rules, the stress test and the library's data
npm run test:browser     # the real page with the real engine
python -m pytest tests   # structures, statistics, and the whole pipeline on made-up archives
```

## Not done yet

- You choose which of your positions go on the board. It does not yet pick the next one from your weakest pattern.
- There is no evidence yet that training this way improves results.
- The board always promotes to a queen.
- Reading a plan from words only understands moves. Ideas such as "bring the knight to the outpost" need a move, on the board or in words.

## Licence

GPL-3.0-or-later, because the page ships [Stockfish.js](https://github.com/nmrugg/stockfish.js) 19 (GPLv3). Chess pieces by Colin M.L. Burnett (GPLv2+). Rules by [chess.js](https://github.com/jhlywa/chess.js) 0.10.3 (BSD-2-Clause). The licence texts are in `web/vendor/`. Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0). The font is [Figtree](web/fonts/OFL-figtree.txt) (OFL), and the music is all CC0, [credited here](web/music/credits.txt).
