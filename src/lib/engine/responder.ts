import { replay } from '../analysis/position';
import { loadBook, type Book } from '../book/book';
import { Opponent } from './opponent';

/** Answers any move: as strong players do while there's theory, then with Stockfish. */
export class Responder {
  #opponent: Opponent | null = null;

  constructor(
    private readonly book: () => Promise<Book> = loadBook,
    private readonly start: (strength: number) => Opponent = (strength) => new Opponent(strength),
  ) {}

  /** The reply after these moves from the starting position. Ask for one at a time. */
  async reply(moves: string[], strength: number): Promise<string> {
    // Without the book, the engine plays from the first move.
    const book = await this.book().catch(() => null);
    const known = book?.pick(replay(moves)!.fens.at(-1)!);
    if (known) return known;
    const opponent = (this.#opponent ??= this.start(strength));
    opponent.strength = strength;
    try {
      return await opponent.reply(moves);
    } catch (error) {
      // The next question gets a new engine.
      opponent.stop();
      if (this.#opponent === opponent) this.#opponent = null;
      throw error;
    }
  }

  stop() {
    this.#opponent?.stop();
    this.#opponent = null;
  }
}
