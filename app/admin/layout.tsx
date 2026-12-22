import { NewsroomProvider } from '@/context/newsroom';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <NewsroomProvider mode="editorial">{children}</NewsroomProvider>;
}
