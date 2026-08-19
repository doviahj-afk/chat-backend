const PRESENCE_KEY = (userId) => `presence:${userId}`;

/**
 * Presence is tracked in Redis, not Mongo, because:
 *  1. It changes constantly (every heartbeat) — bad fit for a durable DB.
 *  2. TTL keys give us automatic "offline" detection if a server dies
 *     without emitting a clean disconnect (crash, network partition).
 *  3. It needs to be visible to ALL server instances, not just the one
 *     the user is connected to.
 *
 * A user can have multiple sockets open (phone + laptop), so we store
 * a SET of active socket IDs per user rather than a single flag. The
 * user is "online" as long as that set is non-empty.
 */
function createPresenceManager(redisClient, io, { ttlSeconds = 30 } = {}) {
  const socketSetKey = (userId) => `presence:sockets:${userId}`;

  async function markOnline(userId, socketId) {
    const key = socketSetKey(userId);
    const wasOffline = (await redisClient.sCard(key)) === 0;

    await redisClient.sAdd(key, socketId);
    await redisClient.expire(key, ttlSeconds);

    if (wasOffline) {
      io.emit('presence:update', { userId, status: 'online' });
    }
  }

  async function markOffline(userId, socketId) {
    const key = socketSetKey(userId);
    await redisClient.sRem(key, socketId);
    const remaining = await redisClient.sCard(key);

    if (remaining === 0) {
      await redisClient.del(key);
      io.emit('presence:update', { userId, status: 'offline' });
    }
  }

  // Call periodically from the client (or on a server-side interval
  // per connected socket) to keep the TTL from expiring under a
  // still-active connection.
  async function heartbeat(userId) {
    await redisClient.expire(socketSetKey(userId), ttlSeconds);
  }

  async function isOnline(userId) {
    return (await redisClient.exists(socketSetKey(userId))) === 1;
  }

  async function bulkStatus(userIds) {
    const results = await Promise.all(
      userIds.map(async (id) => [id, await isOnline(id)])
    );
    return Object.fromEntries(results);
  }

  return { markOnline, markOffline, heartbeat, isOnline, bulkStatus };
}

module.exports = { createPresenceManager, PRESENCE_KEY };
