-- Companion review copy of the statements in staging migration
-- 20261208051151_bbk_newsroom_media_editor_policies.sql. The versioned staging
-- migration is the supported installation path; this standalone file is not a
-- second migration or a command to apply manually. The project migration is
-- already recorded and verified in storage.objects.
-- Do not create duplicate policies, bypass platform ownership/privileges, or
-- change grants/ownership. Policies require public.is_bbk_editor() and are
-- bucket-scoped; journalists/anon receive no mutation policy. Direct public
-- object reads do not grant anonymous object-list access.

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
