const express = require('express');
const { db, createVerifiedBackup } = require('../db');
const { requireAuth, requireModerator } = require('../middleware/auth');
const { logAuditEvent, sanitizeText } = require('../utils/security');
const cache = require('../services/cache');
const queue = require('../services/queue');
const metrics = require('../services/metrics');

const router = express.Router();

/**
 * GET /api/v1/admin/overview
 * Auth (Moderator/Admin): Returns platform metrics, telemetry, cache/queue health,
 * community content reports, user list, and security audit logs
 */
router.get('/overview', requireAuth, requireModerator, (req, res) => {
  try {
    const stats = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM users WHERE is_banned = 1) AS banned_users,
        (SELECT COUNT(*) FROM posts) AS total_posts,
        (SELECT COUNT(*) FROM comments) AS total_comments,
        (SELECT COUNT(*) FROM likes) AS total_likes,
        (SELECT COUNT(*) FROM follows) AS total_follows,
        (SELECT COUNT(*) FROM messages) AS total_messages,
        (SELECT COUNT(*) FROM reports WHERE status = 'open') AS open_reports
    `).get();

    const users = db.prepare(`
      SELECT id, username, email, full_name, avatar_url, role, is_banned, warnings_count, muted_until, failed_login_attempts, last_seen_at, created_at
      FROM users
      ORDER BY created_at DESC
      LIMIT 100
    `).all();

    const reports = db.prepare(`
      SELECT r.*, u.username AS reporter_username
      FROM reports r
      JOIN users u ON u.id = r.reporter_id
      ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END ASC, r.created_at DESC
      LIMIT 50
    `).all();

    const auditLogs = db.prepare(`
      SELECT a.*, u.username
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.user_id
      ORDER BY a.created_at DESC, a.rowid DESC
      LIMIT 50
    `).all();

    const deadLetterJobs = db.prepare(`
      SELECT * FROM dead_letter_jobs ORDER BY created_at DESC LIMIT 20
    `).all();

    return res.json({
      success: true,
      stats,
      telemetry: metrics.getSnapshot(),
      cache_metrics: cache.getMetrics(),
      queue_metrics: queue.getMetrics(),
      reports,
      dead_letter_jobs: deadLetterJobs,
      users: users.map((u) => ({ ...u, is_banned: Boolean(u.is_banned) })),
      audit_logs: auditLogs
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch moderation overview.'
    });
  }
});

/**
 * POST /api/v1/admin/users/:id/ban
 * Auth (Moderator/Admin): Toggle ban/unban for an abusive account
 */
router.post('/users/:id/ban', requireAuth, requireModerator, (req, res) => {
  try {
    const target = db.prepare('SELECT * FROM users WHERE id = ? OR username = ?').get(req.params.id, req.params.id);
    if (!target) {
      return res.status(404).json({
        success: false,
        error: 'User not found.'
      });
    }

    if (target.id === req.user.id) {
      return res.status(400).json({
        success: false,
        error: 'You cannot ban your own account.'
      });
    }

    if (target.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Moderators cannot ban an Admin account.'
      });
    }

    const newBanStatus = target.is_banned ? 0 : 1;
    db.prepare('UPDATE users SET is_banned = ? WHERE id = ?').run(newBanStatus, target.id);

    cache.invalidatePrefix('profile:');
    cache.invalidatePrefix('explore:');

    logAuditEvent(req.user.id, newBanStatus ? 'USER_BANNED' : 'USER_UNBANNED', req.ip, {
      target_user_id: target.id,
      target_username: target.username
    });

    return res.json({
      success: true,
      message: newBanStatus
        ? `User @${target.username} has been suspended.`
        : `User @${target.username} has been reinstated.`,
      user_id: target.id,
      is_banned: Boolean(newBanStatus)
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update ban status.'
    });
  }
});

/**
 * POST /api/v1/admin/users/:id/sanction
 * Auth (Moderator/Admin): Graduated moderation sanctions:
 * - 'warn': Increments warnings_count
 * - 'mute': Temporarily mutes posting/commenting for 24 hours
 * - 'ban': Suspends account
 * - 'clear': Resets warnings, mute, and ban
 */
router.post('/users/:id/sanction', requireAuth, requireModerator, (req, res) => {
  try {
    const target = db.prepare('SELECT * FROM users WHERE id = ? OR username = ?').get(req.params.id, req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }
    if (target.id === req.user.id) {
      return res.status(400).json({ success: false, error: 'You cannot sanction your own account.' });
    }

    const action = String(req.body?.action || 'warn').toLowerCase();
    let message = '';

    if (action === 'warn') {
      const newWarnings = (target.warnings_count || 0) + 1;
      db.prepare('UPDATE users SET warnings_count = ? WHERE id = ?').run(newWarnings, target.id);
      message = `Issued official warning #${newWarnings} to @${target.username}.`;
    } else if (action === 'mute') {
      const mutedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET muted_until = ?, warnings_count = warnings_count + 1 WHERE id = ?').run(
        mutedUntil,
        target.id
      );
      message = `Temporarily restricted @${target.username} from posting for 24 hours.`;
    } else if (action === 'ban') {
      db.prepare('UPDATE users SET is_banned = 1 WHERE id = ?').run(target.id);
      message = `Suspended account @${target.username}.`;
    } else if (action === 'clear') {
      db.prepare('UPDATE users SET is_banned = 0, warnings_count = 0, muted_until = NULL WHERE id = ?').run(target.id);
      message = `Cleared all sanctions for @${target.username}.`;
    } else {
      return res.status(400).json({ success: false, error: 'Invalid sanction action. Use warn, mute, ban, or clear.' });
    }

    cache.invalidatePrefix('profile:');
    cache.invalidatePrefix('explore:');
    logAuditEvent(req.user.id, `SANCTION_${action.toUpperCase()}`, req.ip, {
      target_user_id: target.id,
      target_username: target.username
    });

    const updated = db.prepare(
      'SELECT id, username, warnings_count, muted_until, is_banned FROM users WHERE id = ?'
    ).get(target.id);

    return res.json({
      success: true,
      message,
      user: {
        ...updated,
        is_banned: Boolean(updated.is_banned)
      }
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to apply moderation sanction.'
    });
  }
});

/**
 * PUT /api/v1/admin/reports/:id
 * Auth (Moderator/Admin): Resolve or dismiss a community content report
 */
router.put('/reports/:id', requireAuth, requireModerator, (req, res) => {
  try {
    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
    if (!report) {
      return res.status(404).json({ success: false, error: 'Report not found.' });
    }

    const status = req.body?.status === 'dismissed' ? 'dismissed' : 'resolved';
    const note = sanitizeText(req.body?.resolution_note || 'Reviewed by moderator', 200);

    db.prepare(`
      UPDATE reports
      SET status = ?, resolved_by = ?, resolution_note = ?
      WHERE id = ?
    `).run(status, req.user.id, note, report.id);

    logAuditEvent(req.user.id, `REPORT_${status.toUpperCase()}`, req.ip, {
      report_id: report.id,
      target_type: report.target_type,
      target_id: report.target_id
    });

    return res.json({
      success: true,
      message: `Report marked as ${status}.`,
      report_id: report.id,
      status
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update report.'
    });
  }
});

/**
 * POST /api/v1/admin/backup
 * Auth (Moderator/Admin): Trigger an immediate database snapshot backup AND verify restore integrity
 */
router.post('/backup', requireAuth, requireModerator, (req, res) => {
  try {
    const result = createVerifiedBackup();
    logAuditEvent(req.user.id, 'DATABASE_BACKUP_VERIFIED', req.ip, {
      backupFileName: result.backupFileName,
      verified: result.verified
    });

    return res.json({
      success: true,
      message: 'Database snapshot created and restore integrity verified (PRAGMA integrity_check = ok).',
      backup: result
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to create database backup.'
    });
  }
});

module.exports = router;
