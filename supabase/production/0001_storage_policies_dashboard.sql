-- Dashboard-only policy definitions for production.
-- Do not apply via the SQL Editor, migrations, SET ROLE or ordinary API.
-- In Supabase Dashboard > Storage > Policies, create exactly these four
-- policies on storage.objects after the production baseline installs is_bbk_editor().
-- The production deployment workflow verifies the exact names/roles/commands
-- and required editor/owner predicates through public.bbk_storage_policy_ready().

CREATE POLICY bbk_newsroom_media_editor_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor());

CREATE POLICY bbk_newsroom_media_editor_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor()
    AND owner_id=(SELECT auth.uid()::text));

CREATE POLICY bbk_newsroom_media_editor_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor())
  WITH CHECK (bucket_id='newsroom-media' AND public.is_bbk_editor());

CREATE POLICY bbk_newsroom_media_editor_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='newsroom-media' AND public.is_bbk_editor());
