import { NewsroomProvider } from '@/context/newsroom';

export default function JournalistLayout({ children }: { children: React.ReactNode }) {
  return <NewsroomProvider mode="disabled">{children}</NewsroomProvider>;
}
