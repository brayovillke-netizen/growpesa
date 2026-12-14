import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ reference: string }> }
) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { reference } = await params;

    const { data, error } = await supabase
      .from('okoa_contributions')
      .select('status')
      .eq('reference', decodeURIComponent(reference))
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ status: 'UNKNOWN' }, { status: 404 });
    }

    return NextResponse.json({ status: data.status });
  } catch (err: any) {
    console.error('[okoa/tip/status]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}