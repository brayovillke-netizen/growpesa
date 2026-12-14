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
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const body = await readBody(req);
    console.log('🚨 PAYBRIDGE WEBHOOK HIT:', JSON.stringify(body));

    const reference: string | undefined = dig(body, [
      'data.reference', 'reference', 'TransactionReference',
      'data.transaction.reference', 'external_reference',
    ]);
    const rawStatus: string | undefined = dig(body, [
      'data.status', 'status', 'transaction.status',
    ]);
    const status = (rawStatus || '').toString().toUpperCase();

    const isSuccess = status === 'SUCCESS' || status === 'COMPLETED' || status === 'SUCCESSFUL' || body.success === true;
    const isFailed = status === 'FAILED' || status === 'CANCELLED' || body.success === false;

    const lookupRef = reference || '';
    if (!lookupRef) return NextResponse.json({ error: 'No reference' }, { status: 400 });

    // ===== MATCHLAB SUBSCRIPTION (ML-SUB-) =====
    const { data: mlSub } = await supabase
      .from('matchlab_subscriptions')
      .select('*')
      .or(`paybridge_ref.eq.${lookupRef},reference.eq.${lookupRef}`)
      .maybeSingle();

    if (mlSub) {
      if (mlSub.status !== 'PENDING') {
        return NextResponse.json({ success: true, message: 'MatchLab subscription already processed' });
      }
      if (isFailed) {
        await supabase
          .from('matchlab_subscriptions')
          .update({ status: 'FAILED' })
          .eq('id', mlSub.id);
        return NextResponse.json({ success: true, message: 'MatchLab subscription failed' });
      }
      if (isSuccess) {
        const days = mlSub.plan === 'weekly' ? 7 : 30;
        const now = new Date();

        const { data: prof } = await supabase
          .from('matchlab_profiles')
          .select('premium_until')
          .eq('phone', mlSub.phone)
          .maybeSingle();

        let baseDate = now;
        if (prof?.premium_until && new Date(prof.premium_until) > now) {
          baseDate = new Date(prof.premium_until);
        }
        const expires = new Date(baseDate.getTime() + days * 86400000);

        if (prof) {
          await supabase
            .from('matchlab_profiles')
            .update({
              is_premium: true,
              premium_until: expires.toISOString(),
              premium_plan: mlSub.plan,
              updated_at: now.toISOString(),
            })
            .eq('phone', mlSub.phone);
        }

        await supabase
          .from('matchlab_subscriptions')
          .update({
            status: 'COMPLETED',
            starts_at: now.toISOString(),
            expires_at: expires.toISOString(),
          })
          .eq('id', mlSub.id);

        const { data: pool } = await supabase
          .from('matchlab_pool')
          .select('pool_balance')
          .eq('id', 1)
          .maybeSingle();

        if (pool) {
          await supabase
            .from('matchlab_pool')
            .update({
              pool_balance: Number(pool.pool_balance) + Number(mlSub.amount),
              updated_at: now.toISOString(),
            })
            .eq('id', 1);
        } else {
          await supabase
            .from('matchlab_pool')
            .insert({ id: 1, pool_balance: Number(mlSub.amount) });
        }

        return NextResponse.json({ success: true, message: 'MatchLab subscription activated' });
      }
      return NextResponse.json({ success: true, message: 'MatchLab subscription pending' });
    }

    // ===== GAME TOP-UP =====
    const { data: gameTx } = await supabase
      .from('game_transactions')
      .select('*')
      .or(`paybridge_ref.eq.${lookupRef},reference.eq.${lookupRef}`)
      .maybeSingle();

    if (gameTx) {
      if (gameTx.status !== 'PENDING') {
        return NextResponse.json({ success: true, message: 'Game tx already processed' });
      }
      if (isFailed) {
        await supabase.from('game_transactions').update({ status: 'FAILED' }).eq('id', gameTx.id);
        return NextResponse.json({ success: true, message: 'Game topup failed' });
      }
      if (isSuccess) {
        await supabase.from('game_transactions').update({ status: 'COMPLETED' }).eq('id', gameTx.id);

        const phoneStr = String(gameTx.phone || '');
        const altPhone = phoneStr.startsWith('0') ? '254' + phoneStr.slice(1) : phoneStr;

        const { data: member } = await supabase
          .from('members')
          .select('gambling_balance')
          .or(`phone.eq.${phoneStr},phone.eq.${altPhone}`)
          .maybeSingle();

        if (member) {
          await supabase
            .from('members')
            .update({ gambling_balance: Number(member.gambling_balance || 0) + Number(gameTx.amount) })
            .or(`phone.eq.${phoneStr},phone.eq.${altPhone}`);
        }
        return NextResponse.json({ success: true, message: 'Game topup completed' });
      }
      return NextResponse.json({ success: true, message: 'Game tx pending, no action' });
    }

    // ===== OKOA TIP =====
    const { data: tip } = await supabase
      .from('okoa_contributions')
      .select('*')
      .or(`paybridge_ref.eq.${lookupRef},reference.eq.${lookupRef}`)
      .maybeSingle();

    if (tip && tip.status === 'PENDING') {
      if (isFailed) {
        await supabase.from('okoa_contributions').update({ status: 'FAILED' }).eq('id', tip.id);
        return NextResponse.json({ success: true, message: 'Tip failed' });
      }
      if (isSuccess) {
        await supabase.from('okoa_contributions').update({ status: 'COMPLETED' }).eq('id', tip.id);

        const { data: wallet } = await supabase
          .from('okoa_wallets')
          .select('*')
          .eq('creator_id', tip.creator_id)
          .single();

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
                body: `You just received KES ${tip.amount} from a fan!`,
              }),
            });
          }
        } catch (pushErr) {
          console.error('Tip push failed', pushErr);
        }
        return NextResponse.json({ success: true, message: 'Okoa tip processed' });
      }
    }

    // ===== OKOA RECHARGE =====
    const { data: recharge } = await supabase
      .from('okoa_recharges')
      .select('*')
      .or(`paybridge_ref.eq.${lookupRef},reference.eq.${lookupRef}`)
      .maybeSingle();

    if (recharge && recharge.status === 'PENDING') {
      if (isFailed) {
        await supabase.from('okoa_recharges').update({ status: 'FAILED' }).eq('id', recharge.id);
        return NextResponse.json({ success: true, message: 'Recharge failed' });
      }
      if (isSuccess) {
        await supabase.from('okoa_recharges').update({ status: 'COMPLETED' }).eq('id', recharge.id);

        const { data: wallet } = await supabase
          .from('okoa_wallets')
          .select('*')
          .eq('creator_id', recharge.creator_id)
          .single();

        if (wallet) {
          let rem = Number(recharge.amount);
          let pend = Number(wallet.pending_charges);
          let sub = Number(wallet.subscription_balance);
          if (pend > 0) {
            if (rem >= pend) { rem -= pend; pend = 0; }
            else { pend -= rem; rem = 0; }
          }
          sub += rem;
          await supabase.from('okoa_wallets').update({
            pending_charges: pend,
            subscription_balance: sub,
          }).eq('creator_id', recharge.creator_id);
        }
        return NextResponse.json({ success: true, message: 'Okoa recharge processed' });
      }
    }

    // ===== GROWPESA LEDGER =====
    const { data: ledgerItem } = await supabase
      .from('ledger_items')
      .select('*')
      .or(`code.eq.${lookupRef},paybridge_ref.eq.${lookupRef}`)
      .maybeSingle();

    if (ledgerItem && ledgerItem.status !== 'COMPLETED' && ledgerItem.status !== 'FAILED') {
      if (isFailed) {
        await supabase.from('ledger_items').update({ status: 'FAILED' }).eq('id', ledgerItem.id);
        return NextResponse.json({ success: true, message: 'GrowPesa tx failed' });
      }
      if (isSuccess) {
        await supabase.from('ledger_items').update({ status: 'COMPLETED' }).eq('id', ledgerItem.id);

        if (String(ledgerItem.type).includes('Deposit')) {
          const amt = Number(ledgerItem.amount);
          const phoneStr = String(ledgerItem.phone || '');
          const altPhone = phoneStr.startsWith('0') ? '254' + phoneStr.slice(1) : phoneStr;

          const { data: member } = await supabase
            .from('members')
            .select('savings_balance, total_deposited')
            .or(`phone.eq.${phoneStr},phone.eq.${altPhone}`)
            .maybeSingle();

          if (member) {
            await supabase.from('members').update({
              savings_balance: Number(member.savings_balance) + amt,
              total_deposited: Number(member.total_deposited) + amt,
            }).or(`phone.eq.${phoneStr},phone.eq.${altPhone}`);
          }

          const { data: pool } = await supabase
            .from('treasury_pool')
            .select('pool_balance')
            .eq('id', 1)
            .single();
          if (pool) {
            await supabase
              .from('treasury_pool')
              .update({ pool_balance: Number(pool.pool_balance) + amt })
              .eq('id', 1);
          }
        }
        return NextResponse.json({ success: true, message: 'GrowPesa tx completed' });
      }
    }

    return NextResponse.json({ success: true, message: 'Webhook no-op' });
  } catch (error: any) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}