import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { amount, creatorId, phone } = await req.json();

    if (!amount || !creatorId) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    // Check Wallet (Make sure they have enough balance and no pending charges)
    const { data: wallet } = await supabase.from('okoa_wallets').select('*').eq('creator_id', creatorId).single();
    
    if (!wallet) return NextResponse.json({ error: 'Wallet not found' }, { status: 404 });
    if (Number(wallet.pending_charges) > 0) return NextResponse.json({ error: 'Cannot withdraw with pending charges. Please recharge.' }, { status: 400 });
    if (Number(wallet.pool_balance) < amount) return NextResponse.json({ error: 'Insufficient pool balance' }, { status: 400 });

    const reference = `OKOA-WD-${Date.now()}`;

    // Insert into withdrawals table
    const { error: dbError } = await supabase.from('okoa_withdrawals').insert({
      creator_id: creatorId,
      amount: amount,
      status: 'PENDING',
      reference: reference,
    });

    if (dbError) throw new Error(`DB Error: ${dbError.message}`);

    return NextResponse.json({ success: true, message: 'Withdrawal requested successfully' });
  } catch (error: any) {
    console.error('Okoa Withdraw Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}