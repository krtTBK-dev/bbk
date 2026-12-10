import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-shell';
import { getVerifiedEditor } from '@/lib/supabase/editor';
import { editorialRbacV2Enabled } from '@/lib/editorial/features';

export const metadata: Metadata = { title: 'Newsroom', robots: { index: false, follow: false, nocache: true } };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect('/login?error=configuration');
  let accessError: 'unauthorized' | 'unavailable' = 'unauthorized';
  let initialProfile: { displayName: string; email: string; role: 'chief_editor' | 'assistant_chief_editor' } | null = null;
  try {
    const editor = await getVerifiedEditor();
    if (editor) {
      const metadataName = editor.user.user_metadata?.display_name;
      const fullName = editor.user.user_metadata?.full_name;
      initialProfile = {
        displayName: typeof metadataName === 'string' && metadataName.trim()
          ? metadataName.trim()
          : typeof fullName === 'string' && fullName.trim() ? fullName.trim() : 'Editor',
        email: editor.user.email ?? '',
        role: editor.role,
      };
    }
  } catch {
    accessError = 'unavailable';
  }
  if (initialProfile) return <AdminShell initialProfile={initialProfile} advancedRbacEnabled={editorialRbacV2Enabled()} />;
  redirect(`/login?error=${accessError}`);
}
