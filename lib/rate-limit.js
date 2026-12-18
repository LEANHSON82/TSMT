// In-memory sliding-window rate limiter.

const MAX_KEYS = 20000;

export function createLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map();
  return {
    take(key) {
      const t = now();
      const recent = (hits.get(key) || []).filter((at) => t - at < windowMs);
      if (recent.length >= max) return Math.ceil((recent[0] + windowMs - t) / 1000);
      hits.delete(key);
      hits.set(key, [...recent, t]);
      if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value);
      return 0;
    },

    refund(key) {
      hits.get(key)?.pop();
    },
  };
}
