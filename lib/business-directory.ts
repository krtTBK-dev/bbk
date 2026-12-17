export type BusinessCategory = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
};

export type PublicBusiness = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category_id: string;
  business_type: 'physical' | 'online' | 'service' | 'hybrid';
  state: string;
  district: string;
  locality: string;
  address: string;
  whatsapp: string;
  website_url: string;
  facebook_url: string;
  instagram_url: string;
  tiktok_url: string;
  logo_url: string;
  cover_image_url: string;
  is_featured: boolean;
  is_bukit_kepayang_resident: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
};

export const BUSINESS_TYPE_LABELS: Record<PublicBusiness['business_type'], string> = {
  physical: 'Kedai fizikal',
  online: 'Perniagaan dalam talian',
  service: 'Perkhidmatan',
  hybrid: 'Fizikal & dalam talian',
};

export const BUSINESS_DISTRICTS = [
  'Seremban', 'Port Dickson', 'Jempol', 'Jelebu', 'Kuala Pilah',
  'Rembau', 'Tampin', 'Lain-lain',
] as const;

export function normaliseWhatsApp(value: string) {
  const digits = value.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `+60${digits.slice(1)}`;
  if (digits.startsWith('60')) return `+${digits}`;
  return `+${digits}`;
}
