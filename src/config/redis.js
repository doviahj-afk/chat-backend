const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');

/**
 * Render's managed Redis (Key Value) uses TLS (rediss://) with a
 * self-signed cert on some plans. node-redis's TLS validation will
 * reject that by default, so if the URL is rediss:// we relax cert
 * verification. This only affects the TLS handshake to Render's own
 * Redis endpoint, not general app security.
 */
function buildClientOptions(redisUrl) {
  const options = { url: redisUrl };
  if (redisUrl.startsWith('rediss://')) {
    options.socket = { tls: true, rejectUnauthorized: false };
  }
  return options;
}

/**
 * Creates the pub/sub client pair that Socket.io's Redis adapter needs.
 * This is what lets multiple Node.js server instances (behind a load
 * balancer) broadcast events to sockets connected on OTHER instances.
 *
 * Flow: Server A publishes an event -> Redis fans it out -> every
 * subscribed server instance (including Server B, C, ...) emits it
 * to its own locally-connected sockets.
 */
async function createRedisAdapter(redisUrl) {
  const pubClient = createClient(buildClientOptions(redisUrl));
  const subClient = pubClient.duplicate();

  pubClient.on('error', (err) => console.error('[redis:pub] error', err.message));
  subClient.on('error', (err) => console.error('[redis:sub] error', err.message));

  await Promise.all([pubClient.connect(), subClient.connect()]);

  console.log('[redis] Pub/Sub clients connected, adapter ready');

  return {
    adapter: createAdapter(pubClient, subClient),
    pubClient,
    subClient,
  };
}

/**
 * A separate general-purpose Redis client for things that aren't
 * Socket.io's internal pub/sub — e.g. presence keys with TTLs,
 * rate limiting, or caching. Keeping this distinct from the adapter's
 * pub/sub clients is a best practice (those two should stay dedicated
 * to Socket.io's internal traffic).
 */
async function createAppRedisClient(redisUrl) {
  const client = createClient(buildClientOptions(redisUrl));
  client.on('error', (err) => console.error('[redis:app] error', err.message));
  await client.connect();
  return client;
}

module.exports = { createRedisAdapter, createAppRedisClient };
