const express = require('express');
const crypto = require('node:crypto');
const { db, withTransaction } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { sanitizeText } = require('../utils/security');
const cache = require('../services/cache');

const router = express.Router();

/**
 * DELETE /api/v1/comments/:id
 * Auth (Comment Author, Post Owner, or Moderator/Admin):
 * Deletes a comment (and its nested replies via ON DELETE CASCADE) and updates the post's cached comments_count.
 */
router.delete('/:id', requireAuth, (req, res) => {
  try {
    const comment = db.prepare(`
      SELECT c.*, p.user_id AS post_owner_id
      FROM comments c
      JOIN posts p ON p.id = c.post_id
      WHERE c.id = ?
    `).get(req.params.id);

    if (!comment) {
      return res.status(404).json({
        success: false,
        error: 'Comment not found.'
      });
    }

    const isCommentAuthor = comment.user_id === req.user.id;
    const isPostOwner = comment.post_owner_id === req.user.id;
    const isModerator = req.user.role === 'admin' || req.user.role === 'moderator';

    if (!isCommentAuthor && !isPostOwner && !isModerator) {
      return res.status(403).json({
        success: false,
        error: 'You are not authorized to delete this comment.'
      });
    }

    let updatedCount = 0;
    withTransaction(() => {
      db.prepare('DELETE FROM comments WHERE id = ?').run(comment.id);
      updatedCount = db.prepare('SELECT COUNT(*) AS count FROM comments WHERE post_id = ?').get(comment.post_id).count;
      db.prepare('UPDATE posts SET comments_count = ? WHERE id = ?').run(updatedCount, comment.post_id);
    });

    cache.invalidatePrefix('explore:');

    return res.json({
      success: true,
      message: 'Comment deleted.',
      deleted_comment_id: comment.id,
      post_id: comment.post_id,
      comments_count: updatedCount
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete comment.'
    });
  }
});

/**
 * POST /api/v1/comments/:id/report
 * Auth: Report a comment to platform moderators
 */
router.post('/:id/report', requireAuth, (req, res) => {
  try {
    const comment = db.prepare('SELECT id FROM comments WHERE id = ?').get(req.params.id);
    if (!comment) {
      return res.status(404).json({
        success: false,
        error: 'Comment not found.'
      });
    }

    const reason = sanitizeText(req.body?.reason || 'Abusive or spam comment', 300);
    const reportId = `rep-${crypto.randomUUID()}`;

    db.prepare(`
      INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status)
      VALUES (?, ?, 'comment', ?, ?, 'open')
    `).run(reportId, req.user.id, comment.id, reason);

    return res.status(201).json({
      success: true,
      message: 'Comment report submitted to moderators.',
      report_id: reportId
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to report comment.'
    });
  }
});

module.exports = router;
