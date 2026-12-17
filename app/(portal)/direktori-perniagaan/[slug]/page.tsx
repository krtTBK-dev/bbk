import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BadgeCheck, ExternalLink, MapPin, MessageCircle, Store } from 'lucide-react';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import { BUSINESS_TYPE_LABELS, type PublicBusiness } from '@/lib/business-directory';

type Props = { params: Promise<{ slug: string }> };

async function getBusiness(slug:string):Promise<PublicBusiness|null>{
  try{
    const supabase=createSupabasePublicClient();
    const {data,error}=await supabase.from('businesses')
      .select('id,slug,name,description,category_id,business_type,state,district,locality,address,whatsapp,website_url,facebook_url,instagram_url,tiktok_url,logo_url,cover_image_url,is_featured,is_bukit_kepayang_resident,verified_at,created_at,updated_at')
      .eq('slug',slug).maybeSingle();
    if(error||!data)return null;
    return data as PublicBusiness;
  }catch{return null;}
}

export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {slug}=await params;
  const business=await getBusiness(slug);
  if(!business)return {title:'Perniagaan tidak ditemui'};
  return {
    title:business.name,
    description:business.description.slice(0,155),
    alternates:{canonical:`/direktori-perniagaan/${business.slug}`},
    openGraph:{title:business.name,description:business.description.slice(0,200),type:'website',images:business.cover_image_url?[business.cover_image_url]:business.logo_url?[business.logo_url]:[]},
  };
}

export default async function BusinessProfilePage({params}:Props){
  const {slug}=await params;
  const business=await getBusiness(slug);
  if(!business)notFound();
  const links=[
    ['Laman web',business.website_url],['Facebook',business.facebook_url],
    ['Instagram',business.instagram_url],['TikTok',business.tiktok_url],
  ].filter((entry):entry is [string,string]=>Boolean(entry[1]));
  return <main className="business-profile-page">
    <div className="container">
      <Link className="business-back-link" href="/direktori-perniagaan"><ArrowLeft size={16}/> Kembali ke direktori</Link>
      <article className="business-profile-card">
        {business.cover_image_url&&<div className="business-profile-cover"><img src={business.cover_image_url} alt={`Gambar ${business.name}`}/></div>}
        <div className="business-profile-main">
          <div className="business-profile-logo">{business.logo_url?<img src={business.logo_url} alt={`Logo ${business.name}`}/>:<Store size={42}/>}</div>
          <div className="business-profile-title"><span className="business-card-category">DIREKTORI PERNIAGAAN BBK</span><h1>{business.name}</h1><span className="business-verified"><BadgeCheck size={16}/> Maklumat perniagaan disahkan</span>{business.is_bukit_kepayang_resident&&<span className="business-local-badge">Peniaga komuniti Bukit Kepayang</span>}</div>
          <p className="business-profile-description">{business.description}</p>
          <div className="business-profile-facts"><span><MapPin size={17}/>{[business.locality,business.district,business.state].filter(Boolean).join(', ')}</span><span><Store size={17}/>{BUSINESS_TYPE_LABELS[business.business_type]}</span></div>
          {business.address&&<p className="business-profile-address"><strong>Alamat perniagaan</strong><br/>{business.address}</p>}
          <div className="business-profile-actions"><a className="button button-primary" href={`https://wa.me/${business.whatsapp.replace(/[^0-9]/g,'')}`} target="_blank" rel="noreferrer"><MessageCircle size={17}/> Hubungi melalui WhatsApp</a></div>
          {links.length>0&&<div className="business-profile-links"><h2>Saluran digital</h2>{links.map(([label,url])=><a key={label} href={url} target="_blank" rel="noreferrer">{label}<ExternalLink size={14}/></a>)}</div>}
          <p className="business-profile-note">BBK menyemak maklumat asas perniagaan dan wakil yang mengemukakan permohonan. Pengesahan ini bukan jaminan terhadap mutu produk, perkhidmatan atau urusan jual beli.</p>
        </div>
      </article>
    </div>
  </main>;
}
