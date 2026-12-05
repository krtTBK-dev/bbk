import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <><SiteHeader /><div className="site-content">{children}</div><SiteFooter /></>;
}
