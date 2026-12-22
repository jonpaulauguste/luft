import { positionKey } from './key';

export interface BookFile {
  /** How many games between strong players the counts come from. */
  games: number;
  /** By position: each move and how many games chose it, such as "e2e4 512 d2d4 430". */
  moves: Record<string, string>;
  /** What an opening is called, by the position that marks it. */
  names: Record<string, string>;
}

export interface BookMove {
  uci: string;
  games: number;
}

/** What strong players choose in the opening, and what the openings are called. */
export class Book {
  constructor(private readonly file: BookFile) {}

  /** Their moves in a position, most popular first. Empty past the end of theory. */
  movesIn(fen: string): BookMove[] {
    const words = this.file.moves[positionKey(fen)]?.split(' ') ?? [];
    return Array.from({ length: words.length / 2 }, (_, i) => ({
      uci: words[i * 2]!,
      games: Number(words[i * 2 + 1]),
    }));
  }

  /** One of their moves, chosen as often as they choose it. Null past the end of theory. */
  pick(fen: string, random: () => number = Math.random): string | null {
    const moves = this.movesIn(fen);
    let left = random() * moves.reduce((sum, { games }) => sum + games, 0);
    for (const { uci, games } of moves) {
      left -= games;
      if (left < 0) return uci;
    }
    return moves[0]?.uci ?? null;
  }

  /** The most specific name these positions have reached, from the start of the game. */
  nameOf(fens: string[]): string | null {
    for (const fen of fens.toReversed()) {
      const name = this.file.names[positionKey(fen)];
      if (name) return name;
    }
    return null;
  }
}

let loading: Promise<Book> | null = null;

/** Loaded the first time it's needed. */
export function loadBook(): Promise<Book> {
  loading ??= fetch('book.json')
    .then((response) => {
      if (!response.ok) throw new Error('Opening book unavailable');
      return response.json() as Promise<BookFile>;
    })
    .then((file) => new Book(file));
  loading.catch(() => (loading = null));
  return loading;
}
