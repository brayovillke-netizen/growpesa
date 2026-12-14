import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { calculateMinesPayout } from '@/lib/game/minesMath';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { gameId, phone } = await req.json();
    if (!gameId || !phone) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const cleanPhone = String(phone).trim();
    const altPhone = cleanPhone.startsWith('0')
      ? '254' + cleanPhone.slice(1)
      : cleanPhone.startsWith('254')
      ? '0' + cleanPhone.slice(3)
      : cleanPhone;

    const { data: game, error: fetchErr } = await supabase
      .from('mines_games')
      .select('*')
      .eq('id', gameId)
      .in('phone', [cleanPhone, altPhone])
      .maybeSingle();

    if (fetchErr || !game) {
      return NextResponse.json({ error: 'Game not found' }, { status: 404 });
    }
    if (game.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Game is not active' }, { status: 400 });
    }

    const revealed: number[] = game.revealed_positions || [];
    if (revealed.length < 1) {
      return NextResponse.json(
        { error: 'Reveal at least one safe tile before cashing out' },
        { status: 400 }
      );
    }

    const { multiplier, payout } = calculateMinesPayout(
      Number(game.bet_amount),
      revealed.length,
      Number(game.mines_count)
    );

    const { error: updErr } = await supabase
      .from('mines_games')
      .update({
        status: 'CASHED_OUT',
        multiplier,
        payout,
        ended_at: new Date().toISOString(),
      })
      .eq('id', game.id);

    if (updErr) throw new Error(updErr.message);

    const { data: newBal } = await supabase.rpc('credit_gambling_balance', {
      p_phone: cleanPhone,
      p_amount: payout,
    });

    await supabase.from('game_transactions').insert({
      id: `MINES-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      phone: cleanPhone,
      reference: `MINES-WIN-${game.id.slice(0, 8)}`,
      type: 'MINES_CASHOUT',
      amount: payout,
      status: 'COMPLETED',
      meta: { game_id: game.id, multiplier },
    });

    return NextResponse.json({
      success: true,
      multiplier,
      payout,
      minePositions: game.mine_positions || [],
      revealedPositions: revealed,
      newGamblingBalance: Number(newBal),
    });
  } catch (err: any) {
    console.error('[mines/cashout]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}