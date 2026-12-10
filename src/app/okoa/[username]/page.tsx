import { Metadata } from 'next';
import DonorClient from './DonorClient';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export async function generateMetadata({ params }: { params: { username: string } }): Promise<Metadata> {
  const supabase = createClient(supabaseUrl, supabaseKey);
  
  const { data: creator } = await supabase
    .from('okoa_creators')
    .select('full_name')
    .eq('username', params.username)
    .single();

  const firstName = creator?.full_name ? creator.full_name.split(' ')[0] : 'a Creator';

  return {
    title: `Tip ${firstName} on Okoa Comrade`,
    description: `Drop a tip via M-Pesa to keep ${firstName} creating. 100% goes directly to them.`,
    openGraph: {
      title: `Tip ${firstName} on Okoa Comrade`,
      description: `Drop a tip via M-Pesa to keep ${firstName} creating. 100% goes directly to them.`,
      images: [
        {
          url: 'https://growpesa.co.ke/og-image.png', // Using the single image you uploaded
          width: 1200,
          height: 630,
          alt: 'Okoa Comrade by GrowPesa',
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `Tip ${firstName} on Okoa Comrade`,
      description: `Drop a tip via M-Pesa to keep ${firstName} creating. 100% goes directly to them.`,
      images: ['https://growpesa.co.ke/og-image.png'],
    }
  };
}

export default function Page({ params }: { params: { username: string } }) {
  return <DonorClient username={params.username} />;
}