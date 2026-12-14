import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  MINES_ALLOWED_COUNTS,
  MINES_MIN_BET,
  generateMinePositions,
} from '@/lib/game/minesMath';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { phone, betAmount, minesCount } = await req.json();
    if (!phone) {
      return NextResponse.json({ error: 'Missing phone' }, { status: 400 });
    }

    const bet = Number(betAmount);
    const mines = Number(minesCount);

    if (isNaN(bet) || bet < MINES_MIN_BET) {
      return NextResponse.json(
        { error: `Minimum bet is KES ${MINES_MIN_BET}` },
        { status: 400 }
      );
    }
    if (!MINES_ALLOWED_COUNTS.includes(mines as any)) {
      return NextResponse.json(
        { error: `Mines count must be one of ${MINES_ALLOWED_COUNTS.join(', ')}` },
        { status: 400 }
      );
    }

    const cleanPhone = String(phone).trim();
    const altPhone = cleanPhone.startsWith('0')
      ? '254' + cleanPhone.slice(1)
      : cleanPhone.startsWith('254')
      ? '0' + cleanPhone.slice(3)
      : cleanPhone;

    // Block if player already has an active mines game
    const { data: existingActive } = await supabase
      .from('mines_games')
      .select('id')
      .in('phone', [cleanPhone, altPhone])
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (existingActive) {
      return NextResponse.json(
        { error: 'You already have an active Mines game. Finish it or cash out first.' },
        { status: 409 }
      );
    }

    // Atomically debit gambling_balance
    const { data: newBal, error: debitErr } = await supabase.rpc(
      'debit_gambling_balance',
      { p_phone: cleanPhone, p_amount: bet }
    );

    if (debitErr) {
      const msg = debitErr.message?.includes('INSUFFICIENT_BALANCE')
        ? 'Insufficient game wallet balance'
        : debitErr.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const minePositions = generateMinePositions(mines);

    const { data: game, error: insertErr } = await supabase
      .from('mines_games')
      .insert({
        phone: cleanPhone,
        bet_amount: bet,
        mines_count: mines,
        mine_positions: minePositions,
        revealed_positions: [],
        status: 'ACTIVE',
        multiplier: 1,
        payout: 0,
      })
      .select('id, phone, bet_amount, mines_count, revealed_positions, status, multiplier, payout, created_at')
      .single();

    if (insertErr || !game) {
      // Refund on failure
      await supabase.rpc('credit_gambling_balance', {
        p_phone: cleanPhone,
        p_amount: bet,
      });
      throw new Error(insertErr?.message || 'Failed to create game');
    }

    await supabase.from('game_transactions').insert({
      id: `MINES-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      phone: cleanPhone,
      reference: `MINES-BET-${game.id.slice(0, 8)}`,
      type: 'MINES_BET',
      amount: bet,
      status: 'COMPLETED',
      meta: { game_id: game.id, mines_count: mines },
    });

    return NextResponse.json({
      success: true,
      game: {
        id: game.id,
        betAmount: Number(game.bet_amount),
        minesCount: Number(game.mines_count),
        revealedPositions: game.revealed_positions || [],
        multiplier: Number(game.multiplier),
        status: game.status,
      },
      newGamblingBalance: Number(newBal),
    });
  } catch (err: any) {
    console.error('[mines/start]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}