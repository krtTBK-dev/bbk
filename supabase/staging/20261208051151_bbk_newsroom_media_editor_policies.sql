-- Staging migration 20261208051151 (bbk_newsroom_media_editor_policies).
-- This migration is already recorded on the pinned staging project. It is the
-- supported versioned route for the four exact newsroom-media policies; the
-- old Dashboard-only installation notes in 0001 describe the initial
-- deny-by-default bootstrap state before this follow-up migration.
-- Never broaden these policies, grant journalist/anon mutations, or bypass the
-- target-ref and migration preflights in .github/workflows/editorial-staging.yml.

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
