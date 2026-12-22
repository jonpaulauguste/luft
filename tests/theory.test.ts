import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLesson } from '../scripts/lesson-source';
import { reportOn } from '../src/lib/analysis/insights';
import { replay } from '../src/lib/analysis/position';
import { nextCard, type Card } from '../src/lib/coach/training';
import { LESSONS, lessonsIn, type Lesson } from '../src/lib/theory/lessons';
import { judgeAnswer, lineCard, nextLine, upTo } from '../src/lib/theory/practice';
import { yourRecord } from '../src/lib/theory/yours';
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
      if (!line.trap) for (const move of line.moves) expect(move.games).toBeGreaterThanOrEqual(5);
      // Backups refuse longer names.
      expect(lineCard(lesson.id, line.id, 'white').length).toBeLessThanOrEqual(60);
    }
    expect(lesson.lines[0]!.trap).toBe(false);
  });
});

describe('practising a line', () => {
  const [slow, centre] = italian.lines;
  it('cuts lines to the depth you chose', () => {
    expect(upTo(slow!, 10)).toHaveLength(20);
    expect(upTo(slow!, 20)).toHaveLength(slow!.moves.length);
  });
  it('tells a miss from a good move that belongs elsewhere', () => {
    const judge = (ply: number, uci: string, san: string) =>
      judgeAnswer(italian.lines, slow!, ply, { uci, san });
    const fork = slow!.moves.findIndex((move) => move.san === 'd3');
    expect(judge(fork, 'd2d3', 'd3')).toEqual({ kind: 'right' });
    expect(judge(fork, 'd2d4', 'd4')).toEqual({ kind: 'other-line', name: centre!.name });
    expect(judge(0, 'd2d4', 'd4')).toMatchObject({ kind: 'playable' });
    expect(judge(0, 'a2a4', 'a4')).toEqual({ kind: 'wrong' });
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
});
