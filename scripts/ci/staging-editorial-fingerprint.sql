SELECT pg_catalog.jsonb_build_object(
  'postgres_major', (pg_catalog.current_setting('server_version_num')::integer / 10000),
  'tables', pg_catalog.jsonb_build_object(
    'public.editorial_articles', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_articles t), '[]'::jsonb),
    'public.editorial_categories', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_categories t), '[]'::jsonb),
    'public.editorial_install_manifest', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_install_manifest t), '[]'::jsonb),
    'public.editorial_media', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_media t), '[]'::jsonb),
    'public.editorial_reviews', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_reviews t), '[]'::jsonb),
    'public.editorial_role_audit', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_role_audit t), '[]'::jsonb),
    'public.editorial_roles', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.user_id) FROM public.editorial_roles t), '[]'::jsonb),
    'public.editorial_site_content', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM public.editorial_site_content t), '[]'::jsonb),
    'bbk_public_projection.articles', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM bbk_public_projection.articles t), '[]'::jsonb),
    'bbk_public_projection.categories', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM bbk_public_projection.categories t), '[]'::jsonb),
    'bbk_public_projection.site_content', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.id) FROM bbk_public_projection.site_content t), '[]'::jsonb)
  ),
  'storage_bucket', (SELECT pg_catalog.to_jsonb(b) FROM storage.buckets b WHERE b.id='newsroom-media'),
  'storage_object_count', (SELECT pg_catalog.count(*)::integer FROM storage.objects),
  'storage_object_policy_count', (SELECT pg_catalog.count(*)::integer FROM pg_catalog.pg_policies WHERE schemaname='storage' AND tablename='objects'),
  'auth_user_count', (SELECT pg_catalog.count(*)::integer FROM auth.users)
)::text;
