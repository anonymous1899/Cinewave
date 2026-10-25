export function artworkCandidates(uri: string, base: string, size: 'poster' | 'backdrop' = 'poster'): string[] {
  if (!uri) return [];
  if (size === 'backdrop') uri = uri.replace(/(https:\/\/image\.tmdb\.org\/t\/p\/)[^/]+\//, '$1w780/');
  const candidates = [uri];
  try {
    const url = new URL(uri);
    if (url.hostname === 'image.tmdb.org') candidates.push(uri.replace(/\/t\/p\/[^/]+\//, size === 'backdrop' ? '/t/p/w1280/' : '/t/p/w342/'));
    if (base && url.protocol === 'https:' && ['image.tmdb.org', 'upload.wikimedia.org', 'thumb.wikimedia.org', 'pbcdn.aoneroom.com'].includes(url.hostname)) {
      candidates.push(`${base}/artwork?url=${encodeURIComponent(size === 'backdrop' ? candidates[0] : candidates[candidates.length - 1])}`);
    }
  } catch { /* Show the fallback for invalid artwork URLs. */ }
  return [...new Set(candidates)];
}

// Remember a successful recovery so a cached proxy image need not wait for a failing CDN again.
const recovered = new Map<string, string>();
const artworkKey = (uri: string, base: string, size: string) => `${base}:${size}:${uri}`;
export function artworkChoices(uri: string, base: string, size: 'poster' | 'backdrop' = 'poster') {
  const choices = artworkCandidates(uri, base, size);
  const preferred = recovered.get(artworkKey(uri, base, size));
  return preferred && choices.includes(preferred) ? [preferred, ...choices.filter(url => url !== preferred)] : choices;
}
export function rememberArtwork(uri: string, base: string, size: 'poster' | 'backdrop', loaded: string) {
  if (!artworkCandidates(uri, base, size).includes(loaded)) return;
  const key = artworkKey(uri, base, size);
  recovered.delete(key); recovered.set(key, loaded);
  if (recovered.size > 100) recovered.delete(recovered.keys().next().value!);
}
