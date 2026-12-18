const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export async function api(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    cache: 'no-store',
    credentials: 'omit',
  });
  let data;
  try { data = await response.json(); }
  catch { throw new Error('The API is not ready. Check that the backend is running.'); }
  if (!response.ok) {
    const error = new Error(data.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

export function saveLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

export function formatDate(date, language = 'en') {
  return new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(date));
}

export function timeLeft(expiresAt, now = Date.now(), language = 'en') {
  const minutes = Math.min(24 * 60, Math.ceil((new Date(expiresAt).getTime() - now) / 60000));
  if (language !== 'vi') {
    if (minutes <= 0) return 'Expired';
    if (minutes < 60) return minutes + 'm left';
    return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '') + ' left';
  }
  if (minutes <= 0) return 'Đã hết hạn';
  if (minutes < 60) return `Còn ${minutes} phút`;
  return `Còn ${Math.floor(minutes / 60)} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ''}`;
}

export function safeDocument(html, scriptsEnabled = false) {
  // Never add allow-same-origin to this document's iframe.
  // The policy is parsed before any user markup and can only be tightened.
  const scripts = scriptsEnabled ? "https: http: 'unsafe-inline'" : "'none'";
  const policy = "default-src 'none'; img-src https: http: data: blob:; style-src https: http: 'unsafe-inline'; font-src https: http: data:; media-src https: http: data: blob:; script-src " + scripts + "; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'";
  return '<!doctype html><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + html;
}
