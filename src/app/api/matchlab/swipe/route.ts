import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizePhone } from '@/lib/matchlab/phone';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { phone: rawPhone, toPhone: rawTo, action } = await req.json();
    if (!rawPhone || !rawTo || !action) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const fromPhone = normalizePhone(rawPhone);
    const toPhone = normalizePhone(rawTo);

    const { data, error } = await supabase.rpc('matchlab_swipe', {
      p_from: fromPhone,
      p_to: toPhone,
      p_action: action,
    });

    if (error) throw new Error(error.message);

    if (!data?.success) {
      if (data?.error === 'DAILY_LIKE_LIMIT') {
        return NextResponse.json(
          {
            error: 'Daily like limit reached (5/day). Upgrade to Premium for unlimited likes.',
            limitReached: true,
            likesUsed: data.likes_used,
            likesLimit: data.likes_limit,
          },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: data?.error || 'Swipe failed' }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      matched: Boolean(data.matched),
      matchId: data.match_id || null,
    });
  } catch (err: any) {
    console.error('[matchlab/swipe]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}