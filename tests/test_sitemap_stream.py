import datetime
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import create_engine, insert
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
        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda **kwargs: (row for row in rows)) as query:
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
        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda **kwargs: (row for row in ())):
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

    def test_sitemap_shards_cover_more_than_50000_ids_without_duplicates(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        mod_event_index.Base.metadata.create_all(engine)
        factory = sessionmaker(bind=engine)
        with factory.begin() as session:
            session.execute(insert(mod_event_index.KnownMod), [
                {"id": mod_id, "date_update_file": datetime.datetime(2026, 12, 11)}
                for mod_id in range(1, 50_003)
            ])
        with patch.object(mod_event_index, "_SessionLocal", factory):
            index = ET.fromstring(b"".join(sitemapper.index_stream("example.com")))
            locations = [node.text for node in index.findall("{*}sitemap/{*}loc")]
            self.assertEqual(locations, [
                "https://example.com/sitemaps/mods-0.xml",
                "https://example.com/sitemaps/mods-1.xml",
            ])
            urls = []
            for shard in (0, 1):
                path = self.path.parent / f"part-{shard}.xml"
                document = b"".join(sitemapper.stream(str(path), "example.com", shard))
                self.assertLessEqual(len(document), 50 * 1024 * 1024)
                root = ET.fromstring(document)
                part_urls = [node.text for node in root.findall("{*}url/{*}loc")]
                self.assertLessEqual(len(part_urls), 50_000)
                urls.extend(value for value in part_urls if "/mod/" in value)
        self.assertEqual(len(urls), 50_002)
        self.assertEqual(len(set(urls)), 50_002)
        self.assertIn("https://example.com/mod/49000", urls)
        self.assertIn("https://example.com/mod/49001", urls)
        self.assertIn("https://example.com/mod/50002", urls)

    def test_cache_invalidation_is_limited_to_affected_id_range(self):
        first = self.path.parent / f"example.com.mods-0-{'0' * 32}.sitemap.xml"
        second = self.path.parent / f"example.com.mods-1-{'0' * 32}.sitemap.xml"
        first.write_text("first")
        second.write_text("second")
        with patch.object(mod_event_index, "Path", return_value=self.path.parent):
            mod_event_index.invalidate_sitemap_cache(49_001)
        self.assertTrue(first.exists())
        self.assertFalse(second.exists())
        self.assertEqual(mod_event_index.sitemap_revision(0, self.path.parent), "0" * 32)
        self.assertNotEqual(mod_event_index.sitemap_revision(1, self.path.parent), "0" * 32)

    def test_revision_prevents_another_worker_publishing_stale_cache(self):
        rows = [SimpleNamespace(id=42, date_update_file=datetime.datetime(2026, 12, 11))]
        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda **kwargs: (row for row in rows)):
            old_generation = mod_event_index._sitemap_cache_generation
            stream = sitemapper.stream(str(self.path), "example.com")
            next(stream)
            with patch.object(mod_event_index, "Path", return_value=self.path.parent):
                mod_event_index.invalidate_sitemap_cache(42)
            # A different worker does not see this process's generation counter.
            with patch.object(mod_event_index, "_sitemap_cache_generation", old_generation):
                b"".join(stream)
        self.assertFalse(self.path.exists())

    def test_invalidation_during_publication_removes_stale_revision(self):
        rows = [SimpleNamespace(id=42, date_update_file=datetime.datetime(2026, 12, 11))]
        read_revision = mod_event_index.sitemap_revision
        calls = 0

        def revision_with_race(shard, directory=None):
            nonlocal calls
            calls += 1
            if calls == 2:
                mod_event_index._advance_sitemap_revision(self.path.parent, shard)
            return read_revision(shard, directory)

        with (
            patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda **kwargs: (row for row in rows)),
            patch.object(mod_event_index, "sitemap_revision", side_effect=revision_with_race),
        ):
            document = b"".join(sitemapper.stream(str(self.path), "example.com", 0, "0" * 32))
        self.assertIn(b"/mod/42", document)
        self.assertEqual(calls, 2)
        self.assertFalse(self.path.exists())

    def test_shard_membership_is_stable_when_other_ids_change(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        mod_event_index.Base.metadata.create_all(engine)
        factory = sessionmaker(bind=engine)
        date = datetime.datetime(2026, 12, 11)
        with factory.begin() as session:
            session.execute(insert(mod_event_index.KnownMod), [
                {"id": mod_id, "date_update_file": date}
                for mod_id in (1, 49_000, 49_001, 98_001)
            ])
        with patch.object(mod_event_index, "_SessionLocal", factory):
            self.assertEqual(mod_event_index.list_sitemap_shards(), [0, 1, 2])
            with factory.begin() as session:
                session.delete(session.get(mod_event_index.KnownMod, 49_000))
                session.add(mod_event_index.KnownMod(id=49_002, date_update_file=date))
            self.assertEqual(mod_event_index.list_sitemap_shards(), [0, 1, 2])
            self.assertEqual([row.id for row in mod_event_index.iter_sitemap_mods(start_id=1, end_id=49_001)], [1])
            self.assertEqual([row.id for row in mod_event_index.iter_sitemap_mods(start_id=49_001, end_id=98_001)], [49_001, 49_002])
            self.assertEqual([row.id for row in mod_event_index.iter_sitemap_mods(start_id=98_001, end_id=147_001)], [98_001])

    def test_full_part_with_long_host_stays_below_sitemap_size_limit(self):
        host = ".".join(["a" * 63, "b" * 63, "c" * 63, "d" * 61])
        self.assertEqual(len(host), 253)
        rows = (SimpleNamespace(id=mod_id, date_update_file=datetime.datetime(2026, 12, 11))
                for mod_id in range(1, 49_001))
        with patch.object(mod_event_index, "iter_sitemap_mods", return_value=rows):
            document = b"".join(sitemapper.stream(str(self.path), host))
        self.assertLessEqual(len(document), 50 * 1024 * 1024)
        self.assertEqual(document.count(b"<url>"), 49_002)

    def test_index_remains_valid_for_an_empty_catalog(self):
        with patch.object(mod_event_index, "list_sitemap_shards", return_value=[0]):
            index = ET.fromstring(b"".join(sitemapper.index_stream("example.com")))
        self.assertEqual(
            [node.text for node in index.findall("{*}sitemap/{*}loc")],
            ["https://example.com/sitemaps/mods-0.xml"],
        )

    def test_http_stream_then_cache_hit(self):
        import main

        rows = [SimpleNamespace(id=42, date_update_file=datetime.datetime(2026, 12, 11))]
        with (
            patch.object(main, "Path", return_value=self.path),
            patch.object(mod_event_index, "iter_sitemap_mods", side_effect=lambda **kwargs: (row for row in rows)) as query,
        ):
            client = main.app.test_client()
            response = client.get("/sitemaps/mods-0.xml", buffered=False)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["X-Accel-Buffering"], "no")
            self.assertEqual(response.mimetype, "application/xml")
            query.assert_not_called()
            document = b"".join(response.response)
            response.close()
            self.assertEqual(self.path.read_bytes(), document)

            response = client.get("/sitemaps/mods-0.xml")
            self.assertEqual(response.data, document)
            response.close()
            query.assert_called_once()

    def test_sitemap_index_http_and_robots_advertise_index(self):
        import main

        client = main.app.test_client()
        with patch.object(mod_event_index, "list_sitemap_shards", return_value=[0, 1]):
            response = client.get("/sitemap.xml", base_url="https://example.com")
            root = ET.fromstring(response.data)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([node.text for node in root.findall("{*}sitemap/{*}loc")], [
            "https://example.com/sitemaps/mods-0.xml", "https://example.com/sitemaps/mods-1.xml",
        ])
        response = client.get("/robots.txt", base_url="https://example.com")
        self.assertIn(b"https://example.com/sitemap.xml", response.data)


if __name__ == "__main__":
    unittest.main()
