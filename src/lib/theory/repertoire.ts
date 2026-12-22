import type { Color } from '../types';

/** Whether an opening is one you've chosen to play with that colour. */
export interface Choice {
  /** The lesson and the colour, for example "italian/white". */
  id: string;
  /** False once removed. That has to be remembered, or another device would bring it back. */
  kept: boolean;
  /** Unix milliseconds. */
  changed: number;
}

export const choiceId = (lesson: string, side: Color) => `${lesson}/${side}`;
