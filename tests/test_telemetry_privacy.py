import unittest
from types import SimpleNamespace

from flask import Flask
from opentelemetry.instrumentation.flask import FlaskInstrumentor
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from yarl import URL

import telemetry


class TelemetryPrivacyTests(unittest.TestCase):
    def test_server_span_never_contains_query_credentials(self):
        exporter = InMemorySpanExporter()
        provider = TracerProvider()
        provider.add_span_processor(SimpleSpanProcessor(exporter))
        app = Flask(__name__)
        app.add_url_rule("/callback", view_func=lambda: "ok")
        FlaskInstrumentor().instrument_app(app, tracer_provider=provider, response_hook=telemetry._flask_response_hook)
        try:
            self.assertEqual(app.test_client().get("/callback?code=example-secret&state=state-secret").status_code, 200)
            spans = exporter.get_finished_spans()
            self.assertTrue(spans)
            self.assertNotIn("example-secret", repr(spans[0].attributes))
            self.assertNotIn("state-secret", repr(spans[0].attributes))
            self.assertEqual(spans[0].attributes["http.target"], "/callback")
        finally:
            FlaskInstrumentor().uninstrument_app(app)
            provider.shutdown()

    def test_outgoing_hook_and_url_filter_drop_query(self):
        class Span:
            attributes = {}
            def is_recording(self): return True
            def update_name(self, _name): pass
            def set_attribute(self, key, value): self.attributes[key] = value

        url = URL("https://example.test/transfer/upload?token=example-secret")
        span = Span()
        telemetry._aiohttp_request_hook(span, SimpleNamespace(method="POST", url=url))
        self.assertNotIn("example-secret", repr(span.attributes))
        self.assertEqual(telemetry._strip_url_query(url), "https://example.test/transfer/upload")


if __name__ == "__main__":
    unittest.main()
