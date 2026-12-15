import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { signOkoaToken } from '@/lib/auth/jwt';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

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

    const { phone: rawPhone, password } = await req.json();
    if (!rawPhone || !password) {
      return NextResponse.json({ error: 'Missing phone or password' }, { status: 400 });
    }

    const phone = normalizePhone(rawPhone);

    const { data, error } = await supabase
      .from('okoa_creators')
      .select('*')
      .eq('phone', phone)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: 'Invalid phone number or password.' }, { status: 401 });
    }

    const check = verifyPassword(String(password), data.password);
    if (!check.ok) {
      return NextResponse.json({ error: 'Invalid phone number or password.' }, { status: 401 });
    }

    // Auto-upgrade legacy plaintext to hashed
    if (check.needsRehash) {
      await supabase
        .from('okoa_creators')
        .update({ password: hashPassword(String(password)) })
        .eq('id', data.id);
    }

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
      },
    });
  } catch (err: any) {
    console.error('[okoa/login]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}