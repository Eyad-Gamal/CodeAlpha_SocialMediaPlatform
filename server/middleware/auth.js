const { db } = require('../db');
const { verifyJwt, logAuditEvent } = require('../utils/security');

/**
 * Extracts JWT token from Authorization: Bearer <token> header or HttpOnly cookie `codealpha_token`
 */
function extractToken(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  if (req.cookies && req.cookies.codealpha_token) {
    return req.cookies.codealpha_token;
  }
  const rawCookie = req.headers.cookie;
  if (rawCookie) {
    const match = rawCookie.match(/(?:^|;\s*)codealpha_token=([^;]+)/);
    if (match) return decodeURIComponent(match[1]);
  }
  return null;
}

/**
 * Middleware: Requires a valid, unrevoked JWT token and active (non-banned) user account.
 */
function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Please log in.'
      });
    }

    const decoded = verifyJwt(token);
    const user = db.prepare(`
      SELECT id, username, email, full_name, bio, avatar_url, cover_url, role, is_banned, warnings_count, muted_until, created_at
      FROM users WHERE id = ?
    `).get(decoded.sub);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User account associated with this token no longer exists.'
      });
    }

    if (user.is_banned) {
      return res.status(403).json({
        success: false,
        error: 'This account has been suspended by a platform moderator.'
      });
    }

    try {
      db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(user.id);
    } catch (_) {}

    req.user = user;
    req.tokenPayload = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: err.message || 'Invalid or expired authentication token.'
    });
  }
}

/**
 * Middleware: Populates req.user if a valid token is present, but allows unauthenticated guests through.
 */
function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      req.user = null;
      return next();
    }
    const decoded = verifyJwt(token);
    const user = db.prepare(`
      SELECT id, username, email, full_name, bio, avatar_url, cover_url, role, is_banned, warnings_count, muted_until, created_at
      FROM users WHERE id = ?
    `).get(decoded.sub);

    if (user && !user.is_banned) {
      req.user = user;
      req.tokenPayload = decoded;
    } else {
      req.user = null;
    }
  } catch (_) {
    req.user = null;
  }
  next();
}

/**
 * Middleware: Requires Moderator or Admin role (RBAC per Section 2 of spec)
 */
function requireModerator(req, res, next) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'moderator')) {
    logAuditEvent(
      req.user ? req.user.id : null,
      'UNAUTHORIZED_MODERATION_ATTEMPT',
      req.ip,
      { path: req.originalUrl, method: req.method }
    );
    return res.status(403).json({
      success: false,
      error: 'Access denied. Moderator or Admin privileges required.'
    });
  }
  next();
}

/**
 * Built-in sliding-window rate limiter factory (protects auth, write, per-account content creation, and API routes)
 */
function createRateLimiter({
  windowMs = 60000,
  max = 60,
  message = 'Too many requests, please try again later.',
  keyPrefix = 'global',
  byUser = false
} = {}) {
  const hits = new Map();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, Math.max(windowMs, 30000));
  if (cleanupTimer.unref) cleanupTimer.unref();

  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test' && req.headers['x-test-bypass-ratelimit'] === 'true') {
      return next();
    }

    const identifier = byUser && req.user ? req.user.id : req.ip || req.socket?.remoteAddress || '127.0.0.1';
    const key = `${keyPrefix}:${identifier}`;
    const now = Date.now();

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      logAuditEvent(req.user ? req.user.id : null, 'RATE_LIMIT_EXCEEDED', req.ip, {
        keyPrefix,
        path: req.originalUrl
      });
      return res.status(429).json({
        success: false,
        error: message,
        retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000)
      });
    }

    next();
  };
}

module.exports = {
  extractToken,
  requireAuth,
  optionalAuth,
  requireModerator,
  createRateLimiter
};
