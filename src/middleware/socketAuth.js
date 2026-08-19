const jwt = require('jsonwebtoken');

/**
 * Socket.io middleware: runs once per connection attempt, BEFORE
 * 'connection' fires. Rejects the handshake outright if the token
 * is missing or invalid, so unauthenticated sockets never get a
 * chance to join rooms or emit events.
 *
 * Client passes the token like:
 *   io(url, { auth: { token: "<jwt>" } })
 */
function socketAuth(jwtSecret) {
  return (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace('Bearer ', '');

      if (!token) {
        return next(new Error('AUTH_MISSING_TOKEN'));
      }

      const payload = jwt.verify(token, jwtSecret);
      socket.userId = payload.sub || payload.userId;
      socket.username = payload.username;

      if (!socket.userId) {
        return next(new Error('AUTH_INVALID_PAYLOAD'));
      }

      next();
    } catch (err) {
      next(new Error('AUTH_INVALID_TOKEN'));
    }
  };
}

module.exports = { socketAuth };
