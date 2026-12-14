import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { signMemberToken, signAdminToken } from '@/lib/auth/jwt';

export const runtime = 'nodejs';

function normalizePhone(raw: string): string {
  let p = String(raw || '').replace(/\s+/g, '').trim();
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('254')) p = '0' + p.slice(3);
  if (p.length === 9 && (p.startsWith('7') || p.startsWith('1'))) p = '0' + p;
  return p;
}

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

    // Admin special case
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

    // Regular member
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

    // Include Okoa creator ID if this member has an Okoa account
    const { data: okoaCreator } = await supabase
      .from('okoa_creators')
      .select('id')
      .eq('phone', data.phone)
      .maybeSingle();

    const token = await signMemberToken({
      phone: data.phone,
      app_role: data.role === 'admin' ? 'admin' : 'member',
      okoa_creator_id: okoaCreator?.id,
    });

    return NextResponse.json({
      success: true,
      token,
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