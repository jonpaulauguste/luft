import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLesson } from '../scripts/lesson-source';
import { reportOn } from '../src/lib/analysis/insights';
import { replay } from '../src/lib/analysis/position';
import { nextCard, type Card } from '../src/lib/coach/training';
import { LESSONS, lessonsIn, type Lesson } from '../src/lib/theory/lessons';
import { findTheory } from '../src/lib/theory/follow';
import { chosenInstead, lineCard, nextLine, upTo } from '../src/lib/theory/practice';
import { planReview, subjectsFor, weakSpots } from '../src/lib/theory/review';
import { taughtIn, yourRecord } from '../src/lib/theory/yours';
import type { Game } from '../src/lib/types';
import { cp, makeGame, uciMoves } from './helpers';

const read = (id: string) => JSON.parse(readFileSync(`public/theory/${id}.json`, 'utf8')) as Lesson;
const baked = LESSONS.map(({ id }) => read(id));
const italian = read('italian');

describe('the lessons', () => {
  it('has every lesson that was written, and nothing else', () => {
    const files = (folder: string) =>
      readdirSync(folder)
        .map((file) => file.split('.')[0]!)
        .sort();
    expect(files('public/theory')).toEqual(LESSONS.map(({ id }) => id).sort());
    expect(files('theory')).toEqual(files('public/theory'));
  });

  it.each(baked)('$name plays legal moves with every note in place', (lesson) => {
    const source = parseLesson(lesson.id, readFileSync(`theory/${lesson.id}.md`, 'utf8'));
    const entry = LESSONS.find(({ id }) => id === lesson.id)!;
    const shown = new Set(lesson.lines.flatMap((line) => line.moves.map((move) => move.note)));
    for (const note of source.notes.values()) expect(shown).toContain(note);
    for (const [i, line] of lesson.lines.entries()) {
      const played = replay(line.moves.map((move) => move.uci));
      expect(played?.moves.map((move) => move.san)).toEqual(line.moves.map((move) => move.san));
      expect(line.moves.map((move) => move.uci)).toEqual(
        source.lines[i]!.moves.map((move) => move.uci),
      );
      expect(lessonsIn(played!.fens)).toContainEqual(entry);
      if (i === 0) expect(played!.fens[entry.path.length]).toBe(entry.fen);
      const theory = line.moves.slice(0, line.shared);
      if (!line.trap) for (const move of theory) expect(move.games).toBeGreaterThanOrEqual(5);
      expect(line.shared).toBe(source.lines[i]!.shared);
      // Past the shared theory, the lesson names the one game it follows.
      expect(line.model !== undefined).toBe(line.shared < line.moves.length);
      expect(line.moves.length).toBeLessThanOrEqual(50);
      // Backups refuse longer names.
      expect(lineCard(lesson.id, line.id, 'white').length).toBeLessThanOrEqual(60);
    }
    expect(lesson.lines[0]!.trap).toBe(false);
  });
});

describe('lines that follow one game', () => {
  const lesson = (line: string) =>
    parseLesson(
      'x',
      `# X\nside: white\ntagline: t\nwhite: w\nblack: b\nstructure: s\nstart: e4\n\n## A\n\n${line}`,
    ).lines[0]!;
  it('reads where the shared theory ends', () => {
    expect(lesson('e4 e5 | Nf3 {Attacks.} Nc6')).toMatchObject({ shared: 2 });
    expect(lesson('e4 e5')).toMatchObject({ shared: 2 });
  });
  it('allows only one game', () => {
    expect(() => lesson('e4 | e5 | Nf3')).toThrow('only one game');
  });
  it('doesn’t count the game’s moves as theory', () => {
    const line = italian.lines[0]!;
    const last = line.moves.length - 1;
    const taught = [...taughtIn(italian).values()].flatMap((moves) => [...moves.values()]);
    for (const { line: from, ply } of taught) expect(ply).toBeLessThan(from.shared);
    // So any other move there is for the engine to judge.
    expect(chosenInstead(line.moves[last]!, 'Ra2')).toBe(0);
  });
});

describe('practising a line', () => {
  const [slow, centre] = italian.lines;
  it('cuts lines to the depth you chose', () => {
    expect(upTo(slow!, 10)).toHaveLength(20);
    expect(upTo(slow!, 25)).toHaveLength(slow!.moves.length);
  });
  it('knows which other moves strong players often choose', () => {
    expect(chosenInstead(slow!.moves[0]!, 'd4')).toBeGreaterThan(0);
    expect(chosenInstead(slow!.moves[0]!, 'a4')).toBe(0);
    expect(chosenInstead({}, 'a4')).toBe(0);
  });
  describe('following your moves', () => {
    const load = (id: string) => Promise.resolve(read(id));
    const steps = (sans: string) => {
      const ucis = uciMoves(sans);
      return replay(ucis)!.moves.map(({ uci, san }) => ({ uci, san }));
    };
    const follow = async (id: string, sans: string, side: 'white' | 'black') => {
      const found = await findTheory(read(id), steps(sans), side, load);
      return found && [found.lesson.id, found.line.name, found.moves[steps(sans).length]!.san];
    };
    it('moves to a sibling line', async () => {
      const [id, name] = (await follow('italian', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4', 'white'))!;
      expect([id, name]).toEqual(['italian', centre!.name]);
    });
    it('moves to another opening for the same side', async () => {
      const [id, , next] = (await follow('kings-indian', 'd4 Nf6 c4 e6', 'black'))!;
      expect([id, next]).toEqual(['nimzo-indian', 'Nc3']);
    });
    it('recognises a position reached by other moves', async () => {
      const [id] = (await follow('italian', 'e4 e5 Bc4 Nc6 Nf3', 'white'))!;
      expect(id).toBe('italian');
    });
    it('says so when no lesson covers it', async () => {
      expect(await follow('kings-indian', 'd4 Nf6 c4 h6', 'black')).toBeNull();
      const offline = () => Promise.reject(new Error('offline'));
      const e6 = steps('d4 Nf6 c4 e6');
      expect(await findTheory(read('kings-indian'), e6, 'black', offline)).toBeNull();
    });
  });
  it('asks for due lines first, then new ones, and never a trap', () => {
    const cards = new Map<string, Card>();
    const next = (now: number, last?: string) =>
      nextLine(italian.lines, (line) => cards.get(line.id), now, last);
    expect(next(0)).toBe(slow);
    cards.set(slow!.id, nextCard(slow!.id, undefined, false, 0));
    expect(next(1, slow!.id)).toBe(centre);
    expect(next(11 * 60_000)).toBe(slow);
    for (const line of italian.lines) cards.set(line.id, nextCard(line.id, undefined, true, 0));
    expect(next(1).trap).toBe(false);
  });
});

describe('your games in a lesson', () => {
  const report = (sans: string, overrides: Partial<Game> = {}) => {
    const game = makeGame(sans, overrides);
    const positions = Array.from({ length: game.moves.length + 1 }, () => cp(0, ['a2a3']));
    return reportOn(game, { gameId: game.id, version: 1, positions })!;
  };
  it('finds a lesson by position, whatever the move order', () => {
    const fens = replay(uciMoves('Nf3 Nc6 e4 e5 Bc4 Bc5'))!.fens;
    expect(lessonsIn(fens).map(({ id }) => id)).toContain('italian');
    expect(lessonsIn(replay(uciMoves('a3 a6'))!.fens)).toEqual([]);
  });
  it('shows where you left the lines, but not where your opponent did', () => {
    const yourMove = report('e4 e5 Nf3 Nc6 Bc4 Bc5 a3 Nf6', { result: 'loss' });
    const theirMove = report('e4 e5 Nf3 Nc6 Bc4 h6 a3 Nf6');
    const { white, black, departures } = yourRecord(italian, [yourMove, yourMove, theirMove]);
    expect(white.games).toBe(3);
    expect(white.score).toBeCloseTo(33.3, 0);
    expect(black.games).toBe(0);
    expect(departures).toHaveLength(1);
    expect(departures[0]).toMatchObject({ played: 'a3', taught: { san: 'c3', ply: 6 } });
    expect(departures[0]!.games).toHaveLength(2);
  });

  describe('as weak spots', () => {
    const a3 = report('e4 e5 Nf3 Nc6 Bc4 Bc5 a3 Nf6');
    const h3 = report('e4 e5 Nf3 Nc6 Bc4 Bc5 h3 Nf6');
    // Castling isn't in every lesson, but strong players do it all the time.
    const castles = report('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6');
    it('joins different wrong moves in one position, and accepts any taught move', () => {
      const [spot, ...others] = weakSpots(italian, [a3, a3, h3], 'white');
      expect(others).toEqual([]);
      expect(spot!.games).toHaveLength(3);
      expect(spot!.played).toEqual([
        { san: 'a3', games: 2 },
        { san: 'h3', games: 1 },
      ]);
      expect(spot!.answers.map(({ san }) => san)).toContain('c3');
      expect(spot!.id.length).toBeLessThanOrEqual(60);
      expect(weakSpots(italian, [a3], 'black')).toEqual([]);
    });
    it('leaves out moves that strong players often choose', () => {
      expect(weakSpots(italian, [castles], 'white')).toEqual([]);
    });
    it('plans due lines first, then weak spots, then one new line', () => {
      const subjects = [{ lesson: italian, side: 'white' as const }];
      const due = lineCard('italian', italian.lines[1]!.id, 'white');
      const cards = new Map([[due, { id: due, streak: 1, due: 5 }]]);
      const plan = (now: number) =>
        planReview(subjects, [a3], cards, now).map((item) =>
          item.kind === 'line' ? item.line.id : item.spot.id,
        );
      const spot = weakSpots(italian, [a3], 'white')[0]!.id;
      const [first, second] = italian.lines.map((line) => line.id);
      expect(plan(10)).toEqual([second, spot, first]);
      expect(plan(0)).toEqual([spot, first]);
      cards.set(spot, { id: spot, streak: 1, due: 100 });
      expect(plan(10)).toEqual([second, first]);
    });
    it('sticks to your repertoire once you have one', () => {
      const cards = new Map([
        ['line:slav/x/black', { id: 'line:slav/x/black', streak: 1, due: 0 }],
      ]);
      expect(subjectsFor([], [a3], cards)).toEqual([
        { lesson: 'italian', side: 'white' },
        { lesson: 'slav', side: 'black' },
      ]);
      expect(subjectsFor(['najdorf/black', 'gone/white'], [a3], cards)).toEqual([
        { lesson: 'najdorf', side: 'black' },
      ]);
    });
  });
});
