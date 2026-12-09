import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    let { amount, phone, creatorId } = await req.json();

    if (!amount || !phone || !creatorId) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    phone = phone.trim();
    if (phone.startsWith('0')) phone = '254' + phone.substring(1);
    if (phone.startsWith('+')) phone = phone.substring(1);

    const reference = `OKOA-SUB-${Date.now()}`;

    // Save pending recharge
    const { error: dbError } = await supabase.from('okoa_recharges').insert({
      creator_id: creatorId,
      amount: amount,
      status: 'PENDING',
      reference: reference,
    });

    if (dbError) throw new Error(`DB Error: ${dbError.message}`);

    // Trigger PayBridge
    const paybridgeRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'https://growpesa.co.ke'}/api/paybridge/stkpush`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: Math.round(amount), phone: phone, reference: reference }),
    });

    const paybridgeData = await paybridgeRes.json();

    if (!paybridgeRes.ok || !paybridgeData.success) {
      await supabase.from('okoa_recharges').update({ status: 'FAILED' }).eq('reference', reference);
      throw new Error(paybridgeData.error || 'PayBridge rejected the request');
    }

    // 🔥 THE FIX: Catch PayBridge's UUID and save it to paybridge_ref
    const paybridgeUUID = paybridgeData.finalReference;
    if (paybridgeUUID) {
      await supabase.from('okoa_recharges').update({ paybridge_ref: paybridgeUUID }).eq('reference', reference);
    }

    return NextResponse.json({ success: true, reference });
  } catch (error: any) {
    console.error('Okoa Recharge Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}