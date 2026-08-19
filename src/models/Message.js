const { Schema, model, Types } = require('mongoose');

const MessageSchema = new Schema(
  {
    conversationId: {
      // Room/DM/channel identifier. For 1:1 chats, generate this
      // deterministically from the two user IDs (see utils/conversation.js).
      type: String,
      required: true,
      index: true,
    },
    senderId: {
      type: Types.ObjectId,
      required: true,
      index: true,
    },
    body: {
      type: String,
      required: true,
      maxlength: 8000,
    },
    // 'text' | 'image' | 'file' | 'system'
    type: {
      type: String,
      enum: ['text', 'image', 'file', 'system'],
      default: 'text',
    },
    attachments: [
      {
        url: String,
        mimeType: String,
        sizeBytes: Number,
      },
    ],
    deliveredTo: [{ type: Types.ObjectId }],
    readBy: [{ type: Types.ObjectId }],
    editedAt: Date,
    deletedAt: Date,
  },
  { timestamps: true }
);

// Fast pagination: fetch newest messages in a conversation first.
MessageSchema.index({ conversationId: 1, createdAt: -1 });

module.exports = model('Message', MessageSchema);
