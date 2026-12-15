import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyMemberToken } from '@/lib/auth/jwt';

export const runtime = 'nodejs';

export async function GET(req: Request) {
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

    const [
      poolRes,
      ledgerRes,
      membersRes,
      okoaWithdrawalsRes,
      okoaCreatorsRes,
      okoaWalletsRes,
      okoaTipsRes,
    ] = await Promise.all([
      supabase.from('treasury_pool').select('*').eq('id', 1).maybeSingle(),
      supabase.from('ledger_items').select('*').order('created_at', { ascending: false }).limit(300),
      supabase.from('members').select('*').order('full_name'),
      supabase.from('okoa_withdrawals').select('*').eq('status', 'PENDING').order('created_at', { ascending: false }),
      supabase.from('okoa_creators').select('*').order('created_at', { ascending: false }),
      supabase.from('okoa_wallets').select('*'),
      supabase.from('okoa_contributions').select('*').order('created_at', { ascending: false }).limit(50),
    ]);

    if (membersRes.error) console.error('[admin/overview] members error:', membersRes.error.message);
    if (poolRes.error) console.error('[admin/overview] pool error:', poolRes.error.message);

    const walletsByCreator: Record<string, any> = {};
    (okoaWalletsRes.data || []).forEach((w: any) => {
      walletsByCreator[w.creator_id] = w;
    });

    const creatorsById: Record<string, any> = {};
    (okoaCreatorsRes.data || []).forEach((c: any) => {
      creatorsById[c.id] = c;
    });

    const okoaCreators = (okoaCreatorsRes.data || []).map((c: any) => ({
      ...c,
      okoa_wallets: walletsByCreator[c.id] || null,
    }));

    const okoaWithdrawals = (okoaWithdrawalsRes.data || []).map((w: any) => ({
      ...w,
      okoa_creators: creatorsById[w.creator_id]
        ? {
            full_name: creatorsById[w.creator_id].full_name,
            phone: creatorsById[w.creator_id].phone,
          }
        : null,
    }));

    const okoaTips = (okoaTipsRes.data || []).map((t: any) => ({
      ...t,
      okoa_creators: creatorsById[t.creator_id]
        ? { full_name: creatorsById[t.creator_id].full_name }
        : null,
    }));

    return NextResponse.json({
      success: true,
      poolBalance: Number(poolRes.data?.pool_balance) || 0,
      queue: ledgerRes.data || [],
      members: membersRes.data || [],
      okoaWithdrawals,
      okoaCreators,
      okoaTips,
    });
  } catch (err: any) {
    console.error('[admin/overview]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}