const mongoose = require('mongoose');

/**
 * Connects to MongoDB. Keeps the process alive on transient failures
 * with a simple retry loop instead of crashing the server.
 */
async function connectDB(uri, { retries = 5, delayMs = 3000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await mongoose.connect(uri, {
        maxPoolSize: 20,
      });
      console.log(`[db] Connected to MongoDB (attempt ${attempt})`);
      return mongoose.connection;
    } catch (err) {
      console.error(`[db] Connection attempt ${attempt} failed: ${err.message}`);
      if (attempt === retries) {
        throw new Error('[db] Exhausted retries connecting to MongoDB');
      }
      await new Promise((res) => setTimeout(res, delayMs));
    }
  }
}

mongoose.connection.on('disconnected', () => {
  console.warn('[db] MongoDB disconnected');
});

mongoose.connection.on('error', (err) => {
  console.error('[db] MongoDB error:', err.message);
});

module.exports = { connectDB, mongoose };
