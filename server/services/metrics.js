const os = require('node:os');

/**
 * Structured JSON Logger & Real-Time Observability / Prometheus Telemetry Engine.
 * Tracks request volume, latency percentiles (p50, p95, p99), error rates, slow queries,
 * and CPU/Memory consumption.
 */
class ObservabilityMetrics {
  constructor() {
    this.startedAt = Date.now();
    this.totalRequests = 0;
    this.errorRequests = 0;
    this.rateLimitedRequests = 0;
    this.slowQueriesCount = 0;
    this.latenciesMs = [];
    this.recentSlowQueries = [];
    this.routeCounters = new Map();
  }

  recordHttpRequest({ method, path, statusCode, durationMs }) {
    this.totalRequests += 1;
    if (statusCode >= 500) this.errorRequests += 1;
    if (statusCode === 429) this.rateLimitedRequests += 1;

    this.latenciesMs.push(durationMs);
    if (this.latenciesMs.length > 500) {
      this.latenciesMs.shift();
    }

    const cleanPath = String(path || '').split('?')[0].replace(/\/[0-9a-f-]{12,}/gi, '/:id');
    const key = `${method} ${cleanPath}`;
    this.routeCounters.set(key, (this.routeCounters.get(key) || 0) + 1);
  }

  recordSlowQuery(sql, durationMs) {
    this.slowQueriesCount += 1;
    this.recentSlowQueries.unshift({
      sql: String(sql).trim().slice(0, 160),
      durationMs: Number(durationMs.toFixed(2)),
      timestamp: new Date().toISOString()
    });
    if (this.recentSlowQueries.length > 20) {
      this.recentSlowQueries.pop();
    }
  }

  getPercentile(p) {
    if (this.latenciesMs.length === 0) return 0;
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
    return Number(sorted[idx].toFixed(2));
  }

  getSnapshot() {
    const mem = process.memoryUsage();
    const uptimeSeconds = Math.floor((Date.now() - this.startedAt) / 1000);
    return {
      uptimeSeconds,
      requests: {
        total: this.totalRequests,
        errors5xx: this.errorRequests,
        rateLimited429: this.rateLimitedRequests,
        errorRatePercent:
          this.totalRequests > 0 ? Number(((this.errorRequests / this.totalRequests) * 100).toFixed(2)) : 0
      },
      latencyMs: {
        p50: this.getPercentile(50),
        p95: this.getPercentile(95),
        p99: this.getPercentile(99)
      },
      database: {
        slowQueriesCount: this.slowQueriesCount,
        recentSlowQueries: this.recentSlowQueries
      },
      system: {
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        cpuCores: os.cpus().length,
        nodeVersion: process.version
      }
    };
  }

  toPrometheusText(cacheMetrics, queueMetrics) {
    const s = this.getSnapshot();
    return [
      '# HELP pulse_http_requests_total Total HTTP requests processed',
      '# TYPE pulse_http_requests_total counter',
      `pulse_http_requests_total ${s.requests.total}`,
      '# HELP pulse_http_errors_total Total HTTP 5xx server errors',
      '# TYPE pulse_http_errors_total counter',
      `pulse_http_errors_total ${s.requests.errors5xx}`,
      '# HELP pulse_http_latency_p95_ms 95th percentile HTTP response latency in ms',
      '# TYPE pulse_http_latency_p95_ms gauge',
      `pulse_http_latency_p95_ms ${s.latencyMs.p95}`,
      '# HELP pulse_cache_hit_rate_percent Cache-aside hit rate percentage',
      '# TYPE pulse_cache_hit_rate_percent gauge',
      `pulse_cache_hit_rate_percent ${cacheMetrics.hitRatePercent}`,
      '# HELP pulse_queue_completed_total Total background jobs completed',
      '# TYPE pulse_queue_completed_total counter',
      `pulse_queue_completed_total ${queueMetrics.completed}`,
      '# HELP pulse_memory_rss_mb Process Resident Set Size in MB',
      '# TYPE pulse_memory_rss_mb gauge',
      `pulse_memory_rss_mb ${s.system.rssMb}`
    ].join('\n');
  }
}

const metrics = new ObservabilityMetrics();
module.exports = metrics;
