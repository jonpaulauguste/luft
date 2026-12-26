# How long the engine thinks

Luft limits the engine by positions searched ("nodes"), not by time, so a slow laptop and a fast
one reach the same verdict. These figures come from `npm run bench`: 12 positions compared with a
4-million-node search, on a 4-core cloud machine.

| Nodes   | Time per position | Average error | Worst error |
| ------- | ----------------- | ------------- | ----------- |
| 25,000  | 33 ms             | 3.4           | 22.7        |
| 50,000  | 68 ms             | 3.1           | 20.9        |
| 100,000 | 131 ms            | 3.0           | 17.0        |
| 200,000 | 256 ms            | 2.3           | 14.0        |
| 400,000 | 525 ms            | 1.7           | 9.4         |
| 800,000 | 1,076 ms          | 1.1           | 5.8         |

Errors are in points of win chance.

Those searches each start from nothing. When Luft analyzes a game it searches the positions in order,
last to first, in runs of 16 that share the engine's memory. What it learned about one position then
helps with the next, so small searches do better than the table suggests.

Each game gets up to three looks:

- **First look: 25,000**, at every position. Enough to spot anything suspicious.
- **Second look: 75,000**, before and after each move that seems to lose 3 points or more.
- **Third look: 250,000**, only for moves within 2 points of the line where a mistake (10) or a
  blunder (15) begins.

## What the third look bought

The first version gave every position 100,000 and every suspicious one 400,000. Both ways were compared
with a 1.5-million-node search of 10 games that Stockfish played against itself at strengths from 1350
to 2100: 871 positions with 80 mistakes or blunders.

| Budgets                 | Nodes per game | Mistakes found | Found ones that are real | Average error in points lost |
| ----------------------- | -------------- | -------------- | ------------------------ | ---------------------------- |
| 100,000, 400,000        | 17.3 million   | 86%            | 91%                      | 2.1                          |
| 25,000, 75,000, 250,000 | 7.1 million    | 85%            | 91%                      | 3.3                          |

The mistakes found are as good, in less than half the time: three of these games went from 12.0 to 5.4
seconds each on three engines. The price is that the points lost on a single move are less exact. With
80 mistakes, a difference of a few percent is chance.

A mistake the first look misses isn't looked at again, and a verdict close to a threshold can still fall
on the wrong side of it. That matters little for patterns across many games, but any single
"inaccuracy" is a soft call.

To change these, edit `src/lib/analysis/analyze.ts`. Raise `ANALYSIS_VERSION` if stored games should be
analyzed again. It wasn't raised for the change above, because the older results are at least as good.
