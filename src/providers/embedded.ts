export type EmbedSelection = { tmdbId: number; kind: 'movie' | 'tv'; season: number; episode: number; startAt?: number };
export type EmbeddedProvider = { id: string; name: string; origin: string; url: (selection: EmbedSelection) => string; allowsNavigation: (url: string) => boolean; isFailure: (url: string) => boolean };
function positive(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`A valid ${name} is required.`);
  return value;
}
const origin = 'https://vidlink.pro';
export const vidlink: EmbeddedProvider = {
  id: 'vidlink', name: 'VidLink', origin,
  url(selection) {
    const id = positive(selection.tmdbId, 'TMDB ID');
    const path = selection.kind === 'movie' ? `/movie/${id}` : `/tv/${id}/${positive(selection.season, 'season')}/${positive(selection.episode, 'episode')}`;
    const url = new URL(path, origin);
    url.search = new URLSearchParams({ primaryColor: '35E8A5', secondaryColor: '666666', iconColor: 'FFFFFF', title: 'false', autoplay: 'true', nextbutton: 'false',
      fallback_url: origin + '/?cinewave_error=unavailable',
      ...(Number.isFinite(selection.startAt) && selection.startAt! > 0 ? { startAt: String(Math.floor(selection.startAt!)) } : {}) }).toString();
    return url.toString();
  },
  allowsNavigation(value) { try { return new URL(value).origin === origin; } catch { return false; } },
  isFailure(value) { try { const url = new URL(value); return url.origin === origin && url.searchParams.get('cinewave_error') === 'unavailable'; } catch { return false; } },
};
// Replace this provider without changing catalogue IDs, screens, or the native player.
export const vidsrc: EmbeddedProvider = {
  id: 'vidsrc', name: 'VidSrc', origin: 'https://vsembed.ru',
  url(selection) {
    const id = positive(selection.tmdbId, 'TMDB ID');
    const path = selection.kind === 'movie' ? `/embed/movie/${id}` : `/embed/tv/${id}/${positive(selection.season, 'season')}/${positive(selection.episode, 'episode')}`;
    const url = new URL(path, this.origin);
    url.searchParams.set('autoplay', '1');
    if (selection.startAt && Number.isFinite(selection.startAt) && selection.startAt > 0) url.searchParams.set('startAt', String(Math.floor(selection.startAt)));
    return url.toString();
  },
  allowsNavigation(value) { try { return new URL(value).origin === this.origin; } catch { return false; } },
  isFailure() { return false; },
};
export const streamingProvider: EmbeddedProvider = vidsrc;

export function allowEmbedRequest(provider: EmbeddedProvider, url: string, isTopFrame?: boolean) {
  try {
    if (new URL(url).protocol !== 'https:') return false;
    return isTopFrame === false || provider.allowsNavigation(url);
  } catch { return false; }
}

export function readPlayerEvent(raw: string, selection: EmbedSelection) {
  if (raw.length > 16384) return null;
  try {
    const message = JSON.parse(raw);
    if (message.type !== 'PLAYER_EVENT') return null;
    const payload = message.data;
    const data = payload?.player_info ? {
      event: ({ playing: 'timeupdate', paused: 'pause', completed: 'ended', seeked: 'seeked' } as Record<string, string>)[payload.player_status],
      mtmdbId: payload.player_info.tmdb, mediaType: payload.player_info.mediaType,
      season: payload.player_info.season, episode: payload.player_info.episode,
      currentTime: payload.player_progress, duration: payload.player_duration,
    } : payload;
    if (!data || !['play', 'pause', 'seeked', 'ended', 'timeupdate'].includes(data.event)
      || Number(data.mtmdbId ?? data.tmdbId) !== selection.tmdbId || data.mediaType !== selection.kind
      || (selection.kind === 'tv' && (Number(data.season) !== selection.season || Number(data.episode) !== selection.episode))
      || !Number.isFinite(data.currentTime) || data.currentTime < 0 || !Number.isFinite(data.duration)
      || data.duration <= 0 || data.currentTime > data.duration + 5) return null;
    return { seconds: data.currentTime as number, event: data.event as string };
  } catch { return null; }
}

export function eventBridge(provider: EmbeddedProvider) {
  // Relay only the provider's documented events, without inspecting media or network requests.
  return `if (!window.__cinewaveEvents) { window.__cinewaveEvents = true; window.addEventListener('message', function(e) { if (e.origin === ${JSON.stringify(provider.origin)} && e.data && e.data.type === 'PLAYER_EVENT') window.ReactNativeWebView.postMessage(JSON.stringify(e.data)); }); } true;`;
}

// Native-only wrapper: popup and navigation policy is enforced by WebView callbacks.
// The provider rejects sandboxed frames. Browser popup policies are browser-owned.
export function embedDocument(url: string, provider: EmbeddedProvider) {
  if (!provider.allowsNavigation(url)) throw new Error('Invalid embed origin.');
  const source = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;width:100%;height:100%;background:#000;overflow:hidden}iframe{width:100%;height:100%;border:0}</style></head><body><iframe id="screen" src="${source}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe><script>${eventBridge(provider)}document.getElementById('screen').addEventListener('load',function(){window.ReactNativeWebView.postMessage(JSON.stringify({type:'EMBED_LOADED'}));});</script></body></html>`;
}
