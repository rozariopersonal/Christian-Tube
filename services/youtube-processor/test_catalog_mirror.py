import unittest
from unittest.mock import MagicMock

from catalog_mirror import common_fields, connection_url, validate_urls


class CatalogMirrorTests(unittest.TestCase):
    def test_requires_distinct_approved_target(self):
        source = "postgresql://user:pass@legacy.example/db"
        target = "postgresql://user:pass@ep-misty-queen-boz3phuo-pooler.example/db"
        validate_urls(source, target)
        for invalid in (source, "postgresql://user:pass@other.example/db", "https://example.com"):
            with self.assertRaises(ValueError):
                validate_urls(source, invalid)

    def test_connection_removes_prisma_only_options(self):
        url = connection_url("postgresql://u:p@host/db?schema=public&sslmode=require&pgbouncer=true")
        self.assertEqual(url, "postgresql://u:p@host/db?sslmode=require")

    def test_optional_columns_are_skipped_and_required_columns_rejected(self):
        src, dst = MagicMock(), MagicMock()
        src.fetchall.return_value = [("id", "NO", None), ("updatedAt", "NO", None)]
        dst.fetchall.return_value = [("id", "NO", None), ("updatedAt", "NO", None), ("extra", "YES", None)]
        self.assertEqual(common_fields(src, dst, "Video", "id", "id updatedAt extra"), ["id", "updatedAt"])
        dst.fetchall.return_value.append(("required", "NO", None))
        with self.assertRaises(ValueError):
            common_fields(src, dst, "Video", "id", "id updatedAt extra")


if __name__ == "__main__":
    unittest.main()
