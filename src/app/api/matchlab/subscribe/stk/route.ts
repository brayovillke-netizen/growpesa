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

    const { phone: rawPhone, plan, payerPhone } = await req.json();
    if (!rawPhone || !plan) {
      return NextResponse.json({ error: 'Missing phone or plan' }, { status: 400 });
    }

    const phone = normalizePhone(rawPhone);
    const amount = plan === 'weekly' ? 49 : plan === 'monthly' ? 199 : 0;
    if (!amount) {
      return NextResponse.json({ error: 'Invalid plan' }, { status: 400 });
    }

    const { data: prof } = await supabase
      .from('matchlab_profiles')
      .select('phone')
      .eq('phone', phone)
      .maybeSingle();

    if (!prof) {
      return NextResponse.json({ error: 'Create your MatchLab profile first' }, { status: 400 });
    }

    const PAYBRIDGE_API_KEY = process.env.PAYBRIDGE_API_KEY;
    const PAYBRIDGE_ACCOUNT_ID = process.env.PAYBRIDGE_ACCOUNT_ID;
    if (!PAYBRIDGE_API_KEY || !PAYBRIDGE_ACCOUNT_ID) {
      return NextResponse.json({ error: 'PayBridge credentials missing' }, { status: 500 });
    }

    const rawPayer = String(payerPhone || phone).trim();
    let paybridgePhone = rawPayer;
    if (paybridgePhone.startsWith('0')) paybridgePhone = '254' + paybridgePhone.slice(1);
    if (paybridgePhone.startsWith('+')) paybridgePhone = paybridgePhone.slice(1);

    const reference = `ML-SUB-${Date.now()}`;
    const id = `MLSUB-${Date.now()}`;

    const { error: dbErr } = await supabase.from('matchlab_subscriptions').insert({
      id,
      phone,
      plan,
      amount,
      reference,
      status: 'PENDING',
      payment_method: 'stk',
    });
    if (dbErr) throw new Error(dbErr.message);

    const payload = {
      account_id: PAYBRIDGE_ACCOUNT_ID,
      phone_number: paybridgePhone,
      amount,
      channel_id: '01a1b1b0-8dd5-70c5-9be0-3cbdfc67d9fc',
      account_number: '01103198794002',
      reference,
      callback_url: 'https://growpesa.co.ke/api/paybridge/webhook',
      webhook_url: 'https://growpesa.co.ke/api/paybridge/webhook',
    };

    const res = await fetch('https://paybridge.kingscreation.co.ke/api/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${PAYBRIDGE_API_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      await supabase.from('matchlab_subscriptions').update({ status: 'FAILED' }).eq('id', id);
      throw new Error(JSON.stringify(data));
    }

    const paybridgeRef = data.data?.reference;
    if (paybridgeRef) {
      await supabase
        .from('matchlab_subscriptions')
        .update({ paybridge_ref: paybridgeRef })
        .eq('id', id);
    }

    return NextResponse.json({
      success: true,
      reference,
      finalReference: paybridgeRef || reference,
      amount,
      plan,
    });
  } catch (err: any) {
    console.error('[matchlab/subscribe/stk]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}