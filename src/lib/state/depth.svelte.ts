import { DEPTHS, type Depth } from '../theory/practice';

const KEY = 'luft-depth';

/** How many moves of an opening to study. */
class LessonDepth {
  #moves = $state<Depth>(
    DEPTHS.find((depth) => String(depth) === localStorage.getItem(KEY)) ?? DEPTHS[0],
  );
  get moves() {
    return this.#moves;
  }
  set moves(moves: Depth) {
    this.#moves = moves;
    localStorage.setItem(KEY, String(moves));
  }
}
export const lessonDepth = new LessonDepth();
