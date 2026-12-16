import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { signOkoaToken } from '@/lib/auth/jwt';
import { hashPassword } from '@/lib/auth/password';

export const runtime = 'nodejs';

function normalizePhone(raw: string): string {
  let p = String(raw || '').replace(/\s+/g, '').trim();
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('254')) p = '0' + p.slice(3);
  if (p.length === 9 && (p.startsWith('7') || p.startsWith('1'))) p = '0' + p;
  return p;
}

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const body = await req.json();
    const { full_name, username, email, phone: rawPhone, password } = body;

    if (!full_name || String(full_name).trim().length < 2) {
      return NextResponse.json({ error: 'Full name is required.' }, { status: 400 });
    }
    const cleanUsername = String(username || '').toLowerCase().replace(/\s+/g, '');
    if (!cleanUsername || cleanUsername.length < 3) {
      return NextResponse.json({ error: 'Username must be at least 3 characters.' }, { status: 400 });
    }
    if (!email || !String(email).includes('@')) {
      return NextResponse.json({ error: 'Valid email is required.' }, { status: 400 });
    }
    const cleanPhone = normalizePhone(rawPhone);
    if (cleanPhone.length < 10) {
      return NextResponse.json({ error: 'Enter a valid 10-digit phone.' }, { status: 400 });
    }
    if (!password || String(password).length < 4) {
      return NextResponse.json({ error: 'Password must be at least 4 characters.' }, { status: 400 });
    }

    // Auto-created account at GrowPesa signup — block duplicate registration for same phone
    const altPhone = cleanPhone.startsWith('0')
      ? '254' + cleanPhone.slice(1)
      : cleanPhone.startsWith('254')
      ? '0' + cleanPhone.slice(3)
      : cleanPhone;

    const { data: phoneExisting } = await supabase
      .from('okoa_creators')
      .select('id')
      .in('phone', [cleanPhone, altPhone])
      .maybeSingle();

    if (phoneExisting) {
      return NextResponse.json(
        {
          error:
            'This phone already has a Buy Me Soda account. Open Buy Me Soda from your GrowPesa dashboard to set your login details.',
        },
        { status: 409 }
      );
    }

    const { data: existing } = await supabase
      .from('okoa_creators')
      .select('username')
      .eq('username', cleanUsername)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ error: 'Username is already taken.' }, { status: 409 });
    }

    const { data, error } = await supabase
      .from('okoa_creators')
      .insert({
        full_name: String(full_name).trim(),
        username: cleanUsername,
        email: String(email).trim(),
        phone: cleanPhone,
        password: hashPassword(String(password)),
      })
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Registration failed' }, { status: 500 });
    }

    await supabase.from('okoa_wallets').insert({ creator_id: data.id });

    const token = await signOkoaToken(data.id, data.phone);

    return NextResponse.json({
      success: true,
      token,
      creator: {
        id: data.id,
        full_name: data.full_name,
        username: data.username,
        email: data.email,
        phone: data.phone,
        avatar_url: data.avatar_url,
        has_password: true,
      },
    });
  } catch (err: any) {
    console.error('[okoa/register]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}