import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyMemberToken } from '@/lib/auth/jwt';

export const runtime = 'nodejs';

function calculateGWF(amount: number): number {
  if (amount < 50) return 0;
  if (amount <= 100) return 3;
  if (amount <= 500) return 25;
  if (amount <= 1000) return 30;
  if (amount <= 1500) return 30;
  if (amount <= 3000) return 40;
  if (amount <= 5000) return 45;
  if (amount <= 10000) return 65;
  if (amount <= 20000) return 80;
  if (amount <= 50000) return 100;
  if (amount <= 100000) return 125;
  return Math.max(Math.ceil(amount * 0.0025), 125);
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const payload = token ? await verifyMemberToken(token) : null;

    if (!payload || payload.app_role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const body = await req.json();
    const { action } = body;

    // ===== LEDGER ITEM APPROVE =====
    if (action === 'approve_ledger') {
      const item = body.item;
      if (!item?.id) return NextResponse.json({ error: 'Missing item' }, { status: 400 });

      const amt = Number(item.amount) || 0;
      const type = String(item.type || '');
      const phone = item.phone ? String(item.phone).trim() : '';

      let mainPool = 0;
      const { data: poolData } = await supabase
        .from('treasury_pool')
        .select('pool_balance')
        .eq('id', 1)
        .maybeSingle();
      if (poolData) mainPool = Number(poolData.pool_balance) || 0;

      let currentSavings = 0;
      let totalDeposited = 0;
      if (phone) {
        const { data: m } = await supabase
          .from('members')
          .select('savings_balance, total_deposited')
          .eq('phone', phone)
          .maybeSingle();
        if (m) {
          currentSavings = Number(m.savings_balance) || 0;
          totalDeposited = Number(m.total_deposited) || 0;
        }
      }

      if (type.includes('Loan Request') && phone) {
        const { data: history } = await supabase
          .from('ledger_items')
          .select('type, amount, status')
          .eq('phone', phone)
          .eq('status', 'COMPLETED');
        const borrowed = (history || [])
          .filter((h: any) => String(h.type).includes('Loan Request'))
          .reduce((s: number, h: any) => s + Number(h.amount), 0);
        const repaid = (history || [])
          .filter((h: any) => String(h.type).includes('Loan Repayment'))
          .reduce((s: number, h: any) => s + Number(h.amount), 0);
        if (borrowed > repaid) {
          return NextResponse.json(
            { error: `Member has an active loan of KES ${borrowed - repaid}.` },
            { status: 400 }
          );
        }
      }

      let poolUpdate: number | undefined = undefined;
      let newMemberSavings = currentSavings;

      if (type.includes('Deposit')) {
        poolUpdate = mainPool + amt;
        newMemberSavings = currentSavings + amt;
        totalDeposited += amt;
      } else if (type.includes('Withdrawal')) {
        const gwfFee = calculateGWF(amt);
        const netPayout = Math.max(0, amt - gwfFee);
        poolUpdate = Math.max(0, mainPool - netPayout);
      } else if (type.includes('Loan Request')) {
        const loanFee = amt * 0.05;
        const gwfFee = calculateGWF(amt);
        const netDisbursed = Math.max(0, amt - loanFee - gwfFee);
        if (mainPool - netDisbursed < mainPool * 0.15) {
          return NextResponse.json(
            { error: 'Approval denied — below 15% liquidity floor.' },
            { status: 400 }
          );
        }
        poolUpdate = Math.max(0, mainPool - netDisbursed);
      } else if (type.includes('Loan Repayment')) {
        poolUpdate = mainPool + amt;
      }

      await supabase.from('ledger_items').update({ status: 'COMPLETED' }).eq('id', String(item.id));
      if (poolUpdate !== undefined) {
        await supabase.from('treasury_pool').update({ pool_balance: poolUpdate }).eq('id', 1);
      }

      if (phone && type.includes('Deposit')) {
        await supabase
          .from('members')
          .update({ savings_balance: newMemberSavings, total_deposited: totalDeposited })
          .eq('phone', phone);
      }

      return NextResponse.json({ success: true, message: `Approved ${item.code}` });
    }

    // ===== LEDGER ITEM REJECT =====
    if (action === 'reject_ledger') {
      const item = body.item;
      if (!item?.id) return NextResponse.json({ error: 'Missing item' }, { status: 400 });

      await supabase.from('ledger_items').update({ status: 'REJECTED' }).eq('id', String(item.id));

      const type = String(item.type || '');
      const phone = item.phone ? String(item.phone).trim() : '';
      if (type.includes('Withdrawal') && phone) {
        const amt = Number(item.amount) || 0;
        const { data: m } = await supabase
          .from('members')
          .select('savings_balance')
          .eq('phone', phone)
          .maybeSingle();
        if (m) {
          await supabase
            .from('members')
            .update({ savings_balance: (Number(m.savings_balance) || 0) + amt })
            .eq('phone', phone);
        }
      }

      return NextResponse.json({ success: true, message: `Rejected ${item.code}` });
    }

    // ===== OKOA WITHDRAWAL APPROVE =====
    if (action === 'approve_okoa_withdrawal') {
      const w = body.withdrawal;
      if (!w?.id) return NextResponse.json({ error: 'Missing withdrawal' }, { status: 400 });

      const { error: wErr } = await supabase
        .from('okoa_withdrawals')
        .update({ status: 'COMPLETED' })
        .eq('id', w.id);
      if (wErr) throw new Error(wErr.message);

      const { data: wallet } = await supabase
        .from('okoa_wallets')
        .select('pool_balance')
        .eq('creator_id', w.creator_id)
        .maybeSingle();

      if (wallet) {
        await supabase
          .from('okoa_wallets')
          .update({ pool_balance: Math.max(0, Number(wallet.pool_balance) - Number(w.amount)) })
          .eq('creator_id', w.creator_id);
      }

      return NextResponse.json({ success: true, message: 'Okoa payout marked as paid' });
    }

    // ===== OKOA WITHDRAWAL REJECT =====
    if (action === 'reject_okoa_withdrawal') {
      const w = body.withdrawal;
      if (!w?.id) return NextResponse.json({ error: 'Missing withdrawal' }, { status: 400 });

      await supabase.from('okoa_withdrawals').update({ status: 'REJECTED' }).eq('id', w.id);
      return NextResponse.json({ success: true, message: 'Okoa payout rejected' });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    console.error('[admin/action]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}