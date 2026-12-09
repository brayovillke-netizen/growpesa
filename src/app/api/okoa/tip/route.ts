import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    let { amount, phone, username } = await req.json();

    if (!amount || !phone || !username) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    // 🔥 BACKEND VALIDATION: Ensure minimum tip is KES 1
    if (Number(amount) < 1) {
      return NextResponse.json({ error: 'Minimum tip is KES 1' }, { status: 400 });
    }

    phone = phone.trim();
    if (phone.startsWith('0')) phone = '254' + phone.substring(1);
    if (phone.startsWith('+')) phone = phone.substring(1);

    const { data: creator, error: creatorError } = await supabase
      .from('okoa_creators')
      .select('id, full_name')
      .eq('username', username)
      .single();

    if (creatorError || !creator) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
    }

    const reference = `OKOA-TIP-${Date.now()}`;

    const { error: dbError } = await supabase.from('okoa_contributions').insert({
      creator_id: creator.id,
      donor_phone: phone,
      amount: amount,
      fee: amount * 0.05,
      status: 'PENDING',
      reference: reference,
    });

    if (dbError) throw new Error(`DB Error: ${dbError.message}`);

    const paybridgeRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'https://growpesa.co.ke'}/api/paybridge/stkpush`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: Math.round(amount),
        phone: phone,
        reference: reference,
      }),
    });

    const paybridgeData = await paybridgeRes.json();

    if (!paybridgeRes.ok || !paybridgeData.success) {
      await supabase.from('okoa_contributions').update({ status: 'FAILED' }).eq('reference', reference);
      throw new Error(paybridgeData.error || 'PayBridge rejected the request');
    }

    // Save PayBridge's UUID to paybridge_ref
    const paybridgeUUID = paybridgeData.finalReference;
    if (paybridgeUUID) {
      await supabase.from('okoa_contributions').update({ paybridge_ref: paybridgeUUID }).eq('reference', reference);
    }

    return NextResponse.json({ success: true, reference: reference });
  } catch (error: any) {
    console.error('Okoa Tip Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}