/**
 * Shared security helpers for Family Chess Vercel Node.js Functions:
 * - Strict public-HTTPS URL validation (prevents SSRF to localhost / private IPs)
 * - Same-origin & Fetch Metadata guard (blocks cross-site browser hotlinking / quota abuse)
 * - Lightweight per-instance burst limiter (protects against runaway loops/scripts)
 */

const BURST_BUCKETS = new Map();
const MAX_TRACKED_BUCKETS = 400;

export function isSafeHttpsBaseUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch (_) {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = (parsed.hostname || '').toLowerCase();
  if (!host || !host.includes('.')) return null;
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return null;
  }
  // Block bare IPv4 / IPv6 literals to prevent SSRF to cloud metadata or LAN hosts
  if (/^[\d.]+$/.test(host) || host.includes(':')) {
    return null;
  }
  return parsed.toString().replace(/\/+$/, '');
}

function getRequestHost(request) {
  const fwd = (request.headers.get('x-forwarded-host') || '').split(',')[0].trim().toLowerCase();
  if (fwd) return fwd;
  const host = (request.headers.get('host') || '').trim().toLowerCase();
  if (host) return host;
  try {
    return new URL(request.url).host.toLowerCase();
  } catch (_) {
    return '';
  }
}

function isHostMatch(candidateHost, expectedHost) {
  if (!candidateHost || !expectedHost) return false;
  if (candidateHost === expectedHost) return true;
  // Allow localhost / 127.0.0.1 interchange during local development
  const stripPort = (h) => h.replace(/:\d+$/, '');
  const c = stripPort(candidateHost);
  const e = stripPort(expectedHost);
  const isLocal = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  return isLocal(c) && isLocal(e);
}

/**
 * Rejects cross-site browser requests (Origin/Referer mismatch or Sec-Fetch-Site: cross-site).
 * Returns null if allowed, or a 403 Response if blocked.
 */
export function enforceSameOrigin(request) {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return Response.json(
      { error: 'Cross-origin access is not permitted.', code: 'FORBIDDEN_ORIGIN' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const expectedHost = getRequestHost(request);
  const origin = (request.headers.get('origin') || '').trim();
  if (origin) {
    if (origin === 'null') {
      return Response.json(
        { error: 'Invalid request origin.', code: 'FORBIDDEN_ORIGIN' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (expectedHost && !isHostMatch(originHost, expectedHost)) {
        return Response.json(
          { error: 'Cross-origin access is not permitted.', code: 'FORBIDDEN_ORIGIN' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    } catch (_) {
      return Response.json(
        { error: 'Invalid request origin.', code: 'FORBIDDEN_ORIGIN' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return null;
  }

  const referer = (request.headers.get('referer') || '').trim();
  if (referer && expectedHost) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (!isHostMatch(refHost, expectedHost)) {
        return Response.json(
          { error: 'Cross-origin referer is not permitted.', code: 'FORBIDDEN_ORIGIN' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    } catch (_) {
      // Ignore malformed non-browser referers
    }
  }

  return null;
}

export function getClientFingerprint(request) {
  const fwd = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const realIp = (request.headers.get('x-real-ip') || '').trim();
  return fwd || realIp || 'local';
}

/**
 * Lightweight per-instance sliding-window burst guard (complements Vercel Firewall WAF).
 * Returns null if allowed, or a 429 Response if rate-limited.
 */
export function checkBurstLimit(request, scope, maxRequests, windowMs) {
  const now = Date.now();
  const key = `${scope}:${getClientFingerprint(request)}`;

  // Periodic cleanup to keep memory strictly bounded
  if (BURST_BUCKETS.size > MAX_TRACKED_BUCKETS) {
    for (const [k, stamps] of BURST_BUCKETS.entries()) {
      const fresh = stamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) BURST_BUCKETS.delete(k);
      else BURST_BUCKETS.set(k, fresh);
    }
  }

  const recent = (BURST_BUCKETS.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return Response.json(
      { error: 'Too many requests. Please slow down a little.', code: 'RATE_LIMITED' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(retryAfterSec),
        },
      }
    );
  }

  recent.push(now);
  BURST_BUCKETS.set(key, recent);
  return null;
}

export function resetBurstLimitsForTest() {
  BURST_BUCKETS.clear();
}
