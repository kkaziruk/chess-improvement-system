# What it found in my games

I ran the analysis on 3,110 of my chess.com games. These are the totals. [The games themselves](https://kkaziruk.github.io/chess-improvement-system/#map) are on the site, without my opponents or our ratings.

![My score in nine situations, against the score to expect](findings.svg)

The nine patterns use my blitz games since June 2026, and my earlier blitz games as a check. A *score* counts a draw as half a point, so it is not the share of games won. The gray dot is what to compare it with: for winning positions, how my opponents did in the same situation; for everything else, the score our ratings predict.

## Two habits hold up

**I lose won games on the clock.** With a clearly winning position and less than a minute left, I score 55%. My opponents score 71% in the same spot. With a minute or more left the gap is gone: I score 75% and they score 73%. So the trouble is the clock, not the technique.

**I spend my time too early.** When I use at least 30 seconds more than my opponent on moves 11 to 25, I score 34% where the ratings predict 47%.

Both showed up in my earlier games too:

| | Since June 2026 | Earlier games |
|---|---|---|
| Winning, under a minute left | 55% v 71% (345 games) | 50% v 76% (201 games) |
| Slow on moves 11 to 25 | 34% v 47% (434 games) | 33% v 47% (288 games) |

They may well be one habit: time spent in the early middlegame is missing at the end.

## What I am not sure of

- **Ruy Lopez as Black** is the only one of 25 opening groups that is clearly below expectation: 25% over 63 games of all kinds, against 47%. With 25 groups tested and so few games, it is a place to look, not a conclusion.
- **The first game after a break** scores a little low, 43% against 47%.
- **Closed e4/e5 centres as Black** look bad, but there are only 39 games.

## What turned out to be nothing

- **Keeping the only d-pawn** looked like a strength. Measured from move 13 it disappears, so it is probably a result of playing well, not a cause.
- **The symmetrical d4/d5 structure** scored above expectation lately and below it before. That is what noise looks like.
- **The Caro-Kann** scores about what it should.

## How to read this

These are associations in one player's games. A hard position both eats time and loses games, so slow play does not have to be the cause. "Strong" means 30 or more recent games, a gap of at least two standard errors, and the same direction in the earlier games. The numbers are in [findings.json](findings.json), with the exact definition of every pattern, and `python docs/plot_findings.py` redraws the chart.
