import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyMemberToken, signOkoaToken } from '@/lib/auth/jwt';
import { ensureOkoaAccount } from '@/lib/auth/ensureAccounts';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const payload = token ? await verifyMemberToken(token) : null;

    if (!payload || !payload.phone) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: member } = await supabase
      .from('members')
      .select('full_name, phone, avatar_url')
      .eq('phone', payload.phone)
      .maybeSingle();

    const creator = await ensureOkoaAccount(supabase, payload.phone, member?.full_name || 'Creator');
    if (!creator) {
      return NextResponse.json({ error: 'Could not load Buy Me Soda account' }, { status: 500 });
    }

    const okoaToken = await signOkoaToken(creator.id, creator.phone);

    return NextResponse.json({
      success: true,
      token: okoaToken,
      creator: {
        id: creator.id,
        full_name: creator.full_name,
        username: creator.username,
        email: creator.email || '',
        phone: creator.phone,
        avatar_url: creator.avatar_url || null,
        has_password: Boolean(creator.password),
      },
    });
  } catch (err: any) {
    console.error('[okoa/session]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}