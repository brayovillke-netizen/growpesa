import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { CRASH_MIN_BET } from '@/lib/game/crashMath';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { phone, amount, autoCashout, roundId } = await req.json();
    if (!phone || !roundId) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const bet = Number(amount);
    if (isNaN(bet) || bet < CRASH_MIN_BET) {
      return NextResponse.json(
        { error: `Minimum bet is KES ${CRASH_MIN_BET}` },
        { status: 400 }
      );
    }

    const cleanPhone = String(phone).trim();
    const altPhone = cleanPhone.startsWith('0')
      ? '254' + cleanPhone.slice(1)
      : cleanPhone.startsWith('254')
      ? '0' + cleanPhone.slice(3)
      : cleanPhone;

    // Confirm round exists and is WAITING
    const { data: round } = await supabase
      .from('crash_rounds')
      .select('id, status, start_at')
      .eq('id', roundId)
      .maybeSingle();

    if (!round) {
      return NextResponse.json({ error: 'Round not found' }, { status: 404 });
    }
    if (round.status !== 'WAITING') {
      return NextResponse.json({ error: 'Betting window closed' }, { status: 400 });
    }

    // Prevent duplicate bets by same phone in same round
    const { data: existing } = await supabase
      .from('crash_bets')
      .select('id')
      .eq('round_id', round.id)
      .in('phone', [cleanPhone, altPhone])
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ error: 'Already placed a bet this round' }, { status: 409 });
    }

    // Atomically debit gambling_balance
    const { data: newBal, error: debitErr } = await supabase.rpc('debit_gambling_balance', {
      p_phone: cleanPhone,
      p_amount: bet,
    });

    if (debitErr) {
      const msg = debitErr.message?.includes('INSUFFICIENT_BALANCE')
        ? 'Insufficient game wallet balance'
        : debitErr.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const autoCash = autoCashout ? Number(autoCashout) : null;

    const { data: betRow, error: insertErr } = await supabase
      .from('crash_bets')
      .insert({
        round_id: round.id,
        phone: cleanPhone,
        bet_amount: bet,
        auto_cashout: autoCash && autoCash > 1 ? autoCash : null,
        status: 'PLACED',
      })
      .select('*')
      .single();

    if (insertErr || !betRow) {
      // Refund
      await supabase.rpc('credit_gambling_balance', { p_phone: cleanPhone, p_amount: bet });
      throw new Error(insertErr?.message || 'Failed to record bet');
    }

    await supabase.from('game_transactions').insert({
      id: `CRASH-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      phone: cleanPhone,
      reference: `CRASH-BET-${round.id.slice(0, 8)}`,
      type: 'CRASH_BET',
      amount: bet,
      status: 'COMPLETED',
      meta: { round_id: round.id, auto_cashout: autoCash },
    });

    return NextResponse.json({
      success: true,
      bet: {
        id: betRow.id,
        betAmount: Number(betRow.bet_amount),
        autoCashout: betRow.auto_cashout ? Number(betRow.auto_cashout) : null,
        status: betRow.status,
      },
      newGamblingBalance: Number(newBal),
    });
  } catch (err: any) {
    console.error('[crash/bet]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}