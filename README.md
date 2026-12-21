# Luft

A personal chess coach that learns from your own games. In chess, _luft_ (German for "air") is the
square you open so your king can breathe.

Enter your chess.com username and Luft will:

- **Coach**: find the mistakes that cost you the most win chance per game, compared with your
  opponents in the same games.
- **Games**: walk you through each game, with the better move at every mistake. Play your own moves
  from any position, with an evaluation bar and the engine's three best lines alongside.
- **Openings**: show where you leave master play, what masters choose there, and whether it matters.
- **Train**: turn your mistakes into exercises that come back after longer and longer breaks.

Choose which speeds count (rapid, blitz, bullet, daily) at the top of any page. The choice applies
everywhere, and the speeds you pick are analyzed first.

There's no account or password. Games and analysis are stored in your browser, and the only thing
sent anywhere is your username, to chess.com's public API.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
npm run build
npm run preview
```

Then open <http://localhost:4173>. For development, use `npm run dev`.

The first 100 games take a while to analyze: about 14 minutes on a 4-core machine. You can use the
app meanwhile, and closing it loses at most the game in progress.

## How it works

| Folder             | What it does                                                            |
| ------------------ | ----------------------------------------------------------------------- |
| `src/lib/chesscom` | Reads and checks games from chess.com                                   |
| `src/lib/engine`   | Runs Stockfish: several workers for analysis, one for the live bar      |
| `src/lib/analysis` | Judges moves and finds patterns. Plain functions with no browser needed |
| `src/lib/book`     | Looks up master moves by position                                       |
| `src/lib/coach`    | Puts findings into words. `MoveCoach` is where AI could plug in later   |
| `src/lib/db`       | Browser storage and backups                                             |
| `src/lib/state`    | App state, sync and the analysis queue                                  |
| `server`           | Forwards two chess.com endpoints from the local server                  |
| `scripts`          | Builds the master book, copies the engine, measures engine speed        |

Mistakes are measured in _win chance lost_, using the curve Lichess fitted to real games: 5 points
is an inaccuracy, 10 a mistake and 15 a blunder. [docs/engine-budget.md](docs/engine-budget.md)
explains how deeply positions are searched and how far to trust the result.

### Master book

`public/book/masters.json` covers the first 15 moves of 88,470 tournament games from 2019 to 2026
between players rated 2400 or higher. Computer
matches and online events are filtered out, as are blitz and bullet where they can be recognized.
To refresh it (about 1 GB of downloads the first time):

```bash
npm run book
```

Delete the newest file in `.cache/book` first if it was fetched before its month ended.

## Checks

```bash
npm run lint && npm run check && npm test && npm run e2e
```

## Hosting it

The build in `dist` is static, but games are fetched through `/api/chesscom`, because chess.com
turned some direct browser requests away in testing. `npm run preview` provides that route; another
host needs a small function doing what `server/chesscom-relay.ts` does. Anyone who can open a hosted
copy must also be able to get its source code, under the licence below.

## Licence and credits

Luft is free software under the [GNU GPL, version 3 or later](LICENSE). It isn't affiliated with
chess.com.

- Engine: [Stockfish](https://stockfishchess.org) through
  [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- Board and rules: [chessground](https://github.com/lichess-org/chessground) and
  [chessops](https://github.com/niklasf/chessops), GPL-3.0-or-later
- Master games: [Lichess broadcast archive](https://database.lichess.org/#broadcasts),
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `public/book/masters.json` is
  derived from it and shared under the same licence.
