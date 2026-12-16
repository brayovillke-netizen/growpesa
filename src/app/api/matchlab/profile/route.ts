import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizePhone, altPhone } from '@/lib/matchlab/phone';
import { ensureMatchlabProfile } from '@/lib/auth/ensureAccounts';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { searchParams } = new URL(req.url);
    const rawPhone = searchParams.get('phone');
    if (!rawPhone) return NextResponse.json({ error: 'Missing phone' }, { status: 400 });

    const phone = normalizePhone(rawPhone);

    const { data: member } = await supabase
      .from('members')
      .select('full_name, avatar_url, phone, savings_balance, gambling_balance')
      .or(`phone.eq.${phone},phone.eq.${altPhone(phone)}`)
      .maybeSingle();

    let { data: profile } = await supabase
      .from('matchlab_profiles')
      .select('*')
      .eq('phone', phone)
      .maybeSingle();

    // Lazy-create for existing members who signed up before auto-profiles
    if (!profile) {
      profile = await ensureMatchlabProfile(supabase, phone, member?.full_name || 'Member', member?.avatar_url);
    }

    const isPremium = !!profile && (
      (profile.premium_until && new Date(profile.premium_until) > new Date()) ||
      (profile.is_premium && !profile.premium_until)
    );

    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });

    let likesUsed = 0;
    let photosUsed = 0;
    if (profile) {
      const { data: usageRow } = await supabase
        .from('matchlab_daily_usage')
        .select('likes_used, photos_used')
        .eq('phone', phone)
        .eq('usage_date', todayStr)
        .maybeSingle();
      likesUsed = Number(usageRow?.likes_used) || 0;
      photosUsed = Number(usageRow?.photos_used) || 0;
    }

    const complete = Boolean(profile?.age && profile?.gender && profile?.looking_for);

    return NextResponse.json({
      success: true,
      profile: profile || null,
      profileCompleted: complete,
      isPremium,
      premiumUntil: profile?.premium_until || null,
      usage: {
        likesUsed,
        photosUsed,
        likesLimit: isPremium ? null : 5,
        photosLimit: isPremium ? null : 2,
      },
      member: member
        ? {
            name: member.full_name,
            avatar_url: member.avatar_url,
            savings_balance: Number(member.savings_balance) || 0,
            gambling_balance: Number(member.gambling_balance) || 0,
          }
        : null,
    });
  } catch (err: any) {
    console.error('[matchlab/profile GET]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const body = await req.json();
    const {
      phone: rawPhone,
      display_name,
      age,
      gender,
      looking_for,
      bio,
      city,
      lat,
      lng,
      pref_min_age,
      pref_max_age,
      max_distance_km,
    } = body;

    if (!rawPhone) return NextResponse.json({ error: 'Missing phone' }, { status: 400 });
    if (!display_name || String(display_name).trim().length < 2) {
      return NextResponse.json({ error: 'Display name is required' }, { status: 400 });
    }

    let ageNum: number | null = null;
    if (age !== null && age !== undefined && String(age).trim() !== '') {
      ageNum = Number(age);
      if (isNaN(ageNum) || ageNum < 18 || ageNum > 100) {
        return NextResponse.json({ error: 'Age must be between 18 and 100' }, { status: 400 });
      }
    }

    const genderVal = gender && String(gender).trim() !== '' ? String(gender) : null;
    if (genderVal && !['male', 'female', 'other'].includes(genderVal)) {
      return NextResponse.json({ error: 'Invalid gender' }, { status: 400 });
    }

    const lookingVal = looking_for && String(looking_for).trim() !== '' ? String(looking_for) : null;
    if (lookingVal && !['male', 'female', 'any'].includes(lookingVal)) {
      return NextResponse.json({ error: 'Invalid looking_for' }, { status: 400 });
    }

    const minAge = Number(pref_min_age) || 18;
    const maxAge = Number(pref_max_age) || 60;
    const maxDist = Number(max_distance_km) || 50;

    const phone = normalizePhone(rawPhone);

    const latNum = lat !== null && lat !== undefined && lat !== '' ? Number(lat) : null;
    const lngNum = lng !== null && lng !== undefined && lng !== '' ? Number(lng) : null;

    const { data, error } = await supabase.rpc('matchlab_upsert_profile', {
      p_phone: phone,
      p_display_name: String(display_name).trim(),
      p_age: ageNum,
      p_gender: genderVal,
      p_looking_for: lookingVal,
      p_bio: String(bio || '').trim(),
      p_city: String(city || '').trim(),
      p_lat: latNum,
      p_lng: lngNum,
      p_pref_min_age: minAge,
      p_pref_max_age: maxAge,
      p_max_distance_km: maxDist,
    });

    if (error) throw new Error(error.message);
    if (!data?.success) throw new Error(data?.error || 'Failed to save profile');

    return NextResponse.json({
      success: true,
      profile: data.profile,
    });
  } catch (err: any) {
    console.error('[matchlab/profile POST]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}