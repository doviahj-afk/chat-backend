const Message = require('../models/Message');

/**
 * Wires up all message-related socket events for a single connected
 * socket. Rooms are used as the fan-out mechanism: joining a room
 * means "deliver me events for this conversation". Socket.io's Redis
 * adapter transparently makes room broadcasts work across server
 * instances, so this code doesn't need to know or care whether the
 * other participant is connected to this same process or another one.
 */
function registerMessagingHandlers(io, socket) {
  const userId = socket.userId;

  socket.on('conversation:join', async ({ conversationId }, ack) => {
    if (!conversationId) return ack?.({ ok: false, error: 'MISSING_CONVERSATION_ID' });
    socket.join(conversationId);
    ack?.({ ok: true });
  });

  socket.on('conversation:leave', ({ conversationId }, ack) => {
    if (conversationId) socket.leave(conversationId);
    ack?.({ ok: true });
  });

  socket.on('message:send', async ({ conversationId, body, type = 'text', attachments = [], clientTempId }, ack) => {
    try {
      if (!conversationId || !body?.trim()) {
        return ack?.({ ok: false, error: 'INVALID_MESSAGE' });
      }

      const message = await Message.create({
        conversationId,
        senderId: userId,
        body: body.trim(),
        type,
        attachments,
      });

      const payload = {
        id: message._id,
        conversationId,
        senderId: userId,
        body: message.body,
        type: message.type,
        attachments: message.attachments,
        createdAt: message.createdAt,
        clientTempId, // lets the sender reconcile its optimistic UI entry
      };

      // Broadcast to everyone in the room INCLUDING the sender's other
      // devices, but the sender's own tab typically reconciles via the ack.
      io.to(conversationId).emit('message:new', payload);

      ack?.({ ok: true, message: payload });
    } catch (err) {
      console.error('[socket:message:send]', err.message);
      ack?.({ ok: false, error: 'SEND_FAILED' });
    }
  });

  socket.on('message:typing', ({ conversationId, isTyping }) => {
    if (!conversationId) return;
    // volatile: typing indicators are fine to drop if the network is
    // congested — no point queuing stale "is typing" events.
    socket.volatile.to(conversationId).emit('message:typing', {
      conversationId,
      userId,
      isTyping: !!isTyping,
    });
  });

  socket.on('message:read', async ({ conversationId, messageIds }, ack) => {
    try {
      if (!Array.isArray(messageIds) || messageIds.length === 0) {
        return ack?.({ ok: false, error: 'INVALID_MESSAGE_IDS' });
      }

      await Message.updateMany(
        { _id: { $in: messageIds }, conversationId },
        { $addToSet: { readBy: userId } }
      );

      socket.to(conversationId).emit('message:read', {
        conversationId,
        userId,
        messageIds,
      });

      ack?.({ ok: true });
    } catch (err) {
      console.error('[socket:message:read]', err.message);
      ack?.({ ok: false, error: 'READ_UPDATE_FAILED' });
    }
  });
}

module.exports = { registerMessagingHandlers };
