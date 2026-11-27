const crypto = require('node:crypto');
const { db } = require('../db');

/**
 * Asynchronous Background Job Queue with Retries, Exponential Backoff, and Dead-Letter Queue (DLQ).
 * Absorbs traffic spikes by offloading notifications, image processing, and audit/analytics tasks
 * out of the critical HTTP response path.
 */
class BackgroundQueue {
  constructor() {
    this.handlers = new Map();
    this.pending = [];
    this.isProcessing = false;
    this.stats = {
      enqueued: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0
    };
  }

  registerWorker(jobType, handlerFn) {
    this.handlers.set(jobType, handlerFn);
  }

  enqueue(jobType, payload, { maxAttempts = 3 } = {}) {
    const job = {
      id: `job-${crypto.randomUUID()}`,
      type: jobType,
      payload,
      attempts: 0,
      maxAttempts,
      createdAt: new Date().toISOString()
    };
    this.stats.enqueued += 1;
    this.pending.push(job);
    setImmediate(() => this.processNext());
    return job.id;
  }

  async processNext() {
    if (this.isProcessing || this.pending.length === 0) return;
    this.isProcessing = true;

    while (this.pending.length > 0) {
      const job = this.pending.shift();
      const handler = this.handlers.get(job.type);

      if (!handler) {
        this.moveToDeadLetterQueue(job, `No worker registered for job type: ${job.type}`);
        continue;
      }

      try {
        job.attempts += 1;
        await handler(job.payload, job);
        this.stats.completed += 1;
      } catch (err) {
        if (job.attempts < job.maxAttempts) {
          this.stats.retried += 1;
          const backoffMs = Math.min(2000, 50 * Math.pow(2, job.attempts));
          setTimeout(() => {
            this.pending.push(job);
            this.processNext();
          }, backoffMs);
        } else {
          this.moveToDeadLetterQueue(job, err.message || 'Max retry attempts exceeded');
        }
      }
    }

    this.isProcessing = false;
  }

  moveToDeadLetterQueue(job, errorReason) {
    this.stats.deadLettered += 1;
    try {
      db.prepare(`
        INSERT INTO dead_letter_jobs (id, job_type, payload_json, attempts, error_reason, created_at)
        VALUES (?, ?, ?, ?, ?, datetime('now'))
      `).run(
        job.id,
        job.type,
        JSON.stringify(job.payload || {}),
        job.attempts,
        String(errorReason || 'Unknown failure')
      );
    } catch (_) {}
  }

  getMetrics() {
    let dlqStored = 0;
    try {
      dlqStored = db.prepare('SELECT COUNT(*) AS c FROM dead_letter_jobs').get()?.c || 0;
    } catch (_) {}
    return {
      ...this.stats,
      pendingCount: this.pending.length,
      dlqStoredCount: dlqStored
    };
  }
}

const queue = new BackgroundQueue();
module.exports = queue;
