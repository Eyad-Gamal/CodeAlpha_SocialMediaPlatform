const express = require('express');
const crypto = require('node:crypto');
const multer = require('multer');
const { db, withTransaction } = require('../db');
const { sanitizeText } = require('../utils/security');
const { requireAuth, optionalAuth, createRateLimiter } = require('../middleware/auth');
const { processImageFromRequest, MAX_IMAGE_BYTES } = require('../middleware/upload');
const { inspectContentSafety, checkUserMuteStatus } = require('../utils/moderationFilter');
const cache = require('../services/cache');
const queue = require('../services/queue');
const hub = require('../realtime');

const router = express.Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES }
});

// Per-account content creation rate limiter (Anti-Spam per Scaling Blueprint)
const contentCreationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyPrefix: 'create-content',
  byUser: true,
  message: 'Anti-spam protection: you are publishing posts or comments too rapidly. Please wait a minute.'
});

/**
 * Formats a post row with author info, `is_liked` boolean for the current viewer, and nested comments preview
 */
function enrichPost(postRow, viewerId = null, includeAllComments = false) {
  if (!postRow) return null;

  let isLiked = false;
  if (viewerId) {
    isLiked = Boolean(
      db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').get(postRow.id, viewerId)
    );
  }

  const commentQuery = `
    SELECT
      c.id, c.post_id, c.user_id, c.parent_id, c.comment_text, c.created_at,
      u.username, u.full_name, u.avatar_url, u.role
    FROM comments c
    JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ?
    ORDER BY c.created_at ASC
    ${includeAllComments ? '' : 'LIMIT 50'}
  `;
  const allComments = db.prepare(commentQuery).all(postRow.id);

  const commentMap = new Map();
  const rootComments = [];
  for (const c of allComments) {
    const formatted = {
      id: c.id,
      post_id: c.post_id,
      user_id: c.user_id,
      parent_id: c.parent_id,
      comment_text: c.comment_text,
      created_at: c.created_at,
      author: {
        id: c.user_id,
        username: c.username,
        full_name: c.full_name,
        avatar_url: c.avatar_url,
        role: c.role
      },
      replies: []
    };
    commentMap.set(c.id, formatted);
  }

  for (const c of commentMap.values()) {
    if (c.parent_id && commentMap.has(c.parent_id)) {
      commentMap.get(c.parent_id).replies.push(c);
    } else {
      rootComments.push(c);
    }
  }

  return {
    id: postRow.id,
    user_id: postRow.user_id,
    content_text: postRow.content_text,
    media_url: postRow.media_url,
    likes_count: postRow.likes_count,
    comments_count: postRow.comments_count,
    created_at: postRow.created_at,
    updated_at: postRow.updated_at,
    is_liked: isLiked,
    isLiked,
    author: {
      id: postRow.user_id,
      username: postRow.username,
      full_name: postRow.full_name,
      avatar_url: postRow.avatar_url,
      role: postRow.role,
      is_online: hub.isOnline(postRow.user_id)
    },
    comments: rootComments
  };
}

/**
 * Parses an opaque cursor string (`<created_at>|<id>`) for O(1) keyset/cursor pagination
 */
function parseCursor(rawCursor) {
  if (!rawCursor || typeof rawCursor !== 'string' || !rawCursor.includes('|')) {
    return null;
  }
  const [createdAt, id] = rawCursor.split('|');
  if (!createdAt || !id) return null;
  return { createdAt, id };
}

function encodeCursor(post) {
  if (!post) return null;
  return `${post.created_at}|${post.id}`;
}

/**
 * GET /api/v1/posts/feed
 * Auth: Personalized Timeline Feed — supports both O(1) Cursor Pagination (?cursor=...)
 * and offset pagination (?page=1&limit=10)
 */
router.get('/feed', requireAuth, (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const cursor = parseCursor(req.query.cursor);

    const totalRow = db.prepare(`
      SELECT COUNT(*) AS total
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE u.is_banned = 0
        AND (
          p.user_id = ?
          OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?)
        )
    `).get(req.user.id, req.user.id);

    let rows;
    if (cursor) {
      rows = db.prepare(`
        SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE u.is_banned = 0
          AND (
            p.user_id = ?
            OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?)
          )
          AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT ?
      `).all(req.user.id, req.user.id, cursor.createdAt, cursor.createdAt, cursor.id, limit + 1);
    } else {
      const offset = (page - 1) * limit;
      rows = db.prepare(`
        SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE u.is_banned = 0
          AND (
            p.user_id = ?
            OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?)
          )
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT ? OFFSET ?
      `).all(req.user.id, req.user.id, limit + 1, offset);
    }

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const posts = sliced.map((r) => enrichPost(r, req.user.id));
    const nextCursor = hasMore && posts.length > 0 ? encodeCursor(posts[posts.length - 1]) : null;

    return res.json({
      success: true,
      page,
      limit,
      total: totalRow.total,
      hasMore,
      nextCursor,
      posts
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load personalized timeline feed.'
    });
  }
});

/**
 * GET /api/v1/posts/explore
 * Public/Auth: Explore public feed with Cache-Aside + Cursor Pagination (?cursor=...) + Search/Tag filter
 */
router.get('/explore', optionalAuth, (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const cursor = parseCursor(req.query.cursor);
    const search = String(req.query.q || '').trim();
    const usernameFilter = String(req.query.username || '').trim();
    const likedByUsername = String(req.query.liked_by || '').trim();
    const mediaOnly = req.query.media_only === 'true';
    const sort = req.query.sort === 'popular' ? 'popular' : 'latest';
    const viewerId = req.user ? req.user.id : null;

    const cacheKey = `explore:v=${viewerId || 'guest'}:p=${page}:l=${limit}:c=${req.query.cursor || ''}:q=${search}:u=${usernameFilter}:lb=${likedByUsername}:m=${mediaOnly}:s=${sort}`;

    const { data, fromCache } = cache.getOrSet(cacheKey, 15, () => {
      const whereClauses = ['u.is_banned = 0'];
      const params = [];

      if (search) {
        whereClauses.push('(p.content_text LIKE ? OR u.username LIKE ? OR u.full_name LIKE ?)');
        const pat = `%${search}%`;
        params.push(pat, pat, pat);
      }

      if (usernameFilter) {
        whereClauses.push('(u.username = ? OR u.id = ?)');
        params.push(usernameFilter, usernameFilter);
      }

      if (likedByUsername) {
        whereClauses.push(`p.id IN (
          SELECT l.post_id FROM likes l
          JOIN users lu ON lu.id = l.user_id
          WHERE lu.username = ? OR lu.id = ?
        )`);
        params.push(likedByUsername, likedByUsername);
      }

      if (mediaOnly) {
        whereClauses.push("p.media_url != ''");
      }

      const baseWhereSql = whereClauses.join(' AND ');
      const totalRow = db.prepare(`
        SELECT COUNT(*) AS total
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE ${baseWhereSql}
      `).get(...params);

      let rows;
      if (cursor && sort === 'latest') {
        const cursorWhere = `${baseWhereSql} AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))`;
        rows = db.prepare(`
          SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
          FROM posts p
          JOIN users u ON u.id = p.user_id
          WHERE ${cursorWhere}
          ORDER BY p.created_at DESC, p.id DESC
          LIMIT ?
        `).all(...params, cursor.createdAt, cursor.createdAt, cursor.id, limit + 1);
      } else {
        const offset = (page - 1) * limit;
        const orderSql =
          sort === 'popular'
            ? 'ORDER BY (p.likes_count * 2 + p.comments_count * 3) DESC, p.created_at DESC, p.id DESC'
            : 'ORDER BY p.created_at DESC, p.id DESC';
        rows = db.prepare(`
          SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
          FROM posts p
          JOIN users u ON u.id = p.user_id
          WHERE ${baseWhereSql}
          ${orderSql}
          LIMIT ? OFFSET ?
        `).all(...params, limit + 1, offset);
      }

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const posts = sliced.map((r) => enrichPost(r, viewerId));
      const nextCursor = hasMore && posts.length > 0 ? encodeCursor(posts[posts.length - 1]) : null;

      return {
        page,
        limit,
        total: totalRow.total,
        hasMore,
        nextCursor,
        posts
      };
    });

    res.setHeader('X-Cache', fromCache ? 'HIT' : 'MISS');
    return res.json({
      success: true,
      cached: fromCache,
      ...data
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load explore feed.'
    });
  }
});

/**
 * GET /api/v1/posts/:id
 * Public/Auth: Fetch single post with full nested comment tree
 */
router.get('/:id', optionalAuth, (req, res) => {
  try {
    const row = db.prepare(`
      SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ? AND u.is_banned = 0
    `).get(req.params.id);

    if (!row) {
      return res.status(404).json({
        success: false,
        error: 'Post not found.'
      });
    }

    const viewerId = req.user ? req.user.id : null;
    return res.json({
      success: true,
      post: enrichPost(row, viewerId, true)
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load post.'
    });
  }
});

/**
 * POST /api/v1/posts
 * Auth: Create a new post containing text and/or optional validated image (FR-02)
 */
router.post('/', requireAuth, contentCreationLimiter, uploadMiddleware.single('media'), (req, res) => {
  try {
    const muteCheck = checkUserMuteStatus(req.user);
    if (muteCheck.muted) {
      return res.status(403).json({
        success: false,
        error: muteCheck.reason
      });
    }

    const rawText = req.body?.content_text || req.body?.content || '';
    const safetyCheck = inspectContentSafety(rawText);
    if (!safetyCheck.safe) {
      return res.status(400).json({
        success: false,
        error: safetyCheck.reason
      });
    }

    const contentText = sanitizeText(rawText, 2000);
    let mediaUrl = '';

    try {
      const uploadedPath = processImageFromRequest(req, 'media');
      if (uploadedPath) {
        mediaUrl = uploadedPath;
      } else if (req.body?.media_url && typeof req.body.media_url === 'string') {
        const candidate = req.body.media_url.trim();
        if (candidate.startsWith('/uploads/') || candidate.startsWith('/assets/') || candidate.startsWith('https://')) {
          mediaUrl = candidate;
        } else {
          return res.status(400).json({
            success: false,
            error: 'Invalid media_url. Only uploaded images or HTTPS image URLs are allowed.'
          });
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
        error: 'Post must contain text or an image.'
      });
    }

    const postId = `pst-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO posts (id, user_id, content_text, media_url, likes_count, comments_count)
      VALUES (?, ?, ?, ?, 0, 0)
    `).run(postId, req.user.id, contentText, mediaUrl);

    cache.invalidatePrefix('explore:');
    cache.invalidatePrefix('profile:');

    const row = db.prepare(`
      SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(postId);

    return res.status(201).json({
      success: true,
      message: 'Post published successfully.',
      post: enrichPost(row, req.user.id)
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to create post.'
    });
  }
});

/**
 * PUT /api/v1/posts/:id
 * Auth (Owner): Update post text (FR-02)
 */
router.put('/:id', requireAuth, (req, res) => {
  try {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Post not found.'
      });
    }

    if (post.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'You are only allowed to edit your own posts.'
      });
    }

    const rawText = req.body?.content_text ?? req.body?.content ?? '';
    const safetyCheck = inspectContentSafety(rawText);
    if (!safetyCheck.safe) {
      return res.status(400).json({
        success: false,
        error: safetyCheck.reason
      });
    }

    const contentText = sanitizeText(rawText, 2000);
    if (!contentText && !post.media_url) {
      return res.status(400).json({
        success: false,
        error: 'Post text cannot be empty when there is no attached image.'
      });
    }

    db.prepare(`
      UPDATE posts
      SET content_text = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(contentText, post.id);

    cache.invalidatePrefix('explore:');

    const updatedRow = db.prepare(`
      SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(post.id);

    return res.json({
      success: true,
      message: 'Post updated successfully.',
      post: enrichPost(updatedRow, req.user.id)
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update post.'
    });
  }
});

/**
 * DELETE /api/v1/posts/:id
 * Auth (Owner or Admin/Moderator): Delete post after ownership or moderator verification
 */
router.delete('/:id', requireAuth, (req, res) => {
  try {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Post not found.'
      });
    }

    const isOwner = post.user_id === req.user.id;
    const isModerator = req.user.role === 'admin' || req.user.role === 'moderator';

    if (!isOwner && !isModerator) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to delete this post.'
      });
    }

    db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    cache.invalidatePrefix('explore:');
    cache.invalidatePrefix('profile:');

    return res.json({
      success: true,
      message: 'Post deleted successfully.',
      deleted_post_id: post.id
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete post.'
    });
  }
});

/**
 * POST /api/v1/posts/:id/like
 * Auth: Toggle Like/Unlike on a post, atomically update cached `likes_count`, and enqueue notification
 */
router.post('/:id/like', requireAuth, (req, res) => {
  try {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Post not found.'
      });
    }

    let isLiked = false;
    let likesCount = post.likes_count;

    withTransaction(() => {
      const existing = db.prepare(`
        SELECT id FROM likes WHERE post_id = ? AND user_id = ?
      `).get(post.id, req.user.id);

      if (existing) {
        db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id);
        isLiked = false;
      } else {
        db.prepare(`
          INSERT INTO likes (id, post_id, user_id)
          VALUES (?, ?, ?)
        `).run(`lik-${crypto.randomUUID()}`, post.id, req.user.id);
        isLiked = true;
      }

      likesCount = db.prepare('SELECT COUNT(*) AS count FROM likes WHERE post_id = ?').get(post.id).count;
      db.prepare('UPDATE posts SET likes_count = ? WHERE id = ?').run(likesCount, post.id);
    });

    cache.invalidatePrefix('explore:');

    if (isLiked && post.user_id !== req.user.id) {
      // Create notification synchronously for immediate consistency & push via background worker
      hub.createAndPushNotification({
        recipientId: post.user_id,
        senderId: req.user.id,
        type: 'like',
        postId: post.id,
        messageText: `@${req.user.username} liked your post.`
      });
      queue.enqueue('analytics:interaction', {
        type: 'like',
        postId: post.id,
        actorId: req.user.id
      });
    }

    return res.json({
      success: true,
      isLiked,
      is_liked: isLiked,
      likes_count: likesCount
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to toggle like on post.'
    });
  }
});

/**
 * GET /api/v1/posts/:id/comments
 * Public/Auth: Fetch comments (with nested replies) for a post
 */
router.get('/:id/comments', optionalAuth, (req, res) => {
  try {
    const post = db.prepare(`
      SELECT p.*, u.username, u.full_name, u.avatar_url, u.role
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(req.params.id);

    if (!post) {
      return res.status(404).json({ success: false, error: 'Post not found.' });
    }

    const enriched = enrichPost(post, req.user ? req.user.id : null, true);
    return res.json({
      success: true,
      comments: enriched.comments,
      comments_count: enriched.comments_count
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Failed to fetch comments.' });
  }
});

/**
 * POST /api/v1/posts/:id/comments
 * Auth: Add a comment or nested reply (`parent_id`) on a specific post and sync cached `comments_count`
 */
router.post('/:id/comments', requireAuth, contentCreationLimiter, (req, res) => {
  try {
    const muteCheck = checkUserMuteStatus(req.user);
    if (muteCheck.muted) {
      return res.status(403).json({
        success: false,
        error: muteCheck.reason
      });
    }

    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Post not found.'
      });
    }

    const rawComment = req.body?.comment_text || req.body?.text || req.body?.content || '';
    const safetyCheck = inspectContentSafety(rawComment);
    if (!safetyCheck.safe) {
      return res.status(400).json({
        success: false,
        error: safetyCheck.reason
      });
    }

    const commentText = sanitizeText(rawComment, 1000);
    if (!commentText) {
      return res.status(400).json({
        success: false,
        error: 'Comment text cannot be empty.'
      });
    }

    const parentId = req.body?.parent_id || null;
    let parentComment = null;
    if (parentId) {
      parentComment = db.prepare('SELECT * FROM comments WHERE id = ? AND post_id = ?').get(parentId, post.id);
      if (!parentComment) {
        return res.status(400).json({
          success: false,
          error: 'Parent comment not found on this post.'
        });
      }
    }

    const commentId = `cmt-${crypto.randomUUID()}`;
    let commentsCount = 0;

    withTransaction(() => {
      db.prepare(`
        INSERT INTO comments (id, post_id, user_id, parent_id, comment_text)
        VALUES (?, ?, ?, ?, ?)
      `).run(commentId, post.id, req.user.id, parentId, commentText);

      commentsCount = db.prepare('SELECT COUNT(*) AS count FROM comments WHERE post_id = ?').get(post.id).count;
      db.prepare('UPDATE posts SET comments_count = ? WHERE id = ?').run(commentsCount, post.id);
    });

    cache.invalidatePrefix('explore:');

    const created = db.prepare(`
      SELECT c.*, u.username, u.full_name, u.avatar_url, u.role
      FROM comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.id = ?
    `).get(commentId);

    if (post.user_id !== req.user.id) {
      hub.createAndPushNotification({
        recipientId: post.user_id,
        senderId: req.user.id,
        type: 'comment',
        postId: post.id,
        messageText: `@${req.user.username} commented: "${commentText.slice(0, 60)}"`
      });
    }

    if (parentComment && parentComment.user_id !== req.user.id && parentComment.user_id !== post.user_id) {
      hub.createAndPushNotification({
        recipientId: parentComment.user_id,
        senderId: req.user.id,
        type: 'comment',
        postId: post.id,
        messageText: `@${req.user.username} replied to your comment: "${commentText.slice(0, 60)}"`
      });
    }

    queue.enqueue('analytics:interaction', {
      type: 'comment',
      postId: post.id,
      commentId,
      actorId: req.user.id
    });

    return res.status(201).json({
      success: true,
      message: 'Comment added.',
      comments_count: commentsCount,
      comment: {
        id: created.id,
        post_id: created.post_id,
        user_id: created.user_id,
        parent_id: created.parent_id,
        comment_text: created.comment_text,
        created_at: created.created_at,
        author: {
          id: created.user_id,
          username: created.username,
          full_name: created.full_name,
          avatar_url: created.avatar_url,
          role: created.role
        },
        replies: []
      }
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to add comment.'
    });
  }
});

/**
 * POST /api/v1/posts/:id/report
 * Auth: Report a post for spam or community guidelines violation
 */
router.post('/:id/report', requireAuth, (req, res) => {
  try {
    const post = db.prepare('SELECT id, user_id FROM posts WHERE id = ?').get(req.params.id);
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Post not found.'
      });
    }

    const reason = sanitizeText(req.body?.reason || 'Spam or inappropriate content', 300);
    const reportId = `rep-${crypto.randomUUID()}`;

    db.prepare(`
      INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status)
      VALUES (?, ?, 'post', ?, ?, 'open')
    `).run(reportId, req.user.id, post.id, reason);

    return res.status(201).json({
      success: true,
      message: 'Report submitted to platform moderators.',
      report_id: reportId
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to submit report.'
    });
  }
});

module.exports = {
  router,
  enrichPost
};
