const express = require('express');
const jwt = require('jsonwebtoken');
const Message = require('../models/Message');

function requireAuth(jwtSecret) {
  return (req, res, next) => {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'MISSING_TOKEN' });
    try {
      req.user = jwt.verify(token, jwtSecret);
      next();
    } catch {
      return res.status(401).json({ error: 'INVALID_TOKEN' });
    }
  };
}

function messagesRouter(jwtSecret) {
  const router = express.Router();
  router.use(requireAuth(jwtSecret));

  // GET /api/messages/:conversationId?before=<ISODate>&limit=50
  // Cursor-based pagination on createdAt — far cheaper at scale than
  // offset/skip pagination once a conversation has tens of thousands
  // of messages.
  router.get('/:conversationId', async (req, res) => {
    try {
      const { conversationId } = req.params;
      const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
      const before = req.query.before ? new Date(req.query.before) : new Date();

      const messages = await Message.find({
        conversationId,
        createdAt: { $lt: before },
        deletedAt: null,
      })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();

      res.json({
        ok: true,
        messages: messages.reverse(), // return oldest-first for easy rendering
        nextCursor: messages.length ? messages[0].createdAt : null,
      });
    } catch (err) {
      console.error('[route:messages]', err.message);
      res.status(500).json({ ok: false, error: 'FETCH_FAILED' });
    }
  });

  return router;
}

module.exports = { messagesRouter };
