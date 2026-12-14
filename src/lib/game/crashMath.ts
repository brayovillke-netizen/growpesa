import crypto from 'crypto';

export const CRASH_WAITING_MS = 20000;   // 20s to place bets
export const CRASH_CRASHED_MS = 4000;     // 4s cooldown before next round
export const CRASH_MIN_BET = 10;
export const CRASH_HOUSE_EDGE = 0.01;     // 1%
export const CRASH_MAX_MS = 40000;        // hard cap on flight duration

export function generateServerSeed(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

/**
 * Deterministic crash point from serverSeed.
 * Same seed always produces same crash point — provably fair.
 */
export function computeCrashPointFromSeed(serverSeed: string): number {
  const hash = sha256Hex(serverSeed);
  // Take first 8 hex chars (32 bits) → map to [0, 1)
  const int = parseInt(hash.slice(0, 8), 16);
  const R = int / 0xffffffff; // [0, 1]

  // 1% instant crash at 1.00
  if (R < CRASH_HOUSE_EDGE) return 1.0;

  // Standard crash formula
  const raw = (1 - CRASH_HOUSE_EDGE) / (1 - R);
  return Math.floor(raw * 100) / 100;
}

/**
 * Convert crash point to flight duration in ms.
 * Purely cosmetic — the server determines bust time from this formula.
 */
export function crashPointToDurationMs(crashPoint: number): number {
  if (crashPoint <= 1.0) return 0;
  // Exponential growth curve: elapsed = ln(crashPoint) / growthRate
  // Tuned so 2x ≈ 12s, 5x ≈ 25s, 10x ≈ 36s
  const growthRate = 0.065;
  const elapsedSec = Math.log(crashPoint) / growthRate;
  return Math.min(Math.round(elapsedSec * 1000), CRASH_MAX_MS);
}

/**
 * Current live multiplier given elapsed time.
 * Inverse of crashPointToDurationMs.
 */
export function elapsedMsToMultiplier(elapsedMs: number): number {
  if (elapsedMs <= 0) return 1.0;
  const growthRate = 0.065;
  const elapsedSec = elapsedMs / 1000;
  const mult = Math.exp(growthRate * elapsedSec);
  return Math.floor(mult * 100) / 100;
}