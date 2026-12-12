"""Stream the sitemap to the client while building its on-disk cache."""

import logging
import os
import tempfile
from contextlib import closing
from pathlib import Path

from markupsafe import escape
from opentelemetry import context, trace
from opentelemetry.trace import Status, StatusCode

import mod_event_index

logger = logging.getLogger(__name__)
tracer = trace.get_tracer(__name__)


def index_stream(site_host: str):
    host = str(escape(site_host))
    yield (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    ).encode("utf-8")
    for shard in mod_event_index.list_sitemap_shards():
        yield f'<sitemap><loc>https://{host}/sitemaps/mods-{shard}.xml</loc></sitemap>\n'.encode("utf-8")
    yield b"</sitemapindex>\n"


def stream(file_path: str, site_host: str, shard_id: int = 0, revision: str | None = None):
    # Flask finishes its request context before the WSGI server consumes the
    # body. Capture the parent now, and restore it only while advancing the
    # iterator; leaving a context attached across yield would leak it to WSGI.
    parent = context.get_current()

    def generate():
        span = tracer.start_span("Sitemap: generate and stream", context=parent)
        iterator = _stream(file_path, site_host, shard_id, revision)
        sent = 0
        outcome = "disconnected"
        try:
            while True:
                try:
                    with trace.use_span(span):
                        chunk = next(iterator)
                except StopIteration:
                    outcome = "complete"
                    break
                sent += len(chunk)
                yield chunk
        except Exception:
            outcome = "error"
            span.set_status(Status(StatusCode.ERROR))
            with trace.use_span(span):
                logger.error("sitemap generation failed")
            raise
        finally:
            try:
                with trace.use_span(span):
                    iterator.close()
            finally:
                span.set_attribute("ow.sitemap.outcome", outcome)
                span.set_attribute("ow.sitemap.bytes_produced", sent)
                span.end()

    return generate()


def _stream(file_path: str, site_host: str, shard_id: int, revision: str | None):
    if not 0 <= shard_id <= mod_event_index.MAX_SITEMAP_SHARD:
        raise ValueError("invalid sitemap shard")
    target_path = Path(file_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)
    if revision is None:
        revision = mod_event_index.sitemap_revision(shard_id, target_path.parent)
    with mod_event_index._sitemap_cache_lock:
        generation = mod_event_index._sitemap_cache_generation

    fd, temp_path = tempfile.mkstemp(
        dir=str(target_path.parent), prefix=f"{target_path.name}.", suffix=".tmp"
    )
    try:
        with os.fdopen(fd, "wb") as cache:
            host = str(escape(site_host))
            opening = (
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            )
            if shard_id == 0:
                opening += (
                    f'<url><loc>https://{host}/about</loc><lastmod>2023-10-11</lastmod>'
                    '<changefreq>weekly</changefreq><priority>0.7</priority></url>\n'
                    f'<url><loc>https://{host}/</loc><lastmod>2023-10-11</lastmod>'
                    '<changefreq>weekly</changefreq><priority>0.4</priority></url>\n'
                )
            opening = opening.encode("utf-8")
            cache.write(opening)
            # Send the first bytes before opening the database connection.
            yield opening

            buffer = bytearray()
            start_id = shard_id * mod_event_index.SITEMAP_SHARD_SIZE + 1
            end_id = start_id + mod_event_index.SITEMAP_SHARD_SIZE
            with closing(mod_event_index.iter_sitemap_mods(start_id=start_id, end_id=end_id)) as rows:
                for row in rows:
                    lastmod = (
                        f"<lastmod>{row.date_update_file.strftime('%Y-%m-%d')}</lastmod>"
                        if row.date_update_file else ""
                    )
                    buffer.extend(
                        (f'<url><loc>https://{host}/mod/{int(row.id)}</loc>'
                         f'{lastmod}<changefreq>monthly</changefreq>'
                         '<priority>0.5</priority></url>\n').encode("utf-8")
                    )
                    if len(buffer) >= 64 * 1024:
                        chunk = bytes(buffer)
                        cache.write(chunk)
                        yield chunk
                        buffer.clear()

            buffer.extend(b"</urlset>\n")
            cache.write(buffer)
            yield bytes(buffer)

        # A mod event during generation must not resurrect stale cache data.
        with mod_event_index._sitemap_cache_lock:
            if (generation == mod_event_index._sitemap_cache_generation
                    and revision == mod_event_index.sitemap_revision(shard_id, target_path.parent)):
                os.replace(temp_path, target_path)
                # Another process can invalidate the shard between the check
                # above and publication. Its revision makes this file invisible
                # to readers; remove it rather than accumulating stale files.
                if revision != mod_event_index.sitemap_revision(shard_id, target_path.parent):
                    try:
                        target_path.unlink()
                    except FileNotFoundError:
                        pass
    finally:
        try:
            os.unlink(temp_path)
        except FileNotFoundError:
            pass
