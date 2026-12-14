import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { searchParams } = new URL(req.url);
    const phone = searchParams.get('phone');
    if (!phone) {
      return NextResponse.json({ error: 'Missing phone' }, { status: 400 });
    }

    const cleanPhone = phone.trim();
    const altPhone = cleanPhone.startsWith('0')
      ? '254' + cleanPhone.slice(1)
      : cleanPhone.startsWith('254')
      ? '0' + cleanPhone.slice(3)
      : cleanPhone;

    const { data: game } = await supabase
      .from('mines_games')
      .select('id, bet_amount, mines_count, revealed_positions, status, multiplier, payout, created_at')
      .in('phone', [cleanPhone, altPhone])
      .eq('status', 'ACTIVE')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!game) {
      return NextResponse.json({ success: true, game: null });
    }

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
    });
  } catch (err: any) {
    console.error('[mines/active]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}