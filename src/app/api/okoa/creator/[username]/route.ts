import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { username } = await params;
    const clean = String(username || '').toLowerCase().trim();

    const { data, error } = await supabase
      .from('okoa_creators')
      .select('full_name, username, avatar_url')
      .eq('username', clean)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, creator: data });
  } catch (err: any) {
    console.error('[okoa/creator]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}