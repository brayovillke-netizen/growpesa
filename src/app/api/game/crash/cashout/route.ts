import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { crashPointToDurationMs, elapsedMsToMultiplier } from '@/lib/game/crashMath';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { phone, roundId } = await req.json();
    if (!phone || !roundId) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const cleanPhone = String(phone).trim();
    const altPhone = cleanPhone.startsWith('0')
      ? '254' + cleanPhone.slice(1)
      : cleanPhone.startsWith('254')
      ? '0' + cleanPhone.slice(3)
      : cleanPhone;

    const { data: round } = await supabase
      .from('crash_rounds')
      .select('*')
      .eq('id', roundId)
      .maybeSingle();

    if (!round) return NextResponse.json({ error: 'Round not found' }, { status: 404 });

    if (round.status !== 'RUNNING') {
      return NextResponse.json({ error: 'Round not running' }, { status: 400 });
    }

    const { data: bet } = await supabase
      .from('crash_bets')
      .select('*')
      .eq('round_id', round.id)
      .in('phone', [cleanPhone, altPhone])
      .maybeSingle();

    if (!bet) return NextResponse.json({ error: 'No bet in this round' }, { status: 404 });
    if (bet.status !== 'PLACED') {
      return NextResponse.json({ error: 'Bet already settled' }, { status: 400 });
    }

    const startedMs = new Date(round.started_at).getTime();
    const elapsedMs = Date.now() - startedMs;
    const durationMs = crashPointToDurationMs(Number(round.crash_point));

    // If already past crash time → bust
    if (elapsedMs >= durationMs) {
      return NextResponse.json({ error: 'Too late — round already crashed' }, { status: 400 });
    }

    const crashPoint = Number(round.crash_point);
    const liveMult = Math.min(elapsedMsToMultiplier(elapsedMs), crashPoint);
    const payout = Math.round(Number(bet.bet_amount) * liveMult * 100) / 100;

    const { error: updErr } = await supabase
      .from('crash_bets')
      .update({
        status: 'CASHED_OUT',
        cashout_multiplier: liveMult,
        payout,
        ended_at: new Date().toISOString(),
      })
      .eq('id', bet.id)
      .eq('status', 'PLACED');

    if (updErr) throw new Error(updErr.message);

    const { data: newBal } = await supabase.rpc('credit_gambling_balance', {
      p_phone: cleanPhone,
      p_amount: payout,
    });

    await supabase.from('game_transactions').insert({
      id: `CRASH-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      phone: cleanPhone,
      reference: `CRASH-WIN-${round.id.slice(0, 8)}`,
      type: 'CRASH_CASHOUT',
      amount: payout,
      status: 'COMPLETED',
      meta: { round_id: round.id, multiplier: liveMult },
    });

    return NextResponse.json({
      success: true,
      multiplier: liveMult,
      payout,
      newGamblingBalance: Number(newBal),
    });
  } catch (err: any) {
    console.error('[crash/cashout]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}