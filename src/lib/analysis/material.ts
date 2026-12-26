const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Pawns' worth of pieces White has more than Black. Negative when Black is ahead. */
export function materialLead(fen: string): number {
  let lead = 0;
  for (const letter of fen.split(' ')[0]!) {
    const piece = letter.toLowerCase();
    const value = VALUES[piece] ?? 0;
    lead += letter === piece ? -value : value;
  }
  return lead;
}
