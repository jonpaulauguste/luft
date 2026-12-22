import type { Theme } from '../analysis/insights';

export interface ThemeAdvice {
  title: string;
  /** What the mistakes have in common. */
  meaning: string;
  /** One habit to practise. */
  habit: string;
}

export const THEME_ADVICE: Record<Theme, ThemeAdvice> = {
  'lost-material': {
    title: 'Stop losing pieces',
    meaning: 'After these moves your opponent could win material by force.',
    habit:
      'Before you let go of a piece, look at every capture and check your opponent would have next.',
  },
  'missed-material': {
    title: 'Take what’s on offer',
    meaning: 'You could have won material here and played something else.',
    habit: 'After each opponent move, ask what it stopped protecting. Look at your captures first.',
  },
  'missed-mate': {
    title: 'Finish with mate',
    meaning: 'You had a forced checkmate and didn’t play it.',
    habit:
      'When their king is exposed, work through every check before you consider anything else.',
  },
  'allowed-mate': {
    title: 'Keep your king safe',
    meaning: 'These moves let your opponent force checkmate.',
    habit:
      'When enemy pieces gather near your king, find their most dangerous check before you move.',
  },
  'threw-win': {
    title: 'Hold on to won games',
    meaning: 'You were clearly winning and one move let it slip.',
    habit:
      'When you’re ahead, trade pieces and deal with threats first. You don’t need the best move.',
  },
  'time-trouble': {
    title: 'Save time for the end',
    meaning: 'You made these mistakes with less than a tenth of your time left.',
    habit: 'Play familiar opening moves quickly, and try to reach move 20 with half your time.',
  },
  endgame: {
    title: 'Sharpen your endgames',
    meaning: 'These went wrong after most of the pieces had come off.',
    habit: 'Bring your king into the game early, and count pawn races before you start one.',
  },
  opening: {
    title: 'Start on firmer ground',
    meaning: 'You lost ground within the first ten moves.',
    habit: 'Learn the openings you play on the Openings page, then play them from memory.',
  },
  positional: {
    title: 'Improve your quiet moves',
    meaning: 'No material was lost, but the position got clearly worse.',
    habit: 'With no captures or threats to consider, improve your least active piece.',
  },
};
