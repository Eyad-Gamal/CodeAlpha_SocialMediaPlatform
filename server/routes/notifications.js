const express = require('express');
const { db } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

/**
 * Aggregates similar notifications (e.g. "Salma and 4 others liked your post")
 * to reduce UI clutter and database load under viral activity.
 */
function aggregateNotifications(notifications) {
  const groups = new Map();
  const result = [];

  for (const n of notifications) {
    // Group likes or comments targeting the same post
    if ((n.type === 'like' || n.type === 'comment') && n.post_id) {
      const key = `${n.type}:${n.post_id}`;
      if (!groups.has(key)) {
        const groupItem = {
          ...n,
          actors: [n.sender],
          actors_count: 1,
          aggregated_text: n.message_text
        };
        groups.set(key, groupItem);
        result.push(groupItem);
      } else {
        const existing = groups.get(key);
        if (!existing.actors.some((a) => a.id === n.sender.id)) {
          existing.actors.push(n.sender);
          existing.actors_count = existing.actors.length;
        }
        if (!n.is_read) existing.is_read = false;

        const leadName = existing.actors[0]?.full_name || existing.actors[0]?.username || 'Someone';
        const othersCount = existing.actors_count - 1;
        if (othersCount > 0) {
          const actionVerb = n.type === 'like' ? 'liked your post' : 'commented on your post';
          existing.aggregated_text = `${leadName} and ${othersCount} other${othersCount > 1 ? 's' : ''} ${actionVerb}.`;
        }
      }
    } else {
      result.push({
        ...n,
        actors: [n.sender],
        actors_count: 1,
        aggregated_text: n.message_text
      });
    }
  }

  return result;
}

/**
 * GET /api/v1/notifications
 * Auth: Fetch in-app notifications (raw list + smart aggregated notifications)
 */
router.get('/', requireAuth, (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const rows = db.prepare(`
      SELECT
        n.*,
        u.username AS sender_username,
        u.full_name AS sender_full_name,
        u.avatar_url AS sender_avatar_url
      FROM notifications n
      JOIN users u ON u.id = n.sender_id
      WHERE n.recipient_id = ?
      ORDER BY n.created_at DESC, n.rowid DESC
      LIMIT ?
    `).all(req.user.id, limit);

    const unreadCount = db.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE recipient_id = ? AND is_read = 0
    `).get(req.user.id).count;

    const notifications = rows.map((r) => ({
      id: r.id,
      recipient_id: r.recipient_id,
      sender_id: r.sender_id,
      type: r.type,
      post_id: r.post_id,
      message_text: r.message_text,
      is_read: Boolean(r.is_read),
      created_at: r.created_at,
      sender: {
        id: r.sender_id,
        username: r.sender_username,
        full_name: r.sender_full_name,
        avatar_url: r.sender_avatar_url
      }
    }));

    const grouped = aggregateNotifications(notifications);

    return res.json({
      success: true,
      unread_count: unreadCount,
      notifications,
      grouped_notifications: grouped
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load notifications.'
    });
  }
});

/**
 * PUT /api/v1/notifications/read
 * Auth: Mark all or a single notification as read
 */
router.put('/read', requireAuth, (req, res) => {
  try {
    const notificationId = req.body?.notification_id;
    if (notificationId) {
      db.prepare(`
        UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?
      `).run(notificationId, req.user.id);
    } else {
      db.prepare(`
        UPDATE notifications SET is_read = 1 WHERE recipient_id = ?
      `).run(req.user.id);
    }

    const unreadCount = db.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE recipient_id = ? AND is_read = 0
    `).get(req.user.id).count;

    return res.json({
      success: true,
      unread_count: unreadCount
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to mark notifications as read.'
    });
  }
});

module.exports = router;
