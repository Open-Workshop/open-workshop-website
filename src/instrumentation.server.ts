import { NodeSDK } from '@opentelemetry/sdk-node';
import { config } from '#lib/server/config.server.ts';
import { startEvents, stopEvents } from '#lib/server/events.server.ts';

config();
const sdk = new NodeSDK();
sdk.start();
startEvents();
async function shutdown() {
  await stopEvents();
  await sdk.shutdown();
}
process.once('SIGINT', () => {
  void shutdown();
});
process.once('SIGTERM', () => {
  void shutdown();
});
