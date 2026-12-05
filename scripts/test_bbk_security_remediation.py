"""Static, offline checks for the BBK remediation candidate.

These tests inspect text only. They do not connect to Supabase or execute SQL.
"""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
CANDIDATE = ROOT / "supabase/candidates/0002_security_remediation_candidate.sql"
SOURCE_MIGRATION = ROOT / "supabase/migrations/0001_initial_schema.sql"

EXPECTED_TABLES = {
    "profiles", "user_roles", "bureaus", "news_categories", "reporters",
    "articles", "article_media", "assignments", "editorial_reviews",
    "publication_history", "announcements", "activities", "businesses",
    "products", "complaints", "analytics_events",
}


def view_body(sql: str, name: str) -> str:
    match = re.search(
        rf"CREATE OR REPLACE VIEW public\.{re.escape(name)}\b.*?AS\s+(.*?);",
        sql,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if not match:
        raise AssertionError(f"Missing view public.{name}")
    return match.group(1).lower()


class CandidateStaticTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sql = CANDIDATE.read_text(encoding="utf-8")
        cls.source = SOURCE_MIGRATION.read_text(encoding="utf-8")

    def test_candidate_is_not_in_supabase_auto_migration_directory(self):
        self.assertEqual(CANDIDATE.parent.name, "candidates")
        self.assertNotEqual(CANDIDATE.parent.name, "migrations")
        self.assertIn("DO NOT RUN without CTO approval", self.sql)

    def test_preflight_requires_all_sixteen_baseline_tables(self):
        declared = set(re.findall(r"'public\.([a-z_]+)'", self.sql.split("$preflight$;", 1)[0]))
        self.assertTrue(EXPECTED_TABLES.issubset(declared), EXPECTED_TABLES - declared)
        self.assertIn("current_user <> 'postgres'", self.sql)

    def test_default_table_privileges_remove_anon_and_authenticated(self):
        for creator in ("postgres", "supabase_admin"):
            self.assertRegex(
                self.sql,
                rf"ALTER DEFAULT PRIVILEGES FOR ROLE {creator} IN SCHEMA public\s+REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role",
            )
            self.assertRegex(
                self.sql,
                rf"ALTER DEFAULT PRIVILEGES FOR ROLE {creator} IN SCHEMA public\s+GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role",
            )

    def test_sensitive_public_read_policies_are_removed_from_base_tables(self):
        for policy, table in (
            ("articles_public_read", "articles"),
            ("article_media_public_read", "article_media"),
            ("announcements_public_read", "announcements"),
            ("activities_public_read", "activities"),
            ("businesses_public_read", "businesses"),
            ("products_public_read", "products"),
        ):
            self.assertRegex(
                self.sql,
                rf"DROP POLICY IF EXISTS {policy} ON public\.{table}",
            )

    def test_public_views_filter_rows_and_exclude_private_columns(self):
        bureaus = view_body(self.sql, "public_bureaus")
        self.assertIn("where verified is true", bureaus)
        self.assertIn("members", bureaus)

        articles = view_body(self.sql, "public_articles")
        self.assertIn("status = 'published'", articles)
        self.assertIn("published_at <= pg_catalog.now()", articles)
        self.assertNotIn("review_note", articles)
        self.assertNotIn("scheduled_at", articles)
        self.assertNotIn("created_by", articles)

        directory = view_body(self.sql, "public_business_directory")
        self.assertIn("status = 'verified'", directory)
        self.assertNotIn("owner_name", directory)
        self.assertNotIn("contact", directory)

    def test_sensitive_base_tables_are_not_granted_to_anon(self):
        self.assertNotRegex(
            self.sql,
            r"GRANT\s+(?:SELECT|ALL(?:\s+PRIVILEGES)?)\s+ON\s+public\.(?:articles|bureaus|businesses)\s+TO\s+anon",
        )
        self.assertRegex(self.sql, r"GRANT SELECT ON public\.public_bureaus,[\s\S]*?TO anon, authenticated")

    def test_definer_helpers_use_pinned_path_and_active_flags(self):
        for fn in ("has_role", "is_editor", "current_reporter_id"):
            self.assertRegex(
                self.sql,
                rf"CREATE OR REPLACE FUNCTION public\.{fn}\([\s\S]*?SECURITY DEFINER\s+SET search_path = pg_catalog",
            )
        self.assertIn("p.active IS TRUE", self.sql)
        self.assertIn("r.active IS TRUE", self.sql)

    def test_reporter_write_guards_are_attached_to_tables(self):
        self.assertIn("CREATE TRIGGER trg_bbk_article_write_fields", self.sql)
        self.assertIn("CREATE TRIGGER trg_bbk_assignment_write_fields", self.sql)
        self.assertIn("editor-controlled article fields", self.sql)
        self.assertIn("Reporter may only update assignment status/article link", self.sql)

    def test_storage_write_policy_scopes_reporter_path_and_does_not_create_bucket(self):
        self.assertIn("name LIKE public.current_reporter_id()::text || '/%'", self.sql)
        self.assertIn("No bucket is created by", self.sql)
        self.assertIn("this candidate", self.sql)
        self.assertNotRegex(self.sql, r"(?im)^\s*INSERT\s+INTO\s+storage\.buckets")

    def test_candidate_targets_the_original_unverified_bureau_policy(self):
        self.assertTrue(SOURCE_MIGRATION.is_file())
        self.assertRegex(
            self.source.lower(),
            r"create policy bureaus_public_read on public\.bureaus for select using \(true\)",
        )
        self.assertRegex(
            self.sql.lower(),
            r"create policy bureaus_public_read on public\.bureaus\s+for select using \(verified is true\)",
        )


if __name__ == "__main__":
    unittest.main()
