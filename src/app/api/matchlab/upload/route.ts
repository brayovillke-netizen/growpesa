import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizePhone } from '@/lib/matchlab/phone';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const matchId = String(formData.get('matchId') || '');
    const rawPhone = String(formData.get('phone') || '');

    if (!file || !matchId || !rawPhone) {
      return NextResponse.json({ error: 'Missing file, matchId, or phone' }, { status: 400 });
    }

    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'Only image files are allowed' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Max image size is 10MB' }, { status: 400 });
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

    // Enforce free-tier photo limit (2/day)
    const { data: isPremium } = await supabase.rpc('matchlab_is_premium_active', {
      p_phone: phone,
    });

    if (!isPremium) {
      const { data: limitRes, error: limErr } = await supabase.rpc('matchlab_consume_photo', {
        p_phone: phone,
      });
      if (limErr) throw new Error(limErr.message);

      if (!limitRes?.allowed) {
        return NextResponse.json(
          {
            error: 'Free members can send 2 photos per day. Upgrade to Premium for unlimited photos.',
            code: 'DAILY_PHOTO_LIMIT',
            limitReached: true,
            photosUsed: limitRes.photosUsed,
            photosLimit: limitRes.photosLimit,
          },
          { status: 429 }
        );
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const fileName = `matchlab-chat/${matchId}/${Date.now()}-${Math.floor(
      Math.random() * 9000
    )}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from('avatars')
      .upload(fileName, buffer, {
        contentType: file.type || 'image/jpeg',
        upsert: false,
      });

    if (uploadErr) throw new Error(uploadErr.message);

    const {
      data: { publicUrl },
    } = supabase.storage.from('avatars').getPublicUrl(fileName);

    return NextResponse.json({
      success: true,
      mediaUrl: publicUrl,
    });
  } catch (err: any) {
    console.error('[matchlab/upload]', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}