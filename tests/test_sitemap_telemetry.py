import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from flask import Flask, Response
from opentelemetry import trace
from opentelemetry.instrumentation.flask import FlaskInstrumentor
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import StatusCode

import mod_event_index
import sitemapper


class SitemapTelemetryTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "sitemap.xml"
        self.provider = TracerProvider()
        self.addCleanup(self.provider.shutdown)
        self.exporter = InMemorySpanExporter()
        self.provider.add_span_processor(SimpleSpanProcessor(self.exporter))
        self.tracer = self.provider.get_tracer(__name__)
        patcher = patch.object(sitemapper, "tracer", self.tracer)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.app = Flask(__name__)
        FlaskInstrumentor().instrument_app(self.app, tracer_provider=self.provider)
        self.addCleanup(FlaskInstrumentor().uninstrument_app, self.app)

        @self.app.get("/sitemap.xml")
        def sitemap():
            return Response(sitemapper.stream(str(self.path), "example.com"))

    def spans(self):
        return {span.name: span for span in self.exporter.get_finished_spans()}

    def test_stream_and_database_work_remain_in_request_trace(self):
        def rows(**kwargs):
            with self.tracer.start_as_current_span("database query"):
                yield from ()

        with patch.object(mod_event_index, "iter_sitemap_mods", side_effect=rows):
            response = self.app.test_client().get("/sitemap.xml", buffered=False)
            self.assertFalse(trace.get_current_span().get_span_context().is_valid)
            self.assertTrue(b"".join(response.response).endswith(b"</urlset>\n"))
            response.close()
        spans = self.spans()
        request = spans["GET /sitemap.xml"]
        generated = spans["Sitemap: generate and stream"]
        query = spans["database query"]
        self.assertEqual(generated.parent.span_id, request.context.span_id)
        self.assertEqual(generated.context.trace_id, request.context.trace_id)
        self.assertEqual(query.parent.span_id, generated.context.span_id)
        self.assertEqual(generated.attributes["ow.sitemap.outcome"], "complete")
        self.assertGreater(generated.attributes["ow.sitemap.bytes_produced"], 0)
        self.assertFalse(trace.get_current_span().get_span_context().is_valid)

    def test_disconnected_response_closes_span_and_discards_cache(self):
        response = self.app.test_client().get("/sitemap.xml", buffered=False)
        response.close()
        generated = self.spans()["Sitemap: generate and stream"]
        self.assertEqual(generated.attributes["ow.sitemap.outcome"], "disconnected")
        self.assertFalse(self.path.exists())
        self.assertEqual(list(self.path.parent.glob("*.tmp")), [])

    def test_generation_failure_has_correlated_error_log(self):
        seen = []

        def log_error(*args, **kwargs):
            seen.append(trace.get_current_span().get_span_context().span_id)

        with (
            patch.object(mod_event_index, "iter_sitemap_mods", side_effect=RuntimeError("failure")),
            patch.object(sitemapper.logger, "error", side_effect=log_error),
        ):
            response = self.app.test_client().get("/sitemap.xml", buffered=False)
            with self.assertRaises(RuntimeError):
                list(response.response)
            response.close()
        generated = self.spans()["Sitemap: generate and stream"]
        self.assertEqual(generated.status.status_code, StatusCode.ERROR)
        self.assertEqual(generated.attributes["ow.sitemap.outcome"], "error")
        self.assertEqual(seen, [generated.context.span_id])
        self.assertFalse(self.path.exists())


if __name__ == "__main__":
    unittest.main()
