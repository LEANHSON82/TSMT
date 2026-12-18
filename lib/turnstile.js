// Browser-side Turnstile token helper.

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TIMEOUT_MS = 30000;

const INTERACTIVE_TIMEOUT_MS = 120000;

let scriptPromise = null;

function loadTurnstile() {
  if (typeof window === 'undefined') return Promise.reject(new Error('turnstile_ssr'));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      s.defer = true;
      s.onload = () =>
        window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile_load'));
      s.onerror = () => {
        scriptPromise = null;
        s.remove();
        reject(new Error('turnstile_load'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export async function getTurnstileToken({ onInteractive } = {}) {
  if (!TURNSTILE_SITE_KEY) return 'mock-turnstile-token';
  const ts = await loadTurnstile();
  return new Promise((resolve, reject) => {
    const el = document.createElement('div');
    el.setAttribute('data-turnstile', '');
    el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483000';
    document.body.appendChild(el);
    let id;
    const finish = (fn, v) => {
      clearTimeout(timer);
      try {
        if (id !== undefined) ts.remove(id);
      } catch {}
      el.remove();
      fn(v);
    };
    const timeout = () => finish(reject, new Error('turnstile_timeout'));
    let timer = setTimeout(timeout, TIMEOUT_MS);
    id = ts.render(el, {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: 'interaction-only',
      language: 'vi',
      callback: (token) => finish(resolve, token),
      'before-interactive-callback': () => {
        clearTimeout(timer);
        timer = setTimeout(timeout, INTERACTIVE_TIMEOUT_MS);
        onInteractive?.();
      },
      'error-callback': () => finish(reject, new Error('turnstile_error')),
      'expired-callback': () => finish(reject, new Error('turnstile_expired')),
    });
  });
}
