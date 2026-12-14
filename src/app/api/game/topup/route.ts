import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // phone = member account phone (credited)
    // payerPhone = M-Pesa number that gets the STK prompt
    const { amount, phone, payerPhone } = await req.json();

    if (!amount || !phone) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const amt = Number(amount);
    if (isNaN(amt) || amt < 10) {
      return NextResponse.json({ error: 'Minimum top-up is KES 10' }, { status: 400 });
    }

    const PAYBRIDGE_API_KEY = process.env.PAYBRIDGE_API_KEY;
    const PAYBRIDGE_ACCOUNT_ID = process.env.PAYBRIDGE_ACCOUNT_ID;
    if (!PAYBRIDGE_API_KEY || !PAYBRIDGE_ACCOUNT_ID) {
      return NextResponse.json({ error: 'PayBridge credentials missing' }, { status: 500 });
    }

    // Format payer phone for M-Pesa
    const rawPayer = String(payerPhone || phone).trim();
    let paybridgePhone = rawPayer;
    if (paybridgePhone.startsWith('0')) paybridgePhone = '254' + paybridgePhone.slice(1);
    if (paybridgePhone.startsWith('+')) paybridgePhone = paybridgePhone.slice(1);

    const reference = `GAME-TOPUP-${Date.now()}`;
    const id = Date.now().toString();

    const { error: dbError } = await supabase.from('game_transactions').insert({
      id,
      phone: String(phone).trim(), // ← member account phone (credited on webhook)
      reference,
      type: 'TOPUP',
      amount: amt,
      status: 'PENDING',
      meta: { payer_phone: paybridgePhone },
    });
    if (dbError) throw new Error(dbError.message);

    const payload = {
      account_id: PAYBRIDGE_ACCOUNT_ID,
      phone_number: paybridgePhone, // ← STK prompt goes to the payer
      amount: amt,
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
      await supabase.from('game_transactions').update({ status: 'FAILED' }).eq('id', id);
      throw new Error(JSON.stringify(data));
    }

    const paybridgeRef = data.data?.reference;
    if (paybridgeRef) {
      await supabase.from('game_transactions').update({ paybridge_ref: paybridgeRef }).eq('id', id);
    }

    return NextResponse.json({
      success: true,
      reference,
      finalReference: paybridgeRef || reference,
    });
  } catch (err: any) {
    console.error('[game/topup]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}