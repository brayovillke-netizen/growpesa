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

    const { data, error } = await supabase.rpc('matchlab_discover', {
      p_phone: phone,
      p_limit: 30,
    });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      success: true,
      profiles: data || [],
    });
  } catch (err: any) {
    console.error('[matchlab/discover]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}