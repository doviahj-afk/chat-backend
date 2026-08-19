require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { Server } = require('socket.io');

const { connectDB } = require('./config/db');
const { createRedisAdapter, createAppRedisClient } = require('./config/redis');
const { socketAuth } = require('./middleware/socketAuth');
const { initSockets } = require('./sockets');
const { messagesRouter } = require('./routes/messages');

const PORT = process.env.PORT || 4000;
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN || '*').split(',');
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/chatapp';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';
const PRESENCE_TTL = parseInt(process.env.PRESENCE_TTL_SECONDS, 10) || 30;

async function main() {
  // 1. Persistent storage
  await connectDB(MONGO_URI);

  // 2. Redis: one pair of clients dedicated to the Socket.io adapter,
  //    one separate client for app-level use (presence sets).
  const { adapter, pubClient } = await createRedisAdapter(REDIS_URL);
  const appRedisClient = await createAppRedisClient(REDIS_URL);

  // 3. HTTP + Express (kept minimal — this service is primarily a
  //    WebSocket server; REST here is just for cold-start history)
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: CLIENT_ORIGIN }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => res.json({ ok: true, uptime: process.uptime() }));
  app.use('/api/messages', messagesRouter(JWT_SECRET));

  const httpServer = http.createServer(app);

  // 4. Socket.io, wired to the Redis adapter so events broadcast
  //    correctly across every horizontally-scaled instance of this
  //    server, not just the one a given client happens to be on.
  const io = new Server(httpServer, {
    cors: { origin: CLIENT_ORIGIN },
    adapter,
    // Stateless-friendly: don't rely on sticky sessions being perfect;
    // still recommended at the load balancer, but this keeps recovery
    // graceful if a reconnect lands on a different instance.
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
    },
  });

  io.use(socketAuth(JWT_SECRET));

  initSockets(io, { redisClient: appRedisClient, presenceTtlSeconds: PRESENCE_TTL });

  httpServer.listen(PORT, () => {
    console.log(`[server] listening on :${PORT}`);
  });

  // Graceful shutdown: stop accepting new work, let in-flight events
  // flush, then close connections cleanly so presence TTLs don't have
  // to be relied on for normal deploys.
  const shutdown = async (signal) => {
    console.log(`[server] received ${signal}, shutting down`);
    io.close();
    httpServer.close();
    await pubClient.quit().catch(() => {});
    await appRedisClient.quit().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
