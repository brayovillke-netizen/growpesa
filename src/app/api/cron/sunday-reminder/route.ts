import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}` && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: members, error: memberError } = await supabase
      .from('members')
      .select('phone, full_name')
      .eq('account_status', 'active');

    if (memberError) throw memberError;
    if (!members || members.length === 0) {
      return NextResponse.json({ success: true, message: 'No active members found' });
    }

    // 🔥 THE FIX: Force Africa/Nairobi Timezone for the week calculation
    const now = new Date();
    
    // Get current date string in Nairobi (e.g., "2026-12-06")
    const nairobiDateStr = now.toLocaleString('en-US', { timeZone: 'Africa/Nairobi' });
    const nairobiDate = new Date(nairobiDateStr);
    
    const dayOfWeek = nairobiDate.getDay(); // 0 = Sunday, 1 = Monday
    const diffToMonday = nairobiDate.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
    
    // Set to Monday 00:00:00
    const startOfWeek = new Date(nairobiDate.setDate(diffToMonday));
    startOfWeek.setHours(0, 0, 0, 0);

    // Convert back to UTC ISO string for Supabase querying
    const startOfWeekUtc = startOfWeek.toISOString();

    // 3. Fetch all successful deposits since Monday
    const { data: deposits, error: depositError } = await supabase
      .from('ledger_items')
      .select('phone, amount')
      .eq('status', 'COMPLETED')
      .ilike('type', '%Deposit%')
      .gte('created_at', startOfWeekUtc);

    if (depositError) throw depositError;

    const depositTotals: Record<string, number> = {};
    (deposits || []).forEach(d => {
      if (d.phone) {
        depositTotals[d.phone] = (depositTotals[d.phone] || 0) + Number(d.amount);
      }
    });

    let processedCount = 0;
    const host = req.headers.get('host') || 'growpesa.co.ke';
    const protocol = host.includes('localhost') ? 'http' : 'https';
    const baseUrl = `${protocol}://${host}`;

    for (const member of members) {
      const totalSaved = depositTotals[member.phone] || 0;
      const firstName = member.full_name.split(' ')[0];
      
      let title = '';
      let body = '';

      if (totalSaved >= 100) {
        title = 'Weekly Goal Met! 🎉';
        const messages = [
          `Hey ${firstName}, you've successfully saved KES ${totalSaved} this week! Keep up the great work! 💪`,
          `Happy Sunday ${firstName}! 🌟 You hit your KES 100 target this week. Your future self thanks you! 🏦`,
          `You're doing amazing ${firstName}! 🚀 Your savings streak is alive and well. Keep stacking those coins! 🪙`
        ];
        body = messages[Math.floor(Math.random() * messages.length)];
      } else {
        const deficit = 100 - totalSaved;
        title = 'Gentle Savings Reminder 👋';
        body = `Hey ${firstName}, just a friendly nudge! You're KES ${deficit} short of your KES 100 weekly goal. A small top-up today keeps your vault growing! 📈`;
      }

      try {
        await fetch(`${baseUrl}/api/push/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: member.phone, title, body })
        });
        processedCount++;
      } catch (pushErr) {
        console.error(`Failed to send push to ${member.phone}`, pushErr);
      }
    }

    return NextResponse.json({ success: true, processed: processedCount });

  } catch (error: any) {
    console.error('Cron Job Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}