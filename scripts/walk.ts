// Shows what strong players choose, for writing lessons.
//   node --experimental-strip-types scripts/walk.ts "e4 e5 Nf3 Nc6 Bc4" "d4 d5 c4"
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { moveToSan } from '../src/lib/analysis/position.ts';
import { gamesIn, loadPositions, popular } from './positions.ts';

const { positions } = await loadPositions();
for (const start of process.argv.slice(2)) {
  const position = Chess.default();
  const line: string[] = [];
  for (const san of start.split(' ').filter(Boolean)) {
    const move = parseSan(position, san);
    if (!move) throw new Error(`${san} isn't legal in ${start}`);
    position.play(move);
    line.push(san);
  }
  const forks: string[] = [];
  for (; line.length < 40;) {
    const fen = makeFen(position.toSetup());
    const options = popular(positions, fen);
    const total = options.reduce((sum, [, stats]) => sum + gamesIn(stats), 0);
    if (!options[0] || total < 8) break;
    const text = options
      .filter(([, stats]) => gamesIn(stats) / total >= 0.1)
      .slice(0, 5)
      .map(([uci, stats]) => `${moveToSan(fen, uci)} ${gamesIn(stats)}`);
    const mark = position.turn === 'white' ? '.' : '…';
    forks.push(`${position.fullmoves}${mark}${text.join('/')}`);
    line.push(makeSanAndPlay(position, parseUci(options[0][0])!));
  }
  console.log(`\n# ${start}\n${line.join(' ')}\n${forks.join(' ')}`);
}
