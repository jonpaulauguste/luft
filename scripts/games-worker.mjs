// Pulls strong, slow, standard games out of one month of Lichess broadcasts.
import { readFileSync } from 'node:fs';
import { parentPort } from 'node:worker_threads';
import { zstdDecompressSync } from 'node:zlib';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';

const MIN_ELO = 2400;
const FAST = /blitz|bullet|titled tuesday|armageddon|freestyle|960|fischer random|chess9lx/i;

/** Estimated seconds per player over 40 moves, or null if the header is unusable. */
function estimatedSeconds(control) {
  const match = /^(?:\d+\/)?(\d+)m?(?:\+(\d+))?/.exec(control ?? '');
  if (!match) return null;
  // Broadcasts use both "90+30" (minutes) and "5400+30" (seconds).
  const base = Number(match[1]);
  return (base < 300 ? base * 60 : base) + 40 * Number(match[2] ?? 0);
}

/** Tenths of a pawn from White's side, with mates as 99. Null where the archive has none. */
function readEval(comment) {
  const match = /\[%eval (#?)(-?[\d.]+)/.exec(comment);
  if (!match) return null;
  const value = Number(match[2]);
  if (match[1]) return value < 0 ? -99 : 99;
  return Math.max(-98, Math.min(98, Math.round(value * 10)));
}

function readGame(headers, movetext) {
  const [white, black] = [Number(headers.WhiteElo), Number(headers.BlackElo)];
  if (!(Math.min(white, black) >= MIN_ELO)) return null;
  const result = { '1-0': 'w', '0-1': 'b', '1/2-1/2': 'd' }[headers.Result];
  if (!result || headers.FEN) return null;
  if (headers.Variant && headers.Variant !== 'Standard') return null;
  const names = `${headers.Event} ${headers.BroadcastName} ${headers.TimeControl}`;
  const seconds = estimatedSeconds(headers.TimeControl);
  if (FAST.test(names) || (seconds !== null && seconds < 600)) return null;

  const position = Chess.default();
  const moves = [];
  const evals = [];
  const tokens = movetext.replace(/\([^)]*\)/g, ' ').match(/\{[^}]*\}|[^\s{]+/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith('{')) {
      const value = readEval(token);
      if (value !== null && moves.length) evals[moves.length - 1] = value;
      continue;
    }
    const san = token.replace(/^\d+\.+/, '').replace(/[?!]+$/, '');
    if (!san || /^(\$\d+|1-0|0-1|1\/2-1\/2|\*)$/.test(san)) continue;
    const move = parseSan(position, san);
    if (!move) return null;
    position.play(move);
    moves.push(makeUci(move));
  }
  if (moves.length < 10) return null;
  const date = headers.Date ?? headers.UTCDate ?? '';
  return {
    white: headers.White,
    black: headers.Black,
    whiteId: Number(headers.WhiteFideId) || null,
    blackId: Number(headers.BlackFideId) || null,
    whiteElo: white,
    blackElo: black,
    elo: Math.round((white + black) / 2),
    year: Number((headers.UTCDate ?? date).slice(0, 4)) || null,
    date: /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? date : (headers.UTCDate ?? null),
    event: headers.BroadcastName ?? headers.Event,
    round: headers.Round ?? null,
    rapid: seconds !== null && seconds < 3600,
    eco: headers.ECO ?? null,
    opening: headers.Opening ?? null,
    result,
    moves: moves.join(' '),
    // Only useful if nearly every move has one.
    evals:
      evals.filter((v) => v !== undefined).length >= moves.length - 1
        ? Array.from(moves, (_, i) => evals[i] ?? evals[i - 1] ?? 0)
        : null,
  };
}

/** The archive is a run of independent zstd frames, each announced by its size. */
function* readChunks(buffer) {
  let offset = 0;
  while (offset < buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x184d2a50) throw new Error('Unexpected archive layout');
    const size = buffer.readUInt32LE(offset + 8);
    yield zstdDecompressSync(buffer.subarray(offset + 12, offset + 12 + size));
    offset += 12 + size;
  }
}

parentPort.on('message', (path) => {
  const games = [];
  let total = 0;
  let headers = {};
  let rest = Buffer.alloc(0);
  const readLine = (line) => {
    if (line.startsWith('[')) {
      const match = /^\[(\w+) "(.*)"\]/.exec(line);
      if (match) headers[match[1]] = match[2];
    } else if (line.trim()) {
      total++;
      const game = readGame(headers, line);
      if (game) games.push(game);
      headers = {};
    }
  };
  for (const chunk of readChunks(readFileSync(path))) {
    const data = Buffer.concat([rest, chunk]);
    const end = data.lastIndexOf(10) + 1;
    data.toString('utf8', 0, end).split('\n').forEach(readLine);
    rest = data.subarray(end);
  }
  readLine(rest.toString());
  parentPort.postMessage({ total, games });
});
