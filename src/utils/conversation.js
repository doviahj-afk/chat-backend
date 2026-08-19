/**
 * Builds a deterministic conversation ID for a 1:1 DM so both
 * participants always land on the same Socket.io room regardless
 * of who initiated it. Sort the IDs so (A,B) and (B,A) collide.
 */
function directConversationId(userIdA, userIdB) {
  return [String(userIdA), String(userIdB)].sort().join(':');
}

/**
 * Group/channel conversations just use their own Mongo ObjectId as
 * the room name — no need to derive anything.
 */
function groupConversationId(groupId) {
  return `group:${String(groupId)}`;
}

module.exports = { directConversationId, groupConversationId };
