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

    const { phone: rawPhone, plan, source } = await req.json();
    if (!rawPhone || !plan || !source) {
      return NextResponse.json({ error: 'Missing phone, plan, or source' }, { status: 400 });
    }
    if (!['weekly', 'monthly'].includes(plan)) {
      return NextResponse.json({ error: 'Invalid plan' }, { status: 400 });
    }
    if (!['savings', 'gambling'].includes(source)) {
      return NextResponse.json({ error: 'Invalid payment source' }, { status: 400 });
    }

    const phone = normalizePhone(rawPhone);

    const { data, error } = await supabase.rpc('matchlab_pay_from_wallet', {
      p_phone: phone,
      p_plan: plan,
      p_source: source,
    });

    if (error) {
      const msg = error.message || '';
      if (msg.includes('INSUFFICIENT_SAVINGS')) {
        return NextResponse.json({ error: 'Insufficient Savings Pool balance' }, { status: 400 });
      }
      if (msg.includes('INSUFFICIENT_GAMBLING')) {
        return NextResponse.json({ error: 'Insufficient Game Pool balance' }, { status: 400 });
      }
      if (msg.includes('PROFILE_REQUIRED')) {
        return NextResponse.json({ error: 'Create your MatchLab profile first' }, { status: 400 });
      }
      throw new Error(msg);
    }

    if (source === 'gambling') {
      await supabase.from('game_transactions').insert({
        id: `MLSUB-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        phone,
        reference: `ML-SUB-WALLET-${Date.now()}`,
        type: 'MATCHLAB_SUB',
        amount: Number(data?.amount) || (plan === 'weekly' ? 49 : 199),
        status: 'COMPLETED',
        meta: { plan, source: 'gambling' },
      });
    }

    return NextResponse.json({
      success: true,
      plan: data?.plan || plan,
      amount: data?.amount,
      premiumUntil: data?.premium_until,
      newSavingsBalance: data?.new_savings_balance ?? null,
      newGamblingBalance: data?.new_gambling_balance ?? null,
    });
  } catch (err: any) {
    console.error('[matchlab/subscribe/wallet]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}