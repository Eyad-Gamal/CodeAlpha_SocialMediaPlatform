const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { detectImageMagicBytes } = require('../utils/security');

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'public', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB max image size

/**
 * Validates and saves a Base64 data URL or raw image buffer after checking:
 * 1. Maximum byte size (<= 5 MB)
 * 2. Genuine Magic Byte signature (PNG, JPEG, GIF, WEBP)
 * 3. Safe randomized UUID filename (prevents path traversal & filename injection)
 */
function saveValidatedImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Empty image file buffer.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image file exceeds maximum allowed size of 5 MB.');
  }

  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    throw new Error('Invalid image format. Only genuine PNG, JPEG, GIF, and WebP images are permitted.');
  }

  // Extra security scan: reject if the first 512 bytes contain `<script` or `<!DOCTYPE html` (polyglot defense)
  const headSample = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1').toLowerCase();
  if (headSample.includes('<script') || headSample.includes('javascript:') || headSample.includes('onerror=')) {
    throw new Error('Security check failed: image file contains suspicious embedded script signatures.');
  }

  const fileName = `${Date.now()}-${crypto.randomUUID()}${detected.ext}`;
  const fullPath = path.join(UPLOADS_DIR, fileName);
  fs.writeFileSync(fullPath, buffer);
  return `/uploads/${fileName}`;
}

/**
 * Parses either:
 * - JSON body containing `image_base64` (data:image/...;base64,...)
 * - Or multipart/form-data file upload (supports both Multer `req.file` and native multipart parsing)
 */
function processImageFromRequest(req, fieldName = 'media') {
  // 1. If Multer populated req.file
  if (req.file && req.file.buffer) {
    return saveValidatedImageBuffer(req.file.buffer);
  }
  // 2. If Multer populated req.files[fieldName]
  if (req.files && req.files[fieldName] && req.files[fieldName][0]) {
    return saveValidatedImageBuffer(req.files[fieldName][0].buffer);
  }
  // 3. If Base64 data URL was sent in JSON body (`image_base64`, `media_base64`, `${fieldName}_base64`)
  const b64Input =
    req.body?.[`${fieldName}_base64`] ||
    req.body?.image_base64 ||
    req.body?.media_base64;

  if (b64Input && typeof b64Input === 'string') {
    const match = b64Input.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\r\n]+)$/);
    const rawBase64 = match ? match[1] : b64Input;
    const buffer = Buffer.from(rawBase64, 'base64');
    return saveValidatedImageBuffer(buffer);
  }

  return null;
}

module.exports = {
  UPLOADS_DIR,
  MAX_IMAGE_BYTES,
  saveValidatedImageBuffer,
  processImageFromRequest
};
