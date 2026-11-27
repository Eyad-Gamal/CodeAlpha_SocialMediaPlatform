<div align="center">

# ⚡ PULSE // SOCIAL
### Enterprise-Grade Mini Social Media Platform & Real-Time Live Messenger
**CodeAlpha Task 2 — Full-Stack Architecture · Zero-Trust Security · 60-30-10 Design System · Interactive 3D Landing Page**

[![Node.js](https://img.shields.io/badge/Node.js-v24%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express.js-REST_API_v1-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![WebSockets](https://img.shields.io/badge/WebSockets-Real--Time_Chat-e11d48?style=for-the-badge&logo=socketdotio&logoColor=white)](#)
[![Database](https://img.shields.io/badge/Database-SQLite_WAL_%7C_PostgreSQL_16-336791?style=for-the-badge&logo=postgresql&logoColor=white)](#)
[![Cache](https://img.shields.io/badge/Cache--Aside-Redis_%2B_In--Memory_LRU-DC382D?style=for-the-badge&logo=redis&logoColor=white)](#)
[![Security](https://img.shields.io/badge/Security-RFC_7914_Scrypt_%2B_Pepper-10b981?style=for-the-badge&logo=owasp&logoColor=white)](#)
[![Tests](https://img.shields.io/badge/Tests-16%2F16_Passing_(100%25)-10b981?style=for-the-badge&logo=checkmarx&logoColor=white)](#)
[![Docker](https://img.shields.io/badge/Docker-Nginx_LB_%2B_PgBouncer-2496ED?style=for-the-badge&logo=docker&logoColor=white)](#)

---

[**🚀 Quick Start**](#-quick-start) ·
[**✨ Features**](#-key-features--capabilities) ·
[**🛡️ Zero-Trust Security**](#️-zero-trust-security-architecture) ·
[**📈 Production Scaling**](#-high-concurrency--production-scaling-stack) ·
[**📡 API & WebSockets**](#-restful-api--websocket-specification) ·
[**🧪 Testing & Benchmarks**](#-automated-tests--load-benchmarks)

</div>

---

## 🌐 Executive Overview | نظرة عامة على المشروع

**PULSE // SOCIAL** is a production-engineered social networking platform built for **CodeAlpha Task 2 (`CodeAlpha_SocialMediaPlatform`)**. It combines a personalized social graph timeline, zero-latency optimistic UI updates, an interactive **3D Bilingual (Arabic/English) Landing Page**, and a full-duplex **WhatsApp / Instagram Direct-style Live Messenger**—hardened with multi-layer cryptography and high-concurrency scaling primitives.

> **🇪🇬 نبذة بالعربية:**
> منصة تواصل اجتماعي متكاملة تجمع بين تغذية أخبار مخصصة بسرعة `O(1)` عبر نظام `Cursor Pagination`، وتحديثات واجهة لحظية (`Optimistic UI`) مع محرك مؤثرات بصرية وصوتية (`PulseFX`)، ونظام محادثات فوري (`Live Chat`) عبر `WebSockets` يحاكي **WhatsApp و Instagram Direct**، بالإضافة إلى صفحة هبوط تفاعلية ثلاثية الأبعاد (`3D Landing Page`) تدعم اللغتين العربية (`RTL`) والإنجليزية (`LTR`)، مع بنية أمنية وإنتاجية متكاملة (`Scrypt + Pepper`، `Cache-Aside`، `Background Queues + DLQ`، `Docker + Nginx Load Balancer`).

---

## ✨ Key Features & Capabilities

### 🎨 1. Studio-Grade 60-30-10 UI/UX & Interactive 3D Landing Page
- **Disciplined 60-30-10 Color System**:
  - **60% Primary**: Deep Architectural Charcoal (`#0f1013` / `#121317`)
  - **30% Secondary**: Brushed Graphite & Slate Gray (`#17191f` / `#1a1d24` / `#2b2f3a`)
  - **10% Accent**: Live user-switchable **Precision Crimson (`#e11d48`)** or **Cobalt Blue (`#2563eb`)**
- **Interactive 60fps 3D Stage (`#/welcome`)**:
  - Real-time 3D projection canvas with 3 interactive modes: **3D Cyber-Avatar Core**, **3D Social Graph Sphere**, and **3D Zero-Trust Security Vault**.
  - Mouse-reactive 3D perspective tilt Bento cards (`rotateX / rotateY`) with cursor spotlight tracking.
  - Full **Arabic (`RTL`, Cairo font)** and **English (`LTR`, Syne & Plus Jakarta Sans)** localization at the click of a button.
- **`PulseFX` Micro-Interaction & Particle Engine**:
  - Tactile shockwave rings, radial physics particle bursts, floating kinetic badges (`+1 ♥`, `Followed ✓`, `Commented ✦`, `Published ✦`), and synthesized Web Audio API acoustic feedback on every user interaction.
- **Full-Screen Glass Media Lightbox**:
  - High-resolution zoom preview for every post photo and chat attachment.

### 💬 2. Real-Time Live Messenger (WhatsApp & Instagram Direct Style)
- **Full-Duplex WebSocket (`/ws`) + SSE (`/api/v1/realtime/stream`) Engine**:
  - Sub-millisecond message delivery across connected sessions.
- **Live Presence & Typing Indicators**:
  - Real-time green online status dots (`Active now`), `Last seen` timestamps, and animated `"@username is typing..."` indicator.
- **Delivery & Read Receipts**:
  - Single check `✓` (`sent`), double check `✓✓` (`delivered` immediately when recipient is online), and glowing blue double check `✓✓ Seen` (`seen` when thread is opened).
- **Offline Message Detection & Instant Login Alerts**:
  - Messages sent to an offline user automatically generate an unread badge and notification that appear the instant the user logs back in.
- **Rich Chat Interactions**:
  - Emoji reactions (`❤️ 🔥 😂 👍`), quoted message replies (`reply_to_id`), magic-byte verified photo sharing in chat, and real-time message unsend (`DELETE /api/v1/messages/:id`).

### 🔄 3. Social Graph, O(1) Timeline & Nested Discussions
- **User Profiles & Customization (`FR-01`)**:
  - Custom bio, avatar & cover uploads, role badges (`Admin` / `Moderator`), interactive `Followers` and `Following` modal lists, and self-service GDPR account erasure (`DELETE /api/v1/users/account`).
- **Posts & Media Guard (`FR-02`)**:
  - Publish text and/or verified images (`PNG`, `JPEG`, `WebP`, `GIF`), edit own posts, delete posts, and filter by clickable `#hashtags` or `@mentions`.
- **Bidirectional Follow Graph (`FR-03`)**:
  - Atomic follow/unfollow toggle backed by composite unique constraint `UNIQUE(follower_id, following_id)` and self-follow prevention.
- **O(1) Cursor-Paginated Timeline & Cached Explore Feed (`FR-04`)**:
  - Supports both keyset cursor pagination (`?cursor=<created_at>|<id>&limit=10`) and page offset (`?page=1&limit=10`), with Infinite Scroll (`IntersectionObserver`) and shimmer Skeleton Loaders.
- **Optimistic Likes & Multi-Level Nested Comments (`FR-05`)**:
  - Zero-latency heart toggle with automatic rollback on network failure, plus threaded comment replies (`parent_id`).
- **Smart Aggregated Notifications (`FR-06`)**:
  - Automatically groups similar interactions on the same post (e.g., *"Salma Hassan and 3 others liked your post"*) to prevent notification table bloat.

---

## 🛡️ Zero-Trust Security Architecture

| Security Layer | Implementation Details | Source File |
| :--- | :--- | :--- |
| **Password Cryptography** | **RFC 7914 Memory-Hard `scrypt`** (`N=16384, r=8, p=1, keylen=64`) + 32-byte random salt + **HMAC-SHA256 server pepper** + `crypto.timingSafeEqual` verification. | `server/utils/security.js` |
| **Password Entropy Policy** | Enforces 8–128 chars, uppercase, lowercase, digit, symbol, compromised password blocklist, and blocks username/email substrings. | `server/utils/security.js` |
| **Brute-Force Lockout** | Tracks failed login attempts per user; **5 consecutive failures** trigger a **15-minute account lockout (`HTTP 423 Locked`)** + dummy KDF timing equalization. | `server/routes/auth.js` |
| **Revocable JWT Sessions** | Stateless **HS256 JWT** issued via `HttpOnly; SameSite=Strict` cookie and Bearer token, carrying a unique `jti` UUID stored in `revoked_tokens` on logout or password change. | `server/utils/security.js` |
| **Magic-Byte Media Guard** | Inspects raw binary file headers (`89 50 4E 47` PNG, `FF D8 FF` JPEG, `47 49 46 38` GIF, `52 49 46 46...57 45 42 50` WebP) and scans for polyglot `<script>` payloads before touching disk. | `server/middleware/upload.js` |
| **Anti-Spam & Phishing Filter** | Blocks malicious URIs (`javascript:`, `data:text/html`, phishing domains), limits link density, and enforces per-account content creation rate limits. | `server/utils/moderationFilter.js` |
| **Graduated Moderation Sanctions** | Moderators can apply progressive sanctions: **Warn (`warnings_count`)** → **Temporary 24h Mute (`muted_until`)** → **Account Suspension (`is_banned`)**, plus review community reports. | `server/routes/admin.js` |
| **Helmet CSP & SQL Injection** | Strict `Content-Security-Policy` (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), HTML entity sanitization, and 100% parameterized SQLite/PostgreSQL statements. | `server/index.js` |

---

## 📈 High-Concurrency & Production Scaling Stack

```mermaid
flowchart LR
  Client["🌐 Web & Mobile Clients\n(Optimistic UI + WebSockets)"] --> Nginx["⚡ Nginx Load Balancer\n(Gzip + Least-Conn + Healthcheck)"]
  Nginx --> App1["🟢 Node.js Replica #1\n(Stateless JWT + Pulse API)"]
  Nginx --> App2["🟢 Node.js Replica #2\n(Stateless JWT + Pulse API)"]
  App1 <--> Redis["🚀 Redis 7 / Cache-Aside\n(Feed & Profile LRU + TTL Jitter)"]
  App2 <--> Redis
  App1 --> Queue["⚙️ Background Job Queue\n(Retries + Dead-Letter Queue)"]
  App2 --> Queue
  App1 --> PgBouncer["🛡️ PgBouncer Pooler\n(Transaction Pooling)"]
  App2 --> PgBouncer
  PgBouncer --> Postgres["🐘 PostgreSQL 16 / SQLite WAL\n(Cursor Indexes + Verified Backups)"]
  App1 --> Metrics["📊 Prometheus /api/v1/metrics\n(p50/p95/p99 Latency & Cache Hit Rate)"]
```

- **Cache-Aside with Hot-Key Jitter** (`server/services/cache.js`): Serves repeated Explore feed and Profile reads from memory with `X-Cache: HIT` and randomized `+/- 10%` TTL jitter to prevent cache stampedes on viral posts.
- **Background Job Queue & Dead-Letter Queue** (`server/services/queue.js`): Offloads non-blocking telemetry and background tasks with exponential backoff retries (`maxAttempts: 3`) and persists permanently failed jobs to `dead_letter_jobs`.
- **Verified Database Backups** (`server/db.js`): `POST /api/v1/admin/backup` performs a WAL checkpoint, snapshots the database to `data/backups/`, and automatically opens the backup to verify `PRAGMA integrity_check = ok`.
- **Live Prometheus & JSON Telemetry** (`server/services/metrics.js`): `GET /api/v1/metrics` exports request counters, error rates, `p50 / p95 / p99` response latencies, cache hit rate, queue throughput, and RSS memory consumption.

---

## 🗄️ Database Schema (ERD)

```mermaid
erDiagram
  USERS ||--o{ POSTS : publishes
  USERS ||--o{ COMMENTS : writes
  USERS ||--o{ LIKES : toggles
  USERS ||--o{ FOLLOWS : "follower / following"
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ MESSAGES : "sends / receives"
  USERS ||--o{ REPORTS : submits
  POSTS ||--o{ COMMENTS : contains
  POSTS ||--o{ LIKES : receives
  COMMENTS ||--o{ COMMENTS : "parent_id (nested replies)"
  MESSAGES ||--o{ MESSAGES : "reply_to_id (quoted reply)"
```

---

## 📡 RESTful API & WebSocket Specification

### Authentication & Session Security
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Register account with password entropy check & Scrypt+Pepper hash |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user, return JWT + unread counts (5 failures = `423 Locked`) |
| `POST` | `/api/v1/auth/logout` | Auth | Revoke current JWT `jti` in `revoked_tokens` and clear cookie |
| `GET` | `/api/v1/auth/me` | Auth | Fetch current user session, follower stats, and unread counters |
| `PUT` | `/api/v1/auth/password` | Auth | Rotate password and revoke previous JWT token |

### Profiles, Social Graph & Privacy
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users/suggestions` | Public/Auth | Fetch "Who to Follow" suggestions & search users |
| `GET` | `/api/v1/users/:username` | Public/Auth | Fetch user profile (Cache-Aside enabled) + `is_following` status |
| `PUT` | `/api/v1/users/profile` | Auth | Update full name, bio, and magic-byte verified avatar/cover images |
| `POST` | `/api/v1/users/:id/follow` | Auth | Toggle Follow/Unfollow atomically and update follower counts |
| `GET` | `/api/v1/users/:username/followers` | Public/Auth | List followers of a user |
| `GET` | `/api/v1/users/:username/following` | Public/Auth | List accounts followed by a user |
| `DELETE` | `/api/v1/users/account` | Auth | Self-service permanent account & personal data erasure |

### Posts, Cursor Feed, Likes, Nested Comments & Reporting
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/posts/feed` | Auth | Personalized timeline (`?cursor=<created_at>\|<id>&limit=10` or `?page=1`) |
| `GET` | `/api/v1/posts/explore` | Public/Auth | Cached public feed with cursor pagination, search `?q=`, & `#hashtag` filter |
| `GET` | `/api/v1/posts/:id` | Public/Auth | Fetch single post with complete nested comment tree |
| `POST` | `/api/v1/posts` | Auth | Publish post (text + optional magic-byte verified image + anti-spam filter) |
| `PUT` | `/api/v1/posts/:id` | Auth (Owner) | Edit post content |
| `DELETE` | `/api/v1/posts/:id` | Owner / Mod | Delete post |
| `POST` | `/api/v1/posts/:id/like` | Auth | Toggle Like/Unlike and atomically update cached `likes_count` |
| `POST` | `/api/v1/posts/:id/comments` | Auth | Add root comment or nested reply (`parent_id`) |
| `DELETE` | `/api/v1/comments/:id` | Author / Mod | Delete comment and sync cached `comments_count` |
| `POST` | `/api/v1/posts/:id/report` | Auth | Submit community moderation report on a post |
| `POST` | `/api/v1/comments/:id/report` | Auth | Submit community moderation report on a comment |

### Real-Time Live Chat (`/ws` & `/api/v1/messages`)
| Method / Event | Endpoint / Channel | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/messages/conversations` | Auth | List conversations with unread counts, last message & online presence |
| `GET` | `/api/v1/messages/:userId` | Auth | Load chat history, mark incoming messages `seen`, and push `chat:seen` |
| `POST` | `/api/v1/messages/:userId` | Auth | Send live message (text, photo, `reply_to_id`) + offline notification fallback |
| `POST` | `/api/v1/messages/:messageId/react` | Auth | Toggle emoji reaction (`❤️ 😂 😮 😢 🙏 👍 🔥`) in real time |
| `DELETE` | `/api/v1/messages/:messageId` | Auth (Sender) | Unsend message in real time (`chat:unsend`) |
| `WS` | `ws://localhost:3000/ws?token=JWT` | Auth | Full-duplex events: `chat:message`, `chat:typing`, `chat:delivered`, `chat:seen`, `chat:reaction`, `chat:unsend`, `presence:update`, `notification:new` |

### Moderation, Backups & Observability
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/overview` | Mod / Admin | Platform stats, live telemetry, cache/queue metrics, reports & audit logs |
| `POST` | `/api/v1/admin/users/:id/sanction` | Mod / Admin | Graduated sanctions: `warn` → `mute` (24h) → `ban` → `clear` |
| `PUT` | `/api/v1/admin/reports/:id` | Mod / Admin | Resolve or dismiss a community content report |
| `POST` | `/api/v1/admin/backup` | Mod / Admin | Create atomic DB backup snapshot & verify `PRAGMA integrity_check = ok` |
| `GET` | `/api/v1/health` | Public | Load balancer health check with security, cache, and queue status |
| `GET` | `/api/v1/metrics` | Public | Prometheus (`?format=prometheus`) and JSON observability metrics |

---

## 📂 Project Structure

```text
CodeAlpha_SocialMediaPlatform/
├── server/
│   ├── index.js                 # Express app, Helmet CSP, Rate Limiters, Metrics & WS attachment
│   ├── db.js                    # SQLite WAL engine, 11-table schema, transactions & verified backups
│   ├── realtime.js              # WebSocket (/ws) & SSE real-time hub for Live Chat & Notifications
│   ├── seed.js                  # Seeds demo creators, social graph, photographic posts & chat threads
│   ├── middleware/
│   │   ├── auth.js              # JWT verifier, RBAC guards & sliding-window rate limiters
│   │   └── upload.js            # Binary magic-byte image validator & polyglot script scanner
│   ├── services/
│   │   ├── cache.js             # Cache-Aside LRU engine with TTL jitter & prefix invalidation
│   │   ├── queue.js             # Background job worker queue with backoff retries & DLQ
│   │   └── metrics.js           # Latency percentiles (p50/p95/p99) & Prometheus exporter
│   ├── utils/
│   │   ├── security.js          # RFC 7914 Scrypt+Pepper KDF, HS256 JWT with JTI revocation & XSS sanitizer
│   │   └── moderationFilter.js  # Automated anti-spam, phishing link filter & mute status checker
│   └── routes/
│       ├── auth.js              # Register, Login (with 5-attempt 423 lockout), Logout, Password rotation
│       ├── users.js             # Profiles, Follow/Unfollow, Suggestions & Self-service account deletion
│       ├── posts.js             # Cursor-paginated Feed, Cached Explore, Likes, Nested Comments & Reports
│       ├── comments.js          # Comment deletion & reporting
│       ├── notifications.js     # Smart aggregated notifications & read receipts
│       ├── messages.js          # WhatsApp/Instagram Live Chat REST handlers
│       └── admin.js             # Moderation dashboard, graduated sanctions, report queue & DB backups
├── public/
│   ├── index.html               # Entry HTML with Cairo, Syne, Plus Jakarta Sans & JetBrains Mono fonts
│   ├── css/styles.css           # 60-30-10 Charcoal/Slate/Crimson-Blue design system & 3D Landing styles
│   ├── js/landing.js            # 60fps 3D Cyber-Avatar canvas engine, bilingual AR/EN copy & PulseFX
│   ├── js/app.js                # SPA client, Split Auth View, Feed, Profile & Live Messenger
│   └── assets/seed/             # Photographic seed imagery (sunset, ocean, forest, city, night, desert)
├── deploy/
│   ├── nginx.conf               # Nginx Load Balancer (least_conn, gzip, WebSocket upgrade proxy)
│   └── postgres-schema.sql      # Production PostgreSQL 16 schema with cursor & composite indexes
├── tests/
│   ├── run-tests.js             # 16 end-to-end functional, security & enterprise scaling tests
│   └── load-test.js             # High-concurrency load & Cache-Aside latency benchmark (300 req / 25 VUs)
├── Dockerfile                   # Hardened non-root Node 24 Alpine container with HEALTHCHECK
├── docker-compose.yml           # Multi-replica App + Nginx LB + PostgreSQL 16 + PgBouncer + Redis 7
├── .github/workflows/ci.yml     # Automated GitHub Actions CI pipeline
└── .env.example                 # Production environment variables template
```

---

## 🚀 Quick Start

### 1. Local Development
```bash
# Install dependencies
npm install

# Start the server (automatically seeds the database on first boot)
npm start
```

Open in your browser:
- **🌟 3D Bilingual Landing Page (AR / EN):** [http://localhost:3000/#/welcome](http://localhost:3000/#/welcome)
- **🔐 Split Login / Register Screen:** [http://localhost:3000/#/auth](http://localhost:3000/#/auth)
- **🏠 Main Social App & Live Messenger:** [http://localhost:3000/](http://localhost:3000/)

### 🔑 Instant Demo Accounts
You can click any account pill on the Login Screen (`#/auth`) or on the 3D Landing Page (`#/welcome`) to sign in with **1 click**, or enter credentials manually:

| Username | Role | Password | Highlight |
| :--- | :--- | :--- | :--- |
| `@eyadgamal` | Member | `Password123` | Software Engineer · Active chat threads & notifications |
| `@salma` | Member | `Password123` | UI/UX Designer · Connected in social graph |
| `@omar` | Moderator | `Password123` | Backend Engineer · Moderator privileges |
| `@mariam` | Member | `Password123` | Visual Photographer · Photographic media posts |
| `@youssef` | Member | `Password123` | CS Senior & Algorithms |
| `@farah` | Member | `Password123` | Frontend Developer & CSS Artist |
| `@admin` | Admin / Mod | `AdminPass123` | Full Moderation, Telemetry, Reports & DB Backup access |

---

## 🧪 Automated Tests & Load Benchmarks

```bash
# Run the 16 Functional, Zero-Trust Security & Enterprise Scaling tests
npm test

# Run the High-Concurrency Load & Cache-Aside Benchmark (25 concurrent virtual users / 300 requests)
npm run test:load
```

### Latest Verification Output
```text
🎉 ALL 16 FUNCTIONAL, SECURITY & ENTERPRISE SCALING TESTS PASSED 100%!

⚡ PULSE // SOCIAL — Concurrent Load & Cache-Aside Benchmark
  • Total Concurrent Requests : 300 (25 concurrent virtual users)
  • Successful 200 OK         : 300 / 300
  • Server 5xx Errors         : 0 (0% Error Rate)
  • Cache-Aside Hits          : 198
  • Throughput                : ~937 req/sec
```

---

## 🐳 Production Deployment with Docker Compose

To launch the complete horizontal scaling stack (**Nginx Load Balancer + 2 Stateless Node.js Replicas + PostgreSQL 16 + PgBouncer + Redis 7**):

```bash
cp .env.example .env
docker compose up --build -d
```
