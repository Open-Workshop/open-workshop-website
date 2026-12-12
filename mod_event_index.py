from __future__ import annotations

import asyncio
import atexit
import datetime
import json
import logging
import os
import re
import threading
import time
import tempfile
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus

import ow_config
import sqlalchemy
from opentelemetry import propagate, trace
from opentelemetry.context import Context
from sqlalchemy import Column, DateTime, Integer, func, inspect, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import declarative_base, sessionmaker


logger = logging.getLogger(__name__)

EVENT_ADDED = "mod.added"
EVENT_CHANGED = "mod.changed"
EVENT_DELETED = "mod.deleted"
KNOWN_EVENTS = {EVENT_ADDED, EVENT_CHANGED, EVENT_DELETED}

_thread: threading.Thread | None = None
_stop_event = threading.Event()
_engine: Engine | None = None
_SessionLocal: sessionmaker | None = None
_sitemap_cache_lock = threading.RLock()
_sitemap_cache_generation = 0
SITEMAP_SHARD_SIZE = 49000
MAX_SITEMAP_SHARD = (2_147_483_647 - 1) // SITEMAP_SHARD_SIZE
Base = declarative_base()


class KnownMod(Base):
    __tablename__ = str(getattr(ow_config, "MOD_EVENTS_INDEX_TABLE", "known_mods"))

    id = Column(Integer, primary_key=True)
    date_update_file = Column(DateTime, nullable=False)


def _read_setting(name: str, default: object = None) -> object:
    return getattr(ow_config, name, default)


def _read_float(name: str, default: float) -> float:
    value = _read_setting(name, default)
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _read_list(name: str, default: list[str] | None = None) -> list[str]:
    value = _read_setting(name, default or [])
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, tuple):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return []
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            return [item.strip() for item in raw.split(",") if item.strip()]
        if isinstance(parsed, list):
            return [str(item).strip() for item in parsed if str(item).strip()]
        return [str(parsed).strip()] if str(parsed).strip() else []
    return []


def _now_utc() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


def _read_sql_port() -> int | None:
    value = getattr(ow_config, "port_sql", None)
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _mysql_url(database: str | None = None) -> str:
    user = quote_plus(str(getattr(ow_config, "user_sql", "")))
    password = quote_plus(str(getattr(ow_config, "password_sql", "")))
    host = str(getattr(ow_config, "url_sql", "localhost"))
    port = _read_sql_port()
    auth = f"{user}:{password}@" if password else f"{user}@"
    location = f"{host}:{port}" if port else host
    path = f"/{quote_plus(database)}" if database else ""
    return f"mysql+mysqldb://{auth}{location}{path}?charset=utf8mb4"


def _index_database() -> str:
    return str(getattr(ow_config, "MOD_EVENTS_INDEX_DATABASE", "website"))


def _quote_mysql_identifier(identifier: str) -> str:
    return "`" + identifier.replace("`", "``") + "`"


def _create_index_database_if_needed() -> None:
    if not bool(getattr(ow_config, "MOD_EVENTS_INDEX_CREATE_DATABASE", True)):
        return

    database = _index_database()
    server_engine = sqlalchemy.create_engine(_mysql_url(None), pool_pre_ping=True)
    try:
        with server_engine.begin() as connection:
            connection.execute(
                text(
                    f"CREATE DATABASE IF NOT EXISTS {_quote_mysql_identifier(database)} "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
            )
    finally:
        server_engine.dispose()


def _get_session_factory() -> sessionmaker:
    global _engine, _SessionLocal

    if _SessionLocal is None:
        _create_index_database_if_needed()
        _engine = sqlalchemy.create_engine(_mysql_url(_index_database()), pool_pre_ping=True)
        Base.metadata.create_all(_engine)
        _drop_unused_columns(_engine)
        _SessionLocal = sessionmaker(bind=_engine, expire_on_commit=False)

    return _SessionLocal


def _drop_unused_columns(engine: Engine) -> None:
    columns = {
        column["name"] for column in inspect(engine).get_columns(KnownMod.__tablename__)
    }
    unused_columns = columns.intersection({"title", "full_description", "deleted"})
    if not unused_columns:
        return

    table = _quote_mysql_identifier(KnownMod.__tablename__)
    with engine.begin() as connection:
        for column in sorted(unused_columns):
            connection.execute(
                text(f"ALTER TABLE {table} DROP COLUMN {_quote_mysql_identifier(column)}")
            )


def _normalize_event_name(value: object) -> str:
    return str(value or "").strip().lower()


def _parse_event_time(value: object) -> datetime.datetime:
    if value is None:
        return _now_utc()
    raw = str(value).strip()
    if not raw:
        return _now_utc()
    try:
        parsed = datetime.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return _now_utc()
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=datetime.timezone.utc)
    return parsed.astimezone(datetime.timezone.utc).replace(tzinfo=None)


def init_index() -> None:
    tracer = trace.get_tracer(__name__)
    with tracer.start_as_current_span("startup.mod_index"):
        _get_session_factory()


def is_enabled() -> bool:
    return bool(_nats_servers())


def _nats_servers() -> list[str]:
    return list(dict.fromkeys(_read_list("NATS_URLS", [])))


def record_mod_event(payload: dict[str, Any]) -> bool:
    event_name = _normalize_event_name(payload.get("event"))
    if event_name not in KNOWN_EVENTS:
        return False

    try:
        mod_id = int(payload["id"])
    except (KeyError, TypeError, ValueError):
        return False

    try:
        public = int(payload["public"])
    except (KeyError, TypeError, ValueError):
        return False

    condition = payload.get("condition")
    if condition is not None:
        try:
            condition = int(condition)
        except (TypeError, ValueError):
            return False
    occurred_at = _parse_event_time(payload.get("occurred_at"))
    should_index = event_name != EVENT_DELETED and public == 0 and (condition is None or condition == 0)

    session = _get_session_factory()()
    changed = False
    try:
        mod = session.get(KnownMod, mod_id)
        if not should_index:
            if mod is not None:
                session.delete(mod)
                changed = True
        elif mod is None:
            mod = KnownMod(id=mod_id)
            session.add(mod)
            changed = True

        if should_index:
            if mod.date_update_file != occurred_at:
                changed = True
            mod.date_update_file = occurred_at
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

    if changed:
        invalidate_sitemap_cache(mod_id)
    return True


def list_sitemap_mods(limit: int = 49000) -> list[dict[str, Any]]:
    session = _get_session_factory()()
    try:
        rows = (
            session.execute(
                select(KnownMod.id, KnownMod.date_update_file)
                .order_by(KnownMod.id)
                .limit(int(limit))
            ).all()
        )
        result = []
        for row in rows:
            update_time = row.date_update_file
            if update_time.tzinfo is None:
                update_time = update_time.replace(tzinfo=datetime.timezone.utc)
            result.append(
                {
                    "id": int(row.id),
                    "date_update_file": update_time,
                }
            )
        return result
    finally:
        session.close()


def iter_sitemap_mods(limit: int = SITEMAP_SHARD_SIZE, *, start_id: int | None = None, end_id: int | None = None):
    """Read the sitemap index incrementally instead of materializing it in memory."""
    session = _get_session_factory()()
    try:
        statement = select(KnownMod.id, KnownMod.date_update_file)
        if start_id is not None:
            statement = statement.where(KnownMod.id >= start_id)
        if end_id is not None:
            statement = statement.where(KnownMod.id < end_id)
        statement = statement.order_by(KnownMod.id).limit(int(limit)).execution_options(yield_per=1000)
        result = session.execute(statement)
        try:
            yield from result
        finally:
            result.close()
    finally:
        session.close()


def list_sitemap_shards() -> list[int]:
    """Use fixed ID ranges so catalog changes never shift unrelated shards."""
    session = _get_session_factory()()
    try:
        shard = func.floor((KnownMod.id - 1) / SITEMAP_SHARD_SIZE)
        rows = session.execute(
            select(shard).where(KnownMod.id > 0).distinct().order_by(shard)
        ).scalars()
        return sorted({0, *(int(value) for value in rows)})
    finally:
        session.close()


def sitemap_revision(shard: int, directory: Path | None = None) -> str:
    directory = directory or Path("website/sitemaps")
    try:
        value = (directory / f".mods-{shard}.revision").read_text(encoding="ascii").strip()
    except FileNotFoundError:
        return "0" * 32
    if not re.fullmatch(r"[0-9a-f]{32}", value):
        raise ValueError("invalid sitemap cache revision")
    return value


def _advance_sitemap_revision(directory: Path, shard: int) -> None:
    fd, temporary = tempfile.mkstemp(dir=str(directory), prefix=".sitemap-revision-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="ascii") as output:
            output.write(uuid.uuid4().hex)
        os.replace(temporary, directory / f".mods-{shard}.revision")
    finally:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass


def invalidate_sitemap_cache(mod_id: int | None = None) -> None:
    global _sitemap_cache_generation
    # Coordinate invalidation with publication of an in-progress sitemap.
    with _sitemap_cache_lock:
        _sitemap_cache_generation += 1
        sitemap_dir = Path("website/sitemaps")
        if not sitemap_dir.exists():
            return
        if mod_id is None or mod_id <= 0:
            shards = {0}
            for path in sitemap_dir.glob(".mods-*.revision"):
                match = re.fullmatch(r"\.mods-(\d+)\.revision", path.name)
                if match:
                    shards.add(int(match.group(1)))
            for path in sitemap_dir.glob("*.sitemap.xml"):
                match = re.search(r"\.mods-(\d+)-[0-9a-f]{32}\.sitemap\.xml$", path.name)
                if match:
                    shards.add(int(match.group(1)))
        else:
            shards = {(mod_id - 1) // SITEMAP_SHARD_SIZE}
        for shard in shards:
            _advance_sitemap_revision(sitemap_dir, shard)
        pattern = "*.sitemap.xml" if mod_id is None or mod_id <= 0 else f"*.mods-{next(iter(shards))}-*.sitemap.xml"
        for path in sitemap_dir.glob(pattern):
            try:
                path.unlink()
            except FileNotFoundError:
                pass
            except Exception:
                logger.exception("Failed to remove sitemap cache file %s", path)


async def _handle_message(message: Any) -> None:
    parent = propagate.extract(getattr(message, "headers", None) or {}, context=Context())
    tracer = trace.get_tracer(__name__)
    with tracer.start_as_current_span(
        "NATS process mod event",
        context=parent,
        kind=trace.SpanKind.CONSUMER,
        attributes={
            "messaging.system": "nats",
            "messaging.operation.name": "process",
            "messaging.destination.name": str(getattr(message, "subject", "mods")),
        },
    ):
        try:
            payload = json.loads(message.data.decode("utf-8"))
        except Exception:
            logger.exception("Invalid NATS mod event payload")
            await message.ack()
            return

        if not isinstance(payload, dict):
            await message.ack()
            return

        if record_mod_event(payload):
            logger.info(
                "Applied mod event event=%s id=%s",
                payload.get("event"),
                payload.get("id"),
            )
        await message.ack()


async def _consume_events() -> None:
    import nats
    from nats.errors import TimeoutError as NatsTimeoutError

    servers = _nats_servers()
    if not servers:
        logger.warning("NATS_URLS is empty; mod event consumer is disabled")
        return

    stream = str(_read_setting("MOD_EVENTS_STREAM", "MOD_EVENTS"))
    subject = str(_read_setting("MOD_EVENTS_SUBJECT", "mods.*"))
    durable = str(
        _read_setting("MOD_EVENTS_DURABLE", "open-workshop-website-mod-index")
    )

    nc = None
    try:
        tracer = trace.get_tracer(__name__)
        with tracer.start_as_current_span(
            "NATS consumer connect",
            attributes={"messaging.system": "nats", "messaging.destination.name": subject},
        ):
            nc = await nats.connect(
                servers=servers,
                connect_timeout=_read_float("MOD_EVENTS_CONNECT_TIMEOUT_SECONDS", 2),
                name="open-workshop-website",
            )
            js = nc.jetstream()
            subscription = await js.pull_subscribe(
                subject,
                durable=durable,
                stream=stream,
            )

        while not _stop_event.is_set():
            try:
                messages = await subscription.fetch(
                    batch=20,
                    timeout=_read_float("MOD_EVENTS_FETCH_TIMEOUT_SECONDS", 1),
                )
            except NatsTimeoutError:
                continue

            for message in messages:
                await _handle_message(message)
    finally:
        if nc is not None:
            await nc.drain()


def _run_consumer_loop() -> None:
    reconnect_delay = _read_float("MOD_EVENTS_RECONNECT_DELAY_SECONDS", 5)
    while not _stop_event.is_set():
        try:
            asyncio.run(_consume_events())
        except ModuleNotFoundError:
            logger.exception("nats-py is not installed; mod events are disabled")
            return
        except Exception:
            logger.exception("NATS mod event consumer stopped with error")
            time.sleep(max(reconnect_delay, 0.1))


def start_background_consumer() -> None:
    global _thread

    if not is_enabled():
        return
    if _thread is not None and _thread.is_alive():
        return

    init_index()
    _stop_event.clear()
    _thread = threading.Thread(
        target=_run_consumer_loop,
        name="mod-event-index",
        daemon=True,
    )
    _thread.start()


def stop_background_consumer() -> None:
    _stop_event.set()
    if _thread is not None and _thread.is_alive():
        _thread.join(timeout=2)


atexit.register(stop_background_consumer)
