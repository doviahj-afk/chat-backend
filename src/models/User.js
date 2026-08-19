const { Schema, model } = require('mongoose');

const UserSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    displayName: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    avatarUrl: String,
    // Presence is intentionally NOT stored durably here — that lives in
    // Redis with a TTL (see sockets/presence.js). Storing "online" in
    // Mongo is a classic mistake: it goes stale the instant a server
    // crashes without a clean disconnect.
  },
  { timestamps: true }
);

module.exports = model('User', UserSchema);
