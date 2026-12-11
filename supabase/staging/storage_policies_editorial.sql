-- Supabase Dashboard > Storage > Policies only; do not run via an ordinary
-- migration or bypass storage.objects ownership/privileges.
-- Create these four policies in the Dashboard Policy UI after 0004 installs
-- public.is_bbk_editor(). No GRANT/REVOKE, SET ROLE, or ownership changes.
-- A public bucket serves direct object downloads; anon receives no object-list
-- policy. Editors (Chief + Assistant) can manage this one bucket; journalists
-- and all other API roles have no Storage mutation policy.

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
