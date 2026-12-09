// Mirrors server/calendar.php calendar_url_allowed: https on calendar.google.com,
// or https *.ics on a public host. Server-side validation is authoritative.
export function isAllowedCalendarUrl(value) {
  let u;
  try {
    u = new URL(String(value || '').trim());
  } catch (e) {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (host === 'calendar.google.com') return true;
  if (!u.pathname.toLowerCase().endsWith('.ics')) return false;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost')) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  if (host === '[::1]' || host.startsWith('[fc') || host.startsWith('[fd') || host.startsWith('[fe80')) return false;
  return true;
}
