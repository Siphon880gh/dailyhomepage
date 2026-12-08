// Decision 2: the search box opens Google results (no embed).
export function buildGoogleUrl(query) {
  const q = String(query ?? '').trim();
  if (!q) return null;
  return 'https://www.google.com/search?q=' + encodeURIComponent(q);
}
