import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyMemberToken } from '@/lib/auth/jwt';
import { hashPassword } from '@/lib/auth/password';
import { normalizePhone } from '@/lib/auth/ensureAccounts';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const payload = token ? await verifyMemberToken(token) : null;

    if (!payload || (!payload.phone && !payload.okoa_creator_id)) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { username, email, password } = await req.json();

    if (!email || !String(email).includes('@')) {
      return NextResponse.json({ error: 'Valid email is required.' }, { status: 400 });
    }
    if (!password || String(password).length < 4) {
      return NextResponse.json({ error: 'Password must be at least 4 characters.' }, { status: 400 });
    }

    let creator: any = null;
    if (payload.okoa_creator_id) {
      const { data } = await supabase
        .from('okoa_creators')
        .select('*')
        .eq('id', payload.okoa_creator_id)
        .maybeSingle();
      creator = data;
    }
    if (!creator && payload.phone) {
      const phone = normalizePhone(payload.phone);
      const alt = phone.startsWith('0') ? '254' + phone.slice(1) : phone;
      const { data } = await supabase
        .from('okoa_creators')
        .select('*')
        .in('phone', [phone, alt])
        .maybeSingle();
      creator = data;
    }

    if (!creator) {
      return NextResponse.json({ error: 'Buy Me Soda account not found.' }, { status: 404 });
    }

    const updates: Record<string, any> = {
      email: String(email).trim(),
      password: hashPassword(String(password)),
    };

    if (username && String(username).trim()) {
      const cleanUsername = String(username).toLowerCase().replace(/\s+/g, '');
      if (cleanUsername.length < 3) {
        return NextResponse.json({ error: 'Username must be at least 3 characters.' }, { status: 400 });
      }
      if (cleanUsername !== creator.username) {
        const { data: taken } = await supabase
          .from('okoa_creators')
          .select('id')
          .eq('username', cleanUsername)
          .maybeSingle();
        if (taken) {
          return NextResponse.json({ error: 'Username is already taken.' }, { status: 409 });
        }
        updates.username = cleanUsername;
      }
    }

    const { data: updated, error } = await supabase
      .from('okoa_creators')
      .update(updates)
      .eq('id', creator.id)
      .select('*')
      .single();

    if (error || !updated) throw new Error(error?.message || 'Update failed');

    return NextResponse.json({
      success: true,
      creator: {
        id: updated.id,
        full_name: updated.full_name,
        username: updated.username,
        email: updated.email || '',
        phone: updated.phone,
        avatar_url: updated.avatar_url || null,
        has_password: Boolean(updated.password),
      },
    });
  } catch (err: any) {
    console.error('[okoa/setup]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}