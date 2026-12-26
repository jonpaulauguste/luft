# Luft

A personal chess coach that learns from your own games. In chess, _luft_ (German for "air") is the
square you open so your king can breathe.

Enter your chess.com username and Luft will:

- **Coach**: find the mistakes that cost you the most win chance per game, compared with your
  opponents in the same games.
- **Games**: walk you through each game, with the better move at every mistake. Play your own moves
  from any position, with an evaluation bar and the engine's three best lines alongside.
- **Openings**: teach you 20 popular openings in 125 lines, up to 25 moves deep. Learn a line with
  the idea behind its key moves, play it from memory with a board that answers any good move, then
  play on from there against Stockfish at a strength you choose. Mark the
  openings you play as your repertoire.
- **Masters**: replay tournament games by 12 of the world's best players, and try your own moves.
- **Train**: turn your mistakes into exercises that come back after longer and longer breaks. A
  second tab reviews your openings: lines that are due, then positions where you left a lesson in your
  own games, then something new. **Free play** takes any opening, with either colour: Luft names
  it, answers the way strong players do, then hands over to Stockfish at a strength you choose.
  **Play or stop** shows you a move you were about to make in one of your games, good or bad, and asks
  whether to play it. It trains the check before every move, and Coach suggests it when you make
  mistakes quickly with time to spare.

After a line or a practice game, **Where you went wrong** lists every move where your win chance
jumped, with what was better. The arrow keys step through the moves.

**Your progress**, opened from Coach, charts your rating, what you give away per game, and how each
opening is going.

Choose which speeds count (rapid, blitz, bullet, daily) at the top of any page. The choice applies
everywhere, and the speeds you pick are analyzed first.

Everything is stored in your browser, and your username goes to chess.com's public API. Signing in is
optional: it keeps your devices in step through a private Supabase database.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm ci
npm run build
npm run preview
```

Then open <http://localhost:4173>. For development, use `npm run dev`.

The first 100 games take a while to analyze: about 10 minutes on a 4-core machine. You can use the
app meanwhile, and closing it loses at most the two games in progress.

After your first visit Luft also opens without a connection. `public/sw.js` keeps its files on your
device.

## How it works

| Folder             | What it does                                                            |
| ------------------ | ----------------------------------------------------------------------- |
| `src/lib/chesscom` | Reads and checks games from chess.com                                   |
| `src/lib/engine`   | Runs Stockfish: several workers for analysis, one for the live bar      |
| `src/lib/analysis` | Judges moves and finds patterns. Plain functions with no browser needed |
| `src/lib/theory`   | Opening lessons, practice, and matching them to your games              |
| `src/lib/masters`  | Grandmaster games and their filters                                     |
| `src/lib/sync`     | Exchanges changes with the sync server. Loaded only when used           |
| `src/lib/coach`    | Puts findings into words. `MoveCoach` is where AI could plug in later   |
| `src/lib/db`       | Browser storage and backups                                             |
| `src/lib/state`    | App state and the analysis queue                                        |
| `server`, `api`    | Forward two chess.com endpoints, locally and on Vercel                  |
| `theory`           | The lessons as written, one file per opening                            |
| `supabase`         | The sync database's table and access rules                              |
| `scripts`          | Build the game and lesson data, copy the engine, measure its speed      |

Mistakes are measured in _win chance lost_, using the curve Lichess fitted to real games: 5 points
is an inaccuracy, 10 a mistake and 15 a blunder. [docs/engine-budget.md](docs/engine-budget.md)
explains how deeply positions are searched and how far to trust the result.

### Lessons and master games

Both come from tournament games between players rated 2400 or higher, 2019 to 2026. Computer matches
and online events are filtered out, as are blitz and bullet where they can be recognized.

Lessons are written in `theory/*.md`: moves, with explanations in `{braces}`. `npm run theory` turns
them into `public/theory`, adding how often each move was chosen, and refuses a move that fewer than
five games contain. A `|` marks where that shared theory ends. From there a line follows one strong
game, which the lesson names, and the build fails if no real game matches it.
`scripts/find-model-games.ts` suggests such games. `npm run theory:check` has Stockfish look for moves
that lose too much. The explanations were written for Luft, not by grandmasters.

## Checks

```bash
npm run lint && npm run check && npm test && npm run e2e
```

## Hosting it

Vercel builds every push: `main` goes to the main address, other branches get a preview that needs the
owner's login. `api/chesscom.ts` is the hosted version of the chess.com relay. Vercel's cache keeps its
answers, for a day once a month is over and for a minute before that. A firewall rule on
`/api/chesscom` limits how often one visitor can ask.

Anyone who can open a hosted copy must also be able to get its source code, under the licence below. If
you host a changed copy, point `src/lib/site.ts` to your own code and check that the privacy page
(`src/routes/Privacy.svelte`) still tells the truth.

### Sync

`.env` holds the Supabase address and its publishable key, which are public by design. The rules in
`supabase/migrations` do the protecting: you can only reach your own records, and once one account is
confirmed the database refuses any other. To use your own project, run the migrations there, oldest
first, and change `.env`. Turn off **Allow new users to sign up** in Supabase's sign-in settings once you
have your account, and Luft tells visitors that accounts are closed. In Supabase, set **Authentication → URL Configuration → Site URL** to the address of your copy,
so links in emails lead back to it.

Changes are saved on the device first and sent afterwards. If two devices changed the same thing, the
newer change wins.

## Licence and credits

Luft is free software under the [GNU GPL, version 3 or later](LICENSE). It isn't affiliated with
chess.com.

- Engine: [Stockfish](https://stockfishchess.org) through
  [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- Board and rules: [chessground](https://github.com/lichess-org/chessground) and
  [chessops](https://github.com/niklasf/chessops), GPL-3.0-or-later
- Master games: [Lichess broadcast archive](https://database.lichess.org/#broadcasts),
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `public/masters`,
  `public/theory` and `public/book.json` are derived from it and shared under the same licence.
- Opening names: [chess-openings](https://github.com/lichess-org/chess-openings), public domain
