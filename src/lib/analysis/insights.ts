import type { Analysis, Color, Game, TimeClass } from '../types';
import type { BookMove, MasterBook } from '../book/book';
import { judgeMoves, type JudgedMove } from './judge';
import { moveToSan, replay, type Replay } from './position';
import { inTimeTrouble, kindOf, phaseOf, type MistakeKind, type Phase } from './tags';

export interface Mistake {
  id: string;
  gameId: string;
  move: JudgedMove;
  phase: Phase;
  kind: MistakeKind;
  timeTrouble: boolean;
  /** You were at least 80% to win and dropped below 60%. */
  threwWin: boolean;
}

/** Everything the coach needs to know about one analysed game. */
export interface GameReport {
  game: Game;
  replay: Replay;
  moves: JudgedMove[];
  yours: Mistake[];
  theirs: Mistake[];
  /** Your win chance after both sides' first ten moves, or at the end if shorter. */
  afterOpening: number;
}

const AFTER_OPENING_PLY = 20;

export function reportOn(game: Game, analysis: Analysis): GameReport | null {
  const played = replay(game.moves);
  if (!played || analysis.positions.length !== played.fens.length) return null;
  const moves = judgeMoves(played.moves, analysis.positions);
  const mistakes = moves
    .filter((move) => move.severity)
    .map((move): Mistake => {
      const fenBefore = played.fens[move.ply]!;
      const [before, after] = [analysis.positions[move.ply]!, analysis.positions[move.ply + 1]!];
      return {
        id: `${game.id}:${move.ply}`,
        gameId: game.id,
        move,
        phase: phaseOf(fenBefore, move.number),
        kind: kindOf(move, fenBefore, before, after),
        timeTrouble: inTimeTrouble(game, move.ply),
        threwWin: move.before >= 80 && move.after < 60,
      };
    });
  const reference = moves[Math.min(AFTER_OPENING_PLY, moves.length) - 1]!;
  return {
    game,
    replay: played,
    moves,
    yours: mistakes.filter((mistake) => mistake.move.color === game.color),
    theirs: mistakes.filter((mistake) => mistake.move.color !== game.color),
    afterOpening: reference.color === game.color ? reference.after : 100 - reference.after,
  };
}

export type Theme =
  | 'lost-material'
  | 'missed-material'
  | 'missed-mate'
  | 'allowed-mate'
  | 'threw-win'
  | 'time-trouble'
  | 'endgame'
  | 'opening'
  | 'positional';

const THEMES: Record<Theme, (mistake: Mistake) => boolean> = {
  'lost-material': (m) => m.kind === 'lost-material',
  'missed-material': (m) => m.kind === 'missed-material',
  'missed-mate': (m) => m.kind === 'missed-mate',
  'allowed-mate': (m) => m.kind === 'allowed-mate',
  'threw-win': (m) => m.threwWin,
  'time-trouble': (m) => m.timeTrouble,
  endgame: (m) => m.phase === 'endgame',
  opening: (m) => m.phase === 'opening',
  positional: (m) => m.kind === 'positional' && m.phase === 'middlegame',
};

export interface Priority {
  theme: Theme;
  /** Win chance lost per game, in percentage points. */
  yourLoss: number;
  /** The same for the people you played, as a yardstick at your level. */
  theirLoss: number;
  mistakes: Mistake[];
  games: number;
}

/** Below this a pattern could easily be chance, so it isn't reported. */
export const MIN_MISTAKES = 5;
export const MIN_PATTERN_GAMES = 3;
/** Below this many games, results are labelled as an early read. */
export const EARLY_READ_GAMES = 20;

const totalLoss = (mistakes: Mistake[]) => mistakes.reduce((sum, m) => sum + m.move.loss, 0);

export function findPriorities(reports: GameReport[], limit = 3): Priority[] {
  const yours = reports.flatMap((report) => report.yours);
  const theirs = reports.flatMap((report) => report.theirs);
  const ranked = (Object.keys(THEMES) as Theme[])
    .map((theme) => {
      const mistakes = yours
        .filter(THEMES[theme])
        .sort((a, b) => b.move.loss - a.move.loss || a.id.localeCompare(b.id));
      return {
        theme,
        mistakes,
        games: new Set(mistakes.map((mistake) => mistake.gameId)).size,
        yourLoss: totalLoss(mistakes) / reports.length,
        theirLoss: totalLoss(theirs.filter(THEMES[theme])) / reports.length,
      };
    })
    .filter((p) => p.mistakes.length >= MIN_MISTAKES && p.games >= MIN_PATTERN_GAMES)
    .sort(
      (a, b) =>
        // "Positional" is whatever no specific theme explains, so it only fills a gap.
        Number(a.theme === 'positional') - Number(b.theme === 'positional') ||
        b.yourLoss - a.yourLoss,
    );

  // One mistake can fit several themes. Skip a theme that mostly repeats one already chosen.
  const chosen: Priority[] = [];
  for (const candidate of ranked) {
    const repeats = chosen.some((other) => {
      const ids = new Set(other.mistakes.map((mistake) => mistake.id));
      const shared = candidate.mistakes.filter((mistake) => ids.has(mistake.id)).length;
      return shared / candidate.mistakes.length > 0.6;
    });
    if (!repeats) chosen.push(candidate);
    if (chosen.length === limit) break;
  }
  return chosen;
}

export interface PhaseLoss {
  phase: Phase;
  yourLoss: number;
  theirLoss: number;
}

export function lossByPhase(reports: GameReport[]): PhaseLoss[] {
  const perGame = (mistakes: Mistake[], phase: Phase) =>
    totalLoss(mistakes.filter((m) => m.phase === phase)) / Math.max(1, reports.length);
  const yours = reports.flatMap((report) => report.yours);
  const theirs = reports.flatMap((report) => report.theirs);
  return (['opening', 'middlegame', 'endgame'] as const).map((phase) => ({
    phase,
    yourLoss: perGame(yours, phase),
    theirLoss: perGame(theirs, phase),
  }));
}

/** Change in win chance lost per game between the older and newer half of your games. */
export function trend(reports: GameReport[]): { older: number; newer: number } | null {
  if (reports.length < EARLY_READ_GAMES) return null;
  const sorted = [...reports].sort((a, b) => a.game.endTime - b.game.endTime);
  const half = Math.floor(sorted.length / 2);
  const average = (part: GameReport[]) =>
    part.reduce((sum, report) => sum + totalLoss(report.yours), 0) / part.length;
  return { older: average(sorted.slice(0, half)), newer: average(sorted.slice(half)) };
}

/** "Caro Kann Defense Exchange Variation" becomes "Caro Kann Defense". */
export function openingFamily(name: string): string {
  return /^.*?\b(Defense|Opening|Game|Gambit|Attack|System)\b/.exec(name)?.[0] ?? name;
}

export interface OpeningSummary {
  name: string;
  color: Color;
  games: number;
  /** Points scored out of 100, counting a draw as half. */
  score: number;
  /** Average win chance after ten moves. */
  afterOpening: number;
}

export function summarizeOpenings(reports: GameReport[]): OpeningSummary[] {
  const groups = Map.groupBy(reports, ({ game }) => `${game.color} ${openingFamily(game.opening)}`);
  return [...groups.values()]
    .map((group) => {
      const points = { win: 100, draw: 50, loss: 0 };
      const average = (value: (report: GameReport) => number) =>
        group.reduce((sum, report) => sum + value(report), 0) / group.length;
      return {
        name: openingFamily(group[0]!.game.opening),
        color: group[0]!.game.color,
        games: group.length,
        score: average((report) => points[report.game.result]),
        afterOpening: average((report) => report.afterOpening),
      };
    })
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
}

export interface Departure {
  fen: string;
  /** The moves that led here in the most recent such game, as text. */
  path: string;
  color: Color;
  played: string;
  playedUci: string;
  games: { id: string; ply: number }[];
  /** Average win chance the move gave away. */
  loss: number;
  masters: (BookMove & { san: string })[];
}

/** The places where you, not your opponent, first left master play. */
export function findDepartures(reports: GameReport[], book: MasterBook): Departure[] {
  const found = new Map<string, Departure>();
  for (const { game, replay: played, moves } of reports) {
    for (const move of moves) {
      const fen = played.fens[move.ply]!;
      const options = book.moves(fen);
      if (options.length === 0) break;
      if (options.some((option) => option.uci === move.uci)) continue;
      if (move.color !== game.color) break;
      const key = `${fen.split(' ', 4).join(' ')} ${move.uci}`;
      const known = found.get(key);
      if (known) {
        known.loss = (known.loss * known.games.length + move.loss) / (known.games.length + 1);
        known.games.push({ id: game.id, ply: move.ply });
      } else {
        found.set(key, {
          fen,
          path: moves
            .slice(0, move.ply)
            .map((m) => (m.color === 'white' ? `${m.number}. ${m.san}` : m.san))
            .join(' '),
          color: game.color,
          played: move.san,
          playedUci: move.uci,
          games: [{ id: game.id, ply: move.ply }],
          loss: move.loss,
          masters: options.slice(0, 3).map((o) => ({ ...o, san: moveToSan(fen, o.uci) ?? o.uci })),
        });
      }
      break;
    }
  }
  return [...found.values()].sort(
    (a, b) => b.loss * b.games.length - a.loss * a.games.length || b.games.length - a.games.length,
  );
}

export const TIME_CLASSES: TimeClass[] = ['rapid', 'blitz', 'bullet', 'daily'];
