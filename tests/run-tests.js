const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const WebSocket = require('ws');

// Use isolated test database file so tests never pollute main social_platform.db
process.env.NODE_ENV = 'test';
const TEST_DB_PATH = path.join(__dirname, '..', 'data', 'test_social_platform.db');
try {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
} catch (_) {}
process.env.DB_PATH = TEST_DB_PATH;

const { db } = require('../server/db');
const { seedDatabase } = require('../server/seed');
const { app, server } = require('../server/index');

// 1x1 Genuine Valid PNG Base64 (Magic bytes: 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// Spoofed malicious HTML/Script disguised as a base64 PNG image
const SPOOFED_MALICIOUS_IMAGE_BASE64 =
  'data:image/png;base64,' + Buffer.from('<html><script>alert("hacked")</script></html>').toString('base64');

async function runTests() {
  console.log('================================================================');
  console.log('🛡️ CodeAlpha Social Media Platform — Functional & Security Suite');
  console.log('================================================================\n');

  // Ensure DB is seeded with demo data
  seedDatabase();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}`;

  let passed = 0;
  async function test(name, fn) {
    try {
      await fn();
      passed += 1;
      console.log(`  ✅ PASS [${passed.toString().padStart(2, '0')}]: ${name}`);
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error('     Reason:', err.message);
      server.close();
      process.exit(1);
    }
  }

  async function request(path, { method = 'GET', token = null, body = null } = {}) {
    const headers = {
      'x-test-bypass-ratelimit': 'true'
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, data };
  }

  let userAToken = null;
  let userAId = null;
  let userBToken = null;
  let userBId = null;
  let adminToken = null;
  let createdPostId = null;
  let rootCommentId = null;
  let nestedReplyId = null;

  // 1. Health & Helmet Security Headers
  await test('Health check & Helmet HTTP Security Headers (CSP, X-Content-Type-Options, X-Frame-Options)', async () => {
    const res = await request('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.ok(res.headers.get('content-security-policy'), 'Missing Content-Security-Policy header');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('x-frame-options') || res.headers.get('content-security-policy').includes('frame-ancestors'));
  });

  // 2. Password Strength Enforcement
  await test('Password Security: Rejects weak, low-entropy, or compromised passwords on registration', async () => {
    const weak1 = await request('/api/v1/auth/register', {
      method: 'POST',
      body: { username: 'test_weak1', email: 'w1@test.com', full_name: 'Weak One', password: 'short' }
    });
    assert.equal(weak1.status, 400);

    const weak2 = await request('/api/v1/auth/register', {
      method: 'POST',
      body: { username: 'test_weak2', email: 'w2@test.com', full_name: 'Weak Two', password: 'Password123' }
    });
    assert.equal(weak2.status, 400);

    const containsUsername = await request('/api/v1/auth/register', {
      method: 'POST',
      body: { username: 'cyber_ninja', email: 'cn@test.com', full_name: 'Cyber Ninja', password: 'My_cyber_ninja#99' }
    });
    assert.equal(containsUsername.status, 400);
  });

  // 3. User Registration & Scrypt + Pepper Hash Verification
  const uniqueSuffix = Date.now().toString().slice(-5);
  const usernameA = `alice_${uniqueSuffix}`;
  const usernameB = `bob_${uniqueSuffix}`;

  await test('Auth Registration: Creates users with RFC 7914 Scrypt+Pepper hash and rejects duplicates (409)', async () => {
    const regA = await request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        username: usernameA,
        email: `${usernameA}@codealpha.tech`,
        full_name: 'Alice Security',
        password: 'UltraStrong!2026#Alice',
        bio: 'Testing security architecture'
      }
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);
    userAToken = regA.data.token;
    userAId = regA.data.user.id;

    // Verify stored password_hash uses scrypt$16384$8$1$... and never contains plaintext
    const dbRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userAId);
    assert.ok(dbRow.password_hash.startsWith('scrypt$16384$8$1$'));
    assert.ok(!dbRow.password_hash.includes('UltraStrong'));

    // Duplicate registration check
    const dup = await request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        username: usernameA,
        email: `other_${usernameA}@codealpha.tech`,
        full_name: 'Duplicate User',
        password: 'UltraStrong!2026#Dup'
      }
    });
    assert.equal(dup.status, 409);

    // Register User B for social graph & live chat tests
    const regB = await request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        username: usernameB,
        email: `${usernameB}@codealpha.tech`,
        full_name: 'Bob Realtime',
        password: 'UltraStrong!2026#Bob'
      }
    });
    assert.equal(regB.status, 201);
    userBToken = regB.data.token;
    userBId = regB.data.user.id;
  });

  // 4. Brute-Force Account Lockout Test
  await test('Brute-Force Defense: Locks account (423 Locked) after 5 consecutive failed login attempts', async () => {
    const lockUser = `locktest_${uniqueSuffix}`;
    await request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        username: lockUser,
        email: `${lockUser}@codealpha.tech`,
        full_name: 'Lockout Target',
        password: 'ValidLockPassword#2026'
      }
    });

    for (let i = 1; i <= 4; i++) {
      const attempt = await request('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: lockUser, password: `WrongPass#${i}` }
      });
      assert.equal(attempt.status, 401);
    }

    // 5th failed attempt triggers 423 Account Lockout
    const fifthAttempt = await request('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: lockUser, password: 'WrongPass#5' }
    });
    assert.equal(fifthAttempt.status, 423);

    // Even with the correct password, locked account returns 423 while lockout is active
    const whileLocked = await request('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: lockUser, password: 'ValidLockPassword#2026' }
    });
    assert.equal(whileLocked.status, 423);
  });

  // 5. Unauthenticated Guest Permissions (Section 2)
  await test('Guest Role: Can browse public Explore feed (200), but blocked from protected actions (401)', async () => {
    const exploreRes = await request('/api/v1/posts/explore');
    assert.equal(exploreRes.status, 200);
    assert.ok(Array.isArray(exploreRes.data.posts));

    const feedRes = await request('/api/v1/posts/feed');
    assert.equal(feedRes.status, 401);

    const postRes = await request('/api/v1/posts', {
      method: 'POST',
      body: { content_text: 'Guest trying to post' }
    });
    assert.equal(postRes.status, 401);
  });

  // 6. Profile Customization & Magic-Byte Image Guard (FR-01)
  await test('Profile Update & Magic-Byte Validation: Updates bio/avatar with valid PNG and rejects spoofed files', async () => {
    const validUpdate = await request('/api/v1/users/profile', {
      method: 'PUT',
      token: userAToken,
      body: {
        full_name: 'Alice ZeroTrust',
        bio: 'Updated bio with <script>evil()</script> XSS test',
        avatar_base64: VALID_PNG_BASE64
      }
    });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.data.user.full_name, 'Alice ZeroTrust');
    assert.ok(validUpdate.data.user.avatar_url.startsWith('/uploads/'));
    assert.ok(!validUpdate.data.user.bio.includes('<script>'), 'XSS script tag must be escaped');

    const spoofedUpdate = await request('/api/v1/users/profile', {
      method: 'PUT',
      token: userAToken,
      body: {
        avatar_base64: SPOOFED_MALICIOUS_IMAGE_BASE64
      }
    });
    assert.equal(spoofedUpdate.status, 400);
  });

  // 7. Social Graph Follow / Unfollow System (FR-03)
  await test('Social Graph: Follow/Unfollow toggle updates counters and prevents self-follow', async () => {
    const selfFollow = await request(`/api/v1/users/${userAId}/follow`, {
      method: 'POST',
      token: userAToken
    });
    assert.equal(selfFollow.status, 400);

    const followRes = await request(`/api/v1/users/${userBId}/follow`, {
      method: 'POST',
      token: userAToken
    });
    assert.equal(followRes.status, 200);
    assert.equal(followRes.data.isFollowing, true);
    assert.equal(followRes.data.followers_count, 1);

    // Check profile endpoint reflects isFollowing = true
    const profileB = await request(`/api/v1/users/${usernameB}`, {
      token: userAToken
    });
    assert.equal(profileB.status, 200);
    assert.equal(profileB.data.user.isFollowing, true);
  });

  // 8. Post Creation, XSS Neutralization, Edit, & Spoofed Media Rejection (FR-02)
  await test('Posts CRUD & Security: Creates post with valid PNG, blocks spoofed media, neutralizes XSS, and edits text', async () => {
    // Reject spoofed image on post creation
    const badMediaPost = await request('/api/v1/posts', {
      method: 'POST',
      token: userBToken,
      body: {
        content_text: 'Malicious upload attempt',
        image_base64: SPOOFED_MALICIOUS_IMAGE_BASE64
      }
    });
    assert.equal(badMediaPost.status, 400);

    // Create valid post by User B (who User A follows!)
    const createRes = await request('/api/v1/posts', {
      method: 'POST',
      token: userBToken,
      body: {
        content_text: 'Hello #CodeAlpha from Bob! <img src=x onerror=alert(1)>',
        image_base64: VALID_PNG_BASE64
      }
    });
    assert.equal(createRes.status, 201);
    createdPostId = createRes.data.post.id;
    assert.ok(createRes.data.post.media_url.startsWith('/uploads/'));
    assert.ok(!createRes.data.post.content_text.includes('<img'), 'Raw HTML tag must be sanitized');

    // Non-owner (User A) cannot edit User B's post
    const unauthorizedEdit = await request(`/api/v1/posts/${createdPostId}`, {
      method: 'PUT',
      token: userAToken,
      body: { content_text: 'Hijacked text' }
    });
    assert.equal(unauthorizedEdit.status, 403);

    // Owner (User B) edits own post
    const ownerEdit = await request(`/api/v1/posts/${createdPostId}`, {
      method: 'PUT',
      token: userBToken,
      body: { content_text: 'Updated post by Bob! #CodeAlpha #Verified' }
    });
    assert.equal(ownerEdit.status, 200);
    assert.ok(ownerEdit.data.post.content_text.includes('#Verified'));
  });

  // 9. Personalized Timeline Feed (FR-04)
  await test('Personalized Timeline Feed: Returns posts from followed users with pagination', async () => {
    const feedRes = await request('/api/v1/posts/feed?page=1&limit=10', {
      token: userAToken
    });
    assert.equal(feedRes.status, 200);
    assert.ok(feedRes.data.posts.some((p) => p.id === createdPostId), 'Followed user post must appear in timeline feed');
  });

  // 10. Interactive Likes & Nested Comments (FR-05)
  await test('Interactive Likes & Nested Comments: Toggles like count and builds nested reply tree', async () => {
    const like1 = await request(`/api/v1/posts/${createdPostId}/like`, {
      method: 'POST',
      token: userAToken
    });
    assert.equal(like1.status, 200);
    assert.equal(like1.data.isLiked, true);
    assert.equal(like1.data.likes_count, 1);

    // Add root comment by User A
    const c1 = await request(`/api/v1/posts/${createdPostId}/comments`, {
      method: 'POST',
      token: userAToken,
      body: { comment_text: 'Great post Bob!' }
    });
    assert.equal(c1.status, 201);
    assert.equal(c1.data.comments_count, 1);
    rootCommentId = c1.data.comment.id;

    // Add nested reply by User B
    const c2 = await request(`/api/v1/posts/${createdPostId}/comments`, {
      method: 'POST',
      token: userBToken,
      body: { comment_text: 'Thanks Alice!', parent_id: rootCommentId }
    });
    assert.equal(c2.status, 201);
    assert.equal(c2.data.comments_count, 2);
    nestedReplyId = c2.data.comment.id;

    // Fetch single post and verify nested comment tree
    const singlePost = await request(`/api/v1/posts/${createdPostId}`, {
      token: userAToken
    });
    assert.equal(singlePost.status, 200);
    assert.equal(singlePost.data.post.comments.length, 1);
    assert.equal(singlePost.data.post.comments[0].replies.length, 1);
    assert.equal(singlePost.data.post.comments[0].replies[0].id, nestedReplyId);

    // Delete nested reply and verify cached comments_count decrements to 1
    const delComment = await request(`/api/v1/comments/${nestedReplyId}`, {
      method: 'DELETE',
      token: userBToken
    });
    assert.equal(delComment.status, 200);
    assert.equal(delComment.data.comments_count, 1);
  });

  // 11. In-App Notifications (FR-06)
  await test('In-App Notifications: Records follow, like, and comment notifications and marks them read', async () => {
    const notifRes = await request('/api/v1/notifications', {
      token: userBToken
    });
    assert.equal(notifRes.status, 200);
    assert.ok(notifRes.data.unread_count >= 2);
    const types = notifRes.data.notifications.map((n) => n.type);
    assert.ok(types.includes('follow'));
    assert.ok(types.includes('like'));
    assert.ok(types.includes('comment'));

    const markRead = await request('/api/v1/notifications/read', {
      method: 'PUT',
      token: userBToken
    });
    assert.equal(markRead.status, 200);
    assert.equal(markRead.data.unread_count, 0);
  });

  // 12. Real-Time Live Chat (WhatsApp / Instagram DM) over WebSockets & REST
  await test('Live Chat (WebSockets + REST): Presence, real-time messages, typing indicators, reactions, read receipts & unsend', async () => {
    const wsA = new WebSocket(`${wsBaseUrl}/ws?token=${encodeURIComponent(userAToken)}`);
    const wsB = new WebSocket(`${wsBaseUrl}/ws?token=${encodeURIComponent(userBToken)}`);

    const eventsForB = [];
    const eventsForA = [];

    await Promise.all([
      new Promise((resolve, reject) => {
        wsA.on('open', resolve);
        wsA.on('error', reject);
      }),
      new Promise((resolve, reject) => {
        wsB.on('open', resolve);
        wsB.on('error', reject);
      })
    ]);

    wsB.on('message', (raw) => {
      try {
        eventsForB.push(JSON.parse(raw.toString()));
      } catch (_) {}
    });
    wsA.on('message', (raw) => {
      try {
        eventsForA.push(JSON.parse(raw.toString()));
      } catch (_) {}
    });

    // 1. User A sends typing indicator to User B over WebSocket
    wsA.send(JSON.stringify({ event: 'chat:typing', data: { recipient_id: userBId, is_typing: true } }));
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(eventsForB.some((e) => e.event === 'chat:typing' && e.data.sender_id === userAId));

    // 2. User A sends a live chat message with photo attachment to User B
    const msgRes = await request(`/api/v1/messages/${userBId}`, {
      method: 'POST',
      token: userAToken,
      body: {
        content_text: 'Hey Bob! Live chat message over WebSocket 🚀',
        image_base64: VALID_PNG_BASE64
      }
    });
    assert.equal(msgRes.status, 201);
    const msgId = msgRes.data.message.id;
    // Since User B is connected via WebSocket, status is immediately 'delivered' (✓✓)
    assert.equal(msgRes.data.message.status, 'delivered');

    await new Promise((r) => setTimeout(r, 80));
    assert.ok(
      eventsForB.some((e) => e.event === 'chat:message' && e.data.message.id === msgId),
      'User B must receive real-time chat:message event over WebSocket'
    );

    // 3. User B reacts with 🔥 to User A's message
    const reactRes = await request(`/api/v1/messages/${msgId}/react`, {
      method: 'POST',
      token: userBToken,
      body: { emoji: '🔥' }
    });
    assert.equal(reactRes.status, 200);
    assert.deepEqual(reactRes.data.reactions['🔥'], [userBId]);

    // 4. User B opens thread -> marks message as 'seen' (blue double-check ✓✓) and pushes chat:seen to User A
    const threadRes = await request(`/api/v1/messages/${userAId}`, {
      token: userBToken
    });
    assert.equal(threadRes.status, 200);
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(
      eventsForA.some((e) => e.event === 'chat:seen' && e.data.by_user_id === userBId),
      'User A must receive real-time chat:seen receipt event'
    );

    // 5. User A unsends the message
    const unsendRes = await request(`/api/v1/messages/${msgId}`, {
      method: 'DELETE',
      token: userAToken
    });
    assert.equal(unsendRes.status, 200);

    wsA.close();
    wsB.close();
  });

  // 12b. Offline Message Delivery & Unread Counter on Login
  await test('Offline Chat Delivery: Sending a message to an offline user surfaces unread_messages & notification immediately on login', async () => {
    // Wait briefly so wsB is fully closed and User B is offline
    await new Promise((r) => setTimeout(r, 100));

    const offlineMsg = await request(`/api/v1/messages/${userBId}`, {
      method: 'POST',
      token: userAToken,
      body: { content_text: 'Hey Bob, sending this while you are offline!' }
    });
    assert.equal(offlineMsg.status, 201);
    assert.equal(offlineMsg.data.message.status, 'sent');

    // Now User B logs in and must immediately receive unread_messages >= 1 and unread_notifications >= 1
    const loginB = await request('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: usernameB, password: 'UltraStrong!2026#Bob' }
    });
    assert.equal(loginB.status, 200);
    assert.ok(loginB.data.user.unread_messages >= 1, 'unread_messages must be populated immediately on login');
    assert.ok(loginB.data.user.unread_notifications >= 1, 'unread_notifications must include offline message alert on login');
  });

  // 13. RBAC Moderation & Admin Controls (Section 2)
  await test('RBAC Moderation: Blocks regular members from Admin APIs (403) and allows Admin to moderate accounts', async () => {
    const memberAdminAttempt = await request('/api/v1/admin/overview', {
      token: userAToken
    });
    assert.equal(memberAdminAttempt.status, 403);

    // Login as seeded Admin (@alex_rivera)
    const adminLogin = await request('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'alex_rivera', password: 'SecurePass#2026' }
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.data.token;

    const overview = await request('/api/v1/admin/overview', {
      token: adminToken
    });
    assert.equal(overview.status, 200);
    assert.ok(overview.data.stats.total_users >= 5);
  });

  // 14. JWT JTI Revocation on Logout
  await test('JWT Revocation: Logging out blacklists token JTI and blocks subsequent API calls (401)', async () => {
    const logoutRes = await request('/api/v1/auth/logout', {
      method: 'POST',
      token: userAToken
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await request('/api/v1/auth/me', {
      token: userAToken
    });
    assert.equal(afterLogout.status, 401);
  });

  // 15. Production Scaling Features: Cursor Pagination, Cache-Aside, Content Reporting, Graduated Sanctions, Backup & Prometheus Metrics
  await test('Production Enterprise Suite: Cursor pagination, Cache-Aside HIT, Reports, Graduated Sanctions, Verified Backup & Prometheus Metrics', async () => {
    // A. Cursor Pagination & Cache-Aside HIT on Explore Feed
    const explore1 = await request('/api/v1/posts/explore?limit=3');
    assert.equal(explore1.status, 200);
    assert.ok(explore1.data.nextCursor, 'Explore feed must return nextCursor for O(1) cursor pagination');

    // Second identical request must be served from Cache-Aside (X-Cache: HIT)
    const exploreCached = await request('/api/v1/posts/explore?limit=3');
    assert.equal(exploreCached.status, 200);
    assert.equal(exploreCached.headers.get('x-cache'), 'HIT');

    // Fetch next page using cursor
    const exploreNext = await request(`/api/v1/posts/explore?limit=3&cursor=${encodeURIComponent(explore1.data.nextCursor)}`);
    assert.equal(exploreNext.status, 200);
    assert.ok(exploreNext.data.posts.length > 0);
    assert.notEqual(exploreNext.data.posts[0].id, explore1.data.posts[0].id);

    // B. Anti-Spam Phishing Filter blocks malicious links
    const phishingPost = await request('/api/v1/posts', {
      method: 'POST',
      token: userBToken,
      body: { content_text: 'Claim free tokens at http://free-crypto-airdrop.com now!' }
    });
    assert.equal(phishingPost.status, 400);

    // C. Community Content Report & Moderator Resolution
    const reportRes = await request(`/api/v1/posts/${createdPostId}/report`, {
      method: 'POST',
      token: userBToken,
      body: { reason: 'Testing community report queue' }
    });
    assert.equal(reportRes.status, 201);
    const reportId = reportRes.data.report_id;

    const resolveRes = await request(`/api/v1/admin/reports/${reportId}`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'resolved', resolution_note: 'Verified in automated test' }
    });
    assert.equal(resolveRes.status, 200);

    // D. Graduated Sanctions (Warn -> Mute 24h -> Clear)
    const warnRes = await request(`/api/v1/admin/users/${userBId}/sanction`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'warn' }
    });
    assert.equal(warnRes.status, 200);
    assert.equal(warnRes.data.user.warnings_count, 1);

    const muteRes = await request(`/api/v1/admin/users/${userBId}/sanction`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'mute' }
    });
    assert.equal(muteRes.status, 200);

    // While muted, User B cannot publish posts (403)
    const mutedPostAttempt = await request('/api/v1/posts', {
      method: 'POST',
      token: userBToken,
      body: { content_text: 'Trying to post while muted' }
    });
    assert.equal(mutedPostAttempt.status, 403);

    // Clear sanctions
    const clearRes = await request(`/api/v1/admin/users/${userBId}/sanction`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'clear' }
    });
    assert.equal(clearRes.status, 200);

    // E. Verified Database Snapshot Backup
    const backupRes = await request('/api/v1/admin/backup', {
      method: 'POST',
      token: adminToken
    });
    assert.equal(backupRes.status, 200);
    assert.equal(backupRes.data.backup.verified, true);
    assert.equal(backupRes.data.backup.integrityCheck, 'ok');

    // F. Prometheus & JSON Observability Metrics
    const metricsRes = await request('/api/v1/metrics');
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.data.telemetry.requests.total >= 20);
  });

  console.log(`\n🎉 ALL ${passed} FUNCTIONAL, SECURITY & ENTERPRISE SCALING TESTS PASSED 100%!`);
  server.close();
}

runTests().catch((err) => {
  console.error('Unexpected test runner error:', err);
  server.close();
  process.exit(1);
});
