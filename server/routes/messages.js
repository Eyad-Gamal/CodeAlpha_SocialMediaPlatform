const express = require('express');
const crypto = require('node:crypto');
const multer = require('multer');
const { db } = require('../db');
const { sanitizeText } = require('../utils/security');
const { requireAuth, createRateLimiter } = require('../middleware/auth');
const { processImageFromRequest, MAX_IMAGE_BYTES } = require('../middleware/upload');
const hub = require('../realtime');

const router = express.Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES }
});

const chatLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: 'chat',
  message: 'Sending messages too quickly. Please slow down.'
});

const ALLOWED_REACTIONS = new Set(['❤️', '😂', '😮', '😢', '🙏', '👍', '🔥']);

function formatMessage(row) {
  if (!row) return null;
  let reactions = {};
  try {
    reactions = JSON.parse(row.reactions_json || '{}');
  } catch (_) {
    reactions = {};
  }

  let replyTo = null;
  if (row.reply_to_id) {
    const replyRow = db.prepare(`
      SELECT m.id, m.sender_id, m.content_text, m.media_url, m.is_deleted, u.username, u.full_name
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.id = ?
    `).get(row.reply_to_id);
    if (replyRow) {
      replyTo = {
        id: replyRow.id,
        sender_id: replyRow.sender_id,
        username: replyRow.username,
        full_name: replyRow.full_name,
        content_text: replyRow.is_deleted ? 'Message unsent' : replyRow.content_text,
        media_url: replyRow.is_deleted ? '' : replyRow.media_url
      };
    }
  }

  return {
    id: row.id,
    sender_id: row.sender_id,
    recipient_id: row.recipient_id,
    content_text: row.is_deleted ? 'This message was unsent' : row.content_text,
    media_url: row.is_deleted ? '' : row.media_url,
    reply_to_id: row.reply_to_id,
    reply_to: replyTo,
    reactions,
    status: row.status,
    is_deleted: Boolean(row.is_deleted),
    read_at: row.read_at,
    created_at: row.created_at
  };
}

/**
 * GET /api/v1/messages/conversations
 * Auth: Returns list of conversations (WhatsApp / Instagram DM sidebar) sorted by most recent message,
 * plus suggested contacts so the user can message any friend immediately.
 */
router.get('/conversations', requireAuth, (req, res) => {
  try {
    const myId = req.user.id;

    // Fetch all users who have exchanged messages with current user OR are followed by / following current user
    const partners = db.prepare(`
      SELECT DISTINCT u.id, u.username, u.full_name, u.avatar_url, u.bio, u.role, u.last_seen_at
      FROM users u
      WHERE u.id != ? AND u.is_banned = 0
        AND (
          EXISTS (SELECT 1 FROM messages m WHERE (m.sender_id = ? AND m.recipient_id = u.id) OR (m.sender_id = u.id AND m.recipient_id = ?))
          OR EXISTS (SELECT 1 FROM follows f WHERE (f.follower_id = ? AND f.following_id = u.id) OR (f.follower_id = u.id AND f.following_id = ?))
        )
    `).all(myId, myId, myId, myId, myId);

    const conversations = partners.map((partner) => {
      const lastMsg = db.prepare(`
        SELECT * FROM messages
        WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
        ORDER BY created_at DESC, rowid DESC
        LIMIT 1
      `).get(myId, partner.id, partner.id, myId);

      const unreadCount = db.prepare(`
        SELECT COUNT(*) AS count
        FROM messages
        WHERE sender_id = ? AND recipient_id = ? AND status != 'seen' AND is_deleted = 0
      `).get(partner.id, myId).count;

      return {
        partner: {
          id: partner.id,
          username: partner.username,
          full_name: partner.full_name,
          avatar_url: partner.avatar_url,
          bio: partner.bio,
          role: partner.role,
          last_seen_at: partner.last_seen_at,
          is_online: hub.isOnline(partner.id)
        },
        last_message: formatMessage(lastMsg),
        unread_count: unreadCount,
        updated_at: lastMsg ? lastMsg.created_at : partner.last_seen_at
      };
    });

    conversations.sort((a, b) => {
      if (a.last_message && !b.last_message) return -1;
      if (!a.last_message && b.last_message) return 1;
      return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
    });

    const totalUnread = conversations.reduce((acc, c) => acc + c.unread_count, 0);

    return res.json({
      success: true,
      total_unread: totalUnread,
      conversations
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load chat conversations.'
    });
  }
});

/**
 * GET /api/v1/messages/:userId
 * Auth: Fetch full message thread with `:userId` (or username), mark incoming unread messages as `seen`,
 * and push real-time read receipt (`chat:seen`) to the sender.
 */
router.get('/:userId', requireAuth, (req, res) => {
  try {
    const param = String(req.params.userId || '').trim();
    const partner = db.prepare(`
      SELECT id, username, full_name, avatar_url, bio, role, last_seen_at, is_banned
      FROM users WHERE id = ? OR username = ?
    `).get(param, param);

    if (!partner || partner.is_banned) {
      return res.status(404).json({
        success: false,
        error: 'Chat partner not found.'
      });
    }

    const myId = req.user.id;

    // Mark incoming messages from partner as seen (WhatsApp blue ticks / Instagram "Seen")
    const unseenCount = db.prepare(`
      SELECT COUNT(*) AS count
      FROM messages
      WHERE sender_id = ? AND recipient_id = ? AND status != 'seen'
    `).get(partner.id, myId).count;

    if (unseenCount > 0) {
      db.prepare(`
        UPDATE messages
        SET status = 'seen', read_at = datetime('now')
        WHERE sender_id = ? AND recipient_id = ? AND status != 'seen'
      `).run(partner.id, myId);

      // Also mark message notifications from this partner as read
      db.prepare(`
        UPDATE notifications
        SET is_read = 1
        WHERE recipient_id = ? AND sender_id = ? AND type = 'message' AND is_read = 0
      `).run(myId, partner.id);

      hub.sendToUser(partner.id, {
        event: 'chat:seen',
        data: {
          by_user_id: myId,
          seen_at: new Date().toISOString()
        }
      });
    }

    const rows = db.prepare(`
      SELECT * FROM messages
      WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
      ORDER BY created_at ASC, rowid ASC
      LIMIT 200
    `).all(myId, partner.id, partner.id, myId);

    return res.json({
      success: true,
      partner: {
        ...partner,
        is_online: hub.isOnline(partner.id)
      },
      messages: rows.map(formatMessage)
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load chat messages.'
    });
  }
});

/**
 * POST /api/v1/messages/:userId
 * Auth: Send a live chat message (text and/or validated image attachment, plus optional reply_to_id)
 */
router.post('/:userId', requireAuth, chatLimiter, uploadMiddleware.single('media'), (req, res) => {
  try {
    const param = String(req.params.userId || '').trim();
    const partner = db.prepare(`
      SELECT id, username, full_name, avatar_url, is_banned
      FROM users WHERE id = ? OR username = ?
    `).get(param, param);

    if (!partner || partner.is_banned) {
      return res.status(404).json({
        success: false,
        error: 'Recipient user not found.'
      });
    }

    if (partner.id === req.user.id) {
      return res.status(400).json({
        success: false,
        error: 'You cannot send a direct message to yourself.'
      });
    }

    const contentText = sanitizeText(req.body?.content_text || req.body?.text || '', 2000);
    let mediaUrl = '';

    try {
      const uploadedPath = processImageFromRequest(req, 'media');
      if (uploadedPath) {
        mediaUrl = uploadedPath;
      } else if (req.body?.media_url && typeof req.body.media_url === 'string') {
        const candidate = req.body.media_url.trim();
        if (candidate.startsWith('/uploads/') || candidate.startsWith('https://')) {
          mediaUrl = candidate;
        }
      }
    } catch (uploadErr) {
      return res.status(400).json({
        success: false,
        error: uploadErr.message
      });
    }

    if (!contentText && !mediaUrl) {
      return res.status(400).json({
        success: false,
        error: 'Message must contain text or an image.'
      });
    }

    const replyToId = req.body?.reply_to_id || null;
    if (replyToId) {
      const replyTarget = db.prepare('SELECT id FROM messages WHERE id = ?').get(replyToId);
      if (!replyTarget) {
        return res.status(400).json({
          success: false,
          error: 'Replied message not found.'
        });
      }
    }

    const messageId = crypto.randomUUID();
    const isRecipientOnline = hub.isOnline(partner.id);
    const initialStatus = isRecipientOnline ? 'delivered' : 'sent';

    db.prepare(`
      INSERT INTO messages (id, sender_id, recipient_id, content_text, media_url, reply_to_id, reactions_json, status)
      VALUES (?, ?, ?, ?, ?, ?, '{}', ?)
    `).run(messageId, req.user.id, partner.id, contentText, mediaUrl, replyToId, initialStatus);

    const createdRow = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
    const formatted = formatMessage(createdRow);

    // Push real-time message to recipient over WebSocket / SSE
    hub.sendToUser(partner.id, {
      event: 'chat:message',
      data: {
        message: formatted,
        sender: {
          id: req.user.id,
          username: req.user.username,
          full_name: req.user.full_name,
          avatar_url: req.user.avatar_url
        }
      }
    });

    // If recipient is offline, record an unread 'message' notification so it also appears in Notifications when they return
    if (!isRecipientOnline) {
      hub.createAndPushNotification({
        recipientId: partner.id,
        senderId: req.user.id,
        type: 'message',
        messageText: `@${req.user.username} sent you a message: "${(contentText || 'Photo').slice(0, 60)}"`
      });
    }

    // Also echo to any other open tabs of the sender
    hub.sendToUser(req.user.id, {
      event: 'chat:message:sent',
      data: {
        message: formatted
      }
    });

    return res.status(201).json({
      success: true,
      message: formatted
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to send message.'
    });
  }
});

/**
 * POST /api/v1/messages/:messageId/react
 * Auth: Toggle an emoji reaction on a chat message (Instagram / WhatsApp style)
 */
router.post('/:messageId/react', requireAuth, (req, res) => {
  try {
    const emoji = String(req.body?.emoji || '❤️').trim();
    if (!ALLOWED_REACTIONS.has(emoji)) {
      return res.status(400).json({
        success: false,
        error: 'Unsupported reaction emoji.'
      });
    }

    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
    if (!msg || msg.is_deleted) {
      return res.status(404).json({
        success: false,
        error: 'Message not found.'
      });
    }

    if (msg.sender_id !== req.user.id && msg.recipient_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'You are not a participant in this conversation.'
      });
    }

    let reactions = {};
    try {
      reactions = JSON.parse(msg.reactions_json || '{}');
    } catch (_) {
      reactions = {};
    }

    const currentList = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
    if (currentList.includes(req.user.id)) {
      reactions[emoji] = currentList.filter((id) => id !== req.user.id);
      if (reactions[emoji].length === 0) {
        delete reactions[emoji];
      }
    } else {
      reactions[emoji] = [...currentList, req.user.id];
    }

    db.prepare('UPDATE messages SET reactions_json = ? WHERE id = ?').run(JSON.stringify(reactions), msg.id);

    const partnerId = msg.sender_id === req.user.id ? msg.recipient_id : msg.sender_id;
    const reactionPayload = {
      event: 'chat:reaction',
      data: {
        message_id: msg.id,
        reactions,
        user_id: req.user.id,
        emoji
      }
    };

    hub.sendToUser(partnerId, reactionPayload);
    hub.sendToUser(req.user.id, reactionPayload);

    return res.json({
      success: true,
      message_id: msg.id,
      reactions
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to react to message.'
    });
  }
});

/**
 * PUT /api/v1/messages/:userId/read
 * Auth: Explicitly mark all messages from `:userId` as `seen` (double blue check ✓✓)
 */
router.put('/:userId/read', requireAuth, (req, res) => {
  try {
    const partnerId = String(req.params.userId || '').trim();
    db.prepare(`
      UPDATE messages
      SET status = 'seen', read_at = datetime('now')
      WHERE sender_id = ? AND recipient_id = ? AND status != 'seen'
    `).run(partnerId, req.user.id);

    hub.sendToUser(partnerId, {
      event: 'chat:seen',
      data: {
        by_user_id: req.user.id,
        seen_at: new Date().toISOString()
      }
    });

    return res.json({
      success: true
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update read status.'
    });
  }
});

/**
 * POST /api/v1/messages/:userId/typing
 * Auth: Emit typing indicator to chat partner
 */
router.post('/:userId/typing', requireAuth, (req, res) => {
  const partnerId = String(req.params.userId || '').trim();
  hub.handleIncomingClientEvent(req.user.id, {
    event: 'chat:typing',
    data: {
      recipient_id: partnerId,
      is_typing: Boolean(req.body?.is_typing)
    }
  });
  return res.json({ success: true });
});

/**
 * DELETE /api/v1/messages/:messageId
 * Auth (Sender): Unsend a message in live chat (Instagram "Unsend" / WhatsApp "Delete for everyone")
 */
router.delete('/:messageId', requireAuth, (req, res) => {
  try {
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
    if (!msg) {
      return res.status(404).json({
        success: false,
        error: 'Message not found.'
      });
    }

    if (msg.sender_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'You can only unsend your own messages.'
      });
    }

    db.prepare(`
      UPDATE messages
      SET is_deleted = 1, content_text = '', media_url = '', reactions_json = '{}'
      WHERE id = ?
    `).run(msg.id);

    const payload = {
      event: 'chat:unsend',
      data: {
        message_id: msg.id,
        sender_id: msg.sender_id,
        recipient_id: msg.recipient_id
      }
    };

    hub.sendToUser(msg.recipient_id, payload);
    hub.sendToUser(msg.sender_id, payload);

    return res.json({
      success: true,
      message: 'Message unsent.',
      message_id: msg.id
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to unsend message.'
    });
  }
});

module.exports = router;
