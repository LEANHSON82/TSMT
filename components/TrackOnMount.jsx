'use client';

import { useEffect } from 'react';
import { track } from '@/lib/analytics';
import { safeSession } from '@/lib/storage';

// pendingKey: chỉ gửi khi sessionStorage[pendingKey] === pendingValue (rồi xoá) — sự kiện «search» chỉ tính lượt bấm
// Tìm / Enter thật (spec 8.1), không tính khi Back / lật trang / mở link chia sẻ trang kết quả.
export default function TrackOnMount({ name, params, pendingKey, pendingValue }) {
  const key = JSON.stringify(params);
  useEffect(() => {
    if (pendingKey) {
      if (safeSession.get(pendingKey) !== pendingValue) return;
      safeSession.remove(pendingKey);
    }
    track(name, JSON.parse(key));
  }, [name, key, pendingKey, pendingValue]);
  return null;
}
