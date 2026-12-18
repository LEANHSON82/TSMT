// Giới hạn số lần theo khoá (IP), cửa sổ trượt, lưu trong bộ nhớ tiến trình: khởi động lại thì đếm lại từ đầu.
const MAX_KEYS = 20000;

export function createLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map(); // khoá → [thời điểm các lần đã dùng]
  return {
    /** Dùng một lượt. → 0 nếu còn lượt, số giây phải chờ nếu đã hết. */
    take(key) {
      const t = now();
      const recent = (hits.get(key) || []).filter((at) => t - at < windowMs);
      if (recent.length >= max) return Math.ceil((recent[0] + windowMs - t) / 1000);
      hits.delete(key); // đưa về cuối Map: khoá lâu không dùng nằm ở đầu
      hits.set(key, [...recent, t]);
      if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value);
      return 0;
    },
    /** Trả lại lượt vừa dùng (yêu cầu bị từ chối trước khi kiểm tra). */
    refund(key) {
      hits.get(key)?.pop();
    },
  };
}
