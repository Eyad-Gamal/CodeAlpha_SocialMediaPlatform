const crypto = require('node:crypto');
const { db } = require('./db');
const { verifyJwt } = require('./utils/security');

/**
 * Real-Time Presence, Live Chat (WhatsApp / Instagram DM), and Notification Hub.
 * Supports both WebSockets (/ws) and Server-Sent Events (/api/v1/realtime/stream)
 */
class RealtimeHub {
  constructor() {
    // Map<userId, Set<{ send: (obj) => void, close: () => void, type: 'ws'|'sse' }>>
    this.clients = new Map();
  }

  addClient(userId, client) {
    if (!this.clients.has(userId)) {
      this.clients.set(userId, new Set());
    }
    const set = this.clients.get(userId);
    const wasOffline = set.size === 0;
    set.add(client);

    try {
      db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(userId);
      // Mark any 'sent' messages to this user as 'delivered' immediately upon connecting
      const pendingSenders = db.prepare(`
        SELECT DISTINCT sender_id FROM messages WHERE recipient_id = ? AND status = 'sent'
      `).all(userId);

      if (pendingSenders.length > 0) {
        db.prepare(`
          UPDATE messages SET status = 'delivered' WHERE recipient_id = ? AND status = 'sent'
        `).run(userId);

        for (const row of pendingSenders) {
          this.sendToUser(row.sender_id, {
            event: 'chat:delivered',
            data: { recipient_id: userId, delivered_at: new Date().toISOString() }
          });
        }
      }
    } catch (_) {}

    if (wasOffline) {
      this.broadcastPresence(userId, true);
    }
  }

  removeClient(userId, client) {
    const set = this.clients.get(userId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      this.clients.delete(userId);
      const lastSeen = new Date().toISOString();
      try {
        db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(userId);
      } catch (_) {}
      this.broadcastPresence(userId, false, lastSeen);
    }
  }

  isOnline(userId) {
    const set = this.clients.get(userId);
    return Boolean(set && set.size > 0);
  }

  getOnlineUserIds() {
    return Array.from(this.clients.keys());
  }

  sendToUser(userId, payload) {
    const set = this.clients.get(userId);
    if (!set || set.size === 0) return false;
    for (const client of set) {
      try {
        client.send(payload);
      } catch (_) {}
    }
    return true;
  }

  broadcastPresence(userId, isOnline, lastSeenAt = new Date().toISOString()) {
    const payload = {
      event: 'presence:update',
      data: {
        user_id: userId,
        is_online: isOnline,
        last_seen_at: lastSeenAt
      }
    };
    for (const [, set] of this.clients.entries()) {
      for (const client of set) {
        try {
          client.send(payload);
        } catch (_) {}
      }
    }
  }

  /**
   * Creates an in-app notification in the DB and pushes it in real-time to the recipient
   */
  createAndPushNotification({ recipientId, senderId, type, postId = null, messageText = '' }) {
    if (!recipientId || !senderId || recipientId === senderId) return null;

    // Avoid duplicate unread follow/like notifications within short window
    if (type === 'like' || type === 'follow') {
      const existing = db.prepare(`
        SELECT id FROM notifications
        WHERE recipient_id = ? AND sender_id = ? AND type = ? AND COALESCE(post_id, '') = COALESCE(?, '')
      `).get(recipientId, senderId, type, postId);
      if (existing) {
        db.prepare("UPDATE notifications SET created_at = datetime('now'), is_read = 0 WHERE id = ?").run(existing.id);
      } else {
        db.prepare(`
          INSERT INTO notifications (id, recipient_id, sender_id, type, post_id, message_text, is_read)
          VALUES (?, ?, ?, ?, ?, ?, 0)
        `).run(crypto.randomUUID(), recipientId, senderId, type, postId, messageText);
      }
    } else {
      db.prepare(`
        INSERT INTO notifications (id, recipient_id, sender_id, type, post_id, message_text, is_read)
        VALUES (?, ?, ?, ?, ?, ?, 0)
      `).run(crypto.randomUUID(), recipientId, senderId, type, postId, messageText);
    }

    const sender = db.prepare(`
      SELECT id, username, full_name, avatar_url FROM users WHERE id = ?
    `).get(senderId);

    const unreadCount = db.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE recipient_id = ? AND is_read = 0
    `).get(recipientId)?.count || 0;

    const notifPayload = {
      event: 'notification:new',
      data: {
        type,
        post_id: postId,
        message_text: messageText,
        sender,
        unread_count: unreadCount,
        created_at: new Date().toISOString()
      }
    };

    this.sendToUser(recipientId, notifPayload);
    return notifPayload.data;
  }

  /**
   * Attaches RFC 6455 WebSocket upgrade support on `/ws` (works with or without external `ws` package)
   */
  attachWebSocketServer(httpServer) {
    let WebSocketServer = null;
    try {
      WebSocketServer = require('ws').WebSocketServer;
    } catch (_) {
      WebSocketServer = null;
    }

    if (WebSocketServer) {
      const wss = new WebSocketServer({ noServer: true });
      httpServer.on('upgrade', (req, socket, head) => {
        try {
          const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
          if (url.pathname !== '/ws') {
            socket.destroy();
            return;
          }
          const token = url.searchParams.get('token') || this.extractCookieToken(req);
          const decoded = verifyJwt(token);
          const userId = decoded.sub;

          wss.handleUpgrade(req, socket, head, (ws) => {
            const clientWrapper = {
              type: 'ws',
              send: (obj) => {
                if (ws.readyState === 1) {
                  ws.send(JSON.stringify(obj));
                }
              },
              close: () => ws.close()
            };

            this.addClient(userId, clientWrapper);
            const unreadStats = db.prepare(`
              SELECT
                (SELECT COUNT(*) FROM notifications WHERE recipient_id = ? AND is_read = 0) AS unread_notifications,
                (SELECT COUNT(*) FROM messages WHERE recipient_id = ? AND status != 'seen' AND is_deleted = 0) AS unread_messages
            `).get(userId, userId);

            clientWrapper.send({
              event: 'connected',
              data: {
                user_id: userId,
                online_users: this.getOnlineUserIds(),
                unread_notifications: unreadStats?.unread_notifications || 0,
                unread_messages: unreadStats?.unread_messages || 0
              }
            });

            ws.on('message', (raw) => {
              try {
                const msg = JSON.parse(raw.toString());
                this.handleIncomingClientEvent(userId, msg);
              } catch (_) {}
            });

            ws.on('close', () => {
              this.removeClient(userId, clientWrapper);
            });

            ws.on('error', () => {
              this.removeClient(userId, clientWrapper);
            });
          });
        } catch (_) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
        }
      });
    } else {
      // Native RFC 6455 WebSocket upgrade handler fallback
      httpServer.on('upgrade', (req, socket) => {
        try {
          const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
          if (url.pathname !== '/ws') {
            socket.destroy();
            return;
          }
          const token = url.searchParams.get('token') || this.extractCookieToken(req);
          const decoded = verifyJwt(token);
          const userId = decoded.sub;

          const key = req.headers['sec-websocket-key'];
          if (!key) {
            socket.destroy();
            return;
          }
          const accept = crypto
            .createHash('sha1')
            .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
            .digest('base64');

          socket.write(
            'HTTP/1.1 101 Switching Protocols\r\n' +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
          );

          const clientWrapper = {
            type: 'ws',
            send: (obj) => {
              const json = Buffer.from(JSON.stringify(obj), 'utf8');
              const len = json.length;
              let header;
              if (len < 126) {
                header = Buffer.from([0x81, len]);
              } else if (len < 65536) {
                header = Buffer.alloc(4);
                header[0] = 0x81;
                header[1] = 126;
                header.writeUInt16BE(len, 2);
              } else {
                header = Buffer.alloc(10);
                header[0] = 0x81;
                header[1] = 127;
                header.writeBigUInt64BE(BigInt(len), 2);
              }
              socket.write(Buffer.concat([header, json]));
            },
            close: () => socket.end()
          };

          this.addClient(userId, clientWrapper);
          clientWrapper.send({
            event: 'connected',
            data: {
              user_id: userId,
              online_users: this.getOnlineUserIds()
            }
          });

          socket.on('data', (buf) => {
            try {
              if (buf.length < 2) return;
              const opcode = buf[0] & 0x0f;
              if (opcode === 0x08) {
                this.removeClient(userId, clientWrapper);
                socket.end();
                return;
              }
              if (opcode !== 0x01) return;
              const isMasked = Boolean(buf[1] & 0x80);
              let payloadLen = buf[1] & 0x7f;
              let offset = 2;
              if (payloadLen === 126) {
                payloadLen = buf.readUInt16BE(2);
                offset = 4;
              } else if (payloadLen === 127) {
                payloadLen = Number(buf.readBigUInt64BE(2));
                offset = 10;
              }
              let mask = null;
              if (isMasked) {
                mask = buf.subarray(offset, offset + 4);
                offset += 4;
              }
              const payload = Buffer.alloc(payloadLen);
              for (let i = 0; i < payloadLen && offset + i < buf.length; i++) {
                payload[i] = isMasked ? buf[offset + i] ^ mask[i % 4] : buf[offset + i];
              }
              const msg = JSON.parse(payload.toString('utf8'));
              this.handleIncomingClientEvent(userId, msg);
            } catch (_) {}
          });

          socket.on('close', () => this.removeClient(userId, clientWrapper));
          socket.on('error', () => this.removeClient(userId, clientWrapper));
        } catch (_) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
        }
      });
    }
  }

  extractCookieToken(req) {
    const rawCookie = req.headers.cookie;
    if (!rawCookie) return null;
    const match = rawCookie.match(/(?:^|;\s*)codealpha_token=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  /**
   * Handles incoming WebSocket client events such as `chat:typing` and `chat:seen`
   */
  handleIncomingClientEvent(senderId, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.event === 'chat:typing' && msg.data?.recipient_id) {
      const sender = db.prepare('SELECT id, username, full_name FROM users WHERE id = ?').get(senderId);
      this.sendToUser(msg.data.recipient_id, {
        event: 'chat:typing',
        data: {
          sender_id: senderId,
          sender,
          is_typing: Boolean(msg.data.is_typing)
        }
      });
    } else if (msg.event === 'chat:seen' && msg.data?.sender_id) {
      const partnerId = msg.data.sender_id;
      db.prepare(`
        UPDATE messages
        SET status = 'seen', read_at = datetime('now')
        WHERE sender_id = ? AND recipient_id = ? AND status != 'seen'
      `).run(partnerId, senderId);

      this.sendToUser(partnerId, {
        event: 'chat:seen',
        data: {
          by_user_id: senderId,
          seen_at: new Date().toISOString()
        }
      });
    }
  }
}

const hub = new RealtimeHub();
module.exports = hub;
