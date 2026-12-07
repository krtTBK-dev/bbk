SELECT COALESCE(
  pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('version', version, 'name', name)
    ORDER BY version
  ),
  '[]'::jsonb
)::text
FROM supabase_migrations.schema_migrations;
