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

function normalizePhone(raw: string): string {
  let p = String(raw || '').replace(/\s+/g, '').trim();
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('254')) p = '0' + p.slice(3);
  if (p.length === 9 && (p.startsWith('7') || p.startsWith('1'))) p = '0' + p;
  return p;
}

function maskPhone(raw: string): string {
  const p = normalizePhone(raw);
  if (p.length >= 7) return `${p.slice(0, 4)}***${p.slice(-3)}`;
  return 'Player';
}

function elapsedMsToMultiplierSafe(elapsedMs: number): number {
  if (elapsedMs <= 0) return 1.0;
  const growthRate = 0.065;
  const mult = Math.exp(growthRate * (elapsedMs / 1000));
  return Math.floor(mult * 100) / 100;
}

export async function GET(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { searchParams } = new URL(req.url);
    const rawPhone = searchParams.get('phone')?.trim() || '';
    const phone = rawPhone ? normalizePhone(rawPhone) : '';

    const now = Date.now();

    const { data: activeRound } = await supabase
      .from('crash_rounds')
      .select('*')
      .in('status', ['WAITING', 'RUNNING'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let currentRound = activeRound;

    if (currentRound && currentRound.status === 'WAITING') {
      const startMs = new Date(currentRound.start_at).getTime();
      if (now - startMs >= CRASH_WAITING_MS) {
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
          await supabase
            .from('crash_bets')
            .update({ status: 'BUSTED', ended_at: new Date().toISOString() })
            .eq('round_id', crashed.id)
            .eq('status', 'PLACED');
          currentRound = crashed;
        }
      }
    }

    if (
      !currentRound ||
      (currentRound.status === 'CRASHED' &&
        now - new Date(currentRound.crashed_at).getTime() >= CRASH_CRASHED_MS)
    ) {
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

    let liveMultiplier = 1.0;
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
        const timeRemainingMs = Math.max(
          0,
          CRASH_WAITING_MS - (now - new Date(currentRound.start_at).getTime())
        );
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

    let myBet: any = null;
    if (phone && currentRound) {
      const altPhone = phone.startsWith('0')
        ? '254' + phone.slice(1)
        : phone.startsWith('254')
        ? '0' + phone.slice(3)
        : phone;

      const { data: bet } = await supabase
        .from('crash_bets')
        .select('*')
        .eq('round_id', currentRound.id)
        .in('phone', [phone, altPhone])
        .maybeSingle();

      if (bet) {
        myBet = {
          id: String(bet.id),
          betAmount: Number(bet.bet_amount),
          autoCashout: bet.auto_cashout ? Number(bet.auto_cashout) : null,
          status: bet.status,
          cashoutMultiplier: bet.cashout_multiplier
            ? Number(bet.cashout_multiplier)
            : null,
          payout: Number(bet.payout) || 0,
        };
      }
    }

    // Recent cashouts across last 15 min (so celebrations keep popping even between rounds)
    let roundCashouts: any[] = [];
    {
      const sinceIso = new Date(now - 15 * 60 * 1000).toISOString();

      const { data: cashoutsData } = await supabase
        .from('crash_bets')
        .select('id, round_id, phone, bet_amount, cashout_multiplier, payout, ended_at')
        .eq('status', 'CASHED_OUT')
        .not('ended_at', 'is', null)
        .gte('ended_at', sinceIso)
        .order('ended_at', { ascending: false })
        .limit(30);

      const orderedCashouts = (cashoutsData || []).slice().reverse();

      if (orderedCashouts.length > 0) {
        const uniquePhones = Array.from(
          new Set(orderedCashouts.map((b: any) => normalizePhone(b.phone)).filter(Boolean))
        );

        const nameByLast9: Record<string, string> = {};
        if (uniquePhones.length > 0) {
          const orParts: string[] = [];
          uniquePhones.slice(0, 40).forEach((p) => {
            const alt = p.startsWith('0')
              ? '254' + p.slice(1)
              : p.startsWith('254')
              ? '0' + p.slice(3)
              : p;
            orParts.push(`phone.eq.${p}`);
            if (alt !== p) orParts.push(`phone.eq.${alt}`);
          });

          const { data: mems } = await supabase
            .from('members')
            .select('phone, full_name')
            .or(orParts.join(','));

          (mems || []).forEach((m: any) => {
            const k = normalizePhone(m.phone).slice(-9);
            if (m.full_name) nameByLast9[k] = m.full_name;
          });
        }

        roundCashouts = orderedCashouts.map((b: any) => {
          const bp = normalizePhone(b.phone);
          const nm = nameByLast9[bp.slice(-9)] || '';
          const isMe = !!phone && bp === phone;
          const masked = maskPhone(bp);
          return {
            id: String(b.id),
            roundId: String(b.round_id || ''),
            playerName: isMe ? 'You' : masked,
            realName: nm || masked,
            payout: Number(b.payout) || 0,
            multiplier: Number(b.cashout_multiplier) || 1,
            isMe,
            endedAt: b.ended_at,
          };
        });
      }
    }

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
      roundCashouts,
      serverNow: now,
    });
  } catch (err: any) {
    console.error('[crash/state]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}