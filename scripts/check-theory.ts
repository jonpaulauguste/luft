// Has Stockfish look at every position in the lessons, and lists the taught moves that
// cost noticeable win chance, so a person can decide whether they belong.
import { moveToSan } from '../src/lib/analysis/position.ts';
import { readLessons, type SourceLine } from './lesson-source.ts';
import { chanceIn, DEEP_NODES, lookAll, NODES, NOTICEABLE, type Look } from './looks.ts';

const lessons = await readLessons();
const taught = lessons.flatMap((lesson) =>
  lesson.lines.flatMap((line) =>
    line.moves.map((move, ply) => ({ lesson, line, move, ply, white: ply % 2 === 0 })),
  ),
);
const loss = (looks: Map<string, Look>, { move, white }: (typeof taught)[number]) => {
  const [before, after] = [looks.get(move.fenBefore), looks.get(move.fen)];
  return before && after ? chanceIn(before, white) - chanceIn(after, white) : 0;
};

const quick = await lookAll(
  taught.flatMap(({ move }) => [move.fenBefore, move.fen]),
  NODES,
);
const suspects = taught.filter((entry) => loss(quick, entry) >= NOTICEABLE - 2);
const deep = await lookAll(
  suspects.flatMap(({ move }) => [move.fenBefore, move.fen]),
  DEEP_NODES,
);

console.log(`${quick.size} positions checked, ${deep.size} of them again in depth.\n`);
const seen = new Set<string>();
const traps = new Set<SourceLine>();
for (const entry of suspects) {
  const { lesson, line, move, ply, white } = entry;
  const cost = loss(deep, entry);
  if (cost < NOTICEABLE || seen.has(move.fen)) continue;
  seen.add(move.fen);
  if (line.trap) {
    traps.add(line);
    continue;
  }
  const best = moveToSan(move.fenBefore, deep.get(move.fenBefore)!.best);
  console.log(
    `${lesson.id}, ${line.name}: ` +
      `${Math.floor(ply / 2) + 1}${white ? '.' : '…'}${move.san} costs ${Math.round(cost)}, ${best} is better`,
  );
}
for (const { id, lines } of lessons) {
  for (const line of lines) {
    if (line.trap && !traps.has(line)) console.log(`${id}: nothing goes wrong in "${line.name}"`);
  }
}
console.log('\nWhere each line ends (pawns, from White’s side):');
for (const { id, lines } of lessons) {
  const ends = lines.map((line) => {
    const last = quick.get(line.moves.at(-1)!.fen);
    return `${line.id} ${last ? (last.cp / 100).toFixed(1) : 'mate'}`;
  });
  console.log(`${id}: ${ends.join(', ')}`);
}
