"""OpenTelemetry setup for exporting traces to Uptrace."""
from __future__ import annotations

import atexit
import logging
import os
import re
from functools import lru_cache
from urllib.parse import parse_qs, urlparse

from flask import Flask, request


_LOG = logging.getLogger(__name__)
_INSTRUMENTED = False
_DEFAULT_FLASK_EXCLUDED_URLS = (
    r"^/assets/.*,^/favicon\.ico$,^/robots\.txt$,"
    r"^https?://[^/]+/assets/.*,^https?://[^/]+/favicon\.ico$,^https?://[^/]+/robots\.txt$"
)


def _parse_dsn(dsn: str):
    parsed = urlparse(dsn)
    if not parsed.scheme or not parsed.hostname:
        raise ValueError("UPTRACE_DSN must be a valid URL.")
    return parsed


def _read_setting(key: str, default: str | None = None) -> str | None:
    value = os.getenv(key)
    if value is not None and str(value).strip():
        return str(value).strip()

    try:
        import ow_config

        config_value = getattr(ow_config, key, None)
        if config_value is not None and str(config_value).strip():
            return str(config_value).strip()
    except Exception:
        pass

    return default


def _dsn_to_otlp_trace_endpoint(dsn: str) -> str:
    parsed = _parse_dsn(dsn)

    host = parsed.hostname
    if parsed.port:
        host = f"{host}:{parsed.port}"

    return f"{parsed.scheme}://{host}/v1/traces"


def _dsn_to_otlp_grpc_endpoint(dsn: str) -> str:
    parsed = _parse_dsn(dsn)
    query = parse_qs(parsed.query)

    host = parsed.hostname
    grpc_port = query.get("grpc", [None])[0]
    if grpc_port:
        host = f"{host}:{grpc_port}"
    elif parsed.port:
        host = f"{host}:{parsed.port}"

    return f"{parsed.scheme}://{host}"


def _flask_response_hook(span: object, _status: str, _response_headers: object) -> None:
    """Add route details to Flask server spans."""
    try:
        if not span or not span.is_recording():
            return

        route_rule = request.url_rule.rule if request.url_rule else None
        # For catch-all static route, use the real requested path so Uptrace has useful grouping.
        if request.endpoint == "serve_static" and route_rule == "/<path:filename>":
            span_route = request.path
        else:
            span_route = route_rule or request.path
        method = (request.method or "HTTP").upper()
        # OAuth and upload links may contain credentials in their query string.
        target = request.path

        span.update_name(f"{method} {span_route}")
        span.set_attribute("http.route", span_route)
        span.set_attribute("http_route", span_route)
        span.set_attribute("http.target", target)
        span.set_attribute("url.query", "")
        span.set_attribute("http.url", request.base_url)
        span.set_attribute("flask.endpoint", request.endpoint or "unknown")
    except Exception:
        _LOG.exception("Failed to enrich Flask request span.")


_PATH_PARAM_RE = re.compile(r"\{[^{}]+\}")
_SEGMENT_INT_RE = re.compile(r"^\d+$")
_SEGMENT_UUID_RE = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$"
)
_SEGMENT_HEX_RE = re.compile(r"^[0-9a-fA-F]{16,}$")


def _template_to_regex(path_template: str) -> re.Pattern[str]:
    chunks: list[str] = []
    cursor = 0
    for match in _PATH_PARAM_RE.finditer(path_template):
        static_part = path_template[cursor:match.start()]
        if static_part:
            chunks.append(re.escape(static_part))
        chunks.append(r"[^/]+")
        cursor = match.end()

    tail = path_template[cursor:]
    if tail:
        chunks.append(re.escape(tail))

    return re.compile(rf"^{''.join(chunks)}$")


@lru_cache(maxsize=1)
def _api_path_templates() -> tuple[tuple[re.Pattern[str], str], ...]:
    try:
        import app_config

        templates: list[tuple[re.Pattern[str], str]] = []
        paths = app_config.PUBLIC_CONFIG.get("api", {}).get("paths", {})
        for category in paths.values():
            if not isinstance(category, dict):
                continue
            for entry in category.values():
                if not isinstance(entry, dict):
                    continue
                path_template = entry.get("path")
                if isinstance(path_template, str) and path_template.startswith("/"):
                    templates.append((_template_to_regex(path_template), path_template))

        # More specific templates first.
        templates.sort(key=lambda item: len(item[1]), reverse=True)
        return tuple(templates)
    except Exception:
        return ()


def _normalize_client_path(path: str) -> str:
    if not path:
        return "/"

    for pattern, path_template in _api_path_templates():
        if pattern.match(path):
            return path_template

    segments = path.split("/")
    for idx, segment in enumerate(segments):
        if not segment:
            continue
        if _SEGMENT_INT_RE.match(segment) or _SEGMENT_UUID_RE.match(segment) or _SEGMENT_HEX_RE.match(segment):
            segments[idx] = "{id}"

    normalized = "/".join(segments)
    return normalized or "/"


def _aiohttp_span_name(params: object) -> str:
    try:
        method = str(getattr(params, "method", "HTTP")).upper()
        url = getattr(params, "url", None)
        path = getattr(url, "path", "") or "/"
        return f"{method} {_normalize_client_path(path)}"
    except Exception:
        return "HTTP"


def _strip_url_query(url: object) -> str:
    # Query strings, fragments and URL userinfo can all carry credentials.
    return str(url.with_query(None).with_fragment(None).with_user(None))


def _aiohttp_request_hook(span: object, params: object) -> None:
    """Add route-like attributes for outbound aiohttp spans."""
    try:
        if not span or not span.is_recording():
            return

        method = str(getattr(params, "method", "HTTP")).upper()
        url = getattr(params, "url", None)
        path = getattr(url, "path", "") or "/"
        route_path = _normalize_client_path(path)

        span.update_name(f"{method} {route_path}")
        span.set_attribute("http.route", route_path)
        span.set_attribute("http_route", route_path)
        span.set_attribute("http.target", path)
    except Exception:
        _LOG.exception("Failed to enrich aiohttp client span.")


def setup_uptrace_telemetry(app: Flask) -> bool:
    """Initialize OpenTelemetry + Uptrace integration.

    Returns True when telemetry is configured, otherwise False.
    """
    global _INSTRUMENTED

    if _INSTRUMENTED or getattr(app, "_uptrace_telemetry_enabled", False):
        return True

    dsn = _read_setting("UPTRACE_DSN")
    if dsn:
        from trace_logging import install_trace_log_context
        install_trace_log_context()

    import otel_logging
    try:
        otel_logging.setup(
            _read_setting("OTEL_EXPORTER_OTLP_LOGS_ENDPOINT"),
            _read_setting("OTEL_SERVICE_NAME", "open-workshop-website"),
            _read_setting("OTEL_SERVICE_VERSION", "dev"),
            _read_setting("OTEL_DEPLOYMENT_ENVIRONMENT", "production"),
        )
    except Exception:
        _LOG.exception("Failed to initialize OTLP logs.")

    if not dsn:
        _LOG.info("UPTRACE_DSN is not configured, telemetry is disabled.")
        return False

    service_name = _read_setting("OTEL_SERVICE_NAME", "open-workshop-website")
    service_version = _read_setting("OTEL_SERVICE_VERSION", "dev")
    service_environment = _read_setting("OTEL_DEPLOYMENT_ENVIRONMENT", "production")
    traces_endpoint = _read_setting("UPTRACE_OTLP_TRACES_URL")
    grpc_endpoint = _read_setting("UPTRACE_OTLP_GRPC_URL")
    protocol = (_read_setting("UPTRACE_OTLP_PROTOCOL") or "").lower().strip()
    flask_excluded_urls = _read_setting("UPTRACE_FLASK_EXCLUDED_URLS", _DEFAULT_FLASK_EXCLUDED_URLS)

    try:
        from opentelemetry import trace
        from opentelemetry.instrumentation.aiohttp_client import AioHttpClientInstrumentor
        from opentelemetry.instrumentation.flask import FlaskInstrumentor
        from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor

        if not protocol:
            parsed = _parse_dsn(dsn)
            has_grpc_query = bool(parse_qs(parsed.query).get("grpc"))
            protocol = "grpc" if (grpc_endpoint or has_grpc_query) else "http"

        if protocol == "grpc":
            from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter as OTLPGrpcSpanExporter

            exporter = OTLPGrpcSpanExporter(
                endpoint=grpc_endpoint or _dsn_to_otlp_grpc_endpoint(dsn),
                headers=(("uptrace-dsn", dsn),),
            )
        elif protocol == "http":
            from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter as OTLPHttpSpanExporter

            exporter = OTLPHttpSpanExporter(
                endpoint=traces_endpoint or _dsn_to_otlp_trace_endpoint(dsn),
                headers={"uptrace-dsn": dsn},
            )
        else:
            raise ValueError("UPTRACE_OTLP_PROTOCOL must be 'http' or 'grpc'.")

        provider = TracerProvider(
            resource=Resource.create(
                {
                    "service.name": service_name,
                    "service.version": service_version,
                    "deployment.environment": service_environment,
                }
            )
        )
        provider.add_span_processor(BatchSpanProcessor(exporter))
        trace.set_tracer_provider(provider)

        # The sitemap index creates its SQLAlchemy engine lazily after startup.
        SQLAlchemyInstrumentor().instrument()

        FlaskInstrumentor().instrument_app(
            app,
            excluded_urls=flask_excluded_urls,
            response_hook=_flask_response_hook,
        )
        from flask import request
        http_logger = logging.getLogger("ow.http")
        http_logger.setLevel(logging.INFO)

        @app.after_request
        def log_traced_request(response):
            if trace.get_current_span().get_span_context().is_valid:
                route = request.url_rule.rule if request.url_rule is not None else "unmatched"
                http_logger.info("HTTP %s %s -> %s", request.method, route, response.status_code)
            return response

        aiohttp_instrumentor = AioHttpClientInstrumentor()
        try:
            aiohttp_instrumentor.instrument(
                span_name=_aiohttp_span_name,
                request_hook=_aiohttp_request_hook,
                url_filter=_strip_url_query,
            )
        except TypeError:
            # Compatibility with older instrumentation versions.
            aiohttp_instrumentor.instrument(
                span_name=_aiohttp_span_name,
                url_filter=_strip_url_query,
            )
        atexit.register(_shutdown_provider, provider)

        _INSTRUMENTED = True
        setattr(app, "_uptrace_telemetry_enabled", True)
        _LOG.info("Uptrace telemetry enabled for service %s via %s.", service_name, protocol)
        return True
    except ImportError:
        _LOG.exception("OpenTelemetry packages are missing. Install dependencies from requirements.txt.")
        return False
    except Exception:
        _LOG.exception("Failed to initialize Uptrace telemetry.")
        return False


def _shutdown_provider(provider: object) -> None:
    try:
        provider.shutdown()  # type: ignore[attr-defined]
    except Exception:
        _LOG.exception("Failed to shutdown telemetry provider cleanly.")
