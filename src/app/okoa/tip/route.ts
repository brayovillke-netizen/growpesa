import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { amount, phone, username } = await req.json();

    if (!amount || !phone || !username) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    // 1. Find the creator by username
    const { data: creator, error: creatorError } = await supabase
      .from('okoa_creators')
      .select('id, full_name')
      .eq('username', username)
      .single();

    if (creatorError || !creator) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
    }

    // 2. Generate a unique reference for this tip
    const reference = `OKOA-TIP-${Date.now()}`;

    // 3. Save the PENDING tip to the database
    const { error: dbError } = await supabase.from('okoa_contributions').insert({
      creator_id: creator.id,
      donor_phone: phone,
      amount: amount,
      fee: amount * 0.05,
      status: 'PENDING',
      reference: reference,
    });

    if (dbError) throw new Error(`DB Error: ${dbError.message}`);

    // 4. Trigger the PayBridge STK Push (Reusing your existing STK logic)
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
      // If PayBridge fails, mark the tip as failed
      await supabase.from('okoa_contributions').update({ status: 'FAILED' }).eq('reference', reference);
      throw new Error(paybridgeData.error || 'Failed to initiate STK push');
    }

    return NextResponse.json({ success: true, reference });
  } catch (error: any) {
    console.error('Okoa Tip Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}