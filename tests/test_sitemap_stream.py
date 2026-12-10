import datetime
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import mod_event_index
import sitemapper


class SitemapStreamTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "sitemap.xml"

    def test_streams_before_query_and_caches_complete_xml(self):
        rows = [SimpleNamespace(id=42, date_update_file=datetime.datetime(2026, 12, 11))]
        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda: (row for row in rows)) as query:
            stream = sitemapper.stream(str(self.path), "example.com")
            first = next(stream)
            query.assert_not_called()
            self.assertFalse(self.path.exists())
            document = first + b"".join(stream)

        self.assertEqual(self.path.read_bytes(), document)
        root = ET.fromstring(document)
        locations = [element.text for element in root.findall("{*}url/{*}loc")]
        self.assertEqual(locations, ["https://example.com/about", "https://example.com/", "https://example.com/mod/42"])

    def test_disconnect_discards_incomplete_cache(self):
        stream = sitemapper.stream(str(self.path), "example.com")
        next(stream)
        stream.close()
        self.assertFalse(self.path.exists())
        self.assertEqual(list(self.path.parent.glob("*.tmp")), [])

    def test_update_during_generation_does_not_publish_stale_cache(self):
        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda: (row for row in ())):
            stream = sitemapper.stream(str(self.path), "example.com")
            next(stream)
            with patch.object(mod_event_index, "Path", return_value=self.path.parent):
                mod_event_index.invalidate_sitemap_cache()
            self.assertTrue(b"".join(stream).endswith(b"</urlset>\n"))
        self.assertFalse(self.path.exists())

    def test_failed_query_does_not_replace_existing_cache(self):
        self.path.write_bytes(b"old cache")
        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=RuntimeError("database failure")):
            stream = sitemapper.stream(str(self.path), "example.com")
            next(stream)
            with self.assertRaises(RuntimeError):
                next(stream)
        self.assertEqual(self.path.read_bytes(), b"old cache")
        self.assertEqual(list(self.path.parent.glob("*.tmp")), [])

    def test_database_iterator_orders_and_limits_rows(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        mod_event_index.Base.metadata.create_all(engine)
        factory = sessionmaker(bind=engine)
        with factory.begin() as session:
            for mod_id in (3, 1, 2):
                session.add(mod_event_index.KnownMod(id=mod_id, date_update_file=datetime.datetime(2026, 12, 11)))
        with patch.object(mod_event_index, "_SessionLocal", factory):
            self.assertEqual([row.id for row in mod_event_index.iter_sitemap_mods(limit=2)], [1, 2])

    def test_http_stream_then_cache_hit(self):
        import main

        rows = [SimpleNamespace(id=42, date_update_file=datetime.datetime(2026, 12, 11))]
        with (
            patch.object(main, "Path", return_value=self.path),
            patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda: (row for row in rows)) as query,
        ):
            client = main.app.test_client()
            response = client.get("/sitemap.xml", buffered=False)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["X-Accel-Buffering"], "no")
            self.assertEqual(response.mimetype, "application/xml")
            query.assert_not_called()
            document = b"".join(response.response)
            response.close()
            self.assertEqual(self.path.read_bytes(), document)

            response = client.get("/sitemap.xml")
            self.assertEqual(response.data, document)
            response.close()
            query.assert_called_once()


if __name__ == "__main__":
    unittest.main()
