// Persist latest result rows per browser tab.

import { safeSession } from './storage.js';

const KEY = 'mst_results';

export function saveMstResults(rows, mock = false) {
  safeSession.set(KEY, JSON.stringify({ rows, mock: Boolean(mock) }));
}

export function loadMstResults() {
  const raw = safeSession.get(KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    return data && Array.isArray(data.rows) ? data : null;
  } catch {
    return null;
  }
}

export function removeMstResults() {
  safeSession.remove(KEY);
}
