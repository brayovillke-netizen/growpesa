import type { SupabaseClient } from '@supabase/supabase-js';

export function normalizePhone(raw: string): string {
  let p = String(raw || '').replace(/\s+/g, '').trim();
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('254')) p = '0' + p.slice(3);
  if (p.length === 9 && (p.startsWith('7') || p.startsWith('1'))) p = '0' + p;
  return p;
}

export async function ensureMatchlabProfile(
  supabase: SupabaseClient,
  rawPhone: string,
  fullName: string,
  avatarUrl?: string | null
) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;

  const { data: existing } = await supabase
    .from('matchlab_profiles')
    .select('*')
    .eq('phone', phone)
    .maybeSingle();

  if (existing) {
    if ((!existing.display_name || existing.display_name === 'Member') && fullName) {
      const { data: updated } = await supabase
        .from('matchlab_profiles')
        .update({ display_name: fullName })
        .eq('phone', phone)
        .select('*')
        .single();
      return updated || existing;
    }
    return existing;
  }

  const { data: created, error } = await supabase
    .from('matchlab_profiles')
    .insert({
      phone,
      display_name: fullName || 'Member',
      bio: '',
      city: '',
      pref_min_age: 18,
      pref_max_age: 60,
      max_distance_km: 50,
      is_active: true,
      profile_completed: false,
    })
    .select('*')
    .single();

  if (error) {
    console.error('[ensureMatchlabProfile]', error.message);
    return null;
  }
  return created;
}

export async function ensureOkoaAccount(
  supabase: SupabaseClient,
  rawPhone: string,
  fullName: string
) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;

  const alt = phone.startsWith('0')
    ? '254' + phone.slice(1)
    : phone.startsWith('254')
    ? '0' + phone.slice(3)
    : phone;

  const { data: existing } = await supabase
    .from('okoa_creators')
    .select('*')
    .in('phone', [phone, alt])
    .maybeSingle();

  if (existing) {
    const { data: w } = await supabase
      .from('okoa_wallets')
      .select('creator_id')
      .eq('creator_id', existing.id)
      .maybeSingle();
    if (!w) {
      await supabase.from('okoa_wallets').insert({ creator_id: existing.id });
    }
    return existing;
  }

  const base =
    String(fullName || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 12) || 'user';

  const digits = phone.replace(/\D/g, '').slice(-4) || String(Math.floor(1000 + Math.random() * 9000));
  let username = `${base}${digits}`.slice(0, 20);

  for (let i = 0; i < 5; i++) {
    const { data: taken } = await supabase
      .from('okoa_creators')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (!taken) break;
    username = `${base}${Math.floor(100 + Math.random() * 900)}`.slice(0, 20);
  }

  const { data: created, error } = await supabase
    .from('okoa_creators')
    .insert({
      full_name: fullName || 'Creator',
      username,
      email: '',
      phone,
      password: '',
    })
    .select('*')
    .single();

  if (error) {
    console.error('[ensureOkoaAccount]', error.message);
    return null;
  }

  await supabase.from('okoa_wallets').insert({ creator_id: created.id });
  return created;
}