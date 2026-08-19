const { registerMessagingHandlers } = require('./messaging');
const { createPresenceManager } = require('./presence');

function initSockets(io, { redisClient, presenceTtlSeconds }) {
  const presence = createPresenceManager(redisClient, io, {
    ttlSeconds: presenceTtlSeconds,
  });

  io.on('connection', async (socket) => {
    const { userId, username } = socket;
    console.log(`[socket] connected user=${userId} socket=${socket.id}`);

    await presence.markOnline(userId, socket.id);

    // Personal room: lets the server target "all of this user's
    // devices" (e.g. notifications, forced logout) without knowing
    // which specific socket IDs they own.
    socket.join(`user:${userId}`);

    registerMessagingHandlers(io, socket);

    socket.on('presence:heartbeat', () => presence.heartbeat(userId));

    socket.on('presence:query', async ({ userIds }, ack) => {
      const status = await presence.bulkStatus(userIds || []);
      ack?.({ ok: true, status });
    });

    socket.on('disconnect', async (reason) => {
      console.log(`[socket] disconnected user=${userId} socket=${socket.id} reason=${reason}`);
      await presence.markOffline(userId, socket.id);
    });

    socket.on('error', (err) => {
      console.error(`[socket] error user=${userId}`, err.message);
    });
  });
}

module.exports = { initSockets };
