import { connect, type NatsConnection } from '@nats-io/transport-node';
import {
  jetstream,
  jetstreamManager,
  AckPolicy,
  DeliverPolicy,
  JetStreamApiError,
  JetStreamApiCodes,
  type ConsumerMessages,
} from '@nats-io/jetstream';
import {
  propagation,
  trace,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  metrics,
} from '@opentelemetry/api';
import { required, positive } from './config.server';
import { enabled, recordEvent, closeSitemap } from './sitemap.server';

let connection: NatsConnection | undefined;
let messages: ConsumerMessages | undefined;
let stopping = false;
let started = false;
const tracer = trace.getTracer('ow.mod-index');
const counter = metrics.getMeter('open-workshop-website').createCounter('ow.sitemap.events');
export function startEvents() {
  if (started || !enabled()) return;
  started = true;
  const servers = required('OW_NATS_URL')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const stream = required('OW_NATS_STREAM'),
    durable = required('OW_NATS_DURABLE'),
    subject = required('OW_NATS_SUBJECT');
  const timeout = positive('OW_NATS_CONNECT_TIMEOUT_MS'),
    delay = positive('OW_NATS_RETRY_MS');
  void (async () => {
    while (!stopping) {
      try {
        connection = await connect({ servers, timeout, name: 'open-workshop-website' });
        const jsm = await jetstreamManager(connection);
        try {
          await jsm.consumers.info(stream, durable);
        } catch (cause) {
          if (
            !(cause instanceof JetStreamApiError) ||
            cause.code !== JetStreamApiCodes.ConsumerNotFound
          )
            throw cause;
          await jsm.consumers.add(stream, {
            durable_name: durable,
            ack_policy: AckPolicy.Explicit,
            deliver_policy: DeliverPolicy.All,
            filter_subject: subject,
          });
        }
        const consumer = await jetstream(connection).consumers.get(stream, durable);
        messages = await consumer.consume({ max_messages: 20 });
        for await (const message of messages) {
          if (stopping) break;
          const headers: Record<string, string> = {};
          if (message.headers)
            for (const key of message.headers.keys()) headers[key] = message.headers.get(key);
          const parent = propagation.extract(ROOT_CONTEXT, headers);
          await tracer.startActiveSpan(
            'NATS process mod event',
            {
              kind: SpanKind.CONSUMER,
              attributes: { 'messaging.system': 'nats', 'messaging.destination.name': subject },
            },
            parent,
            async (span) => {
              try {
                let value: unknown;
                try {
                  value = message.json();
                } catch {
                  message.ack();
                  counter.add(1, { outcome: 'invalid' });
                  return;
                }
                const applied = await recordEvent(value);
                message.ack();
                counter.add(1, { outcome: applied ? 'applied' : 'ignored' });
              } catch (cause) {
                span.setStatus({ code: SpanStatusCode.ERROR });
                counter.add(1, { outcome: 'retry' });
                message.nak(delay);
                console.error('Sitemap event processing failed');
              } finally {
                span.end();
              }
            },
          );
        }
      } catch {
        if (!stopping) console.error('Sitemap NATS consumer disconnected');
      } finally {
        await connection?.close();
        connection = undefined;
        messages = undefined;
      }
      if (!stopping) await new Promise((resolve) => setTimeout(resolve, delay));
    }
  })();
}
export async function stopEvents() {
  stopping = true;
  await messages?.close();
  await connection?.close();
  await closeSitemap();
}
