// Reads the lessons in theory/*.md. A line is written as moves with notes in {braces}.
// After a |, the line stops being shared theory and follows one real game.
import { readFile, readdir } from 'node:fs/promises';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { standardUci } from '../src/lib/analysis/position.ts';
import { positionKey } from '../src/lib/book/key.ts';
import type { Color } from '../src/lib/types.ts';

const FOLDER = new URL('../theory/', import.meta.url);

/** The order they're listed in. */
const LESSONS = [
  ...['italian', 'ruy-lopez', 'scotch', 'vienna', 'queens-gambit', 'london', 'catalan', 'english'],
  ...['najdorf', 'sveshnikov', 'dragon', 'french', 'caro-kann', 'scandinavian', 'petroff'],
  ...['slav', 'semi-slav', 'kings-indian', 'nimzo-indian', 'grunfeld'],
];

export interface SourceMove {
  fenBefore: string;
  fen: string;
  uci: string;
  san: string;
}
export interface SourceLine {
  id: string;
  name: string;
  trap: boolean;
  moves: SourceMove[];
  /** How many moves are shared theory. The rest follow one game. */
  shared: number;
}
export interface SourceLesson {
  id: string;
  name: string;
  side: Color;
  tagline: string;
  white: string;
  black: string;
  structure: string;
  /** Positions that mark the opening. The first is the one shown. */
  starts: string[];
  lines: SourceLine[];
  /** By position and move, so a note written once shows in every line that shares it. */
  notes: Map<string, string>;
}

export const moveKey = (move: SourceMove) => `${positionKey(move.fenBefore)}:${move.uci}`;
const curly = (text: string) => text.trim().replaceAll("'", '’');
const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}|[’']/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function readLine(text: string, where: string) {
  const position = Chess.default();
  const moves: SourceMove[] = [];
  const notes: [SourceMove, string][] = [];
  let shared: number | null = null;
  for (const [token] of text.matchAll(/\{[^}]*\}|[^\s{}]+/g)) {
    if (token === '|') {
      if (shared !== null) throw new Error(`${where}: only one game can follow`);
      shared = moves.length;
      continue;
    }
    if (token.startsWith('{')) {
      const last = moves.at(-1);
      if (!last) throw new Error(`${where}: a note comes before the first move`);
      notes.push([last, curly(token.slice(1, -1))]);
      continue;
    }
    const move = parseSan(position, token);
    if (!move) throw new Error(`${where}: ${token} isn't legal after ${moves.length} moves`);
    const fenBefore = makeFen(position.toSetup());
    const uci = standardUci(position, move);
    position.play(move);
    moves.push({ fenBefore, fen: makeFen(position.toSetup()), uci, san: token });
  }
  return { moves, notes, shared: shared ?? moves.length };
}

export function parseLesson(id: string, text: string): SourceLesson {
  const [head, ...sections] = text.split(/^## /m);
  const field = (name: string) => {
    const found = new RegExp(`^${name}: (.+)$`, 'm').exec(head!)?.[1];
    if (!found) throw new Error(`${id}: ${name} is missing`);
    return curly(found);
  };
  const side = field('side');
  if (side !== 'white' && side !== 'black') throw new Error(`${id}: ${side} isn't a side`);
  const notes = new Map<string, string>();
  const lines = sections.map((section): SourceLine => {
    const [title, ...rest] = section.split('\n');
    const trap = title!.startsWith('Trap: ');
    const read = readLine(rest.join(' '), `${id}, ${title}`);
    for (const [move, note] of read.notes) {
      const key = moveKey(move);
      if (notes.has(key)) throw new Error(`${id}, ${title}: ${move.san} already has a note`);
      notes.set(key, note);
    }
    const name = curly(title!.replace(/^Trap: /, ''));
    return {
      id: slug(title!),
      name: name[0]!.toUpperCase() + name.slice(1),
      trap,
      moves: read.moves,
      shared: read.shared,
    };
  });
  return {
    id,
    name: curly(/^# (.+)$/m.exec(head!)![1]!),
    side,
    tagline: field('tagline'),
    white: field('white'),
    black: field('black'),
    structure: field('structure'),
    starts: field('start')
      .split(' | ')
      .map((moves) => readLine(moves, id).moves.at(-1)!.fen),
    lines,
    notes,
  };
}

export async function readLessons(): Promise<SourceLesson[]> {
  const files = (await readdir(FOLDER)).map((file) => file.replace(/\.md$/, ''));
  const stray = files.filter((file) => !LESSONS.includes(file));
  if (stray.length) throw new Error(`Not listed in LESSONS: ${stray.join(', ')}`);
  return Promise.all(
    LESSONS.map(async (id) => parseLesson(id, await readFile(new URL(`${id}.md`, FOLDER), 'utf8'))),
  );
}
