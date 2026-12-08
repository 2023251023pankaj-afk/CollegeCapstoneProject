'use strict';

/**
 * Two small protections written in-house rather than pulled in as packages
 * (helmet, express-rate-limit), so the server keeps its short dependency list
 * and works offline.
 */

/**
 * Conservative security headers for a JSON API. Nothing here affects the
 * mobile app; it closes the usual browser-side gaps if the API is ever opened
 * in a browser.
 */
function securityHeaders() {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    next();
  };
}

/**
 * A fixed-window limiter kept in memory, keyed by client IP. Enough to stop a
 * script from guessing passwords against /api/auth/login; a deployment behind
 * several servers would move the counters to a shared store such as Redis.
 *
 * Responds 429 with a Retry-After header once `max` requests arrive inside
 * `windowMs`.
 */
function rateLimit({ windowMs = 15 * 60 * 1000, max = 20, now = () => Date.now(), message } = {}) {
  const hits = new Map();
  let lastSweep = now();

  function limiter(req, res, next) {
    const t = now();
    if (t - lastSweep > windowMs) {
      for (const [key, entry] of hits) if (t >= entry.reset) hits.delete(key);
      lastSweep = t;
    }
    const key = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
    let entry = hits.get(key);
    if (!entry || t >= entry.reset) {
      entry = { count: 0, reset: t + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      const retry = Math.ceil((entry.reset - t) / 1000);
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({
        error: message || `Too many attempts. Please wait ${Math.ceil(retry / 60)} minute(s) and try again.`,
      });
    }
    return next();
  }
  limiter.reset = () => hits.clear();
  return limiter;
}

module.exports = { securityHeaders, rateLimit };
