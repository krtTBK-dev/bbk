import type { Metadata } from 'next';
import { BusinessDirectory } from '@/components/business-directory';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import type { BusinessCategory, PublicBusiness } from '@/lib/business-directory';

export const metadata: Metadata = {
  title: 'Direktori Perniagaan Seremban & Negeri Sembilan',
  description: 'Cari perniagaan, produk dan perkhidmatan tempatan di Seremban dan seluruh Negeri Sembilan melalui direktori BBK.',
  alternates: { canonical: '/direktori-perniagaan' },
};

export const dynamic = 'force-dynamic';

export default async function BusinessDirectoryPage() {
  let businesses: PublicBusiness[] = [];
  let categories: BusinessCategory[] = [];
  try {
    const supabase = createSupabasePublicClient();
    const [businessResult,categoryResult] = await Promise.all([
      supabase.from('businesses')
        .select('id,slug,name,description,category_id,business_type,state,district,locality,address,whatsapp,website_url,facebook_url,instagram_url,tiktok_url,logo_url,cover_image_url,is_featured,verified_at,created_at,updated_at')
        .eq('verification_status','verified').order('is_featured',{ascending:false}).order('name').limit(500),
      supabase.from('business_categories')
        .select('id,slug,name,description,sort_order').order('sort_order').order('name'),
    ]);
    if (!businessResult.error && businessResult.data) businesses = businessResult.data as PublicBusiness[];
    if (!categoryResult.error && categoryResult.data) categories = categoryResult.data as BusinessCategory[];
  } catch {
    // Empty state is deliberate: never substitute invented or unverified listings.
  }
  return <BusinessDirectory businesses={businesses} categories={categories}/>;
}
