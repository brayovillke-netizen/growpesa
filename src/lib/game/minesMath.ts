export const MINES_GRID_SIZE = 25;
export const MINES_HOUSE_EDGE = 0.03;
export const MINES_ALLOWED_COUNTS = [1, 3, 5, 10] as const;
export const MINES_MIN_BET = 10;

export type MinesCountOption = (typeof MINES_ALLOWED_COUNTS)[number];

/**
 * Multiplier after revealing `revealedCount` safe tiles with `minesCount` mines.
 * Floors to 2 decimal places so the house never overpays by rounding.
 */
export function calculateMinesMultiplier(
  revealedCount: number,
  minesCount: number
): number {
  if (revealedCount <= 0) return 1;
  if (minesCount <= 0 || minesCount >= MINES_GRID_SIZE) return 1;

  let mult = 1 - MINES_HOUSE_EDGE;
  for (let i = 0; i < revealedCount; i++) {
    const numerator = MINES_GRID_SIZE - i;
    const denominator = MINES_GRID_SIZE - minesCount - i;
    if (denominator <= 0) return 1;
    mult *= numerator / denominator;
  }
  return Math.floor(mult * 100) / 100;
}

export function calculateMinesPayout(
  betAmount: number,
  revealedCount: number,
  minesCount: number
): { multiplier: number; payout: number } {
  const multiplier = calculateMinesMultiplier(revealedCount, minesCount);
  const payout = Math.round(betAmount * multiplier * 100) / 100;
  return { multiplier, payout };
}

/** Fisher-Yates shuffle using crypto-safe randomInt (Node 18+). */
export function generateMinePositions(minesCount: number): number[] {
  const arr = Array.from({ length: MINES_GRID_SIZE }, (_, i) => i);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const crypto = require('crypto') as typeof import('crypto');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, minesCount);
}