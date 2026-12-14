import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizePhone } from '@/lib/matchlab/phone';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { searchParams } = new URL(req.url);
    const matchId = searchParams.get('matchId');
    const rawPhone = searchParams.get('phone');
    if (!matchId || !rawPhone) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const phone = normalizePhone(rawPhone);

    const { data: match } = await supabase
      .from('matchlab_matches')
      .select('id, user_a_phone, user_b_phone')
      .eq('id', matchId)
      .maybeSingle();

    if (!match) return NextResponse.json({ error: 'Match not found' }, { status: 404 });

    if (match.user_a_phone !== phone && match.user_b_phone !== phone) {
      return NextResponse.json({ error: 'Not a participant in this match' }, { status: 403 });
    }

    const { data: messages, error } = await supabase
      .from('matchlab_messages')
      .select('id, match_id, sender_phone, content, media_url, message_type, read_at, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);

    return NextResponse.json({
      success: true,
      messages: messages || [],
    });
  } catch (err: any) {
    console.error('[matchlab/messages GET]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { matchId, phone: rawPhone, content, mediaUrl } = await req.json();
    if (!matchId || !rawPhone) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const text = content ? String(content).trim() : '';
    const media = mediaUrl ? String(mediaUrl).trim() : '';

    if (!text && !media) {
      return NextResponse.json({ error: 'Message text or photo is required' }, { status: 400 });
    }
    if (text.length > 2000) {
      return NextResponse.json({ error: 'Message must be max 2000 chars' }, { status: 400 });
    }

    const phone = normalizePhone(rawPhone);

    const { data: match } = await supabase
      .from('matchlab_matches')
      .select('id, user_a_phone, user_b_phone, is_active')
      .eq('id', matchId)
      .maybeSingle();

    if (!match || !match.is_active) {
      return NextResponse.json({ error: 'Match not found or inactive' }, { status: 404 });
    }
    if (match.user_a_phone !== phone && match.user_b_phone !== phone) {
      return NextResponse.json({ error: 'Not a participant in this match' }, { status: 403 });
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('matchlab_messages')
      .insert({
        match_id: matchId,
        sender_phone: phone,
        content: text,
        media_url: media || null,
        message_type: media ? 'image' : 'text',
      })
      .select('id, match_id, sender_phone, content, media_url, message_type, read_at, created_at')
      .single();

    if (insertErr || !inserted) throw new Error(insertErr?.message || 'Failed to send');

    await supabase
      .from('matchlab_matches')
      .update({ last_message_at: new Date().toISOString() })
      .eq('id', matchId);

    return NextResponse.json({
      success: true,
      message: inserted,
    });
  } catch (err: any) {
    console.error('[matchlab/messages POST]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}