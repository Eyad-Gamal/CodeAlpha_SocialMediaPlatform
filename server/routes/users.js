const express = require('express');
const crypto = require('node:crypto');
const { db, withTransaction } = require('../db');
const { sanitizeText, verifyPassword, revokeJwt, logAuditEvent } = require('../utils/security');
const { requireAuth, optionalAuth, createRateLimiter } = require('../middleware/auth');
const { processImageFromRequest } = require('../middleware/upload');
const cache = require('../services/cache');
const hub = require('../realtime');

const router = express.Router();

const followRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 35,
  keyPrefix: 'follow-action',
  byUser: true,
  message: 'Anti-spam protection: too many follow/unfollow actions in a short period.'
});

/**
 * Helper to enrich user profile with follower/following/post counts, online status, and `is_following`
 */
function enrichUserProfile(userRow, viewerId = null) {
  if (!userRow) return null;
  const stats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM follows WHERE following_id = ?) AS followers_count,
      (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following_count,
      (SELECT COUNT(*) FROM posts WHERE user_id = ?) AS posts_count
  `).get(userRow.id, userRow.id, userRow.id);

  let isFollowing = false;
  let followsViewer = false;
  if (viewerId && viewerId !== userRow.id) {
    isFollowing = Boolean(
      db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(viewerId, userRow.id)
    );
    followsViewer = Boolean(
      db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(userRow.id, viewerId)
    );
  }

  return {
    id: userRow.id,
    username: userRow.username,
    full_name: userRow.full_name,
    bio: userRow.bio,
    avatar_url: userRow.avatar_url,
    cover_url: userRow.cover_url,
    role: userRow.role,
    is_banned: Boolean(userRow.is_banned),
    warnings_count: userRow.warnings_count || 0,
    muted_until: userRow.muted_until || null,
    last_seen_at: userRow.last_seen_at,
    created_at: userRow.created_at,
    is_online: hub.isOnline(userRow.id),
    followers_count: stats.followers_count,
    following_count: stats.following_count,
    posts_count: stats.posts_count,
    isFollowing,
    is_following: isFollowing,
    follows_viewer: followsViewer
  };
}

/**
 * GET /api/v1/users/suggestions
 * Returns "Who to Follow" suggestions and search results
 */
router.get('/suggestions', optionalAuth, (req, res) => {
  try {
    const viewerId = req.user ? req.user.id : null;
    const search = String(req.query.q || '').trim();
    const limit = Math.min(30, Math.max(1, parseInt(req.query.limit, 10) || 8));

    let rows;
    if (search) {
      const pattern = `%${search}%`;
      rows = db.prepare(`
        SELECT * FROM users
        WHERE is_banned = 0
          AND (username LIKE ? OR full_name LIKE ? OR bio LIKE ?)
        ORDER BY created_at DESC
        LIMIT ?
      `).all(pattern, pattern, pattern, limit);
    } else if (viewerId) {
      rows = db.prepare(`
        SELECT u.*
        FROM users u
        WHERE u.id != ? AND u.is_banned = 0
        ORDER BY
          CASE WHEN EXISTS (
            SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id
          ) THEN 1 ELSE 0 END ASC,
          (SELECT COUNT(*) FROM follows f2 WHERE f2.following_id = u.id) DESC,
          u.created_at DESC
        LIMIT ?
      `).all(viewerId, viewerId, limit);
    } else {
      rows = db.prepare(`
        SELECT u.*
        FROM users u
        WHERE u.is_banned = 0
        ORDER BY (SELECT COUNT(*) FROM follows f2 WHERE f2.following_id = u.id) DESC
        LIMIT ?
      `).all(limit);
    }

    const users = rows.map((u) => enrichUserProfile(u, viewerId));
    return res.json({
      success: true,
      users
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load user suggestions.'
    });
  }
});

/**
 * PUT /api/v1/users/profile
 * Auth: Update bio, full_name, avatar_url / avatar upload, and cover_url / cover upload (FR-01)
 */
router.put('/profile', requireAuth, (req, res) => {
  try {
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    const fullName = req.body?.full_name !== undefined
      ? sanitizeText(req.body.full_name, 80)
      : current.full_name;

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Full name must be at least 2 characters long.'
      });
    }

    const bio = req.body?.bio !== undefined
      ? sanitizeText(req.body.bio, 300)
      : current.bio;

    let avatarUrl = current.avatar_url;
    let coverUrl = current.cover_url;

    if (req.body?.avatar_base64) {
      avatarUrl = processImageFromRequest({ body: { image_base64: req.body.avatar_base64 } });
    } else if (req.body?.avatar_url !== undefined) {
      const candidate = String(req.body.avatar_url).trim();
      if (candidate === '' || candidate.startsWith('/uploads/') || candidate.startsWith('https://')) {
        avatarUrl = candidate;
      } else {
        return res.status(400).json({
          success: false,
          error: 'Avatar URL must be a valid HTTPS URL or uploaded image.'
        });
      }
    }

    if (req.body?.cover_base64) {
      coverUrl = processImageFromRequest({ body: { image_base64: req.body.cover_base64 } });
    } else if (req.body?.cover_url !== undefined) {
      const candidate = String(req.body.cover_url).trim();
      if (candidate === '' || candidate.startsWith('/uploads/') || candidate.startsWith('https://')) {
        coverUrl = candidate;
      } else {
        return res.status(400).json({
          success: false,
          error: 'Cover URL must be a valid HTTPS URL or uploaded image.'
        });
      }
    }

    db.prepare(`
      UPDATE users
      SET full_name = ?, bio = ?, avatar_url = ?, cover_url = ?
      WHERE id = ?
    `).run(fullName, bio, avatarUrl, coverUrl, req.user.id);

    cache.invalidatePrefix('profile:');
    cache.invalidatePrefix('explore:');

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: enrichUserProfile(updated, req.user.id)
    });
  } catch (err) {
    return res.status(400).json({
      success: false,
      error: err.message || 'Failed to update profile.'
    });
  }
});

/**
 * DELETE /api/v1/users/account
 * Auth: Self-service account and personal data erasure (GDPR / Privacy compliance)
 */
router.delete('/account', requireAuth, (req, res) => {
  try {
    const password = req.body?.password;
    if (!password) {
      return res.status(400).json({
        success: false,
        error: 'Please confirm your password to permanently delete your account.'
      });
    }

    const userRecord = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(password, userRecord.password_hash)) {
      return res.status(401).json({
        success: false,
        error: 'Incorrect password.'
      });
    }

    withTransaction(() => {
      if (req.tokenPayload?.jti) {
        revokeJwt(req.tokenPayload.jti, req.user.id, req.tokenPayload.exp);
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
      // Recompute cached likes & comments counts after cascade delete
      db.exec(`
        UPDATE posts SET likes_count = (SELECT COUNT(*) FROM likes WHERE likes.post_id = posts.id);
        UPDATE posts SET comments_count = (SELECT COUNT(*) FROM comments WHERE comments.post_id = posts.id);
      `);
    });

    cache.invalidatePrefix('profile:');
    cache.invalidatePrefix('explore:');
    res.clearCookie('codealpha_token', { path: '/' });
    logAuditEvent(null, 'ACCOUNT_SELF_DELETED', req.ip, { username: userRecord.username });

    return res.json({
      success: true,
      message: 'Your account and associated personal data have been permanently deleted.'
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete account.'
    });
  }
});

/**
 * GET /api/v1/users/:username
 * Fetches user profile by username (or ID) with Cache-Aside
 */
router.get('/:username', optionalAuth, (req, res) => {
  try {
    const param = String(req.params.username || '').trim();
    const viewerId = req.user ? req.user.id : null;
    const cacheKey = `profile:${param.toLowerCase()}:v=${viewerId || 'guest'}`;

    const cached = cache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json({
        success: true,
        cached: true,
        user: cached
      });
    }

    const userRow = db.prepare(`
      SELECT * FROM users WHERE username = ? OR id = ?
    `).get(param, param);

    if (!userRow) {
      return res.status(404).json({
        success: false,
        error: 'User not found.'
      });
    }

    const profile = enrichUserProfile(userRow, viewerId);
    cache.set(cacheKey, profile, 25);
    res.setHeader('X-Cache', 'MISS');

    return res.json({
      success: true,
      cached: false,
      user: profile
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch user profile.'
    });
  }
});

/**
 * GET /api/v1/users/:username/followers
 */
router.get('/:username/followers', optionalAuth, (req, res) => {
  try {
    const param = String(req.params.username || '').trim();
    const target = db.prepare('SELECT id FROM users WHERE username = ? OR id = ?').get(param, param);
    if (!target) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }
    const viewerId = req.user ? req.user.id : null;
    const rows = db.prepare(`
      SELECT u.*
      FROM follows f
      JOIN users u ON u.id = f.follower_id
      WHERE f.following_id = ? AND u.is_banned = 0
      ORDER BY f.created_at DESC
    `).all(target.id);

    return res.json({
      success: true,
      followers: rows.map((u) => enrichUserProfile(u, viewerId))
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Failed to load followers.' });
  }
});

/**
 * GET /api/v1/users/:username/following
 */
router.get('/:username/following', optionalAuth, (req, res) => {
  try {
    const param = String(req.params.username || '').trim();
    const target = db.prepare('SELECT id FROM users WHERE username = ? OR id = ?').get(param, param);
    if (!target) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }
    const viewerId = req.user ? req.user.id : null;
    const rows = db.prepare(`
      SELECT u.*
      FROM follows f
      JOIN users u ON u.id = f.following_id
      WHERE f.follower_id = ? AND u.is_banned = 0
      ORDER BY f.created_at DESC
    `).all(target.id);

    return res.json({
      success: true,
      following: rows.map((u) => enrichUserProfile(u, viewerId))
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Failed to load following list.' });
  }
});

/**
 * POST /api/v1/users/:id/follow
 * Auth: Toggle Follow/Unfollow for another user and return updated follower counters (FR-03)
 */
router.post('/:id/follow', requireAuth, followRateLimiter, (req, res) => {
  try {
    const param = String(req.params.id || '').trim();
    const targetUser = db.prepare('SELECT * FROM users WHERE id = ? OR username = ?').get(param, param);

    if (!targetUser || targetUser.is_banned) {
      return res.status(404).json({
        success: false,
        error: 'Target user not found.'
      });
    }

    if (targetUser.id === req.user.id) {
      return res.status(400).json({
        success: false,
        error: 'You cannot follow yourself.'
      });
    }

    let isFollowing = false;
    withTransaction(() => {
      const existing = db.prepare(`
        SELECT id FROM follows WHERE follower_id = ? AND following_id = ?
      `).get(req.user.id, targetUser.id);

      if (existing) {
        db.prepare('DELETE FROM follows WHERE id = ?').run(existing.id);
        isFollowing = false;
      } else {
        db.prepare(`
          INSERT INTO follows (id, follower_id, following_id)
          VALUES (?, ?, ?)
        `).run(`flw-${crypto.randomUUID()}`, req.user.id, targetUser.id);
        isFollowing = true;
      }
    });

    cache.invalidatePrefix('profile:');

    if (isFollowing) {
      hub.createAndPushNotification({
        recipientId: targetUser.id,
        senderId: req.user.id,
        type: 'follow',
        messageText: `@${req.user.username} started following you.`
      });
    }

    const updatedTarget = enrichUserProfile(targetUser, req.user.id);
    return res.json({
      success: true,
      isFollowing,
      is_following: isFollowing,
      followers_count: updatedTarget.followers_count,
      following_count: updatedTarget.following_count,
      user: updatedTarget
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update follow status.'
    });
  }
});

module.exports = {
  router,
  enrichUserProfile
};
