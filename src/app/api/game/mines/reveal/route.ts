import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  MINES_GRID_SIZE,
  calculateMinesPayout,
} from '@/lib/game/minesMath';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { gameId, phone, position } = await req.json();
    if (!gameId || !phone || position === undefined || position === null) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const pos = Number(position);
    if (isNaN(pos) || pos < 0 || pos >= MINES_GRID_SIZE) {
      return NextResponse.json({ error: 'Invalid tile position' }, { status: 400 });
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
    if (revealed.includes(pos)) {
      return NextResponse.json({ error: 'Tile already revealed' }, { status: 400 });
    }

    const minePositions: number[] = game.mine_positions || [];
    const isMine = minePositions.includes(pos);

    // ===== BUST =====
    if (isMine) {
      const updatedRevealed = [...revealed, pos];
      await supabase
        .from('mines_games')
        .update({
          revealed_positions: updatedRevealed,
          status: 'BUSTED',
          multiplier: 0,
          payout: 0,
          ended_at: new Date().toISOString(),
        })
        .eq('id', game.id);

      await supabase.from('game_transactions').insert({
        id: `MINES-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        phone: cleanPhone,
        reference: `MINES-BUST-${game.id.slice(0, 8)}`,
        type: 'MINES_BUST',
        amount: Number(game.bet_amount),
        status: 'COMPLETED',
        meta: { game_id: game.id, hit_position: pos },
      });

      return NextResponse.json({
        success: true,
        busted: true,
        hitPosition: pos,
        minePositions,
        revealedPositions: updatedRevealed,
        multiplier: 0,
        payout: 0,
      });
    }

    // ===== SAFE =====
    const updatedRevealed = [...revealed, pos];
    const { multiplier, payout } = calculateMinesPayout(
      Number(game.bet_amount),
      updatedRevealed.length,
      Number(game.mines_count)
    );

    const maxSafe = MINES_GRID_SIZE - Number(game.mines_count);
    const isFullClear = updatedRevealed.length >= maxSafe;

    if (isFullClear) {
      // Auto-cashout when all safe tiles revealed
      await supabase
        .from('mines_games')
        .update({
          revealed_positions: updatedRevealed,
          status: 'CASHED_OUT',
          multiplier,
          payout,
          ended_at: new Date().toISOString(),
        })
        .eq('id', game.id);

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
        meta: { game_id: game.id, multiplier, auto_cashout: true },
      });

      return NextResponse.json({
        success: true,
        busted: false,
        safe: true,
        autoCashedOut: true,
        position: pos,
        revealedPositions: updatedRevealed,
        multiplier,
        payout,
        minePositions,
        newGamblingBalance: Number(newBal),
      });
    }

    await supabase
      .from('mines_games')
      .update({
        revealed_positions: updatedRevealed,
        multiplier,
      })
      .eq('id', game.id);

    return NextResponse.json({
      success: true,
      busted: false,
      safe: true,
      autoCashedOut: false,
      position: pos,
      revealedPositions: updatedRevealed,
      multiplier,
      potentialPayout: payout,
    });
  } catch (err: any) {
    console.error('[mines/reveal]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}