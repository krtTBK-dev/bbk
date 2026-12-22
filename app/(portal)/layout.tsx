import { SiteFooter } from '@/components/site-footer';
import { NewsroomProvider } from '@/context/newsroom';
import { SiteHeader } from '@/components/site-header';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <NewsroomProvider mode="public"><><SiteHeader /><div className="site-content">{children}</div><SiteFooter /></></NewsroomProvider>;
}
