import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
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

    const { name, phone: rawPhone, pin: rawPin, referralCode, isAdult } = await req.json();

    if (!name || String(name).trim().length < 2) {
      return NextResponse.json({ error: 'Full name is required' }, { status: 400 });
    }
    const cleanPhone = normalizePhone(rawPhone);
    const cleanPin = String(rawPin || '').trim();
    if (cleanPhone.length < 10) {
      return NextResponse.json({ error: 'Enter a valid 10-digit phone' }, { status: 400 });
    }
    if (cleanPin.length !== 4) {
      return NextResponse.json({ error: 'PIN must be 4 digits' }, { status: 400 });
    }
    if (!isAdult) {
      return NextResponse.json({ error: 'Confirm you are above 18.' }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from('members')
      .select('phone')
      .eq('phone', cleanPhone)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ error: 'Phone already registered.' }, { status: 409 });
    }

    let referredBy: string | null = null;
    if (referralCode && String(referralCode).trim()) {
      const { data: refData } = await supabase
        .from('members')
        .select('phone')
        .eq('referral_code', String(referralCode).trim())
        .maybeSingle();
      if (!refData) {
        return NextResponse.json({ error: 'Invalid referral code.' }, { status: 400 });
      }
      referredBy = refData.phone;
    }

    const newRefCode = generateReferralCode(name);

    const { error } = await supabase.from('members').insert({
      phone: cleanPhone,
      full_name: String(name).trim(),
      pin: cleanPin,
      role: 'member',
      savings_balance: 0,
      loan_limit: 0,
      total_deposited: 0,
      account_status: 'active',
      referred_by: referredBy,
      referrals_rewarded_count: 0,
      referral_code: newRefCode,
    });

    if (error) {
      return NextResponse.json({ error: error.message || 'Signup failed' }, { status: 500 });
    }

    // Auto-create MatchLab profile + Buy Me Soda (Okoa) account with current info
    await ensureMatchlabProfile(supabase, cleanPhone, String(name).trim());
    await ensureOkoaAccount(supabase, cleanPhone, String(name).trim());

    return NextResponse.json({
      success: true,
      phone: cleanPhone,
    });
  } catch (err: any) {
    console.error('[auth/signup]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}