const crypto = require('node:crypto');
const { db, withTransaction } = require('./db');
const { hashPassword } = require('./utils/security');

/**
 * Seeds the PULSE // SOCIAL demo network:
 * - Demo members: eyadgamal, salma, omar, mariam, youssef, farah (password: Password123)
 * - Moderator/Admin: admin (password: AdminPass123) and alex_rivera (password: SecurePass#2026)
 * - Real photographic posts from /assets/seed/*.png
 * - Interconnected social graph, likes, nested comments, notifications, and live chat threads
 */
function seedDatabase() {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (existingUsers > 0) {
    return { seeded: false, reason: 'Database already contains data.' };
  }

  const memberHash = hashPassword('Password123');
  const adminHash = hashPassword('AdminPass123');
  const securePassHash = hashPassword('SecurePass#2026');

  const users = [
    {
      username: 'eyadgamal',
      email: 'eyad@pulse.social',
      full_name: 'Eyad Gamal',
      bio: 'Software Engineering student | Node.js & Express | Building in public. CodeAlpha Intern.',
      role: 'member',
      hash: memberHash,
      age: '-180 days'
    },
    {
      username: 'salma',
      email: 'salma@pulse.social',
      full_name: 'Salma Hassan',
      bio: 'UI/UX designer. Cairo. Coffee first, pixels second.',
      role: 'member',
      hash: memberHash,
      age: '-150 days'
    },
    {
      username: 'omar',
      email: 'omar@pulse.social',
      full_name: 'Omar Khaled',
      bio: 'Backend engineer. Databases are my happy place.',
      role: 'moderator',
      hash: memberHash,
      age: '-120 days'
    },
    {
      username: 'mariam',
      email: 'mariam@pulse.social',
      full_name: 'Mariam Adel',
      bio: 'Photographer & traveler. Chasing golden hour.',
      role: 'member',
      hash: memberHash,
      age: '-90 days'
    },
    {
      username: 'youssef',
      email: 'youssef@pulse.social',
      full_name: 'Youssef Nader',
      bio: 'CS senior. Competitive programming. Algorithms nerd.',
      role: 'member',
      hash: memberHash,
      age: '-60 days'
    },
    {
      username: 'farah',
      email: 'farah@pulse.social',
      full_name: 'Farah Sami',
      bio: 'Frontend developer. CSS artist. Accessibility advocate.',
      role: 'member',
      hash: memberHash,
      age: '-30 days'
    },
    {
      username: 'admin',
      email: 'admin@pulse.social',
      full_name: 'Platform Moderator',
      bio: 'Keeping PULSE safe and friendly. Moderation & Security team.',
      role: 'admin',
      hash: adminHash,
      age: '-210 days'
    },
    {
      username: 'alex_rivera',
      email: 'alex@codealpha.tech',
      full_name: 'Alex Rivera',
      bio: 'Principal Security Architect & Platform Admin. Zero-trust APIs & real-time systems.',
      role: 'admin',
      hash: securePassHash,
      age: '-200 days'
    }
  ];

  const userIds = {};

  withTransaction(() => {
    const insertUser = db.prepare(`
      INSERT INTO users (id, username, email, password_hash, full_name, bio, avatar_url, cover_url, role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, '', '', ?, datetime('now', ?))
    `);

    for (const u of users) {
      const id = `usr-${crypto.randomUUID()}`;
      userIds[u.username] = id;
      insertUser.run(id, u.username, u.email, u.hash, u.full_name, u.bio, u.role, u.age);
    }

    // ---- Social Graph (Follows) ----
    const followPairs = [
      ['eyadgamal', 'salma'],
      ['eyadgamal', 'omar'],
      ['eyadgamal', 'mariam'],
      ['eyadgamal', 'farah'],
      ['salma', 'eyadgamal'],
      ['salma', 'mariam'],
      ['salma', 'farah'],
      ['omar', 'eyadgamal'],
      ['omar', 'youssef'],
      ['mariam', 'eyadgamal'],
      ['mariam', 'salma'],
      ['youssef', 'eyadgamal'],
      ['youssef', 'omar'],
      ['youssef', 'farah'],
      ['farah', 'eyadgamal'],
      ['farah', 'salma'],
      ['farah', 'mariam']
    ];

    const insertFollow = db.prepare(`
      INSERT INTO follows (id, follower_id, following_id, created_at)
      VALUES (?, ?, ?, datetime('now', ?))
    `);
    followPairs.forEach(([a, b], i) => {
      insertFollow.run(`flw-${crypto.randomUUID()}`, userIds[a], userIds[b], `-${i + 2} days`);
    });

    // ---- Posts with Real Photographic Assets ----
    const posts = [
      {
        author: 'eyadgamal',
        content: 'Just shipped Task 1 of my CodeAlpha internship: a full-stack e-commerce store with Node.js, Express, and SQLite. Atomic ACID checkout, JWT rotation, the works. On to the social media platform next. #CodeAlpha #NodeJS',
        media: '',
        age: '-6 days'
      },
      {
        author: 'mariam',
        content: 'Golden hour over the Nile never disappoints. Straight out of camera. #Photography #Cairo',
        media: '/assets/seed/post-sunset.png',
        age: '-5 days'
      },
      {
        author: 'salma',
        content: 'New case study: redesigned a checkout flow and cut drop-off by 23%. Micro-copy and disciplined 60-30-10 color hierarchy matter more than you think. #UIUX #DesignSystems',
        media: '',
        age: '-5 days'
      },
      {
        author: 'omar',
        content: 'Reminder: an index on (follower_id, following_id) turns your feed query from a full table scan into a lookup. Normalize first, denormalize the counters. #Database #SQLite',
        media: '',
        age: '-4 days'
      },
      {
        author: 'youssef',
        content: 'Solved the graph connectivity problem in O(V + E). The trick was realizing follows are just edges in a directed graph. BFS from the source node.',
        media: '',
        age: '-4 days'
      },
      {
        author: 'farah',
        content: 'Dark mode is not an inverted light mode. Rebalance your contrast ratios, use deep charcoal for 60% of the canvas, slate gray for 30% elevated surfaces, and reserve 10% for your accent color. #CSS #Design',
        media: '',
        age: '-3 days'
      },
      {
        author: 'mariam',
        content: 'Morning dive at the Red Sea. The visibility was unreal today.',
        media: '/assets/seed/post-ocean.png',
        age: '-3 days'
      },
      {
        author: 'eyadgamal',
        content: 'Architecture question for the timeline: cached likes_count on the posts table vs COUNT(*) per read. I went with cached counters maintained in the same transaction as the like. Feed reads stay O(1). #Architecture',
        media: '',
        age: '-2 days'
      },
      {
        author: 'salma',
        content: 'Skeleton loaders beat spinners. Every single time. Perceived performance is performance.',
        media: '',
        age: '-2 days'
      },
      {
        author: 'omar',
        content: 'WAL mode + foreign_keys + prepared statements + RFC 7914 Scrypt password KDF. SQLite and Node built-in crypto punch way above their weight for production apps. #CyberSecurity',
        media: '',
        age: '-36 hours'
      },
      {
        author: 'farah',
        content: 'Shipped an optimistic like button today: the heart fills before the server responds, and rolls back silently on failure. Users should never wait on a network for feedback.',
        media: '',
        age: '-30 hours'
      },
      {
        author: 'youssef',
        content: 'Weekend hike. Touch grass, then touch keyboard.',
        media: '/assets/seed/post-forest.png',
        age: '-28 hours'
      },
      {
        author: 'mariam',
        content: 'The city at blue hour from the rooftop. Cairo never sleeps.',
        media: '/assets/seed/post-city.png',
        age: '-20 hours'
      },
      {
        author: 'eyadgamal',
        content: 'Late night coding session. The desert sky outside my window while the security and WebSocket live chat test suite goes green. #CodeAlpha #WebSockets',
        media: '/assets/seed/post-night.png',
        age: '-12 hours'
      },
      {
        author: 'omar',
        content: 'Hot take: notifications belong in the same transaction as the action that triggers them, paired with real-time WebSocket push.',
        media: '',
        age: '-8 hours'
      },
      {
        author: 'farah',
        content: 'Dunes and code. Offline for the weekend, back with a full camera roll.',
        media: '/assets/seed/post-desert.png',
        age: '-5 hours'
      }
    ];

    const postIds = [];
    const insertPost = db.prepare(`
      INSERT INTO posts (id, user_id, content_text, media_url, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now', ?), datetime('now', ?))
    `);
    posts.forEach((p) => {
      const id = `pst-${crypto.randomUUID()}`;
      postIds.push({ id, author: p.author });
      insertPost.run(id, userIds[p.author], p.content, p.media, p.age, p.age);
    });

    // ---- Likes ----
    const likeEdges = [
      ['salma', 0], ['omar', 0], ['mariam', 0], ['farah', 0],
      ['eyadgamal', 1], ['salma', 1], ['omar', 1],
      ['eyadgamal', 2], ['mariam', 2],
      ['eyadgamal', 3], ['youssef', 3], ['salma', 3],
      ['omar', 4], ['eyadgamal', 4],
      ['eyadgamal', 5], ['salma', 5], ['mariam', 5], ['omar', 5],
      ['eyadgamal', 6], ['farah', 6],
      ['salma', 7], ['omar', 7], ['mariam', 7], ['youssef', 7], ['farah', 7],
      ['eyadgamal', 8], ['farah', 8],
      ['eyadgamal', 9], ['farah', 9], ['mariam', 9],
      ['eyadgamal', 10], ['omar', 10],
      ['salma', 11], ['eyadgamal', 11],
      ['eyadgamal', 12], ['farah', 12], ['salma', 12],
      ['salma', 13], ['omar', 13], ['farah', 13], ['youssef', 13],
      ['eyadgamal', 14], ['mariam', 14],
      ['omar', 15], ['eyadgamal', 15], ['youssef', 15]
    ];
    const insertLike = db.prepare(`
      INSERT INTO likes (id, post_id, user_id, created_at)
      VALUES (?, ?, ?, datetime('now', ?))
    `);
    likeEdges.forEach(([username, postIdx], i) => {
      insertLike.run(`lik-${crypto.randomUUID()}`, postIds[postIdx].id, userIds[username], `-${Math.floor(i / 3) + 1} hours`);
    });

    // ---- Comments & Nested Replies ----
    const comments = [
      [0, 'omar', 'The ACID checkout part is where most interns cut corners. Respect.'],
      [0, 'salma', 'Congratulations! The admin dashboard screenshots looked clean.'],
      [0, 'mariam', 'Onwards to Task 2!'],
      [1, 'eyadgamal', 'The colors are unreal. What lens was this?'],
      [1, 'farah', 'Saving this as a wallpaper.'],
      [3, 'eyadgamal', 'Exactly the approach I took for the social graph. Composite unique index plus transactions.'],
      [5, 'eyadgamal', 'The 60-30-10 charcoal and crimson palette looks so much cleaner than generic gradients.'],
      [7, 'omar', 'Cached counters in the same transaction is the correct answer. COUNT(*) per read dies at scale.'],
      [7, 'farah', 'Agreed, and the UI stays snappy because the count comes back in one query.'],
      [8, 'eyadgamal', 'Facts. Spinners feel broken, skeletons feel fast.'],
      [10, 'eyadgamal', 'Optimistic UI with silent rollback is the pattern. Love it.'],
      [13, 'farah', 'The night shot is gorgeous. Which tests were you running?'],
      [14, 'eyadgamal', 'Agreed until the system gets big enough to need a queue. Not our problem yet.']
    ];
    const insertComment = db.prepare(`
      INSERT INTO comments (id, post_id, user_id, parent_id, comment_text, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', ?))
    `);
    comments.forEach(([postIdx, username, text], i) => {
      insertComment.run(`cmt-${crypto.randomUUID()}`, postIds[postIdx].id, userIds[username], null, text, `-${comments.length - i} hours`);
    });

    // Sync cached counters on posts
    db.exec(`
      UPDATE posts SET likes_count = (SELECT COUNT(*) FROM likes WHERE likes.post_id = posts.id);
      UPDATE posts SET comments_count = (SELECT COUNT(*) FROM comments WHERE comments.post_id = posts.id);
    `);

    // ---- Notifications ----
    const insertNotification = db.prepare(`
      INSERT INTO notifications (id, recipient_id, sender_id, type, post_id, message_text, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now', ?))
    `);
    const notifications = [
      ['eyadgamal', 'salma', 'follow', null, '@salma started following you.', '-2 hours'],
      ['eyadgamal', 'farah', 'like', postIds[13].id, '@farah liked your post.', '-1 hours'],
      ['eyadgamal', 'omar', 'comment', postIds[14].id, '@omar commented on your post.', '-40 minutes']
    ];
    notifications.forEach(([recipient, sender, type, postId, msg, age]) => {
      insertNotification.run(
        `ntf-${crypto.randomUUID()}`,
        userIds[recipient],
        userIds[sender],
        type,
        postId,
        msg,
        age
      );
    });

    // ---- Live Chat Messages (WhatsApp / Instagram DM Conversations for eyadgamal) ----
    const m1 = `msg-${crypto.randomUUID()}`;
    const m2 = `msg-${crypto.randomUUID()}`;
    const m3 = `msg-${crypto.randomUUID()}`;
    const m4 = `msg-${crypto.randomUUID()}`;
    const m5 = `msg-${crypto.randomUUID()}`;

    const insertMsg = db.prepare(`
      INSERT INTO messages (id, sender_id, recipient_id, content_text, media_url, reply_to_id, reactions_json, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);

    insertMsg.run(
      m1,
      userIds.salma,
      userIds.eyadgamal,
      'Hey Eyad! I checked the new 60-30-10 charcoal & slate theme. The contrast and spacing look super sharp now.',
      '',
      null,
      JSON.stringify({ '❤️': [userIds.eyadgamal] }),
      'seen',
      '-2 hours'
    );

    insertMsg.run(
      m2,
      userIds.eyadgamal,
      userIds.salma,
      'Thanks Salma! Integrating the split login screen and fixing the container overflow made a huge difference.',
      '',
      m1,
      JSON.stringify({ '🔥': [userIds.salma] }),
      'seen',
      '-110 minutes'
    );

    insertMsg.run(
      m3,
      userIds.salma,
      userIds.eyadgamal,
      'Are the real-time read receipts and typing indicators hooked up to the WebSocket engine too?',
      '',
      null,
      '{}',
      'delivered',
      '-25 minutes'
    );

    insertMsg.run(
      m4,
      userIds.omar,
      userIds.eyadgamal,
      'Eyad, the SQLite WAL indexes and Scrypt password verification passed all 14 security checks.',
      '',
      null,
      JSON.stringify({ '👍': [userIds.eyadgamal] }),
      'delivered',
      '-45 minutes'
    );

    insertMsg.run(
      m5,
      userIds.mariam,
      userIds.eyadgamal,
      'Sent you a preview from the rooftop shoot in Cairo!',
      '/assets/seed/post-city.png',
      null,
      '{}',
      'delivered',
      '-15 minutes'
    );
  });

  return { seeded: true };
}

if (require.main === module) {
  const result = seedDatabase();
  console.log('Seed result:', result);
}

module.exports = { seedDatabase };
