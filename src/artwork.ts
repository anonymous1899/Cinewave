export function artworkCandidates(uri: string, base: string): string[] {
  if (!uri) return [];
  const candidates = [uri];
  try {
    const url = new URL(uri);
    if (url.hostname === 'image.tmdb.org') candidates.push(uri.replace(/\/t\/p\/[^/]+\//, '/t/p/w342/'));
    if (base && url.protocol === 'https:' && ['image.tmdb.org', 'upload.wikimedia.org', 'thumb.wikimedia.org'].includes(url.hostname)) {
      candidates.push(`${base}/artwork?url=${encodeURIComponent(candidates[candidates.length - 1])}`);
    }
  } catch { /* Show the fallback for invalid artwork URLs. */ }
  return [...new Set(candidates)];
}
