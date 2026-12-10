"""Stream the sitemap to the client while building its on-disk cache."""

import logging
import os
import tempfile
from contextlib import closing
from pathlib import Path

from markupsafe import escape

import mod_event_index

logger = logging.getLogger(__name__)


def stream(file_path: str, site_host: str):
    target_path = Path(file_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)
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
                f'<url><loc>https://{host}/about</loc><lastmod>2023-10-11</lastmod>'
                '<changefreq>weekly</changefreq><priority>0.7</priority></url>\n'
                f'<url><loc>https://{host}/</loc><lastmod>2023-10-11</lastmod>'
                '<changefreq>weekly</changefreq><priority>0.4</priority></url>\n'
            ).encode("utf-8")
            cache.write(opening)
            # Send the first bytes before opening the database connection.
            yield opening

            buffer = bytearray()
            with closing(mod_event_index.iter_sitemap_mods()) as rows:
                for row in rows:
                    updated = row.date_update_file.strftime("%Y-%m-%d") if row.date_update_file else ""
                    buffer.extend(
                        (f'<url><loc>https://{host}/mod/{int(row.id)}</loc>'
                         f'<lastmod>{updated}</lastmod><changefreq>monthly</changefreq>'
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
            if generation == mod_event_index._sitemap_cache_generation:
                os.replace(temp_path, target_path)
    finally:
        try:
            os.unlink(temp_path)
        except FileNotFoundError:
            pass
