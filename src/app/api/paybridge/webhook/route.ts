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
      'data.reference', 'reference', 'TransactionReference', 
      'data.transaction.reference', 'external_reference'
    ]);
    const rawStatus: string | undefined = dig(body, [
      'data.status', 'status', 'transaction.status'
    ]);
    const status = (rawStatus || '').toString().toUpperCase();
    
    const isSuccess = status === 'SUCCESS' || status === 'COMPLETED' || status === 'SUCCESSFUL' || body.success === true;
    const isFailed = status === 'FAILED' || status === 'CANCELLED' || body.success === false;

    const lookupRef = reference || '';

    if (!lookupRef) return NextResponse.json({ error: 'No reference' }, { status: 400 });

    // ── ROUTER 1 & 2: OKOA TIPS & RECHARGES ──
    // Check tips by paybridge_ref OR original reference
    let { data: tip } = await supabase.from('okoa_contributions').select('*').eq('paybridge_ref', lookupRef).maybeSingle();
    if (!tip) { const res = await supabase.from('okoa_contributions').select('*').eq('reference', lookupRef).maybeSingle(); tip = res.data; }
    
    if (tip && tip.status === 'PENDING') {
      if (isFailed) {
        await supabase.from('okoa_contributions').update({ status: 'FAILED' }).eq('id', tip.id);
        return NextResponse.json({ success: true, message: 'Tip failed' });
      }
      await supabase.from('okoa_contributions').update({ status: 'COMPLETED' }).eq('id', tip.id);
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

    // Check recharges by paybridge_ref OR original reference
    let { data: recharge } = await supabase.from('okoa_recharges').select('*').eq('paybridge_ref', lookupRef).maybeSingle();
    if (!recharge) { const res = await supabase.from('okoa_recharges').select('*').eq('reference', lookupRef).maybeSingle(); recharge = res.data; }
    
    if (recharge && recharge.status === 'PENDING') {
      if (isFailed) {
        await supabase.from('okoa_recharges').update({ status: 'FAILED' }).eq('id', recharge.id);
        return NextResponse.json({ success: true, message: 'Recharge failed' });
      }
      await supabase.from('okoa_recharges').update({ status: 'COMPLETED' }).eq('id', recharge.id);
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

    // ── ROUTER 3: GROWPESA ──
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
      console.warn('⚠️ Webhook: no matching row found for', lookupRef);
      return NextResponse.json({ success: true, message: 'No matching row' });
    }

    if (isFailed) {
      await supabase.from('ledger_items').update({ status: 'FAILED' }).eq('id', ledgerItem.id);
      return NextResponse.json({ success: true, message: 'Marked failed' });
    }

    if (isSuccess && ledgerItem.status !== 'COMPLETED') {
      await supabase.from('ledger_items').update({ status: 'COMPLETED' }).eq('id', ledgerItem.id);

      if (String(ledgerItem.type).includes('Deposit')) {
        const amt = Number(ledgerItem.amount);
        
        // Handle phone matching for both 07... and 2547... formats
        const phoneStr = String(ledgerItem.phone || '');
        const altPhone = phoneStr.startsWith('0') ? '254' + phoneStr.substring(1) : phoneStr;
        
        const { data: member } = await supabase
          .from('members')
          .select('savings_balance, total_deposited')
          .or(`phone.eq.${phoneStr},phone.eq.${altPhone}`)
          .maybeSingle();

        if (member) {
          await supabase.from('members').update({
            savings_balance: Number(member.savings_balance) + amt,
            total_deposited: Number(member.total_deposited) + amt,
          }).eq('phone', member.phone || phoneStr);
        }
        
        const { data: pool } = await supabase.from('treasury_pool').select('pool_balance').eq('id', 1).single();
        if (pool) {
          await supabase.from('treasury_pool').update({ pool_balance: Number(pool.pool_balance) + amt }).eq('id', 1);
        }
      }
      return NextResponse.json({ success: true, message: 'GrowPesa processed' });
    }

    return NextResponse.json({ success: true, message: 'Webhook processed' });
  } catch (error: any) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}