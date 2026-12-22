// Finds a strong, sound game to carry each lesson line on to move 25.
//   node --experimental-strip-types scripts/find-model-games.ts [--write] [lesson ...]
// With --write, the moves are added to theory/*.md after a |, ready for notes. It relies on
// the evaluations saved in the archive, so run `npm run theory:check` afterwards.
import { readFile, writeFile } from 'node:fs/promises';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { positionKey } from '../src/lib/book/key.ts';
import { readLessons } from './lesson-source.ts';
import { chanceIn } from './looks.ts';
import { strongGames } from './positions.ts';

const PLIES = 50;
/** The most win chance a move may cost, in points, and how lopsided the end may be. */
const SOUND = 6;
/** The fewest half-moves worth adding. */
const SHORTEST = 4;
const LEVEL = [22, 78] as const;

const write = process.argv.includes('--write');
const only = process.argv.slice(2).filter((word) => !word.startsWith('--'));
const lessons = (await readLessons()).filter(({ id }) => !only.length || only.includes(id));
interface Candidate {
  elo: number;
  title: string;
  sans: string[];
  /** How many moves come before the first poor one. -1 if there isn't one. */
  sound: number;
  end: number;
}
const wanted = lessons.flatMap((lesson) =>
  lesson.lines
    .filter((line) => !line.trap && line.shared === line.moves.length && line.shared < PLIES)
    .map((line) => ({ lesson, line, games: [] as Candidate[] })),
);
const byKey = Map.groupBy(wanted, ({ line }) => positionKey(line.moves.at(-1)!.fen));
const earliest = Math.min(...wanted.map(({ line }) => line.moves.length)) - 2;

for await (const { game, moves, title } of strongGames()) {
  const { evals } = game;
  if (moves.length < PLIES || !evals || evals.length < PLIES) continue;
  // In tenths of a pawn after each move, from White's side.
  const chances = evals
    .slice(0, PLIES)
    .map((value) => chanceIn({ cp: value * 10, best: '' }, true));
  const position = Chess.default();
  for (const [i, text] of moves.slice(0, PLIES).entries()) {
    position.play(parseUci(text)!);
    if (i < earliest) continue;
    for (const { line, games } of byKey.get(positionKey(makeFen(position.toSetup()))) ?? []) {
      const tail = position.clone();
      const next = moves.slice(i + 1, i + 1 + PLIES - line.moves.length);
      if (next.length < PLIES - line.moves.length) continue;
      const sans = next.map((uci) => makeSanAndPlay(tail, parseUci(uci)!));
      const costs = next.map((_, n) => {
        const change = chances[i + n]! - chances[i + n + 1]!;
        return (i + n) % 2 === 1 ? change : -change;
      });
      // A decisive game shows what the plan leads to.
      games.push({
        elo: game.elo + (game.result === 'd' ? 0 : 40),
        title,
        sans,
        sound: costs.findIndex((cost) => cost > SOUND),
        end: chances[i + next.length]!,
      });
    }
  }
}
for (const { lesson, line, games } of wanted) {
  games.sort((a, b) => b.elo - a.elo);
  const whole = games.find(({ sound, end }) => sound < 0 && end >= LEVEL[0] && end <= LEVEL[1]);
  const best = whole ?? games.toSorted((a, b) => b.sound - a.sound)[0];
  const name = `${lesson.id}/${line.id}`;
  if (!best || (!whole && best.sound < SHORTEST)) {
    console.log(`${name}: NO GAME`);
    continue;
  }
  const sans = best.sans.slice(0, whole ? undefined : best.sound);
  // Don't stop halfway through a trade.
  while (sans.at(-1)?.includes('x')) sans.pop();
  const last = Math.ceil((line.moves.length + sans.length) / 2);
  console.log(`${name}: ${best.title}, to move ${last}`);
  if (!write) continue;
  const path = new URL(`../theory/${lesson.id}.md`, import.meta.url);
  const text = await readFile(path, 'utf8');
  const sections = text.split(/^(?=## )/m);
  const at = 1 + lesson.lines.indexOf(line);
  sections[at] =
    `${sections[at]!.trimEnd()} | ${sans.join(' ')}\n${at < sections.length - 1 ? '\n' : ''}`;
  await writeFile(path, sections.join(''));
}
