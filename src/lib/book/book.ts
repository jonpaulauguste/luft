import { positionKey } from './key';

export interface BookMove {
  uci: string;
  white: number;
  draws: number;
  black: number;
  games: number;
  /** The strongest pairing that played it, e.g. "Carlsen–Caruana, 2024". */
  example: string;
}

export interface BookMeta {
  games: number;
  scanned: number;
  positions: number;
  from: number;
  to: number;
}

type Row = [uci: string, white: number, draws: number, black: number, example: string];
export interface BookFile {
  meta: BookMeta;
  positions: Record<string, Row[]>;
}

/** Moves played by masters, looked up by position so move order doesn't matter. */
export class MasterBook {
  #positions: Map<string, Row[]>;
  readonly meta: BookMeta;

  constructor(file: BookFile) {
    this.meta = file.meta;
    this.#positions = new Map(Object.entries(file.positions));
  }

  /** Master moves from a position, most played first. Empty when out of book. */
  moves(fen: string): BookMove[] {
    return (this.#positions.get(positionKey(fen)) ?? []).map(
      ([uci, white, draws, black, example]) => ({
        uci,
        white,
        draws,
        black,
        example,
        games: white + draws + black,
      }),
    );
  }
}

let loading: Promise<MasterBook> | undefined;

export function loadBook(): Promise<MasterBook> {
  loading ??= fetch('book/masters.json')
    .then(async (response) => {
      if (!response.ok) throw new Error('Master book unavailable');
      return new MasterBook((await response.json()) as BookFile);
    })
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
}
