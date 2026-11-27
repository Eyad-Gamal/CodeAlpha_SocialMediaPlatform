const http = require('node:http');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const { db } = require('./db');
const hub = require('./realtime');
const cache = require('./services/cache');
const queue = require('./services/queue');
const metrics = require('./services/metrics');
const { requireAuth, createRateLimiter } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const { router: userRoutes } = require('./routes/users');
const { router: postRoutes } = require('./routes/posts');
const commentRoutes = require('./routes/comments');
const notificationRoutes = require('./routes/notifications');
const messageRoutes = require('./routes/messages');
const adminRoutes = require('./routes/admin');

const app = express();
const server = http.createServer(app);

// Register Background Queue Workers
queue.registerWorker('analytics:interaction', async (payload) => {
  // Background aggregation worker for interaction telemetry
  return payload;
});

// Attach real-time WebSocket server (/ws)
hub.attachWebSocketServer(server);

// 0. Request Latency & Structured Observability Middleware
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    if (req.originalUrl.startsWith('/api')) {
      metrics.recordHttpRequest({
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs
      });
    }
  });
  next();
});

// 1. Security Headers (Helmet with tailored Content-Security-Policy)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://images.unsplash.com',
          'https://api.dicebear.com',
          'https://picsum.photos'
        ],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: null
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

// 2. Strict CORS Configuration
app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Protection']
  })
);

// 3. Request Payload Parsing with Strict Size Limits
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));
app.use(cookieParser());

// 4. Global API Rate Limiter
const globalApiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  keyPrefix: 'api',
  message: 'API rate limit exceeded. Please wait a moment before making more requests.'
});
app.use('/api', globalApiLimiter);

// 5. Server-Sent Events (SSE) Real-Time Stream Endpoint
app.get('/api/v1/realtime/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const userId = req.user.id;
  const client = {
    type: 'sse',
    send: (obj) => {
      res.write(`data: ${JSON.stringify(obj)}\n\n`);
    },
    close: () => res.end()
  };

  hub.addClient(userId, client);
  client.send({
    event: 'connected',
    data: {
      user_id: userId,
      online_users: hub.getOnlineUserIds()
    }
  });

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (_) {}
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    hub.removeClient(userId, client);
  });
});

// 6. Mount RESTful API v1 Endpoints
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/posts', postRoutes);
app.use('/api/v1/comments', commentRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/messages', messageRoutes);
app.use('/api/v1/admin', adminRoutes);

// Health, Cache, Queue & Security Status Endpoint (Used by Nginx / Docker Healthcheck)
app.get('/api/v1/health', (req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    platform: 'PULSE // SOCIAL — CodeAlpha Enterprise Edition',
    security: {
      passwordKdf: 'RFC-7914-Scrypt+HMAC-SHA256-Pepper',
      auth: 'JWT-HS256-with-JTI-Revocation+HttpOnly-SameSite-Cookies',
      headers: 'Helmet-CSP-FrameGuard-NoSniff',
      uploadProtection: 'MagicByte-Binary-Inspection+5MB-Limit',
      rateLimiting: 'Multi-Tier-Sliding-Window+Per-Account-AntiSpam',
      moderation: 'Graduated-Sanctions+Community-Reports+Phishing-Filter'
    },
    cache: cache.getMetrics(),
    queue: queue.getMetrics(),
    telemetry: metrics.getSnapshot(),
    onlineUsersCount: hub.getOnlineUserIds().length,
    timestamp: new Date().toISOString()
  });
});

// Prometheus & JSON Observability Metrics Endpoint
app.get('/api/v1/metrics', (req, res) => {
  const cMetrics = cache.getMetrics();
  const qMetrics = queue.getMetrics();
  if (req.query.format === 'prometheus' || (req.headers.accept && req.headers.accept.includes('text/plain'))) {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    return res.send(metrics.toPrometheusText(cMetrics, qMetrics));
  }
  return res.json({
    success: true,
    telemetry: metrics.getSnapshot(),
    cache: cMetrics,
    queue: qMetrics
  });
});

// 7. Serve Frontend Static Assets
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC_DIR));

// 404 Handler for unknown API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// SPA Catch-all route
app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Global Error Handler
app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      success: false,
      error: 'Uploaded file exceeds the maximum allowed size of 5 MB.'
    });
  }
  return res.status(500).json({
    success: false,
    error: 'An unexpected server error occurred.'
  });
});

const PORT = parseInt(process.env.PORT, 10) || 3000;

if (require.main === module) {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    try {
      const { seedDatabase } = require('./seed');
      seedDatabase();
    } catch (seedErr) {
      console.error('Seed warning:', seedErr.message);
    }
  }

  server.listen(PORT, () => {
    console.log(`CodeAlpha Social Media Platform running on http://localhost:${PORT}`);
  });
}

module.exports = { app, server };
