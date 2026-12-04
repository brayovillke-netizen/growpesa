import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json();
    console.log('🚨 PAYBRIDGE WEBHOOK HIT:', JSON.stringify(body));

    // Extract reference and status (Adjust based on PayBridge's exact payload structure)
    const reference = body.reference || body.data?.reference || body.TransactionReference;
    const status = body.status || body.data?.status;

    if (!reference) {
      return NextResponse.json({ error: 'No reference found' }, { status: 400 });
    }

    // 🔥 ROUTER 1: OKOA COMRADE TIPS
    if (reference.startsWith('OKOA-TIP-')) {
      const { data: tip } = await supabase
        .from('okoa_contributions')
        .select('*')
        .eq('reference', reference)
        .single();

      if (tip && tip.status === 'PENDING') {
        // Mark tip as COMPLETED
        await supabase.from('okoa_contributions').update({ status: 'COMPLETED' }).eq('reference', reference);

        // Fetch Creator Wallet
        const { data: wallet } = await supabase
          .from('okoa_wallets')
          .select('*')
          .eq('creator_id', tip.creator_id)
          .single();
        
        if (wallet) {
          const fee = tip.amount * 0.05;
          let newSubBalance = Number(wallet.subscription_balance);
          let newPending = Number(wallet.pending_charges);
          
          // Deduct fee logic: Use subscription first, then pending
          if (newSubBalance >= fee) {
            newSubBalance -= fee;
          } else {
            const remainingFee = fee - newSubBalance;
            newSubBalance = 0;
            newPending += remainingFee;
          }

          // Update Wallet (Credit full tip amount to pool, deduct fee from sub)
          await supabase.from('okoa_wallets').update({
            pool_balance: Number(wallet.pool_balance) + Number(tip.amount),
            subscription_balance: newSubBalance,
            pending_charges: newPending
          }).eq('creator_id', tip.creator_id);
        }

        // 🔥 ADDED: SEND PUSH NOTIFICATION TO CREATOR
        try {
          const { data: creatorData } = await supabase
            .from('okoa_creators')
            .select('phone, full_name')
            .eq('id', tip.creator_id)
            .single();

          if (creatorData) {
            await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'https://growpesa.co.ke'}/api/push/send`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                phone: creatorData.phone,
                title: 'New Tip Received! 💸',
                body: `You just received a KES ${tip.amount} tip from a fan. Keep up the great work!`,
              }),
            });
          }
        } catch (pushErr) {
          console.error('Failed to send Okoa push', pushErr);
        }

        return NextResponse.json({ success: true, message: 'Okoa tip processed' });
      }
      return NextResponse.json({ success: true, message: 'Tip already processed' });
    }

    // 🔥 ROUTER 2: OKOA COMRADE RECHARGES
    if (reference.startsWith('OKOA-SUB-')) {
      const { data: recharge } = await supabase
        .from('okoa_recharges')
        .select('*')
        .eq('reference', reference)
        .single();

      if (recharge && recharge.status === 'PENDING') {
        await supabase.from('okoa_recharges').update({ status: 'COMPLETED' }).eq('reference', reference);

        // Fetch Wallet
        const { data: wallet } = await supabase
          .from('okoa_wallets')
          .select('*')
          .eq('creator_id', recharge.creator_id)
          .single();
        
        if (wallet) {
          let remainingRecharge = Number(recharge.amount);
          let currentPending = Number(wallet.pending_charges);
          let currentSub = Number(wallet.subscription_balance);

          // Pay off pending debt first (FIFO)
          if (currentPending > 0) {
            if (remainingRecharge >= currentPending) {
              remainingRecharge -= currentPending;
              currentPending = 0;
            } else {
              currentPending -= remainingRecharge;
              remainingRecharge = 0;
            }
          }

          // Add the rest to subscription
          currentSub += remainingRecharge;

          await supabase.from('okoa_wallets').update({
            pending_charges: currentPending,
            subscription_balance: currentSub
          }).eq('creator_id', recharge.creator_id);
        }

        return NextResponse.json({ success: true, message: 'Okoa recharge processed' });
      }
      return NextResponse.json({ success: true, message: 'Recharge already processed' });
    }

    // 🔥 ROUTER 3: GROWPESA TRANSACTIONS
    if (status === 'SUCCESS' || status === 'COMPLETED' || body.success === true) {
      
      const { data: ledgerItem } = await supabase
        .from('ledger_items')
        .select('*')
        .eq('code', reference)
        .single();

      if (ledgerItem && ledgerItem.status !== 'COMPLETED') {
        
        await supabase
          .from('ledger_items')
          .update({ status: 'COMPLETED' })
          .eq('id', ledgerItem.id);

        if (ledgerItem.type.includes('Deposit')) {
          const amt = Number(ledgerItem.amount);
          
          const { data: member } = await supabase.from('members').select('savings_balance, total_deposited').eq('phone', ledgerItem.phone).single();
          if (member) {
            await supabase.from('members').update({
              savings_balance: Number(member.savings_balance) + amt,
              total_deposited: Number(member.total_deposited) + amt
            }).eq('phone', ledgerItem.phone);
          }

          const { data: pool } = await supabase.from('treasury_pool').select('pool_balance').eq('id', 1).single();
          if (pool) {
            await supabase.from('treasury_pool').update({
              pool_balance: Number(pool.pool_balance) + amt
            }).eq('id', 1);
          }
        }

        return NextResponse.json({ success: true, message: 'GrowPesa deposit processed' });
      }
      return NextResponse.json({ success: true, message: 'GrowPesa deposit already processed' });
    }

    // If status is failed
    if (status === 'FAILED' || body.success === false) {
      await supabase.from('ledger_items').update({ status: 'FAILED' }).eq('code', reference);
      await supabase.from('okoa_contributions').update({ status: 'FAILED' }).eq('reference', reference);
      await supabase.from('okoa_recharges').update({ status: 'FAILED' }).eq('reference', reference);
    }

    return NextResponse.json({ success: true, message: 'Webhook processed' });

  } catch (error: any) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}