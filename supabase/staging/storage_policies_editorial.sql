-- Canonical reference for the four staging policies entered through
-- Supabase Dashboard > Storage > Policies. Current staging installation was
-- verified in storage.objects; this SQL is not a migration or rerun command.
-- Do not create duplicates, bypass storage.objects ownership/privileges, or
-- change GRANT/REVOKE/ownership. If policy state drifts, stop and review it in
-- the Dashboard before any repair.
-- Policies are bucket-scoped and require public.is_bbk_editor(); journalists
-- and other API roles receive no Storage-management access. The bucket is
-- public for direct object downloads; anon receives no object-list policy.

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
