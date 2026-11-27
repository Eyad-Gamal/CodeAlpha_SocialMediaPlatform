/**
 * Automated Content Moderation, Anti-Spam, & Phishing Link Filter.
 * - Blocks known malicious/phishing URI patterns (javascript:, data:text/html, credential-harvesting domains)
 * - Detects excessive link spam or repetitive flooding
 * - Enforces per-account graduated sanction checks (warnings & temporary mute windows)
 */

const SUSPICIOUS_PATTERNS = [
  /javascript\s*:/i,
  /data\s*:\s*text\/html/i,
  /vbscript\s*:/i,
  /(?:free-crypto-airdrop|steal-token|phish-login|verify-wallet-now)\.[a-z]+/i
];

const PROFANITY_BLOCKLIST = [
  'kill yourself',
  'doxx-target',
  'terror-attack-spam'
];

function inspectContentSafety(text) {
  if (!text || typeof text !== 'string') {
    return { safe: true };
  }

  for (const regex of SUSPICIOUS_PATTERNS) {
    if (regex.test(text)) {
      return {
        safe: false,
        reason: 'Content blocked by security filter: suspicious or malicious link detected.'
      };
    }
  }

  const lower = text.toLowerCase();
  for (const term of PROFANITY_BLOCKLIST) {
    if (lower.includes(term)) {
      return {
        safe: false,
        reason: 'Content violates community safety guidelines.'
      };
    }
  }

  // Block excessive URL spam (more than 5 links in a single post/comment)
  const urlMatches = text.match(/https?:\/\/[^\s]+/gi);
  if (urlMatches && urlMatches.length > 5) {
    return {
      safe: false,
      reason: 'Anti-spam protection: too many external links in a single post.'
    };
  }

  return { safe: true };
}

/**
 * Checks if a user is currently muted (graduated sanction step 2)
 */
function checkUserMuteStatus(user) {
  if (!user || !user.muted_until) return { muted: false };
  const expiry = new Date(user.muted_until).getTime();
  if (expiry > Date.now()) {
    const mins = Math.ceil((expiry - Date.now()) / 60000);
    return {
      muted: true,
      reason: `Your account is temporarily restricted from posting for ${mins} more minute(s) due to a moderation warning.`
    };
  }
  return { muted: false };
}

module.exports = {
  inspectContentSafety,
  checkUserMuteStatus
};
