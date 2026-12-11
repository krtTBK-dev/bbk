-- Dashboard-only policy definitions for production.
-- Do not apply via the SQL Editor, migrations, SET ROLE or ordinary API.
-- In Supabase Dashboard > Storage > Policies, create exactly these five
-- policies on storage.objects after the production baseline installs is_bbk_editor().
-- The fifth policy grants list-only access to a dedicated backup identity.
-- Its app_metadata claim is server-controlled; user_metadata is not accepted.
-- The production deployment workflow verifies all names, operations and predicates.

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

-- The backup identity can enumerate object metadata, but cannot upload,
-- overwrite, move, or delete objects. newsroom-media is public, so object
-- bytes are already retrievable by known URL; this policy grants list only.
CREATE POLICY bbk_newsroom_media_backup_list ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id='newsroom-media'
    AND storage.allow_only_operation('object.list')
    AND (SELECT auth.uid()) IS NOT NULL
    AND COALESCE((SELECT auth.jwt()->'app_metadata'->>'bbk_storage_backup'),'false')='true'
    AND COALESCE((SELECT auth.jwt()->>'is_anonymous'),'true')='false'
  );
