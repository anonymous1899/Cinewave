export function artworkCandidates(uri: string, base: string, size: 'poster' | 'backdrop' = 'poster'): string[] {
  if (!uri) return [];
  if (size === 'backdrop') uri = uri.replace(/(https:\/\/image\.tmdb\.org\/t\/p\/)[^/]+\//, '$1w1280/');
  const candidates = [uri];
  try {
    const url = new URL(uri);
    if (url.hostname === 'image.tmdb.org') candidates.push(uri.replace(/\/t\/p\/[^/]+\//, size === 'backdrop' ? '/t/p/w1280/' : '/t/p/w342/'));
    if (base && url.protocol === 'https:' && ['image.tmdb.org', 'upload.wikimedia.org', 'thumb.wikimedia.org', 'pbcdn.aoneroom.com'].includes(url.hostname)) {
      candidates.push(`${base}/artwork?url=${encodeURIComponent(candidates[candidates.length - 1])}`);
    }
  } catch { /* Show the fallback for invalid artwork URLs. */ }
  return [...new Set(candidates)];
}
