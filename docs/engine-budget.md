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

- **First look: 100,000.** Enough to spot anything suspicious.
- **Second look: 400,000.** A move counts as a mistake only after both the position before it and
  the one after it have had this search. Going to 800,000 nearly doubled the wait for 0.6 points.

A mistake the first look misses isn't looked at again. A verdict close to a threshold (5, 10 or 15
points) can also fall on the wrong side of it. That matters little for patterns across many games,
but any single "inaccuracy" is a soft call.

To change these, edit `src/lib/analysis/analyze.ts` and raise `ANALYSIS_VERSION`, which makes Luft
analyze stored games again.
