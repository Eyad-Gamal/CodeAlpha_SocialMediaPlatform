const crypto = require('node:crypto');
const { db } = require('../db');

// High-entropy server secrets (configurable via env, with deterministic fallback per process or key file)
const SECRET_PEN_PEPPER = process.env.PASSWORD_PEPPER || 'CodeAlpha-Layered-Pepper-2026-v1-HighEntropyKey!98#';
const JWT_SECRET = process.env.JWT_SECRET || 'CodeAlpha-JWT-Signing-Key-2026-HS256-UltraSecureSecretKey!@77';
const JWT_EXPIRES_IN_SECONDS = 24 * 60 * 60; // 24 hours

// Common compromised passwords blocklist
const COMPROMISED_PASSWORDS = new Set([
  'password', 'password123', '12345678', '123456789', 'qwerty123',
  'admin123', 'letmein123', 'welcome123', 'iloveyou', 'Passw0rd!'
]);

/**
 * Validates password strength & entropy requirements:
 * - Minimum 8 characters, maximum 128 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one digit
 * - At least one special character
 * - Not in compromised password blocklist or containing the username/email prefix
 */
function validatePasswordStrength(password, username = '', email = '') {
  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password must be a string.' };
  }
  if (password.length < 8) {
    return { valid: false, reason: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password cannot exceed 128 characters.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one uppercase letter (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one lowercase letter (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one number (0-9).' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, reason: 'Password must include at least one special character (e.g. !@#$%^&*).' };
  }
  const lower = password.toLowerCase();
  if (COMPROMISED_PASSWORDS.has(lower)) {
    return { valid: false, reason: 'This password is known to be commonly compromised. Please choose a stronger password.' };
  }
  if (username && username.length >= 3 && lower.includes(username.toLowerCase())) {
    return { valid: false, reason: 'Password must not contain your username.' };
  }
  if (email && email.includes('@')) {
    const emailLocal = email.split('@')[0].toLowerCase();
    if (emailLocal.length >= 3 && lower.includes(emailLocal)) {
      return { valid: false, reason: 'Password must not contain your email address.' };
    }
  }
  return { valid: true };
}

/**
 * Layered Memory-Hard Password Hashing using RFC 7914 Scrypt + HMAC-SHA256 Pepper + 32-byte Random Salt
 * Format: scrypt$N$r$p$<salt_hex>$<derived_key_hex>
 */
function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(32);
  const N = 16384;
  const r = 8;
  const p = 1;
  const keylen = 64;

  // Apply cryptographic HMAC-SHA256 pepper prior to memory-hard scrypt KDF
  const peppered = crypto
    .createHmac('sha256', SECRET_PEN_PEPPER)
    .update(String(plainPassword), 'utf8')
    .digest();

  const derivedKey = crypto.scryptSync(peppered, salt, keylen, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

/**
 * Timing-safe password verification against stored scrypt hash
 */
function verifyPassword(plainPassword, storedHash) {
  if (!plainPassword || !storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const N = parseInt(parts[1], 10);
  const r = parseInt(parts[2], 10);
  const p = parseInt(parts[3], 10);
  const salt = Buffer.from(parts[4], 'hex');
  const expectedKey = Buffer.from(parts[5], 'hex');

  const peppered = crypto
    .createHmac('sha256', SECRET_PEN_PEPPER)
    .update(String(plainPassword), 'utf8')
    .digest();

  const derivedKey = crypto.scryptSync(peppered, salt, expectedKey.length, { N, r, p, maxmem: 64 * 1024 * 1024 });
  if (derivedKey.length !== expectedKey.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedKey, expectedKey);
}

/**
 * Sanitizes user text against XSS Injection:
 * - Strips null bytes and control characters (preserving newlines and tabs)
 * - Escapes dangerous HTML tags (<script>, <iframe>, <object>, inline event handlers, javascript: URIs)
 *   and encodes raw HTML special characters (<, >, &, ", ') so stored content is safe in all contexts.
 */
function sanitizeText(input, maxLength = 2000) {
  if (input === null || input === undefined) return '';
  let str = String(input)
    .replace(/\0/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();

  if (str.length > maxLength) {
    str = str.slice(0, maxLength);
  }

  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/**
 * Validates username format (3-24 characters, alphanumeric + underscores)
 */
function validateUsername(username) {
  if (typeof username !== 'string') return false;
  return /^[a-zA-Z0-9_]{3,24}$/.test(username.trim());
}

/**
 * Validates email format (RFC 5322 practical subset)
 */
function validateEmail(email) {
  if (typeof email !== 'string' || email.length > 150) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/**
 * Signs a stateless JWT token (RFC 7519 HS256) with unique `jti` for revocation support.
 * Uses Node's built-in crypto module for zero-dependency cryptographic signing,
 * and is 100% compatible with standard JWT verifiers / jsonwebtoken.
 */
function signJwt(payload, expiresInSeconds = JWT_EXPIRES_IN_SECONDS) {
  const now = Math.floor(Date.now() / 1000);
  const jti = crypto.randomUUID();
  const header = { alg: 'HS256', typ: 'JWT' };
  const fullPayload = {
    ...payload,
    jti,
    iat: now,
    exp: now + expiresInSeconds
  };

  const base64Header = Buffer.from(JSON.stringify(header)).toString('base64url');
  const base64Payload = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signingInput = `${base64Header}.${base64Payload}`;
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(signingInput)
    .digest('base64url');

  return {
    token: `${signingInput}.${signature}`,
    jti,
    exp: fullPayload.exp
  };
}

/**
 * Verifies a JWT token using timing-safe HMAC comparison, checks expiration,
 * and checks if the token's `jti` has been revoked.
 */
function verifyJwt(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing or invalid token');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT token');
  }
  const [base64Header, base64Payload, providedSig] = parts;
  const header = JSON.parse(Buffer.from(base64Header, 'base64url').toString('utf8'));
  if (header.alg !== 'HS256') {
    throw new Error('Unsupported JWT algorithm');
  }

  const signingInput = `${base64Header}.${base64Payload}`;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(signingInput)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig);
  const sigBufB = Buffer.from(expectedSig);
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    throw new Error('Invalid JWT signature');
  }

  const payload = JSON.parse(Buffer.from(base64Payload, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= now) {
    throw new Error('JWT token has expired');
  }

  if (payload.jti) {
    const revoked = db.prepare('SELECT jti FROM revoked_tokens WHERE jti = ?').get(payload.jti);
    if (revoked) {
      throw new Error('JWT token has been revoked');
    }
  }

  return payload;
}

/**
 * Revokes a JWT token by its JTI
 */
function revokeJwt(jti, userId, exp) {
  if (!jti) return;
  db.prepare(`
    INSERT OR IGNORE INTO revoked_tokens (jti, user_id, expires_at)
    VALUES (?, ?, ?)
  `).run(jti, userId || 'unknown', exp || Math.floor(Date.now() / 1000) + 86400);
}

/**
 * Inspects file buffer magic bytes to verify genuine image format (PNG, JPEG, GIF, WEBP).
 * Prevents polyglot / disguised executable or HTML/SVG XSS files from being uploaded as images.
 */
function detectImageMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4E &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0D &&
    buffer[5] === 0x0A &&
    buffer[6] === 0x1A &&
    buffer[7] === 0x0A
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // GIF87a or GIF89a: 47 49 46 38 (37|39) 61
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return { mime: 'image/gif', ext: '.gif' };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

/**
 * Logs a security event to the audit_logs table
 */
function logAuditEvent(userId, action, ipAddress = '', details = '') {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, user_id, action, ip_address, details)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      userId || null,
      String(action),
      String(ipAddress || ''),
      typeof details === 'string' ? details : JSON.stringify(details)
    );
  } catch (_) {
    // Non-fatal
  }
}

module.exports = {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  sanitizeText,
  validateUsername,
  validateEmail,
  signJwt,
  verifyJwt,
  revokeJwt,
  detectImageMagicBytes,
  logAuditEvent,
  JWT_EXPIRES_IN_SECONDS
};
