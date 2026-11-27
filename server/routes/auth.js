const express = require('express');
const crypto = require('node:crypto');
const { db } = require('../db');
const {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  sanitizeText,
  validateUsername,
  validateEmail,
  signJwt,
  revokeJwt,
  logAuditEvent,
  JWT_EXPIRES_IN_SECONDS
} = require('../utils/security');
const { requireAuth, createRateLimiter } = require('../middleware/auth');

const router = express.Router();

// Strict rate limit on authentication endpoints (Brute-Force & Credential Stuffing protection)
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 25,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts from this IP. Please try again in 15 minutes.'
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout

function setAuthCookie(res, token) {
  res.cookie('codealpha_token', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: JWT_EXPIRES_IN_SECONDS * 1000,
    path: '/'
  });
}

/**
 * POST /api/v1/auth/register
 * Public: Register a new user account with strict validation, duplicate check, and memory-hard password hashing
 */
router.post('/register', authLimiter, (req, res) => {
  try {
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const rawPassword = req.body?.password;
    const rawFullName = sanitizeText(req.body?.full_name || req.body?.username || '', 80);
    const rawBio = sanitizeText(req.body?.bio || '', 300);

    if (!validateUsername(rawUsername)) {
      return res.status(400).json({
        success: false,
        error: 'Username must be 3–24 characters and contain only letters, numbers, and underscores.'
      });
    }

    if (!validateEmail(rawEmail)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide a valid email address.'
      });
    }

    if (!rawFullName || rawFullName.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Full name must be at least 2 characters long.'
      });
    }

    const pwCheck = validatePasswordStrength(rawPassword, rawUsername, rawEmail);
    if (!pwCheck.valid) {
      return res.status(400).json({
        success: false,
        error: pwCheck.reason
      });
    }

    // Check uniqueness of username and email
    const existing = db.prepare(`
      SELECT username, email FROM users WHERE username = ? OR email = ?
    `).get(rawUsername, rawEmail);

    if (existing) {
      const conflictField = existing.username.toLowerCase() === rawUsername ? 'Username' : 'Email';
      return res.status(409).json({
        success: false,
        error: `${conflictField} is already registered.`
      });
    }

    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(rawPassword);
    const defaultAvatar = `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(rawUsername)}`;

    db.prepare(`
      INSERT INTO users (id, username, email, password_hash, full_name, bio, avatar_url, cover_url, role)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'member')
    `).run(userId, rawUsername, rawEmail, passwordHash, rawFullName, rawBio, defaultAvatar, '');

    const user = db.prepare(`
      SELECT id, username, email, full_name, bio, avatar_url, cover_url, role, created_at
      FROM users WHERE id = ?
    `).get(userId);

    const { token, exp } = signJwt({
      sub: user.id,
      username: user.username,
      role: user.role
    });

    setAuthCookie(res, token);
    logAuditEvent(user.id, 'USER_REGISTERED', req.ip, { username: user.username });

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      expiresAt: exp,
      user
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Internal server error during registration.'
    });
  }
});

/**
 * POST /api/v1/auth/login
 * Public: Authenticate user via username or email + password, with account lockout & timing-safe hash check
 */
router.post('/login', authLimiter, (req, res) => {
  try {
    const identifier = String(req.body?.identifier || req.body?.username || req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;

    if (!identifier || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Username/email and password are required.'
      });
    }

    const userRecord = db.prepare(`
      SELECT * FROM users WHERE username = ? OR email = ?
    `).get(identifier, identifier);

    // Prevent user enumeration timing side-channels by running a dummy verification when user is not found
    if (!userRecord) {
      hashPassword('dummy-timing-equalizer-password-123!');
      logAuditEvent(null, 'LOGIN_FAILED_UNKNOWN_USER', req.ip, { identifier });
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials.'
      });
    }

    if (userRecord.is_banned) {
      logAuditEvent(userRecord.id, 'LOGIN_BLOCKED_BANNED', req.ip, { username: userRecord.username });
      return res.status(403).json({
        success: false,
        error: 'This account has been suspended by a platform moderator.'
      });
    }

    // Check account lockout status
    if (userRecord.locked_until) {
      const lockExpiry = new Date(userRecord.locked_until).getTime();
      if (lockExpiry > Date.now()) {
        const remainingMinutes = Math.ceil((lockExpiry - Date.now()) / 60000);
        logAuditEvent(userRecord.id, 'LOGIN_BLOCKED_LOCKOUT', req.ip);
        return res.status(423).json({
          success: false,
          error: `Account temporarily locked due to multiple failed login attempts. Try again in ${remainingMinutes} minute(s).`
        });
      }
    }

    const isPasswordValid = verifyPassword(password, userRecord.password_hash);
    if (!isPasswordValid) {
      const newAttempts = (userRecord.failed_login_attempts || 0) + 1;
      let lockedUntil = null;
      if (newAttempts >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      db.prepare(`
        UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?
      `).run(newAttempts, lockedUntil, userRecord.id);

      logAuditEvent(userRecord.id, 'LOGIN_FAILED_BAD_PASSWORD', req.ip, {
        attempts: newAttempts,
        locked: Boolean(lockedUntil)
      });

      if (lockedUntil) {
        return res.status(423).json({
          success: false,
          error: 'Account locked for 15 minutes after 5 consecutive failed login attempts.'
        });
      }

      return res.status(401).json({
        success: false,
        error: 'Invalid credentials.'
      });
    }

    // Reset failed attempts and update last_seen_at
    db.prepare(`
      UPDATE users
      SET failed_login_attempts = 0, locked_until = NULL, last_seen_at = datetime('now')
      WHERE id = ?
    `).run(userRecord.id);

    const { token, exp } = signJwt({
      sub: userRecord.id,
      username: userRecord.username,
      role: userRecord.role
    });

    setAuthCookie(res, token);
    logAuditEvent(userRecord.id, 'LOGIN_SUCCESS', req.ip);

    const counts = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM follows WHERE following_id = ?) AS followers_count,
        (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following_count,
        (SELECT COUNT(*) FROM posts WHERE user_id = ?) AS posts_count,
        (SELECT COUNT(*) FROM notifications WHERE recipient_id = ? AND is_read = 0) AS unread_notifications,
        (SELECT COUNT(*) FROM messages WHERE recipient_id = ? AND status != 'seen' AND is_deleted = 0) AS unread_messages
    `).get(userRecord.id, userRecord.id, userRecord.id, userRecord.id, userRecord.id);

    const safeUser = {
      id: userRecord.id,
      username: userRecord.username,
      email: userRecord.email,
      full_name: userRecord.full_name,
      bio: userRecord.bio,
      avatar_url: userRecord.avatar_url,
      cover_url: userRecord.cover_url,
      role: userRecord.role,
      created_at: userRecord.created_at,
      ...counts
    };

    return res.json({
      success: true,
      message: 'Logged in successfully.',
      token,
      expiresAt: exp,
      user: safeUser
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Internal server error during login.'
    });
  }
});

/**
 * POST /api/v1/auth/logout
 * Auth: Revokes current JWT token JTI and clears HttpOnly cookie
 */
router.post('/logout', requireAuth, (req, res) => {
  try {
    if (req.tokenPayload && req.tokenPayload.jti) {
      revokeJwt(req.tokenPayload.jti, req.user.id, req.tokenPayload.exp);
    }
    res.clearCookie('codealpha_token', { path: '/' });
    logAuditEvent(req.user.id, 'LOGOUT', req.ip);
    return res.json({
      success: true,
      message: 'Logged out and token revoked successfully.'
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Error logging out.'
    });
  }
});

/**
 * GET /api/v1/auth/me
 * Auth: Returns current authenticated user profile & unread counts
 */
router.get('/me', requireAuth, (req, res) => {
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM follows WHERE following_id = ?) AS followers_count,
      (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following_count,
      (SELECT COUNT(*) FROM posts WHERE user_id = ?) AS posts_count,
      (SELECT COUNT(*) FROM notifications WHERE recipient_id = ? AND is_read = 0) AS unread_notifications,
      (SELECT COUNT(*) FROM messages WHERE recipient_id = ? AND status != 'seen' AND is_deleted = 0) AS unread_messages
  `).get(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);

  return res.json({
    success: true,
    user: {
      ...req.user,
      ...counts
    }
  });
});

/**
 * PUT /api/v1/auth/password
 * Auth: Secure password rotation requiring current password verification + revoking current token
 */
router.put('/password', requireAuth, authLimiter, (req, res) => {
  try {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password) {
      return res.status(400).json({
        success: false,
        error: 'Both current_password and new_password are required.'
      });
    }

    const userRecord = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(current_password, userRecord.password_hash)) {
      logAuditEvent(req.user.id, 'PASSWORD_CHANGE_FAILED', req.ip);
      return res.status(401).json({
        success: false,
        error: 'Current password is incorrect.'
      });
    }

    if (current_password === new_password) {
      return res.status(400).json({
        success: false,
        error: 'New password must be different from your current password.'
      });
    }

    const pwCheck = validatePasswordStrength(new_password, req.user.username, req.user.email);
    if (!pwCheck.valid) {
      return res.status(400).json({
        success: false,
        error: pwCheck.reason
      });
    }

    const newHash = hashPassword(new_password);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user.id);

    // Revoke old JWT token and issue a fresh one
    if (req.tokenPayload?.jti) {
      revokeJwt(req.tokenPayload.jti, req.user.id, req.tokenPayload.exp);
    }

    const { token, exp } = signJwt({
      sub: req.user.id,
      username: req.user.username,
      role: req.user.role
    });

    setAuthCookie(res, token);
    logAuditEvent(req.user.id, 'PASSWORD_CHANGED_SUCCESS', req.ip);

    return res.json({
      success: true,
      message: 'Password updated successfully.',
      token,
      expiresAt: exp
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update password.'
    });
  }
});

module.exports = router;
