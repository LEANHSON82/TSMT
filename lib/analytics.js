// GA4 event tracking with PII-safe URL params.

import { safeLocal } from './storage';

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

const PHONE_LIKE = /(\+?84|0)[\s.-]?\d(?:[\s.-]?\d){7,9}/;
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export function sanitizeParams(params = {}) {
  const out = {};
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;
    if (key === 'mst') {
      out[key] = String(value);
      continue;
    }
    const s = String(value);
    if (EMAIL_LIKE.test(s) || PHONE_LIKE.test(s)) continue;
    out[key] = value;
  }
  return out;
}

function hasAnalyticsConsent() {
  if (typeof window === 'undefined') return false;
  try {
    const consent = JSON.parse(safeLocal.get('cookie_consent') || 'null');
    return Boolean(consent?.analytics);
  } catch {
    return false;
  }
}

function ensureGtag() {
  if (window.__gaReady) return;
  window.__gaReady = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());

  window.gtag('config', GA_ID, { send_page_view: false, page_location: cleanLocation() });
}

export function cleanLocation(href = window.location.href) {
  try {
    const url = new URL(href);
    for (const [k, v] of [...url.searchParams]) {
      if (PHONE_LIKE.test(v) || EMAIL_LIKE.test(v)) url.searchParams.set(k, 'redacted');
    }
    url.hash = '';
    return url.toString();
  } catch {
    return window.location.origin + window.location.pathname;
  }
}

export function trackPageView() {
  if (typeof window === 'undefined' || !GA_ID || !hasAnalyticsConsent()) return;
  ensureGtag();
  const page_location = cleanLocation();

  window.gtag('set', { page_location, page_referrer: '' });
  window.gtag('event', 'page_view', { page_location, page_title: document.title });
}

export function syncAnalyticsConsent() {
  if (!GA_ID || typeof window === 'undefined') return;
  const allowed = hasAnalyticsConsent();
  window[`ga-disable-${GA_ID}`] = !allowed;
  if (!allowed || window.__gaScriptAdded) return;
  ensureGtag();
  window.__gaScriptAdded = true;
  trackPageView();
  const inject = () => {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    document.head.appendChild(s);
  };
  const idle = () =>
    window.requestIdleCallback ? requestIdleCallback(inject) : setTimeout(inject, 1);
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

export function track(name, params = {}) {
  if (typeof window === 'undefined') return;
  const clean = sanitizeParams(params);
  if (GA_ID && hasAnalyticsConsent()) {
    ensureGtag();
    window.gtag('event', name, clean);
  } else if (process.env.NODE_ENV !== 'production') {
    console.debug('[track]', name, clean);
  }

  if (process.env.NEXT_PUBLIC_TRACK_LOG === '1')
    (window.__trackLog ||= []).push({ name, params: clean });
}
