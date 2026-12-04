import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

async function readBody(req: Request): Promise<any> {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  const raw = await req.text();
  if (!raw) return {};
  if (ct.includes('application/json')) {
    try { return JSON.parse(raw); } catch { return {}; }
  }
  try { return JSON.parse(raw); } catch {
    try { return Object.fromEntries(new URLSearchParams(raw)); } catch { return {}; }
  }
}

function dig(obj: any, paths: string[]): any {
  for (const p of paths) {
    const parts = p.split('.');
    let cur = obj;
    let ok = true;
    for (const part of parts) {
      if (cur == null || typeof cur !== 'object') { ok = false; break; }
      cur = cur[part];
    }
    if (ok && cur !== undefined && cur !== null) return cur;
  }
  return undefined;
}

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const body = await readBody(req);
    console.log('🚨 PAYBRIDGE WEBHOOK HIT:', JSON.stringify(body));

    const reference: string | undefined = dig(body, [
      'reference', 'data.reference', 'TransactionReference', 'transactionReference',
      'data.transaction.reference', 'transaction.reference', 'external_reference',
    ]);
    const pbRef: string | undefined = dig(body, [
      'id', 'data.id', 'data.reference', 'checkout_id', 'data.checkout_id',
    ]);
    const rawStatus: string | undefined = dig(body, [
      'status', 'data.status', 'transaction.status', 'data.transaction.status',
      'ResultCode', 'result_code', 'state',
    ]);
    
    const status = (rawStatus || '').toString().toUpperCase();
    const isSuccess = status === 'SUCCESS' || status === 'COMPLETED' || status === 'SUCCESSFUL' || body.success === true;
    const isFailed = status === 'FAILED' || status === 'CANCELLED' || body.success === false;

    const lookupRef = reference || pbRef || '';

    if (!lookupRef) return NextResponse.json({ error: 'No reference' }, { status: 400 });

    // ── ROUTER 1: OKOA TIPS ──
    if (lookupRef.startsWith('OKOA-TIP-')) {
      const { data: tip } = await supabase.from('okoa_contributions').select('*').eq('reference', lookupRef).single();
      if (tip && tip.status === 'PENDING') {
        if (isFailed) {
          await supabase.from('okoa_contributions').update({ status: 'FAILED' }).eq('reference', lookupRef);
          return NextResponse.json({ success: true, message: 'Tip failed' });
        }
        await supabase.from('okoa_contributions').update({ status: 'COMPLETED' }).eq('reference', lookupRef);
        const { data: wallet } = await supabase.from('okoa_wallets').select('*').eq('creator_id', tip.creator_id).single();
        if (wallet) {
          const fee = Number(tip.amount) * 0.05;
          let newSub = Number(wallet.subscription_balance);
          let newPending = Number(wallet.pending_charges);
          if (newSub >= fee) newSub -= fee;
          else { newPending += (fee - newSub); newSub = 0; }
          await supabase.from('okoa_wallets').update({
            pool_balance: Number(wallet.pool_balance) + Number(tip.amount),
            subscription_balance: newSub,
            pending_charges: newPending,
          }).eq('creator_id', tip.creator_id);
        }
        return NextResponse.json({ success: true, message: 'Okoa tip processed' });
      }
      return NextResponse.json({ success: true, message: 'Tip already processed' });
    }

    // ── ROUTER 2: OKOA RECHARGES ──
    if (lookupRef.startsWith('OKOA-SUB-')) {
      const { data: recharge } = await supabase.from('okoa_recharges').select('*').eq('reference', lookupRef).single();
      if (recharge && recharge.status === 'PENDING') {
        if (isFailed) {
          await supabase.from('okoa_recharges').update({ status: 'FAILED' }).eq('reference', lookupRef);
          return NextResponse.json({ success: true, message: 'Recharge failed' });
        }
        await supabase.from('okoa_recharges').update({ status: 'COMPLETED' }).eq('reference', lookupRef);
        const { data: wallet } = await supabase.from('okoa_wallets').select('*').eq('creator_id', recharge.creator_id).single();
        if (wallet) {
          let rem = Number(recharge.amount);
          let pend = Number(wallet.pending_charges);
          let sub = Number(wallet.subscription_balance);
          if (pend > 0) {
            if (rem >= pend) { rem -= pend; pend = 0; }
            else { pend -= rem; rem = 0; }
          }
          sub += rem;
          await supabase.from('okoa_wallets').update({ pending_charges: pend, subscription_balance: sub }).eq('creator_id', recharge.creator_id);
        }
        return NextResponse.json({ success: true, message: 'Okoa recharge processed' });
      }
      return NextResponse.json({ success: true, message: 'Recharge already processed' });
    }

    // ── ROUTER 3: GROWPESA ──
    // Search by code OR paybridge_ref
    let ledgerItem: any = null;
    
    if (lookupRef) {
      const { data } = await supabase.from('ledger_items').select('*').eq('code', lookupRef).maybeSingle();
      if (data) ledgerItem = data;
    }
    if (!ledgerItem && lookupRef) {
      const { data } = await supabase.from('ledger_items').select('*').eq('paybridge_ref', lookupRef).maybeSingle();
      if (data) ledgerItem = data;
    }

    if (!ledgerItem) {
      console.warn('⚠️ Webhook: no ledger row matched', { lookupRef, status });
      return NextResponse.json({ success: true, message: 'No matching ledger row' });
    }

    if (isFailed) {
      await supabase.from('ledger_items').update({ status: 'FAILED' }).eq('id', ledgerItem.id);
      return NextResponse.json({ success: true, message: 'Marked failed' });
    }

    if (isSuccess && ledgerItem.status !== 'COMPLETED') {
      await supabase.from('ledger_items').update({ status: 'COMPLETED' }).eq('id', ledgerItem.id);

      if (String(ledgerItem.type).includes('Deposit')) {
        const amt = Number(ledgerItem.amount);
        const { data: member } = await supabase.from('members').select('savings_balance, total_deposited').eq('phone', ledgerItem.phone).single();
        if (member) {
          await supabase.from('members').update({
            savings_balance: Number(member.savings_balance) + amt,
            total_deposited: Number(member.total_deposited) + amt,
          }).eq('phone', ledgerItem.phone);
        }
        const { data: pool } = await supabase.from('treasury_pool').select('pool_balance').eq('id', 1).single();
        if (pool) {
          await supabase.from('treasury_pool').update({ pool_balance: Number(pool.pool_balance) + amt }).eq('id', 1);
        }
      }
      return NextResponse.json({ success: true, message: 'GrowPesa deposit processed' });
    }

    return NextResponse.json({ success: true, message: 'Webhook processed' });
  } catch (error: any) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}