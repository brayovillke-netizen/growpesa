import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  CRASH_WAITING_MS,
  CRASH_CRASHED_MS,
  generateServerSeed,
  sha256Hex,
  computeCrashPointFromSeed,
  crashPointToDurationMs,
} from '@/lib/game/crashMath';

export const runtime = 'nodejs';

/**
 * GET /api/game/crash/state
 * Returns the current round (creating the next if needed), plus the caller's bet if phone is provided.
 */
export async function GET(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { searchParams } = new URL(req.url);
    const phone = searchParams.get('phone')?.trim() || '';

    const now = Date.now();

    // 1. Find active round (WAITING or RUNNING)
    const { data: activeRound } = await supabase
      .from('crash_rounds')
      .select('*')
      .in('status', ['WAITING', 'RUNNING'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let currentRound = activeRound;

    // 2. If active round is WAITING and its window expired → promote to RUNNING
    if (currentRound && currentRound.status === 'WAITING') {
      const startMs = new Date(currentRound.start_at).getTime();
      if (now - startMs >= CRASH_WAITING_MS) {
        const durationMs = crashPointToDurationMs(Number(currentRound.crash_point));
        const startedAt = new Date(startMs + CRASH_WAITING_MS).toISOString();

        const { data: promoted } = await supabase
          .from('crash_rounds')
          .update({ status: 'RUNNING', started_at: startedAt })
          .eq('id', currentRound.id)
          .eq('status', 'WAITING')
          .select('*')
          .single();

        if (promoted) currentRound = promoted;
      }
    }

    // 3. If active round is RUNNING and its crash time has passed → promote to CRASHED, settle bets
    if (currentRound && currentRound.status === 'RUNNING') {
      const startedMs = new Date(currentRound.started_at).getTime();
      const durationMs = crashPointToDurationMs(Number(currentRound.crash_point));
      const crashTimeMs = startedMs + durationMs;

      if (now >= crashTimeMs) {
        const { data: crashed } = await supabase
          .from('crash_rounds')
          .update({ status: 'CRASHED', crashed_at: new Date(crashTimeMs).toISOString() })
          .eq('id', currentRound.id)
          .eq('status', 'RUNNING')
          .select('*')
          .single();

        if (crashed) {
          // Settle any PLACED bets as BUSTED
          await supabase
            .from('crash_bets')
            .update({ status: 'BUSTED', ended_at: new Date().toISOString() })
            .eq('round_id', crashed.id)
            .eq('status', 'PLACED');

          currentRound = crashed;
        }
      }
    }

    // 4. If there's no active round, or last round is CRASHED and cooldown has elapsed → create new WAITING round
    if (!currentRound || (currentRound.status === 'CRASHED' && now - new Date(currentRound.crashed_at).getTime() >= CRASH_CRASHED_MS)) {
      const serverSeed = generateServerSeed();
      const seedHash = sha256Hex(serverSeed);
      const crashPoint = computeCrashPointFromSeed(serverSeed);

      const { data: newRound } = await supabase
        .from('crash_rounds')
        .insert({
          status: 'WAITING',
          server_seed: serverSeed,
          seed_hash: seedHash,
          crash_point: crashPoint,
          start_at: new Date(now).toISOString(),
        })
        .select('*')
        .single();

      if (newRound) currentRound = newRound;
    }

    // 5. Recompute live state for the response
    let liveMultiplier = 1.0;
    let timeRemainingMs = 0;
    let currentRoundOut: any = null;

    if (currentRound) {
      const base = {
        id: currentRound.id,
        roundNumber: Number(currentRound.round_number),
        status: currentRound.status,
        seedHash: currentRound.seed_hash,
        startAt: currentRound.start_at,
      };

      if (currentRound.status === 'WAITING') {
        timeRemainingMs = Math.max(0, CRASH_WAITING_MS - (now - new Date(currentRound.start_at).getTime()));
        currentRoundOut = { ...base, timeRemainingMs };
      } else if (currentRound.status === 'RUNNING') {
        const startedMs = new Date(currentRound.started_at).getTime();
        const elapsed = now - startedMs;
        const durationMs = crashPointToDurationMs(Number(currentRound.crash_point));
        liveMultiplier = Math.min(
          elapsedMsToMultiplierSafe(elapsed),
          Number(currentRound.crash_point)
        );
        currentRoundOut = {
          ...base,
          startedAt: currentRound.started_at,
          elapsedMs: elapsed,
          durationMs,
          liveMultiplier,
        };
      } else if (currentRound.status === 'CRASHED') {
        liveMultiplier = Number(currentRound.crash_point);
        currentRoundOut = {
          ...base,
          startedAt: currentRound.started_at,
          crashedAt: currentRound.crashed_at,
          crashPoint: Number(currentRound.crash_point),
          serverSeed: currentRound.server_seed,
          verifyHash: sha256Hex(currentRound.server_seed),
          cooldownRemainingMs: Math.max(
            0,
            CRASH_CRASHED_MS - (now - new Date(currentRound.crashed_at).getTime())
          ),
        };
      }
    }

    // 6. Caller's bet in this round (if phone provided)
    let myBet: any = null;
    if (phone && currentRound) {
      const cleanPhone = phone;
      const altPhone = cleanPhone.startsWith('0')
        ? '254' + cleanPhone.slice(1)
        : cleanPhone.startsWith('254')
        ? '0' + cleanPhone.slice(3)
        : cleanPhone;

      const { data: bet } = await supabase
        .from('crash_bets')
        .select('*')
        .eq('round_id', currentRound.id)
        .in('phone', [cleanPhone, altPhone])
        .maybeSingle();

      if (bet) {
        myBet = {
          id: bet.id,
          betAmount: Number(bet.bet_amount),
          autoCashout: bet.auto_cashout ? Number(bet.auto_cashout) : null,
          status: bet.status,
          cashoutMultiplier: bet.cashout_multiplier ? Number(bet.cashout_multiplier) : null,
          payout: Number(bet.payout),
        };
      }
    }

    // 7. Recent history (last 10 crashed rounds for display)
    const { data: history } = await supabase
      .from('crash_rounds')
      .select('round_number, crash_point, crashed_at')
      .eq('status', 'CRASHED')
      .order('crashed_at', { ascending: false })
      .limit(10);

    const historyOut = (history || []).map((h: any) => ({
      roundNumber: Number(h.round_number),
      crashPoint: Number(h.crash_point),
      crashedAt: h.crashed_at,
    }));

    return NextResponse.json({
      success: true,
      round: currentRoundOut,
      myBet,
      history: historyOut,
      serverNow: now,
    });
  } catch (err: any) {
    console.error('[crash/state]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

function elapsedMsToMultiplierSafe(elapsedMs: number): number {
  if (elapsedMs <= 0) return 1.0;
  const growthRate = 0.065;
  const mult = Math.exp(growthRate * (elapsedMs / 1000));
  return Math.floor(mult * 100) / 100;
}