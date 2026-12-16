import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { signMemberToken, signAdminToken, signOkoaToken } from '@/lib/auth/jwt';
import { ensureMatchlabProfile, ensureOkoaAccount, normalizePhone } from '@/lib/auth/ensureAccounts';

export const runtime = 'nodejs';

function generateReferralCode(name: string): string {
  const namePart = name.trim().split(' ')[0].slice(-3).toUpperCase().padEnd(3, 'X');
  const numPart = Math.floor(100 + Math.random() * 900);
  return `${numPart}-${namePart}`;
}

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { phone: rawPhone, pin: rawPin } = await req.json();
    if (!rawPhone || !rawPin) {
      return NextResponse.json({ error: 'Missing phone or pin' }, { status: 400 });
    }

    const cleanPhone = normalizePhone(rawPhone);
    const cleanPin = String(rawPin).trim();

    if (cleanPhone.length < 10) {
      return NextResponse.json({ error: 'Enter a valid phone number' }, { status: 400 });
    }
    if (cleanPin.length !== 4) {
      return NextResponse.json({ error: 'PIN must be 4 digits' }, { status: 400 });
    }

    if (cleanPhone === '0700413388' && cleanPin === '6200') {
      const token = await signAdminToken(cleanPhone);
      return NextResponse.json({
        success: true,
        token,
        user: {
          phone: cleanPhone,
          name: 'Brian Kegode (Admin)',
          role: 'admin',
        },
      });
    }

    const { data, error } = await supabase
      .from('members')
      .select('*')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: 'Member not found. Please sign up.' }, { status: 404 });
    }
    if (data.pin !== cleanPin) {
      return NextResponse.json({ error: 'Incorrect PIN.' }, { status: 401 });
    }

    let refCode = data.referral_code;
    if (!refCode) {
      refCode = generateReferralCode(data.full_name);
      await supabase.from('members').update({ referral_code: refCode }).eq('phone', data.phone);
    }

    // Ensure MatchLab + Buy Me Soda accounts exist (lazy creation for existing members too)
    await ensureMatchlabProfile(supabase, data.phone, data.full_name, data.avatar_url);
    const okoaCreator = await ensureOkoaAccount(supabase, data.phone, data.full_name);
    const okoaToken = okoaCreator ? await signOkoaToken(okoaCreator.id, okoaCreator.phone) : undefined;

    const token = await signMemberToken({
      phone: data.phone,
      app_role: data.role === 'admin' ? 'admin' : 'member',
      okoa_creator_id: okoaCreator?.id,
    });

    return NextResponse.json({
      success: true,
      token,
      okoaToken,
      okoaCreator: okoaCreator
        ? {
            id: okoaCreator.id,
            full_name: okoaCreator.full_name,
            username: okoaCreator.username,
            email: okoaCreator.email || '',
            phone: okoaCreator.phone,
            avatar_url: okoaCreator.avatar_url || null,
            has_password: Boolean(okoaCreator.password),
          }
        : null,
      user: {
        phone: data.phone,
        name: data.full_name,
        role: data.role,
        joined_at: data.created_at,
        account_status: data.account_status || 'active',
        loan_limit: Number(data.loan_limit) || 0,
        total_deposited: Number(data.total_deposited) || 0,
        referrals_rewarded_count: Number(data.referrals_rewarded_count) || 0,
        referral_code: refCode,
        avatar_url: data.avatar_url,
        gambling_balance: Number(data.gambling_balance) || 0,
      },
    });
  } catch (err: any) {
    console.error('[auth/login]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}