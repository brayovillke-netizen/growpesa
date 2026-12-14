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
    const reference = searchParams.get('reference');
    const rawPhone = searchParams.get('phone');

    if (!reference && !rawPhone) {
      return NextResponse.json({ error: 'Missing reference or phone' }, { status: 400 });
    }

    let sub: any = null;

    if (reference) {
      const { data } = await supabase
        .from('matchlab_subscriptions')
        .select('*')
        .or(`reference.eq.${reference},paybridge_ref.eq.${reference}`)
        .maybeSingle();
      sub = data;
    } else if (rawPhone) {
      const phone = normalizePhone(rawPhone);
      const { data } = await supabase
        .from('matchlab_subscriptions')
        .select('*')
        .eq('phone', phone)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      sub = data;
    }

    if (!sub) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    const { data: prof } = await supabase
      .from('matchlab_profiles')
      .select('is_premium, premium_until, premium_plan')
      .eq('phone', sub.phone)
      .maybeSingle();

    const active =
      !!prof &&
      ((prof.premium_until && new Date(prof.premium_until) > new Date()) ||
        (prof.is_premium && !prof.premium_until));

    return NextResponse.json({
      success: true,
      status: sub.status,
      plan: sub.plan,
      amount: Number(sub.amount),
      premiumUntil: prof?.premium_until || null,
      premiumPlan: prof?.premium_plan || null,
      isPremium: active,
    });
  } catch (err: any) {
    console.error('[matchlab/subscribe/status]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}