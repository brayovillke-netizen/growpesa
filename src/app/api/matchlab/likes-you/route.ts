import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizePhone } from '@/lib/matchlab/phone';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { searchParams } = new URL(req.url);
    const rawPhone = searchParams.get('phone');
    if (!rawPhone) return NextResponse.json({ error: 'Missing phone' }, { status: 400 });

    const phone = normalizePhone(rawPhone);

    const { data: profiles, error } = await supabase.rpc('matchlab_who_liked_me', {
      p_phone: phone,
    });
    if (error) throw new Error(error.message);

    const { data: isPremium } = await supabase.rpc('matchlab_is_premium_active', {
      p_phone: phone,
    });

    const list = profiles || [];

    if (!isPremium) {
      return NextResponse.json({
        success: true,
        locked: true,
        count: list.length,
        profiles: [],
      });
    }

    return NextResponse.json({
      success: true,
      locked: false,
      count: list.length,
      profiles: list,
    });
  } catch (err: any) {
    console.error('[matchlab/likes-you]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}